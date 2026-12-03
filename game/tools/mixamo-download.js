// STAR ARENA: grabs the fighting animations the game needs from Mixamo in one go.
//
// How to use (takes about 5 minutes, no installs):
//  1. Open https://www.mixamo.com/ in Chrome and log in.
//  2. Press F12 (Mac: Cmd+Option+J) and open the "Console" tab.
//  3. Paste this whole file and press Enter.
//  4. If Chrome asks "Download multiple files?", choose Allow.
//  5. When the console says "done", upload the downloaded .fbx files to the Drive folder.
//
// Runs only in your own logged-in browser tab, using Mixamo's own site API (the same
// requests the "Download" button makes). Settings: FBX, without skin, 30 fps, in place.

(async () => {
  // Search words -> how many of the top results to take.
  const WANT = [
    ['fighting idle', 2], ['bouncing fight idle', 1], ['boxing', 2],
    ['jab cross', 2], ['punch combo', 2], ['hook punch', 2], ['uppercut', 2], ['elbow punch', 1],
    ['roundhouse kick', 2], ['mma kick', 2], ['flying kick', 1], ['hurricane kick', 1],
    ['great sword slash', 2], ['sword and shield slash', 2], ['standing melee attack', 2],
    ['head hit', 2], ['stomach hit', 1], ['receiving an uppercut', 1], ['knocked out', 2], ['getting up', 2],
    ['block', 2], ['dodging', 2], ['victory', 2], ['taunt', 2], ['defeated', 1],
  ];

  const token = localStorage.access_token;
  if (!token) return console.error('Mixamo にログインしてから実行してください');
  const H = { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Api-Key': 'mixamo2', 'X-Requested-With': 'XMLHttpRequest' };
  const api = async (path, init = {}) => {
    const r = await fetch(`https://www.mixamo.com/api/v1/${path}`, { headers: H, ...init });
    if (!r.ok && r.status !== 202) throw new Error(`${path}: ${r.status}`);
    return r.json();
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // The character currently selected in the Mixamo UI (Y Bot by default).
  let character;
  try {
    character = (await api('characters/primary')).primary_character_id;
  } catch {
    /* fall through */
  }
  if (!character) return console.error('キャラクターIDが取れませんでした。Mixamo で一度どれかのキャラを選んでから、もう一度実行してください');
  console.log('character', character);

  const seen = new Set();
  let n = 0;
  for (const [query, take] of WANT) {
    const list = await api(`products?page=1&limit=24&order=&type=Motion&query=${encodeURIComponent(query)}`);
    const picks = list.results.filter((p) => !seen.has(p.id)).slice(0, take);
    for (const p of picks) {
      seen.add(p.id);
      try {
        const prod = await api(`products/${p.id}?similar=0&character_id=${character}`);
        const g = prod.details.gms_hash;
        const gms = { ...g, params: g.params.map((x) => x[1]).join(','), inplace: 'inplace' in g ? true : g.inplace };
        await api('animations/export', {
          method: 'POST',
          body: JSON.stringify({ character_id: character, gms_hash: [gms], preferences: { format: 'fbx7_2019', skin: 'false', fps: '30', reducekf: '0' }, product_name: p.description, type: 'Motion' }),
        });
        let job;
        for (let i = 0; i < 60; i++) {
          await sleep(1500);
          job = await api(`characters/${character}/monitor`);
          if (job.status !== 'processing') break;
        }
        if (job.status !== 'completed') throw new Error(job.status);
        const blob = await (await fetch(job.job_result)).blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${query.replace(/\s+/g, '_')}__${p.description.replace(/[^\w-]+/g, '_')}.fbx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        n++;
        console.log(`✓ ${n}: ${p.description} (${query})`);
      } catch (e) {
        console.warn(`✗ ${p.description}: ${e.message}`);
      }
    }
  }
  console.log(`done: ${n} files`);
})();
