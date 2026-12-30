// Pictures of the low voice / noise line: node sndshot559.js <out prefix>
const { pw, open } = require('./wordlib.js');
(async () => { const b = await pw.chromium.launch(), out = [];
  for (const [n, ls, vp, l] of [['ar', {}, { width: 360, height: 740 }, { s: 20, sp: -54, n: 30, p: -55, q: -72 }], ['en', { lang: 'en', theme: 'dark' }, { width: 320, height: 640 }, { s: 25, sp: -30, n: 30, p: -30, q: -34 }]]) { const p = await open(b, { ls, vp, dpr: 2 });
    out.push(await p.evaluate(async l => { await start({ lv: 100, s: 67, from: 1, to2: 5 }); mic(); for (let a = 1; a <= 5; a++) say(words(67, a).map((w, i) => i % 3 === 2 ? 'زخرف' : w).join(' ')); await wait(300); document.querySelector('.rp-line').click(); onMicInfo('level', JSON.stringify(l)); await wait(200); return [document.querySelector('.rp-snd').innerText, document.documentElement.scrollWidth <= innerWidth]; }, l)); await p.screenshot({ path: process.argv[2] + '-' + n + '.png' }); }
  console.log(JSON.stringify(out)); await b.close(); })();
