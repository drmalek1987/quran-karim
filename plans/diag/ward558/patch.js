// Trial of the council's candidate rules: replaces text of web/app.js while the page loads. The app's files are not changed. Each edit must match exactly once.
const fs = require('fs'), path = require('path');
const E = [
  // R-new: a first test below 80 enters the ledger, due tomorrow
  ["{ r: t, iv: 1, res: p, lp: 0 } : null;", "{ r: t, iv: 1, res: p, lp: 0 } : { r: t, iv: 1, res: p, lp: 1 };"],
  // R-early: no step up before half of the gap; R-stuck: from the mark up a 1-day gap goes to 3
  ["else if (p >= up) { var m = Math.max(iv, age);", "else if (age * 2 < iv) { /* too early to lengthen */ }\n    else if (iv === 1 && p < up) iv = 3;\n    else if (p >= up) { var m = Math.max(iv, age);"],
  // R-day: a due unit that passed is noted, so today's amount can deduct it
  ["if (ow) n.ow = 1; return n;", "if (ow) n.ow = 1; else if (p >= mk && (e.ow || age >= iv0)) n.dn = 1; if (r0 === t && e.dn && p >= mk) n.dn = 1; return n;"],
  ["if (age == null) age = parseDay(t) - parseDay(r0);\n", "if (age == null) age = parseDay(t) - parseDay(r0);\n    var iv0 = iv;\n"],
  ["var full = function (x, lim) { return out.length && (", "var dn = 0; if (!d) hzUnits().forEach(function (u) { var e = S[u.id]; if (!e || !e.dn || e.r !== todayStr() || (keep && !keep({ id: u.id, u: u }))) return; dn++; ws += u.w; hzUPages(u).forEach(function (p) { if (!seen[p]) { seen[p] = 1; pg++; } }); });\n    var pg0 = pg, full = function (x, lim) { return (out.length || dn) && ("],
  ["return { list: out, pages: pg, all: all.length,", "return { done: dn, donePages: pg0, reallyLate: all.filter(function (x) { return !used[x.id] && x.over > 0; }).length, list: out, pages: pg - pg0, all: all.length,"],
  // R-random: the random test of the ward = ALL that is left of its units, in pieces of at most half a page, shuffled (a sample could never finish a unit)
  ['if (way === "r") P = P.concat(hzParts({ k: "u", id: u.id, w: "r" }));', 'if (way === "r") { var lr = hzLeft(u, S[u.id]), ks = lr ? lr.left : hzUAyat(u), run = []; ks.map(function (y) { var z = y.split(":"); return gIdx(+z[0], +z[1]); }).forEach(function (i) { var q = run[run.length - 1]; if (q && q[1] + 1 === i) q[1] = i; else run.push([i, i]); }); run.forEach(function (q) { P = P.concat(hzSplit(q[0], q[1])); }); for (var z1 = P.length - 1; z1 > 0; z1--) { var z2 = Math.floor(Math.random() * (z1 + 1)), z3 = P[z1]; P[z1] = P[z2]; P[z2] = z3; } }'],
  // R-map: a unit still in today's ward is yellow
  ["c = today - parseDay(e.r) >= (e.iv || 1) ||", "c = e.ow || today - parseDay(e.r) >= (e.iv || 1) ||"],
];
module.exports = async page => { let s = fs.readFileSync(path.resolve(__dirname, '../../../web/app.js'), 'utf8').replace(/\r\n/g, '\n');
  E.forEach(([a, b], i) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error('edit ' + i + ' matches ' + n); s = s.replace(a, () => b); });
  await page.route(u => /app\.js/.test(u.href), r => r.fulfill({ body: s, contentType: 'application/javascript; charset=utf-8' })); };
