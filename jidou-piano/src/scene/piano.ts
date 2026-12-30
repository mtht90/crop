import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { BLACK_TOP, DIP, HALF, KEYS, KEY_BACK, PIVOT, WHITE_W } from './layout.ts';

const GAP = 0.05;
const BLACK_W = 1.16;
const BLACK_FRONT = -5.1;

/** 白鍵。黒鍵のぶんだけ奥が切り欠かれている */
function whiteGeometry(cutL: number, cutR: number): THREE.BufferGeometry {
  const w = WHITE_W / 2 - GAP;
  const b = 0.09; // 角の丸み
  const l = -w + b;
  const r = w - b;
  const back = PIVOT + 2;
  const s = new THREE.Shape();
  // Shape の y は奥行き(手前が 0)。押し出したあとで寝かせる
  s.moveTo(l, b);
  s.lineTo(r, b);
  if (cutR) { s.lineTo(r, -BLACK_FRONT); s.lineTo(r - cutR, -BLACK_FRONT); s.lineTo(r - cutR, -back); } else s.lineTo(r, -back);
  if (cutL) { s.lineTo(l + cutL, -back); s.lineTo(l + cutL, -BLACK_FRONT); s.lineTo(l, -BLACK_FRONT); } else s.lineTo(l, -back);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.9 - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); // (x, y, z) → (x, z, -y)
  g.translate(0, -1.9 + b, 0);
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.max.y, 0);
  g.translate(0, 0, -PIVOT);
  return g;
}

function blackGeometry(): THREE.BufferGeometry {
  // 上が細く、手前が斜めに落ちる台形
  const z0 = BLACK_FRONT;
  const z1 = PIVOT + 2;
  const g = new RoundedBoxGeometry(BLACK_W, 2.4, z0 - z1, 3, 0.16);
  g.translate(0, BLACK_TOP - 1.2, (z0 + z1) / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const h = Math.max(0, (p.getY(i) + 0.1) / (BLACK_TOP + 0.1));
    p.setX(i, p.getX(i) * (1 - 0.17 * h));
    const front = Math.max(0, 1 - (z0 - p.getZ(i)) / 1.4);
    p.setZ(i, p.getZ(i) - h * 0.75 * (front > 0 ? 1 : 0) * smoothFront(front));
  }
  g.computeVertexNormals();
  g.translate(0, 0, -PIVOT);
  return g;
}
const smoothFront = (x: number) => Math.min(1, x * 1.6);

export class Keyboard {
  readonly group = new THREE.Group();
  readonly press = new Float32Array(88);
  readonly tint: THREE.Color[] = Array.from({ length: 88 }, () => new THREE.Color(0xffffff));
  private slots: { mesh: THREE.InstancedMesh; index: number }[] = [];
  private meshes: THREE.InstancedMesh[] = [];

  constructor() {
    const white = new THREE.MeshPhysicalMaterial({ color: 0xf4efe3, roughness: 0.32, clearcoat: 0.55, clearcoatRoughness: 0.12, envMapIntensity: 0.75 });
    const black = new THREE.MeshPhysicalMaterial({ color: 0x0d0c0d, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.28, envMapIntensity: 1.1 });
    // 切り欠きの形が同じ鍵盤をまとめて描く
    const groups = new Map<string, { geo: () => THREE.BufferGeometry; mat: THREE.Material; keys: number[] }>();
    KEYS.forEach((k, i) => {
      let id = 'black';
      let geo = blackGeometry;
      if (!k.black) {
        // となりの黒鍵が、この白鍵の左右の端からどれだけ食い込んでいるか
        const room = BLACK_W / 2 + 0.09;
        const [prev, next] = [KEYS[i - 1], KEYS[i + 1]];
        const l = prev?.black ? prev.x + room - (k.x - WHITE_W / 2 + GAP) : 0;
        const r = next?.black ? k.x + WHITE_W / 2 - GAP - (next.x - room) : 0;
        id = `${l.toFixed(2)}/${r.toFixed(2)}`;
        geo = () => whiteGeometry(l, r);
      }
      if (!groups.has(id)) groups.set(id, { geo, mat: k.black ? black : white, keys: [] });
      groups.get(id)!.keys.push(i);
    });
    for (const g of groups.values()) {
      const m = new THREE.InstancedMesh(g.geo(), g.mat, g.keys.length);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      g.keys.forEach((k, index) => { this.slots[k] = { mesh: m, index }; m.setColorAt(index, this.tint[k]); });
      this.group.add(m);
      this.meshes.push(m);
    }
    this.update();
  }

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private one = new THREE.Vector3(1, 1, 1);
  private v = new THREE.Vector3();
  private ax = new THREE.Vector3(1, 0, 0);

  update() {
    const full = Math.atan(DIP / -PIVOT);
    this.slots.forEach((s, i) => {
      this.q.setFromAxisAngle(this.ax, full * this.press[i]);
      this.m.compose(this.v.set(KEYS[i].x, 0, PIVOT), this.q, this.one);
      s.mesh.setMatrixAt(s.index, this.m);
      s.mesh.setColorAt(s.index, this.tint[i]);
    });
    for (const m of this.meshes) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  }
}

