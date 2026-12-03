import * as THREE from 'three';
import type { Hero } from './hero';
import type { Arsenal } from './weapons';
import type { Effects } from './effects';
import { toonMaterial } from './toon';

/**
 * 「装い」:取った武器と覚醒の数に応じて、主人公の見た目が豪華になっていく。
 */
function magicCircleTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.translate(128, 128);
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.lineWidth = 4;
  for (const r of [120, 100, 58]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) {
    const a = (i * 2 * Math.PI * 2) / 6 - Math.PI / 2;
    const x = Math.cos(a) * 100;
    const y = Math.sin(a) * 100;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.font = 'bold 16px serif';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  for (let i = 0; i < 12; i++) {
    ctx.save();
    ctx.rotate((i / 12) * Math.PI * 2);
    ctx.fillText('✦◇✧◆'[i % 4], 0, -106);
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function wingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 6; i++) {
    const len = 230 - i * 28;
    const a = -0.15 - i * 0.2;
    ctx.save();
    ctx.translate(10, 200);
    ctx.rotate(a);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(160,220,255,0.15)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(len / 2, 0, len / 2, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

export class Looks {
  readonly group = new THREE.Group();
  private crystals: THREE.Mesh[] = [];
  private circleA: THREE.Mesh;
  private circleB: THREE.Mesh;
  private halo: THREE.Mesh;
  private crown: THREE.Group;
  private wings: THREE.Mesh[] = [];
  private auraT = 0;
  awakenCount = 0;

  constructor() {
    const crystalMat = toonMaterial({ color: 0x9fe6ff, emissive: 0x3a7a99 });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0).scale(1, 1.8, 1), crystalMat);
      m.visible = false;
      this.crystals.push(m);
      this.group.add(m);
    }

    const circleMat = (color: string) =>
      new THREE.MeshBasicMaterial({
        map: magicCircleTexture(color), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
      });
    this.circleA = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2), circleMat('#9dffb0'));
    this.circleB = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), circleMat('#ffffff'));
    this.circleA.visible = this.circleB.visible = false;
    this.group.add(this.circleA, this.circleB);

    this.halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.025, 8, 32).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false }),
    );
    this.halo.visible = false;
    this.group.add(this.halo);
    this.crown = new THREE.Group();
    const spikeMat = new THREE.MeshBasicMaterial({ color: 0xfff2a8, toneMapped: false });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.03, i % 2 ? 0.1 : 0.17, 5), spikeMat);
      s.position.set(Math.cos(a) * 0.2, 0.06, Math.sin(a) * 0.2);
      this.crown.add(s);
    }
    this.crown.visible = false;
    this.group.add(this.crown);

    const wingMat = new THREE.MeshBasicMaterial({
      map: wingTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(0.9, 0.9).translate(0.45, 0.2, 0);
      if (side < 0) geo.scale(-1, 1, 1);
      const w = new THREE.Mesh(geo, wingMat);
      w.visible = false;
      w.userData.side = side;
      this.wings.push(w);
      this.group.add(w);
    }
  }

  reset(): void {
    this.awakenCount = 0;
  }

  update(dt: number, time: number, hero: Hero, arsenal: Arsenal, effects: Effects): void {
    hero.headNode.getWorldPosition(tmpV);
    const head = tmpV;
    const base = hero.root.position;
    const yaw = hero.body.rotation.y;
    const headTop = head.y + hero.height * 0.1;

    // 星の矢:肩のまわりに結晶
    const bolt = arsenal.level('bolt');
    const nCrystal = bolt <= 0 ? 0 : arsenal.awakened('bolt') ? 3 : 1;
    this.crystals.forEach((c, i) => {
      c.visible = i < nCrystal;
      if (!c.visible) return;
      const a = time * 1.6 + (i / Math.max(1, nCrystal)) * Math.PI * 2;
      const r = nCrystal === 1 ? 0 : 0.45;
      const sx = nCrystal === 1 ? Math.cos(yaw) * -0.4 : Math.cos(a) * r;
      const sz = nCrystal === 1 ? Math.sin(yaw) * 0.4 : Math.sin(a) * r;
      c.position.set(head.x + sx, head.y - 0.1 + Math.sin(time * 3 + i) * 0.05, head.z + sz);
      c.rotation.y = time * 3;
      (c.material as THREE.MeshToonMaterial).color.set(arsenal.awakened('bolt') ? 0xffe27a : 0x9fe6ff);
    });

    // 共鳴の波:足元の魔法陣
    const wave = arsenal.level('wave');
    this.circleA.visible = wave > 0;
    this.circleB.visible = arsenal.awakened('wave');
    this.circleA.position.set(base.x, 0.05, base.z);
    this.circleB.position.set(base.x, 0.04, base.z);
    this.circleA.rotation.y = time * 0.8;
    this.circleB.rotation.y = -time * 0.5;
    (this.circleA.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(time * 3) * 0.15;

    // 天の雷:頭上の光の輪と冠
    this.halo.visible = arsenal.level('thunder') > 0;
    this.crown.visible = arsenal.awakened('thunder');
    this.halo.position.set(head.x, headTop + 0.05 + Math.sin(time * 2) * 0.03, head.z);
    this.crown.position.copy(this.halo.position);
    this.crown.rotation.y = time * 0.7;

    // 覚醒が2つ以上で、背中に光の翼
    const awakened = (['bolt', 'orbit', 'wave', 'thunder'] as const).filter((w) => arsenal.awakened(w)).length;
    hero.chestNode.getWorldPosition(tmpV2);
    for (const w of this.wings) {
      w.visible = awakened >= 2;
      if (!w.visible) continue;
      const side = w.userData.side as number;
      const back = 0.12;
      w.position.set(tmpV2.x - Math.sin(yaw) * back, tmpV2.y + 0.05, tmpV2.z - Math.cos(yaw) * back);
      const flap = Math.sin(time * 2.4) * 0.25;
      w.rotation.set(0, yaw + side * (0.45 + flap), 0);
      w.scale.setScalar(awakened >= 4 ? 1.5 : 1);
    }

    // 覚醒が3つ以上で、体から光の粒が立ちのぼる
    if (awakened >= 3) {
      this.auraT -= dt;
      if (this.auraT <= 0) {
        this.auraT = 0.08;
        effects.burst(base.x + (Math.random() - 0.5) * 0.6, 0.2, base.z + (Math.random() - 0.5) * 0.6, 0xfff2a8, 1, 0.5, 0.08);
      }
    }

    if (awakened !== this.awakenCount) {
      this.awakenCount = awakened;
      const colors = [0x000000, 0x9fe6ff, 0xffb3e6, 0xffe27a, 0xfff2c4];
      hero.setRim(new THREE.Color(colors[awakened]), awakened === 0 ? 0 : 0.45 + awakened * 0.12);
    }
  }
}
