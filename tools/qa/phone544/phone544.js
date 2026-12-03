// Saved from the 5.44 phone test (2026-12-02). Usage: install a test copy with setWebContentsDebuggingEnabled (same signer),
// then: NODE_PATH="$(npm root -g)" node tools/qa/phone544/phone544.js  [SKIPNOTIF=1 skips the real 70 s notification]
// Writes ls-snapshot-544.json (the user's data, git-ignored) and restores it at the end. Reinstall the release APK afterwards.
// Phone check of 5.44 (memorisation programme) on bee81250 over WebView CDP (test-only debuggable build).
// NO screen taps: every action is JS in the app's own page. Before each step: no call, no sounding alarm, the app in
// front; otherwise stop. localStorage is snapshotted first and put back exactly at the end, then syncAlarms() rebuilds
// the user's real reminders/adhans, so no test plan or test alarm stays behind. Media volume lowered and restored.
const cp = require('child_process'), fs = require('fs'), path = require('path');
const { cdpPage } = require('D:/Quran App/quran-karim/tools/qa/fs-motion/measure.js');
const DEV = 'bee81250', OUT = __dirname, sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const res = []; const rec = (id, name, ok, ev) => { res.push({ id, name, ok, ev }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + JSON.stringify(ev).slice(0, 300)); };

function safe(where) {
  const call = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || [];
  if (call.some(x => !/=0$/.test(x))) throw new Error('STOP: call state ' + call + ' at ' + where);
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  if (!/com\.quran\.karim/.test(focus)) throw new Error('STOP: focus ' + focus + ' at ' + where);
  const alarm = sh('shell dumpsys audio').split('\n').filter(l => /USAGE_ALARM/.test(l) && /state:started/.test(l));
  if (alarm.length) throw new Error('STOP: an alarm is sounding at ' + where);
}
// players of our app that are playing right now (talqin audio)
const playing = () => { const uid = (sh('shell dumpsys package com.quran.karim').match(/userId=(\d+)/) || [])[1];
  return sh('shell dumpsys audio').split('\n').filter(l => /AudioPlaybackConfiguration/.test(l) && l.includes('u/pid:' + uid) && /state:started/.test(l)).length; };

