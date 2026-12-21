// 5.54 phone check of the «قلب تلقائي» fix on bee81250 (debuggable build), with no screen taps: over CDP it opens the
// words test 2:272 (to the shown part's end, 281), starts «سمّع بالصوت» with a stand-in recogniser (the real mic stays
// off, so room sound cannot interfere), turns «قلب تلقائي» on mid-recitation, feeds the recited words of 272..last and
// checks that the next ayat opened with the mic still on; then the reverse (on at start, off mid-way -> the test ends).
// localStorage is saved first and restored at the end (reading position included). Screenshots: plans/phone554/autoturn-*.png
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' }), sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', '..', '..', 'plans', 'phone554');
function safe(w) {
  const call = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || [];
  if (call.some(x => !/=0$/.test(x))) throw new Error('STOP: call state at ' + w);
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  if (!/com\.quran\.karim/.test(focus)) throw new Error('STOP: focus ' + focus + ' at ' + w);
}
const shot = n => { const f = path.join(OUT, 'autoturn-' + n + '.png'); fs.writeFileSync(f, cp.execSync('adb -s ' + DEV + ' exec-out screencap -p', { maxBuffer: 64 << 20 })); return f; };
(async () => {
  sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(4000); safe('start');
  const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
  const list = await (await fetch('http://127.0.0.1:9222/json')).json(), tg = list.find(x => /index\.html/.test(x.url)) || list[0];
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise(f => ws.onopen = f);
  let id = 0; const wt = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (wt[d.id]) { wt[d.id](d); delete wt[d.id]; } };
  const ev = (f, a) => new Promise(ok => { const i = ++id; wt[i] = d => { if (d.result && d.result.exceptionDetails) console.log('EXC', JSON.stringify(d.result.exceptionDetails).slice(0, 300)); ok(d.result && d.result.result ? d.result.result.value : undefined); };
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', returnByValue: true, awaitPromise: true } })); });
  const snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  fs.writeFileSync(path.join(OUT, 'ls-snapshot-autoturn.json'), JSON.stringify(snap));
  const res = {};
  try {
    for (const [name, flip0] of [['on', false], ['off', true]]) {
      safe(name);
      await ev(f => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 272 })); localStorage.setItem('q.hifzFlip', String(f)); location.hash = '#/hifzmap'; }, flip0); await sleep(800);
      await ev(() => { location.hash = '#/hifztest/2'; }); await sleep(1500);
      // stand-in recogniser: the real mic is never opened
      const last = await ev(() => { window.__nvSave = window.NvBridge; window.NvBridge = new Proxy({}, { get: (o, k) => k === 'ready' ? () => true : (k === 'ctc' || k === 'ctcM' || k === 'vocab') ? () => 'null' : () => '' }); window.__rbSave = window.ReciteBridge; window.ReciteBridge = { start() {}, stop() {}, setHints() {} };
        const w = document.querySelectorAll('.ht-w'); document.getElementById('htMic').click(); return +w[w.length - 1].dataset.a; });
      await sleep(300); await ev(() => window.onRecite('', 'state:listening'));
      await ev(() => document.getElementById('htFlip').click()); await sleep(300);   // the reader changes «قلب تلقائي» while reciting
      const flipNow = await ev(() => localStorage.getItem('q.hifzFlip'));
      await ev(l => { const o = []; for (let a = 272; a <= l; a++) o.push(...QURAN.t[1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w))); const t = o.join(' '); window.onRecite(t, 'partial'); window.onRecite(t, 'final'); }, last);
      await sleep(2000); safe(name + ' after');
      res[name] = Object.assign(await ev(() => { const w = document.querySelector('.ht-w'), m = document.getElementById('htMic'); return { first: w ? +w.dataset.a : 0, rec: !!(m && m.classList.contains('rec')), hash: location.hash }; }), { last, flipNow, png: shot(name) });
      await ev(() => { const m = document.getElementById('htMic'); if (m && m.classList.contains('rec')) m.click(); window.NvBridge = window.__nvSave; window.ReciteBridge = window.__rbSave; document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
      await sleep(500);
    }
  } finally {
    await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); location.hash = '#/'; location.reload(); }, snap); await sleep(3500);
    const back = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    res.restored = Object.keys(Object.assign({}, snap, back)).filter(k => snap[k] !== back[k]);
    ws.close();
  }
  res.pass = res.on && res.on.first === res.on.last + 1 && res.on.rec && res.off && res.off.first === 272 && !res.off.rec;
  console.log(JSON.stringify(res, null, 1));
})().catch(e => { console.error(String(e)); process.exit(1); });
