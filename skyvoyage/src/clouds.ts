// 雲と霧:やわらかい雲の絵(キャンバスで作る)を板にして空に浮かべる。
// 太陽の側は明るく、裏側は少し影の色になるよう、板ごとに色を変える。

import * as THREE from 'three';
import { mulberry } from './materials';

let cloudTex: THREE.Texture | null = null;

export function cloudTexture(): THREE.Texture {
  if (cloudTex) return cloudTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = mulberry(5);
  // 小さな丸いかたまりを重ねて、もくもくした形に
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.7) * S * 0.28;
    const x = S / 2 + Math.cos(a) * d * 1.25;
    const y = S / 2 + Math.sin(a) * d * 0.7 + S * 0.03;
    const rad = S * (0.07 + r() * 0.12);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const k = 0.1 + r() * 0.1;
    gr.addColorStop(0, `rgba(255,255,255,${k})`);
    gr.addColorStop(0.6, `rgba(255,255,255,${k * 0.6})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }
  cloudTex = new THREE.CanvasTexture(c);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  return cloudTex;
}

export type CloudCfg = { height: number; count: number; spread?: number; center?: number[]; scale?: number; mist?: boolean };

export function buildClouds(cfg: CloudCfg, sunDir: THREE.Vector3, sunCol: THREE.Color, skyCol: THREE.Color) {
  const g = new THREE.Group();
  const r = mulberry(cfg.count * 7 + 1);
  const tex = cloudTexture();
  const spread = cfg.spread ?? 8000;
  const cx = cfg.center?.[0] ?? 0;
  const cz = cfg.center?.[2] ?? 0;
  const sc = cfg.scale ?? 600;
  for (let i = 0; i < cfg.count; i++) {
    const x = cx + (r() * 2 - 1) * spread;
    const z = cz + (r() * 2 - 1) * spread;
    const y = cfg.height * (cfg.mist ? 0.3 + r() * 0.9 : 0.85 + r() * 0.3);
    const size = sc * (0.6 + r() * 0.9) * (cfg.mist ? 2.2 : 1);
    // 太陽に向かう側ほど明るい
    const toSun = new THREE.Vector3(x, y, z).normalize().dot(sunDir);
    const col = skyCol.clone().lerp(sunCol, 0.55 + 0.35 * toSun).lerp(new THREE.Color(1, 1, 1), 0.35);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: col,
      transparent: true,
      opacity: cfg.mist ? 0.35 + r() * 0.25 : 0.75 + r() * 0.25,
      depthWrite: false,
      fog: true,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(size * (1.6 + r() * 0.8), size * (cfg.mist ? 0.45 : 0.8), 1);
    sp.material.rotation = (r() - 0.5) * 0.2;
    g.add(sp);
  }
  return g;
}
