// 5.55 A1-e: like rlocal_spans_swap.js but the variants are app | P | Pb on top of the REAL web/app.js code (strict P8 already in).
// P / Pb = the "prefix swap" rule wrapped around rSim (app.js is read, never edited). rSkel tags a word with ONE private char
// (U+E000 + index of its first norm letter in "يتنا", +4 when the norm word has >= 4 letters); rSim strips the tags again.
// Usage: node rlocal_spans_prefix.js <repo>/web/app.js jobs.json out.json app|P|Pb [parity|speed]
//   parity: jobs = [[heard, expected], ...] raw words -> rSim verdict;  speed: ns per rSim call.
const fs = require('fs'), app = fs.readFileSync(process.argv[2], 'utf8'), variant = process.argv[5] || 'app';
function grab(name) { const i = app.indexOf('function ' + name + '('); let d = 0, j = app.indexOf('{', i);
  for (let k = j; k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } }
const appLines = (app.match(/^\s*var R_PAIRS = .*$/m) || [''])[0];
let src = appLines + ';' + grab('norm') + grab('rSkel').replace('function rSkel(', 'function rSkel0(') + grab('rSim').replace('function rSim(', 'function rSim0(') + grab('rSame') + grab('rLocal');
src += String.raw`;
// variants: app | P (rest same by rSame) | Pb (P, both norm words >= 4 letters) | Pe (rest skeletons EQUAL and not a dropped/added first letter) | Pbe
var P_SET = "يتنا", HAS_B = variant.indexOf("b") > 0, HAS_E = variant.slice(-1) === "e", PLAIN = variant === "app";
function rSkel(w) { var n = norm(w), s = rSkel0(w); if (PLAIN || !n || P_SET.indexOf(n.charAt(0)) < 0) return s; return s + "\uE000" + n + "\uE001"; }   // skeleton + norm word, only when it starts with a letter of P_SET
function pInfo(x) { var i = x.indexOf("\uE000"); if (i < 0 || x.charAt(x.length - 1) !== "\uE001" || x.indexOf("\uE000", i + 1) >= 0) return null; return x.slice(i + 1, -1); }   // the norm word (null for plain words and for two joined heard words)
function rSim(a, b) {
  if (PLAIN) return rSim0(a, b);
  var na = pInfo(a), nb = pInfo(b); a = a.replace(/\uE000[^\uE001]*\uE001/g, ""); b = b.replace(/\uE000[^\uE001]*\uE001/g, "");
  var r = rSim0(a, b); if (r !== 1 || na === null || nb === null || na.charAt(0) === nb.charAt(0)) return r;
  if (HAS_B && (na.length < 4 || nb.length < 4)) return r;
  var ra = rSkel0(na.slice(1)), rb = rSkel0(nb.slice(1));
  if (!ra || !rb) return r;
  if (HAS_E) { if (ra !== rb || na === nb.slice(1) || nb === na.slice(1)) return r; }   // a dropped first letter (أيها for يايها, نزل for انزل) is a model slip, not a swap
  else if (rSim0(ra, rb) !== 1) return r;
  return 2;
}
`;
eval(src + ';globalThis.F={norm,rSkel,rLocal,rSame,rSim}');
if (process.argv[6] === 'parity') {
  const P = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); fs.writeFileSync(process.argv[4], JSON.stringify(P.map(p => F.rSim(F.rSkel(p[0]), F.rSkel(p[1]))))); process.exit(0); }
if (process.argv[6] === 'speed') {
  const P = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).map(p => [F.rSkel(p[0]), F.rSkel(p[1])]); let t0 = process.hrtime.bigint(), s = 0;
  for (let rep = 0; rep < 20; rep++) for (const p of P) s += F.rSim(p[0], p[1]);
  console.log(variant, 'ns/call', Math.round(Number(process.hrtime.bigint() - t0) / (20 * P.length)), 'checksum', s); process.exit(0); }
const jobs = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const out = jobs.map(job => {
  const E = job.E.map(F.rSkel); let p0 = 0;
  return job.H.map(t => {
    const r = F.rLocal(F.norm(t).split(' ').filter(Boolean).map(F.rSkel), E, p0);
    if (!r) return null; p0 = r.b; return r;
  });
});
fs.writeFileSync(process.argv[4], JSON.stringify(out));
