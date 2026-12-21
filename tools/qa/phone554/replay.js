// Replays a logged phone session (watch.js jsonl) through window.onRecite in headless Chromium, on the same words test
// (#/hifztest, 2:272-281, lv 100), and prints the final verdict of every word that ends red. Reproduces phone false reds.
// Usage: node replay.js <a.jsonl> [b.jsonl ...] [--web <webDir>]   (several logs of the same recitation are merged, identical t+kind+text deduped;
//   webDir defaults to ../../../web; pass another copy to compare code)
const path = require('path'), fs = require('fs'), cp = require('child_process');
const args = process.argv.slice(2), wi = args.indexOf('--web'), WEBARG = wi >= 0 ? args.splice(wi, 2)[1] : null;
const LOGS = args, LOG = LOGS[0], WEB = path.resolve(WEBARG || path.join(__dirname, '../../../web'));
let pw; try { pw = require('playwright'); } catch (e) { const root = cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(); pw = require(path.join(root, '@playwright/test/node_modules/playwright')); }
const seen = new Set(), evs = [];
for (const f of LOGS) for (const e of fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse)) { const k = e.t + '|' + e.kind + '|' + e.text; if (!seen.has(k)) { seen.add(k); evs.push(e); } }
// The watch log missed the finals of the pieces the app itself donated (src "hifz"); their final text is the clip's hyp
// and the clip id is the save time (ms), right after that final: put them back in time order.
for (const AUD of [...new Set(LOGS.map(f => path.join(path.dirname(path.resolve(f)), 'audio')))]) if (fs.existsSync(AUD)) for (const j of fs.readdirSync(AUD).filter(x => /\.json$/.test(x))) {
  const m = JSON.parse(fs.readFileSync(path.join(AUD, j), 'utf8')), t = +j.slice(0, -5);
  if (m.src === 'hifz' && !evs.some(e => e.kind === 'final' && e.text === m.hyp)) evs.push({ t: t - 1, kind: 'final', text: m.hyp, added: 1 });
}
evs.sort((a, b) => a.t - b.t);
(async () => {
  const b = await pw.chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.QA_NOFS = true; window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
  await p.goto(require('url').pathToFileURL(WEB + '/index.html').href);
  const ev = (f, a) => p.evaluate(f, a), wait = ms => p.waitForTimeout(ms);
  await ev(() => { localStorage.setItem('q.edition', '"kfgqpc"'); localStorage.setItem('q.micTips', '1');
    localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 272 })); localStorage.setItem('q.hifzFlip', 'false'); });
  await ev(() => { location.hash = '#/hifzmap'; }); await wait(500); await ev(() => { location.hash = '#/hifztest/2'; }); await wait(1000);
  await p.click('#htMic'); await wait(200); await ev(() => window.onRecite('', 'state:listening'));
  console.log('mic', await ev(() => { const m = document.querySelector('#htMic'), d = document.querySelector('.dlg-back'); return [m && m.className, location.hash, document.querySelectorAll('.ht-w').length, d && d.textContent.slice(0, 80)]; }));
  const trace = [];
  for (const e of evs) {
    await ev(([t, k]) => window.onRecite(t, k), [e.text, e.kind]); await wait(e.kind === 'final' ? 300 : 60);
    const st = await ev(() => [123, 191].map(i => { const w = document.querySelectorAll('.ht-w')[i]; return w ? w.className.replace('ht-w', '').trim() || '-' : null; }));
    const sn = await ev(() => document.querySelectorAll('.ht-w.shown').length + '/' + document.querySelectorAll('.ht-w').length + ' ' + location.hash);
    trace.push(sn + ' ' + e.kind[0] + ' ' + st.join(',') + ' ' + e.text.split(' ').slice(-3).join(' '));
  }
  await wait(500);
  const red = await ev(() => [...document.querySelectorAll('.ht-w')].map((e, i) => [i, e.className, e.textContent.trim()]).filter(x => /miss/.test(x[1])));
  const shown = await ev(() => document.querySelectorAll('.ht-w.shown').length + '/' + document.querySelectorAll('.ht-w').length); console.log(JSON.stringify({ shown, red, errs }, null, 1)); fs.writeFileSync(path.join(path.dirname(LOG), 'replay-trace.txt'), trace.join('\n'));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
