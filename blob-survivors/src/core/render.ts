import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { settings } from './save';

/** Shared renderer, scene, camera and the pink-haze post chain. */
export const HAZE = 0xffc2d8;
export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has('shot') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; // keeps light colours light instead of deepening them
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.id = 'gl';

/** The neutral tone curve takes a fixed amount off every colour, which turned dark clothes, rocks and shaded sides plain black.
 *  Here it lets go of the dark ones, and the darkest tones are raised a little toward plum. Bright colours stay as they were. */
const SOFT = 'c += vec3( 0.026, 0.022, 0.033 ) * exp( -14.0 * dot( max( c, vec3( 0.0 ) ), vec3( 0.3, 0.59, 0.11 ) ) );';
const chunk = THREE.ShaderChunk as Record<string, string>;
chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace('color -= offset;', 'color -= offset * smoothstep( 0.12, 0.6, max( color.r, max( color.g, color.b ) ) );');
// without post effects each solid material does this itself
chunk.opaque_fragment += `\n#if defined( OPAQUE ) && defined( TONE_MAPPING )\n { vec3 c = gl_FragColor.rgb; ${SOFT} gl_FragColor.rgb = c; }\n#endif\n`;

export const scene = new THREE.Scene();
const skyC = document.createElement('canvas'); skyC.width = 2; skyC.height = 256; const skyT = new THREE.CanvasTexture(skyC); skyT.colorSpace = THREE.SRGBColorSpace; scene.background = skyT;
/** Clear sky: `top` fades to `low` at the horizon. */
export let skyNow: [string, string] = ['', ''];
export function setSky(top: string, low: string) {
  skyNow = [top, low];
  const g = skyC.getContext('2d')!, gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top); gr.addColorStop(0.28, low); gr.addColorStop(1, low); g.fillStyle = gr; g.fillRect(0, 0, 2, 256); skyT.needsUpdate = true;
}
setSky('#8fcdfb', '#e4f4ff');
export const fog = new THREE.FogExp2(HAZE, 0.006);
scene.fog = fog;
export const hemi = new THREE.HemisphereLight(0xfff0f6, 0xc6e6b0, 2.0);
scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xffe6ee, 2.2);
sun.castShadow = true;
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5;
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
scene.add(sun, sun.target);

export const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 160);

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
export const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// a broken pixel (NaN or infinite, from additive stacks) takes the colour beside it, never black
composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: VS,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; bool bad(vec4 c){ return !(c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0 && c.r + c.g + c.b < 60000.0); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      if (bad(c)) { vec2 s = 1.0 / vec2(textureSize(tDiffuse, 0)); vec4 q = vec4(0.0); for (int i = 1; i <= 4; i++) { float r = float(i * i); for (int k = 0; k < 4; k++) { vec2 o = k == 0 ? vec2(r, 0.0) : k == 1 ? vec2(-r, 0.0) : k == 2 ? vec2(0.0, r) : vec2(0.0, -r); vec4 v = texture2D(tDiffuse, vUv + o * s); if (!bad(v)) q += vec4(v.rgb, 1.0); } if (q.a > 0.0) break; } c = q.a > 0.0 ? vec4(q.rgb / q.a, 1.0) : vec4(1.0); }
      gl_FragColor = min(c, vec4(12.0)); }` }));
export const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.45, 0.93);
composer.addPass(bloom);
const out = new OutputPass(); // with post effects it is done once, on the finished picture
out.material.fragmentShader = out.material.fragmentShader.replace(/(gl_FragColor = texture2D\( tDiffuse, vUv \);)/, `$1 { vec3 c = gl_FragColor.rgb; ${SOFT} gl_FragColor.rgb = c; }`);
composer.addPass(out);
export const hazePass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, tint: { value: new THREE.Color(0xff9cc3) }, amt: { value: 0.12 }, dim: { value: 0 }, hurt: { value: 0 }, white: { value: 0 }, sat: { value: 1 }, veil: { value: 0 } },
  vertexShader: VS,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 tint; uniform float amt, dim, hurt, white, sat, veil; varying vec2 vUv;
    void main(){ vec4 c=texture2D(tDiffuse,vUv); float r=length(vUv-vec2(0.5,0.45))*1.35; float edge=smoothstep(0.35,0.95,r); float top=smoothstep(0.45,1.0,vUv.y);
      float k=(amt+edge*0.26+top*0.12)*veil; vec3 screen=1.0-(1.0-c.rgb)*(1.0-tint*0.55); vec3 o=mix(c.rgb,screen,k);
      vec3 cs=clamp(o,0.0,1.0); o=mix(o, cs*cs*(3.0-2.0*cs), (1.0-veil)*0.08);
      o*=mix(vec3(1.0),vec3(0.7,0.72,0.86),dim);
      o=mix(o, vec3(1.0,0.25,0.42), hurt*smoothstep(0.45,1.05,r)*0.65);
      float l=dot(o,vec3(0.299,0.587,0.114)); o=mix(vec3(l),o,sat*0.88);
      o=mix(o, vec3(1.0,0.97,0.99), white);
      gl_FragColor=vec4(o,1.0); }`,
});
composer.addPass(hazePass);

