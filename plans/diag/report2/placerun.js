// Two places of a test, the second on an earlier page, tapped through with the processor stopping at random (a slow phone): the pages must not run away.
// QK_WEB=<web> [ED=shamarly] [SEC=70] [AT=1] node placerun.js      prints who asked for the wrong page (the stack)
const { pw, open } = require('../report559/wordlib.js');
(async () => { const b = await pw.chromium.launch(), T0 = Date.now(), SEC = +process.env.SEC || 70; let bad = 0, n = 0; let seed = +process.env.AT || 1; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const ps = await Promise.all([0, 1, 2].map(() => open(b, { ls: { edition: process.env.ED || 'shamarly', mode: 'pages' } })));
  await Promise.all(ps.map(async p => { while (Date.now() - T0 < SEC * 1000) { const s = Math.floor(rnd() * 1e9), r = await p.evaluate(async s => { let n = 0; for (let i = 1; i < 26; i++) n += QURAN.s[i - 1][3]; const w = ms => new Promise(q => setTimeout(q, ms)), seen = [], rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    if (!window.__st) { window.__st = []; const f = window.setTimeout; Error.stackTraceLimit = 30; const o = history.pushState; window.setTimeout = function (g, ms, ...a) { const e = new Error('set ' + ms); return f(typeof g === 'function' ? function () { window.__from = e.stack; try { return g.apply(this, arguments); } finally { window.__from = null; } } : g, ms, ...a); };
      window.addEventListener('hashchange', () => { __st.push([location.hash, String(window.__was || '')]); }, true); }
    if (hzTestInfo()) hifzToggle(); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); location.hash = '#/hifzlog'; await w(500); __st.length = 0;
    hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[n + 38, n + 40], [n, n + 4]]); await w(900); const t0 = Date.now(), log = [];
    while (Date.now() - t0 < 9000 && hzTestInfo()) { const h = hzTestInfo().pn + ' ' + location.hash; if (seen[seen.length - 1] !== h) { seen.push(h); log.push(Date.now() - t0 + ' ' + h); if (seen.length > 5) break; } const b = document.querySelector('#hifzBar .hz-main'); if (b) b.click(); if (rnd() < 0.12) { const e = Date.now() + rnd() * 1500; while (Date.now() < e); } await w(60); }
    return { over: !hzTestInfo(), want: QURAN.p[25][4], from: QURAN.p[25][0], seen, log }; }, s); n++;
    if (r.seen.some(x => x[0] === '2' && (+x.split('/')[2] < r.from || +x.split('/')[2] > r.want)) || r.seen.length > 4) { bad++; if (bad < 4) console.log(s, r.from, r.want, r.over, r.log.join(', ')); } } }));
  console.log(bad + ' of ' + n + ' ran away'); await b.close(); })();
