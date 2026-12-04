import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { Socket } from 'node:net';

const tmpDb = path.join(os.tmpdir(), `thulir-v2-test-${Date.now()}.db`);
process.env.DATABASE_URL = `file:${tmpDb}`;
process.env.JWT_SECRET = 'thulir-vitest-super-secret-key-123456';

let app: (typeof import('../server/app'))['default'];

beforeAll(async () => {
  if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
  const mod = await import('../server/app');
  app = mod.default;
});

async function apiJson(pathname: string, opts: { method?: string; body?: unknown; cookie?: string } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.cookie) headers.Cookie = opts.cookie;
  const res = await app.request(`http://localhost${pathname}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  const cookie = setCookie ? setCookie.split(';')[0] : opts.cookie;
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data, cookie };
}

describe('Thulir Shared Books, Question Sets & Multi-Teacher API', () => {
  it('supports shared book hash reuse, date+page question sets, unused-first ordering, and unrestricted counts', async () => {
    const regA = await apiJson('/api/auth/register', {
      method: 'POST',
      body: { name: 'Teacher A', email: 'ta@school.org', password: 'password123' },
    });
    expect(regA.status).toBe(201);

    const regB = await apiJson('/api/auth/register', {
      method: 'POST',
      body: { name: 'Teacher B', email: 'tb@school.org', password: 'password123' },
    });
    expect(regB.status).toBe(201);

    // Teacher A creates a class with sessionSize 12 (no forced 5-student cap)
    const clsA = await apiJson('/api/classes', {
      method: 'POST',
      cookie: regA.cookie,
      body: {
        name: 'Class 8',
        section: 'A',
        subject: 'Science',
        sessionSize: 12,
        rosterText: '1, Aarav\n2, Diya\n3, Kabir',
      },
    });
    expect(clsA.status).toBe(201);
    const classroomA = clsA.data.classroom as { id: string; sessionSize: number };
    const studentsA = clsA.data.students as { id: string }[];
    expect(classroomA.sessionSize).toBe(12);

    // Tenant isolation check
    const forbidden = await apiJson(`/api/classes/${classroomA.id}`, { cookie: regB.cookie });
    expect(forbidden.status).toBe(404);

    // Teacher A uploads English textbook PDF data
    const bookRes = await apiJson('/api/books', {
      method: 'POST',
      cookie: regA.cookie,
      body: {
        classId: classroomA.id,
        fileHash: 'shared-hash-class8-sci',
        title: 'Class 8 Science Textbook',
        subject: 'Science',
        gradeLabel: 'Class 8',
        pages: [
          { pageNumber: 1, text: 'Force is a push or pull acting on an object.' },
          { pageNumber: 2, text: 'Pressure equals force divided by area on which it acts.' },
        ],
        topics: [{ unitTitle: 'Unit 1', title: 'Force and Pressure', pageStart: 1, pageEnd: 2 }],
      },
    });
    expect(bookRes.status).toBe(201);
    const uploadedBook = bookRes.data.book as { id: string };

    // Teacher B looks up the exact same book hash and reuses it without re-uploading
    const lookupB = await apiJson('/api/books/lookup', {
      method: 'POST',
      cookie: regB.cookie,
      body: { fileHash: 'shared-hash-class8-sci' },
    });
    expect(lookupB.status).toBe(200);
    expect((lookupB.data.book as { id: string }).id).toBe(uploadedBook.id);

    // Teacher A prepares two question sets: Set 1 (page range 1-2) and Set 2
    const set1Res = await apiJson(`/api/classes/${classroomA.id}/sets`, {
      method: 'POST',
      cookie: regA.cookie,
      body: { title: 'Force and Pressure', planDate: '2026-12-02', unitLabel: 'Unit 1', pageRange: '1-2' },
    });
    expect(set1Res.status).toBe(201);
    const set1 = set1Res.data.set as { id: string; sourceText: string; usedCount: number };
    expect(set1.sourceText).toContain('Pressure equals force divided by area');
    expect(set1.usedCount).toBe(0);

    const set2Res = await apiJson(`/api/classes/${classroomA.id}/sets`, {
      method: 'POST',
      cookie: regA.cookie,
      body: { title: 'Friction Basics', planDate: '2026-12-03' },
    });
    expect(set2Res.status).toBe(201);
    const set2 = set2Res.data.set as { id: string };

    // Generate & approve a question in Set 1
    const genRes = await apiJson(`/api/sets/${set1.id}/generate`, {
      method: 'POST',
      cookie: regA.cookie,
      body: { count: 2 },
    });
    expect(genRes.status).toBe(201);
    const qs = genRes.data.questions as { id: string }[];
    await apiJson(`/api/questions/${qs[0].id}`, {
      method: 'PATCH',
      cookie: regA.cookie,
      body: { approved: true },
    });

    // Run a session for Set 1, test book-grounded AI evaluation (/20 + tone + english), and save response
    const evalRes = await apiJson('/api/ai/evaluate', {
      method: 'POST',
      cookie: regA.cookie,
      body: {
        classId: classroomA.id,
        setId: set1.id,
        recallPrompt: 'What is force?',
        reflectPrompt: 'How does pressure relate to force?',
        keyPoints: ['Force is a push or pull', 'Pressure equals force divided by area'],
        transcript: 'Force is a push or pull acting on an object, and pressure equals force divided by area.',
        durationSec: 22,
      },
    });
    expect(evalRes.status).toBe(200);
    expect(typeof evalRes.data.toneAnalysis).toBe('string');
    expect(typeof evalRes.data.englishExcellence).toBe('string');

    const sessRes = await apiJson(`/api/classes/${classroomA.id}/sessions`, {
      method: 'POST',
      cookie: regA.cookie,
      body: { setId: set1.id, targetCount: 3 },
    });
    expect(sessRes.status).toBe(201);
    const session = sessRes.data.session as { id: string };

    const respRes = await apiJson(`/api/sessions/${session.id}/responses`, {
      method: 'POST',
      cookie: regA.cookie,
      body: {
        studentId: studentsA[0].id,
        questionId: qs[0].id,
        transcript: 'Force is push or pull and pressure acts over area.',
        durationSec: 22,
        aiKnowledge: evalRes.data.knowledge,
        aiCommunication: evalRes.data.communication,
        teacherKnowledge: 8,
        teacherCommunication: 7,
        toneAnalysis: evalRes.data.toneAnalysis,
        englishExcellence: evalRes.data.englishExcellence,
        confidence: 'confident',
      },
    });
    expect(respRes.status).toBe(201);

    const reparseRes = await apiJson(`/api/books/${uploadedBook.id}/reparse`, {
      method: 'POST',
      cookie: regA.cookie,
    });
    expect(reparseRes.status).toBe(200);

    const bundleRes = await apiJson(`/api/classes/${classroomA.id}`, { cookie: regA.cookie });
    expect(bundleRes.status).toBe(200);
    const returnedSets = bundleRes.data.questionSets as { id: string; usedCount: number }[];
    expect(returnedSets[0].id).toBe(set2.id);
    expect(returnedSets[0].usedCount).toBe(0);
    expect(returnedSets[1].id).toBe(set1.id);
    expect(returnedSets[1].usedCount).toBe(1);
  });

  it('auto-assigns preloaded Class 10 English textbook and generates page-specific questions', async () => {
    const reg = await apiJson('/api/auth/register', {
      method: 'POST',
      body: { name: 'Gov School Teacher', email: 'c10eng@school.org', password: 'password123' },
    });
    expect(reg.status).toBe(201);

    const clsRes = await apiJson('/api/classes', {
      method: 'POST',
      cookie: reg.cookie,
      body: {
        name: 'Class 10',
        section: 'B',
        subject: 'English',
        sessionSize: 5,
        rosterText: '1, Kavya\n2, Harish\n3, Meena',
      },
    });
    expect(clsRes.status).toBe(201);
    const classroom = clsRes.data.classroom as { id: string; bookId: string | null };
    expect(classroom.bookId).toBe('preloaded-tn-10-english');

    const bundleRes = await apiJson(`/api/classes/${classroom.id}`, { cookie: reg.cookie });
    expect(bundleRes.status).toBe(200);
    const book = bundleRes.data.book as {
      book: { id: string; pageCount: number; pageOffset: number };
      topics: Array<{ unitTitle: string; title: string; pageStart: number }>;
      pages: Array<{ pageNumber: number }>;
    };
    expect(book.book.id).toBe('preloaded-tn-10-english');
    expect(book.book.pageCount).toBe(224);
    expect(book.book.pageOffset).toBe(4);
    expect(book.topics).toHaveLength(22);
    expect(book.pages).toHaveLength(224);

    // Prepare specifically for Unit 1 printed pages 4-5 without uploading anything
    const setRes = await apiJson(`/api/classes/${classroom.id}/sets`, {
      method: 'POST',
      cookie: reg.cookie,
      body: {
        title: 'Prose: His First Flight',
        planDate: '2026-12-03',
        unitLabel: 'Unit 1 (June)',
        pageRange: '4-5',
      },
    });
    expect(setRes.status).toBe(201);
    const createdSet = setRes.data.set as { id: string; sourceText: string };
    expect(createdSet.sourceText).toContain('(Printed p.4)');
    expect(createdSet.sourceText.toLowerCase()).toContain('maddened by hunger');

    const genRes = await apiJson(`/api/sets/${createdSet.id}/generate`, {
      method: 'POST',
      cookie: reg.cookie,
      body: { count: 3, teacherHint: 'seagull mother' },
    });
    expect(genRes.status).toBe(201);
    const generated = genRes.data.questions as Array<{ recallPrompt: string; reflectPrompt: string }>;
    expect(generated.length).toBeGreaterThanOrEqual(2);
    const promptsJoined = generated.map((q) => `${q.recallPrompt} ${q.reflectPrompt}`).join(' ').toLowerCase();
    expect(promptsJoined).toMatch(/page 4|page 5/);
    expect(promptsJoined).toMatch(/seagull|bird|mother|fish|ledge/);
  });

  it('enforces invite code, email allowlist, and daily AI quota caps cleanly', async () => {
    const { consumeDailyQuota } = await import('../server/lib/rateLimit');

    process.env.TEACHER_ACCESS_CODE = 'THULIR-2026';
    process.env.ALLOWED_TEACHER_EMAILS = 'dad@school.org, mentor@school.org';

    try {
      const cfg = await apiJson('/api/auth/config');
      expect(cfg.status).toBe(200);
      expect(cfg.data.accessCodeRequired).toBe(true);
      expect(cfg.data.emailAllowlistEnabled).toBe(true);

      // Blocked: non-allowlisted email
      const blockedEmail = await apiJson('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Stranger',
          email: 'stranger@example.com',
          password: 'password123',
          accessCode: 'THULIR-2026',
        },
      });
      expect(blockedEmail.status).toBe(403);

      // Blocked: wrong invite code
      const wrongCode = await apiJson('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Dad',
          email: 'dad@school.org',
          password: 'password123',
          accessCode: 'WRONG',
        },
      });
      expect(wrongCode.status).toBe(403);

      // Succeeds with both allowlisted email + correct invite code
      const okReg = await apiJson('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Dad',
          email: 'dad@school.org',
          password: 'password123',
          accessCode: 'THULIR-2026',
        },
      });
      expect(okReg.status).toBe(201);

      // Login also requires the invite code when TEACHER_ACCESS_CODE is configured
      const badLogin = await apiJson('/api/auth/login', {
        method: 'POST',
        body: { email: 'dad@school.org', password: 'password123', accessCode: '' },
      });
      expect(badLogin.status).toBe(403);

      const okLogin = await apiJson('/api/auth/login', {
        method: 'POST',
        body: { email: 'dad@school.org', password: 'password123', accessCode: 'THULIR-2026' },
      });
      expect(okLogin.status).toBe(200);

      // Persistent daily AI quota counter check
      const qKey = `test:quota:${Date.now()}`;
      expect((await consumeDailyQuota(qKey, 2)).allowed).toBe(true);
      expect((await consumeDailyQuota(qKey, 2)).allowed).toBe(true);
      expect((await consumeDailyQuota(qKey, 2)).allowed).toBe(false);
    } finally {
      delete process.env.TEACHER_ACCESS_CODE;
      delete process.env.ALLOWED_TEACHER_EMAILS;
    }
  });

  it('handles Vercel Node IncomingMessage/ServerResponse and __path rewrites in api/index.ts', async () => {
    const { default: vercelHandler } = await import('../api/index');

    async function invokeVercel(urlPath: string, method = 'GET', jsonBody?: unknown) {
      const rawBody = jsonBody !== undefined ? Buffer.from(JSON.stringify(jsonBody)) : undefined;
      const socket = new PassThrough();
      const chunks: Buffer[] = [];
      socket.on('data', (chunk) => chunks.push(Buffer.from(chunk)));

      const req = new http.IncomingMessage(socket as unknown as Socket);
      req.method = method;
      req.url = urlPath;
      req.headers = { host: 'thulir-liard.vercel.app', 'content-type': 'application/json' };
      if (rawBody) {
        (req as http.IncomingMessage & { body?: unknown }).body = jsonBody;
      }

      const res = new http.ServerResponse(req);
      res.assignSocket(socket as unknown as Socket);

      await new Promise<void>((resolve, reject) => {
        res.on('finish', () => resolve());
        Promise.resolve(vercelHandler(req, res)).catch(reject);
      });

      const wire = Buffer.concat(chunks).toString('utf8');
      const [, bodyText = ''] = wire.split('\r\n\r\n');
      return { statusCode: res.statusCode, wire, bodyText };
    }

    const health = await invokeVercel('/api/index?__path=health');
    expect(health.statusCode).toBe(200);
    expect(health.bodyText).toContain('"ok":true');

    const reg = await invokeVercel('/api/index?__path=auth/register', 'POST', {
      name: 'Vercel Teacher',
      email: 'vercel-test@school.org',
      password: 'password123',
    });
    expect(reg.statusCode).toBe(201);
    expect(reg.wire).toContain('thulir_session=');
    expect(reg.bodyText).toContain('vercel-test@school.org');
  });
});
