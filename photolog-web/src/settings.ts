/** 端末ごとの小さな設定(localStorage)。写真は IndexedDB 側。 */
export type Settings = {
  reminderTime: string; // 'HH:MM'
  pushEnabled: boolean;
  lastViewedDay: string; // 最後にスライドショーを見た日(アプリ内リマインダー用)
};

const KEY = 'photolog.settings';
const DEFAULTS: Settings = { reminderTime: '21:00', pushEnabled: false, lastViewedDay: '' };

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...loadSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* 容量不足など。設定は無くても動く */ }
  return next;
}

/** 'HH:MM' を今日のその時刻に */
export function todayAt(hhmm: string, now = new Date()): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 0, m || 0);
}
