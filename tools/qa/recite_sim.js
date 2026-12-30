// 5.11 G7: recitation following, simulated — pieces fed through window.onRecite the way NvAsr sends them (a partial =
// the words so far of the piece being heard, then the final). Scenarios: A page turns on a partial at its last word,
// B misheard last word + next page heard -> turns anyway, D a line opens past a misheard word, C reading mode turns at
// the last printed word of an ayah that runs over the page (Shamarly), E reading mode finds a jump after 4 misses,
// F landscape follow, G vertical hifz hides the pages ahead, H decode time reaches the stats.
// Usage: node recite_sim.js [out.json]   (also run from ui.js, group «نسخة 5.11»)
// Sprint 2 #48: a map box tap opens the mushaf; the long-press dialog (hzPick) is gone (5.26 #47), so the whole-page test starts through window.hifzTestPages
const W = require('url').pathToFileURL((process.env.QK_WEB || require('path').resolve(__dirname, '../../web')) + '/index.html').href;
async function run(b) {
  const out = {};
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.QA_NOFS = true; window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
  await p.goto(W); await p.evaluate(() => { localStorage.setItem('q.edition', '"kfgqpc"'); localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.micTips', '1'); localStorage.setItem('q.flip', 'false'); localStorage.removeItem('q.hifzFlip'); }); await p.reload(); await p.waitForTimeout(900);
  const ev = (f, a) => p.evaluate(f, a), wait = ms => p.waitForTimeout(ms), go = async (h, ms = 800) => { await ev(h => { location.hash = h; }, h); await wait(ms); };
  // page facts from the edition data: ayat with a rect on page n, and whether the last one runs on to n+1
  const facts = n => ev(n => { const Q = window.QURAN, it = [];
    for (let s = 1; s <= 114; s++) for (let a = 1; a <= Q.s[s - 1][3]; a++) { const r = Q.r[s - 1] && Q.r[s - 1][a - 1]; if (r && r.some(b => b[0] === n)) it.push([s, a, r.some(b => b[0] === n + 1)]); }
    const words = (s, a) => Q.t[s - 1][a - 1].split(' ').filter(w => /[\u0621-\u064A\u0671]/.test(w));
    return { it, w: it.map(([s, a]) => words(s, a)) }; }, n);
  const say = (t, k) => ev(([t, k]) => window.onRecite(t, k), [t, k]);
  // find a page whose last ayah ends on it, and one whose last ayah runs over
  let whole = null, split = null;
  for (let n = 100; n < 200 && (!whole || !split); n++) { const f = await facts(n); const last = f.it[f.it.length - 1]; if (!last[2] && !whole && f.it.length >= 3 && !f.it[0][2]) whole = n; if (last[2] && !split && f.w[f.w.length - 1].length >= 8) split = n; }
  out.pages = { whole, split };

  // A) recite: the page turns on a PARTIAL at its last word
  // (S, A) given: the test starts at that ayah (5.54 A5: reciting from mid-page over hidden ayat is a jump ahead and judges nothing)
  const startTest = async (n, S, A) => { await go('#/hifzmap', 700); await ev(([n, S, A]) => { if (S) return window.hifzTestPages(S, A); const s = window.QURAN.p.findIndex(a => a.includes(+n)) + 1, i = window.QURAN.p[s - 1].indexOf(+n); window.hifzTestPages(s, i < 0 ? 1 : i + 1); }, [n, S, A]); await wait(1300); await p.click('#hifzBar [data-c="mic"]'); await wait(200); await say('', 'state:listening'); };
  // Sprint 2 #43: ✕ now saves the results (summary dialog / cheer), so those are dismissed here like ui.js does
  const stopTest = () => ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
  {
    const f = await facts(whole); await startTest(whole);
    const own = f.it.map((x, i) => [x, f.w[i]]).filter(([x]) => x[0] * 1000 + x[1] >= f.it[0][0] * 1000 + f.it[0][1]);
    const all = own.flatMap(([, w]) => w); const half = all.slice(0, Math.floor(all.length / 2));
    await say(half.join(' '), 'partial'); await wait(100);
    const t0 = Date.now(); await say(all.join(' '), 'partial');
    let h = ''; for (let i = 0; i < 40; i++) { h = await ev(() => location.hash); if (h.startsWith('#/p/' + (whole + 1))) break; await wait(25); }
    out.A = { hash: h, ms: Date.now() - t0, want: '#/p/' + (whole + 1) };
    await say(all.join(' '), 'final'); await wait(300); await stopTest(); await wait(300);
  }
  // B) recite: last word misheard, the reader goes on into the next page -> turn anyway
  {
    const f = await facts(whole), f2 = await facts(whole + 1); await startTest(whole);
    const all = f.w.flatMap(w => w); all[all.length - 1] = 'زززز';
    const nx = f2.w[f2.it.findIndex(x => !(x[0] === f.it[f.it.length - 1][0] && x[1] === f.it[f.it.length - 1][1]))].slice(0, 3);
    await say(all.join(' '), 'partial'); await wait(400); const mid = await ev(() => location.hash);
    await say(all.concat(nx).join(' '), 'partial');
    let h = ''; for (let i = 0; i < 40; i++) { h = await ev(() => location.hash); if (h.startsWith('#/p/' + (whole + 1))) break; await wait(25); }
    out.B = { mid, hash: h, want: '#/p/' + (whole + 1) };
    await say(all.concat(nx).join(' '), 'final'); await wait(300); await stopTest(); await wait(300);
  }
  // D) a line opens past a misheard word (partial): same masks as with the word right
  {
    const f = await facts(whole); const masks = async bad => { await startTest(whole);
      const w = f.w[0].concat(f.w[1]); const cut = w.slice(0, f.w[0].length + Math.floor(f.w[1].length / 2)); if (bad) cut[2] = 'زززز';
      await say(cut.join(' '), 'partial'); await wait(300); const n = await ev(() => document.querySelectorAll('.hifz-mask').length); await say('', 'state:stopped'); await stopTest(); await wait(300); return n; };
    out.D = { right: await masks(false), misheard: await masks(true) };
  }
  // C) reading mode: an ayah running over the page turns the page at its last printed word
  {
    await ev(() => localStorage.setItem('q.edition', '"shamarly"')); await p.reload(); await wait(1200);
    for (let n = 100; n < 300 && !split; n++) { const f = await facts(n); const last = f.it[f.it.length - 1]; if (last && last[2] && f.w[f.w.length - 1].length >= 8) split = n; }
    out.pages.split = split;
    const f = await facts(split); const last = f.w[f.w.length - 1], li = f.it.length - 1;
    await go('#/p/' + split, 900); await p.click('#rdMic'); await wait(200); await say('', 'state:listening');
    const prev = f.w[li - 1] || []; await say(prev.slice(-4).concat(last.slice(0, 3)).join(' '), 'partial'); await wait(200);
    const loc = await ev(() => (document.querySelector('.rd-cap small') || {}).textContent || '');
    let h = await ev(() => location.hash);
    await say(prev.slice(-4).concat(last).join(' '), 'partial');
    for (let i = 0; i < 40; i++) { h = await ev(() => location.hash); if (h.startsWith('#/p/' + (split + 1))) break; await wait(25); }
    await wait(300); const lit = await ev(() => document.querySelectorAll('.ayah-box').length);
    out.C = { loc, hash: h, want: '#/p/' + (split + 1), lit };
    await say(prev.slice(-4).concat(last).join(' '), 'final'); await wait(200); await p.click('#rdMic'); await wait(200);
  await ev(() => localStorage.setItem('q.edition', '"kfgqpc"')); await p.reload(); await wait(1000);
  }
  // E) reading mode: jump elsewhere -> found again after 4 misses (not 8)
  {
    await go('#/p/42', 900); await p.click('#rdMic'); await wait(200); await say('', 'state:listening');
    const A = await ev(() => window.QURAN.t[1][254].split(' ')), B = await ev(() => window.QURAN.t[1][257].split(' ').filter(w => /[\u0621-\u064A\u0671]/.test(w)));
    await say(A.slice(0, 16).join(' '), 'final'); await wait(300);
    const at1 = await ev(() => (document.querySelector('.rd-cap small') || {}).textContent || '');
    await say(B.slice(0, 9).join(' '), 'partial'); await wait(500); out.E5 = await ev(() => (document.querySelector('.rd-cap small') || {}).textContent || '');
    out.E = { at1, at2: await ev(() => (document.querySelector('.rd-cap small') || {}).textContent || ''), hash: await ev(() => location.hash) };
    await say(B.slice(0, 9).join(' '), 'final'); await p.click('#rdMic'); await wait(200);
  }
  // F) landscape: reading mode keeps the word in view
  {
    await p.setViewportSize({ width: 844, height: 390 }); await go('#/p/50', 1200); await ev(() => window.scrollTo(0, 0));
    const f = await facts(50); const k = f.it.length - 2;
    await p.click('#rdMic'); await wait(200); await say('', 'state:listening');
    await say(f.w[k].slice(0, 6).join(' '), 'partial'); await wait(900);
    out.F = await ev(() => { const w = document.querySelector('.rd-word'); return w ? { top: Math.round(w.getBoundingClientRect().top), ih: innerHeight, sy: Math.round(scrollY) } : null; });
    await say(f.w[k].slice(0, 6).join(' '), 'final'); await p.click('#rdMic'); await wait(200); await p.setViewportSize({ width: 390, height: 844 });
  }
  // G) vertical hifz hides the pages after the one being recited
  {
    await ev(() => localStorage.setItem('q.turn', '"v"')); await p.reload(); await wait(900);
    await go('#/hifzmap', 700); await ev(n => { const s = window.QURAN.p.findIndex(a => a.includes(+n)) + 1, i = window.QURAN.p[s - 1].indexOf(+n); window.hifzTestPages(s, i < 0 ? 1 : i + 1); }, 50); await wait(1800);
    out.G = await ev(() => { const st = document.getElementById('vhzSt'), c = [...document.querySelectorAll('.vp-c')], i = c.findIndex(x => x.querySelector('.page-box[data-p="51"]'));
      const img = c[i] && c[i].querySelector('img'); return { css: st && st.textContent, after: img && getComputedStyle(img).visibility, own: getComputedStyle(c[i - 1].querySelector('img')).visibility }; });
    await stopTest(); await wait(300); out.G.off = await ev(() => (document.getElementById('vhzSt') || {}).textContent);
    await ev(() => localStorage.removeItem('q.turn'));
  }
  // I) words test (#/hifztest, 5.11 phone #11/#12): the text follows the reader; with «قلب تلقائي» the last word heard on a
  // PARTIAL opens the next ayat with the mic still on (the rest of that piece skipped); off, the test ends with the score
  {
    const W2 = (from, to) => ev(([f, t]) => { const o = []; for (let a = f; a <= t; a++) o.push(...window.QURAN.t[1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w))); return o; }, [from, to]);
    const words = await W2(1, 10), nx = await W2(11, 11);
    await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 2, from: 1 })); localStorage.setItem('q.hifzFlip', 'true'); }); await ev(() => localStorage.removeItem('q.hzResume')); await go('#/hifztest/2', 900);
    const flipBtn = await ev(() => { const f = document.getElementById('htFlip'); return !!f && !f.disabled && f.classList.contains('on'); });   // 5.16d: the words test follows the toggle (not a review test)
    await p.click('#htMic'); await wait(200); await say('', 'state:listening');
    const top0 = await ev(() => Math.round(document.querySelector('.ht-text').getBoundingClientRect().top));
    await say(words.slice(0, Math.floor(words.length * 0.8)).join(' '), 'partial'); await wait(700);
    const fol = await ev(() => { const ok = [...document.querySelectorAll('.ht-text .ht-v, .ht-text .ht-w')]; const e = ok[Math.floor(ok.length * 0.8)]; const r = e.getBoundingClientRect(); return [Math.round(r.top), innerHeight]; });
    await say(words.join(' '), 'partial'); await wait(400);
    const moved = await ev(() => [JSON.parse(localStorage.getItem('q.hifzTest')).from, document.querySelector('#htMic').classList.contains('rec'), document.querySelector('.ht-text [data-a="11"]') ? 1 : 0]);
    await say(words.concat(nx).join(' '), 'partial'); await wait(200);
    const nxOk = await ev(() => { const w = [...document.querySelectorAll('.ht-text [data-a="11"]')]; return [w.filter(e => e.classList.contains('ht-w')).length, w.filter(e => e.classList.contains('ht-w') && e.classList.contains('ok')).length, document.querySelectorAll('.ht-text .ht-w.miss').length]; });
    await say(words.concat(nx).join(' '), 'final'); await wait(200);
    await p.click('#htMic'); await wait(200);
    // off: the end of the part ends the test with the score
    await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 2, from: 1 })); localStorage.setItem('q.hifzFlip', 'false'); }); await go('#/hifzmap', 500); await ev(() => localStorage.removeItem('q.hzResume')); await go('#/hifztest/2', 900);
    await p.click('#htMic'); await wait(200); await say('', 'state:listening'); await say(words.join(' '), 'partial'); await wait(300);
    const off = await ev(() => [JSON.parse(localStorage.getItem('q.hifzTest')).from, document.querySelector('#htMic').classList.contains('rec'), (document.querySelector('.rp-pc') || {}).textContent || '']);
    if (off[1]) { await p.click('#htMic'); await wait(200); }
    await ev(() => localStorage.removeItem('q.hifzFlip'));
    out.I = { flipBtn, top0, fol, moved, nxOk, off };
  }
  // J) 5.53 A3-a: a word shown green stays green when the final / a later piece judges it wrong; a never-green wrong word stays red
  {
    const f = await facts(whole); const w0 = f.w[0], k0 = f.it[0][0] + ':' + f.it[0][1], key = i => k0 + ':' + i, V = () => ev(() => Object.assign({}, window.__rec.V));
    await startTest(whole);
    const ext = f.w[1] ? f.w[1].slice(0, 1) : [];
    await say(w0.concat(ext).join(' '), 'partial'); await wait(250);
    const bad = w0.slice(); bad[1] = 'كتاب';
    await say(bad.concat(ext).join(' '), 'final'); await wait(300);
    const v1 = await V();
    // J3: the next piece re-reads the first ayah with another word wrong -> earlier greens stay
    const bad2 = w0.slice(); bad2[2] = 'كتاب';
    await say(bad2.join(' '), 'partial'); await wait(150); await say(bad2.join(' '), 'final'); await wait(300);
    const v3 = await V(); await stopTest(); await wait(300);
    // J2: never shown green, wrong in the final -> red
    await startTest(whole);
    const bad3 = w0.slice(); bad3[1] = 'كتاب';
    await say(bad3.join(' '), 'final'); await wait(300);
    const v2 = await V(); await stopTest(); await wait(300);
    out.J = { n: w0.length, j1: v1[key(1)], j3: v3[key(1)], j3b: v3[key(2)], j2: v2[key(1)] };
  }
  // K) 5.53 A3-b: the ASR drops the LAST word of a piece (the ayah's final word): a final CTC check (mocked NvBridge.ctcM, margin of that word)
  // judges it in that piece: K1 margin -1 -> right (ayah complete, no red after the next piece), K2 0.5 -> unsure (2), K3 5 -> unjudged, then red (0) after the next piece as before
  {
    const f = await facts(whole), w0 = f.w[0], k0 = f.it[0][0] + ':' + f.it[0][1], kl = k0 + ':' + (w0.length - 1), k1 = f.it[1][0] + ':' + f.it[1][1];
    const V = () => ev(() => Object.assign({}, window.__rec.V));
    await ev(() => { window.nvSeq = 0; window.NvBridge = { ready: () => true, start() {}, stop() {}, setPace() {}, mics: () => '[]', vocab: () => JSON.stringify(['\u2581قل', 'هُو', '\u2581', 'ـ']), ctc: () => '[]', ctcSetup: () => true,
      ctcM(seq, w) { const u = JSON.parse(w); return JSON.stringify(u.map((x, i) => i === (window.__kP === 2 && seq === window.nvSeq ? 0 : u.length - 1) ? window.__kM : -5)); } }; });
    const one = async m => {
      await ev(m => { window.__kM = m; window.__kP = 1; }, m); await startTest(whole);
      await ev(() => { window.nvSeq++; }); await say(w0.slice(0, -1).join(' '), 'final'); await wait(300);
      const v1 = await V(), ptr1 = await ev(() => window.__rec.ptr), shown1 = await ev(k => !!window.hifz && !!window.hifz.shown && window.hifz.shown[k], k0);
      await ev(() => { window.nvSeq++; window.__kP = 2; }); await say(f.w[1].join(' '), 'final'); await wait(300);
      const v2 = await V(), reds = Object.keys(v2).filter(x => x.startsWith(k0 + ':') && v2[x] === 0);
      await stopTest(); await wait(300);
      return { last1: v1[kl], ptr1, ptrOk: ptr1 === k1 + ':0' || ptr1 === kl, last2: v2[kl], reds: reds.length };
    };
    out.K = { n: w0.length, k1: await one(-1), k2: await one(0.5), k3: await one(5) };
    await ev(() => { delete window.NvBridge; });
  }
  // L) A1-a precondition: isti'adha / basmala heard BEFORE the first word must not be judged and must not redden word 1.
  // Expect for each variant: first 4 words green (1), no red (0), unsure (2) none, pointer after word 4 (ptrOk), nothing else keyed
  {
    const f = await facts(whole), w0 = f.w[0], k0 = f.it[0][0] + ':' + f.it[0][1], V = () => ev(() => Object.assign({}, window.__rec.V));
    const IST = ['أعوذ', 'بالله', 'من', 'الشيطان', 'الرجيم'], BSM = ['بسم', 'الله', 'الرحمن', 'الرحيم'], first4 = w0.slice(0, 4);
    // snap = verdicts of this ayah as "idx=verdict" (words 0..8) + pointer; `trace` shows it after the FIRST piece's partial and final
    const snap = async () => { const v = await V(), ptr = await ev(() => window.__rec.ptr); return Object.keys(v).filter(x => x.startsWith(k0 + ':')).map(x => x.split(':')[2] + '=' + v[x]).join(',') + ' ptr=' + ptr; };
    const one = async (pieces, endPtr = 4) => {
      await startTest(whole); const trace = [];
      for (const pc of pieces) { await say(pc.join(' '), 'partial'); await wait(150); if (pieces.length > 1 && !trace.length) trace.push('partial: ' + await snap()); await say(pc.join(' '), 'final'); await wait(300); if (trace.length === 1) trace.push('final: ' + await snap()); }
      const v = await V(), ptr = await ev(() => window.__rec.ptr), mine = Object.keys(v).filter(x => x.startsWith(k0 + ':'));
      await stopTest(); await wait(300);
      const cnt = c => mine.filter(x => v[x] === c).length, verd = mine.map(x => x.split(':')[2] + '=' + v[x]).join(',');
      return { green: cnt(1), red: cnt(0), unsure: cnt(2), ptr, ptrOk: ptr === k0 + ':' + endPtr, verd, trace };
    };
    out.L = { n: w0.length, l1: await one([IST.concat(first4)]), l2: await one([IST.concat(BSM, first4)]), l3: await one([BSM.concat(first4)]), l4: await one([IST, first4]),
      l4b: await one([IST, first4, w0.slice(4, 9)], 9),      // l4 + words 5-9 (index 4..8) read right: does the red word 4 turn green?
      l5: await one([IST.concat(BSM), first4]) };
    // l6 (guard): 16:98 «فإذا قرأت القرآن فاستعذ بالله من الشيطان الرجيم» holds its own isti'adha words: all 8 must be judged green, none dropped
    let pg = null, g = null; for (let n = 270; n < 290 && pg == null; n++) { g = await facts(n); const ix = g.it.findIndex(x => x[0] === 16 && x[1] === 98); if (ix >= 0) pg = [n, ix]; }
    if (pg) {
      const w98 = g.w[pg[1]], k98 = '16:98:'; await startTest(pg[0], 16, 98); await say(w98.join(' '), 'partial'); await wait(150); await say(w98.join(' '), 'final'); await wait(300);
      const v = await V(), mine = Object.keys(v).filter(x => x.startsWith(k98));
      await stopTest(); await wait(300);
      out.L.l6 = { n: w98.length, green: mine.filter(x => v[x] === 1).length, red: mine.filter(x => v[x] === 0).length };
    } else out.L.l6 = 'page of 16:98 not found';
    // l7 (guard): 1:1 + 1:2 recited from the basmala (page 1); l8: 27:29..27:31 through «إنه من سليمان وإنه بسم الله الرحمن الرحيم». Basmala words are the ayah's own: all green, none red, pointer on the next ayah
    const guard = async (lo, hi, S, A) => {
      let q = null, gg = null; for (let n = lo; n < hi && q == null; n++) { gg = await facts(n); const ix = gg.it.findIndex(x => x[0] === S && x[1] === A); if (ix >= 0) q = [n, ix]; }
      if (!q) return 'page not found';
      const idx = [q[1], q[1] + 1, q[1] + 2].filter(i => i < gg.it.length), ws = idx.map(i => gg.w[i]), all = [].concat(...ws), nx = gg.it[idx[idx.length - 1] + 1];
      await startTest(q[0], S, A); await say(all.join(' '), 'partial'); await wait(150); await say(all.join(' '), 'final'); await wait(300);
      const v = await V(), ptr = await ev(() => window.__rec.ptr), mine = Object.keys(v).filter(x => idx.some(i => x.startsWith(gg.it[i][0] + ':' + gg.it[i][1] + ':')));
      await stopTest(); await wait(300);
      return { ayat: idx.map(i => gg.it[i][0] + ':' + gg.it[i][1]).join(','), n: all.length, green: mine.filter(x => v[x] === 1).length, red: mine.filter(x => v[x] === 0).length, ptr, ptrOk: nx ? ptr === nx[0] + ':' + nx[1] + ':0' : null };
    };
    out.L.l7 = await guard(0, 3, 1, 1); out.L.l8 = await guard(370, 395, 27, 29);
  }
  // M) 5.54 A5+A13: «لا كشف ولا انتقال قبل أول كلمة مخفية». A piece that starts AFTER the first hidden word (the reader jumped
  // ahead) judges and reveals nothing and the pointer stays; m1 jump from the start to ayah 3, m2 ayah 1 then ayah 3,
  // m3 the same jump in a review test (hifz.test.rw = 1) still follows the reader (old behaviour), m4 one skipped word
  // inside a piece is still caught (red), m5 «ذكِّرني» glows after ~3 s of silence at a hidden word and stops on speech
  {
    const f = await facts(whole), k = i => f.it[i][0] + ':' + f.it[i][1], V = () => ev(() => Object.assign({}, window.__rec.V));
    const st = async i => { const v = await V(), sh = await ev(k => !!(window.QA_hifz.shown || {})[k], k(i)); return { judged: Object.keys(v).filter(x => x.startsWith(k(i) + ':')).length, shown: sh }; };
    const ptr = () => ev(() => window.__rec.ptr);
    const piece = async ws => { await say(ws.join(' '), 'partial'); await wait(150); await say(ws.join(' '), 'final'); await wait(300); };
    await startTest(whole); await piece(f.w[2]);
    out.M = { m1: Object.assign(await st(2), { ptr: await ptr() }) }; await stopTest(); await wait(300);
    await startTest(whole); await piece(f.w[0]); await piece(f.w[2]);
    out.M.m2 = Object.assign(await st(2), { a1: await st(0), ptr: await ptr(), want: k(1) + ':0' }); await stopTest(); await wait(300);
    await startTest(whole); await ev(() => { window.QA_hifz.test.rw = 1; }); await piece(f.w[2]);
    out.M.m3 = Object.assign(await st(2), { ptr: await ptr() }); await stopTest(); await wait(300);
    await startTest(whole); const sk = f.w[0].filter((w, i) => i !== 1); await piece(sk);
    const v4 = await V(); out.M.m4 = { n: f.w[0].length, w1: v4[k(0) + ':1'], red: Object.keys(v4).filter(x => x.startsWith(k(0) + ':') && v4[x] === 0).length }; await stopTest(); await wait(300);
    const glow = () => ev(() => { const b = document.querySelector('#hifzBar .hz-main'); return b ? b.classList.contains('hz-glow') : null; });
    await startTest(whole); const g0 = await glow(); await wait(3600); const g1 = await glow();
    await say(f.w[0].slice(0, 2).join(' '), 'partial'); await wait(200); const g2 = await glow();
    out.M.m5 = { before: g0, after3s: g1, onSpeech: g2 }; await say(f.w[0].slice(0, 2).join(' '), 'final'); await wait(300); await stopTest(); await wait(300);
  }
  // N) 5.54 A5+A13 in the words test (#/hifztest, the htv path shared with the talqin and the majlis): a piece read from ayah 5
  // while ayah 1 is still hidden shows no word (n1); opened from the review page (hzFrom) the reader may jump (n2, old behaviour)
  {
    const W2 = (from, to) => ev(([f, t]) => { const o = []; for (let a = f; a <= t; a++) o.push(...window.QURAN.t[1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w))); return o; }, [from, to]);
    const a5 = await W2(5, 5);
    const one = async rev => {
      await ev(rev => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 1 })); localStorage.setItem('q.hifzFlip', 'false'); window.hzFromSet(!!rev); }, rev);
      await go('#/hifzmap', 500); await ev(rev => window.hzFromSet(!!rev), rev); await ev(() => localStorage.removeItem('q.hzResume')); await go('#/hifztest/2', 900);
      await p.click('#htMic'); await wait(200); await say('', 'state:listening');
      await say(a5.join(' '), 'partial'); await wait(150); await say(a5.join(' '), 'final'); await wait(300);
      const r = await ev(() => { const w = [...document.querySelectorAll('.ht-text [data-a="5"].ht-w')]; return { n: w.length, shown: w.filter(e => e.classList.contains('shown')).length, a1shown: document.querySelectorAll('.ht-text [data-a="1"].ht-w.shown').length }; });
      if (await ev(() => document.querySelector('#htMic').classList.contains('rec'))) { await p.click('#htMic'); await wait(200); }
      await ev(() => { window.hzFromSet(false); localStorage.removeItem('q.hifzFlip'); });
      return r;
    };
    out.N = { n1: await one(false), n2: await one(true) };
  }
  // O) 5.55 أ1-هـ: a prefix swap (يعلمون heard for تعلمون-like, here تعلمون for يعلمون in 2:13) is «غير متأكد» (verdict 2, yellow), never red and
  // never right, in the hifz path (o1) and the words test (o3); «أيها» heard for «يا أيها» (2:21 word 1, the ASR drops the opening يا) stays right (o2)
  {
    const wd = (s, a) => ev(([s, a]) => window.QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)), [s, a]);
    const plain = w => w.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
    const w13 = await wd(2, 13), iy = w13.findIndex(w => plain(w) === 'يعلمون'), w21 = await wd(2, 21);
    const V = () => ev(() => Object.assign({}, window.__rec.V)), cnt = (v, k, x) => Object.keys(v).filter(i => i.startsWith(k + ':') && v[i] === x).length;
    const sw13 = w13.slice(); sw13[iy] = 'تعلمون';
    await startTest(null, 2, 13); await say(sw13.join(' '), 'partial'); await wait(150); await say(sw13.join(' '), 'final'); await wait(300);
    const v1 = await V(); await stopTest(); await wait(300);
    const sw21 = w21.slice(); sw21[0] = 'أيها';
    await startTest(null, 2, 21); await say(sw21.join(' '), 'final'); await wait(300);
    const v2 = await V(); await stopTest(); await wait(300);
    await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 13 })); localStorage.setItem('q.hifzFlip', 'false'); window.hzFromSet(false); });
    await go('#/hifzmap', 500); await ev(() => window.hzFromSet(false)); await ev(() => localStorage.removeItem('q.hzResume')); await go('#/hifztest/2', 900);
    await p.click('#htMic'); await wait(200); await say('', 'state:listening');
    await say(sw13.join(' '), 'partial'); await wait(150); await say(sw13.join(' '), 'final'); await wait(300);
    const o3 = await ev(iy => { const w = [...document.querySelectorAll('.ht-text [data-a="13"].ht-w')]; return { n: w.length, uns: w.map((e, i) => e.classList.contains('uns') ? i : -1).filter(i => i >= 0), miss: w.filter(e => e.classList.contains('miss')).length, shown: w.filter(e => e.classList.contains('shown')).length, iy }; }, iy);
    if (await ev(() => document.querySelector('#htMic').classList.contains('rec'))) { await p.click('#htMic'); await wait(200); }
    await ev(() => { window.hzFromSet(false); localStorage.removeItem('q.hifzFlip'); });
    out.O = { n: w13.length, iy, o1: { swap: v1['2:13:' + iy], red: cnt(v1, '2:13', 0), yellow: cnt(v1, '2:13', 2), green: cnt(v1, '2:13', 1) }, o2: { first: v2['2:21:0'], red: cnt(v2, '2:21', 0), yellow: cnt(v2, '2:21', 2) }, o3 };
  }
  // P) 5.56: 2:245 وَيَبْصُۜطُ is read (and written by the model) with س: right, not a ص/س swap; a real swap in the same ayah stays red
  {
    const w = await ev(() => window.QURAN.t[1][244].split(' ').filter(w => /[ء-يٱ]/.test(w))), i = w.findIndex(x => x.includes('\u06DC'));
    const s1 = w.slice(); s1[i] = 'ويبسط'; const s2 = s1.slice(), j = w.findIndex(x => x.replace(/[^\u0621-\u064A]/g, '') === 'يقرض'); s2[j] = 'يقرد';
    const one = async s => { await startTest(null, 2, 245); await say(s.join(' '), 'final'); await wait(300); const v = await ev(() => Object.assign({}, window.__rec.V)); await stopTest(); await wait(300); return Object.keys(v).filter(k => k.startsWith('2:245:') && v[k] !== 1).map(k => k.split(':')[2] + '=' + v[k]).join(); };
    // «أو» has no letters left in rSkel: heard as «أو» it is right already on a partial (before the CTC check); heard as «أي» it is not
    const wa = await ev(() => window.QURAN.t[1][195].split(' ').filter(w => /[ء-يٱ]/.test(w))), ia = wa.findIndex(x => x.replace(/[^\u0621-\u064A]/g, '') === 'أو');
    const aw = async (h, kind) => { const s = wa.slice(0, ia + 4); s[ia] = h; await startTest(null, 2, 196); await say(s.join(' '), kind); await wait(300); const v = await ev(k => window.__rec.disp && window.__rec.disp[k], '2:196:' + ia); await stopTest(); await wait(300); return v; };
    out.P = { i, j, right: await one(s1), swap: await one(s2), ia, aw: await aw('أو', 'partial'), ay: await aw('أي', 'final') };
  }
  // Q) 5.56: the page turns on a PARTIAL that misheard one word: pending («not sure»), then the final of the same piece decides:
  // right -> right and the ayah is marked right; still wrong -> red; no final (mic stopped) -> red
  {
    const f = await facts(whole), own = f.it.map((x, i) => [x, f.w[i]]), all = own.flatMap(([, w]) => w), [s1, a1] = own[1][0], bi = own[0][1].length + 2, key = s1 + ':' + a1 + ':2';
    const st = () => ev(k => { const p = k.split(':'), H = JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')[p[0] + ':' + p[1]] || {}; return { hash: location.hash, V: window.__rec.V[k], shown: window.__rec.disp && window.__rec.disp[k], ok: H.ok, bad: window.__rec.wrong.length }; }, key);
    const one = async (last) => {
      await startTest(whole); await say('', 'state:listening'); const bad = all.slice(); bad[bi] = 'زززز';
      await say(bad.join(' '), 'partial'); await wait(100); const at = await st(); await wait(900); const turned = await ev(() => location.hash);
      if (last === 'right') await say(all.join(' '), 'final'); else if (last === 'wrong') await say(bad.join(' '), 'final'); else await say('', 'state:stopped');
      await wait(300); const end = await st(); await stopTest(); await wait(300); return { at, turned, end };
    };
    out.Q = { want: '#/p/' + (whole + 1) };
    // the test ENDS on that partial («قلب تلقائي» off): the saved score, the ayah mark (b = its wrong words) and lastTest wait for the final (3 s at most)
    const done = async last => {
      await ev(() => { localStorage.setItem('q.hifzFlip', 'false'); localStorage.removeItem('q.lastTest'); localStorage.removeItem('q.hifzAyat'); }); await startTest(whole); await say('', 'state:listening'); const bad = all.slice(); bad[bi] = 'زززز';
      await say(bad.join(' '), 'partial'); await wait(700); const early = await ev(() => localStorage.getItem('q.lastTest')), t0 = Date.now();
      if (last) await say((last === 'right' ? all : bad).join(' '), 'final');
      let lt = null; for (let n = 0; n < 60 && !lt; n++) { await wait(100); lt = await ev(() => localStorage.getItem('q.lastTest')); }
      const r = await ev(k => (JSON.parse(localStorage.getItem('q.hifzAyat') || '{}'))[k] || {}, s1 + ':' + a1); lt = JSON.parse(lt || '{}');
      await ev(() => { document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); localStorage.removeItem('q.hifzFlip'); }); await wait(300);
      return { early: !!early, ms: Date.now() - t0, sc: lt.sc, bad: lt.bad, miss: (lt.miss || []).length, ok: r.ok, b: r.b };
    };
    out.Q.doneRight = await done('right'); out.Q.doneWrong = await done('wrong'); out.Q.doneNone = await done(null);
    // «right» comes straight after «doneNone» on purpose: a test that ended without its final must not swallow the first piece of the next one (recite.skip)
    out.Q.right = await one('right'); out.Q.wrong = await one('wrong'); out.Q.none = await one('none');   // «none» last: the engine stops the mic there, and the next start only puts the button right
  }
  // R) 5.56 (owner's decision): a pair swap (أحسرتم for أحصرتم, 2:196) that CTC reads right (mocked margin -5) is «not sure» (2) only in a review
  // (hifz.test.rw = 1); a strict test keeps it red; and a review keeps it red when CTC does not read the word (margin 5)
  {
    const w = await ev(() => window.QURAN.t[1][195].split(' ').filter(w => /[ء-يٱ]/.test(w))), i = w.findIndex(x => x.includes('صِر')), s = w.slice(0, i + 6); s[i] = 'أحسرتم';
    await ev(() => { window.nvSeq = 0; window.NvBridge = { ready: () => true, start() {}, stop() {}, setPace() {}, mics: () => '[]', vocab: () => JSON.stringify(['\u2581قل', 'هُو', '\u2581', 'ـ']), ctc: () => '[]', ctcSetup: () => true,
      ctcM(seq, u) { return JSON.stringify(JSON.parse(u).map((x, j) => j === window.__rI ? window.__rM : -5)); } }; });
    // hz: a majlis piece on the page ('rev' = the majlis review, anything else = strict), set only while the piece is judged
    const run = async (a, words, at, m, rw, hz) => {
      await startTest(null, 2, a); await ev(([rw, hz, m, at]) => { const T = window.QA_hifz.test; T.rw = rw; if (hz) T.hz = { k: hz }; window.__rM = m; window.__rI = at; window.nvSeq++; }, [rw, hz, m, at]);
      await say(words.join(' '), 'final'); await ev(() => { delete window.QA_hifz.test.hz; }); await wait(200);
      const v = await ev(k => window.__rec.V[k], '2:' + a + ':' + at); await stopTest(); await wait(200); return v; };
    // the prefix swap: تعلمون heard for يعلمون (2:13); yellow (2) everywhere, also in a review
    const w13 = await ev(() => window.QURAN.t[1][12].split(' ').filter(w => /[ء-يٱ]/.test(w))), iy = w13.findIndex(x => x.replace(/[^\u0621-\u064A]/g, '') === 'يعلمون'), s13 = w13.slice(); s13[iy] = 'تعلمون';
    await run(196, s, i, -5, 1);   // warm-up: scenario Q ends with the mic stopped by the engine, so the first start here may only reset it
    out.R = { i, strict: await run(196, s, i, -5, 0), review: await run(196, s, i, -5, 1), reviewNo: await run(196, s, i, 5, 1), majlisRev: await run(196, s, i, -5, 0, 'rev'), majlis: await run(196, s, i, -5, 0, 'day'),
      iy, pStrict: await run(13, s13, iy, -5, 0), pReview: await run(13, s13, iy, -5, 1), pReviewNo: await run(13, s13, iy, 5, 1) };
    await ev(() => { delete window.NvBridge; });
  }
  // S) 5.58: a red word at the START of a piece is also asked in the piece before it (its sound may have ended there). Mocked margins: 28 in its own piece, m in
  // the piece before. s1 m -1 -> right, s2 m 2 -> «not sure», s3 m 4 -> red; never asked: s4 a pair swap, s5 a word that repeats the one before it (89:21 دكا دكا),
  // s6 a red inside the piece, s8 an ayah read AGAIN (the piece before holds its first reading); s7 = s1 in the words test. T) the caption promises «أسمعك» only once the mic is open
  {
    await ev(() => { window.nvSeq = 0; window.__sAsk = []; window.NvBridge = { ready: () => true, start() {}, stop() {}, setPace() {}, mics: () => '[]', vocab: () => JSON.stringify(['\u2581قل', 'هُو', '\u2581', 'ـ']), ctc: () => '[]', ctcSetup: () => true,
      ctcM(seq, u) { const back = seq < window.nvSeq; if (back) window.__sAsk.push(seq); return JSON.stringify(JSON.parse(u).map(() => back ? window.__sM : 28)); } }; });
    const wd = (s, a) => ev(([s, a]) => window.QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)), [s, a]);
    const run = async (S, A, pieces, at, m) => {
      await startTest(null, S, A); await ev(m => { window.__sM = m; window.__sAsk = []; }, m);
      for (const pc of pieces) { await ev(() => { window.nvSeq++; }); await say(pc.join(' '), 'final'); await wait(150); }
      const o = await ev(k => ({ v: window.__rec.V[k], ask: window.__sAsk.length }), at); await stopTest(); await wait(200); return o; };
    const a13 = await wd(2, 13), a14 = await wd(2, 14), bad = (ws, i) => ws.map((w, j) => j === i ? 'زززز' : w), k14 = '2:14:0';
    await run(2, 13, [a13], '2:13:0', -1);   // warm-up, as in R
    const w196 = await wd(2, 196), i = w196.findIndex(x => x.includes('صِر')), sw = w196.slice(i, i + 7); sw[0] = 'أحسرتم';
    const d21 = await wd(89, 21), d22 = await wd(89, 22), n21 = d21.length - 1;
    out.S = { s1: await run(2, 13, [a13, bad(a14, 0)], k14, -1), s2: await run(2, 13, [a13, bad(a14, 0)], k14, 2), s3: await run(2, 13, [a13, bad(a14, 0)], k14, 4),
      s4: await run(2, 196, [w196.slice(0, i), sw], '2:196:' + i, -1), s5: await run(89, 21, [d21.slice(0, n21), ['زززز'].concat(d22)], '89:21:' + n21, -1),
      s6: await run(2, 13, [a13, bad(a14, 4)], '2:14:4', -1), s8: await run(2, 13, [bad(a13, 1), bad(a13, 1)], '2:13:1', -1) };
    await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 13 })); localStorage.setItem('q.hifzFlip', 'false'); window.hzFromSet(false); });
    await go('#/hifzmap', 500); await ev(() => { window.hzFromSet(false); localStorage.removeItem('q.hzResume'); window.__sM = -1; }); await go('#/hifztest/2', 900);
    await p.click('#htMic'); await wait(200); await say('', 'state:listening');
    for (const pc of [a13, bad(a14, 0)]) { await ev(() => { window.nvSeq++; }); await say(pc.join(' '), 'final'); await wait(200); }
    out.S.s7 = await ev(() => { const e = document.querySelector('.ht-text [data-a="14"].ht-w'); return e && { ok: e.classList.contains('ok'), miss: e.classList.contains('miss') }; });
    if (await ev(() => document.querySelector('#htMic').classList.contains('rec'))) { await p.click('#htMic'); await wait(200); }
    await ev(() => { localStorage.removeItem('q.hifzFlip'); delete window.NvBridge; });
    const cap = () => ev(() => (document.querySelector('.rd-cap small') || {}).textContent || '');
    await go('#/hifzmap', 700); await ev(() => window.hifzTestPages(2, 13)); await wait(1300); await p.click('#hifzBar [data-c="mic"]'); await wait(200);
    if (!await cap()) { await p.click('#hifzBar [data-c="mic"]'); await wait(200); }
    out.T = { t0: await cap() }; await say('', 'state:listening'); await wait(100); out.T.t1 = await cap(); await stopTest(); await wait(300);
    await go('#/p/42', 900); await p.click('#rdMic'); await wait(200); out.T.r0 = await cap(); await say('', 'state:listening'); await wait(100); out.T.r1 = await cap(); await p.click('#rdMic'); await wait(200);
  }
  // H) decode time reaches the stats
  await ev(() => { window.nvMs = 420; window.nvLen = 3000; window.onRecite('بسم الله', 'partial'); });
  out.H = await ev(() => { const S = JSON.parse(localStorage.getItem('q.asrStats') || '{}'), d = Object.values(S).pop() || {}; return [d.dms, d.dn, d.dlen]; });
  out.errs = errs;
  await ctx.close();
  return out;
}
module.exports = { run };
if (require.main === module) {
  const path = require('path'), cp = require('child_process'); let pw;
  try { pw = require('playwright'); } catch (e) { const root = cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(); pw = require(path.join(root, '@playwright/test/node_modules/playwright')); }
  (async () => { const b = await pw.chromium.launch(); const o = await run(b); await b.close(); const f = process.argv[2]; if (f) require('fs').writeFileSync(f, JSON.stringify(o, null, 1)); else console.log(JSON.stringify(o)); })().catch(e => { console.error(e); process.exit(1); });
}
