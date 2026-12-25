import { loadLex } from './lib.mjs'; import { compose } from '../engine/morph.js';
const lex = loadLex(() => {});
for (const t of process.argv.slice(2)) try {
  const r = compose(lex, t); console.log(r.text); console.log('  ' + r.tokens.filter(x => !x.punct).map(x => `${x.surface}[${x.gloss}]`).join(' '));
} catch (e) { console.log('✗', e.message); }
