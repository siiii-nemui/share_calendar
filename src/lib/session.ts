import { supabase } from './supabase';

// 「ログイン状態を保持する」用の保存処理。パスワードは保存しない。
const STORAGE_KEY = 'shitake-calendar:session';

export interface Session {
  calendarId: string;
  viewToken: string;
}

// プライベートブラウズ等で localStorage が使えなくても、ログイン自体は続行できるように例外は握りつぶす
export function saveSession(session: Session) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {}
}

export function clearSession() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function loadSession(): Session | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof parsed?.calendarId === 'string' && typeof parsed?.viewToken === 'string') {
      return { calendarId: parsed.calendarId, viewToken: parsed.viewToken };
    }
  } catch {}
  return null;
}

// 保存済みのログイン状態を復元する。カレンダーが削除されていた場合は破棄して null を返す
export async function restoreSession(): Promise<Session | null> {
  const session = loadSession();
  if (!session) return null;

  const { data, error } = await supabase
    .from('calendars')
    .select('calendar_id')
    .eq('calendar_id', session.calendarId)
    .eq('view_token', session.viewToken)
    .maybeSingle();

  // 通信エラー時は一時的な問題の可能性があるので、ログイン状態は維持する
  if (!error && !data) {
    clearSession();
    return null;
  }
  return session;
}
