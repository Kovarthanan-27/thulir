# Thulir

**Offline-first, minimalistic Speak–Listen classroom oral revision platform.**

Designed around real government and school classrooms using only the teacher's phone:
- **Shared English Textbooks (PDF):** Upload an English textbook PDF once—all pages and chapters are extracted locally and shared by SHA-256 hash so other teachers reuse the same book instantly.
- **2-Step Prepare Flow:** Pick date + topic / unit / book page numbers (`Step 1`), then generate or write uniform **Recall + Reflect** questions (`Step 2`).
- **Segregated Run Flow:** Prepared question sets show **Unused first**, followed by **Used**. Pick any student count (default `5`, configurable up to the entire class—no hard cap or forced timer).
- **Dual 0–10 Scoring & Reports:** Scores **Subject Knowledge** and **Communication** separately (`0–10` sliders), with offline IndexedDB sync, individual student diagnostic profiles, and printable/CSV class reports.

## Run Locally (Zero Config)

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.
- Works immediately with local SQLite (`file:./local.db`) + deterministic AI fallback.
- Click **"Try Instant Demo Classroom"** on the sign-in page or create a teacher account directly.

## Optional Free-Tier AI & Cloud Hosting ($0/month)

Copy `.env.example` to `.env`:
- **Free AI:** Add `GEMINI_API_KEY` (Google AI Studio) or `GROQ_API_KEY` (Groq).
- **Deploy to Vercel + Turso:** Set `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `JWT_SECRET`, and your optional AI key in Vercel environment variables.

## Scripts

- `npm run dev` — Starts Hono API (`:3001`) + Vite frontend (`:5173`)
- `npm test` — Runs unit & integration tests (`vitest`)
- `npm run build` — Typechecks client + server and builds production `dist/`
