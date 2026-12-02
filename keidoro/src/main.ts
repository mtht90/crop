import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import './style.css';
import { assetUrl, exists, firstExisting, loadConfig, type GameConfig } from './config';
import { prepareSource, retargetClip, type SourceAnimations } from './retarget';
import { loadStage, type Stage } from './stage';
import { Actor, loadVRM, type Team } from './actor';
import { FollowCamera } from './camera';
import { Input } from './input';
import { Hud, loadingScreen, resultScreen, titleScreen } from './hud';
import { Audio2 } from './audio';
import { Match } from './game';

const app = document.getElementById('app')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07070f);
scene.fog = new THREE.FogExp2(0x0b0b18, 0.012);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 600);
const followCam = new FollowCamera(camera);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// 夜の光:空からの青い光、月明かり(影あり)、弱い環境光
scene.add(new THREE.HemisphereLight(0x8fa6ff, 0x2a1428, 1.0));
const moon = new THREE.DirectionalLight(0xc8d6ff, 1.6);
moon.position.set(-12, 30, 10);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -18;
moon.shadow.camera.right = 18;
moon.shadow.camera.top = 18;
moon.shadow.camera.bottom = -18;
moon.shadow.bias = -0.0006;
scene.add(moon, moon.target);

const input = new Input(renderer.domElement);
app.appendChild(input.touchUI);
const hud = new Hud(app);
hud.show(false);
const audio = new Audio2();

async function loadSky(cfg: GameConfig) {
  if (!(await exists(cfg.sky.hdr))) return false;
  const tex = await new HDRLoader().loadAsync(assetUrl(cfg.sky.hdr));
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(tex).texture;
  scene.environmentIntensity = 0.9;
  if (cfg.sky.background) {
    scene.background = tex;
    scene.backgroundBlurriness = cfg.sky.blur;
    scene.backgroundIntensity = 0.8;
    scene.fog = null;
  }
  renderer.toneMappingExposure = cfg.sky.exposure;
  return true;
}

async function loadFont(cfg: GameConfig) {
  const f = await firstExisting(cfg.font.files);
  if (!f) return false;
  try {
    const face = new FontFace(cfg.font.family, `url(${assetUrl(f)})`);
    await face.load();
    document.fonts.add(face);
    document.documentElement.style.setProperty('--font-display', `'${cfg.font.family}', var(--font-fallback)`);
    return true;
  } catch {
    return false;
  }
}

interface Loaded {
  cfg: GameConfig;
  stage: Stage;
  actors: Map<string, Actor[]>; // チームごとのキャラ
  notes: string[];
}

async function loadAll(): Promise<Loaded> {
  const ui = loadingScreen(app);
  try {
    const cfg = await loadConfig();
    const notes: string[] = [];
    ui.set('夜空と文字を準備中…', 0.05);
    const [sky, font] = await Promise.all([loadSky(cfg), loadFont(cfg), audio.init(cfg)]);
    if (!sky) notes.push('夜空(sky)が未配置です');
    if (!font) notes.push('フォント(異世ゴ)が未配置です');

    ui.set('アニメーションを準備中…', 0.12);
    if (!(await exists(cfg.animations))) throw new Error(`アニメーション(${cfg.animations})がありません。npm run fetch-assets を実行してください`);
    const src: SourceAnimations = (srcAnim = prepareSource(await new GLTFLoader().loadAsync(assetUrl(cfg.animations))));

    ui.set('ステージを読み込み中…', 0.2);
    const stage = await loadStage(cfg, (r) => ui.set('ステージを読み込み中…', 0.2 + r * 0.3));
    if (stage.isDevArena) notes.push('九龍城ステージが未配置のため、テスト用の床で動いています');
    scene.add(stage.root);

    // キャラ:ファイルがない場合は開発用VRMで代用
    const files = new Map<string, string>();
    for (const c of cfg.characters) {
      if (await exists(c.vrm)) files.set(c.id, c.vrm);
      else if (cfg.devFallbackVrm && (await exists(cfg.devFallbackVrm))) {
        files.set(c.id, cfg.devFallbackVrm);
        notes.push(`${c.name} が未配置のため、開発用モデルで代用しています`);
      } else throw new Error(`キャラクター ${c.name}(${c.vrm})がありません`);
    }
    const nameOf = (id: string) => cfg.characters.find((c) => c.id === id)?.name ?? id;
    const actors = new Map<string, Actor[]>();
    const total = cfg.teams.police.length + cfg.teams.thieves.length;
    let n = 0;
    for (const [teamKey, team] of [['police', 'police'], ['thieves', 'thief']] as const) {
      const list: Actor[] = [];
      for (const id of cfg.teams[teamKey]) {
        ui.set(`キャラクターを読み込み中… ${n + 1}/${total}`, 0.5 + (n / total) * 0.48);
        const file = files.get(id)!;
        const vrm = await loadVRM(file);
        const a = new Actor(vrm, team as Team, nameOf(id), false, src, file, cfg.rules);
        scene.add(a.root);
        list.push(a);
        n++;
      }
      actors.set(team, list);
    }
    ui.set('完了', 1);
    ui.remove();
    return { cfg, stage, actors, notes };
  } catch (e) {
    ui.error(`読み込みに失敗しました:${(e as Error).message}`);
    throw e;
  }
}

