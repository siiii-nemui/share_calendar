// 貼り付けられた日程テキストから日付・時間を読み取り、ユーザー指定の形式に整形する

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

export interface ParsedSchedule {
  key: string;
  /** 'YYYY-MM-DD'。実在しない日付の場合は null */
  date: string | null;
  month: number;
  day: number;
  /** 例: '21:00'。読み取れなかった場合は空文字 */
  start: string;
  end: string;
  /** 日付・時間以外の文字（例: '※全日'） */
  note: string;
  /** 元のテキストに書かれた曜日が実際の曜日と違う場合、その書かれていた曜日 */
  mismatchedWeekday: string | null;
  /** 締切と思われる行 */
  isDeadline: boolean;
}

export const FORMAT_TOKENS = ['{時間}', '{開始}', '{終了}', '{備考}', '{日付}', '{曜日}'] as const;
export const DEFAULT_FORMAT = '{時間}';

// 全角英数記号を半角にする。備考を元の文字のまま切り出せるよう、必ず1文字を1文字に置き換える
function toHalfWidth(text: string) {
  return text
    .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/〜/g, '~')
    .replace(/\u3000/g, ' ');
}

// 古いiOS Safariは後読み (?<!) に対応していないため、直前の1文字をキャプチャして判定する
const DATE_REGEX = new RegExp(
  '(^|[^\\d/])' +
  '(?:(\\d{4})\\s*[/.\\-年]\\s*(\\d{1,2})\\s*[/.\\-月]\\s*(\\d{1,2})日?' + // 2027/1/4, 2027年1月4日
  '|(\\d{1,2})(?:/(\\d{1,2})|月\\s*(\\d{1,2})日))' + // 1/4, 1月4日
  '(?![\\d/])' +
  '(?:\\s*\\(\\s*([日月火水木金土])[^)]{0,6}\\)|\\s*([日月火水木金土])(?:曜日?)?(?=[\\s\\d]))?', // (月), (月・祝), 月曜
  'g'
);

const TIME = '(\\d{1,2})(?::(\\d{2})|時(?:(\\d{1,2})分|(半))?)';
const TIME_REGEX = new RegExp(`${TIME}(?:\\s*(?:[~\\-–—―ー−]|から)\\s*(?:(翌)?\\s*${TIME}(?:まで)?)?)?`, 'g');

function formatTime(hour: string, minute?: string, minuteKanji?: string, half?: string) {
  return `${hour}:${(minute || minuteKanji || (half ? '30' : '0')).padStart(2, '0')}`;
}

function toDate(year: number, month: number, day: number): Date | null {
  const d = new Date(year, month - 1, day);
  return d.getMonth() === month - 1 && d.getDate() === day ? d : null;
}

interface RawEntry {
  key: string;
  year: number | null;
  month: number;
  day: number;
  weekday: string | null;
  times: { start: string; end: string }[];
  note: string;
}

function readLine(line: string, lineIndex: number): RawEntry[] {
  const normalized = toHalfWidth(line);
  const matches = Array.from(normalized.matchAll(DATE_REGEX));

  const entries = matches.map((m, i): RawEntry => {
    const from = m.index + m[0].length;
    const to = matches[i + 1]?.index ?? line.length;
    const segment = normalized.slice(from, to);
    const times: RawEntry['times'] = [];
    let note = '';
    let cursor = 0;

    for (const t of segment.matchAll(TIME_REGEX)) {
      times.push({
        start: formatTime(t[1], t[2], t[3], t[4]),
        end: t[6] ? (t[5] || '') + formatTime(t[6], t[7], t[8], t[9]) : '',
      });
      note += line.slice(from + cursor, from + t.index) + ' ';
      cursor = t.index + t[0].length;
    }
    note += line.slice(from + cursor, to);

    return {
      key: `${lineIndex}-${i}`,
      year: m[2] ? Number(m[2]) : null,
      month: Number(m[3] || m[5]),
      day: Number(m[4] || m[6] || m[7]),
      weekday: m[8] || m[9] || null,
      times,
      note: note.trim().replace(/^[\s,、，・:：]+|[\s,、，・:：]+$/g, ''),
    };
  });

  // 「1/4・1/5 21:00～」のように時間が最後の日付にだけ付いている場合は、手前の日付にも適用する
  for (let i = entries.length - 2; i >= 0; i--) {
    if (entries[i].times.length === 0) entries[i].times = entries[i + 1].times;
  }

  return entries.filter(e => e.month >= 1 && e.month <= 12 && e.day >= 1 && e.day <= 31);
}

