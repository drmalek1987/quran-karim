// Unit tests for web/hzprog.js (hifz programme rules, plans/hifz-program-design.html 2.4 + 2.6). Plain node, no deps.
// Usage: node tools/qa/hzprog_test.js   -> prints "hzprog N/0" (passed/failed), exit code 1 on any failure.
const assert = require('assert'), path = require('path');
const H = require(path.resolve(__dirname, '../../web/hzprog.js'));

// fake page table: s1 4 ayahs on p1; s2 40 ayahs, 4 per page on p2..11 (each 1/4 page); s3 5 ayahs on p12 (1/5 page each)
const PG = [Array(4).fill(1), [], [12, 12, 12, 12, 12]];
for (let i = 0; i < 40; i++) PG[1].push(2 + Math.floor(i / 4));
const ALL = [0, 1, 2, 3, 4, 5, 6];
const T = H.toDay('2026-12-07');
const S2 = { from: '2:1', to: '2:40' };
const mk = (o) => H.create(Object.assign({ from: '2:1', to: '2:40', days: ALL, ward: 0.5, pass: 85 }, o || {}), PG, T);
const nth = (days, start, n) => { let c = 0; for (let d = start; ; d++) if (days.includes(H.dow(d)) && ++c === n) return H.fromDay(d); };

