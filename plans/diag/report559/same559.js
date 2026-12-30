// The same random word tests on two builds (OLD=folder of the old web, and web/): what is stored after every step must be the same text, except the new
// fields: q.hifzTest.rp, q.hzWLog, lastTest.lv, and lastTest at the end of a test (now the whole test, before only its last surah)
const { pw, open } = require('./wordlib.js'), path = require('path'), cp = require('child_process');
if (process.env.ONE) (async () => { const b = await pw.chromium.launch(), out = [];
  for (let seed = +process.env.FROM; seed < +process.env.TO; seed++) { const p = await open(b, { seed: seed * 7919 + 3 });
    out.push(await p.evaluate(async seed => { let x = seed * 48271 % 2147483647; const R = n => { x = x * 48271 % 2147483647; return x % n; }, log = [];
      const all = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!/^q\./.test(k) || k === 'q.hzWLog') continue; let v = localStorage.getItem(k); if (/q\.(hifzTest|hzResume|lastTest)$/.test(k) && v) { v = JSON.parse(v); if (v) { delete v.rp; if (v.state && v.state.ht) delete v.state.ht.rp; if (k === 'q.lastTest') v = { r: v.sc != null }; } v = JSON.stringify(v); } o[k] = v; } return JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])); };
      const S = [[67, 30], [78, 40], [112, 4], [103, 3], [87, 19], [93, 11], [36, 83], [108, 3]];
      for (let t = 0; t < 4; t++) { const [s, n] = S[R(S.length)], from = 1 + R(Math.max(1, n - 3)), lv = [25, 50, 100][R(3)], rev = R(2), G = (s, a) => { let g = a - 1; for (let i = 1; i < s; i++) g += QURAN.s[i - 1][3]; return g; };
        localStorage.setItem('q.hifzFlip', JSON.stringify(!!R(3)));
        const st = { lv, s, from }; if (rev) { st.end = G(s, Math.min(n, from + R(14))); st.n = 1 + R(10); if (R(2)) { const g = G(112, 1); st.pc = [[g, g + 2]]; st.pn = 1; st.pt = 2; } } else if (R(2)) st.to2 = Math.min(n, from + R(12));
        await start(st, rev); log.push(['start', JSON.stringify(st), all()]);
        const voice = R(2); let on = false;
        for (let i = 0; i < 40; i++) { const hid = [...document.querySelectorAll('.ht-text .ht-w:not(.shown)')], rows = [...document.querySelectorAll('.ht-text .ht-w, .ht-text .ht-v')];
          if (!hid.length || document.getElementById('rp')) { const nx = document.getElementById('htNext'); if (nx && R(4)) { if (on) { document.getElementById('htMic') && document.getElementById('htMic').classList.contains('rec') && document.getElementById('htMic').click(); on = false; } nx.click(); await wait(60); log.push(['next', '', all()]); continue; } break; }
          if (voice && R(8)) { if (!on || !document.getElementById('htMic').classList.contains('rec')) { mic(); on = true; }
            const f = rows.indexOf(hid[0]), len = 3 + R(14); let ws = rows.slice(f, f + len).map(e => e.textContent); const bad = R(3) ? -1 : R(ws.length); ws = ws.map((w, j) => j === bad ? 'زيتون' : w); say(ws.join(' ')); await wait(30); log.push(['say', ws.join(' '), all()]); }
          else { const e = hid[R(hid.length)]; if (R(5) === 0) window.__htFinish(); else e.click(); await wait(15); log.push(['tap', e.textContent, all()]); } }
        const m = document.getElementById('htMic'); if (m && m.classList.contains('rec')) m.click(); await wait(30); }
      return log; }, seed)); if (p.errs.length) out.push([['ERR', p.errs.join(), '']]); await p.context().close(); }
  require('fs').writeFileSync(process.env.ONE, JSON.stringify(out)); await b.close(); })();
else { const N = +process.env.N || 20, fs = require('fs'), os = require('os'), f = n => path.join(os.tmpdir(), 'same559-' + (process.env.AT || 1) + n + '.json');
  const run = (n, web) => new Promise((ok, no) => cp.spawn(process.execPath, [__filename], { env: Object.assign({}, process.env, { ONE: f(n), QK_WEB: web, FROM: +(process.env.AT || 1), TO: +(process.env.AT || 1) + N }), stdio: 'inherit' }).on('exit', c => c ? no(c) : ok()));
  Promise.all([run('old', process.env.OLD), run('new', path.join(__dirname, '../../../web'))]).then(() => { const A = JSON.parse(fs.readFileSync(f('old'))), B = JSON.parse(fs.readFileSync(f('new'))); let bad = 0, steps = 0, done = 0;
    A.forEach((a, i) => { const b = B[i] || []; for (let j = 0; j < Math.max(a.length, b.length); j++) { steps++; if (JSON.stringify(a[j]) !== JSON.stringify(b[j])) { if (bad++ < 4) { const x = a[j] || [], y = b[j] || []; console.log('DIFF session', i, 'step', j, x[0], y[0], x[1] === y[1]); try { const X = new Map(JSON.parse(x[2])), Y = new Map(JSON.parse(y[2])); for (const k of new Set([...X.keys(), ...Y.keys()])) if (X.get(k) !== Y.get(k)) console.log(' ', k, '\n   old', String(X.get(k)).slice(0, 500), '\n   new', String(Y.get(k)).slice(0, 500)); } catch (e) { console.log(x, y); } } break; } } });
    const c = {}; A.flat().forEach(z => c[z[0]] = (c[z[0]] || 0) + 1); console.log(JSON.stringify(c), 'sessions', A.length, 'steps', steps, 'different', bad); }); }
