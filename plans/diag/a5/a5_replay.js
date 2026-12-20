// 5.54 A5: the app's rLocal run piece by piece on finals (as rlocal_spans.js), BASE (today) vs STRICT («لا كشف ولا انتقال قبل
// أول كلمة مخفية»: a piece whose first judged word lies after the first word not yet judged is dropped, pointer stays).
// Counts per mode: green / red / unjudged expected words at the end, pieces dropped, ms per piece. Usage: node a5_replay.js app.js jobs.json
const fs = require('fs'), app = fs.readFileSync(process.argv[2], 'utf8');
function grab(name) { const i = app.indexOf('function ' + name + '('); let d = 0, j = app.indexOf('{', i);
  for (let k = j; k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } }
eval(((app.match(/^\s*var R_PAIRS = .*$/m) || [''])[0]) + grab('norm') + grab('rSkel') + grab('rSim') + grab('rSame') + grab('rLocal') + ';globalThis.F={norm,rSkel,rLocal}');
const jobs = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
function run(strict) {
  const S = { words: 0, green: 0, red: 0, none: 0, pieces: 0, dropped: 0, clipsChanged: 0, ms: 0 }, per = [];
  for (const job of jobs) {
    const E = job.E.map(F.rSkel), V = {}; let p0 = 0;
    for (const t of job.H) {
      const h = F.norm(t).split(' ').filter(Boolean).map(F.rSkel); if (!h.length) continue;
      const t0 = process.hrtime.bigint(); let r = F.rLocal(h, E, p0);
      let fh = 0; while (fh < E.length && fh in V) fh++;          // the first word not yet judged (= still hidden)
      if (strict && r && r.a > fh) { r = null; S.dropped++; }
      S.ms += Number(process.hrtime.bigint() - t0) / 1e6; S.pieces++;
      if (!r) continue;
      for (const i in r.v) V[i] = r.v[i]; p0 = r.b;
    }
    S.words += E.length; let g = 0, d = 0;
    for (let i = 0; i < E.length; i++) { if (V[i] === 1) g++; else if (V[i] === 0) d++; }
    S.green += g; S.red += d; S.none += E.length - g - d; per.push([job.id, g, d]);
  }
  return [S, per];
}
const [B, pb] = run(false), [T, pt] = run(true);
const diff = pb.map((x, i) => [x[0], x[1], x[2], pt[i][1], pt[i][2]]).filter(x => x[1] !== x[3] || x[2] !== x[4]);
T.clipsChanged = diff.length;
console.log(JSON.stringify({ base: B, strict: T, changed: diff.slice(0, 40) }, null, 1));