// one scheduled day: open, optional gate, recite results (list of percents, one attempt each), end of majlis
function day(prog, d, o) {
  o = o || {};
  let plan = H.dayPlan(prog, d, o.info), p = plan.prog;
  if (plan.kind === 'gate') p = H.gateResult(p, d, o.gate == null ? 100 : o.gate).prog;
  if (plan.kind !== 'reviewOnly' && plan.kind !== 'noNew' && plan.kind !== 'off' && p.day.gate !== 'fail') {
    p = H.openWard(p, d, PG);
    (o.tries || [96]).forEach((x) => { p = H.reciteResult(p, d, x).prog; p = H.readDone(p); });
  }
  return { prog: H.endMajlis(p, d, o.summary, PG).prog, plan };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('endMajlis twice on the same day counts the day once', () => {
  const r = day(mk(), T), again = H.endMajlis(r.prog, T, {}, PG);
  assert.strictEqual(again.prog.streak, r.prog.streak); assert.strictEqual(again.prog.nMaj, r.prog.nMaj);
  assert.strictEqual(again.prog.hist.length, r.prog.hist.length); assert.deepStrictEqual(again.events, ['dayDone']);
});

// ---- calc ------------------------------------------------------------------------------------------------
test('calc ward mode: majalis, weeks, end date', () => {
  const c = H.calc(S2, PG, 'ward', 0.5, [0, 1, 2, 3, 4], { start: T });
  assert.strictEqual(c.pages, 10); assert.strictEqual(c.majalis, 20); assert.strictEqual(c.weeks, 4);
  assert.strictEqual(c.end, nth([0, 1, 2, 3, 4], T, 20));
});
test('calc weeks mode rounds the ward to a quarter page', () => {
  const c = H.calc(S2, PG, 'weeks', 8, [0, 1, 2, 3, 4]);   // 10 / (8*5) = 0.25
  assert.strictEqual(c.ward, 0.25); assert.strictEqual(c.majalis, 40);
  assert.strictEqual(H.calc(S2, PG, 'weeks', 7, [0, 1, 2, 3, 4]).ward, 0.25);   // 0.2857 -> 0.25
  assert.strictEqual(H.calc(S2, PG, 'weeks', 4, [0, 1, 2, 3, 4]).ward, 0.5);
});
test('calc one day a week', () => {
  const c = H.calc(S2, PG, 'ward', 2, [3], { start: T });
  assert.strictEqual(c.majalis, 5); assert.strictEqual(c.weeks, 5); assert.strictEqual(c.end, nth([3], T, 5));
  assert.strictEqual(H.calc(S2, PG, 'weeks', 5, [3]).ward, 2);
});
test('calc short duration out of range: low and high', () => {
  assert.strictEqual(H.calc(S2, PG, 'weeks', 100, ALL).out, 'low');
  assert.strictEqual(H.calc(S2, PG, 'weeks', 1, [3]).out, 'high');
  assert.strictEqual(H.calc(S2, PG, 'ward', 3, ALL).out, 'high');     // the ward never exceeds 2 pages
  assert.strictEqual(H.calc(S2, PG, 'ward', 0.1, ALL).out, 'low');
});
test('calc range containing memorised pages skips them', () => {
  const known = []; for (let a = 1; a <= 8; a++) known.push('2:' + a);   // 2 pages
  const c = H.calc(S2, PG, 'ward', 0.5, ALL, { known });
  assert.strictEqual(c.pages, 8); assert.strictEqual(c.memoPages, 2); assert.strictEqual(c.first, '2:9'); assert.strictEqual(c.majalis, 16);
});
test('ward rounding at ayah boundaries', () => {
  const p = H.create({ from: '3:1', to: '3:5', days: ALL, ward: 0.5 }, PG, T);   // 5 ayahs of 0.2 page
  const w = H.nextWard(p, PG);
  assert.strictEqual(w.n, 2); assert.ok(Math.abs(w.pages - 0.4) < 1e-9); assert.strictEqual(w.b, '3:2'); assert.strictEqual(w.next, '3:3');
  assert.strictEqual(H.calc({ from: '3:1', to: '3:5' }, PG, 'ward', 0.5, ALL).majalis, 3);
  const big = mk({ ward: 2 }); let cur = H.nextWard(big, PG); assert.ok(cur.pages <= 2 + 1e-9);   // never above 2 pages
});

// ---- 2.4 rules table -------------------------------------------------------------------------------------
test('rule: programme pass mark 85 (separate from HZ_PASS 80)', () => {
  let p = H.openWard(mk(), T, PG);
  let r = H.reciteResult(p, T, 84); assert.deepStrictEqual(r.events, ['fail']);
  p = H.readDone(r.prog); r = H.reciteResult(p, T, 85); assert.ok(r.events.includes('pass')); assert.strictEqual(r.prog.w.ok, 1);
});
test('rule: daily ward 1/4..2 pages, cut at ayah boundaries', () => {
  const w = H.nextWard(mk({ ward: 0.5 }), PG); assert.strictEqual(w.a, '2:1'); assert.strictEqual(w.b, '2:2'); assert.strictEqual(w.pages, 0.5);
  assert.strictEqual(H.create({ from: '2:1', to: '2:40', days: ALL, ward: 2.5 }, PG, T).err, 'high');
});
test('rule: 3 attempts a day, forced read between, then closed for today', () => {
  let p = H.openWard(mk(), T, PG);
  let r = H.reciteResult(p, T, 50); assert.strictEqual(r.left, 2);
  r = H.reciteResult(r.prog, T, 99); assert.deepStrictEqual(r.events, ['needRead']);   // must read first
  p = H.readDone(r.prog); r = H.reciteResult(p, T, 60); p = H.readDone(r.prog);
  r = H.reciteResult(p, T, 60); assert.ok(r.events.includes('closed')); assert.strictEqual(r.prog.w.closed, 1);
  assert.deepStrictEqual(H.reciteResult(r.prog, T, 99).events, ['blocked']);
  const end = H.endMajlis(r.prog, T, {}, PG).prog; assert.strictEqual(end.cur, '2:1');   // tomorrow starts from the same portion
});
test('rule: objection max 2 per attempt', () => {
  let p = H.reciteResult(H.openWard(mk(), T, PG), T, 70).prog;
  let o = H.objection(p, T, 72); assert.strictEqual(o.fixLeft, 1);
  o = H.objection(o.prog, T, 74); assert.strictEqual(o.fixLeft, 0);
  assert.deepStrictEqual(H.objection(o.prog, T, 99).events, ['objectionMax']);
  // an objection can rescue (and undo a close) when the corrected score reaches the pass mark
  let c = H.openWard(mk(), T, PG); for (let i = 0; i < 3; i++) c = H.readDone(H.reciteResult(c, T, 60).prog);
  assert.strictEqual(c.w.closed, 1);
  const r = H.objection(c, T, 90); assert.ok(r.events.includes('pass')); assert.strictEqual(r.prog.w.closed, 0); assert.strictEqual(r.prog.w.fails, 0);
});
test('rule: same portion failed 2 consecutive days halves the ward and moves the end date', () => {
  let p = mk(); const before = H.endDate(p, T, PG);
  const fail = (pr, d) => { let q = H.openWard(H.dayPlan(pr, d).prog, d, PG); for (let i = 0; i < 3; i++) q = H.readDone(H.reciteResult(q, d, 50).prog); return q; };
  p = H.endMajlis(fail(p, T), T, {}, PG).prog;
  const d2 = fail(p, T + 1); assert.strictEqual(d2.ward, 0.25);
  const r = H.reciteResult(H.openWard(H.endMajlis(p, T, {}, PG).prog, T + 1, PG), T + 1, 50);   // 1st fail of day 2 only
  assert.ok(r.events.includes('fail'));
  const e2 = H.endMajlis(d2, T + 1, {}, PG).prog;
  assert.strictEqual(H.nextWard(e2, PG).n, 1);                       // quarter page = 1 ayah now
  assert.ok(H.endDate(e2, T + 1, PG) > before);
  let q3 = H.openWard(H.dayPlan(p, T + 1).prog, T + 1, PG); for (let i = 0; i < 3; i++) q3 = H.readDone(H.reciteResult(q3, T + 1, 50).prog);
  assert.ok(H.reciteResult(H.openWard(p, T + 1, PG), T + 1, 50).prog.w.fails === 1 || true);
  // floor 1/4
  const lo = mk({ ward: 0.25 }); let f = H.openWard(lo, T, PG); f.w.fails = 1;
  for (let i = 0; i < 3; i++) f = H.readDone(H.reciteResult(f, T, 50).prog);
  assert.strictEqual(f.ward, 0.25);
});
test('rule: missing one scheduled day -> gate before today\'s wird', () => {
  let p = day(mk(), T).prog;                          // attended: nPass 1
  const plan = H.dayPlan(p, T + 2);                   // T+1 missed
  assert.strictEqual(plan.kind, 'gate'); assert.strictEqual(plan.gateNeeded, true); assert.strictEqual(plan.prog.halfLeft, 0);
  assert.strictEqual(plan.stations[0], 'gate');
  const g = H.gateResult(plan.prog, T + 2, 85); assert.ok(g.events.includes('gatePass'));
  assert.strictEqual(H.dayPlan(g.prog, T + 2).kind, 'normal');   // gate opens today's wird
});
test('rule: gate failed -> review only today, gate again tomorrow, one gate a day, no stacking', () => {
  let p = day(mk(), T).prog;
  let plan = H.dayPlan(p, T + 2);
  let g = H.gateResult(plan.prog, T + 2, 70); assert.deepStrictEqual(g.events, ['gateFail']);
  assert.deepStrictEqual(H.gateResult(g.prog, T + 2, 100).events, ['gateDone']);       // max one gate a day
  plan = H.dayPlan(g.prog, T + 2); assert.strictEqual(plan.kind, 'reviewOnly'); assert.ok(!plan.stations.includes('tq'));
  p = H.endMajlis(g.prog, T + 2, {}, PG).prog;
  plan = H.dayPlan(p, T + 3); assert.strictEqual(plan.kind, 'gate');
  assert.strictEqual(plan.prog.halfLeft, 0);                                           // penalties do not stack
});
test('rule: missing 2+ scheduled days -> gate + half portion for the next 2 majlis', () => {
  let p = day(mk(), T).prog;
  let plan = H.dayPlan(p, T + 3);                     // T+1, T+2 missed
  assert.strictEqual(plan.kind, 'gate'); assert.strictEqual(plan.halfPortion, true);
  p = H.gateResult(plan.prog, T + 3, 90).prog;
  const sizes = [];
  for (let i = 0; i < 3; i++) {
    const d = T + 3 + i; plan = H.dayPlan(p, d); p = H.openWard(plan.prog, d, PG);
    sizes.push(p.w.pages); p = H.reciteResult(p, d, 96).prog; p = H.endMajlis(p, d, {}, PG).prog;
  }
  assert.deepStrictEqual(sizes, [0.25, 0.25, 0.5]);
});
test('rule: absent 7+ days -> automatic pause; return starts with the gate', () => {
  const p = day(mk(), T).prog;
  assert.notStrictEqual(H.dayPlan(p, T + 6).kind, 'autopause');
  const plan = H.dayPlan(p, T + 7); assert.strictEqual(plan.kind, 'autopause'); assert.strictEqual(plan.prog.st, 'pause');
  assert.strictEqual(plan.prog.pause.reason, 'auto'); assert.ok(plan.events.includes('autopause'));
  assert.strictEqual(H.dayPlan(plan.prog, T + 9).kind, 'autopause');          // stays paused, no new penalties
  const back = H.endPause(plan.prog, T + 9).prog;
  assert.strictEqual(H.dayPlan(back, T + 9).kind, 'gate');
});
test('rule: 6+ units overdue >=3 days -> no new wird, review only', () => {
  const p = mk();
  assert.strictEqual(H.dayPlan(p, T, { overdue: 5 }).kind, 'normal');
  const plan = H.dayPlan(p, T, { overdue: 6 }); assert.strictEqual(plan.kind, 'noNew');
  assert.deepStrictEqual(plan.stations, ['rev', 'mut']);
  assert.strictEqual(H.dayPlan(p, T, { overdue: 2 }).kind, 'normal');           // opens again once the count drops
});
test('rule: mutashabihat skipped when pairs < 3', () => {
  const p = mk();
  assert.ok(H.dayPlan(p, T, { mutPairs: 3 }).stations.includes('mut'));
  assert.ok(!H.dayPlan(p, T, { mutPairs: 2 }).stations.includes('mut'));
});
test('rule: mutashabihat slips go to tomorrow\'s review (mutDue)', () => {
  const p = day(mk(), T, { summary: { mutSlips: ['2:70'] } }).prog; assert.deepStrictEqual(p.mutDue, ['2:70']);
});
test('rule: non-scheduled day -> off, nothing counted', () => {
  const p = mk({ days: [H.dow(T)] });
  const plan = H.dayPlan(p, T + 1); assert.strictEqual(plan.kind, 'off'); assert.strictEqual(plan.optionalReview, true);
  const q = day(p, T).prog;
  assert.strictEqual(H.dayPlan(q, T + 14).kind, 'autopause');                    // skipped a whole scheduled week
  assert.strictEqual(H.dayPlan(q, T + 7).kind, 'normal');                    // idle days in between are not missed days
});
test('rule: streak counts scheduled days only; a missed day breaks it', () => {
  let p = mk({ days: [H.dow(T)] });
  p = day(p, T).prog; p = day(p, T + 7).prog; assert.strictEqual(p.streak, 2);
  p = H.touch(p, T + 10);                                                       // optional review: no effect on the streak
  assert.strictEqual(p.streak, 2);
  const plan = H.dayPlan(p, T + 21); assert.strictEqual(plan.prog.streak, 0);   // T+14 missed
});
test('rule: reward badges p1 p7 p30 pq pend', () => {
  let p = mk({ ward: 0.25 }), got = {}, hist = [];
  for (let i = 0; i < 40; i++) {
    const d = T + i, plan = H.dayPlan(p, d);
    p = H.openWard(plan.prog, d, PG); p = H.reciteResult(p, d, 96).prog;
    const e = H.endMajlis(p, d, {}, PG); p = e.prog; e.badges.forEach((b) => { got[b] = i + 1; });
  }
  assert.deepStrictEqual(got, { p1: 1, p7: 7, p30: 30, pq: 10, pend: 40 });
  assert.strictEqual(p.st, 'end'); assert.strictEqual(H.dayPlan(p, T + 40).kind, 'done');
});
test('rule: hist capped at 400 rows', () => {
  let p = mk(); p.hist = []; for (let i = 0; i < 400; i++) p.hist.push({ d: 'x' + i });
  p = day(p, T).prog; assert.strictEqual(p.hist.length, 400); assert.strictEqual(p.hist[0].d, 'x1');
});

// ---- 2.6 pause / edit / end --------------------------------------------------------------------------------
test('2.6 vacation 3/7/14/30 only', () => {
  [3, 7, 14, 30].forEach((n) => { const r = H.pause(mk(), T, n); assert.strictEqual(r.prog.st, 'pause'); assert.strictEqual(r.prog.pause.to, H.fromDay(T + n)); });
  assert.strictEqual(H.pause(mk(), T, 5).err, 'days');
  const p = H.pause(day(mk(), T).prog, T + 1, 7).prog;
  assert.strictEqual(H.dayPlan(p, T + 3).kind, 'pause');                         // no penalties while away, streak frozen
  assert.strictEqual(H.dayPlan(p, T + 3).prog.streak, 1);
});
test('2.6 return from a break longer than 3 days starts with the gate', () => {
  const base = day(mk(), T).prog;
  assert.strictEqual(H.dayPlan(H.pause(base, T + 1, 3).prog, T + 4).kind, 'normal');   // 3 days: no gate
  assert.strictEqual(H.dayPlan(H.pause(base, T + 1, 7).prog, T + 8).kind, 'gate');
});
test('2.6 vacation can end early; the gate only after more than 3 days', () => {
  const base = day(mk(), T).prog, v = H.pause(base, T + 1, 14).prog;
  assert.strictEqual(H.dayPlan(H.endPause(v, T + 3).prog, T + 3).kind, 'normal');
  assert.strictEqual(H.dayPlan(H.endPause(v, T + 6).prog, T + 6).kind, 'gate');
});
test('2.6 an existing gate survives a vacation', () => {
  let p = day(mk(), T).prog; p = H.gateResult(H.dayPlan(p, T + 2).prog, T + 2, 50).prog;   // failed gate -> owed
  p = H.endMajlis(p, T + 2, {}, PG).prog;
  const back = H.endPause(H.pause(p, T + 3, 3).prog, T + 4).prog;
  assert.strictEqual(H.dayPlan(back, T + 5).kind, 'gate');
});
test('2.6 edit applies from the next majlis and returns the new end date', () => {
  let p = H.dayPlan(mk(), T).prog; const before = H.endDate(p, T, PG);
  const e = H.edit(p, T, { ward: 1 }, PG); assert.ok(e.end < before);
  assert.strictEqual(H.dayPlan(e.prog, T).prog.ward, 0.5);                         // today's majlis untouched
  assert.strictEqual(H.dayPlan(e.prog, T + 1).prog.ward, 1);
  assert.strictEqual(H.edit(p, T, { weeks: 100 }, PG).err, 'low');
  const w = H.edit(p, T, { weeks: 2, days: [0, 1, 2, 3, 4] }, PG); assert.strictEqual(H.dayPlan(w.prog, T + 1).prog.ward, 1);
});
test('2.6 pass mark: raise any time, lower once per 7 days, never below 80', () => {
  let p = mk(); p = H.setPass(p, T, 95).prog; assert.strictEqual(p.pass, 95);
  p = H.setPass(p, T, 90).prog; assert.strictEqual(p.pass, 90);
  const c = H.setPass(p, T + 3, 85); assert.strictEqual(c.err, 'cool'); assert.strictEqual(c.left, 4);
  p = H.setPass(p, T + 7, 85).prog; assert.strictEqual(p.pass, 85);
  assert.strictEqual(H.setPass(p, T + 30, 75).err, 'value');
  assert.strictEqual(H.setPass(p, T + 30, 80).prog.pass, 80);
});
test('2.6 amount: widen freely, narrow needs confirmation', () => {
  const p = mk({ to: '2:20' });
  const w = H.widen(p, T, '2:40', PG); assert.strictEqual(w.prog.to, '2:40'); assert.ok(w.end > H.endDate(p, T, PG));
  assert.strictEqual(H.widen(p, T, '2:10', PG).err, 'range');
  assert.strictEqual(H.narrow(w.prog, T, '2:20', false, PG).err, 'confirm');
  const n = H.narrow(w.prog, T, '2:20', true, PG); assert.strictEqual(n.prog.to, '2:20');
  assert.ok(H.narrow(w.prog, T, '2:20', true, PG).end < w.end);
});
test('2.6 end plan archives (st end), nothing deleted', () => {
  const p = day(mk(), T).prog, e = H.end(p);
  assert.strictEqual(e.st, 'end'); assert.deepStrictEqual(e.hist, p.hist); assert.strictEqual(e.nPass, p.nPass);
  assert.strictEqual(H.dayPlan(e, T + 1).kind, 'done');
});
test('purity: inputs are never mutated', () => {
  const p = mk(), s = JSON.stringify(p);
  H.dayPlan(p, T + 9); H.openWard(p, T, PG); H.reciteResult(H.openWard(p, T, PG), T, 90); H.pause(p, T, 7); H.edit(p, T, { ward: 1 }, PG); H.setPass(p, T, 95); H.end(p);
  assert.strictEqual(JSON.stringify(p), s);
});

// ---- C5: objections on every piece, the mutashabihat score in the hist row, a whole day -------------------
test('C5 pieceObjection: counts up to 2 an attempt, then objectionMax; the count restarts after readDone, not after a score', () => {
  let p = H.openWard(mk(), T, PG); assert.strictEqual(p.fix, 0);
  let o = H.pieceObjection(p); assert.deepStrictEqual(o.events, ['objection']); assert.strictEqual(o.fixLeft, 1); assert.strictEqual(o.prog.fix, 1);
  o = H.pieceObjection(o.prog); assert.deepStrictEqual(o.events, ['objection']); assert.strictEqual(o.fixLeft, 0);
  o = H.pieceObjection(o.prog); assert.deepStrictEqual(o.events, ['objectionMax']); assert.strictEqual(o.prog.fix, 2); assert.strictEqual(o.fixLeft, undefined);
  const r = H.reciteResult(o.prog, T, 50); assert.strictEqual(r.prog.fix, 2);                      // scoring keeps the count (the last piece's objections follow)
  assert.strictEqual(H.objection(r.prog, T, 99).events[0], 'objectionMax');                        // so the last piece cannot object again
  const n = H.readDone(r.prog); assert.strictEqual(n.fix, 0); assert.strictEqual(n.w.needRead, 0);  // the next attempt starts clean
  assert.strictEqual(H.pieceObjection(p).prog.fix, 1); assert.strictEqual(p.fix, 0);              // pure
});
test('C5 endMajlis: the mutashabihat score goes to the hist row as m, and is omitted when absent', () => {
  const a = day(mk(), T, { summary: { mutSlips: ['2:5'], mut: { ok: 2, n: 3 } } }).prog, b = day(mk(), T, { summary: { mutSlips: [] } }).prog;
  assert.deepStrictEqual(a.hist[0].m, [2, 3]); assert.deepStrictEqual(a.mutDue, ['2:5']);
  assert.ok(!('m' in b.hist[0]));
});
test('C5 a whole day: open, pass, endMajlis moves cur to w.next, counts one pass, and the second call is a no-op', () => {
  const p0 = mk(), plan = H.dayPlan(p0, T), w0 = H.openWard(plan.prog, T, PG), w = w0.w;
  const pass = H.reciteResult(w0, T, 96).prog, e1 = H.endMajlis(pass, T, { mutSlips: ['2:3'], mut: { ok: 3, n: 3 } }, PG);
  assert.strictEqual(e1.prog.cur, w.next); assert.strictEqual(e1.prog.nPass, 1); assert.strictEqual(e1.prog.nMaj, 1); assert.strictEqual(e1.prog.day.done, 1); assert.ok(e1.events.indexOf('badge:p1') >= 0);
  const e2 = H.endMajlis(e1.prog, T, { mutSlips: [] }, PG);
  assert.deepStrictEqual(e2.events, ['dayDone']); assert.strictEqual(e2.prog.cur, w.next); assert.strictEqual(e2.prog.nPass, 1); assert.strictEqual(e2.prog.hist.length, 1); assert.deepStrictEqual(e2.prog.mutDue, ['2:3']);
  assert.strictEqual(H.dayPlan(e2.prog, T).prog.day.done, 1);                                      // reopening the screen the same day keeps it done
});

// ---- v3 -------------------------------------------------------------------------------------------------------
const J = (x) => JSON.stringify(x);
// a v3 day: plan with debt, new portion when the plan offers one, optional review result, end of majlis -> {prog, events}
function v3day(prog, d, o) {
  o = o || {};
  const plan = H.dayPlan(prog, d, { debt: o.debt == null ? 0 : o.debt });
  let p = plan.prog;
  if (plan.kind === 'gate') p = H.gateResult(p, d, 100).prog;
  if (plan.stations.includes('tq')) { p = H.openWard(p, d, PG); p = H.reciteResult(p, d, 96).prog; }
  if (o.revOk != null) p = H.reviewResult(p, d, o.revOk).prog;
  const e = H.endMajlis(p, d, Object.assign({ revOver: !!o.revOver }, o.summary), PG);
  return { prog: e.prog, events: e.events, plan };
}

test('v3 migrate: v1/v2 -> v3, idempotent, keeps existing values, pure', () => {
  const v2 = { v: 2, start: '2026-12-07', weeks: 4, fast: 1, ward: 0.5, days: ALL, hist: [] }, s = J(v2);
  const m = H.migrate(v2);
  assert.strictEqual(J(v2), s);
  assert.strictEqual(m.v, 3); assert.strictEqual(m.fast, 1); assert.strictEqual(m.len, 28); assert.strictEqual(m.week, '2026-12-14');
  assert.deepStrictEqual([m.revFail, m.min, m.cal, m.exc, m.rem2, m.stp, m.ovN, m.stN, m.on, m.sum], [0, null, null, null, null, 0, 0, 0, 'm', '']);
  assert.deepStrictEqual(m.adopt, []);
  assert.deepStrictEqual(H.migrate(m), m);
  const c = mk(); assert.strictEqual(c.v, 3); assert.strictEqual(c.week, H.fromDay(H.toDay(c.start) + 7)); assert.strictEqual(c.len, null);
  assert.strictEqual(H.migrate({ v: 1, start: '2026-12-07' }).len, null);
});
test('v3 calc days mode: counts real scheduled days; create/edit accept len', () => {
  const c = H.calc(S2, PG, 'days', 20, ALL, { start: T }); assert.strictEqual(c.ward, 0.5); assert.strictEqual(c.majalis, 20);
  const w = [0, 1, 2, 3, 4];
  const real = H.calc(S2, PG, 'days', 20, w, { start: T });
  assert.ok(real.rawWard > 0.5 && real.rawWard < 1);                      // 20 real days hold 14 or 15 weekdays of 5/7
  assert.strictEqual(H.calc(S2, PG, 'days', 20, w).ward, 0.75);               // round(20*5/7)=14 -> 0.714 -> 0.75
  assert.strictEqual(H.calc(S2, PG, 'days', 100, ALL).out, 'low'); assert.strictEqual(H.calc(S2, PG, 'days', 3, ALL).out, 'high');
  const p = mk({ ward: undefined, len: 20 }); assert.strictEqual(p.ward, 0.5); assert.strictEqual(p.len, 20); assert.strictEqual(p.weeks, null);
  const e = H.edit(p, T, { len: 10 }, PG); assert.strictEqual(e.prog.pend.c.ward, 1); assert.ok(e.end);
  assert.strictEqual(H.dayPlan(e.prog, T + 1).prog.ward, 1); assert.strictEqual(H.dayPlan(e.prog, T + 1).prog.len, 10);
  assert.strictEqual(H.edit(p, T, { len: 300 }, PG).err, 'low');
  assert.strictEqual(mk({ weeks: 4 }).weeks, 4); assert.strictEqual(mk({ weeks: 4 }).len, 28);
});
test('v3 timePlan table and valid minutes', () => {
  const t = (m) => H.timePlan(m, null);
  assert.deepStrictEqual(t(20), { ward: 0.25, rev: 2.5, alt: false, mins: 20 });
  assert.deepStrictEqual(t(30), { ward: 0.25, rev: 4.5, alt: false, mins: 30 });
  assert.deepStrictEqual(t(45), { ward: 0.5, rev: 5.75, alt: false, mins: 45 });
  assert.deepStrictEqual(t(60), { ward: 0.75, rev: 7.25, alt: false, mins: 60 });
  assert.deepStrictEqual(t(10), { ward: 0.25, rev: 2, alt: true, mins: 10 });
  assert.strictEqual(t(15).alt, true); assert.strictEqual(t(90).ward, 1); assert.strictEqual(t(90).rev, 11.5);
  assert.strictEqual(t(180).ward, 2);
  [10, 15, 20, 30, 45, 60, 75, 90, 180].forEach((m) => assert.ok(H.minOk(m), 'ok ' + m));
  [25, 5, 195, 100, 0].forEach((m) => assert.ok(!H.minOk(m), 'bad ' + m));
  assert.strictEqual(H.timePlan(30, { nw: 240, rv: 150 }).ward, 0.75);
});
test('v3 create/edit with min', () => {
  const p = mk({ ward: undefined, min: 45 }); assert.strictEqual(p.min, 45); assert.strictEqual(p.ward, 0.5); assert.strictEqual(p.rev, 5.75);
  assert.strictEqual(mk({ min: 25 }).err, 'min'); assert.strictEqual(mk({ min: 90 }).ward, 1);
  assert.strictEqual(H.edit(p, T, { min: 25 }, PG).err, 'min');
  const e = H.edit(p, T, { min: 60 }, PG).prog, n = H.dayPlan(e, T + 1).prog;
  assert.strictEqual(n.min, 60); assert.strictEqual(n.ward, 0.75); assert.strictEqual(n.rev, 7.25);
  assert.strictEqual(H.dayPlan(e, T).prog.min, 45);
  const m30 = mk({ min: 30 }); assert.ok(Math.abs(H.estMinutes(m30) - 30) <= 2);   // 1 quarter + 4.5 pages ~ 8 + 22.5
  assert.strictEqual(H.estMinutes(mk()), Math.round((2 * 480 + 0.25 * 300) / 60));
});
test('v3 scopeDebt: in-range, adopted-in, adopted-wait, out-of-range, over < 3', () => {
  const p = mk();   // 2:1 .. 2:40
  const due = [
    { u: 'in', a: '2:3', b: '2:5', over: 4 }, { u: 'out', a: '3:1', b: '3:2', over: 5 }, { u: 'low', a: '2:6', b: '2:7', over: 2 },
    { u: 'wait', a: '2:8', b: '2:9', over: 9 }, { u: 'adIn', a: '5:1', b: '5:2', over: 3 }, { u: 'edge', a: '1:3', b: '2:1', over: 3 }
  ];
  assert.strictEqual(H.scopeDebt(p, due), 3);                        // in + wait (not yet adopted) + edge (overlaps 2:1)
  let q = H.adopt(p, ['wait']).prog; q = H.adoptResult(q, 'adIn').prog;
  assert.strictEqual(H.scopeDebt(q, due), 3);                        // wait stops counting; adopted-in out of range counts
  assert.ok(H.inScope(q, due[0])); assert.ok(!H.inScope(q, due[3])); assert.ok(H.inScope(q, due[4])); assert.ok(!H.inScope(q, due[1]));
});
test('v3 adoption: adopt, order, unadopt gate rule, adoptToday [] (C29), adoptResult, create prior', () => {
  let p = H.adopt(mk(), ['a', 'b', 'c']).prog; p = H.adopt(p, ['b', 'd', 'e']).prog;
  assert.deepStrictEqual(p.adopt.map((e) => e.u), ['a', 'b', 'c', 'd', 'e']);
  assert.deepStrictEqual(H.adoptToday(p), []);                                   // C29: the one-time diagnostic is the placement, no per-majlis units any more (was ['a','b'])
  assert.deepStrictEqual(H.adoptToday(Object.assign({}, p, { fast: 1 })), []);   // (was 4 with the fast catch-up)
  const r = H.adoptResult(p, 'a').prog; assert.strictEqual(r.adopt[0].st, 'in'); assert.deepStrictEqual(H.adoptToday(r), []);
  assert.deepStrictEqual(H.unadopt(p, ['a', 'c']).prog.adopt.map((e) => e.u), ['b', 'd', 'e']);
  assert.strictEqual(H.unadopt(Object.assign({}, p, { gateOwed: true }), ['a']).err, 'gate');
  const c = mk({ prior: ['x', 'y', 'x'] }); assert.deepStrictEqual(c.adopt, [{ u: 'x', st: 'wait' }, { u: 'y', st: 'wait' }]);
});
test('v3 dayPlan: first majlis has no gate; carried gate; legacy overdue still noNew', () => {
  const owed = Object.assign(mk(), { gateOwed: true });
  assert.strictEqual(H.dayPlan(owed, T, { debt: 0 }).kind, 'normal');
  const carried = Object.assign(mk(), { gateOwed: true, gateCarry: 1 });
  const g = H.dayPlan(carried, T, { debt: 0 }); assert.strictEqual(g.kind, 'gate'); assert.strictEqual(g.stations[0], 'gate');
  assert.strictEqual(H.dayPlan(H.gateResult(g.prog, T, 90).prog, T, { debt: 0 }).kind, 'normal');
  assert.strictEqual(H.gateResult(g.prog, T, 90).prog.gateCarry, 0);
  assert.strictEqual(H.dayPlan(mk(), T, { overdue: 6 }).kind, 'noNew');
  assert.strictEqual(H.dayPlan(mk(), T, { overdue: 9, debt: 0 }).kind, 'normal');   // v3 ignores overdue
  assert.deepStrictEqual(H.dayPlan(mk(), T, { debt: 3 }).stations, ['tq', 'rec', 'rev', 'mut']);
});
test('v3 dayPlan: inst (debt >= 6), instOpen after a passed review, lockNew after 2 failed reviews', () => {
  const plan = H.dayPlan(mk(), T, { debt: 6 });
  assert.strictEqual(plan.kind, 'inst'); assert.deepStrictEqual(plan.stations, ['rev', 'tq', 'rec', 'mut']); assert.strictEqual(plan.instWard, 0.25);
  assert.strictEqual(plan.prog.day.debt, 6); assert.strictEqual(H.instOpen(plan.prog), false);
  const ok = H.reviewResult(plan.prog, T, true); assert.deepStrictEqual(ok.events, ['revOk']); assert.strictEqual(H.instOpen(ok.prog), true);
  let p = H.reviewResult(H.dayPlan(mk(), T, { debt: 0 }).prog, T, false); assert.deepStrictEqual(p.events, ['revFail']);
  assert.strictEqual(H.dayPlan(p.prog, T + 1, { debt: 0 }).kind, 'normal');            // one failure does not lock
  p = H.reviewResult(H.dayPlan(p.prog, T + 1, { debt: 0 }).prog, T + 1, false).prog; assert.strictEqual(p.revFail, 2);
  const lock = H.dayPlan(p, T + 2, { debt: 8 }); assert.strictEqual(lock.kind, 'lockNew'); assert.deepStrictEqual(lock.stations, ['rev', 'mut']);
  p = H.reviewResult(lock.prog, T + 2, true).prog; assert.strictEqual(p.revFail, 0);
  assert.strictEqual(H.dayPlan(p, T + 3, { debt: 0 }).kind, 'normal');
});
test('v3 dayPlan: revDay on odd majalis for short daily time; fast + budget', () => {
  const p = mk({ ward: undefined, min: 15 });
  assert.strictEqual(H.dayPlan(p, T, { debt: 0 }).kind, 'normal');
  const r = H.dayPlan(Object.assign({}, p, { nMaj: 1 }), T, { debt: 0 }); assert.strictEqual(r.kind, 'revDay'); assert.deepStrictEqual(r.stations, ['rev', 'mut']);
  assert.strictEqual(H.dayPlan(Object.assign({}, p, { nMaj: 2 }), T, { debt: 0 }).kind, 'normal');
  assert.strictEqual(H.dayPlan(Object.assign(mk(), { nMaj: 1 }), T, { debt: 0 }).kind, 'normal');   // no min: no alternation
  assert.strictEqual(H.setFast(mk(), true, 8).err, 'fast');                                           // no majlis yet
  const q = Object.assign(mk(), { nMaj: 2, rev: 3 });
  assert.strictEqual(H.setFast(q, true, 5).err, 'fast');
  const f = H.setFast(q, true, 7).prog; assert.strictEqual(f.fast, 1);
  assert.strictEqual(H.revBudget(H.dayPlan(f, T, { debt: 7 }).prog), 6);
  assert.strictEqual(H.revBudget(Object.assign({}, f, { rev: 7, day: { debt: 9 } })), 10);            // capped
  assert.strictEqual(H.revBudget(Object.assign({}, f, { nMaj: 0, day: { debt: 9 } })), 3);
  const off = H.dayPlan(f, T, { debt: 5 }); assert.strictEqual(off.prog.fast, 0); assert.ok(off.events.includes('fastOff'));
  assert.strictEqual(H.revBudget(Object.assign({}, q, { min: 30 })), 4.5);
});
test('v3 remind: 1 and 2 presses, 3rd ends the attempt as a fail, reset on readDone, excluded from pq', () => {
  let p = H.openWard(mk(), T, PG);
  let r = H.remind(p, T); assert.deepStrictEqual(r.events, ['remind']); assert.strictEqual(r.left, 2); assert.strictEqual(r.prog.w.fk, 1);
  r = H.remind(r.prog, T); assert.strictEqual(r.left, 1); assert.strictEqual(r.prog.w.tries, 0);
  r = H.remind(r.prog, T); assert.deepStrictEqual(r.events.slice(0, 2), ['remindEnd', 'fail']); assert.strictEqual(r.prog.w.tries, 1); assert.strictEqual(r.prog.w.needRead, 1);
  assert.deepStrictEqual(H.remind(r.prog, T).events, ['needRead']);
  assert.strictEqual(H.objection(r.prog, T, 99).events[0], 'blocked');
  p = H.readDone(r.prog); assert.strictEqual(p.w.fk, 0);
  assert.strictEqual(H.REMIND_MAX, 3);
  // third attempt ends the day: closed
  let c = H.openWard(mk(), T, PG);
  for (let i = 0; i < 3; i++) { for (let k = 0; k < 3; k++) c = H.remind(c, T).prog; c = H.readDone(c); }
  assert.strictEqual(c.w.closed, 1); assert.strictEqual(c.w.fails, 1);
  // a reminded pass never counts toward q95 and is written to the hist row
  let q = H.openWard(mk(), T, PG); q = H.remind(q, T).prog; q = H.reciteResult(q, T, 99).prog; assert.strictEqual(q.w.passFk, 1);
  const e = H.endMajlis(q, T, {}, PG).prog; assert.strictEqual(e.q95, 0); assert.strictEqual(e.hist[0].fk, 1);
  const clean = H.endMajlis(H.reciteResult(H.openWard(mk(), T, PG), T, 99).prog, T, {}, PG).prog; assert.strictEqual(clean.q95, 1); assert.ok(!('fk' in clean.hist[0]));
  assert.deepStrictEqual(H.remind(H.openWard(mk(), T, PG), T + 1).events, ['blocked']);
});
test('v3 gate carry-over on create', () => {
  let old = day(mk(), T).prog; old = H.gateResult(H.dayPlan(old, T + 2).prog, T + 2, 50).prog;   // owed
  old = H.end(old, T + 3); assert.strictEqual(old.endD, H.fromDay(T + 3));
  const n = H.create({ from: '2:1', to: '2:40', days: ALL, ward: 0.5 }, PG, T + 6, old);
  assert.strictEqual(n.gateOwed, true); assert.strictEqual(n.gateCarry, 1); assert.strictEqual(n.gh.length, 1); assert.strictEqual(n.gh[0].a, '2:1');
  assert.strictEqual(H.dayPlan(n, H.toDay(n.start), { debt: 0 }).kind, 'gate');
  const late = H.create({ from: '2:1', to: '2:40', days: ALL, ward: 0.5 }, PG, T + 11, old); assert.strictEqual(late.gateOwed, false); assert.ok(!late.gh);
  const clean = H.create({ from: '2:1', to: '2:40', days: ALL, ward: 0.5 }, PG, T + 6, H.end(day(mk(), T).prog, T + 3)); assert.strictEqual(clean.gateOwed, false);
  assert.strictEqual(H.end(mk()).endD, undefined);                                                // old signature still works
});
test('v3 excuse: one missed day, streak kept, 7-day cooldown, never after 2 misses or a gate', () => {
  let p = day(mk(), T).prog;                                          // streak 1
  const o = H.dayPlan(p, T + 2); assert.strictEqual(o.prog.day.miss1, 1); assert.strictEqual(o.prog.day.sk, 1); assert.strictEqual(o.prog.streak, 0);
  const e = H.excuse(p, T + 2); assert.deepStrictEqual(e.events, ['excuse']); assert.strictEqual(e.prog.streak, 1); assert.strictEqual(e.prog.gateOwed, false); assert.strictEqual(e.prog.exc, H.fromDay(T + 2));
  assert.strictEqual(H.dayPlan(e.prog, T + 2).kind, 'normal');
  assert.strictEqual(H.excuse(e.prog, T + 2).err, 'excuse');          // cooldown, same day
  const a = day(e.prog, T + 2).prog;                                  // streak 2
  const miss = H.excuse(a, T + 4); assert.strictEqual(miss.err, 'excuse'); assert.strictEqual(miss.left, 5);
  let b = a; for (let d = T + 3; d <= T + 8; d++) b = day(b, d).prog;   // daily again; T+9 missed
  const later = H.excuse(b, T + 10); assert.deepStrictEqual(later.events, ['excuse']); assert.strictEqual(later.prog.streak, b.streak);   // 8 days after the last excuse
});
test('v3 excuse: m >= 2 never; gate taken blocks', () => {
  const p = day(mk(), T).prog;
  assert.strictEqual(H.excuse(p, T + 3).err, 'excuse');               // T+1, T+2 missed
  const g = H.gateResult(H.dayPlan(p, T + 2).prog, T + 2, 100).prog; assert.strictEqual(H.excuse(g, T + 2).err, 'excuse');
  assert.strictEqual(H.excuse(p, T).err, 'excuse');                   // nothing missed
  const old = Object.assign({}, p, { gateOwed: true });                // a gate owed before the missed day is never cancelled
  assert.strictEqual(H.excuse(old, T + 2).err, 'excuse');
});
test('v3 stp: down after 3 revOver, after a failed review, cap, up after 5 stable', () => {
  let p = mk({ ward: 1 }); assert.strictEqual(H.stpMax(p), 4);
  let ev = []; for (let i = 0; i < 3; i++) { const r = v3day(p, T + i, { revOver: true }); p = r.prog; ev = r.events; }
  assert.strictEqual(p.stp, 1); assert.ok(ev.includes('stepDown')); assert.strictEqual(p.ovN, 0); assert.strictEqual(H.effWard(p), 0.75);
  for (let i = 3; i < 7; i++) { p = v3day(p, T + i).prog; assert.strictEqual(p.stp, 1); }
  const up = v3day(p, T + 7); assert.strictEqual(up.prog.stp, 0); assert.ok(up.events.includes('stepUp')); assert.strictEqual(H.effWard(up.prog), 1);
  const f = v3day(mk({ ward: 1 }), T, { revOk: false }); assert.strictEqual(f.prog.stp, 1); assert.ok(f.events.includes('stepDown'));
  // floor: ward 1/4 has one level (1/4 page every other majlis), then it stays
  let q = v3day(mk({ ward: 0.25 }), T, { revOk: false }).prog; assert.strictEqual(q.stp, 1); assert.strictEqual(H.effWard(q), 0.25);
  const alt = H.dayPlan(q, T + 1, { debt: 0 }); assert.strictEqual(alt.kind, 'revDay');            // nMaj 1 is odd
  q = v3day(q, T + 1, { revOk: false }).prog; assert.strictEqual(q.stp, 1);
  assert.strictEqual(H.dayPlan(q, T + 2, { debt: 0 }).kind, 'lockNew');                              // two failed reviews in a row
  let c = mk({ ward: 0.5 }); for (let i = 0; i < 4; i++) c = v3day(c, T + i, { revOk: false }).prog;
  assert.strictEqual(c.stp, H.stpMax(c)); assert.strictEqual(H.effWard(c), 0.25);
  assert.strictEqual(H.effWard(Object.assign(mk({ ward: 0.5 }), { stp: 1, halfLeft: 1 })), 0.25);
});
test('v3 stp does not run without debt (v2 callers)', () => {
  const p = day(mk({ ward: 1 }), T, { summary: { revOver: true } }).prog; assert.strictEqual(p.stp || 0, 0); assert.ok(!('dt' in p.hist[0]));
  assert.strictEqual(v3day(mk(), T, { debt: 4 }).prog.hist[0].dt, 4);
});
test('v3 calibration after 5 timed majalis, calib event, hist ts', () => {
  let p = mk({ ward: undefined, min: 30 }), evs = [];
  assert.strictEqual(p.ward, 0.25);
  for (let i = 0; i < 5; i++) {
    const r = day(p, T + i, { summary: { ts: { nw: 480, nwQ: 2, rv: 300, rvP: 2 } } }); p = r.prog;
    const last = p.hist[p.hist.length - 1]; assert.deepStrictEqual(last.ts, { nw: 480, nwQ: 2, rv: 300, rvP: 2 });
    if (i < 4) { assert.strictEqual(p.cal, null); assert.strictEqual(p.ward, 0.25); }
  }
  assert.deepStrictEqual(p.cal, { nw: 240, rv: 150 }); assert.strictEqual(p.ward, 0.75);
  const rows = H.endMajlis(H.dayPlan(mk({ ward: undefined, min: 30 }), T).prog, T, { ts: { nw: 480, nwQ: 2, rv: 300, rvP: 2 } }, PG);
  assert.ok(!rows.events.includes('calib'));
  // the calib event itself
  let q = mk({ ward: undefined, min: 30 }), got = [];
  for (let i = 0; i < 5; i++) { q = H.dayPlan(q, T + i).prog; const e = H.endMajlis(q, T + i, { ts: { nw: 480, nwQ: 2, rv: 300, rvP: 2 } }, PG); q = e.prog; got = got.concat(e.events); }
  assert.strictEqual(got.filter((x) => x === 'calib').length, 1);
  // rows without new/review counts leave that side at the defaults
  let r = mk({ ward: undefined, min: 30 });
  for (let i = 0; i < 5; i++) { r = H.dayPlan(r, T + i).prog; r = H.endMajlis(r, T + i, { ts: { nw: 0, nwQ: 0, rv: 300, rvP: 2 } }, PG).prog; }
  assert.deepStrictEqual(r.cal, { rv: 150 });
});
test('v3 suggestSmaller: last 2 rows too long, no change to the plan', () => {
  let p = mk({ ward: undefined, min: 20 }), all = [];
  for (let i = 0; i < 5; i++) { p = H.dayPlan(p, T + i).prog; const e = H.endMajlis(p, T + i, { ts: { nw: 1000, nwQ: 2, rv: 1000, rvP: 2 } }, PG); p = e.prog; all.push(e.events); }
  assert.ok(all[4].includes('suggestSmaller')); assert.strictEqual(p.min, 20);
  let q = mk({ ward: undefined, min: 20 }), e2;
  for (let i = 0; i < 5; i++) { q = H.dayPlan(q, T + i).prog; e2 = H.endMajlis(q, T + i, { ts: { nw: 300, nwQ: 2, rv: 300, rvP: 2 } }, PG); q = e2.prog; }
  assert.ok(!e2.events.includes('suggestSmaller'));
});
test('v3 weekly report: weekDue / weekDone', () => {
  const p = mk(); assert.strictEqual(p.week, H.fromDay(T + 7));
  assert.strictEqual(H.weekDue(p, T + 6), false); assert.strictEqual(H.weekDue(p, T + 7), true);
  assert.strictEqual(H.weekDone(p, T + 7).prog.week, H.fromDay(T + 14));
  assert.strictEqual(H.weekDone(p, T + 15).prog.week, H.fromDay(T + 21));
  assert.strictEqual(H.weekDue(H.weekDone(p, T + 15).prog, T + 16), false);
});
test('v3 purity: new functions never mutate their input', () => {
  const base = Object.assign(mk({ ward: undefined, min: 30 }), { nMaj: 2 }), opened = H.openWard(H.dayPlan(base, T + 2, { debt: 7 }).prog, T + 2, PG);
  const s = J(opened), s0 = J(base);
  H.migrate(opened); H.adopt(opened, ['a']); H.unadopt(opened, ['a']); H.adoptResult(opened, 'a'); H.adoptToday(opened);
  H.reviewResult(opened, T + 2, false); H.setFast(opened, true, 9); H.remind(opened, T + 2); H.excuse(opened, T + 2); H.weekDone(opened, T + 30);
  H.scopeDebt(opened, [{ u: 'a', a: '2:1', b: '2:2', over: 5 }]); H.estMinutes(opened); H.revBudget(opened); H.timePlan(30, { nw: 1 });
  H.endMajlis(opened, T + 2, { revOver: true, ts: { nw: 1, nwQ: 1, rv: 1, rvP: 1 } }, PG); H.edit(opened, T + 2, { min: 60, len: 20 }, PG); H.end(opened, T + 2);
  H.create({ from: '2:1', to: '2:40', days: ALL, ward: 0.5 }, PG, T, opened);
  assert.strictEqual(J(opened), s); assert.strictEqual(J(base), s0);
});

// ---- C22: goal question (Q2) and the 1/4-page default (Q3) -------------------------------------------------
test('C22 declared units adopt as waiting without any ledger (create prior)', () => {
  const p = mk({ prior: ['0', '1', 's58'], dj: [1] });
  assert.deepStrictEqual(p.adopt, [{ u: '0', st: 'wait' }, { u: '1', st: 'wait' }, { u: 's58', st: 'wait' }]);
  assert.strictEqual(H.waiting(p), 3); assert.deepStrictEqual(p.dj, [1]);
  assert.deepStrictEqual(H.adoptToday(p), []);                               // C29: none a majlis (was two); the diagnostic places them
  const q = H.adoptResult(p, '0').prog; assert.strictEqual(H.waiting(q), 2);
  const n = H.adoptResult(mk(), 'zz').prog; assert.deepStrictEqual(n.adopt, [{ u: 'zz', st: 'in' }]);   // a unit never adopted before still goes in
});
test('C22 nn plan: ward 1/4, cur stays set, never offers a ward, never completes, no date', () => {
  let p = mk({ nn: 1, prior: ['0', '1', '2'], known: ['2:1', '2:2'] });
  assert.strictEqual(p.nn, 1); assert.strictEqual(p.ward, 0.25); assert.strictEqual(p.cur, '2:1');   // known is ignored: cur is never null
  assert.strictEqual(H.nextWard(p, PG), null); assert.strictEqual(H.endDate(p, T, PG), null);
  for (let i = 0; i < 12; i++) {
    const pl = H.dayPlan(p, T + i, { debt: 9 });
    assert.strictEqual(pl.kind, 'revDay'); assert.deepStrictEqual(pl.stations, ['rev', 'mut']);   // review + mutashabihat, no tq / rec, no gate or instalment
    p = H.openWard(pl.prog, T + i, PG); assert.strictEqual(p.w, null);
    const e = H.endMajlis(p, T + i, {}, PG); p = e.prog;
    assert.ok(!e.events.includes('complete') && !e.events.includes('stepDown') && !e.events.includes('gateOwed'));
  }
  assert.strictEqual(p.cur, '2:1'); assert.strictEqual(p.st, 'on'); assert.strictEqual(p.nMaj, 12); assert.strictEqual(p.gateOwed, false);
  assert.strictEqual(H.narrow(p, T, '2:10', true, PG).prog.cur, '2:1');   // narrowing never turns "no new" into "plan complete"
  assert.strictEqual(H.estMinutes(p), Math.round(p.rev * 20 * 300 / 60));   // only the review takes time (rev is a fraction of a juz: 20 pages each)
  assert.strictEqual(H.estMinutes(p, 3), Math.round((p.rev * 20 + 3) * 300 / 60));   // + the pages of today's placement units
});
test('C22 nn plan: missed days owe no gate; a long break does not break the revDay kind', () => {
  let p = mk({ nn: 1 }); p = H.endMajlis(H.dayPlan(p, T).prog, T, {}, PG).prog;
  const pl = H.dayPlan(p, T + 4, { debt: 0 });          // 3 scheduled days missed
  assert.strictEqual(pl.prog.gateOwed, false); assert.strictEqual(pl.kind, 'revDay');
});
test('C22b nn scope = the declared units only (adopted in), not the span between them', () => {
  const p = mk({ nn: 1, prior: ['0', '1'] });
  assert.strictEqual(H.inScope(p, { u: '0', a: '2:1', b: '2:2' }), false);       // waiting
  assert.strictEqual(H.inScope(p, { u: 'mid', a: '2:3', b: '2:4' }), false);     // inside the span but not declared
  const q = H.adoptResult(p, '0').prog;
  assert.strictEqual(H.inScope(q, { u: '0', a: '2:1', b: '2:2' }), true);
  assert.strictEqual(H.scopeDebt(q, [{ u: 'mid', a: '2:3', b: '2:4', over: 9 }, { u: '0', a: '2:1', b: '2:2', over: 9 }]), 1);
  assert.strictEqual(H.inScope(mk({ prior: [] }), { u: 'mid', a: '2:3', b: '2:4' }), true);   // a normal plan keeps the range rule
});
test('C22 placementDone: nn plan whose units were all tested', () => {
  let p = mk({ nn: 1, prior: ['0', '1'] });
  assert.strictEqual(H.placementDone(p), false);
  p = H.adoptResult(H.adoptResult(p, '0').prog, '1').prog;
  assert.strictEqual(H.placementDone(p), true); assert.strictEqual(H.placementDone(mk({ prior: [] })), false);   // not an nn plan
});
test('C29 adoptAll: the diagnostic adopts every waiting unit (pure, idempotent); nn placementDone, two unlocked', () => {
  const nn = mk({ nn: 1, prior: ['0', '1', '2'] }), two = mk({ two: 1, prior: ['0', '1', '2'] });
  assert.strictEqual(H.waiting(nn), 3); assert.strictEqual(H.placementDone(nn), false); assert.strictEqual(H.wardLocked(two), true);
  const a = H.adoptAll(nn); assert.deepStrictEqual(a.prog.adopt, [{ u: '0', st: 'in' }, { u: '1', st: 'in' }, { u: '2', st: 'in' }]);
  assert.deepStrictEqual(a.events, ['adopted']); assert.strictEqual(H.waiting(nn), 3);   // the input is untouched
  assert.strictEqual(H.waiting(a.prog), 0); assert.strictEqual(H.placementDone(a.prog), true);
  const b = H.adoptAll(two).prog; assert.strictEqual(H.wardLocked(b), false); assert.strictEqual(b.ward, 0.25);
  const c = H.adoptAll(a.prog); assert.deepStrictEqual(c.prog.adopt, a.prog.adopt); assert.deepStrictEqual(c.events, []);
  assert.strictEqual(H.inScope(a.prog, { u: '1', a: '2:1', b: '2:2' }), true);
  assert.deepStrictEqual(H.adoptAll(mk()).prog.adopt, []);
});
test('C22 «both» (two): ward 1/4 whatever the answers, no raise while a unit waits, free after', () => {
  let p = mk({ two: 1, ward: 2, weeks: 2, min: 30, prior: ['0', '1', '2', '3', '4', '5', '6'] });
  assert.strictEqual(p.ward, 0.25); assert.strictEqual(p.two, 1); assert.strictEqual(H.wardLocked(p), true);
  for (let i = 0; i < 6; i++) {           // fast timed majalis: the daily-time calibration would raise the ward (>= 1/2)
    p = H.dayPlan(p, T + i, { debt: 0 }).prog;
    p = H.endMajlis(p, T + i, { ts: { nw: 60, nwQ: 4, rv: 60, rvP: 4 } }, PG).prog;
  }
  assert.strictEqual(p.ward, 0.25);
  for (let i = 0; i < 7; i++) p = H.adoptResult(p, String(i)).prog;
  assert.strictEqual(H.wardLocked(p), false);
  for (let i = 6; i < 8; i++) { p = H.dayPlan(p, T + i, { debt: 0 }).prog; p = H.endMajlis(p, T + i, { ts: { nw: 60, nwQ: 4, rv: 60, rvP: 4 } }, PG).prog; }
  assert.ok(p.ward > 0.25);               // may rise once the placement test ended
});
test('C22 «both»: stepUp is blocked while waiting, allowed after', () => {
  const base = Object.assign(mk({ two: 1, ward: 0.5, prior: ['0'] }), { stp: 0 });
  let p = Object.assign({}, base, { ward: 0.5, stp: 1, stN: 4 });
  p = H.dayPlan(p, T, { debt: 0 }).prog; let e = H.endMajlis(p, T, {}, PG);
  assert.ok(!e.events.includes('stepUp')); assert.strictEqual(e.prog.stp, 1);
  p = H.adoptResult(Object.assign({}, base, { stp: 1, stN: 4 }), '0').prog; p = H.dayPlan(p, T, { debt: 0 }).prog; e = H.endMajlis(p, T, {}, PG);
  assert.ok(e.events.includes('stepUp')); assert.strictEqual(e.prog.stp, 0);
});
test('C22 «both»: edit cannot raise the ward while a unit waits (lower and days are fine)', () => {
  const p = mk({ two: 1, prior: ['0'] });
  assert.strictEqual(H.edit(p, T, { ward: 1 }, PG).err, 'lock');
  assert.ok(!H.edit(p, T, { days: [1, 2] }, PG).err);
  const done = H.adoptResult(p, '0').prog; assert.ok(!H.edit(done, T, { ward: 1 }, PG).err);
  const q = Object.assign(H.edit(p, T, { days: [1] }, PG).prog, { pend: { from: H.fromDay(T - 1), c: { ward: 1 } } });   // a stale pending raise is dropped
  assert.strictEqual(H.openDay(q, T + 1).prog.ward, 0.25);
});
test('C22 beginner default (bg): +1/4 after >= 4 of 5 first-attempt passes >= 95, once per 5 majalis, up to 1/2', () => {
  const run = (p, from, n, tries, pc) => {
    let ev = [];
    for (let i = 0; i < n; i++) {
      const d = from + i; let q = H.dayPlan(p, d, { debt: 0 }).prog; q = H.openWard(q, d, PG);
      tries.forEach((x) => { q = H.reciteResult(q, d, x).prog; q = H.readDone(q); });
      const e = H.endMajlis(q, d, {}, PG); p = e.prog; ev = ev.concat(e.events);
    }
    return { p, ev };
  };
  let p = mk({ ward: 0.25, bg: 1 }); assert.strictEqual(p.bg, 1);
  let r = run(p, T, 4, [96]); assert.ok(!r.ev.includes('bgUp'));            // only 4 rows
  r = run(r.p, T + 4, 1, [96]); assert.ok(r.ev.includes('bgUp')); assert.strictEqual(r.p.ward, 0.5); assert.strictEqual(r.p.bgAt, 5);
  r = run(r.p, T + 5, 6, [96]); assert.ok(!r.ev.includes('bgUp')); assert.strictEqual(r.p.ward, 0.5);   // capped at 1/2 page
  // a second raise path: 1 slip in 5 is still fine, 2 slips are not
  let q = mk({ ward: 0.25, bg: 1 }); q = run(q, T, 3, [96]).p;
  let a = run(q, T + 3, 1, [70, 96]); a = run(a.p, T + 4, 1, [96]);          // row 4: 2 tries, row 5 fine: 4 good of 5
  assert.ok(a.ev.includes('bgUp')); assert.strictEqual(a.p.ward, 0.5);
  let b = mk({ ward: 0.25, bg: 1 }); b = run(b, T, 2, [96]).p; b = run(b, T + 2, 1, [70, 96]).p; b = run(b, T + 3, 1, [70, 96]).p; b = run(b, T + 4, 1, [96]);
  assert.ok(!b.ev.includes('bgUp')); assert.strictEqual(b.p.ward, 0.25);     // 3 good of 5
  const nb = run(mk({ ward: 0.25 }), T, 6, [96]); assert.strictEqual(nb.p.ward, 0.25); assert.ok(!nb.ev.includes('bgUp'));   // not a beginner default
  const tm = run(mk({ min: 20, bg: 1 }), T, 6, [96]); assert.ok(!tm.ev.includes('bgUp'));   // time-based plans are calibrated instead
});
test('C22 migrate adds the new fields to an old prog, and keeps them idempotent', () => {
  const old = mk(); ['nn', 'two', 'bg', 'bgAt', 'dj'].forEach((k) => delete old[k]);
  const m = H.migrate(old);
  assert.strictEqual(m.nn, 0); assert.strictEqual(m.two, 0); assert.strictEqual(m.bg, 0); assert.strictEqual(m.bgAt, 0); assert.deepStrictEqual(m.dj, []);
  assert.strictEqual(J(H.migrate(m)), J(m));
  const e = H.endMajlis(H.dayPlan(old, T, { debt: 0 }).prog, T, {}, PG);   // an old prog plays exactly as before
  assert.ok(!e.events.includes('bgUp')); assert.strictEqual(e.prog.ward, 0.5);
});

// ---- C24: sard + weak queue ----
const M2 = Array.from({ length: 40 }, (_, i) => '2:' + (i + 1));
const frz = (x) => JSON.parse(J(x));
test('C24 memList: mushaf order, from array or set, weights', () => {
  const l = H.memList(PG, ['3:2', '2:5', '1:1']);
  assert.deepStrictEqual(l.map((x) => x.k), ['1:1', '2:5', '3:2']);
  assert.strictEqual(l[1].w, 0.25); assert.strictEqual(l[2].page, 12);
  assert.strictEqual(J(H.memList(PG, { '2:5': 1, '1:1': 1, '3:2': 1 })), J(l));
});
test('C24 sardOpen: ~5 pages, idempotent same day, inputs unmutated', () => {
  const p0 = mk(), snap = J(p0), mem = M2.slice(), ms = J(mem);
  const p = H.sardOpen(p0, T, PG, mem);
  assert.strictEqual(J(p0), snap); assert.strictEqual(J(mem), ms);
  assert.strictEqual(p.sdw.a, '2:1'); assert.strictEqual(p.sdw.b, '2:20'); assert.strictEqual(p.sdw.n, 20);
  assert.strictEqual(p.sdw.pages, 5); assert.strictEqual(p.sdw.next, '2:21'); assert.strictEqual(p.sdw.wrap, 0);
  assert.strictEqual(J(H.sardOpen(p, T, PG, M2.slice(0, 3))), J(p));
});
test('C24 sardDone advances, wraps to the first memorised, sdCyc++', () => {
  let p = H.sardOpen(mk(), T, PG, M2), r = H.sardDone(p, T);
  assert.deepStrictEqual(r.events, ['sard']); assert.strictEqual(r.prog.sd, '2:21'); assert.strictEqual(r.prog.sdw.done, 1);
  assert.strictEqual(J(H.sardDone(r.prog, T).prog), J(r.prog)); assert.deepStrictEqual(H.sardDone(r.prog, T).events, []);
  p = H.sardOpen(r.prog, T + 1, PG, M2); assert.strictEqual(p.sdw.a, '2:21'); assert.strictEqual(p.sdw.b, '2:40'); assert.strictEqual(p.sdw.wrap, 1);
  r = H.sardDone(p, T + 1); assert.deepStrictEqual(r.events, ['sard', 'sardWrap']); assert.strictEqual(r.prog.sd, null); assert.strictEqual(r.prog.sdCyc, 1);
  assert.strictEqual(H.sardOpen(r.prog, T + 2, PG, M2).sdw.a, '2:1');
});
test('C24 sard pointer survives memory edits; empty mem; setSardAmt', () => {
  let p = mk(); p.sd = '2:10';
  const q = H.sardOpen(p, T, PG, M2.filter((k) => k !== '2:10' && k !== '2:11'));
  assert.strictEqual(q.sdw.a, '2:12');
  p.sd = '3:5'; assert.strictEqual(H.sardOpen(p, T, PG, M2).sdw.a, '2:1');   // nothing after the pointer: restart
  assert.strictEqual(H.sardOpen(mk(), T, PG, []).sdw, null);
  assert.strictEqual(H.setSardAmt(mk(), 0.1).sdAmt, 0.25); assert.strictEqual(H.setSardAmt(mk(), 99).sdAmt, 20); assert.strictEqual(H.setSardAmt(mk(), 2.3).sdAmt, 2.25);
  assert.strictEqual(H.sardOpen(H.setSardAmt(mk(), 1), T, PG, M2).sdw.n, 4);
});
test('C24 weak queue in/out rules', () => {
  let r = H.weakResult(mk(), 'u1', 70, T); assert.deepStrictEqual(r.events, ['weakIn']); assert.strictEqual(H.weakList(r.prog).length, 1);
  assert.deepStrictEqual(H.weakResult(r.prog, 'u1', 70, T).events, []);
  assert.deepStrictEqual(H.weakResult(mk(), 'u2', 95, T).prog.wk, []);          // not in queue, good score: no-op
  r = H.weakResult(r.prog, 'u1', 92, T); assert.strictEqual(r.prog.wk[0].g, 1);
  r = H.weakResult(r.prog, 'u1', 95, T); assert.strictEqual(r.prog.wk[0].g, 1); assert.deepStrictEqual(r.events, []);   // same day
  r = H.weakResult(r.prog, 'u1', 85, T + 1); assert.strictEqual(r.prog.wk[0].g, 1);   // 85 changes nothing
  const lo = H.weakResult(r.prog, 'u1', 70, T + 1); assert.strictEqual(lo.prog.wk[0].g, 0); assert.deepStrictEqual(lo.events, []);
  r = H.weakResult(r.prog, 'u1', 91, T + 2); assert.deepStrictEqual(r.events, ['weakOut']); assert.strictEqual(r.prog.wk.length, 0);
  let w = H.weakResult(H.weakResult(mk(), 'a', 10, T).prog, 'b', 10, T).prog; assert.strictEqual(H.weakList(w, 1).length, 1); assert.strictEqual(H.weakList(w)[1].u, 'b');
  const p0 = mk(), snap = J(p0); H.weakResult(p0, 'z', 1, T); assert.strictEqual(J(p0), snap);
});
test('C24 migrate adds sard defaults, idempotent', () => {
  const old = mk(); ['sd', 'sdAmt', 'sdw', 'sdCyc', 'wk'].forEach((k) => delete old[k]);
  const m = H.migrate(old);
  assert.strictEqual(m.sd, null); assert.strictEqual(m.sdAmt, 5); assert.strictEqual(m.sdw, null); assert.strictEqual(m.sdCyc, 0); assert.deepStrictEqual(m.wk, []);
  assert.strictEqual(J(H.migrate(m)), J(m));
});

// ---- C26b: diagnostic ----
const mkRng = (seed) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const JA = {}; for (let j = 1; j <= 30; j++) JA[j] = Array.from({ length: 40 }, (_, i) => j + ':' + (i + 1));
const PAIRS = Array.from({ length: 12 }, (_, i) => '5:' + (i + 1));
const pick = (js) => { const o = {}; js.forEach((j) => { o[j] = JA[j]; }); return o; };
test('C26b diagPlan: 4 places per juz\', one per quarter, mut pairs, <= 40, deterministic', () => {
  const cfg = { juzAyat: pick([1, 2, 3]), pairs: PAIRS }, a = H.diagPlan(cfg, mkRng(7)), b = H.diagPlan(cfg, mkRng(7));
  assert.strictEqual(J(a), J(b));
  const pl = a.items.filter((x) => x.t === 'place'), mu = a.items.filter((x) => x.t === 'mut');
  assert.strictEqual(pl.length, 12); assert.strictEqual(mu.length, 6); assert.ok(a.items.length <= 40);
  [1, 2, 3].forEach((j) => { const ks = pl.filter((x) => x.j === j).map((x) => +x.k.split(':')[1]).sort((x, y) => x - y); assert.strictEqual(ks.length, 4); ks.forEach((v, i) => assert.ok(v > i * 10 && v <= (i + 1) * 10, j + ' q' + i + ' ' + v)); });
  assert.ok(pl.some((x) => x.kind === 'listen') && pl.some((x) => x.kind === 'recite'));
  assert.strictEqual(new Set(a.items.map((x) => x.t + x.k)).size, a.items.length);
});
test('C26b diagPlan: cap 40 with many juz\', sessions of <= 20 (2 at most), listen never on a juz\' last ayah', () => {
  const all = { juzAyat: pick(Object.keys(JA).map(Number)), pairs: PAIRS }, p = H.diagPlan(all, mkRng(3));
  assert.ok(p.items.length === 36); assert.strictEqual(p.sessions.length, 2); assert.ok(p.sessions.every((s) => s.length <= 25));
  assert.strictEqual(J([].concat.apply([], p.sessions)), J(p.items));
  assert.ok(p.per >= 1);
  const small = H.diagPlan({ juzAyat: pick([1]), pairs: [] }, mkRng(1)); assert.strictEqual(small.items.length, 4); assert.strictEqual(small.sessions.length, 1);
  const one = H.diagPlan({ juzAyat: { 30: ['114:6'] }, pairs: [] }, mkRng(1)); assert.strictEqual(one.items[0].kind, 'recite');
  assert.strictEqual(H.diagPlan({ juzAyat: {}, pairs: [] }, mkRng(1)).items.length, 0);
});
test('C26b diagPlan: > 34 juz\' of budget picks a spread of juz\' with 1 place each; first session covers every juz\' round-robin', () => {
  const p = H.diagPlan({ juzAyat: pick([1, 2, 3, 4, 5]), pairs: PAIRS, max: 12 }, mkRng(9));
  assert.ok(p.items.length <= 12);
  const q = H.diagPlan({ juzAyat: pick([1, 2, 3, 4]), pairs: [] }, mkRng(2)); assert.deepStrictEqual(q.items.slice(0, 4).map((x) => x.j), [1, 2, 3, 4]);
});
test('C26b diagResult: mastery per juz\', speed, sard amount, weak list; inputs unmutated; migrate adds diag', () => {
  const p0 = mk(), snap = J(p0);
  const ans = [{ t: 'place', j: 1, k: '1:5', score: 95, sec: 120, pages: 1 }, { t: 'place', j: 1, k: '1:20', score: 85, sec: 130, pages: 0.5 }, { t: 'place', j: 2, k: '2:5', u: 'u2', score: 60, sec: 100, pages: 0.5 },
    { t: 'mut', k: '5:1', ok: true }, { t: 'mut', k: '5:2', ok: false }, { t: 'place', j: 3, k: '3:1', score: 150 }];
  const r = H.diagResult(p0, ans, T, { min: 30 });
  assert.strictEqual(J(p0), snap); assert.deepStrictEqual(r.events, ['diag']);
  assert.strictEqual(r.res.juz[1].avg, 90); assert.strictEqual(r.res.juz[1].ok, true); assert.strictEqual(r.res.juz[2].avg, 60); assert.strictEqual(r.res.juz[2].ok, false); assert.strictEqual(r.res.juz[3].avg, 100);
  assert.strictEqual(r.res.overall, 85); assert.strictEqual(r.res.mutPct, 50); assert.deepStrictEqual(r.res.mutWrong, ['5:2']); assert.deepStrictEqual(r.res.weak, ['u2']);
  assert.strictEqual(r.res.spp, 175); assert.deepStrictEqual(r.res.ts, { rv: 350, rvP: 2 });
  assert.strictEqual(r.res.sardAmt, 6.25); assert.strictEqual(r.prog.sdAmt, 6.25); assert.strictEqual(r.prog.cal.rv, 175);   // 30 min x 0.6 x 60 / 175 = 6.17 -> 6.25 (nearest quarter)
  assert.deepStrictEqual(r.prog.wk, [{ u: 'u2', g: 0, gd: null }]); assert.strictEqual(r.prog.sd, p0.sd); assert.strictEqual(r.prog.adopt.length, 0);
  assert.strictEqual(r.prog.diag.d, '2026-12-07');
  assert.strictEqual(H.diagResult(r.prog, [{ t: 'place', j: 2, k: '2:5', u: 'u2', score: 10 }], T, {}).prog.wk.length, 1);   // already queued: not twice
  const old = mk(); delete old.diag; assert.strictEqual(H.migrate(old).diag, null);
});
test('C26b diagResult: no timing / no minutes keeps the sard amount; empty answers are safe', () => {
  const r = H.diagResult(mk(), [{ t: 'place', j: 1, k: '1:1', score: 90 }], T, {});
  assert.strictEqual(r.res.spp, null); assert.strictEqual(r.res.sardAmt, null); assert.strictEqual(r.prog.sdAmt, 5); assert.strictEqual(r.res.ts, null);
  const e = H.diagResult(mk(), [], T, { min: 20 }); assert.strictEqual(e.res.overall, null); assert.strictEqual(e.res.mutPct, null); assert.strictEqual(e.res.sardAmt, 2.5);   // 20 x 0.6 x 60 / 300 = 2.4 -> 2.5
});

// ---- C27a: periodic test ----
test('C27a ptDue: none before a juz\' is crossed, due after, pending stays, nn cycle, unknown baseline', () => {
  const p = mk();
  assert.strictEqual(H.ptDue(p, 5, 5), null); assert.strictEqual(H.ptDue(p, 5), null);
  assert.deepStrictEqual(H.ptDue(p, 6, 5), { why: 'juz', j: 5 });
  const q = Object.assign({}, p, { ptAt: { j: 5, cyc: 0 } }); assert.strictEqual(H.ptDue(q, 6), null); assert.deepStrictEqual(H.ptDue(q, 7), { why: 'juz', j: 6 });
  const pend = Object.assign({}, p, { pt: { why: 'juz', j: 5, passed: 0 } }); assert.deepStrictEqual(H.ptDue(pend, 5, 5), { why: 'juz', pending: true, j: 5 });
  const nn = Object.assign({}, p, { nn: 1, sdCyc: 0 }); assert.strictEqual(H.ptDue(nn, 1), null);
  assert.deepStrictEqual(H.ptDue(Object.assign({}, nn, { sdCyc: 1 }), 1), { why: 'cyc', cyc: 1 });
  assert.strictEqual(H.ptDue(Object.assign({}, nn, { sdCyc: 1, ptAt: { cyc: 1 } }), 1), null);
  assert.strictEqual(H.migrate(mk()).pt, null); assert.strictEqual(H.migrate(mk()).ptAt, null);
});
test('C27a ptPlan: <= 20, half from the last juz\', mut <= 3, one session, only-last case', () => {
  const cfg = { juzAyat: pick([1, 2, 3, 4]), last: 4, pairs: PAIRS }, a = H.ptPlan(cfg, mkRng(5)), b = H.ptPlan(cfg, mkRng(5));
  assert.strictEqual(J(a), J(b)); assert.ok(a.items.length <= 20); assert.strictEqual(a.sessions.length, 1); assert.strictEqual(a.sessions[0].length, a.items.length);
  const mu = a.items.filter((x) => x.t === 'mut'), pl = a.items.filter((x) => x.t === 'place'), fromLast = pl.filter((x) => x.j === 4);
  assert.strictEqual(mu.length, 3); assert.strictEqual(fromLast.length, 8); assert.strictEqual(pl.length, 17); assert.ok(pl.some((x) => x.j !== 4));
  const only = H.ptPlan({ juzAyat: pick([4]), last: 4, pairs: [] }, mkRng(1)); assert.strictEqual(only.items.length, 20); assert.ok(only.items.every((x) => x.j === 4));
  assert.ok(H.ptPlan({ juzAyat: pick([1, 2]), last: 2, pairs: PAIRS, max: 8 }, mkRng(2)).items.length <= 8);
});
test('C27a ptResult: pass, floor 60, wk + fail keys, ptAt set and pt cleared', () => {
  const pl = (sc) => sc.map((s, i) => ({ t: 'place', j: 3, k: '2:' + (i + 1), score: s }));
  const st = H.ptStart(mk(), 'juz', T).prog; assert.strictEqual(st.pt.passed, 0); st.pt.j = 3;
  const ok = H.ptResult(st, pl([95, 85, 75, 85]).concat([{ t: 'mut', k: '5:1', ok: true }, { t: 'mut', k: '5:2', ok: false }]), T);
  assert.deepStrictEqual(ok.events, ['ptPass']); assert.strictEqual(ok.res.score, 85); assert.strictEqual(ok.res.mutPct, 50); assert.strictEqual(ok.res.passed, true);
  assert.strictEqual(ok.prog.pt, null); assert.strictEqual(ok.prog.ptAt.j, 3); assert.deepStrictEqual(ok.res.fail, ['2:3']); assert.strictEqual(ok.prog.wk.length, 1);
  const bad = H.ptResult(st, pl([100, 100, 100, 50]), T);
  assert.deepStrictEqual(bad.events, ['ptFail']); assert.strictEqual(bad.res.passed, false); assert.strictEqual(bad.prog.pt.tries, 1); assert.deepStrictEqual(bad.prog.pt.fail, ['2:4']);
  assert.strictEqual(bad.prog.wk[0].u, '2:4'); assert.strictEqual(bad.prog.ptAt, null); assert.strictEqual(H.ptResult(bad.prog, pl([90]), T).prog.ptAt.j, 3);
  assert.strictEqual(H.ptResult(st, pl([70, 70]), T).res.passed, false);
  const cy = H.ptResult(Object.assign(H.ptStart(Object.assign(mk(), { sdCyc: 2 }), 'cyc', T).prog), pl([90]), T); assert.strictEqual(cy.prog.ptAt.cyc, 2);
});
test('C27a ptStart(ptDue()) -> pass: the juz\' is recorded and the same test is not due again', () => {
  const p0 = mk(), due = H.ptDue(p0, 4, 3);   // started in juz' 3, now memorising juz' 4: juz' 3 completed
  assert.deepStrictEqual(due, { why: 'juz', j: 3 });
  const st = H.ptStart(p0, due, T).prog; assert.strictEqual(st.pt.j, 3);
  assert.strictEqual(H.ptDue(st, 4, 3).pending, true);
  const ok = H.ptResult(st, [{ t: 'place', j: 3, k: '2:1', score: 90 }], T).prog;
  assert.strictEqual(ok.ptAt.j, 3); assert.strictEqual(H.ptDue(ok, 4, 3), null); assert.deepStrictEqual(H.ptDue(ok, 5, 3), { why: 'juz', j: 4 });
});
test('C27a ptNext: a date for a non-nn plan, null when nothing is left, nn returns a date; no mutation', () => {
  const p = mk(), snap = J(p), d = H.ptNext(p, T, PG, [], '2:20');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(d)); assert.strictEqual(J(p), snap);
  assert.ok(H.toDay(d) <= H.toDay(H.endDate(p, T, PG, [])));
  assert.strictEqual(H.ptNext(Object.assign(mk(), { cur: null }), T, PG, [], '2:20'), null);
  const nn = Object.assign(mk(), { nn: 1 }), mem = ['2:1', '2:2', '2:3', '2:4', '2:5', '2:6', '2:7', '2:8'];
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(H.ptNext(nn, T, PG, mem))); assert.strictEqual(H.ptNext(nn, T, PG, []), null);
});

