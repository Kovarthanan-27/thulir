import { clampSessionSize } from '@shared/rotation';
import { parseRosterText } from '@shared/roster';
import { clampScore, computeSpeechMetrics, heuristicEvaluateAnswer } from '@shared/scoring';
import { buildPassageSpecificQuestions } from '@shared/questionFallback';
import { findMatchingTopicPageRange, getPreloadedBookIdForClass } from '@shared/catalog';
import { collectPagesExcerpt, detectTopicsFromPages, type DetectedBookTopic } from '@shared/syllabus';
import {
  todayIsoDate,
  type AiEvaluation,
  type Book,
  type BookBundle,
  type BookPage,
  type ClassBundle,
  type ClassRoom,
  type ConfidenceLevel,
  type Question,
  type QuestionSet,
  type ResponseRecord,
  type RevisionSession,
  type Student,
  type Teacher,
} from '@shared/types';
import { createDemoBook, createDemoSeedBundles, DEMO_CLASS_ID, DEMO_TEACHER, loadFullDemoBook } from './demoSeed';
import {
  cacheClassBundle,
  cacheClassList,
  clearOutboxIds,
  enqueueOutbox,
  getCachedClassBundle,
  getCachedClassList,
  getOutboxCount,
  listOutbox,
  loadDemoBundles,
  removeCachedClassBundle,
  saveDemoBundles,
} from './offlineDb';

const DEMO_FLAG_KEY = 'thulir_demo_mode';

export function isDemoMode(): boolean {
  return localStorage.getItem(DEMO_FLAG_KEY) === '1';
}

export function setDemoMode(enabled: boolean): void {
  if (enabled) localStorage.setItem(DEMO_FLAG_KEY, '1');
  else localStorage.removeItem(DEMO_FLAG_KEY);
}

async function req<T>(path: string, init?: RequestInit, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (init?.signal) {
    init.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    const res = await fetch(path, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      ...init,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Server took too long to respond. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function getDemoBundles(): Promise<ClassBundle[]> {
  const saved = await loadDemoBundles();
  if (saved && saved.length > 0 && saved.some((b) => b.classroom.id === DEMO_CLASS_ID)) {
    return saved;
  }
  const seeded = createDemoSeedBundles();
  await saveDemoBundles(seeded);
  return seeded;
}

export async function resetDemoData(): Promise<ClassBundle[]> {
  const seeded = createDemoSeedBundles();
  await saveDemoBundles(seeded);
  return seeded;
}

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// --- Auth -------------------------------------------------------------------

export async function getAuthConfig(): Promise<{ accessCodeRequired: boolean; emailAllowlistEnabled: boolean }> {
  try {
    return await req<{ accessCodeRequired: boolean; emailAllowlistEnabled: boolean }>('/api/auth/config', undefined, 3000);
  } catch {
    return { accessCodeRequired: false, emailAllowlistEnabled: false };
  }
}

export async function getSessionTeacher(): Promise<{ teacher: Teacher | null; demo: boolean }> {
  if (isDemoMode()) {
    await getDemoBundles();
    return { teacher: DEMO_TEACHER, demo: true };
  }
  try {
    const res = await req<{ teacher: Teacher | null }>('/api/auth/me', undefined, 4000);
    if (res.teacher) localStorage.setItem('thulir_last_teacher', JSON.stringify(res.teacher));
    return { teacher: res.teacher, demo: false };
  } catch {
    const cached = localStorage.getItem('thulir_last_teacher');
    if (!navigator.onLine && cached) {
      return { teacher: JSON.parse(cached) as Teacher, demo: false };
    }
    return { teacher: null, demo: false };
  }
}

export async function loginTeacher(email: string, password: string, accessCode?: string): Promise<Teacher> {
  setDemoMode(false);
  const res = await req<{ teacher: Teacher }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, accessCode }),
  });
  localStorage.setItem('thulir_last_teacher', JSON.stringify(res.teacher));
  return res.teacher;
}

export async function registerTeacher(input: {
  name: string;
  schoolName: string;
  email: string;
  password: string;
  accessCode?: string;
}): Promise<Teacher> {
  setDemoMode(false);
  const res = await req<{ teacher: Teacher }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  localStorage.setItem('thulir_last_teacher', JSON.stringify(res.teacher));
  return res.teacher;
}