/** 蓋の鏡のような映り込み。黒い塗りに薄く映る */
const LACQUER = {
  name: 'LacquerMirror',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv; varying vec3 vW; varying vec2 vP;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vW = (modelMatrix * vec4(position, 1.0)).xyz; vP = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color; uniform sampler2D tDiffuse;
    varying vec4 vUv; varying vec3 vW; varying vec2 vP;
    void main() {
      vec3 r = texture2DProj(tDiffuse, vUv).rgb;
      vec3 v = normalize(cameraPosition - vW);
      float f = 0.2 + 0.5 * pow(1.0 - abs(v.z), 3.0);
      // 上へいくほど映り込みを弱める
      vec3 c = color + r * f * mix(1.0, 0.72, vP.y);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function buildBody(quality: { mirror: number }): THREE.Group {
  const g = new THREE.Group();
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x070607, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.1 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const inner = HALF + 0.15;
  const arm = 7.5;
  const full = (inner + arm + 3.2) * 2;

  // 鍵盤の下と手前の横木
  add(new THREE.BoxGeometry(inner * 2, 1, 26), new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.9 }), 0, -3.4, -12.5, false);
  add(new RoundedBoxGeometry(full, 4.4, 3.2, 4, 0.5), lacquer, 0, -3.5, 2.05);
  add(new RoundedBoxGeometry(full, 6, 40, 4, 0.6), lacquer, 0, -8.6, -16);

  // 両端の木口と腕木
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(3.2, 5, 17.6, 4, 0.45), lacquer, s * (inner + 1.7), -0.9, -6.4);
    const side = new THREE.Shape();
    side.moveTo(4, -5); side.lineTo(4, 0.2);
    side.quadraticCurveTo(4, 2.4, 1.2, 3.2);
    side.bezierCurveTo(-4, 4.8, -6, 11.2, -12, 11.6);
    side.lineTo(-40, 11.6); side.lineTo(-40, -5); side.closePath();
    const sg = new THREE.ExtrudeGeometry(side, { depth: arm - 1, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.5, bevelSegments: 4, curveSegments: 28 });
    sg.rotateY(-Math.PI / 2);
    add(sg, lacquer, s * (inner + 3.4 + arm / 2) + arm / 2 - 0.5, 0, 0);
  }

  // 鍵盤の奥の赤いフェルト
  add(new THREE.BoxGeometry(inner * 2, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x9c1424, roughness: 1 }), 0, BLACK_TOP + 0.32, KEY_BACK + 0.1, false);

  // 蓋(鍵盤とリボンが映り込む)
  const h = 9.9;
  const mirror = new Reflector(new THREE.PlaneGeometry(inner * 2, h), {
    color: 0x040304, textureWidth: quality.mirror, textureHeight: Math.round(quality.mirror * 0.5), multisample: 4, clipBias: 0.01, shader: LACQUER,
  });
  mirror.position.set(0, BLACK_TOP + 0.55 + h / 2, KEY_BACK);
  mirror.rotation.x = -0.03;
  g.add(mirror);
  add(new RoundedBoxGeometry(inner * 2, 1.3, 9, 5, 0.6), lacquer, 0, 11.4, KEY_BACK - 4.2);

  // 金文字
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 160;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.font = '600 104px "Times New Roman", "Georgia", serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  (x as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '20px';
  x.fillText('AUTOMATA', 525, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.81), new THREE.MeshStandardMaterial({ color: 0xd2a75c, emissive: 0x5a4016, alphaMap: tex, transparent: true, metalness: 0.6, roughness: 0.4, depthWrite: false }));
  logo.position.set(0, BLACK_TOP + 7.6, KEY_BACK + 0.12);
  g.add(logo);

  // 胴体・金色の鉄骨・弦・大屋根
  const W = full / 2;
  const outline = (inset: number) => {
    const s = new THREE.Shape();
    const a = W - inset;
    const tail = 158 - inset;
    s.moveTo(-a, 20 + inset); s.lineTo(a, 20 + inset); s.lineTo(a, 62);
    s.bezierCurveTo(a, 96, a * 0.36, 92, a * 0.12, 128);
    s.bezierCurveTo(-a * 0.05, tail, -a * 0.55, tail, -a * 0.8, tail - 1);
    s.quadraticCurveTo(-a, tail - 3, -a, tail - 22);
    s.closePath();
    return s;
  };
  const rim = outline(0);
  rim.holes.push(outline(3.4));
  const rimG = new THREE.ExtrudeGeometry(rim, { depth: 22, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 3, curveSegments: 32 });
  rimG.rotateX(-Math.PI / 2);
  add(rimG, lacquer, 0, -10.6, 0);
  const plate = new THREE.ShapeGeometry(outline(3), 32);
  plate.rotateX(-Math.PI / 2);
  add(plate, new THREE.MeshStandardMaterial({ color: 0x8a6430, metalness: 0.8, roughness: 0.5 }), 0, 5.2, 0, false);
  const strings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 120; i++) {
    const u = i / 119;
    const x0 = -W + 8 + u * (W * 2 - 16);
    const len = 118 * (1 - u) ** 1.5 + 14;
    const s = new THREE.BoxGeometry(i < 30 ? 0.22 : 0.09, 0.09, len);
    s.rotateY(0.12 * (1 - u));
    s.translate(x0 + 0.06 * len * (1 - u), 7.2, -26 - len / 2);
    strings.push(s);
  }
  add(mergeGeometries(strings), new THREE.MeshStandardMaterial({ color: 0xe6d9c0, metalness: 0.95, roughness: 0.3 }), 0, 0, 0, false);
  const lidG = new THREE.ExtrudeGeometry(outline(-1), { depth: 1.4, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 3, curveSegments: 32 });
  lidG.rotateX(-Math.PI / 2);
  lidG.translate(W, 0, 0);
  const lid = add(lidG, lacquer, -W, 12.4, -4, false);
  lid.rotation.z = 0.6;
  return g;
}
