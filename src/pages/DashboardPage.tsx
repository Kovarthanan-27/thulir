import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, Layers, Plus, RotateCcw, Users } from 'lucide-react';
import { formatClassLabel, type ClassRoom, type Teacher } from '@shared/types';
import { listClasses, resetDemoData } from '../lib/api';
import ClassFormModal from '../components/ClassFormModal';
import { EmptyState, ErrorNote } from '../components/Ui';

export default function DashboardPage({ teacher, demo }: { teacher: Teacher; demo: boolean }) {
  const navigate = useNavigate();
  const [classes, setClasses] = useState<ClassRoom[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await listClasses(teacher.id);
      setClasses(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load classes.');
    }
  }, [teacher.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleResetDemo() {
    await resetDemoData();
    void load();
  }

  return (
    <main className="page">
      <div className="row-between dash-top">
        <div>
          <span className="eyebrow">{teacher.schoolName || 'Teacher'}</span>
          <h1>Your Classes</h1>
        </div>
        <div className="row-actions">
          {demo && (
            <button type="button" className="btn-sm" onClick={handleResetDemo}>
              <RotateCcw size={14} /> Reset
            </button>
          )}
          <button type="button" className="primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> New Class
          </button>
        </div>
      </div>

      <ErrorNote message={error} />

      {classes === null ? (
        <p className="muted small">Loading classes…</p>
      ) : classes.length === 0 ? (
        <EmptyState
          title="Add your first class"
          action={
            <button type="button" className="primary" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> Create Class
            </button>
          }
        >
          Choose Class 10, English, your section name, and student list — textbook syllabus is pre-loaded.
        </EmptyState>
      ) : (
        <div className="class-grid">
          {classes.map((c) => (
            <Link key={c.id} to={`/class/${c.id}/run`} className="class-card">
              <div className="row-between">
                <span className="subject-pill">{c.subject}</span>
                {(c.unusedSetCount ?? 0) > 0 && (
                  <span className="badge ok">{c.unusedSetCount} unused set{c.unusedSetCount === 1 ? '' : 's'}</span>
                )}
              </div>
              <h2>{formatClassLabel(c)}</h2>
              <div className="class-meta">
                <span><Users size={14} /> {c.studentCount ?? 0} students</span>
                <span><Layers size={14} /> {c.totalSetCount ?? 0} sets</span>
                {c.bookTitle && <span><BookOpen size={14} /> {c.bookTitle}</span>}
              </div>
              <div className="class-foot">
                <span>Open</span>
                <ChevronRight size={15} />
              </div>
            </Link>
          ))}
        </div>
      )}

      {showCreate && (
        <ClassFormModal
          onClose={() => setShowCreate(false)}
          onSaved={(classId) => {
            setShowCreate(false);
            navigate(`/class/${classId}/run`);
          }}
        />
      )}
    </main>
  );
}
