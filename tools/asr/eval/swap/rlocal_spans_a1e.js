// 5.55 A1-e step 2: runs the REAL edited web/app.js code (rSkelP / rPN / rSim0 / rSim / rSame / rLocal incl. verdict 2 + ps), read-only.
// Usage: node rlocal_spans_a1e.js <repo>/web/app.js jobs.json out.json [new] [parity|speed]
//   parity: jobs = [[heard, expected], ...] raw words -> rSim verdict (0/1/2/3)
const fs = require('fs'), app = fs.readFileSync(process.argv[2], 'utf8');
function grab(name) { const i = app.indexOf('function ' + name + '('); let d = 0, j = app.indexOf('{', i);
  for (let k = j; k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } }
const line = re => (app.match(re) || [''])[0];
eval(line(/^\s*var R_PAIRS = .*$/m) + ';' + line(/^\s*var R_PS = .*$/m) + ';' + line(/^\s*var R_SAD = .*$/m) + ';' + grab('norm') + grab('rSkel') + grab('rSkelP') + grab('rPN') + grab('rSim0') + grab('rSim') + grab('rSame') + grab('rLocal') + ';globalThis.F={norm,rSkel,rSkelP,rLocal,rSim}');
if (process.argv[5] === 'parity') { const P = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); fs.writeFileSync(process.argv[4], JSON.stringify(P.map(p => F.rSim(F.rSkelP(p[0]), F.rSkelP(p[1]))))); process.exit(0); }
const jobs = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const out = jobs.map(job => { const E = job.E.map(F.rSkelP); let p0 = 0;
  return job.H.map(t => { const r = F.rLocal(F.norm(t).split(' ').filter(Boolean).map(F.rSkelP), E, p0); if (!r) return null; p0 = r.b; return r; }); });
fs.writeFileSync(process.argv[4], JSON.stringify(out));
