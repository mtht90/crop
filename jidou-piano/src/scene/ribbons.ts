import * as THREE from 'three';

const MAX = 420;

/** 音の長さぶんの絹のリボン。下の端が触れているあいだ、鍵盤が沈む */
export class Ribbons {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private c: THREE.InstancedBufferAttribute;
  private n = 0;
  private time = { value: 0 };

  constructor(top: number) {
    const plane = new THREE.PlaneGeometry(1, 1, 1, 26);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = plane.index;
    this.geo.setAttribute('position', plane.attributes.position);
    const mk = (k: number) => { const x = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k); x.setUsage(THREE.DynamicDrawUsage); return x; };
    this.a = mk(4); this.b = mk(4); this.c = mk(4);
    this.geo.setAttribute('aPos', this.a);
    this.geo.setAttribute('aSize', this.b);
    this.geo.setAttribute('aColor', this.c);
    const mat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      uniforms: { uTime: this.time, uTop: { value: top } },
      vertexShader: /* glsl */`
        attribute vec4 aPos;   // x, 下端の y, z, 種
        attribute vec4 aSize;  // 幅, 見えている長さ, 本当の長さ, 濃さ
        attribute vec4 aColor; // 色, 鍵盤に吸い込まれた長さ
        uniform float uTime;
        varying vec3 vColor; varying vec2 vP; varying vec4 vS; varying float vSlope; varying float vY;
        void main() {
          float v = position.y + 0.5;
          float d = v * aSize.y;
          float w = aSize.x;
          // 鍵盤に触れるところはまっすぐ、上へいくほどゆれる
          float amp = smoothstep(0.0, 7.0, d) * 0.55;
          float g = d + aColor.w;
          float ph = g * 0.42 - uTime * 2.1 + aPos.w * 6.28;
          float x = position.x * w + sin(g * 0.19 + uTime * 1.3 + aPos.w * 9.0) * amp * 0.35;
          vec3 p = vec3(aPos.x + x, aPos.y + d, aPos.z + sin(ph) * amp);
          vSlope = cos(ph) * amp;
          vColor = aColor.rgb; vP = vec2(position.x * w, d); vS = aSize; vY = p.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uTop;
        varying vec3 vColor; varying vec2 vP; varying vec4 vS; varying float vSlope; varying float vY;
        void main() {
          float hw = vS.x * 0.5;
          float e = hw - abs(vP.x);
          float edge = smoothstep(0.0, 0.05 + fwidth(vP.x), e);
          // 上の端はつばめの尾の形に切る
          float tail = vS.z - (1.0 - abs(vP.x) / hw) * min(0.7, vS.z * 0.4) - vP.y;
          float end = smoothstep(0.0, 0.05 + fwidth(vP.y), tail);
          // 絹のつや
          float sheen = pow(max(0.0, 1.0 - abs(vSlope - 0.18) * 2.6), 3.0);
          vec3 c = vColor * (0.62 + 0.5 * (vSlope + 0.4)) + vec3(1.0, 0.93, 0.85) * sheen * 0.22;
          c *= 0.86 + 0.14 * smoothstep(0.08, 0.16, e);
          c += vec3(0.95, 0.8, 0.5) * 0.16 * (1.0 - smoothstep(0.05, 0.12, abs(e - 0.14)));
          float a = edge * end * 0.9 * vS.w * (1.0 - smoothstep(uTop * 0.72, uTop, vY));
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  begin(time: number) { this.n = 0; this.time.value = time; }
  add(x: number, y: number, z: number, seed: number, width: number, shown: number, length: number, alpha: number, c: THREE.Color, used: number) {
    if (this.n >= MAX || shown <= 0.02) return;
    this.a.setXYZW(this.n, x, y, z, seed);
    this.b.setXYZW(this.n, width, shown, length, alpha);
    this.c.setXYZW(this.n, c.r, c.g, c.b, used);
    this.n++;
  }
  commit() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
}

const POINTS = 900;
/** 鍵盤に触れたところの光と、小さなきらめき */
export class Puffs {
  readonly points: THREE.Points;
  private p = new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3);
  private c = new THREE.BufferAttribute(new Float32Array(POINTS * 4), 4);
  private s = new THREE.BufferAttribute(new Float32Array(POINTS * 2), 2);
  private n = 0;
  readonly scale = { value: 600 };

  constructor() {
    const g = new THREE.BufferGeometry();
    for (const a of [this.p, this.c, this.s]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.p);
    g.setAttribute('aColor', this.c);
    g.setAttribute('aSize', this.s);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: this.scale },
      vertexShader: /* glsl */`
        attribute vec4 aColor; attribute vec2 aSize; uniform float uScale;
        varying vec4 vC; varying float vStar;
        void main() {
          vC = aColor; vStar = aSize.y;
          vec4 m = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * m;
          gl_PointSize = max(1.5, aSize.x * uScale / -m.z);
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vC; varying float vStar;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float soft = smoothstep(1.0, 0.0, length(q)); soft *= soft;
          float star = max(0.0, 1.0 - 9.0 * abs(q.x * q.y) - length(q)); 
          float a = vC.a * mix(soft, min(1.0, star * 1.8), vStar);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vC.rgb, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }
  begin() { this.n = 0; }
  add(x: number, y: number, z: number, size: number, star: number, r: number, g: number, b: number, a: number) {
    if (this.n >= POINTS) return;
    this.p.setXYZ(this.n, x, y, z);
    this.c.setXYZW(this.n, r, g, b, a);
    this.s.setXY(this.n, size, star);
    this.n++;
  }
  commit() {
    this.points.geometry.setDrawRange(0, this.n);
    this.p.needsUpdate = this.c.needsUpdate = this.s.needsUpdate = true;
  }
}
