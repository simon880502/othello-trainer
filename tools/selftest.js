const E = require('../engine.js');
// perft: known 1,4,12,56,244,1396,8200,55092 (depth 1..8, with passes counted as moves)
function perft(b, p, d, passed) {
  if (d === 0) return 1;
  const ms = E.moves(b, p);
  if (!ms.length) { if (passed) return 1; return perft(b, 3 - p, d - 1, true); }
  let n = 0; const st = [];
  for (const s of ms) { const k = E.play(b, s, p, st); n += perft(b, 3 - p, d - 1, false); E.undo(b, s, p, st, k); }
  return n;
}
const b = E.start();
for (let d = 1; d <= 7; d++) console.log('perft', d, perft(b, 1, d, false));
console.log(E.moves(b, 1).map(E.name));
let t = Date.now();
for (const d of [4, 6, 8]) { t = Date.now(); const r = E.bestMove(b, 1, { depth: d }); console.log('depth', d, E.name(r.move), r.score, E.nodes(), Date.now() - t, 'ms'); }
// random game to midgame, test exact solve at 14 empties
let bb = E.start(), p = 1;
while (E.emptiesOf(bb) > 14) { const ms = E.moves(bb, p); if (!ms.length) { p = 3 - p; continue; } const r = E.bestMove(bb, p, { depth: 2, noise: 30 }); bb = E.after(bb, r.move, p).board; p = 3 - p; }
t = Date.now(); console.log('solve14', E.solve(bb, p), E.nodes(), Date.now() - t, 'ms');
t = Date.now(); const an = E.analyze(bb, p, { exactAt: 14 }); console.log('analyze14', an.map(a => E.name(a.move) + ':' + a.score).join(' '), Date.now() - t, 'ms');
