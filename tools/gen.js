// 產生練習題：自我對弈取局面，用引擎深度搜尋（中盤 depth 8，並用 depth 6 交叉確認）
// 或終盤精算（空格 ≤ EXACT）找出「唯一明顯最佳」的一手，再依特徵分類、寫說明。
// 用法：node tools/gen.js  → 輸出 puzzles.js
const fs = require('fs');
const path = require('path');
const E = require('../engine.js');
const { BLACK, WHITE } = E;

let seed = 20261224;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
const EXACT = 16;
const WANT = { corner: 9, avoidx: 9, quiet: 9, mobility: 9, edge: 7, parity: 9, endgame: 8 };
const have = Object.fromEntries(Object.keys(WANT).map(k => [k, []]));
const N = s => E.name(s).toUpperCase();
const CN = p => p === BLACK ? '黑' : '白';

function feat(b, s, p) {
  const o = 3 - p, a = E.after(b, s, p), nb = a.board;
  const before = new Set(E.moves(b, o).filter(m => E.CORNERS.includes(m)));
  const oppMoves = E.moves(nb, o);
  const givesCorner = oppMoves.filter(m => E.CORNERS.includes(m) && !before.has(m) && !(E.isLegal(b, m, o)));
  const x = E.XSQ[s] !== undefined && b[E.XSQ[s]] === 0;
  const c = E.CSQ[s] !== undefined && b[E.CSQ[s]] === 0;
  return { s, flips: a.flipped.length, oppMob: oppMoves.length, myMob: E.mobility(nb, p), front: E.frontier(nb, p) - E.frontier(b, p),
    givesCorner, x, c, corner: E.CORNERS.includes(s), edge: E.isEdge(s) };
}
// 空格區域（八方向相連）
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
const fmtScore = v => (v > 0 ? '贏 ' + v + ' 子' : v < 0 ? '輸 ' + -v + ' 子' : '平手');

function classify(b, p, res) {
  const best = res[0], second = res[1];
  const F = new Map(res.map(r => [r.move, feat(b, r.move, p)]));
  const fb = F.get(best.move), fs2 = F.get(second.move);
  const all = [...F.values()];
  const greedy = all.slice().sort((a, c) => c.flips - a.flips)[0];
  const minOpp = Math.min(...all.map(f => f.oppMob));
  const avgOpp = all.reduce((t, f) => t + f.oppMob, 0) / all.length;
  const e = E.emptiesOf(b);
  if (best.exact) {
    const regs = regions(b);
    const regOf = s => regs.find(r => r.includes(s));
    const odd = regs.filter(r => r.length % 2 === 1);
    const even = regs.filter(r => r.length % 2 === 0);
    if (regs.length >= 2 && odd.length && even.length && regOf(best.move).length % 2 === 1 && regOf(second.move).length % 2 === 0) return { theme: 'parity', F, regs };
    return { theme: 'endgame', F, regs };
  }
  if (fb.corner) return { theme: 'corner', F };
  // 避開 X/C：最佳手安全，而貪多或次佳是 X/C 位（角還空著）
  const tempt = [greedy, fs2].find(f => f && f !== fb && (f.x || f.c) && res.find(r => r.move === f.s).score < best.score - 20);
  if (!fb.x && !fb.c && !fb.givesCorner.length && tempt) return { theme: 'avoidx', F, tempt };
  if (fb.flips <= 2 && fb.front <= 1 && greedy !== fb && greedy.flips >= fb.flips + 3) return { theme: 'quiet', F, greedy };
  if (fb.oppMob === minOpp && fb.oppMob <= avgOpp - 2 && !fb.x && !fb.c) return { theme: 'mobility', F, avgOpp };
  if (fb.edge && !fb.c && !fb.x) return { theme: 'edge', F };
  return null;
}

