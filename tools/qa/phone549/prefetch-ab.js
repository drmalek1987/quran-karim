// Phone test of 5.49 audio (3 reciters: follow-highlight, latency cold/warm, offline save + airplane) on bee81250, WebView CDP.
// NO adb input: everything is element.click()/evaluate inside the page. safe() before every step; localStorage snapshot restored; airplane off in finally.
// Usage: node tools/qa/phone549/phone549.js
const cp = require('child_process'), fs = require('fs'), path = require('path');
const { cdpPage } = require('D:/Quran App/quran-karim/tools/qa/fs-motion/measure.js');
const DEV = 'bee81250', OUT = __dirname;
const sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = { when: new Date().toISOString(), checks: [], raw: {} };
const rec = (id, ok, ev) => { R.checks.push({ id, ok, ev }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + JSON.stringify(ev).slice(0, 260)); };
const RECS = [['Dayban_Hafs_96kbps', 'ديبان', 'https://lawh-audio.pages.dev/'], ['Husary_Radio_Hafs_96kbps', 'حصري إذاعة', 'https://lawh-audio.pages.dev/'], ['Ali_Jaber_64kbps', 'علي جابر', 'https://everyayah.com/data/']];
const N4060 = {40:85,41:54,42:53,43:89,44:59,45:37,46:35,47:38,48:29,49:18,50:45,51:60,52:49,53:62,54:55,55:78,56:96,57:29,58:22,59:24,60:13};
const pick = () => { const used = new Set(), out = []; while (out.length < 3) { const s = 40 + Math.floor(Math.random() * 21), a = 2 + Math.floor(Math.random() * (N4060[s] - 2)); if (!used.has(s)) { used.add(s); out.push([s, a]); } } return out; };
const pad = n => String(n).padStart(3, '0');

