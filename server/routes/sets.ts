import { Hono } from 'hono';
import { asc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../db/client.js';
import { bookPages, books, bookTopics, questionSets } from '../db/schema.js';
import { findMatchingTopicPageRange } from '../../shared/catalog.js';
import { collectPagesExcerpt } from '../../shared/syllabus.js';
import { todayIsoDate } from '../../shared/types.js';
import { asOptionalString, asString, requireOwnedClass, requireOwnedSet } from '../lib/validate.js';

const setRoutes = new Hono<{ Variables: { teacherId: string } }>();

setRoutes.post('/classes/:classId/sets', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('classId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const title = asString(body.title, 'Topic or set name', 140);
  const planDate = asOptionalString(body.planDate, 20) || todayIsoDate();
  const unitLabel = asOptionalString(body.unitLabel, 100);
  let pageRange = asOptionalString(body.pageRange, 60);
  let sourceText = asOptionalString(body.sourceText, 12500);

  if (!pageRange && cls.bookId) {
    const topics = await db
      .select({
        unitTitle: bookTopics.unitTitle,
        title: bookTopics.title,
        pageStart: bookTopics.pageStart,
        pageEnd: bookTopics.pageEnd,
      })
      .from(bookTopics)
      .where(eq(bookTopics.bookId, cls.bookId));
    pageRange = findMatchingTopicPageRange(topics, title, unitLabel);
  }

  if (!sourceText && pageRange && cls.bookId) {
    const [book] = await db.select({ pageOffset: books.pageOffset }).from(books).where(eq(books.id, cls.bookId)).limit(1);
    const pages = await db
      .select({ pageNumber: bookPages.pageNumber, text: bookPages.text })
      .from(bookPages)
      .where(eq(bookPages.bookId, cls.bookId))
      .orderBy(asc(bookPages.pageNumber));
    sourceText = collectPagesExcerpt(pages, pageRange, 12000, book?.pageOffset ?? 0);
  }

  const row = {
    id: randomUUID(),
    classId: cls.id,
    title,
    planDate,
    unitLabel,
    pageRange,
    sourceText,
    usedCount: 0,
    lastUsedAt: null,
    createdAt: Date.now(),
  };

  await db.insert(questionSets).values(row);
  return c.json({ set: row }, 201);
});

setRoutes.patch('/sets/:setId', async (c) => {
  const teacherId = c.get('teacherId');
  const { set, bookId } = await requireOwnedSet(c.req.param('setId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const updates: Partial<typeof questionSets.$inferInsert> = {};
  if (typeof body.title === 'string' && body.title.trim()) updates.title = body.title.trim().slice(0, 140);
  if (typeof body.planDate === 'string' && body.planDate.trim()) updates.planDate = body.planDate.trim().slice(0, 20);
  if (typeof body.unitLabel === 'string') updates.unitLabel = body.unitLabel.trim().slice(0, 100);
  if (typeof body.pageRange === 'string') updates.pageRange = body.pageRange.trim().slice(0, 60);
  if (typeof body.sourceText === 'string') updates.sourceText = body.sourceText.trim().slice(0, 8500);

  if (updates.pageRange && !updates.sourceText && bookId) {
    const [book] = await db.select({ pageOffset: books.pageOffset }).from(books).where(eq(books.id, bookId)).limit(1);
    const pages = await db
      .select({ pageNumber: bookPages.pageNumber, text: bookPages.text })
      .from(bookPages)
      .where(eq(bookPages.bookId, bookId))
      .orderBy(asc(bookPages.pageNumber));
    updates.sourceText = collectPagesExcerpt(pages, updates.pageRange, 8000, book?.pageOffset ?? 0);
  }

  if (Object.keys(updates).length > 0) {
    await db.update(questionSets).set(updates).where(eq(questionSets.id, set.id));
  }
  const [updated] = await db.select().from(questionSets).where(eq(questionSets.id, set.id)).limit(1);
  return c.json({ set: updated });
});

setRoutes.delete('/sets/:setId', async (c) => {
  const teacherId = c.get('teacherId');
  const { set } = await requireOwnedSet(c.req.param('setId'), teacherId);
  await db.delete(questionSets).where(eq(questionSets.id, set.id));
  return c.json({ ok: true });
});

export default setRoutes;
