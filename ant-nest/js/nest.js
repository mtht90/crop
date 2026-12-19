// 巣の形(部屋とトンネルの配置)。DOM を使わない純粋な計算。
// 座標: x は入口が 0、y は地表が 0 で下が正。

export const CHAMBER_SIZE = {
  queen: [72, 38], store: [66, 34], nursery: [56, 30], living: [50, 26],
  fungus: [62, 32], honey: [58, 30], beetle: [60, 32], palace: [96, 46],
};
export const CHAMBER_NAME = {
  queen: '女王の間', store: '貯蔵庫', nursery: '育児室', living: '居住室',
  fungus: 'キノコ菌園', honey: '蜜壺の間', beetle: '甲虫の部屋', palace: '大宮殿',
};

// 決まった種から同じ乱数を出す(読み込み直しても同じ巣になる)
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// 部屋の床は平ら(c.y + ry*0.6)。床の高さは chamberFloor で
export const FLOOR_K = 0.6;
export const TUN_W = 13;   // トンネルの半分の太さ
// トンネルが部屋につながる点(床より少し上:トンネルの床が部屋の床にそろう)
function tunnelEnd(c) { return [c.x, c.y + c.ry * FLOOR_K - TUN_W * 0.85]; }
export function floorPoint(c) {
  return [c.x, c.y + c.ry * FLOOR_K];
}
export function chamberFloor(c, x) {
  const dx = (x - c.x) / c.rx;
  return Math.min(c.y + c.ry * Math.sqrt(Math.max(0, 1 - dx * dx)) * 0.97, c.y + c.ry * FLOOR_K) - 0.5;
}
// でこぼこした部屋の輪郭(床だけ平ら)
export function chamberOutline(c, i) {
  const R = rng(i * 7919 + 17);
  const p = [R() * 6.28, R() * 6.28, R() * 6.28, R() * 6.28];
  const fl = c.y + c.ry * (FLOOR_K + 0.06);
  const pts = [];
  const N = 56;
  for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2;
    const n = 1 + 0.07 * Math.sin(2 * t + p[0]) + 0.05 * Math.sin(3 * t + p[1]) + 0.03 * Math.sin(5 * t + p[2]) + 0.015 * Math.sin(9 * t + p[3]);
    let x = c.x + Math.cos(t) * c.rx * n, y = c.y + Math.sin(t) * c.ry * n;
    if (y > fl) y = fl + (y - fl) * 0.12;
    pts.push([x, y]);
  }
  return pts;
}
// トンネルの輪郭(太さが少しずつ変わる)
export function tunnelOutline(t, i, base = 10) {
  const L = [], Rr = [];
  const ph = hashF(i) * 6.28;
  for (let k = 0; k < t.length; k++) {
    const a = t[Math.max(0, k - 1)], b = t[Math.min(t.length - 1, k + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const hw = base + 1.6 * Math.sin(k * 0.8 + ph) + 0.8 * Math.sin(k * 2.1 + ph * 2);
    L.push([t[k][0] - dy * hw, t[k][1] + dx * hw]);
    Rr.push([t[k][0] + dy * hw, t[k][1] - dx * hw]);
  }
  return L.concat(Rr.reverse());
}
function hashF(n) { const r = rng(n * 131 + 7); return r(); }
// アリが歩く線:トンネルの真ん中より少し下(床に足がつくように)
export function walkLine(t) {
  const n = t.length;
  return t.map((p, k) => {
    const e = Math.min(1, k / 2, (n - 1 - k) / 2);
    const a = t[Math.max(0, k - 1)], b = t[Math.min(n - 1, k + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    // 進む向きに垂直で、下側へ
    let nx = -dy / d, ny = dx / d;
    if (ny < 0) { nx = -nx; ny = -ny; }
    const off = 7 * e * Math.min(1, Math.abs(dx / d) * 1.5);
    return [p[0] + nx * off, p[1] + ny * off];
  });
}

// 親の床から子の床へ、ゆるく曲がったトンネル
export function tunnelPath(parent, child) {
  const [x0, y0] = parent ? tunnelEnd(parent) : [0, 0];
  const [x1, y1] = tunnelEnd(child);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const cx = mx + nx * child.c * len * 0.35, cy = my + ny * child.c * len * 0.35;
  const pts = [];
  const N = Math.max(6, Math.round(len / 18));
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
    pts.push([a * x0 + b * cx + d * x1, a * y0 + b * cy + d * y1]);
  }
  return pts;
}

function ellipseHit(c, x, y, margin) {
  const ex = (x - c.x) / (c.rx + margin), ey = (y - c.y) / (c.ry + margin);
  return ex * ex + ey * ey < 1;
}

// 新しい部屋を1つ掘る場所を決める
export function placeChamber(chambers, type, seed) {
  const R = rng(seed * 2654435761 + chambers.length * 97 + 13);
  const [rx0, ry0] = CHAMBER_SIZE[type] ?? CHAMBER_SIZE.living;
  const s = 0.9 + R() * 0.25;
  const rx = rx0 * s, ry = ry0 * s;
  if (chambers.length === 0) {
    return { x: 0, y: 150, rx, ry, t: type, p: -1, c: 0.15 };
  }
  const kids = new Array(chambers.length).fill(0);
  for (const c of chambers) if (c.p >= 0) kids[c.p]++;
  let best = null, bestScore = Infinity;
  for (let tries = 0; tries < 80; tries++) {
    const pi = Math.floor(R() * chambers.length);
    const P = chambers[pi];
    if (kids[pi] >= 3) continue;
    // 下向きが多め。ときどき横
    const ang = (0.08 + R() * 0.84) * Math.PI;
    const dist = 120 + R() * 90 + (P.rx + rx) * 0.3;
    const x = P.x + Math.cos(ang) * dist;
    const y = P.y + Math.sin(ang) * dist * 0.75 + 10;
    if (y < 110) continue;
    const cand = { x, y, rx, ry, t: type, p: pi, c: (R() - 0.5) * 0.8 };
    let ok = true;
    for (const o of chambers) {
      if (Math.abs(o.x - x) > o.rx + rx + 60 || Math.abs(o.y - y) > o.ry + ry + 60) continue;
      const ddx = (o.x - x) / (o.rx + rx + 34), ddy = (o.y - y) / (o.ry + ry + 30);
      if (ddx * ddx + ddy * ddy < 1) { ok = false; break; }
    }
    if (!ok) continue;
    // トンネルが他の部屋を突き抜けないか
    const path = tunnelPath(P, cand);
    for (let i = 2; i < path.length - 2 && ok; i++) {
      const [px, py] = path[i];
      for (let j = 0; j < chambers.length; j++) {
        if (j === pi) continue;
        if (ellipseHit(chambers[j], px, py, 10)) { ok = false; break; }
      }
    }
    if (!ok) continue;
    // 入口の近くにまとまるほど良い(ただし少しずつ深く)
    const depthWant = 160 + Math.sqrt(chambers.length) * 95;
    const score = Math.abs(x) * 0.55 + Math.abs(y - depthWant) * 0.7 + kids[pi] * 40 + R() * 60;
    if (score < bestScore) { bestScore = score; best = cand; }
  }
  if (!best) {
    // どうしても見つからないときは一番深い部屋の下へ
    let deep = 0;
    chambers.forEach((c, i) => { if (c.y > chambers[deep].y) deep = i; });
    const P = chambers[deep];
    best = { x: P.x + (R() - 0.5) * 200, y: P.y + 150, rx, ry, t: type, p: deep, c: (R() - 0.5) * 0.6 };
  }
  return best;
}

// 経路の準備:各部屋の親からのトンネル、入口からの道
export function buildRoutes(chambers) {
  const tunnels = chambers.map((c) => tunnelPath(c.p >= 0 ? chambers[c.p] : null, c));
  return { tunnels, walks: tunnels.map(walkLine) };
}

// 部屋 a から部屋 b への道(-1 は地表の入口)
export function route(chambers, tunnels, a, b) {
  const anc = (i) => { const l = []; while (i >= 0) { l.push(i); i = chambers[i].p; } return l; };
  const A = anc(a), B = anc(b);
  const setB = new Set(B);
  let lca = -1;
  for (const i of A) if (setB.has(i)) { lca = i; break; }
  const pts = [];
  // a から lca まで上る
  for (const i of A) {
    if (i === lca) break;
    const t = tunnels[i];
    for (let k = t.length - 1; k >= 0; k--) pts.push(t[k]);
  }
  // lca から b まで下る
  const down = [];
  for (const i of B) { if (i === lca) break; down.push(i); }
  down.reverse();
  for (const i of down) for (const p of tunnels[i]) pts.push(p);
  if (pts.length === 0) {
    const c = b >= 0 ? chambers[b] : null;
    pts.push(c ? floorPoint(c) : [0, 0]);
  }
  return pts;
}

export function nestBounds(chambers) {
  let minX = -300, maxX = 300, maxY = 260;
  for (const c of chambers) {
    minX = Math.min(minX, c.x - c.rx - 60);
    maxX = Math.max(maxX, c.x + c.rx + 60);
    maxY = Math.max(maxY, c.y + c.ry + 60);
  }
  return { minX, maxX, maxY };
}
