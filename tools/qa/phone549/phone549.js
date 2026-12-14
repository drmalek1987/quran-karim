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
  await ev(s => { location.hash = '#/s/' + s[0] + '/' + s[1]; }, [s, a]); await sleep(900);
  return ev(async sa => {
    const sl = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 40 && !document.getElementById('a' + sa[1]); i++) await sl(100);
    const el = document.getElementById('a' + sa[1]); if (!el) return { err: 'no ayah el' };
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

(async () => {
  let snap, vol, airDone = false;
  try {
    if (sh('shell settings get global airplane_mode_on').trim() !== '0') throw new Error('STOP airplane is not 0 at start');
    R.airplaneStart = 0;
    await connect(); await ev(HOOK);
    await ev(() => { if (window.AppBridge && AppBridge.keepOn) AppBridge.keepOn(true); });
    snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    fs.writeFileSync(path.join(OUT, 'ls-snapshot-549b.json'), JSON.stringify(snap));
    R.net = await ev(async () => { const o = {}; for (const u of ['https://lawh-audio.pages.dev/Husary_Radio_Hafs_96kbps/001001.mp3', 'https://everyayah.com/data/Ali_Jaber_64kbps/001001.mp3']) { try { const r = await fetch(u); o[u.slice(8, 20)] = r.ok ? (await r.blob()).size : 'HTTP' + r.status; } catch (e) { o[u.slice(8, 20)] = 'ERR'; } } return o; });
    console.log('net', JSON.stringify(R.net)); if (!Object.values(R.net).every(x => typeof x === 'number')) throw new Error('STOP no network in WebView ' + JSON.stringify(R.net));
    R.lastPage = Object.fromEntries(Object.keys(snap).filter(k => /^q\.(lastPage|last|reciter)/.test(k)).map(k => [k, snap[k]]));
    R.reciterStart = snap['q.reciter'] || null; R.version = await ev(() => AppBridge.version());
    vol = (sh('shell cmd media_session volume --stream 3 --get').match(/volume is (\d+)/) || [])[1];
    sh('shell cmd media_session volume --stream 3 --set 30');
    console.log('snapshot keys', Object.keys(snap).length, 'lastPage', JSON.stringify(R.lastPage), 'vol', vol, R.version);

    // ---- A. per reciter: play + follow, then latency cold/warm
    for (const [id, nm] of RECS) {
      await safe('reciter ' + id); await reload(); await setReciter(id); R.raw[id] = { name: nm };
      const f1 = await followRun(id, 1, 1, [{ ms: 14000 }]);
      rec(id + ' 1:1 play+follow', !!f1.first.lat && f1.first.ct > 0.8 && !f1.first.error && f1.v.checked > 5 && f1.v.bad === 0 && f1.v.seq.length >= 2, { lat: f1.first.lat, ct: f1.first.ct, v: f1.v });
      const f2 = await followRun(id, 2, 255, [{ ms: 8000 }, { nx: 1, ms: 8000 }]);
      rec(id + ' 2:255 play+follow(+next btn)', !!f2.first.lat && f2.first.ct > 0.8 && !f2.first.error && f2.v.checked > 8 && f2.v.bad === 0 && f2.v.seq.length >= 2, { lat: f2.first.lat, ct: f2.first.ct, v: f2.v });
      const f3 = await followRun(id, 112, 4, [{ ms: 24000 }]);
      const into113 = f3.hashes.some(h => /^#\/s\/113/.test(h)), hadB = f3.v.seq.some(k => /البسملة/.test(k));
      rec(id + ' 112:4 -> basmala -> 113:1', !!f3.first.lat && !f3.first.error && f3.v.bad === 0 && into113 && hadB, { lat: f3.first.lat, into113, hadBasmalaStep: hadB, v: f3.v, hashes: f3.hashes });
      R.raw[id].follow = { f1, f2, f3 };
      // latency: cold = ayahs of 77 (assumed never heard; see caveat in report), warm = same ayah after page reload (AudioCache hit)
      const cold = [], warm = [];
      const COLD = pick(); R.raw[id].coldPick = COLD;
      for (const [s, a] of COLD) { const r = await playAyah(s, a); cold.push({ s, a, lat: r.lat, fetchMs: (r.fe[0] || {}).ms, ct: r.ct, error: r.error }); await stopPlayer(); }
      for (const [s, a] of COLD) { await reload(); await setReciter(id); const r = await playAyah(s, a); warm.push({ s, a, lat: r.lat, fetchMs: (r.fe[0] || {}).ms, ct: r.ct, error: r.error }); await stopPlayer(); }
      R.raw[id].cold = cold; R.raw[id].warm = warm;
      const med = x => { const v = x.map(y => y.lat).filter(y => y != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
      rec(id + ' latency cold/warm', cold.every(x => x.lat && !x.error && x.fetchMs > 60) && warm.every(x => x.lat && !x.error), { cold: cold.map(x => x.lat), coldFetch: cold.map(x => x.fetchMs), warm: warm.map(x => x.lat), warmFetch: warm.map(x => x.fetchMs), coldMed: med(cold), warmMed: med(warm) });
    }

    // ---- B. save surah 112 for each reciter with the app's own feature
    for (const [id, nm, base] of RECS) {
      await safe('save ' + id); await reload(); await setReciter(id);
      const r1 = await playAyah(112, 2);
      const dl = await ev(async () => {
        const sl = ms => new Promise(r => setTimeout(r, ms));
        const b = document.querySelector('#player [data-c=dl]'); if (!b) return { err: 'no dl btn' };
        b.click(); for (let i = 0; i < 20 && !document.getElementById('dlGo'); i++) await sl(100);
        const t0 = performance.now(); document.getElementById('dlGo').click();
        let txt = ''; for (let i = 0; i < 600; i++) { await sl(100); const sp = document.querySelector('#dlBox span'); txt = sp ? sp.textContent : ''; if (/اكتمل|فشل/.test(txt)) break; }
        const ms = Math.round(performance.now() - t0); const c = document.querySelector('.ls-dlg .dlg-no'); if (c) c.click();
        return { ms, txt };
      });
      await stopPlayer();
      R.raw[id].save = { firstPlay: r1.lat, dl };
      rec(id + ' save 112 (app dlStart)', !dl.err && /٥ من ٥/.test(dl.txt) && /اكتمل/.test(dl.txt) && !/فشل/.test(dl.txt), dl);
    }

    // ---- C. airplane window: play saved 112 from cache for all 3 reciters, measure bytes of each cached file
    await safe('airplane on');
    sh('shell cmd connectivity airplane-mode enable'); airDone = true; await sleep(4000);
    R.airplaneOn = sh('shell settings get global airplane_mode_on').trim();
    for (const [id, nm, base] of RECS) {
      await safe('offline ' + id); await reload(); await setReciter(id);
      const online = await ev(() => navigator.onLine);
      const sizes = await ev(async b => {
        const o = {}; for (const [s, a] of [[1, 1], [112, 1], [112, 2], [112, 3], [112, 4]]) {
          const u = b.base + b.id + '/' + String(s).padStart(3, '0') + String(a).padStart(3, '0') + '.mp3';
          try { const r = await fetch(u); o[s + ':' + a] = r.ok ? (await r.blob()).size : 'HTTP' + r.status; } catch (e) { o[s + ':' + a] = 'ERR'; } }
        return o; }, { id, base });
      const runs = [];
      for (const [s, a] of [[112, 2], [112, 3], [112, 4]]) { await reload(); await setReciter(id); const r = await playAyah(s, a); runs.push({ s, a, lat: r.lat, ct: r.ct, error: r.error, fetchMs: (r.fe[0] || {}).ms }); await stopPlayer(); }
      const vals = Object.values(sizes), allNum = vals.every(x => typeof x === 'number' && x > 0), tot = allNum ? vals.reduce((x, y) => x + y, 0) : null;
      R.raw[id].offline = { navigatorOnline: online, sizes, totalBytes5files: tot, bytes4ayat: allNum ? tot - sizes['1:1'] : null, avgPerFile: allNum ? Math.round(tot / 5) : null, avgPerAyah4: allNum ? Math.round((tot - sizes['1:1']) / 4) : null, runs };
      rec(id + ' offline play from cache', online === false && allNum && runs.every(x => x.lat && x.ct > 0.8 && !x.error), { online, sizes, lat: runs.map(x => x.lat) });
    }
  } catch (e) { console.log('ERROR ' + e.message); rec('ERROR', false, e.message); }
  finally {
    try { sh('shell cmd connectivity airplane-mode disable'); } catch (e) { console.log('airplane disable error ' + e.message); }
    await sleep(5000);
    R.airplaneEnd = sh('shell settings get global airplane_mode_on').trim(); console.log('airplane end', R.airplaneEnd);
    try { if (R.airplaneEnd !== '0') { sh('shell cmd connectivity airplane-mode disable'); await sleep(4000); R.airplaneEnd = sh('shell settings get global airplane_mode_on').trim(); } } catch (e) {}
    try {
      if (p) { try { await stopPlayer(); } catch (e) {} }
      if (p && snap) {
        await p.evaluate(() => { location.hash = '#/'; }); await sleep(900);
        await p.evaluate(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap);
        await p.evaluate(() => location.reload()); await sleep(2800);
        await p.evaluate(() => { if (window.syncAlarms) syncAlarms(); });
        const back = await p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return { o, h: location.hash, rec: document.getElementById('reciter').value }; });
        const diff = Object.keys(Object.assign({}, snap, back.o)).filter(k => snap[k] !== back.o[k]);
        R.restore = { diff, hash: back.h, reciter: back.rec, lastPageAfter: Object.fromEntries(Object.keys(back.o).filter(k => /^q\.(lastPage|last|reciter)/.test(k)).map(k => [k, back.o[k]])) };
        console.log('restore diff', JSON.stringify(diff)); rec('RESTORE', diff.length === 0, diff);
      }
    } catch (e) { console.log('RESTORE ERROR ' + e.message); R.restoreError = e.message; }
    try { if (vol) sh('shell cmd media_session volume --stream 3 --set ' + vol); } catch (e) {}
    // PC-side HEAD sizes (reference, independent of the phone)
    try {
      R.head = {};
      for (const [id, nm, base] of RECS) { R.head[id] = {}; for (const [s, a] of [[1, 1], [112, 1], [112, 2], [112, 3], [112, 4], [113, 1], [113, 2], [113, 3], [113, 4], [113, 5]]) R.head[id][s + ':' + a] = await head(base + id + '/' + pad(s) + pad(a) + '.mp3').catch(() => -1); }
    } catch (e) {}
    R.finalSafe = (() => { try { return check(); } catch (e) { return e.message; } })();
    fs.writeFileSync(path.join(OUT, 'phone549-results-2.json'), JSON.stringify(R, null, 1));
    process.exit(0);
  }
})();
