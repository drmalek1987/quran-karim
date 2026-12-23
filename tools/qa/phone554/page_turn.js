// 5.56 phone check of the page-end rule: a REVIEW on the mushaf (auto turn on) while Dayban at 2X plays from the PC speakers. Every word is read
// right, so any red is false. Needs a DIAG=1 DEBUGGABLE=1 build of the app on the phone. Makes no screen taps: the page is driven over CDP.
// usage: node page_turn.js <tag> [surah] [first ayah] [last ayah]      env: DEV=<adb id> VOL=<ffplay volume, default 1> DAYBAN=<folder of SSSAAA.mp3>
// Output: plans/owner-diag/turn-<tag>.json (git-ignored: it holds the phone's settings) and one summary line. The whole localStorage and the open place are put back at the end; the lines this run
// adds to files/diag are fenced by {k:"test"} start / end marks (diag_reds.py leaves them out of the reader's own words).
const cp = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const [TAG = 'run', S = '2', A0 = '195', A1 = '203'] = process.argv.slice(2), s = +S, a0 = +A0, a1 = +A1;
const adbDev = () => cp.execSync('adb devices', { encoding: 'utf8' }).split('\n').slice(1).filter(l => /\tdevice/.test(l) && !/^emulator-/.test(l)).map(l => l.split('\t')[0])[0];
const DEV = process.env.DEV || adbDev(); if (!DEV) { console.error('no phone connected'); process.exit(1); }
const ROOT = path.resolve(__dirname, '..', '..', '..'), OUT = path.join(ROOT, 'plans', 'owner-diag'), DAY = process.env.DAYBAN || path.resolve(ROOT, '..', 'dayban', 'hafs', 'publish', 'Dayban_Hafs_96kbps');
const sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' }), sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

function safe(where) {      // no call, and our app in front; checked before every step
  if ((sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || []).some(x => !/=0$/.test(x))) throw new Error('STOP: a call is active, at ' + where);
  const f = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0]; if (!/com\.quran\.karim/.test(f)) throw new Error('STOP: another app is in front, at ' + where + ': ' + f);
}
function makeWav() {        // the ayat one after the other, 2X
  const f = []; for (let a = a0; a <= a1; a++) f.push(path.join(DAY, String(s).padStart(3, '0') + String(a).padStart(3, '0') + '.mp3'));
  f.forEach(x => { if (!fs.existsSync(x)) throw new Error('missing ' + x); });
  const wav = path.join(os.tmpdir(), 'turn_' + s + '_' + a0 + '_' + a1 + '.wav');
  cp.execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...f.flatMap(x => ['-i', x]), '-filter_complex', f.map((_, i) => '[' + i + ':a]').join('') + 'concat=n=' + f.length + ':v=0:a=1,atempo=2.0', '-ar', '44100', '-ac', '1', wav]);
  return wav;
}

