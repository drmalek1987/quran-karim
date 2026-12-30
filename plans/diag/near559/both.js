// The whole judging of a stream by one app.js: node both.js <app.js>. in: {"keys","T","swap":{index: word}} (a swap changes the expected text) out: {"ask"}..., {"V":{index: verdict}, "no":[..]}
var fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '../boundary558/appjudge.js'), 'utf8').split('for (;;) {')[0], app0 = fs.readFileSync(process.argv[2], 'utf8'), isNew = app0.includes('function rHeard(');
globalThis.require = require; globalThis.__dirname = __dirname;
if (isNew) src = src.replace("'ctcOwn']", "'ctcOwn', 'rHeard']").replace('[line(/^\\s*var CTC_BACK', '[line(/^\\s*var CTC_NEAR = .*$/m), line(/^\\s*var CTC_BACK').replace("path.dirname(process.argv[2])", "'D:/Quran App/quran-karim/web'");
src = src.replace('ctcPrev=null}', 'ctcPrev=null;for(var k in CTCU)delete CTCU[k]}'); if (!isNew) src = src.replace("path.dirname(process.argv[2])", "'D:/Quran App/quran-karim/web'");
(0, eval)(src.replace(/^const /gm, 'var ').replace(/^let /gm, 'var ').replace(/; let app/, '; var app')); var heard = F.rHeard || (w => w.map(F.rSkelP));
for (;;) { const job = read(), back = [], keys = [], E = []; F.reset();
  job.keys = job.keys.filter(k => (Q.t[k.split(':')[0] - 1] || [])[k.split(':')[1] - 1]); let n = 0;
  if (job.swap) job.keys.forEach(k => { const [s, a] = k.split(':').map(Number), W = F.rWords(k), all = Q.t[s - 1][a - 1]; let t = all.split(' '), c = 0; t = t.map(w => { if (!F.norm(w).replace(/\s/g, '')) return w; const x = job.swap[n + c++]; return x || w; }); const cu = F.ctcUnits(k); W.forEach((w, i) => { const x = job.swap[n + i]; if (x && cu[i]) cu[i] = [F.norm(x), 'swap' + i]; }); n += W.length; back.push([s, a, all]); Q.t[s - 1][a - 1] = t.join(' '); });
  job.keys.forEach(k => F.rWords(k).forEach((w, i) => { keys.push(k + ':' + i); E.push(F.rSkelP(w)); })); let p0 = 0; const V = {}, no = {};
  job.T.forEach((t, q) => { window.nvSeq = q; if (!t) return; const lo = Math.max(0, p0 - 60), hi = p0 + 90, r = F.rLocal(heard(F.norm(t).split(' ').filter(Boolean)), E.slice(lo, hi), p0 - lo); if (!r) return;
    F.ctcJudge(r, i => keys[lo + i], Math.min(hi, keys.length) - lo, !!job.soft); for (const i in r.v) if (V[+i + lo] !== 1) { V[+i + lo] = r.v[i]; if (r.no && r.no[i] && !r.v[i]) no[+i + lo] = 1; else delete no[+i + lo]; } p0 = r.b + lo; });
  back.forEach(b => { Q.t[b[0] - 1][b[1] - 1] = b[2]; }); send({ V, no: Object.keys(no).map(Number), W: keys.length }); }
