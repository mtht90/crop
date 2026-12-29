import * as THREE from 'three';
import { CROPS, FIELDS } from '../sim/fields.ts';
import type { Ev, Run } from '../sim/run.ts';
import { Farm } from './farm.ts';
import { Many, make, sway } from './models.ts';

interface Bit { k: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; vr: number; t: number; life: number; s: number; home: boolean; gold: boolean }
interface Pop { x: number; y: number; z: number; text: string; t: number; size: number; color: string }
interface Ring { m: THREE.Mesh; t: number; r: number }

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const GOLD: [number, number, number] = [3.2, 2.1, 0.45];
const mixC = (a: THREE.Color, b: THREE.ColorRepresentation, k: number) => a.lerp(new THREE.Color(b), k);

export class Stage {
  r: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(32, 1, 1, 200);
  farm = new Farm();
  low = false;
  private hemi = new THREE.HemisphereLight('#ffffff', '#8a7a5a', 1.6);
  private sun = new THREE.DirectionalLight('#ffffff', 2.4);
  private bg = new THREE.Color('#a9dcc3');
  private crops = new Map<number, Many>();
  private sprouts: Many | null = null;
  private punch = new Float32Array(0);
  private fruit: Many[] = []; private fruitKey: string[] = [];
  private leaf: Many[] = [];
  private bits: Bit[] = []; private leaves: Bit[] = [];
  private pops: Pop[] = [];
  private rings: Ring[] = [];
  private bolts: { l: THREE.Mesh[]; t: number }[] = [];
  private blade = new THREE.Group(); private blade2 = new THREE.Group(); private guide: THREE.Mesh; private look = -1;
  private boss: THREE.Group | null = null; private bossT = 0; private bossPunch = 0; private bossGone = 0; private chest: THREE.Group | null = null; private chestT = 0;
  private pets: THREE.Group[] = []; private tornados: THREE.Group[] = []; private tractor: THREE.Group | null = null;
  private rain: THREE.LineSegments; private rainOn = 0;
  private shake = 0; private t = 0; private camPos = new THREE.Vector3(); private camAt = new THREE.Vector3(); private camReady = false;
  private ray = new THREE.Raycaster(); private plane = new THREE.Plane(UP, -0.5); private bladeV = new THREE.Vector2();
  private ctx: CanvasRenderingContext2D; private over: HTMLCanvasElement;
  private night = 0; private key = '';
  private homeAt = new THREE.Vector2(-0.86, 0.86);
  private white = new THREE.MeshBasicMaterial({ color: '#fffbe0' });

