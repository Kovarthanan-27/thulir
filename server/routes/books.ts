import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { asc, desc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../db/client.js';
import { bookPages, books, bookTopics, classes } from '../db/schema.js';
import { extractBookTocWithAi } from '../lib/ai.js';
import { asOptionalString, asString, requireOwnedClass } from '../lib/validate.js';

const bookRoutes = new Hono<{ Variables: { teacherId: string } }>();

export async function loadBookBundle(bookId: string) {
  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
  if (!book) return null;
  const topics = await db
    .select()
    .from(bookTopics)
    .where(eq(bookTopics.bookId, book.id))
    .orderBy(asc(bookTopics.sortOrder));
  const pages = await db
    .select({ pageNumber: bookPages.pageNumber, text: bookPages.text })
    .from(bookPages)
    .where(eq(bookPages.bookId, book.id))
    .orderBy(asc(bookPages.pageNumber));
  return { book, topics, pages };
}

bookRoutes.get('/books', async (c) => {
  const list = await db
    .select({
      id: books.id,
      fileHash: books.fileHash,
      title: books.title,
      subject: books.subject,
      gradeLabel: books.gradeLabel,
      pageCount: books.pageCount,
      pageOffset: books.pageOffset,
      uploadedBy: books.uploadedBy,
      createdAt: books.createdAt,
    })
    .from(books)
    .orderBy(desc(books.createdAt))
    .limit(50);
  return c.json({ books: list });
});

bookRoutes.post('/books/lookup', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const fileHash = asString(body.fileHash, 'fileHash', 128);
  const [existing] = await db.select().from(books).where(eq(books.fileHash, fileHash)).limit(1);
  if (!existing) return c.json({ book: null });
  const bundle = await loadBookBundle(existing.id);
  return c.json(bundle);
});

bookRoutes.post('/books', async (c) => {
  const teacherId = c.get('teacherId');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const fileHash = asString(body.fileHash, 'fileHash', 128);
  const title = asString(body.title, 'Book title', 160);
  const subject = asOptionalString(body.subject, 80);
  const gradeLabel = asOptionalString(body.gradeLabel, 60);
  const classId = typeof body.classId === 'string' && body.classId.trim() ? body.classId.trim() : null;

  const [existing] = await db.select().from(books).where(eq(books.fileHash, fileHash)).limit(1);
  if (existing) {
    if (classId) {
      await requireOwnedClass(classId, teacherId);
      await db.update(classes).set({ bookId: existing.id }).where(eq(classes.id, classId));
    }
    const bundle = await loadBookBundle(existing.id);
    return c.json({ ...bundle, reused: true, tocSource: 'cached' }, 200);
  }

  const rawPages = Array.isArray(body.pages) ? body.pages : [];
  if (!rawPages.length) {
    throw new HTTPException(400, { message: 'Book has no readable text pages.' });
  }

  const bookId = randomUUID();
  const now = Date.now();
  const cleanPages = rawPages
    .map((p, idx) => {
      const obj = p as Record<string, unknown>;
      const pageNumber = typeof obj.pageNumber === 'number' ? Math.max(1, Math.round(obj.pageNumber)) : idx + 1;
      const text = typeof obj.text === 'string' ? obj.text.slice(0, 12000) : '';
      return { id: randomUUID(), bookId, pageNumber, text };
    })
    .slice(0, 500);

  // Extract clean Units/Topics & printed-to-PDF pageOffset via AI (or smart Contents fallback)
  const clientOutline = Array.isArray(body.outlineTopics) ? body.outlineTopics : [];
  let finalTopics: { unitTitle: string; title: string; pageStart: number | null; pageEnd: number | null }[] = [];
  let pageOffset = 0;
  let tocSource = 'outline';

  if (clientOutline.length >= 3) {
    finalTopics = clientOutline
      .map((t) => {
        const obj = t as Record<string, unknown>;
        return {
          unitTitle: typeof obj.unitTitle === 'string' ? obj.unitTitle : 'Contents',
          title: typeof obj.title === 'string' ? obj.title : '',
          pageStart: typeof obj.pageStart === 'number' ? obj.pageStart : null,
          pageEnd: typeof obj.pageEnd === 'number' ? obj.pageEnd : null,
        };
      })
      .filter((t) => t.title.trim().length > 0);
  } else {
    const extracted = await extractBookTocWithAi({ pages: cleanPages, title, subject });
    finalTopics = extracted.topics;
    pageOffset = extracted.pageOffset;
    tocSource = extracted.source;
  }

  await db.insert(books).values({
    id: bookId,
    fileHash,
    title,
    subject,
    gradeLabel,
    pageCount: cleanPages.length,
    pageOffset,
    uploadedBy: teacherId,
    createdAt: now,
  });

  for (let i = 0; i < cleanPages.length; i += 50) {
    await db.insert(bookPages).values(cleanPages.slice(i, i + 50));
  }

  const cleanTopicRows = finalTopics.slice(0, 100).map((t, idx) => ({
    id: randomUUID(),
    bookId,
    unitTitle: t.unitTitle.slice(0, 100),
    title: t.title.slice(0, 140),
    pageStart: t.pageStart,
    pageEnd: t.pageEnd,
    sortOrder: idx,
  }));

  if (cleanTopicRows.length > 0) {
    for (let i = 0; i < cleanTopicRows.length; i += 50) {
      await db.insert(bookTopics).values(cleanTopicRows.slice(i, i + 50));
    }
  }

  if (classId) {
    await requireOwnedClass(classId, teacherId);
    await db.update(classes).set({ bookId }).where(eq(classes.id, classId));
  }

  const bundle = await loadBookBundle(bookId);
  return c.json({ ...bundle, reused: false, tocSource }, 201);
});

