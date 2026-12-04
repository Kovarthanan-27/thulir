import { integer, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';

export const teachers = sqliteTable('teachers', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  schoolName: text('school_name').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

export const books = sqliteTable('books', {
  id: text('id').primaryKey(),
  fileHash: text('file_hash').notNull().unique(),
  title: text('title').notNull(),
  subject: text('subject').notNull().default(''),
  gradeLabel: text('grade_label').notNull().default(''),
  pageCount: integer('page_count').notNull().default(0),
  pageOffset: integer('page_offset').notNull().default(0),
  uploadedBy: text('uploaded_by').references(() => teachers.id, { onDelete: 'set null' }),
  createdAt: integer('created_at').notNull(),
});

export const bookPages = sqliteTable(
  'book_pages',
  {
    id: text('id').primaryKey(),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    pageNumber: integer('page_number').notNull(),
    text: text('text').notNull().default(''),
  },
  (t) => [index('book_pages_book_idx').on(t.bookId, t.pageNumber)],
);

export const bookTopics = sqliteTable(
  'book_topics',
  {
    id: text('id').primaryKey(),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    unitTitle: text('unit_title').notNull().default('Contents'),
    title: text('title').notNull(),
    pageStart: integer('page_start'),
    pageEnd: integer('page_end'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('book_topics_book_idx').on(t.bookId, t.sortOrder)],
);

export const classes = sqliteTable(
  'classes',
  {
    id: text('id').primaryKey(),
    teacherId: text('teacher_id')
      .notNull()
      .references(() => teachers.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    section: text('section').notNull().default(''),
    subject: text('subject').notNull(),
    sessionSize: integer('session_size').notNull().default(5),
    bookId: text('book_id').references(() => books.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('classes_teacher_idx').on(t.teacherId)],
);

export const students = sqliteTable(
  'students',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    rollNo: integer('roll_no'),
    name: text('name').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    timesAssessed: integer('times_assessed').notNull().default(0),
    lastAssessedAt: integer('last_assessed_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('students_class_idx').on(t.classId)],
);

export const questionSets = sqliteTable(
  'question_sets',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    planDate: text('plan_date').notNull(),
    unitLabel: text('unit_label').notNull().default(''),
    pageRange: text('page_range').notNull().default(''),
    sourceText: text('source_text').notNull().default(''),
    usedCount: integer('used_count').notNull().default(0),
    lastUsedAt: integer('last_used_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('question_sets_class_idx').on(t.classId, t.usedCount)],
);

export const questions = sqliteTable(
  'questions',
  {
    id: text('id').primaryKey(),
    setId: text('set_id')
      .notNull()
      .references(() => questionSets.id, { onDelete: 'cascade' }),
    recallPrompt: text('recall_prompt').notNull(),
    reflectPrompt: text('reflect_prompt').notNull(),
    keyPointsJson: text('key_points_json').notNull().default('[]'),
    modelAnswer: text('model_answer').notNull().default(''),
    difficulty: integer('difficulty').notNull().default(2),
    origin: text('origin').notNull().default('teacher'),
    approved: integer('approved', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('questions_set_idx').on(t.setId)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    setId: text('set_id').references(() => questionSets.id, { onDelete: 'set null' }),
    targetCount: integer('target_count').notNull().default(5),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
  },
  (t) => [index('sessions_class_idx').on(t.classId)],
);

export const responses = sqliteTable(
  'responses',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    questionId: text('question_id').references(() => questions.id, { onDelete: 'set null' }),
    setId: text('set_id'),
    transcript: text('transcript').notNull().default(''),
    durationSec: integer('duration_sec'),
    wordCount: integer('word_count').notNull().default(0),
    fillerCount: integer('filler_count').notNull().default(0),
    aiKnowledge: integer('ai_knowledge'),
    aiCommunication: integer('ai_communication'),
    teacherKnowledge: integer('teacher_knowledge'),
    teacherCommunication: integer('teacher_communication'),
    confidence: text('confidence'),
    coveredPointsJson: text('covered_points_json').notNull().default('[]'),
    aiFeedback: text('ai_feedback'),
    toneAnalysis: text('tone_analysis'),
    englishExcellence: text('english_excellence'),
    practiceTip: text('practice_tip'),
    teacherNote: text('teacher_note'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('responses_session_idx').on(t.sessionId),
    index('responses_student_idx').on(t.studentId, t.createdAt),
  ],
);

export const usageCounters = sqliteTable('usage_counters', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  resetAt: integer('reset_at').notNull(),
});
