import { HTTPException } from 'hono/http-exception';
import { eq, and } from 'drizzle-orm';
import { db } from '../db/client.js';
import { classes, questionSets } from '../db/schema.js';

export function asString(val: unknown, label: string, maxLen = 200): string {
  if (typeof val !== 'string' || !val.trim()) {
    throw new HTTPException(400, { message: `${label} is required.` });
  }
  return val.trim().slice(0, maxLen);
}

export function asOptionalString(val: unknown, maxLen = 500): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

export async function requireOwnedClass(classId: string, teacherId: string) {
  const [cls] = await db
    .select()
    .from(classes)
    .where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)))
    .limit(1);
  if (!cls) throw new HTTPException(404, { message: 'Class not found.' });
  return cls;
}

export async function requireOwnedSet(setId: string, teacherId: string) {
  const [row] = await db
    .select({
      set: questionSets,
      ownerId: classes.teacherId,
      className: classes.name,
      subject: classes.subject,
      bookId: classes.bookId,
    })
    .from(questionSets)
    .innerJoin(classes, eq(questionSets.classId, classes.id))
    .where(eq(questionSets.id, setId))
    .limit(1);
  if (!row || row.ownerId !== teacherId) {
    throw new HTTPException(404, { message: 'Question set not found.' });
  }
  return row;
}
