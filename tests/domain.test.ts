import { describe, expect, it } from 'vitest';
import { clampSessionSize, pickStudents } from '../shared/rotation';
import {
  classifyDiagnostic,
  computeSpeechMetrics,
  finalScore,
  heuristicEvaluateAnswer,
  summarizeStudentResponses,
} from '../shared/scoring';
import {
  CLASS_10_ENGLISH_BOOK_ID,
  CLASS_10_ENGLISH_TOPICS,
  getPreloadedBookIdForClass,
} from '../shared/catalog';
import { CLASS_10_ENGLISH_PAGES } from '../shared/data/class10EnglishBook';
import { buildPassageSpecificQuestions } from '../shared/questionFallback';
import { parseRosterText } from '../shared/roster';
import {
  cleanBookText,
  collectPagesExcerpt,
  detectPageOffset,
  detectTopicsFromPages,
  parsePageRangeSpec,
} from '../shared/syllabus';

describe('Fair Student Rotation (No 5-Cap)', () => {
  it('defaults to 5 and supports any custom student count >= 1', () => {
    expect(clampSessionSize(undefined)).toBe(5);
    expect(clampSessionSize(0)).toBe(1);
    expect(clampSessionSize(12)).toBe(12);
    expect(clampSessionSize(40)).toBe(40);
  });

  it('picks any requested count up to active class size', () => {
    const forty = Array.from({ length: 40 }, (_, i) => ({
      id: `stu-${i + 1}`,
      active: true,
      timesAssessed: i < 12 ? 0 : 1,
      lastAssessedAt: i < 12 ? null : Date.now() - 86_400_000,
    }));
    const pickedTwelve = pickStudents(forty, 12, () => 0.5);
    expect(pickedTwelve).toHaveLength(12);
    expect(pickedTwelve.every((id) => Number(id.split('-')[1]) <= 12)).toBe(true);

    const pickedAll = pickStudents(forty, 40);
    expect(pickedAll).toHaveLength(40);
  });

  it('respects absent exclusions and ignores inactive students', () => {
    const roster = [
      { id: 'a', active: false, timesAssessed: 0, lastAssessedAt: null },
      { id: 'b', active: true, timesAssessed: 0, lastAssessedAt: null },
      { id: 'c', active: true, timesAssessed: 0, lastAssessedAt: null },
      { id: 'd', active: true, timesAssessed: 2, lastAssessedAt: 1000 },
    ];
    expect(pickStudents(roster, 2, () => 0.1, new Set(['b']))).toEqual(['c', 'd']);
  });
});

describe('Dual Scoring & Diagnostics', () => {
  it('gives teacher score precedence over AI score', () => {
    expect(finalScore({ ai: 5, teacher: 8 })).toBe(8);
    expect(finalScore({ ai: 7, teacher: null })).toBe(7);
    expect(finalScore({ ai: null, teacher: null })).toBeNull();
  });

  it('separates Quiet Thinkers from Confident Guessers', () => {
    expect(classifyDiagnostic(8.5, 4.0).diagnostic).toBe('quiet_thinker');
    expect(classifyDiagnostic(4.0, 8.5).diagnostic).toBe('confident_guesser');
    expect(classifyDiagnostic(8.0, 8.0).diagnostic).toBe('fluent_achiever');
    expect(classifyDiagnostic(3.5, 3.5).diagnostic).toBe('guided_support');
  });

  it('evaluates spoken transcripts deterministically offline', () => {
    const res = heuristicEvaluateAnswer({
      transcript: 'Plants use sunlight, water, and carbon dioxide inside leaves to release oxygen for animals.',
      keyPoints: ['Sunlight, water, and carbon dioxide', 'Oxygen is released'],
      durationSec: 30,
    });
    expect(res.source).toBe('heuristic');
    expect(res.coveredPoints).toHaveLength(2);
    expect(res.knowledge).toBeGreaterThanOrEqual(8);
  });

  it('computes speech WPM and filler counts accurately', () => {
    const metrics = computeSpeechMetrics('Um photosynthesis uses sunlight and uh water.', 20);
    expect(metrics.wordCount).toBe(7);
    expect(metrics.fillerCount).toBe(2);
    expect(metrics.wordsPerMinute).toBe(21);
  });

  it('summarizes student trends over multiple sessions', () => {
    const summary = summarizeStudentResponses([
      { createdAt: 1, aiKnowledge: 4, teacherKnowledge: null, aiCommunication: 4, teacherCommunication: null },
      { createdAt: 2, aiKnowledge: 5, teacherKnowledge: null, aiCommunication: 5, teacherCommunication: null },
      { createdAt: 3, aiKnowledge: 5, teacherKnowledge: null, aiCommunication: 5, teacherCommunication: null },
      { createdAt: 4, aiKnowledge: 8, teacherKnowledge: null, aiCommunication: 8, teacherCommunication: null },
    ]);
    expect(summary.assessed).toBe(4);
    expect(summary.knowledgeAvg).toBe(5.5);
    expect(summary.trend).toBeGreaterThan(0);
  });
});