let match: Match | null = null;
let freeCam = false;
let overrideCam: THREE.Camera | null = null;
let srcAnim: SourceAnimations | null = null;
let idleActors: Actor[] = [];
let loaded: Loaded | null = null;
const timer = new THREE.Timer();
timer.connect(document);

function frame() {
  requestAnimationFrame(frame);
  timer.update();
  const dt = Math.min(timer.getDelta(), 1 / 20);
  if (match) {
    match.update(dt);
    const p = match.player;
    followCam.update(dt, p.position, p.height, loaded!.stage);
    moon.position.copy(p.position).add(new THREE.Vector3(-12, 30, 10));
    moon.target.position.copy(p.position);
  } else if (loaded && !freeCam) {
    // タイトル中:キャラを並べてゆっくりカメラを回す
    const t = timer.getElapsed();
    for (const a of idleActors) a.update(dt, loaded.stage, t);
    const c = loaded.stage.jail;
    camera.position.set(c.x + Math.sin(t * 0.1) * 7, c.y + 2.2, c.z + Math.cos(t * 0.1) * 7);
    camera.lookAt(c.x, c.y + 1.1, c.z);
  }
  renderer.render(scene, overrideCam ?? camera);
}

function showcase(l: Loaded) {
  idleActors = [...l.actors.get('thief')!.slice(0, 2), ...l.actors.get('police')!.slice(0, 1)];
  const all = [...l.actors.get('police')!, ...l.actors.get('thief')!];
  for (const a of all) a.root.visible = idleActors.includes(a);
  idleActors.forEach((a, i) => {
    const ang = (i - 1) * 0.55;
    const p = l.stage.jail.clone().add(new THREE.Vector3(Math.sin(ang) * 1.6, 0, Math.cos(ang) * 1.6));
    const cell = l.stage.nav.nearestUsable(p);
    a.teleport(cell >= 0 ? l.stage.nav.center(cell) : p);
    a.facing = ang;
    a.locked = true;
    a.state = 'free';
    a.play(i === 1 ? 'dance' : 'idle', 0);
  });
}

async function run() {
  frame();
  loaded = await loadAll();
  const l = loaded;
  for (;;) {
    showcase(l);
    const team = await titleScreen(app, l.notes);
    await audio.unlock();
    let again = true;
    while (again) {
      const all = [...l.actors.get('police')!, ...l.actors.get('thief')!];
      for (const a of all) a.root.visible = true;
      idleActors = [];
      const player = l.actors.get(team)![0];
      match = new Match(scene, l.stage, all, player, l.cfg, hud, audio, input, followCam);
      const result = await new Promise<{ policeWin: boolean; caught: number; total: number }>((res) => (match!.onEnd = res));
      input.releasePointer();
      const win = (team === 'police') === result.policeWin;
      const detail = result.policeWin ? `泥棒を全員つかまえました(${result.caught}/${result.total})` : `時間切れ。逃げ切った泥棒がいました(牢屋 ${result.caught}/${result.total})`;
      const choice = await resultScreen(app, win, detail);
      match.dispose();
      match = null;
      hud.show(false);
      again = choice === 'again';
    }
  }
}

// テスト用:?debug をつけると、描画せずに時間を進める関数を使える
if (new URLSearchParams(location.search).has('debug')) {
  Object.assign(window, {
    __kd: {
      get match() {
        return match;
      },
      get stage() {
        return loaded?.stage;
      },
      /** 真上から見下ろす(歩ける範囲を緑の点で表示) */
      overview(height = 120, size = 90, cx = 0, cz = 0) {
        freeCam = true;
        const st = loaded!.stage;
        const cam = new THREE.OrthographicCamera(-size, size, size * camera.aspect ** -1, -size * camera.aspect ** -1, 0.1, 400);
        cam.position.set(cx, height, cz);
        cam.up.set(0, 0, -1);
        cam.lookAt(cx, 0, cz);
        const pts: number[] = [];
        for (const c of st.nav.usableCells()) {
          const v = st.nav.center(c);
          pts.push(v.x, v.y + 0.3, v.z);
        }
        const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const dots = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x33ff88, size: 2, sizeAttenuation: false }));
        scene.add(dots);
        overrideCam = cam;
      },
      step(seconds: number) {
        for (let t = 0; t < seconds && match; t += 1 / 30) {
          match.update(1 / 30);
          followCam.update(1 / 30, match.player.position, match.player.height, loaded!.stage);
        }
      },
      input,
      /** 指定したアニメーションをプレイヤーに付けて、正面から映す(骨の変換の確認用) */
      pose(clipName: string, at = 0) {
        const m = match!;
        const a = m.player;
        const clip = retargetClip(srcAnim!, clipName, a.vrm, 'debug-' + clipName);
        if (!clip) return false;
        a.locked = true;
        a.mixer.stopAllAction();
        a.current = null;
        const act = a.mixer.clipAction(clip);
        act.play();
        a.mixer.setTime(at);
        a.vrm.update(0);
        const f = a.facing;
        camera.position.set(a.position.x + Math.sin(f) * 2.6, a.position.y + 1.0, a.position.z + Math.cos(f) * 2.6);
        camera.lookAt(a.position.x, a.position.y + 0.9, a.position.z);
        renderer.render(scene, camera);
        return true;
      },
    },
  });
}

run().catch((e) => console.error(e));
