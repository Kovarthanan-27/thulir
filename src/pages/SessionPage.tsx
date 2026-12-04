import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Mic, SkipForward, Square, Sparkles, UserX } from 'lucide-react';
import { clampSessionSize, pickStudents, shuffle } from '@shared/rotation';
import { computeSpeechMetrics, finalScore, scoreBand, totalOutOf20 } from '@shared/scoring';
import {
  formatClassLabel,
  type AiEvaluation,
  type ClassBundle,
  type ConfidenceLevel,
  type Question,
  type Student,
} from '@shared/types';
import {
  evaluateSpokenAnswer,
  finishRevisionSession,
  getClassBundle,
  saveStudentResponse,
  startRevisionSession,
} from '../lib/api';
import { speechSupported, startSpeechCapture, type SpeechHandle } from '../lib/speech';
import { ConfidenceSelector, ErrorNote, NoticeNote, ScorePill, Slider0to10 } from '../components/Ui';

interface CompletedTurn {
  student: Student;
  aiTotal: number | null;
  teacherTotal: number | null;
  knowledge: number | null;
  communication: number | null;
  confidence: ConfidenceLevel | null;
}

export default function SessionPage({ onOutboxChange }: { onOutboxChange: () => void }) {
  const { classId, setId } = useParams<{ classId: string; setId: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const [bundle, setBundle] = useState<ClassBundle | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [offlineSession, setOfflineSession] = useState(false);
  const [queue, setQueue] = useState<Student[]>([]);
  const [skippedIds, setSkippedIds] = useState<Set<string>>(new Set());
  const [questionPool, setQuestionPool] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [completed, setCompleted] = useState<CompletedTurn[]>([]);
  const [startedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);

  const requestedCount = clampSessionSize(Number(params.get('count') || 5));

  useEffect(() => {
    let active = true;
    (async () => {
      if (!classId || !setId) return;
      try {
        const data = await getClassBundle(classId);
        if (!active) return;
        const approved = data.questions.filter((q) => q.approved && q.setId === setId);
        const eligibleStudents = data.students.filter((s) => s.active);
        const pickedIds = pickStudents(eligibleStudents, requestedCount);
        const pickedStudents = pickedIds
          .map((id) => eligibleStudents.find((s) => s.id === id))
          .filter((s): s is Student => Boolean(s));

        const started = await startRevisionSession({
          classId,
          setId,
          targetCount: requestedCount,
        });

        if (!active) return;
        setBundle(data);
        setSessionId(started.session.id);
        setOfflineSession(started.offline);
        setQueue(pickedStudents);
        setQuestionPool(shuffle(approved));
        onOutboxChange();
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to start session.');
      }
    })();
    return () => {
      active = false;
    };
  }, [classId, setId, requestedCount, onOutboxChange]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    return () => void lock?.release();
  }, []);

  if (error) {
    return (
      <main className="page narrow">
        <ErrorNote message={error} />
        <Link to={`/class/${classId}/run`}>Back to Run</Link>
      </main>
    );
  }
  if (!bundle || !sessionId || !setId) return <main className="page muted small">Starting revision…</main>;

  const setObj = bundle.questionSets.find((s) => s.id === setId);
  const elapsedSec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const clock = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`;

  function handleSkipAbsent() {
    if (!bundle) return;
    const current = queue[index];
    if (!current) return;
    const nextSkipped = new Set(skippedIds).add(current.id);
    const exclude = new Set([...nextSkipped, ...queue.map((s) => s.id)]);
    const [replacementId] = pickStudents(bundle.students, 1, Math.random, exclude);
    const copy = queue.slice();
    if (replacementId) {
      const replacement = bundle.students.find((s) => s.id === replacementId);
      if (replacement) copy[index] = replacement;
    } else {
      copy.splice(index, 1);
    }
    setSkippedIds(nextSkipped);
    setQueue(copy);
  }

  async function finishAndExit(dest: 'reports' | 'run') {
    if (bundle && sessionId) {
      await finishRevisionSession(bundle.classroom.id, sessionId);
      onOutboxChange();
      navigate(`/class/${bundle.classroom.id}/${dest}`);
    }
  }

  if (questionPool.length === 0 || queue.length === 0 || index >= queue.length) {
    return (
      <main className="page narrow stack">
        <div className="card stack">
          <div className="row-actions">
            <CheckCircle2 size={26} style={{ color: 'var(--ok)' }} />
            <div>
              <h1>{completed.length > 0 ? 'Revision Complete' : 'Ready'}</h1>
              <p className="muted small">
                {formatClassLabel(bundle.classroom)} · {setObj?.title ?? ''} · Elapsed {clock}
              </p>
            </div>
          </div>

          {offlineSession && (
            <NoticeNote message="Offline mode: saved locally and will sync automatically when online." />
          )}

          {completed.length === 0 ? (
            <p className="muted small">No approved questions or students available.</p>
          ) : (
            <div>
              {completed.map((turn) => (
                <div key={turn.student.id} className="summary-row">
                  <div>
                    <strong>{turn.student.rollNo ? `${turn.student.rollNo}. ` : ''}{turn.student.name}</strong>
                    {turn.confidence && <span className={`badge ${turn.confidence}`} style={{ marginLeft: 6 }}>{turn.confidence}</span>}
                  </div>
                  <div className="row-actions">
                    {turn.aiTotal !== null && <span className="badge subtle">AI {turn.aiTotal}/20</span>}
                    {turn.teacherTotal !== null && <span className="badge ok">Teacher {turn.teacherTotal}/20</span>}
                    <ScorePill value={turn.knowledge} label="K" />
                    <ScorePill value={turn.communication} label="S" />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid-2">
            <button type="button" className="primary" onClick={() => void finishAndExit('reports')}>
              View Reports
            </button>
            <button type="button" onClick={() => void finishAndExit('run')}>
              Back to Run Sets
            </button>
          </div>
        </div>
      </main>
    );
  }

  const student = queue[index];
  const question = questionPool[index % questionPool.length];

  return (
    <main className="session-page">
      <div className="session-topbar">
        <span>
          Student <strong>{index + 1}</strong> / <strong>{queue.length}</strong>
        </span>
        <span className="clock">{clock}</span>
        <button type="button" className="link-btn" onClick={() => void finishAndExit('run')}>
          End
        </button>
      </div>

      <StudentStageTurn
        key={`${student.id}-${question.id}`}
        classId={bundle.classroom.id}
        sessionId={sessionId}
        setId={setId}
        bookText={setObj?.sourceText ?? ''}
        student={student}
        question={question}
        canSwapQuestion={questionPool.length > 1}
        onSwapQuestion={() => {
          if (questionPool.length > 1) {
            const copy = questionPool.slice();
            const cur = copy[index % copy.length];
            copy[index % copy.length] = copy[(index + 1) % copy.length];
            copy[(index + 1) % copy.length] = cur;
            setQuestionPool(copy);
          }
        }}
        onSkipAbsent={handleSkipAbsent}
        onCompleted={(turn) => {
          setCompleted((prev) => [...prev, turn]);
          setIndex((i) => i + 1);
          onOutboxChange();
        }}
      />
    </main>
  );
}

type TurnPhase = 'ready' | 'listening' | 'review' | 'evaluating' | 'scored';

function StudentStageTurn({
  classId,
  sessionId,
  setId,
  bookText,
  student,
  question,
  canSwapQuestion,
  onSwapQuestion,
  onSkipAbsent,
  onCompleted,
}: {
  classId: string;
  sessionId: string;
  setId: string;
  bookText: string;
  student: Student;
  question: Question;
  canSwapQuestion: boolean;
  onSwapQuestion: () => void;
  onSkipAbsent: () => void;
  onCompleted: (turn: CompletedTurn) => void;
}) {
  const [phase, setPhase] = useState<TurnPhase>('ready');
  const [lang, setLang] = useState<'en-IN' | 'en-US'>('en-IN');
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [turnSeconds, setTurnSeconds] = useState(0);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [evalResult, setEvalResult] = useState<AiEvaluation | null>(null);
  const [knowledge, setKnowledge] = useState(6);
  const [communication, setCommunication] = useState(6);
  const [confidence, setConfidence] = useState<ConfidenceLevel>('steady');
  const [teacherNote, setTeacherNote] = useState('');
  const [showRecap, setShowRecap] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const micRef = useRef<SpeechHandle | null>(null);
  const listenStartedRef = useRef<number>(0);

  useEffect(() => () => micRef.current?.stop(), []);

  useEffect(() => {
    if (phase !== 'listening') return;
    const id = setInterval(() => {
      setTurnSeconds(Math.floor((Date.now() - listenStartedRef.current) / 1000));
    }, 500);
    return () => clearInterval(id);
  }, [phase]);

  function startListening() {
    setNotice(null);
    listenStartedRef.current = Date.now();
    setTurnSeconds(0);
    const handle = startSpeechCapture({
      lang,
      initialText: transcript,
      onUpdate: (finalText, partial) => {
        setTranscript(finalText);
        setInterim(partial);
      },
      onNotice: (msg) => setNotice(msg),
      onStopped: () => {
        const elapsed = Math.max(1, Math.round((Date.now() - listenStartedRef.current) / 1000));
        setDurationSec(elapsed);
        setInterim('');
        setPhase((cur) => (cur === 'listening' ? 'review' : cur));
      },
    });
    if (!handle) {
      setNotice('Speech recognition unavailable. Type a brief summary or score manually.');
      setPhase('review');
      return;
    }
    micRef.current = handle;
    setPhase('listening');
  }

  function stopListening() {
    const elapsed = Math.max(1, Math.round((Date.now() - listenStartedRef.current) / 1000));
    setDurationSec(elapsed);
    micRef.current?.stop();
    setInterim('');
    setPhase('review');
  }

  async function runEvaluation() {
    setPhase('evaluating');
    setNotice(null);
    try {
      const res = await evaluateSpokenAnswer({ classId, setId, bookText, question, transcript, durationSec });
      setEvalResult(res);
      setKnowledge(res.knowledge);
      setCommunication(res.communication);
      setPhase('scored');
    } catch {
      enterManualScoring();
    }
  }

  function enterManualScoring() {
    setEvalResult(null);
    setPhase('scored');
  }

  async function saveTurn() {
    setSaving(true);
    try {
      await saveStudentResponse({
        classId,
        sessionId,
        setId,
        studentId: student.id,
        question,
        transcript,
        durationSec,
        aiEval: evalResult,
        teacherKnowledge: knowledge,
        teacherCommunication: communication,
        confidence,
        teacherNote,
      });
      onCompleted({
        student,
        aiTotal: evalResult ? totalOutOf20(evalResult.knowledge, evalResult.communication) : null,
        teacherTotal: totalOutOf20(knowledge, communication),
        knowledge: finalScore({ ai: evalResult?.knowledge, teacher: knowledge }),
        communication: finalScore({ ai: evalResult?.communication, teacher: communication }),
        confidence,
      });
    } finally {
      setSaving(false);
    }
  }

  const liveMetrics = computeSpeechMetrics(transcript, durationSec ?? (turnSeconds || null));
  const aiTotal = evalResult ? evalResult.knowledge + evalResult.communication : null;
  const teacherTotal = knowledge + communication;

  return (
    <div className="stack-sm">
      <div className="row-between">
        <h2>{student.rollNo ? `#${student.rollNo} ` : ''}{student.name}</h2>
        <div className="row-actions">
          {phase === 'ready' && canSwapQuestion && (
            <button type="button" className="btn-sm" onClick={onSwapQuestion}>
              <SkipForward size={14} /> Swap Q
            </button>
          )}
          {phase === 'ready' && (
            <button type="button" className="btn-sm" onClick={onSkipAbsent}>
              <UserX size={14} /> Absent
            </button>
          )}
        </div>
      </div>

      <section className="chalkboard" aria-label="Oral Question">
        <p className="chalk-hint">Class listens & thinks silently while {student.name} answers aloud.</p>
        <div className="chalk-block">
          <span className="chalk-tag recall">1. RECALL</span>
          <p className="chalk-text">{question.recallPrompt}</p>
        </div>
        <div className="chalk-block">
          <span className="chalk-tag reflect">2. REFLECT</span>
          <p className="chalk-text">{question.reflectPrompt}</p>
        </div>
      </section>

      <NoticeNote message={notice} />

      {phase === 'ready' && (
        <div className="card stack-sm">
          <div className="row-between">
            <span className="small muted">Accent:</span>
            <div className="row-actions">
              <button type="button" className={lang === 'en-IN' ? 'pill active' : 'pill'} onClick={() => setLang('en-IN')}>
                English (India)
              </button>
              <button type="button" className={lang === 'en-US' ? 'pill active' : 'pill'} onClick={() => setLang('en-US')}>
                English (Global)
              </button>
            </div>
          </div>

          {speechSupported() ? (
            <button type="button" className="primary big" onClick={startListening}>
              <Mic size={18} /> Start Listening (Mic)
            </button>
          ) : (
            <button type="button" className="primary big" onClick={() => setPhase('review')}>
              Type Summary / Score
            </button>
          )}
          <button type="button" className="big-secondary" onClick={enterManualScoring}>
            Score Manually On-the-Spot
          </button>
        </div>
      )}

      {phase === 'listening' && (
        <div className="card stack-sm">
          <div className="row-between">
            <span className="live-indicator"><span className="pulse-dot" /> Listening… {turnSeconds}s</span>
            <span className="muted small">{liveMetrics.wordCount} words</span>
          </div>
          <div className="live-transcript" aria-live="polite">
            {transcript || <span className="muted">Speak clearly near phone…</span>}{' '}
            {interim && <span className="muted">{interim}</span>}
          </div>
          <button type="button" className="primary big" onClick={stopListening}>
            <Square size={16} /> Stop & Evaluate
          </button>
        </div>
      )}

      {phase === 'review' && (
        <div className="card stack-sm">
          <label>
            Spoken transcript ({liveMetrics.wordCount} words{liveMetrics.wordsPerMinute ? ` · ${liveMetrics.wordsPerMinute} WPM` : ''})
            <textarea rows={3} value={transcript} onChange={(e) => setTranscript(e.target.value)} />
          </label>
          <button type="button" className="primary big" onClick={runEvaluation} disabled={transcript.trim().length < 2}>
            <Sparkles size={17} /> Evaluate Knowledge, Tone & English
          </button>
          <div className="grid-2">
            <button type="button" onClick={enterManualScoring}>Score Manually Only</button>
            <button type="button" onClick={startListening}><Mic size={14} /> Resume Mic</button>
          </div>
        </div>
      )}

      {phase === 'evaluating' && (
        <div className="card center">
          <p className="notice-note">Analyzing textbook relevance, tone & spoken English…</p>
        </div>
      )}

      {phase === 'scored' && (
        <div className="card stack-sm">
          {evalResult && (
            <div className="eval-box stack-xs">
              <div className="row-between">
                <strong>AI Evaluation · {aiTotal} / 20</strong>
                <span className="badge subtle">
                  K {evalResult.knowledge}/10 · S {evalResult.communication}/10 · {evalResult.source === 'heuristic' ? 'Local' : evalResult.source.toUpperCase()}
                </span>
              </div>
              <p><strong>Book Knowledge:</strong> {evalResult.feedback}</p>
              <p><strong>Tone Analysis:</strong> {evalResult.toneAnalysis}</p>
              <p><strong>English Excellence:</strong> {evalResult.englishExcellence}</p>
              <p className="small tip-line">Practice Next: {evalResult.tip}</p>
            </div>
          )}

          <div className="row-between">
            <strong>Your On-the-Spot Score (Teacher)</strong>
            <span className="badge ok">Total {teacherTotal} / 20</span>
          </div>

          <Slider0to10
            label="Subject Knowledge"
            hint="Book-grounded recall & reflection"
            value={knowledge}
            accent="teal"
            onChange={setKnowledge}
          />
          <Slider0to10
            label="Communication & English"
            hint={`Clarity, tone & fluency (${scoreBand(communication)})`}
            value={communication}
            accent="sky"
            onChange={setCommunication}
          />

          <ConfidenceSelector value={confidence} onChange={setConfidence} />

          <input
            type="text"
            value={teacherNote}
            onChange={(e) => setTeacherNote(e.target.value)}
            placeholder="Quick note (optional)"
            maxLength={200}
          />

          <button type="button" className="btn-sm" onClick={() => setShowRecap((v) => !v)}>
            {showRecap ? <EyeOff size={14} /> : <Eye size={14} />}{' '}
            {showRecap ? 'Hide Class Recap' : 'Show Class Recap'}
          </button>

          {showRecap && (
            <div className="chalkboard">
              <span className="chalk-tag recall">CLASS RECAP</span>
              {question.keyPoints.length > 0 && (
                <ul className="recap-points">
                  {question.keyPoints.map((kp, i) => <li key={i}>{kp}</li>)}
                </ul>
              )}
              {question.modelAnswer && <p className="recap-answer">{question.modelAnswer}</p>}
            </div>
          )}

          <button type="button" className="primary big" onClick={saveTurn} disabled={saving}>
            {saving ? 'Saving…' : 'Save & Next Student'}
          </button>
        </div>
      )}
    </div>
  );
}