function explain(b, p, res, cl) {
  const best = res[0], second = res[1], F = cl.F, fb = F.get(best.move), f2 = F.get(second.move);
  const why2 = [];
  if (f2.givesCorner.length) why2.push(`會讓對手拿到 ${f2.givesCorner.map(N).join('、')} 角`);
  if (f2.x) why2.push('是 X 位（角還空著）');
  else if (f2.c) why2.push('是 C 位（角還空著）');
  if (f2.oppMob > fb.oppMob + 1) why2.push(`對手會有 ${f2.oppMob} 步可走`);
  if (f2.flips >= fb.flips + 3) why2.push(`一次翻 ${f2.flips} 子，牆變厚、自己少了落點`);
  const base = `下 ${N(best.move)}：翻 ${fb.flips} 子，` + (fb.oppMob ? `之後對手有 ${fb.oppMob} 步可走。` : '之後對手無子可下，必須停手。');
  let head = '';
  switch (cl.theme) {
    case 'corner': head = `角是永遠不會被翻回的穩定子，而且能沿邊繼續擴大。${N(best.move)} 現在可以安全取角。`; break;
    case 'avoidx': head = `${N(cl.tempt.s)} 看起來${cl.tempt.flips >= 3 ? '翻得多' : '很自然'}，但它是 ${cl.tempt.x ? 'X' : 'C'} 位，角還空著，容易把角送給對手。${N(best.move)} 是安全的替代手。`; break;
    case 'quiet': head = `安靜手：${N(best.move)} 只翻 ${fb.flips} 子、幾乎不產生新的邊界子；貪多的 ${N(cl.greedy.s)} 翻 ${cl.greedy.flips} 子，反而把落點送給對手。`; break;
    case 'mobility': head = `行動力：${N(best.move)} 讓對手可走的步數降到最少（${fb.oppMob} 步，平均約 ${Math.round(cl.avgOpp)} 步），逼對手下壞棋。`; break;
    case 'edge': head = `邊：${N(best.move)} 在邊上落子而不形成弱點，對手難以從這條邊反擊。`; break;
    case 'parity': {
      const reg = cl.regs.find(r => r.includes(best.move));
      head = `奇偶：空格分成 ${cl.regs.length} 區，${N(best.move)} 所在的區有 ${reg.length} 格（奇數）。先下奇數區，讓自己拿到每一區的最後一手。`; break;
    }
    case 'endgame': head = `終盤精算：剩 ${E.emptiesOf(b)} 格，引擎完整算到底。`; break;
  }
  let tail = '';
  if (best.exact) tail = `完美下法：${N(best.move)} 最後${fmtScore(best.score)}；次佳 ${N(second.move)} 最後${fmtScore(second.score)}。`;
  else tail = `次佳是 ${N(second.move)}` + (why2.length ? '：' + why2.join('，') + '。' : '，引擎評估明顯較差。');
  return head + base + tail;
}

function selfPlayPositions() {
  const out = [];
  let b = E.start(), p = BLACK, passes = 0;
  // 開局前幾手隨機，之後用帶雜訊的淺層搜尋，讓局面多樣
  while (true) {
    const ms = E.moves(b, p);
    if (!ms.length) { if (++passes === 2) break; p = 3 - p; continue; }
    passes = 0;
    const e = E.emptiesOf(b);
    if (e <= 46 && e >= 6) out.push({ b: b.slice(), p });
    let m;
    if (e > 54) m = ms[Math.floor(rnd() * ms.length)];
    else { const r = E.bestMove(b, p, { depth: 2, noise: 6 + rnd() * 30 }); m = r.move; }
    b = E.after(b, m, p).board; p = 3 - p;
  }
  return out;
}

const seenKey = new Set();
let games = 0, tried = 0;
const t0 = Date.now();
const done = () => Object.keys(WANT).every(k => have[k].length >= WANT[k]);
while (!done() && Date.now() - t0 < 25 * 60 * 1000) {
  games++;
  const pos = selfPlayPositions();
  // 每局抽幾個局面
  for (let k = 0; k < 4; k++) {
    const { b, p } = pos[Math.floor(rnd() * pos.length)];
    const key = E.toRows(b).join('') + p;
    if (seenKey.has(key)) continue; seenKey.add(key);
    const e = E.emptiesOf(b);
    const ms = E.moves(b, p);
    if (ms.length < 3) continue;
    const exact = e <= EXACT;
    // 終盤題只要夠空格的才有意思
    if (exact && e < 7) continue;
    const needExact = have.parity.length < WANT.parity || have.endgame.length < WANT.endgame;
    if (exact && !needExact) continue;
    tried++;
    const pre = exact ? null : E.analyze(b, p, { depth: 6 });
    if (pre && pre[0].score - pre[1].score < 20) continue;
    const res = E.analyze(b, p, exact ? { exactAt: 64 } : { depth: 8 });
    if (!res) continue;
    const margin = res[0].score - res[1].score;
    if (exact ? margin < 6 : margin < 24) continue;
    if (pre && pre[0].move !== res[0].move) continue; // 兩種深度要一致
    if (exact && res[0].score < -10) continue; // 終盤題：最佳手不是大輸
    const cl = classify(b, p, res);
    if (!cl || have[cl.theme].length >= WANT[cl.theme]) continue;
    const pz = {
      id: cl.theme + '-' + (have[cl.theme].length + 1), theme: cl.theme, toMove: p === BLACK ? 'x' : 'o',
      rows: E.toRows(b), answer: E.name(res[0].move), exact: !!res[0].exact,
      scores: Object.fromEntries(res.map(r => [E.name(r.move), r.score])),
      why: explain(b, p, res, cl),
    };
    have[cl.theme].push(pz);
    console.error(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${pz.id} e=${e} ${pz.answer} margin=${margin} | ` + Object.entries(have).map(([k, v]) => k + ':' + v.length).join(' '));
  }
}
const list = Object.values(have).flat();
const js = '// 自動產生（node tools/gen.js），答案皆經引擎驗證：中盤 depth 8 且與 depth 6 一致、領先次佳明顯；終盤完整精算。\n' +
  'window.PUZZLES = ' + JSON.stringify(list, null, 0).replace(/\},\{/g, '},\n{') + ';\n';
fs.writeFileSync(path.join(__dirname, '..', 'puzzles.js'), js);
console.error(`done: ${list.length} puzzles, ${games} games, ${tried} analyzed, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
