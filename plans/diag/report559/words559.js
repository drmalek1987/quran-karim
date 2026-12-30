// A look at the word test's report: the numbers, the marks, an objection and its undo, a practice; pictures to compare with word-test/
const { pw, open } = require('./wordlib.js'), out = process.env.SHOTS || __dirname;
(async () => { const b = await pw.chromium.launch();
  await Promise.all([['main', { seed: 9, dpr: 2 }], ['en', { seed: 9, dpr: 2, vp: { width: 320, height: 640 }, ls: { lang: 'en', theme: 'dark' } }]].map(async ([n, o]) => { const p = await open(b, o), shot = x => p.screenshot({ path: out + '/wt-' + n + '-' + x + '.png' });
    const r = await p.evaluate(async () => { const o = {}; await start({ lv: 100, s: 67, from: 1, to2: 14 }); mic();
      const W = a => words(67, a); say(W(1).concat(W(2)).map((x, i) => i === 7 ? 'زيتون' : x).join(' ')); await wait(40);
      for (let a = 3; a <= 10; a++) { say(W(a).map((x, i) => (a === 5 && i === 3) || (a === 8 && i === 2) ? 'زيتون' : x).join(' ')); await wait(30); }
      o.part2 = [location.hash, document.querySelector('.ht-range') && document.querySelector('.ht-range').textContent.slice(0, 160), document.getElementById('htRes').textContent];
      say(W(11).join(' ')); await wait(30); document.querySelectorAll('.ht-w:not(.shown)')[2].click(); await wait(30); const left = () => [...document.querySelectorAll('.ht-text .ht-w:not(.shown)')].map(e => e.textContent);
      say([...document.querySelectorAll('.ht-text .ht-w')].filter(e => e.dataset.a === '12').map(e => e.textContent).join(' ')); await wait(30); say(W(13).join(' ')); await wait(30); say(W(14).join(' ')); await wait(300);
      o.rp = (document.getElementById('rp') || {}).textContent; o.left = left().length; o.q = QA_ht(); if (o.q.parts) o.q.parts = o.q.parts.map(x => x.a + '-' + x.b + ' ' + x.v.replace(/[^0t2]/g, '') + ' ' + x.v.length); return o; });
    console.log(n, JSON.stringify(r, null, 1)); await shot('1line'); if (!r.rp) return;
    const click = (s, w) => p.evaluate(async ([s, w]) => { document.querySelector(s).click(); await wait(w || 350); return { rp: document.getElementById('rp') && document.getElementById('rp').innerText.replace(/\n+/g, ' | '), marks: [...document.querySelectorAll('.ht-rp')].map(e => e.className + ':' + e.textContent), range: (document.querySelector('.ht-range') || {}).textContent, q: QA_ht().at, y: scrollY, lt: L('lastTest') }; }, [s, w]);
    console.log(n, 'card', await click('.rp-line')); await shot('2card'); console.log(n, 'x', await click('.rp-chip.rp-x')); await shot('3walk'); console.log(n, 'obj', await click('.rp-ob')); console.log(n, 'next', await click('[data-d="1"]'));
    await click('[data-d="0"]'); await click('.rp-line'); console.log(n, 'again', await click('[data-b="again"]', 600)); await shot('4again');
    console.log(n, await p.evaluate(() => [QA_ht(), document.querySelector('.ht-agh').innerText, look()]));
    console.log(n, 'end', await click('#htAgX')); await shot('5end'); console.log(n, 'errs', p.errs); }));
  await b.close(); })();
