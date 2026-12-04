export type ConfidenceLevel = 'hesitant' | 'steady' | 'confident';
export type QuestionOrigin = 'ai' | 'teacher';
export type AiSource = 'gemini' | 'groq' | 'heuristic';

export type StudentDiagnostic =
  | 'fluent_achiever'
  | 'quiet_thinker'
  | 'confident_guesser'
  | 'guided_support'
  | 'unassessed';

export interface Teacher {
  id: string;
  email: string;
  name: string;
  schoolName: string;
  createdAt: number;
}

export interface Book {
  id: string;
  fileHash: string;
  title: string;
  subject: string;
  gradeLabel: string;
  pageCount: number;
  pageOffset: number;
  uploadedBy: string | null;
  createdAt: number;
}

export interface BookPage {
  pageNumber: number;
  text: string;
}

export interface BookTopic {
  id: string;
  bookId: string;
  unitTitle: string;
  title: string;
  pageStart: number | null;
  pageEnd: number | null;
  sortOrder: number;
}

export interface BookBundle {
  book: Book;
  topics: BookTopic[];
  pages: BookPage[];
}

export interface ClassRoom {
  id: string;
  teacherId: string;
  name: string;
  section: string;
  subject: string;
  sessionSize: number;
  bookId: string | null;
  createdAt: number;
  studentCount?: number;
  assessedCount?: number;
  unusedSetCount?: number;
  totalSetCount?: number;
  bookTitle?: string | null;
}

export interface Student {
  id: string;
  classId: string;
  rollNo: number | null;
  name: string;
  active: boolean;
  timesAssessed: number;
  lastAssessedAt: number | null;
  createdAt: number;
}

export interface QuestionSet {
  id: string;
  classId: string;
  title: string;
  planDate: string;
  unitLabel: string;
  pageRange: string;
  sourceText: string;
  usedCount: number;
  lastUsedAt: number | null;
  createdAt: number;
}

export interface Question {
  id: string;
  setId: string;
  recallPrompt: string;
  reflectPrompt: string;
  keyPoints: string[];
  modelAnswer: string;
  difficulty: 1 | 2 | 3;
  origin: QuestionOrigin;
  approved: boolean;
  createdAt: number;
}

export interface RevisionSession {
  id: string;
  classId: string;
  setId: string | null;
  targetCount: number;
  startedAt: number;
  endedAt: number | null;
}

export interface ResponseRecord {
  id: string;
  sessionId: string;
  studentId: string;
  questionId: string | null;
  setId: string | null;
  transcript: string;
  durationSec: number | null;
  wordCount: number;
  fillerCount: number;
  aiKnowledge: number | null;
  aiCommunication: number | null;
  teacherKnowledge: number | null;
  teacherCommunication: number | null;
  confidence: ConfidenceLevel | null;
  coveredPoints: string[];
  aiFeedback: string | null;
  toneAnalysis: string | null;
  englishExcellence: string | null;
  practiceTip: string | null;
  teacherNote: string | null;
  createdAt: number;
}

export interface AiEvaluation {
  knowledge: number;
  communication: number;
  coveredPoints: string[];
  feedback: string;
  toneAnalysis: string;
  englishExcellence: string;
  tip: string;
  source: AiSource;
}

export interface ClassBundle {
  classroom: ClassRoom;
  book: BookBundle | null;
  students: Student[];
  questionSets: QuestionSet[];
  questions: Question[];
  responses: ResponseRecord[];
  sessions: RevisionSession[];
}

export function formatClassLabel(c: Pick<ClassRoom, 'name' | 'section'>): string {
  return c.section.trim() ? `${c.name} · ${c.section.trim()}` : c.name;
}

export function todayIsoDate(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
