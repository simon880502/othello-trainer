// ---------- 共用 ----------
const E = OT, { BLACK, WHITE } = E;
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ot.' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('ot.' + k, JSON.stringify(v)); },
};
const NM = s => E.name(s).toUpperCase();
const CN = p => p === BLACK ? '黑' : '白';
const fmtDiff = v => v > 0 ? `贏 ${v} 子` : v < 0 ? `輸 ${-v} 子` : '平手';
const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

// ---------- 背景搜尋（Web Worker）----------
function mkWorker() {
  let w, id = 0;
  const pend = new Map();
  const boot = () => { w = new Worker('worker.js?v=1'); w.onmessage = e => { const f = pend.get(e.data.id); pend.delete(e.data.id); if (f) f(e.data.result); }; };
  boot();
  return {
    run(type, b, p, opts) { return new Promise(res => { const i = ++id; pend.set(i, res); w.postMessage({ id: i, type, board: Array.from(b), p, opts }); }); },
    // 取消正在算的工作：直接換一個新的 worker
    restart() { w.terminate(); for (const f of pend.values()) f(null); pend.clear(); boot(); },
  };
}
const aiW = mkWorker(), helpW = mkWorker();

// ---------- 音效（Web Audio 合成，不需音檔）----------
const sfx = (() => {
  let ctx = null;
  const on = () => store.get('sound', true);
  const ac = () => { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; };
  const tone = (freq, dur, type = 'sine', vol = .2, delay = 0) => {
    if (!on()) return;
    const a = ac(), t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
  };
  const clack = (delay = 0) => { // 落子：棋子碰棋盤的短促聲
    if (!on()) return;
    const a = ac(), t = a.currentTime + delay, len = .05, buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate), d = buf.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / d.length, 5);
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 1.4; g.gain.value = .9;
    src.connect(f).connect(g).connect(a.destination); src.start(t);
    tone(640, .04, 'sine', .1, delay);
  };
  return {
    click: () => tone(880, .04, 'triangle', .07),
    stone: (n = 0) => { clack(); for (let k = 0; k < Math.min(n, 6); k++) tone(1200 + k * 60, .03, 'triangle', .04, .06 + k * .035); },
    ok: () => { tone(660, .12, 'sine', .15); tone(990, .18, 'sine', .15, .1); },
    bad: () => tone(180, .22, 'sawtooth', .08),
    win: () => [523, 659, 784, 1047].forEach((f, k) => tone(f, .2, 'triangle', .15, k * .12)),
    lose: () => [392, 330, 262].forEach((f, k) => tone(f, .25, 'triangle', .12, k * .15)),
    warn: () => { tone(740, .08, 'square', .05); tone(740, .08, 'square', .05, .14); },
    pass: () => tone(440, .15, 'sine', .1),
  };
})();
document.addEventListener('click', e => { if (e.target.closest('button, select, input[type=checkbox]')) sfx.click(); }, true);
const sndBtn = $('sndBtn');
const sndShow = () => { sndBtn.textContent = store.get('sound', true) ? '🔊' : '🔇'; };
sndBtn.onclick = () => { store.set('sound', !store.get('sound', true)); sndShow(); if ($('settings').classList.contains('on')) renderSettings(); };
sndShow();

// ---------- 配色主題 ----------
const THEMES = {
  light: { name: '亮色', frame: '#1d3b2a', board: '#2f8a57', line: '#1b5235', label: '#cfe8d8', black: '#151515', white: '#f7f7f4', wEdge: '#2a2a2a', mark: '#ffc83d', good: '#ffe14d', bad: '#ff4d4d', legal: 'rgba(0,0,0,.28)', last: '#e53935', num: '#fff', region: 'rgba(255,255,255,.7)', hint: '#7fd3ff', meta: '#1d3b2a' },
  dark: { name: '深色', frame: '#0b0f0d', board: '#1e5136', line: '#0e2a1b', label: '#8fb39d', black: '#050505', white: '#d9d9d4', wEdge: '#000', mark: '#ffb84d', good: '#ffd84d', bad: '#ff6b5b', legal: 'rgba(0,0,0,.38)', last: '#ff5a4f', num: '#f0f0f0', region: 'rgba(255,255,255,.6)', hint: '#7fd3ff', meta: '#0b0f0d' },
  eink: { name: '閱讀器', frame: '#fff', board: '#fff', line: '#000', label: '#000', black: '#000', white: '#fff', wEdge: '#000', mark: '#000', good: '#000', bad: '#000', legal: '#000', last: '#000', num: '#000', region: '#000', hint: '#000', meta: '#ffffff', eink: true },
};
const theme = () => THEMES[store.get('theme', 'light')] || THEMES.light;
function applyTheme(k) {
  if (k) store.set('theme', k);
  const t = store.get('theme', 'light');
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = THEMES[t].meta;
}
applyTheme();

// ---------- 分頁 ----------
document.querySelectorAll('nav button, #setBtn').forEach(btn => btn.onclick = () => {
  document.querySelectorAll('nav button, #setBtn, .tab').forEach(e => e.classList.remove('on'));
  btn.classList.add('on'); $(btn.dataset.tab).classList.add('on');
  const t = btn.dataset.tab;
  if (t === 'lessons') renderLessons();
  if (t === 'puzzle') { if (!pz.cur) nextPuzzle(); else pzDraw(); }
  if (t === 'ai') { if (!ai.b) aiNew(); else aiDraw(); }
  if (t === 'terms') renderTerms();
  if (t === 'settings') renderSettings();
});

