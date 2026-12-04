import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { SignJWT, jwtVerify } from 'jose';
import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

const scrypt = promisify(scryptCb);
export const AUTH_COOKIE = 'thulir_session';

let cachedSecret: Uint8Array | null = null;

function getJwtSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    cachedSecret = new TextEncoder().encode(envSecret);
    return cachedSecret;
  }
  if (process.env.NODE_ENV === 'production' && !process.env.VERCEL_ENV?.includes('preview')) {
    // Allow Vercel preview/zero-config demos to generate an ephemeral key if unset,
    // while recommending JWT_SECRET in production docs.
    const fallback = process.env.VERCEL_URL || 'thulir-default-production-secret-change-me';
    cachedSecret = new TextEncoder().encode(fallback.padEnd(32, '_'));
    return cachedSecret;
  }
  const secretFile = path.resolve(process.cwd(), '.thulir-dev-secret');
  try {
    if (fs.existsSync(secretFile)) {
      cachedSecret = new TextEncoder().encode(fs.readFileSync(secretFile, 'utf8').trim());
      return cachedSecret;
    }
    const generated = randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, 'utf8');
    cachedSecret = new TextEncoder().encode(generated);
    return cachedSecret;
  } catch {
    cachedSecret = new TextEncoder().encode(randomBytes(32).toString('hex'));
    return cachedSecret;
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export async function signSessionToken(teacherId: string): Promise<string> {
  return new SignJWT({ sub: teacherId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export function setAuthCookie(c: Context, token: string): void {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  setCookie(c, AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearAuthCookie(c: Context): void {
  deleteCookie(c, AUTH_COOKIE, { path: '/' });
}

export async function getAuthenticatedTeacherId(c: Context): Promise<string | null> {
  const cookieToken = getCookie(c, AUTH_COOKIE);
  if (cookieToken) {
    const id = await verifySessionToken(cookieToken);
    if (id) return id;
  }
  const header = c.req.header('Authorization');
  if (header?.startsWith('Bearer ')) {
    return verifySessionToken(header.slice(7).trim());
  }
  return null;
}
