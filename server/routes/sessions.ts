import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { and, asc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../db/client.js';
import { bookPages, books, classes, questionSets, responses, sessions, students } from '../db/schema.js';
import { clampSessionSize } from '../../shared/rotation.js';
import { clampScore, computeSpeechMetrics } from '../../shared/scoring.js';
import { collectPagesExcerpt } from '../../shared/syllabus.js';
import type { ConfidenceLevel } from '../../shared/types.js';
import { evaluateSpokenResponse } from '../lib/ai.js';
import { enforceBurstLimit } from '../lib/rateLimit.js';
import { requireOwnedClass } from '../lib/validate.js';

const sessionRoutes = new Hono<{ Variables: { teacherId: string } }>();
const CONFIDENCE_LEVELS = new Set<ConfidenceLevel>(['hesitant', 'steady', 'confident']);

async function requireOwnedSession(sessionId: string, teacherId: string) {
  const [row] = await db
    .select({ session: sessions, ownerId: classes.teacherId })
    .from(sessions)
    .innerJoin(classes, eq(sessions.classId, classes.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row || row.ownerId !== teacherId) {
    throw new HTTPException(404, { message: 'Session not found.' });
  }
  return row.session;
}

async function saveResponseRow(session: typeof sessions.$inferSelect, body: Record<string, unknown>) {
  const responseId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : randomUUID();
  const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
  if (!studentId) throw new HTTPException(400, { message: 'studentId is required.' });

  const [studentRow] = await db
    .select()
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.classId, session.classId)))
    .limit(1);
  if (!studentRow) throw new HTTPException(404, { message: 'Student does not belong to this class.' });

  const [existing] = await db.select({ id: responses.id }).from(responses).where(eq(responses.id, responseId)).limit(1);
  if (existing) return existing.id;

  const priorSessionResponses = await db
    .select({ id: responses.id })
    .from(responses)
    .where(eq(responses.sessionId, session.id))
    .limit(1);

  const transcript = typeof body.transcript === 'string' ? body.transcript.trim().slice(0, 3000) : '';
  const durationSec = typeof body.durationSec === 'number' ? Math.max(0, Math.round(body.durationSec)) : null;
  const metrics = computeSpeechMetrics(transcript, durationSec);
  const createdAt = typeof body.createdAt === 'number' ? body.createdAt : Date.now();
  const setId = typeof body.setId === 'string' && body.setId ? body.setId : session.setId;

  const row = {
    id: responseId,
    sessionId: session.id,
    studentId,
    questionId: typeof body.questionId === 'string' && body.questionId ? body.questionId : null,
    setId: setId ?? null,
    transcript,
    durationSec,
    wordCount: typeof body.wordCount === 'number' ? body.wordCount : metrics.wordCount,
    fillerCount: typeof body.fillerCount === 'number' ? body.fillerCount : metrics.fillerCount,
    aiKnowledge: typeof body.aiKnowledge === 'number' ? clampScore(body.aiKnowledge) : null,
    aiCommunication: typeof body.aiCommunication === 'number' ? clampScore(body.aiCommunication) : null,
    teacherKnowledge: typeof body.teacherKnowledge === 'number' ? clampScore(body.teacherKnowledge) : null,
    teacherCommunication: typeof body.teacherCommunication === 'number' ? clampScore(body.teacherCommunication) : null,
    confidence: CONFIDENCE_LEVELS.has(body.confidence as ConfidenceLevel) ? (body.confidence as string) : null,
    coveredPointsJson: JSON.stringify(Array.isArray(body.coveredPoints) ? body.coveredPoints.map(String).slice(0, 8) : []),
    aiFeedback: typeof body.aiFeedback === 'string' ? body.aiFeedback.slice(0, 400) : null,
    toneAnalysis: typeof body.toneAnalysis === 'string' ? body.toneAnalysis.slice(0, 260) : null,
    englishExcellence: typeof body.englishExcellence === 'string' ? body.englishExcellence.slice(0, 260) : null,
    practiceTip: typeof body.practiceTip === 'string' ? body.practiceTip.slice(0, 300) : null,
    teacherNote: typeof body.teacherNote === 'string' ? body.teacherNote.trim().slice(0, 300) || null : null,
    createdAt,
  };

  await db.insert(responses).values(row);
  await db
    .update(students)
    .set({
      timesAssessed: sql`${students.timesAssessed} + 1`,
      lastAssessedAt: createdAt,
    })
    .where(eq(students.id, studentId));

  if (setId && priorSessionResponses.length === 0) {
    await db
      .update(questionSets)
      .set({
        usedCount: sql`${questionSets.usedCount} + 1`,
        lastUsedAt: createdAt,
      })
      .where(eq(questionSets.id, setId));
  }

  return row.id;
}

