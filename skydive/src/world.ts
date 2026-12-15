import * as THREE from 'three';
import type { Stage } from './stages';
import { clamp, fbm, lerp, makeNoise, rng, smooth } from './noise';

export const ZONE_H = 15; // 的のある平らな所の高さ (m)
export const TARGET = new THREE.Vector3(0, ZONE_H, 0);

export interface Ring {
  pos: THREE.Vector3;
  radius: number;
  mesh: THREE.Mesh;
  gold: boolean;
  state: 'wait' | 'pass' | 'miss';
}

export interface Cloud {
  c: THREE.Vector3;
  r: number;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly sun = new THREE.DirectionalLight(0xffffff, 2.2);
  readonly rings: Ring[] = [];
  readonly clouds: Cloud[] = [];
  readonly plane: THREE.Group;
  readonly exit = new THREE.Vector3();
  exitHeading = 0;
  private heightFn: (x: number, z: number) => number;
  private ringMats: { normal: THREE.MeshBasicMaterial; next: THREE.MeshBasicMaterial; gold: THREE.MeshBasicMaterial; pass: THREE.MeshBasicMaterial; miss: THREE.MeshBasicMaterial };
  private beam: THREE.Mesh;
  private seaMat: THREE.MeshStandardMaterial;

  constructor(readonly stage: Stage) {
    const sc = this.scene;
    const sk = stage.sky;
    sc.fog = new THREE.Fog(sk.fog, 600, 7000);
    sc.background = new THREE.Color(sk.bottom);

    // 空
    const skyGeo = new THREE.SphereGeometry(30000, 32, 16);
    const sunDir = new THREE.Vector3(...sk.sunDir).normalize();
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(sk.top) },
        bottom: { value: new THREE.Color(sk.bottom) },
        sunCol: { value: new THREE.Color(sk.sun) },
        sunDir: { value: sunDir },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; }`,
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 sunCol; uniform vec3 sunDir; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y*1.6+0.15, 0.0, 1.0); vec3 c = mix(bottom, top, pow(h, 0.7));
        float s = max(dot(normalize(vDir), sunDir), 0.0); c += sunCol * (pow(s, 600.0)*2.0 + pow(s, 12.0)*0.35);
        gl_FragColor = vec4(c, 1.0); }`,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    sky.name = 'sky';
    sc.add(sky);

    // 光
    sc.add(new THREE.HemisphereLight(sk.top, 0x5a6b3a, 1.1 * sk.light));
    this.sun.color.set(sk.sun);
    this.sun.intensity = 2.4 * sk.light;
    this.sun.position.copy(sunDir).multiplyScalar(100);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sCam = this.sun.shadow.camera;
    sCam.left = sCam.bottom = -30;
    sCam.right = sCam.top = 30;
    sCam.near = 1;
    sCam.far = 250;
    this.sun.shadow.bias = -0.0005;
    sc.add(this.sun, this.sun.target);

    // 地形
    const noise = makeNoise(stage.seed);
    const noise2 = makeNoise(stage.seed * 7 + 3);
    this.heightFn = (x, z) => {
      const d = Math.hypot(x, z);
      const coast = d + fbm(noise2, x / 700, z / 700, 4) * 500;
      const land = smooth(1900, 1100, coast);
      const hills = (fbm(noise, x / 260, z / 260, 4) + 0.6) * 35;
      const m = Math.max(0, fbm(noise, x / 1000 + 40, z / 1000 - 17, 5) * 1.5 + 0.25);
      const mount = stage.mountains * m * m * smooth(300, 1000, d);
      let h = lerp(-45, 12 + hills + mount, land);
      h = lerp(h, ZONE_H, smooth(240, 130, d));
      return h;
    };
    sc.add(this.buildTerrain());

    // 海
    this.seaMat = new THREE.MeshStandardMaterial({ color: stage.sea, roughness: 0.25, metalness: 0.1 });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), this.seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = 0;
    sea.receiveShadow = true;
    sc.add(sea);

    const r = rng(stage.seed * 13 + 5);
    sc.add(this.buildTrees(r));
    sc.add(this.buildTarget());

    // 的の上に立つ光の柱(上空から的の場所が分かる)
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { t: { value: 0 } },
      vertexShader: `varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying float vY; uniform float t; void main(){ float a = (1.0 - clamp(vY/2500.0, 0.0, 1.0)); a = a*a*0.2*(0.8+0.2*sin(t*3.0)); gl_FragColor = vec4(1.0,0.85,0.35, a); }`,
    });
    const beamGeo = new THREE.CylinderGeometry(4, 4, 2500, 16, 1, true);
    beamGeo.translate(0, 1250, 0);
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.position.copy(TARGET);
    sc.add(this.beam);

    // リング
    this.ringMats = {
      normal: new THREE.MeshBasicMaterial({ color: 0xff8a2a, fog: false }),
      next: new THREE.MeshBasicMaterial({ color: 0xfff15c, fog: false }),
      gold: new THREE.MeshBasicMaterial({ color: 0xffd400, fog: false }),
      pass: new THREE.MeshBasicMaterial({ color: 0x5cff8a, fog: false, transparent: true, opacity: 0.35 }),
      miss: new THREE.MeshBasicMaterial({ color: 0x777777, fog: false, transparent: true, opacity: 0.25 }),
    };
    this.buildRings(r);
    this.buildClouds(r);
    this.plane = buildPlane();
    sc.add(this.plane);
  }

  height(x: number, z: number): number {
    return this.heightFn(x, z);
  }

  /** 地面の高さ(海なら0) */
  ground(x: number, z: number): number {
    return Math.max(0, this.heightFn(x, z));
  }

  private buildTerrain(): THREE.Mesh {
    const size = 7000;
    const seg = 300;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const sand = new THREE.Color(0xe8d49a);
    const grass = new THREE.Color(0x6aa84f);
    const grass2 = new THREE.Color(0x3f7f3a);
    const rock = new THREE.Color(0x8a7f74);
    const snow = new THREE.Color(0xf4f7fb);
    const deep = new THREE.Color(0x2b6f8f);
    const zone = new THREE.Color(0x8fcf5a);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = this.heightFn(x, z);
      pos.setY(i, h);
      const d = Math.hypot(x, z);
      if (h < 0) c.copy(deep).lerp(sand, clamp((h + 40) / 40, 0, 1));
      else if (h < 8) c.copy(sand);
      else if (h < 200) c.copy(grass).lerp(grass2, clamp((h - 20) / 180, 0, 1));
      else if (h < 550) c.copy(grass2).lerp(rock, clamp((h - 200) / 200, 0, 1));
      else c.copy(rock).lerp(snow, clamp((h - 550) / 150, 0, 1));
      if (d < 240) c.lerp(zone, smooth(240, 150, d));
      // ほんの少し色をばらつかせる
      const j = ((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1) * 0.06;
      col[i * 3] = c.r * (1 + j);
      col[i * 3 + 1] = c.g * (1 + j);
      col[i * 3 + 2] = c.b * (1 + j);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildTrees(r: () => number): THREE.Group {
    const g = new THREE.Group();
    const leafGeo = new THREE.ConeGeometry(1, 2.2, 6);
    leafGeo.translate(0, 2.2, 0);
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.2, 1.2, 5);
    trunkGeo.translate(0, 0.6, 0);
    const count = 2200;
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: 0x2f6b2f, flatShading: true }), count);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const tint = new THREE.Color();
    let n = 0;
    for (let tries = 0; tries < 30000 && n < count; tries++) {
      const a = r() * Math.PI * 2;
      const d = 170 + Math.sqrt(r()) * 1700;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const h = this.heightFn(x, z);
      if (h < 10 || h > 380) continue;
      const slope = Math.abs(this.heightFn(x + 4, z) - h) + Math.abs(this.heightFn(x, z + 4) - h);
      if (slope > 5) continue;
      const sc = 2.5 + r() * 3.5;
      p.set(x, h - 0.3, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
      s.set(sc, sc * (0.9 + r() * 0.5), sc);
      m.compose(p, q, s);
      leaves.setMatrixAt(n, m);
      trunks.setMatrixAt(n, m);
      tint.setHSL(0.27 + r() * 0.08, 0.45, 0.22 + r() * 0.1);
      leaves.setColorAt(n, tint);
      n++;
    }
    leaves.count = trunks.count = n;
    leaves.castShadow = true;
    g.add(leaves, trunks);
    return g;
  }

  private buildTarget(): THREE.Group {
    const g = new THREE.Group();
    const radii = [32, 25, 18, 11, 5, 1.6];
    const cols = [0xffffff, 0xe8413b, 0xffffff, 0xe8413b, 0xffffff, 0xffd400];
    radii.forEach((rad, i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(rad, 48), new THREE.MeshLambertMaterial({ color: cols[i] }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.05 + i * 0.02;
      m.receiveShadow = true;
      g.add(m);
    });
    // 吹き流し(風の向き)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
    pole.position.set(40, 3, 0);
    g.add(pole);
    const sock = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3, 10, 1, true), new THREE.MeshLambertMaterial({ color: 0xff6a00, side: THREE.DoubleSide }));
    sock.rotation.z = Math.PI / 2;
    sock.position.set(1.5, 0, 0);
    const holder = new THREE.Group();
    holder.position.set(40, 5.6, 0);
    holder.add(sock);
    holder.rotation.y = Math.atan2(-this.stage.wind[1], this.stage.wind[0]);
    g.add(holder);
    g.position.copy(TARGET);
    return g;
  }

  private buildRings(r: () => number) {
    const st = this.stage;
    const n = st.rings;
    const lastAlt = 950;
    const firstAlt = st.exitAlt - 380;
    const step = (firstAlt - lastAlt) / (n - 1);
    const reach = (step / 55) * 15; // 1段で横に動ける距離の目安
    // 最後のリング(的の少し風上)から上に向かってさかのぼって並べる
    const wl = Math.hypot(st.wind[0], st.wind[1]) || 1;
    let ang = Math.atan2(-st.wind[1] / wl, -st.wind[0] / wl) + (r() - 0.5) * 1.2;
    const p = new THREE.Vector3(Math.cos(ang) * 120, lastAlt, Math.sin(ang) * 120);
    const list: THREE.Vector3[] = [];
    let dir = ang + (r() - 0.5);
    for (let i = n - 1; i >= 0; i--) {
      list[i] = p.clone();
      dir += (r() - 0.5) * st.wiggle * 1.8;
      const len = reach * (0.35 + 0.4 * r());
      p.x += Math.cos(dir) * len;
      p.z += Math.sin(dir) * len;
      p.y += step;
    }
    const torus = new THREE.TorusGeometry(1, 0.06, 8, 48);
    torus.rotateX(Math.PI / 2);
    list.forEach((pos, i) => {
      const gold = i > 0 && i % 5 === 4;
      const radius = gold ? st.ringRadius * 0.75 : st.ringRadius;
      const mesh = new THREE.Mesh(torus, gold ? this.ringMats.gold : this.ringMats.normal);
      mesh.position.copy(pos);
      mesh.scale.setScalar(radius);
      this.scene.add(mesh);
      this.rings.push({ pos, radius, mesh, gold, state: 'wait' });
    });
    // 飛び降りる場所: 最初のリングの真上より少し手前
    const first = list[0];
    const second = list[1];
    const h = Math.atan2(second.z - first.z, second.x - first.x);
    this.exitHeading = h;
    this.exit.set(first.x - Math.cos(h) * 25, st.exitAlt, first.z - Math.sin(h) * 25);
  }

  private buildClouds(r: () => number) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: 0x666a70 });
    const total = 520;
    const inst = new THREE.InstancedMesh(geo, mat, total);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    let n = 0;
    const center = this.rings[Math.floor(this.rings.length / 2)].pos;
    while (n < total - 12) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 3500;
      const cx = center.x * 0.5 + Math.cos(a) * d;
      const cz = center.z * 0.5 + Math.sin(a) * d;
      const cy = 1500 + r() * 1100;
      const blobs = 5 + Math.floor(r() * 8);
      const size = 40 + r() * 70;
      this.clouds.push({ c: new THREE.Vector3(cx, cy, cz), r: size * 2.2 });
      for (let b = 0; b < blobs; b++) {
        const rad = size * (0.5 + r() * 0.6);
        m.compose(
          new THREE.Vector3(cx + (r() - 0.5) * size * 3, cy + (r() - 0.3) * size * 0.6, cz + (r() - 0.5) * size * 3),
          q,
          s.set(rad, rad * 0.6, rad),
        );
        inst.setMatrixAt(n++, m);
      }
    }
    inst.count = n;
    this.scene.add(inst);
  }

  /** 雲の中にどれだけ入っているか 0..1 */
  cloudDensity(p: THREE.Vector3): number {
    let best = 0;
    for (const c of this.clouds) {
      const dy = (p.y - c.c.y) * 1.8;
      const d = Math.hypot(p.x - c.c.x, dy, p.z - c.c.z) / c.r;
      if (d < 1) best = Math.max(best, 1 - d);
    }
    return clamp(best * 1.6, 0, 1);
  }

  setNextRing(idx: number) {
    this.rings.forEach((rg, i) => {
      if (rg.state === 'pass') rg.mesh.material = this.ringMats.pass;
      else if (rg.state === 'miss') rg.mesh.material = this.ringMats.miss;
      else rg.mesh.material = rg.gold ? this.ringMats.gold : i === idx ? this.ringMats.next : this.ringMats.normal;
    });
  }

  update(t: number, player: THREE.Vector3, nextRing: number) {
    (this.beam.material as THREE.ShaderMaterial).uniforms.t.value = t;
    const rg = this.rings[nextRing];
    this.rings.forEach((x) => (x.mesh.rotation.y = t * 0.3));
    if (rg) rg.mesh.scale.setScalar(rg.radius * (1 + Math.sin(t * 6) * 0.04));
    // 影を落とすカメラを自分の近くへ
    const sd = this.sun.position.clone().sub(this.sun.target.position).normalize();
    this.sun.target.position.copy(player);
    this.sun.position.copy(player).addScaledVector(sd, 120);
    const sky = this.scene.getObjectByName('sky');
    if (sky) sky.position.copy(player);
  }
}

