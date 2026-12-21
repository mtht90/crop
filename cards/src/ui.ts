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
    $('startBtn').hidden = !ready;
  },
  hideTitle() {
    $('title').hidden = true;
  },
  /** CPUの名札(画面上の位置は毎フレーム更新) */
  tags(list: { name: string; x: number; y: number; count: number; out: boolean; turn: boolean; visible: boolean }[]) {
    const box = $('tags');
    while (box.children.length < list.length) {
      const d = document.createElement('div');
      d.className = 'tag';
      d.innerHTML = '<b></b><span></span>';
      box.appendChild(d);
    }
    list.forEach((t, i) => {
      const d = box.children[i] as HTMLElement;
      d.hidden = !t.visible;
      d.style.transform = `translate(${t.x}px, ${t.y}px) translate(-50%, -100%)`;
      d.classList.toggle('turn', t.turn);
      d.classList.toggle('out', t.out);
      (d.children[0] as HTMLElement).textContent = t.name;
      (d.children[1] as HTMLElement).textContent = t.out ? 'あがり' : `${t.count}枚`;
    });
  },
  myCount(n: number, out: boolean) {
    $('mine').textContent = out ? 'あなた：あがり' : `あなたの手札：${n}枚`;
  },
  result(rows: { place: string; name: string; me: boolean; lose: boolean }[], title: string) {
    $('resultTitle').textContent = title;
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
  el: $,
};
