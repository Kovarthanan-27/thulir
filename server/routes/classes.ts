import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../db/client.js';
import { books, classes, questions, questionSets, responses, sessions, students } from '../db/schema.js';
import { clampSessionSize } from '../../shared/rotation.js';
import { getPreloadedBookIdForClass } from '../../shared/catalog.js';
import { parseRosterText } from '../../shared/roster.js';
import type { ConfidenceLevel, QuestionOrigin } from '../../shared/types.js';
import { asOptionalString, asString, requireOwnedClass } from '../lib/validate.js';
import { enforceClassLimit } from '../lib/rateLimit.js';
import { loadBookBundle } from './books.js';

const classRoutes = new Hono<{ Variables: { teacherId: string } }>();

function safeJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

classRoutes.get('/', async (c) => {
  const teacherId = c.get('teacherId');
  const clsRows = await db
    .select()
    .from(classes)
    .where(eq(classes.teacherId, teacherId))
    .orderBy(desc(classes.createdAt));

  if (!clsRows.length) return c.json({ classes: [] });

  const classIds = clsRows.map((x) => x.id);
  const allStudents = await db.select().from(students).where(inArray(students.classId, classIds));
  const allSets = await db.select().from(questionSets).where(inArray(questionSets.classId, classIds));
  const bookIds = clsRows.map((x) => x.bookId).filter((id): id is string => Boolean(id));
  const allBooks = bookIds.length
    ? await db.select({ id: books.id, title: books.title }).from(books).where(inArray(books.id, bookIds))
    : [];
  const bookTitles = new Map(allBooks.map((b) => [b.id, b.title]));

  const enriched = clsRows.map((cls) => {
    const clsStudents = allStudents.filter((s) => s.classId === cls.id && s.active);
    const clsSets = allSets.filter((s) => s.classId === cls.id);
    return {
      ...cls,
      studentCount: clsStudents.length,
      assessedCount: clsStudents.filter((s) => s.timesAssessed > 0).length,
      unusedSetCount: clsSets.filter((s) => s.usedCount === 0).length,
      totalSetCount: clsSets.length,
      bookTitle: cls.bookId ? bookTitles.get(cls.bookId) ?? null : null,
    };
  });

  return c.json({ classes: enriched });
});

classRoutes.post('/', async (c) => {
  const teacherId = c.get('teacherId');
  const maxClasses = Math.max(5, Number(process.env.MAX_CLASSES_PER_TEACHER) || 25);
  await enforceClassLimit(teacherId, maxClasses);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = asString(body.name, 'Class name', 80);
  const section = asOptionalString(body.section, 24);
  const subject = asString(body.subject, 'Subject', 80);
  const sessionSize = clampSessionSize(
    typeof body.sessionSize === 'number' ? body.sessionSize : Number(body.sessionSize || 5),
  );
  const rosterText = asOptionalString(body.rosterText, 12000);

  const now = Date.now();
  const autoBookId = getPreloadedBookIdForClass(name, subject);
  const classRow = {
    id: randomUUID(),
    teacherId,
    name,
    section,
    subject,
    sessionSize,
    bookId: autoBookId,
    createdAt: now,
  };
  await db.insert(classes).values(classRow);

  const parsedRoster = rosterText ? parseRosterText(rosterText) : [];
  const studentRows = parsedRoster.map((entry, idx) => ({
    id: randomUUID(),
    classId: classRow.id,
    rollNo: entry.rollNo,
    name: entry.name.slice(0, 100),
    active: true,
    timesAssessed: 0,
    lastAssessedAt: null,
    createdAt: now + idx,
  }));

  if (studentRows.length > 0) {
    await db.insert(students).values(studentRows);
  }

  return c.json({ classroom: classRow, students: studentRows }, 201);
});