export async function logoutTeacher(): Promise<void> {
  if (isDemoMode()) {
    setDemoMode(false);
    return;
  }
  localStorage.removeItem('thulir_last_teacher');
  await req('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
}

// --- Classes & Students -----------------------------------------------------

export async function listClasses(teacherId: string): Promise<ClassRoom[]> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    return bundles.map((b) => ({
      ...b.classroom,
      studentCount: b.students.filter((s) => s.active).length,
      assessedCount: b.students.filter((s) => s.active && s.timesAssessed > 0).length,
      unusedSetCount: b.questionSets.filter((s) => s.usedCount === 0).length,
      totalSetCount: b.questionSets.length,
      bookTitle: b.book?.book.title ?? null,
    }));
  }

  try {
    const res = await req<{ classes: ClassRoom[] }>('/api/classes');
    await cacheClassList(teacherId, res.classes);
    return res.classes;
  } catch (err) {
    const cached = await getCachedClassList(teacherId);
    if (cached) return cached;
    throw err;
  }
}

export async function createClass(input: {
  name: string;
  section: string;
  subject: string;
  sessionSize: number;
  rosterText: string;
}): Promise<{ classroom: ClassRoom; students: Student[] }> {
  const sessionSize = clampSessionSize(input.sessionSize);
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const now = Date.now();
    const preloadedId = getPreloadedBookIdForClass(input.name, input.subject);
    const preloadedBook = preloadedId ? await loadFullDemoBook().catch(() => createDemoBook()) : null;
    const classroom: ClassRoom = {
      id: uid('class'),
      teacherId: DEMO_TEACHER.id,
      name: input.name.trim(),
      section: input.section.trim(),
      subject: input.subject.trim(),
      sessionSize,
      bookId: preloadedBook ? preloadedBook.book.id : null,
      createdAt: now,
    };
    const parsed = parseRosterText(input.rosterText);
    const students: Student[] = parsed.map((e, i) => ({
      id: uid('stu'),
      classId: classroom.id,
      rollNo: e.rollNo,
      name: e.name,
      active: true,
      timesAssessed: 0,
      lastAssessedAt: null,
      createdAt: now + i,
    }));
    await saveDemoBundles([
      { classroom, book: preloadedBook, students, questionSets: [], questions: [], sessions: [], responses: [] },
      ...bundles,
    ]);
    return { classroom, students };
  }

  return req<{ classroom: ClassRoom; students: Student[] }>('/api/classes', {
    method: 'POST',
    body: JSON.stringify({ ...input, sessionSize }),
  });
}

export async function getClassBundle(classId: string): Promise<ClassBundle> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const found = bundles.find((b) => b.classroom.id === classId);
    if (!found) throw new Error('Class not found.');
    return found;
  }

  try {
    const bundle = await req<ClassBundle>(`/api/classes/${classId}`);
    await cacheClassBundle(bundle);
    return bundle;
  } catch (err) {
    const cached = await getCachedClassBundle(classId);
    if (cached) return cached;
    throw err;
  }
}

export async function updateClassSettings(
  classId: string,
  patch: Partial<Pick<ClassRoom, 'name' | 'section' | 'subject' | 'sessionSize'>>,
): Promise<ClassRoom> {
  const cleanPatch = {
    ...patch,
    ...(patch.sessionSize !== undefined ? { sessionSize: clampSessionSize(patch.sessionSize) } : {}),
  };

  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const idx = bundles.findIndex((b) => b.classroom.id === classId);
    if (idx === -1) throw new Error('Class not found.');
    bundles[idx].classroom = { ...bundles[idx].classroom, ...cleanPatch };
    await saveDemoBundles(bundles);
    return bundles[idx].classroom;
  }

  const res = await req<{ classroom: ClassRoom }>(`/api/classes/${classId}`, {
    method: 'PATCH',
    body: JSON.stringify(cleanPatch),
  });
  const cached = await getCachedClassBundle(classId);
  if (cached) await cacheClassBundle({ ...cached, classroom: res.classroom });
  return res.classroom;
}

export async function deleteClass(classId: string): Promise<void> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    await saveDemoBundles(bundles.filter((b) => b.classroom.id !== classId));
    return;
  }
  await req(`/api/classes/${classId}`, { method: 'DELETE' });
  await removeCachedClassBundle(classId);
}

