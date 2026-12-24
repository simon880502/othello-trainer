// 檢查課程棋盤：標註的手必須合法；印出每手翻子數、對手行動力、引擎評估
global.window = {};
require('../data.js');
const E = require('../engine.js');
let bad = 0;
for (const L of window.LESSONS) {
  for (const [i, bd] of (L.boards || []).entries()) {
    const b = E.fromRows(bd.rows);
    if (bd.rows.some(r => r.length !== 8) || bd.rows.length !== 8) { console.log('BAD rows', L.id, i); bad++; }
    if (!bd.toMove) continue;
    const p = bd.toMove === 'x' ? 1 : 2;
    const ms = E.moves(b, p).map(E.name);
    for (const k of Object.keys(bd.moves || {})) if (!ms.includes(k)) { console.log('ILLEGAL keyed move', L.id, i, k); bad++; }
    const e = E.emptiesOf(b);
    const an = E.analyze(b, p, bd.exact ? { exactAt: 64 } : { depth: 8 });
    console.log(`${L.id}#${i} ${bd.toMove} e=${e}:`, an.map(a => { const f = E.after(b, a.move, p); return `${E.name(a.move)}(${a.score.toFixed(0)} f${f.flipped.length} om${E.mobility(f.board, 3 - p)})`; }).join(' '));
  }
  for (const op of L.openings || []) {
    let b = E.start(), p = 1;
    for (const m of op.moves.split(' ')) { const s = E.parse(m); if (!E.isLegal(b, s, p)) { console.log('ILLEGAL opening', op.name, m); bad++; break; } b = E.after(b, s, p).board; p = 3 - p; }
  }
}
for (const T of window.TERMS) if (T.rows && (T.rows.length !== 8 || T.rows.some(r => r.length !== 8))) { console.log('BAD term rows', T.t); bad++; }
console.log(bad ? `${bad} problems` : 'all ok');
process.exit(bad ? 1 : 0);
