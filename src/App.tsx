import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import type { Teacher } from '@shared/types';
import { getOutboxCount, getSessionTeacher, logoutTeacher, syncPendingOutbox } from './lib/api';
import { ThulirLogo } from './components/Logo';
import { SyncStatusBadge } from './components/Ui';
import AuthPage from './pages/AuthPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ClassShellPage = lazy(() => import('./pages/ClassShellPage'));
const SessionPage = lazy(() => import('./pages/SessionPage'));

export default function App() {
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [demo, setDemo] = useState(false);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [queuedCount, setQueuedCount] = useState(0);

  const refreshOutbox = useCallback(async () => {
    const count = await getOutboxCount().catch(() => 0);
    setQueuedCount(count);
  }, []);

  const handleSync = useCallback(async () => {
    await syncPendingOutbox();
    await refreshOutbox();
  }, [refreshOutbox]);

  useEffect(() => {
    (async () => {
      const session = await getSessionTeacher();
      setTeacher(session.teacher);
      setDemo(session.demo);
      setReady(true);
      if (session.teacher && !session.demo && navigator.onLine) {
        await syncPendingOutbox().catch(() => undefined);
      }
      await refreshOutbox();
    })();
  }, [refreshOutbox]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void handleSync();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSync]);

  async function handleLogout() {
    await logoutTeacher();
    setTeacher(null);
    setDemo(false);
  }

  if (!ready) {
    return (
      <main className="page center">
        <p className="muted small">Opening Thulir…</p>
      </main>
    );
  }

  if (!teacher) {
    return (
      <AuthPage
        onSuccess={(t, isDemo) => {
          setTeacher(t);
          setDemo(isDemo);
        }}
      />
    );
  }

  return (
    <>
      <header className="topbar no-print">
        <Link to="/" className="topbar-brand">
          <ThulirLogo size={26} light />
        </Link>
        <div className="topbar-right">
          <SyncStatusBadge demo={demo} online={online} queuedCount={queuedCount} onSync={handleSync} />
          <button type="button" className="topbar-logout" onClick={handleLogout}>
            <LogOut size={14} /> {demo ? 'Exit Demo' : 'Sign out'}
          </button>
        </div>
      </header>

      <Suspense fallback={<main className="page center"><p className="muted small">Loading workspace…</p></main>}>
        <Routes>
          <Route path="/" element={<DashboardPage teacher={teacher} demo={demo} />} />
          <Route path="/class/:classId/*" element={<ClassShellPage />} />
          <Route
            path="/class/:classId/session/:setId"
            element={<SessionPage onOutboxChange={() => void refreshOutbox()} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
