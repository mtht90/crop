// 外の世界の話題: 現在地・天気・ニュース・祝日(メインプロセスで取ってきて、キャラとパネルに配る)。
// どれも API キー不要の公開サービス。失敗しても前のデータを使い続ける。
const { EventEmitter } = require('events');

const UA = { 'User-Agent': 'VRM-Walker (desktop mascot)' };
const MIN = 60 * 1000;

async function getJson(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}
async function getText(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

// WMO の天気コード → ことば・アイコン
const WEATHER = [
  [[0], '快晴', 'sun'],
  [[1], '晴れ', 'sun'],
  [[2], '晴れときどきくもり', 'cloud-sun'],
  [[3], 'くもり', 'cloud'],
  [[45, 48], '霧', 'cloud-fog'],
  [[51, 53, 55, 56, 57], '霧雨', 'cloud-drizzle'],
  [[61, 63, 80, 81], '雨', 'cloud-rain'],
  [[65, 82], '強い雨', 'cloud-rain'],
  [[66, 67], '冷たい雨', 'cloud-rain'],
  [[71, 73, 75, 77, 85, 86], '雪', 'cloud-snow'],
  [[95, 96, 99], '雷雨', 'cloud-lightning'],
];
function describe(code) {
  const w = WEATHER.find(([codes]) => codes.includes(code));
  return w ? { desc: w[1], icon: w[2] } : { desc: '', icon: 'cloud' };
}
const RAINY = (c) => c >= 51;

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = decode(m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] || '');
    const link = decode(m[1].match(/<link>([\s\S]*?)<\/link>/)?.[1] || '');
    if (title && /^https?:\/\//.test(link)) items.push({ title, link });
  }
  return items;
}

class World extends EventEmitter {
  constructor() {
    super();
    this.enabled = true;
    this.city = '';
    this.place = null; // { name, lat, lon }
    this.weather = null;
    this.news = [];
    this.holidays = {};
    this.updatedAt = 0;
    this.timers = [];
  }

  configure({ enabled, city }) {
    const changed = city !== this.city || enabled !== this.enabled;
    this.enabled = enabled;
    this.city = city || '';
    if (changed) {
      this.place = null;
      this.weather = null;
      if (enabled) this.refreshAll();
      else this.changed();
    }
  }

  start() {
    this.refreshAll();
    this.timers.push(setInterval(() => this.refreshWeather(), 30 * MIN));
    this.timers.push(setInterval(() => this.refreshNews(), 20 * MIN));
  }
  async refreshAll() {
    if (!this.enabled) return;
    await Promise.allSettled([this.refreshWeather(), this.refreshNews(), this.refreshHolidays()]);
  }

  // ---------- 場所 ----------
  async locate() {
    if (this.place) return this.place;
    if (this.city) {
      const r = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=ja&name=${encodeURIComponent(this.city)}`);
      const p = r.results?.[0];
      if (!p) throw new Error('city not found');
      this.place = { name: p.name, lat: p.latitude, lon: p.longitude, auto: false };
    } else {
      // IP アドレスからのおおまかな場所(市区町村くらい)
      const r = await getJson('https://ipwho.is/?lang=ja&fields=success,city,region,latitude,longitude');
      if (!r.success) throw new Error('ip lookup failed');
      this.place = { name: r.city || r.region, lat: r.latitude, lon: r.longitude, auto: true };
    }
    return this.place;
  }

  // ---------- 天気 ----------
  async refreshWeather() {
    if (!this.enabled) return;
    try {
      const p = await this.locate();
      const q =
        `latitude=${p.lat}&longitude=${p.lon}&timezone=auto&forecast_days=2` +
        '&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m,is_day' +
        '&hourly=precipitation_probability,weather_code,temperature_2m' +
        '&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,weather_code';
      const r = await getJson(`https://api.open-meteo.com/v1/forecast?${q}`);
      const c = r.current;
      // これから 6 時間で、雨が降りそうな最初の時間
      const nowIso = c.time.slice(0, 13);
      const start = Math.max(0, r.hourly.time.findIndex((t) => t.slice(0, 13) === nowIso));
      let rainSoon = null;
      for (let i = start + 1; i < Math.min(start + 7, r.hourly.time.length); i++) {
        if (r.hourly.precipitation_probability[i] >= 60 && RAINY(r.hourly.weather_code[i]) && !RAINY(c.weather_code)) {
          rainSoon = { hour: +r.hourly.time[i].slice(11, 13), prob: r.hourly.precipitation_probability[i] };
          break;
        }
      }
      const tomorrow = { max: r.daily.temperature_2m_max[1], min: r.daily.temperature_2m_min[1], ...describe(r.daily.weather_code[1]) };
      this.weather = {
        temp: Math.round(c.temperature_2m),
        feels: Math.round(c.apparent_temperature),
        humidity: c.relative_humidity_2m,
        wind: Math.round(c.wind_speed_10m),
        code: c.weather_code,
        isDay: !!c.is_day,
        ...describe(c.weather_code),
        max: Math.round(r.daily.temperature_2m_max[0]),
        min: Math.round(r.daily.temperature_2m_min[0]),
        uv: r.daily.uv_index_max[0],
        sunrise: r.daily.sunrise[0].slice(11, 16),
        sunset: r.daily.sunset[0].slice(11, 16),
        rainSoon,
        tomorrow: { ...tomorrow, max: Math.round(tomorrow.max), min: Math.round(tomorrow.min) },
        rainNow: RAINY(c.weather_code),
        at: Date.now(),
      };
      this.changed();
    } catch (e) {
      this.emit('error', e);
    }
  }

  // ---------- ニュース ----------
  async refreshNews() {
    if (!this.enabled) return;
    const feeds = ['https://news.yahoo.co.jp/rss/topics/top-picks.xml', 'https://news.web.nhk/n-data/conf/na/rss/cat0.xml'];
    for (const f of feeds) {
      try {
        const items = parseRss(await getText(f)).slice(0, 10);
        if (items.length) {
          this.news = items.map((it) => ({ ...it, source: f.includes('yahoo') ? 'Yahoo!ニュース' : 'NHK' }));
          this.changed();
          return;
        }
      } catch (e) {
        this.emit('error', e);
      }
    }
  }

  // ---------- 祝日 ----------
  async refreshHolidays() {
    try {
      this.holidays = await getJson('https://holidays-jp.github.io/api/v1/date.json');
      this.changed();
    } catch (e) {
      this.emit('error', e);
    }
  }

  snapshot() {
    if (!this.enabled) return { enabled: false };
    const d = new Date();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
      enabled: true,
      place: this.place,
      weather: this.weather,
      news: this.news,
      holiday: this.holidays[key] || null,
      updatedAt: this.updatedAt,
    };
  }
  changed() {
    this.updatedAt = Date.now();
    this.emit('change', this.snapshot());
  }
  dispose() {
    this.timers.forEach(clearInterval);
  }
}

module.exports = { World };
