// 5.59 research: the app's own rLocal + ctcJudge (extracted from web/app.js at run time; nothing is edited) on cached pieces.
// A copy of rLocal is patched to ALSO return d/s and the heard word; its verdicts are asserted identical on every call.
// stdin jobs: {keys, T:[piece texts], variant, seed, cuts:[word index], good:[word index]}; NvBridge.ctcM is answered by Python.
const fs = require('fs'), path = require('path'), appPath = process.argv[2], app = fs.readFileSync(appPath, 'utf8');
const grab = n => { const i = app.indexOf('function ' + n + '('); if (i < 0) throw n; let d = 0; for (let k = app.indexOf('{', i); k < app.length; k++) { if (app[k] === '{') d++; else if (app[k] === '}' && --d === 0) return app.slice(i, k + 1); } };
const line = re => (app.match(re) || [''])[0];
const Q = new Function('window', fs.readFileSync(path.join(path.dirname(appPath), 'quran-data.js'), 'utf8') + ';return typeof QURAN!=="undefined"?QURAN:window.QURAN')({});
const rep = (s, a, b) => { if (s.split(a).length !== 2) throw 'patch: ' + a; return s.replace(a, () => b); };
let X = rep(grab('rLocal'), 'function rLocal(', 'function rLocalX(');
X = rep(X, 'var v = {}, sw = {}, ps = {}, a = bi;', 'var info = {}, v = {}, sw = {}, ps = {}, a = bi;');
X = rep(X, 'if (b === "d") { v[i - 1] = 0; i--; }', 'if (b === "d") { info[i - 1] = { t: "d" }; v[i - 1] = 0; i--; }');
X = rep(X, 'else if (b === "j") { v[i - 1] = 1; i--; j -= 2; }', 'else if (b === "j") { info[i - 1] = { t: "m", j0: j - 2, j1: j - 1 }; v[i - 1] = 1; i--; j -= 2; }');
X = rep(X, 'v[i - 1] = b === "m" ? 1 : 0;', 'v[i - 1] = b === "m" ? 1 : 0; info[i - 1] = { t: b === "m" ? "m" : "s", j0: j - 1, j1: j - 1 };');
X = rep(X, 'return { v: v, a: a, b: bi, sw: sw, ps: ps };', 'return { v: v, a: a, b: bi, sw: sw, ps: ps, info: info };');
let buf = ''; const chunk = Buffer.alloc(1 << 16);
const read = () => { let i; while ((i = buf.indexOf('\n')) < 0) { const n = fs.readSync(0, chunk); if (!n) process.exit(0); buf += chunk.toString('latin1', 0, n); } const l = buf.slice(0, i); buf = buf.slice(i + 1); return JSON.parse(l); };
const send = o => fs.writeSync(1, JSON.stringify(o).replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '\n');
const window = { NvBridge: { ctc: 1, ctcM: (s, u) => { send({ ask: [s, JSON.parse(u)] }); return JSON.stringify(read()); } } };
const names = ['norm', 'rSkel', 'rSkelP', 'rPN', 'rSim0', 'rSimOf', 'rSim', 'rSame', 'rLocal', 'ctcUnits', 'rWords', 'ctcJudge', 'wordsBefore', 'ctcUnitOf', 'ctcBack', 'ctcOwn'];
const src = names.map(grab).map(s => s.replace(/^function rWords\(/, 'function rWords0(').replace(/^function ctcUnits\(/, 'function ctcUnits0(').replace(/^(function ctcUnits0[\s\S]*)$/, m => m.split('rWords(k)').join('rWords0(k)'))).join(';\n')
  + ';function rWords(k){return OV.m[k]?OV.m[k].map(function(e){return e[0]}):rWords0(k)};function ctcUnits(k){return OV.m[k]?OV.m[k].map(function(e){return [e[1],e[2]]}):ctcUnits0(k)};' + X;
const OV = { m: {} };
const F = new Function('Q', 'window', 'NvBridge', 'OV', 'var CTCU={},rSimC=Object.create(null),rSimN=0,Mic={cur:"nv"},CTC_UNSURE=1,asrStat=function(){},ctcReady=function(){return true};' + [line(/^\s*var CTC_BACK = .*$/m), line(/^\s*var R_PAIRS = .*$/m), line(/^\s*var R_PS = .*$/m), line(/^\s*var R_SAD = .*$/m), src].join(';\n') + ';return {reset:function(){ctcPrev=null;CTCU={}},rLocalX:rLocalX,rWords0:rWords0,ctcUnits0:ctcUnits0,' + names.join(',') + '}')(Q, window, window.NvBridge, OV);

const entries = k => { const w = F.rWords0(k), u = F.ctcUnits0(k); return w.map((x, i) => [x, u[i] ? u[i][0] : F.norm(x).replace(/ /g, ''), u[i] ? u[i][1] : 'x' + i]); };
const alone = (es, i) => es.filter(e => e[2] === es[i][2]).length === 1;
// vocabulary: every Quran word with its own simple word
const VOC = [], seen = new Set(), REAL = new Set(), byLen = {}, byT = {};
for (let s = 1; s <= 114; s++) for (let a = 1; a <= Q.s[s - 1][3]; a++) {
  const es = entries(s + ':' + a); es.forEach((e, i) => { const k = F.rSkel(e[0]); REAL.add(k); REAL.add(F.rSkel(e[1])); if (!alone(es, i) || !k || seen.has(e[1])) return; seen.add(e[1]); const o = { w: e[0], t: e[1], k }; VOC.push(o); (byLen[k.length] = byLen[k.length] || []).push(o); (byT[o.t.length] = byT[o.t.length] || []).push(o); });
  Q.q[s - 1][a - 1].split(' ').forEach(w => { if (F.norm(w)) REAL.add(F.rSkel(w)); });
}
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const sim = (heard, exp) => F.rSim(F.rSkelP(heard), F.rSkelP(exp));
const ham1 = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++d > 1) return false; return d === 1; };

