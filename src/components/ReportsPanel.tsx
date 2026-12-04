import { useMemo, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { finalScore, summarizeStudentResponses, totalOutOf20 } from '@shared/scoring';
import { formatClassLabel, type ClassBundle, type Question, type QuestionSet, type ResponseRecord, type Student } from '@shared/types';
import { EmptyState, ScorePill } from './Ui';

export default function ReportsPanel({ bundle }: { bundle: ClassBundle }) {
  const { classroom, students, questionSets, questions, responses } = bundle;
  const activeStudents = students.filter((s) => s.active);
  const [filter, setFilter] = useState<'all' | 'quiet_thinker' | 'confident_guesser' | 'guided_support' | 'unassessed'>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const setMap = useMemo(() => new Map<string, QuestionSet>(questionSets.map((s) => [s.id, s])), [questionSets]);
  const questionMap = useMemo(() => new Map<string, Question>(questions.map((q) => [q.id, q])), [questions]);

  const studentSummaries = useMemo(() => {
    return activeStudents.map((s) => {
      const mine = responses.filter((r) => r.studentId === s.id);
      const stats = summarizeStudentResponses(mine);
      return { student: s, responses: mine, stats };
    });
  }, [activeStudents, responses]);

  const classAgg = useMemo(() => {
    const kVals: number[] = [];
    const cVals: number[] = [];
    for (const r of responses) {
      const k = finalScore({ ai: r.aiKnowledge, teacher: r.teacherKnowledge });
      const c = finalScore({ ai: r.aiCommunication, teacher: r.teacherCommunication });
      if (k !== null) kVals.push(k);
      if (c !== null) cVals.push(c);
    }
    const avg = (arr: number[]) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
    const assessedCount = studentSummaries.filter((x) => x.stats.assessed > 0).length;
    const coveragePct = activeStudents.length ? Math.round((assessedCount / activeStudents.length) * 100) : 0;
    return { avgKnowledge: avg(kVals), avgCommunication: avg(cVals), assessedCount, coveragePct };
  }, [responses, studentSummaries, activeStudents.length]);

  const topicBreakdown = useMemo(() => {
    return questionSets
      .map((qs) => {
        const rows = responses.filter((r) => {
          const q = r.questionId ? questionMap.get(r.questionId) : null;
          return r.setId === qs.id || q?.setId === qs.id;
        });
        const kScores = rows
          .map((r) => finalScore({ ai: r.aiKnowledge, teacher: r.teacherKnowledge }))
          .filter((v): v is number => v !== null);
        const cScores = rows
          .map((r) => finalScore({ ai: r.aiCommunication, teacher: r.teacherCommunication }))
          .filter((v): v is number => v !== null);
        const avg = (arr: number[]) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
        return { set: qs, attempts: rows.length, knowledgeAvg: avg(kScores), communicationAvg: avg(cScores) };
      })
      .filter((t) => t.attempts > 0)
      .sort((a, b) => (a.knowledgeAvg ?? 99) - (b.knowledgeAvg ?? 99));
  }, [questionSets, responses, questionMap]);

  const filteredStudents = studentSummaries.filter((row) => (filter === 'all' ? true : row.stats.diagnostic === filter));
  const selectedProfile = studentSummaries.find((x) => x.student.id === selectedStudentId) ?? null;

  function exportCsv() {
    const header = ['Roll No', 'Student', 'Turns', 'Knowledge Avg', 'Speaking Avg', 'Total (/20)', 'Profile'];
    const lines = studentSummaries.map(({ student, stats }) => [
      student.rollNo ?? '',
      `"${student.name.replace(/"/g, '""')}"`,
      stats.assessed,
      stats.knowledgeAvg ?? '',
      stats.communicationAvg ?? '',
      stats.knowledgeAvg !== null && stats.communicationAvg !== null
        ? Math.round((stats.knowledgeAvg + stats.communicationAvg) * 10) / 10
        : '',
      `"${stats.diagnosticLabel}"`,
    ]);
    const csv = [header.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${formatClassLabel(classroom).replace(/[^a-z0-9]+/gi, '_')}_report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (activeStudents.length === 0) {
    return <EmptyState title="No students yet">Add students to track oral progress and reports.</EmptyState>;
  }

  return (
    <div className="stack">
      <div className="row-between no-print">
        <h2 className="section-title">Class & Student Reports</h2>
        <div className="row-actions">
          <button type="button" className="btn-sm" onClick={exportCsv}>
            <Download size={14} /> CSV
          </button>
          <button type="button" className="btn-sm" onClick={() => window.print()}>
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      <section className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Coverage</span>
          <strong className="kpi-val">{classAgg.coveragePct}%</strong>
          <span className="muted small">{classAgg.assessedCount}/{activeStudents.length} students</span>
        </div>
        <div className="kpi-card teal">
          <span className="kpi-label">Knowledge</span>
          <strong className="kpi-val">{classAgg.avgKnowledge ?? '–'}<small>/10</small></strong>
          <span className="muted small">Concept recall</span>
        </div>
        <div className="kpi-card sky">
          <span className="kpi-label">Speaking</span>
          <strong className="kpi-val">{classAgg.avgCommunication ?? '–'}<small>/10</small></strong>
          <span className="muted small">Tone & English</span>
        </div>
      </section>

      {topicBreakdown.length > 0 && (
        <section className="card stack-sm">
          <h3>Topics (Weakest First)</h3>
          {topicBreakdown.map(({ set, attempts, knowledgeAvg, communicationAvg }) => (
            <div key={set.id} className="compact-row">
              <div>
                <strong>{set.title}</strong>
                <span className="muted small"> · {attempts} ans</span>
              </div>
              <div className="row-actions">
                <ScorePill value={knowledgeAvg} label="K" />
                <ScorePill value={communicationAvg} label="S" />
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="card stack-sm">
        <div className="row-between">
          <h3>Students ({filteredStudents.length})</h3>
          <select
            className="compact-select no-print"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            aria-label="Filter students by diagnostic profile"
          >
            <option value="all">All students</option>
            <option value="quiet_thinker">Needs Expression</option>
            <option value="confident_guesser">Concept Gap</option>
            <option value="guided_support">Guided Support</option>
            <option value="unassessed">Not Yet Assessed</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>K</th>
                <th>S</th>
                <th>Total</th>
                <th>Profile</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map(({ student, stats }) => {
                const tot =
                  stats.knowledgeAvg !== null && stats.communicationAvg !== null
                    ? Math.round((stats.knowledgeAvg + stats.communicationAvg) * 10) / 10
                    : null;
                return (
                  <tr
                    key={student.id}
                    className={selectedStudentId === student.id ? 'active-row' : 'clickable-row'}
                    onClick={() => setSelectedStudentId(selectedStudentId === student.id ? null : student.id)}
                  >
                    <td>
                      <button type="button" className="link-btn">
                        {student.rollNo ? `${student.rollNo}. ` : ''}
                        {student.name}
                      </button>
                      <span className="muted small"> ({stats.assessed})</span>
                    </td>
                    <td><ScorePill value={stats.knowledgeAvg} /></td>
                    <td><ScorePill value={stats.communicationAvg} /></td>
                    <td><strong>{tot !== null ? `${tot}/20` : '–'}</strong></td>
                    <td><span className={`diag-badge ${stats.diagnostic}`}>{stats.diagnosticLabel}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {selectedProfile && (
        <StudentProfileCard
          student={selectedProfile.student}
          responses={selectedProfile.responses}
          setMap={setMap}
          questionMap={questionMap}
          onClose={() => setSelectedStudentId(null)}
        />
      )}
    </div>
  );
}

function StudentProfileCard({
  student,
  responses,
  setMap,
  questionMap,
  onClose,
}: {
  student: Student;
  responses: ResponseRecord[];
  setMap: Map<string, QuestionSet>;
  questionMap: Map<string, Question>;
  onClose: () => void;
}) {
  const stats = summarizeStudentResponses(responses);
  const chronological = [...responses].sort((a, b) => a.createdAt - b.createdAt);

  return (
    <section className="card profile-drawer stack-sm">
      <div className="row-between">
        <div>
          <span className={`diag-badge ${stats.diagnostic}`}>{stats.diagnosticLabel}</span>
          <h3>{student.rollNo ? `${student.rollNo}. ` : ''}{student.name}</h3>
          <p className="muted small">
            {stats.assessed} turns · Knowledge {stats.knowledgeAvg ?? '–'}/10 · Speaking {stats.communicationAvg ?? '–'}/10
          </p>
        </div>
        <button type="button" className="icon-btn no-print" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>

      {chronological.length >= 2 && <DualTrendChart rows={chronological} />}

      {responses.length === 0 ? (
        <p className="muted small">No oral turns recorded yet.</p>
      ) : (
        <div className="stack-sm">
          {responses.map((r) => {
            const q = r.questionId ? questionMap.get(r.questionId) : undefined;
            const qs = r.setId ? setMap.get(r.setId) : q ? setMap.get(q.setId) : undefined;
            const aiTot = totalOutOf20(r.aiKnowledge, r.aiCommunication);
            const teacherTot = totalOutOf20(r.teacherKnowledge, r.teacherCommunication);
            const wpm = r.durationSec && r.durationSec > 0 ? Math.round((r.wordCount / r.durationSec) * 60) : null;

            return (
              <article key={r.id} className="history-item">
                <div className="row-between">
                  <span className="muted small">{new Date(r.createdAt).toLocaleDateString()} · {qs?.title ?? 'Revision'}</span>
                  <div className="row-actions">
                    {aiTot !== null && <span className="badge subtle">AI {aiTot}/20</span>}
                    {teacherTot !== null && <span className="badge ok">Teacher {teacherTot}/20</span>}
                    {r.confidence && <span className={`badge ${r.confidence}`}>{r.confidence}</span>}
                  </div>
                </div>
                {q && <p className="small"><strong>Q:</strong> {q.recallPrompt}</p>}
                {r.transcript && <blockquote className="transcript-quote">“{r.transcript}”</blockquote>}
                {(r.durationSec || r.wordCount > 0) && (
                  <p className="muted small">{r.wordCount}w · {r.durationSec ?? '–'}s{wpm ? ` · ${wpm} WPM` : ''}</p>
                )}
                {r.toneAnalysis && <p className="small"><strong>Tone:</strong> {r.toneAnalysis}</p>}
                {r.englishExcellence && <p className="small"><strong>English:</strong> {r.englishExcellence}</p>}
                {r.practiceTip && <p className="small tip-line">Tip: {r.practiceTip}</p>}
                {r.teacherNote && <p className="muted small">Note: {r.teacherNote}</p>}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function DualTrendChart({ rows }: { rows: ResponseRecord[] }) {
  const width = 420;
  const height = 110;
  const pad = 16;
  const spanX = width - pad * 2;
  const spanY = height - pad * 2;

  const toPoints = (getter: (r: ResponseRecord) => number | null) =>
    rows
      .map((r, i) => {
        const val = getter(r);
        if (val === null) return null;
        const x = pad + (rows.length === 1 ? spanX / 2 : (i / (rows.length - 1)) * spanX);
        const y = pad + spanY - (val / 10) * spanY;
        return { x, y };
      })
      .filter((p): p is { x: number; y: number } => p !== null);

  const kPts = toPoints((r) => finalScore({ ai: r.aiKnowledge, teacher: r.teacherKnowledge }));
  const cPts = toPoints((r) => finalScore({ ai: r.aiCommunication, teacher: r.teacherCommunication }));
  const poly = (pts: { x: number; y: number }[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="stack-xs">
      <div className="trend-legend">
        <span><i className="dot teal" /> Knowledge</span>
        <span><i className="dot sky" /> Speaking</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="trend-svg" role="img" aria-label="Score trend">
        {[0, 5, 10].map((v) => {
          const y = pad + spanY - (v / 10) * spanY;
          return <line key={v} x1={pad} x2={width - pad} y1={y} y2={y} stroke="#dbe8e5" strokeDasharray="3 3" />;
        })}
        {kPts.length >= 2 && <polyline fill="none" stroke="#0d6e61" strokeWidth="2.5" points={poly(kPts)} />}
        {cPts.length >= 2 && <polyline fill="none" stroke="#0ea5e9" strokeWidth="2.5" points={poly(cPts)} />}
        {kPts.map((p, i) => <circle key={`k-${i}`} cx={p.x} cy={p.y} r="3.5" fill="#0d6e61" />)}
        {cPts.map((p, i) => <circle key={`c-${i}`} cx={p.x} cy={p.y} r="3.5" fill="#0ea5e9" />)}
      </svg>
    </div>
  );
}