export async function addStudentsToClass(classId: string, rosterText: string): Promise<Student[]> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const idx = bundles.findIndex((b) => b.classroom.id === classId);
    if (idx === -1) throw new Error('Class not found.');
    const now = Date.now();
    const added: Student[] = parseRosterText(rosterText).map((e, i) => ({
      id: uid('stu'),
      classId,
      rollNo: e.rollNo,
      name: e.name,
      active: true,
      timesAssessed: 0,
      lastAssessedAt: null,
      createdAt: now + i,
    }));
    bundles[idx].students.push(...added);
    await saveDemoBundles(bundles);
    return added;
  }

  const res = await req<{ students: Student[] }>(`/api/classes/${classId}/students`, {
    method: 'POST',
    body: JSON.stringify({ rosterText }),
  });
  return res.students;
}

export async function toggleStudentActive(classId: string, studentId: string, active: boolean): Promise<void> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    const s = b?.students.find((x) => x.id === studentId);
    if (s) s.active = active;
    await saveDemoBundles(bundles);
    return;
  }
  await req(`/api/classes/${classId}/students/${studentId}`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export async function removeStudent(classId: string, studentId: string): Promise<void> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    if (b) b.students = b.students.filter((x) => x.id !== studentId);
    await saveDemoBundles(bundles);
    return;
  }
  await req(`/api/classes/${classId}/students/${studentId}`, { method: 'DELETE' });
}

// --- Shared Textbooks (Books) -----------------------------------------------

export async function listSharedBooks(): Promise<Book[]> {
  if (isDemoMode()) return [createDemoBook().book];
  const res = await req<{ books: Book[] }>('/api/books');
  return res.books;
}

export async function lookupSharedBook(fileHash: string): Promise<BookBundle | null> {
  if (isDemoMode()) {
    const demo = createDemoBook();
    return demo.book.fileHash === fileHash ? demo : null;
  }
  const res = await req<BookBundle | { book: null }>('/api/books/lookup', {
    method: 'POST',
    body: JSON.stringify({ fileHash }),
  });
  return res.book ? (res as BookBundle) : null;
}

export async function uploadAndLinkBook(input: {
  classId: string;
  fileHash: string;
  title: string;
  subject: string;
  gradeLabel: string;
  pages: BookPage[];
  outlineTopics: DetectedBookTopic[];
}): Promise<{ bundle: BookBundle; reused: boolean; tocSource: string }> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === input.classId);
    if (!b) throw new Error('Class not found.');
    const bookId = uid('book');
    const topics =
      input.outlineTopics.length > 0
        ? input.outlineTopics
        : detectTopicsFromPages(input.pages, input.title);
    const bookBundle: BookBundle = {
      book: {
        id: bookId,
        fileHash: input.fileHash,
        title: input.title,
        subject: input.subject,
        gradeLabel: input.gradeLabel,
        pageCount: input.pages.length,
        pageOffset: 0,
        uploadedBy: DEMO_TEACHER.id,
        createdAt: Date.now(),
      },
      pages: input.pages,
      topics: topics.map((t, idx) => ({
        id: uid('bt'),
        bookId,
        unitTitle: t.unitTitle,
        title: t.title,
        pageStart: t.pageStart,
        pageEnd: t.pageEnd,
        sortOrder: idx,
      })),
    };
    b.book = bookBundle;
    b.classroom.bookId = bookId;
    await saveDemoBundles(bundles);
    return { bundle: bookBundle, reused: false, tocSource: 'demo' };
  }

  const res = await req<BookBundle & { reused: boolean; tocSource?: string }>('/api/books', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return {
    bundle: { book: res.book, topics: res.topics, pages: res.pages },
    reused: res.reused,
    tocSource: res.tocSource ?? 'ai',
  };
}

export async function reparseBookIndex(bookId: string): Promise<{ bundle: BookBundle; tocSource: string }> {
  if (isDemoMode()) {
    const demo = createDemoBook();
    return { bundle: demo, tocSource: 'demo' };
  }
  const res = await req<BookBundle & { tocSource: string }>(`/api/books/${bookId}/reparse`, {
    method: 'POST',
  });
  return { bundle: { book: res.book, topics: res.topics, pages: res.pages }, tocSource: res.tocSource };
}

export async function linkBookToClass(classId: string, bookId: string | null): Promise<BookBundle | null> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    if (!b) throw new Error('Class not found.');
    b.classroom.bookId = bookId;
    b.book = bookId ? createDemoBook() : null;
    await saveDemoBundles(bundles);
    return b.book;
  }
  const res = await req<{ book: BookBundle | null }>(`/api/classes/${classId}/book`, {
    method: 'POST',
    body: JSON.stringify({ bookId }),
  });
  return res.book;
}

