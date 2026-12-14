// 戦闘のエフェクト(canvas に火の粉・斬撃・毒の泡などを描く)
type Kind = 'spark' | 'ember' | 'smoke' | 'bubble' | 'ring' | 'slash' | 'ink' | 'petal' | 'glint';
interface P {
  k: Kind; x: number; y: number; vx: number; vy: number; life: number; max: number;
  size: number; color: string; rot: number; vr: number; g: number; drag: number;
  // 斬撃用
  ang?: number; len?: number;
}

const cv = document.createElement('canvas');
cv.id = 'vfx';
document.body.appendChild(cv);
const g = cv.getContext('2d')!;
let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener('resize', resize);

const ps: P[] = [];
let running = false;
let ambient: 'embers' | 'snow' | null = null;
let last = performance.now();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function add(p: Partial<P> & { k: Kind; x: number; y: number }) {
  ps.push({ vx: 0, vy: 0, life: 0, max: 1, size: 4, color: '#fff', rot: 0, vr: 0, g: 0, drag: 0.98, ...p });
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
}

function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  g.clearRect(0, 0, W, H);
  if (ambient && Math.random() < dt * (ambient === 'snow' ? 14 : 9)) spawnAmbient();
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.life += dt;
    if (p.life >= p.max) { ps.splice(i, 1); continue; }
    p.vx *= Math.pow(p.drag, dt * 60);
    p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    draw(p);
  }
  if (ps.length || ambient) requestAnimationFrame(loop);
  else { running = false; g.clearRect(0, 0, W, H); }
}

function draw(p: P) {
  const t = p.life / p.max;
  g.save();
  switch (p.k) {
    case 'spark': {
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = p.color; g.globalAlpha = 1 - t; g.lineWidth = p.size * (1 - t * 0.6); g.lineCap = 'round';
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); g.stroke();
      break;
    }
    case 'ember': case 'glint': {
      g.globalCompositeOperation = 'lighter';
      const a = p.k === 'ember' ? (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8) : Math.sin(t * Math.PI);
      const r = p.size * (p.k === 'glint' ? 1 : 1 - t * 0.5);
      const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
      grd.addColorStop(0, p.color); grd.addColorStop(1, 'transparent');
      g.globalAlpha = a; g.fillStyle = grd;
      g.beginPath(); g.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2); g.fill();
      if (p.k === 'glint') {
        g.strokeStyle = '#fff'; g.lineWidth = 1; g.globalAlpha = a * 0.9;
        g.beginPath(); g.moveTo(p.x - r * 3, p.y); g.lineTo(p.x + r * 3, p.y); g.moveTo(p.x, p.y - r * 3); g.lineTo(p.x, p.y + r * 3); g.stroke();
      }
      break;
    }
    case 'smoke': case 'ink': {
      g.globalAlpha = (1 - t) * (p.k === 'ink' ? 0.75 : 0.35);
      g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.size * (0.6 + t * 1.2), 0, Math.PI * 2); g.fill();
      break;
    }
    case 'bubble': {
      g.globalAlpha = 1 - t; g.strokeStyle = p.color; g.lineWidth = 1.6;
      g.fillStyle = 'rgba(120,255,140,.18)';
      g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill(); g.stroke();
      break;
    }
    case 'ring': {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 1 - t; g.strokeStyle = p.color; g.lineWidth = p.size * (1 - t);
      g.beginPath(); g.arc(p.x, p.y, 8 + t * (p.len ?? 70), 0, Math.PI * 2); g.stroke();
      break;
    }
    case 'petal': {
      g.translate(p.x, p.y); g.rotate(p.rot);
      g.globalAlpha = Math.min(1, (1 - t) * 2) * 0.85; g.fillStyle = p.color;
      g.beginPath(); g.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'slash': {
      // 筆で払ったような三日月の斬撃
      const len = p.len ?? 160;
      const grow = Math.min(1, t / 0.25);
      const fade = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65;
      g.translate(p.x, p.y); g.rotate(p.ang ?? -0.6);
      g.globalCompositeOperation = 'lighter';
      const half = (len / 2) * grow;
      for (const [w, col, a] of [[16, p.color, 0.55], [7, '#ffffff', 0.95]] as const) {
        g.globalAlpha = fade * a;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(-half, 0);
        g.quadraticCurveTo(0, -w * 2.2, half, 0);
        g.quadraticCurveTo(0, -w * 0.4, -half, 0);
        g.fill();
      }
      break;
    }
  }
  g.restore();
}

function spawnAmbient() {
  if (ambient === 'snow') {
    add({ k: 'smoke', x: rnd(0, W), y: -10, vx: rnd(-12, 12), vy: rnd(25, 50), max: rnd(6, 10), size: rnd(1.2, 2.6), color: '#ffffff', drag: 1 });
  } else {
    add({ k: 'ember', x: rnd(0, W), y: H + 10, vx: rnd(-15, 15), vy: rnd(-40, -80), max: rnd(4, 8), size: rnd(1, 2.4), color: Math.random() < 0.5 ? '#ff9a3c' : '#ffcf6a', drag: 0.995 });
  }
}

export type HitStyle = 'slash' | 'heavy' | 'fire' | 'poison' | 'wind' | 'claw' | 'thunder' | null;

