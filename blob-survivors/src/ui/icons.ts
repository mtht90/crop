import * as THREE from 'three';
import { renderer } from '../core/render';
import { assets, bakeGeo } from '../core/assets';
import { WEAPONS, PASSIVES, META } from '../game/data';

/** Item icons are rendered from the same 3D models at load time (no extra image assets). */
export const icons: Record<string, string> = {};

export function buildIcons() {
  const S = 192; const rt = new THREE.WebGLRenderTarget(S, S, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0xffd0e0, 2.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(2, 3, 4); sc.add(key);
  const rim = new THREE.DirectionalLight(0xffc0e0, 2.0); rim.position.set(-3, 1, -2); sc.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const buf = new Uint8Array(S * S * 4); const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
  const out = document.createElement('canvas'); out.width = out.height = 160; const og = out.getContext('2d')!;
  const prevClear = renderer.getClearColor(new THREE.Color()); const prevA = renderer.getClearAlpha();
  const prevTM = renderer.toneMapping;

  const shot = (name: string, build: () => THREE.Object3D, rot: [number, number, number] = [0.35, -0.6, 0]) => {
    let o: THREE.Object3D; try { o = build(); } catch (e) { console.warn('icon failed', name, e); return; }
    if (!o) return; const pivot = new THREE.Group(); pivot.add(o); sc.add(pivot);
    const box = new THREE.Box3().setFromObject(o); const c = box.getCenter(new THREE.Vector3()); o.position.sub(c);
    pivot.rotation.set(...rot); pivot.updateMatrixWorld(true);
    const sph = new THREE.Box3().setFromObject(pivot).getBoundingSphere(new THREE.Sphere());
    cam.position.set(0, 0, sph.radius / Math.sin(THREE.MathUtils.degToRad(15)) * 1.02); cam.lookAt(0, 0, 0);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf); renderer.setRenderTarget(null);
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) img.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    g.putImageData(img, 0, 0); og.clearRect(0, 0, 160, 160); og.drawImage(cv, 0, 0, 160, 160);
    icons[name] = out.toDataURL('image/png');
    sc.remove(pivot);
  };
  const model = (n: string, tint?: number, emi = 0) => () => {
    const grp = new THREE.Group();
    for (const { geo, mat } of bakeGeo(assets.models[n], 1, 'mid')) {
      let m: any = mat;
      if (tint != null) m = new THREE.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: emi, roughness: 0.25, metalness: 0.2 });
      grp.add(new THREE.Mesh(geo, m));
    }
    return grp;
  };
  renderer.toneMapping = THREE.NoToneMapping;
  const W: Record<string, () => THREE.Object3D> = {
    star: model('kk_wand'), heart: model('kk_sword_1handed', 0x9fd4ff, 0.45), thunder: model('kk_staff'), slash: model('kk_sword_1handed'), axe: model('kk_axe_1handed'),
    ice: model('Snowflake1', 0x9fe0ff, 0.35), meteor: () => { const grp = new THREE.Group(); for (const { geo } of bakeGeo(assets.nature.Rock_Medium_1, 1, 'mid')) grp.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x5a4038, emissive: 0xff5a14, emissiveIntensity: 0.7, roughness: 0.8 }))); return grp; }, book: model('kk_spellbook_open'), bow: model('kk_arrow_bow'),
    potion: () => { const grp = new THREE.Group(); const t = assets.potionTex.Red; for (const { geo } of bakeGeo(assets.models.potion, 1, 'mid')) grp.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t?.map ?? null, emissiveMap: t?.emi ?? null, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.3 }))); return grp; },
    knife: model('kk_dagger'),
    friend: model('crystal', 0x6ab8ff, 0.6),
  };
  const rotFor: Record<string, [number, number, number]> = { thunder: [0.2, 0.4, -0.7], slash: [0.2, 0.4, -0.75], axe: [0.2, 0.5, -0.5], bow: [0.2, 0.6, -0.4], knife: [0.2, 0.4, -0.75], friend: [0.25, 0.5, 0], heart: [0.2, 0.4, 0.75], star: [0.2, 0.4, -0.7], book: [0.6, 0.3, 0], meteor: [0.4, 0.6, 0] };
  // skill icons: painted spell art (Painterly Spell Icons, J. W. Bjerk, CC-BY 3.0); the 3D shot is only a fallback
  for (const w of WEAPONS) { if (W[w.id]) shot('w_' + w.id, W[w.id], rotFor[w.id]); icons['w_' + w.id] = `assets/ui/skills/${w.id}.jpg`; }
  // gear: painted item icons per slot and rarity (Fantasy Icon Pack, Ravenmore, CC-BY 3.0)
  for (const s of ['weapon', 'armor', 'acc']) for (const r of ['N', 'R', 'SR', 'SSR']) icons[`g_${s}_${r}`] = `assets/ui/gear/${s}_${r}.webp`;
  for (const p of PASSIVES) shot('p_' + p.id, model(p.icon), p.icon === 'Glove' ? [0.3, 0.5, 0] : undefined);
  for (const m of META) if (!icons['m_' + m.icon]) shot('m_' + m.icon, model(m.icon));
  shot('heal', model('Heart', 0xff8fb0, 0.3), [0.2, 0.25, 0]);
  shot('coins', model('Coin_Star', 0xffd257, 0.2), [0.2, 0.6, 0]);
  shot('chest', model('Chest_Closed'), [0.35, -0.6, 0]);
  shot('coin', model('Coin_Star', 0xffd257, 0.25), [0.15, 0.4, 0]);
  shot('skull', () => { const m = assets.mon.Skull; return new THREE.Mesh(m.geo, new THREE.MeshLambertMaterial({ map: m.map })); }, [0.2, 0.4, 0]);
  // UI: tab bar, currencies, combat power (all from the CC0 item models)
  const combo = (...parts: [() => THREE.Object3D, [number, number, number], [number, number, number], number][]) => () => {
    const grp = new THREE.Group();
    for (const [b, pos, rot, sc] of parts) { const o = b(); const bx = new THREE.Box3().setFromObject(o); const k = sc / Math.max(...bx.getSize(new THREE.Vector3()).toArray()); o.scale.setScalar(k); o.position.set(...pos); o.rotation.set(...rot); grp.add(o); }
    return grp;
  };
  shot('ui_stone', model('Crystal1', 0x4fb8ff, 0.3), [0.45, 0.75, 0.35]);
  shot('ui_gacha', combo([model('Crystal3', 0xff7ac0, 0.45), [0, 0.1, 0], [0, 0, 0], 1.15], [model('Crystal1', 0x8f8cff, 0.4), [-0.42, -0.18, 0.1], [0, 0, 0.35], 0.7], [model('Crystal1', 0x6fd8ff, 0.4), [0.42, -0.2, 0.1], [0, 0, -0.35], 0.62]), [0.1, 0.35, 0]);
  shot('ui_skill', combo([model('Book2_Open'), [0, 0, 0], [0, 0, 0], 1], [model('Crystal3', 0xc58cff, 0.6), [0, 0.42, 0.05], [-0.85, 0, 0.2], 0.42]), [0.95, 0.15, 0]);
  shot('ui_gear', combo([model('kk_shield_round'), [0, 0, 0], [0, 0, 0], 1], [model('kk_sword_1handed'), [0.05, 0.05, 0.25], [0, 0, -0.75], 1.3]), [0.1, 0.3, 0]);
  shot('ui_mission', model('Scroll'), [0.7, 0.35, 0.75]);
  shot('ui_power', model('Sword', 0xffc93e, 0.35), [0.2, 0.3, -0.75]);
  shot('ui_chest', model('Chest_Ingots'), [0.35, -0.6, 0]);
  renderer.toneMapping = prevTM; renderer.setClearColor(prevClear, prevA); rt.dispose();
}
