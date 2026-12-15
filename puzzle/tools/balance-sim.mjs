// Fast-forward balance sim: runs real battles with rendering stopped and GSAP/scene stepped manually.
// usage: node sim.mjs [runs=3] [ids=all] [url=http://localhost:5199]
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const runs = +(process.argv[2] ?? 3);
// HUMAN=1: slower, shorter chains (a casual player) for economy tuning
const HUMAN = !!process.env.HUMAN;
const ALL = ['kh_a','rh_b','mh_b','bh_b','l_knight','skull','skel_minion','knight','barbarian','rogue','hood','skel_warrior','skel_rogue','c_student','c_merchant','c_archer','c_ninja','c_knight','c_pony','c_maskbob','c_pumpkin','b_chan','q_chicken','q_pigeon','q_dog','q_cat','q_anne','q_dragon','q_captain','s_mage','s_witch','s_hound'];
const ids = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : ALL;
const url = process.argv[4] ?? 'http://localhost:5199';
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const out = {};
for (const id of ids) {
  out[id] = [];
  for (let r = 0; r < runs; r++) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.on('pageerror', (e) => console.log(id, 'pageerror', e.message));
    await p.addInitScript(([id, ALL]) => {
      const owned = Object.fromEntries(ALL.map((i) => [i, { lv: 1, count: 1 }]));
      localStorage.setItem('punitto-battle-save-v2', JSON.stringify({ coins: 0, owned, selected: id, bossLv: 1, tutorialDone: true, skillV: 1, settings: { autoSkill: true } }));
    }, [id, ALL]);
    await p.goto(`${url}/?scene=battle`);
    await p.waitForFunction(() => window.__game?.Scenes.current?.board, null, { timeout: 60000 });
    const res = await p.evaluate(async (HUMAN) => {
      const G = window.__game, g = G.gsap;
      G.App.pixi.ticker.stop();
      g.ticker.remove(g.updateRoot);
      let T = g.ticker.time;
      const sc = G.Scenes.current;
      const dt = 1 / 60;
      let k = 0;
      const step = async () => { T += dt; g.updateRoot(T); sc.update(dt); for (let i = 0; i < 4; i++) await 0; if (++k % 120 === 0) await new Promise((r) => setTimeout(r, 0)); };
      const log = [];
      { let v = sc.board.inputEnabled; Object.defineProperty(sc.board, 'inputEnabled', { get: () => v, set: (x) => { v = x; log.push(x + ' @' + Math.round(T * 10) / 10 + ' ' + sc.phase + ' ' + new Error().stack.split('\n').slice(2, 4).join('|').replace(/http:\/\/localhost:5199/g, '')); } }); }
      let guard = 0;
      while (sc.phase !== 'play' && guard++ < 1200) await step();
      let idleN = 0; const fails = []; let lastFailed = false; let next = 0, chains = 0, skills = 0, bombs = 0, simT = 0;
      const b = sc.board;
      while (sc.phase !== 'end' && sc.phase !== 'result' && simT < 400) {
        await step();
        simT += dt;
        if (sc.phase !== 'play' || (sc.timeLeft <= 0)) { if (sc.timeLeft <= 0) break; continue; }
        // steered moves: play them like a person would (react after a beat, then do the gesture)
        if (sc.aim) {
          const A = sc.aim, k = sc.skill.kind, R = b.w / 2, M = b.h / 2;
          A.simT = (A.simT ?? 0) + dt;
          const spot = () => { const ps = b.live().filter((q) => q.kind === 'normal'); const q = ps[Math.floor(Math.random() * ps.length)] ?? { x: R, y: M }; return q; };
          if (A.simT < (HUMAN ? 0.9 : 0.5)) continue;
          if (k === 'aimTap' || k === 'mash') { if ((A.simN = (A.simN ?? 0) - dt) <= 0) { A.simN = k === 'mash' ? 0.2 : 0.45; const q = spot(); A.down?.(q.x, q.y); A.up?.(q.x, q.y); } continue; }
          if (k === 'tornado') { const q = A.simQ ?? (A.simQ = spot()); A.move?.(q.x, q.y); if (Math.random() < 0.02) A.simQ = null; continue; }
          if (k === 'charge') { if (!A.simH) { A.simH = 1; A.down?.(R, M + R * 0.1); } else if (A.simT > (HUMAN ? 2.4 : 2.0)) A.up?.(R, M + R * 0.1); continue; }
          if (A.simDone) continue;
          A.simDone = 1;
          if (k === 'pickColor') { const c = b.colorCounts(); const col = c.indexOf(Math.max(...c)); const q = b.live().find((p) => p.color === col && p.kind === 'normal') ?? spot(); A.down?.(q.x, q.y); }
          else if (k === 'slashDraw') { A.down?.(R * 0.2, M); for (let i = 1; i <= 12; i++) A.move?.(R * 0.2 + i * R * 0.13, M + Math.sin(i) * R * 0.3); A.up?.(R * 1.8, M); }
          else if (k === 'lasso') { A.down?.(R + R * 0.6, M); for (let i = 1; i <= 24; i++) A.move?.(R + Math.cos(i / 24 * 6.28) * R * 0.6, M + Math.sin(i / 24 * 6.28) * R * 0.6); A.up?.(R + R * 0.6, M); }
          else if (k === 'swipeBeam') { A.simDone = 0; if ((A.simN = (A.simN ?? 0) - dt) <= 0) { A.simN = 0.6; const a = Math.random() * 3.14; A.down?.(R, M); A.up?.(R + Math.cos(a) * R * 0.5, M + Math.sin(a) * R * 0.5); } }
          else A.down?.(R, M);
          continue;
        }
        if ((next -= dt) > 0) continue;
        next = HUMAN ? 1.0 + Math.random() * 0.6 : 0.55 + Math.random() * 0.35; // HUMAN: a casual player's pace
        if (b.tapPop) next = 0.25 + Math.random() * 0.1; // during tap skills people tap fast
        const sk = b.pieces.find((q) => q.kind === 'skill' && q.state === 'live' && b.onBoard(q));
        if (sk) { b.pointerDown(sk.x, sk.y); b.pointerUp(); skills++; continue; }
        const bomb = b.pieces.find((q) => (q.kind === 'bomb' || q.kind === 'mega') && q.state === 'live' && b.onBoard(q));
        if (bomb && Math.random() < 0.5) { b.pointerDown(bomb.x, bomb.y); bombs++; continue; }
        let grp = b.bestGroup();
        if (lastFailed) {
          // after a failed trace, try some other group like a person would
          const live = b.pieces.filter((q) => q.linkable && b.onBoard(q));
          for (let t = 0; t < 30; t++) { const g2 = b.groupOf(live[Math.floor(Math.random() * live.length)]); if (g2.length >= 3) { grp = g2; break; } }
        }
        if (grp.length < 3) { idleN++; continue; }
        if (b.tapPop) { b.pointerDown(grp[0].x, grp[0].y); b.pointerUp(); continue; }
        // trace a path through the group (greedy walk over adjacent members)
        const want = HUMAN ? Math.min(grp.length, 3 + Math.floor(Math.random() * Math.random() * 8)) : Math.random() < 0.6 ? grp.length : 3 + Math.floor(Math.random() * Math.max(1, grp.length - 2));
        // try every start, greedy walk preferring the neighbor with the fewest onward options; keep the longest
        let path = [];
        for (const start of grp) {
          const pth = [start]; const used = new Set(pth);
          while (pth.length < want) {
            const last = pth[pth.length - 1];
            const cands = grp.filter((q) => !used.has(q) && b.adjacent(q, last));
            if (!cands.length) break;
            cands.sort((x, y) => grp.filter((q) => !used.has(q) && q !== x && b.adjacent(q, x)).length - grp.filter((q) => !used.has(q) && q !== y && b.adjacent(q, y)).length);
            used.add(cands[0]); pth.push(cands[0]);
          }
          if (pth.length > path.length) path = pth;
          if (path.length >= want) break;
        }
        if (path.length < 3) continue;
        b.pointerDown(path[0].x, path[0].y);
        for (const q of path.slice(1)) b.pointerMove(q.x, q.y);
        const got = b.chain.length;
        lastFailed = got < 3;
        if (got < 3 && fails.length < 6) fails.push({ want: path.length, got, first: [Math.round(path[0].x), Math.round(path[0].y)], st0: path[0].state, kinds: path.map((q) => q.kind).join(''), d01: Math.round(Math.hypot(path[0].x - path[1].x, path[0].y - path[1].y)), r: Math.round(path[0].r), inp: b.inputEnabled, ph: sc.phase, tap: b.tapPop });
        b.pointerUp();
        chains++;
      }
      const st = {}; for (const q of b.pieces) { const k = q.kind + ':' + q.state + ':' + (b.onBoard(q) ? 'in' : 'out'); st[k] = (st[k] ?? 0) + 1; } return { idle: idleN, fails, st, best: b.bestGroup().length, input: b.inputEnabled, ys: b.pieces.slice(0, 6).map((q) => Math.round(q.y)), score: Math.round(sc.committed), coins: sc.coinsEarned, chains, skills, bombs, maxChain: sc.maxChain, fever: sc.feverCount };
    }, HUMAN);
    out[id].push(res);
    await p.close();
  }
  const s = out[id].map((x) => x.score);
  const avg = s.reduce((a, c) => a + c, 0) / s.length;
  for (const x of out[id]) if (x.chains < 70) console.log("  short:", JSON.stringify(x).slice(0, 1500)); console.log(`${id.padEnd(13)} avg=${Math.round(avg).toString().padStart(9)} runs=${s.join(',')} skills=${out[id].map((x) => x.skills).join(',')} chains=${out[id].map((x) => x.chains).join(',')} fever=${out[id].map((x) => x.fever).join(',')} coins=${out[id].map((x) => x.coins).join(',')}`);
}
await b.close();