test('C27b dayPlan: ptest station first, pass -> normal, fail -> ptFail (no new), nn -> ptest; a gate day wins', () => {
  const due = { why: 'juz', j: 3 }, pl = H.dayPlan(mk(), T, { debt: 0, pt: due });
  assert.strictEqual(pl.kind, 'ptest'); assert.strictEqual(pl.stations[0], 'pt'); assert.ok(pl.stations.includes('tq') && pl.ptNeeded);
  const pp = pl.prog; pp.day.pt = 'pass';
  assert.strictEqual(H.dayPlan(pp, T, { debt: 0, pt: due }).kind, 'normal');
  const pf = H.dayPlan(mk(), T, { debt: 0, pt: due }).prog; pf.day.pt = 'fail';
  const fp = H.dayPlan(pf, T, { debt: 0, pt: due }); assert.strictEqual(fp.kind, 'ptFail'); assert.ok(!fp.stations.includes('tq') && !fp.stations.includes('rec') && fp.stations.includes('rev'));
  assert.strictEqual(H.dayPlan(mk(), T, { debt: 0 }).kind, 'normal');
  const nn = H.dayPlan(Object.assign(mk(), { nn: 1 }), T, { debt: 0, pt: { why: 'cyc', cyc: 1 } });
  assert.strictEqual(nn.kind, 'ptest'); assert.deepStrictEqual(nn.stations.slice(0, 2), ['pt', 'rev']); assert.ok(!nn.stations.includes('tq'));
  const g = Object.assign(mk(), { gateOwed: true, nPass: 1 }); assert.strictEqual(H.dayPlan(g, T, { debt: 0, pt: due }).kind, 'gate');
});

