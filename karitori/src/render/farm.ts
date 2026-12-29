// 島(畑のまわりの景色)
import * as THREE from 'three';
import { FIELDS, SIZES } from '../sim/fields.ts';
import { Many, make } from './models.ts';

const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function slab(w: number, d: number, h: number, r: number, color: THREE.ColorRepresentation) {
  const s = new THREE.Shape(), x = w / 2, z = d / 2;
  s.moveTo(-x + r, -z); s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r); s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z);
  s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r); s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 5 });
  g.rotateX(Math.PI / 2); g.translate(0, -0.12, 0);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color })); m.receiveShadow = true;
  return m;
}

export class Farm {
  root = new THREE.Group();
  sails: THREE.Group | null = null;
  private clouds: { o: THREE.Group; v: number }[] = [];
  halfW = 5; halfD = 4;
  private manys: Many[] = [];

  build(field: number, size: number) {
    for (const m of this.manys) m.dispose();
    this.manys = []; this.clouds = [];
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.own) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.root.clear();
    const f = FIELDS[field], [w, d] = SIZES[size], R = rng(field * 100 + 7);
    this.halfW = w / 2; this.halfD = d / 2;
    const side = 4.6, back = 7.6, front = 1.7, W = w + side * 2, D = d + back + front, cz = (front - back) / 2;
    const own = (m: THREE.Mesh) => { m.userData.own = true; this.root.add(m); return m; };
    own(slab(W, D, 0.5, 1.4, f.grass)).position.set(0, -0.02, cz);
    const under = new THREE.Color(f.soil).multiplyScalar(0.62);
    own(slab(W - 0.25, D - 0.25, 1.1, 1.3, under)).position.set(0, -0.62, cz);
    own(slab(W - 1.6, D - 1.6, 0.8, 1.2, under.clone().multiplyScalar(0.8))).position.set(0, -1.85, cz);
    own(slab(w + 0.7, d + 0.7, 0.3, 0.3, new THREE.Color(f.soil).multiplyScalar(0.7))).position.set(0, 0.1, 0);

    // 畝(うね)
    const m4 = new THREE.Matrix4(), nx = Math.max(1, Math.round(w / 8)), nz = Math.round(d / 1.0);
    const bed = new Many('bed', nx * nz, { shadow: true, color: true }).addTo(this.root); this.manys.push(bed);
    const soil = new THREE.Color(f.soil).multiplyScalar(1.75);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      m4.makeScale(((w + 0.5) / nx) / 8 * (R() < 0.5 ? -1 : 1) , 1.4, (d + 0.5) / nz); m4.setPosition((i + 0.5 - nx / 2) * (w + 0.5) / nx, 0.05, (j + 0.5 - nz / 2) * (d + 0.5) / nz);
      const k = 0.94 + R() * 0.12; if (m4.determinant() < 0) m4.scale(new THREE.Vector3(1, 1, -1));
      bed.push(m4, soil.r * k, soil.g * k, soil.b * k);
    }
    bed.end();

    // 草むら
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), edge = (x: number, z: number) => Math.abs(x) < w / 2 + 0.7 && Math.abs(z) < d / 2 + 0.7;
    const tint = new THREE.Color(f.grass), gm = Math.max(tint.r, tint.g, tint.b);
    for (const [name, n] of [['tuft1', 34], ['tuft2', 60]] as const) {
      const t = new Many(name, n, { sway: true, color: true }).addTo(this.root); this.manys.push(t);
      for (let i = 0; i < n * 3 && t.count < n; i++) {
        const x = (R() - 0.5) * (W - 1.2), z = cz + (R() - 0.5) * (D - 1.2);
        if (edge(x, z)) continue;
        const s = 0.6 + R() * 0.6; q.setFromAxisAngle(up, (R() - 0.5) * 1.2);
        t.push(m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s)), 0.75 + tint.r / gm * 0.5, 0.75 + tint.g / gm * 0.4, 0.6 + tint.b / gm * 0.4);
      }
      t.end();
    }

    // 建物や木
    const put = (name: string, x: number, z: number, rot = 0, s = 1) => { const o = make(name, s); o.position.set(x, 0, z); o.rotation.y = rot; this.root.add(o); return o; };
    const L = -w / 2 - side, Rr = w / 2 + side, B = -d / 2 - back;
    put('barn', -w / 4 - 1.2, B + 2.9, 0.12, 0.62);
    const mill = put('mill', w / 4 + 1.6, B + 2.6, -Math.PI / 2 + 0.25, 0.78);
    this.sails = make('sails', 1); this.sails.position.set(0.402 + 1.208 + 0.12, 4.419 + 0.144, 0); mill.add(this.sails);
    const trees: [number, number][] = [[L + 1.3, B + 1.5], [L + 2.9, B + 3.4], [L + 1.5, B + 4.7], [Rr - 1.3, B + 1.4], [Rr - 1.4, B + 4.2], [0.5, B + 1.2], [Rr - 1.5, d / 2 - 1.2], [L + 1.4, d / 2 - 3.2]];
    trees.forEach(([x, z], i) => put('tree' + (1 + ((i * 3 + field) % 4)), x, z, R() * 6, 0.72 + R() * 0.3));
    put('rock1', L + 1.7, d / 2 - 0.6, R() * 6, 0.8); put('rock2', Rr - 1.2, -d / 2 + 0.6, R() * 6); put('rock3', L + 3.0, d / 2 + 0.6, 1, 0.8); put('rock3', Rr - 3, d / 2 + 0.7, 3, 0.7);
    put('handcart', Rr - 2.4, 0.4, -0.5, 0.75); put('barrel', L + 3.4, -d / 2 + 0.3, 0, 0.7); put('barrel', L + 2.5, -d / 2 + 0.1, 1, 0.6);
    put('crate', L + 2.6, 0.2, 0.4, 0.9); put('can', L + 3.3, 1.3, 2, 0.9);
    if (field >= 1) { put('haycube', Rr - 2.1, d / 2 - 2.9, 0.4, 0.9); put('hayroll', w / 2 + 2.0, -d / 2 - 1.4, 1.2, 0.9); }
    if (field === 0 || field === 4) put('logs', w / 2 + 2.2, -d / 2 - 1.6, 0.3, 0.9);
    if (field >= 2) for (let i = 0; i < 3; i++) put(['p_carrot', 'p_tomato', 'watermelon', 'p_pumpkin'][(field - 2 + (i > 1 ? 1 : 0)) % 4], L + 2.3 + i * 0.35, 0.05 + (i % 2) * 0.35, i, 0.8).position.y = 0.55;

    for (const [x, y, z, s, v] of [[-W * 0.7, -7, -8, 1, 0.25], [W * 0.75, -9, 2, 1.25, 0.18], [0, -11, -18, 1.5, 0.2], [-W * 0.3, -10, 14, 1.0, 0.3]] as const) {
      const o = make('clouds', s * 0.8, false); o.position.set(x, y, z); o.rotation.y = R() * 6; this.root.add(o); this.clouds.push({ o, v });
    }
  }

  update(dt: number, wind: number) {
    if (this.sails) this.sails.rotation.x += dt * 0.7 * wind;
    for (const c of this.clouds) { c.o.position.x += c.v * dt; if (c.o.position.x > 40) c.o.position.x = -40; }
  }
}
