// 5.54 real-audio check of «قلب تلقائي» on bee81250 (debuggable build): opens the words test 2:272 (shown part ends at 281)
// with auto-turn OFF, starts «سمّع بالصوت» with the REAL mic and model, turns auto-turn ON, then plays the owner's own
// session recording of 272-281 from the PC speakers (plans/phone554/play_272_281.wav) and watches whether 282 opens with
// the mic still on. No screen taps (DOM clicks over CDP); localStorage restored at the end. Screenshot: autoturn-live.png
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' }), sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', '..', '..', 'plans', 'phone554'), WAV = path.resolve(process.argv[2] || path.join(OUT, 'play_272_281.wav')), VOL = process.argv[3] || '12dB', TAG = process.argv[4] || 'live';
function safe(w) {
  const call = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || [];
  if (call.some(x => !/=0$/.test(x))) throw new Error('STOP: call state at ' + w);
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  if (!/com\.quran\.karim/.test(focus)) throw new Error('STOP: focus ' + focus + ' at ' + w);
}
(async () => {
  sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(4000); safe('start');
  const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
  const list = await (await fetch('http://127.0.0.1:9222/json')).json(), tg = list.find(x => /index\.html/.test(x.url)) || list[0];
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise(f => ws.onopen = f);
  let id = 0; const wt = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (wt[d.id]) { wt[d.id](d); delete wt[d.id]; } };
  const ev = (f, a) => new Promise(ok => { const i = ++id; wt[i] = d => ok(d.result && d.result.result ? d.result.result.value : undefined);
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', returnByValue: true } })); });
  const snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  fs.writeFileSync(path.join(OUT, 'ls-snapshot-live.json'), JSON.stringify(snap));
  const log = []; let res = {};
  try {
    await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 272 })); localStorage.setItem('q.hifzFlip', 'false'); location.hash = '#/hifzmap'; }); await sleep(800);
    await ev(() => { location.hash = '#/hifztest/2'; }); await sleep(1500); safe('open');
    // record what the model hears, to explain the result
    await ev(() => { window.__heard = []; const f = window.onRecite; window.onRecite = function (t, k) { if (k === 'final' || /^state/.test(k)) window.__heard.push(k + ' ' + t); return f.apply(this, arguments); }; });
    await ev(() => document.getElementById('htMic').click());
    for (let i = 0; i < 30; i++) { await sleep(1000); if (await ev(() => window.__heard.some(x => /listening/.test(x)))) break; }
    await ev(() => document.getElementById('htFlip').click()); await sleep(300);
    res.flipNow = await ev(() => localStorage.getItem('q.hifzFlip'));
    const player = cp.spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-af', 'volume=' + VOL, WAV]);
    const t0 = Date.now(); let done = false; player.on('exit', () => { done = true; });
    let endAt = 0; while (true) {
      await sleep(1500); safe('play');
      const s = await ev(() => { const w = document.querySelector('.ht-w'), m = document.getElementById('htMic'); return [w ? +w.dataset.a : 0, !!(m && m.classList.contains('rec')), document.querySelectorAll('.ht-w.shown').length + '/' + document.querySelectorAll('.ht-w').length]; });
      log.push(((Date.now() - t0) / 1000).toFixed(0) + 's first=' + s[0] + ' rec=' + s[1] + ' shown=' + s[2]);
      if (done && !endAt) endAt = Date.now() + 6000; if (endAt && Date.now() > endAt) break;
    }
    res.heard = await ev(() => window.__heard);
    res.end = await ev(() => { const w = document.querySelector('.ht-w'), m = document.getElementById('htMic'); return { first: w ? +w.dataset.a : 0, rec: !!(m && m.classList.contains('rec')) }; });
    fs.writeFileSync(path.join(OUT, 'autoturn-' + TAG + '.png'), cp.execSync('adb -s ' + DEV + ' exec-out screencap -p', { maxBuffer: 64 << 20 }));
    await ev(() => { const m = document.getElementById('htMic'); if (m && m.classList.contains('rec')) m.click(); });
  } finally {
    await sleep(800);
    await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); location.hash = '#/'; location.reload(); }, snap); await sleep(3500);
    ws.close();
  }
  res.log = log; res.pass = res.end && res.end.first === 282 && res.end.rec;
  fs.writeFileSync(path.join(OUT, 'autoturn-' + TAG + '.json'), JSON.stringify(res, null, 1));
  console.log(JSON.stringify({ pass: res.pass, end: res.end, flipNow: res.flipNow, finals: (res.heard || []).filter(x => /^final/.test(x)).length, last: log.slice(-4) }, null, 1));
})().catch(e => { console.error(String(e)); process.exit(1); });