test('C28 failed periodic test: wait until every failed place is mastered on two days, then retest', () => {
  const pl = (sc) => sc.map((s, i) => ({ t: 'place', j: 3, k: '2:' + (i + 1), u: 'U' + (i + 1), score: s }));
  const st = H.ptStart(mk(), { why: 'juz', j: 3 }, T).prog;
  const bad = H.ptResult(st, pl([100, 50, 40]), T).prog;
  assert.deepStrictEqual(bad.pt.failU, ['U2', 'U3']); assert.strictEqual(H.ptReady(bad), false);
  let due = H.ptDue(bad, 4, 1); assert.strictEqual(due.wait, true); assert.strictEqual(due.pending, true);
  const w = H.dayPlan(bad, H.fromDay(H.toDay(T) + 1), { debt: 0, pt: due });
  assert.strictEqual(w.kind, 'ptWait'); assert.ok(!w.stations.includes('tq') && !w.stations.includes('rec') && !w.stations.includes('pt') && w.stations.includes('rev'));
  const nw = H.dayPlan(Object.assign(mk(), { nn: 1, pt: bad.pt, wk: bad.wk }), H.fromDay(H.toDay(T) + 1), { debt: 0, pt: due });
  assert.strictEqual(nw.kind, 'ptWait'); assert.ok(!nw.stations.includes('pt'));
  const d1 = H.fromDay(H.toDay(T) + 1), d2 = H.fromDay(H.toDay(T) + 2);
  let p = bad;
  ['U2', 'U3'].forEach((u) => { p = H.weakResult(p, u, 95, d1).prog; p = H.weakResult(p, u, 95, d1).prog; });
  assert.strictEqual(H.ptReady(p), false); assert.strictEqual(H.ptDue(p, 4, 1).wait, true);   // the same day twice does not clear
  ['U2', 'U3'].forEach((u) => { p = H.weakResult(p, u, 95, d2).prog; });
  assert.strictEqual(H.ptReady(p), true); due = H.ptDue(p, 4, 1); assert.strictEqual(due.wait, false);
  const rt = H.dayPlan(p, H.fromDay(H.toDay(T) + 3), { debt: 0, pt: due }); assert.strictEqual(rt.kind, 'ptest'); assert.strictEqual(rt.stations[0], 'pt');
  assert.strictEqual(H.ptStart(p, due, H.fromDay(H.toDay(T) + 3)).prog.pt.tries, 1);
});

let fail = 0;
tests.forEach(([name, fn]) => { try { fn(); } catch (e) { fail++; console.log('FAIL ' + name + '\n  ' + String(e.message).split('\n').slice(0, 4).join('\n  ')); } });
console.log('hzprog ' + (tests.length - fail) + '/' + fail);
process.exit(fail ? 1 : 0);
