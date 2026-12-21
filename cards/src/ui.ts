// 画面の上に重ねる文字とボタン(DOM)

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export const ui = {
  say(text: string, tone: 'normal' | 'turn' | 'warn' = 'normal') {
    const m = $('msg');
    m.textContent = text;
    m.dataset.tone = tone;
    m.hidden = !text;
  },
  loading(text: string) {
    $('loadText').textContent = text;
  },
  showStart(ready: boolean) {
    $('loading').hidden = ready;
    $('choose').hidden = !ready;
  },
  hideTitle() {
    $('title').hidden = true;
  },
  showTitle() {
    $('title').hidden = false;
  },
  /** CPUの名札(画面上の位置は毎フレーム更新) */
  tags(list: { name: string; x: number; y: number; sub: string; badge?: string; out: boolean; turn: boolean; visible: boolean }[]) {
    const box = $('tags');
    while (box.children.length < list.length) {
      const d = document.createElement('div');
      d.className = 'tag';
      d.innerHTML = '<b></b><span></span><i></i>';
      box.appendChild(d);
    }
    list.forEach((t, i) => {
      const d = box.children[i] as HTMLElement;
      d.hidden = !t.visible;
      d.style.transform = `translate(${t.x}px, ${t.y}px) translate(-50%, -100%)`;
      d.classList.toggle('turn', t.turn);
      d.classList.toggle('out', t.out);
      (d.children[0] as HTMLElement).textContent = t.name;
      (d.children[1] as HTMLElement).textContent = t.sub;
      const b = d.children[2] as HTMLElement;
      b.textContent = t.badge ?? '';
      b.hidden = !t.badge;
    });
  },
  mine(text: string) {
    const m = $('mine');
    if (m.textContent !== text) m.textContent = text;
  },
  result(rows: { place: string; name: string; me: boolean; lose: boolean }[], title: string, opts: { again?: string; note?: string; compact?: boolean } = {}) {
    $('resultTitle').textContent = title;
    // ポーカーは卓のカードが見えるよう、小さく端に出す
    $('result').classList.toggle('compact', !!opts.compact);
    $('againBtn').textContent = opts.again ?? 'もう一度';
    $('resultNote').textContent = opts.note ?? '';
    $('resultNote').hidden = !opts.note;
    $('resultList').innerHTML = '';
    for (const r of rows) {
      const li = document.createElement('li');
      li.className = (r.me ? 'me ' : '') + (r.lose ? 'lose' : '');
      const a = document.createElement('span');
      a.textContent = r.place;
      const b = document.createElement('span');
      b.textContent = r.name;
      li.append(a, b);
      $('resultList').appendChild(li);
    }
    $('result').hidden = false;
  },
  hideResult() {
    $('result').hidden = true;
  },
  /** ポーカーであなたの番: ボタンを出して、選ばれた動きを返す */
  ask(o: { toCall: number; pot: number; minTo: number; maxTo: number; bet: number; canRaise: boolean; opening: boolean }): Promise<{ kind: 'fold' } | { kind: 'call' } | { kind: 'raise'; to: number }> {
    const box = $('actions');
    const range = $<HTMLInputElement>('raiseRange');
    const amt = $('raiseAmt');
    const fold = $<HTMLButtonElement>('foldBtn'), call = $<HTMLButtonElement>('callBtn'), raise = $<HTMLButtonElement>('raiseBtn');
    call.textContent = o.toCall > 0 ? (o.toCall >= o.maxTo - o.bet ? `オールイン ${o.toCall}` : `コール ${o.toCall}`) : 'チェック';
    fold.textContent = 'フォールド';
    fold.disabled = o.toCall <= 0; // チェックできるときに降りる必要はない
    const raising = o.canRaise && o.maxTo > o.bet + o.toCall;
    // 額を選ぶ欄は、レイズを押したときだけ開く(画面をふさがないように)
    let open = false;
    $('raiseRow').hidden = true;
    raise.hidden = !raising;
    const step = 10;
    range.min = String(o.minTo);
    range.max = String(o.maxTo);
    range.step = String(step);
    range.value = String(o.minTo);
    const verb = o.opening ? 'ベット' : 'レイズ';
    const paint = () => {
      const v = Number(range.value);
      amt.textContent = v >= o.maxTo ? 'オールイン' : `${v}`;
      raise.textContent = !open ? `${verb}…` : v >= o.maxTo ? `オールイン ${o.maxTo}` : `${verb} ${v}`;
    };
    range.oninput = paint;
    paint();
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-p]')) {
      b.onclick = () => {
        const p = b.dataset.p!;
        const to = p === 'all' ? o.maxTo : Math.round((o.bet + o.toCall + Number(p) * (o.pot + o.toCall)) / step) * step;
        range.value = String(Math.max(o.minTo, Math.min(o.maxTo, to)));
        paint();
      };
    }
    box.hidden = false;
    return new Promise((resolve) => {
      const done = (a: { kind: 'fold' } | { kind: 'call' } | { kind: 'raise'; to: number }) => {
        box.hidden = true;
        fold.onclick = call.onclick = raise.onclick = null;
        resolve(a);
      };
      fold.onclick = () => done({ kind: 'fold' });
      call.onclick = () => done({ kind: 'call' });
      raise.onclick = () => {
        if (!open) {
          open = true;
          $('raiseRow').hidden = false;
          paint();
          return;
        }
        done({ kind: 'raise', to: Number(range.value) });
      };
    });
  },
  hideActions() {
    for (const id of ['actions', 'bjBet', 'bjAct']) $(id).hidden = true;
  },
  /** ブラックジャック: 賭ける額を選ぶ */
  bjBet(o: { stack: number; last: number; min: number; max: number }): Promise<number> {
    const box = $('bjBet');
    const amt = $('bjAmt');
    const deal = $<HTMLButtonElement>('bjDeal');
    let v = Math.max(o.min, Math.min(o.max, o.last));
    const paint = () => {
      amt.textContent = String(v);
      deal.disabled = v < o.min;
      deal.textContent = `${v} 点で配る`;
    };
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-add]')) {
      b.onclick = () => {
        v = Math.min(o.max, v + Number(b.dataset.add));
        paint();
      };
    }
    $('bjClear').onclick = () => {
      v = o.min;
      paint();
    };
    $('bjMax').onclick = () => {
      v = o.max;
      paint();
    };
    paint();
    box.hidden = false;
    return new Promise((resolve) => {
      deal.onclick = () => {
        box.hidden = true;
        deal.onclick = null;
        resolve(v);
      };
    });
  },
  /** ブラックジャック: ヒット・スタンド・ダブル・スプリット */
  bjAct(o: { canDouble: boolean; canSplit: boolean }): Promise<'hit' | 'stand' | 'double' | 'split'> {
    const box = $('bjAct');
    $('bjDouble').hidden = !o.canDouble;
    $('bjSplit').hidden = !o.canSplit;
    box.hidden = false;
    return new Promise((resolve) => {
      const ids = { bjHit: 'hit', bjStand: 'stand', bjDouble: 'double', bjSplit: 'split' } as const;
      for (const [id, mv] of Object.entries(ids)) {
        $(id).onclick = () => {
          box.hidden = true;
          for (const k of Object.keys(ids)) $(k).onclick = null;
          resolve(mv);
        };
      }
    });
  },
  el: $,
};
