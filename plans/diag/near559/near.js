// Words taken as right only because they are NEAR the expected one (rSim 1, other letters): what does the sound (CTC margin) say about them? The app's own functions (web/app.js).
// in: {"keys","T","swap":{index: word}}  out: {"ask":[seq,units]}..., {"R":[[index, verdict, near, margin]]}; a swap puts a near word of the Quran in place of the expected one (= the reader said another word)
var fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '../boundary558/appjudge.js'), 'utf8').split('for (;;) {')[0]; (0, eval)('var require0;'); globalThis.require = require; globalThis.__dirname = __dirname; (0, eval)(src.replace(/^const /gm, 'var ').replace(/^let /gm, 'var ').replace(/; let app/, '; var app'));
var ALL = {}; Q.t.forEach(s => s.forEach(a => a.split(' ').forEach(w => { if (F.norm(w).length > 2) ALL[F.norm(w)] = w; }))); var VOC = Object.values(ALL), bare = w => F.rSkel(w), near = {};
var pick = w => near[w] || (near[w] = VOC.filter(v => bare(v) !== bare(w) && F.rSim(F.rSkelP(v), F.rSkelP(w)) === 1));
for (;;) { const job = read(), keys = [], E = [], W = []; F.reset(); let p0 = 0; const R = [];
  if (job.voc) { send({ near: job.voc.map(w => { const c = pick(w); return c.length ? c[job.r % c.length] : null; }) }); continue; }
  job.keys.filter(k => (Q.t[k.split(':')[0] - 1] || [])[k.split(':')[1] - 1]).forEach(k => F.rWords(k).forEach((w, i) => { const x = (job.swap || {})[keys.length] || w; keys.push(k + ':' + i); W.push(x); E.push(F.rSkelP(x)); }));
  const unit = i => { if (job.swap && job.swap[i]) return F.norm(job.swap[i]); const p = keys[i].split(':'), u = F.ctcUnits(p[0] + ':' + p[1])[+p[2]]; return u && u[0]; }, seen = {};
  job.T.forEach((t, n) => { window.nvSeq = n; if (!t) return; const lo = Math.max(0, p0 - 60), hi = p0 + 90, H = F.norm(t).split(' ').filter(Boolean), r = F.rLocal(H.map(F.rSkelP), E.slice(lo, hi), p0 - lo); if (!r) return;
    const at = [], us = []; for (let i = r.a; i < r.b; i++) { const u = unit(i + lo); if (u) { at.push(i); us.push(u); } } const B = H.map(bare), J = B.concat(B.slice(1).map((x, i) => B[i] + x)); let m = null;
    at.forEach((i, q) => { const nr = r.v[i] === 1 && J.indexOf(bare(W[i + lo])) < 0; if (nr && !m) m = JSON.parse(window.NvBridge.ctcM(n, JSON.stringify(us))); seen[i + lo] = [i + lo, r.v[i], nr ? 1 : 0, nr ? m[q] : null, W[i + lo], t]; }); p0 = r.b + lo; });
  send({ R: Object.values(seen), W }); }
