import * as THREE from 'three';
import { installBend } from './bend';
installBend();
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { loadAssets, pending } from './assets';
import { Game } from './game';
import { Sound } from './audio';
import { UI } from './ui';
import { STYLE, store } from './look';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = STYLE.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

// 画面の細かさ: 重ければ自動で下げる
const DPR_MAX = Math.min(window.devicePixelRatio || 1, 2);
let dpr = Math.min(DPR_MAX, 1.75);

const ui = new UI(store('rr_mute') === '1');

async function boot() {
  const assets = await loadAssets((p) => ui.loading(p));
  stage = 'ゲームの準備';
  status('準備中…');
  const sound = new Sound(assets);
  const game = new Game(assets, renderer, sound, ui);
  ui.onMute = (m) => sound.setMuted(m);
  ui.onStart = async () => {
    await sound.unlock();
    sound.play('click', 0.7);
    game.start();
  };

  // ポストエフェクト: ブルーム → トーンマップ → 色調と輪郭線(見た目ごとに替える)
  const G = STYLE.grade, O = STYLE.outline;
  // 輪郭線を出す見た目では深度を読むため MSAA を切る(線がギザギザを隠す)
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: O.amt > 0 ? 0 : 4 });
  if (O.amt > 0) rt.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(game.scene, game.camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), ...STYLE.bloom);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // シーンはフレームの最初の readBuffer に描かれる。両方に深度を持たせ、毎フレーム差しかえる
  if (O.amt > 0) for (const t of [composer.renderTarget1, composer.renderTarget2]) {
    if (!t.depthTexture || (t !== rt && t.depthTexture === rt.depthTexture)) t.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  }
  const depthTex = composer.readBuffer.depthTexture;
  const v3 = (c: number[]) => new THREE.Vector3(c[0], c[1], c[2]);
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: depthTex }, uRes: { value: new THREE.Vector2(1, 1) },
      uNear: { value: game.camera.near }, uFar: { value: game.camera.far },
      uSat: { value: G.sat }, uContrast: { value: G.contrast }, uLift: { value: G.lift },
      uShadow: { value: v3(G.shadow) }, uHi: { value: v3(G.hi) },
      uVig: { value: G.vignette }, uGrain: { value: G.grain }, uTone: { value: G.halftone },
      uLine: { value: O.amt }, uLineCol: { value: v3(O.color) }, uLinePx: { value: O.px },
    },
    defines: { OUTLINE: O.amt > 0 ? 1 : 0 },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear, uFar;
      uniform float uSat, uContrast, uLift, uVig, uGrain, uTone, uLine, uLinePx;
      uniform vec3 uShadow, uHi, uLineCol; varying vec2 vUv;
      float lin(vec2 uv){
        float z = texture2D(tDepth, uv).r * 2.0 - 1.0;
        return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
      }
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(c * uShadow, c * uHi, smoothstep(0.15, 0.8, l));
        c = mix(vec3(l), c, uSat);
        c = (c - 0.5) * uContrast + 0.5;
        c = mix(c, vec3(1.0), uLift * (1.0 - l));
        vec2 px = gl_FragCoord.xy;
        // 影にスクリーントーンの網点
        if (uTone > 0.0) {
          vec2 g = mat2(0.707, -0.707, 0.707, 0.707) * px / 5.0;
          float dotd = length(fract(g) - 0.5);
          float r = (1.0 - smoothstep(0.18, 0.42, l)) * 0.42;
          c *= 1.0 - uTone * 0.28 * (1.0 - smoothstep(r - 0.06, r + 0.06, dotd));
        }
        #if OUTLINE
        {
          vec2 o = uLinePx / uRes;
          float d = lin(vUv);
          float e = max(max(lin(vUv + vec2(o.x, 0.0)), lin(vUv - vec2(o.x, 0.0))), max(lin(vUv + vec2(0.0, o.y)), lin(vUv - vec2(0.0, o.y))));
          float rel = (e - d) / d;
          float k = smoothstep(0.035, 0.1, rel) * (1.0 - smoothstep(35.0, 90.0, d)) * uLine;
          c = mix(c, uLineCol, k);
        }
        #endif
        if (uVig > 0.0) {
          vec2 q = vUv - 0.5;
          c *= 1.0 - uVig * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
        }
        if (uGrain > 0.0) {
          float n = fract(sin(dot(floor(px / 2.0), vec2(12.9898, 78.233))) * 43758.5453);
          float n2 = fract(sin(dot(floor(px / 9.0), vec2(39.34, 11.13))) * 24634.63);
          c *= 1.0 - uGrain * (n * 0.6 + n2 * 0.4);
        }
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`,
  });
  composer.addPass(grade);

  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    bloom.resolution.set((w * dpr) / 2, (h * dpr) / 2);
    grade.uniforms.uRes.value.set(w * dpr, h * dpr);
    grade.uniforms.uLinePx.value = O.px * dpr;
    game.camera.aspect = w / h;
    game.camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // 先にシェーダーを作っておく
  stage = '描画の準備';
  renderer.compile(game.scene, game.camera);
  stage = '開始';

  ui.ready(game.best);
  let last = performance.now();
  let acc = 0, frames = 0;
  const loop = () => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    game.update(dt);
    grade.uniforms.tDepth.value = composer.readBuffer.depthTexture;
    composer.render(dt);
    // 1.5秒ごとに速さを測り、重ければ解像度を下げる
    acc += dt;
    frames++;
    if (acc > 1.5) {
      const fps = frames / acc;
      if (fps < 44 && dpr > 0.85) {
        dpr = Math.max(0.85, dpr - 0.2);
        resize();
      } else if (fps > 58 && dpr < Math.min(DPR_MAX, 1.75) - 0.01) {
        dpr = Math.min(Math.min(DPR_MAX, 1.75), dpr + 0.1);
        resize();
      }
      acc = 0;
      frames = 0;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  (window as unknown as { game: Game }).game = game;
}

// 起動の途中で止まったら、どこで止まったかを読み込み画面に出す
let stage = '素材の読み込み';
const status = (t: string) => {
  const el = document.querySelector('#loading p');
  if (el) el.textContent = t;
};
let failed = false;
const fail = (e: unknown) => {
  console.error(e);
  failed = true;
  const m = (e instanceof Error ? e.message : String(e)).slice(0, 240);
  status(`起動に失敗しました(${stage}): ${m}`);
};
window.addEventListener('error', (e) => fail(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => fail(e.reason));
setTimeout(() => {
  if (failed || document.querySelector('#loading')?.classList.contains('hide')) return;
  const p = [...pending].slice(0, 3).join(', ');
  status(`止まっています(${stage})${p ? ': ' + p : ''}`);
}, 40000);
boot().catch(fail);
