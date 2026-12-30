// Is there a third state «not heard» in the word test? A word left out inside a piece, before a piece (strict / review), and a jump to the end.
const { pw, open } = require('./wordlib.js');
(async () => { const b = await pw.chromium.launch(), p = await open(b, { seed: 5 });
  const r = await p.evaluate(async () => { const o = {}, W = [1, 2, 3, 4, 5].map(a => words(67, a)).flat(), st = { lv: 100, s: 67, from: 1, to2: 5 };
    const run = async (name, free, pieces) => { await start(st, free); mic(); for (const [i, j, skip] of pieces) { say(W.slice(i, j).filter((x, n) => !(skip || []).includes(i + n)).join(' ')); await wait(40); } o[name] = { look: look(), ended: !L('hzResume') && !!L('hifzScores'), sc: (L('lastTest') || {}).sc }; localStorage.removeItem('q.lastTest'); localStorage.removeItem('q.hifzScores'); if (window.QA_repEnd) QA_repEnd(); document.getElementById('htMic').classList.contains('rec') && document.getElementById('htMic').click(); };
    const n = W.length; o.n = n;
    await run('insidePiece', false, [[0, 12, [8, 9]], [12, n]]);
    await run('strictJump', false, [[0, 8], [20, n]]);
    await run('reviewJump', true, [[0, 8], [20, n]]);
    await run('reviewJumpThenBack', true, [[0, 8], [20, n], [8, 20]]);
    return o; });
  console.log(JSON.stringify(r, null, 1), p.errs); await b.close(); })();