function check() {
  const call = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || [];
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  const notif = (sh('shell dumpsys notification --noredact').match(/category=(call|alarm|reminder)\b/gi) || []);
  const ok = call.length > 0 && call.every(x => /=0$/.test(x)) && /com\.quran\.karim/.test(focus) && !notif.length;
  return { ok, call, focus: focus.slice(0, 80), notif };
}
async function safe(where) {
  let r; for (let i = 0; i < 13; i++) { r = check(); if (r.ok) return; console.log('unsafe at ' + where + ' ' + JSON.stringify(r) + ' waiting'); await sleep(5000); }
  throw new Error('STOP unsafe at ' + where + ' ' + JSON.stringify(r));
}
let p;
const ev = (f, a) => p.evaluate(f, a);
async function connect() {
  sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(3500); await safe('start');
  const pid = sh('shell pidof com.quran.karim').trim();
  sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
  p = await cdpPage('http://127.0.0.1:9222');
}
const HOOK = () => {
  if (window.__hk) return; window.__hk = 1; window.__h = { ev: [], fe: [] };
  const op = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (!this.__w) { this.__w = 1; window.__aud = this; ['playing', 'error', 'ended', 'pause', 'loadstart', 'canplay', 'waiting'].forEach(n => this.addEventListener(n, () => window.__h.ev.push({ n, t: performance.now(), ct: this.currentTime, err: this.error && this.error.code }))); }
    return op.apply(this, arguments);
  };
  const of = window.fetch;
  window.fetch = function (u) { const t = performance.now(), s = String(u); const q = of.apply(this, arguments);
    if (/\.mp3/.test(s)) q.then(r => window.__h.fe.push({ u: s.slice(-26), ms: Math.round(performance.now() - t), ok: r.ok }), () => window.__h.fe.push({ u: s.slice(-26), ms: Math.round(performance.now() - t), ok: false }));
    return q; };
};
async function reload() { await ev(() => location.reload()); await sleep(2800); await ev(HOOK); }
async function setReciter(id) {
  await ev(id => { const s = document.getElementById('reciter'); s.value = id; s.dispatchEvent(new Event('change')); return s.value; }, id);
}
// open the text view of surah s, tap ayah a (page click), tap the bar's «استماع»; returns when 'playing' fired (or timeout)
async function playAyah(s, a) {
  await safe('play ' + s + ':' + a);
  await ev(() => { location.hash = '#/'; }); await sleep(500);
  await ev(s => { location.hash = '#/s/' + s[0] + '/' + (s[1] === 'last' ? 1 : s[1]); }, [s, a]); await sleep(900);
  return ev(async sa => {
    const sl = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 40 && !document.querySelector('.ayah'); i++) await sl(100);
    const el = sa[1] === 'last' ? [...document.querySelectorAll('.ayah')].pop() : document.getElementById('a' + sa[1]); if (!el) return { err: 'no ayah el' };
    el.click(); for (let i = 0; i < 20 && !document.querySelector('#ayahBar [data-c=l]'); i++) await sl(100);
    const b = document.querySelector('#ayahBar [data-c=l]'); if (!b) return { err: 'no listen btn' };
    window.__h.ev.length = 0; window.__h.fe.length = 0;
    const t0 = performance.now(); b.click();
    let pl = null; for (let i = 0; i < 300 && !pl; i++) { await sl(50); pl = window.__h.ev.find(e => e.n === 'playing'); }
    const lat = pl ? Math.round(pl.t - t0) : null;
    await sl(1200);
    const au = window.__aud;
    return { lat, ct: au ? +au.currentTime.toFixed(2) : null, error: au && au.error ? au.error.code : null, evs: window.__h.ev.filter(e => e.n === 'error').length, fe: window.__h.fe.slice(0, 4), src: au ? String(au.src).slice(0, 20) : null };
  }, [s, a]);
}
const stopPlayer = () => ev(() => { const b = document.querySelector('#player [data-c=st]'); if (b) b.click(); return !document.getElementById('player'); });
const SAMPLE = ms => ev(async ms => {
  const sl = t => new Promise(r => setTimeout(r, t)), out = [], t0 = performance.now();
  const dg = x => String(x).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  while (performance.now() - t0 < ms) {
    const hl = document.querySelector('.ayah.playing'), bar = document.querySelector('#player .pl-info b'), au = window.__aud;
    const bt = bar ? bar.textContent : '', m = bt.match(/آية\s*([٠-٩0-9]+)/);
    out.push({ t: Math.round(performance.now() - t0), hash: location.hash, hl: hl ? +hl.dataset.a : null, bar: bt.slice(0, 30), barA: m ? +dg(m[1]) : (/البسملة/.test(bt) ? 'b' : null), ct: au ? +au.currentTime.toFixed(2) : null, paused: au ? au.paused : null });
    await sl(250);
  }
  return out;
}, ms);
// follow check: every sample whose bar shows an ayah must have the same ayah highlighted (allowing one-sample lag at a switch)
function followVerdict(samples) {
  let bad = 0, checked = 0, lag = 0; const seq = [];
  samples.forEach((x, i) => {
    const key = x.hash + '|' + x.bar; if (!seq.length || seq[seq.length - 1] !== key) seq.push(key);
    if (typeof x.barA === 'number') { checked++; if (x.hl !== x.barA) { const nb = samples[i + 1], pb = samples[i - 1]; if ((nb && nb.hl === x.barA) || (pb && pb.barA !== x.barA)) lag++; else bad++; } }
  });
  return { checked, bad, lag, seq };
}
async function followRun(id, s, a, plan) {
  const first = await playAyah(s, a); let all = [];
  for (const step of plan) {
    if (step.nx) await ev(() => { const b = document.querySelector('#player [data-c=nx]'); if (b) b.click(); });
    for (let t = 0; t < step.ms; t += 4000) { await safe('follow ' + id); all = all.concat(await SAMPLE(Math.min(4000, step.ms - t))); }
  }
  await stopPlayer();
  const v = followVerdict(all);
  const advanced = all.some(x => x.ct > 0.8);
  return { first, v, advanced, hashes: [...new Set(all.map(x => x.hash))] };
}
const head = async u => { const r = await fetch(u, { method: 'HEAD' }); return +r.headers.get('content-length') || 0; };


