// Full review of the memorisation programme on the phone, the same method and items as the prototype critique
// (plans/hifz-proto/critique.md + shoot.js): every screen of the 5 prototype pages (p21 structure, p22 setup, p22 majlis,
// p22b talqin, p23 report) + the hub tools, in light/dark x AR/EN at the phone's own width, with
//   cut text (buttons, tab labels, headings), tap targets < 44 px, text contrast (4.5, large 3), side scroll,
//   content hidden under the tab bar, Latin digits in Arabic / Arabic in English, and an adb screencap per screen.
// Same safety as phone545.js: CDP JS only (no screen taps), call/focus/alarm check before each screen, localStorage
// snapshot restored at the end. Needs the DEBUGGABLE=1 APK_SUFFIX=-cdp copy; reinstall the release APK afterwards.
// Usage: node tools/qa/phone545/review.js [combo filter e.g. light-ar]   -> review-results.json + plans/hifz-phone-review/
const cp = require('child_process'), fs = require('fs'), path = require('path');
const DEV = 'bee81250', OUT = __dirname, sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const SHOTS = path.join(OUT, '..', '..', '..', 'plans', 'hifz-phone-review'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function cdpPage(url) {
  const list = await (await fetch(url + '/json')).json(), tg = list.find(x => /index\.html/.test(x.url)) || list[0];
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((f, r) => { ws.onopen = f; ws.onerror = r; });
  let id = 0; const waiting = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; } };
  const send = (method, params) => new Promise(f => { const i = ++id; waiting[i] = f; ws.send(JSON.stringify({ id: i, method, params })); });
  return { send, evaluate: async (f, a) => { const d = await send('Runtime.evaluate', { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', awaitPromise: true, returnByValue: true });
    if (d.result && d.result.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 300)); return d.result && d.result.result ? d.result.result.value : undefined; } };
}
function safe(where) {
  const call = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || [];
  if (call.some(x => !/=0$/.test(x))) throw new Error('STOP: call state ' + call + ' at ' + where);
  const focus = (sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0];
  if (!/com\.quran\.karim/.test(focus)) throw new Error('STOP: focus ' + focus + ' at ' + where);
  if (sh('shell dumpsys audio').split('\n').some(l => /USAGE_ALARM/.test(l) && /state:started/.test(l))) throw new Error('STOP: alarm at ' + where);
}

