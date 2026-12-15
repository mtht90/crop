// 窓の外の景色(空・雲・星・月・街・雨・雪)を 1 枚のシェーダーで描く
import * as THREE from 'three';

const vert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uSunH;    // 太陽の高さ -1..1
uniform float uSunX;    // 太陽の横位置 0..1
uniform float uDay;     // 昼らしさ 0..1
uniform float uDusk;    // 朝焼け・夕焼け 0..1
uniform float uCloud;   // 雲の量 0..1
uniform float uRain;    // 雨 0..1
uniform float uSnow;    // 雪 0..1
uniform float uAspect;
uniform vec3 uTop;
uniform vec3 uBot;
uniform float uMoon;    // 月の満ち欠け 0=新月 0.5=満月
uniform float uFog;     // 霧 0..1
uniform float uFlash;   // 稲光 0..1

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = vUv;
  float night = 1.0 - uDay;
  vec3 col = mix(uBot, uTop, smoothstep(0.1, 1.0, uv.y));

  // 太陽(昼)と月(夜)
  vec2 sp = vec2(uSunX, 0.2 + uSunH * 0.6);
  vec2 d = (uv - sp) * vec2(uAspect, 1.0);
  float sd = length(d);
  vec3 sunCol = mix(vec3(1.0, 0.55, 0.3), vec3(1.0, 0.96, 0.85), smoothstep(0.0, 0.5, uSunH));
  col += sunCol * (smoothstep(0.06, 0.05, sd) * 1.2 + exp(-sd * 6.0) * 0.45) * smoothstep(-0.15, 0.05, uSunH) * (1.0 - uCloud * 0.7);
  vec2 mp = vec2(1.0 - uSunX, 0.2 - uSunH * 0.6);
  vec2 md = (uv - mp) * vec2(uAspect, 1.0);
  float mk = uMoon * 2.0 - 1.0;
  vec2 mo = vec2(sign(mk + 1e-4) * (1.0 - abs(mk)) * 0.095, 0.0);
  float moon = smoothstep(0.045, 0.04, length(md)) * (1.0 - smoothstep(0.045, 0.04, length(md - mo)) * 0.93);
  col += vec3(1.0, 0.95, 0.8) * (moon * 1.1 + exp(-length(md) * 9.0) * 0.18) * smoothstep(0.0, -0.2, uSunH) * (1.0 - uCloud * 0.8);

  // 星(またたく)
  vec2 sg = uv * vec2(90.0 * uAspect / 1.6, 60.0);
  vec2 cell = floor(sg);
  float h = hash(cell);
  if (h > 0.93) {
    vec2 c = fract(sg) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6;
    float tw = 0.55 + 0.45 * sin(uTime * (1.5 + h * 4.0) + h * 40.0);
    col += vec3(0.9, 0.95, 1.0) * smoothstep(0.12, 0.0, length(c)) * tw * night * (1.0 - uCloud) * smoothstep(0.3, 0.6, uv.y);
  }
  // 流れ星(夜にときどき)
  float slot = floor(uTime / 9.0);
  float sh = hash(vec2(slot, 1.7));
  float st = fract(uTime / 9.0) * 9.0;
  if (sh > 0.45 && st < 0.9) {
    vec2 A = vec2(0.25 + hash(vec2(slot, 5.0)) * 0.6, 0.95) * vec2(uAspect, 1.0);
    vec2 D = normalize(vec2(-0.8, -0.45));
    vec2 H = A + D * st * 0.7;
    vec2 q = uv * vec2(uAspect, 1.0) - H;
    float along = dot(q, -D);
    float across = length(q + D * along);
    float tail = smoothstep(0.004, 0.0, across) * smoothstep(0.3, 0.0, along) * step(0.0, along);
    col += vec3(1.0, 0.95, 0.85) * tail * night * (1.0 - uCloud) * (1.0 - st / 0.9) * 1.4;
  }

  // 雲(流れていく)
  float t = uTime;
  vec2 cp = uv * vec2(2.2 * uAspect, 4.0) + vec2(t * 0.012, 0.0);
  float n = fbm(cp) * 0.65 + fbm(cp * 2.1 + vec2(t * 0.02, 3.0)) * 0.35;
  float cover = mix(0.62, 0.32, uCloud);
  float cl = smoothstep(cover, cover + 0.22, n) * smoothstep(0.15, 0.45, uv.y);
  vec3 cloudCol = mix(vec3(0.22, 0.25, 0.4), vec3(1.0), uDay);
  cloudCol = mix(cloudCol, vec3(1.0, 0.65, 0.6), uDusk * 0.8);
  cloudCol = mix(cloudCol, vec3(0.6, 0.63, 0.7) * (0.35 + uDay * 0.65), max(uRain, uCloud * 0.5));
  // 雲のふちは光が透ける
  float rim = smoothstep(cover, cover + 0.06, n) - smoothstep(cover + 0.06, cover + 0.2, n);
  col = mix(col, cloudCol + rim * sunCol * 0.15 * uDay, cl * 0.92);

  // 遠くの山
  float hill = 0.2 + 0.05 * sin(uv.x * 5.0 + 1.0) + 0.03 * fbm(vec2(uv.x * 6.0, 0.0));
  vec3 hillCol = mix(vec3(0.07, 0.08, 0.16), mix(vec3(0.45, 0.55, 0.7), vec3(0.6, 0.45, 0.55), uDusk), uDay);
  col = mix(col, hillCol, smoothstep(hill + 0.004, hill, uv.y) * 0.85);

  // 街(ビルと窓の明かり)
  float bw = 0.028;
  float bx = floor(uv.x / bw);
  float bh = 0.1 + hash(vec2(bx, 2.0)) * 0.14 + step(0.86, hash(vec2(bx, 9.0))) * 0.1;
  if (uv.y < bh) {
    vec3 bc = mix(vec3(0.04, 0.05, 0.1), mix(vec3(0.5, 0.56, 0.68), vec3(0.55, 0.42, 0.5), uDusk), uDay * 0.9);
    bc *= 0.85 + 0.15 * hash(vec2(bx, 4.0));
    vec2 wc = vec2(fract(uv.x / bw), uv.y);
    vec2 wg = floor(vec2(wc.x * 4.0, uv.y * 90.0));
    float inside = step(0.2, fract(wc.x * 4.0)) * step(0.35, fract(uv.y * 90.0));
    float on = step(0.55, hash(vec2(bx * 7.0 + wg.x, wg.y)));
    float flick = step(0.02, fract(hash(vec2(bx, wg.y)) + uTime * 0.01));
    vec3 lit = mix(vec3(1.0, 0.82, 0.45), vec3(0.7, 0.85, 1.0), step(0.75, hash(vec2(wg.y, bx))));
    bc = mix(bc, lit, inside * on * flick * (0.15 + night * 0.85) * step(uv.y, bh - 0.008));
    // 屋上の赤いランプ
    float lamp = smoothstep(0.006, 0.0, length((uv - vec2((bx + 0.5) * bw, bh + 0.004)) * vec2(uAspect, 1.0)));
    bc += vec3(1.0, 0.2, 0.2) * lamp * step(0.8, hash(vec2(bx, 11.0))) * (0.5 + 0.5 * sin(uTime * 3.0 + bx)) * night;
    col = mix(col, bc, 0.97);
  }

  // 雨のすじ
  if (uRain > 0.01) {
    vec2 rp = uv * vec2(140.0 * uAspect / 1.6, 3.0);
    float rc = floor(rp.x);
    float rh = hash(vec2(rc, 0.3));
    float y = fract(rp.y + uTime * (2.5 + rh * 1.5) + rh * 10.0);
    float streak = smoothstep(0.0, 0.03, y) * smoothstep(0.18, 0.03, y) * step(0.55, rh) * smoothstep(0.5, 0.35, abs(fract(rp.x) - 0.5));
    col = mix(col, vec3(0.75, 0.8, 0.9), streak * 0.35 * uRain);
    col *= 1.0 - uRain * 0.25;
  }
  // 雪
  if (uSnow > 0.01) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 p = uv * vec2(18.0 + fi * 10.0, 10.0 + fi * 6.0) * vec2(uAspect / 1.6, 1.0);
      p.y += uTime * (0.4 + fi * 0.25);
      p.x += sin(uTime * 0.7 + p.y * 0.8 + fi) * 0.4;
      vec2 c2 = floor(p);
      vec2 f2 = fract(p) - 0.5 - (vec2(hash(c2), hash(c2 + 1.3)) - 0.5) * 0.7;
      float flake = smoothstep(0.09 - fi * 0.02, 0.0, length(f2)) * step(0.45, hash(c2 + 5.0));
      col = mix(col, vec3(1.0), flake * uSnow * (0.9 - fi * 0.2));
    }
  }
  col = mix(col, mix(uBot, vec3(0.78, 0.8, 0.84) * (0.25 + uDay * 0.75), 0.6), uFog * 0.75);
  col += vec3(0.75, 0.8, 1.0) * uFlash;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function makeSky(w: number, h: number) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTime: { value: 0 },
      uSunH: { value: 0.5 },
      uSunX: { value: 0.5 },
      uDay: { value: 1 },
      uDusk: { value: 0 },
      uCloud: { value: 0.3 },
      uRain: { value: 0 },
      uSnow: { value: 0 },
      uAspect: { value: w / h },
      uTop: { value: new THREE.Color() },
      uBot: { value: new THREE.Color() },
      uMoon: { value: 0.5 },
      uFog: { value: 0 },
      uFlash: { value: 0 },
    },
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  return { mesh, u: mat.uniforms };
}

