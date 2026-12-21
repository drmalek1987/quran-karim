// 5.54 live phone session: watches the app's WebView on bee81250 over CDP (no screen taps) while the owner recites.
// Logs every ASR text the page receives (partial/final) and, 250 ms later, which word verdicts changed (recite.V for
// mushaf tests, .ht-w classes for the words test / talqin). Output: plans/phone554/session-<time>.jsonl. Stop with Ctrl+C.
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', '..', '..', 'plans', 'phone554');
fs.mkdirSync(OUT, { recursive: true });
const file = path.join(OUT, 'session-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.jsonl');

// Installed in the page: wraps whatever window.onRecite is now or later becomes, and queues events for us to pull.
const HOOK = () => {
  if (window.__qkW2) return 'already';
  const q = window.__qkW2 = window.__qkW = [];
  const snapV = () => Object.assign({}, (window.__rec && window.__rec.V) || {});
  const snapHt = () => [...document.querySelectorAll('.ht-w')].map((e, i) => i + ':' + e.className.replace(/\bht-w\b/, '').trim() + ':' + e.textContent.trim());
  const wrap = f => typeof f !== 'function' || f.__qk ? f : Object.assign(function (text, kind) {
    const t = Date.now(), v0 = snapV(), h0 = snapHt(), seq = window.nvSeq, r = f.apply(this, arguments);
    // owner consented (12-20) to keeping his session audio: each final piece is saved on the phone (files/donate,
    // src "qa554"), pulled to the PC by run-as afterwards; sending stays off (sendDonations is never called here)
    let saved = null;
    if (kind === 'final' && seq != null && window.NvBridge && NvBridge.donate2)
      try { saved = NvBridge.donate2(JSON.stringify({ v: 2, src: 'qa554', kind: 'qa', hyp: text, t, hash: location.hash }), seq) || 'ok'; } catch (e) { saved = 'err'; }
    setTimeout(() => {
      const v1 = snapV(), dv = {}; Object.keys(Object.assign({}, v0, v1)).forEach(k => { if (v0[k] !== v1[k]) dv[k] = [v0[k], v1[k]]; });
      const h1 = snapHt(), dh = h1.filter((x, i) => x !== h0[i]);
      q.push({ t, kind, text, hash: location.hash, ptr: window.__rec && window.__rec.ptr, dv, dh: dh.slice(0, 40), glow: !!document.querySelector('.hz-glow'), seq, saved });
    }, 250);
    return r;
  }, { __qk: 1 });
  let cur = wrap(window.onRecite);
  Object.defineProperty(window, 'onRecite', { configurable: true, get: () => cur, set: f => { cur = wrap(f); } });
  return 'hooked';
};
const PULL = () => { const q = window.__qkW || []; return q.splice(0, q.length); };
// ayah key "s:a:w" -> the word, from the app's own text
const WORD = keys => { const o = {}; keys.forEach(k => { try { const [s, a, w] = k.split(':').map(Number); const t = QURAN.t[s - 1] && QURAN.t[s - 1][a - 1]; o[k] = t ? t.split(/\s+/)[w] : null; } catch (e) {} }); return o; };

async function cdp() {
  const pid = sh('shell pidof com.quran.karim').trim(); if (!pid) throw new Error('app not running');
  sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
  const list = await (await fetch('http://127.0.0.1:9222/json')).json(), tg = list.find(x => /index\.html/.test(x.url)) || list[0];
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((f, r) => { ws.onopen = f; ws.onerror = r; });
  let id = 0; const wait = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
  const ev = (f, a) => new Promise(ok => { const i = ++id; wait[i] = d => ok(d.result && d.result.result ? d.result.result.value : undefined);
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', returnByValue: true } })); });
  return { ev, ws };
}

// Copies every new clip in the app's files/donate to plans/phone554/audio. Our own "qa554" clips are then deleted on the
// phone at once, so the app's DonateJob never uploads them; the app's own donations (the owner's setting) stay as they are.
const AUD = path.join(OUT, 'audio'); fs.mkdirSync(AUD, { recursive: true });
const run = c => cp.execSync('adb -s ' + DEV + ' exec-out run-as com.quran.karim ' + c, { maxBuffer: 64 << 20 });
function pullAudio() {
  let names; try { names = run('ls files/donate').toString().split(/\s+/).filter(x => /\.json$/.test(x)); } catch (e) { return; }
  for (const j of names) {
    const id = j.slice(0, -5); if (fs.existsSync(path.join(AUD, id + '.flac'))) continue;
    try {
      const meta = run('cat files/donate/' + j); const flac = run('cat files/donate/' + id + '.flac');
      fs.writeFileSync(path.join(AUD, j), meta); fs.writeFileSync(path.join(AUD, id + '.flac'), flac);
      if (/"src":"qa554"/.test(meta.toString())) run('rm files/donate/' + j + ' files/donate/' + id + '.flac');
    } catch (e) { /* the flac may still be writing: next loop */ }
  }
}

(async () => {
  let c = null, n = 0, tick = 0;
  console.log('log ->', file);
  for (;;) {
    try {
      if (!c) { c = await cdp(); console.log('attached:', await c.ev(HOOK)); c.ws.onclose = () => { c = null; }; }
      const evs = await c.ev(PULL) || [];
      if (evs.length) {
        const keys = [...new Set(evs.flatMap(e => Object.keys(e.dv)))], words = keys.length ? await c.ev(WORD, keys) : {};
        for (const e of evs) { e.words = {}; Object.keys(e.dv).forEach(k => e.words[k] = words[k]); fs.appendFileSync(file, JSON.stringify(e) + '\n'); n++; }
        const last = evs[evs.length - 1]; console.log(n, last.kind, Object.keys(last.dv).length + ' changed');
        if (evs.some(e => e.kind === 'final')) pullAudio();
      }
    } catch (e) { console.log('retry:', String(e.message || e).slice(0, 120)); c = null; await sleep(2000); }
    if (++tick % 8 === 0) pullAudio();
    await sleep(400);
  }
})();
