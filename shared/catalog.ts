import type { Book, BookBundle, BookPage, BookTopic } from './types.js';

export interface CurriculumOption {
  id: string;
  label: string;
  shortLabel: string;
  available: boolean;
  statusNote: string;
}

export const CLASS_STANDARDS: readonly CurriculumOption[] = [
  { id: 'Class 6', label: 'Class 6', shortLabel: '6', available: false, statusNote: 'Under development' },
  { id: 'Class 7', label: 'Class 7', shortLabel: '7', available: false, statusNote: 'Under development' },
  { id: 'Class 8', label: 'Class 8', shortLabel: '8', available: false, statusNote: 'Under development' },
  { id: 'Class 9', label: 'Class 9', shortLabel: '9', available: false, statusNote: 'Under development' },
  { id: 'Class 10', label: 'Class 10', shortLabel: '10', available: true, statusNote: 'English Ready' },
  { id: 'Class 11', label: 'Class 11', shortLabel: '11', available: false, statusNote: 'Under development' },
  { id: 'Class 12', label: 'Class 12', shortLabel: '12', available: false, statusNote: 'Under development' },
];

export const CURRICULUM_SUBJECTS: readonly CurriculumOption[] = [
  { id: 'English', label: 'English', shortLabel: 'English', available: true, statusNote: 'Class 10 Ready' },
  { id: 'Tamil', label: 'Tamil', shortLabel: 'Tamil', available: false, statusNote: 'Under development' },
  { id: 'Mathematics', label: 'Mathematics', shortLabel: 'Maths', available: false, statusNote: 'Under development' },
  { id: 'Science', label: 'Science', shortLabel: 'Science', available: false, statusNote: 'Under development' },
  { id: 'Social Science', label: 'Social Science', shortLabel: 'Social', available: false, statusNote: 'Under development' },
];

export const ACTIVE_STANDARD = 'Class 10';
export const ACTIVE_SUBJECT = 'English';

export const CLASS_10_ENGLISH_BOOK_ID = 'preloaded-tn-10-english';

export const CLASS_10_ENGLISH_META: Book = {
  id: CLASS_10_ENGLISH_BOOK_ID,
  fileHash: 'tn-scert-class-10-english-2024-v1',
  title: 'Class 10 English (TN SCERT 2024 Edition)',
  subject: 'English',
  gradeLabel: 'Class 10',
  pageCount: 224,
  pageOffset: 4,
  uploadedBy: null,
  createdAt: 1764720000000,
};

export interface PreloadedTopicSeed {
  id: string;
  unitTitle: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  sortOrder: number;
}

