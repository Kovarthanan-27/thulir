import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { ClassBundle, Question } from '@shared/types';
import { createQuestion, deleteQuestion, generateQuestions, updateQuestion } from '../lib/api';
import { EmptyState, ErrorNote, NoticeNote } from '../components/Ui';

export default function PrepareStep2Page({
  bundle,
  onChanged,
}: {
  bundle: ClassBundle;
  onChanged: () => void;
}) {
  const { setId } = useParams<{ setId: string }>();
  const navigate = useNavigate();

  const set = bundle.questionSets.find((s) => s.id === setId) ?? null;
  const setQuestions = set ? bundle.questions.filter((q) => q.setId === set.id) : [];

  const [teacherHint, setTeacherHint] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showWriteForm, setShowWriteForm] = useState(false);

  if (!set) {
    return (
      <div className="stack">
        <ErrorNote message="Question set not found." />
        <Link to={`/class/${bundle.classroom.id}/prepare`}>Back to Step 1</Link>
      </div>
    );
  }

  async function handleGenerate() {
    if (!set) return;
    setBusy('Generating page-specific questions…');
    setError(null);
    setNotice(null);
    try {
      const res = await generateQuestions(bundle.classroom.id, set.id, { count: 3, teacherHint });
      const msg =
        res.source === 'heuristic' || res.source === 'demo-passage'
          ? `Generated ${res.questions.length} drafts from textbook pages (${set.pageRange ? `p.${set.pageRange}` : 'lesson'}). Approve below.`
          : `Generated ${res.questions.length} AI drafts (${res.source}) from ${set.pageRange ? `p.${set.pageRange}` : 'lesson'}. Approve below.`;
      setNotice(msg);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(null);
    }
  }

  const approvedCount = setQuestions.filter((q) => q.approved).length;

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <Link to={`/class/${bundle.classroom.id}/prepare`} className="crumb-link">
            <ArrowLeft size={14} /> Step 1: Change unit / pages
          </Link>
          <h2>{set.title}</h2>
          <p className="muted small">
            Step 2 of 2 · {set.planDate}
            {set.pageRange ? ` · p.${set.pageRange}` : ''} · {approvedCount} approved
          </p>
        </div>
      </div>

      <section className="card stack-sm">
        <div className="inline-add">
          <input
            type="text"
            value={teacherHint}
            onChange={(e) => setTeacherHint(e.target.value)}
            placeholder="Focus e.g. seagull & mother (p.4), glossary words"
          />
          <button type="button" className="primary" onClick={handleGenerate} disabled={!!busy}>
            <Sparkles size={15} /> Generate
          </button>
          <button type="button" onClick={() => setShowWriteForm((v) => !v)}>
            <Plus size={15} /> Write Own
          </button>
        </div>

        <ErrorNote message={error} />
        <NoticeNote message={notice} />
        {busy && <div className="notice-note">{busy}</div>}
      </section>

      {showWriteForm && (
        <WriteQuestionForm
          classId={bundle.classroom.id}
          setId={set.id}
          onCreated={() => {
            setShowWriteForm(false);
            onChanged();
          }}
          onCancel={() => setShowWriteForm(false)}
        />
      )}

      {setQuestions.length === 0 ? (
        <EmptyState title="No questions in this set yet">
          Tap <strong>Generate</strong> to create questions from your textbook pages, or write your own.
        </EmptyState>
      ) : (
        <ul className="q-list">
          {setQuestions.map((q) => (
            <QuestionCard key={q.id} classId={bundle.classroom.id} q={q} onChanged={onChanged} />
          ))}
        </ul>
      )}

      <button
        type="button"
        className="primary big"
        onClick={() => navigate(`/class/${bundle.classroom.id}/run?select=${set.id}`)}
      >
        Done Preparing · Go to Run ({approvedCount} ready)
      </button>
    </div>
  );
}

function WriteQuestionForm({
  classId,
  setId,
  onCreated,
  onCancel,
}: {
  classId: string;
  setId: string;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [questionText, setQuestionText] = useState('');
  const [pointsText, setPointsText] = useState('');
  const [modelAnswer, setModelAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!questionText.trim()) return;
    setBusy(true);
    try {
      await createQuestion(classId, setId, {
        recallPrompt: questionText.trim(),
        reflectPrompt: '',
        keyPoints: pointsText.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3),
        modelAnswer,
        difficulty: 2,
        approved: true,
      });
      onCreated();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="subcard stack-sm">
      <h3>Write Question</h3>
      <label>
        Oral Question
        <textarea
          rows={2}
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          placeholder="Ask a specific textbook question for students to speak about..."
          required
        />
      </label>
      <div className="grid-2">
        <label>
          Key points (up to 3 short bullets)
          <textarea rows={2} value={pointsText} onChange={(e) => setPointsText(e.target.value)} placeholder="Point 1&#10;Point 2" />
        </label>
        <label>
          Class recap answer (optional)
          <textarea rows={2} value={modelAnswer} onChange={(e) => setModelAnswer(e.target.value)} />
        </label>
      </div>
      <div className="row-actions">
        <button type="submit" className="primary" disabled={busy || !questionText.trim()}>Save & approve</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function QuestionCard({ classId, q, onChanged }: { classId: string; q: Question; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [questionText, setQuestionText] = useState(q.recallPrompt);
  const [pointsText, setPointsText] = useState(q.keyPoints.join('\n'));
  const [modelAnswer, setModelAnswer] = useState(q.modelAnswer);
  const [busy, setBusy] = useState(false);

  async function save(approve?: boolean) {
    setBusy(true);
    try {
      await updateQuestion(classId, q.id, {
        recallPrompt: questionText.trim(),
        reflectPrompt: '',
        keyPoints: pointsText.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3),
        modelAnswer,
        approved: approve ?? q.approved,
      });
      setEditing(false);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteQuestion(classId, q.id);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <li className="q-card stack-sm">
        <label>Question<textarea rows={2} value={questionText} onChange={(e) => setQuestionText(e.target.value)} /></label>
        <label>Key points (max 3)<textarea rows={2} value={pointsText} onChange={(e) => setPointsText(e.target.value)} /></label>
        <label>Class recap<textarea rows={2} value={modelAnswer} onChange={(e) => setModelAnswer(e.target.value)} /></label>
        <div className="row-actions">
          <button type="button" className="primary" onClick={() => void save(true)} disabled={busy}>Save & approve</button>
          <button type="button" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </li>
    );
  }

  return (
    <li className={`q-card ${q.approved ? 'approved' : ''}`}>
      <div className="row-actions">
        <span className={q.approved ? 'badge ok' : 'badge warn'}>{q.approved ? 'Approved' : 'Verify draft'}</span>
        <span className="badge subtle">{q.origin === 'ai' ? 'AI' : 'Teacher'}</span>
      </div>
      <p className="q-prompt-main">{q.recallPrompt}</p>
      {q.keyPoints.length > 0 && (
        <ul className="kp-list kp-compact">
          {q.keyPoints.slice(0, 3).map((kp, i) => <li key={i}>{kp}</li>)}
        </ul>
      )}
      <div className="row-actions">
        {!q.approved && (
          <button type="button" className="primary btn-sm" onClick={() => void save(true)} disabled={busy}>
            <Check size={14} /> Approve
          </button>
        )}
        <button type="button" className="btn-sm" onClick={() => setEditing(true)} disabled={busy}>
          <Pencil size={14} /> Edit
        </button>
        <button type="button" className="btn-sm danger" onClick={remove} disabled={busy}>
          <Trash2 size={14} /> Delete
        </button>
      </div>
    </li>
  );
}
