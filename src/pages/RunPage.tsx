import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { clampSessionSize } from '@shared/rotation';
import type { ClassBundle, QuestionSet } from '@shared/types';
import { deleteQuestionSet, updateClassSettings } from '../lib/api';
import { EmptyState, StudentCountControl } from '../components/Ui';

type SetTab = 'unused' | 'used' | 'all';

export default function RunPage({ bundle, onChanged }: { bundle: ClassBundle; onChanged: () => void }) {
  const { classroom, students, questionSets, questions } = bundle;
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const activeStudents = students.filter((s) => s.active);
  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [activeTab, setActiveTab] = useState<SetTab>('unused');
  const [selectedSetId, setSelectedSetId] = useState<string | null>(params.get('select'));
  const [studentCount, setStudentCount] = useState<number>(
    activeStudents.length > 0 ? Math.min(clampSessionSize(classroom.sessionSize), activeStudents.length) : 5,
  );

  const approvedCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      if (q.approved) map.set(q.setId, (map.get(q.setId) ?? 0) + 1);
    }
    return map;
  }, [questions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return questionSets.filter((s) => {
      if (dateFilter && s.planDate !== dateFilter) return false;
      if (q && !s.title.toLowerCase().includes(q) && !s.unitLabel.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [questionSets, query, dateFilter]);

  const unusedSets = filtered.filter((s) => s.usedCount === 0);
  const usedSets = filtered.filter((s) => s.usedCount > 0);
  const visibleSets = activeTab === 'unused' ? unusedSets : activeTab === 'used' ? usedSets : filtered;

  const selectedSet = questionSets.find((s) => s.id === selectedSetId) ?? null;
  const selectedApproved = selectedSet ? approvedCounts.get(selectedSet.id) ?? 0 : 0;

  async function handleCountChange(next: number) {
    setStudentCount(next);
    await updateClassSettings(classroom.id, { sessionSize: next }).catch(() => undefined);
  }

  async function handleDeleteSet(s: QuestionSet) {
    if (!confirm(`Delete prepared set "${s.title}"?`)) return;
    await deleteQuestionSet(classroom.id, s.id);
    if (selectedSetId === s.id) setSelectedSetId(null);
    onChanged();
  }

  function startRevision() {
    if (!selectedSet) return;
    const count = Math.min(Math.max(1, studentCount), Math.max(1, activeStudents.length));
    navigate(`/class/${classroom.id}/session/${selectedSet.id}?count=${count}`);
  }

  if (questionSets.length === 0) {
    return (
      <EmptyState
        title="No prepared question sets yet"
        action={
          <Link to={`/class/${classroom.id}/prepare`}>
            <button type="button" className="primary">
              <Plus size={16} /> Prepare First Set
            </button>
          </Link>
        }
      >
        Pick a unit chapter and pages to prepare concise oral questions first.
      </EmptyState>
    );
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h2>Run Revision</h2>
          <p className="muted small">Tap any set to pick student count and start.</p>
        </div>
        <Link to={`/class/${classroom.id}/prepare`}>
          <button type="button" className="btn-sm primary">
            <Plus size={14} /> Prepare New
          </button>
        </Link>
      </div>

      {/* Unused | Used | All segmented tabs */}
      <div className="seg-tabs" role="tablist" aria-label="Question set status">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'unused'}
          className={activeTab === 'unused' ? 'active' : ''}
          onClick={() => setActiveTab('unused')}
        >
          Unused ({unusedSets.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'used'}
          className={activeTab === 'used' ? 'active' : ''}
          onClick={() => setActiveTab('used')}
        >
          Used ({usedSets.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'all'}
          className={activeTab === 'all' ? 'active' : ''}
          onClick={() => setActiveTab('all')}
        >
          All ({filtered.length})
        </button>
      </div>

      <div className="filter-bar">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search topic or unit…"
        />
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="Filter by date"
        />
      </div>

      {visibleSets.length === 0 ? (
        <div className="card stack-sm center">
          <p className="muted small">
            {activeTab === 'unused'
              ? 'No unused sets match right now.'
              : activeTab === 'used'
                ? 'No used sets yet.'
                : 'No sets match your filter.'}
          </p>
          {activeTab === 'unused' && usedSets.length > 0 && (
            <button type="button" className="btn-sm" onClick={() => setActiveTab('used')}>
              View Used Sets ({usedSets.length})
            </button>
          )}
        </div>
      ) : (
        <div className="set-list">
          {visibleSets.map((s) => (
            <SetRowCard
              key={s.id}
              classId={classroom.id}
              set={s}
              approvedCount={approvedCounts.get(s.id) ?? 0}
              selected={selectedSet?.id === s.id}
              onSelect={() => setSelectedSetId(s.id)}
              onDelete={() => void handleDeleteSet(s)}
            />
          ))}
        </div>
      )}

      {/* Floating Overlay Sheet */}
      {selectedSet && (
        <div className="modal-backdrop sheet-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedSetId(null)}>
          <div className="modal-card sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="eyebrow">
                  {selectedSet.usedCount === 0 ? 'Unused Set' : `Used ${selectedSet.usedCount}×`}
                </span>
                <h3>{selectedSet.title}</h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setSelectedSetId(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <p className="muted small">
              {selectedSet.planDate}
              {selectedSet.unitLabel ? ` · ${selectedSet.unitLabel}` : ''}
              {selectedSet.pageRange ? ` · p.${selectedSet.pageRange}` : ''} · <strong>{selectedApproved}</strong> approved question
              {selectedApproved === 1 ? '' : 's'}
            </p>

            {activeStudents.length === 0 ? (
              <p className="error-note">Add active students in the Students tab first.</p>
            ) : selectedApproved === 0 ? (
              <p className="notice-note">Approve at least 1 question in this set before starting.</p>
            ) : (
              <div className="stack-sm">
                <div className="stack-xs">
                  <span className="small"><strong>Students to assess</strong> (1 to {activeStudents.length})</span>
                  <StudentCountControl
                    value={Math.min(studentCount, activeStudents.length)}
                    maxAvailable={activeStudents.length}
                    onChange={(n) => void handleCountChange(n)}
                  />
                </div>
                <button type="button" className="primary big" onClick={startRevision}>
                  <Play size={17} /> Start Revision ({Math.min(studentCount, activeStudents.length)} Student
                  {Math.min(studentCount, activeStudents.length) === 1 ? '' : 's'})
                </button>
              </div>
            )}

            <div className="row-between">
              <Link to={`/class/${classroom.id}/prepare/${selectedSet.id}`}>
                <button type="button" className="btn-sm">
                  <Pencil size={14} /> Edit Questions
                </button>
              </Link>
              <button type="button" className="btn-sm" onClick={() => setSelectedSetId(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SetRowCard({
  classId,
  set,
  approvedCount,
  selected,
  onSelect,
  onDelete,
}: {
  classId: string;
  set: QuestionSet;
  approvedCount: number;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`set-row ${set.usedCount === 0 ? 'unused' : 'used'} ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onSelect()}
    >
      <div className="set-row-main">
        <div className="row-actions">
          <strong>{set.title}</strong>
          <span className={set.usedCount === 0 ? 'badge ok' : 'badge subtle'}>
            {set.usedCount === 0 ? 'Unused' : `Used ${set.usedCount}×`}
          </span>
        </div>
        <p className="muted small">
          {set.planDate}
          {set.unitLabel ? ` · ${set.unitLabel}` : ''}
          {set.pageRange ? ` · p.${set.pageRange}` : ''} · {approvedCount} ready
        </p>
      </div>
      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
        <Link to={`/class/${classId}/prepare/${set.id}`}>
          <button type="button" className="icon-btn" title="Edit questions">
            <Pencil size={14} />
          </button>
        </Link>
        <button type="button" className="icon-btn danger" onClick={onDelete} title="Delete set">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
