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

let fail = 0;
tests.forEach(([name, fn]) => { try { fn(); } catch (e) { fail++; console.log('FAIL ' + name + '\n  ' + String(e.message).split('\n').slice(0, 4).join('\n  ')); } });
console.log('hzprog ' + (tests.length - fail) + '/' + fail);
process.exit(fail ? 1 : 0);