function buildPlane(): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: 0xf2f2f2, flatShading: true });
  const blue = new THREE.MeshLambertMaterial({ color: 0x2856a8, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x223040 });
  // 機体は +x 向き
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.0, 14, 12), white);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.5, 12), white);
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = 8.2;
  g.add(nose);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.05, 12, 12, 1, true, Math.PI * 0.35, Math.PI * 0.3), blue);
  stripe.rotation.z = Math.PI / 2;
  g.add(stripe);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 19), white);
  wing.position.set(1.5, 1.2, 0);
  g.add(wing);
  const tailW = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 6), white);
  tailW.position.set(-6.4, 0.6, 0);
  g.add(tailW);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3, 0.2), blue);
  fin.position.set(-6.4, 2, 0);
  g.add(fin);
  for (const z of [-4.5, 4.5]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.6, 10), white);
    eng.rotation.z = Math.PI / 2;
    eng.position.set(2.6, 0.8, z);
    g.add(eng);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.2, 0.25), dark);
    prop.position.set(4.0, 0.8, z);
    prop.name = 'prop';
    g.add(prop);
  }
  // ドア(左側、-z)
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), dark);
  door.position.set(-2.5, -0.1, -1.25);
  door.rotation.y = Math.PI;
  g.add(door);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return g;
}