// 窓ガラスにつく雨つぶ
const glassFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uRain;
uniform float uFog;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  float a = 0.0;
  // 止まっている小さな粒
  vec2 g = vUv * vec2(26.0, 20.0);
  vec2 c = floor(g);
  float h = hash(c);
  vec2 f = fract(g) - 0.5 - (vec2(hash(c + 1.7), hash(c + 3.3)) - 0.5) * 0.7;
  a += smoothstep(0.12, 0.06, length(f * vec2(1.0, 0.8))) * step(0.5, h) * 0.6;
  // 流れ落ちる粒とすじ
  vec2 g2 = vUv * vec2(10.0, 1.0);
  float col2 = floor(g2.x);
  float h2 = hash(vec2(col2, 4.0));
  float x = fract(g2.x) - 0.5 + sin(vUv.y * 30.0 + h2 * 10.0) * 0.04;
  float y = fract(-uTime * (0.08 + h2 * 0.1) + h2 * 7.0);
  float dy = vUv.y - y;
  float drop = smoothstep(0.08, 0.03, length(vec2(x * 1.0, dy * 10.0))) * step(0.4, h2);
  float trail = smoothstep(0.03, 0.0, abs(x)) * step(0.0, dy) * smoothstep(0.25, 0.0, dy) * step(0.4, h2) * 0.5;
  a += drop + trail;
  float fog = uFog * (0.25 + 0.15 * smoothstep(0.6, 0.0, vUv.y));
  gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), min(1.0, a * uRain * 0.55 + fog));
}`;

export function makeGlass(w: number, h: number) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: glassFrag,
    uniforms: { uTime: { value: 0 }, uRain: { value: 0 }, uFog: { value: 0 } },
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  return { mesh, u: mat.uniforms };
}
