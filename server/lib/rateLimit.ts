import { timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { eq, sql } from 'drizzle-orm';
import { db, libsql } from '../db/client.js';
import { usageCounters } from '../db/schema.js';

const burstWindows = new Map<string, number[]>();

export function getClientIp(c: Context): string {
  const fwd = c.req.header('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]?.trim() || 'unknown';
  return c.req.header('x-real-ip')?.trim() || 'unknown';
}

/**
 * In-memory sliding-window burst limiter to stop rapid loops or brute-force requests.
 */
export function enforceBurstLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  message = 'Too many requests. Please wait a moment and try again.',
): void {
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (burstWindows.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    throw new HTTPException(429, { message });
  }
  recent.push(now);
  burstWindows.set(key, recent);

  if (burstWindows.size > 2000) {
    for (const [k, list] of burstWindows.entries()) {
      const alive = list.filter((ts) => ts > cutoff);
      if (alive.length === 0) burstWindows.delete(k);
      else burstWindows.set(k, alive);
    }
  }
}

/**
 * Persistent Turso/SQLite 24-hour counter used to enforce daily external AI caps
 * across serverless cold starts so a single user cannot exhaust API quotas or incur bills.
 */
export async function consumeDailyQuota(
  key: string,
  maxPerDay: number,
): Promise<{ allowed: boolean; count: number; limit: number }> {
  if (maxPerDay <= 0) return { allowed: false, count: 0, limit: maxPerDay };
  const now = Date.now();
  const nextReset = now + 86_400_000;

  try {
    await libsql.execute({
      sql: `INSERT INTO usage_counters (key, count, reset_at)
            VALUES (?, 1, ?)
            ON CONFLICT(key) DO UPDATE SET
              count = CASE WHEN usage_counters.reset_at <= ? THEN 1 ELSE usage_counters.count + 1 END,
              reset_at = CASE WHEN usage_counters.reset_at <= ? THEN ? ELSE usage_counters.reset_at END`,
      args: [key, nextReset, now, now, nextReset],
    });
    const [row] = await db
      .select({ count: usageCounters.count })
      .from(usageCounters)
      .where(eq(usageCounters.key, key))
      .limit(1);
    const count = Number(row?.count ?? 1);
    return { allowed: count <= maxPerDay, count, limit: maxPerDay };
  } catch {
    return { allowed: true, count: 0, limit: maxPerDay };
  }
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function getAuthAccessPolicy() {
  const accessCode = process.env.TEACHER_ACCESS_CODE?.trim() || '';
  const allowRaw = process.env.ALLOWED_TEACHER_EMAILS?.trim() || '';
  const allowedEmails = allowRaw
    ? new Set(
        allowRaw
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      )
    : null;
  return {
    accessCodeRequired: accessCode.length > 0,
    emailAllowlistEnabled: Boolean(allowedEmails && allowedEmails.size > 0),
    accessCode,
    allowedEmails,
  };
}

export function assertAuthorizedTeacherAccess(
  email: string,
  suppliedCode: string,
  mode: 'register' | 'login',
): void {
  const policy = getAuthAccessPolicy();
  if (policy.allowedEmails && policy.allowedEmails.size > 0 && !policy.allowedEmails.has(email.toLowerCase())) {
    throw new HTTPException(403, {
      message: 'This email is not on the authorized teacher list for this deployment.',
    });
  }
  if (mode === 'register' && policy.accessCodeRequired) {
    if (!suppliedCode.trim() || !constantTimeMatch(suppliedCode.trim(), policy.accessCode)) {
      throw new HTTPException(403, {
        message: 'Invalid or missing school invite code. Ask your administrator for access.',
      });
    }
  }
}

export async function enforceClassLimit(teacherId: string, maxClasses: number): Promise<void> {
  const res = await libsql.execute({
    sql: 'SELECT COUNT(*) AS c FROM classes WHERE teacher_id = ?',
    args: [teacherId],
  });
  const count = Number(res.rows[0]?.c ?? 0);
  if (count >= maxClasses) {
    throw new HTTPException(429, {
      message: `Class limit reached (${maxClasses} classes per teacher). Delete unused classes first.`,
    });
  }
}

export { sql };
