// 5.58 item 2: what the daily ward does after it is finished (test data only), and 45 days of each rule. The list is the app's own hzWard, the steps its own hzNextIv.
// usage: node sim.js
const path = require('path'), cp = require('child_process'), root = cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(), pw = require(path.join(root, '@playwright/test/node_modules/playwright'));
const W = require('url').pathToFileURL(path.resolve(__dirname, '../../../web/index.html')).href;
(async () => {
  const b = await pw.chromium.launch();
  const user = async (name, cfg) => {
    const ctx = await b.newContext(), p = await ctx.newPage(), T0 = new Date('2027-01-04T10:00:00'); await p.clock.install({ time: T0 }); await p.goto(W); await p.waitForTimeout(500);
    const seed = () => p.evaluate(cfg => { const u = hzUnits().filter(x => x.kind !== 's').slice(0, cfg.units), S = {}, ds = n => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
      let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; window.__r = rnd; u.forEach(x => { const iv = [7, 14, 30][Math.floor(rnd() * 3)]; S[x.id] = { r: ds(Math.floor(iv * cfg.late * (0.6 + 0.8 * rnd()))), iv, res: 95, lp: 0 }; }); localStorage.setItem('q.hzSched', JSON.stringify(S)); localStorage.setItem('q.hzDaily', cfg.per); }, cfg);
    // one day: rule = cur (list refills) | A (what was mastered today is taken off today's amount); cap = pages the reader is willing to read today
    const day = (rule, cap) => p.evaluate(([rule, cap]) => {
      const load = () => JSON.parse(localStorage.getItem('q.hzSched')), pages = x => { const s = new Set(); for (let i = 0; i < 1; i++) hzUPagesQ(x).forEach(y => s.add(y)); return s; };
      const first = hzWard(), goal = first.pages, w0 = first.w; let done = new Set(), read = 0, wd = 0, left = first, n = 0;
      const over = () => rule === 'A' && (first.per ? done.size >= first.per : wd >= Math.min(w0, first.budget) - 1e-9);
      while (left.list.length && !over() && read < cap && n++ < 400) { const x = left.list[0], S = load(), ok = __r() < 0.88, pg = pages(x.u); S[x.id] = hzNextIv(S[x.id], ok ? 95 : 60); localStorage.setItem('q.hzSched', JSON.stringify(S)); read += pg.size; if (ok) { pg.forEach(y => done.add(y)); wd += x.u.w; } left = hzWard(); }
      return { goal, read, all0: first.all, all1: left.all, done: over() || !left.list.length }; }, [rule, cap]);
    await p.evaluate(() => { window.hzUPagesQ = u => { const Q = window.QURAN, s = new Set(); for (let i = u.s0; i <= u.s1; i++) for (let a = i === u.s0 ? u.a0 : 1; a <= (i === u.s1 ? u.a1 : Q.s[i - 1][3]); a++) (Q.r[i - 1][a - 1] || []).slice(0, 1).forEach(r => s.add(r[0])); return s; }; });
    const res = {};
    await seed(); const d1 = await day('cur', 1e9); res['today: shown'] = d1.goal; res['today: read before «done»'] = d1.read;
    await seed(); const dA = await day('A', 1e9); res['A: read before «done»'] = dA.read;
    for (const [k, rule, cap] of [['current, reader stops at the amount', 'cur', 0], ['A deduct', 'A', 0], ['B deduct + more, 1 day in 3', 'B', 0]]) {
      await p.clock.setFixedTime(T0); await seed(); let sum = 0, fin = 0, clear = null, max = 0;
      for (let d = 0; d < 45; d++) { await p.clock.setFixedTime(new Date(+T0 + d * 864e5)); const g = await p.evaluate(() => hzWard().pages), r = await day(rule === 'cur' ? 'cur' : 'A', rule === 'cur' ? Math.max(1, g) : 1e9); let read = r.read, a1 = r.all1;
        if (rule === 'B' && d % 3 === 0 && a1) { const x = await day('A', 1e9); read += x.read; a1 = x.all1; }
        sum += read; max = Math.max(max, read); fin += r.done; if (clear === null && !a1) clear = d + 1; }
      res[k] = { pagesPerDay: +(sum / 45).toFixed(1), max, 'days «done» shown': fin + '/45', 'late cleared on day': clear }; }
    console.log(name, JSON.stringify(res, null, 1)); await ctx.close();
  };
  await Promise.all([user('10 ajza, late, 5 pages', { units: 80, per: 5, late: 2 }), user('10 ajza, late, «all due»', { units: 80, per: 0, late: 2 }), user('3 ajza, on time, 5 pages', { units: 24, per: 5, late: 0.9 }), user('3 ajza, on time, 1 page', { units: 24, per: 1, late: 0.9 })]);
  await b.close();
})();