// --- Prepared Question Sets -------------------------------------------------

export async function createQuestionSet(
  classId: string,
  input: { title: string; planDate?: string; unitLabel?: string; pageRange?: string; sourceText?: string },
): Promise<QuestionSet> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    if (!b) throw new Error('Class not found.');
    if (b.classroom.bookId === 'preloaded-tn-10-english' && (!b.book || b.book.pages.length < 200)) {
      b.book = await loadFullDemoBook().catch(() => b.book);
    }
    const matchedRange =
      input.pageRange?.trim() ||
      (b.book ? findMatchingTopicPageRange(b.book.topics, input.title, input.unitLabel ?? '') : '');
    let sourceText = (input.sourceText ?? '').trim();
    if (!sourceText && matchedRange && b.book) {
      sourceText = collectPagesExcerpt(b.book.pages, matchedRange, 12000, b.book.book.pageOffset ?? 0);
    }
    const set: QuestionSet = {
      id: uid('set'),
      classId,
      title: input.title.trim(),
      planDate: input.planDate || todayIsoDate(),
      unitLabel: (input.unitLabel ?? '').trim(),
      pageRange: matchedRange,
      sourceText,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: Date.now(),
    };
    b.questionSets.unshift(set);
    await saveDemoBundles(bundles);
    return set;
  }

  const res = await req<{ set: QuestionSet }>(`/api/classes/${classId}/sets`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.set;
}

export async function deleteQuestionSet(classId: string, setId: string): Promise<void> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    if (b) {
      b.questionSets = b.questionSets.filter((s) => s.id !== setId);
      b.questions = b.questions.filter((q) => q.setId !== setId);
    }
    await saveDemoBundles(bundles);
    return;
  }
  await req(`/api/sets/${setId}`, { method: 'DELETE' });
}

// --- Questions --------------------------------------------------------------

export async function generateQuestions(
  classId: string,
  setId: string,
  opts: { count: number; teacherHint: string },
): Promise<{ questions: Question[]; source: string }> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    const set = b?.questionSets.find((s) => s.id === setId);
    if (!b || !set) throw new Error('Question set not found.');
    if (b.classroom.bookId === 'preloaded-tn-10-english' && (!b.book || b.book.pages.length < 200)) {
      b.book = await loadFullDemoBook().catch(() => b.book);
    }
    const range =
      set.pageRange ||
      (b.book ? findMatchingTopicPageRange(b.book.topics, set.title, set.unitLabel) : '');
    const sourceText =
      set.sourceText ||
      (range && b.book ? collectPagesExcerpt(b.book.pages, range, 12000, b.book.book.pageOffset ?? 0) : '');

    const alreadyHave = b.questions.filter((q) => q.setId === setId).map((q) => q.recallPrompt);
    const draftsSpec = buildPassageSpecificQuestions({
      subject: b.classroom.subject,
      topicTitle: set.title,
      pageRange: range,
      sourceText,
      teacherHint: opts.teacherHint,
      count: opts.count,
      alreadyHave,
    });
    const now = Date.now();
    const drafts: Question[] = draftsSpec.map((d, idx) => ({
      id: uid('q'),
      setId,
      recallPrompt: d.recallPrompt,
      reflectPrompt: d.reflectPrompt,
      keyPoints: d.keyPoints,
      modelAnswer: d.modelAnswer,
      difficulty: d.difficulty,
      origin: 'ai' as const,
      approved: false,
      createdAt: now + idx,
    }));
    b.questions.push(...drafts);
    await saveDemoBundles(bundles);
    return { questions: drafts, source: 'demo-passage' };
  }

  return req<{ questions: Question[]; source: string }>(`/api/sets/${setId}/generate`, {
    method: 'POST',
    body: JSON.stringify(opts),
  });
}

