// ✕ in the middle of a word test against the older way of ending it (hzSettle: another test started from the same words): what is recorded must be equal.
// N = random tests, AT = first seed
const { pw, open } = require('./wordlib.js'), N = +process.env.N || 60, AT = +process.env.AT || 1;
(async () => { const b = await pw.chromium.launch(), p = await open(b, {}), r = await p.evaluate(async ([N, AT]) => { const bad = [], c = { equal: 0, nothing: 0 };
  const store = () => { const o = {}; Object.keys(localStorage).filter(k => /^q\./.test(k) && !/q\.(stats|statsWL|hifzTest|lastTest|hzWLog|hzResume|asrStats)$/.test(k)).sort().forEach(k => { if (localStorage.getItem(k) !== 'null') o[k] = localStorage.getItem(k); }); const a = JSON.stringify(L('asrStats') || {}); o.asr = a; return o; };
  const base = Object.assign({}, localStorage);
  for (let q = AT; q < AT + N; q++) { let x = q * 48271 % 2147483647; const R = n => { x = x * 48271 % 2147483647; return x % n; }, [s, n] = [[67, 30], [78, 40], [112, 4], [87, 19], [2, 286]][R(5)], from = 1 + R(n - 2), T = { lv: [25, 50, 100][R(3)], s, from, to2: Math.min(n, from + 2 + R(8)) }, rev = R(2), ran = R(97) / 97, z = R(100) / 100, L0 = Array.from({ length: 900 }, () => R(8) ? '1' : '0t2'[R(3)]), jump = R(3) === 0 && rev; Math.random = () => ran; const out = [];
    for (const how of ['x', 'settle']) { QA_repEnd(); localStorage.clear(); for (const k in base) localStorage.setItem(k, base[k]); await start(T, rev);
      const W = [...document.querySelectorAll('.ht-text .ht-w')], m = Math.floor(W.length * z); W.slice(0, m).forEach((e, i) => { if (i === m - 1 || (jump && i > m / 3 && i < m / 2)) return; const l = L0[i]; e.classList.add('shown', l === '0' || l === 't' ? 'miss' : l === '2' ? 'uns' : 'ok'); if (l === 't') e.dataset.tap = 1; }); if (m) W[m - 1].click();   // the last one by a tap: the app saves the resume point
      if (!m) { out.push(null); continue; } if (QA_rep()) { out.push(null); continue; }
      if (how === 'x') { document.getElementById('htX').click(); await wait(10); document.querySelector('.hz-choice .dlg-no').click(); await wait(10); } else { const e = document.getElementById('htA'); e.value = from === 1 ? 2 : 1; e.onchange(); } out.push(store()); }
    if (!out[0] || !out[1]) { c.nothing++; continue; } const d = Object.keys({ ...out[0], ...out[1] }).filter(k => out[0][k] !== out[1][k]); if (d.length) bad.push([q, T, rev, d.map(k => [k, (out[0][k] || '').slice(0, 300), (out[1][k] || '').slice(0, 300)])]); else c.equal++; }
  return { c, bad: bad.slice(0, 3), n: bad.length }; }, [N, AT]);
  console.log(JSON.stringify(r, null, 1), p.errs.join()); await b.close(); })();
