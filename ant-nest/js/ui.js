// パネル・上の数字・お知らせ
import { BUILDINGS, PERKS, ACHIEVEMENTS, SPECIES, RESEARCH } from './data.js';
import * as G from './game.js';
import { CHAMBER_NAME } from './nest.js';

const $ = (id) => document.getElementById(id);
const fmt = G.fmt;

export class UI {
  constructor(game) {
    this.g = game; // { s, world, save(), reset(), importSave() }
    this.tab = 'build';
    this.items = new Map();
    this.bindTabs();
    this.bindMisc();
  }
  get s() { return this.g.s; }

  bindTabs() {
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      this.tab = b.dataset.tab;
      for (const x of $('tabs').children) x.classList.toggle('on', x === b);
      for (const p of document.querySelectorAll('#tab-body section')) p.classList.toggle('on', p.dataset.pane === this.tab);
      if ($('panel').classList.contains('closed')) { $('panel').classList.remove('closed'); window.__layoutPads?.(); }
      this.refresh(true);
    });
    $('panel-toggle').addEventListener('click', () => {
      $('panel').classList.toggle('closed');
      window.__layoutPads?.();
    });
  }
  isMobile() { return window.innerWidth <= 760; }

  bindMisc() {
    $('auto-build').addEventListener('change', (e) => { this.s.settings.autoBuild = e.target.checked; });
    $('auto-upg').addEventListener('change', (e) => { this.s.settings.autoUpg = e.target.checked; });
    $('quality').addEventListener('change', (e) => { this.s.settings.quality = +e.target.value; this.g.world.quality = +e.target.value; });
    $('btn-save').addEventListener('click', () => { this.g.save(); this.toast('保存しました'); });
    $('btn-export').addEventListener('click', () => {
      const txt = btoa(unescape(encodeURIComponent(G.serialize(this.s))));
      this.modal('<h3>書き出し</h3><p class="hint">この文字列を控えておけば、別のブラウザでも続きから遊べます。</p><textarea readonly>' + txt + '</textarea>',
        [['閉じる', null]]);
      const ta = document.querySelector('#modal textarea'); ta.focus(); ta.select();
    });
    $('btn-import').addEventListener('click', () => {
      this.modal('<h3>読み込み</h3><p class="hint">書き出した文字列を貼りつけてください。今の巣は上書きされます。</p><textarea id="imp"></textarea>', [
        ['読み込む', () => {
          try { this.g.importSave(decodeURIComponent(escape(atob($('imp').value.trim())))); this.toast('読み込みました'); }
          catch (err) { this.toast('読み込めませんでした: ' + err.message); }
        }, 'primary'],
        ['やめる', null],
      ]);
    });
    $('btn-reset').addEventListener('click', () => {
      this.modal('<h3>はじめから</h3><p>遺伝子も実績も、すべて消えます。本当によいですか?</p>', [
        ['消してはじめる', () => this.g.reset(), 'danger'], ['やめる', null],
      ]);
    });
    $('btn-prestige').addEventListener('click', () => {
      const p = G.pendingGenes(this.s);
      this.modal(`<h3>🪽 結婚飛行</h3><p>新しい女王が飛び立ち、新しい巣をはじめます。<br>
        遺伝子 <b>+${fmt(p)}</b>(生産 +${fmt(p * (1 + 0.5 * G.perk(this.s, 'gene')))}%)を受け継ぎます。</p>
        <p class="hint">施設・強化・研究・食料・アリはリセットされます。遺伝子・永久強化・実績・アリの種類は残ります。</p>`, [
        ['飛び立つ', () => { this.g.doPrestige(); }, 'primary'], ['まだ', null],
      ]);
    });
    // リストのクリックはまとめて受ける(中身を書き換えてもクリックが消えないように)
    $('tab-body').addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el || el.disabled) return;
      const [act, id] = el.dataset.act.split(':');
      const s = this.s;
      let ok = false;
      if (act === 'b') ok = G.buyBuilding(s, +id);
      else if (act === 'u') ok = G.buyUpgrade(s, id);
      else if (act === 'r') ok = G.buyResearch(s, id);
      else if (act === 'p') ok = G.buyPerk(s, id);
      else if (act === 'sp') ok = G.setSpecies(s, +id);
      if (ok) { this.g.world.respecies?.(s); this.refresh(true); }
    });
    // ツールチップ
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return; // タッチでは出さない
      const el = e.target.closest('[data-tip]');
      if (!el) { $('tip').hidden = true; return; }
      $('tip').innerHTML = el.dataset.tip;
      $('tip').hidden = false;
      const r = el.getBoundingClientRect();
      const t = $('tip');
      t.style.left = Math.max(4, Math.min(window.innerWidth - 250, r.left - 60)) + 'px';
      t.style.top = (r.top > 120 ? r.top - t.offsetHeight - 6 : r.bottom + 6) + 'px';
    });
  }

  // ---- お知らせ ----
  toast(msg, cls = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.innerHTML = msg;
    $('toasts').prepend(el);
    setTimeout(() => el.classList.add('gone'), 4200);
    setTimeout(() => el.remove(), 5000);
    while ($('toasts').children.length > 5) $('toasts').lastChild.remove();
  }
  modal(html, buttons) {
    $('modal-body').innerHTML = html;
    const bx = $('modal-btns');
    bx.innerHTML = '';
    for (const [label, fn, cls] of buttons) {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
      b.onclick = () => { $('modal').hidden = true; fn?.(); };
      bx.appendChild(b);
    }
    $('modal').hidden = false;
  }
  showTipAt(html, x, y) {
    const t = $('tip');
    t.innerHTML = html; t.hidden = false;
    t.style.left = Math.min(window.innerWidth - 250, x + 10) + 'px';
    t.style.top = Math.max(4, y - 50) + 'px';
    clearTimeout(this._tipT);
    this._tipT = setTimeout(() => { t.hidden = true; }, 2500);
  }

  // ---- 上の数字 ----
  hud() {
    const s = this.s, r = G.rates(s);
    $('hud-food').textContent = fmt(s.food);
    $('hud-rate').textContent = `${fmt(r.total, 1)} / 秒`;
    $('hud-ants').textContent = fmt(s.ants);
    $('hud-cap').textContent = `定員 ${fmt(r.capacity)}`;
    $('hud-brood').textContent = fmt(s.brood);
    $('hud-rooms').textContent = s.chambers.length;
    $('hud-dig').textContent = s.chambers.length >= G.MAX_CHAMBERS ? '部屋(最大)'
      : `部屋 · 掘削 ${Math.floor((s.digProgress / r.nextDig) * 100)}%`;
    $('hud-genes-box').hidden = s.genesEarned === 0 && G.pendingGenes(s) === 0;
    $('hud-genes').textContent = fmt(s.genes) + (G.pendingGenes(s) ? ` (+${fmt(G.pendingGenes(s))})` : '');
    const fr = s.clock < s.frenzyUntil;
    $('hud-frenzy').hidden = !fr;
    if (fr) $('hud-frenzy-t').textContent = Math.ceil(s.frenzyUntil - s.clock) + '秒';
    const vis = this.g.world.agents.length;
    $('hud-scale').textContent = s.ants > vis + 1 ? `画面のアリ1匹 ≒ ${fmt(s.ants / Math.max(1, vis), 1)}匹` : '';
  }

  // ---- パネル ----
  // 要素はidごとに作り置きして、中身だけ書き換える
  item(container, key, make) {
    let el = this.items.get(key);
    if (!el) { el = make(); this.items.set(key, el); }
    if (el.parentNode !== container) container.appendChild(el);
    return el;
  }
  btnItem(container, key, act) {
    return this.item(container, key, () => {
      const b = document.createElement('button');
      b.className = 'item';
      b.dataset.act = act;
      b.innerHTML = '<span class="i"></span><span class="n"></span><span class="c"></span><span class="d"></span>';
      return b;
    });
  }
  setItem(el, icon, name, cost, desc, can, extra) {
    const [i, n, c, d] = el.children;
    if (i.textContent !== icon) i.textContent = icon;
    if (n.innerHTML !== name) n.innerHTML = name;
    if (c.innerHTML !== cost) c.innerHTML = cost;
    if (d.innerHTML !== desc) d.innerHTML = desc;
    el.disabled = !can;
    el.classList.toggle('can', can);
    if (extra) el.dataset.tip = extra;
  }
  prune(container, keep) {
    for (const ch of [...container.children]) if (!keep.has(ch)) ch.remove();
  }

  refresh(force) {
    const s = this.s;
    this.hud();
    this.badges();
    const t = this.tab;
    if ($('panel').classList.contains('closed') && !force) return;
    if (t === 'build') this.paneBuild();
    else if (t === 'upg') this.paneUpg();
    else if (t === 'res') this.paneRes();
    else if (t === 'evo') this.paneEvo();
    else if (t === 'ach') this.paneAch();
    else if (t === 'stats') this.paneStats();
  }

  badges() {
    const s = this.s;
    const set = (tab, n) => {
      const i = document.querySelector(`#tabs [data-tab="${tab}"] i`);
      i.textContent = n; i.classList.toggle('show', n > 0);
    };
    const upg = G.availableUpgrades(s);
    set('upg', G.hasRes(s, 'autoupg') && s.settings.autoUpg ? 0 : upg.filter((u) => u.cost <= s.food).length);
    set('res', G.availableResearch(s).filter((r) => r.cost <= s.food).length);
    const perkCan = PERKS.filter((p) => G.perk(s, p.id) < p.max && G.perkCost(p, G.perk(s, p.id)) <= s.genes).length;
    set('evo', (G.pendingGenes(s) >= Math.max(1, s.genesEarned * 0.5) ? 1 : 0) + perkCan);
  }

  paneBuild() {
    const s = this.s, r = G.rates(s);
    $('auto-build-row').hidden = !G.hasRes(s, 'autobuild');
    $('auto-build').checked = s.settings.autoBuild;
    $('build-hint').hidden = s.totalFood > 2000;
    const box = $('list-build');
    const keep = new Set();
    BUILDINGS.forEach((b, i) => {
      if (!G.buildingVisible(s, i)) return;
      const el = this.btnItem(box, 'b' + i, 'b:' + i);
      keep.add(el);
      const n = G.bcount(s, b.id);
      const cost = G.buildingCost(s, i);
      const each = n ? r.bprod[i] / n : b.prod * r.bmul[i] * r.global;
      const tip = `<b>${b.icon} ${b.name}</b><br>${b.desc}<br>1つ: ${fmt(each, 1)}/秒 ・ 全部: ${fmt(r.bprod[i], 1)}/秒<br>働き手 ${b.crew}匹/1つ${b.cap ? ` ・ 定員 +${b.cap}` : ''}`
        + (r.syn[i] ? `<br>相乗効果 +${Math.round(r.syn[i] * 100)}%` : '');
      this.setItem(el, b.icon, `${b.name} <small style="opacity:.6">×${n}</small>`, `🍞${fmt(cost)}`,
        `${fmt(each, 1)}/秒 ・ 働き手${b.crew}${n ? ` ・ 合計 ${fmt(r.bprod[i], 1)}/秒` : ''}`, s.food >= cost, tip);
    });
    this.prune(box, keep);
    if (r.eff < 1) {
      $('build-hint').hidden = false;
      $('build-hint').textContent = `働き手が足りません(必要 ${fmt(r.crew)}匹)。施設の効率 ${Math.round(r.eff * 100)}%。女王がアリを増やすのを待ちましょう。`;
    }
  }

  paneUpg() {
    const s = this.s;
    $('auto-upg-row').hidden = !G.hasRes(s, 'autoupg');
    $('auto-upg').checked = s.settings.autoUpg;
    const box = $('list-upg');
    const keep = new Set();
    const list = G.availableUpgrades(s).slice(0, 30);
    for (const u of list) {
      const el = this.btnItem(box, 'u' + u.id, 'u:' + u.id);
      keep.add(el);
      this.setItem(el, u.icon, u.name, `🍞${fmt(u.cost)}`, u.desc, s.food >= u.cost);
    }
    this.prune(box, keep);
    $('upg-empty').hidden = list.length > 0;
    const owned = $('list-upg-owned');
    if (owned.childElementCount !== s.upgrades.length) {
      owned.innerHTML = s.upgrades.map((id) => {
        const u = G.UPG_BY_ID[id];
        return u ? `<span data-tip="<b>${u.name}</b><br>${u.desc}">${u.icon}</span>` : '';
      }).join('');
      $('upg-owned-n').textContent = `${s.upgrades.length}`;
    }
  }

  paneRes() {
    const s = this.s;
    const box = $('list-res');
    const keep = new Set();
    for (const r of G.availableResearch(s)) {
      const el = this.btnItem(box, 'r' + r.id, 'r:' + r.id);
      keep.add(el);
      this.setItem(el, r.icon, r.name, `🍞${fmt(r.cost)}`, r.desc, s.food >= r.cost);
    }
    this.prune(box, keep);
    const nx = G.nextLockedResearch(s);
    const req = nx?.req;
    $('res-next').textContent = !nx ? (keep.size ? '' : 'すべての研究を終えました。')
      : `次の研究「${nx.name}」は ${req.ants ? `働きアリ ${fmt(req.ants)}匹` : `食料を合計 ${fmt(req.totalFood)}`} で現れます。`;
    const owned = $('list-res-owned');
    if (owned.childElementCount !== s.research.length) {
      owned.innerHTML = s.research.map((id) => {
        const r = RESEARCH.find((x) => x.id === id);
        return r ? `<span data-tip="<b>${r.name}</b><br>${r.desc}">${r.icon}</span>` : '';
      }).join('');
    }
  }

  paneEvo() {
    const s = this.s;
    const pend = G.pendingGenes(s);
    $('evo-genes').textContent = fmt(s.genes);
    $('evo-pending').textContent = fmt(pend);
    $('gene-pct').textContent = `+${1 + 0.5 * G.perk(s, 'gene')}%`;
    $('evo-next').textContent = `次の遺伝子まで 食料 ${fmt(G.foodForNextGene(s))}(これまでの合計 ${fmt(s.allTimeFood)})`;
    $('btn-prestige').disabled = pend < 1;
    const box = $('list-perk');
    const keep = new Set();
    for (const p of PERKS) {
      const l = G.perk(s, p.id);
      const el = this.btnItem(box, 'p' + p.id, 'p:' + p.id);
      keep.add(el);
      const max = l >= p.max;
      const c = G.perkCost(p, l);
      this.setItem(el, p.icon, `${p.name} <small style="opacity:.6">${l}/${p.max}</small>`, max ? '最大' : `🧬${fmt(c)}`, p.desc(l), !max && s.genes >= c);
    }
    this.prune(box, keep);
    const sp = $('list-species');
    const unlocked = G.speciesUnlocked(s);
    const key = `${unlocked}|${s.species}|${Object.keys(this.g.world.sprites).length}`;
    if (sp.dataset.key !== key) {
      sp.dataset.key = key;
      sp.innerHTML = '';
      SPECIES.forEach((x, i) => {
        const d = document.createElement('button');
        d.className = 'sp' + (i === s.species ? ' on' : '') + (i >= unlocked ? ' locked' : '');
        if (i < unlocked) d.dataset.act = 'sp:' + i;
        else d.disabled = true;
        const cv = document.createElement('canvas');
        cv.width = 144; cv.height = 96;
        const im = this.g.world.sprites[x.sprite];
        const g = cv.getContext('2d');
        g.imageSmoothingEnabled = false;
        if (i >= unlocked) g.filter = 'brightness(0)';
        if (im) g.drawImage(im.img, im.fw, 0, im.fw, im.fh, 6, 0, 132, 132 * im.fh / im.fw);
        else { g.font = '60px serif'; g.fillText('🐜', 40, 70); }
        d.appendChild(cv);
        d.insertAdjacentHTML('beforeend', i < unlocked ? `<b>${x.name}</b>${x.trait}` : `<b>???</b>転生${i}回で解放`);
        sp.appendChild(d);
      });
    }
  }

  paneAch() {
    const s = this.s;
    $('ach-sum').textContent = `${s.achievements.length} / ${ACHIEVEMENTS.length} ・ 生産 +${s.achievements.length}%`;
    const box = $('list-ach');
    if (box.dataset.n !== String(s.achievements.length)) {
      box.dataset.n = s.achievements.length;
      box.innerHTML = ACHIEVEMENTS.map((a) => {
        const got = s.achievements.includes(a.id);
        return `<div class="ach${got ? '' : ' locked'}" data-tip="<b>${got ? a.name : '???'}</b><br>${a.desc}">${a.icon}</div>`;
      }).join('');
    }
  }

  paneStats() {
    const s = this.s, r = G.rates(s);
    $('quality').value = String(s.settings.quality ?? 1);
    const counts = {};
    for (const c of s.chambers) counts[c.t] = (counts[c.t] ?? 0) + 1;
    const rows = [
      ['食料/秒', fmt(r.total, 1)],
      ['うち 働きアリの採餌', fmt(r.forage, 1)],
      ['全体の倍率', '×' + r.global.toFixed(2)],
      ['働きアリ', `${fmt(s.ants)} / 定員 ${fmt(r.capacity)}`],
      ['施設で働くアリ', `${fmt(Math.min(s.ants, r.crew))}(必要 ${fmt(r.crew)})`],
      ['女王', `${r.queens}匹 ・ 産卵 ${r.layRate.toFixed(2)}個/秒`],
      ['卵が育つまで', `${r.devTime.toFixed(1)}秒`],
      ['部屋', Object.entries(counts).map(([k, v]) => `${CHAMBER_NAME[k]}${v}`).join(' ')],
      ['この巣の食料合計', fmt(s.totalFood)],
      ['これまでの食料合計', fmt(s.allTimeFood)],
      ['生まれたアリ', fmt(s.stats.born)],
      ['大物の獲物', fmt(s.stats.prey)],
      ['転生', `${s.prestiges}回`],
      ['この巣の時間', G.fmtTime(s.stats.runTime)],
      ['遊んだ時間', G.fmtTime(s.stats.playTime)],
      ['オフライン効率', `${Math.round(G.offlineParams(s).eff * 100)}%(最大 ${G.offlineParams(s).capSec / 3600}時間)`],
    ];
    $('stats-list').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  }
}
