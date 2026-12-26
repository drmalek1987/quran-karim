// Places every piece of a stream with the app's own code (web/app.js rLocal) and gives the CTC units of the expected words.
// usage: node spans.js <app.js> jobs.json out.json     jobs = [{ keys: ["s:a", ...], H: { variant: [piece text, ...] } }]
const fs = require('fs'), path = require('path'), app = fs.readFileSync(process.argv[2], 'utf8');
const grab = n => { const i = app.indexOf('function ' + n + '('); let d = 0; for (let k = app.indexOf('{', i); k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } };
const line = re => (app.match(re) || [''])[0];
const Q = new Function('window', fs.readFileSync(path.join(path.dirname(process.argv[2]), 'quran-data.js'), 'utf8') + ';return typeof QURAN!=="undefined"?QURAN:window.QURAN')({});
const names = ['norm', 'rSkel', 'rSkelP', 'rPN', 'rSim0', 'rSimOf', 'rSim', 'rSame', 'rLocal', 'ctcUnits', 'rWords'];
const F = new Function('Q', 'var CTCU={},rSimC=Object.create(null),rSimN=0;' + [line(/^\s*var R_PAIRS = .*$/m), line(/^\s*var R_PS = .*$/m), line(/^\s*var R_SAD = .*$/m), ...names.map(grab)].join(';\n') + ';return {' + names.join(',') + '}')(Q);
const BACK = 60, AHEAD = 90;      // about a page around the reader, as the app's own list
fs.writeFileSync(process.argv[3 + 1], JSON.stringify(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).map(job => {
  const E = [], W = [], U = [], G = [], last = [];
  job.keys.filter(k => (Q.t[k.split(':')[0] - 1] || [])[k.split(':')[1] - 1]).forEach((k, n) => { const ws = F.rWords(k), u = F.ctcUnits(k); ws.forEach((w, i) => { E.push(F.rSkelP(w)); W.push(w); U.push(u[i] ? u[i][0] : null); G.push(n + '/' + (u[i] ? u[i][1] : 'x' + i)); last.push(i === ws.length - 1); }); });
  // swapped words: the reader is expected to say another word than the one in the audio
  for (const i in job.swap || {}) { E[i] = F.rSkelP(job.swap[i]); W[i] = job.swap[i]; U[i] = F.norm(job.swap[i]).replace(/ /g, ''); G[i] = 'swap' + i; }
  const R = {};
  for (const v in job.H) { let p0 = 0; R[v] = job.H[v].map(t => { if (!t) return null; const lo = Math.max(0, p0 - BACK), r = F.rLocal(F.norm(t).split(' ').filter(Boolean).map(F.rSkelP), E.slice(lo, p0 + AHEAD), p0 - lo); if (!r) return null; const o = { a: r.a + lo, b: r.b + lo, v: {}, sw: Object.keys(r.sw || {}).map(i => +i + lo) }; for (const i in r.v) o.v[+i + lo] = r.v[i]; p0 = o.b; return o; }); }
  return { W, U, G, last, R };
})));
