// 獨立驗證 puzzles.js：終盤題重新完整精算；中盤題用比產生時更深的 depth 9 重算。
// 答案必須是唯一最佳；印出每題結果，有問題時 exit 1。
global.window = {};
require('../puzzles.js');
const E = require('../engine.js');
let bad = 0;
for (const q of window.PUZZLES) {
  const b = E.fromRows(q.rows), p = q.toMove === 'x' ? 1 : 2;
  const t = Date.now();
  const res = q.exact ? E.analyze(b, p, { exactAt: 64 }) : E.analyze(b, p, { depth: 9 });
  const ok = E.name(res[0].move) === q.answer && res[0].score > res[1].score;
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'BAD'} ${q.id.padEnd(11)} ${q.exact ? 'exact' : 'd9   '} ans=${q.answer} top=${E.name(res[0].move)}:${res[0].score} 2nd=${E.name(res[1].move)}:${res[1].score} ${Date.now() - t}ms`);
}
console.log(bad ? `${bad} puzzles disagree` : `all ${window.PUZZLES.length} verified`);
process.exit(bad ? 1 : 0);
