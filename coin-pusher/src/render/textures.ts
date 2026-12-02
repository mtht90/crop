// 筐体用の手続き生成テクスチャ。
import * as THREE from 'three';

function cv(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** ヘアライン仕上げのステンレス(粗さマップ用のグレースケール) */
export function brushedRoughness(): THREE.CanvasTexture {
  const [c, x] = cv(512, 512);
  x.fillStyle = '#6a6a6a';
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const y = rnd() * 512;
    const v = 80 + rnd() * 70;
    x.strokeStyle = `rgba(${v},${v},${v},${0.25 + rnd() * 0.3})`;
    x.lineWidth = rnd() * 1.6;
    x.beginPath();
    const x0 = rnd() * 512;
    x.moveTo(x0, y);
    x.lineTo(x0 + 60 + rnd() * 300, y + (rnd() - 0.5) * 1.5);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 下段フィールドの床(暗い鏡面ステンレスに細かいダイヤ柄) */
export function fieldPlate(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [c, x] = cv(512, 512);
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#3a3f4a');
  g.addColorStop(1, '#262a33');
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = 'rgba(255,255,255,0.05)';
  x.lineWidth = 2;
  for (let i = -512; i < 1024; i += 32) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 512, 512); x.stroke();
    x.beginPath(); x.moveTo(i, 512); x.lineTo(i + 512, 0); x.stroke();
  }
  const [rc, rx] = cv(512, 512);
  rx.fillStyle = '#4a4a4a';
  rx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    const v = 60 + rnd() * 60;
    rx.fillStyle = `rgba(${v},${v},${v},0.25)`;
    rx.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const rough = new THREE.CanvasTexture(rc);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  return { map, rough };
}

/** 筐体の塗装パネル(メタリック塗装の微細フレーク) */
export function paintFlake(base: string): THREE.CanvasTexture {
  const [c, x] = cv(256, 256);
  x.fillStyle = base;
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) {
    x.fillStyle = `rgba(255,255,255,${rnd() * 0.08})`;
    x.fillRect(rnd() * 256, rnd() * 256, 1, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 上段奥の壁のアートワーク(オリジナルロゴ) */
export function backboardArt(): THREE.CanvasTexture {
  const W = 1024, H = 300;
  const [c, x] = cv(W, H);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a0b3d');
  g.addColorStop(0.6, '#120626');
  g.addColorStop(1, '#07030f');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  // 放射状の光
  x.save();
  x.translate(W / 2, H * 0.95);
  for (let i = 0; i < 28; i++) {
    x.rotate(Math.PI / 28);
    x.fillStyle = i % 2 ? 'rgba(255,190,80,0.07)' : 'rgba(255,60,160,0.06)';
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(-60, -900);
    x.lineTo(60, -900);
    x.closePath();
    x.fill();
  }
  x.restore();
  // アーチ
  x.strokeStyle = '#d9a93c';
  x.lineWidth = 10;
  x.beginPath();
  x.arc(W / 2, H * 1.05, H * 0.82, Math.PI * 1.08, Math.PI * 1.92);
  x.stroke();
  x.strokeStyle = 'rgba(255,230,160,0.6)';
  x.lineWidth = 3;
  x.beginPath();
  x.arc(W / 2, H * 1.05, H * 0.76, Math.PI * 1.1, Math.PI * 1.9);
  x.stroke();
  // ロゴ
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '120px "Lilita One", "Arial Black", sans-serif';
  const lg = x.createLinearGradient(0, H * 0.3, 0, H * 0.6);
  lg.addColorStop(0, '#fff6c8');
  lg.addColorStop(0.45, '#ffc93c');
  lg.addColorStop(0.55, '#e08a00');
  lg.addColorStop(1, '#fff0a0');
  x.lineWidth = 18;
  x.strokeStyle = '#3a0a1a';
  x.strokeText('COINFALL', W / 2, H * 0.42);
  x.fillStyle = lg;
  x.fillText('COINFALL', W / 2, H * 0.42);
  x.font = 'bold 34px Georgia, serif';
  x.fillStyle = '#ff6ac1';
  x.fillText('— ROGUE PUSHER —', W / 2, H * 0.74);
  // 下の注意書き風
  x.font = 'bold 22px Georgia, serif';
  x.fillStyle = 'rgba(255,255,255,0.55)';
  x.fillText('PUSH  ·  CHAIN  ·  JACKPOT', W / 2, H * 0.9);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 夜のホールのボケ背景 */
export function bokehBackground(): THREE.CanvasTexture {
  const [c, x] = cv(1024, 512);
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#0a0614');
  g.addColorStop(1, '#130a1c');
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 512);
  const cols = ['255,80,180', '80,200,255', '255,200,80', '160,90,255'];
  for (let i = 0; i < 90; i++) {
    const r = 6 + rnd() * 34;
    const px = rnd() * 1024, py = rnd() * 512;
    const rg = x.createRadialGradient(px, py, 0, px, py, r);
    const col = cols[Math.floor(rnd() * cols.length)];
    rg.addColorStop(0, `rgba(${col},${0.25 + rnd() * 0.35})`);
    rg.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = rg;
    x.beginPath();
    x.arc(px, py, r, 0, Math.PI * 2);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function glowSprite(): THREE.CanvasTexture {
  const [c, x] = cv(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** アニメ調のキラキラ(4 方向の星+芯の光) */
export function starSprite(): THREE.CanvasTexture {
  const [c, x] = cv(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 14);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#fff';
  x.beginPath();
  x.moveTo(32, 2);
  x.quadraticCurveTo(32, 32, 62, 32);
  x.quadraticCurveTo(32, 32, 32, 62);
  x.quadraticCurveTo(32, 32, 2, 32);
  x.quadraticCurveTo(32, 32, 32, 2);
  x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
