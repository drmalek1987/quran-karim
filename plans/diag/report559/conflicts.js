// 5.59: the conflicts between the settled decisions and today's code, shown on the app itself (web/ is only read). usage: node conflicts.js c1|c2|c4|effect (run them side by side)
const path = require('path'), cp = require('child_process'), root = cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(), pw = require(path.join(root, '@playwright/test/node_modules/playwright'));
const W = require('url').pathToFileURL(path.resolve(__dirname, '../../../web/index.html')).href;
(async () => {
  const part = process.argv[2], b = await pw.chromium.launch(), wait = ms => new Promise(r => setTimeout(r, ms));
  const open = async () => { const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage(); p.on('pageerror', e => console.log('PAGE ERROR', e.message));
    await p.addInitScript(() => { window.QA_NOFS = true; window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; [['tour', 1], ['micTips', 1], ['mode', 'pages'], ['edition', 'kfgqpc'], ['skipTip', true], ['skipAlert', false], ['errAlert', false]].forEach(([k, v]) => localStorage.getItem('q.' + k) || localStorage.setItem('q.' + k, JSON.stringify(v))); });
    await p.goto(W); await wait(900); await p.evaluate(() => document.querySelectorAll('.dlg-back,.tour,.tour-back').forEach(x => x.remove())); return p; };
  // recites s:a1-a2. drop = {ayah: [word indexes left out]}, bad = {ayah: [indexes replaced]}, uns = {ayah: [indexes judged «not sure»]}, rem = presses of «ذكِّرني» first
  const run = async (s, a1, a2, o = {}) => { const p = await open();
    await p.evaluate(([s, a1, a2]) => window.hzTestStart({ k: 'a', s, a1, a2, w: 'o' }, 'm'), [s, a1, a2]); await wait(1300);
    for (let i = 0; i < (o.rem || 0); i++) { await p.click('#hifzBar [data-c=nx]'); await wait(60); }
    await p.click('#hifzBar [data-c=mic]'); await wait(200); await p.evaluate(() => onRecite('', 'state:listening'));
    let yellow = 0, yellowAfter = 0;
    for (let a = a1; a <= a2; a++) {
      if (a === a2 && o.uns) await p.evaluate(([s, u]) => { for (const a in u) u[a].forEach(i => { window.__rec.V[s + ':' + a + ':' + i] = 2; }); QA_hifz.paint(); }, [s, o.uns]);
      if (a === a2) { yellowAfter = await p.evaluate(() => document.querySelectorAll('.rc-unsw').length); await p.evaluate(() => { window.__tail = null; }); }
      await p.evaluate(([s, a, d, x]) => { const w = QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)); onRecite(w.map((y, i) => x.includes(i) ? 'زخرف' : y).filter((y, i) => !d.includes(i)).join(' '), 'final'); }, [s, a, (o.drop || {})[a] || [], (o.bad || {})[a] || []]); await wait(250); }
    await wait(2600);
    const r = await p.evaluate(() => { const L = k => JSON.parse(localStorage.getItem('q.' + k)); const d = document.querySelector('.rc-dlg'), n = d && [...d.querySelectorAll('.rc-stats b')].map(x => x.textContent); return { ask: (document.querySelector('.hz-choice') || {}).innerText, seen: QA_hifz.test && Object.keys(QA_hifz.test.seen), V0: Object.keys(window.__rec.V || {}).filter(x => window.__rec.V[x] === 0), skp: Object.keys(window.__rec.skp || {}), dialog: n, text: d && d.innerText.replace(/\s+/g, ' ').slice(0, 260), last: L('lastTest'), log: (L('reciteLog') || [])[0], sched: L('hzSched'), masksLeft: document.querySelectorAll('.rc-badw,.rc-unsw,.rc-skipw').length }; });
    r.yellowBoxesOnShownAyat = yellowAfter; await p.context().close(); return r; };
  const show = (t, r) => console.log('\n## ' + t + '\n' + JSON.stringify(r));
  if (part === 'c1') show('all right', await run(67, 1, 6));
  if (part === 'c1') show('C1: 8 words «not sure», 0 wrong', await run(67, 1, 6, { uns: { 1: [1, 2], 2: [3, 4, 5], 3: [2, 3, 4] } }));
  if (part === 'c4') { const [x, y, z] = await Promise.all([run(67, 1, 6, { bad: { 3: [4, 7] } }), run(67, 1, 6, { drop: { 4: [2, 3, 4] } }), run(67, 1, 6, { rem: 3, bad: { 3: [4] } })]);
    show('C4a: 2 wrong words', x); show('C4b: 3 words left out inside an ayah', y); show('C4c: 3 reminders + 1 wrong', z); }
  // C2: extra words said inside an ayah: is anything recorded?
  if (part === 'c2') { const p = await open(); await p.evaluate(() => window.hzTestStart({ k: 'a', s: 112, a1: 1, a2: 4, w: 'o' }, 'm')); await wait(1200); await p.click('#hifzBar [data-c=mic]'); await p.evaluate(() => onRecite('', 'state:listening'));
    for (const t of ['قل هو الله العظيم الكبير احد', 'الله الصمد', 'لم يلد ولم يولد', 'ولم يكن له كفوا احد']) { await p.evaluate(t => onRecite(t, 'final'), t); await wait(250); } await wait(2500);
    show('C2: two extra words said', await p.evaluate(() => ({ text: document.querySelector('.rc-dlg').innerText.replace(/\s+/g, ' '), log: JSON.parse(localStorage.getItem('q.reciteLog'))[0] }))); await p.context().close(); }
  // C1 effect: hzRecord on real units with u «not sure» words in 100, today's rule against «tw» (tested words without the unsure ones, a field hzRecord already takes)
  if (part === 'effect') { const p = await open(); show('C1 effect on the review date', await p.evaluate(() => { const out = {}, ay = u => { const r = []; for (let s = u.s0; s <= u.s1; s++) for (let a = s === u.s0 ? u.a0 : 1; a <= (s === u.s1 ? u.a1 : QURAN.s[s - 1][3]); a++) r.push(s + ':' + a); return r; }, nw = k => { const [s, a] = k.split(':'); return QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).length; };
      const U = hzUnits().filter((u, i) => i % 9 === 0); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      for (const uns of [0.2, 0.5, 1, 2, 5]) for (const err of [0, 5, 9, 14]) { let n = 0, diff = 0, ds = 0, mx = 0, lower = 0;
        for (const u of U) { const ks = ay(u), one = tw => { localStorage.removeItem('q.hzSched'); localStorage.removeItem('q.hifzAyat'); localStorage.removeItem('q.hzOut'); localStorage.removeItem('q.hzDay'); const sum = Object.values(W).reduce((a, x) => a + x.w - (tw ? x.u : 0), 0), bd = Object.values(W).reduce((a, x) => a + x.b, 0), sc = Math.round((sum - bd) / sum * 100); const m = {}, bad = {}, T = {}; ks.forEach(k => { m[k] = !W[k].b; if (W[k].b) bad[k] = W[k].b; T[k] = W[k].w - W[k].u; }); hzRecord(m, sc, Object.assign({ bad, rev: true, sp: {} }, tw ? { tw: T } : {})); const e = (JSON.parse(localStorage.getItem('q.hzSched')) || {})[u.id]; return [sc, e ? e.iv : null]; };
          const W = {}; ks.forEach(k => { const x = W[k] = { w: nw(k), u: 0, b: 0 }; for (let i = 0; i < x.w; i++) { const r = rnd() * 100; if (r < uns) x.u++; else if (r < uns + err) x.b++; } });
          const A = one(false), B = one(true); n++; if (A[1] !== B[1]) diff++; ds += A[0] - B[0]; mx = Math.max(mx, A[0] - B[0]); if (B[1] !== null && A[1] !== null && B[1] > A[1]) lower++; }
        out['unsure ' + uns + '% wrong ' + err + '%'] = { units: n, dateChanged: diff, laterDate: lower, meanDrop: +(ds / n).toFixed(2), maxDrop: mx }; }
      // an ayah with every word unsure
      localStorage.removeItem('q.hzSched'); localStorage.removeItem('q.hifzAyat'); hzRecord({ '112:1': true, '112:2': true, '112:3': true, '112:4': true }, 100, { tw: { '112:2': 0 }, rev: true, sp: {} }); out.ayahAllUnsure = { ayat: JSON.parse(localStorage.getItem('q.hifzAyat'))['112:2'], sched: JSON.parse(localStorage.getItem('q.hzSched')) };
      return out; })); await p.context().close(); }
  await b.close();
})();
