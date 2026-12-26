// The app's own judging functions (web/app.js) on the pieces of a stream; NvBridge.ctcM is answered by the Python side (synchronous lines on stdin / stdout).
// usage: node appjudge.js <app.js> [noguard]     in: {"keys":[..],"T":[piece texts]}   out: {"ask":[seq, units]} ... {"V":{word index: verdict}}
const fs = require('fs'), path = require('path'); let app = fs.readFileSync(process.argv[2], 'utf8');
if (process.argv[3] === 'noguard') { const n = app.length; app = app.replace('same[ks[i]] = !!last && u.t === last.t;', 'same[ks[i]] = false;'); if (app.length === n) throw 'guard not found'; }
const grab = n => { const i = app.indexOf('function ' + n + '('); if (i < 0) throw n; let d = 0; for (let k = app.indexOf('{', i); k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } };
const line = re => (app.match(re) || [''])[0];
const Q = new Function('window', fs.readFileSync(path.join(path.dirname(process.argv[2]), 'quran-data.js'), 'utf8') + ';return typeof QURAN!=="undefined"?QURAN:window.QURAN')({});
let buf = ''; const chunk = Buffer.alloc(1 << 16);
const read = () => { let i; while ((i = buf.indexOf('\n')) < 0) { const n = fs.readSync(0, chunk); if (!n) process.exit(0); buf += chunk.toString('latin1', 0, n); } const l = buf.slice(0, i); buf = buf.slice(i + 1); return JSON.parse(l); };
const send = o => fs.writeSync(1, JSON.stringify(o).replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '\n');
const window = { NvBridge: { ctc: 1, ctcM: (s, u) => { send({ ask: [s, JSON.parse(u)] }); return JSON.stringify(read()); } } };
const names = ['norm', 'rSkel', 'rSkelP', 'rPN', 'rSim0', 'rSimOf', 'rSim', 'rSame', 'rLocal', 'ctcUnits', 'rWords', 'ctcJudge', 'wordsBefore', 'ctcUnitOf', 'ctcBack', 'ctcOwn'];
const F = new Function('Q', 'window', 'NvBridge', 'var CTCU={},rSimC=Object.create(null),rSimN=0,Mic={cur:"nv"},CTC_UNSURE=1,asrStat=function(){},ctcReady=function(){return true};' + [line(/^\s*var CTC_BACK = .*$/m), line(/^\s*var R_PAIRS = .*$/m), line(/^\s*var R_PS = .*$/m), line(/^\s*var R_SAD = .*$/m), ...names.map(grab)].join(';\n') + ';return {reset:function(){ctcPrev=null},' + names.join(',') + '}')(Q, window, window.NvBridge);
for (;;) {
  const job = read(), keys = [], E = []; F.reset(); let p0 = 0; const V = {};
  job.keys.filter(k => (Q.t[k.split(':')[0] - 1] || [])[k.split(':')[1] - 1]).forEach(k => F.rWords(k).forEach((w, i) => { keys.push(k + ':' + i); E.push(F.rSkelP(w)); }));
  job.T.forEach((t, n) => { window.nvSeq = n; if (!t) return; const lo = Math.max(0, p0 - 60), hi = p0 + 90, r = F.rLocal(F.norm(t).split(' ').filter(Boolean).map(F.rSkelP), E.slice(lo, hi), p0 - lo); if (!r) return;
    F.ctcJudge(r, i => keys[lo + i], Math.min(hi, keys.length) - lo, false);
    for (const i in r.v) if (V[+i + lo] !== 1) V[+i + lo] = r.v[i]; p0 = r.b + lo; });
  send({ V, keys });
}