const PAIRS = new Set('ضد صس حه قك ذز ثس ظض طت'.split(' ').flatMap(p => [p, p[1] + p[0]]));
const cls = (a, b) => { const i = [...a].findIndex((c, k) => c !== b[k]); return PAIRS.has(a[i] + b[i]) ? 'pair' : i === 0 ? 'first' : 'inner'; };
function build(job) {
  const rnd = rng(job.seed), pick = a => a[Math.floor(rnd() * a.length)], M = {}, label = {};
  let keys = job.keys.filter(k => (Q.t[k.split(':')[0] - 1] || [])[k.split(':')[1] - 1]);
  keys.forEach(k => M[k] = entries(k));
  const flat = () => { const out = []; keys.forEach((k, n) => M[k].forEach((e, i) => out.push({ k, n, i, e }))); return out; };
  const v = job.variant;
  if (v === 'ayah') {
    const pairs = []; for (let n = 1; n + 1 < keys.length; n += 4) pairs.push(n);
    pairs.forEach(n => { const t = keys[n]; keys[n] = keys[n + 1]; keys[n + 1] = t; });
    flat().forEach((x, f) => { if (pairs.some(n => x.n === n || x.n === n + 1)) label[f] = 'order-ayah'; });
  } else if (v !== 'clean' && v !== 'omit') {
    let next = 3 + Math.floor(rnd() * 8), added = 0;
    const orig = flat();
    for (let p = 0; p < orig.length; p++) {
      if (p < next) continue;
      const { k, i } = orig[p], es = M[k], at = v === 'ins' ? i : es.findIndex(e => e === orig[p].e); if (at < 0) continue;
      const e = es[at], sk = e && F.rSkel(e[0]);
      if (v === 'ins') {
        // inside the ayah, between two words of different groups
        const n = keys.indexOf(k), nb = keys[n + 1] || keys[n - 1], j = es.findIndex(x => x === orig[p].e); if (!nb || j < 1 || es[j - 1][2] === es[j][2]) continue;
        const c = pick(entries(nb)); const ck = F.rSkel(c[0]); if (!ck || ck === F.rSkel(es[j][0]) || ck === F.rSkel(es[j - 1][0])) continue;
        es.splice(j, 0, [c[0], c[1], 'ins' + (added++)]); es[j].lab = 'omit-text';
      } else if (v === 'sub' || v === 'letter' || v === 'pair') {
        if (!alone(es, at) || !sk || sk.length < 3) continue;
        let c;
        if (v === 'sub') { const pool = [].concat(byLen[sk.length - 1] || [], byLen[sk.length] || [], byLen[sk.length + 1] || []); for (let t = 0; t < 50 && !c; t++) { const x = pick(pool); if (x.k !== sk && !(x.t.length === e[1].length && ham1(x.t, e[1]))) c = x; } }
        else { const pool = (byT[e[1].length] || []).filter(x => x.k !== sk && ham1(x.t, e[1])); const cl = ['pair', 'first', 'inner'].filter(z => (z === 'pair') === (v === 'pair')).map(z => pool.filter(x => cls(e[1], x.t) === z)).filter(a => a.length); c = cl.length ? pick(pick(cl)) : null; }
        if (!c) continue;
        es[at] = [c.w, c.t, 'rep' + p]; es[at].lab = v === 'sub' ? 'sub' : 'letter-' + cls(e[1], c.t);
      } else if (v === 'order') {
        if (at + 1 >= es.length || !alone(es, at) || !alone(es, at + 1) || F.rSkel(es[at][0]) === F.rSkel(es[at + 1][0])) continue;
        const a = es[at].slice(), b = es[at + 1].slice(); a[2] = 'o' + p; b[2] = 'o' + (p + 1); a.lab = b.lab = 'order-word'; es[at] = b; es[at + 1] = a;
      }
      next = p + (v === 'pair' ? 6 : 10 + Math.floor(rnd() * 11));
    }
    flat().forEach((x, f) => { if (x.e.lab) label[f] = x.e.lab; });
  }
  if (v === 'omit') job.good.forEach(i => label[i] = 'omit-audio');
  return { keys, M, label };
}

