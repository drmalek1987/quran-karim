// Phone check of C17 + C18 (5.46 dev: hifz implementation debt, home hero card, hub scene) on bee81250 over WebView CDP, plus the
// 5.45 checks re-run against the new UI. Usage: install a test copy built with DEBUGGABLE=1 APK_SUFFIX=-cdp (same signer), then
//   node tools/qa/phone546/phone546.js
// NO screen taps: every action is JS in the app's page (ayah / hero-card taps are CDP mouse events inside the WebView only;
// device back is `input keyevent 4` with the app in front). Before each step: no call, the app in front, no alarm, no heads-up, 07:00-23:00.
// localStorage is snapshotted to ls-snapshot-546.json (git-ignored) and put back exactly at the end. Reinstall the release APK afterwards.
const { cp, fs, path, DEV, sh, sleep, safe, attach, restore, CHK, OUT } = require('./common');
const SHOTS = path.join(OUT, '..', '..', '..', 'plans', 'hifz-phone-review-546'); fs.mkdirSync(SHOTS, { recursive: true });
const shot = n => cp.execSync('adb -s ' + DEV + ' exec-out screencap -p > "' + path.join(SHOTS, 'p-' + n + '.png') + '"', { shell: 'bash' });
const res = []; const rec = (id, name, ok, ev) => { res.push({ id, name, ok, ev }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + JSON.stringify(ev).slice(0, 400)); };