export const vfx = {
  setAmbient(a: 'embers' | 'snow' | null) {
    ambient = a;
    if (a && !running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  },
  clear() { ps.length = 0; },
  hit(x: number, y: number, style: HitStyle, big = false) {
    const s = big ? 1.4 : 1;
    switch (style) {
      case 'fire':
        for (let i = 0; i < 26 * s; i++) add({ k: 'ember', x: x + rnd(-30, 30), y: y + rnd(-20, 30), vx: rnd(-60, 60), vy: rnd(-60, -200), g: -40, max: rnd(0.5, 1.1), size: rnd(3, 7), color: ['#ff5a1f', '#ff9a3c', '#ffd36b'][i % 3] });
        add({ k: 'ring', x, y, max: 0.45, size: 10, color: '#ff8a3c', len: 90 * s });
        break;
      case 'poison':
        for (let i = 0; i < 16; i++) add({ k: 'bubble', x: x + rnd(-36, 36), y: y + rnd(-10, 40), vx: rnd(-20, 20), vy: rnd(-40, -110), max: rnd(0.6, 1.2), size: rnd(3, 8), color: '#8dff7a' });
        for (let i = 0; i < 6; i++) add({ k: 'smoke', x: x + rnd(-30, 30), y: y + rnd(-10, 20), vx: rnd(-20, 20), vy: rnd(-10, -30), max: 1.1, size: rnd(14, 24), color: '#3f8a3a' });
        break;
      case 'wind':
        for (let i = 0; i < 3; i++) add({ k: 'slash', x: x + rnd(-20, 20), y: y + (i - 1) * 26, ang: rnd(-0.25, 0.1), len: 220, max: 0.42, color: '#9fe6ff' });
        for (let i = 0; i < 12; i++) add({ k: 'petal', x: x - 120, y: y + rnd(-60, 60), vx: rnd(380, 620), vy: rnd(-40, 40), vr: rnd(-8, 8), max: 0.7, size: rnd(3, 6), color: '#cdeeff' });
        break;
      case 'thunder':
        add({ k: 'slash', x, y, ang: -1.35, len: 260, max: 0.35, color: '#fff27a' });
        for (let i = 0; i < 22; i++) { const a = rnd(0, Math.PI * 2), v = rnd(150, 420); add({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, max: rnd(0.25, 0.5), size: 2.4, color: '#fff6a0' }); }
        break;
      case 'claw':
        for (let i = 0; i < 3; i++) add({ k: 'slash', x: x + (i - 1) * 22, y, ang: 1.15, len: 120, max: 0.38, color: '#ff3b2f' });
        break;
      default: {
        const ang = rnd(-0.8, -0.4) + (Math.random() < 0.5 ? 0 : Math.PI / 3.2);
        add({ k: 'slash', x, y, ang, len: (style === 'heavy' ? 210 : 170) * s, max: 0.38, color: style === 'heavy' ? '#ff6a3a' : '#ff4040' });
        for (let i = 0; i < (style === 'heavy' ? 30 : 18) * s; i++) {
          const a = rnd(0, Math.PI * 2), v = rnd(120, 420);
          add({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 400, max: rnd(0.25, 0.55), size: rnd(1.5, 3), color: i % 3 ? '#ffd8a0' : '#ffffff' });
        }
        if (style === 'heavy') add({ k: 'ring', x, y, max: 0.4, size: 8, color: '#ffffff', len: 110 });
      }
    }
  },
  block(x: number, y: number) {
    add({ k: 'ring', x, y, max: 0.5, size: 6, color: '#7fc4ff', len: 60 });
    for (let i = 0; i < 10; i++) add({ k: 'glint', x: x + rnd(-50, 50), y: y + rnd(-20, 20), max: rnd(0.4, 0.8), size: rnd(2, 3.5), color: '#9fd4ff' });
  },
  buff(x: number, y: number, color = '#ffd36b') {
    for (let i = 0; i < 16; i++) add({ k: 'glint', x: x + rnd(-40, 40), y: y + rnd(-10, 30), vy: rnd(-60, -120), max: rnd(0.6, 1.1), size: rnd(1.6, 3), color });
  },
  debuff(x: number, y: number) {
    for (let i = 0; i < 10; i++) add({ k: 'smoke', x: x + rnd(-30, 30), y: y + rnd(-20, 20), vx: rnd(-15, 15), vy: rnd(10, 40), max: 0.9, size: rnd(10, 18), color: '#6a2a8a' });
  },
  heal(x: number, y: number) {
    for (let i = 0; i < 18; i++) add({ k: 'glint', x: x + rnd(-50, 50), y: y + rnd(-10, 20), vy: rnd(-50, -110), max: rnd(0.7, 1.2), size: rnd(1.6, 3), color: '#8cff9a' });
  },
  flame(x: number, y: number) {
    for (let i = 0; i < 10; i++) add({ k: 'ember', x: x + rnd(-10, 10), y: y + rnd(-6, 6), vx: rnd(-30, 30), vy: rnd(-40, -120), g: -30, max: rnd(0.5, 0.9), size: rnd(2, 4), color: i % 2 ? '#ff9a3c' : '#ffd36b' });
  },
  death(x: number, y: number) {
    for (let i = 0; i < 34; i++) add({ k: 'ink', x: x + rnd(-50, 50), y: y + rnd(-60, 60), vx: rnd(-40, 40), vy: rnd(-70, -10), max: rnd(0.7, 1.4), size: rnd(4, 12), color: '#0d0a18' });
    for (let i = 0; i < 20; i++) add({ k: 'petal', x: x + rnd(-40, 40), y: y + rnd(-50, 50), vx: rnd(-90, 90), vy: rnd(-120, -20), g: 120, vr: rnd(-6, 6), max: rnd(0.9, 1.5), size: rnd(3, 6), color: i % 2 ? '#e8d9b5' : '#c9302c' });
  },
  burst(x: number, y: number, color: string, n = 24) {
    for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = rnd(80, 300); add({ k: 'glint', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, max: rnd(0.4, 0.9), size: rnd(1.5, 3), color, drag: 0.93 }); }
  },
};
