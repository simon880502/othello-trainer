// 搜尋放在背景執行緒，畫面不會卡住
importScripts('engine.js?v=1');
self.onmessage = e => {
  const { id, type, board, p, opts } = e.data;
  const b = Int8Array.from(board);
  let result = null;
  if (type === 'best') { const r = OT.bestMove(b, p, opts); result = r && { move: r.move, score: r.score, exact: !!r.exact }; }
  if (type === 'analyze') result = OT.analyze(b, p, opts);
  self.postMessage({ id, result });
};
