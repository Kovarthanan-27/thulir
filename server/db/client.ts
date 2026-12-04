import type { Client } from '@libsql/client';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from './schema.js';
import { ensurePreloadedCurriculumBooks } from './preloadClass10English.js';

function stripQuotes(v: string | undefined): string {
  return (v ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function resolveDbConfig(): { url: string; authToken?: string } {
  const envUrl = stripQuotes(process.env.DATABASE_URL);
  if (envUrl) {
    return {
      url: envUrl,
      authToken: stripQuotes(process.env.DATABASE_AUTH_TOKEN) || undefined,
    };
  }
  const fallbackPath = process.env.VERCEL ? 'file:/tmp/thulir.db' : 'file:./local.db';
  return { url: fallbackPath };
}

const config = resolveDbConfig();
const isHttpRemote = config.url.startsWith('libsql://') || config.url.startsWith('https://');
const libsqlMod = isHttpRemote ? await import('@libsql/client/web') : await import('@libsql/client');
const drizzleMod = isHttpRemote ? await import('drizzle-orm/libsql/web') : await import('drizzle-orm/libsql');

export const libsql: Client = libsqlMod.createClient(config);
export const db: LibSQLDatabase<typeof schema> = drizzleMod.drizzle(libsql, { schema });

const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    school_name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    file_hash TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    grade_label TEXT NOT NULL DEFAULT '',
    page_count INTEGER NOT NULL DEFAULT 0,
    page_offset INTEGER NOT NULL DEFAULT 0,
    uploaded_by TEXT REFERENCES teachers(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS book_pages (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    text TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS book_pages_book_idx ON book_pages(book_id, page_number)`,
  `CREATE TABLE IF NOT EXISTS book_topics (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    unit_title TEXT NOT NULL DEFAULT 'Contents',
    title TEXT NOT NULL,
    page_start INTEGER,
    page_end INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS book_topics_book_idx ON book_topics(book_id, sort_order)`,
  `CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    section TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    session_size INTEGER NOT NULL DEFAULT 5,
    book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS classes_teacher_idx ON classes(teacher_id)`,
  `CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    roll_no INTEGER,
    name TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    times_assessed INTEGER NOT NULL DEFAULT 0,
    last_assessed_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS students_class_idx ON students(class_id)`,
  `CREATE TABLE IF NOT EXISTS question_sets (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    plan_date TEXT NOT NULL,
    unit_label TEXT NOT NULL DEFAULT '',
    page_range TEXT NOT NULL DEFAULT '',
    source_text TEXT NOT NULL DEFAULT '',
    used_count INTEGER NOT NULL DEFAULT 0,
    last_used_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS question_sets_class_idx ON question_sets(class_id, used_count)`,
  `CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    set_id TEXT NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
    recall_prompt TEXT NOT NULL,
    reflect_prompt TEXT NOT NULL,
    key_points_json TEXT NOT NULL DEFAULT '[]',
    model_answer TEXT NOT NULL DEFAULT '',
    difficulty INTEGER NOT NULL DEFAULT 2,
    origin TEXT NOT NULL DEFAULT 'teacher',
    approved INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS questions_set_idx ON questions(set_id)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    set_id TEXT REFERENCES question_sets(id) ON DELETE SET NULL,
    target_count INTEGER NOT NULL DEFAULT 5,
    started_at INTEGER NOT NULL,
    ended_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_class_idx ON sessions(class_id)`,
  `CREATE TABLE IF NOT EXISTS responses (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    question_id TEXT REFERENCES questions(id) ON DELETE SET NULL,
    set_id TEXT,
    transcript TEXT NOT NULL DEFAULT '',
    duration_sec INTEGER,
    word_count INTEGER NOT NULL DEFAULT 0,
    filler_count INTEGER NOT NULL DEFAULT 0,
    ai_knowledge INTEGER,
    ai_communication INTEGER,
    teacher_knowledge INTEGER,
    teacher_communication INTEGER,
    confidence TEXT,
    covered_points_json TEXT NOT NULL DEFAULT '[]',
    ai_feedback TEXT,
    tone_analysis TEXT,
    english_excellence TEXT,
    practice_tip TEXT,
    teacher_note TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS responses_session_idx ON responses(session_id)`,
  `CREATE INDEX IF NOT EXISTS responses_student_idx ON responses(student_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS usage_counters (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    reset_at INTEGER NOT NULL
  )`,
];

const SAFE_MIGRATIONS = [
  'ALTER TABLE books ADD COLUMN page_offset INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE responses ADD COLUMN tone_analysis TEXT',
  'ALTER TABLE responses ADD COLUMN english_excellence TEXT',
];

let schemaInitPromise: Promise<void> | null = null;

export async function ensureSchema(): Promise<void> {
  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      // Fast 1-query check for already-initialized databases (avoids 20+ HTTP round-trips on Vercel cold starts).
      try {
        const fastCheck = await libsql.execute(
          "SELECT (SELECT count(*) FROM book_pages WHERE book_id = 'preloaded-tn-10-english') AS p, (SELECT count(*) FROM book_topics WHERE book_id = 'preloaded-tn-10-english') AS t, (SELECT count(*) FROM usage_counters WHERE 0) AS u",
        );
        const row = fastCheck.rows[0];
        if (Number(row?.p ?? 0) === 224 && Number(row?.t ?? 0) === 22) {
          return;
        }
      } catch {
        // Tables or new usage_counters column/table not yet present; run bootstrap below.
      }

      try {
        await libsql.batch(BOOTSTRAP_STATEMENTS, 'deferred');
      } catch {
        for (const sql of BOOTSTRAP_STATEMENTS) {
          await libsql.execute(sql);
        }
      }
      for (const sql of SAFE_MIGRATIONS) {
        try {
          await libsql.execute(sql);
        } catch {
          // Column already exists
        }
      }
      await ensurePreloadedCurriculumBooks(db);
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  return schemaInitPromise;
}
