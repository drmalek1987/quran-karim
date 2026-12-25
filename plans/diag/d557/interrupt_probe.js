// 5.57 item 0: what each interruption of a recitation loses. Synthetic data only (surah 67), no owner data.
// Usage: node interrupt_probe.js   -> prints one JSON line per scenario
const path = require('path'), cp = require('child_process'), R = path.resolve(__dirname, '../../..');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(path.join(cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(), '@playwright/test/node_modules/playwright')); }
const W = require('url').pathToFileURL(R + '/web/index.html').href, S = 67, LAST = 12;
const KEYS = ['hifzAyat', 'hifzScores', 'hzSched', 'hzRev', 'lastTest', 'reciteLog', 'hzResume', 'hifzTest', 'asrStats'];

async function open(b) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.addInitScript(() => { window.QA_NOFS = true; window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
  await p.goto(W);
  await p.evaluate(() => { const o = { edition: 'kfgqpc', mode: 'pages', micTips: 1, flip: false, onboarded: true, tourDone: 1 }; for (const k in o) localStorage.setItem('q.' + k, JSON.stringify(o[k])); });
  await p.reload(); await p.waitForTimeout(900); return p;
}
const wait = (p, ms) => p.waitForTimeout(ms);
const say = (p, t, k) => p.evaluate(([t, k]) => window.onRecite(t, k), [t, k]);
const words = (p, a, s = S) => p.evaluate(([s, a]) => window.QURAN.t[s - 1][a - 1].split(' ').filter(w => /[\u0621-\u064A\u0671]/.test(w)), [s, a]);
const dump = p => p.evaluate(ks => { const o = {}; ks.forEach(k => { const v = localStorage.getItem('q.' + k); o[k] = v && JSON.parse(v); }); return o; }, KEYS);
const tidy = p => p.evaluate(() => document.querySelectorAll('.dlg-back,.cheer,.toast').forEach(e => e.remove()));
const mic = async p => { await tidy(p); await p.evaluate(() => { const m = document.querySelector('#hifzBar [data-c="mic"]') || document.getElementById('rdMic'); m.click(); }); await say(p, '', 'state:listening'); await wait(p, 150); };
const brief = d => ({ ayat: d.hifzAyat ? Object.keys(d.hifzAyat).length : 0, wrongAyat: d.hifzAyat ? Object.keys(d.hifzAyat).filter(k => !d.hifzAyat[k].ok) : [], rv: d.hifzAyat ? Object.values(d.hifzAyat).filter(x => x.rv).length : 0,
  sched: d.hzSched && Object.keys(d.hzSched).length ? d.hzSched : null, lastTest: d.lastTest, log: d.reciteLog && d.reciteLog.map(x => [x.ay, x.w, x.bad]), resume: d.hzResume && { label: d.hzResume.label, a: d.hzResume.state.a, seen: Object.keys(d.hzResume.state.seen || {}).length } });

const start = async p => { await p.evaluate(([s, l]) => window.hzTestStart({ k: 'a', s, a1: 1, a2: l, w: 'o' }, 'm'), [S, LAST]); await wait(p, 1000); await mic(p); };
// ayat a..b as finals; ayah 2 carries one wrong word
async function recite(p, a, b, from = 0) { for (let x = a; x <= b; x++) { const w = await words(p, x); if (x === 2) w[3] = 'زززز'; await say(p, w.slice(x === a ? from : 0).join(' '), 'final'); await wait(p, 120); } await wait(p, 500); }
const CUT = 5, CW = 5;   // the interruption comes after word 5 of ayah 5, inside an open piece (no final yet)
async function upToCut(p) { await start(p); await recite(p, 1, CUT - 1); await say(p, (await words(p, CUT)).slice(0, CW).join(' '), 'partial'); await wait(p, 200); }
async function finish(p) { await wait(p, 4500); await tidy(p); return brief(await dump(p)); }
const resume = async p => { await p.evaluate(() => { location.hash = '#/hifzlog'; }); await wait(p, 900); return p.evaluate(() => { const b = document.getElementById('hzResume'); if (b) b.click(); return !!b; }); };   // the review page is the only place with the button
const testInfo = p => p.evaluate(() => window.hzTestInfo());

// the mic stops by itself (a call): flush = NvAsr's last final arrives after state:stopped; from = the word the reader goes on with
async function stopped(p, flush, from) { await upToCut(p); await say(p, '', 'state:stopped'); if (flush) await say(p, (await words(p, CUT)).slice(0, CW).join(' '), 'final'); await wait(p, 600); await mic(p); await recite(p, CUT, LAST, from); return { end: await finish(p) }; }
const SC = {
  async baseline(p) { await upToCut(p); await say(p, (await words(p, CUT)).join(' '), 'final'); await recite(p, CUT + 1, LAST); return { end: await finish(p) }; },
  async micStoppedNextWord(p) { return stopped(p, false, CW); },
  async micStoppedAyahStart(p) { return stopped(p, false, 0); },
  async micFlushedNextWord(p) { return stopped(p, true, CW); },
  async killedAyahStart(p) { await upToCut(p); await p.reload(); await wait(p, 1200); const btn = await resume(p); await wait(p, 1200); const info = await testInfo(p); await mic(p); await recite(p, CUT, LAST, 0); return { btn, resumedAt: info && [info.s, info.a, info.end], end: await finish(p) }; },
  async killed(p) { await upToCut(p); await p.reload(); await wait(p, 1200); const at = brief(await dump(p)); const btn = await resume(p); await wait(p, 1200); const info = await testInfo(p); await mic(p); await recite(p, CUT, LAST, CW); return { at, btn, resumedAt: info && [info.s, info.a, info.end], end: await finish(p) }; },
  async killedFirstAyah(p) { await start(p); await say(p, (await words(p, 1)).slice(0, 4).join(' '), 'final'); await wait(p, 300); await p.reload(); await wait(p, 1200); return { at: brief(await dump(p)), btn: await resume(p) }; },
  // the same kill in a test started from the review page (there the reader may jump ahead)
  async killedReview(p) { await p.evaluate(() => { location.hash = '#/hifzlog'; }); await wait(p, 900); await upToCut(p); await p.reload(); await wait(p, 1200); await resume(p); await wait(p, 1200); await mic(p); await recite(p, CUT, LAST, CW); return { end: await finish(p) }; },
  async killedNoReturn(p) { await upToCut(p); await p.reload(); await wait(p, 1200); await p.evaluate(() => { location.hash = '#/p/300'; }); await wait(p, 900); return { end: brief(await dump(p)) }; },
  async home(p) { await upToCut(p); await p.evaluate(() => { location.hash = '#/'; }); await wait(p, 900); const at = brief(await dump(p)), btnHome = await p.evaluate(() => !!document.getElementById('hzResume')); await p.evaluate(() => { location.hash = '#/hifzlog'; }); await wait(p, 900); return { at, btnHome, btnReview: await p.evaluate(() => !!document.getElementById('hzResume')) }; },
  async otherPage(p) { await upToCut(p); await p.evaluate(() => { location.hash = '#/p/300'; }); await wait(p, 1000); const info = await testInfo(p); return { stillInTest: !!info, maskedOnPage300: info && info.masked.length, at: brief(await dump(p)) }; },
  async newTest(p) { await upToCut(p); await p.evaluate(() => window.hzTestStart({ k: 'a', s: 36, a1: 1, a2: 5, w: 'o' }, 'm')); await wait(p, 900); return { at: brief(await dump(p)) }; },
  async closeX(p) { await upToCut(p); await p.evaluate(() => document.querySelector('#hifzBar [data-c="x"]').click()); return { end: await finish(p) }; },
  // the word test by voice: the part is 10 ayat; killed after 4 ayat of it
  async wordKilled(p) { await p.evaluate(s => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s, from: 1 })); location.hash = '#/hifztest/' + s; }, S); await wait(p, 900); await p.click('#htMic'); await say(p, '', 'state:listening');
    for (let a = 1; a <= 4; a++) { await say(p, (await words(p, a)).join(' '), 'final'); await wait(p, 100); }
    const shown = await p.evaluate(() => document.querySelectorAll('.ht-w.shown').length); await p.reload(); await wait(p, 1200);
    return { shownBefore: shown, shownAfter: await p.evaluate(() => document.querySelectorAll('.ht-w.shown').length), at: brief(await dump(p)) }; },
  // a whole rub' (2:26-43) all right: once as one mushaf test, once as word-test parts of 10 ayat. Is the unit scheduled?
  async rubOneSession(p) { return { end: brief(await p.evaluate(ks => { const m = {}; for (let a = 26; a <= 43; a++) m['2:' + a] = true; window.hzRecord(m, 100, { rev: true, sp: { 2: 100 } }); const o = {}; ks.forEach(k => { const v = localStorage.getItem('q.' + k); o[k] = v && JSON.parse(v); }); return o; }, KEYS)) }; },
  async rubInParts(p) { return { end: brief(await p.evaluate(ks => { for (let f = 26; f <= 43; f += 6) { const m = {}; for (let a = f; a < f + 6 && a <= 43; a++) m['2:' + a] = true; window.hzRecord(m, 100, { rev: true, sp: { 2: 100 } }); } const o = {}; ks.forEach(k => { const v = localStorage.getItem('q.' + k); o[k] = v && JSON.parse(v); }); return o; }, KEYS)) }; },
};
(async () => {
  const b = await pw.chromium.launch(), only = process.argv.slice(2), todo = Object.keys(SC).filter(n => !only.length || only.includes(n));
  const worker = async () => { for (let n; (n = todo.shift());) { const p = await open(b); let r; try { r = await SC[n](p); } catch (e) { r = { ERR: e.message.split('\n')[0] }; } console.log(n + ' ' + JSON.stringify(r) + (p.errs.length ? ' PAGEERR ' + p.errs.join('|') : '')); await p.context().close(); } };
  await Promise.all([worker(), worker(), worker(), worker()]);   // 4 pages at once
  await b.close();
})();
