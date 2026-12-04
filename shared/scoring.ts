import type { AiEvaluation, ResponseRecord, StudentDiagnostic } from './types.js';

export interface ScorePair {
  ai: number | null | undefined;
  teacher: number | null | undefined;
}

export function clampScore(score: number): number {
  return Math.max(0, Math.min(10, Math.round(score)));
}

/** Teacher override always wins; falls back to AI advisory score. */
export function finalScore({ ai, teacher }: ScorePair): number | null {
  if (teacher !== null && teacher !== undefined) return clampScore(teacher);
  if (ai !== null && ai !== undefined) return clampScore(ai);
  return null;
}

export function totalOutOf20(knowledge: number | null, communication: number | null): number | null {
  if (knowledge === null && communication === null) return null;
  return (knowledge ?? 0) + (communication ?? 0);
}

export function scoreBand(score: number | null): string {
  if (score === null) return 'Not scored';
  if (score <= 3) return 'Emerging';
  if (score <= 5) return 'Developing';
  if (score <= 8) return 'Proficient';
  return 'Strong';
}

const FILLER_WORDS = new Set(['um', 'uh', 'umm', 'uhh', 'er', 'erm', 'hmm', 'like', 'basically']);

export interface SpeechMetrics {
  wordCount: number;
  fillerCount: number;
  wordsPerMinute: number | null;
}

