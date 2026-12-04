import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { asc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../db/client.js';
import { bookPages, books, bookTopics, classes, questions, questionSets } from '../db/schema.js';
import { findMatchingTopicPageRange } from '../../shared/catalog.js';
import { collectPagesExcerpt } from '../../shared/syllabus.js';
import { generateRecallReflectQuestions } from '../lib/ai.js';
import { enforceBurstLimit } from '../lib/rateLimit.js';
import { asOptionalString, asString, requireOwnedSet } from '../lib/validate.js';

const questionRoutes = new Hono<{ Variables: { teacherId: string } }>();

function serializeQuestion(row: typeof questions.$inferSelect) {
  let keyPoints: string[] = [];
  try {
    const parsed = JSON.parse(row.keyPointsJson);
    if (Array.isArray(parsed)) keyPoints = parsed.map(String);
  } catch {
    keyPoints = [];
  }
  return {
    id: row.id,
    setId: row.setId,
    recallPrompt: row.recallPrompt,
    reflectPrompt: row.reflectPrompt,
    keyPoints,
    modelAnswer: row.modelAnswer,
    difficulty: (row.difficulty as 1 | 2 | 3) || 2,
    origin: (row.origin as 'ai' | 'teacher') || 'teacher',
    approved: row.approved,
    createdAt: row.createdAt,
  };
}

async function requireOwnedQuestion(questionId: string, teacherId: string) {
  const [row] = await db
    .select({ question: questions, ownerId: classes.teacherId })
    .from(questions)
    .innerJoin(questionSets, eq(questions.setId, questionSets.id))
    .innerJoin(classes, eq(questionSets.classId, classes.id))
    .where(eq(questions.id, questionId))
    .limit(1);
  if (!row || row.ownerId !== teacherId) {
    throw new HTTPException(404, { message: 'Question not found.' });
  }
  return row.question;
}

questionRoutes.post('/sets/:setId/generate', async (c) => {
  const teacherId = c.get('teacherId');
  enforceBurstLimit(`ai:gen:${teacherId}`, 30, 15 * 60_000, 'AI question generation limit reached. Wait a few minutes or write questions manually.');
  const { set, className, subject, bookId } = await requireOwnedSet(c.req.param('setId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const count = Math.max(1, Math.min(6, Number(body.count) || 3));
  const teacherHint = asOptionalString(body.teacherHint, 300);

  let effectivePageRange = set.pageRange;
  let sourceText = set.sourceText;

  if (bookId && (!sourceText || (!sourceText.includes('(Printed p.') && effectivePageRange))) {
    const [book] = await db.select({ pageOffset: books.pageOffset }).from(books).where(eq(books.id, bookId)).limit(1);
    if (!effectivePageRange) {
      const topics = await db
        .select({
          unitTitle: bookTopics.unitTitle,
          title: bookTopics.title,
          pageStart: bookTopics.pageStart,
          pageEnd: bookTopics.pageEnd,
        })
        .from(bookTopics)
        .where(eq(bookTopics.bookId, bookId));
      effectivePageRange = findMatchingTopicPageRange(topics, set.title, set.unitLabel);
    }
    if (effectivePageRange) {
      const pages = await db
        .select({ pageNumber: bookPages.pageNumber, text: bookPages.text })
        .from(bookPages)
        .where(eq(bookPages.bookId, bookId))
        .orderBy(asc(bookPages.pageNumber));
      const refreshed = collectPagesExcerpt(pages, effectivePageRange, 12000, book?.pageOffset ?? 0);
      if (refreshed) sourceText = refreshed;
    }
  }

  const existing = await db.select().from(questions).where(eq(questions.setId, set.id));
  const { questions: generated, source } = await generateRecallReflectQuestions({
    subject,
    className,
    topicTitle: set.title,
    unitLabel: set.unitLabel,
    pageRange: effectivePageRange,
    sourceText,
    teacherHint,
    count,
    alreadyHave: existing.map((q) => q.recallPrompt),
    teacherId,
  });

  const now = Date.now();
  const rows = generated.map((g, idx) => ({
    id: randomUUID(),
    setId: set.id,
    recallPrompt: g.recallPrompt,
    reflectPrompt: g.reflectPrompt,
    keyPointsJson: JSON.stringify(g.keyPoints),
    modelAnswer: g.modelAnswer,
    difficulty: g.difficulty,
    origin: 'ai' as const,
    approved: false,
    createdAt: now + idx,
  }));

  if (rows.length > 0) await db.insert(questions).values(rows);
  return c.json({ questions: rows.map(serializeQuestion), source }, 201);
});

questionRoutes.post('/sets/:setId/questions', async (c) => {
  const teacherId = c.get('teacherId');
  const { set } = await requireOwnedSet(c.req.param('setId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const recallPrompt = asString(body.recallPrompt, 'Recall question', 500);
  const reflectPrompt =
    asOptionalString(body.reflectPrompt, 500) || 'Explain this in your own words with one everyday example.';
  const keyPoints = Array.isArray(body.keyPoints)
    ? body.keyPoints.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 6)
    : [];
  const modelAnswer = asOptionalString(body.modelAnswer, 1000);
  const difficulty = [1, 2, 3].includes(Number(body.difficulty)) ? Number(body.difficulty) : 2;
  const approved = typeof body.approved === 'boolean' ? body.approved : true;

  const row = {
    id: randomUUID(),
    setId: set.id,
    recallPrompt,
    reflectPrompt,
    keyPointsJson: JSON.stringify(keyPoints),
    modelAnswer,
    difficulty,
    origin: 'teacher',
    approved,
    createdAt: Date.now(),
  };

  await db.insert(questions).values(row);
  return c.json({ question: serializeQuestion(row) }, 201);
});

questionRoutes.patch('/questions/:questionId', async (c) => {
  const teacherId = c.get('teacherId');
  const existing = await requireOwnedQuestion(c.req.param('questionId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const updates: Partial<typeof questions.$inferInsert> = {};
  if (typeof body.recallPrompt === 'string' && body.recallPrompt.trim()) {
    updates.recallPrompt = body.recallPrompt.trim().slice(0, 500);
  }
  if (typeof body.reflectPrompt === 'string') {
    updates.reflectPrompt = body.reflectPrompt.trim().slice(0, 500);
  }
  if (Array.isArray(body.keyPoints)) {
    updates.keyPointsJson = JSON.stringify(
      body.keyPoints.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 6),
    );
  }
  if (typeof body.modelAnswer === 'string') {
    updates.modelAnswer = body.modelAnswer.trim().slice(0, 1000);
  }
  if ([1, 2, 3].includes(Number(body.difficulty))) {
    updates.difficulty = Number(body.difficulty);
  }
  if (typeof body.approved === 'boolean') {
    updates.approved = body.approved;
  }

  if (Object.keys(updates).length > 0) {
    await db.update(questions).set(updates).where(eq(questions.id, existing.id));
  }
  const [updated] = await db.select().from(questions).where(eq(questions.id, existing.id)).limit(1);
  return c.json({ question: serializeQuestion(updated) });
});

questionRoutes.delete('/questions/:questionId', async (c) => {
  const teacherId = c.get('teacherId');
  const existing = await requireOwnedQuestion(c.req.param('questionId'), teacherId);
  await db.delete(questions).where(eq(questions.id, existing.id));
  return c.json({ ok: true });
});

export default questionRoutes;