export async function createQuestion(
  classId: string,
  setId: string,
  input: {
    recallPrompt: string;
    reflectPrompt: string;
    keyPoints: string[];
    modelAnswer: string;
    difficulty: 1 | 2 | 3;
    approved?: boolean;
  },
): Promise<Question> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    if (!b) throw new Error('Class not found.');
    const q: Question = {
      id: uid('q'),
      setId,
      recallPrompt: input.recallPrompt.trim(),
      reflectPrompt: input.reflectPrompt.trim(),
      keyPoints: input.keyPoints,
      modelAnswer: input.modelAnswer.trim(),
      difficulty: input.difficulty,
      origin: 'teacher',
      approved: input.approved ?? true,
      createdAt: Date.now(),
    };
    b.questions.push(q);
    await saveDemoBundles(bundles);
    return q;
  }

  const res = await req<{ question: Question }>(`/api/sets/${setId}/questions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.question;
}

export async function updateQuestion(
  classId: string,
  questionId: string,
  patch: Partial<Pick<Question, 'recallPrompt' | 'reflectPrompt' | 'keyPoints' | 'modelAnswer' | 'difficulty' | 'approved'>>,
): Promise<Question> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    const q = b?.questions.find((x) => x.id === questionId);
    if (!q) throw new Error('Question not found.');
    Object.assign(q, patch);
    await saveDemoBundles(bundles);
    return q;
  }
  const res = await req<{ question: Question }>(`/api/questions/${questionId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.question;
}

export async function deleteQuestion(classId: string, questionId: string): Promise<void> {
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    if (b) b.questions = b.questions.filter((x) => x.id !== questionId);
    await saveDemoBundles(bundles);
    return;
  }
  await req(`/api/questions/${questionId}`, { method: 'DELETE' });
}

// --- Revision Sessions, Evaluation & Sync -----------------------------------

export async function startRevisionSession(input: {
  classId: string;
  setId: string;
  targetCount: number;
}): Promise<{ session: RevisionSession; offline: boolean }> {
  const session: RevisionSession = {
    id: uid('sess'),
    classId: input.classId,
    setId: input.setId,
    targetCount: clampSessionSize(input.targetCount),
    startedAt: Date.now(),
    endedAt: null,
  };

  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === input.classId);
    if (!b) throw new Error('Class not found.');
    b.sessions.unshift(session);
    await saveDemoBundles(bundles);
    return { session, offline: false };
  }

  const cached = await getCachedClassBundle(input.classId);
  if (cached) {
    cached.sessions.unshift(session);
    await cacheClassBundle(cached);
  }

  try {
    const res = await req<{ session: RevisionSession }>(`/api/classes/${input.classId}/sessions`, {
      method: 'POST',
      body: JSON.stringify(session),
    });
    return { session: res.session, offline: false };
  } catch {
    await enqueueOutbox({
      type: 'createSession',
      classId: input.classId,
      payload: session as unknown as Record<string, unknown>,
      createdAt: Date.now(),
    });
    return { session, offline: true };
  }
}

export async function evaluateSpokenAnswer(input: {
  classId: string;
  setId: string;
  bookText?: string;
  question: Question;
  transcript: string;
  durationSec: number | null;
}): Promise<AiEvaluation> {
  if (isDemoMode() || !navigator.onLine) {
    return heuristicEvaluateAnswer({
      transcript: input.transcript,
      keyPoints: input.question.keyPoints,
      bookText: input.bookText,
      durationSec: input.durationSec,
    });
  }

  try {
    return await req<AiEvaluation>('/api/ai/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        classId: input.classId,
        setId: input.setId,
        questionId: input.question.id,
        recallPrompt: input.question.recallPrompt,
        reflectPrompt: input.question.reflectPrompt,
        keyPoints: input.question.keyPoints,
        modelAnswer: input.question.modelAnswer,
        transcript: input.transcript,
        durationSec: input.durationSec,
      }),
    });
  } catch {
    return heuristicEvaluateAnswer({
      transcript: input.transcript,
      keyPoints: input.question.keyPoints,
      bookText: input.bookText,
      durationSec: input.durationSec,
    });
  }
}

