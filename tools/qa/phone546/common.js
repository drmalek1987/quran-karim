// Shared by phone546.js and review546.js: CDP over the app's WebView on bee81250 (no screen taps), the safety gate,
// the localStorage snapshot / restore, and CHK = the C17 + C18 measurements run inside the page on whatever is on screen.
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', OUT = __dirname, sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
// before EVERY step: no call, the app in front, no sounding alarm, no heads-up notification, daytime
function safe(where) {
  const h = new Date().getHours(); if (h < 7 || h >= 23) throw new Error('STOP: night hours at ' + where);
  const call = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || [];
  if (call.some(x => !/=0$/.test(x))) throw new Error('STOP: call state ' + call + ' at ' + where);
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  if (!/com\.quran\.karim/.test(focus)) throw new Error('STOP: focus ' + focus + ' at ' + where);
  if (sh('shell dumpsys audio').split('\n').some(l => /USAGE_ALARM/.test(l) && /state:started/.test(l))) throw new Error('STOP: alarm sounding at ' + where);
  // heads-up: a high-importance notification posted in the last 8 s (age = uptime - posttimeElapsedMs)
  const up = parseFloat(sh('shell cat /proc/uptime')) * 1000;
  for (const rec of sh('shell dumpsys notification').split('NotificationRecord(').slice(1)) { const imp = /importance=(d)/.exec(rec), post = /posttimeElapsedMs=(d+)/.exec(rec); if (imp && +imp[1] >= 4 && post && up - +post[1] < 8000) throw new Error('STOP: heads-up notification at ' + where + ' ' + rec.slice(0, 80)); }
}
const LSDUMP = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
async function attach() {
  sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(3500); safe('start');
  const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
  const p = await cdpPage('http://127.0.0.1:9222'); const ev = (f, a) => p.evaluate(f, a);
  const snap = await ev(LSDUMP); fs.writeFileSync(path.join(OUT, 'ls-snapshot-546.json'), JSON.stringify(snap));
  return { p, ev, snap };
}
async function restore(ev, snap) {
  await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap); await ev(() => { location.hash = '#/'; location.reload(); }); await sleep(3500);
  await ev(() => { if (window.syncAlarms) syncAlarms(); });
  const back = await ev(LSDUMP); const diff = Object.keys(Object.assign({}, snap, back)).filter(k => snap[k] !== back[k]);
  const lp = Object.keys(snap).filter(k => /^q\.lastPage/.test(k)).map(k => k + '=' + snap[k] + (back[k] === snap[k] ? ' same' : ' CHANGED'));
  return { diff, keys: Object.keys(back).length, lp };
}
// run in the page: everything the C17/C18 checks need on the current screen
const CHK = () => {
  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden]'); };
  const rgb = s => (s.match(/[\d.]+/g) || [0, 0, 0, 1]).map(Number), f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, L = c => 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  const R = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const cr = el => { let op = 1, bg = null; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); op *= +s.opacity; if (!bg) { const c = rgb(s.backgroundColor); if (c.length < 4 || c[3] > 0.99) bg = c; } }
    bg = bg || rgb(getComputedStyle(document.documentElement).backgroundColor); const fg = rgb(getComputedStyle(el).color), a = (fg.length > 3 ? fg[3] : 1) * op, mix = [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a));
    return +R(mix, bg).toFixed(2); };
  const o = {}; o.hash = location.hash; o.vw = innerWidth;
  const m44 = {}; ['.hz-btn.sm', '.z-sort button', '.tq-n button', '#tqTipX', '.tq-x', '.tq-pgb', '#tqPgBtn', '.tq-lnk'].forEach(sel => { const l = [...document.querySelectorAll(sel)].filter(vis).map(e => { const r = e.getBoundingClientRect(); return [+r.width.toFixed(1), +r.height.toFixed(1)]; }); if (l.length) m44[sel] = l; }); o.m44 = m44;
  o.locked = [...document.querySelectorAll('.hz-st.locked .hz-tag, .hz-st.locked .hz-why')].filter(vis).map(e => [e.textContent.trim().slice(0, 30), cr(e)]);
  const tx = document.querySelector('.ht-text'); if (tx && vis(tx)) { const bg = rgb(getComputedStyle(tx).backgroundColor); o.panel = { bg: bg.slice(0, 3).join(','), white: bg[0] + bg[1] + bg[2] > 600 }; }
  o.chips = [...document.querySelectorAll('.tq-steps li')].filter(vis).map(e => [e.textContent.trim(), e.className, cr(e)]);
  const t = document.getElementById('title'); o.title = t ? { t: t.textContent.trim(), cut: t.scrollWidth > t.clientWidth + 1 } : null;
  const hb = document.getElementById('hzPgBar'), ab = document.getElementById('ayahBar'), mic = document.getElementById('rdMic'), hd = document.querySelector('.bar');
  o.bar = hb ? { h: Math.round(hb.getBoundingClientRect().height * 10) / 10 } : null; o.ayahBar = !!ab && !ab.hidden && vis(ab); o.mic = mic ? getComputedStyle(mic).display : null; o.hasBar = document.body.classList.contains('has-bar');
  const abx = document.querySelector('.ayah-box'); if (abx) { const pb = abx.parentNode.getBoundingClientRect(); o.jump = { top: Math.round(abx.getBoundingClientRect().top), under: Math.round(hd.getBoundingClientRect().bottom), boxTop: Math.round(pb.top), boxH: Math.round(pb.height), scroll: Math.round(scrollY) }; }
  const v = document.getElementById('view'), fc = v && v.firstElementChild;
  if (fc) { const hc = fc.classList.contains('hero-card') ? fc : null, r = fc.getBoundingClientRect(), cont = document.getElementById('cont');
    o.first = { id: fc.id, cls: fc.className, hero: fc.classList.contains('hero'), x: !!document.getElementById('hzHCx'), btns: [...fc.querySelectorAll('button')].length, go: !!fc.querySelector('.hero-go'), aria: fc.getAttribute('aria-label'), h: Math.round(r.height), txt: fc.innerText.replace(/\s+/g, ' ').slice(0, 80),
      cont: cont ? { cls: cont.className, h: Math.round(cont.getBoundingClientRect().height), after: !!(fc.compareDocumentPosition(cont) & 4) } : null };
    if (hc) { const cs = getComputedStyle(hc), stops = (cs.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(rgb); const txs = [...hc.querySelectorAll('.kc-txt > *, .hzr-t *, b, small, .hero-go')].filter(e => vis(e) && e.children.length === 0 || e.classList.contains('hero-go'));
      o.first.contrast = txs.slice(0, 6).map(e => { const c = rgb(getComputedStyle(e).color), op = +getComputedStyle(e).opacity; return [e.textContent.trim().slice(0, 20), +Math.min(...stops.map(s => R([0, 1, 2].map(i => c[i] * op + s[i] * (1 - op)), s))).toFixed(2)]; }); } }
  const sc = document.querySelector('.hub-scn'); if (sc) { const r = sc.getBoundingClientRect(), c = sc.closest('.hub-card'), h3 = c && c.querySelector('h3'), b = c && c.querySelector('.hz-btn'); o.scene = { h: +r.height.toFixed(1), aria: sc.getAttribute('aria-hidden'), order: !!(h3 && b && h3.getBoundingClientRect().top < r.top && r.top < b.getBoundingClientRect().top) }; }
  o.text = (v ? v.innerText : '').replace(/\s+/g, ' ').slice(0, 1500);
  return o;
};
module.exports = { cp, fs, path, DEV, OUT, sh, sleep, cdpPage, safe, attach, restore, CHK };
