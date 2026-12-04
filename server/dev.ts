import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import app from './app.js';
import { ensureSchema } from './db/client.js';

// Load local .env automatically so GEMINI_API_KEY / GROQ_API_KEY work immediately with `npm run dev`.
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

const port = Number(process.env.PORT || 3001);

void ensureSchema().then(() => {
  serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, (info) => {
    const provider = process.env.GEMINI_API_KEY ? 'gemini' : process.env.GROQ_API_KEY ? 'groq' : 'heuristic-fallback';
    console.log(`Thulir API listening on http://127.0.0.1:${info.port} (AI: ${provider})`);
  });
});
