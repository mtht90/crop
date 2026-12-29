// ../incremental-assets から使うものだけ取り出す。3D はテクスチャの色を頂点に焼き込んで1つの JSON にまとめる。
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { PNG } from 'pngjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const SRC = '../incremental-assets';
const R = 'kaykit-resources/';
const models = {
  coin: R + 'money-single', bill: R + 'money-bill-arched', silver: R + 'silver-nugget-small', gold: R + 'gold-nugget-small', gem: R + 'gem-small',
  oreCoin: R + 'money-coins-stack-medium', oreBill: R + 'money-bills-stack-small', oreSilver: R + 'silver-nuggets', oreGold: R + 'gold-nuggets', oreGem: R + 'gems-pile-small',
  pileS: R + 'money-pile-medium', pileL: R + 'money-pile-large', bars: R + 'gold-bars-stack-large', silverBars: R + 'silver-bars-stack-medium', chest: R + 'gems-chest', bills: R + 'money-bills-stack-large',
  crate: R + 'containers-crate-large', barrel: R + 'fuel-a-barrel', robot: 'kenney-space/rover',
};
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const out = {};
for (const [name, file] of Object.entries(models)) {
  const doc = await io.read(`${SRC}/3d/${file}.glb`);
  const pos = [], nor = [], col = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices();
      const mat = p.getMaterial(), f = mat?.getBaseColorFactor() ?? [1, 1, 1, 1], tex = mat?.getBaseColorTexture();
      const png = tex ? PNG.sync.read(Buffer.from(tex.getImage())) : null;
      const n = I ? I.getCount() : P.getCount();
      for (let i = 0; i < n; i++) {
        const k = I ? I.getScalar(i) : i;
        const [x, y, z] = P.getElement(k, []), [a, b, c] = N.getElement(k, []);
        pos.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        const v = [m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c], l = Math.hypot(...v) || 1;
        nor.push(v[0] / l, v[1] / l, v[2] / l);
        let rgb = f.slice(0, 3);
        if (png) {
          const [u, w] = U.getElement(k, []), wrap = (t) => t - Math.floor(t);
          const o = (Math.min(png.height - 1, Math.floor(wrap(w) * png.height)) * png.width + Math.min(png.width - 1, Math.floor(wrap(u) * png.width))) * 4;
          rgb = rgb.map((c, j) => c * lin(png.data[o + j] / 255));
        }
        col.push(...rgb);
      }
    }
  }
  const b64 = (a) => Buffer.from(a.buffer).toString('base64');
  out[name] = {
    p: b64(new Float32Array(pos)),
    n: b64(new Int8Array(nor.map((v) => Math.round(v * 127)))),
    c: b64(new Uint8Array(col.map((v) => Math.round(Math.min(1, v) * 255)))),
  };
  console.log(name, pos.length / 9, 'triangles');
}
fs.writeFileSync('src/assets/models.json', JSON.stringify(out));

const K = SRC + '/audio/sfx-kenney/', S = SRC + '/audio/sfx-kit/';
const sfx = {
  hit0: K + 'impact-sounds/impactMining_000.mp3', hit1: K + 'impact-sounds/impactMining_002.mp3', hit2: K + 'impact-sounds/impactMining_004.mp3',
  break0: K + 'impact-sounds/impactPlate_medium_001.mp3', break1: K + 'impact-sounds/impactSoft_heavy_001.mp3',
  coin0: K + 'casino-audio/chips-collide-1.mp3', coin1: K + 'casino-audio/chips-collide-3.mp3', coin2: K + 'casino-audio/chip-lay-1.mp3',
  ore: K + 'rpg-audio/handleCoins.mp3', buy: K + 'interface-sounds/confirmation_002.mp3', error: K + 'interface-sounds/error_006.mp3', open: K + 'interface-sounds/open_001.mp3', close: K + 'interface-sounds/close_001.mp3',
  jackpot: K + 'music-jingles/jingles_STEEL10.mp3', clear: K + 'music-jingles/jingles_STEEL16.mp3',
  sell: S + 'money/money-register.flac', boom: S + 'booms-and-bass/boom-hit-strong.flac', step0: K + 'impact-sounds/footstep_concrete_000.mp3', step1: K + 'impact-sounds/footstep_concrete_002.mp3',
};
for (const [n, f] of Object.entries(sfx)) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-ac', '1', '-ar', '32000', '-b:a', '56k', '-map_metadata', '-1', `src/assets/sfx/${n}.mp3`]);

const icons = {
  pick: 'lorc/mining', speed: 'delapouite/speedometer', crit: 'lorc/bright-explosion', area: 'lorc/wave-strike', dynamite: 'delapouite/dynamite', drill: 'delapouite/drill',
  bag: 'delapouite/swap-bag', magnet: 'lorc/magnet', run: 'lorc/run', wireless: 'delapouite/receive-money', robot: 'delapouite/tracked-robot', robotPower: 'delapouite/robot-grab',
  value: 'lorc/cash', luck: 'lorc/clover', repay: 'delapouite/take-my-money',
};
const res = {};
const base = SRC + '/2d/icons-game-icons.net/';
for (const [n, f] of Object.entries(icons)) {
  let p = base + f + '.svg';
  if (!fs.existsSync(p)) { const a = fs.readdirSync(base).find((d) => fs.existsSync(`${base}${d}/${f.split('/')[1]}.svg`)); p = `${base}${a}/${f.split('/')[1]}.svg`; }
  console.log('icon', n, p.slice(base.length));
  res[n] = [...fs.readFileSync(p, 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('');
}
fs.writeFileSync('src/assets/icons.json', JSON.stringify(res));
