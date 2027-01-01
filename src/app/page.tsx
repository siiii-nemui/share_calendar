"use client";

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import CalendarApp from '@/components/CalendarApp';
import Login from '@/components/Login';
import { clearSession, restoreSession, saveSession } from '@/lib/session';
import { Loader2 } from 'lucide-react';

function LoadingScreen() {
  return (
    <div className="flex items-center justify-center h-screen bg-gray-50">
      <Loader2 className="animate-spin text-blue-500" size={40} />
    </div>
  );
}

function AppContent() {
  const searchParams = useSearchParams();
  const viewTokenQuery = searchParams.get('view');

  // 閲覧専用モード (URL共有で直接アクセスした場合)
  if (viewTokenQuery) {
    return (
      <main>
        <CalendarApp viewToken={viewTokenQuery} isReadOnly={true} />
      </main>
    );
  }

  return <EditorApp />;
}

function EditorApp() {
  const [restoring, setRestoring] = useState(true);
  const [calendarId, setCalendarId] = useState<string | null>(null);
  const [viewToken, setViewToken] = useState<string | null>(null);

  const [viewingOther, setViewingOther] = useState<{ id: string, token: string } | null>(null);

  // 前回のログイン状態を復元する
  useEffect(() => {
    let cancelled = false;
    restoreSession().then((session) => {
      if (cancelled) return;
      if (session) {
        setCalendarId(session.calendarId);
        setViewToken(session.viewToken);
      }
      setRestoring(false);
    });
    return () => { cancelled = true; };
  }, []);

  if (restoring) return <LoadingScreen />;

  // 編集モード（未ログイン）
  if (!calendarId || !viewToken) {
    return <Login onLogin={(id, token, remember) => {
      if (remember) saveSession({ calendarId: id, viewToken: token });
      setCalendarId(id);
      setViewToken(token);
    }} />;
  }

  // 編集モード（ログイン済み）
  return (
    <main>
      <CalendarApp 
        loggedInCalendarId={calendarId}
        calendarId={viewingOther ? viewingOther.id : calendarId} 
        viewToken={viewingOther ? viewingOther.token : viewToken} 
        isReadOnly={!!viewingOther} 
        onLogout={() => {
          clearSession();
          setCalendarId(null);
          setViewToken(null);
          setViewingOther(null);
        }}
        onSwitchView={(target) => setViewingOther(target)}
      />
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <AppContent />
    </Suspense>
  );
}