classRoutes.get('/:id', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('id'), teacherId);

  const book = cls.bookId ? await loadBookBundle(cls.bookId) : null;

  const studentRows = await db
    .select()
    .from(students)
    .where(eq(students.classId, cls.id))
    .orderBy(asc(students.rollNo), asc(students.name));

  const setRows = await db
    .select()
    .from(questionSets)
    .where(eq(questionSets.classId, cls.id))
    .orderBy(asc(questionSets.usedCount), desc(questionSets.planDate), desc(questionSets.createdAt));

  const setIds = setRows.map((s) => s.id);
  const questionRows = setIds.length
    ? await db.select().from(questions).where(inArray(questions.setId, setIds)).orderBy(asc(questions.createdAt))
    : [];

  const sessionRows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.classId, cls.id))
    .orderBy(desc(sessions.startedAt));

  const sessionIds = sessionRows.map((s) => s.id);
  const responseRows = sessionIds.length
    ? await db
        .select()
        .from(responses)
        .where(inArray(responses.sessionId, sessionIds))
        .orderBy(desc(responses.createdAt))
    : [];

  return c.json({
    classroom: cls,
    book,
    students: studentRows,
    questionSets: setRows,
    questions: questionRows.map((q) => ({
      id: q.id,
      setId: q.setId,
      recallPrompt: q.recallPrompt,
      reflectPrompt: q.reflectPrompt,
      keyPoints: safeJsonArray(q.keyPointsJson),
      modelAnswer: q.modelAnswer,
      difficulty: (q.difficulty as 1 | 2 | 3) || 2,
      origin: (q.origin as QuestionOrigin) || 'teacher',
      approved: q.approved,
      createdAt: q.createdAt,
    })),
    sessions: sessionRows,
    responses: responseRows.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      studentId: r.studentId,
      questionId: r.questionId,
      setId: r.setId,
      transcript: r.transcript,
      durationSec: r.durationSec,
      wordCount: r.wordCount,
      fillerCount: r.fillerCount,
      aiKnowledge: r.aiKnowledge,
      aiCommunication: r.aiCommunication,
      teacherKnowledge: r.teacherKnowledge,
      teacherCommunication: r.teacherCommunication,
      confidence: (r.confidence as ConfidenceLevel | null) ?? null,
      coveredPoints: safeJsonArray(r.coveredPointsJson),
      aiFeedback: r.aiFeedback,
      toneAnalysis: r.toneAnalysis,
      englishExcellence: r.englishExcellence,
      practiceTip: r.practiceTip,
      teacherNote: r.teacherNote,
      createdAt: r.createdAt,
    })),
  });
});

classRoutes.patch('/:id', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('id'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const updates: Partial<typeof classes.$inferInsert> = {};
  if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 80);
  if (typeof body.section === 'string') updates.section = body.section.trim().slice(0, 24);
  if (typeof body.subject === 'string' && body.subject.trim()) updates.subject = body.subject.trim().slice(0, 80);
  if (body.sessionSize !== undefined) updates.sessionSize = clampSessionSize(Number(body.sessionSize));

  const nextName = updates.name ?? cls.name;
  const nextSubject = updates.subject ?? cls.subject;
  const autoBookId = getPreloadedBookIdForClass(nextName, nextSubject);
  if (autoBookId && !cls.bookId) updates.bookId = autoBookId;

  if (Object.keys(updates).length > 0) {
    await db.update(classes).set(updates).where(eq(classes.id, cls.id));
  }
  const [updated] = await db.select().from(classes).where(eq(classes.id, cls.id)).limit(1);
  return c.json({ classroom: updated });
});

classRoutes.delete('/:id', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('id'), teacherId);
  await db.delete(classes).where(eq(classes.id, cls.id));
  return c.json({ ok: true });
});

classRoutes.post('/:id/students', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('id'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const entries =
    typeof body.rosterText === 'string'
      ? parseRosterText(body.rosterText)
      : Array.isArray(body.students)
        ? body.students
            .map((item) => {
              const s = item as Record<string, unknown>;
              const name = typeof s.name === 'string' ? s.name.trim() : '';
              const rollNo = typeof s.rollNo === 'number' ? s.rollNo : null;
              return name ? { rollNo, name } : null;
            })
            .filter((x): x is { rollNo: number | null; name: string } => x !== null)
        : [];

  if (!entries.length) {
    throw new HTTPException(400, { message: 'Enter at least one student name.' });
  }

  const now = Date.now();
  const rows = entries.map((e, idx) => ({
    id: randomUUID(),
    classId: cls.id,
    rollNo: e.rollNo,
    name: e.name.slice(0, 100),
    active: true,
    timesAssessed: 0,
    lastAssessedAt: null,
    createdAt: now + idx,
  }));

  await db.insert(students).values(rows);
  return c.json({ students: rows }, 201);
});

classRoutes.patch('/:id/students/:studentId', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('id'), teacherId);
  const studentId = c.req.param('studentId');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const updates: Partial<typeof students.$inferInsert> = {};
  if (typeof body.active === 'boolean') updates.active = body.active;
  if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 100);
  if (body.rollNo === null || typeof body.rollNo === 'number') updates.rollNo = body.rollNo;

  await db
    .update(students)
    .set(updates)
    .where(and(eq(students.id, studentId), eq(students.classId, cls.id)));

  const [updated] = await db
    .select()
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.classId, cls.id)))
    .limit(1);
  if (!updated) throw new HTTPException(404, { message: 'Student not found.' });
  return c.json({ student: updated });
});

classRoutes.delete('/:id/students/:studentId', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('id'), teacherId);
  await db
    .delete(students)
    .where(and(eq(students.id, c.req.param('studentId')), eq(students.classId, cls.id)));
  return c.json({ ok: true });
});

export default classRoutes;