/** Re-parse an already uploaded book's index using AI / enhanced Contents parser. */
bookRoutes.post('/books/:bookId/reparse', async (c) => {
  const bookId = c.req.param('bookId');
  const bundle = await loadBookBundle(bookId);
  if (!bundle) throw new HTTPException(404, { message: 'Book not found.' });

  const extracted = await extractBookTocWithAi({
    pages: bundle.pages,
    title: bundle.book.title,
    subject: bundle.book.subject,
  });

  await db.update(books).set({ pageOffset: extracted.pageOffset }).where(eq(books.id, bookId));
  await db.delete(bookTopics).where(eq(bookTopics.bookId, bookId));

  const rows = extracted.topics.slice(0, 100).map((t, idx) => ({
    id: randomUUID(),
    bookId,
    unitTitle: t.unitTitle.slice(0, 100),
    title: t.title.slice(0, 140),
    pageStart: t.pageStart,
    pageEnd: t.pageEnd,
    sortOrder: idx,
  }));
  if (rows.length > 0) {
    for (let i = 0; i < rows.length; i += 50) {
      await db.insert(bookTopics).values(rows.slice(i, i + 50));
    }
  }

  const updated = await loadBookBundle(bookId);
  return c.json({ ...updated, tocSource: extracted.source });
});

bookRoutes.post('/classes/:classId/book', async (c) => {
  const teacherId = c.get('teacherId');
  const cls = await requireOwnedClass(c.req.param('classId'), teacherId);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const bookId = typeof body.bookId === 'string' && body.bookId.trim() ? body.bookId.trim() : null;

  if (bookId) {
    const [exists] = await db.select({ id: books.id }).from(books).where(eq(books.id, bookId)).limit(1);
    if (!exists) throw new HTTPException(404, { message: 'Book not found.' });
  }

  await db.update(classes).set({ bookId }).where(eq(classes.id, cls.id));
  const bundle = bookId ? await loadBookBundle(bookId) : null;
  return c.json({ book: bundle });
});

export default bookRoutes;