(async () => {
  const hour = new Date().getHours(); if (hour < 7 || hour >= 23) throw new Error('STOP: night hours');
  let p, snap, vol, ev;
  try {
    sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(3500); safe('start');
    const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
    p = await cdpPage('http://127.0.0.1:9222'); ev = (f, a) => p.evaluate(f, a);
    snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    fs.writeFileSync(path.join(OUT, 'ls-snapshot-544.json'), JSON.stringify(snap));
    vol = (sh('shell cmd media_session volume --stream 3 --get').match(/volume is (\d+)/) || [])[1];
    sh('shell cmd media_session volume --stream 3 --set 2');
    const go = async (h, ms) => { await ev(h => { location.hash = h; }, h); await sleep(ms || 900); };
    const reload = async () => { await ev(() => location.reload()); await sleep(3500); };
    const click = (a, v) => ev(([a, v]) => { const b = document.querySelector('.hz [data-a="' + a + '"]' + (v != null ? '[data-v="' + v + '"]' : '')); if (!b) return false; b.click(); return true; }, [a, v]);
    const txt = sel => ev(sel => (document.querySelector(sel) || {}).innerText || '', sel);
    const prog = () => ev(() => JSON.parse(localStorage.getItem('q.hzProg')));
    // capture what syncAlarms hands to the native side, and still pass it on (the Java bridge needs its own `this`)
    const capAlarms = () => ev(() => { const o = window.AppBridge; if (o.__cap) return true; const w = new Proxy(o, { get: (t, k) => k === '__cap' ? true : k === 'setAlarms' ? j => { window.__al = JSON.parse(j); return t.setAlarms(j); } : (typeof t[k] === 'function' ? (...a) => t[k](...a) : t[k]) }); window.AppBridge = w; return window.AppBridge.__cap === true; });
    console.log('snapshot keys', Object.keys(snap).length, 'lastPage', Object.keys(snap).filter(k => /lastPage/.test(k)).map(k => k + '=' + snap[k]).join(' '), 'hzProg', !!snap['q.hzProg'], 'vol', vol);

    // 1. Update over 5.43 kept the data; About says 5.44
    safe('data'); await go('#/', 800);
    const ab = await ev(() => [...document.querySelectorAll('p.about')].map(e => e.textContent).join(' '));
    rec('P1-DATA', 'Update kept the data (keys, reading position), About 5.44', Object.keys(snap).length > 30 && Object.keys(snap).some(k => /lastPage/.test(k)) && /5\.44/.test(ab), { keys: Object.keys(snap).length, ab: ab.slice(0, 60) });

    // 3. Setup: greeting, five questions, summary, mic tips, start
    safe('setup'); await ev(() => { ['q.hzProg', 'q.hzTips', 'q.hzProgOld'].forEach(k => localStorage.removeItem(k)); localStorage.setItem('q.tqMode', '"p"'); }); await reload(); await go('#/talqin/p', 1500);
    const steps = []; for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5', 'sum']) { steps.push(s + ':' + await click('go', s)); await sleep(250); }
    const sum = await txt('.hz-big'), tips = await ev(() => document.querySelectorAll('.hz-tips li').length);
    rec('P3-SETUP', 'Setup: 5 questions -> summary sentence + 4 mic tips', steps.every(s => /true$/.test(s)) && /في كل مجلس/.test(sum) && tips === 4, { steps, sum, tips });

    // 4. Mic on the real phone: «جرّب» in the tips starts recognition, state reaches listening
    safe('mic');
    // the native level test (NvBridge.micTest): prompts, then «النتيجة: …» + the routed mic, in the SAME on-screen element
    const mic = await ev(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), seen = [], t0 = Date.now();
      const b = document.querySelector('.hz-tips [data-a=mic]'); if (!b) return { btn: false }; const out0 = document.getElementById('hzMicOut'); b.click();
      for (let i = 0; i < 40; i++) { await w(500); const o = document.getElementById('hzMicOut'), t = o ? o.textContent : 'none'; if (!seen.length || seen[seen.length - 1][1] !== t) seen.push([Date.now() - t0, t]); if (/النتيجة|تعذّر/.test(t)) break; }
      return { btn: true, seen, same: out0 === document.getElementById('hzMicOut'), saved: localStorage.getItem('q.micTest') }; });
    rec('P4-MIC', 'Mic check on the phone: prompts then the result stay on screen', mic.btn && mic.same && mic.seen.some(x => /اصمت|اقرأ/.test(x[1])) && /النتيجة/.test(mic.seen[mic.seen.length - 1][1]), mic);
    await click('tipsok'); await sleep(200);
    const started = await click('start'); await sleep(800); await capAlarms();
    const pr = await prog(), home = await ev(() => [!!document.querySelector('.hz-home'), (document.querySelector('.hz-t b') || {}).innerText, [...document.querySelectorAll('.hz-st')].map(l => l.className.replace('hz-st', '').trim() + '|' + l.innerText.replace(/\s+/g, ' ').slice(0, 40))]);
    rec('P3-START', 'Start makes the plan and opens today\'s majlis', started && pr && pr.st === 'on' && home[0] && /^الورد/.test(home[1] || ''), { st: pr && pr.st, from: pr && pr.from, to: pr && pr.to, ward: pr && pr.ward, rem: pr && pr.rem, days: pr && pr.days, home });

    // 5. Talqin station plays the reciter's audio on the phone
    const noNew = await ev(() => document.querySelector('.hz').innerText.replace(/\s+/g, ' ').match(/[^.]*(لا ورد جديد|بلا ورد جديد|المراجعة المتأخرة|متأخر)[^.]*/) || null);
    safe('talqin'); let tqOpen = await ev(() => { const b = document.querySelector('.hz-go[data-v=tq]'); if (!b) return false; b.click(); return true; });
    if (!tqOpen) { await ev(() => localStorage.setItem('q.tqMode', '"s"')); await go('#/talqin/112', 1500); tqOpen = 'simple:' + await ev(() => !!document.getElementById('tqPlay')); } await sleep(800);
    const lbl = await txt('#hzLbl'); await ev(() => { const b = document.getElementById('tqPlay'); if (b) b.click(); });
    let pl = 0; for (let i = 0; i < 10 && !pl; i++) { await sleep(1000); pl = playing(); }
    await ev(() => { const b = document.getElementById('tqPlay'); if (b) b.click(); if (window.audio && audio.pause) audio.pause(); document.querySelectorAll('audio').forEach(a => a.pause()); }); await sleep(500);
    rec('P5-TALQIN', 'Talqin on today\'s portion plays audio on the phone', tqOpen && pl > 0, { tqOpen, lbl, players: pl });
    await ev(() => localStorage.setItem('q.tqMode', '"p"')); await go('#/talqin/p', 1200);

    // 8/9. Review and mutashabihat stations render from the reader's own data (states only, nothing recited)
    safe('stations'); const sts = await ev(() => [...document.querySelectorAll('.hz-st')].map(l => l.className.replace('hz-st', '').trim() + '|' + l.innerText.replace(/\s+/g, ' ').slice(0, 50)));
    rec('P8-STATIONS', 'Majlis stations listed (4, or review + mutashabihat on a no-new day)', sts.length >= 4 || (sts.length === 2 && /المراجعة/.test(sts[0]) && /المتشابهات/.test(sts[1])), { sts, noNew });

    // 12. Reminder: syncAlarms hands a «rem» at 07:00 on plan days; then a real one in ~70 s reaches the notification shade
    safe('reminder'); await ev(() => { const p = JSON.parse(localStorage.getItem('q.hzProg')); p.rem = '07'; localStorage.setItem('q.hzProg', JSON.stringify(p)); syncAlarms(); });
    const al = await ev(() => (window.__al || []).filter(e => e.kind === 'rem' && /مجلس/.test(e.title)).map(e => { const d = new Date(e.at); return [d.getDay(), d.getHours() + ':' + d.getMinutes(), e.hash]; }));
    const days = pr ? pr.days : [];
    rec('P12-SCHED', 'Majlis reminder scheduled at 07:00 on plan days only, opens #/talqin/p', al.length > 0 && al.every(a => a[1] === '7:0' && a[2] === '#/talqin/p' && days.indexOf(a[0]) >= 0), { n: al.length, first: al.slice(0, 4), days });
    if (!process.env.SKIPNOTIF) { const at = Date.now() + 70e3;
    await ev(at => AppBridge.setAlarms(JSON.stringify([{ at, kind: 'rem', title: 'مجلس الحفظ', text: 'حان موعد مجلس الحفظ: ورد اليوم في انتظارك.', hash: '#/talqin/p' }])), at);
    let nf = ''; for (let i = 0; i < 24 && !nf; i++) { await sleep(5000); const d = sh('shell dumpsys notification --noredact'); const i0 = d.indexOf('pkg=com.quran.karim'); if (i0 >= 0 && /مجلس الحفظ|حان موعد مجلس/.test(d.slice(i0, i0 + 4000))) nf = (d.slice(i0, i0 + 4000).match(/android\.title=[^\n]*/) || ['found'])[0]; }
    await ev(() => syncAlarms());   // the user's real schedule back at once
    rec('P12-NOTIF', 'A majlis reminder fires on the phone (notification shown)', !!nf, { nf, waited_s: Math.round((Date.now() - at + 70e3) / 1000) }); }

    // 13. Pause 7 days: no completion date, no reminder; end pause: back as it was
    safe('pause'); await go('#/talqin/p', 1000); await click('plan'); await sleep(300);
    const pz = await ev(() => { const b = document.querySelector('.hz-chip[data-a=pause][data-v="7"]'); if (!b) return false; b.click(); return true; }); await sleep(600);
    const ps = await ev(() => ({ st: JSON.parse(localStorage.getItem('q.hzProg')).st, tx: document.querySelector('.hz').innerText.replace(/\s+/g, ' ').slice(0, 200), rem: (window.__al || []).filter(e => e.kind === 'rem' && /مجلس/.test(e.title)).length }));
    await click('endpause'); await sleep(600); const ps2 = await ev(() => ({ st: JSON.parse(localStorage.getItem('q.hzProg')).st, rem: (window.__al || []).filter(e => e.kind === 'rem' && /مجلس/.test(e.title)).length }));
    rec('P13-PAUSE', 'Pause: no reminders while paused; end pause brings them back', pz && ps.st === 'pause' && ps.rem === 0 && ps2.st === 'on' && ps2.rem > 0, { pz, ps, ps2 });

    // 14. Edit plan: change the amount -> new expected completion date
    safe('edit'); await go('#/talqin/p', 1000); await click('plan'); await sleep(300); const amt = await click('amt'); await sleep(300);
    const before = await prog();
    const sel = await ev(() => { const s = document.querySelector('.hz select[data-c=t0]'); if (!s) return null; s.value = '100'; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; }); await sleep(400);
    const etx = await ev(() => document.querySelector('.hz').innerText.replace(/\s+/g, ' ')); await click('amtsave'); await sleep(400); const dlg = await txt('.dlg-msg'); await ev(() => { const y = document.querySelector('.dlg-yes'); if (y) y.click(); }); await sleep(600); const after = await prog();
    rec('P14-AMOUNT', 'Change the amount: preview of the new date, plan saved', amt && sel && /بعد التغيير/.test(etx) && after.to !== before.to && after.st === 'on', { sel, dlg: dlg.slice(0, 120), to0: before.to, to1: after.to, prev: (etx.match(/[^.]*بعد التغيير[^.]*/) || [''])[0] });

    // 15. Dark mode + English: readable, no Arabic UI
    safe('dark-en'); await ev(() => { localStorage.setItem('q.theme', '"dark"'); localStorage.setItem('q.lang', '"en"'); }); await reload(); await go('#/talqin/p', 1500);
    const en = await ev(() => { const v = document.querySelector('.hz'); if (!v) return { hz: false }; const c = v.cloneNode(true); c.querySelectorAll('.quran,.ay-text,.qq,[lang=ar]').forEach(e => e.remove());
      const ar = (c.innerText.match(/[ء-ي][ء-ي ]{2,}/g) || []).slice(0, 5); const t = document.querySelector('.hz-t b') || v; const cs = getComputedStyle(t), bg = getComputedStyle(document.body).backgroundColor;
      return { hz: true, ar, dir: document.documentElement.dir, fg: cs.color, bg }; });
    const lum = s => { const m = (s || '').match(/\d+(\.\d+)?/g) || [0, 0, 0]; const [r, g, b] = m.slice(0, 3).map(x => { x = x / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cr = en.hz ? (Math.max(lum(en.fg), lum(en.bg)) + 0.05) / (Math.min(lum(en.fg), lum(en.bg)) + 0.05) : 0;
    rec('P15-DARK-EN', 'Dark + English: no Arabic UI, LTR, text contrast >= 4.5', en.hz && !en.ar.length && en.dir === 'ltr' && cr >= 4.5, Object.assign(en, { contrast: +cr.toFixed(2) }));
  } catch (e) { console.log('ERROR ' + e.message); res.push({ id: 'ERROR', ok: false, ev: e.message }); }
  finally {
    try { if (p && snap) { await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap); await ev(() => location.reload()); await sleep(3500);
      await ev(() => { if (window.syncAlarms) syncAlarms(); });
      const back = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
      const diff = Object.keys(Object.assign({}, snap, back)).filter(k => snap[k] !== back[k]);
      console.log('restored keys', Object.keys(back).length, 'diff', JSON.stringify(diff)); res.push({ id: 'RESTORE', ok: diff.length === 0, ev: diff }); } } catch (e) { console.log('RESTORE ERROR ' + e.message); }
    if (vol) sh('shell cmd media_session volume --stream 3 --set ' + vol);
    fs.writeFileSync(path.join(OUT, 'phone544-results.json'), JSON.stringify(res, null, 1));
    process.exit(0);
  }
})();
