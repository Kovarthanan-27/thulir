import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ClassBundle } from '@shared/types';
import { addStudentsToClass, removeStudent, toggleStudentActive } from '../lib/api';
import { ErrorNote } from '../components/Ui';

export default function StudentsPage({ bundle, onChanged }: { bundle: ClassBundle; onChanged: () => void }) {
  const { classroom, students } = bundle;
  const [rosterText, setRosterText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!rosterText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await addStudentsToClass(classroom.id, rosterText);
      setRosterText('');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add students.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="card stack-sm">
        <h3>Add Students</h3>
        <ErrorNote message={error} />
        <form onSubmit={add} className="stack-sm">
          <textarea
            rows={3}
            value={rosterText}
            onChange={(e) => setRosterText(e.target.value)}
            placeholder={'1, Ananya S.\n2, Bala Murugan\n(one name per line, or roll, name)'}
          />
          <div>
            <button type="submit" className="primary btn-sm" disabled={busy || !rosterText.trim()}>
              <Plus size={15} /> Add Students
            </button>
          </div>
        </form>
      </section>

      <section className="card stack-sm">
        <h3>Roster ({students.filter((s) => s.active).length} active)</h3>
        {students.length === 0 ? (
          <p className="muted small">No students added yet.</p>
        ) : (
          <ul className="roster-list">
            {students.map((s) => (
              <li key={s.id} className={s.active ? 'roster-item' : 'roster-item inactive'}>
                <div>
                  <strong>{s.rollNo ? `${s.rollNo}. ` : ''}{s.name}</strong>
                  <span className="muted small"> · {s.timesAssessed} turn{s.timesAssessed === 1 ? '' : 's'}</span>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => void toggleStudentActive(classroom.id, s.id, !s.active).then(onChanged)}
                  >
                    {s.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={() => {
                      if (confirm(`Remove ${s.name}?`)) void removeStudent(classroom.id, s.id).then(onChanged);
                    }}
                    title="Delete student"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
