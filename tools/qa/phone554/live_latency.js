// 5.55 fix-A phone check: words test 2:272 (auto-turn off), «سمّع بالصوت» by DOM click, plays plans/phone554/play_272_281.wav from the PC speakers,
// logs every onRecite event with Date.now() + window.nvMs/nvLen (decode time / audio length of that emit) and the final DOM state of words 123/191.
// usage: node live_latency.js <tag>   (outputs plans/phone555/lat-<tag>.json). No screen taps; localStorage restored at the end.
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' }), sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', '..', '..', 'plans', 'phone555'), WAV = path.resolve(__dirname, '..', '..', '..', 'plans', 'phone554', process.argv[3] || 'play_272_281.wav'), TAG = process.argv[2] || 'run', VOL = process.argv[4] || '12dB';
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
  const snapFile = path.join(OUT, 'ls-snapshot-' + TAG + '.json'); fs.writeFileSync(snapFile, JSON.stringify(snap));
  const res = {}; let hash0 = await ev(() => location.hash); res.hash0 = hash0;
  try {
    await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 272 })); localStorage.setItem('q.hifzFlip', 'false'); location.hash = '#/hifzmap'; }); await sleep(800);
    if (process.env.PACE) { await ev(v => { localStorage.setItem('q.asrPace', JSON.stringify(v)); location.reload(); }, process.env.PACE); await sleep(4000); res.pace = process.env.PACE; }   // PACE=normal|slow|auto for this run only (restored with the rest)
    await ev(() => { location.hash = '#/hifztest/2'; }); await sleep(1500); safe('open');
    await ev(() => { window.__ev = []; const f = window.onRecite; window.onRecite = function (t, k) { window.__ev.push({ ts: Date.now(), k, t: String(t), ms: window.nvMs, len: window.nvLen }); return f.apply(this, arguments); }; });
    await ev(() => document.getElementById('htMic').click());
    for (let i = 0; i < 30; i++) { await sleep(1000); if (await ev(() => window.__ev.some(x => /listening/.test(x.k)))) break; }
    safe('listening');
    const player = cp.spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-af', 'volume=' + VOL, WAV]);
    res.playStart = Date.now(); let done = false, endAt = 0; player.on('exit', () => { done = true; });
    let best = null; while (true) { await sleep(1500); safe('play'); { const sn = await ev(() => Array.from(document.querySelectorAll('.ht-w, .ht-v')).map((w, i) => ({ i, a: +w.dataset.a, w: +w.dataset.w, c: w.className.replace('ht-', ''), t: w.textContent }))); if (sn && sn.filter(x => /shown/.test(x.c)).length >= (best ? best.filter(x => /shown/.test(x.c)).length : 1)) best = sn; } if (done && !endAt) endAt = Date.now() + 8000; if (endAt && Date.now() > endAt) break; }
    res.events = await ev(() => window.__ev);
    res.wordsEnd = await ev(() => Array.from(document.querySelectorAll('.ht-w, .ht-v')).map((w, i) => ({ i, a: +w.dataset.a, w: +w.dataset.w, c: w.className.replace('ht-', ''), t: w.textContent })));
    res.words = best || res.wordsEnd; res.red = (res.words || []).filter(x => /miss/.test(x.c)).map(x => x.i + ':' + x.t); res.w123 = (res.words || [])[123]; res.w191 = (res.words || [])[191];
    res.ayahRoute = await ev(() => location.hash);
    await ev(() => { const m = document.getElementById('htMic'); if (m && m.classList.contains('rec')) m.click(); });
  } finally {
    await sleep(800);
    await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); location.hash = '#/'; location.reload(); }, snap); await sleep(3500);
    const after = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    const diffs = []; for (const k of new Set([...Object.keys(snap), ...Object.keys(after)])) if (snap[k] !== after[k]) diffs.push(k);
    res.lsDiffs = diffs; ws.close();
  }
  fs.writeFileSync(path.join(OUT, 'lat-' + TAG + '.json'), JSON.stringify(res, null, 1));
  console.log(JSON.stringify({ events: (res.events || []).length, finals: (res.events || []).filter(e => e.k === 'final').length, lsDiffs: res.lsDiffs }));
})().catch(e => { console.error(String(e)); process.exit(1); });
