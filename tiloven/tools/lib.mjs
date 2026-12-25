import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Lexicon } from '../engine/morph.js';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function loadEntries(onError = m => { throw new Error(m); }) {
  const dir = path.join(ROOT, 'data/lexicon'), out = [], ids = new Map();
  for (const f of readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort()) {
    readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((l, i) => {
      if (!l.trim()) return; const at = `data/lexicon/${f}:${i + 1}`; let e;
      try { e = JSON.parse(l); } catch (x) { return onError(`${at} JSON: ${x.message}`); }
      if (ids.has(e.id)) return onError(`${at} id「${e.id}」は ${ids.get(e.id)} にもある`);
      ids.set(e.id, at); e._at = at; out.push(e);
    });
  }
  return out;
}
export const loadLex = onError => new Lexicon(loadEntries(onError));
export function loadJson(sub) {
  const dir = path.join(ROOT, 'data', sub); if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => ({ at: `data/${sub}/${f}`, data: JSON.parse(readFileSync(path.join(dir, f), 'utf8')) }));
}
