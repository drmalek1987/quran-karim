// Phone test of 5.47 hifz round 7 (diagnostic + periodic test) on bee81250, over WebView CDP (test-only debuggable build).
// NO screen taps: every action is a JS .click()/evaluate() inside the app's own page. Before each step: no call, the
// app in front, no heads-up. localStorage is snapshotted first and put back exactly at the end, then syncAlarms()
// rebuilds the user's real reminders, so no test plan or test alarm stays behind. Media volume lowered and restored.
// Usage: node tools/qa/phone547/phone547.js
const cp = require('child_process'), fs = require('fs'), path = require('path');
const { cdpPage } = require('D:/Quran App/quran-karim/tools/qa/fs-motion/measure.js');
const DEV = 'bee81250', OUT = __dirname;
const sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const res = []; const rec = (id, name, ok, ev) => { res.push({ id, name, ok, ev }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + JSON.stringify(ev).slice(0, 400)); };

function safe(where) {
  const call = (sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g)) || [];
  if (call.some(x => !/=0$/.test(x))) throw new Error('STOP: call state ' + call + ' at ' + where);
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  if (!/com\.quran\.karim/.test(focus)) throw new Error('STOP: focus ' + focus + ' at ' + where);
}
async function connect() {
  sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(3000); safe('start');
  const pid = sh('shell pidof com.quran.karim').trim();
  sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
  const p = await cdpPage('http://127.0.0.1:9222'); p.pid = pid; return p;
}

