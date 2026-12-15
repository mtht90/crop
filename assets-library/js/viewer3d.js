// 3D preview: PBR textures, HDRI environments and models, with many file formats.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { DDSLoader } from 'three/addons/loaders/DDSLoader.js';
import { KTXLoader } from 'three/addons/loaders/KTXLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { PVRLoader } from 'three/addons/loaders/PVRLoader.js';
import { TIFFLoader } from 'three/addons/loaders/TIFFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { TDSLoader } from 'three/addons/loaders/TDSLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { VOXLoader, VOXMesh } from 'three/addons/loaders/VOXLoader.js';
import { USDLoader } from 'three/addons/loaders/USDLoader.js';

export const TEX_EXT = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'svg', 'tga', 'dds', 'ktx', 'ktx2', 'pvr', 'exr', 'hdr', 'tif', 'tiff'];
export const MODEL_EXT = ['glb', 'gltf', 'vrm', 'fbx', 'obj', 'stl', 'ply', 'dae', '3ds', '3mf', 'vox', 'usdz'];
export const MAP_KINDS = ['color', 'normal', 'roughness', 'metalness', 'ao', 'displacement', 'opacity', 'emission', 'arm'];
export const MAP_LABEL = { color: 'カラー', normal: 'ノーマル', roughness: 'ラフネス', metalness: 'メタル', ao: 'AO', displacement: '高さ', opacity: '不透明度', emission: '発光', arm: 'ARM/ORM' };

const ext = (u) => { const m = /#\.([a-z0-9]+)$/i.exec(u); return (m ? m[1] : u.split('?')[0].split('#')[0].split('.').pop() || '').toLowerCase(); };

// guess the map kind from a file name (works with ambientCG, Poly Haven, Substance, Quixel, Unity/Unreal naming)
export function guessMap(name) {
  const n = name.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[-\s.]/g, '_');
  const t = n.split('_').filter(Boolean);
  const has = (...k) => t.some((x) => k.includes(x)) || k.some((x) => x.length >= 4 && n.endsWith(x));
  if (has('arm', 'orm', 'occlusionroughnessmetallic', 'mask_map', 'maskmap')) return 'arm';
  if (has('normalgl', 'nor_gl', 'normal', 'normaldx', 'nor_dx', 'nrm', 'nor', 'norm', 'n')) return 'normal';
  if (has('roughness', 'rough', 'rgh', 'r')) return 'roughness';
  if (has('metalness', 'metallic', 'metal', 'mtl', 'm')) return 'metalness';
  if (has('ambientocclusion', 'ao', 'occlusion', 'occ')) return 'ao';
  if (has('displacement', 'disp', 'height', 'bump', 'h', 'parallax')) return 'displacement';
  if (has('opacity', 'alpha', 'mask', 'transparency')) return 'opacity';
  if (has('emission', 'emissive', 'emit', 'glow', 'e')) return 'emission';
  if (has('color', 'colour', 'albedo', 'basecolor', 'base_color', 'diffuse', 'diff', 'col', 'd', 'c', 'base')) return 'color';
  return null;
}