export let usePost = true;
/** Set when the GPU gave up twice in a row: run without shadows and bloom for this visit. */
const ss = { get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); return true; } catch { return false; } } };
export const safeMode = ss.get('gpuSafe') === '1';
let leaving = false;
export const gpuLost = () => renderer.getContext().isContextLost();
/** The browser took the GPU away (memory pressure, long background): start again by itself, lighter the second time. Returns false when it keeps happening. */
export function recoverGpu(): boolean {
  if (leaving) return true;
  const now = Date.now(), last = (ss.get('gpuLost') ?? '').split(',').map(Number).filter((t) => t && now - t < 120000);
  if (last.length >= 2 || !ss.set('gpuLost', [...last, now].join())) return false;
  if (last.length) ss.set('gpuSafe', '1');
  leaving = true;
  const go = () => setTimeout(() => location.reload(), 600); // give the browser a moment to free the old context
  if (document.hidden) document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); }); else go();
  return true;
}
// free GPU memory right away when the page is replaced: Safari keeps it until garbage collection otherwise
window.addEventListener('pagehide', () => { leaving = true; renderer.forceContextLoss(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

export function applyQuality() {
  const q = safeMode ? 0 : settings.quality; // 0 low, 1 mid, 2 high
  const dprCap = q === 2 ? 2 : q === 1 ? 1.5 : 1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
  sun.shadow.mapSize.set(q === 2 ? 2048 : 1024, q === 2 ? 2048 : 1024);
  sun.shadow.map?.dispose(); (sun.shadow as any).map = null;
  renderer.shadowMap.enabled = q > 0;
  usePost = q > 0;
  bloom.enabled = q > 0;
  resize();
}
/** The game lives in a portrait frame: see FIT in index.html. z is how much the menus are enlarged. */
export const frame = { x: 0, w: 1, h: 1, z: 1 };
export function resize() {
  Object.assign(frame, (window as unknown as { FIT: () => typeof frame }).FIT()); const { w, h } = frame;
  renderer.domElement.style.left = `${frame.x}px`;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  camera.aspect = w / h;
  // narrow (portrait) screens: widen vertical FOV so the horizontal view stays playable
  camera.fov = camera.aspect < 0.81 ? 58 : camera.aspect < 1.2 ? 48 : 40;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
// home-screen apps sometimes settle on their real size without telling the page
let seenW = 0, seenH = 0; setInterval(() => { if (seenW === innerWidth && seenH === innerHeight) return; seenW = innerWidth; seenH = innerHeight; if (frame.w > 1) resize(); }, 400);

/** A menu that covers only the lower half: the picture slides up so that the hero stays in view above it. */
let up = 0, upTo = 0;
export const lift = (on: boolean) => { upTo = on ? 0.23 : 0; };
export function render(dt: number) {
  if (up !== upTo) { up += (upTo - up) * (1 - Math.exp(-dt * 14)); if (Math.abs(up - upTo) < 0.002) up = upTo; }
  if (up) camera.setViewOffset(frame.w, frame.h, 0, frame.h * up, frame.w, frame.h); else if (camera.view?.enabled) camera.clearViewOffset();
  if (usePost) composer.render(dt); else renderer.render(scene, camera);
}
