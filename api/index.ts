import { handle } from '@hono/node-server/vercel';
import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../server/app.js';

export const config = {
  runtime: 'nodejs',
};

const honoHandler = handle(app);

export default function vercelHandler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');
    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__path');
      const qs = parsed.searchParams.toString();
      const cleanSubpath = rewrittenPath.replace(/^\/+/, '');
      req.url = `/api/${cleanSubpath}${qs ? `?${qs}` : ''}`;
    }
  }

  // Bridge pre-parsed Vercel body payloads if NODEJS_HELPERS parsed IncomingMessage before Hono read it.
  const maybeReq = req as IncomingMessage & { body?: unknown; rawBody?: Buffer };
  if (maybeReq.body !== undefined && !maybeReq.rawBody && req.method !== 'GET' && req.method !== 'HEAD') {
    if (Buffer.isBuffer(maybeReq.body)) {
      maybeReq.rawBody = maybeReq.body;
    } else if (typeof maybeReq.body === 'string') {
      maybeReq.rawBody = Buffer.from(maybeReq.body);
    } else if (typeof maybeReq.body === 'object' && maybeReq.body !== null) {
      maybeReq.rawBody = Buffer.from(JSON.stringify(maybeReq.body));
    }
  }

  return honoHandler(req, res);
}
