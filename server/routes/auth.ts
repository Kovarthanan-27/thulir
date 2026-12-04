import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../db/client.js';
import { teachers } from '../db/schema.js';
import {
  clearAuthCookie,
  getAuthenticatedTeacherId,
  hashPassword,
  setAuthCookie,
  signSessionToken,
  verifyPassword,
} from '../lib/auth.js';
import {
  assertAuthorizedTeacherAccess,
  enforceBurstLimit,
  getAuthAccessPolicy,
  getClientIp,
} from '../lib/rateLimit.js';
import { asOptionalString, asString } from '../lib/validate.js';

const authRoutes = new Hono();

function publicTeacher(t: typeof teachers.$inferSelect) {
  return {
    id: t.id,
    email: t.email,
    name: t.name,
    schoolName: t.schoolName,
    createdAt: t.createdAt,
  };
}

authRoutes.get('/config', (c) => {
  const policy = getAuthAccessPolicy();
  return c.json({
    accessCodeRequired: policy.accessCodeRequired,
    emailAllowlistEnabled: policy.emailAllowlistEnabled,
  });
});

authRoutes.post('/register', async (c) => {
  enforceBurstLimit(
    `auth:reg:${getClientIp(c)}`,
    15,
    15 * 60_000,
    'Too many sign-up attempts from this network. Please try again in a few minutes.',
  );
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = asString(body.email, 'Email', 160).toLowerCase();
  const password = asString(body.password, 'Password', 120);
  const name = asString(body.name, 'Full name', 120);
  const schoolName = asOptionalString(body.schoolName, 160);
  const accessCode = asOptionalString(body.accessCode, 80);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HTTPException(400, { message: 'Enter a valid email address.' });
  }
  if (password.length < 6) {
    throw new HTTPException(400, { message: 'Password must be at least 6 characters.' });
  }
  assertAuthorizedTeacherAccess(email, accessCode, 'register');

  const [existing] = await db.select().from(teachers).where(eq(teachers.email, email)).limit(1);
  if (existing) {
    throw new HTTPException(409, { message: 'An account with this email already exists. Please sign in.' });
  }

  const row = {
    id: randomUUID(),
    email,
    passwordHash: await hashPassword(password),
    name,
    schoolName,
    createdAt: Date.now(),
  };

  await db.insert(teachers).values(row);
  const token = await signSessionToken(row.id);
  setAuthCookie(c, token);
  return c.json({ teacher: publicTeacher(row) }, 201);
});

authRoutes.post('/login', async (c) => {
  enforceBurstLimit(
    `auth:login:${getClientIp(c)}`,
    25,
    15 * 60_000,
    'Too many login attempts. Please wait a few minutes and try again.',
  );
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = asString(body.email, 'Email', 160).toLowerCase();
  const password = asString(body.password, 'Password', 120);
  const accessCode = asOptionalString(body.accessCode, 80);
  assertAuthorizedTeacherAccess(email, accessCode, 'login');

  const [teacher] = await db.select().from(teachers).where(eq(teachers.email, email)).limit(1);
  if (!teacher || !(await verifyPassword(password, teacher.passwordHash))) {
    throw new HTTPException(401, { message: 'Invalid email or password.' });
  }

  const token = await signSessionToken(teacher.id);
  setAuthCookie(c, token);
  return c.json({ teacher: publicTeacher(teacher) });
});

authRoutes.post('/logout', (c) => {
  clearAuthCookie(c);
  return c.json({ ok: true });
});

authRoutes.get('/me', async (c) => {
  const teacherId = await getAuthenticatedTeacherId(c);
  if (!teacherId) return c.json({ teacher: null }, 200);
  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, teacherId)).limit(1);
  return c.json({ teacher: teacher ? publicTeacher(teacher) : null });
});

export default authRoutes;