// the audit, run inside the page on whatever is on screen now
const AUDIT = lang => {
  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && !e.closest('[hidden]'); };
  const name = e => (e.getAttribute('aria-label') || e.textContent || e.id || e.className || e.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 40);
  const cut = [], tap = [], low = [];
  document.querySelectorAll('button, [role=button], [role=menuitem], #tabbar *, h1, h2, h3, .hz-btn, .hz-chip, .tile small, .hz-lbl').forEach(e => { if (vis(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'auto') cut.push(name(e)); });
  document.querySelectorAll('button, a[href], select, input:not([type=hidden]), [role=button], [role=menuitem]').forEach(e => { if (!vis(e) || e.closest('.quran, .ayah-text')) return; const r = e.getBoundingClientRect(); if (r.width < 43.5 || r.height < 43.5) tap.push(name(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
  const rgb = s => (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number), lum = c => { const [r, g, b] = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const bgOf = e => { let op = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); op *= +s.opacity; if (s.backgroundImage !== 'none' && !/url\(/.test(s.backgroundImage)) return { grad: true }; const c = rgb(s.backgroundColor); if (c.length < 4 ? true : c[3] > 0.9) return { c, op }; } return { c: rgb(getComputedStyle(document.body).backgroundColor), op }; };
  const seen = new Set();
  document.querySelectorAll('#view *, .sheet *, .dlg-back *, #tabbar *, header *, .hz-pgbar *, .ayah-bar *').forEach(e => {
    if (seen.size > 600 || !vis(e) || e.closest('.quran, .ayah-text, svg, img, .page-box')) return;
    const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(''); if (!own) return;
    const s = getComputedStyle(e), fg = rgb(s.color), b = bgOf(e); if (b.grad) return;
    let op = b.op * (fg.length > 3 ? fg[3] : 1); const mix = fg.slice(0, 3).map((x, i) => x * op + b.c[i] * (1 - op));
    const L1 = lum(mix), L2 = lum(b.c), cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05), fs = parseFloat(s.fontSize), big = fs >= 24 || (fs >= 18.6 && +s.fontWeight >= 700);
    const k = own.slice(0, 30); if (seen.has(k)) return; seen.add(k);
    if (cr < (big ? 3 : 4.5)) low.push(k + ' ' + cr.toFixed(2) + ' ' + Math.round(fs) + 'px');
  });
  const root = document.documentElement, hx = root.scrollWidth - root.clientWidth;
  const txt = [...document.querySelectorAll('#view, .sheet:not([hidden]), .dlg-back, #tabbar, #title, .hz-pgbar, .ayah-bar:not([hidden])')].map(e => { const c = e.cloneNode(true); c.querySelectorAll('.quran, .ayah-text, [lang], input, select, .page-box, .tq-txt, #tqText').forEach(x => x.remove()); return c.innerText || ''; }).join(' ');
  const lat = lang === 'ar' ? (txt.match(/[^\s]*[0-9][^\s]*/g) || []).slice(0, 6) : [], arb = lang === 'en' ? (txt.match(/[ء-ي][ء-ي ]{2,}/g) || []).slice(0, 6) : [];
  let under = null; const tb = document.getElementById('tabbar');
  if (tb && !tb.hidden && vis(tb)) { window.scrollTo(0, 1e7); const sc = document.scrollingElement; const last = [...document.querySelectorAll('#view *')].filter(e => vis(e) && e.children.length === 0).pop(); if (last) { const r = last.getBoundingClientRect(), t = tb.getBoundingClientRect(); if (r.bottom > t.top + 1) under = name(last) + ' ' + Math.round(r.bottom) + '>' + Math.round(t.top); } window.scrollTo(0, 0); }
  return { hash: location.hash, cut, tap, low, hx, lat, arb, under };
};

(async () => {
  const hour = new Date().getHours(); if (hour < 7 || hour >= 23) throw new Error('STOP: night hours');
  const only = process.argv[2] || '';
  let p, snap, ev; const res = [];
  try {
    sh('shell am start -n com.quran.karim/.MainActivity'); await sleep(3500); safe('start');
    const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
    p = await cdpPage('http://127.0.0.1:9222'); ev = (f, a) => p.evaluate(f, a);
    snap = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    fs.writeFileSync(path.join(OUT, 'ls-snapshot-545.json'), JSON.stringify(snap));
    const go = async (h, ms) => { await ev(h => { location.hash = h; }, h); await sleep(ms || 1000); };
    const reload = async () => { await ev(() => location.reload()); await sleep(3500); };
    const set = o => ev(o => { for (const k in o) { if (o[k] === null) localStorage.removeItem('q.' + k); else localStorage.setItem('q.' + k, JSON.stringify(o[k])); } }, o);
    const act = (a, v) => ev(([a, v]) => { const b = document.querySelector('[data-a="' + a + '"]' + (v != null ? '[data-v="' + v + '"]' : '')); if (!b) return false; b.click(); return true; }, [a, v]);
    const byId = id => ev(id => { const b = document.getElementById(id); if (!b) return false; b.click(); return true; }, id);
    const NOMEM = { hzProg: null, hzSched: null, hifzLog: null, hzRev: null, hifzScores: null, hifzAyat: null, hzHomeX: null, tqPg: null };
    const mkProg = async week => { await go('#/talqin/p', 1500);
      return ev(x => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5), dS = n => new Date((t - n) * 864e5).toISOString().slice(0, 10);
        const pr = HZP.create({ from: '112:1', to: '114:6', days: [0, 1, 2, 3, 4, 5, 6], ward: 0.25, rev: 0.25, pass: 85, known: {} }, window.ED_KFGQPC.p, t);
        Object.assign(pr, { st: 'on', adopt: [], sum: 'ربع وجه من الملك + مراجعة ربعين', sumEn: 'A quarter-page of Al-Mulk + review of two quarters', sumM: 15 });
        if (x) Object.assign(pr, { start: dS(10), week: dS(0), nMaj: 6, day: { d: dS(0), gate: 0, s: [1, 1, 1, 1], done: 1, tq: 1 },
          hist: [[5, 8, 90], [4, 6, 100], [3, 0, 80], [2, 0, 100], [1, 7, 70], [0, 4, 95]].map(([n, dt, pp]) => Object.assign({ d: dS(n), a: '112:1', b: '112:4', p: pp, t: 1, gate: 0 }, dt ? { dt } : {})) });
        return pr; }, week); };
    const prog = await mkProg(false), progW = await mkProg(true);
    const page78 = await ev(() => QA_pageOf(78, 1));
    // [prototype page, screen id, setup]
    const S = [
      ['p21', 'home-invite', async () => { await set(NOMEM); await reload(); await go('#/'); }],
      ['p21', 'home-prog-r', async () => { await set({ hzProg: prog, uiFocus: 'r' }); await reload(); await go('#/'); }],
      ['p21', 'home-prog-h', async () => { await set({ hzProg: prog, uiFocus: 'h' }); await reload(); await go('#/'); }],
      ['p21', 'focus-question', async () => { await set({ uiFocus: null }); await reload(); await go('#/'); await ev(() => window.__focusQ(true)); await sleep(500); }],
      ['p21', 'hub-noprog', async () => { await ev(() => window.qBack()); await set({ hzProg: null, uiAsk: 1 }); await reload(); await go('#/hifz'); }],
      ['p21', 'hub-prog', async () => { await set({ hzProg: prog }); await reload(); await go('#/hifz'); }],
      ['p21', 'more', async () => { await go('#/more'); }],
      ['tools', 'hifzlog', async () => { await go('#/hifzlog', 1300); }],
      ['tools', 'hifzmap', async () => { await go('#/hifzmap', 1300); }],
      ['tools', 'hifztest', async () => { await go('#/hifztest', 1300); }],
      ['tools', 'mutash', async () => { await go('#/mutash', 1300); }],
      ['p22-setup', 'setup-hello', async () => { await set({ hzProg: null, hzTips: null, hzProgOld: null, tqMode: 'p' }); await reload(); await go('#/talqin/p', 1500); }],
      ...['hello2', 'q1', 'q2', 'q3', 'q4', 'q5', 'sum'].map(v => ['p22-setup', 'setup-' + v, async () => { await act('go', v); await sleep(500); }]),
      ['p22-majlis', 'majlis-home', async () => { await set({ hzProg: prog }); await reload(); await go('#/talqin/p', 1500); }],
      ['p22-majlis', 'majlis-plan', async () => { await act('plan'); await sleep(500); }],
      ['p22-majlis', 'majlis-amount', async () => { await act('amt'); await sleep(500); }],
      ['p22-majlis', 'majlis-menu', async () => { await reload(); await go('#/talqin/p', 1500); await act('menu'); await sleep(400); }],
      ['p22-majlis', 'station-gate', async () => { await act('menu'); await sleep(200); await act('stn', 'gate'); await sleep(1500); }],
      ['p22-majlis', 'station-tq', async () => { await go('#/talqin/p', 1300); await act('stn', 'tq'); await sleep(1500); }],
      ['p23', 'weekly-report', async () => { await set({ hzProg: progW }); await reload(); await go('#/talqin/p', 1600); }],
      ['p22b', 'talqin-tool', async () => { await set({ hzProg: null, talqin: { s: 112, a: 1, b: 3, n: 3 }, tqTip: null }); await reload(); await go('#/talqin/112', 1400); }],
      ['p22b', 'talqin-sheet', async () => { await byId('tqEd'); await sleep(400); }],
      ['p22b', 'talqin-recite', async () => { await byId('tqSheetOk'); await sleep(200); await byId('tqSkip'); await sleep(300); await byId('tqHide'); await sleep(400); }],
      ['p22b', 'talqin-page', async () => { await byId('tqPgBtn'); await sleep(1600); }],
      ['p22b', 'ayah-bar', async () => { await go('#/', 600); await set({ tqPg: null }); await go('#/p/' + page78, 1500);
        const pt = await ev(pg => { const b = document.querySelector('.page-box[data-p="' + pg + '"]').getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height * 0.75)]; }, page78);
        for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: pt[0], y: pt[1], button: 'left', clickCount: 1 }); await sleep(800); }],
    ];
    const COMBOS = [['light', 'ar'], ['dark', 'ar'], ['light', 'en'], ['dark', 'en']].filter(c => !only || c.join('-') === only);
    for (const [theme, lang] of COMBOS) {
      await set(Object.assign({}, NOMEM, { theme, lang, onboarded: true, tourDone: true, uiAsk: 1 })); await reload();
      for (const [pg, id, fn] of S) {
        const tag = theme + '-' + lang + '-' + id;
        try { safe(tag); await fn(); await sleep(300); safe(tag);
          const a = await ev(AUDIT, lang); cp.execSync('adb -s ' + DEV + ' exec-out screencap -p > "' + path.join(SHOTS, tag + '.png') + '"', { shell: 'bash' });
          res.push(Object.assign({ pg, id, theme, lang }, a)); console.log(tag, a.hash, 'cut', a.cut.length, 'tap', a.tap.length, 'low', a.low.length, 'hx', a.hx, 'lat', a.lat.length, 'arb', a.arb.length, 'under', !!a.under);
        } catch (e) { if (/^STOP/.test(e.message)) throw e; res.push({ pg, id, theme, lang, err: e.message.slice(0, 200) }); console.log(tag, 'ERR', e.message.slice(0, 150)); }
      }
      await ev(() => window.qBack && window.qBack()); await go('#/', 500);
    }
  } catch (e) { console.log('ERROR ' + e.message); res.push({ id: 'ERROR', err: e.message }); }
  finally {
    try { if (p && snap) { await ev(s => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, snap); await ev(() => { location.hash = '#/'; location.reload(); }); await sleep(3500);
      await ev(() => { if (window.syncAlarms) syncAlarms(); });
      const back = await ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
      const diff = Object.keys(Object.assign({}, snap, back)).filter(k => snap[k] !== back[k]); console.log('restored keys', Object.keys(back).length, 'diff', JSON.stringify(diff)); res.push({ id: 'RESTORE', diff }); } } catch (e) { console.log('RESTORE ERROR ' + e.message); }
    fs.writeFileSync(path.join(OUT, 'review-results.json'), JSON.stringify(res, null, 1));
    process.exit(0);
  }
})();