(async () => {
    let p, snap, ev;
  try {
    ({ p, ev, snap } = await attach());
    const go = async (h, ms) => { await ev(h => { location.hash = h; }, h); await sleep(ms || 900); };
    const reload = async () => { await ev(() => location.reload()); await sleep(3500); };
    const set = o => ev(o => { for (const k in o) { if (o[k] === null) localStorage.removeItem('q.' + k); else localStorage.setItem('q.' + k, JSON.stringify(o[k])); } }, o);
    const BASE = { onboarded: true, tourDone: true, uiAsk: 1, lang: null };
    // a real programme from the engine (HZP loads with #/talqin/p), like ui.js REALP
    const mkProg = async (extra, from, to) => { await go('#/talqin/p', 1500);
      return ev(([x, fr, tt]) => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
        const dS = n => new Date((t - n) * 864e5).toISOString().slice(0, 10);
        const pr = HZP.create({ from: fr || '112:1', to: tt || '114:6', days: [0, 1, 2, 3, 4, 5, 6], ward: 0.25, rev: 0.25, pass: 85, known: {} }, window.ED_KFGQPC.p, t);
        Object.assign(pr, { st: 'on', adopt: [], sum: 'ربع وجه من الملك + مراجعة ربعين', sumEn: 'A quarter-page of Al-Mulk + review of two quarters' });
        if (x === 'week') Object.assign(pr, { start: dS(10), week: dS(0), nMaj: 6, day: { d: dS(0), gate: 0, s: [1, 1, 1, 1], done: 1, tq: 1 },
          hist: [[5, 8, 90], [4, 6, 100], [3, 0, 80], [2, 0, 100], [1, 7, 70], [0, 4, 95]].map(([n, dt, pp]) => Object.assign({ d: dS(n), a: '112:1', b: '112:4', p: pp, t: 1, gate: 0 }, dt ? { dt } : {})) });
        return pr; }, [extra, from, to]); };
    const tabs = () => ev(() => ({ vw: innerWidth, b: [...document.querySelectorAll('#tabbar button')].map(b => { const r = b.getBoundingClientRect(), kids = [...b.querySelectorAll('*')].filter(e => !e.children.length && e.textContent.trim());
      return { t: b.textContent.trim(), on: b.classList.contains('on'), ov: b.scrollWidth > b.clientWidth + 1 || kids.some(k => { const q = k.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1 || k.scrollWidth > k.clientWidth + 1; }) }; }) }));
    const hub = () => ev(() => { const c = document.querySelectorAll('.hub-card'); return { title: document.getElementById('title').textContent, c0h: c[0] && c[0].querySelector('h3').textContent, c0p: c[0] && (c[0].querySelector('.hint') || {}).textContent, c0b: c[0] && c[0].querySelector('.hz-btn').textContent,
      tools: (document.querySelector('.more-h') || {}).textContent, tiles: [...document.querySelectorAll('.tiles.tools .tile small')].map(t => t.textContent), hx: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
    console.log('snapshot keys', Object.keys(snap).length, 'lastPage', Object.keys(snap).filter(k => /lastPage/.test(k)).map(k => k + '=' + snap[k]).join(' '), 'hzProg', !!snap['q.hzProg']);

    // 1. The update over 5.44 kept the data; About says 5.45
    safe('data'); await go('#/', 800);
    const ab = await ev(() => [...document.querySelectorAll('p.about')].map(e => e.textContent).join(' '));
    rec('P1-DATA', 'Update over 5.44 kept the data, About 5.45', Object.keys(snap).length > 30 && Object.keys(snap).some(k => /lastPage/.test(k)) && /5\.45/.test(ab), { keys: Object.keys(snap).length, ab: ab.slice(0, 60) });

    // 2. Tab labels on this phone (AR): 5 named tabs, no label cut or overflowing
    safe('tabs'); await set(BASE); await reload(); await go('#/hifz', 800); const tb = await tabs();
    rec('P2-TABS-AR', '5 tab labels fit on the phone (AR), «الحفظ» lit on the hub', tb.b.length === 5 && tb.b.every(b => b.t && !b.ov) && tb.b.filter(b => b.on).map(b => b.t).join() === 'الحفظ', tb);

    // 3. Hub without a programme, then with one
    safe('hub0'); await set({ hzProg: null }); await reload(); await go('#/hifz', 900); const h0 = await hub();
    rec('P3-HUB-NOPROG', 'Hub without a programme: «ابدأ برنامج الحفظ» + «ابدأ», 5 tools, no side scroll', h0.title === 'الحفظ' && h0.c0h === 'ابدأ برنامج الحفظ' && h0.c0b === 'ابدأ' && h0.tools === 'أدوات' && h0.tiles.length === 5 && h0.hx <= 0, h0);
    safe('hub1'); const pr = await mkProg(); await set({ hzProg: pr }); await reload(); await go('#/hifz', 900); const h1 = await hub();
    rec('P3-HUB-PROG', 'Hub with a programme: «مجلسك اليوم» + p.sum + «ادخل المجلس»', h1.c0h === 'مجلسك اليوم' && h1.c0p === pr.sum && h1.c0b === 'ادخل المجلس' && h1.hx <= 0, h1);

    // 4. Device back from #/talqin/p and from a tool returns to the hub
    const back = []; for (const h of ['#/talqin/p', '#/hifzmap', '#/hifztest']) { await go('#/hifz', 700); await go(h, 1300); safe('back ' + h); sh('shell input keyevent 4'); await sleep(1200); safe('after back ' + h); back.push(h + '>' + await ev(() => location.hash)); }
    rec('P4-BACK', 'Device back from the majlis and the tools returns to #/hifz', back.every(x => /#\/hifz$/.test(x)), back);

    // 5. Home card ✕ (no programme): hides the invitation, stays hidden after reload
    safe('homex'); await set({ hzProg: null, hzHomeX: null, hzSched: null, hifzLog: null, hzRev: null, hifzScores: null, hifzAyat: null }); await reload(); await go('#/', 900);   // nothing memorised: else the card is «اليوم», not the invitation
    const x0 = await ev(() => { const c = document.getElementById('hzHC'); return c ? [...c.querySelectorAll('.kc-txt > *')].map(e => e.textContent).join('|') : null; });
    const hasX = await ev(() => { const b = document.getElementById('hzHCx'), f = document.getElementById('view').firstElementChild; const o = [!!b, f && f.id, !!(b && b.closest('.hero-card'))]; if (b) b.click(); return o; }); await sleep(500); const x1 = await ev(() => [!document.getElementById('hzHC'), localStorage.getItem('q.hzHomeX')]);
    await reload(); await go('#/', 700); const x2 = await ev(() => !document.getElementById('hzHC'));
    rec('P5-HOMEX', 'Home invitation card (not first, so no hero): ✕ exists and hides it for good', /ابدأ برنامج الحفظ/.test(x0 || '') && hasX[0] && hasX[1] !== 'hzHC' && !hasX[2] && x1[0] && x1[1] === '1' && x2, { x0, hasX, x1, x2 });

    // 6. The one question: shows by itself once (after the tour), closing it saves q.uiAsk, it does not come back
    safe('focusq'); await set({ uiAsk: null, uiFocus: null }); await go('#/', 300); await reload(); await go('#/', 300); await reload();
    let q1 = false; for (let i = 0; i < 8 && !q1; i++) { await sleep(500); q1 = await ev(() => !!document.querySelector('.fq-back')); }
    const qt = await ev(() => (document.querySelector('.fq-back b') || {}).textContent || '');
    const fqFit = await ev(() => { const d = document.querySelector('.fq-dlg'); if (!d) return null; const r = d.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; });
    await ev(() => window.qBack()); await sleep(400); const s1 = await ev(() => [localStorage.getItem('q.uiAsk'), localStorage.getItem('q.uiFocus')]);
    await reload(); await sleep(2500); const q2 = await ev(() => !!document.querySelector('.fq-back'));
    rec('P6-FOCUSQ', 'The one question shows once, fits the screen, closing saves q.uiAsk, not again after reload', q1 && qt === 'كيف تريد أن يساعدك التطبيق؟' && fqFit && s1[0] === '1' && s1[1] === null && !q2, { q1, qt, fqFit, s1, q2 });

    // 7. Weekly report after today's finished majlis
    safe('week'); const pw = await mkProg('week'); await set({ hzProg: pw }); await reload(); await go('#/talqin/p', 1600);
    const wk = await ev(() => { const w = document.querySelector('.hz-week'); if (!w) return null; const r = w.getBoundingClientRect();
      return { t: w.innerText.replace(/\s+/g, ' ').slice(0, 160), btns: [...w.querySelectorAll('.hz-btn')].map(b => b.innerText.trim()).join('|'), fit: r.left >= 0 && r.right <= innerWidth + 1, hx: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
    await ev(() => { const b = document.querySelector('.hz-week [data-a=wkdone]'); if (b) b.click(); }); await sleep(600);
    const wk2 = await ev(() => [!document.querySelector('.hz-week'), JSON.parse(localStorage.getItem('q.hzProg')).week]);
    rec('P7-WEEK', 'Weekly report shows after the majlis, fits, «بارك الله فيك» moves p.week', wk && /^هذا ملخّص أسبوعك/.test(wk.t) && /حضرت ٦ مجالس من ٧/.test(wk.t) && wk.btns === 'شارك|بارك الله فيك' && wk.fit && wk.hx <= 0 && wk2[0] && wk2[1] !== pw.week, { wk, wk2 });

    // 8. Simple talqin: the ✎ sheet fits the screen; the fixed «التلقين · رجوع · انتهيت» bar on the mushaf page fits
    safe('sheet'); await set({ hzProg: null, talqin: { s: 112, a: 1, b: 3, n: 3 } }); await reload(); await go('#/talqin/112', 1300);
    await ev(() => document.getElementById('tqEd').click()); await sleep(300);
    const sht = await ev(() => { const s = document.getElementById('tqSheet'); if (!s) return null; const box = s.querySelector('.dlg, div') || s, r = box.getBoundingClientRect(), ok = document.getElementById('tqSheetOk').getBoundingClientRect();
      return { n: s.querySelectorAll('select').length, top: Math.round(r.top), bottom: Math.round(r.bottom), okIn: ok.bottom <= innerHeight && ok.top >= 0, vh: innerHeight, sel: [...s.querySelectorAll('select')].every(x => x.getBoundingClientRect().right <= innerWidth + 1 && x.getBoundingClientRect().left >= -1) }; });
    await ev(() => document.getElementById('tqSheetOk').click()); await sleep(300);
    await ev(() => { ['tqSkip', 'tqHide'].forEach(i => { const b = document.getElementById(i); if (b) b.click(); }); }); await sleep(300); await ev(() => document.getElementById('tqPgBtn').click()); await sleep(1600);
    const bar = await ev(() => { const b = document.getElementById('hzPgBar'); if (!b) return null; const r = b.getBoundingClientRect();
      return { pos: getComputedStyle(b).position, top: Math.round(r.top), h: Math.round(r.height), vh: innerHeight, txt: b.innerText.replace(/\s+/g, ' ').trim().slice(0, 80), ov: [...b.querySelectorAll('button')].some(x => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > innerWidth + 1 || x.getBoundingClientRect().left < -1) }; });
    await ev(() => { window.scrollTo(0, 400); }); await sleep(300); const barTop2 = await ev(() => { const b = document.getElementById('hzPgBar'); return b ? Math.round(b.getBoundingClientRect().top) : null; });
    rec('P8-SHEET-BAR', '✎ sheet (3 lists + «تمّ») inside the screen; the fixed page bar at the top, short, nothing cut', sht && sht.n === 3 && sht.okIn && sht.sel && sht.top >= 0 && sht.bottom <= sht.vh + 1 && bar && bar.pos === 'fixed' && bar.top === 0 && barTop2 === 0 && bar.h < bar.vh * 0.2 && !bar.ov, { sht, bar, barTop2 });
    await go('#/', 800);

    // 9. «لقّنّي هذه الآية» fits the ayah bar (tap on an ayah via a CDP mouse event inside the WebView)
    safe('ayah'); await set({ tapMark: true }); await reload(); const pg = await ev(() => QA_pageOf(78, 1)); await go('#/p/' + pg, 1500);
    const pt = await ev(pg => { const b = document.querySelector('.page-box[data-p="' + pg + '"]').getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height * 0.75)]; }, pg);
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: pt[0], y: pt[1], button: 'left', clickCount: 1 }); await sleep(700);
    const ay = await ev(() => { const bar = document.getElementById('ayahBar'), b = bar && bar.querySelector('[data-c=tq]'); if (!b || bar.hidden) return null; const r = b.getBoundingClientRect(), br = bar.getBoundingClientRect();
      return { lbl: b.innerText.trim(), ov: b.scrollWidth > b.clientWidth + 1, inBar: r.left >= br.left - 1 && r.right <= br.right + 1 && r.bottom <= br.bottom + 1, inView: br.right <= innerWidth + 1 && br.bottom <= innerHeight + 1 }; });
    await ev(() => window.qBack && window.qBack()); await sleep(400);
    rec('P9-TQAYAH', '«لقّنّي هذه الآية» in the ayah bar: whole label, inside the bar, bar on screen', ay && /لقّنّي هذه الآية/.test(ay.lbl) && !ay.ov && ay.inBar && ay.inView, { pt, ay });

    // 10. English: tabs, hub with and without a programme, no Arabic UI
    safe('en'); const pe = await mkProg(); await set({ lang: 'en', hzProg: pe }); await reload(); await go('#/hifz', 900);
    const te = await tabs(), he = await hub();
    const arE = await ev(() => { const v = document.getElementById('view').cloneNode(true); v.querySelectorAll('.quran,[lang=ar]').forEach(e => e.remove()); return (v.innerText.match(/[ء-ي][ء-ي ]{2,}/g) || []).slice(0, 5); });
    await set({ hzProg: null }); await reload(); await go('#/hifz', 900); const he0 = await hub();
    rec('P10-EN', 'English: 5 tab labels fit, hub titles + p.sumEn, no Arabic UI', te.b.map(b => b.t).join() === 'Mushaf,Prayer,Adhkar,Memorise,More' && te.b.every(b => !b.ov) && he.title === 'Memorise' && he.c0h === "Today's session" && he.c0p === pe.sumEn && he.c0b === 'Enter the session' && !arE.length && he0.c0h === 'Start the memorisation programme' && he0.hx <= 0, { te, he, arE, he0: he0.c0h });

    // ===================== C17 + C18 on the real WebView =====================
    const dS = n => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); return new Date((t - n) * 864e5).toISOString().slice(0, 10); };
    const KH = { khatma: null, 'khatma.kfgqpc': null, 'khatma.kfold': null, 'khatma.shamarly': null, 'khatma.harmain': null };
    const NOMEM = { hzProg: null, hzSched: null, hifzLog: null, hzRev: null, hifzScores: null, hifzAyat: null, hzHomeX: null, tqPg: null, tqTip: null };
    const chk = () => ev(CHK);
    const act = (a, v) => ev(([a, v]) => { const b = document.querySelector('[data-a="' + a + '"]' + (v != null ? '[data-v="' + v + '"]' : '')); if (!b) return false; b.click(); return true; }, [a, v]);
    const tap = async sel => { const pt = await ev(sel => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; }, sel); if (!pt) return false;
      for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: pt[0], y: pt[1], button: 'left', clickCount: 1 }); return true; };
    const BASE2 = Object.assign({}, BASE, { lang: 'ar', theme: 'light' });

    // 11. Home: the first card is the hero (arrow, no ✕, no button), whole card = one tap -> the majlis; «متابعة القراءة» compact below
    safe('hero'); const ph = await mkProg(); await set(Object.assign({}, BASE2, NOMEM, KH, { uiFocus: 'h', hzProg: ph })); await reload(); await go('#/', 1000);
    const hr = await chk(); shot('home-hero-prog');
    const tapped = await tap('#hzHC'); await sleep(1500); const hHash = await ev(() => location.hash);
    await set(Object.assign({}, NOMEM, { uiFocus: 'h' })); await reload(); await go('#/', 1000); const hi = await chk(); shot('home-hero-invite'); const tapped2 = await tap('#hzHC'); await sleep(1500); const hHash2 = await ev(() => location.hash);
    const heroOK = o => o.first && o.first.id === 'hzHC' && o.first.hero && /hero-card/.test(o.first.cls) && !o.first.x && o.first.btns === 0 && o.first.go && !!o.first.aria && o.first.cont && /hero-s/.test(o.first.cont.cls) && o.first.cont.after;
    rec('P11-HERO', 'Home first card (hifz focus) = hero: round arrow, no ✕, no button, aria-label, compact «متابعة القراءة» below; whole-card tap -> #/talqin/p (programme and invitation)', heroOK(hr) && heroOK(hi) && tapped && hHash === '#/talqin/p' && tapped2 && hHash2 === '#/talqin/p', { prog: hr.first, invite: hi.first, hHash, hHash2 });

    // 12. Hub scene <= 110 px, aria-hidden, between the title and the button (no programme and with one)
    safe('scene'); await set({ hzProg: null }); await reload(); await go('#/hifz', 900); const hb0 = await chk(); shot('hub-noprog');
    await set({ hzProg: ph }); await reload(); await go('#/hifz', 900); const hb1 = await chk(); shot('hub-prog');
    rec('P12-SCENE', 'Hub majlis scene <= 110 px, aria-hidden, between title and button, both states', [hb0, hb1].every(o => o.scene && o.scene.h <= 110.01 && o.scene.h > 60 && o.scene.aria === 'true' && o.scene.order), { noprog: hb0.scene, prog: hb1.scene, vw: hb0.vw });

    // 13. Touch targets >= 44 px on the phone: .hz-btn.sm, repeat chips, tip ✕, «على صفحة المصحف»
    safe('m44'); await set({ hzProg: ph }); await reload(); await go('#/talqin/p', 1500); const m1 = await chk(); await act('plan'); await sleep(500); const m2 = await chk(); await act('amt'); await sleep(500); const m3 = await chk();
    await set({ hzProg: null, talqin: { s: 112, a: 1, b: 3, n: 3 }, tqTip: null }); await reload(); await go('#/talqin/112', 1400); const m4 = await chk(); shot('talqin-tool-ar');
    await ev(() => { ['tqSkip', 'tqHide'].forEach(i => { const b = document.getElementById(i); if (b) b.click(); }); }); await sleep(500); const m5 = await chk();
    const all = {}; [m1, m2, m3, m4, m5].forEach(o => { for (const k in o.m44) all[k] = (all[k] || []).concat(o.m44[k]); }); const mn = k => all[k] ? Math.min(...all[k].flat()) : null;
    const rep = all['.tq-n button'] || all['.z-sort button'];
    rec('P13-TARGETS', '.hz-btn.sm, repeat-count chips, tip ✕, «على صفحة المصحف» all >= 44 px (min of width and height, real device)', !!all['.hz-btn.sm'] && mn('.hz-btn.sm') >= 43.9 && !!rep && Math.min(...rep.flat()) >= 43.9 && !!(all['#tqTipX'] || all['.tq-x']) && Math.min(...(all['#tqTipX'] || all['.tq-x']).flat()) >= 43.9 && !!(all['#tqPgBtn'] || all['.tq-pgb']) && Math.min(...(all['#tqPgBtn'] || all['.tq-pgb']).flat()) >= 43.9, Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { n: v.length, min: Math.min(...v.flat()) }])));

    // 14. Locked station «تُفتح بعد…» line contrast >= 4.5, light + dark, AR + EN
    const lk = {};
    for (const [th, lg] of [['light', 'ar'], ['dark', 'ar'], ['light', 'en'], ['dark', 'en']]) { safe('locked ' + th + lg); await set({ theme: th, lang: lg, hzProg: ph }); await reload(); await go('#/talqin/p', 1500); const o = await chk(); lk[th + '-' + lg] = o.locked; shot('majlis-locked-' + th + '-' + lg); }
    rec('P14-LOCKED', 'Locked-station reason line contrast >= 4.5 (light/dark x AR/EN)', Object.values(lk).every(l => l.length >= 1 && l.every(x => x[1] >= 4.5)), lk);
    await set({ theme: 'light', lang: 'ar' });

    // 15. Arabic-Indic digits + «٪» in setup q5 / summary / plan (AR); Latin + % in EN
    const digits = async lang => { await set({ lang, hzProg: null, hzTips: null, hzProgOld: null, tqMode: 'p' }); await reload(); await go('#/talqin/p', 1500);
      for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5']) { await act('go', s); await sleep(400); } await act('pass', 90); await sleep(300);
      const T = () => ev(() => (document.querySelector('.hz') || document.body).innerText.replace(/\s+/g, ' ')); const q5 = await T(); await act('go', 'sum'); await sleep(400); const sum = await T(); await act('start'); await sleep(900); await act('plan'); await sleep(500);
      const plan = await ev(() => (document.querySelector('.hz-panel') || document.body).innerText.replace(/\s+/g, ' ')); if (lang === 'ar') shot('setup-q5-ar'); return { q5, sum, plan }; };
    safe('digits ar'); const da = await digits('ar'); safe('digits en'); const de = await digits('en'); const latin = t => /[0-9]/.test(t.replace(/\s/g, ''));
    rec('P15-DIGITS', 'AR: ٧:٠٠ / ٩٠٪ / ٨٥٪ with no Latin digit in setup q5, summary and plan; EN: 7:00, 90%, no Arabic-Indic digit', /٧:٠٠/.test(da.q5) && /٩٠٪/.test(da.q5) && /٨٥٪/.test(da.q5) && !latin(da.q5) && !latin(da.sum) && !latin(da.plan) && /٩٠٪/.test(da.plan) && /7:00/.test(de.q5) && /90%/.test(de.q5) && !/[٠-٩]/.test(de.q5 + de.sum + de.plan), { arQ5: da.q5.slice(0, 300), arSum: da.sum.slice(0, 200), arPlan: da.plan.slice(0, 200), enQ5: de.q5.slice(0, 250) });
    await set({ lang: 'ar', hzProg: null }); 

    // 16. Dark talqin: the text panel follows the theme (not white); step chip contrast >= 4.5
    safe('dark tq'); await set({ theme: 'dark', lang: 'ar', hzProg: null, talqin: { s: 112, a: 1, b: 3, n: 3 } }); await reload(); await go('#/talqin/112', 1400); const dk = await chk(); shot('talqin-dark-ar');
    rec('P16-DARKTQ', 'Dark talqin: masked-text panel not white; step chips contrast >= 4.5', !!dk.panel && !dk.panel.white && dk.chips.length === 3 && dk.chips.every(c => c[2] >= 4.5), { panel: dk.panel, chips: dk.chips });
    await set({ theme: 'light' });

    // 17. English talqin header «Talqin» not cut, «Session» not «The circle»
    safe('en tq'); await set({ lang: 'en', hzProg: null, talqin: { s: 112, a: 1, b: 3, n: 3 } }); await reload(); await go('#/talqin/112', 1400); const e1 = await chk(); shot('talqin-en'); await set({ hzProg: ph }); await reload(); await go('#/talqin/p', 1500); const e2 = await chk();
    rec('P17-ENTQ', 'EN talqin header «Talqin» (not cut); majlis header «Session», no «The circle»', e1.title.t === 'Talqin' && !e1.title.cut && e2.title.t === 'Session' && !/The circle/.test(e2.text + e1.text), { t1: e1.title, t2: e2.title });

    // 18. hifzlog wording + EN khatma card + last-test line
    safe('log'); const LT = { n: 't', r: ['5:12', '82:19'], d: dS(5), k: 'm', sc: 82, ay: 10, miss: [] };
    const MK = [1, 2, 3, 4, 5, 6, 7].map(i => ({ n: 'x' + i, s: 2, a: i, t: 1796131966783 + i }));
    const logTxt = async lang => { await set(Object.assign({}, NOMEM, KH, { lang, hzSched: { s112: { r: dS(2), iv: 1, lp: 0 }, s113: { r: dS(15), iv: 3, lp: 0 } }, marks: MK, lastTest: LT })); await reload(); await go('#/', 900); const k = await ev(() => (document.querySelector('#kCard small') || {}).innerText || ''); await go('#/hifzlog', 1300);
      const rows = await ev(() => [...document.querySelectorAll('.hl-due small')].map(s => s.innerText.replace(/\s+/g, ' '))), lt = await ev(() => (document.querySelector('.tc-last b') || {}).innerText || ''); shot('hifzlog-' + lang); return { k, rows, lt }; };
    const la = await logTxt('ar'), le = await logTxt('en');
    rec('P18-WORDING', 'AR hifzlog «منذ يومين · كل يوم», «منذ ١٥ يومًا · كل ٣ أيام», khatma «٧ علامات»; EN «Last review 2 days ago · every day», «7 bookmarks», «Last test: …» all English', la.rows.some(r => /آخر مراجعة منذ يومين · كل يوم/.test(r)) && la.rows.some(r => /منذ ١٥ يومًا · كل ٣ أيام/.test(r)) && !la.rows.some(r => /من [٠-٩]+ يوم/.test(r)) && /٧ علامات/.test(la.k) && /آخر اختبار/.test(la.lt)
      && le.rows.some(r => /Last review 2 days ago · every day/.test(r)) && /^Start a khatma plan · 7 bookmarks$/.test(le.k) && /^Last test: /.test(le.lt) && !/[؀-ۿ]/.test(le.lt + le.k + le.rows.join()), { la, le });
    await set({ lang: 'ar' });

    // 19. Programme jump on the mushaf: ?a=4:1 -> ayah start under the header + 54 px session bar, surah title visible, no ayah menu
    safe('jump'); const pj = await mkProg('', '4:1', '4:30'); pj.on = 'p'; await set(Object.assign({}, BASE2, NOMEM, KH, { hzProg: pj, tqMode: 'p' })); await reload(); await go('#/hifz', 900);
    const clickTxt = re => ev(re => { const r = new RegExp(re), b = [...document.querySelectorAll('button, [role=button]')].find(x => x.offsetParent && r.test(x.innerText.trim())); if (!b) return null; b.click(); return b.innerText.trim(); }, re);
    const c1 = await clickTxt('^ادخل المجلس$'); await sleep(1800); safe('jump2'); const majlisTxt = await ev(() => (document.getElementById('view') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 200)); const c2 = await clickTxt('^ابدأ التلقين$'); await sleep(2800); safe('jump3');
    const jp = await chk(); shot('jump-4-1'); await sleep(1500); const jp2 = await chk();
    rec('P19-JUMP', 'Programme jump ?a=4:1: ayah start + surah title below header, 54 px session bar, no ayah menu, mic FAB not on a bar', /^#\/p\/\d+\?a=4:1/.test(jp.hash) && !jp.ayahBar && jp.bar && Math.abs(jp.bar.h - 54) <= 0.5 && jp.jump && jp2.jump && jp2.jump.top >= jp2.jump.under + jp2.jump.boxH * 0.1 - 1, { c1, c2, majlisTxt, jp: { hash: jp.hash, ayahBar: jp.ayahBar, bar: jp.bar, jump: jp.jump }, jp2: jp2.jump });
    await ev(() => window.qBack && window.qBack()); await sleep(500);

    // 20. Ordinary ayah menu still opens; the mic FAB is hidden while it is open and back after
    safe('micfab'); await set({ hzProg: null, tapMark: true }); await go('#/', 600); const pg2 = await ev(() => QA_pageOf(78, 1)); await go('#/p/' + pg2, 1500);
    const pt2 = await ev(pg => { const b = document.querySelector('.page-box[data-p="' + pg + '"]').getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height * 0.75)]; }, pg2);
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: pt2[0], y: pt2[1], button: 'left', clickCount: 1 }); await sleep(800);
    const mo = await chk(); shot('ayah-bar-mic'); await ev(() => window.qBack && window.qBack()); await sleep(500); const mc = await chk();
    rec('P20-MICFAB', 'Ayah menu opens on a tap; mic FAB (#rdMic) display:none while it is open, visible again after closing', mo.ayahBar && mo.mic === 'none' && mo.hasBar && !mc.ayahBar && mc.mic !== 'none', { open: [mo.ayahBar, mo.mic, mo.hasBar], closed: [mc.ayahBar, mc.mic, mc.hasBar] });
  } catch (e) { console.log('ERROR ' + e.message); res.push({ id: 'ERROR', ok: false, ev: e.message }); }
  finally {
    try { if (p && snap) { const r = await restore(ev, snap); console.log('restored keys', r.keys, 'diff', JSON.stringify(r.diff), r.lp.join(' ')); res.push({ id: 'RESTORE', ok: r.diff.length === 0 && r.lp.every(x => /same$/.test(x)), ev: r }); } } catch (e) { console.log('RESTORE ERROR ' + e.message); }
    fs.writeFileSync(path.join(OUT, 'phone546-results.json'), JSON.stringify(res, null, 1));
    process.exit(0);
  }
})();
