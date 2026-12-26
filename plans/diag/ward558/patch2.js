// The whole plan together, in memory only. 'A' = the plan as written (deduct today's done pages; what reaches 30 days goes first).
// 'B' = the corrected plan: the day's ward is fixed once in the morning (as the majlis does with p.day.rv), and the 30-day limit looks ahead.
const fs = require('fs'), path = require('path');
const base = [
  ["{ r: t, iv: 1, res: p, lp: 0 } : null;", "{ r: t, iv: 1, res: p, lp: 0 } : { r: t, iv: 1, res: p, lp: 1 };"],
  ["else if (p >= up) { var m = Math.max(iv, age);", "else if (age * 2 < iv) { }\n    else if (iv === 1 && p < up) iv = 3;\n    else if (p >= up) { var m = Math.max(iv, age);"],
  ["function hzDueList(d, S) {", "function hzDueList(d, S, every) {"], ["if (hzIsDue(e, d)) out.push(", "if (every || hzIsDue(e, d)) out.push("],
];
const A = [
  ["if (ow) n.ow = 1; return n;", "if (ow) n.ow = 1; else if (p >= mk && (e.ow || age >= iv0 || age >= 29)) n.dn = 1; if (r0 === t && e.dn && p >= mk) n.dn = 1; return n;"],
  ["if (age == null) age = parseDay(t) - parseDay(r0);\n", "if (age == null) age = parseDay(t) - parseDay(r0);\n    var iv0 = iv;\n"],
  ["var full = function (x, lim) { return out.length && (", "var dn = 0; if (!d) hzUnits().forEach(function (u) { var e = S[u.id]; if (!e || !e.dn || e.r !== todayStr()) return; dn++; ws += u.w; hzUPages(u).forEach(function (p) { if (!seen[p]) { seen[p] = 1; pg++; } }); });\n    var full = function (x, lim) { return (out.length || dn) && ("],
  ["for (var i = 0; i < all.length; i++) { if (all[i].iv !== 1) continue;", "hzDueList(d, S, 1).forEach(function (x) { if (x.age >= 29 && !full(x, n || cap)) take(x); });\n    for (var i = 0; i < all.length; i++) { if (all[i].iv !== 1 || used[all[i].id]) continue;"],
];
const B = [
  ["all.sort(function (a, b) { return b.ratio - a.ratio || a.u.st - b.u.st; });\n    var out = [],", "all.sort(function (a, b) { return b.ratio - a.ratio || a.u.st - b.u.st; });\n    var plain = !d && !keep && !(per > 0), T0 = todayStr(), F = plain && load('hzDay', null);\n    if (F && F.d === T0 && F.n === n) { var fl = hzDueList(0, S, 1).filter(function (x) { var e = S[x.id]; return F.ids.indexOf(x.id) >= 0 && !(e.r === T0 && e.res >= hzMark()); }), fp = {}; fl.forEach(function (x) { hzUPages(x.u).forEach(function (p) { fp[p] = 1; }); }); return { list: fl, pages: Object.keys(fp).length, all: all.length, per: n, late: 0, budget: cap, w: 0 }; }\n    var out = [],"],
  // the failed first (they were promised for the next day), up to half; then the 30-day limit looking ahead, on top of them; then the rest
  ["if (full(all[i], half)) break; take(all[i]); }", "if (full(all[i], half)) break; take(all[i]); }\n    var ev = hzDueList(d, S, 1).filter(function (x) { return x.age >= 15 && !used[x.id]; }).sort(function (a, b) { return b.age - a.age; }), need = 0, acc = 0, w1 = ws;\n    ev.forEach(function (x) { acc += x.u.w; need = Math.max(need, acc / (Math.max(0, 29 - x.age) + 1)); });\n    if (!n && need + w1 > cap) cap = need + w1;\n    ev.forEach(function (x) { if (ws - w1 < need - 1e-9 && (n ? !full(x, n) : 1)) take(x); });"],
  ["return { list: out, pages: pg, all: all.length,", "if (plain) save('hzDay', { d: T0, n: n, ids: out.map(function (x) { return x.id; }) });\n    return { list: out, pages: pg, all: all.length,"],
];
module.exports = async (page, mode) => { if (!mode) return; let s = fs.readFileSync(path.resolve(__dirname, '../../../web/app.js'), 'utf8').replace(/\r\n/g, '\n');
  base.concat(mode === 'A' ? A : B).forEach(([a, b]) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(n + ' matches: ' + a.slice(0, 60)); s = s.replace(a, () => b); });
  await page.route(u => /app\.js/.test(u.href), r => r.fulfill({ body: s, contentType: 'application/javascript; charset=utf-8' })); };