// ---------- 畫棋盤 ----------
// o: { legal:[sq] 或 p（自動算該方可下的點）, last, marks:{sq:文字|'ring'|'dot'}, frames:[sq], regions:true,
//      nums:{sq:文字}, good:sq, wrong:[sq], hint:sq, labels:false }
function geom(cv) { const W = cv.clientWidth, pad = W * .055; return { W, pad, cell: (W - 2 * pad) / 8 }; }
const cx = (G, s) => G.pad + (E.colOf(s) + .5) * G.cell, cy = (G, s) => G.pad + (E.rowOf(s) + .5) * G.cell;
function drawBoard(cv, b, o = {}) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth;
  if (!W) return;
  if (cv.width !== Math.round(W * dpr)) cv.width = cv.height = Math.round(W * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const T = theme(), G = geom(cv), { pad, cell } = G, ek = !!T.eink;
  g.fillStyle = T.frame; g.fillRect(0, 0, W, W);
  g.fillStyle = T.board; g.fillRect(pad, pad, 8 * cell, 8 * cell);
  g.strokeStyle = T.line; g.lineWidth = ek ? 2 : 1.2;
  g.beginPath();
  for (let k = 0; k <= 8; k++) { const t = pad + k * cell; g.moveTo(pad, t); g.lineTo(pad + 8 * cell, t); g.moveTo(t, pad); g.lineTo(t, pad + 8 * cell); }
  g.stroke();
  if (ek) { g.lineWidth = 3; g.strokeRect(pad, pad, 8 * cell, 8 * cell); }
  g.fillStyle = T.line;
  for (const [x, y] of [[2, 2], [6, 2], [2, 6], [6, 6]]) { g.beginPath(); g.arc(pad + x * cell, pad + y * cell, Math.max(2, cell * .06), 0, 7); g.fill(); }
  // 座標
  g.fillStyle = T.label; g.font = `${Math.max(9, pad * .62)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = 0; k < 8; k++) { g.fillText('ABCDEFGH'[k], pad + (k + .5) * cell, pad / 2); g.fillText(String(k + 1), pad / 2, pad + (k + .5) * cell); }

  const at = s => [cx(G, s), cy(G, s)];
  const text = (s, t, color, scale = .42) => { const [x, y] = at(s); g.fillStyle = color; g.font = `bold ${cell * (t.length > 2 ? .3 : scale)}px sans-serif`; g.fillText(t, x, y + 1); };
  // 空格分區：每格寫上該區的格數
  if (o.regions) {
    for (const reg of regionsOf(b)) for (const s of reg) text(s, String(reg.length), T.region, .36);
  }
  // 邊界子／穩定子：方框
  for (const s of o.frames || []) {
    const x = pad + E.colOf(s) * cell, y = pad + E.rowOf(s) * cell;
    g.save(); g.strokeStyle = T.mark; g.lineWidth = ek ? 3 : 2.5; if (ek) g.setLineDash([5, 3]);
    g.strokeRect(x + 2.5, y + 2.5, cell - 5, cell - 5); g.restore();
  }
  // 棋子
  const r = cell * .42;
  for (const s of E.SQ) {
    const v = b[s]; if (!v) continue;
    const [x, y] = at(s);
    g.beginPath(); g.arc(x, y, r, 0, 7);
    if (v === BLACK) {
      if (ek) g.fillStyle = '#000';
      else { const gr = g.createRadialGradient(x - r * .35, y - r * .35, r * .1, x, y, r); gr.addColorStop(0, '#555'); gr.addColorStop(1, T.black); g.fillStyle = gr; }
      g.fill();
    } else {
      if (ek) g.fillStyle = '#fff';
      else { const gr = g.createRadialGradient(x - r * .35, y - r * .35, r * .1, x, y, r); gr.addColorStop(0, '#fff'); gr.addColorStop(1, T.white); g.fillStyle = gr; }
      g.fill(); g.strokeStyle = T.wEdge; g.lineWidth = ek ? 2.5 : 1; g.stroke();
    }
  }
  // 合法落點
  let legal = o.legal;
  if (typeof legal === 'number') legal = store.get('showLegal', true) ? E.moves(b, legal) : [];
  for (const s of legal || []) {
    const [x, y] = at(s);
    g.beginPath(); g.arc(x, y, cell * (ek ? .13 : .11), 0, 7);
    if (ek) { g.strokeStyle = '#000'; g.lineWidth = 2; g.stroke(); } else { g.fillStyle = T.legal; g.fill(); }
  }
  // 文字／圈／點標記
  for (const [n, m] of Object.entries(o.marks || {})) {
    const s = E.parse(n), [x, y] = at(s);
    const ink = b[s] === BLACK ? '#fff' : ek ? '#000' : (b[s] === WHITE ? '#000' : T.mark);
    if (m === 'ring') { g.beginPath(); g.arc(x, y, cell * .45, 0, 7); g.strokeStyle = T.mark; g.lineWidth = ek ? 3.5 : 3; g.stroke(); }
    else if (m === 'dot') { g.beginPath(); g.arc(x, y, cell * .12, 0, 7); g.fillStyle = ek ? '#000' : T.mark; g.fill(); }
    else text(s, m, ink);
  }
  for (const [n, t] of Object.entries(o.nums || {})) { const s = +n; text(s, t, b[s] === BLACK ? '#fff' : ek ? '#000' : T.num, .34); }
  // 最後一手：彩色主題用紅點；閱讀器用與棋子反色的小方塊
  if (o.last && b[o.last]) {
    const [x, y] = at(o.last), k = cell * .1;
    if (ek) { g.fillStyle = b[o.last] === BLACK ? '#fff' : '#000'; g.fillRect(x - k, y - k, 2 * k, 2 * k); }
    else { g.beginPath(); g.arc(x, y, k, 0, 7); g.fillStyle = T.last; g.fill(); }
  }
  // 正解：粗圈（閱讀器為雙圈）
  if (o.good) {
    const [x, y] = at(o.good);
    g.strokeStyle = T.good; g.lineWidth = ek ? 3 : 4;
    g.beginPath(); g.arc(x, y, cell * .46, 0, 7); g.stroke();
    if (ek) { g.beginPath(); g.arc(x, y, cell * .32, 0, 7); g.stroke(); }
  }
  // 提示：虛線圈
  if (o.hint) {
    const [x, y] = at(o.hint);
    g.save(); g.setLineDash([4, 4]); g.strokeStyle = T.hint; g.lineWidth = ek ? 3 : 3;
    g.beginPath(); g.arc(x, y, cell * .44, 0, 7); g.stroke(); g.restore();
  }
  // 錯誤：叉
  for (const s of o.wrong || []) {
    const [x, y] = at(s), k = cell * .25;
    g.strokeStyle = T.bad; g.lineWidth = ek ? 4 : 3.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - k, y - k); g.lineTo(x + k, y + k); g.moveTo(x + k, y - k); g.lineTo(x - k, y + k); g.stroke();
  }
}
function squareAt(cv, clientX, clientY) {
  const rc = cv.getBoundingClientRect(), G = geom(cv);
  const c = Math.floor((clientX - rc.left - G.pad) / G.cell), r = Math.floor((clientY - rc.top - G.pad) / G.cell);
  return r >= 0 && r < 8 && c >= 0 && c < 8 ? E.sq(r, c) : -1;
}
function regionsOf(b) {
  const seen = new Set(), out = [];
  for (const s of E.SQ) {
    if (b[s] !== 0 || seen.has(s)) continue;
    const reg = [], q = [s]; seen.add(s);
    while (q.length) { const t = q.pop(); reg.push(t); for (const d of [-11, -10, -9, -1, 1, 9, 10, 11]) { const u = t + d; if (b[u] === 0 && !seen.has(u)) { seen.add(u); q.push(u); } } }
    out.push(reg);
  }
  return out;
}
function frontierSquares(b) { const out = []; for (const s of E.SQ) { if (!b[s]) continue; for (const d of [-11, -10, -9, -1, 1, 9, 10, 11]) if (b[s + d] === 0) { out.push(s); break; } } return out; }
function autoMarks(b, auto) {
  if (auto === 'frontier') return { frames: frontierSquares(b) };
  if (auto === 'stable') return { frames: [...E.stableSet(b, BLACK), ...E.stableSet(b, WHITE)] };
  if (auto === 'regions') return { regions: true };
  if (auto === 'potential') { const m = {}; for (const s of E.SQ) if (!b[s] && [-11, -10, -9, -1, 1, 9, 10, 11].some(d => b[s + d] === WHITE)) m[E.name(s)] = 'dot'; return { marks: m }; }
  return {};
}

// 一手的特徵：翻幾子、對手剩幾步、是否送角、是否 X/C 位
function feat(b, s, p) {
  const o = 3 - p, a = E.after(b, s, p), nb = a.board;
  const om = E.moves(nb, o);
  return {
    flips: a.flipped.length, oppMob: om.length, myMob: E.mobility(nb, p),
    givesCorner: om.filter(m => E.CORNERS.includes(m) && !E.isLegal(b, m, o)),
    x: E.XSQ[s] !== undefined && b[E.XSQ[s]] === 0, c: E.CSQ[s] !== undefined && b[E.CSQ[s]] === 0,
    corner: E.CORNERS.includes(s), board: nb,
  };
}

// ---------- 手機長按放大鏡瞄準 ----------
// 按住約 0.25 秒出現放大鏡（在手指上方），移動手指對準格子，放開即落子；輕點照常落子；手指移出棋盤後放開則取消。
function attachLoupe(cv, canPlace) {
  const SIZE = 116, ZOOM = 1.5;
  const lp = document.createElement('canvas');
  Object.assign(lp.style, { position: 'fixed', display: 'none', width: SIZE + 'px', height: SIZE + 'px', pointerEvents: 'none', zIndex: 10, borderRadius: '50%', boxShadow: '0 4px 16px #0006' });
  lp.width = lp.height = SIZE * (window.devicePixelRatio || 1);
  document.body.appendChild(lp);
  let timer = null, active = false, target = -1, start = null;
  const draw = (x0, y0) => {
    const s = squareAt(cv, x0, y0); target = s;
    const dpr = window.devicePixelRatio || 1, g = lp.getContext('2d'), T = theme();
    const rc = cv.getBoundingClientRect(), G = geom(cv), k = cv.width / rc.width;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, lp.width, lp.height);
    g.save(); g.beginPath(); g.arc(lp.width / 2, lp.height / 2, lp.width / 2 - 2, 0, 7); g.clip();
    g.fillStyle = T.frame; g.fillRect(0, 0, lp.width, lp.height);
    const fx = s > 0 ? rc.left + cx(G, s) : x0, fy = s > 0 ? rc.top + cy(G, s) : y0;
    const srcW = (SIZE / ZOOM) * k;
    g.drawImage(cv, (fx - rc.left) * k - srcW / 2, (fy - rc.top) * k - srcW / 2, srcW, srcW, 0, 0, lp.width, lp.height);
    const c = lp.width / 2, ok = s > 0 && canPlace(s);
    if (s > 0) {
      const half = G.cell * ZOOM * dpr / 2;
      g.strokeStyle = ok ? (T.eink ? '#000' : T.mark) : '#888'; g.lineWidth = 3 * dpr;
      if (!ok) g.setLineDash([4 * dpr, 3 * dpr]);
      g.strokeRect(c - half, c - half, 2 * half, 2 * half);
    }
    g.restore();
    g.beginPath(); g.arc(c, c, lp.width / 2 - 2, 0, 7); g.strokeStyle = T.eink ? '#000' : T.line; g.lineWidth = 3 * dpr; g.stroke();
    if (s > 0) { g.font = `bold ${14 * dpr}px sans-serif`; g.textAlign = 'center'; const t = NM(s) + (ok ? '' : ' ✗'); g.lineWidth = 4 * dpr; g.strokeStyle = T.eink ? '#fff' : '#000'; g.strokeText(t, c, lp.height - 12 * dpr); g.fillStyle = T.eink ? '#000' : '#fff'; g.fillText(t, c, lp.height - 12 * dpr); }
    let lx = x0 - SIZE / 2, ly = y0 - SIZE - 44;
    if (ly < 4) { ly = Math.max(4, y0 - SIZE / 2); lx = x0 < innerWidth / 2 ? x0 + 50 : x0 - SIZE - 50; }
    lp.style.left = Math.max(4, Math.min(innerWidth - SIZE - 4, lx)) + 'px';
    lp.style.top = ly + 'px';
  };
  const end = () => { clearTimeout(timer); timer = null; active = false; lp.style.display = 'none'; };
  cv.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return end();
    const t = e.touches[0]; start = { x: t.clientX, y: t.clientY };
    timer = setTimeout(() => { active = true; lp.style.display = 'block'; draw(start.x, start.y); if (navigator.vibrate) navigator.vibrate(10); }, 250);
  }, { passive: true });
  cv.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (active) { e.preventDefault(); draw(t.clientX, t.clientY); }
    else if (timer && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) { clearTimeout(timer); timer = null; }
  }, { passive: false });
  cv.addEventListener('touchend', e => {
    if (active) { e.preventDefault(); const s = target; end(); if (s > 0 && cv._tap) cv._tap(s); }
    else end();
  }, { passive: false });
  cv.addEventListener('touchcancel', end);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('click', e => { const s = squareAt(cv, e.clientX, e.clientY); if (s > 0 && cv._tap) cv._tap(s); });
}

// ---------- 課程 ----------
const lessonDone = () => store.get('lessonsDone', {});
let lessonBoards = [];
function renderLessons() {
  $('lessonView').hidden = true; $('lessonList').hidden = false;
  const d = lessonDone();
  $('lessonList').innerHTML = `<div class="card"><small>已懂規則的人用的策略課。每課有短說明和可以下的棋盤：點合法的點（小點）就會下子，並顯示這手翻幾子、對手剩幾步，以及引擎的評價。</small></div>` +
    LESSONS.map((L, i) => `<button class="lesson-item" data-i="${i}"><span class="n">${i + 1}</span><span>${L.title}</span><span class="done">${d[L.id] ? '✓' : ''}</span></button>`).join('');
  $('lessonList').querySelectorAll('.lesson-item').forEach(b => b.onclick = () => openLesson(+b.dataset.i));
}
function openLesson(i) {
  const L = LESSONS[i];
  const d = lessonDone(); d[L.id] = true; store.set('lessonsDone', d);
  $('lessonList').hidden = true;
  const v = $('lessonView'); v.hidden = false;
  v.innerHTML = `<div class="bar"><button id="lsBack">← 課程列表</button></div>
    <div class="card"><h3>${i + 1}. ${L.title}</h3>${L.body}</div>
    ${(L.boards || []).map((bd, k) => `<div class="card" data-k="${k}"><p class="prompt">${bd.note}</p><canvas class="board" id="ls${k}"></canvas>
      <p class="msg" id="lsMsg${k}"></p>${bd.toMove ? `<div class="bar"><button id="lsReset${k}">重來</button><button id="lsEval${k}">${bd.exact ? '顯示精算結果' : '顯示引擎排名'}</button></div>` : ''}</div>`).join('')}
    ${L.openings ? openingHTML(L) : ''}
    <div class="bar">${i > 0 ? `<button id="lsPrev">← 上一課</button>` : ''}<span class="sp" style="flex:1"></span>${i < LESSONS.length - 1 ? `<button id="lsNext" class="primary">下一課 →</button>` : ''}</div>`;
  $('lsBack').onclick = () => { renderLessons(); scrollTo(0, 0); };
  if ($('lsPrev')) $('lsPrev').onclick = () => { openLesson(i - 1); scrollTo(0, 0); };
  if ($('lsNext')) $('lsNext').onclick = () => { openLesson(i + 1); scrollTo(0, 0); };
  lessonBoards = (L.boards || []).map((bd, k) => setupLessonBoard(bd, k));
  if (L.openings) setupOpening(L);
  scrollTo(0, 0);
}
function setupLessonBoard(bd, k) {
  const st = { bd, b0: E.fromRows(bd.rows), p: bd.toMove === 'x' ? BLACK : bd.toMove === 'o' ? WHITE : 0, played: 0, showEval: false, an: null };
  st.b = st.b0.slice();
  const cv = $('ls' + k), msg = $('lsMsg' + k);
  st.draw = () => {
    const am = autoMarks(st.b, bd.auto), o = { ...am, marks: { ...(bd.marks || {}), ...(am.marks || {}) } };
    if (st.played) o.last = st.played;
    else if (st.p) o.legal = st.p;
    if (st.showEval && st.an && !st.played) {
      o.nums = {};
      st.an.forEach((a, r) => { o.nums[a.move] = a.exact ? (a.score > 0 ? '+' : '') + a.score : String(r + 1); });
      o.good = st.an[0].move;
    }
    drawBoard(cv, st.b, o);
  };
  if (st.p) {
    st.anP = helpW.run('analyze', st.b0, st.p, bd.exact ? { exactAt: 64 } : { depth: 6 }).then(r => { st.an = r; if (st.showEval) st.draw(); return r; });
    cv._tap = async s => {
      if (st.played || !E.isLegal(st.b, s, st.p)) return;
      const f = feat(st.b0, s, st.p);
      st.b = f.board; st.played = s; sfx.stone(f.flips); st.draw();
      const key = (bd.moves || {})[E.name(s)];
      const an = await st.anP;
      let t = key ? key.text + ' ' : '';
      t += `${NM(s)}：翻 ${f.flips} 子，之後${CN(3 - st.p)}有 ${f.oppMob} 步可走${f.givesCorner.length ? `，而且可以取 ${f.givesCorner.map(NM).join('、')} 角` : ''}。`;
      let cls = key ? (key.good ? 'ok' : 'bad') : '';
      if (an) {
        const r = an.findIndex(a => a.move === s), a = an[r];
        t += a.exact ? ` 完美下法：這手最後${fmtDiff(a.score)}（最佳 ${NM(an[0].move)}：${fmtDiff(an[0].score)}）。` : ` 引擎：${r === 0 ? '最佳的一手' : `第 ${r + 1} 名（共 ${an.length} 手），最佳是 ${NM(an[0].move)}`}。`;
        if (!cls) cls = r === 0 ? 'ok' : (a.exact ? a.score < an[0].score : r >= an.length / 2) ? 'bad' : '';
      }
      msg.className = 'msg ' + cls; msg.textContent = t;
    };
    attachLoupe(cv, s => !st.played && E.isLegal(st.b, s, st.p));
    $('lsReset' + k).onclick = () => { st.b = st.b0.slice(); st.played = 0; msg.textContent = ''; msg.className = 'msg'; st.draw(); };
    $('lsEval' + k).onclick = async () => {
      if (st.played) { st.b = st.b0.slice(); st.played = 0; msg.textContent = ''; }
      st.showEval = !st.showEval; await st.anP; st.draw();
      if (st.showEval && st.an) msg.textContent = st.an[0].exact ? '數字＝完美下法下，這手最後的子數差（正＝贏）。粗圈＝最佳。' : '數字＝引擎排名（1 最好）。粗圈＝最佳。';
      else msg.textContent = '';
    };
  }
  st.draw();
  return st;
}
let opState = null;
function openingHTML(L) {
  return `<div class="card"><p class="prompt">常見開局（逐手播放）</p><div class="bar" id="opPick">${L.openings.map((o, k) => `<button data-k="${k}">${o.name}</button>`).join('')}</div>
    <canvas class="board" id="opBoard"></canvas><p class="seq" id="opSeq"></p><p class="msg" id="opNote"></p>
    <div class="bar"><button id="opFirst">⏮</button><button id="opPrev">◀</button><button id="opNext" class="primary">▶</button><button id="opLast">⏭</button></div></div>`;
}
function setupOpening(L) {
  opState = { L, k: 0, i: 0 };
  const show = () => {
    const op = L.openings[opState.k], ms = op.moves.split(' ');
    let b = E.start(), p = BLACK, last = 0;
    for (let j = 0; j < opState.i; j++) { const s = E.parse(ms[j]); b = E.after(b, s, p).board; p = 3 - p; last = s; }
    drawBoard($('opBoard'), b, { last, legal: opState.i < ms.length ? [] : p });
    $('opSeq').innerHTML = ms.map((m, j) => `<span class="${j === opState.i - 1 ? 'cur' : ''}">${j + 1}.${j % 2 ? '白' : '黑'}${m.toUpperCase()}</span>`).join(' ');
    $('opNote').textContent = `${op.name}：${op.note}` + (opState.i ? '' : '（按 ▶ 播放）');
    $('opPick').querySelectorAll('button').forEach(b => b.classList.toggle('primary', +b.dataset.k === opState.k));
  };
  opState.show = show;
  $('opPick').querySelectorAll('button').forEach(b => b.onclick = () => { opState.k = +b.dataset.k; opState.i = 0; show(); });
  const len = () => L.openings[opState.k].moves.split(' ').length;
  $('opFirst').onclick = () => { opState.i = 0; show(); };
  $('opPrev').onclick = () => { opState.i = Math.max(0, opState.i - 1); show(); };
  $('opNext').onclick = () => { if (opState.i < len()) { opState.i++; sfx.stone(1); } show(); };
  $('opLast').onclick = () => { opState.i = len(); show(); };
  show();
}

// ---------- 練習題 ----------
const THEME_NAME = { corner: '取角', avoidx: '避開 X／C 位', quiet: '安靜手', mobility: '行動力', edge: '邊', parity: '奇偶', endgame: '終盤精算' };
const THEME_HINT = {
  corner: '看看四個角，有沒有能安全拿下的？', avoidx: '有一手看起來很自然，但它在空角旁邊。找一手安全的。',
  quiet: '翻少一點：找只翻一兩顆內部子的手。', mobility: '逐一想想：哪一手讓對手可走的步數最少？',
  edge: '看看邊上，有沒有不會留下弱點的落子？', parity: '數一數每一區的空格數，先下奇數區。', endgame: '剩下不多格了，試著算到底：注意誰會停手。',
};
const pz = { cur: null, b: null, p: 0, wrong: [], shown: false, tries: 0 };
const pzStats = () => store.get('pzStats', {});
function pzList() { const f = $('pzFilter').value; return PUZZLES.filter(q => f === 'all' || q.theme === f); }
function pzScore() {
  const list = pzList(), st = pzStats();
  const solved = list.filter(q => st[q.id] && st[q.id].ok).length;
  $('pzScore').textContent = `一次答對 ${solved} / ${list.length}`;
}
function nextPuzzle() {
  const list = pzList(), st = pzStats();
  let pool = list.filter(q => !(st[q.id] && st[q.id].ok) && q !== pz.cur);
  if (!pool.length) pool = list.filter(q => q !== pz.cur);
  if (!pool.length) pool = list;
  const q = pool[Math.floor(Math.random() * pool.length)];
  Object.assign(pz, { cur: q, b: E.fromRows(q.rows), p: q.toMove === 'x' ? BLACK : WHITE, wrong: [], shown: false, tries: 0, hint: false });
  const e = E.emptiesOf(pz.b);
  $('pzPrompt').textContent = `${CN(pz.p)}先：找出最好的一手。` + (q.exact ? `（剩 ${e} 格，可以算到底）` : '');
  $('pzMsg').textContent = ''; $('pzMsg').className = 'msg';
  pzScore(); pzDraw();
}
function pzDraw() {
  if (!pz.cur) return;
  const o = { wrong: pz.wrong, legal: pz.shown ? [] : pz.p };
  if (pz.cur.theme === 'parity' || pz.cur.theme === 'endgame') o.regions = pz.hint || pz.shown;
  if (pz.shown) { o.good = E.parse(pz.cur.answer); }
  drawBoard($('pzBoard'), pz.b, o);
}
function pzRecord(ok) { const st = pzStats(); if (!st[pz.cur.id]) st[pz.cur.id] = { ok, n: 0 }; st[pz.cur.id].n++; store.set('pzStats', st); }
function pzTap(s) {
  if (!pz.cur || pz.shown || !E.isLegal(pz.b, s, pz.p)) return;
  const q = pz.cur, ans = E.parse(q.answer), msg = $('pzMsg');
  if (s === ans) {
    if (!pz.tries) pzRecord(true);
    pz.shown = true; sfx.ok(); pzDraw();
    msg.className = 'msg ok'; msg.innerHTML = `<b>正確！</b>【${THEME_NAME[q.theme]}】${esc(q.why)}`;
    pzScore(); return;
  }
  if (!pz.tries) pzRecord(false);
  pz.tries++; if (!pz.wrong.includes(s)) pz.wrong.push(s);
  sfx.bad(); pzDraw();
  const f = feat(pz.b, s, pz.p), fa = feat(pz.b, ans, pz.p), why = [];
  if (f.givesCorner.length) why.push(`會讓對手取 ${f.givesCorner.map(NM).join('、')} 角`);
  if (f.x) why.push('是 X 位，角還空著');
  else if (f.c) why.push('是 C 位，角還空著');
  if (f.oppMob > fa.oppMob + 1) why.push(`對手會有 ${f.oppMob} 步可走`);
  if (f.flips >= fa.flips + 3) why.push(`翻了 ${f.flips} 子，邊界子變多`);
  const sc = q.scores[E.name(s)], names = Object.keys(q.scores), rank = names.indexOf(E.name(s)) + 1;
  let t = `${NM(s)} 不是最好的` + (why.length ? `：${why.join('，')}` : '') + '。';
  t += q.exact ? `完美下法下這手最後${fmtDiff(sc)}。` : `引擎排名第 ${rank} / ${names.length}。`;
  msg.className = 'msg bad'; msg.textContent = t + '再試一次。';
}
$('pzBoard')._tap = pzTap;
attachLoupe($('pzBoard'), s => pz.cur && !pz.shown && E.isLegal(pz.b, s, pz.p));
$('pzNext').onclick = nextPuzzle;
$('pzFilter').onchange = () => { pz.cur = null; nextPuzzle(); };
$('pzHint').onclick = () => { if (!pz.cur || pz.shown) return; pz.hint = true; pzDraw(); $('pzMsg').className = 'msg'; $('pzMsg').textContent = `提示（${THEME_NAME[pz.cur.theme]}）：${THEME_HINT[pz.cur.theme]}`; };
$('pzShow').onclick = () => {
  if (!pz.cur || pz.shown) return;
  if (!pz.tries) pzRecord(false);
  pz.shown = true; pzDraw();
  $('pzMsg').className = 'msg'; $('pzMsg').innerHTML = `答案是 <b>${pz.cur.answer.toUpperCase()}</b>（粗圈）。【${THEME_NAME[pz.cur.theme]}】${esc(pz.cur.why)}`;
  pzScore();
};

// ---------- AI 對戰 ----------
const LEVELS = {
  1: { name: '入門', depth: 1, noise: 45 },
  2: { name: '初級', depth: 2, noise: 12 },
  3: { name: '中級', depth: 4, exactAt: 10 },
  4: { name: '高級', depth: 6, exactAt: 14, timeMs: 2500 },
  5: { name: '大師', depth: 10, exactAt: 16, timeMs: 3500 },
};
$('aiLevel').value = store.get('aiLevel', '3');
$('aiColor').value = store.get('aiColor', '1');
$('aiCoach').checked = store.get('aiCoach', true);
const ai = { b: null, p: BLACK, me: BLACK, hist: [], over: false, gen: 0, last: 0, thinking: false, hint: 0, moveNo: 0 };
function aiNew() {
  aiW.restart(); helpW.restart();
  Object.assign(ai, { b: E.start(), p: BLACK, me: +$('aiColor').value, hist: [], over: false, gen: ai.gen + 1, last: 0, thinking: false, hint: 0, moveNo: 0 });
  $('coachLog').innerHTML = '';
  aiMsg(ai.me === BLACK ? '你執黑先下。' : 'AI 執黑先下。');
  aiDraw(); aiRecordShow();
  if (ai.p !== ai.me) aiTurn();
}
function aiMsg(t, cls = '') { const m = $('aiMsg'); m.className = 'msg ' + cls; m.textContent = t; }
function aiDraw() {
  if (!ai.b) return;
  drawBoard($('aiBoard'), ai.b, { last: ai.last, legal: !ai.over && !ai.thinking && ai.p === ai.me ? ai.me : [], hint: ai.hint });
  const c = E.count(ai.b), mb = E.mobility(ai.b, BLACK), mw = E.mobility(ai.b, WHITE);
  const who = p => p === ai.me ? '你' : 'AI';
  $('aiStat').innerHTML = [BLACK, WHITE].map(p => `<div class="side ${!ai.over && ai.p === p ? 'turn' : ''}">${p === BLACK ? '●' : '○'} ${CN(p)}（${who(p)}）<br><b>${p === BLACK ? c.black : c.white}</b> 子・可走 <b>${p === BLACK ? mb : mw}</b> 步</div>`).join('');
}
function aiRecordShow() { const r = store.get('aiRec', {})[$('aiLevel').value] || { w: 0, l: 0, d: 0 }; $('aiRecord').textContent = `${LEVELS[$('aiLevel').value].name}：${r.w} 勝 ${r.l} 敗 ${r.d} 和`; }
function aiAdvance() {
  ai.p = 3 - ai.p;
  if (!E.moves(ai.b, ai.p).length) {
    if (!E.moves(ai.b, 3 - ai.p).length) return aiOver();
    sfx.pass();
    const who = ai.p === ai.me ? '你沒有地方可下，停手一次' : 'AI 沒有地方可下，停手一次';
    ai.p = 3 - ai.p;
    aiMsg(who + '。', 'ok');
    aiDraw();
    if (ai.p !== ai.me) aiTurn(true);
    return;
  }
  if (ai.p !== ai.me) aiTurn();
  else aiDraw();
}
function aiTurn(keepMsg) {
  ai.thinking = true; const gen = ai.gen, t0 = Date.now();
  if (!keepMsg) aiMsg('AI 思考中…');
  aiDraw();
  // 先讓瀏覽器把玩家的子畫出來，再開始算
  requestAnimationFrame(() => setTimeout(async () => {
    const r = await aiW.run('best', ai.b, ai.p, LEVELS[$('aiLevel').value]);
    const wait = Math.max(0, 350 - (Date.now() - t0));
    setTimeout(() => {
      if (gen !== ai.gen || !r) return;
      const a = E.after(ai.b, r.move, ai.p);
      ai.b = a.board; ai.last = r.move; ai.thinking = false; ai.hint = 0;
      sfx.stone(a.flipped.length);
      aiMsg(`AI 下 ${NM(r.move)}。輪到你。`);
      aiAdvance();
    }, wait);
  }, 0));
}
function aiOver() {
  ai.over = true; ai.thinking = false;
  const c = E.count(ai.b), mine = ai.me === BLACK ? c.black : c.white, his = ai.me === BLACK ? c.white : c.black;
  const res = mine > his ? 'w' : mine < his ? 'l' : 'd';
  const rec = store.get('aiRec', {}), k = $('aiLevel').value; rec[k] = rec[k] || { w: 0, l: 0, d: 0 }; rec[k][res]++; store.set('aiRec', rec);
  aiMsg(`終局：黑 ${c.black} ： 白 ${c.white}　${res === 'w' ? '你贏了！' : res === 'l' ? 'AI 贏了。' : '平手。'}`, res === 'w' ? 'ok' : res === 'l' ? 'bad' : '');
  res === 'w' ? sfx.win() : res === 'l' ? sfx.lose() : sfx.ok();
  aiDraw(); aiRecordShow();
}
function aiTap(s) {
  if (!ai.b || ai.over || ai.thinking || ai.p !== ai.me) return;
  if (!E.isLegal(ai.b, s, ai.me)) { aiMsg(`${NM(s)} 不能下（要能夾住對手的子）。`); return; }
  const before = ai.b.slice();
  ai.hist.push({ b: before, last: ai.last, moveNo: ai.moveNo });
  const a = E.after(ai.b, s, ai.me);
  ai.b = a.board; ai.last = s; ai.hint = 0; ai.moveNo++;
  sfx.stone(a.flipped.length);
  if ($('aiCoach').checked) coachCheck(before, ai.me, s, ai.gen, ai.moveNo);
  aiAdvance();
}
$('aiBoard')._tap = aiTap;
attachLoupe($('aiBoard'), s => ai.b && !ai.over && !ai.thinking && ai.p === ai.me && E.isLegal(ai.b, s, ai.me));
$('aiNew').onclick = aiNew;
$('aiColor').onchange = () => { store.set('aiColor', $('aiColor').value); aiNew(); };
$('aiLevel').onchange = () => { store.set('aiLevel', $('aiLevel').value); aiRecordShow(); };
$('aiCoach').onchange = () => store.set('aiCoach', $('aiCoach').checked);
$('aiUndo').onclick = () => {
  if (!ai.hist.length) return;
  aiW.restart(); helpW.restart();
  const h = ai.hist.pop();
  Object.assign(ai, { b: h.b, last: h.last, p: ai.me, over: false, thinking: false, gen: ai.gen + 1, hint: 0, moveNo: h.moveNo });
  aiMsg('已悔棋，輪到你。'); aiDraw();
};
$('aiHint').onclick = async () => {
  if (!ai.b || ai.over || ai.thinking || ai.p !== ai.me) return;
  const gen = ai.gen; aiMsg('思考提示中…');
  const an = await helpW.run('analyze', ai.b, ai.me, { depth: 6, exactAt: 14, timeMs: 4000 });
  if (gen !== ai.gen || !an) { aiMsg('輪到你。'); return; }
  ai.hint = an[0].move; aiDraw();
  aiMsg(`提示：可以考慮 ${NM(an[0].move)}（虛線圈）` + (an[0].exact ? `，完美下法最後${fmtDiff(an[0].score)}。` : '。'));
};

// 教練：比較你下的手與引擎最佳手，指出策略上的失誤
async function coachCheck(before, me, s, gen, no) {
  const an = await helpW.run('analyze', before, me, { depth: 5, exactAt: 12, timeMs: 6000 });
  if (gen !== ai.gen || !an) return;
  const best = an[0], mine = an.find(a => a.move === s);
  if (!mine) return;
  const loss = best.score - mine.score, exact = best.exact;
  const small = exact ? 4 : 18, big = exact ? 10 : 45;
  const f = feat(before, s, me);
  let html, cls = '';
  if (an.length === 1) html = `${NM(s)} 是唯一可下的一手。`;
  else if (s === best.move || loss <= 0) html = `好棋 ✓ ${NM(s)} 是引擎最佳。` + (exact ? `完美下法最後${fmtDiff(best.score)}。` : '');
  else if (loss < small) html = `${NM(s)} 還可以（引擎最佳是 ${NM(best.move)}，差不多）。`;
  else {
    const fb = feat(before, best.move, me), why = [];
    if (f.givesCorner.length) why.push(`送角：AI 可以取 ${f.givesCorner.map(NM).join('、')}`);
    if (f.x) why.push(`${NM(s)} 是 X 位，旁邊的角還空著`);
    else if (f.c && !f.givesCorner.length) why.push(`${NM(s)} 是 C 位，角還空著`);
    if (f.oppMob >= fb.oppMob + 3) why.push(`AI 可走 ${f.oppMob} 步（${NM(best.move)} 只給 ${fb.oppMob} 步）`);
    if (f.myMob <= fb.myMob - 3) why.push(`自己的行動力變少（${f.myMob} 對 ${fb.myMob}）`);
    if (f.flips >= fb.flips + 4) why.push(`翻 ${f.flips} 子太多，邊界子變多`);
    if (!fb.corner && E.CORNERS.includes(best.move) === false && fb.flips <= 2 && f.flips > fb.flips + 2 && !why.length) why.push(`${NM(best.move)} 是安靜手，只翻 ${fb.flips} 子`);
    if (fb.corner) why.push(`${NM(best.move)} 可以取角`);
    cls = 'bad';
    html = `${loss >= big ? '<b>失誤</b>' : '小失誤'}：${NM(s)}${why.length ? '——' + why.join('；') : ''}。較好的是 <b>${NM(best.move)}</b>` +
      (exact ? `（完美下法：${NM(best.move)} ${fmtDiff(best.score)}，你這手 ${fmtDiff(mine.score)}）` : '') + '。';
    if (loss >= big) sfx.warn();
  }
  const div = document.createElement('div');
  div.className = 'coach ' + cls; div.innerHTML = `<small>第 ${no} 手</small> ${html}`;
  const log = $('coachLog'); log.prepend(div);
  while (log.children.length > 12) log.lastChild.remove();
}

// ---------- 名詞 ----------
function renderTerms() {
  const el = $('terms');
  el.innerHTML = `<div class="card"><small>圖例：方框＝邊界子或穩定子；數字＝該區空格數；圈、點＝重點位置。</small></div>` +
    TERMS.map((T, k) => `<div class="card term">${T.rows ? `<canvas class="board" id="tm${k}"></canvas>` : ''}<div><h3>${T.t}<small>${T.en}</small></h3><p>${T.d}</p></div></div>`).join('');
  TERMS.forEach((T, k) => {
    if (!T.rows) return;
    const b = E.fromRows(T.rows), am = autoMarks(b, T.auto);
    drawBoard($('tm' + k), b, { ...am, marks: { ...(T.marks || {}), ...(am.marks || {}) }, legal: T.showMoves ? E.moves(b, T.toMove === 'o' ? WHITE : BLACK) : [] });
  });
}

// ---------- 設定 ----------
function renderSettings() {
  const t = store.get('theme', 'light');
  $('settings').innerHTML = `<div class="card"><h3>配色</h3><div class="themes">${Object.entries(THEMES).map(([k, v]) =>
    `<button data-theme="${k}" class="${k === t ? 'on' : ''}"><span class="swatch" style="background:${v.board}"></span>${v.name}</button>`).join('')}</div>
    <p><small>閱讀器模式給電子紙閱讀器用：純黑白、粗線、無陰影。標記改用形狀：最後一手＝小方塊、合法點＝空心小圈、正解＝雙圈、錯誤＝叉、提示＝虛線圈、邊界子＝虛線方框。</small></p></div>
    <div class="card"><h3>音效</h3><div class="bar"><button id="sndSet">${store.get('sound', true) ? '🔊 開' : '🔇 關'}</button></div></div>
    <div class="card"><h3>棋盤</h3><label><input type="checkbox" id="legalSet" ${store.get('showLegal', true) ? 'checked' : ''}> 顯示可以下的位置（小點）</label></div>
    <div class="card"><h3>紀錄</h3><div class="bar"><button id="resetPz">清除練習題紀錄</button><button id="resetAi">清除對戰紀錄</button></div><small id="resetMsg"></small></div>
    <div class="card"><small>引擎：alpha-beta 搜尋（評估角、X／C 位、穩定子、行動力、邊界子），剩 10–16 格時完整精算。練習題答案皆經深度 8 搜尋或終盤精算驗證。所有資料只存在這台裝置。</small></div>`;
  document.querySelectorAll('.themes button').forEach(b => b.onclick = () => { applyTheme(b.dataset.theme); renderSettings(); redrawAll(); });
  $('sndSet').onclick = () => { store.set('sound', !store.get('sound', true)); sndShow(); renderSettings(); };
  $('legalSet').onchange = () => { store.set('showLegal', $('legalSet').checked); redrawAll(); };
  $('resetPz').onclick = () => { if (confirm('清除所有練習題作答紀錄？')) { store.set('pzStats', {}); $('resetMsg').textContent = '已清除練習題紀錄。'; } };
  $('resetAi').onclick = () => { if (confirm('清除所有 AI 對戰勝負紀錄？')) { store.set('aiRec', {}); $('resetMsg').textContent = '已清除對戰紀錄。'; aiRecordShow(); } };
}
function redrawAll() {
  lessonBoards.forEach(s => { if (document.body.contains($('ls0'))) s.draw(); });
  if (opState && $('opBoard')) opState.show();
  pzDraw(); aiDraw();
  if ($('terms').classList.contains('on')) renderTerms();
}
let rzT = 0;
addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(redrawAll, 120); });

// 鎖定縮放：iOS Safari 不理 user-scalable=no，另外擋雙指與連點放大
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd < 350 && !e.target.closest('input, select, textarea')) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
renderLessons();