  constructor(canvas: HTMLCanvasElement, over: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.over = over; this.ctx = over.getContext('2d')!;
    this.scene.background = this.bg;
    this.scene.fog = new THREE.Fog('#a9dcc3', 46, 95);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.farm.root, this.blade, this.blade2);
    this.guide = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }));
    this.scene.add(this.guide);
    const n = 260, p = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 34, y = Math.random() * 14, z = (Math.random() - 0.5) * 24; p.set([x, y, z, x - 0.12, y + 0.8, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#dff2ff', transparent: true, opacity: 0.6 })); this.rain.visible = false; this.rain.frustumCulled = false;
    this.scene.add(this.rain);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, this.low ? 1 : 1.75);
    this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    const o = Math.min(devicePixelRatio, 2); this.over.width = w * o; this.over.height = h * o; this.ctx.setTransform(o, 0, 0, o, 0, 0);
    this.camReady = false;
  }
  setLow(v: boolean) { this.low = v; const s = v ? 1024 : 2048; this.sun.shadow.mapSize.set(s, s); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.resize(); }

  /** 飛んだ作物が集まる場所(画面の座標 px) */
  setHome(x: number, y: number) { this.homeAt.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2); }

  /** カーソルの位置 → 畑の座標 */
  pick(px: number, py: number): [number, number] {
    this.ray.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), this.cam);
    return this.ray.ray.intersectPlane(this.plane, V) ? [V.x, V.z] : [0, 0];
  }

  /** 新しい1日のはじまり */
  start(run: Run) {
    const key = run.s.field + ':' + run.st.size;
    if (key !== this.key) { this.farm.build(run.s.field, run.st.size); this.key = key; }
    for (const m of this.crops.values()) m.dispose(); this.crops.clear(); this.sprouts?.dispose();
    for (const m of this.fruit) m.dispose(); for (const m of this.leaf) m.dispose();
    this.fruit = []; this.leaf = []; this.fruitKey = [];
    for (const [c] of run.field.crops) {
      this.crops.set(c, new Many(CROPS[c].model, run.n, { shadow: true, sway: true, color: true }).addTo(this.scene));
      this.fruitKey.push(CROPS[c].id); this.fruit.push(new Many(CROPS[c].fruit, 170, { color: true }).addTo(this.scene)); this.leaf.push(new Many(CROPS[c].leaf, 200).addTo(this.scene));
    }
    this.sprouts = new Many('sprout', run.n, { sway: true }).addTo(this.scene);
    this.punch = new Float32Array(run.n);
    this.bits = []; this.leaves = []; this.pops = [];
    this.clearBoss(); this.bossGone = 0;
    if (this.look !== run.st.bladeLook) this.makeBlade(run.st.bladeLook);
    for (const p of [...this.pets, ...this.tornados]) p.removeFromParent();
    this.pets = run.pets.map((p) => { const o = make(p.dog ? 'dog' : 'cat', p.dog ? 0.95 : 0.8); this.scene.add(o); return o; });
    this.tornados = []; this.tractor?.removeFromParent(); this.tractor = null;
  }

  private makeBlade(look: number) {
    this.look = look;
    for (const g of [this.blade, this.blade2]) {
      g.clear();
      const spin = new THREE.Group(); spin.name = 'spin'; g.add(spin);
      if (look === 0) for (let i = 0; i < 3; i++) { const a = new THREE.Group(), s = make('sickle', 0.95); s.position.set(0.5, 0, 0); s.rotation.y = 0.5; a.rotation.y = i * 2.094; a.add(s); spin.add(a); }
      else {
        const s = make('saw', 2.05); s.rotation.x = -Math.PI / 2; spin.add(s);
        if (look === 2) s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const n = (m.material as THREE.MeshPhongMaterial).clone(); n.color.lerp(new THREE.Color('#ffb900'), 0.8); n.emissive.set('#5a3600'); n.specular.set('#fff0b0'); m.material = n; } });
      }
    }
  }

  private clearBoss() { this.boss?.removeFromParent(); this.boss = null; this.chest?.removeFromParent(); this.chest = null; }

  private addPop(x: number, y: number, z: number, text: string, size: number, color: string) { if (this.pops.length < 70) this.pops.push({ x, y, z, text, t: 0, size, color }); }

  private toss(run: Run, crop: number, x: number, z: number, gold: boolean, n: number, burst = 1) {
    const k = run.field.crops.findIndex((c) => c[0] === crop); if (k < 0) return;
    const f = (): Bit => { const a = Math.random() * 6.283, v = (0.6 + Math.random() * 1.7) * burst; return { k, x, y: 0.6, z, vx: Math.cos(a) * v, vy: (5 + Math.random() * 3.2) * (0.7 + burst * 0.3), vz: Math.sin(a) * v, rx: Math.random() * 6, ry: Math.random() * 6, vr: (Math.random() - 0.5) * 16, t: 0, life: 0.95 + Math.random() * 0.3, s: 1, home: true, gold }; };
    if (this.bits.filter((b) => b.k === k).length < 160) this.bits.push(f());
    for (let i = 0; i < n && this.leaves.length < 420; i++) { const l = f(); l.home = false; l.vx *= 1.7; l.vz *= 1.7; l.vy *= 0.55; l.life = 0.7 + Math.random() * 0.5; l.s = 0.5 + Math.random() * 0.5; this.leaves.push(l); }
  }

  private ring(x: number, z: number, r: number, color: string) {
    if (this.rings.length > 16) return;
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.set(x, 0.5, z); this.scene.add(m); this.rings.push({ m, t: 0, r });
  }

  private lightning(pts: [number, number][]) {
    if (this.bolts.length > 6) return;
    const l: THREE.Mesh[] = [], seg = (a: THREE.Vector3, b: THREE.Vector3, w: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, w, a.distanceTo(b)), this.white); m.position.copy(a).lerp(b, 0.5); m.lookAt(b); this.scene.add(m); l.push(m);
    };
    let p = new THREE.Vector3(pts[0][0] + 1.2, 9, pts[0][1] - 1); const g = new THREE.Vector3(pts[0][0], 0.4, pts[0][1]);
    for (let i = 1; i <= 5; i++) { const q = new THREE.Vector3().lerpVectors(p, g, i === 5 ? 1 : 0.32); if (i < 5) q.x += (Math.random() - 0.5) * 1.1; seg(p, q, 0.1); p = q; }
    for (let i = 1; i < pts.length; i++) seg(new THREE.Vector3(pts[i - 1][0], 0.7, pts[i - 1][1]), new THREE.Vector3(pts[i][0], 0.7, pts[i][1]), 0.07);
    this.bolts.push({ l, t: 0 });
  }

  events(run: Run, ev: Ev[], fmt: (n: number) => string) {
    const many = ev.length > 40;
    for (const e of ev) {
      if (e.t === 'hit') this.punch[e.i] = e.crit ? 1.6 : 1;
      else if (e.t === 'cut') {
        this.toss(run, e.crop, e.x, e.z, e.gold, many ? 1 : e.gold ? 5 : 3);
        if (e.gold || !many && Math.random() < 0.7) this.addPop(e.x, 1.1, e.z, '+' + fmt(e.coin), e.gold ? 30 : 17, e.gold ? '#ffe04a' : '#ffffff');
        if (e.gold) this.ring(e.x, e.z, 1.1, '#ffe04a');
      } else if (e.t === 'burst') { this.ring(e.x, e.z, e.r, '#fff3c4'); this.shake = Math.min(0.16, this.shake + 0.035); }
      else if (e.t === 'bolt') { this.lightning(e.pts); this.shake = Math.min(0.2, this.shake + 0.05); }
      else if (e.t === 'rain') this.rainOn = 1.6;
      else if (e.t === 'seed') this.addPop(e.x, 2, e.z, '金の種 +1', 26, '#ffb52e');
      else if (e.t === 'bossIn') {
        const b = run.boss!; this.clearBoss(); this.boss = make(b.model, b.scale); this.bossT = 0;
        if (b.model === 'p_carrot') this.boss.rotation.set(0.12, 0, 0.1);
        if (run.s.field === 4) this.boss.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const n = (m.material as THREE.MeshLambertMaterial).clone(); n.color.setRGB(2.1, 1.7, 0.7); n.emissive.set('#5a3200'); m.material = n; } });
        this.scene.add(this.boss);
      } else if (e.t === 'bossHit') { this.bossPunch = 1; if (Math.random() < 0.5 || e.crit) this.addPop((Math.random() - 0.5) * 2, 2.6 + Math.random(), (Math.random() - 0.5), fmt(e.dmg), e.crit ? 28 : 20, e.crit ? '#ff8a3c' : '#ffffff'); }
      else if (e.t === 'bossDown') {
        this.shake = 0.6; this.bossGone = 0.001; for (let i = 0; i < 4; i++) this.ring(0, 0, 3 + i * 1.6, '#ffe58a');
        for (let i = 0; i < 90; i++) this.toss(run, run.field.crops[i % run.field.crops.length][0], (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, i % 5 === 0, 2, 2.6);
        this.addPop(0, 3.4, 0, '+' + fmt(e.coin), 44, '#ffe04a');
        this.chest = make('chest', 1.25); this.chest.position.set(0, 6, 0); this.scene.add(this.chest); this.chestT = 0;
      }
    }
  }

  /** mood: 0 = 昼、1 = 夜(買い物の画面) */
  frame(dt: number, run: Run | null, playing: boolean, mood: number) {
    this.t += dt; sway.uTime.value = this.t;
    this.night += (mood - this.night) * Math.min(1, dt * 3);
    const day = run ? Math.min(1, run.time / run.st.day) : 0.35, f = FIELDS[run?.s.field ?? 0], dusk = Math.max(0, (day - 0.62) / 0.38), dawn = Math.max(0, 1 - day / 0.18);
    this.bg.set(f.sky[0]); mixC(this.bg, f.sky[1], dusk * 0.95); mixC(this.bg, '#ffe2b8', dawn * 0.45); mixC(this.bg, '#1d2c4d', this.night * 0.92);
    (this.scene.fog as THREE.Fog).color.copy(this.bg);
    this.sun.color.set('#fff4dc'); mixC(this.sun.color, '#ff9a55', dusk); mixC(this.sun.color, '#ffd39a', dawn * 0.7); mixC(this.sun.color, '#8fb0ff', this.night);
    this.sun.intensity = (2.7 - dusk * 0.5) * (1 - this.night * 0.62); this.hemi.intensity = 1.75 - dusk * 0.35 - this.night * 0.75;
    this.hemi.color.set('#ffffff'); mixC(this.hemi.color, '#7e9bff', this.night * 0.8); mixC(this.hemi.color, '#ffc9a0', dusk * 0.5 * (1 - this.night));
    const ang = -1.0 + day * 2.0; this.sun.position.set(Math.sin(ang) * 17, 9 + Math.cos(ang) * 11, 7);
    const ext = Math.max(this.farm.halfW + 5, this.farm.halfD + 7), sc = this.sun.shadow.camera;
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 60; sc.updateProjectionMatrix(); }

    this.camera(dt);
    this.farm.update(dt, 1 + (this.rainOn > 0 ? 2 : 0));
    if (run) this.plants(run, dt);
    this.tools(run, playing, dt);
    this.fly(dt);
    this.r.render(this.scene, this.cam);
    this.drawPops(dt);
  }

  private camera(dt: number) {
    // 畑がちょうど収まる距離。横に長い画面では奥行き、縦に長い画面では横幅で決まる
    const hw = this.farm.halfW + 1.6, hd = this.farm.halfD + 1.5, tan = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)), pitch = 0.87;
    const dist = Math.max(hw / (tan * this.cam.aspect) + hd * Math.cos(pitch) * 0.7, (hd * Math.sin(pitch) + 2.1) / tan) * 1.03;
    const at = V.set(0, 0, -1.25), pos = S.set(0, Math.sin(pitch) * dist, at.z + Math.cos(pitch) * dist);
    const k = this.camReady ? Math.min(1, dt * 2.2) : 1; this.camReady = true;
    this.camPos.lerp(pos, k); this.camAt.lerp(at, k);
    this.shake = Math.max(0, this.shake - dt * 0.9);
    this.cam.position.copy(this.camPos).add(V.set((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, 0));
    this.cam.lookAt(this.camAt);
    const fog = this.scene.fog as THREE.Fog; fog.near = dist + 14; fog.far = dist + 60;
  }

  private plants(run: Run, dt: number) {
    for (const m of this.crops.values()) m.begin(); this.sprouts!.begin();
    for (let i = 0; i < run.n; i++) {
      const g = run.grow[i]; if (g < 0) continue;
      const c = CROPS[run.crop[i]]; this.punch[i] = Math.max(0, this.punch[i] - dt * 7);
      Q.setFromAxisAngle(UP, run.rot[i]);
      if (g < 0.55) { const s = 0.55 + g * 1.7; this.sprouts!.push(M.compose(V.set(run.x[i], 0.08, run.z[i]), Q, S.set(s, s, s))); continue; }
      let s = g < 1 ? 0.35 + ((g - 0.55) / 0.45) * 0.5 : 1; s *= c.scale * (run.gold[i] ? 1.18 : 1);
      const p = this.punch[i], sx = s * (1 + p * 0.22), sy = s * (1 - p * 0.24);
      M.compose(V.set(run.x[i], 0.08 - c.sink * s, run.z[i]), Q, S.set(sx, sy, sx));
      if (run.gold[i]) { const k = 1 + 0.2 * Math.sin(this.t * 6 + i); this.crops.get(run.crop[i])!.push(M, GOLD[0] * k, GOLD[1] * k, GOLD[2]); }
      else { const v = 1.12 + p * 0.9; this.crops.get(run.crop[i])!.push(M, v, v, v); }
    }
    for (const m of this.crops.values()) m.end(); this.sprouts!.end();
  }

  private tools(run: Run | null, playing: boolean, dt: number) {
    const on = !!run && playing && run.active;
    this.blade.visible = this.guide.visible = on; this.blade2.visible = on && !!run?.st.twin;
    const u = sway.uBlade.value; u.y += ((on ? 1 : 0) - u.y) * Math.min(1, dt * 10);
    if (run && on) {
      const r = run.st.radius, vx = (run.bx - this.blade.position.x) / Math.max(dt, 0.001), vz = (run.bz - this.blade.position.z) / Math.max(dt, 0.001);
      this.bladeV.x += (vx - this.bladeV.x) * 0.2; this.bladeV.y += (vz - this.bladeV.y) * 0.2;
      this.blade.position.set(run.bx, 0.62, run.bz); this.blade.scale.setScalar(r);
      this.blade.rotation.set(THREE.MathUtils.clamp(this.bladeV.y * 0.018, -0.3, 0.3), 0, THREE.MathUtils.clamp(-this.bladeV.x * 0.018, -0.3, 0.3));
      const sp = dt * (10 + run.st.rate * 1.6); this.blade.children[0].rotation.y -= sp; this.blade2.children[0].rotation.y -= sp;
      const R = r * 1.75; this.blade2.position.set(run.bx + Math.cos(run.orbit) * R, 0.62, run.bz + Math.sin(run.orbit) * R); this.blade2.scale.setScalar(r * 0.75);
      this.guide.position.set(run.bx, 0.2, run.bz); this.guide.scale.setScalar(r + 0.12);
      u.x = run.bx; u.z = run.bz; u.w = r;
    }
    // なかま
    run?.pets.forEach((p, i) => {
      const o = this.pets[i]; if (!o) return;
      const hop = p.run && playing ? Math.abs(Math.sin(this.t * (p.dog ? 15 : 11) + i)) : 0;
      o.position.set(p.x, 0.12 + hop * 0.32, p.z); let d = p.dir - o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); o.rotation.y += d * Math.min(1, dt * 10); o.rotation.x = hop * -0.14;
    });
    if (run) {
      while (this.tornados.length < run.tornados.length) { const o = make('tornado', 1, false); o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.material = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#6f8a94', transparent: true, opacity: 0.8, side: THREE.DoubleSide }); } }); this.scene.add(o); this.tornados.push(o); }
      run.tornados.forEach((w, i) => { const o = this.tornados[i]; o.position.set(w.x, 0, w.z); o.scale.set(2, 1.1, 3); o.rotation.y -= dt * 11; o.visible = playing; });
      if (run.tractor && !this.tractor) { this.tractor = make('tractor', 1.25); this.scene.add(this.tractor); }
      if (this.tractor) { if (!run.tractor || !playing) { this.tractor.removeFromParent(); this.tractor = null; } else { const t = run.tractor; this.tractor.position.set(t.x, 0.1 + Math.abs(Math.sin(this.t * 22)) * 0.06, t.z); this.tractor.rotation.y = (t.dir > 0 ? Math.PI / 2 : -Math.PI / 2) - Math.PI / 4; } }
    }
    // ぬし
    if (this.boss && run?.boss) {
      this.bossT += dt; this.bossPunch = Math.max(0, this.bossPunch - dt * 6);
      const b = run.boss, a = Math.min(1, this.bossT / 0.9), pop = a < 1 ? 1 - (1 - a) ** 3 * Math.cos(a * 9) : 1, p = this.bossPunch;
      if (this.bossGone) { this.bossGone += dt; const k = Math.max(0, 1 - this.bossGone * 3.2); this.boss.scale.setScalar(b.scale * (k > 0.6 ? 1.15 : k)); if (!k) { this.boss.removeFromParent(); this.boss = null; } }
      else { this.boss.scale.set(b.scale * pop * (1 + p * 0.05), b.scale * pop * (1 - p * 0.06), b.scale * pop * (1 + p * 0.05)); }
      if (this.boss) { const flip = b.model.startsWith('p_') ? 0.225 * b.scale * (b.model === 'p_carrot' ? 1.2 : 1) : 0; this.boss.position.set((Math.random() - 0.5) * p * 0.12, flip - b.sink * pop, (Math.random() - 0.5) * p * 0.12); }
    }
    if (this.chest) { this.chestT += dt; const y = 6 - 14 * this.chestT ** 2; this.chest.position.y = Math.max(0.1, y > 0.1 ? y : 0.1 + Math.abs(Math.sin((this.chestT - 0.65) * 8)) * Math.max(0, 0.8 - this.chestT)); this.chest.rotation.y = Math.min(this.chestT * 3, 6.283); }
    // 雨・かみなり・輪
    this.rainOn = Math.max(0, this.rainOn - dt); this.rain.visible = this.rainOn > 0; if (this.rain.visible) this.rain.position.set(((this.t * 3) % 1) * -0.4, -((this.t * 16) % 3), 0);
    for (let i = this.bolts.length; i--;) { const b = this.bolts[i]; b.t += dt; if (b.t > 0.16) { for (const m of b.l) { m.removeFromParent(); m.geometry.dispose(); } this.bolts.splice(i, 1); } }
    for (let i = this.rings.length; i--;) { const g = this.rings[i]; g.t += dt / 0.38; if (g.t >= 1) { g.m.removeFromParent(); g.m.geometry.dispose(); (g.m.material as THREE.Material).dispose(); this.rings.splice(i, 1); continue; } g.m.scale.setScalar(g.r * (1 - (1 - g.t) ** 3)); (g.m.material as THREE.MeshBasicMaterial).opacity = (1 - g.t) * 0.9; }
  }

  private fly(dt: number) {
    const home = V.set(this.homeAt.x, this.homeAt.y, 0.5).unproject(this.cam).sub(this.cam.position).normalize().multiplyScalar(this.camPos.length() * 0.62).add(this.cam.position).clone();
    for (const m of this.fruit) m.begin(); for (const m of this.leaf) m.begin();
    const step = (list: Bit[], to: Many[]) => {
      for (let i = list.length; i--;) {
        const b = list[i]; b.t += dt; if (b.t >= b.life) { list[i] = list[list.length - 1]; list.pop(); continue; }
        b.vy -= (b.home ? 15 : 9) * dt; if (!b.home) { b.vx *= 0.97; b.vz *= 0.97; if (b.vy < -1.6) b.vy = -1.6; }
        b.x += b.vx * dt; b.y = Math.max(0.15, b.y + b.vy * dt); b.z += b.vz * dt; b.rx += b.vr * dt; b.ry += b.vr * 0.7 * dt;
        const k = b.t / b.life; let x = b.x, y = b.y, z = b.z, s = b.s;
        if (b.home) { const h = Math.max(0, (k - 0.45) / 0.55) ** 2.2; x += (home.x - x) * h; y += (home.y - y) * h; z += (home.z - z) * h; s = (b.gold ? 1.5 : 1.1) * (1 - h * 0.75); } else s *= Math.min(1, (1 - k) * 3);
        Q.setFromEuler(E.set(b.rx, b.ry, 0)); M.compose(S.set(x, y, z), Q, new THREE.Vector3(s, s, s));
        if (b.gold) to[b.k].push(M, ...GOLD); else to[b.k].push(M, 1.2, 1.2, 1.2);
      }
    };
    step(this.bits, this.fruit); step(this.leaves, this.leaf);
    for (const m of this.fruit) m.end(); for (const m of this.leaf) m.end();
  }

  private drawPops(dt: number) {
    const c = this.ctx, w = innerWidth, h = innerHeight; c.clearRect(0, 0, w, h);
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (let i = this.pops.length; i--;) {
      const p = this.pops[i]; p.t += dt / 0.8; if (p.t >= 1) { this.pops.splice(i, 1); continue; }
      V.set(p.x, p.y + p.t * 1.1, p.z).project(this.cam);
      const s = p.size * (p.t < 0.12 ? 0.5 + p.t * 5.5 : 1.16 - Math.min(0.16, (p.t - 0.12) * 0.6)), x = (V.x + 1) / 2 * w, y = (1 - V.y) / 2 * h;
      c.globalAlpha = Math.min(1, (1 - p.t) * 2.5); c.font = `${s}px Mochiy, sans-serif`; c.lineWidth = s * 0.26; c.strokeStyle = 'rgba(58,32,18,.85)'; c.strokeText(p.text, x, y); c.fillStyle = p.color; c.fillText(p.text, x, y);
    }
    c.globalAlpha = 1;
  }
}
