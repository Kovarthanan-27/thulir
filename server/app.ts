import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ensureSchema } from './db/client.js';
import { getAuthenticatedTeacherId } from './lib/auth.js';
import authRoutes from './routes/auth.js';
import bookRoutes from './routes/books.js';
import classRoutes from './routes/classes.js';
import setRoutes from './routes/sets.js';
import questionRoutes from './routes/questions.js';
import sessionRoutes from './routes/sessions.js';

const app = new Hono().basePath('/api');

app.get('/health', (c) =>
  c.json({
    ok: true,
    service: 'thulir',
    timestamp: Date.now(),
    dbConfigured: Boolean(process.env.DATABASE_URL?.trim()),
  }),
);

app.use('*', async (c, next) => {
  if (c.req.path !== '/api/auth/config') {
    await ensureSchema();
  }
  await next();
});

app.route('/auth', authRoutes);

app.use('*', async (c, next) => {
  const path = c.req.path;
  if (path === '/api/health' || path.startsWith('/api/auth/')) {
    await next();
    return;
  }
  const teacherId = await getAuthenticatedTeacherId(c);
  if (!teacherId) {
    throw new HTTPException(401, { message: 'Please sign in to continue.' });
  }
  c.set('teacherId' as never, teacherId as never);
  await next();
});

app.route('/', bookRoutes);
app.route('/classes', classRoutes);
app.route('/', setRoutes);
app.route('/', questionRoutes);
app.route('/', sessionRoutes);

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  console.error('Unhandled API error:', err);
  return c.json({ error: 'Unexpected server error. Please try again.' }, 500);
});

export default app;
