/** 端末ごとの小さな設定(localStorage)。写真は IndexedDB 側。 */
export type Settings = {
  reminderTime: string; // 'HH:MM' 今日のログを届ける時刻
  dailyOn: boolean; // 今日のログの通知
  hourlyOn: boolean; // 1時間ごとの声かけ
  lastViewedDay: string; // 最後にログを再生した日(アプリ内リマインダー用)
};

/** 声かけをする時間帯(h_from時台〜h_to時台、各 30 分) */
export const HOURLY_FROM = 9;
export const HOURLY_TO = 21;

const KEY = 'photolog.settings';
const DEFAULTS: Settings = { reminderTime: '21:00', dailyOn: false, hourlyOn: false, lastViewedDay: '' };

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings> & { pushEnabled?: boolean };
    // 旧版の pushEnabled(毎日の通知だけだった)を引き継ぐ
    if (raw.dailyOn === undefined && raw.pushEnabled !== undefined) raw.dailyOn = raw.pushEnabled;
    delete raw.pushEnabled;
    return { ...DEFAULTS, ...raw };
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
