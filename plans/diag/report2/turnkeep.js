// 5.59: words heard while the page is turned by hand, and what is left of a piece when the next place opens. Text only (public ayat, no recordings).
// QK_WEB=<web> node turnkeep.js
const { pw, open } = require('../report559/wordlib.js');
(async () => { const b = await pw.chromium.launch(); let bad = 0;
  const run = async (ed, name, f, arg) => { const p = await open(b, { ls: { edition: ed, mode: 'pages' } }); let r; try { r = await p.evaluate(f, arg); } catch (e) { r = { err: e.message.slice(0, 900) }; } if (p.errs.length) r.errs = p.errs; await p.close(); return r; };
  // start a review of [s:a0 - s:a1] (and a second place), say the pieces as growing partials then a final; act at given moments
  const body = async o => { const w = ms => new Promise(q => setTimeout(q, ms)), g = (s, a) => QURAN.s[s - 1][3] + a - 1, base = QURAN.t.slice(0, 1) && ((s, a) => QURAN.t.slice(0, s - 1).reduce((n, x) => n + x.length, 0) + a - 1);
    hzFromSet(!o.strict); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', o.pl.map(x => [base(x[0], x[1]), base(x[0], x[2])])); await w(1300); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening');
    const tx = (s, a) => words(s, a).join(' '), h0 = [];
    for (const st of o.steps) { if (st.p) onRecite(st.p, 'partial'); if (st.f) onRecite(st.f, 'final'); if (st.t) qkTurn(st.t); if (st.r) window.dispatchEvent(new Event('hashchange')); await w(st.w || 120); h0.push(location.hash); }
    await w(1500); const V = __rec.V, R = window.QA_rep && QA_rep(); if (R) return { rep: 1, line: ((document.getElementById('rp') || document.body).innerText || '').replace(/\s+/g, ' ').trim().slice(0, 260), red: R.x, miss: [...R.l, ...R.u], extra: [], sum: R.sum.words + '/' + R.sum.all, hash: h0.filter((x, i) => x !== h0[i - 1]) };
    return { red: Object.keys(V).filter(k => V[k] === 0), miss: o.want.filter(k => V[k] !== 1), extra: Object.keys(V).filter(k => !o.want.includes(k)), hash: h0.filter((x, i) => x !== h0[i - 1]) }; };
  for (const ed of (process.argv[2] || "harmain,kfgqpc,shamarly,kfold").split(",")) {
    const p = await open(b, { ls: { edition: ed, mode: 'pages' } });
    // an ayah in the middle of a page with two short ones after it, on the same page
    const at = await p.evaluate(() => { const L = QURAN.t[1], n = a => words(2, a).length, k = a => words(2, a).map((x, i) => '2:' + a + ':' + i); return { t: [204, 205, 206].map(a => words(2, a)), k: [204, 205, 206].map(k), e: words(2, 230), ek: k(230) }; }); await p.close();
    const [A, B, C] = at.t, J = (x, i, j) => x.slice(i, j).join(' '), W = at.k;
    const T = {
      flick: { pl: [[2, 204, 206]], steps: [{ f: A.join(' '), w: 400 }, { p: J(B, 0, 8) }, { p: J(B), w: 60 }, { t: -1, w: 1500 }, { p: J(B) }, { t: 1, w: 1500 }, { p: J(B) + ' ' + J(C, 0, 5) }, { f: J(B) + ' ' + J(C) }], want: [...W[0], ...W[1], ...W[2]] },
      redraw: { pl: [[2, 204, 206]], steps: [{ f: A.join(' '), w: 400 }, { p: J(B, 0, 8) }, { p: J(B), w: 60 }, { r: 1, w: 500 }, { p: J(B) + ' ' + J(C, 0, 5) }, { f: J(B) + ' ' + J(C) }], want: [...W[0], ...W[1], ...W[2]] },
      away: { pl: [[2, 204, 206]], steps: [{ f: A.join(' '), w: 400 }, { p: J(B, 0, 8) }, { p: J(B), w: 60 }, { t: 1, w: 1500 }, { f: J(B) }, { t: -1, w: 1500 }, { f: J(C) }], want: [...W[0], ...W[1], ...W[2]] },
      // the reader stays on the other page: the rest of the piece is not on it, what was heard before the turn stays right and nothing there turns red in the test
      stay: { pl: [[2, 204, 206]], steps: [{ f: A.join(' '), w: 400 }, { p: J(B, 0, 8) }, { p: J(B), w: 60 }, { t: 1, w: 1500 }, { p: J(B) }, { f: J(B) }], want: [...W[0], ...W[1]] },
      // turned while an ayah is half read, and the end corrected: a word left out in the partial is right in the final
      half: { pl: [[2, 204, 206]], steps: [{ f: A.join(' '), w: 400 }, { p: J(B, 0, 5) + ' ' + J(B, 6, 9), w: 60 }, { t: -1, w: 1500 }, { t: 1, w: 1500 }, { f: J(B) }, { f: J(C) }], want: [...W[0], ...W[1], ...W[2]] },
      // a real slip and a word left out are still found after a turn
      slip: { pl: [[2, 204, 206]], steps: [{ f: A.join(' '), w: 400 }, { p: J(B, 0, 8), w: 60 }, { t: -1, w: 1500 }, { t: 1, w: 1500 }, { f: J(B, 0, 9) + ' زززز ' + J(B, 10, 14) }, { f: J(C) }], want: [...W[0], ...W[1], ...W[2]], red: ['2:205:9'] },
      left: { pl: [[2, 230, 230], [2, 232, 232]], steps: [{ p: J(at.e, 0, 12) }, { p: J(at.e), w: 900 }, { f: J(at.e, 0, 6) + ' يا ' + J(at.e, 6, 26) + ' ي بينها ' + J(at.e, 27, 40) }], want: at.ek },
      same: { pl: [[2, 230, 230], [2, 232, 232]], steps: [{ p: J(at.e, 0, 12) }, { p: J(at.e), w: 900 }, { f: J(at.e) }], want: at.ek } };
    for (const k in T) { const r = await run(ed, k, body, { ...T[k], strict: process.argv[3] === 'strict' }), er = (T[k].red || []).join(), ok = !r.err && !r.errs && r.red.join() === er && r.miss.filter(x => er.indexOf(x) < 0).length === 0 && !r.extra.length; if (!ok) bad++; console.log(ed, k, ok ? 'ok' : 'BAD', ok ? (r.rep ? 'report ' + r.sum + ' ' + r.line : '') : JSON.stringify(r).slice(0, 1100)); } }
  console.log('BAD', bad); await b.close(); })();
