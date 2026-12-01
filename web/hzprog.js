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
// complete badge:p1|p7|p30|pq|pend.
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
  // range {from:"78:1", to:"114:6"}; mode "ward" (val = 0.25..2 pages/majlis) | "weeks" (val = weeks); days = weekdays array;
  // opts {known, start (a date: adds `end`)}. memorised ayahs are skipped (reported in memoPages).
  function calc(range, pg, mode, val, days, opts) {
    opts = opts || {};
    var all = ayahList(pg, range.from, range.to, null), list = ayahList(pg, range.from, range.to, opts.known);
    var P = sumPages(list), d = days.length, ward, out = null;
    var r = { pages: P, totalPages: sumPages(all), memoPages: sumPages(all) - P, ayat: list.length, first: list.length ? list[0].k : null };
    if (!d) return { out: "days", pages: P };
    if (mode === "ward") { ward = val; if (ward < 0.25 || ward > 2) out = ward < 0.25 ? "low" : "high"; }   // never above 2 pages
    else {
      r.rawWard = P / (val * d);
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

  // a fresh prog from the answers: cfg {from,to,days,ward|weeks,rev,pass,rem,known}
  function create(cfg, pg, today) {
    var t = toDay(today), days = cfg.days.slice().sort(function (a, b) { return a - b; });
    var c = calc({ from: cfg.from, to: cfg.to }, pg, cfg.weeks ? "weeks" : "ward", cfg.weeks || cfg.ward || 0.5, days, { known: cfg.known });
    if (c.out) return { err: c.out };
    var start = schedDay(days, t, 1);
    return {
      v: 1, st: "on", from: cfg.from, to: cfg.to, days: days, ward: c.ward, weeks: cfg.weeks || null,
      rev: cfg.rev || 0.25, pass: cfg.pass || 85, passLow: null, rem: cfg.rem || null,
      start: fromDay(start), cur: c.first, w: null, day: { d: null, gate: 0, s: [0, 0, 0, 0] },
      att: fromDay(start - 1), halfLeft: 0, gateOwed: false, pause: null, pend: null, mutDue: [], fix: 0,
      streak: 0, nMaj: 0, nPass: 0, q95: 0, failDays: 0, badges: {}, hist: []
    };
  }

  // ---- today's portion ------------------------------------------------------------------------------------
  // size in pages for the next new portion: the plan ward, or half of it (min 1/4) while the 2-majlis penalty runs
  function effWard(prog) { return prog.halfLeft > 0 ? halve(prog.ward) : prog.ward; }
  // {a, b, next (key after b or null), pages, n, half, ward} cut from prog.cur; null when the range is finished
  function nextWard(prog, pg, known, fromKey) {
    var cur = fromKey || prog.cur;
    if (!cur) return null;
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
    p.w = { a: nw.a, b: nw.b, next: nw.next, d: t, pages: nw.pages, tries: 0, fails: fails, half: nw.half ? 1 : 0, ok: 0, closed: 0, needRead: 0, last: null, passP: null, passTry: 0, undo: null };
    p.fix = 0;
    return p;
  }
  // completion date of the plan if `over` ({ward, days}) were applied from the next majlis
  function endDate(prog, today, pg, known, over) {
    over = over || {};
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
    if (c.days) p.days = c.days.slice().sort(function (a, b) { return a - b; });
    if (c.ward) { p.ward = c.ward; p.weeks = null; }
    if (c.weeksVal) { p.weeks = c.weeksVal; p.ward = c.ward; }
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
    if (p.st === "on" && t >= toDay(p.start)) {
      var att = toDay(p.att), m = scheduledDays(p, att, t);
      // absent a week AND a scheduled day was missed (a once-a-week plan is "absent" 7 days between majalis by design)
      if (t - att >= 7 && m >= 1) {    // stop (the app stops reminders); return starts with the gate
        p.st = "pause"; p.pause = { from: fromDay(att + 1), to: null, gate: 1, reason: "auto", len: t - att - 1 };
        p.streak = 0; ev.push("autopause");
      } else {
        if (m >= 1) { p.streak = 0; p.gateOwed = true; ev.push("gateOwed"); }
        if (m >= 2) p.halfLeft = 2;
      }
    }
    p.day = { d: ds, gate: 0, s: [0, 0, 0, 0], done: 0 };
    return { prog: p, events: ev };
  }
  // info {overdue: units overdue >=3 days, mutPairs: memorised mutashabih pairs}. Returns the decision for today plus
  // the opened prog to save: {kind, stations, halfPortion, gateNeeded, prog, events}
  function dayPlan(prog, today, info) {
    info = info || {};
    var t = toDay(today), o = openDay(prog, t), p = o.prog, mut = info.mutPairs == null || info.mutPairs >= 3;
    function res(kind, stations, extra) {
      var r = { kind: kind, stations: stations, halfPortion: false, gateNeeded: false, prog: p, events: o.events };
      for (var k in extra) r[k] = extra[k];
      return r;
    }
    if (p.st === "end" || !p.cur) return res("done", [], {});
    if (p.st === "pause") return res(p.pause && p.pause.reason === "auto" ? "autopause" : "pause", [], {});
    if (t < toDay(p.start) || !has(p.days, dow(t))) return res("off", [], { optionalReview: true });   // nothing is counted
    var tail = mut ? ["rev", "mut"] : ["rev"], needGate = p.gateOwed && p.nPass > 0 && p.day.gate !== "pass";
    if (p.day.gate === "fail") return res("reviewOnly", ["gate"].concat(tail), { gateNeeded: true });   // gate repeats tomorrow
    if (needGate) return res("gate", ["gate", "tq", "rec"].concat(tail), { gateNeeded: true, halfPortion: p.halfLeft > 0 });
    if (info.overdue >= 6) return res("noNew", tail, {});
    return res("normal", ["tq", "rec"].concat(tail), { halfPortion: p.halfLeft > 0 });
  }

  // ---- recitation of the wird (station 3) ----------------------------------------------------------------
  // p = percent. Max 3 attempts a day, a "read" step between attempts (readDone), objections via objection().
  function reciteResult(prog, today, p) {
    var n = clone(prog), w = n.w, ev = [];
    if (!w || w.d !== fromDay(toDay(today)) || w.ok || w.closed) return { prog: n, events: ["blocked"] };
    if (w.needRead) return { prog: n, events: ["needRead"] };
    w.tries++; w.last = p;
    if (p >= n.pass) { w.ok = 1; w.passP = p; w.passTry = w.tries; ev.push("pass"); }
    else {
      ev.push("fail");
      if (w.tries >= 3) {
        w.closed = 1; w.fails++; ev.push("closed");
        if (w.fails >= 2) {     // same portion failed on two consecutive days: halve the ward for good
          w.undo = n.ward; n.ward = halve(n.ward); n.weeks = null; w.fails = 0; ev.push("halved");
        }
      } else w.needRead = 1;
    }
    return { prog: n, events: ev, left: Math.max(0, 3 - w.tries) };
  }
  // the read-by-sight step ends: the next attempt starts, so its objection count (max 2 an attempt) starts again (openWard resets it for the first)
  function readDone(prog) { var n = clone(prog); if (n.w) n.w.needRead = 0; n.fix = 0; return n; }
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
      w.ok = 1; w.passP = newP; w.passTry = w.tries; w.needRead = 0; ev.push("pass");
    }
    return { prog: n, events: ev, fixLeft: 2 - n.fix };
  }

  // ---- gate ------------------------------------------------------------------------------------------------
  // p = percent of the 3-passage random test. One gate a day; pass opens today's wird, fail = review only and again tomorrow.
  function gateResult(prog, today, p) {
    var n = openDay(prog, today).prog;
    if (n.day.gate) return { prog: n, events: ["gateDone"] };
    if (p >= n.pass) { n.day.gate = "pass"; n.gateOwed = false; return { prog: n, events: ["gatePass"] }; }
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
      if (w.passTry === 1 && w.passP >= 95) n.q95++;
      n.cur = w.next;
      if (n.nPass === 1) add("p1");
      if (!n.cur) { add("pend"); n.st = "end"; n.endReason = "complete"; ev.push("complete"); }
    }
    if (w && n.halfLeft > 0) n.halfLeft--;       // consumed only when a new portion was offered today
    n.streak++; n.nMaj++;
    if (n.streak >= 7) add("p7");
    if (n.nMaj >= 30) add("p30");
    if (n.q95 >= 10) add("pq");
    var row = { d: ds, a: w ? w.a : null, b: w ? w.b : null, p: w ? (w.ok ? w.passP : w.last) : null, t: w ? w.tries : 0, gate: n.day.gate || 0 };
    if (summary.mut) row.m = [summary.mut.ok, summary.mut.n];
    n.hist.push(row);
    while (n.hist.length > 400) n.hist.shift();
    return { prog: n, events: ev, badges: got };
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
  // changes {days, ward | weeks, rev, rem}; applied from the next majlis. Returns the new completion date (null = none).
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
    if (n.cur) {
      var c = parseKey(n.cur);
      if (c[0] > b[0] || (c[0] === b[0] && c[1] > b[1])) { n.cur = null; return { prog: n, events: ["complete"], end: null }; }
    }
    return { prog: n, events: [], end: endDate(n, today, pg, known) };
  }
  // archive: st "end"; hist, badges and every hzRecord result stay
  function end(prog) { var n = clone(prog); n.st = "end"; n.endReason = "user"; return n; }

  var HZP = {
    toDay: toDay, fromDay: fromDay, dow: dow, calc: calc, create: create, nextWard: nextWard, openWard: openWard,
    endDate: endDate, openDay: openDay, dayPlan: dayPlan, reciteResult: reciteResult, readDone: readDone,
    objection: objection, pieceObjection: pieceObjection, gateResult: gateResult, endMajlis: endMajlis, touch: touch, pause: pause, endPause: endPause,
    edit: edit, setPass: setPass, widen: widen, narrow: narrow, end: end
  };
  if (typeof window !== "undefined") window.HZP = HZP;
  if (typeof module !== "undefined" && module.exports) module.exports = HZP;
})();
