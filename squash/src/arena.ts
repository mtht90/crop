import * as THREE from 'three';
import { ROOM } from './config';

// 1マス=1mの方眼(壁で跳ね返りの位置が読めるように)
function gridTex(base: string, line: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = line; g.lineWidth = 4; g.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function floorTex(): THREE.CanvasTexture {
  const { hx, hz } = ROOM;
  const ppm = 64, W = hx * 2 * ppm, H = hz * 2 * ppm;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0f1729'; g.fillRect(0, 0, W, H);
  // 上半分=CPU側(奥 -z)、下半分=自分側(+z)
  g.fillStyle = 'rgba(255,122,46,0.07)'; g.fillRect(0, 0, W, H / 2);
  g.fillStyle = 'rgba(53,224,255,0.07)'; g.fillRect(0, H / 2, W, H / 2);
  g.strokeStyle = 'rgba(140,170,230,0.16)'; g.lineWidth = 2;
  for (let x = 0; x <= W; x += ppm) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y <= H; y += ppm) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  const spot = (z: number, col: string) => {
    g.strokeStyle = col; g.lineWidth = 5;
    g.beginPath(); g.arc(W / 2, H / 2 + z * ppm, 0.8 * ppm, 0, Math.PI * 2); g.stroke();
  };
  spot(6, 'rgba(53,224,255,0.8)');
  spot(-6, 'rgba(255,122,46,0.8)');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildArena(scene: THREE.Scene): void {
  const { hx, h, hz } = ROOM;
  scene.add(new THREE.HemisphereLight(0xb4d0ff, 0x2a2438, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(2, 10, 3);
  scene.add(sun);

  const wall = (line: string, w: number, hh: number) => {
    const t = gridTex('#17243f', line);
    t.repeat.set(w, hh);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, metalness: 0.05 });
  };
  const add = (geo: THREE.PlaneGeometry, mat: THREE.Material, pos: [number, number, number], rot: [number, number, number]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    scene.add(m);
  };
  const side = '#4a74b8';
  add(new THREE.PlaneGeometry(hz * 2, h), wall(side, hz * 2, h), [-hx, h / 2, 0], [0, Math.PI / 2, 0]);
  add(new THREE.PlaneGeometry(hz * 2, h), wall(side, hz * 2, h), [hx, h / 2, 0], [0, -Math.PI / 2, 0]);
  add(new THREE.PlaneGeometry(hx * 2, h), wall('#35c8e8', hx * 2, h), [0, h / 2, hz], [0, Math.PI, 0]); // 自分の背後
  add(new THREE.PlaneGeometry(hx * 2, h), wall('#e8763a', hx * 2, h), [0, h / 2, -hz], [0, 0, 0]); // CPUの背後
  add(new THREE.PlaneGeometry(hx * 2, hz * 2), wall('#1b2740', hx * 2, hz * 2), [0, h, 0], [Math.PI / 2, 0, 0]);
  add(new THREE.PlaneGeometry(hx * 2, hz * 2), new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.55, metalness: 0.1 }), [0, 0, 0], [-Math.PI / 2, 0, 0]);

  // 天井の照明
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x8fb2e8 });
  for (const x of [-2.2, 2.2]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, hz * 2 - 3), stripMat);
    s.position.set(x, h - 0.03, 0);
    scene.add(s);
  }
  // 部屋の角の線
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(hx * 2, h, hz * 2)),
    new THREE.LineBasicMaterial({ color: 0x6f9bff, transparent: true, opacity: 0.55 }),
  );
  edges.position.y = h / 2;
  scene.add(edges);
}