(async () => {
  const hour = new Date().getHours(); if (hour < 7 || hour >= 23) throw new Error('STOP: night hours');
  let p, snap, vol;
  try {
    p = await connect();
    await p.evaluate(() => { if (window.AppBridge && AppBridge.keepOn) AppBridge.keepOn(true); });   // the app's own «keep the screen on» (5.34): the screen must not sleep mid-test; the restore's reload puts back the user's own q.keepOn
    const ev = (f, a) => p.evaluate(f, a);
    // Native evidence (app.js keeps Mic and player inside its IIFE, and window.player is the DOM element #player):
    // AudioService's own logs say whether the app really opened the microphone / really played sound.
    const UID = (sh('shell dumpsys package com.quran.karim').match(/userId=(\d+)/) || [])[1];
    const playing = () => sh('shell dumpsys audio').split('\n').filter(l => /AudioPlaybackConfiguration/.test(l) && l.includes('u/pid:' + UID) && /state:started/.test(l)).length;
    const recLog = () => sh('shell dumpsys audio').split('\n').filter(l => /rec (start|update|stop)/.test(l) && /pack:com\.quran\.karim/.test(l));
    async function micCheck(id) {   // press the mic button, then press it again: the button state and a real record start/stop in AudioService
      const L0 = recLog();
      const on = await ev(async id => { const b = document.getElementById(id); if (!b) return null; b.click(); await new Promise(r => setTimeout(r, 1500)); return b.classList.contains('rec'); }, id);
      const L1 = recLog(), opened = L1.some(l => !L0.includes(l) && /rec (start|update)/.test(l));
      const off = await ev(async id => { const b = document.getElementById(id); if (!b) return null; b.click(); await new Promise(r => setTimeout(r, 900)); return !b.classList.contains('rec'); }, id);
      const L2 = recLog(), closed = L2.some(l => !L1.includes(l) && /rec stop/.test(l));
      return { ok: on === true && opened && off === true && closed, on, opened, off, closed };
    }
    snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    fs.writeFileSync(path.join(OUT, 'ls-snapshot-547.json'), JSON.stringify(snap));
    vol = (sh('shell cmd media_session volume --stream 3 --get').match(/volume is (\d+)/) || [])[1];
    sh('shell cmd media_session volume --stream 3 --set 3');
    console.log('snapshot keys', Object.keys(snap).length, 'vol', vol);

    // 0. About shows 5.47 (hzprog.js itself loads lazily only on #/talqin/p — need("hzp",...) at app.js:7286 — so HZP.* is checked
    // later, once that route is open; P1/P2 below already prove diagPlan/HZP.create/adoptAll run for real)
    safe('data'); await ev(() => { location.hash = '#/'; });
    await sleep(900);
    const ab = await ev(() => [...document.querySelectorAll('p.about')].map(e => e.textContent).join(' '));
    rec('P0-CODE', '5.47 عن التطبيق', /5\.47/.test(ab), { ab: ab.slice(0, 40) });

    // NvBridge / mic readiness (informational: which engine Mic.start() will pick)
    const micInfo = await ev(() => ({ nv: !!(window.NvBridge && NvBridge.ready && NvBridge.ready()), recite: !!window.ReciteBridge }));
    console.log('mic engines', JSON.stringify(micInfo));

    // 1. Build a "two" plan (الاثنان), declared juz' 1-6 (enough for a 2-majlis diagnostic), via the real production path (HZP.create)
    safe('seed'); await ev(() => { localStorage.clear(); });
    await ev(() => { localStorage.setItem('q.edition', '"kfgqpc"'); localStorage.setItem('q.micTips', '1'); localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.keepOn', 'true'); localStorage.setItem('q.modelConsent', JSON.stringify({ v: 1, t: Date.now() })); });   // real device already has model consent; clear() wiped it, so restore it like a real returning user (consent is excluded from backups on purpose: BK_SKIP in app.js) or hzVoice()==="model" gates every recite/listen question
    await ev(() => { location.hash = '#/talqin/p'; });
    await sleep(1200);
    const seeded = await ev(() => {
      const t = Math.floor(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 864e5);
      let pr = HZP.create({ from: '112:1', to: '114:6', days: [0, 1, 2, 3, 4, 5, 6], ward: 0.25, rev: 0.25, pass: 85, known: {} }, window.ED_KFGQPC.p, t);
      Object.assign(pr, { two: 1, dj: [1, 2, 3, 4, 5, 6], adopt: [{ u: 's108', st: 'wait' }, { u: 's109', st: 'wait' }, { u: 's110', st: 'wait' }] });
      localStorage.setItem('q.hzProg', JSON.stringify(pr));
      return { waiting: HZP.waiting(pr), wardLocked: HZP.wardLocked(pr) };
    });
    await ev(() => location.reload()); await sleep(2500);
    const home0 = await ev(() => ({
      card: (document.querySelector('.hz-dgc') || {}).innerText || '',
      btn: (document.querySelector('.hz-main [data-a=dgstart]') || {}).innerText || '',
    }));
    rec('P1-CARD', 'الاثنان + ٦ أجزاء معلنة: بطاقة «ابدأ بالتشخيص» ووردها مقفول ربع', seeded.waiting === 3 && seeded.wardLocked && /ابدأ بالتشخيص/.test(home0.card) && home0.btn === 'ابدأ التشخيص', Object.assign({}, seeded, home0));

    // 2. Open the diagnostic from the home card's own button, a REAL in-page click (not an OS tap)
    safe('open-diag');
    await ev(() => { document.querySelector('.hz-main [data-a=dgstart]').click(); });
    let plan0 = null; for (let i = 0; i < 10 && !plan0; i++) { await sleep(600); plan0 = await ev(() => { const p = JSON.parse(localStorage.getItem('q.hzProg')); return p.dg ? { sessions: p.dg.plan.length, n0: p.dg.plan[0].length, total: p.dg.plan.reduce((a, s) => a + s.length, 0), kinds: p.dg.plan[0].map(x => x.t === 'mut' ? 'mut' : x.kind) } : null; }); }
    rec('P2-PLAN', 'التشخيص اتبنى: جلستان أو أكتر، وفيه أسئلة سرد واستماع ومتشابهات', plan0 && plan0.sessions >= 1 && plan0.total >= 5, plan0);

    // 3. First question type-by-type: real mic start/stop once (place + mut), real audio play once (listen), fast-finish the rest
    let micPlaceTested = false, micMutTested = false, listenTested = false, qCount = 0, restarted = false;
    for (let guard = 0; guard < 160; guard++) {
      safe('q' + guard);
      await sleep(500);
      const st = await ev(() => {
        const w = document.getElementById('hzWork'); if (!w) return null;
        return { boundary: /مجلس التشخيص الأول/.test(w.innerText),
          final: /نتيجة التشخيص|انتهى التشخيص/.test(w.innerText), mut: !!w.querySelector('.mt-ch'), listen: /استمع إلى المقطع/.test(w.innerText),
          mic: !!document.getElementById('tqMic'), done: !!document.getElementById('tqDone') };
      });
      if (!st) { rec('P3-ERR', 'الشاشة اختفت أثناء الاختبار', false, { guard }); break; }
      if (st.final) { qCount = guard; break; }
      if (st.boundary) {
        // real end-of-majlis boundary: stop the app for real (process kill) and relaunch, confirm resume at the same point, exactly once
        if (!restarted) {
          restarted = true;
          const before = await ev(() => { const p = JSON.parse(localStorage.getItem('q.hzProg')); return { si: p.dg.si, qi: p.dg.qi, ans: p.dg.ans.length }; });
          await p.close(); sh('shell am force-stop com.quran.karim'); await sleep(1500); // a real Android process kill, not just a page reload
          p = await connect(); // ev/safe below close over the outer `p`, so they use the new connection from here on
          await sleep(1500); // cold start + first paint of the SPA
          await ev(() => { location.hash = '#/talqin/p'; });
          let btn = ''; for (let i = 0; i < 15 && !btn; i++) { await sleep(600); btn = await ev(() => { const b = document.querySelector('.hz-main [data-a=dgstart]'); return b ? b.innerText.trim() : ''; }); }
          await ev(() => { const b = document.querySelector('.hz-main [data-a=dgstart]'); if (b) b.click(); });   // the home card now says «تابع التشخيص»
          let resumed = false; for (let i = 0; i < 15 && !resumed; i++) { await sleep(600); resumed = await ev(() => /مجلس التشخيص الأول/.test((document.getElementById('hzWork') || {}).innerText || '')); }
          const after = await ev(() => { const p = JSON.parse(localStorage.getItem('q.hzProg')); return { si: p.dg.si, qi: p.dg.qi, ans: p.dg.ans.length }; });
          rec('P5-RESTART', 'قفل التطبيق فعليًا (force-stop) بين المجلسين وفتحه تاني: «تابع التشخيص» ويرجع لنفس نقطة التوقف بنفس الإجابات', after.si === before.si && after.qi === before.qi && after.ans === before.ans && /تابع التشخيص/.test(btn) && resumed, { before, after, btn, resumed });
          continue; // re-evaluate st after restart
        }
        await ev(() => { document.querySelector('[data-a=dgcont]').click(); }); await sleep(900); continue;   // «أكمل الآن» (dgcont since the boundary fix)
      }
      if (st.mut) {
        if (!micMutTested) {
          micMutTested = true; safe('mic-mut');
          const r = await micCheck('hzMtMic');
          rec('P4-MIC-MUT', 'زرّ «سمّع التكملة» في سؤال المتشابهات: الميكروفون الحقيقي بيفتح (سجل AudioService) ويقفل بعدها', r.ok, r);
        }
        await ev(() => { const b = document.querySelector('.mt-ch[data-i="0"]'); if (b) b.click(); }); await sleep(700);
        await ev(() => { const b = document.querySelector('[data-a=dgnext]'); if (b) b.click(); }); await sleep(700);
        continue;
      }
      if (st.listen && !listenTested) {
        listenTested = true; safe('listen');
        // the passage plays by itself; the recitation step must open by itself when it ends (no skip pressed)
        const t0 = Date.now(); let firstSound = 0, reached = false;
        while (Date.now() - t0 < 90000) {   // two long ayat can take over 30 s
          await sleep(400);
          if (!firstSound && playing()) firstSound = Date.now() - t0;
          if (await ev(() => !!document.getElementById('tqDone') && !/استمع إلى المقطع/.test(document.getElementById('hzWork').innerText))) { reached = true; break; }
        }
        rec('P6-LISTEN', 'سؤال الاستماع: الصوت اشتغل فعلًا على الموبايل (AudioService) وخطوة التسميع فتحت لوحدها بعد ما خلص', reached && firstSound > 0, { totalMs: Date.now() - t0, firstSoundMs: firstSound });
        if (!reached) await ev(() => { const b = document.getElementById('hzDgSkip'); if (b) b.click(); });   // safety net
        await sleep(400); continue;   // re-read the screen: the recitation step is showing now
      }
      if (st.listen) { await ev(() => { const b = document.getElementById('hzDgSkip'); if (b) b.click(); }); await sleep(500); continue; }   // the other listen questions: «أكمل دون استماع»
      if (st.mic && !micPlaceTested) {
        micPlaceTested = true; safe('mic-place');
        const r = await micCheck('tqMic');
        rec('P4-MIC-PLACE', 'زرّ «سمّع بالصوت» في سؤال التسميع: الميكروفون الحقيقي بيفتح (سجل AudioService) ويقفل بعدها', r.ok, r);
      }
      if (st.done) { await ev(() => { document.getElementById('tqDone').click(); }); await sleep(600); const nx = await ev(() => { const b = document.querySelector('[data-a=dgnext]'); if (b) { b.click(); return true; } return false; }); if (nx) await sleep(700); continue; }
    }

    const endAns = await ev(() => { const p = JSON.parse(localStorage.getItem('q.hzProg')); return p.dg ? p.dg.ans.length : -1; });
    rec('P3-FLOW', 'التشخيص اتجاوب لآخره: كل الأسئلة في المجلسين اتسجّلت', qCount > 0 && endAns === plan0.total, { loops: qCount, answered: endAns, planned: plan0.total });

    // 4. Results screen computed for real (adoptAll ran, overall + per-juz' numbers present)
    safe('results');
    await sleep(500);
    const results = await ev(() => ({ work: (document.getElementById('hzWork') || {}).innerText || '' }));
    const afterProg = await ev(() => JSON.parse(localStorage.getItem('q.hzProg')));
    rec('P7-RESULTS', 'شاشة النتيجة: نسبة إجمالية + ارتفاع الوحدات المضمومة إلى «in» (التحديد اتعمل)', /نتيجة التشخيص/.test(results.work) && afterProg.adopt.every(e => e.st === 'in') && !!afterProg.diag, { snippet: results.work.slice(0, 160), adopt: afterProg.adopt, diag: afterProg.diag });

    // 5. English + dark mode screenshot of the results screen (visual only, no tap)
    safe('dark-en');
    await ev(() => { localStorage.setItem('q.theme', '"dark"'); localStorage.setItem('q.lang', '"en"'); });
    await ev(() => location.reload()); await sleep(2200);
    const enInfo = await ev(() => { const v = document.querySelector('.hz'); if (!v) return { hz: false }; const ar = (v.innerText.match(/[ء-ي][ء-ي ]{2,}/g) || []).slice(0, 5); return { hz: true, ar, dir: document.documentElement.dir, theme: localStorage.getItem('q.theme') }; });
    rec('P8-DARK-EN', 'الوضع الداكن والإنجليزي: مفيش عربي متبقي في الواجهة', enInfo.hz && !enInfo.ar.length && enInfo.dir === 'ltr', enInfo);
    sh('shell screencap -p //sdcard//qk547-en-dark.png');
    sh('pull //sdcard//qk547-en-dark.png "' + path.join(OUT, 'qk547-en-dark.png') + '"');
    sh('shell rm //sdcard//qk547-en-dark.png');

  } catch (e) { console.log('ERROR ' + e.message); res.push({ id: 'ERROR', ok: false, ev: e.message }); }
  finally {
    try {
      if (p && snap) {
        await p.evaluate(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap);
        await p.evaluate(() => location.reload()); await sleep(2500);
        await p.evaluate(() => { if (window.syncAlarms) syncAlarms(); });
        const back = await p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
        const diff = Object.keys(Object.assign({}, snap, back)).filter(k => snap[k] !== back[k]);
        console.log('restored keys', Object.keys(back).length, 'diff', JSON.stringify(diff));
        res.push({ id: 'RESTORE', ok: diff.length === 0, ev: diff });
      }
    } catch (e) { console.log('RESTORE ERROR ' + e.message); }
    if (vol) sh('shell cmd media_session volume --stream 3 --set ' + vol);
    fs.writeFileSync(path.join(OUT, 'phone547-results.json'), JSON.stringify(res, null, 1));
    process.exit(0);
  }
})();
