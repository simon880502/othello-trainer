// 黑白棋引擎：規則、評估函式、alpha-beta 搜尋、終盤精算。
// 瀏覽器、Web Worker、Node 都能用（Node 用於產生與驗證練習題）。
(function (root) {
  'use strict';
  const EMPTY = 0, BLACK = 1, WHITE = 2, WALL = 3;
  // 10x10 外框棋盤：格子 = (列+1)*10 + (行+1)；列 0 = 第 1 列（上方）
  const DIRS = [-11, -10, -9, -1, 1, 9, 10, 11];
  const SQ = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) SQ.push((r + 1) * 10 + c + 1);
  const sq = (r, c) => (r + 1) * 10 + c + 1;
  const rowOf = s => ((s / 10) | 0) - 1, colOf = s => (s % 10) - 1;
  const name = s => 'abcdefgh'[colOf(s)] + (rowOf(s) + 1);
  const parse = n => sq(+n[1] - 1, n.charCodeAt(0) - 97);
  const opp = p => 3 - p;

  const CORNERS = [11, 18, 81, 88];
  // X 位（角斜旁）與 C 位（角正旁），各自對應的角
  const XSQ = { 22: 11, 27: 18, 72: 81, 77: 88 };
  const CSQ = { 12: 11, 21: 11, 17: 18, 28: 18, 71: 81, 82: 81, 78: 88, 87: 88 };
  const isEdge = s => { const r = rowOf(s), c = colOf(s); return r === 0 || r === 7 || c === 0 || c === 7; };

  function empty() { const b = new Int8Array(100).fill(WALL); for (const s of SQ) b[s] = EMPTY; return b; }
  function start() { const b = empty(); b[44] = WHITE; b[55] = WHITE; b[45] = BLACK; b[54] = BLACK; return b; }
  // 由 8 行字串建立棋盤：x=黑、o=白、.=空（其他字元也當空）
  function fromRows(rows) {
    const b = empty();
    rows.forEach((line, r) => { const t = line.replace(/\s/g, ''); for (let c = 0; c < 8; c++) b[sq(r, c)] = t[c] === 'x' ? BLACK : t[c] === 'o' ? WHITE : EMPTY; });
    return b;
  }
  const toRows = b => { const out = []; for (let r = 0; r < 8; r++) { let t = ''; for (let c = 0; c < 8; c++) { const v = b[sq(r, c)]; t += v === BLACK ? 'x' : v === WHITE ? 'o' : '.'; } out.push(t); } return out; };

  function isLegal(b, s, p) {
    if (b[s] !== EMPTY) return false;
    const o = 3 - p;
    for (let k = 0; k < 8; k++) { const d = DIRS[k]; let t = s + d; if (b[t] !== o) continue; t += d; while (b[t] === o) t += d; if (b[t] === p) return true; }
    return false;
  }
  function moves(b, p) { const m = []; for (let i = 0; i < 64; i++) { const s = SQ[i]; if (b[s] === EMPTY && isLegal(b, s, p)) m.push(s); } return m; }
  function mobility(b, p) { let n = 0; for (let i = 0; i < 64; i++) { const s = SQ[i]; if (b[s] === EMPTY && isLegal(b, s, p)) n++; } return n; }
  // 下子並把翻過的子推進 stack；回傳翻子數（0 = 不合法，棋盤不變）
  function play(b, s, p, stack) {
    const o = 3 - p; let n = 0;
    for (let k = 0; k < 8; k++) {
      const d = DIRS[k]; let t = s + d, c = 0;
      while (b[t] === o) { t += d; c++; }
      if (c && b[t] === p) { for (let u = s + d; u !== t; u += d) { b[u] = p; stack.push(u); } n += c; }
    }
    if (n) b[s] = p;
    return n;
  }
  function undo(b, s, p, stack, n) { const o = 3 - p; for (let k = 0; k < n; k++) b[stack.pop()] = o; b[s] = EMPTY; }
  // 不改原盤：回傳新盤與被翻的格子
  function after(b, s, p) { const c = b.slice(), st = []; const n = play(c, s, p, st); return n ? { board: c, flipped: st } : null; }
  function count(b) { let x = 0, o = 0, e = 0; for (let i = 0; i < 64; i++) { const v = b[SQ[i]]; if (v === BLACK) x++; else if (v === WHITE) o++; else e++; } return { black: x, white: o, empty: e }; }
  function emptiesOf(b) { let e = 0; for (let i = 0; i < 64; i++) if (b[SQ[i]] === EMPTY) e++; return e; }
  // 邊界子：旁邊有空格的子
  function frontier(b, p) { let n = 0; for (let i = 0; i < 64; i++) { const s = SQ[i]; if (b[s] !== p) continue; for (let k = 0; k < 8; k++) if (b[s + DIRS[k]] === EMPTY) { n++; break; } } return n; }
  // 潛在行動力：對手子旁邊的空格數（將來可能的落點）
  function potential(b, p) { const o = 3 - p; let n = 0; for (let i = 0; i < 64; i++) { const s = SQ[i]; if (b[s] !== EMPTY) continue; for (let k = 0; k < 8; k++) if (b[s + DIRS[k]] === o) { n++; break; } } return n; }

  // 穩定子（近似）：從自己的角沿邊連續延伸的子，加上整條填滿的邊
  function stableEdge(b, p) { return stableSet(b, p).size; }
  function stableSet(b, p) {
    const seen = new Set();
    const walk = (c, d) => { if (b[c] !== p) return; for (let t = c; b[t] === p; t += d) seen.add(t); };
    walk(11, 1); walk(11, 10); walk(18, -1); walk(18, 10); walk(81, 1); walk(81, -10); walk(88, -1); walk(88, -10);
    const lines = [[11, 1], [81, 1], [11, 10], [18, 10]];
    for (const [s0, d] of lines) { let full = true; for (let k = 0; k < 8; k++) if (b[s0 + k * d] === EMPTY) { full = false; break; } if (full) for (let k = 0; k < 8; k++) if (b[s0 + k * d] === p) seen.add(s0 + k * d); }
    return seen;
  }

  // 評估：以 p 的角度，正值對 p 有利
  function evaluate(b, p) {
    const o = 3 - p;
    const e = emptiesOf(b);
    const mp = mobility(b, p), mo = mobility(b, o);
    let v = 0;
    for (const c of CORNERS) v += b[c] === p ? 30 : b[c] === o ? -30 : 0;
    for (const x in XSQ) { const c = XSQ[x]; if (b[c] === EMPTY) v += b[x] === p ? -14 : b[x] === o ? 14 : 0; }
    for (const x in CSQ) { const c = CSQ[x]; if (b[c] === EMPTY) v += b[x] === p ? -4 : b[x] === o ? 4 : 0; }
    v += 6 * (stableEdge(b, p) - stableEdge(b, o));
    v += 7 * (mp - mo);
    v += 2 * (potential(b, p) - potential(b, o));
    v += 2 * (frontier(b, o) - frontier(b, p));
    if (e <= 16) { const c = count(b); v += (16 - e) * 0.5 * (p === BLACK ? c.black - c.white : c.white - c.black); }
    if (mp === 0 && mo > 0) v -= 12; // 被迫停手
    return v;
  }
  // 終局分數（空格歸勝方）
  function finalDiff(b, p) { const c = count(b); let d = p === BLACK ? c.black - c.white : c.white - c.black; if (d > 0) d += c.empty; else if (d < 0) d -= c.empty; return d; }

  const WIN = 10000;
  let nodes = 0, deadline = Infinity, aborted = false;
  // 簡單排序：角 > 一般 > C 位 > X 位，再依下完後對手行動力（少者先）
  const SW = new Int8Array(100);
  for (const s of SQ) SW[s] = 0;
  for (const c of CORNERS) SW[c] = 40;
  for (const x in XSQ) SW[x] = -30;
  for (const x in CSQ) SW[x] = -10;
  function order(b, ms, p, deep) {
    if (ms.length < 2) return ms;
    const st = [], o = 3 - p, sc = new Map();
    for (const s of ms) {
      let v = SW[s];
      if (XSQ[s] !== undefined && b[XSQ[s]] !== EMPTY) v += 30;
      if (CSQ[s] !== undefined && b[CSQ[s]] !== EMPTY) v += 10;
      if (deep) { const n = play(b, s, p, st); v -= 4 * mobility(b, o); undo(b, s, p, st, n); }
      sc.set(s, v);
    }
    return ms.slice().sort((a, c) => sc.get(c) - sc.get(a));
  }

  // 中盤 negamax alpha-beta
  function search(b, p, depth, alpha, beta, passed) {
    nodes++;
    if ((nodes & 1023) === 0 && Date.now() > deadline) aborted = true;
    if (aborted) return 0;
    if (depth <= 0) return evaluate(b, p);
    const ms = moves(b, p);
    if (!ms.length) {
      if (passed) { const d = finalDiff(b, p); return d > 0 ? WIN + d : d < 0 ? -WIN + d : 0; }
      return -search(b, 3 - p, depth - 1, -beta, -alpha, true);
    }
    const st = [];
    let best = -Infinity;
    for (const s of order(b, ms, p, depth >= 3)) {
      const n = play(b, s, p, st);
      const v = -search(b, 3 - p, depth - 1, -beta, -alpha, false);
      undo(b, s, p, st, n);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  // 終盤精算：回傳最後子數差（p 的角度）
  function solve(b, p, alpha, beta, passed, empties) {
    nodes++;
    if ((nodes & 4095) === 0 && Date.now() > deadline) aborted = true;
    if (aborted) return 0;
    if (empties === 0) return finalDiff(b, p);
    let ms = moves(b, p);
    if (!ms.length) {
      if (passed) return finalDiff(b, p);
      return -solve(b, 3 - p, -beta, -alpha, true, empties);
    }
    const st = [], o = 3 - p;
    if (empties > 5 && ms.length > 1) {
      // 最快優先：讓對手可走步數最少者先搜
      const sc = new Map();
      for (const s of ms) { const n = play(b, s, p, st); sc.set(s, mobility(b, o) * 8 - SW[s] / 8); undo(b, s, p, st, n); }
      ms = ms.sort((a, c) => sc.get(a) - sc.get(c));
    }
    let best = -Infinity;
    for (const s of ms) {
      const n = play(b, s, p, st);
      const v = -solve(b, o, -beta, -alpha, false, empties - 1);
      undo(b, s, p, st, n);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  // 每一手的分數（完整視窗），用於教練與題目驗證
  // opts: { depth, exactAt, timeMs }；回傳 [{move, score, exact}] 由好到壞
  function analyze(b0, p, opts = {}) {
    const b = b0.slice();
    const e = emptiesOf(b), exact = e <= (opts.exactAt ?? 0);
    deadline = opts.timeMs ? Date.now() + opts.timeMs : Infinity; aborted = false; nodes = 0;
    const st = [], out = [];
    for (const s of moves(b, p)) {
      const n = play(b, s, p, st);
      const v = exact ? -solve(b, 3 - p, -64, 64, false, e - 1) : -search(b, 3 - p, (opts.depth || 4) - 1, -Infinity, Infinity, false);
      undo(b, s, p, st, n);
      out.push({ move: s, score: v, exact });
    }
    out.sort((a, c) => c.score - a.score);
    return aborted ? null : out;
  }

  // 找最好的一手；level: { depth, exactAt, timeMs, noise }
  function bestMove(b0, p, lv = {}) {
    const b = b0.slice();
    const ms = moves(b, p);
    if (!ms.length) return null;
    if (ms.length === 1) return { move: ms[0], score: 0 };
    const e = emptiesOf(b);
    const st = [];
    if (e <= (lv.exactAt ?? 0)) {
      deadline = Infinity; aborted = false; nodes = 0;
      let best = null, alpha = -65;
      for (const s of order(b, ms, p, true)) {
        const n = play(b, s, p, st);
        const v = -solve(b, 3 - p, -64, -alpha, false, e - 1);
        undo(b, s, p, st, n);
        if (v > alpha) { alpha = v; best = s; }
      }
      return { move: best, score: alpha, exact: true };
    }
    // 反覆加深，時間到就用上一層的結果
    const maxD = lv.depth || 4;
    deadline = lv.timeMs ? Date.now() + lv.timeMs : Infinity; aborted = false; nodes = 0;
    let rootOrder = order(b, ms, p, true), result = null;
    for (let d = 1; d <= maxD; d++) {
      let alpha = -Infinity, best = null; const scores = new Map();
      for (const s of rootOrder) {
        const n = play(b, s, p, st);
        const v = lv.noise ? -search(b, 3 - p, d - 1, -Infinity, Infinity, false) : -search(b, 3 - p, d - 1, -Infinity, -alpha, false);
        undo(b, s, p, st, n);
        if (aborted) break;
        scores.set(s, v);
        if (v > alpha) { alpha = v; best = s; }
      }
      if (aborted) break;
      result = { move: best, score: alpha, depth: d, scores };
      rootOrder = rootOrder.slice().sort((a, c) => (scores.get(c) ?? -1e9) - (scores.get(a) ?? -1e9));
    }
    if (!result) result = { move: rootOrder[0], score: 0, depth: 0, scores: new Map() };
    if (lv.noise && result.scores.size > 1) {
      // 低等級：在分數接近的手之間隨機選
      const arr = [...result.scores].sort((a, c) => c[1] - a[1]);
      const ok = arr.filter(([, v]) => v >= arr[0][1] - lv.noise);
      result.move = ok[Math.floor(Math.random() * ok.length)][0];
    }
    return result;
  }

  const API = { EMPTY, BLACK, WHITE, WALL, SQ, sq, rowOf, colOf, name, parse, opp, CORNERS, XSQ, CSQ, isEdge,
    empty, start, fromRows, toRows, isLegal, moves, mobility, play, undo, after, count, emptiesOf, frontier, potential,
    stableEdge, stableSet: (b, p) => [...stableSet(b, p)], evaluate, finalDiff, analyze, bestMove, solve: (b, p) => { deadline = Infinity; aborted = false; return solve(b.slice(), p, -64, 64, false, emptiesOf(b)); },
    nodes: () => nodes };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.OT = API;
})(typeof self !== 'undefined' ? self : this);
