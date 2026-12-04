import type { BookPage } from './types.js';

export interface DetectedBookTopic {
  unitTitle: string;
  title: string;
  pageStart: number | null;
  pageEnd: number | null;
}

/** Strips private-use box glyphs (e.g. ▯) and excess spacing from PDF text. */
export function cleanBookText(raw: string): string {
  return raw
    .replace(/[\uE000-\uF8FF\uFFFD\u25A0-\u25FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses page specs like "12-15, 18, 20-21" into sorted unique page numbers.
 */
export function parsePageRangeSpec(spec: string, maxPage = 1000): number[] {
  const pages = new Set<number>();
  for (const rawPart of spec.split(/[,;\s]+/)) {
    const part = rawPart.trim();
    if (!part) continue;
    const range = part.match(/^(\d+)\s*[-–to]+\s*(\d+)$/i);
    if (range) {
      const start = Math.max(1, Math.min(maxPage, Number(range[1])));
      const end = Math.max(start, Math.min(maxPage, Number(range[2])));
      for (let p = start; p <= Math.min(end, start + 50); p++) pages.add(p);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= maxPage) pages.add(n);
    }
  }
  return [...pages].sort((a, b) => a - b);
}

/**
 * Collects textbook excerpt from specific printed or PDF page numbers using optional pageOffset.
 */
export function collectPagesExcerpt(
  pages: readonly BookPage[],
  spec: string,
  maxChars = 12000,
  pageOffset = 0,
): string {
  const maxPdf = pages.reduce((max, p) => Math.max(max, p.pageNumber), pages.length) || 1000;
  const requested = parsePageRangeSpec(spec, maxPdf);
  if (!requested.length) return '';

  // Try applying printed-to-PDF offset first; fall back to direct PDF page numbers if out of bounds.
  const shifted = requested
    .map((n) => n + pageOffset)
    .filter((n) => n >= 1 && n <= maxPdf);
  const usedPrintedOffset = shifted.length > 0 && pageOffset > 0;
  const targetNumbers = new Set(shifted.length > 0 ? shifted : requested);

  const selected = pages
    .filter((p) => targetNumbers.has(p.pageNumber))
    .map((p) => {
      const printedPage = usedPrintedOffset ? Math.max(1, p.pageNumber - pageOffset) : p.pageNumber;
      const cleaned = cleanBookText(p.text).replace(new RegExp(`^${printedPage}\\s+`), '');
      const header = usedPrintedOffset ? `[Page ${p.pageNumber}]\n(Printed p.${printedPage})` : `[Page ${p.pageNumber}]`;
      return `${header}\n${cleaned}`;
    });
  return selected.join('\n\n').slice(0, maxChars);
}

/**
 * Estimates printed-page-to-PDF-page offset (e.g. printed page 1 at PDF page 9 => offset +8)
 * by testing candidate offsets 0..25 across multiple chapters while ignoring the Contents page.
 */
export function detectPageOffset(
  pages: readonly BookPage[],
  topics: readonly DetectedBookTopic[],
): number {
  const tocPageNums = new Set(
    pages
      .slice(0, 22)
      .filter((p) => /\b(contents|table of contents|syllabus)\b/i.test(p.text))
      .map((p) => p.pageNumber),
  );

  const usable = topics.filter((t) => t.pageStart && t.pageStart >= 1).slice(0, 8);
  if (!usable.length) return 0;

  let bestOffset = 0;
  let bestScore = 0;

  for (let offset = 0; offset <= 25; offset++) {
    let score = 0;
    for (const topic of usable) {
      const candidatePdfPage = topic.pageStart! + offset;
      if (tocPageNums.has(candidatePdfPage)) continue;
      const page = pages.find((p) => p.pageNumber === candidatePdfPage);
      if (!page) continue;
      const keywords = topic.title
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 4)
        .slice(0, 3);
      if (!keywords.length) continue;
      const lower = page.text.toLowerCase();
      const hits = keywords.filter((kw) => lower.includes(kw)).length;
      if (hits >= Math.min(2, keywords.length)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestOffset = offset;
    }
  }

  return bestScore > 0 ? bestOffset : 0;
}

/**
 * Finds the Table of Contents / Index pages from the front of a textbook PDF.
 */
export function findTocPages(pages: readonly BookPage[]): BookPage[] {
  const front = pages.slice(0, 22);
  const explicit = front.filter((p) => /\b(contents|table of contents|syllabus|index)\b/i.test(p.text));
  if (explicit.length > 0) {
    const startNum = Math.max(1, explicit[0].pageNumber);
    return front.filter((p) => p.pageNumber >= startNum && p.pageNumber <= startNum + 5);
  }
  return front.slice(0, 10);
}

/**
 * Parses Indian/global textbook Contents pages (e.g., "1 Laws of Motion 1", "Unit 14 Transportation in Plants ... 200")
 * and falls back cleanly to heading detection across pages.
 */
export function detectTopicsFromPages(pages: readonly BookPage[], fallbackTitle = 'Textbook'): DetectedBookTopic[] {
  const tocPages = findTocPages(pages);
  const tocText = tocPages.map((p) => p.text).join('\n');

  // Pattern A: Matches Contents entries like "1. Laws of Motion 1", "14 Transportation in Plants ... 200", or "Unit 1 Forces 1-14"
  const tocMatches: DetectedBookTopic[] = [];
  const maxAllowedPage = Math.max(pages.length, 1);
  const entryRe = /(?<=^|\s)(?:Unit\s+)?(\d{1,2})[.)\s]+([A-Z][A-Za-z0-9 ,&:'"()\-/]{3,85}?)[.\s…_]{1,30}(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?(?=\s|$)/g;
  let m: RegExpExecArray | null;
  while ((m = entryRe.exec(tocText)) !== null) {
    const unitNum = Number(m[1]);
    const title = cleanBookText(m[2]).replace(/[.\s…_-]+$/, '');
    const startPage = Number(m[3]);
    const explicitEnd = m[4] ? Number(m[4]) : null;
    if (
      title.length >= 4 &&
      !/^(page|unit|chapter|edition|published|govt|state|isbn|term|std)/i.test(title) &&
      startPage >= 1 &&
      startPage <= 500 &&
      (pages.length < 15 || startPage <= maxAllowedPage) &&
      !tocMatches.some((t) => t.title.toLowerCase() === title.toLowerCase())
    ) {
      tocMatches.push({
        unitTitle: `Unit ${unitNum}`,
        title,
        pageStart: startPage,
        pageEnd: explicitEnd && explicitEnd >= startPage ? explicitEnd : null,
      });
    }
    if (tocMatches.length >= 45) break;
  }

  if (tocMatches.length >= 3) {
    for (let i = 0; i < tocMatches.length; i++) {
      if (tocMatches[i].pageEnd) continue;
      const next = tocMatches[i + 1];
      if (next?.pageStart && tocMatches[i].pageStart && next.pageStart > tocMatches[i].pageStart!) {
        tocMatches[i].pageEnd = next.pageStart - 1;
      } else if (tocMatches[i].pageStart) {
        tocMatches[i].pageEnd = Math.min(Math.max(pages.length, tocMatches[i].pageStart! + 12), tocMatches[i].pageStart! + 14);
      }
    }
    return tocMatches;
  }

  // Pattern B: Scan page beginnings for Unit/Chapter headings
  const found: DetectedBookTopic[] = [];
  let currentUnit = 'Contents';
  const unitRe = /\b(Unit|Chapter|Lesson|Module)\s+(\d{1,2})\b[:.\-\s]*([A-Z][A-Za-z0-9 ,&:'"()-]{3,75})/;

  for (const page of pages) {
    if (page.pageNumber <= 4) continue;
    const head = cleanBookText(page.text.slice(0, 320));
    const match = head.match(unitRe);
    if (match) {
      const unitTag = `${match[1]} ${match[2]}`;
      const title = match[3].trim();
      if (!found.some((f) => f.title.toLowerCase() === title.toLowerCase())) {
        currentUnit = unitTag;
        found.push({
          unitTitle: currentUnit,
          title,
          pageStart: page.pageNumber,
          pageEnd: page.pageNumber,
        });
      }
    }
    if (found.length >= 40) break;
  }

  if (found.length > 0) {
    for (let i = 0; i < found.length; i++) {
      const next = found[i + 1];
      found[i].pageEnd = next?.pageStart ? Math.max(found[i].pageStart!, next.pageStart - 1) : pages.length;
    }
    return found;
  }

  // Fallback clean sections
  const span = Math.max(8, Math.ceil(pages.length / 10));
  const sections: DetectedBookTopic[] = [];
  for (let start = 1; start <= pages.length; start += span) {
    const end = Math.min(pages.length, start + span - 1);
    sections.push({
      unitTitle: fallbackTitle.slice(0, 40),
      title: `Section Pages ${start}–${end}`,
      pageStart: start,
      pageEnd: end,
    });
  }
  return sections;
}
