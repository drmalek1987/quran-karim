// hzprog.js - the rules engine of the "Memorisation programme" (hifz programme, task #32). Lazy-loaded from app.js
// with need("hzp","hzprog.js",...) like mutashabihat.js. Design: plans/hifz-program-design.html 2.2, 2.4, 2.6, 2.7.
//
// PURE: no DOM, no localStorage, no Date.now(). Every function takes `today` ("YYYY-MM-DD" or a day number = days since
// 1970-01-01) and the data it needs as arguments, and returns NEW objects (the input prog is never mutated; stored
// dates are "YYYY-MM-DD" strings, weekdays 0 = Sunday .. 6 = Saturday as in q.hzProg.days).
// It only DECIDES. It never touches hzRecord / q.hzSched / q.hifzAyat: every recitation result still goes through
// app.js hzRecord (single source of truth for memorisation state and the review ladder). HZ_PASS stays 80 there; the
// programme's own pass mark (prog.pass 80/85/90/95) is compared only here, to decide "move on to the next wird". It is
// separate on purpose: a stricter mark must not change what the map / scheduler call "memorised".
//
// Page table `pg`: p[surah-1][ayah-1] = Madinah (King Fahd) page number, i.e. window.ED_KFGQPC.p (web/editions/kfgqpc.js,
// the same array app.js:213 copies into Q.p; app.js:101 pageOf(s,a) reads it). Phase C3 must pass ED_KFGQPC.p (not the
// live edition's Q.p, which differs for harmain / shamarly). An ayah's size in pages = 1 / (number of ayahs that START on
// its page), so the sizes of one page add up to 1 (no line data needed; exact enough for "half a wajh").
// `known` = ayah keys already memorised (array or {key:1}); they are skipped, never re-taught.
//
// Return convention of the state-changing functions: { prog: <new prog>, events: [strings], ...extras }.
// Events: pass fail closed halved needRead blocked objection objectionMax gatePass gateFail gateDone pauseEnd autopause
// complete badge:p1|p7|p30|pq|pend; v3: fastOff fastOn revOk revFail remind remindEnd excuse stepDown stepUp calib suggestSmaller adopted; C22: bgUp (the beginner ward grew by 1/4 page); C24: sard sardWrap weakIn weakOut.
// C22 flags: nn = placement only (no new ward, cur stays set, dayPlan kind "revDay"), two = «الاثنان» (ward 1/4 until no unit waits), bg = beginner default (may grow), dj = declared juz'.
// Data version v3 (migrate): scope/adoption, daily-time plan, review debt rules, "remind me", excuse day, calibration, weekly report.
// v3 day rules apply only when dayPlan gets info.debt (the scope debt); with info.overdue alone the old v2 behaviour is unchanged.
(function () {
  "use strict";
  var EPS = 1e-9;

  // ---- dates -------------------------------------------------------------------------------------------------
  function toDay(x) {
    if (typeof x === "number") return Math.floor(x);
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x);
    return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5);
  }
  function fromDay(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
  function dow(n) { return (((n + 4) % 7) + 7) % 7; }          // 1970-01-01 was a Thursday (4)
  function has(arr, v) { return arr.indexOf(v) >= 0; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function q4(x) { return Math.round(x * 4) / 4; }
  function halve(w) { return Math.max(0.25, q4(w / 2)); }
  // n-th scheduled day (1-based) on or after `start`; days = weekdays array
  function schedDay(days, start, n) {
    for (var d = start, c = 0; d < start + 4000; d++) if (has(days, dow(d)) && ++c === n) return d;
    return start;
  }

  // scheduled weekdays among the `len` days starting at day number `start`
  function countSched(days, start, len) {
    var n = 0;
    for (var d = start; d < start + len; d++) if (has(days, dow(d))) n++;
    return n;
  }
  function cmpKey(a, b) { var x = parseKey(a), y = parseKey(b); return x[0] !== y[0] ? x[0] - y[0] : x[1] - y[1]; }

  // ---- ayahs and pages ---------------------------------------------------------------------------------------
  function parseKey(k) { var p = k.split(":"); return [+p[0], +p[1]]; }
  function knownSet(known) {
    if (!known) return {};
    if (!Array.isArray(known)) return known;
    var o = {}; for (var i = 0; i < known.length; i++) o[known[i]] = 1;
    return o;
  }
  var wCache = { pg: null, cnt: null };
  function startCounts(pg) {
    if (wCache.pg === pg) return wCache.cnt;
    var cnt = {};
    for (var s = 0; s < pg.length; s++) for (var a = 0; a < pg[s].length; a++) cnt[pg[s][a]] = (cnt[pg[s][a]] || 0) + 1;
    wCache = { pg: pg, cnt: cnt };
    return cnt;
  }
  // ordered ayahs from..to (keys) that are not memorised: [{k, w (pages), page}]
  function ayahList(pg, from, to, known) {
    var f = parseKey(from), t = parseKey(to), cnt = startCounts(pg), ks = knownSet(known), out = [];
    for (var s = f[0]; s <= t[0] && s <= pg.length; s++) {
      var a0 = s === f[0] ? f[1] : 1, a1 = s === t[0] ? t[1] : pg[s - 1].length;
      for (var a = a0; a <= a1; a++) {
        var k = s + ":" + a;
        if (!ks[k]) out.push({ k: k, w: 1 / cnt[pg[s - 1][a - 1]], page: pg[s - 1][a - 1] });
      }
    }
    return out;
  }
  // how many ayahs of list[i..] make one portion of ~ward pages; closest to ward, never above 2 pages (unless one ayah)
  function cutAt(list, i, ward) {
    var acc = 0, prev = 0, k = i;
    while (k < list.length) {
      prev = acc; acc += list[k].w; k++;
      if (acc >= ward - EPS) break;
    }
    if (k - i > 1 && acc >= ward - EPS && (ward - prev) <= (acc - ward) + EPS) { k--; acc = prev; }   // the shorter one is closer
    while (k - i > 1 && acc > 2 + EPS) { acc -= list[k - 1].w; k--; }
    return { n: k - i, pages: acc };
  }
  function countMajalis(list, ward) {
    var i = 0, n = 0;
    while (i < list.length) { i += cutAt(list, i, ward).n; n++; }
    return n;
  }
  function sumPages(list) { var s = 0; for (var i = 0; i < list.length; i++) s += list[i].w; return s; }

  // ---- calc: the 5-question set-up numbers -----------------------------------------------------------------
  // range {from:"78:1", to:"114:6"}; mode "ward" (val = 0.25..2 pages/majlis) | "weeks" (val = weeks) | "days" (val = days); days = weekdays array;
  // opts {known, start (a date: adds `end`)}. memorised ayahs are skipped (reported in memoPages).
  function calc(range, pg, mode, val, days, opts) {
    opts = opts || {};
    var all = ayahList(pg, range.from, range.to, null), list = ayahList(pg, range.from, range.to, opts.known);
    var P = sumPages(list), d = days.length, ward, out = null;
    var r = { pages: P, totalPages: sumPages(all), memoPages: sumPages(all) - P, ayat: list.length, first: list.length ? list[0].k : null };
    if (!d) return { out: "days", pages: P };
    if (mode === "ward") { ward = val; if (ward < 0.25 || ward > 2) out = ward < 0.25 ? "low" : "high"; }   // never above 2 pages
    else {
      // "days": the plan length is in calendar days, so count the real scheduled days (or the average share when no start)
      var maj = mode === "days" ? (opts.start != null ? countSched(days, toDay(opts.start), val) : Math.round(val * d / 7)) : val * d;
      r.rawWard = P / Math.max(1, maj);
      ward = q4(r.rawWard);
      if (ward < 0.25) out = "low"; else if (ward > 2) out = "high";   // plan can't be built; the sheikh warns, user edits
    }
    if (out) { r.out = out; r.ward = ward; return r; }
    r.ward = ward;
    r.majalis = countMajalis(list, ward);      // real count with ayah-boundary cuts, not P / ward
    r.weeks = r.majalis / d;
    if (opts.start != null && r.majalis) r.end = fromDay(schedDay(days, toDay(opts.start), r.majalis));
    return r;
  }

  // ---- v3 data ----------------------------------------------------------------------------------------------
  // v1/v2/v3 in, v3 out; idempotent; only adds what is missing ("nMaj" is the sessions-held counter, there is no field n)
  function migrate(prog) {
    var p = clone(prog), def = { fast: 0, revFail: 0, min: null, cal: null, exc: null, rem2: null, stp: 0, ovN: 0, stN: 0, on: "m", sum: "", nn: 0, two: 0, bg: 0, bgAt: 0, dj: [], sd: null, sdAmt: SARD_AMT, sdw: null, sdCyc: 0, wk: [], diag: null, pt: null, ptAt: null };
    for (var k in def) if (p[k] === undefined) p[k] = def[k];
    if (p.adopt === undefined) p.adopt = [];
    if (p.len === undefined) p.len = p.weeks ? p.weeks * 7 : null;
    if (p.week === undefined && p.start) p.week = fromDay(toDay(p.start) + 7);
    p.v = 3;
    return p;
  }
  // the daily-time choices: 10 15 20 30 45 60, or a custom 15..180 in steps of 15
  function minOk(m) { return typeof m === "number" && (has([10, 15, 20, 30, 45, 60], m) || (m >= 15 && m <= 180 && m % 15 === 0)); }
  // what `min` minutes a day buy: ~40% for new (nw secs per 1/4 page), the rest for review (rv secs per page).
  // alt: under 1/4 page of new fits -> new and review alternate (revDay on odd majalis). cal = measured {nw, rv} or null.
  function timePlan(min, cal) {
    var secs = min * 60, nw = (cal && cal.nw) || 480, rv = (cal && cal.rv) || 300;
    var quarters = Math.floor(0.4 * secs / nw + EPS), alt = quarters < 1;
    var ward = Math.min(2, Math.max(0.25, quarters * 0.25));
    var rev = Math.max(0.25, q4((alt ? secs : secs - ward * 4 * nw) / rv));
    return { ward: ward, rev: rev, alt: alt, mins: min };
  }

  // a fresh prog from the answers: cfg {from,to,days,ward|weeks|len,min,rev,pass,rem,known,prior}
  // old = the previous (ended) prog: an owed gate carries over when the new plan starts within 7 days of its end.
  function create(cfg, pg, today, old) {
    var t = toDay(today), days = cfg.days.slice().sort(function (a, b) { return a - b; }), tp = null;
    if (cfg.min != null) { if (!minOk(cfg.min)) return { err: "min" }; tp = timePlan(cfg.min, null); }
    var start = schedDay(days, t, 1), mode = "ward", val = tp ? tp.ward : (cfg.ward || 0.5);
    if (cfg.len) { mode = "days"; val = cfg.len; } else if (cfg.weeks) { mode = "weeks"; val = cfg.weeks; }
    else if (!tp) val = cfg.ward || 0.5;
    // C22: «أثبّت» (nn: no new ward, the range is only the scope) and «الاثنان» (two: ward fixed at 1/4 page until the placement test ends)
    if (cfg.nn || cfg.two) { mode = "ward"; val = 0.25; }
    var c = calc({ from: cfg.from, to: cfg.to }, pg, mode, val, days, { known: cfg.nn ? null : cfg.known, start: fromDay(start) });
    if (c.out) return { err: c.out };
    var p = {
      v: 3, st: "on", from: cfg.from, to: cfg.to, days: days, ward: c.ward, weeks: cfg.weeks || null,
      len: cfg.len || (cfg.weeks ? cfg.weeks * 7 : null), min: tp ? cfg.min : null,
      rev: tp ? tp.rev : (cfg.rev || 0.25), pass: cfg.pass || 85, passLow: null, rem: cfg.rem || null,
      start: fromDay(start), cur: c.first, w: null, day: { d: null, gate: 0, s: [0, 0, 0, 0] },
      att: fromDay(start - 1), halfLeft: 0, gateOwed: false, gateCarry: 0, pause: null, pend: null, mutDue: [], fix: 0,
      streak: 0, nMaj: 0, nPass: 0, q95: 0, failDays: 0, badges: {}, hist: [], adopt: [],
      nn: cfg.nn ? 1 : 0, two: cfg.two ? 1 : 0, bg: cfg.bg && !cfg.nn && !cfg.two ? 1 : 0, bgAt: 0, dj: (cfg.dj || []).slice()
    };
    adoptInto(p, cfg.prior || []);   // already memorised inside the range: adopted, never debt
    if (old && old.endD && t - toDay(old.endD) <= 7 && old.gateOwed) {
      p.gateOwed = true; p.gateCarry = 1;
      p.gh = (old.hist || []).filter(function (r) { return r.a && r.p >= old.pass; }).slice(-30)
        .map(function (r) { return { d: r.d, a: r.a, b: r.b, p: r.p }; });
    }
    return migrate(p);
  }

  // ---- scope + adoption (units are opaque ids; the app gives their ayah ranges) ----------------------------------------
  function adoptEntry(p, u) { for (var i = 0; i < (p.adopt || []).length; i++) if (p.adopt[i].u === u) return p.adopt[i]; return null; }
  function adoptInto(p, units) {   // mutates p (a clone owned by the caller); keeps order, no duplicates
    if (!p.adopt) p.adopt = [];
    for (var i = 0; i < units.length; i++) if (!adoptEntry(p, units[i])) p.adopt.push({ u: units[i], st: "wait" });
  }
  // x {u, a, b} is in the plan scope: overlaps [from, to] and is not waiting for adoption, or was adopted ("in")
  function inScope(prog, x) {
    var e = adoptEntry(prog, x.u);
    if (prog.nn) return !!(e && e.st === "in");   // C22b: a placement-only plan is the declared juz' only (their units enter p.adopt), never the span between them
    if (e && e.st === "in") return true;
    if (e && e.st === "wait") return false;
    return cmpKey(x.a, prog.to) <= 0 && cmpKey(x.b, prog.from) >= 0;
  }
  // due = [{u, a, b, over (days overdue)}]: units overdue >= 3 days that are in scope
  function scopeDebt(prog, due) {
    var n = 0;
    for (var i = 0; i < due.length; i++) if (due[i].over >= 3 && inScope(prog, due[i])) n++;
    return n;
  }
  function adopt(prog, units) { var n = clone(prog); adoptInto(n, units); return { prog: n, events: [] }; }
  function unadopt(prog, units) {
    if (prog.gateOwed) return { err: "gate", prog: prog, events: [] };
    var n = clone(prog);
    n.adopt = (n.adopt || []).filter(function (e) { return !has(units, e.u); });
    return { prog: n, events: [] };
  }
  // C29: no per-majlis placement any more: the one-time diagnostic (diagPlan/diagResult) is the placement, so nothing is "re-learned today"
  function adoptToday(prog) { return []; }
  // C22: units still waiting for their placement test; a "no new" plan (nn) is finished with the placement when none waits
  function waiting(prog) { var n = 0, a = prog.adopt || []; for (var i = 0; i < a.length; i++) if (a[i].st === "wait") n++; return n; }
  function placementDone(prog) { return !!prog.nn && waiting(prog) === 0; }
  // «الاثنان»: while any unit waits for its test the new ward stays at 1/4 page (no raise from calibration, breathing or the plan edit)
  function wardLocked(prog) { return !!prog.two && waiting(prog) > 0; }
  // C29: the diagnostic ended: every unit still waiting is adopted ("in"); waiting -> 0 (wardLocked false, placementDone true). Pure, idempotent.
  function adoptAll(prog) {
    var n = clone(prog), a = n.adopt || [], i, k = 0;
    for (i = 0; i < a.length; i++) if (a[i].st === "wait") { a[i].st = "in"; k++; }
    return { prog: n, events: k ? ["adopted"] : [] };
  }
  // whatever the score: the ledger (hzRecord) schedules it; below 80 it is due tomorrow
  function adoptResult(prog, u) {
    var n = clone(prog), e = adoptEntry(n, u);
    if (e) e.st = "in"; else n.adopt.push({ u: u, st: "in" });
    return { prog: n, events: ["adopted"] };
  }

  // ---- today's portion ------------------------------------------------------------------------------------
  // size in pages for the next new portion: the plan ward, or half of it (min 1/4) while the 2-majlis penalty runs
  // v3: the "new breathes" step (stp) lowers it by 1/4 page per level, never below 1/4 (new never becomes zero)
  function effWard(prog) {
    var w = Math.max(0.25, q4(prog.ward - 0.25 * (prog.stp || 0)));
    return prog.halfLeft > 0 ? halve(w) : w;
  }
  // highest breathing level: ward down to 1/4, then one more level = 1/4 page every other majlis (revDay)
  function stpMax(prog) { return Math.round((prog.ward - 0.25) / 0.25) + 1; }
  // review pages for today; doubled by the fast catch-up (needs debt >= 6 today), never above 10
  function revBudget(prog) {
    var base = prog.min ? timePlan(prog.min, prog.cal).rev : (prog.rev || 0.25), debt = prog.day && prog.day.debt;
    return prog.fast && debt >= 6 && prog.nMaj >= 1 ? Math.min(10, base * 2) : base;
  }
  // rough length of a majlis in minutes (new quarters x nw + review pages x rv, measured values or defaults)
  // nn (C22b): no new ward; the review is prog.rev * 20 pages (a daily-time plan: its own budget) plus the pages of today's placement units (extra)
  function estMinutes(prog, extra) {
    var nw = (prog.cal && prog.cal.nw) || 480, rv = (prog.cal && prog.cal.rv) || 300;
    if (prog.nn) return Math.round(((prog.min ? revBudget(prog) : (prog.rev || 0.25) * 20) + (extra || 0)) * rv / 60);
    return Math.round((effWard(prog) * 4 * nw + revBudget(prog) * rv) / 60);
  }
  // {a, b, next (key after b or null), pages, n, half, ward} cut from prog.cur; null when the range is finished
  function nextWard(prog, pg, known, fromKey) {
    var cur = fromKey || prog.cur;
    if (!cur || prog.nn) return null;     // a placement-only plan (nn) never offers a ward; cur stays set (cur null = plan complete)
    var list = ayahList(pg, cur, prog.to, known);
    if (!list.length) return null;
    var ward = effWard(prog), c = cutAt(list, 0, ward);
    return { a: list[0].k, b: list[c.n - 1].k, next: c.n < list.length ? list[c.n].k : null, pages: c.pages, n: c.n, half: prog.halfLeft > 0, ward: ward };
  }
  // fix today's portion in prog.w (idempotent for the same day). fails carries over if the same portion closed unpassed before.
  function openWard(prog, today, pg, known) {
    var p = clone(prog), t = fromDay(toDay(today));
    if (p.w && p.w.d === t) return p;
    var nw = nextWard(p, pg, known);
    if (!nw) { p.w = null; return p; }
    var fails = (p.w && p.w.a === nw.a && p.w.closed && !p.w.ok) ? p.w.fails : 0;
    p.w = { a: nw.a, b: nw.b, next: nw.next, d: t, pages: nw.pages, tries: 0, fails: fails, fk: 0, passFk: 0, half: nw.half ? 1 : 0, ok: 0, closed: 0, needRead: 0, last: null, passP: null, passTry: 0, undo: null };
    p.fix = 0;
    return p;
  }
  // completion date of the plan if `over` ({ward, days}) were applied from the next majlis
  function endDate(prog, today, pg, known, over) {
    over = over || {};
    if (prog.nn) return null;     // no new ward: no completion date
    var t = toDay(today), w = prog.w, days = over.days || prog.days, ward = over.ward || prog.ward, from = prog.cur, start = t;
    if (w && w.d === fromDay(t) && (w.ok || w.closed)) start = t + 1;
    if (w && w.d === fromDay(t) && w.ok) from = w.next;
    if (over.next) start = Math.max(start, t + 1);
    if (!from) return null;
    var list = ayahList(pg, from, prog.to, known), n = countMajalis(list, ward);
    return n ? fromDay(schedDay(days, Math.max(start, toDay(prog.start)), n)) : null;
  }

  // ---- the day --------------------------------------------------------------------------------------------
  function scheduledDays(prog, from, to) {   // scheduled days in (from, to) exclusive that are on/after start
    var n = 0, s = toDay(prog.start);
    for (var d = from + 1; d < to; d++) if (d >= s && has(prog.days, dow(d))) n++;
    return n;
  }
  function applyPending(p, t) {
    if (!p.pend || toDay(p.pend.from) >= t) return;
    var c = p.pend.c;
    if (c.ward && c.ward > p.ward && wardLocked(p)) { c = JSON.parse(JSON.stringify(c)); delete c.ward; delete c.weeksVal; delete c.lenVal; }   // C22: no raise while the placement test runs
    if (c.days) p.days = c.days.slice().sort(function (a, b) { return a - b; });
    if (c.ward) { p.ward = c.ward; p.weeks = null; p.len = null; }
    if (c.weeksVal) { p.weeks = c.weeksVal; p.ward = c.ward; p.len = c.weeksVal * 7; }
    if (c.lenVal) { p.len = c.lenVal; p.weeks = null; p.ward = c.ward; }
    if (c.min != null) p.min = c.min;
    if (c.rev != null) p.rev = c.rev;
    if (c.rem !== undefined) p.rem = c.rem;
    p.pend = null;
  }
  // the first call of a day: ends a finished pause, auto-pauses after >=7 absent days, counts missed scheduled days,
  // applies pending edits. Idempotent: a second call the same day returns the same prog.
  function openDay(prog, today) {
    var p = clone(prog), t = toDay(today), ds = fromDay(t), ev = [];
    if (p.day && p.day.d === ds) return { prog: p, events: ev };
    applyPending(p, t);
    if (p.st === "pause" && p.pause && p.pause.reason !== "auto" && t >= toDay(p.pause.to)) {
      if (p.pause.len > 3) p.gateOwed = true;
      p.st = "on"; p.pause = null; p.att = ds; ev.push("pauseEnd");
    }
    var miss1 = 0, sk = 0;
    if (p.st === "on" && t >= toDay(p.start)) {
      var att = toDay(p.att), m = scheduledDays(p, att, t);
      // absent a week AND a scheduled day was missed (a once-a-week plan is "absent" 7 days between majalis by design)
      if (t - att >= 7 && m >= 1) {    // stop (the app stops reminders); return starts with the gate
        p.st = "pause"; p.pause = { from: fromDay(att + 1), to: null, gate: 1, reason: "auto", len: t - att - 1 };
        p.streak = 0; ev.push("autopause");
      } else {
        if (m >= 1) { sk = p.streak; miss1 = m === 1 && !p.gateOwed ? 1 : 0; p.streak = 0; if (!p.nn) { p.gateOwed = true; ev.push("gateOwed"); } }   // nn: no new ward, so no gate to owe
        if (m >= 2) p.halfLeft = 2;
      }
    }
    p.day = { d: ds, gate: 0, s: [0, 0, 0, 0], done: 0 };
    if (miss1) { p.day.miss1 = 1; p.day.sk = sk; }   // exactly one missed day and no gate owed before it: an excuse may restore the streak (it must never cancel an older gate)
    return { prog: p, events: ev };
  }
  // info {overdue: units overdue >=3 days (v2), debt: in-scope units overdue >=3 days (v3), mutPairs: memorised mutashabih pairs}.
  // Returns the decision for today plus the opened prog to save: {kind, stations, halfPortion, gateNeeded, prog, events}
  // v3 kinds (only when info.debt != null): lockNew, revDay, inst.
  function dayPlan(prog, today, info) {
    info = info || {};
    var t = toDay(today), o = openDay(prog, t), p = o.prog, mut = info.mutPairs == null || info.mutPairs >= 3;
    var v3 = info.debt != null, debt = info.debt;
    function res(kind, stations, extra) {
      var r = { kind: kind, stations: stations, halfPortion: false, gateNeeded: false, prog: p, events: o.events };
      for (var k in extra) r[k] = extra[k];
      return r;
    }
    if (v3) {
      p.day.debt = debt;
      if (p.fast && debt < 6) { p.fast = 0; o.events.push("fastOff"); }   // the catch-up ends by itself when the debt is gone
    }
    if (p.st === "end" || !p.cur) return res("done", [], {});
    if (p.st === "pause") return res(p.pause && p.pause.reason === "auto" ? "autopause" : "pause", [], {});
    if (t < toDay(p.start) || !has(p.days, dow(t))) return res("off", [], { optionalReview: true });   // nothing is counted
    // C22: a placement-only plan (nn) has no ward: every scheduled day is a review day (placement test + review + mutashabihat); never a gate or an instalment
    // C27b: the periodic test (info.pt = ptDue's answer, given by the app) is the first station of the day, like the gate; new memorisation waits for it
    function ptDay(tl, withNew) {
      if (!info.pt || p.day.pt === "pass" || p.day.gate) return null;   // a gate that was owed today wins: the test waits for the next majlis
      if (p.day.pt === "fail") return res("ptFail", ["pt"].concat(tl), { ptNeeded: true });
      if (info.pt.wait) return res("ptWait", tl, {});   // C28: failed places not yet mastered: review + those places, no test, no new
      return res("ptest", ["pt"].concat(withNew ? ["tq", "rec"] : [], tl), { ptNeeded: true });
    }
    if (p.nn) return ptDay(mut ? ["rev", "mut"] : ["rev"], false) || res("revDay", mut ? ["rev", "mut"] : ["rev"], {});
    // v3: the very first majlis has no gate (nothing to test) unless one was carried over from the previous plan
    var tail = mut ? ["rev", "mut"] : ["rev"], locked = v3 && (p.revFail || 0) >= 2;
    var needGate = p.gateOwed && (p.nPass > 0 || (v3 && p.gateCarry)) && p.day.gate !== "pass";
    if (p.day.gate === "fail") return res("reviewOnly", ["gate"].concat(tail), { gateNeeded: true });   // gate repeats tomorrow
    if (needGate) return res("gate", locked ? ["gate"].concat(tail) : ["gate", "tq", "rec"].concat(tail), { gateNeeded: true, halfPortion: p.halfLeft > 0 });
    var pd = ptDay(tail, !locked);   // a gate day wins: the test waits for the next majlis
    if (pd) return pd;
    if (!v3) return info.overdue >= 6 ? res("noNew", tail, {}) : res("normal", ["tq", "rec"].concat(tail), { halfPortion: p.halfLeft > 0 });
    if (locked) return res("lockNew", tail, {});   // new stays locked until one whole review passes
    var alt = (p.min && timePlan(p.min, p.cal).alt) || (p.stp || 0) >= stpMax(p);
    if (alt && (p.nMaj || 0) % 2 === 1) return res("revDay", tail, {});
    if (debt >= 6) return res("inst", ["rev", "tq", "rec"].concat(mut ? ["mut"] : []), { instWard: 0.25 });
    return res("normal", ["tq", "rec"].concat(tail), { halfPortion: p.halfLeft > 0 });
  }
  // inst day: the new quarter page opens only after today's whole review passed
  function instOpen(prog) { return !!(prog.day && prog.day.revOk === 1); }
  // all review pieces of today >= 80? A failed review keeps new locked (revFail >= 2) until a whole one passes.
  function reviewResult(prog, today, allPass) {
    var n = openDay(prog, today).prog;
    n.day.revOk = allPass ? 1 : 0;
    n.revFail = allPass ? 0 : (n.revFail || 0) + 1;
    return { prog: n, events: [allPass ? "revOk" : "revFail"] };
  }
  // the fast catch-up (double review) needs a debt of 6+ and at least one majlis held
  function setFast(prog, on, debt) {
    if (on && !(debt >= 6 && prog.nMaj >= 1)) return { err: "fast", prog: prog, events: [] };
    var n = clone(prog); n.fast = on ? 1 : 0;
    return { prog: n, events: [on ? "fastOn" : "fastOff"] };
  }

  // ---- recitation of the wird (station 3) ----------------------------------------------------------------
  // p = percent. Max 3 attempts a day, a "read" step between attempts (readDone), objections via objection().
  function reciteResult(prog, today, p) {
    var n = clone(prog), w = n.w, ev = [];
    if (!w || w.d !== fromDay(toDay(today)) || w.ok || w.closed) return { prog: n, events: ["blocked"] };
    if (w.needRead) return { prog: n, events: ["needRead"] };
    w.tries++; w.last = p;
    if (p >= n.pass) { markPass(w, p, w.tries); ev.push("pass"); }
    else { ev.push("fail"); failTry(n, w, ev); }
    return { prog: n, events: ev, left: Math.max(0, 3 - w.tries) };
  }
  // the one place a wird is marked passed (recitation, objection, and the talqin's «سمّع» since C19)
  function markPass(w, p, tryNo) { w.ok = 1; w.passP = p; w.passTry = tryNo; w.passFk = w.fk || 0; w.needRead = 0; }
  // C19 (Q7): the talqin's «سمّع» reached the mastery level: the recitation station closes the same way. A try is never counted (below the level nothing
  // happens at all, so the talqin can be repeated freely); passTry is the next attempt number only for the sheikh's praise line.
  function talqinPass(prog, today, p) {
    var n = clone(prog), w = n.w;
    if (!w || w.d !== fromDay(toDay(today)) || w.ok || w.closed) return { prog: n, events: ["blocked"] };
    if (p < n.pass) return { prog: n, events: ["below"] };
    markPass(w, p, w.tries + 1);
    return { prog: n, events: ["pass"] };
  }
  // a failed attempt: read step, or the day closes after 3 tries (shared by reciteResult and remind)
  function failTry(n, w, ev) {
    if (w.tries >= 3) {
      w.closed = 1; w.fails++; ev.push("closed");
      if (w.fails >= 2) {     // same portion failed on two consecutive days: halve the ward for good
        w.undo = n.ward; n.ward = halve(n.ward); n.weeks = null; w.fails = 0; ev.push("halved");
      }
    } else w.needRead = 1;
  }
  // «ذكِّرني»: each press = one wrong word (the app handles the word). The 3rd press ends the attempt as a failed try.
  var REMIND_MAX = 3;
  function remind(prog, today) {
    var n = clone(prog), w = n.w, ev = [];
    if (!w || w.d !== fromDay(toDay(today)) || w.ok || w.closed) return { prog: n, events: ["blocked"] };
    if (w.needRead) return { prog: n, events: ["needRead"] };
    w.fk = (w.fk || 0) + 1;
    if (w.fk < REMIND_MAX) return { prog: n, events: ["remind"], left: REMIND_MAX - w.fk };
    w.tries++; w.last = 0; ev.push("remindEnd", "fail"); failTry(n, w, ev);   // last = 0: nothing to object to
    return { prog: n, events: ev, left: Math.max(0, 3 - w.tries) };
  }
  // the read-by-sight step ends: the next attempt starts, so its objection count (max 2 an attempt) starts again (openWard resets it for the first)
  function readDone(prog) { var n = clone(prog); if (n.w) { n.w.needRead = 0; n.w.fk = 0; } n.fix = 0; return n; }
  // «قرأت بشكل صحيح» on a piece that is not the attempt's last: nothing is scored yet, only the count (shared with objection()).
  function pieceObjection(prog) {
    var n = clone(prog);
    if (n.fix >= 2) return { prog: n, events: ["objectionMax"] };
    n.fix++;
    return { prog: n, events: ["objection"], fixLeft: 2 - n.fix };
  }
  // "I recited it correctly": the caller recomputes the percent after correcting one word (newP). Max 2 per attempt.
  function objection(prog, today, newP) {
    var n = clone(prog), w = n.w, ev = [];
    if (!w || w.ok || !w.last || w.d !== fromDay(toDay(today))) return { prog: n, events: ["blocked"] };
    if (n.fix >= 2) return { prog: n, events: ["objectionMax"] };
    n.fix++; ev.push("objection"); w.last = newP;
    if (newP >= n.pass) {
      if (w.closed) {    // the failure never happened: undo close, fail count and halving
        w.closed = 0; w.fails = Math.max(0, w.fails - 1);
        if (w.undo) { n.ward = w.undo; w.undo = null; }
      }
      markPass(w, newP, w.tries); ev.push("pass");
    }
    return { prog: n, events: ev, fixLeft: 2 - n.fix };
  }

  // ---- gate ------------------------------------------------------------------------------------------------
  // p = percent of the 3-passage random test. One gate a day; pass opens today's wird, fail = review only and again tomorrow.
  function gateResult(prog, today, p) {
    var n = openDay(prog, today).prog;
    if (n.day.gate) return { prog: n, events: ["gateDone"] };
    if (p >= n.pass) { n.day.gate = "pass"; n.gateOwed = false; n.gateCarry = 0; return { prog: n, events: ["gatePass"] }; }
    n.day.gate = "fail";    // gateOwed stays; the half-portion penalty is kept, not doubled
    return { prog: n, events: ["gateFail"] };
  }

  // ---- end of the majlis ------------------------------------------------------------------------------------
  // summary {mutSlips: [ayah keys to review tomorrow], mut: {ok, n} (the mutashabihat station's score, kept in the hist row as m)}. Scheduled day: counts streak/majlis, advances cur after a pass,
  // writes the hist row (cap 400) and returns newly earned badges. Unscheduled day: only marks attendance.
  function endMajlis(prog, today, summary, pg, known) {
    summary = summary || {};
    var n = openDay(prog, today).prog, t = toDay(today), ds = fromDay(t), ev = [], w = n.w && n.w.d === ds ? n.w : null;
    if (n.day.done) return { prog: n, events: ["dayDone"], badges: [] };   // reopening the screen must not count the day twice
    n.att = ds; n.day.done = 1;
    n.mutDue = summary.mutSlips ? summary.mutSlips.slice() : n.mutDue;
    if (!has(n.days, dow(t)) || t < toDay(n.start)) return { prog: n, events: ev, badges: [] };
    var got = [];
    function add(id) { if (!n.badges[id]) { n.badges[id] = ds; got.push(id); ev.push("badge:" + id); } }
    if (w && w.ok) {
      n.nPass++; n.failDays = 0;
      if (w.passTry === 1 && w.passP >= 95 && !w.passFk) n.q95++;   // a reminded attempt never counts toward pq
      n.cur = w.next;
      if (n.nPass === 1) add("p1");
      if (!n.cur) { add("pend"); n.st = "end"; n.endReason = "complete"; n.endD = ds; ev.push("complete"); }
    }
    if (w && n.halfLeft > 0) n.halfLeft--;       // consumed only when a new portion was offered today
    n.streak++; n.nMaj++;
    if (n.streak >= 7) add("p7");
    if (n.nMaj >= 30) add("p30");
    if (n.q95 >= 10) add("pq");
    if (n.day.debt != null && !n.nn) breathe(n, summary, ev);
    var row = { d: ds, a: w ? w.a : null, b: w ? w.b : null, p: w ? (w.ok ? w.passP : w.last) : null, t: w ? w.tries : 0, gate: n.day.gate || 0 };
    if (summary.mut) row.m = [summary.mut.ok, summary.mut.n];
    if (w && (w.passFk || w.fk) > 0) row.fk = w.passFk || w.fk;
    if (n.day.debt != null) row.dt = n.day.debt;
    if (summary.ts) row.ts = summary.ts;
    n.hist.push(row);
    while (n.hist.length > 400) n.hist.shift();
    calibrate(n, ev);
    beginnerRaise(n, ev);
    return { prog: n, events: ev, badges: got };
  }
  // v3 "new breathes": 3 majalis in a row with the due review over budget, or a failed review, lowers new by 1/4 page
  // (stp, capped at stpMax); 5 stable majalis raise it back one level.
  function breathe(n, summary, ev) {
    n.ovN = summary.revOver ? (n.ovN || 0) + 1 : 0;
    if (n.ovN >= 3 || n.day.revOk === 0) {
      if ((n.stp || 0) < stpMax(n)) { n.stp = (n.stp || 0) + 1; ev.push("stepDown"); }
      n.ovN = 0; n.stN = 0;
    } else {
      n.stN = (n.stN || 0) + 1;
      if (n.stN >= 5 && n.stp > 0 && !wardLocked(n)) { n.stp--; n.stN = 0; ev.push("stepUp"); }
    }
  }
  // measured speed -> the daily-time plan follows the user: after 5 timed majalis cal = {nw: secs per new quarter, rv: secs per review page}.
  // Two slow majalis in a row (average over 1.5x the chosen time) only suggest a smaller plan.
  function calibrate(n, ev) {
    var rows = n.hist.filter(function (r) { return r.ts; });
    if (rows.length < 5) return;
    var sn = 0, qn = 0, sr = 0, pr = 0;
    rows.forEach(function (r) {
      if (r.ts.nwQ > 0) { sn += r.ts.nw; qn += r.ts.nwQ; }
      if (r.ts.rvP > 0) { sr += r.ts.rv; pr += r.ts.rvP; }
    });
    n.cal = {};
    if (qn) n.cal.nw = Math.round(sn / qn);
    if (pr) n.cal.rv = Math.round(sr / pr);
    if (!n.min) return;
    var tp = timePlan(n.min, n.cal), ward = q4(tp.ward);
    if (ward !== n.ward && !n.nn && !(ward > n.ward && wardLocked(n))) { n.ward = ward; n.weeks = null; n.len = null; ev.push("calib"); }
    n.rev = tp.rev;
    var last = n.hist.slice(-2);
    if (last.length === 2 && last[0].ts && last[1].ts) {
      var tot = 0; last.forEach(function (r) { tot += r.ts.nw + r.ts.rv; });
      if (tot / 2 > 1.5 * n.min * 60) ev.push("suggestSmaller");
    }
  }
  // C22 (Q3): a beginner who got the default 1/4 page (bg, ward-based, no ledger) may grow: after 5 majalis since the last raise (and >= 5 rows),
  // if the portion passed at the first attempt (>= 95, no reminders) in >= 4 of the last 5, the ward rises by 1/4 page, up to 1/2 page.
  function beginnerRaise(n, ev) {
    if (!n.bg || n.nn || n.min || wardLocked(n) || (n.stp || 0) > 0 || n.ward >= 0.5 - EPS) return;
    if (n.hist.length < 5 || (n.nMaj || 0) - (n.bgAt || 0) < 5) return;
    var good = 0, last = n.hist.slice(-5);
    last.forEach(function (r) { if (r.a && r.p >= 95 && r.t <= 1 && !r.fk) good++; });
    if (good < 4) return;
    n.ward = q4(n.ward + 0.25); n.weeks = null; n.len = null; n.bgAt = n.nMaj; ev.push("bgUp");
  }
  // one excused miss: exactly one scheduled day missed, no gate taken today, and the last excuse >= 7 days ago.
  // Restores the streak (frozen, not counted up) and clears the owed gate.
  function excuse(prog, today) {
    var n = openDay(prog, today).prog, t = toDay(today);
    if (!n.day.miss1 || n.day.gate) return { err: "excuse", prog: prog, events: [] };
    if (n.exc && t - toDay(n.exc) < 7) return { err: "excuse", left: 7 - (t - toDay(n.exc)), prog: prog, events: [] };
    n.gateOwed = false; n.streak = n.day.sk || 0; n.exc = fromDay(t);
    return { prog: n, events: ["excuse"] };
  }
  // weekly report: due once prog.week has come; weekDone moves it forward by whole weeks until it is after today
  function weekDue(prog, today) { return !!prog.week && toDay(today) >= toDay(prog.week); }
  function weekDone(prog, today) {
    var n = clone(prog), t = toDay(today), w = toDay(n.week || n.start);
    while (w <= t) w += 7;
    n.week = fromDay(w);
    return { prog: n, events: [] };
  }
  // optional review on a non-scheduled day: counts as attendance only (nothing is counted against the user)
  function touch(prog, today) { var n = clone(prog); n.att = fromDay(toDay(today)); return n; }

  // ---- pause / edit / mastery / amount / end (2.6) -----------------------------------------------------------
  function pause(prog, today, days) {
    if (!has([3, 7, 14, 30], days)) return { err: "days", prog: prog, events: [] };
    var n = clone(prog), t = toDay(today);
    n.st = "pause"; n.pause = { from: fromDay(t), to: fromDay(t + days), gate: days > 3 ? 1 : 0, reason: "manual", len: days };
    return { prog: n, events: [] };      // gateOwed is kept as is; streak is frozen (nothing counts while paused)
  }
  // end a pause early (or resume after an automatic one). After more than 3 days away the return starts with the gate.
  function endPause(prog, today) {
    var n = clone(prog), t = toDay(today);
    if (n.st !== "pause" || !n.pause) return { prog: n, events: [] };
    if (t - toDay(n.pause.from) > 3) n.gateOwed = true;
    n.st = "on"; n.pause = null; n.att = fromDay(t);
    return { prog: n, events: ["pauseEnd"] };
  }
  // changes {days, ward | weeks | len (days), min, rev, rem}; applied from the next majlis. Returns the new completion date (null = none).
  function edit(prog, today, changes, pg, known) {
    var n = clone(prog), c = {}, over = {}, k;
    for (k in changes) c[k] = changes[k];
    var cur = n.w && n.w.d === fromDay(toDay(today)) && n.w.ok ? n.w.next : n.cur;
    if (c.weeks) {
      var list = cur ? ayahList(pg, cur, n.to, known) : [], dd = (c.days || n.days).length;
      var ward = q4(sumPages(list) / (c.weeks * dd));
      if (ward < 0.25 || ward > 2) return { err: ward < 0.25 ? "low" : "high", prog: prog, events: [] };
      c.weeksVal = c.weeks; c.ward = ward;
    }
    if (c.len) {   // plan length in days, counted from tomorrow (the edit applies from the next majlis)
      var list2 = cur ? ayahList(pg, cur, n.to, known) : [], dd2 = c.days || n.days;
      var ward2 = q4(sumPages(list2) / Math.max(1, countSched(dd2, toDay(today) + 1, c.len)));
      if (ward2 < 0.25 || ward2 > 2) return { err: ward2 < 0.25 ? "low" : "high", prog: prog, events: [] };
      c.lenVal = c.len; c.ward = ward2;
    }
    if (c.min != null) {
      if (!minOk(c.min)) return { err: "min", prog: prog, events: [] };
      var tp = timePlan(c.min, n.cal);
      if (!c.weeks && !c.len && !c.ward) c.ward = tp.ward;
      if (c.rev == null) c.rev = tp.rev;
    }
    if (c.ward && c.ward > n.ward && wardLocked(n)) return { err: "lock", prog: prog, events: [] };   // C22: «الاثنان» keeps 1/4 page until the placement test ends
    if (c.ward) over.ward = c.ward;
    if (c.days) over.days = c.days;
    over.next = 1;
    n.pend = { from: fromDay(toDay(today)), c: c };
    return { prog: n, events: [], end: endDate(n, today, pg, known, over) };
  }
  // raise any time; lower once per 7 days, never below 80; values 80/85/90/95
  function setPass(prog, today, v) {
    if (!has([80, 85, 90, 95], v)) return { err: "value", prog: prog, events: [] };
    var n = clone(prog), t = toDay(today);
    if (v === n.pass) return { prog: n, events: [] };
    if (v > n.pass) { n.pass = v; return { prog: n, events: [] }; }
    if (n.passLow) {
      var left = 7 - (t - toDay(n.passLow));
      if (left > 0) return { err: "cool", left: left, prog: prog, events: [] };
    }
    n.pass = v; n.passLow = fromDay(t);
    return { prog: n, events: [] };
  }
  // widen the range to a later `to`; it can also reopen a finished plan (cur = first unmemorised ayah after the old end)
  function widen(prog, today, newTo, pg, known) {
    var n = clone(prog), a = parseKey(n.to), b = parseKey(newTo);
    if (b[0] < a[0] || (b[0] === a[0] && b[1] <= a[1])) return { err: "range", prog: prog, events: [] };
    var old = n.to; n.to = newTo;
    if (!n.cur) {
      var list = ayahList(pg, old, newTo, known).filter(function (x) { return x.k !== old; });
      n.cur = list.length ? list[0].k : null;
      if (n.cur && n.st === "end") { n.st = "on"; delete n.endReason; }
    }
    return { prog: n, events: [], end: endDate(n, today, pg, known) };
  }
  // narrow needs confirm === true. Whatever was memorised outside stays in hzRecord / the map (nothing is deleted here).
  function narrow(prog, today, newTo, confirm, pg, known) {
    if (confirm !== true) return { err: "confirm", prog: prog, events: [] };
    var n = clone(prog), a = parseKey(n.from), b = parseKey(newTo);
    if (b[0] < a[0] || (b[0] === a[0] && b[1] < a[1])) return { err: "range", prog: prog, events: [] };
    n.to = newTo;
    if (n.cur && !n.nn) {
      var c = parseKey(n.cur);
      if (c[0] > b[0] || (c[0] === b[0] && c[1] > b[1])) { n.cur = null; return { prog: n, events: ["complete"], end: null }; }
    }
    return { prog: n, events: [], end: endDate(n, today, pg, known) };
  }
  // archive: st "end"; hist, badges and every hzRecord result stay
  // today (optional) is stored as endD: a new plan started within 7 days inherits an owed gate (create's `old`)
  function end(prog, today) { var n = clone(prog); n.st = "end"; n.endReason = "user"; if (today != null) n.endD = fromDay(toDay(today)); return n; }

  // ---- C24: the SARD (sequential review of everything memorised) + the weak queue --------------------------------
  // sard walks ONLY memorised ayahs in mushaf order, a daily portion of prog.sdAmt pages, then continues where it stopped;
  // after the last memorised ayah it wraps to the first (a completed cycle, sdCyc++). Pure: the app decides what "memorised" is.
  var SARD_AMT = 5, WEAK_IN = 80, WEAK_OUT = 90;
  // ordered memorised ayahs of the whole mushaf [{k, w (pages), page}]; mem = array or {key:1}
  function memList(pg, mem) {
    var cnt = startCounts(pg), ks = knownSet(mem), out = [];
    for (var s = 1; s <= pg.length; s++) for (var a = 1; a <= pg[s - 1].length; a++) {
      var k = s + ":" + a;
      if (ks[k]) out.push({ k: k, w: 1 / cnt[pg[s - 1][a - 1]], page: pg[s - 1][a - 1] });
    }
    return out;
  }
  // ayahs of list[i..] making ~pages pages: stops at the first ayah that reaches the amount; no 2-page cap (the amount is the user's), at least 1 ayah
  function cutPages(list, i, pages) {
    var acc = 0, k = i;
    while (k < list.length) { acc += list[k].w; k++; if (acc >= pages - EPS) break; }
    return { n: Math.max(1, k - i), pages: acc };
  }
  function sardOpen(prog, today, pg, mem) {
    var p = migrate(prog), t = fromDay(toDay(today));
    if (p.sdw && p.sdw.d === t) return p;
    var list = memList(pg, mem);
    if (!list.length) { p.sdw = null; return p; }
    // the pointer survives edits: a pointer no longer memorised moves to the next memorised ayah after it (none left -> first)
    var i = 0;
    if (p.sd) {
      for (i = 0; i < list.length; i++) if (cmpKey(list[i].k, p.sd) >= 0) break;
      if (i >= list.length) i = 0;
    }
    var c = cutPages(list, i, p.sdAmt || SARD_AMT), nx = i + c.n < list.length ? list[i + c.n].k : null;
    p.sdw = { d: t, a: list[i].k, b: list[i + c.n - 1].k, next: nx, pages: c.pages, n: c.n, wrap: nx ? 0 : 1 };
    return p;
  }
  function sardDone(prog, today) {
    var n = migrate(prog), w = n.sdw;
    if (!w || w.d !== fromDay(toDay(today)) || w.done) return { prog: n, events: [] };   // twice the same day counts once
    w.done = 1; n.sd = w.next;
    var ev = ["sard"];
    if (w.wrap) { n.sdCyc = (n.sdCyc || 0) + 1; ev.push("sardWrap"); }
    return { prog: n, events: ev };
  }
  function setSardAmt(prog, pages) {
    var n = migrate(prog), v = q4(+pages);
    n.sdAmt = Math.min(20, Math.max(0.25, isNaN(v) ? SARD_AMT : v));
    return n;
  }
  // weak queue: a unit enters below 80 (HZ_PASS) and leaves after >= 90 on two DIFFERENT days (g counts days, gd = last counted day,
  // so two good tries in one sitting do not clear it); 80..89 neither resets nor counts; a fail resets the streak of good days
  function weakResult(prog, u, score, today) {
    var n = migrate(prog), t = fromDay(toDay(today)), q = n.wk, e = null, ev = [], i;
    for (i = 0; i < q.length; i++) if (q[i].u === u) { e = q[i]; break; }
    if (score < WEAK_IN) {
      if (!e) { q.push({ u: u, g: 0, gd: null }); ev.push("weakIn"); } else e.g = 0;
    } else if (score >= WEAK_OUT && e && e.gd !== t) {
      e.g++; e.gd = t;
      if (e.g >= 2) { q.splice(i, 1); ev.push("weakOut"); }
    }
    return { prog: n, events: ev };
  }
  function weakList(prog, max) { var q = (prog.wk || []).slice(); return max > 0 ? q.slice(0, max) : q; }

  // ---- C26b: the diagnostic (one-time placement that MEASURES, never adopts) --------------------------------------------
  // diagPlan: a stratified sample (DIAG_PER places per declared juz', each from its own quarter of the juz') plus a few mutashabihat pairs,
  // at most DIAG_MAX questions over 1-2 majalis. About half of the places are "listen" (hear the passage, continue with the next ayah).
  // rng is injected ([0,1)), so the plan is reproducible in tests. cfg {juzAyat: {juz: [ayah keys in mushaf order]}, pairs: [keys], max, per}
  var DIAG_MAX = 40, DIAG_PER = 4, DIAG_MUT = 6, DIAG_SESSION = 20, DIAG_SHARE = 0.6;
  function shuffle(a, rng) { var r = a.slice(), i, j, t; for (i = r.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = r[i]; r[i] = r[j]; r[j] = t; } return r; }
  function diagPlan(cfg, rng) {
    var max = cfg.max || DIAG_MAX, per0 = cfg.per || DIAG_PER, ja = cfg.juzAyat || {}, js = Object.keys(ja).map(Number).filter(function (j) { return ja[j] && ja[j].length; }).sort(function (a, b) { return a - b; });
    var pairs = shuffle(cfg.pairs || [], rng), mutN = Math.min(pairs.length, DIAG_MUT, Math.floor(max * 0.15)), budget = max - mutN;
    var per = js.length ? Math.min(per0, Math.floor(budget / js.length)) : 0;
    if (js.length && per < 1) { js = shuffle(js, rng).slice(0, budget).sort(function (a, b) { return a - b; }); per = 1; }
    var cols = js.map(function (j) {   // per places of juz' j, one from each of `per` equal parts of it (a wider spread than a plain random pick)
      var L = ja[j], n = Math.min(per, L.length), out = [];
      for (var i = 0; i < n; i++) {
        var a = Math.floor(i * L.length / n), b = Math.floor((i + 1) * L.length / n), x = a + Math.floor(rng() * (b - a));
        out.push({ t: "place", j: j, k: L[x], kind: x < L.length - 1 && rng() < 0.5 ? "listen" : "recite" });
      }
      return out;
    }), items = [], r, c;
    for (r = 0; r < per; r++) for (c = 0; c < cols.length; c++) if (cols[c][r]) items.push(cols[c][r]);   // round-robin: every juz' is covered in the first session
    var muts = pairs.slice(0, mutN).map(function (k) { return { t: "mut", k: k }; }), out = [], step = muts.length ? items.length / (muts.length + 1) : 0, m = 0;
    items.forEach(function (it, i) { out.push(it); if (m < muts.length && i + 1 >= Math.round(step * (m + 1))) out.push(muts[m++]); });
    while (m < muts.length) out.push(muts[m++]);
    var sessions = []; for (var q = 0; q < out.length; q += DIAG_SESSION) sessions.push(out.slice(q, q + DIAG_SESSION));
    if (sessions.length > 1 && sessions[sessions.length - 1].length < 5) { var tail = sessions.pop(); sessions[sessions.length - 1] = sessions[sessions.length - 1].concat(tail); }
    return { items: out, sessions: sessions, per: per, mut: muts.length };
  }
  // diagResult: answers [{t:"place", j, k, u?, score 0..100, sec?, pages?} | {t:"mut", k, ok}] -> mastery per juz' (mean score; passes at >= WEAK_IN),
  // speed (seconds per page from the timed places, stored in hist.ts form so calibrate can continue from it), the daily sard amount
  // (cfg.min minutes x DIAG_SHARE / seconds per page) and the first weak list (places under WEAK_IN, not already queued). It only measures:
  // nothing is adopted and the sard pointer is untouched.
  function diagResult(prog, answers, today, cfg) {
    var n = migrate(prog), t = fromDay(toDay(today)), juz = {}, ev = ["diag"], sec = 0, pg = 0, mr = 0, mn = 0, mutWrong = [], weak = [], sum = 0, cnt = 0;
    (answers || []).forEach(function (a) {
      if (a.t === "mut") { mn++; if (a.ok) mr++; else mutWrong.push(a.k); return; }
      if (a.t !== "place") return;
      var sc = Math.min(100, Math.max(0, +a.score || 0)), e = juz[a.j] || (juz[a.j] = { n: 0, sum: 0 });
      e.n++; e.sum += sc; sum += sc; cnt++;
      if (a.sec > 0 && a.pages > 0) { sec += a.sec; pg += a.pages; }
      if (sc < WEAK_IN) weak.push(a.u || a.k);
    });
    Object.keys(juz).forEach(function (j) { var e = juz[j]; e.avg = Math.round(e.sum / e.n); e.ok = e.avg >= WEAK_IN; delete e.sum; });
    var spp = pg > 0 ? Math.round(sec / pg) : 0, min = cfg && cfg.min;
    var amt = min && (spp || 300) ? Math.min(20, Math.max(0.25, q4(min * 60 * DIAG_SHARE / (spp || 300)))) : null;
    if (amt) n.sdAmt = amt;
    if (spp) { n.cal = n.cal || {}; n.cal.rv = spp; }
    weak.forEach(function (u) { if (!n.wk.some(function (e) { return e.u === u; })) n.wk.push({ u: u, g: 0, gd: null }); });
    var res = { juz: juz, overall: cnt ? Math.round(sum / cnt) : null, mutPct: mn ? Math.round(100 * mr / mn) : null, mutWrong: mutWrong, weak: weak, spp: spp || null, sardAmt: amt, ts: spp ? { rv: Math.round(sec), rvP: +pg.toFixed(2) } : null };
    n.diag = { d: t, juz: juz, overall: res.overall, mutPct: res.mutPct, spp: res.spp, sardAmt: amt };
    return { prog: n, events: ev, res: res };
  }

  // ---- C27a: the periodic cumulative test (after each juz' of new memorisation, or each full sard cycle for a no-new-portion plan) -----
  // prog.pt = the test in progress {why:"juz"|"cyc", j|cyc, d, passed:0, tries, fail?, fd?} (null when none); prog.ptAt = the last passed test {j, cyc}.
  // Pure: the juz' table is injected by the caller; the lock on new memorisation and the alarms are the app's job (C28 / C27b).
  var PT_MAX = 20, PT_FLOOR = 60, PT_MUT = 3;
  // ptReady (C28): a failed test is repeated only when every failed place (pt.failU = unit ids) has left the weak queue (>= WEAK_OUT on two different days)
  function ptReady(prog) {
    var pt = prog.pt, wk = prog.wk || [];
    if (!pt || !pt.fd) return false;
    return !(pt.failU || []).some(function (u) { return wk.some(function (e) { return e.u === u; }); });
  }
  // ptDue: null | {why:"juz", j: juz' just completed} | {why:"cyc", cyc} (+ pending:true when a started test is not yet passed).
  // curJuz = the juz' of prog.cur (the next ayah to memorise); a finished plan (cur null) passes 31, so completed = curJuz - 1 (convention).
  // startJuz = the juz' of the plan's first portion: the baseline until a first test is passed (unknown -> never due, old memorisation is not "just completed").
  function ptDue(prog, curJuz, startJuz) {
    var pt = prog.pt, at = prog.ptAt;
    if (pt && !pt.passed) { var r = { why: pt.why, pending: true }; if (pt.why === "cyc") r.cyc = pt.cyc; else r.j = pt.j; if (pt.fd) r.wait = !ptReady(prog); return r; }
    if (prog.nn) { var c = prog.sdCyc || 0; return c > ((at && at.cyc) || 0) ? { why: "cyc", cyc: c } : null; }
    var base = at && at.j != null ? at.j : (startJuz == null ? null : startJuz - 1);   // ptAt.j = last juz' tested; first portion in juz' S means S-1 is the baseline
    if (base == null || curJuz == null) return null;
    var done = curJuz - 1;
    return done >= 1 && done > base ? { why: "juz", j: done } : null;
  }
  // ptPlan: cfg {juzAyat:{juz:[keys in mushaf order]}, last: focus juz', pairs:[keys], max}. About half the places come from the last juz' (spread over
  // its quarters), the rest from the other juz'; up to PT_MUT mutashabihat pairs; ONE session, <= max items. rng injected.
  function ptPlan(cfg, rng) {
    var max = cfg.max || PT_MAX, ja = cfg.juzAyat || {}, last = cfg.last, pairs = shuffle(cfg.pairs || [], rng), mutN = Math.min(pairs.length, PT_MUT, Math.max(0, max - 2));
    var oth = {}, no = 0, one = {};
    Object.keys(ja).forEach(function (j) { if (+j !== last && ja[j] && ja[j].length) { oth[j] = ja[j]; no++; } });
    var budget = max - mutN, half = no ? Math.floor(budget / 2) : budget, items = [];
    if (ja[last] && ja[last].length && half > 0) { one[last] = ja[last]; items = diagPlan({ juzAyat: one, per: half, max: half }, rng).items; }
    var rest = budget - items.length;
    if (no && rest > 0) items = items.concat(diagPlan({ juzAyat: oth, per: Math.ceil(rest / no), max: rest }, rng).items.slice(0, rest));
    items = items.concat(pairs.slice(0, mutN).map(function (k) { return { t: "mut", k: k }; }));
    items = shuffle(items, rng);
    return { items: items, sessions: [items], last: last };
  }
  // ptStart: marks the test as started (the UI keeps the questions itself, like p.dg); tries survive a restart.
  // due = what ptDue returned ({why, j|cyc}); a plain "juz"/"cyc" string is accepted too (then j/cyc come from a pending test).
  // pt.j must be set for a juz' test, or a passed test would not move ptAt.j and the same test would be due again the next day.
  function ptStart(prog, due, today) {
    var d = typeof due === "string" ? { why: due } : due || {}, why = d.why, n = migrate(prog), o = n.pt || {}, pt = { why: why, d: fromDay(toDay(today)), passed: 0, tries: o.tries || 0 };
    if (why === "cyc") pt.cyc = d.cyc != null ? d.cyc : o.why === "cyc" && o.cyc != null ? o.cyc : (n.sdCyc || 0); else pt.j = d.j != null ? d.j : o.j;
    n.pt = pt;
    return { prog: n };
  }
  // ptResult: answers as diagResult's. Pass = places mean >= WEAK_IN AND no single place under PT_FLOOR (a juz' is not passed with a forgotten place).
  // Mutashabihat count 100/0 into a separate mutPct (not into pass). Places under WEAK_IN join prog.wk and pt.fail (keys).
  function ptResult(prog, answers, today) {
    var n = migrate(prog), t = fromDay(toDay(today)), pt = n.pt, sum = 0, cnt = 0, low = false, fail = [], mr = 0, mn = 0;
    if (!pt) return { prog: n, events: [], res: null };
    (answers || []).forEach(function (a) {
      if (a.t === "mut") { mn++; if (a.ok) mr++; return; }
      if (a.t !== "place") return;
      var sc = Math.min(100, Math.max(0, +a.score || 0));
      sum += sc; cnt++;
      if (sc < PT_FLOOR) low = true;
      if (sc < WEAK_IN) { fail.push(a.k); var u = a.u || a.k; if (!n.wk.some(function (e) { return e.u === u; })) n.wk.push({ u: u, g: 0, gd: null }); }
    });
    var failU = [];
    (answers || []).forEach(function (a) { if (a.t === "place" && (Math.min(100, Math.max(0, +a.score || 0))) < WEAK_IN) { var u = a.u || a.k; if (failU.indexOf(u) < 0) failU.push(u); } });
    var score = cnt ? Math.round(sum / cnt) : null, ok = cnt > 0 && sum / cnt >= WEAK_IN && !low, ev;
    if (ok) {
      n.ptAt = { j: pt.j != null ? pt.j : (n.ptAt && n.ptAt.j), cyc: pt.cyc != null ? pt.cyc : (n.sdCyc || 0) };
      n.pt = null; ev = ["ptPass"];
    } else { pt.passed = 0; pt.tries = (pt.tries || 0) + 1; pt.fd = t; pt.fail = fail; pt.failU = failU; ev = ["ptFail"]; }
    return { prog: n, events: ev, res: { score: score, mutPct: mn ? Math.round(100 * mr / mn) : null, passed: ok, fail: fail } };
  }
  // ptNext: the expected date of the next test (for the reminders), or null. Non-nn: the date the ward reaches juzEndKey (last ayah of the current juz',
  // from the caller) = endDate on a copy with to = juzEndKey. nn: the pages left until the sard wraps / sdAmt -> majalis -> that scheduled day.
  function ptNext(prog, today, pg, known, juzEndKey) {
    if (!prog.nn) { if (!juzEndKey) return null; var c = clone(prog); c.to = juzEndKey; return endDate(c, today, pg, known); }
    var list = memList(pg, known), t = toDay(today), i = 0, w = prog.sdw;
    if (!list.length) return null;
    if (prog.sd) { for (i = 0; i < list.length; i++) if (cmpKey(list[i].k, prog.sd) >= 0) break; if (i >= list.length) i = 0; }
    var left = 0; for (var k = i; k < list.length; k++) left += list[k].w;
    var n = Math.max(1, Math.ceil(left / (prog.sdAmt || SARD_AMT) - EPS)), start = w && w.d === fromDay(t) && w.done ? t + 1 : t;
    return fromDay(schedDay(prog.days, Math.max(start, toDay(prog.start)), n));
  }

  var HZP = {
    ptDue: ptDue, ptReady: ptReady, ptPlan: ptPlan, ptStart: ptStart, ptResult: ptResult, ptNext: ptNext, PT_MAX: PT_MAX, PT_FLOOR: PT_FLOOR,
    diagPlan: diagPlan, diagResult: diagResult, DIAG_MAX: DIAG_MAX, DIAG_PER: DIAG_PER, DIAG_SESSION: DIAG_SESSION,
    memList: memList, sardOpen: sardOpen, sardDone: sardDone, setSardAmt: setSardAmt, weakResult: weakResult, weakList: weakList,
    SARD_AMT: SARD_AMT, WEAK_IN: WEAK_IN, WEAK_OUT: WEAK_OUT,
    toDay: toDay, fromDay: fromDay, dow: dow, calc: calc, create: create, nextWard: nextWard, openWard: openWard,
    endDate: endDate, openDay: openDay, dayPlan: dayPlan, reciteResult: reciteResult, talqinPass: talqinPass, readDone: readDone,
    objection: objection, pieceObjection: pieceObjection, gateResult: gateResult, endMajlis: endMajlis, touch: touch, pause: pause, endPause: endPause,
    edit: edit, setPass: setPass, widen: widen, narrow: narrow, end: end,
    // v3
    migrate: migrate, minOk: minOk, timePlan: timePlan, effWard: effWard, stpMax: stpMax, revBudget: revBudget, estMinutes: estMinutes,
    scopeDebt: scopeDebt, inScope: inScope, adopt: adopt, unadopt: unadopt, adoptToday: adoptToday, adoptAll: adoptAll, adoptResult: adoptResult, waiting: waiting, placementDone: placementDone, wardLocked: wardLocked,
    instOpen: instOpen, reviewResult: reviewResult, setFast: setFast, remind: remind, REMIND_MAX: REMIND_MAX,
    excuse: excuse, weekDue: weekDue, weekDone: weekDone
  };
  if (typeof window !== "undefined") window.HZP = HZP;
  if (typeof module !== "undefined" && module.exports) module.exports = HZP;
})();
