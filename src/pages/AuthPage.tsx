import { useEffect, useState, type FormEvent } from 'react';
import { Sparkles, ShieldCheck, Mic, WifiOff } from 'lucide-react';
import { getAuthConfig, loginTeacher, registerTeacher, setDemoMode } from '../lib/api';
import { ThulirLogo } from '../components/Logo';
import { ErrorNote } from '../components/Ui';
import type { Teacher } from '@shared/types';

export default function AuthPage({ onSuccess }: { onSuccess: (teacher: Teacher, demo: boolean) => void }) {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [accessCodeRequired, setAccessCodeRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAuthConfig()
      .then((cfg) => setAccessCodeRequired(cfg.accessCodeRequired))
      .catch(() => undefined);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const teacher =
        mode === 'up'
          ? await registerTeacher({ name, schoolName, email, password, accessCode })
          : await loginTeacher(email, password);
      onSuccess(teacher, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  function enterDemo() {
    setDemoMode(true);
    window.location.reload();
  }

  return (
    <main className="auth-shell">
      <section className="auth-hero">
        <div className="auth-hero-inner">
          <ThulirLogo size={42} light />
          <h1>Five minutes at the end of class. Every voice heard.</h1>
          <p className="hero-lead">
            Turn daily revision into a structured <strong>English Speak–Listen</strong> loop on a single teacher phone—scoring{' '}
            <strong>Subject Knowledge</strong> and <strong>Communication</strong> separately without student devices.
          </p>

          <ul className="hero-highlights">
            <li>
              <Mic size={18} />
              <span>Uniform Recall + Reflect oral prompts with live speech-to-text & manual fallback</span>
            </li>
            <li>
              <WifiOff size={18} />
              <span>Offline-first classroom sessions with automatic background sync</span>
            </li>
            <li>
              <ShieldCheck size={18} />
              <span>Privacy-safe for minors: zero raw audio stored on any server</span>
            </li>
          </ul>

          <div className="demo-callout">
            <button type="button" className="demo-btn" onClick={enterDemo}>
              <Sparkles size={18} /> Try Instant Demo Classroom (No Signup)
            </button>
            <span className="demo-sub">Pre-loaded Class 10 English · 12 students · Units 1–7 & reports</span>
          </div>
        </div>
      </section>

      <section className="auth-panel">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-tabs">
            <button type="button" className={mode === 'in' ? 'active' : ''} onClick={() => { setMode('in'); setError(null); }}>
              Teacher Sign In
            </button>
            <button type="button" className={mode === 'up' ? 'active' : ''} onClick={() => { setMode('up'); setError(null); }}>
              Create Account
            </button>
          </div>

          <h2>{mode === 'in' ? 'Welcome back, Teacher' : 'Set up your teacher workspace'}</h2>

          {mode === 'up' && (
            <>
              <label>
                Full name
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ms. Priya Nair" required autoComplete="name" />
              </label>
              <label>
                School name (optional)
                <input value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="e.g. Government High School" />
              </label>
            </>
          )}

          <label>
            Email address
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teacher@school.org" required autoComplete="email" />
          </label>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              required
              minLength={6}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            />
          </label>

          {mode === 'up' && accessCodeRequired && (
            <label>
              School Invite Code
              <input
                type="password"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Enter invite code from administrator"
                required
              />
            </label>
          )}

          <ErrorNote message={error} />

          <button type="submit" className="primary big" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'in' ? 'Sign In' : 'Create Teacher Account'}
          </button>

          <p className="muted small center">
            Want to preview first?{' '}
            <button type="button" className="link-btn" onClick={enterDemo}>
              Open Instant Demo
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
