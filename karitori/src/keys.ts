// 操作キーの割り当て。ゲームの中では、いつも元のキーの名前で扱う
import { tr } from './lang';
export const ACTS = {
  up: [tr('前へ'), 'KeyW'], left: [tr('左へ'), 'KeyA'], down: [tr('後ろへ'), 'KeyS'], right: [tr('右へ'), 'KeyD'], run: [tr('走る'), 'ShiftLeft'], crouch: [tr('しゃがむ'), 'ControlLeft'], jump: [tr('ジャンプ'), 'Space'],
  use: [tr('調べる・使う'), 'KeyE'], tool: [tr('道具をえらぶ'), 'KeyQ'], seed: [tr('種をえらぶ'), 'KeyF'], turn: [tr('回す'), 'KeyR'], mail: [tr('メール'), 'KeyM'],
} as const;
export type Act = keyof typeof ACTS;
const all = Object.keys(ACTS) as Act[]; let mine: Partial<Record<Act, string>> = {};
/** 数字と Esc などは、ほかの役目があるので割り当てられない */
export const allowed = (code: string) => !!code && !/^(Escape|Tab|Enter|Digit\d|F\d+|Meta.*|ContextMenu)$/.test(code);
export const codeOf = (a: Act) => mine[a] ?? ACTS[a][1];
/** 押したキーを、元のキーの名前になおす */
export function norm(code: string) {
  const a = all.find((k) => codeOf(k) === code); if (a) return ACTS[a][1]; if (all.some((k) => ACTS[k][1] === code)) return '';
  return code === 'KeyC' || code === 'ControlRight' ? 'ControlLeft' : code === 'ShiftRight' ? 'ShiftLeft' : code;
}
const NAME: Record<string, string> = { ShiftLeft: 'Shift', ShiftRight: tr('右Shift'), ControlLeft: 'Ctrl', ControlRight: tr('右Ctrl'), AltLeft: 'Alt', AltRight: tr('右Alt'), Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backspace: 'BS', CapsLock: 'Caps', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Minus: '-' };
export const label = (code: string) => NAME[code] ?? code.replace(/^Key|^Numpad(?=\d)/, '');
/** 画面に出すキーの絵 */
export const key = (a: Act) => `<kbd data-k="${a}">${label(codeOf(a))}</kbd>`;
/** 割り当てを変える。同じキーを使っていた操作とは、入れかえる */
export function bind(a: Act, code: string) { const was = codeOf(a), other = all.find((k) => k !== a && codeOf(k) === code); mine[a] = code; if (other) mine[other] = was; for (const k of all) if (mine[k] === ACTS[k][1]) delete mine[k]; paint(); return { ...mine }; }
export function setKeys(m: unknown) { mine = {}; if (m && typeof m === 'object') for (const k of all) { const v = (m as Record<string, unknown>)[k]; if (typeof v === 'string' && allowed(v)) mine[k] = v; } if (new Set(all.map(codeOf)).size !== all.length) mine = {}; paint(); }
function paint() { for (const e of document.querySelectorAll<HTMLElement>('kbd[data-k]')) e.textContent = label(codeOf(e.dataset.k as Act)); }
