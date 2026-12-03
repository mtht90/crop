import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outlineMaterial, painted, toonMaterial } from './toon';

const SKY = 0xbfe6ff;

function grassTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8fcf74';
  ctx.fillRect(0, 0, size, size);
  // 色むら(タイルの継ぎ目が出ないよう、端をまたいで描く)
  const blot = (x: number, y: number, r: number, color: string) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 22; i++) blot(rnd() * size, rnd() * size, 50 + rnd() * 90, i % 2 ? 'rgba(128,196,104,0.35)' : 'rgba(170,220,128,0.35)');
  ctx.strokeStyle = 'rgba(104,170,88,0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 420; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 4, y - 5 - rnd() * 5);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function treeGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    painted(new THREE.CylinderGeometry(0.18, 0.25, 1.2, 8).translate(0, 0.6, 0), 0x8a5a3c),
    painted(new THREE.IcosahedronGeometry(1.1, 1).scale(1, 0.9, 1).translate(0, 1.9, 0), 0x4fa35a),
    painted(new THREE.IcosahedronGeometry(0.8, 1).translate(0.5, 2.5, 0.2), 0x5cb866),
    painted(new THREE.IcosahedronGeometry(0.7, 1).translate(-0.5, 2.3, -0.3), 0x479452),
  ])!;
}

function rockGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    painted(new THREE.DodecahedronGeometry(0.6, 0).scale(1.2, 0.7, 1).translate(0, 0.3, 0), 0xa9a2b5),
    painted(new THREE.DodecahedronGeometry(0.35, 0).translate(0.6, 0.2, 0.2), 0x958ea3),
  ])!;
}

function flowerGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const colors = [0xffffff, 0xffd6e8, 0xfff0a0];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push(painted(new THREE.SphereGeometry(0.07, 6, 4).translate(Math.cos(a) * 0.25, 0.12, Math.sin(a) * 0.25), colors[i % 3]));
  }
  return mergeGeometries(parts)!;
}

interface PropSet {
  mesh: THREE.InstancedMesh;
  outline?: THREE.InstancedMesh;
  base: { x: number; z: number; rot: number; s: number }[];
}

const TILE = 64;
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** どこまで歩いても続く草原(地面と小物を主人公の位置に合わせて敷き直す) */
export class World {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private ground: THREE.Mesh;
  private groundTex: THREE.CanvasTexture;
  private props: PropSet[] = [];

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(SKY);
    scene.fog = new THREE.Fog(SKY, 22, 40);

    const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x7aa66a, 1.6);
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    this.sun.position.set(6, 12, 4);
    // 光は地面などと別に置き、カットインで地形を隠しても残るようにする
    scene.add(hemi, this.sun, this.sun.target);

    this.groundTex = grassTexture();
    const groundSize = 120;
    this.groundTex.repeat.set(groundSize / 12, groundSize / 12);
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(groundSize, groundSize).rotateX(-Math.PI / 2),
      toonMaterial({ map: this.groundTex }),
    );
    this.group.add(this.ground);

    const outline = outlineMaterial(0x2a2238, 0.04);
    let seed = 42;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const addSet = (geo: THREE.BufferGeometry, n: number, withOutline: boolean, sMin: number, sMax: number) => {
      const mesh = new THREE.InstancedMesh(geo, toonMaterial({ vertexColors: true }), n);
      mesh.frustumCulled = false;
      const set: PropSet = { mesh, base: [] };
      if (withOutline) {
        set.outline = new THREE.InstancedMesh(geo, outline, n);
        set.outline.frustumCulled = false;
        this.group.add(set.outline);
      }
      for (let i = 0; i < n; i++) {
        let x = 0;
        let z = 0;
        do {
          x = (rnd() - 0.5) * TILE;
          z = (rnd() - 0.5) * TILE;
        } while (Math.hypot(x, z) < 5);
        set.base.push({ x, z, rot: rnd() * Math.PI * 2, s: sMin + rnd() * (sMax - sMin) });
      }
      this.group.add(mesh);
      this.props.push(set);
    };
    addSet(treeGeo(), 28, true, 0.8, 1.3);
    addSet(rockGeo(), 22, true, 0.6, 1.4);
    addSet(flowerGeo(), 90, false, 0.8, 1.4);
  }

  update(px: number, pz: number): void {
    // 地面は1マス単位で付いてこさせ、模様はずらして止まって見せる
    const step = 12;
    const gx = Math.round(px / step) * step;
    const gz = Math.round(pz / step) * step;
    this.ground.position.set(gx, 0, gz);
    
    this.sun.position.set(px + 6, 12, pz + 4);
    this.sun.target.position.set(px, 0, pz);

    for (const set of this.props) {
      set.base.forEach((b, i) => {
        const x = b.x + TILE * Math.round((px - b.x) / TILE);
        const z = b.z + TILE * Math.round((pz - b.z) / TILE);
        tmpQ.setFromAxisAngle(UP, b.rot);
        tmpP.set(x, 0, z);
        tmpS.setScalar(b.s);
        tmpM.compose(tmpP, tmpQ, tmpS);
        set.mesh.setMatrixAt(i, tmpM);
        set.outline?.setMatrixAt(i, tmpM);
      });
      set.mesh.instanceMatrix.needsUpdate = true;
      if (set.outline) set.outline.instanceMatrix.needsUpdate = true;
    }
  }
}
