// Walk «ادخل المجلس» → «ابدأ التلقين» → «على صفحة المصحف» on the phone with the owner's own programme, screenshot each step.
// Same safety as phone545.js (CDP JS only, no screen taps, safe() before each step, localStorage restored at the end).
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const SHOTS = path.join(__dirname, '..', '..', '..', 'plans', 'hifz-phone-review', 'walk'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function cdpPage(url) {
  const list = await (await fetch(url + '/json')).json(), tg = list.find(x => /index\.html/.test(x.url)) || list[0];
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((f, r) => { ws.onopen = f; ws.onerror = r; });
  let id = 0; const waiting = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; } };
  const send = (method, params) => new Promise(f => { const i = ++id; waiting[i] = f; ws.send(JSON.stringify({ id: i, method, params })); });
  return { evaluate: async (f, a) => { const d = await send('Runtime.evaluate', { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', awaitPromise: true, returnByValue: true });
    if (d.result && d.result.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 300)); return d.result && d.result.result ? d.result.result.value : undefined; } };
}
function safe(where) {
  if ((sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || []).some(x => !/=0$/.test(x))) throw new Error('STOP call at ' + where);
  if (!/com\.quran\.karim/.test((sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0])) throw new Error('STOP focus at ' + where);
}
(async () => {
  const hour = new Date().getHours(); if (hour < 7 || hour >= 23) throw new Error('STOP: night hours');
  let p, snap, ev; const log = [];
  try {
    sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(3500); safe('start');
    const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
    p = await cdpPage('http://127.0.0.1:9222'); ev = (f, a) => p.evaluate(f, a);
    snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    fs.writeFileSync(path.join(__dirname, 'ls-snapshot-545.json'), JSON.stringify(snap));
    await ev(() => { window.__errs = []; window.addEventListener('error', e => window.__errs.push(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno)); window.addEventListener('unhandledrejection', e => window.__errs.push('rej ' + (e.reason && e.reason.message || e.reason))); });
    const state = async (step) => { await sleep(400); safe(step);
      const s = await ev(() => ({ hash: location.hash, title: (document.getElementById('title') || {}).textContent, btns: [...document.querySelectorAll('#view button, .hz-pgbar button, #hifzBar button')].filter(b => b.offsetParent).map(b => b.innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 25),
        txt: (document.getElementById('view') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 300), pgbar: !!document.getElementById('hzPgBar'), hifzBar: !!document.getElementById('hifzBar') && !document.getElementById('hifzBar').hidden,
        info: window.hzTestInfo ? window.hzTestInfo() : null, tqPg: localStorage.getItem('q.tqPg'), prog: (() => { const p = JSON.parse(localStorage.getItem('q.hzProg') || 'null'); return p && { st: p.st, from: p.from, cur: p.cur, day: p.day }; })(), errs: (window.__errs || ['(no hook)']).slice() }));
      cp.execSync('adb -s ' + DEV + ' exec-out screencap -p > "' + path.join(SHOTS, step + '.png') + '"', { shell: 'bash' });
      log.push(Object.assign({ step }, s)); console.log('== ' + step + '\n' + JSON.stringify(s, null, 1).slice(0, 2500)); };
    const clickText = (re) => ev(re => { const r = new RegExp(re); const b = [...document.querySelectorAll('button, [role=button], a')].find(x => x.offsetParent && r.test(x.innerText.trim())); if (!b) return null; b.click(); return b.innerText.trim(); }, re);

    if (process.env.ON) { await ev(on => { const p = JSON.parse(localStorage.getItem('q.hzProg')); p.on = on; localStorage.setItem('q.hzProg', JSON.stringify(p)); }, process.env.ON); await ev(() => location.reload()); await sleep(3500); }
    const P = process.env.ON ? 'on' + process.env.ON + '-' : '';
    await ev(() => { location.hash = '#/hifz'; }); await sleep(1200); await state(P + '1-hub');
    console.log('click', await clickText('^ادخل المجلس$|^ابدأ$')); await sleep(1800); await state(P + '2-majlis');
    console.log('click', await clickText('^ابدأ التلقين$')); await sleep(1800); await state(P + '3-talqin');
    console.log('click', await ev(() => { const b = document.querySelector('[data-a=pgt][data-v=p]'); if (!b) return null; b.click(); return b.innerText; })); await sleep(2500); await state(P + '4-mushaf');
    await sleep(2500); await state(P + '5-mushaf-later');
  } catch (e) { console.log('ERROR ' + e.message); }
  finally {
    fs.writeFileSync(path.join(__dirname, 'walk-results.json'), JSON.stringify(log, null, 1));
    try { if (p && snap && !process.env.KEEP) { await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap); await ev(() => { location.hash = '#/'; location.reload(); }); await sleep(3500);
      await ev(() => { if (window.syncAlarms) syncAlarms(); });
      const back = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
      console.log('restored diff', JSON.stringify(Object.keys(Object.assign({}, snap, back)).filter(k => snap[k] !== back[k]))); } } catch (e) { console.log('RESTORE ERROR ' + e.message); }
    process.exit(0);
  }
})();
