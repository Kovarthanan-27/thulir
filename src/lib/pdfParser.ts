import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { cleanBookText, type DetectedBookTopic } from '@shared/syllabus';
import type { BookPage } from '@shared/types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractedBookPayload {
  pages: BookPage[];
  outlineTopics: DetectedBookTopic[];
  pageCount: number;
}

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function resolveDestPage(doc: pdfjsLib.PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    let target = dest;
    if (typeof target === 'string') target = await doc.getDestination(target);
    if (Array.isArray(target) && target[0]) {
      const idx = await doc.getPageIndex(target[0]);
      return idx + 1;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Extracts clean text per page locally in the browser (strips PDF glyph artifacts)
 * and reads PDF bookmarks if available; otherwise the backend parses the Contents index via AI.
 */
export async function extractPdfBook(file: File, fallbackTitle: string): Promise<ExtractedBookPayload> {
  const buffer = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buffer }).promise;
  const maxPages = Math.min(doc.numPages, 350);
  const pages: BookPage[] = [];

  for (let pageNumber = 1; pageNumber <= maxPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const raw = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
    pages.push({ pageNumber, text: cleanBookText(raw) });
  }

  const outline = await doc.getOutline().catch(() => null);
  const outlineTopics: DetectedBookTopic[] = [];

  if (outline && outline.length > 0) {
    for (const unit of outline) {
      const unitTitle = cleanBookText(unit.title) || fallbackTitle;
      if (unit.items && unit.items.length > 0) {
        for (const child of unit.items) {
          const p = await resolveDestPage(doc, child.dest);
          outlineTopics.push({
            unitTitle: unitTitle.slice(0, 100),
            title: cleanBookText(child.title).slice(0, 140),
            pageStart: p,
            pageEnd: p,
          });
        }
      } else {
        const p = await resolveDestPage(doc, unit.dest);
        outlineTopics.push({
          unitTitle: fallbackTitle,
          title: unitTitle.slice(0, 140),
          pageStart: p,
          pageEnd: p,
        });
      }
      if (outlineTopics.length >= 80) break;
    }

    for (let i = 0; i < outlineTopics.length; i++) {
      const cur = outlineTopics[i];
      const next = outlineTopics[i + 1];
      if (cur.pageStart && next?.pageStart) {
        cur.pageEnd = Math.max(cur.pageStart, next.pageStart - 1);
      } else if (cur.pageStart) {
        cur.pageEnd = maxPages;
      }
    }
  }

  return { pages, outlineTopics, pageCount: doc.numPages };
}
