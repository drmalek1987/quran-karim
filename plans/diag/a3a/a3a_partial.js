// rLocal (web/app.js, unmodified) on partial texts. jobs: [{E:[expected words], P:[[text, p0], ...]}] -> [[{a,b,v}|null per partial]]
const fs = require('fs'), app = fs.readFileSync(process.argv[2], 'utf8');
function grab(name) { const i = app.indexOf('function ' + name + '('); let d = 0, j = app.indexOf('{', i);
  for (let k = j; k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } }
eval(((app.match(/^\s*var R_PAIRS = .*$/m) || [''])[0]) + grab('norm') + grab('rSkel') + grab('rSim') + grab('rSame') + grab('rLocal') + ';globalThis.F={norm,rSkel,rLocal}');
const jobs = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
fs.writeFileSync(process.argv[4], JSON.stringify(jobs.map(job => { const E = job.E.map(F.rSkel);
  return job.P.map(([t, p0]) => { const H = F.norm(t).split(' ').filter(Boolean).map(F.rSkel); const r = H.length ? F.rLocal(H, E, p0) : null; return r ? { a: r.a, b: r.b, v: r.v } : null; }); })));
