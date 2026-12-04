import { eq, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import {
  CLASS_10_ENGLISH_BOOK_ID,
  CLASS_10_ENGLISH_META,
  CLASS_10_ENGLISH_TOPICS,
} from '../../shared/catalog.js';
import { CLASS_10_ENGLISH_PAGES } from '../../shared/data/class10EnglishBook.js';
import { bookPages, books, bookTopics, classes } from './schema.js';
import type * as schema from './schema.js';

/**
 * Ensures the built-in digitized Class 10 English textbook (224 pages, 22 verified
 * Contents units/lessons) is present in the database with zero manual upload.
 * Also links any existing Class 10 English classes that lack a valid preloaded book.
 */
export async function ensurePreloadedCurriculumBooks(db: LibSQLDatabase<typeof schema>): Promise<void> {
  const [existingBook] = await db
    .select({ id: books.id })
    .from(books)
    .where(eq(books.id, CLASS_10_ENGLISH_BOOK_ID))
    .limit(1);

  const [pageCountRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(bookPages)
    .where(eq(bookPages.bookId, CLASS_10_ENGLISH_BOOK_ID));

  const [topicCountRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(bookTopics)
    .where(eq(bookTopics.bookId, CLASS_10_ENGLISH_BOOK_ID));

  const needsSeed =
    !existingBook ||
    Number(pageCountRow?.count ?? 0) !== CLASS_10_ENGLISH_PAGES.length ||
    Number(topicCountRow?.count ?? 0) !== CLASS_10_ENGLISH_TOPICS.length;

  if (needsSeed) {
    if (!existingBook) {
      await db.insert(books).values({
        id: CLASS_10_ENGLISH_META.id,
        fileHash: CLASS_10_ENGLISH_META.fileHash,
        title: CLASS_10_ENGLISH_META.title,
        subject: CLASS_10_ENGLISH_META.subject,
        gradeLabel: CLASS_10_ENGLISH_META.gradeLabel,
        pageCount: CLASS_10_ENGLISH_PAGES.length,
        pageOffset: CLASS_10_ENGLISH_META.pageOffset,
        uploadedBy: null,
        createdAt: CLASS_10_ENGLISH_META.createdAt,
      });
    } else {
      await db
        .update(books)
        .set({
          title: CLASS_10_ENGLISH_META.title,
          subject: CLASS_10_ENGLISH_META.subject,
          gradeLabel: CLASS_10_ENGLISH_META.gradeLabel,
          pageCount: CLASS_10_ENGLISH_PAGES.length,
          pageOffset: CLASS_10_ENGLISH_META.pageOffset,
        })
        .where(eq(books.id, CLASS_10_ENGLISH_BOOK_ID));
    }

    if (Number(topicCountRow?.count ?? 0) !== CLASS_10_ENGLISH_TOPICS.length) {
      await db.delete(bookTopics).where(eq(bookTopics.bookId, CLASS_10_ENGLISH_BOOK_ID));
      await db.insert(bookTopics).values(
        CLASS_10_ENGLISH_TOPICS.map((t) => ({
          id: t.id,
          bookId: CLASS_10_ENGLISH_BOOK_ID,
          unitTitle: t.unitTitle,
          title: t.title,
          pageStart: t.pageStart,
          pageEnd: t.pageEnd,
          sortOrder: t.sortOrder,
        })),
      );
    }

    if (Number(pageCountRow?.count ?? 0) !== CLASS_10_ENGLISH_PAGES.length) {
      await db.delete(bookPages).where(eq(bookPages.bookId, CLASS_10_ENGLISH_BOOK_ID));
      const chunkSize = 56;
      for (let i = 0; i < CLASS_10_ENGLISH_PAGES.length; i += chunkSize) {
        const chunk = CLASS_10_ENGLISH_PAGES.slice(i, i + chunkSize);
        await db.insert(bookPages).values(
          chunk.map((p) => ({
            id: `${CLASS_10_ENGLISH_BOOK_ID}-p-${p.pageNumber}`,
            bookId: CLASS_10_ENGLISH_BOOK_ID,
            pageNumber: p.pageNumber,
            text: p.text,
          })),
        );
      }
    }
  }

  // Self-heal any unlinked Class 10 English class in local databases
  const unlinkedClass10 = await db
    .select({ id: classes.id, name: classes.name, subject: classes.subject, bookId: classes.bookId })
    .from(classes);

  for (const row of unlinkedClass10) {
    const is10 = /\b10\b/.test(row.name.toLowerCase());
    const isEng = row.subject.trim().toLowerCase() === 'english';
    if (is10 && isEng && !row.bookId) {
      await db
        .update(classes)
        .set({ bookId: CLASS_10_ENGLISH_BOOK_ID })
        .where(eq(classes.id, row.id));
    }
  }
}
