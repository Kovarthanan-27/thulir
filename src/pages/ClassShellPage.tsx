import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, BookOpen, ListChecks, Menu, Pencil, Play, Trash2, Users, X } from 'lucide-react';
import { formatClassLabel, type ClassBundle } from '@shared/types';
import { deleteClass, getClassBundle } from '../lib/api';
import ClassFormModal from '../components/ClassFormModal';
import ReportsPanel from '../components/ReportsPanel';
import { ErrorNote } from '../components/Ui';
import RunPage from './RunPage';
import PrepareStep1Page from './PrepareStep1Page';
import PrepareStep2Page from './PrepareStep2Page';
import BookPage from './BookPage';
import StudentsPage from './StudentsPage';

export default function ClassShellPage() {
  const { classId } = useParams<{ classId: string }>();
  const navigate = useNavigate();

  const [bundle, setBundle] = useState<ClassBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showEdit, setShowEdit] = useState(false);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      const data = await getClassBundle(classId);
      setBundle(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load class.');
    }
  }, [classId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleDelete() {
    if (!bundle) return;
    setMenuOpen(false);
    if (!confirm(`Delete ${formatClassLabel(bundle.classroom)} and all its records?`)) return;
    await deleteClass(bundle.classroom.id);
    navigate('/');
  }

  if (error) {
    return (
      <main className="page">
        <ErrorNote message={error} />
        <Link to="/">Back to classes</Link>
      </main>
    );
  }
  if (!bundle) return <main className="page muted small">Loading classroom…</main>;

  const { classroom, students, questionSets } = bundle;
  const activeCount = students.filter((s) => s.active).length;
  const unusedCount = questionSets.filter((s) => s.usedCount === 0).length;
  const base = `/class/${classroom.id}`;

  return (
    <main className="page">
      <header className="class-shell-header no-print">
        <div className="class-shell-top">
          <div className="class-shell-left">
            <button
              type="button"
              className="icon-btn hamburger-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Open classroom menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div className="class-title-line">
              <h1>{formatClassLabel(classroom)}</h1>
              <span className="subject-pill">{classroom.subject}</span>
            </div>
          </div>

          <Link to="/" className="crumb-link">
            <ArrowLeft size={14} /> Classes
          </Link>
        </div>

        <nav className={menuOpen ? 'class-nav open' : 'class-nav'} aria-label="Classroom navigation">
          <NavLink to={`${base}/run`} onClick={() => setMenuOpen(false)}>
            <Play size={15} /> Run {unusedCount > 0 ? `(${unusedCount})` : ''}
          </NavLink>
          <NavLink to={`${base}/prepare`} onClick={() => setMenuOpen(false)}>
            <ListChecks size={15} /> Prepare
          </NavLink>
          <NavLink to={`${base}/book`} onClick={() => setMenuOpen(false)}>
            <BookOpen size={15} /> Syllabus
          </NavLink>
          <NavLink to={`${base}/students`} onClick={() => setMenuOpen(false)}>
            <Users size={15} /> Students ({activeCount})
          </NavLink>
          <NavLink to={`${base}/reports`} onClick={() => setMenuOpen(false)}>
            <BarChart3 size={15} /> Reports
          </NavLink>

          <div className="class-nav-actions">
            <button
              type="button"
              className="btn-sm"
              onClick={() => {
                setMenuOpen(false);
                setShowEdit(true);
              }}
            >
              <Pencil size={14} /> Edit Class
            </button>
            <button type="button" className="btn-sm danger" onClick={handleDelete}>
              <Trash2 size={14} /> Delete Class
            </button>
          </div>
        </nav>
      </header>

      <Routes>
        <Route index element={<Navigate to="run" replace />} />
        <Route path="run" element={<RunPage bundle={bundle} onChanged={load} />} />
        <Route path="prepare" element={<PrepareStep1Page bundle={bundle} onCreated={load} />} />
        <Route path="prepare/:setId" element={<PrepareStep2Page bundle={bundle} onChanged={load} />} />
        <Route path="book" element={<BookPage bundle={bundle} onChanged={load} />} />
        <Route path="students" element={<StudentsPage bundle={bundle} onChanged={load} />} />
        <Route path="reports" element={<ReportsPanel bundle={bundle} />} />
        <Route path="*" element={<Navigate to="run" replace />} />
      </Routes>

      {showEdit && (
        <ClassFormModal
          existing={classroom}
          onClose={() => setShowEdit(false)}
          onSaved={() => {
            setShowEdit(false);
            void load();
          }}
        />
      )}
    </main>
  );
}
