import type { ReactNode } from 'react';
import { CloudOff, RefreshCw, Sparkles, Wifi } from 'lucide-react';
import { scoreBand } from '@shared/scoring';
import type { ConfidenceLevel } from '@shared/types';

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="error-note" role="alert">
      {message}
    </div>
  );
}

export function NoticeNote({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="notice-note">{message}</div>;
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-card">
      <p className="empty-title">{title}</p>
      {children && <p className="muted small">{children}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function ScorePill({ value, label }: { value: number | null; label?: string }) {
  const tone =
    value === null ? 'neutral' : value >= 7.5 ? 'strong' : value >= 5 ? 'mid' : 'low';
  return (
    <span className={`score-pill ${tone}`}>
      {label && <span className="score-pill-label">{label}</span>}
      <strong>{value === null ? '–' : value}</strong>
    </span>
  );
}

export function SyncStatusBadge({
  demo,
  online,
  queuedCount,
  onSync,
}: {
  demo: boolean;
  online: boolean;
  queuedCount: number;
  onSync?: () => void;
}) {
  if (demo) {
    return (
      <span className="status-pill demo">
        <Sparkles size={13} /> Demo
      </span>
    );
  }
  if (!online) {
    return (
      <span className="status-pill offline">
        <CloudOff size={13} /> Offline{queuedCount > 0 ? ` (${queuedCount})` : ''}
      </span>
    );
  }
  if (queuedCount > 0) {
    return (
      <button type="button" className="status-pill syncing" onClick={onSync}>
        <RefreshCw size={13} /> Sync ({queuedCount})
      </button>
    );
  }
  return (
    <span className="status-pill online">
      <Wifi size={13} /> Synced
    </span>
  );
}

export function StudentCountControl({
  value,
  maxAvailable,
  onChange,
}: {
  value: number;
  maxAvailable: number;
  onChange: (n: number) => void;
}) {
  const safeMax = Math.max(1, maxAvailable);
  const presets = [3, 5, 10, safeMax].filter((n, idx, arr) => n <= safeMax && arr.indexOf(n) === idx);

  return (
    <div className="count-control">
      <div className="count-presets">
        {presets.map((n) => (
          <button
            key={n}
            type="button"
            className={value === n ? 'pill active' : 'pill'}
            onClick={() => onChange(n)}
          >
            {n === safeMax && safeMax > 5 ? `All (${safeMax})` : n}
          </button>
        ))}
      </div>
      <label className="count-input-wrap">
        <span className="small muted">Custom</span>
        <input
          type="number"
          min={1}
          max={safeMax}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) onChange(Math.max(1, Math.min(safeMax, Math.round(parsed))));
          }}
        />
      </label>
    </div>
  );
}

export function Slider0to10({
  label,
  hint,
  value,
  accent = 'teal',
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  accent?: 'teal' | 'sky';
  onChange: (v: number) => void;
}) {
  return (
    <label className={`slider-card ${accent}`}>
      <div className="slider-head">
        <div>
          <span className="slider-title">{label}</span>
          {hint && <span className="slider-hint">{hint}</span>}
        </div>
        <div className="slider-readout">
          <strong>{value}</strong>
          <span>/ 10 · {scoreBand(value)}</span>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={10}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function ConfidenceSelector({
  value,
  onChange,
}: {
  value: ConfidenceLevel;
  onChange: (level: ConfidenceLevel) => void;
}) {
  const items: { key: ConfidenceLevel; label: string }[] = [
    { key: 'hesitant', label: 'Hesitant' },
    { key: 'steady', label: 'Steady' },
    { key: 'confident', label: 'Confident' },
  ];
  return (
    <div className="confidence-row" role="group" aria-label="Observed speaker confidence">
      <span className="confidence-label">Confidence:</span>
      <div className="confidence-pills">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            className={value === item.key ? `pill active ${item.key}` : 'pill'}
            onClick={() => onChange(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
