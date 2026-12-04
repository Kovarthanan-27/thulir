export interface RotationCandidate {
  id: string;
  active: boolean;
  timesAssessed: number;
  lastAssessedAt: number | null;
}

export const MIN_SESSION_SIZE = 1;
export const DEFAULT_SESSION_SIZE = 5;
export const MAX_SESSION_SIZE = 200;

/** Default 5; teacher can configure any student count >= 1 (no forced 5-student cap). */
export function clampSessionSize(value: number | null | undefined): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return DEFAULT_SESSION_SIZE;
  return Math.max(MIN_SESSION_SIZE, Math.min(MAX_SESSION_SIZE, Math.round(value)));
}

/** Fisher-Yates shuffle with injectable RNG for deterministic testing. */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Picks up to `targetCount` eligible students fairly.
 * Priority:
 *  1) Fewest total assessments (`timesAssessed` ascending)
 *  2) Never assessed first, then oldest assessment day
 *  3) Randomized within equal priority
 */
export function pickStudents(
  students: readonly RotationCandidate[],
  targetCount: number = DEFAULT_SESSION_SIZE,
  rng: () => number = Math.random,
  excludeIds: ReadonlySet<string> = new Set(),
): string[] {
  const limit = clampSessionSize(targetCount);
  const eligible = students.filter((s) => s.active && !excludeIds.has(s.id));
  if (eligible.length === 0) return [];

  const buckets = new Map<string, { count: number; dayBucket: number; list: RotationCandidate[] }>();
  for (const s of eligible) {
    const dayBucket = s.lastAssessedAt ? Math.floor(s.lastAssessedAt / 86_400_000) : 0;
    const key = `${s.timesAssessed}:${dayBucket}`;
    const existing = buckets.get(key);
    if (existing) existing.list.push(s);
    else buckets.set(key, { count: s.timesAssessed, dayBucket, list: [s] });
  }

  const orderedBuckets = [...buckets.values()].sort((a, b) => {
    if (a.count !== b.count) return a.count - b.count;
    return a.dayBucket - b.dayBucket;
  });

  const picked: string[] = [];
  for (const bucket of orderedBuckets) {
    for (const candidate of shuffle(bucket.list, rng)) {
      picked.push(candidate.id);
      if (picked.length >= limit) return picked;
    }
  }
  return picked;
}