// 年が省略された日付の年を決める。
// 曜日の書き間違いが混ざっていても1件だけ別の年にならないよう、リスト全体でまとめて判定する。
function resolveYears(entries: RawEntry[], today: Date): number[] {
  // 前後の日付とは半年以内とみなし、12月→1月のような年またぎを検出する
  const offsets: number[] = [];
  entries.forEach((e, i) => {
    if (i === 0) {
      offsets.push(0);
      return;
    }
    const diff = e.month - entries[i - 1].month;
    offsets.push(offsets[i - 1] + (diff < -6 ? 1 : diff > 6 ? -1 : 0));
  });

  const explicitIndex = entries.findIndex(e => e.year !== null);
  let baseYear: number;

  if (explicitIndex >= 0) {
    baseYear = entries[explicitIndex].year! - offsets[explicitIndex];
  } else {
    const thisYear = today.getFullYear();
    const candidates = [thisYear - 1, thisYear, thisYear + 1].map(year => {
      const weekdayMatches = entries.filter((e, i) => {
        const d = toDate(year + offsets[i], e.month, e.day);
        return d && e.weekday === WEEKDAYS[d.getDay()];
      }).length;
      // 曜日で決まらない場合は今日に近い年を選ぶ。予定の入力なので未来の日付を優先する
      const diff = new Date(year, entries[0].month - 1, entries[0].day).getTime() - today.getTime();
      return { year, weekdayMatches, distance: diff >= 0 ? diff : -diff * 4 };
    });
    candidates.sort((a, b) => b.weekdayMatches - a.weekdayMatches || a.distance - b.distance);
    baseYear = candidates[0].year;
  }

  return entries.map((e, i) => e.year ?? baseYear + offsets[i]);
}

export function parseSchedule(text: string, today: Date = new Date()): ParsedSchedule[] {
  const raw = text.split(/\r?\n/).flatMap(readLine);
  if (raw.length === 0) return [];
  const years = resolveYears(raw, today);

  return raw.flatMap((e, i) => {
    const d = toDate(years[i], e.month, e.day);
    const pad = (n: number) => String(n).padStart(2, '0');
    const times = e.times.length > 0 ? e.times : [{ start: '', end: '' }];

    return times.map((t, timeIndex) => ({
      key: `${e.key}-${timeIndex}`,
      date: d ? `${years[i]}-${pad(e.month)}-${pad(e.day)}` : null,
      month: e.month,
      day: e.day,
      start: t.start,
      end: t.end,
      note: e.note,
      mismatchedWeekday: d && e.weekday && e.weekday !== WEEKDAYS[d.getDay()] ? e.weekday : null,
      isDeadline: /〆|締/.test(e.note),
    }));
  });
}

/** 形式のプレースホルダーを置き換える。置き換え結果がすべて空になる行は行ごと省く */
export function formatSchedule(format: string, entry: ParsedSchedule): string {
  const values: Record<string, string> = {
    '{時間}': entry.start && `${entry.start}～${entry.end}`,
    '{開始}': entry.start,
    '{終了}': entry.end,
    '{備考}': entry.note,
    '{日付}': `${entry.month}/${entry.day}`,
    '{曜日}': entry.date ? WEEKDAYS[new Date(`${entry.date}T00:00:00`).getDay()] : '',
  };

  return format
    .split('\n')
    .flatMap(line => {
      const tokens = FORMAT_TOKENS.filter(t => line.includes(t));
      if (tokens.length > 0 && tokens.every(t => !values[t])) return [];
      return [line.replace(/\{[^{}]+\}/g, token => values[token] ?? token)];
    })
    .join('\n')
    .trim();
}

/** 終了時刻が書かれている日程の長さ（分）。計算できない場合は 0 */
export function durationMinutes(entry: ParsedSchedule): number {
  if (!entry.start || !entry.end) return 0;
  const toMinutes = (time: string) => {
    const [h, m] = time.replace('翌', '').split(':').map(Number);
    return h * 60 + m;
  };
  const diff = toMinutes(entry.end) - toMinutes(entry.start);
  return diff > 0 ? diff : diff + 24 * 60;
}