const skel = s => F.rSkel(s);
for (;;) {
  const job = read(); OV.m = {}; F.reset(); const { keys: ks, M, label } = build(job); OV.m = M;
  const keys = [], E = [], W = [];
  ks.forEach(k => F.rWords(k).forEach((w, i) => { keys.push(k + ':' + i); E.push(F.rSkelP(w)); W.push(w); }));
  let p0 = 0; const V = {}, I = {};
  job.T.forEach((t, n) => {
    window.nvSeq = n; if (!t) return; const lo = Math.max(0, p0 - 60), hi = p0 + 90, raw = F.norm(t).split(' ').filter(Boolean), H = raw.map(F.rSkelP), Es = E.slice(lo, hi);
    const r = F.rLocal(H, Es, p0 - lo), rx = F.rLocalX(H, Es, p0 - lo);
    const core = o => o && JSON.stringify([o.v, o.a, o.b, o.sw, o.ps]); if (core(r) !== core(rx)) throw 'verdicts differ';
    if (!r) return;
    F.ctcJudge(r, i => keys[lo + i], Math.min(hi, keys.length) - lo, false);
    for (const x in r.v) { const i = +x + lo; if (V[i] !== 1) { V[i] = r.v[x]; const f = rx.info[x]; I[i] = f ? { t: f.t, j0: f.j0, j1: f.j1, sw: r.sw && r.sw[x] ? 1 : 0, ps: r.ps && r.ps[x] ? 1 : 0, n, H, raw } : null; } }
    p0 = r.b + lo;
  });
  const out = [], cut = new Set(job.variant === 'omit' ? job.cuts : []), lab = Object.keys(label).map(Number);
  for (let i = 0; i < E.length; i++) {
    const L = label[i] || null, v = V[i] === undefined ? null : V[i];
    if (!L && cut.has(i)) continue;                                        // an unconfirmed cut: neither an error nor a right word
    const near = lab.some(j => Math.abs(j - i) <= 2) || (job.variant === 'omit' && job.cuts.some(j => Math.abs(j - i) <= 2));
    const o = { i, L, v, near: !L && near ? 1 : 0 };
    const f = I[i];
    if (f && (v === 0 || v === 2)) {
      o.t = f.t; o.sw = f.sw; o.ps = f.ps; o.e = skel(W[i]); o.ew = W[i]; const ky = keys[i].split(':'), u = F.ctcUnits(ky[0] + ':' + ky[1])[+ky[2]]; o.eu = u ? u[0] : F.norm(W[i]);
      if (f.t === 's') { o.hw = f.raw[f.j0]; o.h = skel(o.hw); o.real = REAL.has(o.h) ? 1 : 0; const a = i ? skel(W[i - 1]) : '', b = i + 1 < E.length ? skel(W[i + 1]) : ''; o.frag = o.h && (a.indexOf(o.h) >= 0 || b.indexOf(o.h) >= 0 || (a.length >= 3 && o.h.indexOf(a) >= 0) || (b.length >= 3 && o.h.indexOf(b) >= 0)) ? 1 : 0; }
      o.nb = V[i - 1] === 1 && V[i + 1] === 1 ? 1 : 0;
      const p = I[i - 1], q = I[i + 1];                                     // heard words between the two neighbours (same piece only)
      o.spare = p && q && p.n === f.n && q.n === f.n && p.j1 !== undefined && q.j0 !== undefined ? (q.j0 - p.j1 - 1 > (f.t === 's' ? 1 : 0) ? 1 : 0) : null;
      let ord = 0;
      for (const [x, y] of [[i, i + 1], [i - 1, i]]) if (x >= 0 && y < E.length && !F.rSame(E[x], E[y])) for (let h = 0; h + 1 < f.H.length; h++) if (F.rSame(f.H[h], E[y]) && F.rSame(f.H[h + 1], E[x])) ord = 1;
      o.ord = ord;
    }
    out.push(o);
  }
  send({ done: out });
}
