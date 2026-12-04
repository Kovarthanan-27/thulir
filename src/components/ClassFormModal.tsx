import { useState, type FormEvent } from 'react';
import { BookOpen, Lock, X } from 'lucide-react';
import {
  ACTIVE_STANDARD,
  ACTIVE_SUBJECT,
  CLASS_10_ENGLISH_META,
  CLASS_STANDARDS,
  CURRICULUM_SUBJECTS,
  type CurriculumOption,
} from '@shared/catalog';
import { clampSessionSize, DEFAULT_SESSION_SIZE } from '@shared/rotation';
import { parseRosterText } from '@shared/roster';
import { createClass, updateClassSettings } from '../lib/api';
import type { ClassRoom } from '@shared/types';
import { ErrorNote, NoticeNote } from './Ui';

interface Props {
  existing?: ClassRoom | null;
  onClose: () => void;
  onSaved: (classId: string) => void;
}

export default function ClassFormModal({ existing, onClose, onSaved }: Props) {
  const [standard, setStandard] = useState(ACTIVE_STANDARD);
  const [section, setSection] = useState(existing?.section ?? '');
  const [subject, setSubject] = useState(ACTIVE_SUBJECT);
  const [sessionSize, setSessionSize] = useState(existing?.sessionSize ?? DEFAULT_SESSION_SIZE);
  const [rosterText, setRosterText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devNotice, setDevNotice] = useState<string | null>(null);

  const parsedCount = parseRosterText(rosterText).length;

  function handleSelectStandard(opt: CurriculumOption) {
    if (!opt.available) {
      setDevNotice(`${opt.label} is under development — only ${ACTIVE_STANDARD} is active right now.`);
      return;
    }
    setDevNotice(null);
    setStandard(opt.id);
  }

  function handleSelectSubject(opt: CurriculumOption) {
    if (!opt.available) {
      setDevNotice(`${opt.label} is under development — only ${ACTIVE_SUBJECT} is active right now.`);
      return;
    }
    setDevNotice(null);
    setSubject(opt.id);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const cleanSize = clampSessionSize(sessionSize);
      const cleanSection = section.trim() || 'A';
      if (existing) {
        await updateClassSettings(existing.id, {
          name: standard,
          section: cleanSection,
          subject,
          sessionSize: cleanSize,
        });
        onSaved(existing.id);
      } else {
        const res = await createClass({
          name: standard,
          section: cleanSection,
          subject,
          sessionSize: cleanSize,
          rosterText,
        });
        onSaved(res.classroom.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save class.');
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-head">
          <h2>{existing ? 'Edit class' : 'New class'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack">
          <div className="stack-sm">
            <span className="field-label">Select Class (Standard)</span>
            <div className="option-pills" role="group" aria-label="Class standard">
              {CLASS_STANDARDS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={
                    standard === opt.id
                      ? 'pill active'
                      : opt.available
                        ? 'pill'
                        : 'pill locked'
                  }
                  onClick={() => handleSelectStandard(opt)}
                >
                  {opt.label}
                  {!opt.available && <Lock size={11} />}
                </button>
              ))}
            </div>
          </div>

          <div className="stack-sm">
            <span className="field-label">Select Subject</span>
            <div className="option-pills" role="group" aria-label="Subject">
              {CURRICULUM_SUBJECTS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={
                    subject === opt.id
                      ? 'pill active'
                      : opt.available
                        ? 'pill'
                        : 'pill locked'
                  }
                  onClick={() => handleSelectSubject(opt)}
                >
                  {opt.label}
                  {!opt.available && <Lock size={11} />}
                </button>
              ))}
            </div>
          </div>

          {devNotice && <NoticeNote message={devNotice} />}

          <div className="grid-2">
            <label>
              Class Name / Section
              <input
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="e.g. Section A, Rose"
                maxLength={24}
                autoFocus
              />
              <span className="hint">Distinguishes batches (e.g. {standard} · {section.trim() || 'A'})</span>
            </label>

            <label>
              Students / revision
              <input
                type="number"
                min={1}
                max={200}
                value={sessionSize}
                onChange={(e) => setSessionSize(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="subcard preloaded-book-note">
            <BookOpen size={15} />
            <div>
              <strong>Textbook auto-assigned</strong>
              <div className="muted small">
                {CLASS_10_ENGLISH_META.title} · Units 1–7 pre-loaded
              </div>
            </div>
          </div>

          {!existing && (
            <label>
              Student list (optional)
              <textarea
                rows={4}
                value={rosterText}
                onChange={(e) => setRosterText(e.target.value)}
                placeholder={'1, Ananya S.\n2, Bala Murugan\n3, Divya K.'}
              />
              <span className="hint">{parsedCount > 0 ? `${parsedCount} students detected` : 'One name per line, or roll no + name.'}</span>
            </label>
          )}

          <ErrorNote message={error} />

          <div className="modal-actions">
            <button type="button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? 'Saving…' : existing ? 'Save' : 'Create Class'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