(async () => {
  const wav = makeWav(), dur = +cp.execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' });
  if ((sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || []).some(x => !/=0$/.test(x))) throw new Error('STOP: a call is active');
  sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(4000); safe('start');
  sh('forward tcp:9222 localabstract:webview_devtools_remote_' + sh('shell pidof com.quran.karim').trim());
  const list = await (await fetch('http://127.0.0.1:9222/json')).json(), ws = new WebSocket((list.find(x => /index\.html/.test(x.url)) || list[0]).webSocketDebuggerUrl);
  await new Promise((f, r) => { ws.onopen = f; ws.onerror = r; });
  let id = 0; const wt = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (wt[d.id]) { wt[d.id](d); delete wt[d.id]; } };
  const ev = (f, a) => new Promise((ok, no) => { const i = ++id; wt[i] = d => d.result && d.result.exceptionDetails ? no(new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 300))) : ok(d.result && d.result.result && d.result.result.value);
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', returnByValue: true } })); });
  const store = () => ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  if (!await ev(() => !!window.DiagBridge)) throw new Error('this app has no diagnostic log: install a DIAG=1 build');
  if (await ev(() => !!(window.__rec && window.__rec.on))) throw new Error('STOP: the mic is on, someone is reciting');
  const snap = await store(), hash0 = await ev(() => location.hash), res = { tag: TAG, s, a0, a1, dur, hash0 };
  fs.writeFileSync(path.join(OUT, 'ls-snapshot-turn-' + TAG + '.json'), JSON.stringify(snap));     // to put back by hand if this run is cut
  let player = null;
  try {
    // no donation from the speakers; the default «auto» pace; a review started from the review page, so the reader may jump and the page turns by itself
    await ev(() => { localStorage.setItem('q.donate', '0'); localStorage.setItem('q.asrPace', '"auto"'); DiagBridge.log(JSON.stringify({ t: Date.now(), k: 'test', at: 'start' })); location.hash = '#/hifzlog'; location.reload(); });
    await sleep(4500); safe('review page');
    await ev(([s, a0, a1]) => { window.hzTestStart({ k: 'u' }, 'm', [[window.QA_ix(s, a0), window.QA_ix(s, a1)]]); }, [s, a0, a1]); await sleep(2500); safe('mushaf');
    res.test = await ev(() => { const T = window.QA_hifzTest(); return T && { s: T.s, a: T.a, end: T.end, rw: T.rw, rv: T.rv, hash: location.hash }; });
    if (!res.test || !res.test.rw) throw new Error('the review did not open: ' + JSON.stringify(res.test));
    await ev(() => { const L = window.__turn = [], f = window.onRecite; window.onRecite = function (t, k) {
      const v0 = Object.assign({}, window.__rec.V), h = location.hash, r = f.apply(this, arguments), v1 = window.__rec.V, dv = {}; Object.keys(v1).forEach(x => { if (v0[x] !== v1[x]) dv[x] = v1[x]; });
      L.push({ t: Date.now(), k, text: String(t), h, seq: window.nvSeq, dv }); return r; };
      window.addEventListener('hashchange', () => L.push({ t: Date.now(), k: 'hash', h: location.hash })); });
    await ev(() => { document.querySelector('#hifzBar [data-c="mic"]').click(); });
    for (let i = 0; i < 30; i++) { await sleep(1000); if (await ev(() => window.__turn.some(x => x.k === 'state:listening'))) break; if (i === 29) throw new Error('the mic did not start listening'); }
    safe('listening'); res.playStart = Date.now(); let done = false;
    player = cp.spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-af', 'volume=' + (process.env.VOL || 1), wav]); player.on('exit', () => { done = true; });
    for (const t0 = Date.now(); !done && Date.now() - t0 < (dur + 15) * 1000;) { await sleep(2000); safe('play'); }
    await sleep(4000); res.events = await ev(() => window.__turn);
  } finally {
    if (player && player.exitCode === null) player.kill();
    // the mic off without ending the session (nothing is recorded), then everything as it was
    await ev(() => { const m = document.querySelector('#hifzBar [data-c="mic"]'); if (window.__rec && window.__rec.on && m) m.click(); }).catch(() => {}); await sleep(1200);
    await ev(([o, h]) => { try { DiagBridge.log(JSON.stringify({ t: Date.now(), k: 'test', at: 'end' })); } catch (e) {} localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); location.hash = h || '#/'; location.reload(); }, [snap, hash0]); await sleep(4000);
    const after = await store(); res.lsDiffs = [...new Set([...Object.keys(snap), ...Object.keys(after)])].filter(k => snap[k] !== after[k]); res.hashEnd = await ev(() => location.hash); ws.close();
  }
  // what the other checks need: turns, reds born on a partial, how many the final cleared, reds left
  const E = res.events || [], born = {}, last = {}; E.forEach(e => Object.entries(e.dv || {}).forEach(([k, v]) => { if (v === 0 && !(k in born)) born[k] = e.k; last[k] = v; }));
  const reds = Object.keys(born), part = reds.filter(k => born[k] === 'partial');
  res.sum = { turns: E.map(e => e.h).filter((h, i, H) => h && i && h !== H[i - 1]), judged: Object.keys(last).length, redOnPartial: part.length, clearedByFinal: part.filter(k => last[k] !== 0).length, redLeft: Object.keys(last).filter(k => last[k] === 0), yellowLeft: Object.keys(last).filter(k => last[k] === 2) };
  fs.writeFileSync(path.join(OUT, 'turn-' + TAG + '.json'), JSON.stringify(res, null, 1)); console.log(JSON.stringify(Object.assign({ lsDiffs: res.lsDiffs, place: [res.hash0, res.hashEnd] }, res.sum)));
})().catch(e => { console.error(String(e)); process.exit(1); });