export function computeSpeechMetrics(transcript: string, durationSec: number | null): SpeechMetrics {
  const words = transcript.toLowerCase().match(/[a-z']+/g) ?? [];
  const fillerCount = words.filter((w) => FILLER_WORDS.has(w)).length;
  const wordsPerMinute =
    durationSec && durationSec > 0 ? Math.round((words.length / durationSec) * 60) : null;
  return { wordCount: words.length, fillerCount, wordsPerMinute };
}

export interface StudentStats {
  assessed: number;
  knowledgeAvg: number | null;
  communicationAvg: number | null;
  trend: number | null;
  diagnostic: StudentDiagnostic;
  diagnosticLabel: string;
}

function mean(nums: number[]): number | null {
  if (!nums.length) return null;
  return Math.round((nums.reduce((sum, n) => sum + n, 0) / nums.length) * 10) / 10;
}

export function classifyDiagnostic(knowledgeAvg: number | null, communicationAvg: number | null): {
  diagnostic: StudentDiagnostic;
  diagnosticLabel: string;
} {
  if (knowledgeAvg === null || communicationAvg === null) {
    return { diagnostic: 'unassessed', diagnosticLabel: 'Not assessed yet' };
  }
  const highK = knowledgeAvg >= 6.5;
  const highC = communicationAvg >= 6.5;
  if (highK && highC) return { diagnostic: 'fluent_achiever', diagnosticLabel: 'Fluent Achiever' };
  if (highK && !highC) return { diagnostic: 'quiet_thinker', diagnosticLabel: 'Strong Concept · Needs Expression' };
  if (!highK && highC) return { diagnostic: 'confident_guesser', diagnosticLabel: 'Confident Speaker · Review Concepts' };
  return { diagnostic: 'guided_support', diagnosticLabel: 'Needs Guided Practice' };
}

export function summarizeStudentResponses(
  responses: readonly Pick<
    ResponseRecord,
    'createdAt' | 'aiKnowledge' | 'teacherKnowledge' | 'aiCommunication' | 'teacherCommunication'
  >[],
): StudentStats {
  const sorted = [...responses].sort((a, b) => a.createdAt - b.createdAt);
  const kScores: number[] = [];
  const cScores: number[] = [];
  const combined: number[] = [];

  for (const r of sorted) {
    const k = finalScore({ ai: r.aiKnowledge, teacher: r.teacherKnowledge });
    const c = finalScore({ ai: r.aiCommunication, teacher: r.teacherCommunication });
    if (k !== null) kScores.push(k);
    if (c !== null) cScores.push(c);
    if (k !== null && c !== null) combined.push((k + c) / 2);
  }

  let trend: number | null = null;
  if (combined.length >= 4) {
    const recent = combined.slice(-3);
    const earlier = combined.slice(-6, -3);
    trend = Math.round(((mean(recent) ?? 0) - (mean(earlier) ?? 0)) * 10) / 10;
  }

  const knowledgeAvg = mean(kScores);
  const communicationAvg = mean(cScores);
  const { diagnostic, diagnosticLabel } = classifyDiagnostic(knowledgeAvg, communicationAvg);
  return {
    assessed: sorted.length,
    knowledgeAvg,
    communicationAvg,
    trend,
    diagnostic,
    diagnosticLabel,
  };
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'to', 'of', 'for', 'and', 'or', 'that', 'this',
  'with', 'by', 'from', 'it', 'as', 'be', 'can', 'will', 'has', 'have', 'which', 'what', 'when', 'where', 'why', 'how',
]);

function significantTokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

/** Deterministic offline/no-key fallback evaluation using book/key-point overlap + speech fluency & tone metrics. */
export function heuristicEvaluateAnswer(input: {
  transcript: string;
  keyPoints: readonly string[];
  bookText?: string;
  durationSec: number | null;
}): AiEvaluation {
  const clean = input.transcript.trim();
  if (clean.length < 2) {
    return {
      knowledge: 0,
      communication: 0,
      coveredPoints: [],
      feedback: 'No spoken response was captured yet. Encourage the student to try again clearly.',
      toneAnalysis: 'Voice not captured yet.',
      englishExcellence: 'Start with a simple opening sentence.',
      tip: 'Speak in 2 to 3 short sentences close to the teacher microphone.',
      source: 'heuristic',
    };
  }

  const transcriptTokens = new Set(significantTokens(clean));
  const coveredPoints: string[] = [];

  for (const kp of input.keyPoints) {
    const tokens = significantTokens(kp);
    if (!tokens.length) continue;
    const hits = tokens.filter((t) => transcriptTokens.has(t)).length;
    if (hits / tokens.length >= 0.35) coveredPoints.push(kp);
  }

  // Also check alignment with textbook reference passage if provided
  let bookOverlapBonus = 0;
  if (input.bookText?.trim()) {
    const bookTokens = new Set(significantTokens(input.bookText));
    let matched = 0;
    for (const t of transcriptTokens) {
      if (bookTokens.has(t)) matched++;
    }
    bookOverlapBonus = Math.min(3, matched * 0.6);
  }

  const metrics = computeSpeechMetrics(clean, input.durationSec);
  const pointRatio = input.keyPoints.length > 0 ? coveredPoints.length / input.keyPoints.length : Math.min(1, metrics.wordCount / 25);
  const knowledge = clampScore(2 + pointRatio * 6.5 + bookOverlapBonus * 0.5);

  const lengthScore = Math.min(4, metrics.wordCount / 8);
  const sentenceBonus = /[.!?]/.test(clean) || metrics.wordCount >= 18 ? 2 : 1;
  const fillerPenalty = metrics.wordCount > 0 && metrics.fillerCount / metrics.wordCount > 0.15 ? 1 : 0;
  const paceBonus = metrics.wordsPerMinute && metrics.wordsPerMinute >= 70 && metrics.wordsPerMinute <= 170 ? 2 : 1;
  const communication = clampScore(Math.max(3, 2 + lengthScore + sentenceBonus + paceBonus - fillerPenalty));

  const toneAnalysis =
    metrics.fillerCount === 0 && (metrics.wordsPerMinute ?? 100) >= 85
      ? 'Steady, confident pace with minimal hesitation.'
      : metrics.fillerCount >= 3
        ? `Noticeable pauses (${metrics.fillerCount} filler words); encourage calm breathing between points.`
        : 'Measured classroom tone; pacing can grow slightly brisker with practice.';

  const englishExcellence =
    metrics.wordCount >= 20
      ? 'Formed complete multi-clause English thoughts clearly.'
      : 'Short phrase response; encourage full subject-verb-object English sentences.';

  const feedback =
    coveredPoints.length > 0
      ? `Covered ${coveredPoints.length} of ${Math.max(1, input.keyPoints.length)} expected textbook points.`
      : 'Good courage speaking aloud! Connect the answer to two core facts from the lesson.';

  const tip =
    metrics.wordCount < 15
      ? 'Expand your reflection using "because" or one real-life example.'
      : metrics.fillerCount >= 3
        ? 'Pause silently for one beat instead of using filler words.'
        : 'State the textbook definition first, then give one everyday application.';

  return {
    knowledge,
    communication,
    coveredPoints,
    feedback,
    toneAnalysis,
    englishExcellence,
    tip,
    source: 'heuristic',
  };
}
