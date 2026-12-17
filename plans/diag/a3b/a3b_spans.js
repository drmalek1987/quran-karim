// Copy of tools/asr/eval/rlocal_spans.js that also returns rLocal's per-word alignment op (d = no heard token, s = substituted,
// m/j = matched). The rLocal source is taken from web/app.js and only instrumented by text replace (read-only on web/).
const fs = require('fs'), app = fs.readFileSync(process.argv[2], 'utf8');
function grab(name) { const i = app.indexOf('function ' + name + '('); let d = 0, j = app.indexOf('{', i);
  for (let k = j; k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } }
let rl = grab('rLocal');
const chk = [['var v = {}, sw = {}, a = bi;', 'var v = {}, op = {}, sw = {}, a = bi;'],
  ['if (b === "d") { v[i - 1] = 0; i--; }', 'if (b === "d") { v[i - 1] = 0; op[i - 1] = "d"; i--; }'],
  ['} else if (b === "j") { v[i - 1] = 1; i--; j -= 2; }', '} else if (b === "j") { v[i - 1] = 1; op[i - 1] = "j"; i--; j -= 2; }'],
  ['v[i - 1] = b === "m" ? 1 : 0; if (b === "s"', 'v[i - 1] = b === "m" ? 1 : 0; op[i - 1] = b; if (b === "s"'],
  ['return { v: v, a: a, b: bi, sw: sw };', 'return { v: v, a: a, b: bi, sw: sw, op: op };']];
for (const [x, y] of chk) { if (!rl.includes(x)) throw new Error('rLocal changed, cannot instrument: ' + x); rl = rl.replace(x, y); }
eval(((app.match(/^\s*var R_PAIRS = .*$/m) || [''])[0]) + grab('norm') + grab('rSkel') + grab('rSim') + grab('rSame') + rl + ';globalThis.F={norm,rSkel,rLocal}');
const jobs = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const out = jobs.map(job => {
  const E = job.E.map(F.rSkel); let p0 = 0;
  return job.H.map(t => {
    const r = F.rLocal(F.norm(t).split(' ').filter(Boolean).map(F.rSkel), E, p0);
    if (!r) return null; p0 = r.b; return r;
  });
});
fs.writeFileSync(process.argv[4], JSON.stringify(out));