export async function saveStudentResponse(input: {
  classId: string;
  sessionId: string;
  setId: string;
  studentId: string;
  question: Question;
  transcript: string;
  durationSec: number | null;
  aiEval: AiEvaluation | null;
  teacherKnowledge: number | null;
  teacherCommunication: number | null;
  confidence: ConfidenceLevel | null;
  teacherNote: string;
}): Promise<{ record: ResponseRecord; queuedOffline: boolean }> {
  const metrics = computeSpeechMetrics(input.transcript, input.durationSec);
  const now = Date.now();
  const record: ResponseRecord = {
    id: uid('resp'),
    sessionId: input.sessionId,
    studentId: input.studentId,
    questionId: input.question.id,
    setId: input.setId,
    transcript: input.transcript.trim(),
    durationSec: input.durationSec,
    wordCount: metrics.wordCount,
    fillerCount: metrics.fillerCount,
    aiKnowledge: input.aiEval ? clampScore(input.aiEval.knowledge) : null,
    aiCommunication: input.aiEval ? clampScore(input.aiEval.communication) : null,
    teacherKnowledge: input.teacherKnowledge !== null ? clampScore(input.teacherKnowledge) : null,
    teacherCommunication: input.teacherCommunication !== null ? clampScore(input.teacherCommunication) : null,
    confidence: input.confidence,
    coveredPoints: input.aiEval?.coveredPoints ?? [],
    aiFeedback: input.aiEval?.feedback ?? null,
    toneAnalysis: input.aiEval?.toneAnalysis ?? null,
    englishExcellence: input.aiEval?.englishExcellence ?? null,
    practiceTip: input.aiEval?.tip ?? null,
    teacherNote: input.teacherNote.trim() || null,
    createdAt: now,
  };

  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === input.classId);
    if (b) {
      const hadPrior = b.responses.some((r) => r.sessionId === input.sessionId);
      b.responses.unshift(record);
      const stu = b.students.find((s) => s.id === input.studentId);
      if (stu) {
        stu.timesAssessed += 1;
        stu.lastAssessedAt = now;
      }
      const qs = b.questionSets.find((s) => s.id === input.setId);
      if (qs && !hadPrior) {
        qs.usedCount += 1;
        qs.lastUsedAt = now;
      }
      await saveDemoBundles(bundles);
    }
    return { record, queuedOffline: false };
  }

  const cached = await getCachedClassBundle(input.classId);
  if (cached) {
    const hadPrior = cached.responses.some((r) => r.sessionId === input.sessionId);
    cached.responses.unshift(record);
    const stu = cached.students.find((s) => s.id === input.studentId);
    if (stu) {
      stu.timesAssessed += 1;
      stu.lastAssessedAt = now;
    }
    const qs = cached.questionSets.find((s) => s.id === input.setId);
    if (qs && !hadPrior) {
      qs.usedCount += 1;
      qs.lastUsedAt = now;
    }
    await cacheClassBundle(cached);
  }

  try {
    await req(`/api/sessions/${input.sessionId}/responses`, {
      method: 'POST',
      body: JSON.stringify(record),
    });
    return { record, queuedOffline: false };
  } catch {
    await enqueueOutbox({
      type: 'saveResponse',
      classId: input.classId,
      payload: record as unknown as Record<string, unknown>,
      createdAt: now,
    });
    return { record, queuedOffline: true };
  }
}

export async function finishRevisionSession(classId: string, sessionId: string): Promise<void> {
  const endedAt = Date.now();
  if (isDemoMode()) {
    const bundles = await getDemoBundles();
    const b = bundles.find((x) => x.classroom.id === classId);
    const s = b?.sessions.find((x) => x.id === sessionId);
    if (s) s.endedAt = endedAt;
    await saveDemoBundles(bundles);
    return;
  }

  const cached = await getCachedClassBundle(classId);
  if (cached) {
    const s = cached.sessions.find((x) => x.id === sessionId);
    if (s) s.endedAt = endedAt;
    await cacheClassBundle(cached);
  }

  try {
    await req(`/api/sessions/${sessionId}/finish`, {
      method: 'PATCH',
      body: JSON.stringify({ endedAt }),
    });
  } catch {
    await enqueueOutbox({
      type: 'finishSession',
      classId,
      payload: { sessionId, endedAt },
      createdAt: endedAt,
    });
  }
}

export async function syncPendingOutbox(): Promise<{ synced: number; remaining: number }> {
  if (isDemoMode() || !navigator.onLine) {
    return { synced: 0, remaining: await getOutboxCount() };
  }

  const items = await listOutbox();
  if (!items.length) return { synced: 0, remaining: 0 };

  const sessions = items.filter((i) => i.type === 'createSession').map((i) => i.payload);
  const responses = items.filter((i) => i.type === 'saveResponse').map((i) => i.payload);
  const finishSessions = items
    .filter((i) => i.type === 'finishSession')
    .map((i) => i.payload as { sessionId: string; endedAt: number });

  try {
    await req('/api/sync', {
      method: 'POST',
      body: JSON.stringify({ sessions, responses, finishSessions }),
    });
    const ids = items.map((i) => i.id).filter((id): id is number => typeof id === 'number');
    await clearOutboxIds(ids);
    return { synced: ids.length, remaining: 0 };
  } catch {
    return { synced: 0, remaining: items.length };
  }
}

export { getOutboxCount };
