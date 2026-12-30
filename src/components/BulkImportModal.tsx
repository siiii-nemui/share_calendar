import React, { useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { X, Loader2, CalendarPlus, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  parseSchedule, formatSchedule, durationMinutes, ParsedSchedule, DEFAULT_FORMAT, FORMAT_TOKENS
} from '@/lib/scheduleParser';

export interface BulkImportRequest {
  items: { date: string; content: string }[];
  mode: 'append' | 'overwrite';
  /** null の場合は背景色を変更しない */
  color: string | null;
}

interface BulkImportModalProps {
  calendarId: string;
  events: Record<string, { content: string; bg_color: string }>;
  templates: { id: string; name: string; content: string }[];
  colorOptions: { id: string; label: string; value: string }[];
  onClose: () => void;
  /** 保存に成功したら true を返す */
  onImport: (request: BulkImportRequest) => Promise<boolean>;
}

const PLACEHOLDER = `例）
1/4（月） 21：00～24：00
1/5（火） 21：00～24：00`;

// 前回使った形式をブラウザに記憶しておく（使えない環境では記憶しないだけ）
const formatStorageKey = (calendarId: string) => `bulk-import-format:${calendarId}`;

function loadFormat(calendarId: string) {
  try {
    return localStorage.getItem(formatStorageKey(calendarId)) || DEFAULT_FORMAT;
  } catch {
    return DEFAULT_FORMAT;
  }
}

function saveFormat(calendarId: string, format: string) {
  try {
    localStorage.setItem(formatStorageKey(calendarId), format);
  } catch {}
}

// 時間のない日付や締切は、日程ではない可能性が高いので初期状態では外しておく
const isCheckedByDefault = (entry: ParsedSchedule) => !!entry.start && !entry.isDeadline;

export default function BulkImportModal({
  calendarId, events, templates, colorOptions, onClose, onImport
}: BulkImportModalProps) {
  const [text, setText] = useState('');
  const [format, setFormat] = useState(() => loadFormat(calendarId));
  const [checkedOverrides, setCheckedOverrides] = useState<Record<string, boolean>>({});
  const [mode, setMode] = useState<BulkImportRequest['mode']>('append');
  const [color, setColor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const formatRef = useRef<HTMLTextAreaElement>(null);

  const entries = useMemo(() => parseSchedule(text), [text]);

  const rows = entries.map(entry => ({
    entry,
    checked: !!entry.date && (checkedOverrides[entry.key] ?? isCheckedByDefault(entry)),
    content: formatSchedule(format, entry),
  }));
  const checkedRows = rows.filter(r => r.checked);
  const dayCount = new Set(checkedRows.map(r => r.entry.date)).size;
  const totalHours = checkedRows.reduce((sum, r) => sum + durationMinutes(r.entry), 0) / 60;
  const canImport = checkedRows.length > 0 && checkedRows.every(r => r.content);

  const insertToken = (token: string) => {
    const el = formatRef.current;
    const start = el?.selectionStart ?? format.length;
    const end = el?.selectionEnd ?? format.length;
    setFormat(format.slice(0, start) + token + format.slice(end));
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const handleImport = async () => {
    setSaving(true);
    setError('');
    let succeeded = false;
    try {
      succeeded = await onImport({
        items: checkedRows.map(r => ({ date: r.entry.date!, content: r.content })),
        mode,
        color,
      });
    } catch (err) {
      console.error('Failed to import schedule', err);
    }
    if (succeeded) {
      saveFormat(calendarId, format);
      return;
    }
    setSaving(false);
    setError('保存に失敗しました。もう一度お試しください。');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="日程の一括入力"
        className="bg-white text-gray-900 rounded-xl shadow-xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-200 shrink-0">
          <h2 className="text-lg font-bold text-gray-800">日程の一括入力</h2>
          <button onClick={onClose} disabled={saving} className="p-2 hover:bg-gray-100 rounded-full text-gray-500" title="閉じる">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* 1. 日程テキスト */}
          <section>
            <label htmlFor="bulk-text" className="block text-sm font-semibold text-gray-700 mb-1">1. 日程を貼り付け</label>
            <textarea
              id="bulk-text"
              value={text}
              onChange={e => {
                setText(e.target.value);
                setCheckedOverrides({});
              }}
              placeholder={PLACEHOLDER}
              className="w-full h-32 p-3 text-sm border border-gray-300 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            />
          </section>

          {/* 2. 入力形式 */}
          <section>
            <label htmlFor="bulk-format" className="block text-sm font-semibold text-gray-700 mb-1">2. 入力する形式</label>
            <p className="text-xs text-gray-500 mb-2">
              {'{時間}'} などの部分が、日程ごとの内容に置き換わります。
            </p>
            <textarea
              id="bulk-format"
              ref={formatRef}
              value={format}
              onChange={e => setFormat(e.target.value)}
              className="w-full h-20 p-3 text-sm border border-gray-300 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            />
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className="text-xs text-gray-500 mr-1">挿入:</span>
              {FORMAT_TOKENS.map(token => (
                <button
                  key={token}
                  onClick={() => insertToken(token)}
                  className="px-2 py-1 text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-md border border-blue-200 transition-colors"
                >
                  {token}
                </button>
              ))}
            </div>
            {templates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="text-xs text-gray-500 mr-1">テンプレートを挿入:</span>
                {templates.map(t => (
                  <button
                    key={t.id}
                    onClick={() => insertToken(t.content)}
                    className="px-2 py-1 text-xs font-medium bg-gray-50 text-gray-700 hover:bg-gray-100 rounded-md border border-gray-200 transition-colors"
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 3. オプション */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-gray-700">3. 入力方法</h3>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="bulk-mode" checked={mode === 'append'} onChange={() => setMode('append')} />
                既存の予定の下に追記
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="bulk-mode" checked={mode === 'overwrite'} onChange={() => setMode('overwrite')} />
                既存の予定を上書き
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-gray-500">背景色:</span>
              <button
                onClick={() => setColor(null)}
                aria-pressed={color === null}
                className={cn(
                  "px-2 py-1 text-xs font-medium rounded-md border transition-colors",
                  color === null ? "border-gray-800 text-gray-900 bg-gray-100" : "border-gray-200 text-gray-600 hover:bg-gray-50"
                )}
              >
                変更しない
              </button>
              {colorOptions.map(c => (
                <button
                  key={c.id}
                  onClick={() => setColor(c.value)}
                  aria-pressed={color === c.value}
                  title={c.label}
                  className={cn(
                    "w-7 h-7 rounded-full border-2 transition-all",
                    color === c.value ? "border-gray-800 scale-110" : "border-gray-200 hover:scale-105"
                  )}
                  style={{ backgroundColor: c.value === 'transparent' ? '#fff' : c.value }}
                >
                  {c.value === 'transparent' && (
                    <div className="w-full h-full rounded-full border-2 border-dashed border-gray-300" />
                  )}
                </button>
              ))}
            </div>
          </section>

          {/* 4. 確認 */}
          <section>
            <h3 className="text-sm font-semibold text-gray-700 mb-2">
              4. 確認
              {checkedRows.length > 0 && (
                <span className="ml-2 font-normal text-gray-500">
                  計{dayCount}日{totalHours > 0 && ` ${Math.round(totalHours * 100) / 100}h`}
                </span>
              )}
            </h3>
            {rows.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center border border-dashed border-gray-200 rounded-lg">
                {text.trim() ? '日付が見つかりませんでした。「1/4」や「1月4日」の形で書かれているか確認してください。' : '日程を貼り付けると、読み取った内容がここに表示されます。'}
              </p>
            ) : (
              <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100">
                {rows.map(({ entry, checked, content }) => {
                  const hasExisting = !!entry.date && !!events[entry.date]?.content;
                  return (
                    <li key={entry.key}>
                      <label className={cn("flex items-start gap-3 px-3 py-2", entry.date ? "cursor-pointer" : "cursor-not-allowed", !checked && "bg-gray-50")}>
                        <input
                          type="checkbox"
                          className="mt-1 shrink-0"
                          checked={checked}
                          disabled={!entry.date}
                          onChange={e => setCheckedOverrides({ ...checkedOverrides, [entry.key]: e.target.checked })}
                        />
                        <span className={cn("text-sm font-medium w-28 shrink-0", !checked && "text-gray-400")}>
                          {entry.date
                            ? `${dayjs(entry.date).format('YYYY/M/D')}(${formatSchedule('{曜日}', entry)})`
                            : `${entry.month}/${entry.day}`}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className={cn("block text-sm whitespace-pre-wrap break-words", !checked && "text-gray-400")}>
                            {content || '（入力する内容がありません）'}
                          </span>
                          {!entry.date && <Warning>存在しない日付です</Warning>}
                          {entry.mismatchedWeekday && <Warning>元のテキストでは({entry.mismatchedWeekday})になっています</Warning>}
                          {checked && hasExisting && (
                            <Warning>{mode === 'append' ? '既存の予定の下に追記します' : '既存の予定を上書きします'}</Warning>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {rows.length > 0 && (
              <p className="text-xs text-gray-500 mt-2">
                時間のない日付や締切（〆）は、最初はチェックが外れています。年が違う場合は「2027/1/4」のように年を付けてください。
              </p>
            )}
          </section>
        </div>

        <div className="p-4 border-t border-gray-200 bg-gray-50 flex items-center justify-end gap-3 shrink-0">
          {error && <span role="alert" className="text-sm text-red-600 mr-auto">{error}</span>}
          <button
            onClick={handleImport}
            disabled={saving || !canImport}
            className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 size={18} className="animate-spin" /> : <CalendarPlus size={18} />}
            {dayCount > 0 ? `${dayCount}日分を入力` : '入力'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1 text-xs text-amber-700 mt-0.5">
      <AlertTriangle size={12} className="shrink-0" />
      {children}
    </span>
  );
}
