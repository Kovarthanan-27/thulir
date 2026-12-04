import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckCircle2, FileUp, Lock, RefreshCw, Sparkles } from 'lucide-react';
import { CLASS_10_ENGLISH_BOOK_ID } from '@shared/catalog';
import type { Book, ClassBundle } from '@shared/types';
import {
  linkBookToClass,
  listSharedBooks,
  lookupSharedBook,
  reparseBookIndex,
  uploadAndLinkBook,
} from '../lib/api';
import { ErrorNote, NoticeNote } from '../components/Ui';

export default function BookPage({ bundle, onChanged }: { bundle: ClassBundle; onChanged: () => void }) {
  const { classroom, book } = bundle;
  const isPreloadedLocked = book?.book.id === CLASS_10_ENGLISH_BOOK_ID || (classroom.name.includes('10') && classroom.subject === 'English');

  const [sharedBooks, setSharedBooks] = useState<Book[]>([]);
  const [switching, setSwitching] = useState(!book && !isPreloadedLocked);
  const [unitFilter, setUnitFilter] = useState('All');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const unitGroups = useMemo(() => {
    if (!book) return [];
    const seen = new Set<string>();
    for (const t of book.topics) seen.add(t.unitTitle);
    return ['All', ...seen];
  }, [book]);

  const filteredTopics = useMemo(() => {
    if (!book) return [];
    if (unitFilter === 'All') return book.topics;
    return book.topics.filter((t) => t.unitTitle === unitFilter);
  }, [book, unitFilter]);

  async function openBookSwitch() {
    setSwitching(true);
    listSharedBooks().then(setSharedBooks).catch(() => undefined);
  }

  async function handlePdfUpload(file: File | null) {
    if (!file) return;
    setBusy('Checking shared book library…');
    setError(null);
    setNotice(null);
    try {
      const { extractPdfBook, sha256Hex } = await import('../lib/pdfParser');
      const fileHash = await sha256Hex(file);
      const existing = await lookupSharedBook(fileHash);
      if (existing) {
        await linkBookToClass(classroom.id, existing.book.id);
        setNotice(`Reused "${existing.book.title}" instantly from shared cache.`);
        setSwitching(false);
        onChanged();
        return;
      }

      setBusy('Extracting textbook pages locally…');
      const title = file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ');
      const parsed = await extractPdfBook(file, title);
      if (!parsed.pages.some((p) => p.text.trim())) {
        throw new Error('This PDF has no selectable English text (image-only scan).');
      }

      setBusy(`Indexing ${parsed.pageCount} pages & extracting table of contents…`);
      const res = await uploadAndLinkBook({
        classId: classroom.id,
        fileHash,
        title,
        subject: classroom.subject,
        gradeLabel: classroom.name,
        pages: parsed.pages,
        outlineTopics: parsed.outlineTopics,
      });
      setNotice(`Saved "${res.bundle.book.title}" (${res.bundle.book.pageCount} pages · ${res.tocSource}).`);
      setSwitching(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Book upload failed.');
    } finally {
      setBusy(null);
    }
  }

  async function handleReparse() {
    if (!book) return;
    setBusy('Re-extracting units, chapters & page numbers…');
    setError(null);
    setNotice(null);
    try {
      const res = await reparseBookIndex(book.book.id);
      setNotice(`Updated ${res.bundle.topics.length} chapters (${res.tocSource}).`);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not re-parse book index.');
    } finally {
      setBusy(null);
    }
  }

  async function reuseBook(bookId: string) {
    setBusy('Linking shared book…');
    setError(null);
    try {
      await linkBookToClass(classroom.id, bookId);
      setSwitching(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link book.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h2>Class 10 English Syllabus</h2>
          <p className="muted small">
            {isPreloadedLocked
              ? 'Pre-loaded digitized textbook with exact unit and printed page mapping.'
              : 'Upload once—chapters, pages & content are cached and shared across all teachers.'}
          </p>
        </div>
        {book && !switching && !isPreloadedLocked && (
          <div className="row-actions">
            <button type="button" className="btn-sm" disabled={!!busy} onClick={handleReparse}>
              <Sparkles size={14} /> Re-parse Index
            </button>
            <button type="button" className="btn-sm" onClick={openBookSwitch}>
              <RefreshCw size={14} /> Switch
            </button>
          </div>
        )}
      </div>

      <ErrorNote message={error} />
      <NoticeNote message={notice} />
      {busy && <div className="notice-note">{busy}</div>}

      {book && !switching ? (
        <section className="card stack-sm">
          <div className="row-between">
            <div style={{ minWidth: 0 }}>
              <span className="eyebrow">
                <CheckCircle2 size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                {isPreloadedLocked ? 'Pre-Loaded Curriculum Book' : 'Linked Textbook'}
              </span>
              <h3 className="book-heading">{book.book.title}</h3>
              <p className="muted small">
                {book.book.pageCount} pages · {book.topics.length} lessons (Units 1–7)
                {book.book.pageOffset > 0 ? ` · printed pages p.2–217` : ''}
              </p>
            </div>
            <Link to={`/class/${classroom.id}/prepare`}>
              <button type="button" className="primary btn-sm">
                Prepare Questions <ArrowRight size={14} />
              </button>
            </Link>
          </div>

          {unitGroups.length > 2 && (
            <div className="option-pills" role="tablist" aria-label="Filter syllabus by unit">
              {unitGroups.map((u) => (
                <button
                  key={u}
                  type="button"
                  className={unitFilter === u ? 'pill active' : 'pill'}
                  onClick={() => setUnitFilter(u)}
                >
                  {u}
                </button>
              ))}
            </div>
          )}

          <div className="chapter-grid" style={{ maxHeight: 460 }}>
            {filteredTopics.map((t) => (
              <Link
                key={t.id}
                to={`/class/${classroom.id}/prepare?bookTopicId=${encodeURIComponent(t.id)}`}
                className="chapter-item"
                style={{ textDecoration: 'none' }}
              >
                <div className="chapter-item-text">
                  <span className="muted small">{t.unitTitle}</span>
                  <strong>{t.title}</strong>
                </div>
                {t.pageStart && (
                  <span className="badge subtle chapter-pages">
                    p.{t.pageStart}{t.pageEnd && t.pageEnd !== t.pageStart ? `–${t.pageEnd}` : ''}
                  </span>
                )}
              </Link>
            ))}
          </div>

          {isPreloadedLocked && (
            <div className="subcard preloaded-book-note">
              <Lock size={14} />
              <span className="small muted">
                Custom PDF uploads & Classes 6–12 / additional subjects will unlock in the next phase.
              </span>
            </div>
          )}
        </section>
      ) : (
        <div className="stack">
          <section className="card stack-sm">
            <h3>Upload English Textbook PDF</h3>
            <div className="upload-box">
              <FileUp size={24} />
              <p className="small muted">
                Select your English textbook PDF. Index units & pages are extracted automatically; duplicate books reuse instantly.
              </p>
              <input
                type="file"
                accept="application/pdf"
                disabled={!!busy}
                onChange={(e) => void handlePdfUpload(e.target.files?.[0] ?? null)}
              />
            </div>
            {book && (
              <button type="button" className="link-btn" onClick={() => setSwitching(false)}>
                Keep current book
              </button>
            )}
          </section>

          {sharedBooks.length > 0 && (
            <section className="card stack-sm">
              <h3>Shared Books (Tap to Reuse)</h3>
              <div className="set-list">
                {sharedBooks.map((b) => (
                  <div key={b.id} className="compact-row">
                    <div style={{ minWidth: 0 }}>
                      <strong className="book-heading"><BookOpen size={14} /> {b.title}</strong>
                      <div className="muted small">{b.gradeLabel || b.subject} · {b.pageCount} pages</div>
                    </div>
                    <button type="button" className="btn-sm primary" disabled={!!busy} onClick={() => void reuseBook(b.id)}>
                      Use Book
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
