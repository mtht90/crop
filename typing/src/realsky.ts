// 現実の空と天気。
// 太陽の位置は日時と場所から計算する(通信いらず)。天気は Open-Meteo(無料・キー不要)から取る。
// 送るのは選んだ場所の緯度・経度だけ(市の中心あたりの値)。

export type Place = { name: string; lat: number; lon: number };

export const PLACES: Place[] = [
  ['札幌', 43.06, 141.35], ['青森', 40.82, 140.74], ['盛岡', 39.7, 141.15], ['仙台', 38.27, 140.87],
  ['秋田', 39.72, 140.1], ['山形', 38.24, 140.36], ['福島', 37.75, 140.47], ['水戸', 36.37, 140.47],
  ['宇都宮', 36.57, 139.88], ['前橋', 36.39, 139.06], ['さいたま', 35.86, 139.65], ['千葉', 35.61, 140.12],
  ['東京', 35.69, 139.69], ['横浜', 35.45, 139.64], ['新潟', 37.9, 139.02], ['富山', 36.7, 137.21],
  ['金沢', 36.59, 136.63], ['福井', 36.07, 136.22], ['甲府', 35.66, 138.57], ['長野', 36.65, 138.18],
  ['岐阜', 35.39, 136.72], ['静岡', 34.98, 138.38], ['名古屋', 35.18, 136.91], ['津', 34.73, 136.51],
  ['大津', 35.0, 135.87], ['京都', 35.02, 135.76], ['大阪', 34.69, 135.52], ['神戸', 34.69, 135.18],
  ['奈良', 34.69, 135.83], ['和歌山', 34.23, 135.17], ['鳥取', 35.5, 134.24], ['松江', 35.47, 133.05],
  ['岡山', 34.66, 133.93], ['広島', 34.4, 132.46], ['山口', 34.19, 131.47], ['徳島', 34.07, 134.56],
  ['高松', 34.34, 134.04], ['松山', 33.84, 132.77], ['高知', 33.56, 133.53], ['福岡', 33.61, 130.42],
  ['佐賀', 33.25, 130.3], ['長崎', 32.74, 129.87], ['熊本', 32.79, 130.74], ['大分', 33.24, 131.61],
  ['宮崎', 31.91, 131.42], ['鹿児島', 31.56, 130.56], ['那覇', 26.21, 127.68],
].map(([name, lat, lon]) => ({ name, lat, lon }) as Place);

const KEY = 'uchikomi.place';
export function savedPlace(): Place {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (p && typeof p.lat === 'number' && typeof p.lon === 'number') return p;
  } catch {
    /* 読めなければ東京 */
  }
  return PLACES.find((p) => p.name === '東京')!;
}
export function savePlace(p: Place) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* 覚えられなくてもよい */
  }
}

/** 太陽の高度と方位(度)。NOAA の簡略式 */
export function sunPosition(date: Date, lat: number, lon: number) {
  const rad = Math.PI / 180;
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = ((gmst * 15 + lon) * rad - ra);
  const la = lat * rad;
  const elev = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { elev: elev / rad, az: ((az / rad) + 360) % 360 };
}

/** 月の満ち欠け(0 = 新月、0.5 = 満月) */
export function moonPhase(date: Date) {
  const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
  const p = (days / 29.530588853) % 1;
  return p < 0 ? p + 1 : p;
}

export type RealWeather = {
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  thunder: number;
  wind: number; // m/s
  temp: number;
  label: string;
  at: number;
};

/** WMO の天気コードを、部屋の天気(0〜1 の強さ)に */
function fromCode(code: number, cloudCover: number): Omit<RealWeather, 'wind' | 'temp' | 'at'> {
  const c = Math.min(1, Math.max(0, cloudCover / 100));
  const w = { cloud: c, rain: 0, snow: 0, fog: 0, thunder: 0, label: '晴れ' };
  if (code <= 1) w.label = c > 0.5 ? '晴れときどきくもり' : '晴れ';
  else if (code === 2) w.label = '晴れときどきくもり';
  else if (code === 3) w.label = 'くもり';
  else if (code === 45 || code === 48) Object.assign(w, { fog: 1, cloud: Math.max(c, 0.8), label: '霧' });
  else if (code >= 51 && code <= 57) Object.assign(w, { rain: 0.35, cloud: Math.max(c, 0.85), label: '霧雨' });
  else if (code >= 61 && code <= 67) Object.assign(w, { rain: code === 61 ? 0.55 : code === 63 ? 0.8 : 1, cloud: 1, label: '雨' });
  else if ((code >= 71 && code <= 77) || code === 85 || code === 86) Object.assign(w, { snow: code === 71 || code === 85 ? 0.6 : 1, cloud: 0.9, label: '雪' });
  else if (code >= 80 && code <= 82) Object.assign(w, { rain: code === 80 ? 0.6 : 1, cloud: 0.95, label: 'にわか雨' });
  else if (code >= 95) Object.assign(w, { rain: 1, thunder: 1, cloud: 1, label: '雷雨' });
  return w;
}

async function getJson(url: string): Promise<unknown> {
  if (window.native) {
    // Electron ではメインプロセスから取る(CORS などに左右されない)
    const b = await window.native.download(url);
    return JSON.parse(new TextDecoder().decode(b));
  }
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

export async function fetchWeather(p: Place): Promise<RealWeather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}` +
    '&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m&wind_speed_unit=ms&timezone=auto';
  const j = (await getJson(url)) as { current?: Record<string, number> };
  const c = j.current;
  if (!c || typeof c.weather_code !== 'number') throw new Error('天気が読めませんでした');
  return { ...fromCode(c.weather_code, c.cloud_cover ?? 50), wind: c.wind_speed_10m ?? 2, temp: c.temperature_2m ?? NaN, at: Date.now() };
}

/** 現在地(使えるところだけ) */
export function locate(): Promise<Place> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('この環境では現在地が使えません'));
    navigator.geolocation.getCurrentPosition(
      (pos) => res({ name: '現在地', lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 }),
      () => rej(new Error('現在地を取れませんでした')),
      { timeout: 10000, maximumAge: 3600_000 },
    );
  });
}
