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
    setBusy('Generating Recall + Reflect questions…');
    setError(null);
    setNotice(null);
    try {
      const res = await generateQuestions(bundle.classroom.id, set.id, { count: 3, teacherHint });
      const msg =
        res.source === 'heuristic' || res.source === 'demo-passage'
          ? `Generated ${res.questions.length} page-grounded drafts directly from textbook text (${set.pageRange ? `p.${set.pageRange}` : 'lesson'}). Review & approve below.`
          : `Generated ${res.questions.length} AI drafts (${res.source}) from ${set.pageRange ? `p.${set.pageRange}` : 'lesson'}. Review & approve below.`;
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
            <ArrowLeft size={14} /> Step 1: Change topic
          </Link>
          <h2>{set.title}</h2>
          <p className="muted small">
            Step 2 of 2 · {set.planDate}
            {set.pageRange ? ` · Book pages ${set.pageRange}` : ''} · {approvedCount} approved
          </p>
        </div>
      </div>

      <section className="card stack-sm">
        <div className="inline-add">
          <input
            type="text"
            value={teacherHint}
            onChange={(e) => setTeacherHint(e.target.value)}
            placeholder="Focus e.g. seagull & mother (p.4), glossary words, poem theme"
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
          Tap <strong>Generate</strong> to create Recall + Reflect questions from your topic/book pages, or write your own.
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
  const [recallPrompt, setRecallPrompt] = useState('');
  const [reflectPrompt, setReflectPrompt] = useState('');
  const [pointsText, setPointsText] = useState('');
  const [modelAnswer, setModelAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!recallPrompt.trim()) return;
    setBusy(true);
    try {
      await createQuestion(classId, setId, {
        recallPrompt,
        reflectPrompt: reflectPrompt.trim() || 'Explain why this matters in your own words with one example.',
        keyPoints: pointsText.split('\n').map((l) => l.trim()).filter(Boolean),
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
        1. Recall (core fact)
        <textarea rows={2} value={recallPrompt} onChange={(e) => setRecallPrompt(e.target.value)} required />
      </label>
      <label>
        2. Reflect (own-words explanation)
        <textarea rows={2} value={reflectPrompt} onChange={(e) => setReflectPrompt(e.target.value)} />
      </label>
      <div className="grid-2">
        <label>
          Key points (one per line)
          <textarea rows={2} value={pointsText} onChange={(e) => setPointsText(e.target.value)} />
        </label>
        <label>
          Class recap answer
          <textarea rows={2} value={modelAnswer} onChange={(e) => setModelAnswer(e.target.value)} />
        </label>
      </div>
      <div className="row-actions">
        <button type="submit" className="primary" disabled={busy || !recallPrompt.trim()}>Save & approve</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function QuestionCard({ classId, q, onChanged }: { classId: string; q: Question; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [recallPrompt, setRecallPrompt] = useState(q.recallPrompt);
  const [reflectPrompt, setReflectPrompt] = useState(q.reflectPrompt);
  const [pointsText, setPointsText] = useState(q.keyPoints.join('\n'));
  const [modelAnswer, setModelAnswer] = useState(q.modelAnswer);
  const [busy, setBusy] = useState(false);

  async function save(approve?: boolean) {
    setBusy(true);
    try {
      await updateQuestion(classId, q.id, {
        recallPrompt,
        reflectPrompt,
        keyPoints: pointsText.split('\n').map((s) => s.trim()).filter(Boolean),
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
        <label>Recall<textarea rows={2} value={recallPrompt} onChange={(e) => setRecallPrompt(e.target.value)} /></label>
        <label>Reflect<textarea rows={2} value={reflectPrompt} onChange={(e) => setReflectPrompt(e.target.value)} /></label>
        <label>Key points<textarea rows={2} value={pointsText} onChange={(e) => setPointsText(e.target.value)} /></label>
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
        <span className={q.approved ? 'badge ok' : 'badge warn'}>{q.approved ? 'Approved' : 'Verify AI draft'}</span>
        <span className="badge subtle">{q.origin === 'ai' ? 'AI' : 'Teacher'}</span>
      </div>
      <p className="small"><strong>Recall:</strong> {q.recallPrompt}</p>
      <p className="small"><strong>Reflect:</strong> {q.reflectPrompt}</p>
      {q.keyPoints.length > 0 && (
        <ul className="kp-list">
          {q.keyPoints.map((kp, i) => <li key={i}>{kp}</li>)}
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