export class Viewer3D {
  constructor(canvas, onStatus) {
    this.canvas = canvas;
    this.status = onStatus || (() => {});
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x15181e);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 2000);
    this.camera.position.set(0, 0.4, 3.2);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.pmrem = new THREE.PMREMGenerator(r);
    this.studio = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.studio;
    this.envTex = null;
    this.showEnvBg = false;
    this.clock = new THREE.Clock();
    this.mixer = null;
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.autoRotate = true;
    const dl = new THREE.DirectionalLight(0xffffff, 0.6);
    dl.position.set(3, 4, 2);
    this.scene.add(dl);
    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin('anonymous');
    const ktx2 = (this.ktx2 = new KTX2Loader().setTranscoderPath('vendor/three/addons/libs/basis/').detectSupport(r));
    const draco = new DRACOLoader().setDecoderPath('vendor/three/addons/libs/draco/');
    this.gltf = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
    this.params = { repeat: 1, disp: 0.03, normal: 1, rough: 1, metal: 1, shape: 'sphere', flipY: false, emissive: 1 };
    this.maps = {};
    this.mode = 'material';
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      if (!this.active) return;
      const dt = this.clock.getDelta();
      if (this.mixer) this.mixer.update(dt);
      if (this.autoRotate && this.mode !== 'hdri') this.root.rotation.y += dt * 0.25;
      this.controls.update();
      r.render(this.scene, this.camera);
    };
    loop();
  }

  resize() {
    const p = this.canvas.parentElement;
    const w = p.clientWidth || 1, h = p.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  clear() {
    this.mixer = null;
    this.root.rotation.set(0, 0, 0);
    for (const c of [...this.root.children]) {
      this.root.remove(c);
      c.traverse?.((o) => {
        o.geometry?.dispose();
        const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        ms.forEach((m) => m.dispose());
      });
    }
  }

  setExposure(v) { this.renderer.toneMappingExposure = v; }

  setBackground(mode) {
    this.showEnvBg = mode === 'env';
    if (mode === 'env' && this.envTex) { this.scene.background = this.envTex; this.scene.backgroundBlurriness = 0; }
    else if (mode === 'blur' && this.envTex) { this.scene.background = this.envTex; this.scene.backgroundBlurriness = 0.35; }
    else this.scene.background = new THREE.Color(mode === 'light' ? 0xd9dde5 : mode === 'black' ? 0x000000 : 0x15181e);
  }

  useStudio() { this.envTex = null; this.scene.environment = this.studio; if (this.showEnvBg) this.setBackground('dark'); }

  // ---------- generic texture loading (any supported format) ----------
  async loadTexture(url, name = url, { color = false } = {}) {
    const e = ext(name);
    let tex;
    const wrap = (L) => new Promise((res, rej) => new L().load(url, res, undefined, rej));
    if (e === 'tga') tex = await wrap(TGALoader);
    else if (e === 'dds') tex = await wrap(DDSLoader);
    else if (e === 'ktx') tex = await wrap(KTXLoader);
    else if (e === 'pvr') tex = await wrap(PVRLoader);
    else if (e === 'tif' || e === 'tiff') tex = await wrap(TIFFLoader);
    else if (e === 'exr') tex = await wrap(EXRLoader);
    else if (e === 'hdr') tex = await wrap(HDRLoader);
    else if (e === 'ktx2') tex = await new Promise((res, rej) => this.ktx2.load(url, res, undefined, rej));
    else tex = await new Promise((res, rej) => this.texLoader.load(url, res, undefined, rej));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    if (color) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ---------- PBR material preview ----------
  async showMaterial(mapUrls, label = '') {
    this.mode = 'material';
    this.active = true;
    this.clear();
    this.status('読み込み中… ' + label);
    const maps = {};
    await Promise.all(Object.entries(mapUrls).map(async ([k, v]) => {
      if (!v) return;
      const [url, name] = Array.isArray(v) ? v : [v, v];
      try { maps[k] = await this.loadTexture(url, name, { color: k === 'color' || k === 'emission' }); }
      catch (err) { console.warn('map failed', k, url, err); }
    }));
    this.maps = maps;
    this.buildMesh();
    this.camera.position.set(0, 0.4, 3.2);
    this.controls.target.set(0, 0, 0);
    this.status('');
  }

  geometry(shape) {
    switch (shape) {
      case 'cube': return new THREE.BoxGeometry(1.6, 1.6, 1.6, 128, 128, 128);
      case 'plane': return new THREE.PlaneGeometry(2.4, 2.4, 256, 256);
      case 'cylinder': return new THREE.CylinderGeometry(0.8, 0.8, 1.8, 128, 64);
      case 'torus': return new THREE.TorusKnotGeometry(0.62, 0.24, 300, 48);
      case 'floor': return new THREE.PlaneGeometry(6, 6, 300, 300);
      default: return new THREE.SphereGeometry(1, 256, 128);
    }
  }

  buildMesh() {
    this.clear();
    const m = this.maps, p = this.params;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const rep = (t) => { if (t) { t.repeat.set(p.repeat, p.repeat); t.needsUpdate = true; } return t; };
    if (m.color) mat.map = rep(m.color);
    if (m.normal) { mat.normalMap = rep(m.normal); mat.normalScale.set(p.normal, p.flipY ? -p.normal : p.normal); }
    if (m.arm) {
      mat.aoMap = rep(m.arm); mat.roughnessMap = m.arm; mat.metalnessMap = m.arm;
      mat.roughness = p.rough; mat.metalness = p.metal;
    } else {
      if (m.roughness) { mat.roughnessMap = rep(m.roughness); mat.roughness = p.rough; } else mat.roughness = 0.6 * p.rough;
      if (m.metalness) { mat.metalnessMap = rep(m.metalness); mat.metalness = p.metal; } else mat.metalness = 0;
      if (m.ao) mat.aoMap = rep(m.ao);
    }
    if (m.displacement) { mat.displacementMap = rep(m.displacement); mat.displacementScale = p.disp; mat.displacementBias = -p.disp / 2; }
    if (m.opacity) { mat.alphaMap = rep(m.opacity); mat.transparent = true; mat.alphaTest = 0.4; }
    else if (m.color && this.hasAlpha(m.color)) { mat.transparent = true; mat.alphaTest = 0.4; }
    if (m.emission) { mat.emissiveMap = rep(m.emission); mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = p.emissive; }
    const geo = this.geometry(p.shape);
    const mesh = new THREE.Mesh(geo, mat);
    if (p.shape === 'floor') { mesh.rotation.x = -Math.PI / 2; mesh.position.y = -0.6; }
    this.root.add(mesh);
  }

  hasAlpha(t) {
    const n = (t.image?.src || '').toLowerCase();
    return /\.png|\.webp|\.gif|\.tga|\.dds|\.ktx2?/.test(n) && /decal|atlas|leaf|foliage|sprite|alpha/.test(n);
  }

  setParam(k, v) {
    this.params[k] = v;
    if (this.mode === 'material') this.buildMesh();
  }

  // ---------- HDRI ----------
  async showHDRI(url, label = '', { asEnvOnly = false } = {}) {
    this.active = true;
    this.status('HDRI 読み込み中… ' + label);
    const e = ext(url);
    let tex;
    if (e === 'exr') tex = await new Promise((r, j) => new EXRLoader().load(url, r, undefined, j));
    else if (e === 'hdr') tex = await new Promise((r, j) => new HDRLoader().load(url, r, undefined, j));
    else tex = await this.loadTexture(url, url, { color: true });
    tex.mapping = THREE.EquirectangularReflectionMapping;
    this.envTex = tex;
    this.scene.environment = tex;
    if (!asEnvOnly) {
      this.mode = 'hdri';
      this.clear();
      const g = new THREE.Group();
      const mk = (c, r, m, x) => {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.42, 96, 48), new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
        s.position.x = x; g.add(s);
      };
      mk(0xffffff, 0.02, 1, -1); mk(0xffffff, 0.35, 1, 0); mk(0xbbbbbb, 0.9, 0, 1);
      this.root.add(g);
      this.setBackground('env');
      this.camera.position.set(0, 0.2, 3.2);
      this.controls.target.set(0, 0, 0);
    } else if (this.showEnvBg) this.setBackground('env');
    this.status('');
  }

  // ---------- models ----------
  async showModel(url, name = url, { files = null, urlMap = null } = {}) {
    this.mode = 'model';
    this.active = true;
    this.clear();
    this.status('モデル読み込み中… ' + (name.split('/').pop()));
    const manager = new THREE.LoadingManager();
    if (files || urlMap) {
      manager.setURLModifier((u) => {
        const clean = decodeURIComponent(u.split('?')[0]);
        if (urlMap) for (const k in urlMap) if (clean.endsWith(k)) return urlMap[k];
        if (files) {
          const base = clean.split('/').pop().toLowerCase();
          if (files[base]) return files[base];
        }
        return u;
      });
    }
    const e = ext(name);
    let obj, clips = [];
    const L = (C) => new C(manager);
    const load = (loader) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
    if (['glb', 'gltf', 'vrm'].includes(e)) {
      this.gltf.manager = manager;
      const g = await load(this.gltf);
      this.gltf.manager = THREE.DefaultLoadingManager;
      obj = g.scene; clips = g.animations;
    } else if (e === 'fbx') { obj = await load(L(FBXLoader)); clips = obj.animations; }
    else if (e === 'obj') {
      const ol = L(OBJLoader);
      const mtlName = name.replace(/\.obj$/i, '.mtl').split('/').pop().toLowerCase();
      const mtlUrl = files?.[mtlName] || (!files && url.replace(/\.obj$/i, '.mtl'));
      if (mtlUrl) {
        try { const mats = await new Promise((r, j) => L(MTLLoader).load(mtlUrl, r, undefined, j)); mats.preload(); ol.setMaterials(mats); } catch (_) {}
      }
      obj = await load(ol);
    } else if (e === 'stl' || e === 'ply') {
      const geo = await load(L(e === 'stl' ? STLLoader : PLYLoader));
      geo.computeVertexNormals();
      obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.5, vertexColors: !!geo.attributes.color }));
    } else if (e === 'dae') { const c = await load(L(ColladaLoader)); obj = c.scene; clips = c.scene.animations || []; }
    else if (e === '3ds') obj = await load(L(TDSLoader));
    else if (e === '3mf') obj = await load(L(ThreeMFLoader));
    else if (e === 'usdz') obj = await load(L(USDLoader));
    else if (e === 'vox') {
      const vox = await load(L(VOXLoader));
      if (vox.scene) obj = vox.scene;
      else { obj = new THREE.Group(); (vox.chunks || vox).forEach?.((c) => obj.add(new VOXMesh(c))); }
    } else throw new Error('未対応の形式: ' + e);
    // normalize size & center
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()).length() || 1;
    const center = box.getCenter(new THREE.Vector3());
    const s = 2.2 / size;
    obj.scale.multiplyScalar(s);
    obj.position.sub(center.multiplyScalar(s));
    this.root.add(obj);
    this.model = obj;
    this.clips = clips || [];
    if (this.clips.length) { this.mixer = new THREE.AnimationMixer(obj); this.playClip(0); }
    this.camera.position.set(0, 0.6, 3.4);
    this.controls.target.set(0, 0, 0);
    this.status('');
    let tris = 0;
    obj.traverse((o) => { if (o.isMesh && o.geometry) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    return { clips: this.clips.map((c) => c.name || 'clip'), tris: Math.round(tris) };
  }

  playClip(i) {
    if (!this.mixer) return;
    this.mixer.stopAllAction();
    if (i >= 0 && this.clips[i]) this.mixer.clipAction(this.clips[i]).play();
  }

  setWireframe(on) {
    this.root.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.wireframe = on)); });
  }

  screenshot() { return this.renderer.domElement.toDataURL('image/png'); }
}
