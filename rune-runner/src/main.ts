import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { loadAssets } from './assets';
import { Game } from './game';
import { Sound } from './audio';
import { UI } from './ui';
import { POP, LOOK, saveLook, store } from './look';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = POP ? 1.0 : 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

// 画面の細かさ: 重ければ自動で下げる
const DPR_MAX = Math.min(window.devicePixelRatio || 1, 2);
let dpr = Math.min(DPR_MAX, 1.75);

const ui = new UI(store('rr_mute') === '1');

async function boot() {
  const assets = await loadAssets((p) => ui.loading(p));
  const sound = new Sound(assets);
  const game = new Game(assets, renderer, sound, ui);
  ui.onMute = (m) => sound.setMuted(m);
  ui.setLook(LOOK, (l) => {
    saveLook(l);
    location.reload();
  });
  ui.onStart = async () => {
    await sound.unlock();
    sound.play('click', 0.7);
    game.start();
  };

  // ポストエフェクト: ブルーム → トーンマップ → 色調(暖色の夕焼けに寄せる)
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(game.scene, game.camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), POP ? 0.45 : 0.55, POP ? 0.4 : 0.55, POP ? 0.95 : 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uSat: { value: POP ? 1.28 : 1.08 }, uPop: { value: POP ? 1 : 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uSat; uniform float uPop; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        // 影は少し紫、明るいところは金色に
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        vec3 sh = mix(vec3(0.92, 0.88, 1.06), vec3(0.95, 0.9, 1.12), uPop);
        c = mix(c * sh, c * vec3(1.06, 1.0, 0.9), smoothstep(0.15, 0.8, l));
        c = mix(vec3(l), c, uSat);
        c = (c - 0.5) * 1.04 + 0.5;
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
    game.camera.aspect = w / h;
    game.camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // 先にシェーダーを作っておく
  renderer.compile(game.scene, game.camera);

  ui.ready(game.best);
  let last = performance.now();
  let acc = 0, frames = 0;
  const loop = () => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    game.update(dt);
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

boot().catch((e) => {
  console.error(e);
  document.querySelector('#loading p')!.textContent = '読み込みに失敗しました: ' + (e?.message ?? e);
});
