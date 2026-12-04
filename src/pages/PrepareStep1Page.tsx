import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen } from 'lucide-react';
import { collectPagesExcerpt, parsePageRangeSpec } from '@shared/syllabus';
import { todayIsoDate, type BookTopic, type ClassBundle } from '@shared/types';
import { createQuestionSet } from '../lib/api';
import { ErrorNote } from '../components/Ui';

export default function PrepareStep1Page({
  bundle,
  onCreated,
}: {
  bundle: ClassBundle;
  onCreated: () => void;
}) {
  const { classroom, book } = bundle;
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const initialTopicId = params.get('bookTopicId');
  const prefilled = book?.topics.find((t) => t.id === initialTopicId) ?? null;

  const [planDate, setPlanDate] = useState(todayIsoDate());
  const [title, setTitle] = useState(prefilled?.title ?? '');
  const [unitLabel, setUnitLabel] = useState(prefilled?.unitTitle ?? '');
  const [pageRange, setPageRange] = useState(
    prefilled?.pageStart
      ? `${prefilled.pageStart}${prefilled.pageEnd && prefilled.pageEnd !== prefilled.pageStart ? `-${prefilled.pageEnd}` : ''}`
      : '',
  );
  const [selectedBookTopicId, setSelectedBookTopicId] = useState<string>(prefilled?.id ?? '');
  const [chapterFilter, setChapterFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchedPages = useMemo(() => {
    if (!book || !pageRange.trim()) return [];
    const maxPrinted = Math.max(book.book.pageCount - (book.book.pageOffset ?? 0), 1);
    return parsePageRangeSpec(pageRange, maxPrinted);
  }, [book, pageRange]);

  const excerptPreview = useMemo(() => {
    if (!book || !pageRange.trim()) return '';
    return collectPagesExcerpt(book.pages, pageRange, 12000, book.book.pageOffset ?? 0);
  }, [book, pageRange]);

  const filteredTopics = useMemo(() => {
    if (!book) return [];
    const q = chapterFilter.trim().toLowerCase();
    if (!q) return book.topics;
    return book.topics.filter(
      (t) => t.title.toLowerCase().includes(q) || t.unitTitle.toLowerCase().includes(q),
    );
  }, [book, chapterFilter]);

  function selectBookChapter(t: BookTopic) {
    setSelectedBookTopicId(t.id);
    setTitle(t.title);
    setUnitLabel(t.unitTitle);
    if (t.pageStart) {
      setPageRange(t.pageEnd && t.pageEnd !== t.pageStart ? `${t.pageStart}-${t.pageEnd}` : String(t.pageStart));
    }
  }

  async function handleNext(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError('Enter a topic name or pick a chapter from the book.');
    setBusy(true);
    setError(null);
    try {
      const sourceText =
        book && pageRange.trim()
          ? collectPagesExcerpt(book.pages, pageRange, 12000, book.book.pageOffset ?? 0)
          : '';
      const created = await createQuestionSet(classroom.id, {
        title: title.trim(),
        planDate,
        unitLabel: unitLabel.trim(),
        pageRange: pageRange.trim(),
        sourceText,
      });
      onCreated();
      navigate(`/class/${classroom.id}/prepare/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create question set.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleNext} className="stack">
      <div className="row-between">
        <div>
          <span className="eyebrow">Step 1 of 2 · Topic & Date</span>
          <h2>Prepare Question Set</h2>
        </div>
        {!book && (
          <Link to={`/class/${classroom.id}/book`}>
            <button type="button" className="btn-sm">
              <BookOpen size={14} /> Link English Book
            </button>
          </Link>
        )}
      </div>

      <section className="card stack">
        <div className="grid-2">
          <label>
            Date
            <input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} required />
          </label>
          <label>
            Topic / Chapter Name
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Transportation in Plants"
              required
            />
          </label>
        </div>

        <div className="grid-2">
          <label>
            Unit / Section (optional)
            <input
              value={unitLabel}
              onChange={(e) => setUnitLabel(e.target.value)}
              placeholder="e.g. Unit 14"
            />
          </label>
          <label>
            Book Page Numbers (optional)
            <input
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              placeholder={book ? 'e.g. 4-6' : 'e.g. 12-15'}
            />
            {book && pageRange.trim() && (
              <span className="hint">
                {matchedPages.length > 0
                  ? `${matchedPages.length} printed page${matchedPages.length === 1 ? '' : 's'} matched · narrow to 2–4 pages for sharper questions`
                  : 'Enter valid printed page numbers (e.g. 4-7).'}
              </span>
            )}
          </label>
        </div>

        {excerptPreview && (
          <div className="stack-sm">
            <span className="muted small">
              <strong>Textbook passage loaded</strong> ({excerptPreview.length.toLocaleString()} chars ready for question generation):
            </span>
            <div className="excerpt-box">{excerptPreview.slice(0, 460)}{excerptPreview.length > 460 ? '…' : ''}</div>
          </div>
        )}
      </section>

      {book && book.topics.length > 0 && (
        <section className="card stack-sm">
          <div className="row-between">
            <div style={{ minWidth: 0 }}>
              <strong className="book-heading">{book.book.title}</strong>
              <p className="muted small">Tap a chapter to auto-fill topic, unit, and exact pages.</p>
            </div>
            <input
              type="text"
              value={chapterFilter}
              onChange={(e) => setChapterFilter(e.target.value)}
              placeholder="Search topic…"
              style={{ maxWidth: 200 }}
            />
          </div>
          <div className="chapter-grid">
            {filteredTopics.map((t) => (
              <button
                key={t.id}
                type="button"
                className={selectedBookTopicId === t.id ? 'chapter-item active' : 'chapter-item'}
                onClick={() => selectBookChapter(t)}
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
              </button>
            ))}
          </div>
        </section>
      )}

      <ErrorNote message={error} />

      <button type="submit" className="primary big" disabled={busy || !title.trim()}>
        {busy ? 'Creating set…' : 'Next: Generate / Write Questions'} <ArrowRight size={17} />
      </button>
    </form>
  );
}