sessionRoutes.post('/classes/:classId/sessions', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('classId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : randomUUID();
  const [existing] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
  if (existing) return c.json({ session: existing });

  const setId = typeof body.setId === 'string' && body.setId.trim() ? body.setId.trim() : null;
  const targetCount = clampSessionSize(typeof body.targetCount === 'number' ? body.targetCount : cls.sessionSize);
  const startedAt = typeof body.startedAt === 'number' ? body.startedAt : Date.now();

  const row = {
    id,
    classId: cls.id,
    setId,
    targetCount,
    startedAt,
    endedAt: typeof body.endedAt === 'number' ? body.endedAt : null,
  };
  await db.insert(sessions).values(row);
  return c.json({ session: row }, 201);
});

sessionRoutes.post('/sessions/:sessionId/responses', async (c) => {
  const teacherId = c.get('teacherId');
  const session = await requireOwnedSession(c.req.param('sessionId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = await saveResponseRow(session, body);
  return c.json({ id }, 201);
});

sessionRoutes.patch('/sessions/:sessionId/finish', async (c) => {
  const teacherId = c.get('teacherId');
  const session = await requireOwnedSession(c.req.param('sessionId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const endedAt = typeof body.endedAt === 'number' ? body.endedAt : Date.now();
  await db.update(sessions).set({ endedAt }).where(eq(sessions.id, session.id));
  return c.json({ ok: true, endedAt });
});

sessionRoutes.post('/ai/evaluate', async (c) => {
  const teacherId = c.get('teacherId');
  enforceBurstLimit(`ai:eval:${teacherId}`, 60, 15 * 60_000, 'Too many evaluation requests. Pause briefly before continuing.');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const classId = typeof body.classId === 'string' ? body.classId : '';
  const setId = typeof body.setId === 'string' ? body.setId : '';
  const cls = await requireOwnedClass(classId, teacherId);

  let topicTitle = cls.subject;
  let bookText = '';

  if (setId) {
    const [setRow] = await db.select().from(questionSets).where(eq(questionSets.id, setId)).limit(1);
    if (setRow) {
      topicTitle = setRow.title;
      bookText = setRow.sourceText;
      if (!bookText && setRow.pageRange && cls.bookId) {
        const [book] = await db.select({ pageOffset: books.pageOffset }).from(books).where(eq(books.id, cls.bookId)).limit(1);
        const pages = await db
          .select({ pageNumber: bookPages.pageNumber, text: bookPages.text })
          .from(bookPages)
          .where(eq(bookPages.bookId, cls.bookId))
          .orderBy(asc(bookPages.pageNumber));
        bookText = collectPagesExcerpt(pages, setRow.pageRange, 5000, book?.pageOffset ?? 0);
      }
    }
  }

  const evaluation = await evaluateSpokenResponse({
    subject: cls.subject,
    className: cls.name,
    topicTitle,
    bookText,
    recallPrompt: typeof body.recallPrompt === 'string' ? body.recallPrompt : '',
    reflectPrompt: typeof body.reflectPrompt === 'string' ? body.reflectPrompt : '',
    keyPoints: Array.isArray(body.keyPoints) ? body.keyPoints.map(String) : [],
    modelAnswer: typeof body.modelAnswer === 'string' ? body.modelAnswer : '',
    transcript: typeof body.transcript === 'string' ? body.transcript : '',
    durationSec: typeof body.durationSec === 'number' ? body.durationSec : null,
    teacherId,
  });

  return c.json(evaluation);
});

sessionRoutes.post('/sync', async (c) => {
  const teacherId = c.get('teacherId');
  const body = (await c.req.json().catch(() => ({}))) as {
    sessions?: Array<Record<string, unknown>>;
    responses?: Array<Record<string, unknown>>;
    finishSessions?: Array<{ sessionId: string; endedAt: number }>;
  };

  let syncedSessions = 0;
  let syncedResponses = 0;

  for (const s of body.sessions ?? []) {
    const classId = typeof s.classId === 'string' ? s.classId : '';
    const id = typeof s.id === 'string' ? s.id : '';
    if (!classId || !id) continue;
    const cls = await requireOwnedClass(classId, teacherId);
    const [existing] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.id, id)).limit(1);
    if (!existing) {
      await db.insert(sessions).values({
        id,
        classId: cls.id,
        setId: typeof s.setId === 'string' && s.setId ? s.setId : null,
        targetCount: clampSessionSize(typeof s.targetCount === 'number' ? s.targetCount : cls.sessionSize),
        startedAt: typeof s.startedAt === 'number' ? s.startedAt : Date.now(),
        endedAt: typeof s.endedAt === 'number' ? s.endedAt : null,
      });
      syncedSessions++;
    }
  }

  for (const r of body.responses ?? []) {
    const sessionId = typeof r.sessionId === 'string' ? r.sessionId : '';
    if (!sessionId) continue;
    const session = await requireOwnedSession(sessionId, teacherId);
    await saveResponseRow(session, r);
    syncedResponses++;
  }

  for (const fin of body.finishSessions ?? []) {
    if (!fin.sessionId) continue;
    const session = await requireOwnedSession(fin.sessionId, teacherId);
    await db.update(sessions).set({ endedAt: fin.endedAt || Date.now() }).where(eq(sessions.id, session.id));
  }

  return c.json({ ok: true, syncedSessions, syncedResponses });
});

export default sessionRoutes;
