// 從自我對弈中挑課程範例局面（奇偶、節奏、終盤），印出 rows 與精算結果，手動貼進 data.js。
const E = require('../engine.js');
let seed = +process.argv[2] || 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
const N = s => E.name(s);
function regions(b) {
  const seen = new Set(), out = [];
  for (const s of E.SQ) {
    if (b[s] !== 0 || seen.has(s)) continue;
    const reg = [], q = [s]; seen.add(s);
    while (q.length) { const t = q.pop(); reg.push(t); for (const d of [-11, -10, -9, -1, 1, 9, 10, 11]) { const u = t + d; if (b[u] === 0 && !seen.has(u)) { seen.add(u); q.push(u); } } }
    out.push(reg);
  }
  return out;
}
function game(stopAt) {
  let b = E.start(), p = 1;
  while (E.emptiesOf(b) > stopAt) {
    const ms = E.moves(b, p); if (!ms.length) { p = 3 - p; if (!E.moves(b, p).length) return null; continue; }
    const e = E.emptiesOf(b);
    const m = e > 54 ? ms[Math.floor(rnd() * ms.length)] : E.bestMove(b, p, { depth: 3, noise: 10 + rnd() * 20 }).move;
    b = E.after(b, m, p).board; p = 3 - p;
  }
  return { b, p };
}
const want = process.argv[3] || 'parity';
for (let g = 0; g < 3000; g++) {
  const e0 = want === 'tempo' ? 14 : want === 'endgame' ? 12 : 10;
  const r = game(e0); if (!r) continue;
  const { b, p } = r;
  const ms = E.moves(b, p); if (ms.length < 3) continue;
  const res = E.analyze(b, p, { exactAt: 64 });
  const regs = regions(b), regOf = s => regs.find(x => x.includes(s));
  const best = res[0], sec = res[1];
  let ok = false;
  if (want === 'parity') ok = regs.length >= 3 && regOf(best.move).length % 2 === 1 && res.slice(1).every(x => regOf(x.move).length % 2 === 0 || x.score < best.score - 6) && sec.score <= best.score - 6 && best.score >= 0 && best.score <= 12 && sec.score < 0;
  if (want === 'tempo') {
    // 最佳手讓對手只能下 X/C 位或停手
    const nb = E.after(b, best.move, p).board, om = E.moves(nb, 3 - p);
    ok = om.length >= 1 && om.every(m => E.XSQ[m] !== undefined || E.CSQ[m] !== undefined) && best.score - sec.score >= 8 && best.score > 0 && sec.score <= 0;
  }
  if (want === 'endgame') ok = best.score >= 0 && best.score <= 10 && sec.score < 0 && res.length >= 4 && !E.CORNERS.includes(best.move);
  if (!ok) continue;
  console.log(JSON.stringify(E.toRows(b)), 'toMove', p === 1 ? 'x' : 'o');
  console.log(res.map(x => N(x.move) + ':' + x.score + '(r' + regOf(x.move).length + ')').join(' '));
  console.log('regions', regs.map(x => x.map(N).join(',')).join(' | '));
  break;
}