export const CLASS_10_ENGLISH_TOPICS: readonly PreloadedTopicSeed[] = [
  { id: 'c10-eng-u1-prose', unitTitle: 'Unit 1 (June)', title: 'Prose: His First Flight', pageStart: 2, pageEnd: 16, sortOrder: 0 },
  { id: 'c10-eng-u1-poem', unitTitle: 'Unit 1 (June)', title: 'Poem*: Life', pageStart: 17, pageEnd: 20, sortOrder: 1 },
  { id: 'c10-eng-u1-supp', unitTitle: 'Unit 1 (June)', title: 'Supplementary: The Tempest', pageStart: 21, pageEnd: 28, sortOrder: 2 },
  { id: 'c10-eng-u2-prose', unitTitle: 'Unit 2 (July)', title: 'Prose: The Night the Ghost Got In', pageStart: 30, pageEnd: 44, sortOrder: 3 },
  { id: 'c10-eng-u2-poem', unitTitle: 'Unit 2 (July)', title: 'Poem: The Grumble Family', pageStart: 45, pageEnd: 49, sortOrder: 4 },
  { id: 'c10-eng-u2-supp', unitTitle: 'Unit 2 (July)', title: 'Supplementary: Zigzag', pageStart: 50, pageEnd: 58, sortOrder: 5 },
  { id: 'c10-eng-u3-prose', unitTitle: 'Unit 3 (August)', title: 'Prose: Empowered Women Navigating the World', pageStart: 60, pageEnd: 83, sortOrder: 6 },
  { id: 'c10-eng-u3-poem', unitTitle: 'Unit 3 (August)', title: 'Poem*: I am Every Woman', pageStart: 84, pageEnd: 87, sortOrder: 7 },
  { id: 'c10-eng-u3-supp', unitTitle: 'Unit 3 (August)', title: 'Supplementary: The Story of Mulan', pageStart: 88, pageEnd: 92, sortOrder: 8 },
  { id: 'c10-eng-u4-prose', unitTitle: 'Unit 4 (September)', title: 'Prose: The Attic', pageStart: 94, pageEnd: 114, sortOrder: 9 },
  { id: 'c10-eng-u4-poem', unitTitle: 'Unit 4 (September)', title: 'Poem: The Ant and the Cricket', pageStart: 115, pageEnd: 119, sortOrder: 10 },
  { id: 'c10-eng-u4-supp', unitTitle: 'Unit 4 (September)', title: 'Supplementary: The Aged Mother', pageStart: 120, pageEnd: 124, sortOrder: 11 },
  { id: 'c10-eng-u5-prose', unitTitle: 'Unit 5 (October)', title: 'Prose: Tech Bloomers', pageStart: 126, pageEnd: 147, sortOrder: 12 },
  { id: 'c10-eng-u5-poem', unitTitle: 'Unit 5 (October)', title: 'Poem*: The Secret of the Machines', pageStart: 148, pageEnd: 152, sortOrder: 13 },
  { id: 'c10-eng-u5-supp', unitTitle: 'Unit 5 (October)', title: 'Supplementary: A Day in 2889 of an American Journalist', pageStart: 153, pageEnd: 160, sortOrder: 14 },
  { id: 'c10-eng-u6-prose', unitTitle: 'Unit 6 (November)', title: 'Prose: The Last Lesson', pageStart: 162, pageEnd: 178, sortOrder: 15 },
  { id: 'c10-eng-u6-poem', unitTitle: 'Unit 6 (November)', title: 'Poem*: No Men Are Foreign', pageStart: 179, pageEnd: 182, sortOrder: 16 },
  { id: 'c10-eng-u6-supp', unitTitle: 'Unit 6 (November)', title: 'Supplementary: The Little Hero of Holland', pageStart: 183, pageEnd: 187, sortOrder: 17 },
  { id: 'c10-eng-u7-prose', unitTitle: 'Unit 7 (December)', title: 'Prose: The Dying Detective', pageStart: 189, pageEnd: 201, sortOrder: 18 },
  { id: 'c10-eng-u7-poem', unitTitle: 'Unit 7 (December)', title: 'Poem: The House on Elm Street', pageStart: 202, pageEnd: 204, sortOrder: 19 },
  { id: 'c10-eng-u7-supp', unitTitle: 'Unit 7 (December)', title: 'Supplementary: A Dilemma', pageStart: 205, pageEnd: 212, sortOrder: 20 },
  { id: 'c10-eng-appendix', unitTitle: 'Appendix', title: 'Listening Passages (Units 1–7)', pageStart: 213, pageEnd: 217, sortOrder: 21 },
];

export function isClass10Label(className: string): boolean {
  const norm = className.trim().toLowerCase();
  return /\b10\b/.test(norm) || norm === 'x' || /\bclass\s*x\b/.test(norm);
}

export function isEnglishSubject(subject: string): boolean {
  return subject.trim().toLowerCase() === 'english';
}

export function getPreloadedBookIdForClass(className: string, subject: string): string | null {
  if (isClass10Label(className) && isEnglishSubject(subject)) {
    return CLASS_10_ENGLISH_BOOK_ID;
  }
  return null;
}

export function buildClass10EnglishTopics(): BookTopic[] {
  return CLASS_10_ENGLISH_TOPICS.map((t) => ({
    id: t.id,
    bookId: CLASS_10_ENGLISH_BOOK_ID,
    unitTitle: t.unitTitle,
    title: t.title,
    pageStart: t.pageStart,
    pageEnd: t.pageEnd,
    sortOrder: t.sortOrder,
  }));
}

export function buildClass10EnglishBundle(pages: readonly BookPage[]): BookBundle {
  return {
    book: { ...CLASS_10_ENGLISH_META, pageCount: pages.length || CLASS_10_ENGLISH_META.pageCount },
    topics: buildClass10EnglishTopics(),
    pages: [...pages],
  };
}

/** Finds a matching topic page range when teacher leaves pageRange empty. */
export function findMatchingTopicPageRange(
  topics: readonly Pick<BookTopic, 'unitTitle' | 'title' | 'pageStart' | 'pageEnd'>[],
  title: string,
  unitLabel = '',
): string {
  const cleanTitle = title.trim().toLowerCase();
  const cleanUnit = unitLabel.trim().toLowerCase();
  if (!cleanTitle && !cleanUnit) return '';

  const match = topics.find((t) => {
    const tTitle = t.title.toLowerCase();
    const tUnit = t.unitTitle.toLowerCase();
    const titleMatch = cleanTitle && (tTitle.includes(cleanTitle) || cleanTitle.includes(tTitle.replace(/^(prose|poem\*?|supplementary):\s*/i, '')));
    const unitMatch = cleanUnit && (tUnit.includes(cleanUnit) || cleanUnit.includes(tUnit));
    return Boolean(titleMatch || (cleanUnit && !cleanTitle && unitMatch));
  });

  if (!match?.pageStart) return '';
  return match.pageEnd && match.pageEnd !== match.pageStart
    ? `${match.pageStart}-${match.pageEnd}`
    : String(match.pageStart);
}
