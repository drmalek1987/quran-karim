// Phone check of 5.45 (#32 phase 3: hub, tabs, home card, focus question, weekly report, talqin sheet) on bee81250 over
// WebView CDP. Usage: install a test copy built with DEBUGGABLE=1 APK_SUFFIX=-cdp (same signer), then
//   node tools/qa/phone545/phone545.js
// NO screen taps: every action is JS in the app's page (the one ayah tap is a CDP mouse event inside the WebView only;
// device back is `input keyevent 4` with the app in front). Before each step: no call, the app in front, no sounding alarm.
// localStorage is snapshotted to ls-snapshot-545.json (the user's data, git-ignored) and put back exactly at the end.
// Reinstall the release APK afterwards.
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', OUT = __dirname, sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const res = []; const rec = (id, name, ok, ev) => { res.push({ id, name, ok, ev }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + JSON.stringify(ev).slice(0, 400)); };

// like fs-motion/measure.js cdpPage, plus send() for Input events
async function cdpPage(url) {
  const list = await (await fetch(url + '/json')).json(), tg = list.find(x => /index\.html/.test(x.url)) || list[0];
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((f, r) => { ws.onopen = f; ws.onerror = r; });
  let id = 0; const waiting = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; } };
  const send = (method, params) => new Promise(f => { const i = ++id; waiting[i] = f; ws.send(JSON.stringify({ id: i, method, params })); });
  return { send, close: async () => ws.close(),
    evaluate: async (f, a) => { const d = await send('Runtime.evaluate', { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', awaitPromise: true, returnByValue: true });
      if (d.result && d.result.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 300)); return d.result && d.result.result ? d.result.result.value : undefined; } };
}
function safe(where) {
  const call = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || [];
  if (call.some(x => !/=0$/.test(x))) throw new Error('STOP: call state ' + call + ' at ' + where);
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  if (!/com\.quran\.karim/.test(focus)) throw new Error('STOP: focus ' + focus + ' at ' + where);
  const alarm = sh('shell dumpsys audio').split('\n').filter(l => /USAGE_ALARM/.test(l) && /state:started/.test(l));
  if (alarm.length) throw new Error('STOP: an alarm is sounding at ' + where);
}

(async () => {
  const hour = new Date().getHours(); if (hour < 7 || hour >= 23) throw new Error('STOP: night hours');
  let p, snap, ev;
  try {
    sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(3500); safe('start');
    const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
    p = await cdpPage('http://127.0.0.1:9222'); ev = (f, a) => p.evaluate(f, a);
    snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    fs.writeFileSync(path.join(OUT, 'ls-snapshot-545.json'), JSON.stringify(snap));
    const go = async (h, ms) => { await ev(h => { location.hash = h; }, h); await sleep(ms || 900); };
    const reload = async () => { await ev(() => location.reload()); await sleep(3500); };
    const set = o => ev(o => { for (const k in o) { if (o[k] === null) localStorage.removeItem('q.' + k); else localStorage.setItem('q.' + k, JSON.stringify(o[k])); } }, o);
    const BASE = { onboarded: true, tourDone: true, uiAsk: 1, lang: null };
    // a real programme from the engine (HZP loads with #/talqin/p), like ui.js REALP
    const mkProg = async extra => { await go('#/talqin/p', 1500);
      return ev(x => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
        const dS = n => new Date((t - n) * 864e5).toISOString().slice(0, 10);
        const pr = HZP.create({ from: '112:1', to: '114:6', days: [0, 1, 2, 3, 4, 5, 6], ward: 0.25, rev: 0.25, pass: 85, known: {} }, window.ED_KFGQPC.p, t);
        Object.assign(pr, { st: 'on', adopt: [], sum: 'ربع وجه من الملك + مراجعة ربعين', sumEn: 'A quarter-page of Al-Mulk + review of two quarters' });
        if (x === 'week') Object.assign(pr, { start: dS(10), week: dS(0), nMaj: 6, day: { d: dS(0), gate: 0, s: [1, 1, 1, 1], done: 1, tq: 1 },
          hist: [[5, 8, 90], [4, 6, 100], [3, 0, 80], [2, 0, 100], [1, 7, 70], [0, 4, 95]].map(([n, dt, pp]) => Object.assign({ d: dS(n), a: '112:1', b: '112:4', p: pp, t: 1, gate: 0 }, dt ? { dt } : {})) });
        return pr; }, extra); };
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
    await ev(() => { const b = document.getElementById('hzHCx'); if (b) b.click(); }); await sleep(500); const x1 = await ev(() => [!document.getElementById('hzHC'), localStorage.getItem('q.hzHomeX')]);
    await reload(); await go('#/', 700); const x2 = await ev(() => !document.getElementById('hzHC'));
    rec('P5-HOMEX', 'Home invitation card ✕ hides it for good', /ابدأ برنامج الحفظ/.test(x0 || '') && x1[0] && x1[1] === '1' && x2, { x0, x1, x2 });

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
    safe('ayah'); const pg = await ev(() => QA_pageOf(78, 1)); await go('#/p/' + pg, 1500);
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
  } catch (e) { console.log('ERROR ' + e.message); res.push({ id: 'ERROR', ok: false, ev: e.message }); }
  finally {
    try { if (p && snap) { await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap); await ev(() => { location.hash = '#/'; location.reload(); }); await sleep(3500);
      await ev(() => { if (window.syncAlarms) syncAlarms(); });
      const back = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
      const diff = Object.keys(Object.assign({}, snap, back)).filter(k => snap[k] !== back[k]);
      console.log('restored keys', Object.keys(back).length, 'diff', JSON.stringify(diff)); res.push({ id: 'RESTORE', ok: diff.length === 0, ev: diff }); } } catch (e) { console.log('RESTORE ERROR ' + e.message); }
    fs.writeFileSync(path.join(OUT, 'phone545-results.json'), JSON.stringify(res, null, 1));
    process.exit(0);
  }
})();
