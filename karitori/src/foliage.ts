// 葉・草・木に共通の、風で揺れて光を通すマテリアルと、葉の帯の形
import * as THREE from 'three';
import { MAXN, BH, BW, CELL, OI, OJ, SOIL, bz } from './data';

export const U = { time: { value: 0 }, /** 畑の時計。メニューや設置のあいだは止まる */ now: { value: 0 }, field: { value: new THREE.Vector2(4, 8) }, you: { value: new THREE.Vector3() }, /** 掃除機の吸い口(x, z)と、出しているか */ nozzle: { value: new THREE.Vector3() }, /** 葉が自分で光る強さ。夜は弱める */ lit: { value: 1 }, /** 土の質。0 やせた土 〜 1 極上の土 */ soil: { value: 0 }, /** コンベアを置いたます目(その上の草を消す) */ belt: { value: new THREE.DataTexture(new Uint8Array(BW * BH), BW, BH, THREE.RedFormat) }, /** 株のます目ごとの、土のぬれぐあい(R)と堆肥(G) */ dirt: { value: (() => { const t = new THREE.DataTexture(new Uint8Array(MAXN * MAXN * 2), MAXN, MAXN, THREE.RGFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; return t; })() } };

/** base から tip へ伸びる葉。rect は絵の切り出し [根元, 先, 幅0, 幅1]、axis は絵の中で葉が伸びる向き */
export type Strip = { rect: [number, number, number, number]; axis: 'u' | 'v'; len: number; w: number; az: number; y?: number; r?: number; t0: number; t1: number; seg?: number; c0: number[]; c1: number[]; roll?: number };
/** 葉のかたまりから、k 枚に 1 枚だけを残して大きくする。遠くの木に使う */
export function thin(g: THREE.BufferGeometry, k: number) {
  const ix = g.index!.array, n = g.attributes.position.count, up = new Int32Array(n).map((_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < ix.length; t += 3) { const a = top(ix[t]); up[top(ix[t + 1])] = a; up[top(ix[t + 2])] = a; }
  const no = new Map<number, number>(), mid: number[][] = [], P = (g.attributes.position as THREE.BufferAttribute).clone(); for (let i = 0; i < n; i++) { const a = top(i); let q = no.get(a); if (q === undefined) { q = mid.length; no.set(a, q); mid.push([0, 0, 0, 0]); } const m = mid[q]; m[0] += P.getX(i); m[1] += P.getY(i); m[2] += P.getZ(i); m[3]++; }
  const s = Math.sqrt(k) * 0.95; for (let i = 0; i < n; i++) { const m = mid[no.get(top(i))!]; P.setXYZ(i, m[0] / m[3] + (P.getX(i) - m[0] / m[3]) * s, m[1] / m[3] + (P.getY(i) - m[1] / m[3]) * s, m[2] / m[3] + (P.getZ(i) - m[2] / m[3]) * s); }
  const out: number[] = []; for (let t = 0; t < ix.length; t += 3) if ((no.get(top(ix[t]))! * 7) % k < 1) out.push(ix[t], ix[t + 1], ix[t + 2]);
  const r = new THREE.BufferGeometry(); for (const a in g.attributes) r.setAttribute(a, g.attributes[a]); r.setAttribute('position', P); r.setIndex(out); return r;
}
export class Geo {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; w: number[] = []; ix: number[] = []; /** 頂点の種類。0 実や茎 / 1 葉 / 2 穂(品種の色を付けるときに使う) */ k: number[] = []; private kind = 1;
  as(kind: number) { this.kind = kind; return this; }
  strip(s: Strip) {
    const seg = s.seg ?? 4, b = this.p.length / 3, out = new THREE.Vector3(Math.sin(s.az), 0, Math.cos(s.az)), side = new THREE.Vector3(Math.cos(s.az), 0, -Math.sin(s.az));
    if (s.roll) side.applyAxisAngle(out, s.roll);
    const q = out.clone().multiplyScalar(s.r ?? 0); q.y = s.y ?? 0;
    for (let i = 0; i <= seg; i++) {
      const k = i / seg, a = s.t0 + (s.t1 - s.t0) * k, along = s.rect[0] + (s.rect[1] - s.rect[0]) * k;
      const nn = out.clone().multiplyScalar(0.55).add(new THREE.Vector3(0, 1, 0)).normalize();
      for (const e of [-1, 1]) {
        this.p.push(q.x + side.x * s.w * e / 2, q.y + side.y * s.w * e / 2, q.z + side.z * s.w * e / 2); this.n.push(nn.x, nn.y, nn.z);
        const ac = e < 0 ? s.rect[2] : s.rect[3]; this.u.push(...(s.axis === 'u' ? [along, ac] : [ac, along]));
        for (let j = 0; j < 3; j++) this.c.push(s.c0[j] + (s.c1[j] - s.c0[j]) * k);
        this.w.push(Math.max(0, q.y) * 0.5 + k * k * 0.5); this.k.push(this.kind);
      }
      q.addScaledVector(out, Math.sin(a) * s.len / seg); q.y += Math.cos(a) * s.len / seg;
      if (i < seg) { const v = b + i * 2; this.ix.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    }
    return this;
  }
  mesh(g: THREE.BufferGeometry, m: THREE.Matrix4, tint = [1, 1, 1], sway = 0) {
    const b = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.u.push(T ? T.getX(i) : 0, T ? T.getY(i) : 0); this.c.push(...tint); this.w.push(sway); this.k.push(0);
    }
    const I = g.index; for (let i = 0; i < (I ? I.count : P.count); i++) this.ix.push(b + (I ? I.getX(i) : i));
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aW', f(this.w, 1)); g.setIndex(this.ix); g.userData.kind = Uint8Array.from(this.k); return g;
  }
}

type Opt = { wind?: number; crop?: boolean; hideInField?: boolean; glow?: number; cut?: number; /** 鮮度で色が変わる */ tone?: boolean; /** 1つの形に何株もまとめてある(aRoot が、それぞれの根もと) */ mat?: boolean };
const VERT_HEAD = (o: Opt) => `uniform float uTime; uniform vec2 uField; uniform vec3 uYou; uniform vec3 uNozzle; uniform sampler2D uBelt; attribute float aW;${o.mat ? ' attribute vec2 aRoot;' : ''}
${o.crop ? 'uniform float uNow; attribute vec3 aGrow; attribute vec3 aPull; varying float vHot;' : ''}${o.tone ? 'uniform float uTone; attribute float aTone; varying float vSink;' : ''}${o.tone || o.crop ? 'varying vec2 vTone;' : ''}`;
const VERT = (o: Opt) => `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 iw = instanceMatrix[3].xyz;
#else
  vec3 iw = vec3(0.0);
#endif
${o.mat ? 'iw.xz += aRoot;' : ''}
${o.crop ? `{ float g = clamp((uNow - aGrow.x) / aGrow.y, 0.0, 1.0); float s = mix(0.12, 0.7, pow(g, 1.25));
  float pop = clamp((uNow - aGrow.x) / aGrow.y - 1.0, 0.0, 1.0) * aGrow.y; if (g >= 1.0) s = mix(0.7, 1.0, clamp(pop * 5.0, 0.0, 1.0)); s *= 1.0 + 0.14 * sin(min(pop * 7.0, 3.1416)) * step(0.001, pop) * step(pop, 0.45);
  transformed *= s; ${o.mat ? 'if (fract(sin(aRoot.x * 12.9 + aRoot.y * 78.2) * 437.5) > aPull.x) transformed *= 0.0;' : 'transformed.y += aPull.x; transformed.xz *= 1.0 - aPull.x * 0.5;'} float wob = sin(uTime * 38.0) * aPull.y; transformed.x += wob * transformed.y * 0.35; transformed.z += cos(uTime * 31.0) * aPull.y * transformed.y * 0.2; vHot = aPull.z;
  float old = (uNow - aGrow.x - aGrow.y) * aGrow.z, w = g < 1.0 ? 0.0 : -1.0 + ${SOIL.slice(1).map((v) => `clamp((old - ${v.toFixed(1)}) / 4.0 + 1.0, 0.0, 1.0)`).join(' + ')};
  // しなびるほど、葉がたれて、かたむく
  float d = max(w, 0.0) * min(aW, 1.0), h = fract(sin(iw.x * 12.9 + iw.z * 78.2) * 437.5); transformed.y *= 1.0 - 0.21 * d; transformed.xz *= 1.0 + 0.1 * d; transformed.xz += vec2(cos(h * 6.283), sin(h * 6.283)) * transformed.y * 0.17 * d; vTone = vec2(w, h * 6.283); }` : ''}
${o.tone ? 'vTone = vec2(uTone + aTone, fract(sin(iw.x * 3.1 + iw.z * 7.7) * 43.7) * 6.283);\n#ifdef USE_INSTANCING\n vSink = min(0.0, iw.y + 0.3);\n#else\n vSink = 0.0;\n#endif' : ''}
${o.hideInField ? 'if (abs(iw.x) < uField.x + 0.35 && iw.z < -1.75 && iw.z > -uField.y - 0.5) transformed *= 0.0; for (int k = 0; k < 4; k++) { vec2 o = vec2(k < 2 ? -0.22 : 0.22, k % 2 == 0 ? -0.22 : 0.22), c = floor(vec2(iw.x + o.x, iw.z + o.y - (' + bz(0).toFixed(4) + ')) / ' + CELL.toFixed(4) + ' + 0.5) + vec2(' + (OI + 0.5).toFixed(1) + ', ' + (OJ + 0.5).toFixed(1) + '); if (texture2D(uBelt, c / vec2(' + BW.toFixed(1) + ', ' + BH.toFixed(1) + ')).r > 0.5) transformed *= 0.0; }' : ''}
{ float ph = iw.x * 0.35 + iw.z * 0.28; float gust = sin(uTime * 1.3 + ph) * 0.6 + sin(uTime * 2.7 + ph * 2.3 + position.x) * 0.3 + sin(uTime * 0.45 + ph * 0.3) * 0.5;
  transformed.x += gust * aW * ${(o.wind ?? 0.08).toFixed(3)}; transformed.z += gust * aW * ${((o.wind ?? 0.08) * 0.6).toFixed(3)};
  ${o.crop || o.hideInField ? 'vec2 away = iw.xz - uYou.xz; float dy = length(away); transformed.xz += away / max(dy, 0.05) * smoothstep(0.75, 0.1, dy) * aW * 0.45; transformed.y -= smoothstep(0.7, 0.1, dy) * aW * 0.18; vec2 an = iw.xz - uNozzle.xy; float dn = length(an), kn = smoothstep(0.55, 0.12, dn) * uNozzle.z; transformed.xz += an / max(dn, 0.05) * kn * aW * 0.3; transformed.y -= kn * aW * 0.3;' : ''} ${o.hideInField ? 'transformed.y *= 1.0 - 0.82 * smoothstep(0.75, 0.3, dn) * uNozzle.z;' : ''} }${o.mat ? ' transformed.xz += aRoot;' : ''}`;

/** 鮮度の色。しなびると黄ばみ、傷むと茶色くなる */
const TONE = `#include <color_fragment>
{ float y = dot(diffuseColor.rgb, vec3(0.46, 0.46, 0.08)); vec3 c = diffuseColor.rgb;
  c = mix(c, mix(vec3(y), c, 1.06) * 1.1, clamp(-vTone.x, 0.0, 1.0)); c = mix(c, y * vec3(1.35, 1.08, 0.42), 0.55 * clamp(vTone.x, 0.0, 1.0)); c = mix(c, y * vec3(0.92, 0.56, 0.3), 0.85 * clamp(vTone.x - 1.0, 0.0, 1.0)); 
  if (vTone.x > 10.0) { float ny = normalize(vNormal).y, b = smoothstep(-0.15, 0.1, ny) * (1.0 - smoothstep(0.1, 0.75, ny) * 0.55) + smoothstep(-0.5, -1.0, ny) * 0.5; c = mix(vec3(0.33, 0.105, 0.0), vec3(1.0, 0.5, 0.02), clamp(0.15 + b * 0.75 + (y - 0.25) * 0.7, 0.0, 1.0)); } // 金の作物
  diffuseColor.rgb = max(c, 0.0); }`;
export function leafMaterial(map: THREE.Texture, o: Opt = {}) {
  const tone = { value: 0 }, inject = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uNow = U.now; sh.uniforms.uTone = tone;
    sh.uniforms.uTime = U.time; sh.uniforms.uField = U.field; sh.uniforms.uYou = U.you; sh.uniforms.uNozzle = U.nozzle; sh.uniforms.uLit = U.lit; sh.uniforms.uBelt = U.belt;
    sh.vertexShader = VERT_HEAD(o) + '\n' + sh.vertexShader.replace('#include <begin_vertex>', VERT(o));
  };
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: o.cut ?? 0.42, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    inject(sh);
    // 裏表で明るさが変わらないようにし、葉が光を通して見えるぶんを足す
    sh.fragmentShader = 'uniform float uLit;\n' + (o.tone ? 'varying float vSink;\n' : '') + (o.crop ? 'varying float vHot;\n' : '') + (o.crop || o.tone ? 'varying vec2 vTone; uniform float uTime;\n' : '') + (o.crop || o.tone ? sh.fragmentShader.replace('#include <color_fragment>', TONE) : sh.fragmentShader)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * uLit * ${(o.glow ?? 0.22).toFixed(2)};${o.crop ? ' totalEmissiveRadiance += diffuseColor.rgb * vHot;' : ''}${o.crop || o.tone ? ' if (vTone.x > 10.0) totalEmissiveRadiance += (diffuseColor.rgb * 0.12 + vec3(0.9, 0.62, 0.2) * pow(max(0.0, normalize(vNormal).y * 0.8 + normalize(vNormal).z * 0.6), 24.0) * (0.35 + 0.9 * pow(max(0.0, sin(uTime * 3.2 + vTone.y)), 14.0))) * uLit; totalEmissiveRadiance += diffuseColor.rgb * clamp(-vTone.x, 0.0, 1.0) * (0.18 + 0.45 * pow(max(0.0, sin(uTime * 1.5 + vTone.y)), 30.0)) * uLit;' : ''}`);
    if (o.tone) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= exp(vSink * 0.75);\n#include <opaque_fragment>'); // 穴の底へ落ちるほど暗い
  };
  m.customProgramCacheKey = () => 'leaf' + JSON.stringify(o);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (sh) => { inject(sh); if (o.crop) sh.vertexShader = sh.vertexShader.replace('vHot = aPull.z;', '').replace('varying float vHot;', ''); };
  depth.customProgramCacheKey = () => 'leafd' + JSON.stringify(o);
  return { m, depth, tone };
}