const LABEL = process.argv[2], PLAN = { A: { Dayban_Hafs_96kbps: [80, 82], Husary_Radio_Hafs_96kbps: [84, 86], Ali_Jaber_64kbps: [88, 90] }, B: { Dayban_Hafs_96kbps: [92, 94], Husary_Radio_Hafs_96kbps: [96, 98], Ali_Jaber_64kbps: [100, 102] } }[LABEL];
(async () => {
  let snap, vol; const out = { label: LABEL, runs: [] };
  try {
    await connect(); await ev(HOOK);
    await ev(() => { if (window.AppBridge && AppBridge.keepOn) AppBridge.keepOn(true); });
    snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    fs.writeFileSync(path.join(OUT, 'ls-snapshot-ab' + LABEL + '.json'), JSON.stringify(snap));
    out.rate = snap['q.rate'] || 'default(1)'; out.repeat = snap['q.repeat'] || 'default(1)'; out.version = await ev(() => AppBridge.version());
    vol = (sh('shell cmd media_session volume --stream 3 --get').match(/volume is (\d+)/) || [])[1];
    sh('shell cmd media_session volume --stream 3 --set 30');
    if ((snap['q.rate'] && snap['q.rate'] !== '1') || (snap['q.repeat'] && snap['q.repeat'] !== '1')) { await ev(() => { localStorage.setItem('q.rate', '1'); localStorage.setItem('q.repeat', '1'); }); await reload(); }
    console.log('ab', LABEL, out.version, 'rate', out.rate, 'repeat', out.repeat);
    for (const id of Object.keys(PLAN)) for (const S of PLAN[id]) {
      await safe('ab ' + id + ' ' + S); await reload(); await setReciter(id);
      const first = await playAyah(S - 1, 'last');
      let evs = [], t0 = Date.now();
      while (Date.now() - t0 < 120000) {
        await safe('ab wait'); await sleep(3000);
        evs = await ev(() => window.__h.ev.filter(e => e.n === 'ended' || e.n === 'playing').map(e => ({ n: e.n, t: Math.round(e.t) })));
        if (evs.filter(e => e.n === 'playing').length >= 4 && evs.filter(e => e.n === 'ended').length >= 3) break;
      }
      const hash = await ev(() => location.hash);
      await stopPlayer();
      // sequence: playing(last of S-1) ended playing(basmala) ended playing(S:1) ended playing(S:2)
      const seq = evs.slice(); let g = [];
      const ei = seq.findIndex(e => e.n === 'ended');
      if (ei >= 0) { const r = seq.slice(ei); for (let k = 0; k + 1 < r.length && g.length < 3; k++) if (r[k].n === 'ended' && r[k + 1].n === 'playing') g.push(r[k + 1].t - r[k].t); }
      const rr = { reciter: id, S, startLat: first.lat, gap1: g[0], gap2: g[1], gap3: g[2], hash, evs }; out.runs.push(rr);
      console.log(LABEL, id, 'S', S, 'gaps', JSON.stringify(g), 'start', first.lat, hash);
    }
  } catch (e) { console.log('ERROR ' + e.message); out.error = e.message; }
  finally {
    try {
      if (p && snap) {
        try { await stopPlayer(); } catch (e) {}
        await p.evaluate(() => { location.hash = '#/'; }); await sleep(900);
        await p.evaluate(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap);
        await p.evaluate(() => location.reload()); await sleep(2800);
        const back = await p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return { o, h: location.hash }; });
        out.restore = { diff: Object.keys(Object.assign({}, snap, back.o)).filter(k => snap[k] !== back.o[k]), hash: back.h };
        console.log('restore', JSON.stringify(out.restore));
      }
    } catch (e) { console.log('RESTORE ERROR ' + e.message); out.restoreError = e.message; }
    try { if (vol) sh('shell cmd media_session volume --stream 3 --set ' + vol); } catch (e) {}
    out.airplane = sh('shell settings get global airplane_mode_on').trim();
    fs.writeFileSync(path.join(OUT, 'prefetch-ab-' + LABEL + '.json'), JSON.stringify(out, null, 1));
    process.exit(0);
  }
})();
