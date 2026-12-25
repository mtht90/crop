import { imageUrl } from '../core/files';

/**
 * The hero on the band of her signature skill, holding the weapon in use. Two pictures from assets/cut are put together:
 * <hero>.webp (1260×448 twice: above all of her with an empty fist, below only what is in front of a weapon there) and
 * the weapon from arms0–2.webp, taken in the same pose. Both were rendered from the game's own models.
 */
const N = (s: string) => Object.fromEntries(s.split(' ').map((x) => { const [id, ...n] = x.split(','); return [id, n.map(Number)]; })) as Record<string, number[]>;
/** Grip in the picture, and from there to the end of a usual blade. */
const FIST = N('aoi,427,392,764,-69 buzz,352,394,476,-39 gabu,435,375,438,-37 haruto,408,386,750,-69 jin,379,433,812,-66 kuroha,376,427,458,-42 leaf,453,394,710,-64 lumina,425,391,763,-69 meri,414,410,491,-46 mint,430,395,769,-69 miya,381,377,566,-57 mofi,350,392,447,-45 nagi,434,401,768,-68 nene,431,396,766,-68 nox,426,391,762,-69 piko,404,384,540,-54 pote,211,301,416,-55 ren,403,396,763,-69 riri,454,409,783,-67 roro,412,424,541,-48 seres,441,393,763,-69 sora,413,394,753,-68 tica,402,408,504,-47 yomi,444,410,463,-44 yukino,432,399,767,-68 yura,434,436,545,-47');
/** The same blade in the weapons' pictures; for each: where it starts, seen from the grip, then its sheet, top, width and height there. */
const BLADE = [766, -68], ARM = N('0a2e5d,-81,-140,2,413,758,276 0b98e4,-64,-77,2,1175,740,139 0c7496,-236,-282,0,0,842,442 1176c4,-65,-106,0,651,741,198 1f2044,-63,-63,2,1664,745,82 28897c,-73,-97,1,691,843,181 2a3381,-64,-85,2,1441,745,114 35ab76,-242,-229,2,0,878,409 3dff7f,-79,-93,2,693,850,173 3f52be,-64,-84,2,870,741,152 4bba1d,-58,-75,0,1316,732,119 5134d3,-77,-88,2,1318,848,119 5134d3b,-77,-87,0,1439,848,118 54d55f,-67,-78,1,1177,744,132 61983d,-64,-74,1,1032,739,141 66b884,-68,-64,2,1559,754,101 7ee603,-67,-70,0,1659,741,86 85f4de,-65,-65,0,1561,748,94 931fed,-64,-84,1,876,741,152 9583b8,-68,-92,2,1026,758,145 b731f5,-64,-102,0,1021,743,147 b910e4,-64,-87,0,1172,742,140 b91d50,-72,-86,1,1313,842,125 bee693,-65,-76,1,1559,737,105 cb3b3d,-75,-134,1,436,754,251 d3a1f4,-71,-84,1,1442,842,113 d67ee1,-221,-295,1,0,838,432 e53f00,-78,-114,0,853,866,164 f12a0a,-71,-123,0,446,842,201');
const W = 1260, H = 448, /** with room for a weapon held low */ TALL = 580, EDGE = 5;

const load = async (f: string) => { const i = new Image(); i.src = await imageUrl(f, 1); await i.decode(); return i; };
const sheet = () => { const c = document.createElement('canvas'); c.width = W; c.height = TALL; return c; };
/** With a white edge, like a sticker. */
function edged(c: HTMLCanvasElement) {
  const o = sheet(), e = o.getContext('2d')!; for (let i = 0; i < 16; i++) e.drawImage(c, Math.cos(i * Math.PI / 8) * EDGE, Math.sin(i * Math.PI / 8) * EDGE);
  e.globalCompositeOperation = 'source-in'; e.fillStyle = '#fff'; e.fillRect(0, 0, W, TALL); e.globalCompositeOperation = 'source-over'; e.drawImage(c, 0, 0); return o;
}
let key = '', now: HTMLCanvasElement | null = null, old = '';

/** Get the picture for this hero and weapon ready; drawn once, when one of them changes. */
export async function sigPic(hero: string, arm: string) {
  const k = `${hero} ${arm}`; if (k === key) return; key = k;
  try {
    const f = FIST[hero], a = ARM[arm]; if (!f) return;
    const [her, sword] = await Promise.all([load(`assets/cut/${hero}.webp`), a ? load(`assets/cut/arms${a[2]}.webp`).catch(() => null) : null]); if (key !== k) return;
    const w = her.naturalWidth, c = sheet(), g = c.getContext('2d')!;
    const blade = (g: CanvasRenderingContext2D) => { if (!sword) return; const s = Math.hypot(f[2], f[3]) / Math.hypot(BLADE[0], BLADE[1]); g.save(); g.translate(f[0], f[1]); g.rotate(Math.atan2(f[3], f[2]) - Math.atan2(BLADE[1], BLADE[0])); g.scale(s, s); g.drawImage(sword, 0, a[3], a[4], a[5], a[0], a[1], a[4], a[5]); g.restore(); };
    g.drawImage(her, 0, 0, w, H, 0, 0, w, H); if (sword) { blade(g); g.drawImage(her, 0, H, w, H, 0, 0, w, H); }
    // she fades out toward the cut below her; the weapon goes on
    const all = edged(c), e = all.getContext('2d')!, fade = e.createLinearGradient(0, H * 0.86, 0, H - EDGE); fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, '#000');
    e.globalCompositeOperation = 'destination-out'; e.fillStyle = fade; e.fillRect(0, 0, W, TALL);
    const o = sheet(), k2 = sheet(); blade(k2.getContext('2d')!); const p = o.getContext('2d')!; p.drawImage(edged(k2), 0, 0); p.drawImage(all, 0, 0);
    now = o; old = hero;
  } catch (x) { if (key === k) key = ''; console.warn('band', x); }
}
/** The picture if it is hers (with the weapon before this one while the new one is on its way). */
export const sigShot = (hero: string) => (old === hero ? now : null);