describe('Roster & Book Page Extraction', () => {
  it('parses CSV and numbered student rosters cleanly', () => {
    const entries = parseRosterText('Roll No, Name\n1, Ananya\n2 - Bala\nPriya');
    expect(entries).toEqual([
      { rollNo: 1, name: 'Ananya' },
      { rollNo: 2, name: 'Bala' },
      { rollNo: null, name: 'Priya' },
    ]);
  });

  it('parses page ranges, strips PDF box glyphs, detects TOC topics & printed page offset', () => {
    expect(parsePageRangeSpec('2-4, 7', 10)).toEqual([2, 3, 4, 7]);
    expect(cleanBookText('Animals \uF0B7 The blood   consist')).toBe('Animals The blood consist');

    const pages = [
      { pageNumber: 1, text: 'PREFACE' },
      { pageNumber: 2, text: 'CONTENTS 1 Laws of Motion 1 2 Optics 12 3 Thermal Physics 24' },
      { pageNumber: 3, text: 'Front matter' },
      { pageNumber: 4, text: 'Front matter' },
      { pageNumber: 5, text: 'Unit 1 Laws of Motion Newton laws describe force and inertia.' },
      { pageNumber: 16, text: 'Unit 2 Optics Light travels in straight lines.' },
    ];
    const detected = detectTopicsFromPages(pages, 'Science Book');
    expect(detected[0].title).toBe('Laws of Motion');
    expect(detected[0].pageStart).toBe(1);
    expect(detected[0].pageEnd).toBe(11);

    const offset = detectPageOffset(pages, detected);
    expect(offset).toBe(4);
    const excerpt = collectPagesExcerpt(pages, '1', 5000, offset);
    expect(excerpt).toContain('[Page 5]');
    expect(excerpt).toContain('Newton laws describe force');
  });

  it('provides preloaded Class 10 English syllabus, printed page 4-5 extraction, and non-generic questions', () => {
    expect(getPreloadedBookIdForClass('Class 10', 'English')).toBe(CLASS_10_ENGLISH_BOOK_ID);
    expect(getPreloadedBookIdForClass('Class 8', 'Science')).toBeNull();
    expect(CLASS_10_ENGLISH_PAGES).toHaveLength(224);
    expect(CLASS_10_ENGLISH_TOPICS).toHaveLength(22);

    const poemLife = CLASS_10_ENGLISH_TOPICS.find((t) => t.title.includes('Life'));
    expect(poemLife).toMatchObject({ unitTitle: 'Unit 1 (June)', pageStart: 17, pageEnd: 20 });

    const dyingDetective = CLASS_10_ENGLISH_TOPICS.find((t) => t.title.includes('The Dying Detective'));
    expect(dyingDetective).toMatchObject({ unitTitle: 'Unit 7 (December)', pageStart: 189, pageEnd: 201 });

    const excerpt = collectPagesExcerpt(CLASS_10_ENGLISH_PAGES, '4-5', 12000, 4);
    expect(excerpt).toContain('(Printed p.4)');
    expect(excerpt).toContain('(Printed p.5)');
    expect(excerpt.toLowerCase()).toContain('piece of fish');
    expect(excerpt.toLowerCase()).toContain('dog-fish');

    const drafts = buildPassageSpecificQuestions({
      subject: 'English',
      topicTitle: 'Prose: His First Flight',
      pageRange: '4-5',
      sourceText: excerpt,
      teacherHint: 'mother seagull and fish',
      count: 3,
      alreadyHave: [],
    });
    expect(drafts).toHaveLength(3);
    const combined = drafts.map((d) => `${d.recallPrompt} ${d.reflectPrompt}`).join(' ').toLowerCase();
    expect(combined).toMatch(/page 4|page 5/);
    expect(combined).toMatch(/seagull|bird|mother|fish|devour|ledge/);
    expect(combined).not.toContain('what are its main elements');
  });
});
