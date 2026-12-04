import { useEffect, useState, type FormEvent } from 'react';
import { Mic, ShieldCheck, Sparkles, WifiOff } from 'lucide-react';
import { getAuthConfig, loginTeacher, registerTeacher, setDemoMode } from '../lib/api';
import { ThulirLogo } from '../components/Logo';
import { ErrorNote } from '../components/Ui';
import type { Teacher } from '@shared/types';

type AuthTab = 'about' | 'demo' | 'in' | 'up';

export default function AuthPage({ onSuccess }: { onSuccess: (teacher: Teacher, demo: boolean) => void }) {
  const [tab, setTab] = useState<AuthTab>('about');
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

  const isSignUp = tab === 'up';
  const desktopFormMode = isSignUp ? 'up' : 'in';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const teacher = isSignUp
        ? await registerTeacher({ name, schoolName, email, password, accessCode })
        : await loginTeacher(email, password, accessCode);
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

  function switchTab(next: AuthTab) {
    setTab(next);
    setError(null);
  }

  return (
    <main className="auth-shell">
      {/* Desktop Hero + About Panel */}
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
              <span>Focused Class 10 English oral prompts with live speech-to-text & manual fallback</span>
            </li>
            <li>
              <WifiOff size={18} />
              <span>Offline-first classroom sessions with automatic background sync</span>
            </li>
            <li>
              <ShieldCheck size={18} />
              <span>Privacy-safe for students: zero raw audio stored on any server</span>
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

      {/* Mobile Compact Header + 4 Tabs: About | Free Demo | Login | Sign Up */}
      <section className="auth-mobile-top">
        <ThulirLogo size={32} light />
        <nav className="mobile-auth-tabs" aria-label="Welcome navigation">
          <button type="button" className={tab === 'about' ? 'active' : ''} onClick={() => switchTab('about')}>
            About
          </button>
          <button type="button" className={tab === 'demo' ? 'active' : ''} onClick={() => switchTab('demo')}>
            Free Demo
          </button>
          <button type="button" className={tab === 'in' ? 'active' : ''} onClick={() => switchTab('in')}>
            Login
          </button>
          <button type="button" className={tab === 'up' ? 'active' : ''} onClick={() => switchTab('up')}>
            Sign Up
          </button>
        </nav>
      </section>

      <section className="auth-panel">
        {/* Mobile About View */}
        {tab === 'about' && (
          <div className="auth-card mobile-only-card">
            <span className="eyebrow">Speak–Listen Oral Revision</span>
            <h2>Five minutes at the end of class. Every voice heard.</h2>
            <p className="muted small">
              Built for school classrooms using only the teacher’s phone. Pre-loaded with the{' '}
              <strong>Class 10 English</strong> textbook—prepare concise oral questions and track each student’s subject knowledge & spoken fluency.
            </p>
            <ul className="about-list">
              <li>
                <Mic size={16} />
                <span>Single crisp question per student with live voice transcription</span>
              </li>
              <li>
                <WifiOff size={16} />
                <span>Offline-ready sessions & fair student rotation</span>
              </li>
              <li>
                <ShieldCheck size={16} />
                <span>Zero raw audio uploaded; separate Knowledge & Communication scores</span>
              </li>
            </ul>
            <div className="stack-sm">
              <button type="button" className="primary big" onClick={() => switchTab('in')}>
                Teacher Login / Sign Up
              </button>
              <button type="button" className="big-secondary" onClick={() => switchTab('demo')}>
                <Sparkles size={16} /> Explore Free Demo
              </button>
            </div>
          </div>
        )}

        {/* Mobile Free Demo View */}
        {tab === 'demo' && (
          <div className="auth-card mobile-only-card">
            <span className="eyebrow">No Account Needed</span>
            <h2>Try Class 10 English Live Demo</h2>
            <p className="muted small">
              Explore a ready classroom with 12 students, Units 1–7 lessons, prepared oral questions, live mic practice, and student report profiles—saved locally in your browser.
            </p>
            <button type="button" className="demo-btn" onClick={enterDemo}>
              <Sparkles size={18} /> Launch Instant Demo Classroom
            </button>
            <p className="muted small center">
              Already have a teacher account?{' '}
              <button type="button" className="link-btn" onClick={() => switchTab('in')}>
                Sign In
              </button>
            </p>
          </div>
        )}

        {/* Login / Sign Up Form (shown for Login/SignUp on mobile, always shown on desktop) */}
        <form
          className={`auth-card ${tab === 'about' || tab === 'demo' ? 'desktop-only-form' : ''}`}
          onSubmit={submit}
        >
          <div className="auth-tabs">
            <button
              type="button"
              className={desktopFormMode === 'in' ? 'active' : ''}
              onClick={() => switchTab('in')}
            >
              Teacher Sign In
            </button>
            <button
              type="button"
              className={desktopFormMode === 'up' ? 'active' : ''}
              onClick={() => switchTab('up')}
            >
              Create Account
            </button>
          </div>

          <h2>{isSignUp ? 'Set up your teacher workspace' : 'Welcome back, Teacher'}</h2>

          {isSignUp && (
            <>
              <label>
                Full name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ms. Priya Nair"
                  required
                  autoComplete="name"
                />
              </label>
              <label>
                School name (optional)
                <input
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="e.g. Government High School"
                />
              </label>
            </>
          )}

          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@school.org"
              required
              autoComplete="email"
            />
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
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
            />
          </label>

          {accessCodeRequired && (
            <label>
              School Invite Code
              <input
                type="password"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Enter invite code"
                required
              />
            </label>
          )}

          <ErrorNote message={error} />

          <button type="submit" className="primary big" disabled={busy}>
            {busy ? 'Please wait…' : isSignUp ? 'Create Teacher Account' : 'Sign In'}
          </button>
        </form>
      </section>
    </main>
  );
}
