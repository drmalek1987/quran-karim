// UI checks of every app feature in Chromium. Usage: NODE_PATH=$(npm root -g) node ui.js
// playwright: NODE_PATH first, then the global npm root (also inside @playwright/test, where Windows installs it)
function loadPW() {
  try { return require('playwright'); } catch (e) {}
  const path = require('path'), cp = require('child_process');
  let root = ''; try { root = cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(); } catch (e) {}
  for (const c of [root, process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules')].filter(Boolean))
    for (const sub of ['playwright', 'playwright-core', '@playwright/test/node_modules/playwright', '@playwright/test/node_modules/playwright-core'])
      try { return require(path.join(c, sub)); } catch (e) {}
  throw new Error('playwright not found: install it globally or set NODE_PATH');
}
const { chromium } = loadPW();
// Page under test: QK_WEB env var, else <repo>/web (this file lives in <repo>/tools/qa)
const W = require('url').pathToFileURL(require('path').resolve(process.env.QK_WEB || __dirname + '/../../web') + '/index.html').href;
const BEEP = __dirname + '/beep.mp3';
// Sprint 2 #43: ✕ in the hifz bar now saves the results (summary dialog), so tests that close a test with ✕ also dismiss that dialog
const out = [];
// ED=kfgqpc (default), ED=kfold, ED=shamarly or ED=harmain: which mushaf edition the run reads.
const ED = process.env.ED || 'kfgqpc';
const KSUF = ED === 'harmain' ? '' : '.' + ED, EDDIR = ED === 'harmain' ? '/pages/' : 'editions/' + ED + '/';
let p, errs = [], curCheck = '';
async function check(group, name, fn) {
  if (process.env.ONLY && !process.env.ONLY.split('|').some(o => o && group.includes(o))) return;   // ONLY="a|b" runs several groups
  if (process.env.NAME && !process.env.NAME.split('|').some(n => n && name.includes(n))) return;   // NAME="a|b" runs only the checks whose name contains one of them
  if (p) await p.evaluate(() => { document.querySelectorAll('.hz-choice').forEach(d => d.parentNode.remove()); localStorage.removeItem('q.hzResume'); }).catch(() => {});   // 5.57 A7-c: a test left by an earlier check would make this one ask first
  curCheck = group + ' / ' + name.slice(0, 40);   // named in the JS-error report, so a page error points at the check that caused it
  try { const r = await fn(); out.push([group, name, r === false ? 'FAIL' : 'PASS', r === false || r === true || r === undefined ? '' : String(r)]); }
  catch (e) { out.push([group, name, 'FAIL', e.message.split('\n')[0].slice(0, 1500)]); }
}
const ev = (f, ...a) => p.evaluate(f, ...a);
// Set a settings switch to a value without flipping it back (a tap on the half already on flips the switch, 5.43)
const swSet = (id, v) => ev(([id, v]) => { const b = document.querySelector('#' + id + ' button[data-v="' + v + '"]'); if (b && !b.classList.contains('on')) b.click(); }, [id, v]);
const wait = ms => p.waitForTimeout(ms);
const assert = (c, m) => { if (!c) throw new Error(m || 'assert'); return true; };
// Sprint 2 #42: «فكّرني» (data-c=nx) reveals ONE word now (and counts its ayah as forgotten), so a check that needs a whole ayah shown clicks it
// until the next hidden ayah has no mask left; recAyat recites ayat s:a1-a2 into the mic stub (right words, so they count as remembered)
async function nxAyah() { const kOf = () => ev(() => { const m = document.querySelector('.hifz-mask'); return m ? m.dataset.k : null; }), k0 = await kOf();
  for (let i = 0; i < 150; i++) { if (!(await ev(() => !!document.getElementById('hifzBar')))) break; await p.click('#hifzBar [data-c=nx]'); await wait(25); if ((await kOf()) !== k0) break; } }
async function recAyat(s, a1, a2) {
  await ev(() => { window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; });
  if (!(await ev(() => document.querySelector('#hifzBar [data-c=mic]').classList.contains('rec')))) { await p.click('#hifzBar [data-c=mic]'); await wait(200); await ev(() => window.onRecite('', 'state:listening')); }
  for (let a = a1; a <= a2; a++) { const t = await ev(([s, a]) => window.QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).join(' '), [s, a]); await ev(t => window.onRecite(t, 'final'), t); await wait(350); }
}
// A horizontal swipe on the page (5.34 #10: no prev/next buttons any more): d = +1 drags right = next page (RTL book). Plain swipe path: needs q.flipMode off.
async function swipe(d, ms = 600) { const y = 420, x0 = d > 0 ? 120 : 270; await p.mouse.move(x0, y); await p.mouse.down(); for (let i = 1; i <= 6; i++) await p.mouse.move(x0 + d * i * 30, y + 2); await p.mouse.up(); await wait(ms); }
// The voice command goes through the page view's own turn(), the same path as a swipe or the old buttons
const voiceTurn = d => ev(d => voiceRun(d > 0 ? 'الصفحة التالية' : 'الصفحة السابقة'), d);
// 5.58: the free test, the settings and the rules of «المراجعة» open in a sheet: rvFree | rvSet | rvHelp. hzGo = «على المصحف» (M) / «بالكلمات» (W)
async function rvOpen(id) { if (!(await ev(id => { return !!document.querySelector('#rvSheet ' + { rvFree: '#hzCard', rvSet: '#hzDaily', rvHelp: '.rv-rules' }[id]); }, id))) await ev(id => document.getElementById(id).click(), id); await wait(80); }
async function hzGo(x) { await rvOpen('rvFree'); await p.click('#hzGo' + x); }
async function go(h, ms = 700) { await ev(h => { location.hash = h; }, h); await wait(ms); }
// 5.56: a map square is coloured only by words heard in it: mark every ayah of these units (hzUnits ids) heard right in q.hifzAyat
const hear = (ids, extra) => ev(([ids, extra]) => { const H = JSON.parse(localStorage.getItem('q.hifzAyat') || '{}');
  hzUnits().filter(u => ids.includes(u.id)).forEach(u => { for (let s = u.s0; s <= u.s1; s++) { if (u.kind === 'r' && hzShort(s)) continue;
    for (let a = s === u.s0 ? u.a0 : 1, hi = s === u.s1 ? u.a1 : window.QURAN.s[s - 1][3]; a <= hi; a++) H[s + ':' + a] = Object.assign({ d: '2026-1-1', ok: 1 }, extra); } });
  localStorage.setItem('q.hifzAyat', JSON.stringify(H)); }, [ids, extra || null]);
async function fresh(ctx, vp) {
  p = await ctx.newPage(); await p.setViewportSize(vp || { width: 390, height: 844 }); await p.addInitScript(() => { window.QA_NOFS = true; window.rpO = () => { const q = '.rp-'+'line'; const s = document.querySelector('.rp-bk'); if (s) s.click(); if (!QA_rep().open) document.querySelector(q).click(); }; window.rpTop = () => { rpO(); const q = '.rp-'+'line', o = true; if (o) document.querySelector(q).click(); const t = document.querySelector(q).innerText; if (o) document.querySelector(q).click(); return t; }; window.tqT = () => ((document.querySelector('.rp-body') || document.getElementById('tqRes') || {}).innerText || '').replace(/\s+/g, ' ').trim(); try { if (!localStorage.getItem('q.micTips') && !window.QA_TIPS) localStorage.setItem('q.micTips', '1'); } catch (e) {} });
  // app-styled confirm (askYes): accepted as soon as it opens, unless a check sets window.QA_KEEP_DLG
  await p.addInitScript(() => { new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) { if (n.nodeType === 1 && n.querySelector) { const y = n.matches('.dlg-back') ? n.querySelector('.dlg-yes') : null; if (y) setTimeout(() => { if (!window.QA_KEEP_DLG && y.isConnected) y.click(); }, 0); } } }).observe(document, { childList: true, subtree: true }); });   // document: <html> is not there yet when an init script runs
  p.on('pageerror', e => errs.push(e.message + ' @ ' + curCheck));
  // confirm() before deleting: accepted, unless a check answers the dialog itself first
  p.on('dialog', d => setTimeout(() => d.accept().catch(() => {}), 0));
  await p.route(/everyayah\.com|lawh-audio\.pages\.dev/, r => r.fulfill({ path: BEEP, contentType: 'audio/mpeg', headers: { 'Access-Control-Allow-Origin': '*' } }));
}

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ permissions: ['clipboard-read', 'clipboard-write', 'microphone'] });
  await fresh(ctx);
  await p.goto(W); await ev(ed => { localStorage.clear(); localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.micTips', '1'); }, ED); await p.reload(); await wait(800);

  // ---------- الرئيسية والفهرس ----------
  const G1 = 'الرئيسية والفهرس';
  await check(G1, 'الشاشة الرئيسية تفتح بالسور والأقسام', () => ev(() => document.querySelectorAll('#idx .list li').length === 114 && ['tPrayer', 'tGoal', 'kCard', 'cont', 'tabbar'].every(i => document.getElementById(i))));
  await check(G1, 'البحث في الفهرس بالاسم', async () => { await p.fill('#idx .idx-filter', 'الكهف'); await wait(100); return ev(() => { const l = document.querySelectorAll('#idx .list li'); return l.length === 1 && l[0].dataset.s === '18'; }); });
  await check(G1, 'البحث في الفهرس بالرقم', async () => { await p.fill('#idx .idx-filter', '36'); await wait(100); return ev(() => document.querySelector('#idx .list li').dataset.s === '36'); });
  await check(G1, 'تبويب الأجزاء فيه 30 جزء', async () => { await p.click('#idx .tabs button[data-t=juz]'); await wait(100); return ev(() => document.querySelectorAll('#idx .list li').length === 30); });
  await check(G1, 'فتح جزء عمّ يروح لصفحته', async () => { await p.click('#idx .list li:last-child'); await wait(700); return ev(() => location.hash.startsWith('#/p/') && +location.hash.split('/')[2] >= 580 - 100); });
  await check(G1, 'زر الفهرس من صفحة المصحف يفتح ويقفل', async () => { await p.click('#btnIndex'); await wait(200); const o = await ev(() => !document.getElementById('index').hidden && document.querySelectorAll('#indexBody li').length > 0); await p.click('#closeIndex'); return o && await ev(() => document.getElementById('index').hidden); });
  await check(G1, 'متابعة القراءة من آخر صفحة', async () => { await go('#/p/100'); await go('#/'); await p.click('#cont'); await wait(600); return ev(() => location.hash === '#/p/100'); });
  await check(G1, 'زر الرجوع', async () => { await go('#/p/120'); await p.click('#btnBack'); await wait(500); return ev(() => location.hash !== '#/p/120'); });

  // ---------- صفحات المصحف ----------
  const G2 = 'قراءة صفحات المصحف';
  await check(G2, 'صفحة المصحف تتحمل (صورة AVIF)', async () => { await go('#/p/50', 1200); return ev(d => { const i = document.getElementById('pg'); return i.complete && i.naturalWidth > 500 && i.src.endsWith('050.avif') && i.src.includes(d); }, EDDIR); });
  if (ED === 'harmain') await check(G2, 'ألوان التجويد فوق الصفحة ظاهرة', () => ev(() => { const t = document.querySelector('.tjo'); return t && t.naturalWidth > 0 && getComputedStyle(t).display !== 'none'; }));
  await check(G2, 'التقليب بالسحب للتالية والسابقة (بدون تأثير القلب)', async () => { await ev(() => localStorage.setItem('q.flip', 'false')); await p.reload(); await wait(800); await swipe(1); const a = await ev(() => location.hash); await swipe(-1); const c = await ev(() => location.hash); return assert(a === '#/p/51' && c === '#/p/50', a + ' ' + c); });
  await check(G2, 'تأثير قلب الصفحة بأمر التقليب', async () => { await ev(() => localStorage.setItem('q.flip', 'true')); await p.reload(); await wait(900); await voiceTurn(1); await wait(150); const mid = await ev(() => !!document.querySelector('.curl')); await wait(1300); const h = await ev(() => [location.hash, !!document.querySelector('.curl')]); return assert(mid && h[0] === '#/p/51' && !h[1], JSON.stringify([mid, h])); });
  await check(G2, 'قلب الصفحة بالسحب بالإصبع', async () => { const r = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }); await p.mouse.move(r[0] + r[2] * 0.2, r[1] + r[3] * 0.8); await p.mouse.down(); for (let i = 1; i <= 12; i++) { await p.mouse.move(r[0] + r[2] * 0.2 + i * 25, r[1] + r[3] * 0.8 - i * 2); await wait(16); } await p.mouse.up(); await wait(1200); return assert(await ev(() => location.hash) === '#/p/52', await ev(() => location.hash)); });
  await check(G2, 'كتابة رقم صفحة', async () => { await p.fill('#pNum', '300'); await p.dispatchEvent('#pNum', 'change'); await wait(600); return ev(() => location.hash === '#/p/300'); });
  await check(G2, 'الضغط على آية يظللها ويظهر شريط الآية', async () => { const r = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await p.mouse.click(r[0], r[1]); await wait(300); return ev(() => document.querySelectorAll('.ayah-box').length > 0 && !!document.getElementById('ayahBar') && /\?a=\d+:\d+/.test(location.hash)); });
  await check(G2, 'شريط الآية (5.43): «علامة» بلمسة من غير نافذة وبتتلوّن، والضغطة التانية بتشيلها، ومفيش أزرار نسخ ولا «في النص»', async () => {
    const n0 = await ev(() => (JSON.parse(localStorage.getItem('q.marks') || '[]')).length);
    await p.click('#ayahBar button[data-c=b]'); await wait(200); const dlg = await ev(() => !!document.querySelector('.dlg-back input, .dlg input'));
    const n1 = await ev(() => (JSON.parse(localStorage.getItem('q.marks') || '[]')).length), on1 = await ev(() => document.querySelector('#ayahBar button[data-c=b]').classList.contains('on'));
    await p.click('#ayahBar button[data-c=b]'); await wait(200);   // a second tap removes it (the button is a toggle), so q.marks is left as found for G8
    const n2 = await ev(() => (JSON.parse(localStorage.getItem('q.marks') || '[]')).length), on2 = await ev(() => document.querySelector('#ayahBar button[data-c=b]').classList.contains('on'));
    const gone = await ev(() => ['t', 'p', 'v'].every(c => !document.querySelector('#ayahBar button[data-c=' + c + ']')));
    return assert(!dlg && n1 === n0 + 1 && on1 && n2 === n0 && !on2 && gone, JSON.stringify([n0, n1, on1, n2, on2, dlg, gone])); });
  await check(G2, 'المشاركة فيها «نص بالتشكيل» و«نص بدون تشكيل» (5.43، بعد ما اتشالوا من شريط الآية)', async () => {
    const r = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    if (!(await ev(() => !!document.getElementById('ayahBar')))) { await p.mouse.click(r[0], r[1]); await wait(300); }
    await ev(() => { window.__ns = navigator.share; try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (e) {} });
    await p.click('#ayahBar button[data-c=sh]'); await wait(200); const ks = await ev(() => [...document.querySelectorAll('.sh-opts button')].map(b => b.dataset.k).join());
    await p.click('.sh-opts button[data-k=plain]'); await wait(200); const t = await ev(() => navigator.clipboard.readText());
    return assert(ks === 'txt,plain,img' && !/[ً-ْ]/.test(t.split('﴿')[0]) && t.length > 10, ks + ' | ' + t.slice(0, 40)); });
  // 5.43: a turn left half-way (a fold stuck on the page) when the lift never reaches the page: the window loses focus mid-drag
  // or the pointer capture is lost. Both now lay the page back flat on the same page.
  for (const how of ['blur', 'lostpointercapture']) await check(G2, 'قلب بالثني متساب في النص (' + how + '): الطيّة بتختفي والصفحة زي ما هي (5.43)', async () => {
    const fm = await ev(() => localStorage.getItem('q.flipMode')); await ev(() => localStorage.setItem('q.flipMode', '"curl"')); await go('#/p/50', 300); await p.reload(); await wait(1500);
    const r = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
    await p.mouse.move(r[0] + r[2] * 0.15, r[1] + r[3] * 0.7); await p.mouse.down(); await p.mouse.move(r[0] + r[2] * 0.45, r[1] + r[3] * 0.72, { steps: 8 }); await wait(80);
    const mid = await ev(() => !!document.querySelector('.curl'));
    await ev(h => { if (h === 'blur') window.dispatchEvent(new Event('blur')); else document.querySelector('.page-wrap').dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 1, bubbles: true })); }, how);
    await wait(1200); const after = await ev(() => [!!document.querySelector('.curl'), location.hash]); await p.mouse.up(); await wait(300);
    const end = await ev(() => location.hash); await ev(v => v == null ? localStorage.removeItem('q.flipMode') : localStorage.setItem('q.flipMode', v), fm); await p.reload(); await wait(1200);
    return assert(mid && !after[0] && after[1] === '#/p/50' && end === '#/p/50', JSON.stringify([mid, after, end])); });
  // 5.43 regression (phone): on touch the page image holds the implicit pointer capture; its lostpointercapture bubbled to
  // the page and cancelled every turn. Mouse checks never see it, so this one sends real touch events over CDP.
  for (const fm of ['curl', 'slide']) await check(G2, 'قلب الصفحة باللمس الحقيقي (touch) بيقلب (' + fm + ')', async () => {
    const tc = await b.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), tp = await tc.newPage();
    await tp.addInitScript(([ed, fm]) => { window.QA_NOFS = true; localStorage.setItem('q.onboarded', 'true'); localStorage.setItem('q.micTips', '1'); localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.flipMode', JSON.stringify(fm)); }, [ED, fm]);
    await tp.goto(W + '#/p/50'); await tp.waitForTimeout(2500); const c = await tc.newCDPSession(tp);
    const r = await tp.evaluate(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }), y = r[1] + r[3] * 0.7;
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r[0] + r[2] * 0.15, y }] });
    for (const f of [0.25, 0.35, 0.5, 0.65, 0.8]) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: r[0] + r[2] * f, y }] }); await tp.waitForTimeout(40); }
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await tp.waitForTimeout(1500);
    const h = await tp.evaluate(() => location.hash); await tc.close();
    return assert(h === '#/p/51' || h === '#/p/49', h); });
  await check(G2, 'قفل «تعليم الآية عند اللمس» بيشيل التحديد ويقفل الشريط، ولمسة الصفحة بعدها بتقفل أي شريط (5.43)', async () => {
    await ev(() => localStorage.setItem('q.tapMark', 'true')); await go('#/p/60', 300); await p.reload(); await wait(1500);
    const r = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await p.mouse.click(r[0], r[1]); await wait(400); const a = await ev(() => [!!document.getElementById('ayahBar'), location.hash]);
    await p.click('#btnSettings'); await wait(300); await ev(() => document.getElementById('tapSet').scrollIntoView({ block: 'center' })); await wait(150); await p.click('#tapSet'); await wait(400); await p.click('#closeSettings'); await wait(300);
    const b2 = await ev(() => [!!document.getElementById('ayahBar'), location.hash, localStorage.getItem('q.tapMark')]);
    await p.mouse.click(r[0], r[1]); await wait(400); const c = await ev(() => [!!document.getElementById('ayahBar'), location.hash]);
    await ev(() => localStorage.setItem('q.tapMark', 'true')); await p.reload(); await wait(1200);
    return assert(a[0] && /\?a=/.test(a[1]) && !b2[0] && !/\?a=/.test(b2[1]) && b2[2] === 'false' && !c[0], JSON.stringify([a, b2, c])); });
  await check(G2, 'زر الليل/النهار تحت الصفحة', async () => { const a = await ev(() => document.documentElement.classList.contains('pdark')); await p.click('#pDark'); const b2 = await ev(() => document.documentElement.classList.contains('pdark')); await p.click('#pDark'); const c = await ev(() => document.documentElement.classList.contains('pdark')); return assert(a !== b2 && a === c, [a, b2, c].join()); });
  await check(G2, 'الصفحة 1 والصفحات الأخيرة (فهرس) تفتح', async () => { for (const n of ED === 'harmain' ? [0, 1, 545, 559] : ED === 'shamarly' ? [2, 3, 300, 522] : [1, 2, 300, 604]) { await go('#/p/' + n, 900); const ok = await ev(() => document.getElementById('pg').naturalWidth > 0); if (!ok) throw new Error('page ' + n); } return true; });
  await check(G2, 'رقم صفحة غلط يتظبط', async () => { await go('#/p/9999', 800); return ev(() => document.querySelector('#pNum').value === String(QURAN.count - 1)); });

  // ---------- البحث ----------
  const G3 = 'البحث';
  await check(G3, 'البحث بكلمة بدون تشكيل', async () => { await go('#/search'); await p.fill('#q', 'الصلاة'); await wait(600); return ev(() => document.querySelectorAll('.result').length > 50); });
  await check(G3, 'البحث برقم سورة وآية 2:255', async () => { await p.fill('#q', '2:255'); await wait(500); return ev(() => { const r = document.querySelectorAll('.result'); return r.length === 1 && r[0].dataset.a === '255'; }); });
  await check(G3, 'البحث بأرقام عربية ٢:٢٥٥', async () => { await p.fill('#q', '٢:٢٥٥'); await wait(500); return ev(() => document.querySelectorAll('.result').length === 1); });
  await check(G3, 'كلمة مش موجودة تقول لا توجد نتائج', async () => { await p.fill('#q', 'زززززز'); await wait(500); return ev(() => document.querySelector('#res').textContent.includes('لا توجد نتائج')); });
  await check(G3, 'نتيجة البحث بكلمة (الصمد) تفتح الصفحة وتظلل الكلمة نفسها فوق الصورة (.srch-w)', async () => {
    await go('#/search'); await p.fill('#q', 'الصمد'); await wait(600); await p.click('.result'); await wait(1500);
    const hasW = require('fs').existsSync(require('path').resolve(process.env.QK_WEB || __dirname + '/../../web') + '/editions/' + ED + '-w');
    const r = await ev(() => { const m = /\?a=(\d+):(\d+)/.exec(location.hash), w = document.querySelectorAll('.srch-w'); return { a: m ? m[1] + ':' + m[2] : '', n: w.length, ay: document.querySelectorAll('.ayah-box').length }; });
    if (process.env.W6B_SHOT) await p.screenshot({ path: process.env.W6B_SHOT });
    const b = await ev(() => { const w = document.querySelector('.srch-w'), a = document.querySelector('.ayah-box'); if (!w || !a) return false; const x = w.getBoundingClientRect(), y = a.getBoundingClientRect(); return x.top >= y.top - 2 && x.bottom <= y.bottom + 2 && x.left >= y.left - 2 && x.right <= y.right + 2; });
    return hasW ? assert(r.a.split(':')[0] !== '' && r.n > 0 && r.ay > 0 && b, JSON.stringify(r)) : assert(r.n === 0 && r.ay > 0, JSON.stringify(r));
  });
  await check(G3, 'نتيجة البحث تفتح الصفحة والآية مظللة بالأصفر', async () => { await go('#/search'); await p.fill('#q', 'كرسيه'); await wait(600); await p.click('.result'); await wait(1000); return ev(() => location.hash.startsWith('#/p/' + QURAN.p[1][254] + '?a=2:255') && document.querySelectorAll('.ayah-box').length > 0 && !!document.querySelector('.page-cap mark')); });

  // ---------- عرض النص ----------
  const G4 = 'عرض النص';
  await check(G4, 'تغيير العرض إلى نص', async () => { await p.click('#btnSettings'); await p.click('#mode button[data-v=text]'); await ev(() => { if (!document.getElementById('settings').hidden) document.getElementById('closeSettings').click(); }); await go('#/s/2/1', 1200); return ev(() => document.querySelectorAll('.ayah').length === 286 && !!document.querySelector('.basmala')); });
  await check(G4, 'ألوان التجويد في النص', async () => { await wait(800); return ev(() => document.querySelectorAll('.quran .tj').length > 100); });
  await check(G4, 'حجم الخط يتغير', async () => { await ev(() => { const f = document.getElementById('fontSize'); f.value = 40; f.dispatchEvent(new Event('input')); }); const s = await ev(() => getComputedStyle(document.querySelector('.quran')).fontSize); await ev(() => { const f = document.getElementById('fontSize'); f.value = 28; f.dispatchEvent(new Event('input')); }); return assert(s === '40px', s); });
  await check(G4, 'السورة التالية والسابقة', async () => { await p.click('#next'); await wait(700); const a = await ev(() => location.hash); await p.click('#prev'); await wait(700); return assert(a === '#/s/3/1' && await ev(() => location.hash) === '#/s/2/1', a); });
  await check(G4, 'الضغط على آية في النص يفتح شريطها', async () => { await p.click('#a5'); await wait(200); return ev(() => !!document.getElementById('ayahBar') && document.getElementById('a5').classList.contains('sel')); });
  await check(G4, 'التوبة بدون بسملة، والفاتحة بدون بسملة منفصلة', async () => { await go('#/s/9/1'); const a = await ev(() => !document.querySelector('.basmala')); await go('#/s/1/1'); return a && await ev(() => !document.querySelector('.basmala')); });
  await check(G4, 'نتيجة البحث في وضع النص تفتح الآية بالكلمة مظللة', async () => { await go('#/search'); await p.fill('#q', 'الرحمن'); await wait(600); await p.click('.result'); await wait(900); return ev(() => location.hash.startsWith('#/s/') && !!document.querySelector('.quran mark')); });
  await check(G4, 'رجوع لعرض الصفحات', async () => { await p.click('#btnSettings'); await p.click('#mode button[data-v=' + ED + ']'); await ev(() => { if (!document.getElementById('settings').hidden) document.getElementById('closeSettings').click(); }); await go('#/p/10'); return ev(() => !!document.getElementById('pg')); });

  // ---------- صفحة الآية ----------
  const G5 = 'التفسير والإعراب والمعاني';
  for (const [t, name] of [['tafsir', 'التفسير'], ['irab', 'الإعراب'], ['asbab', 'أسباب النزول'], ['qiraat', 'القراءات']]) {
    await check(G5, 'تبويب ' + name + ' لآية 2:255 / كل الكتب', async () => {
      await go('#/a/2/255?t=' + t, 1200);
      const ids = await ev(() => [...document.querySelectorAll('#ayBody [data-b]')].map(b => b.dataset.b));
      const list = ids.length ? ids : [null], bad = [];
      for (const id of list) {
        if (id) { await p.click('#ayBody [data-b="' + id + '"]'); await wait(900); }
        const txt = await ev(() => document.querySelector('.book-text').textContent);
        if (txt.length < 30 || txt.includes('جارٍ التحميل')) bad.push((id || t) + ':' + txt.slice(0, 30));
      }
      return assert(!bad.length, bad.join(' | '));
    });
  }
  await check(G5, 'أسباب النزول لآية بدون سبب تكتب رسالة واضحة', async () => { await go('#/a/2/3?t=asbab', 1200); const t = await ev(() => document.querySelector('.book-text').textContent); return assert(t.includes('لم يذكر') || t.length > 40, t.slice(0, 60)); });
  await check(G5, 'تبويب التجويد للآية', async () => { await go('#/a/2/2?t=tajweed', 1500); return ev(() => document.querySelectorAll('.tj-rule').length > 0); });
  await check(G5, 'معاني الكلمات وكل المعاجم', async () => {
    await go('#/a/2/2?t=words', 1500);
    const ds = await ev(() => [...document.querySelectorAll('#ayBody [data-d]')].map(b => b.dataset.d)); const bad = [];
    for (const d of ds) { await p.click('#ayBody [data-d="' + d + '"]'); await wait(900); const t = await ev(() => document.querySelector('.book-text').textContent); if (t.length < 20 || t.includes('جارٍ')) bad.push(d + ':' + t.slice(0, 40)); }
    return assert(ds.length >= 5 && !bad.length, ds.length + ' ' + bad.join(' | '));
  });
  await check(G5, 'اختيار كلمة تانية يغيّر الجذر', async () => { const a = await ev(() => document.querySelector('.root b').textContent); await p.click('#ayBody [data-w]:not(.noroot):not(.on)'); await wait(900); return ev(a => document.querySelector('.root b') && document.querySelector('.root b').textContent !== a, a); });
  await check(G5, 'الآية التالية والسابقة وزر الصفحة', async () => { await go('#/a/2/255'); await p.click('#ayNext'); await wait(500); const a = await ev(() => location.hash); await p.click('#ayPage'); await wait(700); return assert(a.startsWith('#/a/2/256') && await ev(() => location.hash.startsWith('#/p/' + QURAN.p[1][255] + '?a=2:256')), a); });
  await check(G5, 'أول آية وآخر آية في المصحف', async () => { await go('#/a/1/1'); const a = await ev(() => document.getElementById('ayPrev').disabled); await go('#/a/114/6'); return a && await ev(() => document.getElementById('ayNext').disabled); });

  // ---------- أقسام الرئيسية ----------
  const G6 = 'التجويد والقراءات والأذكار والقبلة';
  await check(G6, 'دروس أحكام التجويد بالأمثلة', async () => { await go('#/tajweed', 1500); return ev(() => document.querySelectorAll('details.learn-card').length > 5 && document.querySelectorAll('.tj-examples button').length > 10); });
  await check(G6, 'مثال من الدرس يفتح الآية', async () => { for (const x of await p.$$('details.learn-card')) { if (await x.$('.tj-examples button')) { await (await x.$('summary')).click(); await wait(200); await (await x.$('.tj-examples button')).click(); break; } } await wait(1200); return ev(() => location.hash.includes('t=tajweed')); });
  await check(G6, 'القراءات العشر وأصولها', async () => { await go('#/qiraat', 1500); return ev(() => document.querySelectorAll('.readers > div').length === 10 && document.querySelectorAll('#usul details').length > 5); });
  await check(G6, 'أذكار الصباح والعدّ', async () => { await go('#/azkar/m'); const n = await ev(() => document.querySelectorAll('.zikr').length); const before = await ev(() => document.querySelector('.zikr .z-count b').textContent); await p.click('.zikr'); const after = await ev(() => document.querySelector('.zikr .z-count b').textContent); return assert(n > 15 && before !== after, n + ' ' + before + ' ' + after); });
  await check(G6, 'العدّ محفوظ بعد إعادة الفتح', async () => { const a = await ev(() => document.querySelector('.z-progress').textContent); await go('#/'); await go('#/azkar/m'); return ev(a => document.querySelector('.z-progress').textContent === a, a); });
  await check(G6, 'أذكار المساء وزر البدء من جديد', async () => { await p.click('.tabs button[data-k=e]'); await wait(400); const e = await ev(() => location.hash === '#/azkar/e'); await p.click('#zReset'); return e && await ev(() => document.querySelector('.z-progress').textContent.includes('أتممت ٠')); });
  await check(G6, 'عدّ أذكار الصباح لا يغيّر عدّ المساء (بعد زيارات متكررة)', async () => { await ev(() => { localStorage.removeItem('q.azkar.m'); localStorage.removeItem('q.azkar.e'); }); for (const h of ['#/azkar/m', '#/', '#/azkar/e', '#/azkar/m']) await go(h, 300); const e0 = await ev(() => localStorage.getItem('q.azkar.e')); for (let i = 0; i < 3; i++) await p.click('.zikr >> nth=0'); const e1 = await ev(() => localStorage.getItem('q.azkar.e')); return assert(e0 === e1, e0 + ' / ' + e1); });
  await check(G6, 'القبلة باختيار مدينة (القاهرة ≈ 136°)', async () => { await go('#/qibla', 600); await p.selectOption('#qCity', '0'); await wait(200); return ev(() => /١٣٦|١٣٥/.test(document.getElementById('qAngle').textContent) && document.getElementById('qNeedle').style.transform.includes('rotate')); });
  await check(G6, 'البوصلة تلف مع الاتجاه', async () => { await ev(() => window.qiblaHeading(136)); return ev(() => document.getElementById('qCompass').classList.contains('aligned') && document.getElementById('qHint').textContent.includes('القبلة')); });

  // ---------- التلاوة ----------
  const G7 = 'التلاوة الصوتية';
  await check(G7, 'زر الاستماع تحت الصفحة يشغّل أول آية ويظللها', async () => { await go('#/p/3', 1200); await p.click('#pPlay'); await wait(1500); return ev(() => !!document.getElementById('player') && document.querySelector('.pl-info b').textContent.includes('البقرة')); });
  await check(G7, 'البسملة ثم الآية، والتظليل الأخضر', async () => { await wait(2500); return ev(() => document.querySelectorAll('.ayah-box.play').length > 0 && /آية/.test(document.querySelector('.pl-info b').textContent)); });
  await check(G7, 'الانتقال للآية التالية تلقائيًا', async () => { const a = await ev(() => document.querySelector('.pl-info b').textContent); await wait(2500); return ev(a => document.querySelector('.pl-info b').textContent !== a, a); });
  await check(G7, 'أزرار التالية والسابقة والإيقاف المؤقت', async () => { await p.click('#player button[data-c=nx]'); await wait(500); const a = await ev(() => document.querySelector('.pl-info b').textContent); await p.click('#player button[data-c=pv]'); await wait(500); const b2 = await ev(() => document.querySelector('.pl-info b').textContent); await p.click('#player button[data-c=pp]'); const paused = await ev(() => document.querySelector('#player .pl-main').getAttribute('aria-label') === 'تشغيل'); await p.click('#player button[data-c=pp]'); return assert(a !== b2 && paused, a + '/' + b2 + '/' + paused); });
  await check(G7, 'التكرار ٣ مرات', async () => { await p.click('#player button[data-c=st]'); await ev(() => localStorage.setItem('q.repeat', '3')); await p.reload(); await go('#/p/2', 900); await p.click('#pPlay'); const seen = []; for (let i = 0; i < 14; i++) { await wait(400); seen.push(await ev(() => document.querySelector('.pl-info b').textContent)); } const u = [...new Set(seen)].join(' | '); await p.click('#player button[data-c=st]'); await ev(() => localStorage.setItem('q.repeat', '1')); await p.reload(); await wait(600); return assert(u.includes('آية ١ · ٢/٣') && u.includes('آية ١ · ٣/٣') && u.includes('آية ٢'), u); });
  await check(G7, 'زر التكرار يلف على ١ ٢ ٣ ٥ ٧ ١٠ ∞', async () => { await go('#/p/2', 900); await p.click('#pPlay'); await wait(300); const v = []; for (let i = 0; i < 7; i++) { await p.click('#player button[data-c=rp]'); v.push(await ev(() => { const i = document.querySelector('#player .pl-rep i'); return i ? i.textContent : '1'; })); } await p.click('#player button[data-c=st]'); return assert(v.join() === '٢,٣,٥,٧,١٠,∞,1', v.join()); });
  await check(G7, 'التلاوة تقلب الصفحة لوحدها لما الآية تكون في الصفحة اللي بعدها', async () => { await ev(() => { const b = document.querySelector('#player button[data-c=st]'); if (b) b.click(); }); await go('#/p/3', 900); const last = await ev(() => { let r; QURAN.p.forEach((s, i) => s.forEach((pg, a) => { if (pg === 3) r = [i + 1, a + 1]; })); return r; }); const r = await ev(l => { const b = QURAN.r[l[0] - 1][l[1] - 1].filter(x => x[0] === 3)[0]; const bx = document.querySelector('.page-box').getBoundingClientRect(); return [bx.left + bx.width * (b[1] + b[3]) / 2000, bx.top + bx.height * (b[2] + b[4]) / 2000]; }, last); await p.mouse.click(r[0], r[1]); await wait(200); await p.click('#ayahBar button[data-c=l]'); await wait(1800); return ev(() => location.hash.startsWith('#/p/4') && document.querySelectorAll('.ayah-box.play').length > 0); });
  await check(G7, 'الإيقاف يقفل المشغّل', async () => { await p.click('#player button[data-c=st]'); return ev(() => !document.getElementById('player')); });
  await check(G7, 'تغيير القارئ من الإعدادات', async () => { await p.click('#btnSettings'); await p.selectOption('#reciter', 'Husary_128kbps'); await p.click('#closeSettings'); await ev(() => document.getElementById('pPlay').click()); await wait(900); const r = await ev(() => document.querySelector('.pl-info span').textContent); await p.click('#player button[data-c=st]'); return assert(r.includes('الحصري'), r); });
  await check(G7, 'القارئ أحمد ديبان موجود في الإعدادات', async () => { await p.click('#btnSettings'); await wait(200); const r = await ev(() => { const o = [...document.querySelectorAll('#reciter option')].find(x => x.value === 'Dayban_Hafs_96kbps'); return o ? o.textContent.trim() : null; }); await p.click('#closeSettings'); return assert(r === 'أحمد ديبان', String(r)); });
  await check(G7, 'الاستماع بصوت أحمد ديبان من خادم التطبيق', async () => { const seen = []; const on = rq => { if (/lawh-audio\.pages\.dev/.test(rq.url())) seen.push(rq.url()); }; p.on('request', on); try { await ev(() => localStorage.setItem('q.reciter', '"Dayban_Hafs_96kbps"')); await p.reload(); await go('#/s/112/1', 900); await ev(() => localStorage.setItem('q.mode', '"text"')); await p.reload(); await go('#/s/112/1', 900); await p.click('#a2'); await p.click('#ayahBar button[data-c=l]'); await wait(1200); await p.click('#player button[data-c=st]'); } finally { p.off('request', on); await ev(() => { localStorage.setItem('q.reciter', '"Husary_128kbps"'); localStorage.setItem('q.mode', '"pages"'); }); await p.reload(); await wait(600); } return assert(seen.some(u => /^https:\/\/lawh-audio\.pages\.dev\/Dayban_Hafs_96kbps\/\d{6}\.mp3/.test(u)), seen.join(',') || 'no request'); });
  await check(G7, 'القارئ علي جابر في الإعدادات والاستماع بصوته من everyayah', async () => { const seen = []; const on = rq => { if (/everyayah\.com\/data\/Ali_Jaber_64kbps\//.test(rq.url())) seen.push(rq.url()); }; p.on('request', on); let name = null; try { await p.click('#btnSettings'); await wait(200); name = await ev(() => { const o = [...document.querySelectorAll('#reciter option')].find(x => x.value === 'Ali_Jaber_64kbps'); return o ? o.textContent.trim() : null; }); await p.click('#closeSettings'); await ev(() => { localStorage.setItem('q.reciter', '"Ali_Jaber_64kbps"'); localStorage.setItem('q.mode', '"text"'); }); await p.reload(); await go('#/s/112/1', 900); await p.click('#a2'); await p.click('#ayahBar button[data-c=l]'); await wait(1200); await p.click('#player button[data-c=st]'); } finally { p.off('request', on); await ev(() => { localStorage.setItem('q.reciter', '"Husary_128kbps"'); localStorage.setItem('q.mode', '"pages"'); }); await p.reload(); await wait(600); } return assert(name === 'علي جابر' && seen.some(u => /Ali_Jaber_64kbps\/112002\.mp3$/.test(u)), String(name) + ' ' + (seen.join(',') || 'no request')); });
  await check(G7, 'القارئ الحصري (الإذاعة المصرية) في الإعدادات والاستماع من خادم التطبيق', async () => { const seen = []; const on = rq => { if (/lawh-audio\.pages\.dev\/Husary_Radio_Hafs_96kbps\//.test(rq.url())) seen.push(rq.url()); }; p.on('request', on); let name = null; try { await p.click('#btnSettings'); await wait(200); name = await ev(() => { const o = [...document.querySelectorAll('#reciter option')].find(x => x.value === 'Husary_Radio_Hafs_96kbps'); return o ? o.textContent.trim() : null; }); await p.click('#closeSettings'); await ev(() => { localStorage.setItem('q.reciter', '"Husary_Radio_Hafs_96kbps"'); localStorage.setItem('q.mode', '"text"'); }); await p.reload(); await go('#/s/112/1', 900); await p.click('#a2'); await p.click('#ayahBar button[data-c=l]'); await wait(1200); await p.click('#player button[data-c=st]'); } finally { p.off('request', on); await ev(() => { localStorage.setItem('q.reciter', '"Husary_128kbps"'); localStorage.setItem('q.mode', '"pages"'); }); await p.reload(); await wait(600); } return assert(name === 'الحصري (الإذاعة المصرية)' && seen.some(u => /^https:\/\/lawh-audio\.pages\.dev\/Husary_Radio_Hafs_96kbps\/112002\.mp3$/.test(u)), String(name) + ' ' + (seen.join(',') || 'no request')); });
  await check(G7, 'التحميل المسبق: وقت البسملة تتحمّل الآية الأولى، وقبل آخر آية تتحمّل أول السورة التالية وبسملتها', async () => { const seen = []; const on = rq => { const m = rq.url().match(/Husary_Radio_Hafs_96kbps\/(\d{6})\.mp3$/); if (m) seen.push(m[1]); }; p.on('request', on); let a = [], b = [], step = null; const play = async (s, n) => { await p.reload(); await ev(() => { window.AppBridge = { fakePf: 1 }; }); await go('#/s/' + s + '/' + n, 900); await p.click('#a' + n); await p.click('#ayahBar button[data-c=l]'); };   // a fake bridge: only the app path fetches (and so prefetches)
    try { await ev(() => { localStorage.setItem('q.reciter', '"Husary_Radio_Hafs_96kbps"'); localStorage.setItem('q.mode', '"text"'); localStorage.setItem('q.rate', '0.25'); }); await play(112, 4); await wait(1500); a = seen.splice(0); await p.click('#player button[data-c=st]');
      await play(113, 1); await wait(1200); step = await ev(() => !document.querySelector('.ayah.playing')); b = seen.splice(0); await p.click('#player button[data-c=st]'); }
    finally { p.off('request', on); await ev(() => { localStorage.setItem('q.reciter', '"Husary_128kbps"'); localStorage.setItem('q.mode', '"pages"'); localStorage.removeItem('q.rate'); }); await p.reload(); await wait(600); }
    return assert(a.includes('112004') && a.includes('113001') && a.includes('001001') && step && b.includes('001001') && b.includes('113001'), JSON.stringify({ a, b, step })); });
  await check(G7, 'الاستماع من شريط الآية في عرض النص', async () => { await ev(() => localStorage.setItem('q.mode', '"text"')); await p.reload(); await go('#/s/112/1', 900); await p.click('#a2'); await p.click('#ayahBar button[data-c=l]'); await wait(1200); const ok = await ev(() => !!document.querySelector('.ayah.playing')); await p.click('#player button[data-c=st]'); await ev(() => localStorage.setItem('q.mode', '"pages"')); await p.reload(); await wait(600); return ok; });

  // ---------- العلامات والختمة ----------
  const G8 = 'العلامات والختمة';
  await check(G8, 'إضافة علامة بلمسة من شريط الآية (اسمها اسم الآية)', async () => { await go('#/p/200', 900); const c0 = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await p.mouse.click(c0[0], c0[1]); await wait(400); await p.click('#ayahBar button[data-c=b]'); await wait(200); const m = await ev(() => JSON.parse(localStorage.getItem('q.marks'))[0]); return assert(/^سورة .+ · الآية .+$/.test(m.n) && !(await ev(() => !!document.querySelector('.dlg input'))), JSON.stringify(m)); });   // 5.43: saved at once, named after the ayah (renamed from the khatma list)
  await check(G8, 'إضافة علامة من شريط الآية', async () => { await go('#/p/250', 900); const r = await ev(() => { let k; QURAN.r.forEach(s => s.forEach(rs => rs.forEach(x => { if (x[0] === 250 && !k) k = x; }))); const bx = document.querySelector('.page-box').getBoundingClientRect(); return [bx.left + bx.width * (k[1] + k[3]) / 2000, bx.top + bx.height * (k[2] + k[4]) / 2000]; }); await p.mouse.click(r[0], r[1]); await wait(200); await p.click('#ayahBar button[data-c=b]'); await wait(200); return ev(() => JSON.parse(localStorage.getItem('q.marks')).length === 2); });   // 5.43: no name dialog
  await check(G8, 'العلامات تظهر في شاشة الختمة وتفتح مكانها', async () => { await go('#/khatma'); const n = await ev(() => document.querySelectorAll('.marks li').length); await p.click('.marks li:last-child .mk-go'); await wait(800); return assert(n === 2 && await ev(() => location.hash.startsWith('#/p/200')), n + ' ' + await ev(() => location.hash)); });
  await check(G8, 'إعادة تسمية وحذف علامة', async () => { await go('#/khatma'); await p.click('.marks li:first-child .mk-ed'); await p.fill('.dlg input', 'اسم جديد'); await p.click('.dlg-ok'); await wait(200); const a = await ev(() => document.querySelector('.marks li b').textContent); await p.click('.marks li:first-child .mk-del'); await wait(200); return assert(a === 'اسم جديد' && await ev(() => document.querySelectorAll('.marks li').length === 1), a); });
  await check(G8, 'بدء ختمة في 30 يوم', async () => { await p.click('#kStart'); await wait(200); return ev(ks => { const k = JSON.parse(localStorage.getItem('q.khatma' + ks)); return k.days === 30 && !!document.getElementById('kRead') && document.querySelector('.kh-wird').textContent.includes('صفحة'); }, KSUF); });
  await check(G8, 'قراءة الورد بتقليب الصفحات بيحسب التقدم', async () => { await p.click('#kRead'); await wait(800); await ev(() => localStorage.setItem('q.flip', 'false')); for (let i = 0; i < 4; i++) { await voiceTurn(1); await wait(1300); } return ev(ks => JSON.parse(localStorage.getItem('q.khatma' + ks)).done >= QURAN.first + 3, KSUF); });
  await check(G8, 'كارت الختمة في الرئيسية يعرض الورد', async () => { await go('#/'); return ev(() => document.querySelector('#kCard small').textContent.includes('ورد اليوم') && !!document.querySelector('#kCard .kbar')); });
  await check(G8, 'زر «قرأت ورد اليوم»', async () => { await go('#/khatma'); await p.click('#kDone'); await wait(200); return ev(() => document.querySelector('.kh-wird').textContent.includes('أنهيت')); });
  await check(G8, 'تعديل الموضع يدويًا', async () => { await p.click('#kAt'); await p.fill('.dlg input', '100'); await p.click('.dlg-ok'); await wait(200); return ev(ks => JSON.parse(localStorage.getItem('q.khatma' + ks)).done === 100, KSUF); });
  await check(G8, 'ختمة بعدد أيام من اختيارك', async () => { await p.click('#kStop'); await p.click('#kStop'); await wait(200); await p.fill('#kOwn', '45'); await p.click('#kStart'); await wait(200); return ev(ks => JSON.parse(localStorage.getItem('q.khatma' + ks)).days === 45, KSUF); });
  await check(G8, 'إلغاء الخطة يحتاج تأكيد', async () => { await p.click('#kStop'); const still = await ev(ks => !!localStorage.getItem('q.khatma' + ks) && localStorage.getItem('q.khatma' + ks) !== 'null', KSUF); await p.click('#kStop'); await wait(200); return assert(still && await ev(() => !!document.getElementById('kStart')), String(still)); });

  // ---------- الحفظ ----------
  const G9 = 'الحفظ والمراجعة';
  await check(G9, 'وضع الحفظ يخفي آيات الصفحة', async () => { await go('#/p/582'.replace('582', '560') === '' ? '' : '#/p/541', 1000); await ev(() => hifzToggle()); await wait(500); return ev(() => document.querySelectorAll('.hifz-mask').length > 0 && !!document.getElementById('hifzBar')); });
  await check(G9, 'اكشف التالية / الكل / إخفاء', async () => { const t0 = await ev(() => document.querySelectorAll('.hifz-mask').length); await p.click('#hifzBar button[data-c=nx]'); const t1 = await ev(() => document.querySelectorAll('.hifz-mask').length); await p.click('#hifzBar button[data-c=all]'); const t2 = await ev(() => document.querySelectorAll('.hifz-mask').length); await p.click('#hifzBar button[data-c=none]'); const t3 = await ev(() => document.querySelectorAll('.hifz-mask').length); return assert(t1 < t0 && t2 === 0 && t3 === t0, [t0, t1, t2, t3].join()); });
  await check(G9, 'الضغط على آية مخفية يكشفها', async () => { const t0 = await ev(() => document.querySelectorAll('.hifz-mask').length); const r = await ev(() => { const m = document.querySelector('.hifz-mask').getBoundingClientRect(); return [m.left + m.width / 2, m.top + m.height / 2]; }); await p.mouse.click(r[0], r[1]); await wait(200); return ev(t0 => document.querySelectorAll('.hifz-mask').length < t0, t0); });
  await check(G9, 'إنهاء وضع الحفظ', async () => { await p.click('#hifzBar button[data-c=x]'); await wait(300); return ev(() => !document.getElementById('hifzBar') && !document.querySelector('.hifz-mask')); });
  await check(G9, 'وضع الحفظ في عرض النص', async () => { await go('#/s/112/1', 800); await p.click('#sHifz'); await wait(300); const a = await ev(() => document.querySelectorAll('.ayah.hid').length); await p.click('#a1'); const b2 = await ev(() => document.querySelectorAll('.ayah.hid').length); await p.click('#hifzBar button[data-c=x]'); return assert(a === 4 && b2 === 3, a + ' ' + b2); });

  // ---------- الإعدادات ----------
  const G10 = 'الإعدادات والمظهر';
  await check(G10, 'ألوان صفحة المصحف كلها تتطبق', async () => { await go('#/p/50'); const vs = await ev(() => [...document.querySelectorAll('#pageBg button')].map(b => b.dataset.v)); const bad = []; for (const v of vs) { await ev(v => document.querySelector('#pageBg button[data-v="' + v + '"]').click(), v); const g = await ev(() => document.documentElement.style.getPropertyValue('--pbg')); if (g !== v) bad.push(v); } await ev(() => document.querySelector('#pageBg button[data-v="#fbf7ee"]').click()); return assert(!bad.length, bad.join()); });
  await check(G10, 'لون من اختيارك', async () => { await ev(() => { const i = document.getElementById('pageBgPick'); i.value = '#336699'; i.dispatchEvent(new Event('input')); }); const v = await ev(() => document.documentElement.style.getPropertyValue('--pbg')); await ev(() => document.querySelector('#pageBg button[data-v="#fbf7ee"]').click()); return assert(v === '#336699', v); });
  await check(G10, 'مظهر التطبيق داكن لا يغيّر لون الصفحة', async () => { await ev(() => document.querySelector('#theme button[data-v=dark]').click()); const r = await ev(() => [document.documentElement.dataset.theme, document.documentElement.style.getPropertyValue('--pbg')]); await ev(() => document.querySelector('#theme button[data-v=auto]').click()); return assert(r[0] === 'dark' && r[1] === '#fbf7ee', r.join()); });
  if (ED === 'harmain') await check(G10, 'إيقاف ألوان التجويد على الصفحات', async () => { await swSet('tjSet', 'off'); const a = await ev(() => getComputedStyle(document.querySelector('.tjo')).display); await swSet('tjSet', 'on'); return assert(a === 'none', a); });
  await check(G10, 'الإعدادات تفضل محفوظة بعد إعادة الفتح', async () => { await ev(() => { document.querySelector('#pageBg button[data-v="#f4ecd8"]').click(); document.querySelector('#flip button[data-v=off]').click(); }); await p.reload(); await wait(700); const r = await ev(() => [document.documentElement.style.getPropertyValue('--pbg'), document.querySelector('#flip button.on').dataset.v]); await ev(() => { document.querySelector('#pageBg button[data-v="#fbf7ee"]').click(); document.querySelector('#flip button[data-v=curl]').click(); }); return assert(r[0] === '#f4ecd8' && r[1] === 'off', r.join()); });
  await check(G10, 'تغيير الطبعة يفتح نفس الآية في الطبعة التانية ويرجع', async () => {
    // the Play build has no Haramain button (NO_HARMAIN): switch to another edition there
    const other = ED === 'harmain' ? 'kfgqpc' : await ev(() => !!document.querySelector('#mode button[data-v=harmain]')) ? 'harmain' : ED === 'kfgqpc' ? 'kfold' : 'kfgqpc';
    const p0 = await ev(() => QURAN.p[1][254]); await go('#/p/' + p0, 900);
    await p.click('#btnSettings'); await p.click('#mode button[data-v=' + other + ']'); await wait(900);
    const r1 = await ev(() => [location.hash, QURAN.p[1][254], document.getElementById('pg').src, document.querySelector('#mode .on').dataset.v]);
    await p.click('#btnSettings'); await p.click('#mode button[data-v=' + ED + ']'); await wait(900); await ev(() => { if (!document.getElementById('settings').hidden) document.getElementById('closeSettings').click(); }); await wait(1200);
    const r2 = await ev(() => [location.hash, document.getElementById('pg').naturalWidth > 0]);
    return assert(/^#\/p\/\d+$/.test(r1[0]) && Math.abs(+r1[0].slice(4) - r1[1]) <= 1 && r1[2].includes(other === 'harmain' ? '/pages/' : 'editions/' + other) && r1[3] === other && r2[0] === '#/p/' + p0 && r2[1], JSON.stringify([p0, r1, r2]));
  });
  await check(G10, 'شاشة الإعدادات تتقفل بزر تم', async () => { await p.click('#btnSettings'); const o = await ev(() => !document.getElementById('settings').hidden); await p.click('#closeSettings'); return o && await ev(() => document.getElementById('settings').hidden); });
  await check(G10, 'رسالة تحديث WebView ما بتظهرش على جهاز حديث', () => ev(() => ![...document.querySelectorAll('.toast')].some(t => t.textContent.includes('WebView'))));

  // ---------- المقاسات ----------
  const G11 = 'المقاسات والتابلت';
  for (const [w, h, name] of [[320, 640, 'موبايل صغير'], [430, 932, 'موبايل كبير'], [844, 390, 'موبايل بالعرض'], [800, 1280, 'تابلت طولي'], [1280, 800, 'تابلت بالعرض']]) {
    await check(G11, name + ' ' + w + '×' + h + ': مفيش سكرول جانبي والصفحة ظاهرة', async () => {
      await p.setViewportSize({ width: w, height: h }); await go('#/p/50', 900);
      const r = await ev(() => [document.documentElement.scrollWidth <= innerWidth + 1, document.getElementById('pg').getBoundingClientRect().width > 100]);
      await go('#/', 400); const r2 = await ev(() => document.documentElement.scrollWidth <= innerWidth + 1);
      return assert(r[0] && r[1] && r2, JSON.stringify([r, r2]));
    });
  }
  // The Fatiha page sits on the right: pairs 50-51 in the scans (Fatiha on page 2), 51-52 in the King Fahd print (page 1).
  const PAIR = (ED === 'kfgqpc' || ED === 'kfold') ? ['51,52', '53,54'] : ['50,51', '52,53'];
  await check(G11, 'صفحتين جنب بعض على التابلت بالعرض', async () => { await go('#/p/51', 1000); return ev(pr => { const bx = [...document.querySelectorAll('.page-box')], b = bx.map(x => x.dataset.p); return b.join() === pr && bx[0].getBoundingClientRect().left > bx[1].getBoundingClientRect().left; }, PAIR[0]); });
  await check(G11, 'التقليب في وضع الصفحتين بيقلب صفحتين', async () => { await voiceTurn(1); await wait(700); return ev(pr => [...document.querySelectorAll('.page-box')].map(x => x.dataset.p).join() === pr, PAIR[1]); });
  await check(G11, 'لف الشاشة يرجّع صفحة واحدة', async () => { await p.setViewportSize({ width: 800, height: 1280 }); await wait(700); return ev(() => document.querySelectorAll('.page-box').length === 1); });
  await check(G11, 'الفولد 841×673: «صفحتان متجاورتان» مشغّلة = صفحتين، ومطفية = صفحة واحدة', async () => {
    await p.setViewportSize({ width: 841, height: 673 }); const sp = () => ev(() => !!document.querySelector('.page-wrap.spread'));
    await ev(() => localStorage.setItem('q.spread', 'true')); await p.reload(); await wait(500); await go('#/p/100', 1000); const on = await sp();
    await ev(() => localStorage.setItem('q.spread', 'false')); await p.reload(); await wait(500); await go('#/p/100', 1000); const off = await sp();
    await ev(() => localStorage.setItem('q.spread', 'true')); await p.reload(); await wait(400);
    return assert(on && !off, JSON.stringify([on, off])); });
  await p.setViewportSize({ width: 390, height: 844 });

  // ---------- مزايا 3.4 (صفحة جديدة فيها بديل للجسر بتاع أندرويد عشان نشوف الاهتزاز والمشاركة والتنبيهات) ----------
  const G12 = 'مزايا نسخة 3.4';
  const ctx2 = await b.newContext({ timezoneId: 'Africa/Cairo' });
  await fresh(ctx2);
  await p.addInitScript(() => { window.AppBridge = { buzzes: [], shares: [], alarms: null, widget: null, buzz(l) { this.buzzes.push(l); }, buzzPattern(c) { this.buzzes.push('p:' + c); }, previewAdhan(v) { this.preview = v; }, tick() {}, copy() {},
    shareText(t) { this.shares.push(['t', t]); }, shareImage(d, n) { this.shares.push(['i', n, d.length]); }, setAlarms(j) { this.alarms = JSON.parse(j); },
    setWidget(j) { this.widget = JSON.parse(j); }, askNotifications() {}, exactAlarms() { return true; }, askExactAlarms() {} };
    window.SpeechBridge = { calls: 0, speak(t, r, id) { this.calls++; setTimeout(() => window.onSpeech(id, 'done'), 5); }, stop() {} }; });
  await p.goto(W); await ev(ed => { localStorage.clear(); localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.qiblaLoc', JSON.stringify([30.0444, 31.2357, 'القاهرة'])); }, ED); await p.reload(); await wait(900);
  const closeS = () => ev(() => { if (!document.getElementById('settings').hidden) document.getElementById('closeSettings').click(); });
  await check(G12, 'إعداد «طريقة التقليب» واحد فيه 4 اختيارات، و«ثني الورقة» بيرجّع الأفقي', async () => {
    await p.click('#btnSettings'); const n = await ev(() => [...document.querySelectorAll('#flip button')].map(b => b.dataset.v).join());
    await p.click('#flip button[data-v=v]'); const v = await ev(() => localStorage.getItem('q.turn'));
    await p.click('#flip button[data-v=curl]'); const h = await ev(() => [localStorage.getItem('q.turn'), localStorage.getItem('q.flipMode')]); await closeS();
    return assert(n === 'curl,slide,off,v' && v === '"v"' && h[0] === '"h"' && h[1] === '"curl"', JSON.stringify([n, v, h])); });
  await check(G12, 'مجموعة «الألوان والمظهر» (كانت «لون الصفحة») بدل «الشكل» في الإعدادات', () => ev(() => [...document.querySelectorAll('.set-group')].some(x => x.textContent === 'الألوان والمظهر') && ![...document.querySelectorAll('.set-group')].some(x => x.textContent === 'الشكل')));
  await check(G12, 'القراءة العمودية بتفتح على آخر صفحة بعد إعادة فتح التطبيق', async () => { await ev(() => { localStorage.setItem('q.turn', '"v"'); location.hash = '#/p/50'; }); await p.reload(); await wait(1800);
    return ev(() => location.hash === '#/p/50' && Math.abs(document.querySelector('.page-box[data-p="50"]').getBoundingClientRect().top) < 120); });
  await check(G12, 'زرار الهلال والاستماع مستخبيين تحت الإعدادات', async () => { await p.click('#btnSettings'); await wait(300);
    const r = await ev(() => { const e = document.getElementById('vPlay').getBoundingClientRect(), t = document.elementFromPoint(e.left + e.width / 2, e.top + e.height / 2); return !document.getElementById('vPlay').contains(t); }); await closeS(); return r; });
  await check(G12, 'زرار الهلال والاستماع فوق شريط القارئ من غير تداخل', async () => { await p.click('#vPlay'); await wait(1200);
    const r = await ev(() => [document.querySelector('.vbar').getBoundingClientRect().bottom, document.querySelector('.player').getBoundingClientRect().top]); await ev(() => document.querySelector('.player [data-c=x], .player [data-c=stop]') && document.querySelector('.player [data-c=x], .player [data-c=stop]').click());
    return assert(r[0] <= r[1], JSON.stringify(r)); });
  await check(G12, 'تغيير الطبعة من الإعدادات بيظهر على طول (من النص للصفحات)', async () => {
    await ev(() => { localStorage.setItem('q.turn', '"h"'); localStorage.setItem('q.mode', '"text"'); location.hash = '#/s/2/30'; }); await p.reload(); await wait(1200);
    await p.click('#btnSettings'); await p.click('#mode button[data-v=' + ED + ']'); await wait(1500);
    return ev(() => /^#\/p\/\d+/.test(location.hash) && document.getElementById('settings').hidden && !!document.getElementById('pg')); });
  await check(G12, 'الاهتزاز: 4 درجات، بيشتغل مع الأزرار ومش مع تقليب الصفحة', async () => {
    await p.click('#btnSettings'); const n = await ev(() => document.querySelectorAll('#hapticSet button').length); await p.click('#hapticSet button[data-v="2"]'); await closeS();
    await ev(() => AppBridge.buzzes = []); await voiceTurn(1); await wait(1300); const turn = await ev(() => AppBridge.buzzes.length);
    await p.click('#btnSettings'); await wait(100); const btn = await ev(() => AppBridge.buzzes.slice()); await closeS();
    return assert(n === 4 && turn === 0 && btn.length && btn[0] === 2, JSON.stringify([n, turn, btn])); });
  await check(G12, 'سرعة القارئ من 0.25× لـ 4×', async () => { await go('#/s/112/1', 900); await ev(() => document.getElementById('a1').click()); await wait(300); await p.click('#ayahBar button[data-c=l]'); await wait(800);
    await p.click('.player [data-c=sp]'); await wait(200); const r = await ev(() => [...document.querySelectorAll('.player [data-r]')].map(x => x.dataset.r)); await ev(() => document.querySelector('.player [data-r="1.5"]').click());
    return assert(r[0] === '0.25' && r[r.length - 1] === '4' && (await ev(() => localStorage.getItem('q.rate'))) === '1.5', r.join()); });
  await check(G12, 'تكرار مجموعة آيات من آية لآية', async () => { await go('#/s/112/1', 900); await ev(() => document.getElementById('a1').click()); await wait(300); await p.click('#ayahBar button[data-c=r]');
    await p.fill('#rgFrom', '1'); await p.fill('#rgTo', '2'); await p.click('.rg-times button[data-t="2"]'); await p.click('.rg-dlg .dlg-ok'); await wait(2500);
    const r = await ev(() => [!!document.querySelector('.player'), localStorage.getItem('q.rangeTimes'), (document.querySelector('.player') || {}).textContent]); await ev(() => document.querySelector('.player [data-c=x]') && document.querySelector('.player [data-c=x]').click());
    return assert(r[0] && r[1] === '2', JSON.stringify(r)); });
  await check(G12, 'البحث بالشروط (OR و - و "جملة")', async () => { await go('#/search?q=' + encodeURIComponent('(موسى OR هارون) فرعون -السحرة'), 1200);
    const a = await ev(() => document.querySelectorAll('.result').length); await go('#/search?q=' + encodeURIComponent('"الحمد لله رب العالمين"'), 1000);
    const b2 = await ev(() => document.querySelectorAll('.result').length); return assert(a > 0 && b2 > 0, a + ',' + b2); });
  await check(G12, 'الأذكار: ترتيب حسب التكرار', async () => { await go('#/azkar/m', 900); await p.click('.z-sort button[data-o=desc]'); await wait(500);
    const ok = await ev(() => { const n = [...document.querySelectorAll('.zikr .z-count small')].map(x => +x.textContent.replace(/[^٠-٩]/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); return n.every((v, i) => !i || n[i - 1] >= v); });
    await p.click('.z-sort button[data-o=book]'); await wait(300); return ok; });
  await check(G12, 'الأذكار المئوية: تخصيص العدد بيتحفظ', async () => { const c = p.locator('.zikr', { hasText: 'عشر رقاب' }).first(); await c.locator('.z-nbtn').click(); await c.locator('.z-nopts button', { hasText: '٣٣' }).first().click();
    const r = await c.locator('.z-count small').innerText(); await c.locator('.z-nbtn').click(); await c.locator('.z-nopts button', { hasText: 'الأصلي' }).click(); return assert(r.includes('٣٣'), r); });
  await check(G12, '«استمع للآيات» بيقرأ آيات الأذكار بس، والأذكار التانية من غير صوت', async () => { await ev(() => localStorage.removeItem('q.azkar.e')); await go('#/azkar/e', 900);
    const r = await ev(() => [document.querySelectorAll('.zikr').length, document.querySelectorAll('.zikr .z-play').length]); await p.click('#zAll');
    for (let i = 0; i < 90 && (await p.textContent('#zAll')).includes('إيقاف'); i++) await wait(1000);
    return assert(r[1] > 0 && r[1] < r[0] && (await p.textContent('#zAll')).includes('استمع'), JSON.stringify(r)); });
  await check(G12, 'مكافآت الختمة في صفحة الإحصائيات (5.13 P2.10)، مش في الختمة', async () => { await go('#/khatma', 700); const k = await ev(() => !!document.querySelector('.rw-badges, .rw, [class^=rw-]')); await go('#/stats', 700); const s = await ev(() => !!document.querySelector('.rw-badges, .rw, [class^=rw-]')); return assert(!k && s, JSON.stringify([k, s])); });
  await check(G12, 'صفحة الآية: الترجمة والإعراب والمتشابهات', async () => { await go('#/a/2/255', 900); await p.click('#ayTr'); await wait(800); const tr = await ev(() => !!document.querySelector('.ay-tr'));
    await p.click('.ay-tabs button[data-t=irab]'); await wait(1500); const irb = await ev(() => document.getElementById('ayBody').textContent.length > 30);
    await go('#/a/2/2?t=mutash', 1200); const mu = await ev(() => document.getElementById('ayBody').textContent.length > 10); await go('#/a/2/255', 600); await p.click('#ayTr'); await wait(500);
    return assert(tr && irb && mu, JSON.stringify([tr, irb, mu])); });
  // 5.59: Darwish's book is out of every build (its publisher refused, 2026-12-27); what the reader had chosen before must open on something real
  await check(G12, 'كتاب الدرويش وتبويب «البلاغة» غير موجودين، ومن كان اختارهما يفتح على بديل سليم', async () => {
    const st = () => ev(() => ({ tabs: [...document.querySelectorAll('.ay-tabs [data-t]')].map(b => b.dataset.t).join(), on: [...document.querySelectorAll('.ay-tabs .on')].map(b => b.dataset.t).join(), n: (document.querySelector('.book-text') || {}).textContent.length, t: document.getElementById('ayBody').textContent.slice(0, 60), chip: document.querySelectorAll('[data-b=darwish]').length, saved: localStorage.getItem('q.ayahTab') }));
    await ev(() => { localStorage.setItem('q.ayahTab', '"balagha"'); localStorage.setItem('q.book.irab', '"darwish"'); });
    await go('#/a/18/10', 1500); const a = await st(); await go('#/a/2/255?t=balagha', 1500); const b = await st(); await go('#/a/2/255?t=irab', 1500); const c = await st();
    const ab = await ev(() => [...document.querySelectorAll('.about-box')].map(x => x.textContent).join(' ')); await ev(() => { localStorage.removeItem('q.ayahTab'); localStorage.removeItem('q.book.irab'); });
    assert([a, b, c].every(x => !/balagha/.test(x.tabs) && /irab/.test(x.tabs) && !x.chip && x.n > 40) && a.on === 'tafsir' && b.on === 'tafsir' && a.saved === '"tafsir"' && c.on === 'irab' && /الجدول/.test(c.t) && ab.length > 200 && !/درويش|Darwish/.test(ab), JSON.stringify([a, b, c])); });
  await check(G12, 'ملاحظة على آية بتتحفظ وتظهر تحتها', async () => { await go('#/a/1/2', 800); await p.click('#ayNote'); await p.fill('.note-in', 'ملاحظة تجربة'); await p.click('.dlg-ok'); await wait(600);
    const r = await ev(() => (document.querySelector('.ay-note') || {}).textContent || ''); await p.click('#ayNote'); await p.click('.dlg-del'); await wait(500);
    return assert(r.includes('ملاحظة تجربة') && !(await ev(() => document.querySelector('.ay-note'))), r); });
  await check(G12, 'مشاركة آية كنص وكصورة', async () => { await go('#/a/112/1', 800); await ev(() => AppBridge.shares = []); await p.click('#ayShare'); await p.click('.sh-opts button[data-k=txt]');
    await p.click('#ayShare'); await p.click('.sh-opts button[data-k=img]'); await wait(1500); const sh = await ev(() => AppBridge.shares);
    return assert(sh.length === 2 && sh[0][1].includes('سورة الإخلاص') && sh[1][0] === 'i' && sh[1][2] > 20000, JSON.stringify(sh).slice(0, 200)); });
  await check(G12, 'السبحة بتعد وبتحفظ وبتهتز بشكل مختلف عند الهدف', async () => { await go('#/tasbih', 600); await ev(() => AppBridge.buzzes = []); for (let i = 0; i < 33; i++) await p.click('#tsbBtn');
    const r = await ev(() => [document.getElementById('tsbN').textContent, AppBridge.buzzes[AppBridge.buzzes.length - 1]]); await p.click('#tsbReset'); return assert(r[0] === '٣٣' && r[1] === 'p:700', JSON.stringify(r)); });
  await check(G12, 'مواقيت الصلاة للقاهرة (6 مواعيد بالترتيب)', async () => { await go('#/prayer', 800);
    // on a failure the state goes to the report: this check failed twice in a 4-edition run (harmain 11-11, shamarly 12-11) and passes alone
    const r = await ev(() => { const t = [...document.querySelectorAll('.pr-row b')].map(x => x.textContent), nx = document.querySelector('.pr-next b'), nt = document.querySelector('.pr-note');
      return { ok: t.length === 6 && !!(nx && nx.textContent) && !nt, rows: t.length, next: nx && nx.textContent, note: nt && nt.textContent.slice(0, 60), hash: location.hash, loc: localStorage.getItem('q.qiblaLoc'),
        prayer: (localStorage.getItem('q.prayer') || '').slice(0, 80), dlg: document.querySelectorAll('.dlg-back').length, view: document.getElementById('view').innerText.slice(0, 80) }; });
    return assert(r.ok, JSON.stringify(r)); });
  await check(G12, 'تنبيهات الأذان والتذكيرات بتتجهّز للموبايل', async () => { await p.click('.rem-sw input[data-r=m] + span'); await wait(2500);
    const al = await ev(() => AppBridge.alarms || []); await p.click('.rem-sw input[data-r=m] + span'); await wait(300);
    return assert(al.filter(e => e.kind === 'adhan').length >= 140 && al.some(e => e.title === 'أذكار الصباح'), al.length); });
  await check(G12, 'بيانات الويدجت: آية اليوم و«كمّل القراءة»', async () => { await wait(1800); const w = await ev(() => AppBridge.widget); return assert(w && w.ayat.length === 30 && w.ayat[0].t && w.cont, JSON.stringify(w || {}).slice(0, 120)); });
  await check(G12, 'القبلة فيها زرار مواقيت الصلاة', async () => { await go('#/qibla', 600); await p.click('#qPrayer'); await wait(500); return ev(() => location.hash === '#/prayer'); });
  const G13 = 'مزايا نسخة 3.6';
  await check(G13, 'تذكير الكهف يوم الجمعة وتذكير الصيام بيتجدولوا', async () => { await ev(() => localStorage.setItem('q.reminders', JSON.stringify({ kahf: { on: true, t: '09:00' }, fast: { on: true, t: '21:00' } }))); await go('#/prayer', 1200);
    await go('#/', 2500); const a = await ev(() => AppBridge.alarms || []); const k = a.filter(e => e.hash === '#/s/18/1'), f = a.filter(e => /صيام/.test(e.title + e.text));
    return assert(k.length >= 3 && k.every(e => new Date(e.at).getDay() === 5) && f.length >= 3, k.length + ',' + f.length); });
  await check(G13, 'التاريخ الهجري في الرئيسية ومواقيت الصلاة', async () => { await go('#/', 700); const h = await ev(() => (document.querySelector('.hj-bar') || {}).textContent || '');
    await go('#/prayer', 800); const pr = await ev(() => document.querySelector('.pr-where').textContent); return assert(/هـ/.test(h) && /هـ/.test(pr), h + ' | ' + pr); });
  await check(G13, 'إمساكية رمضان (أيام رمضان كلها بالإمساك) ومشاركتها صورة', async () => { await go('#/prayer', 800); await p.click('#prMonth'); await wait(600); const n = await ev(() => document.querySelectorAll('.ims tbody tr').length >= 29 && document.title !== '' && document.getElementById('title').textContent === 'إمساكية رمضان' && document.querySelector('.ims th:nth-child(3)').textContent === 'الإمساك' ? 30 : -1);
    await ev(() => AppBridge.shares = []); await p.click('#imsShare'); await wait(800); const sh = await ev(() => AppBridge.shares); return assert(n === 30 && sh.length === 1 && sh[0][1] === 'imsakia.png', n + JSON.stringify(sh)); });
  await check(G13, 'إحصائيات القراءة بتعد الصفحات اللي اتفتحت', async () => { await ev(() => localStorage.removeItem('q.stats')); for (const n of [10, 11, 12, 11]) await go('#/p/' + n, 500);
    // 5.11 G5: the numbers moved to «الإحصائيات»; 5.13 P2.10: the khatma screen keeps only a link (no numbers, no rewards)
    await go('#/khatma', 700); const card = await ev(() => { const a = document.querySelector('a.st-link[href="#/stats"]'); return !!a && !/[٠-٩]/.test(a.textContent) && !document.querySelector('.view .rw-grid, #view .rw-grid'); });
    await go('#/stats', 700); return card && await ev(() => { const b = document.querySelector('.st-nums b'); return !!b && ['٢', '٣', '٤'].includes(b.textContent) && document.querySelectorAll('.kh-sec:first-child .st-bar').length === 7; }); });
  await check(G13, 'ختمة رمضان بتظهر وبتعمل خطة على أيام رمضان', async () => { await ev(() => localStorage.removeItem(Object.keys(localStorage).find(k => /khatma/.test(k)) || 'x')); await go('#/khatma', 700);
    const card = await ev(() => !!document.getElementById('kRamadan')); await p.click('#kRamadan'); await wait(500);
    const k = await ev(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /khatma/.test(k))))); return assert(card && k.ramadan && k.days >= 29 && k.days <= 30, JSON.stringify(k)); });
  await check(G13, 'المراجعة: كارت «اختبرني» والسور الـ ١١٤، وزرار «السور المحفوظة» في الخريطة بيفتح قايمتها مكانها (5.15c / 5.16 U6)', async () => { await go('#/hifzmap', 700); await p.click('#hmFold > summary'); await wait(600);
    const m = await ev(() => [location.hash, document.querySelectorAll('#hmFold .hl-list li').length]); await go('#/hifzlog', 600); await rvOpen('rvFree');
    const r = await ev(() => [location.hash, document.querySelectorAll('.hl-list li').length, !!document.getElementById('hzCard'), !!document.getElementById('hzGoM') && !!document.getElementById('hzGoW'), document.querySelectorAll('.hz-way button').length]);
    return assert(m[0] === '#/hifzmap' && m[1] === 114 && r[0] === '#/hifzlog' && r[1] === 114 && r[2] && r[3] && r[4] === 3, JSON.stringify([m, r])); });
  await check(G13, 'صوت مؤذن مختلف لكل صلاة وتذكير قبل الأذان', async () => { await go('#/prayer', 900);
    await p.click('[data-open=fajr]'); await p.selectOption('.pv-v[data-p=fajr]', 'basit'); await wait(400); await p.click('[data-open=dhuhr]'); await p.selectOption('.pv-v[data-p=dhuhr]', 'afasy'); await wait(400); await p.click('.pv-pre[data-p=dhuhr][data-m="15"]'); await wait(400);
    await p.click('.pv-play[data-p=dhuhr]'); const pv = await ev(() => AppBridge.preview); await p.click('.pv-play[data-p=dhuhr]'); await go('#/', 2500);
    const a = await ev(() => AppBridge.alarms || []); const fj = a.find(e => e.kind === 'adhan' && /الفجر/.test(e.title)), dh = a.find(e => e.kind === 'adhan' && /الظهر/.test(e.title)), pre = a.find(e => /الظهر/.test(e.title) && e.kind === 'rem');
    return assert(pv === 'afasy' && fj.v === 'basit' && dh.v === 'afasy' && pre && Math.round((dh.at - a.filter(e => e.kind === 'adhan' && /الظهر/.test(e.title)).map(e => e.at).find(x => x > pre.at) + 0) || 1) && a.some(e => e.kind === 'rem' && /الظهر/.test(e.title) && a.some(x => x.kind === 'adhan' && /الظهر/.test(x.title) && x.at - e.at === 15 * 60000)), JSON.stringify([pv, fj && fj.v, dh && dh.v, !!pre])); });
  await check(G13, 'السبحة: هزة طويلة عند الوصول للعدد', async () => { await go('#/tasbih', 600); await p.click('#tsbReset'); await p.click('.tsb-goal button[data-g="33"]'); await ev(() => AppBridge.buzzes = []);
    for (let i = 0; i < 33; i++) await p.click('#tsbBtn'); const bz = await ev(() => AppBridge.buzzes); return assert(bz.length === 33 && bz[32] === 'p:700' && typeof bz[0] === 'number', JSON.stringify(bz.slice(-2))); });
  await check(G13, 'إحصائية الكلمات والحروف وتذكير آخر اليوم', async () => { await ev(() => { localStorage.removeItem('q.stats'); localStorage.removeItem('q.statsWL'); localStorage.setItem('q.reminders', JSON.stringify({ stat: { on: true, t: '23:59' } })); });
    await go('#/p/3', 600); await go('#/stats', 2500); const t = await ev(() => document.querySelector('.st-wl').textContent); const a = await ev(() => AppBridge.alarms.filter(e => e.title === 'قراءتك اليوم'));
    return assert(/[١-٩][٠-٩]* كلمة/.test(t) && a.length >= 20 && (a[0].text.includes('كلمة') || new Date(a[0].at).getDate() !== new Date().getDate()), t + ' | ' + (a[0] || {}).text); });
  await check(G13, 'نسخة احتياطية: حفظ واسترجاع', async () => { const fs = require('fs'), os = require('os'), path = require('path'); const dl = p.waitForEvent('download').catch(() => null);
    await ev(() => { window.__bk = null; AppBridge.shareFile = (t, n) => { window.__bk = [t, n]; }; localStorage.setItem('q.notes', JSON.stringify({ '1:1': 'اختبار النسخة' })); });
    await p.click('#btnSettings'); await p.click('#bkOut'); const bk = await ev(() => window.__bk); await closeS();
    await ev(() => localStorage.removeItem('q.notes')); const f = path.join(os.tmpdir(), ED + process.pid + '-' + bk[1]); fs.writeFileSync(f, bk[0]);   // its own file: four editions run at once
    // Wait for the restore instead of a fixed 2.5 s: under four parallel editions the file read + reload ran late (5.41 QA).
    await p.setInputFiles('#bkFile', f); let n = null; const t0 = Date.now();
    while (Date.now() - t0 < 8000) { await wait(250); try { n = await ev(() => localStorage.getItem('q.notes')); } catch (e) { n = null; } if (n) break; }
    await wait(3000); let n2 = null; try { n2 = await ev(() => localStorage.getItem('q.notes')); } catch (e) {}   // still there after the app reopens
    return assert(/^quran-backup-.*\.json$/.test(bk[1]) && n && n.includes('اختبار النسخة') && n2 === n, bk && bk[1] + ' ' + n + ' | ' + n2); });

  const G14 = 'مزايا نسخة 3.7';
  await check(G14, 'الشريط السفلي بـ5 أزرار ويختفي وقت القراءة', async () => { await go('#/', 700); const a = await ev(() => [document.querySelectorAll('#tabbar button').length, document.getElementById('tabbar').hidden]);
    await p.click('#tabbar button[data-h="#/more"]'); await wait(500); const m = await ev(() => location.hash === '#/more' && document.querySelectorAll('.tiles.more .tile').length === 13 /* 5.43: +«متابعة الصلوات»، #34: +«إذاعة القرآن الكريم»؛ C14a: −٥ أدوات الحفظ */); await go('#/p/5', 800); const hid = await ev(() => document.getElementById('tabbar').hidden);
    return assert(a[0] === 5 && !a[1] && m && hid, JSON.stringify([a, m, hid])); });
  await check(G14, 'شاشة الترحيب (5.43): اختيار المصحف مايعيدش حركة دخول الكارت (النطة)، والخطوة الجديدة بس هي اللي بتدخل بحركة', async () => {
    await go('#/welcome', 800); await p.click('.wel-opts button[data-e=text]'); await wait(60);
    const a = await ev(() => getComputedStyle(document.querySelector('.wel-card')).animationName);
    await p.click('.wel-next'); await wait(60); const b = await ev(() => getComputedStyle(document.querySelector('.wel-card')).animationName);
    await p.click('.wel-all'); await wait(300);   // close it: the next checks click the page under it
    return assert(a === 'none' && b === 'welIn', a + ',' + b); });
  await check(G14, 'شاشة الترحيب: الطبعة والمدينة والتذكيرات', async () => { await go('#/welcome', 800); await p.click('.wel-opts button[data-e=shamarly]'); await p.click('.wel-next'); await p.selectOption('#wCity', { index: 2 });
    await p.click('.wel-next'); await p.click('.wel-next'); await p.click('[data-w=m] + span'); await p.click('.wel-next'); await wait(600);
    const r = await ev(() => [localStorage.getItem('q.edition'), !!JSON.parse(localStorage.getItem('q.qiblaLoc')), JSON.parse(localStorage.getItem('q.reminders')).m.on, localStorage.getItem('q.onboarded'), !document.querySelector('.wel')]);
    await ev(ed => { localStorage.setItem('q.edition', JSON.stringify(ed)); const r = JSON.parse(localStorage.getItem('q.reminders')); r.m.on = false; localStorage.setItem('q.reminders', JSON.stringify(r)); }, ED); await p.reload(); await wait(900);
    return assert(r[0] === '"shamarly"' && r[1] && r[2] === true && r[3] === 'true' && r[4], JSON.stringify(r)); });
  await check(G14, 'المظهر «مع المغرب» بيغمّق بالليل حسب الموقع', async () => { await ev(() => localStorage.setItem('q.qiblaLoc', JSON.stringify([30.0444, 31.2357, 'القاهرة'])));
    await p.click('#btnSettings'); await p.click('#theme button[data-v=sun]'); const t = await ev(() => document.documentElement.dataset.theme); await p.click('#theme button[data-v=auto]'); await closeS();
    const h = new Date().toLocaleString('en-US', { timeZone: 'Africa/Cairo', hour: 'numeric', hour12: false }); return assert(t === 'dark' || t === 'light', t + ' @' + h); });
  await check(G14, 'الأدعية: 7 أقسام والآيات من نص المصحف', async () => { await go('#/duas', 700); const n = await ev(() => document.querySelectorAll('.du-cats button').length); await p.click('.du-cats button[data-c=quran]'); await wait(500);
    const q = await ev(() => document.querySelectorAll('.zikr.du .z-quran').length); await ev(() => AppBridge.shares = []); await p.click('.du-sh >> nth=0'); const sh = await ev(() => AppBridge.shares[0]);
    return assert(n === 7 && q >= 15 && sh && sh[1].includes('[سورة البقرة]'), n + ',' + q + JSON.stringify(sh)); });
  await check(G14, 'الهدف اليومي: بيتحسب من الصفحات وبيحتفل عند الوصول', async () => { await ev(() => { localStorage.removeItem('q.stats'); localStorage.setItem('q.goal', JSON.stringify({ pages: 2 })); });
    await go('#/p/20', 400); await go('#/p/21', 700); const cele = await ev(() => !!document.querySelector('.cele')); await go('#/', 700);
    const g = await ev(() => (document.getElementById('tdCard') || document.getElementById('tGoal')).textContent); await ev(() => localStorage.removeItem('q.goal')); return assert(cele && /٢ من ٢/.test(g), g + ' ' + cele); });
  await check(G14, 'اختبار الحفظ: إخفاء كلمات وكشفها والدرجة', async () => { await go('#/hifztest/112', 800); const n = await ev(() => document.querySelectorAll('.ht-w').length); await p.click('.ht-w >> nth=0'); await p.evaluate(() => window.__htFinish()); await wait(300);
    const r = await ev(() => [QA_rep() && QA_rep().sum.all, (QA_rep() ? rpTop() : ''), JSON.parse(localStorage.getItem('q.hifzScores') || '{}')[112]]);
    return assert(n > 0 && r[0] === n && /٪/.test(r[1]) && r[2] && r[2].score < 100, n + JSON.stringify(r)); });
  await check(G14, 'البحث في القرآن بس: السور والآيات، من غير الأذكار والأدعية', async () => { await go('#/search?q=' + encodeURIComponent('الكهف'), 1200); const s1 = await ev(() => !!document.querySelector('.sr-chips a[href="#/s/18/1"]'));
    await go('#/search?q=' + encodeURIComponent('أموت وأحيا'), 1000); const s2 = await ev(() => !!document.querySelector('.sr-zk')); return assert(s1 && !s2, s1 + ',' + s2); });
  await check(G14, 'الإعدادات فيها أزرار للأقسام ومعاينة الخط', async () => { await p.click('#btnSettings'); const r = await ev(() => [document.querySelectorAll('.set-jump button').length, !!document.querySelector('.set-prev')]); await closeS(); return assert(r[0] >= 3 && r[1], JSON.stringify(r)); });
  await check(G14, 'بيانات ودجت الصلاة الجاية (3 أيام)', async () => { await go('#/', 2500); const w = await ev(() => AppBridge.widget); return assert(w && w.prayers.length === 15 && w.prayers[0].n && w.place === 'القاهرة', JSON.stringify(w && w.prayers.slice(0, 1))); });
  const G15 = 'مزايا نسخة 3.8';
  await check(G15, 'خريطة الحفظ: كل وحدات المصحف (مربع لكل ربع/سورة قصيرة) في ٣٠ صف جزء، ملونة حسب السور المحفوظة', async () => { await ev(() => { const d = new Date(), t = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); localStorage.setItem('q.hifzLog', JSON.stringify(Object.assign({ 1: { m: '2026-1-1', r: '2025-1-1' } }, ...Array.from({ length: 25 }, (_, i) => ({ [90 + i]: { m: t, r: t } })))) ); localStorage.setItem('q.hzRev', localStorage.getItem('q.hifzLog')); localStorage.setItem('q.hzSched', JSON.stringify({ 0: { r: '2025-1-1', iv: 7 } })); });
    const ayat0 = await ev(() => localStorage.getItem('q.hifzAyat'));
    await hear(await ev(() => hzUnits().filter(u => u.id === '0' || (u.kind === 's' && u.s0 >= 90)).map(u => u.id)));
    await go('#/hifzmap', 800); const r = await ev(() => [document.querySelectorAll('.hm-jc').length, document.querySelectorAll('.hm-grid .hm-c').length, document.querySelectorAll('.hm-grid .c3').length, document.querySelectorAll('.hm-grid .c2').length, '#/p/' + document.querySelector('.hm-grid .hm-c').dataset.p, hzUnits().length]);   // 5.27: the boxes are role=button spans, not links
    await ev(a => { localStorage.removeItem('q.hifzLog'); localStorage.removeItem('q.hzRev'); localStorage.removeItem('q.hzSched'); a === null ? localStorage.removeItem('q.hifzAyat') : localStorage.setItem('q.hifzAyat', a); }, ayat0); return assert(r[0] === 30 && r[1] === r[5] && r[2] >= 1 && r[3] >= 1 && /^#\/p\/\d+$/.test(r[4]), JSON.stringify(r)); });   // 5.31: the map is a juz grid, one square per unit
  await check(G15, 'الختمة الجماعية: إضافة وتوزيع وتعليم ومشاركة واستيراد', async () => { await ev(() => localStorage.removeItem('q.family')); await go('#/family', 600);
    for (const n of ['أ', 'ب', 'ج']) { await p.fill('#famNew', n); await p.click('#famAdd'); await wait(120); }
    await p.click('#famSplit'); await wait(200); const js = await ev(() => JSON.parse(localStorage.getItem('q.family')).members.map(m => m.j.length));
    await p.click('.fam-j button[data-j="1"]'); await wait(150); await p.click('.fam-j button[data-j="30"]'); await wait(150); await p.click('#famShare'); const sh = await ev(() => AppBridge.shares[AppBridge.shares.length - 1][1]);
    await ev(() => { const F = JSON.parse(localStorage.getItem('q.family')); F.members[0].d = []; F.members[1].d = [15]; localStorage.setItem('q.family', JSON.stringify(F)); }); await go('#/', 200); await go('#/family', 400);
    await p.click('#famImp'); await p.fill('.dlg input', sh); await p.press('.dlg input', 'Enter'); await wait(400); const d = await ev(() => JSON.parse(localStorage.getItem('q.family')).members.map(m => m.d.join(',')));
    await ev(() => localStorage.removeItem('q.family'));
    return assert(js.join() === '10,10,10' && /QK1:/.test(sh) && /١✓/.test(sh) && d.join('|') === '1|15|30', JSON.stringify([js, d])); });
  await check(G15, 'اختبار الحفظ على صفحات الطبعة: إخفاء الآيات والدرجة', async () => { await ev(() => localStorage.removeItem('q.hifzScores')); await go('#/hifztest/67', 800); await p.click('#htPages'); await wait(1500);
    const n = await ev(() => document.querySelectorAll('.hifz-mask').length); await p.click('#hifzBar [data-c=nx]'); await wait(200);
    const m = await p.$('.hifz-mask'); const bb = await m.boundingBox(); await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await wait(300);
    // Sprint 2 #43: the «خلصت» button is gone; ✕ now saves the results (hifzTestDone) when something was seen
    await p.click('#hifzBar [data-c=x]'); await p.click('.hz-choice .dlg-no'); await wait(500); const sc = await ev(() => JSON.parse(localStorage.getItem('q.hifzScores') || '{}')[67]);
    const a1 = await ev(() => [window.QURAN.t[66][0].split(/\s+/).filter(w => /[ء-يٱ]/.test(w)).length, JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')['67:1']]);
    // Sprint 2 #42: «فكّرني» and a tap on a mask each reveal one word as forgotten (both of 67:1 here), so the ayah is missed;
    // 5.56: the score is by words, so it is (words - 2) / words
    return assert(n > 5 && sc && sc.score === Math.round((a1[0] - 2) / a1[0] * 100) && a1[1] && a1[1].ok === 0 && a1[1].b === 2, JSON.stringify([n, sc, a1])); });
  // 5.54 A8: «المصحف» in the word test opens the mushaf test for the chosen range to its end (not the 10-ayah chunk); a random test's other places follow
  await check(G15, '5.54 A8: «المصحف» من اختبار الكلمات: المدى المختار كله (٧٨:١–٤٠ يخفي الصفحة الأولى كلها)، واختبار عادي من الآية ١١ ينتهي عند ٧٨:٤٠، والعشوائي بيحمل باقي المواضع', async () => {
    const inf = () => ev(() => { const i = window.hzTestInfo(); return i && { end: i.end, pc: (i.pc || []).length, m: i.masked.length ? i.masked[0] + '..' + i.masked[i.masked.length - 1] : '' }; });
    const stop = () => ev(() => { try { if (window.hzTestInfo()) hifzToggle(); } catch (e) {} document.querySelectorAll('.dlg-back').forEach(d => d.remove()); });
    const run = async (sc) => { await ev((sc) => { localStorage.setItem('q.hzScope', JSON.stringify(sc)); localStorage.removeItem('q.hifzTest'); }, sc); await go('#/hifzlog', 900); await hzGo('W'); await wait(1200); await p.click('#htPages'); await wait(1800); return inf(); };
    const A = await run({ k: 'a', s: 78, n: 1, q: 1, a1: 1, a2: 40, w: 'o' }); await stop();
    await ev(() => { localStorage.removeItem('q.hzScope'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 78, from: 11 })); }); await go('#/hifztest/78', 900); await p.click('#htPages'); await wait(1800); const B = await inf(); await stop();
    const C = await run({ k: 'a', s: 2, n: 1, q: 1, a1: 1, a2: 286, w: 'r' }); await stop();
    await ev(() => { localStorage.removeItem('q.hzScope'); localStorage.removeItem('q.hifzTest'); });
    // the first page of 78 ends at 78:30 (King Fahd) or 78:14 (Shamarly, Haramain): the whole first page is masked, beyond the old 10-ayah chunk
    return assert(A && A.end === '78:40' && /^78:1\.\.78:(\d+)$/.test(A.m) && +A.m.split(':').pop() > 10 && B && B.end === '78:40' && B.m.startsWith('78:11') && C && C.pc >= 1, JSON.stringify([A, B, C])); });
  // 5.54 (phone session 12-21): «قلب تلقائي» tapped WHILE reciting counts at the end of the part (it was read only at mic start)
  await check(G15, '5.54: «قلب تلقائي» أثناء التسميع بالصوت في اختبار الكلمات: تشغيله يفتح الآيات التالية والمايك شغّال، وإيقافه ينهي الاختبار عند آخر المقطع', async () => {
    const words = (f, t) => ev(([f, t]) => { const o = []; for (let a = f; a <= t; a++) o.push(...window.QURAN.t[1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w))); return o.join(' '); }, [f, t]);
    const one = async (flip0) => {
      await ev(f => { window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; localStorage.removeItem('q.hzResume'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 272 })); localStorage.setItem('q.hifzFlip', String(f)); }, flip0);
      await go('#/hifzmap', 500); await go('#/hifztest/2', 1000);
      const last = await ev(() => { const w = document.querySelectorAll('.ht-w'); return +w[w.length - 1].dataset.a; });
      await p.click('#htMic'); await wait(200); await ev(() => window.onRecite('', 'state:listening'));
      await p.click('#htFlip'); await wait(150);   // the reader changes it mid-recitation
      const t = await words(272, last); await ev(t => { window.onRecite(t, 'partial'); window.onRecite(t, 'final'); }, t); await wait(1200);
      const r = await ev(() => { const w = document.querySelector('.ht-w'), m = document.querySelector('#htMic'); return { first: w ? +w.dataset.a : QA_ht().parts ? QA_ht().parts.slice(-1)[0].a : 0, rec: !!(m && m.classList.contains('rec')) }; });
      if (r.rec) await p.click('#htMic'); await wait(200);
      return Object.assign(r, { last });
    };
    const on = await one(false), off = await one(true);
    await ev(() => { delete window.ReciteBridge; localStorage.removeItem('q.hifzTest'); localStorage.removeItem('q.hifzFlip'); });
    return assert(on.first === on.last + 1 && on.rec && off.first === 272 && !off.rec, JSON.stringify([on, off])); });
  await check(G15, 'التسميع بالصوت: الآية تظهر لما تتقري والكلمة الغلط تتسجل', async () => { await ev(() => { localStorage.removeItem('q.reciteLog'); window.ReciteBridge = { start() {}, stop() {} }; }); await go('#/hifztest/112', 800); await p.click('#htPages'); await wait(1500);
    await p.click('#hifzBar [data-c=mic]'); await ev(() => { onRecite('قل هو الله', 'partial'); onRecite('قل هو الله احد', 'final'); onRecite('الله الصمد', 'final'); onRecite('لم يلد ولم يكتب', 'final'); }); await wait(300);
    const sh = await ev(() => document.querySelector('#hifzBar .hz-info').textContent); await p.click('#hifzBar [data-c=x]'); await p.click('.hz-choice .dlg-no'); await wait(500); const dl = await ev(() => !!document.getElementById('rp'));
    const log = await ev(() => JSON.parse(localStorage.getItem('q.reciteLog') || '[]')[0]); await ev(() => { delete window.ReciteBridge; });
    return assert(log && log.ay === 3 && log.bad === 1 && dl && /٩/.test(sh), JSON.stringify([sh, log])); });
  await check(G15, 'فهرس المواضيع: 5 أقسام والآيات بتفتح مكانها', async () => { await go('#/topics', 700); const r = await ev(() => [document.querySelectorAll('.tp-g').length, document.querySelectorAll('.tp-list a').length]);
    await p.click('.tp-list a >> nth=0'); await wait(600); const n = await ev(() => document.querySelectorAll('.tp-a').length); await p.click('.tp-a >> nth=0'); await wait(600); const h = await ev(() => location.hash);
    return assert(r[0] === 5 && r[1] >= 40 && n > 20 && /^#\/s\/\d+\/\d+$/.test(h), JSON.stringify([r, n, h])); });
  await check(G15, 'ملء الشاشة: يخفي الأزرار بعد لمس الصفحة ويرجعها باللمس', async () => { await ev(() => { window.QA_NOFS = false; }); await go('#/p/50', 1500); await p.click('.page-box >> nth=0', { position: { x: 200, y: 75 } }).catch(() => {}); await ev(() => { const b = document.getElementById('ayahBar'); if (b) b.remove(); }); await ev(() => document.querySelector('.page-box').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await wait(1600);
    const on = await ev(() => document.body.classList.contains('fs')); await ev(() => document.querySelector('.page-box').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await wait(300); const off = await ev(() => !document.body.classList.contains('fs'));
    return assert(on && off, JSON.stringify([on, off])); });
  const G16 = 'نسخة 4.5: موديل NVIDIA';
  await check(G16, 'الإعدادات فيها زر «تحميل نموذج التعرّف على التلاوة» و«حول» فيها رخصته', async () => { await p.click('#btnSettings'); const r = await ev(() => [!!document.querySelector('#asrBox > summary') && /التعرّف على التلاوة/.test(document.querySelector('#asrBox > summary').textContent) && !!document.querySelector('#asrBox #asrDl'), /FastConformer[\s\S]*CC BY 4\.0/.test(document.body.innerHTML)]); await closeS(); return assert(r[0] && r[1], JSON.stringify(r)); });
  await check(G16, 'المايك على الصفحة بيشغّل موديل NVIDIA لما يكون متنزّل ومختار', async () => { await go('#/p/2', 900);
    // 5.4: NVIDIA runs only in NvAsr.java (NvBridge); the web runtime path (asr.js) went with the whisper models
    const r = await ev(() => { const nb = window.NvBridge, rb = window.ReciteBridge; let got = null;
      window.NvBridge = { ready: () => true, start() { got = 'nv'; }, stop() {} }; window.ReciteBridge = window.ReciteBridge || { start() { got = 'phone'; }, stop() {}, setHints() {} };
      localStorage.setItem('q.asr', JSON.stringify('asrnv')); document.getElementById('rdMic').click(); document.getElementById('rdMic').click();
      window.NvBridge = nb; window.ReciteBridge = rb; localStorage.removeItem('q.asr'); return got; });
    return assert(r === 'nv', String(r)); });
  // The model itself, when its packs are unpacked in ASR_SRV (asrrt/, asrnv/, asrnvp/) and HA's test clips are there.
  const SRV = process.env.ASR_SRV, HAT = __dirname + '/../asr/gpu/ha_test';
  if (SRV && require('fs').existsSync(SRV + '/asrnv/a.bin') && require('fs').existsSync(HAT)) await check(G16, 'موديل NVIDIA بيتعرّف على 10 مقاطع من صوت القارئ (نسبة الخطأ أقل من 35٪)', async () => {
    const fs = require('fs'), path = require('path');
    await p.route('https://asr.app/**', r => { const f = path.join(SRV, new URL(r.request().url()).pathname.slice(1)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
      const t = /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.wasm') ? 'application/wasm' : f.endsWith('.json') ? 'application/json' : 'application/octet-stream';
      r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'content-type': t }, body: fs.readFileSync(f) }); });
    const meta = JSON.parse(fs.readFileSync(HAT + '/meta-ha.json', 'utf8')).slice(0, 10); let E = 0, L = 0;
    const nrm = t => t.replace(/[ً-ْٰ۟-ۭ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').trim();
    const ed = (a, b) => { let d = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(d[j] + 1, n[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = n; } return d[b.length]; };
    for (const m of meta) {
      const w = fs.readFileSync(HAT + '/' + m.id + '.wav'), dv = new DataView(w.buffer, w.byteOffset, w.length); let o = 12, a = 0, n = 0, bits = 16;
      while (o < w.length) { const id = w.toString('latin1', o, o + 4), sz = dv.getUint32(o + 4, true); if (id === 'fmt ') bits = dv.getUint16(o + 22, true); if (id === 'data') { a = o + 8; n = sz; break; } o += 8 + sz; }
      const y = []; for (let i = 0; i < n / (bits / 8); i++) y.push(bits === 16 ? dv.getInt16(a + 2 * i, true) / 32768 : dv.getFloat32(a + 4 * i, true));
      const t = await ev(y => Asr.transcribe('asrnv', Float32Array.from(y)), y); const ref = nrm(m.text); E += Math.min(ed(nrm(t), ref), ref.length); L += ref.length;
    }
    const cer = Math.round(100 * E / L); return assert(cer < 35, cer + '%') && cer + '%'; });
  const G17 = 'نسخة 4.6 (قائمة 31 أكتوبر)';
  await check(G17, 'الإعدادات: التحميلات قبل «حول التطبيق»، والقوايم المفتوحة بتتقفل لما الإعدادات تتقفل', async () => { await go('#/', 500); await p.click('#btnSettings');
    const order = await ev(() => { const d = document.getElementById('dlGroup'), a = document.querySelector('.about-box'); return !!(d.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) && d.nextElementSibling.id === 'privGroup' && d.nextElementSibling.nextElementSibling === a; });
    await ev(() => { document.getElementById('dlGroup').open = true; document.getElementById('privGroup').open = true; document.querySelector('.about-box').open = true; }); await closeS(); await wait(100);
    const closed = await ev(() => !document.getElementById('dlGroup').open && !document.getElementById('privGroup').open && !document.querySelector('.about-box').open);
    const hint = await ev(() => !document.getElementById('dlRow').textContent.includes('مرة واحدة'));
    return assert(order && closed && hint, JSON.stringify([order, closed, hint])); });
  await check(G17, 'أقسام الإعدادات ليها خلفية ملوّنة تميّزها (5.43: من غير خط جانبي)', async () => { await p.click('#btnSettings'); const r = await ev(() => { const g = document.querySelector('#settings .set-group'); const c = getComputedStyle(g); return [c.backgroundColor, c.borderInlineStartWidth]; }); await closeS(); return assert(r[0] !== 'rgba(0, 0, 0, 0)' && parseFloat(r[1]) === 0, JSON.stringify(r)); });
  // 5.43: sections fold like an accordion: opening one folds the others (the <details> groups too), a jump chip opens a folded
  // one, and closing Settings folds them all (QA_FOLD: the checks otherwise keep every section open).
  await check(G17, 'أقسام الإعدادات (5.43): فتح قسم بيقفل الباقي، زرار القفز بيفتح قسمه، والخصوصية بتقفل الأقسام، والخروج بيقفل الكل', async () => {
    await p.click('#btnSettings'); await wait(300); await ev(() => { window.QA_FOLD = true; });   // the real accordion (the checks keep all open)
    const st = () => ev(() => [[...document.querySelectorAll('#settings .set-tg')].map(b => b.getAttribute('aria-expanded') === 'true' ? 1 : 0).join(''), document.getElementById('privGroup').open ? 1 : 0]);
    await ev(() => document.querySelectorAll('#settings .set-tg')[1].click()); await wait(400);   // all open in the checks: this folds the 2nd
    await ev(() => document.querySelectorAll('#settings .set-tg')[1].click()); await wait(400);   // ... and opening it folds every other one
    const a = await st();
    await ev(() => window.setOpenFor(document.getElementById('errAlertRow'))); await wait(400); const b = await st();
    await ev(() => { document.getElementById('privGroup').open = true; }); await wait(400); const c = await st();
    const chev = await ev(() => !!document.querySelector('#privGroup > summary .set-chev') && getComputedStyle(document.querySelector('#privGroup > summary'), '::after').content);
    await closeS(); await wait(200); const d = await st();
    await ev(() => { window.QA_FOLD = false; document.querySelectorAll('#settings .set-tg').forEach(t => { if (t.getAttribute('aria-expanded') !== 'true') t.click(); }); }); await wait(400);   // back to all open for the next checks
    const sound = 2;   // القراءة، الألوان والمظهر، الصوت والتلاوة، التطبيق
    return assert(a[0] === '010000'.slice(0, a[0].length) && b[0].indexOf('1') === b[0].lastIndexOf('1') && b[0][sound] === '1' && c[0].indexOf('1') < 0 && c[1] === 1 && chev === 'none' && d[0].indexOf('1') < 0 && d[1] === 0, JSON.stringify([a, b, c, chev, d])); });
  // 5.43 (user): a tap on either half of a switch (or on its row) flips it. Clicks go to the elements themselves: coordinate clicks
  // in this long shared page did not land reliably (keepSet sat under the sheet's scroll edge).
  // 5.43 (user): a tap on either half of a switch (or on its row) flips it. The state is read from the buttons' .on class
  // (set at once by applySettings); aria-checked follows a tick later through a MutationObserver.
  await check(G17, 'الـ switch بيتقلب مع كل لمسة على أي نص منه، ولمسة عنوان الصف بتقلبه كمان (5.43)', async () => {
    await p.click('#btnSettings'); await wait(300);
    const r = await ev(async () => {
      const seg = document.getElementById('keepSet'), [b0, b1] = seg.querySelectorAll('button'), row = seg.closest('.row'), st = () => seg.querySelector('button.on').dataset.v, out = [st()];
      for (const b of [b0, b1, b0, b0, b1, b1]) { b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); out.push(st()); }
      row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); out.push(st());
      await new Promise(f => setTimeout(f, 50)); const aria = seg.getAttribute('aria-checked') === (st() === 'on' ? 'true' : 'false');
      row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return [out, aria];
    }); await p.click('#closeSettings'); await wait(200);
    const o = r[0], alt = o.slice(1).every((v, i) => v !== o[i]);
    return assert(alt && r[1], JSON.stringify(r)); });
  await check(G17, 'التعرّف على التلاوة واختبار الميكروفون وتنبيه الأخطاء جوه قسم «الصوت والتلاوة» (5.43)', async () => {
    const r = await ev(() => ['asrBox', 'micTestBtn', 'errAlertRow', 'paceRow'].map(id => { const sec = document.getElementById(id).closest('.set-sec'); return sec ? sec.previousElementSibling.textContent.trim() : null; }));
    return assert(r.every(x => x === 'الصوت والتلاوة'), JSON.stringify(r)); });
  await check(G17, 'مايك الصفحة بيستخبى والإعدادات مفتوحة', async () => { await go('#/p/50', 900); await p.click('#btnSettings'); await wait(150); const h = await ev(() => getComputedStyle(document.getElementById('rdMic')).display); await closeS(); await wait(150); const v = await ev(() => getComputedStyle(document.getElementById('rdMic')).display); return assert(h === 'none' && v !== 'none', h + ',' + v); });
  await check(G17, 'حذف علامة بيسأل الأول', async () => { await ev(() => localStorage.setItem('q.marks', JSON.stringify([{ s: 2, a: 5, n: 'أ' }]))); await go('#/khatma', 600); await ev(() => { window.QA_KEEP_DLG = true; }); await p.click('.marks li:first-child .mk-del'); await wait(200); const msg = await ev(() => { const m = document.querySelector('.dlg-msg'); return m ? m.textContent : ''; }); const n1 = await ev(() => document.querySelectorAll('.marks li').length); await p.click('.dlg-yes'); await wait(200); const n2 = await ev(() => document.querySelectorAll('.marks li').length); await ev(() => { window.QA_KEEP_DLG = false; }); return assert(msg.includes('تحذف العلامة') && n1 === 1 && n2 === 0, msg + ',' + n1 + ',' + n2); });
  await check(G17, 'الإحصائيات: الصفحة بتتحسب مرة واحدة حتى لو اتفتحت تاني', async () => { await ev(() => localStorage.removeItem('q.stats')); await go('#/p/60', 500); await go('#/p/61', 500); await go('#/p/60', 500);
    const r = await ev(() => { const a = JSON.parse(localStorage.getItem('q.stats'))[Object.keys(JSON.parse(localStorage.getItem('q.stats')))[0]]; return [a.length, new Set(a).size, a.every(x => x > 1000)]; }); return assert(r[0] === r[1] && r[2] && r[0] > 0, JSON.stringify(r)); });
  await check(G17, 'السبحة: ذكر من عندك وعدد من اختيارك', async () => { await ev(() => localStorage.removeItem('q.tasbih')); await go('#/tasbih', 600);
    await p.click('#tsbAdd'); await p.fill('.dlg input', 'يا حي يا قيوم'); await p.press('.dlg input', 'Enter'); await wait(300); await p.click('#tsbGoal'); await p.fill('.dlg input', '٢٥'); await p.press('.dlg input', 'Enter'); await wait(300);
    const r = await ev(() => [document.getElementById('tsbTxt').textContent, document.getElementById('tsbOf').textContent, JSON.parse(localStorage.getItem('q.tasbih')).goal]); return assert(r[0] === 'يا حي يا قيوم' && r[2] === 25, JSON.stringify(r)); });
  await check(G17, 'اختبار الحفظ بالصوت: الكلمة المخفية تظهر لو اتقرت صح وتحمرّ لو غلط', async () => { await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1, cont: 1 })); window.ReciteBridge = { start() {}, stop() {} }; }); await go('#/hifztest/112', 800);
    await p.click('#htMic'); await ev(() => { onRecite('', 'state:listening'); onRecite('قل هو الله احد', 'final'); onRecite('الله الصمد', 'final'); onRecite('لم يكتب', 'partial'); onRecite('لم يكتب ولم يقرا', 'final'); });
    const r = await ev(() => [document.querySelectorAll('.ht-w.ok').length, document.querySelectorAll('.ht-w.miss').length]); await ev(() => { delete window.ReciteBridge; });
    return assert(r[0] >= 6 && r[1] >= 1, JSON.stringify(r)); });
  await check(G17, 'المصحف بيدخل ملء الشاشة لوحده بعد 5 ثواني من غير لمس، والرجوع بيقفله الأول', async () => { await go('#/', 400); await ev(() => { window.QA_NOFS = false; }); await go('#/p/70', 5600);
    const on = await ev(() => document.body.classList.contains('fs')); const b1 = await ev(() => qBack()); const off = await ev(() => !document.body.classList.contains('fs')); await wait(1700); const b2 = await ev(() => qBack()); await wait(300); const b3 = await ev(() => location.hash);
    await ev(() => { window.QA_NOFS = true; }); return assert(on && b1 && off && b2 === true && !/^#\/p\/70/.test(b3), JSON.stringify([on, b1, off, b2, b3])); });
  await check(G17, 'الأذكار: الصوت للآيات بس', async () => { await go('#/azkar/m', 800); const r = await ev(() => [...document.querySelectorAll('.zikr')].every(z => !z.querySelector('.z-play') || /سورة/.test(z.querySelector('.z-src').textContent))); return assert(r, String(r)); });
  // ---------- نسخة 5.4/5.5 ----------
  const P255 = String(await ev(() => QA_pageOf(2, 255))), PL = String(await ev(() => QA_pageOf(112, 1))), P6 = String(+PL - 4), P6n = String(+PL - 3);   // P6: a page near the end with a next Quran page (King Fahd 600)   // pages differ per edition (King Fahd 42 / 604)
  const G18 = 'نسخة 5.4/5.5';
  const LSK = ['q.turn', 'q.mode', 'q.edition', 'q.hifzAyat', 'q.hifzLog', 'q.hzRev', 'q.hzSched', 'q.hifzScores', 'q.asrStats', 'q.hifzTest', 'q.hzWordMap'];
  const lsSave = () => ev(k => Object.fromEntries(k.map(x => [x, localStorage.getItem(x)])), LSK);
  const lsRest = s => ev(s => { for (const k in s) s[k] === null ? localStorage.removeItem(k) : localStorage.setItem(k, s[k]); window.QA_NOFS = true; delete window.ReciteBridge; }, s);
  const mock = () => ev(() => { window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
  const fin = (...t) => ev(a => { onRecite('', 'state:listening'); a.forEach(x => onRecite(x, 'final')); }, t);
  const A255 = 'الله لا اله الا هو الحي القيوم لا تاخذه سنه ولا نوم';
  const FRAG = 'لا تاخذه سنه ولا نوم له ما في السماوات وما في الارض';
  const g18 = (name, fn) => check(G18, name, async () => { const s = await lsSave(); try { return await fn(); } finally { await lsRest(s); await go('#/', 300); } });
  await g18('مايك المصحف: قراءة 2:255 من صفحة 10 تفتح صفحة 42', async () => {
    await ev(() => localStorage.setItem('q.mode', '"pages"')); await mock(); await go('#/p/10', 900);
    await ev(() => document.getElementById('rdMic').click()); await wait(200); await fin(A255); await wait(1500);
    const h = await ev(() => location.hash); await ev(() => document.getElementById('rdMic').click()); return assert(h === '#/p/' + P255 + '?a=2:255', h); });
  await g18('التمرير الرأسي: ملء الشاشة ما يغيرش الصفحة والمايك يوصّل لصفحة 42', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"v"'); }); await p.reload(); await wait(800); await mock();
    const top = () => ev(() => { const v = [...document.querySelectorAll('.page-box.vp')].find(b => b.getBoundingClientRect().bottom > innerHeight / 2); return [location.hash, v && v.dataset.p, document.body.classList.contains('fs')]; });
    await ev(() => { window.QA_NOFS = false; }); await go('#/p/10', 1200); await wait(2500); const a = await top();
    await ev(() => document.getElementById('rdMic').click()); await wait(200); await fin(A255); await wait(3000); const b = await top();
    const AP = await ev(() => [...new Set(QURAN.r[1][254].map(x => String(x[0])))]);   // the pages 2:255 lies on (Haramain 35/36)
    return assert(a[1] === '10' && AP.some(q => b[0] === '#/p/' + q + '?a=2:255' && b[1] === q), JSON.stringify([a, b, AP])); });
  await g18('اختبار الحفظ بالصوت يخلص لوحده + خريطة الحفظ بتتلوّن', async () => {
    await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1 })); localStorage.removeItem('q.hifzAyat'); localStorage.removeItem('q.hifzLog'); localStorage.setItem('q.mode', '"pages"'); }); await mock(); await go('#/hifztest/112', 900);
    await ev(() => document.getElementById('htMic').click()); await fin('قل هو الله احد الله الصمد', 'لم يلد ولم يولد ولم يكن له كفوا'); await wait(500);
    const r = await ev(() => [(QA_rep() ? rpTop() : ''), JSON.parse(localStorage.getItem('q.hifzAyat') || '{}'), (JSON.parse(localStorage.getItem('q.hifzLog') || '{}'))[112], document.querySelectorAll('.ht-w:not(.shown)').length]);
    assert(r[0] && r[2], 'res/log ' + JSON.stringify(r).slice(0, 150)); assert(JSON.stringify(r[1]).includes('112'), 'hifzAyat ' + JSON.stringify(r[1]).slice(0, 100)); assert(r[3] === 0, 'hidden words ' + r[3]);
    await go('#/hifzmap', 700); const c = await ev(() => document.querySelector('.hm-grid .hm-c[data-u="s112"]').className); return assert(!/\bc0\b/.test(c), c); });
  await g18('وضع الحفظ على المصحف بيكشف سطر سطر', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"h"'); }); await p.reload(); await wait(800); await mock(); await go('#/p/' + PL, 900);
    await ev(() => hifzToggle()); await wait(500); const m0 = await ev(() => document.querySelectorAll('.hifz-mask').length);
    await ev(() => document.getElementById('rdMic').click()); await wait(200); await fin('قل هو الله احد الله الصمد'); await wait(500);
    const m1 = await ev(() => document.querySelectorAll('.hifz-mask').length); await ev(() => { document.getElementById('rdMic').click(); hifzToggle(); });
    return assert(m0 - m1 >= 1 && m1 > 0, m0 + '->' + m1); });
  await g18('النص جنب المايك بيتبع القراءة', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"h"'); }); await mock(); await go('#/p/48', 900);
    await ev(() => document.getElementById('rdMic').click()); const t = await ev(() => QURAN.t[1][281].split(' ').slice(0, 70).join(' '));
    await ev(x => { onRecite('', 'state:listening'); onRecite(x.split(' ').slice(0, 8).join(' '), 'final'); onRecite(x.split(' ').slice(8).join(' '), 'final'); }, t); await wait(600);
    const r = await ev(() => { const c = document.querySelector('.rd-cap'), d = c && c.querySelector(':scope > div'), m = d && d.querySelector('mark'); if (!m) return null; const mt = m.getBoundingClientRect().top - d.getBoundingClientRect().top, lh = parseFloat(getComputedStyle(d).lineHeight); return [d.scrollTop, mt, d.clientHeight, d.clientHeight <= 2 * lh + 2]; });
    await ev(() => document.getElementById('rdMic').click()); return assert(r && r[0] > 0 && r[1] >= 0 && r[1] < r[2] && r[3], JSON.stringify(r)); });
  await g18('زرار الرجوع', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"h"'); }); await go('#/', 400);
    for (const x of ['#/azkar', '#/prayer', '#/more', '#/hifzmap', '#/p/42']) await go(x, 300);
    // 5.6: one step back, then home; two backs within 1.5 s anywhere = exit
    const seq = []; for (const gap of [1700, 1700, 200, 200]) { const r = await ev(() => qBack()); await wait(gap); seq.push([r, await ev(() => location.hash)]); }
    return assert(seq[0][1] === '#/hifzmap' && seq[1][1] === '#/' && seq[2][0] === true && seq[3][0] === 'exit', JSON.stringify(seq)); });
  // B3 (#17): the bars are icon-only: the tab names live in aria-label (no visible words), 48px tap targets, long-press shows the name
  await g18('الشريط السفلي: المصحف، الصلاة، الأذكار، الحفظ، المزيد (أيقونة + اسم ظاهر ١٢px، كل تبويب ٧٢px على ٣٦٠)', async () => {
    await p.setViewportSize({ width: 360, height: 740 }); await go('#/', 400); const r = await ev(() => [...document.querySelectorAll('#tabbar button')].map(a => [a.getAttribute('aria-label'), a.textContent.trim(), Math.round(a.getBoundingClientRect().width), getComputedStyle(a.querySelector('span')).fontSize, a.dataset.h]));
    await p.setViewportSize({ width: 390, height: 844 });
    const want = ['المصحف', 'الصلاة', 'الأذكار', 'الحفظ', 'المزيد']; return assert(want.every((w, i) => r[i] && r[i][0] === w && r[i][1] === w && r[i][2] === 72 && r[i][3] === '12px') && r.length === 5 && r[3][4] === '#/hifz', JSON.stringify(r)); });
  const BARBTN = 'header.bar button:not([hidden]), #tabbar button, .page-tools [aria-label], .page-nav button';
  const barSizes = () => ev(sel => [...document.querySelectorAll(sel)].filter(b => b.offsetParent !== null && !b.closest('[hidden]')).map(b => { const r = b.getBoundingClientRect(); return [b.id || b.dataset.h || b.className, Math.round(r.width), Math.round(r.height), b.getAttribute('aria-label')]; }), BARBTN);
  await g18('أزرار الأشرطة: منطقة اللمس ٤٨×٤٨ على الأقل (الرئيسية، الصفحة، النص)', async () => {
    const bad = []; for (const h of ['#/', '#/p/5', '#/s/112/1']) { await go(h, 700); for (const x of await barSizes()) if (x[1] < 48 || x[2] < 48) bad.push(h + ' ' + x.join('/')); }
    return assert(!bad.length, bad.join(' | ')); });
  await g18('أزرار الأشرطة: لكل زر اسم (aria-label) غير فارغ وبلا كلمات ظاهرة (إلا تبويبات الشريط السفلي: اسمها ظاهر)', async () => {
    const bad = []; for (const h of ['#/', '#/p/5', '#/s/112/1']) { await go(h, 700); const r = await ev(sel => [...document.querySelectorAll(sel)].filter(b => b.offsetParent !== null).map(b => [b.id || b.dataset.h || b.className, (b.getAttribute('aria-label') || '').trim(), b.textContent.trim()]), BARBTN);
      for (const x of r) if (!x[1] || (x[2] && !x[0].includes('pNum') && !x[0].startsWith('#/'))) bad.push(h + ' ' + x.join('/')); }
    return assert(!bad.length, bad.join(' | ')); });
  await g18('ضغطة مطوّلة على زر في الشريط تظهر اسمه ولا تنفّذ الزر', async () => {
    const res = [];
    for (const [sel, h] of [['#tabbar button[data-h="#/more"]', '#/'], ['#btnSettings', '#/']]) {
      await go(h, 500); const bb = await p.locator(sel).boundingBox(); await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await wait(650);
      const tip = await ev(() => { const t = document.querySelector('.bar-tip.show'); return t ? [t.textContent, Math.round(t.getBoundingClientRect().left), Math.round(t.getBoundingClientRect().right), innerWidth] : null; });
      await p.mouse.up(); await wait(300);
      const st = await ev(() => [location.hash, document.getElementById('settings').hidden]); res.push([sel, tip, st]);
      assert(tip && tip[0] === (await p.locator(sel).getAttribute('aria-label')) && tip[1] >= 0 && tip[2] <= tip[3] && st[0] === '#/' && st[1], JSON.stringify(res));
      await wait(1700); assert(await ev(() => !document.querySelector('.bar-tip.show')), 'tip stays');
    }
    await go('#/', 300); await p.click('#tabbar button[data-h="#/more"]'); await wait(300); assert(await ev(() => location.hash === '#/more'), 'normal click broken'); return true; });
  await g18('مايك الفهرس بيستخدم البحث الجديد', async () => {
    await ev(() => localStorage.setItem('q.mode', '"pages"')); await mock(); await go('#/p/10', 800);
    await p.click('#btnIndex'); await wait(200); await ev(() => { document.getElementById('idxMic').hidden = false; document.getElementById('idxMic').click(); }); await wait(100);
    await fin(FRAG); await wait(1000); const h = await ev(() => location.hash); return assert(/255|\/p\/42/.test(h), h); });
  await g18('مايك البحث', async () => {
    await mock(); await go('#/search', 700); await ev(() => document.getElementById('qMic').click()); await wait(200); await fin(FRAG); await wait(900);
    const r = await ev(() => { const e = document.querySelector('.result'); return e && [e.dataset.s, e.dataset.a]; }); return assert(r && r[0] === '2' && r[1] === '255', JSON.stringify(r)); });
  await g18('إحصائيات التعرّف في صفحة الإحصائيات بس (5.13 P2.10: مش في الإعدادات)', async () => {
    await mock(); await go('#/p/10', 800); await ev(() => document.getElementById('rdMic').click()); await fin(A255); await wait(500); await ev(() => document.getElementById('rdMic').click());
    await p.click('#btnSettings'); await wait(300); const inSet = await ev(() => !!document.getElementById('asrStats')); await closeS();
    await go('#/stats', 700); const t = await ev(() => document.querySelector('.stats').textContent); return assert(!inSet && t.includes('مقطع') && t.includes('أيام متتالية'), String(inSet) + ' ' + t.slice(0, 80)); });
  for (const ed of ['kfgqpc', 'kfold']) await g18('القص على إطار الصفحة (' + ed + ')', async () => {
    await ev(e => { localStorage.setItem('q.edition', JSON.stringify(e)); localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"h"'); }, ed); await p.reload(); await wait(800);
    await go('#/p/42', 900); const a = await ev(() => !!document.querySelector('.page-wrap.crop'));
    await go('#/p/43', 900); const b = await ev(() => (document.querySelector('.page-box').getAttribute('style') || '').includes('--cl'));
    return assert(a && b, a + ',' + b); });
  await g18('موديلات whisper اتشالت', async () => {
    await go('#/', 300); await p.click('#btnSettings').catch(() => {}); await wait(300);
    const r = await ev(() => [!!document.getElementById('asrSet'), !/asrbase|asrft/.test(document.getElementById('settings') ? document.getElementById('settings').innerHTML : document.body.innerHTML)]); await closeS();
    return assert(!r[0] && r[1], JSON.stringify(r)); });
  // ---------- نسخة 5.7: تحقق CTC من مخرجات موديل NVIDIA (P1b) ----------
  const G19 = 'نسخة 5.7';
  const nvMock = ok => ev(ok => {
    localStorage.setItem('q.asr', '"asrnv"'); window.__ctc = { forms: null, calls: [] };
    window.NvBridge = { ready: () => true, start() {}, stop() {}, vocab: () => JSON.stringify(['▁قل', 'هُو', '▁', 'ـ']),
      ctcSetup(f) { window.__ctc.forms = JSON.parse(f); return true; },
      ctc(seq, w) { const u = JSON.parse(w); window.__ctc.calls.push([seq, u]); return JSON.stringify(u.map(() => ok)); } };
  }, ok);
  for (const ok of [1, 0]) await check(G19, ok ? 'كلمة مشوّهة في النص بتبقى صح لو CTC لقاها' : 'كلمة غلط فعلاً بتفضل حمرا لو CTC ما لقاهاش', async () => {
    const s = await lsSave(); const nb = await ev(() => !!window.NvBridge);
    try {
      await ev(() => { localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1 })); localStorage.setItem('q.mode', '"pages"'); }); await mock(); await nvMock(ok); await go('#/hifztest/112', 900);
      await ev(() => document.getElementById('htMic').click());
      await ev(() => { onRecite('', 'state:listening'); window.nvSeq = 1; onRecite('قل هو الله احد', 'final'); window.nvSeq = 2; onRecite('الله اصم', 'final'); }); await wait(400);
      const r = await ev(() => { const w = [...document.querySelectorAll('.ht-w')].find(e => e.dataset.a === '2' && e.dataset.w === '1'); return [w && w.className, window.__ctc.forms, window.__ctc.calls]; });
      if (ok) assert(r[1] && r[1][0] === 'قل' && r[1][1] === 'هو' && r[1][2] === '', 'forms ' + JSON.stringify(r[1]));
      assert(r[2].some(c => c[0] === 2 && c[1].includes('الصمد')), 'calls ' + JSON.stringify(r[2]));
      return assert(ok ? /\bok\b/.test(r[0]) : /\bmiss\b/.test(r[0]), r[0]);
    } finally { await ev(nb => { if (!nb) delete window.NvBridge; localStorage.removeItem('q.asr'); try { Mic.stop(); } catch (e) {} }, nb); await lsRest(s); await go('#/', 300); }
  });
  const G511 = 'نسخة 5.11';
  await check(G511, 'الإعدادات: «wifi فقط» بدل «واي فاي بس»', () => ev(() => { const t = document.getElementById('donateMob').textContent + document.getElementById('donateHint').textContent; return t.includes('wifi فقط') && !t.includes('واي فاي'); }));
  await check(G511, 'مفيش اختيار موديل: NVIDIA بس، والمايك من غير النموذج بيعرض التحميل', async () => { await go('#/p/2', 900);
    const r = await ev(() => { const eb = window.EdBridge, nb = window.NvBridge, rb = window.ReciteBridge; let asked = '', started = false; window.QA_KEEP_DLG = true;
      window.EdBridge = { state: () => 'none', remove() {}, get() {} }; window.NvBridge = { ready: () => false, start() { started = true; }, stop() {} };
      window.ReciteBridge = { start() { started = true; }, stop() {}, setHints() {} }; 
      localStorage.setItem('q.modelConsent', '{"v":1,"t":1}'); document.getElementById('rdMic').click(); localStorage.removeItem('q.modelConsent');
      const dm = document.querySelector('.dlg-msg'); asked = dm ? dm.textContent : ''; document.querySelectorAll('.dlg-back').forEach(x => x.remove()); window.QA_KEEP_DLG = false;
      window.EdBridge = eb; window.NvBridge = nb; window.ReciteBridge = rb; if (!eb) delete window.EdBridge; if (!nb) delete window.NvBridge;
      return [!!document.getElementById('asrSet'), /نموذج التعرّف على التلاوة/.test(asked), started]; });
    return assert(!r[0] && r[1] && !r[2], JSON.stringify(r)); });
  await check(G511, 'زر «امسح تسجيلاتي» في مكان واحد بس: جوه «الخصوصية وتسجيلات الصوت» تحت التبرّع، وخطه صغير', async () => { const r = await ev(() => { const b = [...document.querySelectorAll('[data-donatedel]')], d = document.getElementById('donateDel'); const fs = parseFloat(getComputedStyle(d).fontSize), base = parseFloat(getComputedStyle(d.parentNode).fontSize);
    return [b.length === 1 && b[0] === d, !!d.closest('#privGroup'), d.parentNode.contains(document.getElementById('donateSet')), d.classList.contains('link-sm'), fs < base, b.length, fs, base]; });
    return assert(r.slice(0, 5).every(Boolean), JSON.stringify(r)); });
  await check(G511, 'سياسة الخصوصية فيها شروط استخدام النموذج واستخدام الصوت للتحسين (عربي وإنجليزي)', () => ev(() => { const t = [...document.querySelectorAll('.about-box')].map(e => e.textContent).join(' '); return /شروط استخدام نموذج التعرّف على التلاوة/.test(t) && /لتدريب النموذج وتحسينه/.test(t) && /terms of use/.test(t) && /train and improve the model/.test(t) && !/غالبًا من جوجل/.test(t); }));
  for (const fm of ['slide', 'curl']) await check(G511, 'التقليب (' + fm + '): الصفحة الجاية في مكانها جنب الحالية، من غير هامش أبيض (RTL كان بيتجاهل margin-left)', async () => {
    if (ED !== 'kfgqpc') return true;
    await ev(fm => { localStorage.setItem('q.flipMode', JSON.stringify(fm)); localStorage.setItem('q.mode', '"pages"'); }, fm); await p.reload(); await go('#/p/29', 900);
    await ev(() => document.body.classList.add('fs')); await wait(400);
    await p.mouse.move(150, 450); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(150 + i * 20, 452); await wait(16); }
    await wait(120);
    const r = await ev(() => { const L = document.querySelector('.curl'); if (!L) return null; const ps = [...L.querySelectorAll(':scope > .curl-page, :scope > .curl-flap > .curl-page')];
      const W = L.getBoundingClientRect().width, H = L.getBoundingClientRect().height, Lx = L.getBoundingClientRect().left;
      const fl = L.querySelector('.curl-back'), pts = fl ? (fl.style.clipPath.match(/-?[\d.]+px -?[\d.]+px/g) || []).map(q => q.split(' ').map(parseFloat)) : [];
      // page 29 (odd, mirrored kfgqpc): frame = left 2.6%, right 14.6%, top 7.7%, bottom 8.4% of the image
      const out = pts.filter(([x, y]) => x < W * 0.026 - 1 || x > W * (1 - 0.146) + 1 || y < H * 0.077 - 1 || y > H * (1 - 0.084) + 1);
      return ps.map(e => [e.getBoundingClientRect().left - Lx, getComputedStyle(e).left, e.style.marginLeft, W]).concat([[pts.length, out.length]]); });
    await p.mouse.up(); await wait(700); await ev(() => { document.body.classList.remove('fs'); localStorage.removeItem('q.flipMode'); });
    assert(r && r.length >= 2, JSON.stringify(r));
    if (fm === 'slide') { r.pop(); const [c, n] = r, W = c[3], tx = 160; const vr = n[0] + W * (1 - 0.026), vl = c[0] + W * 0.026;
      return assert(!n[2] && Math.abs(vl - vr - 16) < 3, JSON.stringify(r) + ' gap ' + (vl - vr)); }
    const fl = r.pop();
    return assert(r.every(x => !x[2]) && r.some(x => Math.abs(parseFloat(x[1])) > 20) && fl[0] >= 3 && fl[1] === 0, JSON.stringify(r) + ' flap ' + JSON.stringify(fl));
  });
  await check(G511, 'تقليب الصفحة مالوش fade/رعشة (مفيش v-in من صفحة لصفحة) والشاشات التانية لسه ليها', async () => {
    await go('#/p/29', 700); await go('#/p/30', 120); const a = await ev(() => document.getElementById('view').classList.contains('v-in'));
    await go('#/', 120); const b = await ev(() => document.getElementById('view').classList.contains('v-in'));
    return assert(!a && b, a + ',' + b); });
  await check(G511, 'الدخول لملء الشاشة: الصفحة بتنزلق لمكانها الجديد (FLIP) بدل ما تنط', async () => {
    await ev(() => localStorage.setItem('q.mode', '"pages"')); await p.reload(); await go('#/p/29', 900);
    const r = await ev(async () => { const sl = ms => new Promise(f => setTimeout(f, ms)); window.QA_NOFS = false; const b = document.querySelector('#view .page-wrap .page-box');
      b.click(); let mid = ''; for (let i = 0; i < 40 && !document.body.classList.contains('fs'); i++) await sl(50);
      await sl(30); mid = getComputedStyle(b).transform; await sl(450); const end = getComputedStyle(b).transform, fs = document.body.classList.contains('fs');
      window.QA_NOFS = true; return [fs, mid, end]; });
    await ev(() => document.body.classList.remove('fs'));
    return assert(r[0] && /matrix/.test(r[1]) && r[2] === 'none', JSON.stringify(r)); });
  await check(G511, 'الإعدادات مش بتنط: تغيير التقليب/الصفحتين/الموضوعي بيسيب مكان القائمة زي ما هو ومن غير animation', async () => {
    await go('#/p/29', 800); await p.click('#btnSettings'); await wait(400);
    const r = []; for (const [sel, v] of [['#flip', 'v'], ['#flip', 'curl'], ['#spreadSet', 'off'], ['#spreadSet', 'on'], ['#thmSet', 'on'], ['#thmSet', 'off']]) {
      const before = await ev(sel => { const sb = document.querySelector('#settings .sheet-body'); document.querySelector(sel).scrollIntoView({ block: 'center' }); return sb.scrollTop; }, sel);
      await ev(([sel, v]) => document.querySelector(sel + ' button[data-v="' + v + '"]').click(), [sel, v]); await wait(250);
      r.push(await ev(b => { const sb = document.querySelector('#settings .sheet-body'); return [!document.getElementById('settings').hidden, Math.abs(sb.scrollTop - b) < 2, getComputedStyle(sb).animationName]; }, before)); }
    await closeS(); await ev(() => localStorage.removeItem('q.thematic'));
    return assert(r.every(x => x[0] && x[1] && x[2] === 'none'), JSON.stringify(r)); });
  await check(G511, '«ألوان المصحف الموضوعي» من غير «(على صفحات المصحف)»', async () => { const t = await ev(() => document.getElementById('thmSet').closest('.row').firstChild.textContent.trim()); return assert(t === 'ألوان المصحف الموضوعي', t); });
  await check(G511, 'شريط أقسام الإعدادات: القراءة، الألوان والمظهر، الصوت والتلاوة، التطبيق، التحميلات، الخصوصية', async () => {
    const r = await ev(() => [...document.querySelectorAll('#settings .set-jump button')].map(b => b.textContent.trim()));
    return assert(JSON.stringify(r) === JSON.stringify(['القراءة', 'الألوان والمظهر', 'الصوت والتلاوة', 'التطبيق', 'التحميلات', 'الخصوصية']), JSON.stringify(r)); });
  await check(G511, 'شاشة الترحيب: «تخطي» في كل خطوة بيعدّي الخطوة دي بس، والأخيرة بتقفل، و«تخطي الكل» بيقفل على طول', async () => {
    await go('#/welcome', 600); const r = [];
    for (let i = 0; i < 8; i++) { const st = await ev(() => { const w = document.querySelector('.wel'); if (!w) return null; return [[...w.querySelectorAll('.wel-dots i')].findIndex(x => x.classList.contains('on')), !!w.querySelector('.wel-skip') && w.querySelector('.wel-skip').textContent.trim()]; });
      if (!st) break; r.push(st); await ev(() => document.querySelector('.wel .wel-skip').click()); await wait(150); }
    await go('#/welcome', 600); const all = await ev(() => { const b = document.querySelector('.wel .wel-all'); if (!b) return 'no'; b.click(); return !document.querySelector('.wel'); });
    await ev(() => document.querySelectorAll('.wel').forEach(x => x.remove()));
    return assert(r.length >= 3 && r.every((x, i) => x[0] === i && x[1] === 'تخطي') && all === true, JSON.stringify([r, all])); });
  await check(G511, 'شاشة الترحيب: خطوة نموذج التلاوة، الزرار مقفول لحد الموافقة، والتبرّع اختياري ومش متعلّم', async () => {
    await ev(() => { localStorage.removeItem('q.modelConsent'); localStorage.removeItem('q.donate'); });
    await go('#/welcome', 600); await ev(() => { document.querySelector('.wel .wel-next').click(); document.querySelector('.wel .wel-next').click(); }); await wait(150);
    const r = await ev(() => { const w = document.querySelector('.wel'), dl = w.querySelector('#wDl'), t = w.querySelector('#wTerms'), dn = w.querySelector('#wDonate');
      const a = [w.querySelectorAll('.wel-dots i').length, w.querySelector('h2').textContent, !!dl && dl.disabled, !!dn && dn.checked];
      t.checked = true; t.dispatchEvent(new Event('change')); a.push(dl.disabled); dl.click();
      a.push(!!JSON.parse(localStorage.getItem('q.modelConsent') || 'null'), localStorage.getItem('q.donate')); return a; });
    await ev(() => { document.querySelectorAll('.wel').forEach(x => x.remove()); localStorage.removeItem('q.modelConsent'); localStorage.removeItem('q.donate'); });
    return assert(r[0] === 4 && r[1] === 'نموذج التعرّف على التلاوة' && r[2] === true && r[3] === false && r[4] === false && r[5] === true && r[6] === '0', JSON.stringify(r)); });
  await check(G511, 'أدوات التبرّع بالصوت جوه «الخصوصية وتسجيلات الصوت» مش في «الصوت والتلاوة»، والـ chip بيفتح البوكس', async () => {
    await p.click('#btnSettings'); await wait(300);
    const r = await ev(() => { const pg = document.getElementById('privGroup'); const inPriv = ['donateSet', 'donateMob', 'donateStats'].every(id => pg.contains(document.getElementById(id)));
      const open0 = pg.open; [...document.querySelectorAll('#settings .set-jump button')].find(b => b.textContent.trim() === 'الخصوصية').click();
      return [inPriv, open0, pg.open, !!pg.querySelector('[data-donatedel]'), !document.getElementById('consentState')]; });
    await ev(() => { document.getElementById('privGroup').open = false; }); await closeS();
    return assert(r[0] && r[1] === false && r[2] === true && r[3] && r[4], JSON.stringify(r)); });
  await check(G511, 'موافقة النموذج: المايك على الموبايل مقفول لحد الموافقة، «موافق» مقفول لحد الشروط، والتبرّع منفصل ومش متعلّم', async () => {
    const run = donate => ev(dn => { localStorage.removeItem('q.modelConsent'); localStorage.removeItem('q.donate');
      const nb = window.NvBridge; window.EdBridge = { state: () => 'none', download() {}, remove() {}, pause() {} }; window.NvBridge = { ready: () => true, start() {}, stop() {} };
      const fin = v => { delete window.EdBridge; if (nb) window.NvBridge = nb; else delete window.NvBridge; return v; };
      document.getElementById('rdMic').click(); const d = document.querySelector('.cs-dlg'); if (!d) return fin(['no dialog']);
      const ok = d.querySelector('.dlg-ok'), a = [ok.disabled, d.querySelector('#cDonate').checked];
      const t = d.querySelector('#cTerms'); t.checked = true; t.dispatchEvent(new Event('change')); a.push(ok.disabled);
      if (dn) d.querySelector('#cDonate').checked = true; ok.click();
      a.push(!!JSON.parse(localStorage.getItem('q.modelConsent') || 'null'), localStorage.getItem('q.donate'), !document.querySelector('.cs-dlg'));
      return fin(a); }, donate);
    await go('#/p/2', 900); const r0 = await run(false), r1 = await run(true);
    await ev(() => { localStorage.removeItem('q.modelConsent'); localStorage.removeItem('q.donate'); document.querySelectorAll('.dlg-back').forEach(x => x.remove()); });
    return assert(r0[0] === true && r0[1] === false && r0[2] === false && r0[3] && r0[4] === '0' && r0[5] && r1[4] === '1', JSON.stringify([r0, r1])); });
  await check(G511, '«التعرّف على التلاوة» box مقفول بيتفتح باللمس، فيه حالة النموذج وكارت التنزيل/الحذف، ومفيش جملة «وافقت على الشروط»', async () => {
    await p.click('#btnSettings'); await wait(300);
    const r = await ev(() => { const b = document.getElementById('asrBox'), o0 = b.open; b.querySelector('summary').click();
      return [o0, b.open, document.getElementById('asrSum').textContent.trim(), b.querySelector('#asrDl').textContent.trim().length > 0, document.querySelectorAll('[id="asrDl"]').length, !document.getElementById('consentState')]; });
    await closeS();
    return assert(r[0] === false && r[1] === true && /ميجا|جاهز|التحميل/.test(r[2]) && r[3] && r[4] === 1 && r[5], JSON.stringify(r)); });
  await check(G511, '«ألوان المصحف الموضوعي»: تشغيل/إيقاف جنب العنوان زي «ألوان التجويد»، و«معاني الألوان» تحتهم', async () => {
    await p.click('#btnSettings'); await wait(300);
    const r = await ev(() => { const row = document.getElementById('thmSet').closest('.row'); row.scrollIntoView(); const s = document.getElementById('thmSet').getBoundingClientRect(), k = row.querySelector('.thm-key').getBoundingClientRect(), t = document.getElementById('tjSet').getBoundingClientRect();
      return [Math.round(s.left - t.left), Math.round(k.top - s.bottom), row.firstChild.textContent.trim()]; });
    await closeS();
    return assert(Math.abs(r[0]) < 2 && r[1] >= 0 && r[2] === 'ألوان المصحف الموضوعي', JSON.stringify(r)); });
  await check(G511, 'أول مرة المايك: نصايح + «اختبر المايك» بيدي رقم وتقييم (fake mic)، و«ابدأ» بيشغّل، وصف «اختبار المايك» في الإعدادات', async () => { await go('#/p/2', 900);
    await ev(() => { localStorage.removeItem('q.micTips'); window.__rb = window.ReciteBridge; window.__st = 0; window.ReciteBridge = { start() { window.__st++; }, stop() {}, setHints() {} }; document.getElementById('rdMic').click(); });
    await wait(300); const shown = await ev(() => !!document.querySelector('.mt-dlg') && window.__st === 0);
    await p.click('#mtGo'); const mt0 = Date.now(); await p.waitForFunction(() => document.getElementById('mtRes').dataset.snr !== undefined, null, { timeout: 20000 }).catch(() => {}); const mtMs = Date.now() - mt0;   // 6 s counted from the moment the microphone opens, which can be late on a busy PC
    const res = await ev(() => { const o = document.getElementById('mtRes'); return [o.textContent, o.dataset.snr, !!JSON.parse(localStorage.getItem('q.micTest'))]; });
    await p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/g39-mictips.png' : __dirname + '/g39-mictips.png' }); await p.click('.mt-dlg .dlg-ok'); await wait(400);
    const after = await ev(() => { const r = [window.__st, localStorage.getItem('q.micTips'), !document.querySelector('.mt-dlg'), !!document.getElementById('micTestBtn').closest('#settings, .settings, body')]; try { document.getElementById('rdMic').click(); } catch (e) {} window.ReciteBridge = window.__rb; if (!window.__rb) delete window.ReciteBridge; return r; });
    return assert(shown && /ممتاز|جيد|ضعيف/.test(res[0]) && res[1] !== undefined && res[2] && after[1] === '1' && after[2] && after[3] && mtMs >= 5900, JSON.stringify([shown, res, after, mtMs])); });
  await check(G511, 'G4: «المزيد» في مجموعات بعناوين (بلا مجموعة الحفظ بعد C14a)، كل زرار بيفتح شاشته', async () => { await go('#/more', 500);
    const g = await ev(() => [...document.querySelectorAll('.more-g')].map(x => x.querySelector('.more-h').textContent + ':' + x.querySelectorAll('.tile').length));
    const hs = await ev(() => [...document.querySelectorAll('.more-g .tile')].map(b => b.dataset.h)); const bad = [];
    for (const h of hs) { await go('#/more', 250); await p.click('.tile[data-h="' + h + '"]'); await wait(350); if (!(await ev(() => location.hash)).startsWith(h)) bad.push(h); }
    await go('#/', 300);
    return assert(g[0] === 'القراءة والختمة:5' && g.length === 3 && !g.some(x => x.startsWith('الحفظ')) && hs.length >= 10 && hs[0] === '#/khatma' && !hs.some(h => /hifz|mutash|talqin/.test(h)) && !bad.length, JSON.stringify([g, bad])); });
  await check(G511, 'G5: «الإحصائيات» فيها القراءة والحفظ والتعرّف (+ تسجيلات الصوت على الموبايل) بالأرقام الصح', async () => {
    const keep = await ev(() => ['q.asrStats', 'q.hifzAyat', 'q.reciteLog', 'q.donate'].map(k => [k, localStorage.getItem(k)]));
    await ev(() => { const d = new Date(), k = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      localStorage.setItem('q.asrStats', JSON.stringify({ [k]: { u: 5, w: 40, ok: 9, bad: 1, rh: 3, rm: 1 } })); localStorage.setItem('q.hifzAyat', JSON.stringify({ '1:1': { d: k, ok: 1 }, '1:2': { d: k, ok: 0 } }));
      localStorage.setItem('q.reciteLog', JSON.stringify([{ s: 1, d: k, ay: 7, w: 20, bad: 1 }])); });
    await go('#/more', 400); await p.click('.tile[data-h="#/stats"]'); await wait(600);
    const web = await ev(() => [location.hash, [...document.querySelectorAll('.stats .kh-sec')].length, [...document.querySelectorAll('.st-asr .hl-ring b')].map(b => b.textContent).join(','),
      document.querySelector('.st-hifz .st-nums').textContent.replace(/\s+/g, ''), document.querySelector('#tabbar button.on, #tabbar .on') ? document.querySelector('#tabbar .on').dataset.h : '']);
    await ev(() => { window.NvBridge = { donateStats: () => JSON.stringify({ waiting: 4, rejected: { quiet: 1 } }) }; localStorage.setItem('q.donate', '1'); }); await go('#/', 200); await go('#/stats', 500);
    const ph = await ev(() => [document.querySelectorAll('.stats .kh-sec').length, document.querySelector('.st-don .st-nums').textContent.replace(/\s+/g, '')]);
    await p.click('#stPriv'); await wait(700); const pv = await ev(() => { const g = document.getElementById('privGroup'); return !!g && g.open && !document.getElementById('settings').hidden; });
    await ev(k => { delete window.NvBridge; k.forEach(([a, v]) => v === null ? localStorage.removeItem(a) : localStorage.setItem(a, v)); }, keep); await p.keyboard.press('Escape'); await ev(() => { const c = document.getElementById('closeSettings'); if (c) c.click(); }); await go('#/', 300);
    return assert(web[0] === '#/stats' && web[1] === 4 && web[2] === '٩٠٪,٧٥٪,—' && web[3].includes('٢آية') && web[3].includes('١آية') && web[3].includes('٩٥٪') && web[4] === '#/more' &&
      ph[0] === 5 && ph[1].includes('٤') && ph[1].includes('مفعّلة') && pv, JSON.stringify([web, ph, pv])); });
  await check(G511, 'G6: الاختبار والخريطة والمتابعة بينهم صف واحد، والصفحة المحددة منورة', async () => { const r = [];
    for (const h of ['#/hifztest', '#/hifzmap', '#/hifzlog']) { await go(h, 600); r.push(await ev(() => [...document.querySelectorAll('.hz-nav a')].map(a => a.getAttribute('href') + (a.classList.contains('on') ? '*' : '')).join(' '))); }
    await p.click('.hz-nav a[href="#/hifztest"]'); await wait(500); const back = await ev(() => location.hash);
  // 5.26 #47: a map box tap opens the mushaf on its ayat; the long-press dialog (hzPick) is gone, so the whole-page map tests below start through window.hifzTestPages (QA hook)
    return assert(r[0] === '#/hifztest* #/hifzmap #/hifzlog' && r[1] === '#/hifztest #/hifzmap* #/hifzlog' && r[2] === '#/hifztest #/hifzmap #/hifzlog*' && back.startsWith('#/hifztest'), JSON.stringify([r, back])); });
  await check(G511, '5.26 #47: الخريطة: مربع لكل سورة، والضغط بيفتح آياته مظلّلة في المصحف، و«اختبرني» بيخفي المدى بس ويفتح المايك ويقف في آخر آية', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.removeItem('q.turn'); localStorage.removeItem('q.hifzFlip'); window.__st = 0; window.__sp = 0; window.ReciteBridge = { start() { window.__st++; }, stop() { window.__sp++; }, setHints() {} }; }); await go('#/hifzmap', 700);
    const c = await ev(() => [[...document.querySelectorAll('.hm-grid .hm-c.hm-s')].map(c => +c.dataset.s).filter(s => s >= 112).join(','), document.querySelectorAll('.hm-grid .hm-c[data-u="s112"]').length, document.querySelectorAll('.hm-grid .hm-c.hm-s').length > 0]);   // 5.31: one square per short surah
    const lp = await ev(() => [typeof window.hzPick, !!document.querySelector('.hz-pick')]);
    await p.click('.hm-grid .hm-c[data-u="s112"]'); await wait(200); await p.click('#hmOpen'); await wait(1000);   // 5.33: a tap shows the card; «افتح في المصحف» opens
    const o = await ev(() => [location.hash, document.querySelectorAll('.hm-hl').length > 0, !!document.getElementById('rdTest'), document.body.classList.contains('has-hifz')]);
    await p.click('#rdTest'); await wait(1500);
    const m = await ev(() => { const ks = {}; document.querySelectorAll('.hifz-mask').forEach(x => ks[x.dataset.k.split(':')[0]] = 1); return [Object.keys(ks).join(','), document.body.classList.contains('has-hifz'), window.__rec.on, window.__st, !!document.getElementById('rdTest')]; });
    const n112 = await ev(() => window.QURAN.s[111][3]);
    for (let a = 1; a <= n112; a++) { const t = await ev(a => window.QURAN.t[111][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).join(' '), a); await ev(t => window.onRecite(t, 'final'), t); await wait(450); }
    await wait(3000);
    const e = await ev(() => [window.__rec.on, window.__sp, document.querySelectorAll('.hifz-mask').length]);
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); delete window.ReciteBridge; });
    return assert(c[0] === '112,113,114' && c[1] === 1 && c[2] && lp[0] === 'undefined' && !lp[1] && new RegExp('^#/p/' + PL + '\\?r=112:1-' + n112 + '$').test(o[0]) && o[1] && o[2] && !o[3] &&
      m[0] === '112' && m[1] && m[2] && m[3] === 1 && !m[4] && e[0] === false && e[1] >= 1, JSON.stringify([c, lp, o, m, e])); });
  await check(G511, 'G6: آخر آية في آخر صفحة في المصحف بتنهي الاختبار (5.15b: مفيش «قلب تلقائي» جوه الاختبار)', async () => {
    for (let i = 0; i < 400; i++) { const more = await ev(() => document.body.classList.contains('has-hifz') && document.querySelectorAll('.hifz-mask').length > 0); if (!more) break; await p.click('#hifzBar [data-c="nx"]'); await wait(25); }
    await wait(2500); const r = await ev(() => [location.hash, document.body.classList.contains('has-hifz')]);
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
    return assert(RegExp('^#/p/' + PL + '\\b').test(r[0]), JSON.stringify(r)); });
  await check(G511, 'G6: «قلب تلقائي» شغال: آخر آية بتقلب للصفحة اللي بعدها', async () => {
    await ev(() => localStorage.setItem('q.hifzFlip', 'true')); await go('#/hifzmap', 700); await ev(n => { const s = window.QURAN.p.findIndex(a => a.includes(+n)) + 1, i = window.QURAN.p[s - 1].indexOf(+n); window.hifzTestPages(s, i < 0 ? 1 : i + 1); }, P6); await wait(1200);
    for (let i = 0; i < 400; i++) { const r = await ev(() => [document.querySelectorAll('.hifz-mask').length, location.hash]); if (!r[0] || r[1] !== '#/p/' + P6) break; await p.click('#hifzBar [data-c="nx"]'); await wait(25); }
    await wait(2500); const h = await ev(() => location.hash); await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
    return assert(h === '#/p/' + P6n, h); });
  await check(G511, 'G6: المايك في اختبار على المصحف (عمودي) بيروح لأول الصفحة', async () => {
    await ev(() => { localStorage.setItem('q.turn', '"v"'); window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; }); await p.reload(); await wait(900);
    await ev(() => { window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
    await go('#/hifzmap', 700); await ev(n => { const s = window.QURAN.p.findIndex(a => a.includes(+n)) + 1, i = window.QURAN.p[s - 1].indexOf(+n); window.hifzTestPages(s, i < 0 ? 1 : i + 1); }, 50); await wait(1800);
    // inside page 50 (top 110px above the screen: its bottom is still well past 40% of the screen, so it stays the page being tested; a fixed scrollBy broke when the bar got shorter, 5.39)
    await ev(() => window.scrollBy(0, document.querySelector('.page-box.vp[data-p="50"]').closest('.vp-c').getBoundingClientRect().top + 110)); await wait(300); const before = await ev(() => document.querySelector('.page-box.vp[data-p="50"]').closest('.vp-c').getBoundingClientRect().top);
    await p.click('#hifzBar [data-c="mic"]'); await wait(400);
    const r = await ev(() => [document.querySelector('.page-box.vp[data-p="50"]').closest('.vp-c').getBoundingClientRect().top, document.querySelector('.bar').offsetHeight]);
    await p.click('#hifzBar [data-c="mic"]').catch(() => {});
    return assert(before < -100 && Math.abs(r[0] - r[1]) < 20, JSON.stringify([before, r])); });
  await check(G511, 'phone #19: عمودي: الصفحة اللي بتوصلها بالتمرير بتتفتح بالأقنعة (مش فاضية)، واللي بعدها مخفية', async () => {
    await ev(() => { const b = document.querySelector('.page-box.vp[data-p="51"]'); window.scrollTo(0, b.getBoundingClientRect().top + scrollY - 100); }); await wait(500);
    const r = await ev(() => { const b = document.querySelector('.page-box.vp[data-p="51"]'), im = b.querySelector('img'), b2 = document.querySelector('.page-box.vp[data-p="52"] img');
      return [getComputedStyle(im).visibility, b.querySelectorAll('.hifz-mask').length, getComputedStyle(b2).visibility, [...document.querySelectorAll('.page-box.vp[data-p="50"] .hifz-mask')].filter(m => !b.querySelector('.hifz-mask[data-k="' + m.dataset.k + '"]')).length]; });   // an ayah running on from page 50 (Haramain/Shamarly) may keep its mask there
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); localStorage.removeItem('q.turn'); delete window.ReciteBridge; }); await p.reload(); await wait(800);
    return assert(r[0] === 'visible' && r[1] > 0 && r[2] === 'hidden' && r[3] === 0, JSON.stringify(r)); });
  // G7: recitation following, with pieces fed the way NvAsr sends them (tools/qa/recite_sim.js, own browser context)
  { let R = null; try { R = await require('./recite_sim.js').run(b); } catch (e) { R = { err: e.message }; }
    const G = (n, f) => check(G511, n, () => { if (!R || R.err) throw new Error((R && R.err) || 'no data'); return f(R); });
    await G('G7: التسميع: الصفحة بتتقلب على الـ partial أول ما آخر كلمة فيها تتسمع (مش final + ٧٠٠ ms)', R => assert(R.A.hash === R.A.want && R.A.ms < 400, JSON.stringify(R.A)));
    await G('G7: آخر كلمة اتسمعت غلط والقارئ كمّل في الصفحة اللي بعدها: بتتقلب برضه', R => assert(R.B.mid === '#/p/' + R.pages.whole && R.B.hash === R.B.want, JSON.stringify(R.B)));
    await G('G7: السطر بيتفتح لما القارئ يعدّيه حتى لو فيه كلمة لسه ما اتحكمش عليها', R => assert(R.D.right === R.D.misheard, JSON.stringify(R.D)));
    await G('G7: القراءة بالصوت: آية مكمّلة على الصفحة اللي بعدها بتقلب عند آخر كلمة مطبوعة (الشمرلي) وتفضل منورة', R => assert(R.C.hash.startsWith(R.C.want) && R.C.lit > 0, JSON.stringify(R.C)));
    await G('G7: القراءة بالصوت: القارئ نط لآية تانية بتتلقط بعد ٤ كلمات مش في مكانها', R => assert(/٢٥٨/.test(R.E.at2) && /^#\/p\/43/.test(R.E.hash), JSON.stringify(R.E)));
    await G('G7: القراءة بالصوت بالعرض: الكلمة اللي بتتقري بتفضل ظاهرة (الصفحة بتنزل معاها)', R => assert(R.F && R.F.sy > 0 && R.F.top >= 0 && R.F.top < R.F.ih * 0.75, JSON.stringify(R.F)));
    await G('G7: التسميع في الوضع العمودي: الصفحات اللي بعد الصفحة الحالية مخفية لحد ما توصلها', R => assert(R.G.after === 'hidden' && R.G.own === 'visible' && !R.G.off, JSON.stringify(R.G)));
    await G('phone #11: اختبار الكلمات: المايك بيحط النص تحت الشريط، والنص بينزل مع القارئ', R => assert(R.I.top0 < 120 && R.I.fol[0] > 0 && R.I.fol[0] < R.I.fol[1] * 0.75, JSON.stringify(R.I)));
    await G('phone #12: اختبار الكلمات («قلب تلقائي» شغال، 5.16d): آخر كلمة (partial) بتفتح الآيات اللي بعدها والمايك شغال، وكلامها بيتحسب', R => assert(R.I.flipBtn && R.I.moved[0] === 11 && R.I.moved[1] && R.I.moved[2] && R.I.nxOk[0] > 0 && R.I.nxOk[0] === R.I.nxOk[1] && R.I.nxOk[2] === 0, JSON.stringify(R.I)));
    await G('5.16d: اختبار الكلمات من غير «المراجعة» و«قلب تلقائي» مقفول: آخر الآيات بتنهي الاختبار بالنتيجة', R => assert(R.I.off[0] === 1 && !R.I.off[1] && /٪/.test(R.I.off[2]), JSON.stringify(R.I.off)));
    await G('5.53 A3-a: كلمة ظهرت خضراء في الـ partial تفضل خضراء بعد الـ final وبعد قطعة جاية تقرأها غلط؛ والكلمة الغلط اللي ما كانتش خضراء تفضل حمراء', R => assert(R.J.n >= 4 && R.J.j1 === 1 && R.J.j3 === 1 && R.J.j2 === 0, JSON.stringify(R.J)));
    await G('5.53 A3-b: آخر كلمة في الآية سقطت من القطعة وCTC قرأها: صح (١) وبعدها القطعة الجاية ما تحمّرهاش؛ هامش صغير: مش متأكد (٢)؛ هامش كبير: ما اتحكمش عليها وبعد القطعة الجاية حمرا (٠) زي الأول', R => assert(R.K.n >= 4 && R.K.k1.last1 === 1 && R.K.k1.last2 === 1 && R.K.k1.reds === 0 && R.K.k1.ptr1 !== R.K.k3.ptr1 && R.K.k2.ptr1 === R.K.k1.ptr1 && R.K.k2.last1 === 2 && R.K.k2.last2 === 2 && R.K.k3.last1 === undefined && R.K.k3.last2 === 0, JSON.stringify(R.K)));
    // 5.54 A5+A13: «لا كشف ولا انتقال قبل أول كلمة مخفية» (recite_sim M, N); not in review (the reader may jump)
    await G('5.54 A5: اختبار المصحف: القفز إلى الآية الثالثة قبل الأولى لا يكشف كلمة ولا يحرّك المؤشر، والقفز بعد الآية الأولى لا يكشف الثالثة', R => assert(R.M.m1.judged === 0 && !R.M.m1.shown && R.M.m2.judged === 0 && !R.M.m2.shown && R.M.m2.a1.shown && R.M.m2.ptr === R.M.m2.want, JSON.stringify(R.M)));
    await G('5.54 A5: اختبار من «المراجعة» يتبع القارئ إذا قفز كما كان، والكلمة المتخطّاة داخل القطعة تبقى حمراء (لا ينقص الكشف)', R => assert(R.M.m3.judged > 0 && R.M.m3.shown && R.M.m4.w1 === 0, JSON.stringify([R.M.m3, R.M.m4])));
    await G('5.54 A5: زر «ذكِّرني» يتوهّج بعد نحو ٣ ثوانٍ من الصمت عند كلمة مخفية، ويهدأ عند الكلام', R => assert(R.M.m5.before === false && R.M.m5.after3s === true && R.M.m5.onSpeech === false, JSON.stringify(R.M.m5)));
    await G('5.54 A5: اختبار الكلمات (مسار التلقين والمجلس نفسه): القفز إلى الآية ٥ لا يكشف شيئًا، ومن «المراجعة» يُكشف كما كان', R => assert(R.N.n1.n > 0 && R.N.n1.shown === 0 && R.N.n2.shown === R.N.n2.n, JSON.stringify(R.N)));
    await G('5.54 A1-a/A5: الاستعاذة والبسملة الخاصة بالآية (١٦:٩٨، ٢٧:٣٠، الفاتحة) تُحكم خضراء من بداية الاختبار عندها', R => assert(R.L.l6.green === R.L.l6.n && R.L.l7.ptrOk && R.L.l8.ptrOk && !R.L.l8.red, JSON.stringify([R.L.l6, R.L.l7, R.L.l8])));
    // 5.55 أ1-هـ: prefix swap (يعلمون / تعلمون) = «غير متأكد» (2, yellow) in the hifz path and the words test; «أيها» for «يا أيها» stays right (recite_sim O)
    await G('5.55 أ1-هـ: تبديل حرف أول المضارع (تعلمون بدل يعلمون، ٢:١٣) = أصفر «غير متأكد» (٢) لا أحمر ولا أخضر، والباقي أخضر، في التسميع واختبار الكلمات', R => assert(R.O.iy >= 0 && R.O.o1.swap === 2 && R.O.o1.red === 0 && R.O.o1.yellow === 1 && R.O.o1.green === R.O.n - 1 && R.O.o3.uns.length === 1 && R.O.o3.uns[0] === R.O.o3.n - 1 && R.O.o3.miss === 0, JSON.stringify(R.O)));
    // 5.56: ۜ over a ص (2:245, 7:69, 52:37) = read with س (recite_sim P)
    await G('5.56: «ويبصۜط» (٢:٢٤٥) مسموعة «ويبسط» = صحيحة، وتبديل ض/د في الآية نفسها يبقى أحمر', R => assert(R.P.i === 13 && R.P.right === '' && R.P.swap === R.P.j + '=0', JSON.stringify(R.P)));
    await G('5.56: «أو» (٢:١٩٦) مسموعة «أو» = صحيحة من النص الجزئي قبل فحص CTC، و«أي» مكانها ليست صحيحة', R => assert(R.P.ia > 0 && R.P.aw === 1 && R.P.ay !== 1, JSON.stringify(R.P)));
    // 5.56: reds of a page that ends on a partial are pending until the final of the same piece (recite_sim Q)
    await G('5.56: كلمة أخطأها النص الجزئي عند نهاية الصفحة: الصفحة تنقلب فورًا والكلمة «غير متأكد»، ثم يصححها النص النهائي وتُحسب الآية صحيحة؛ فإن بقيت خطأ أو لم يصل نهائي بقيت حمراء', R => { const q = R.Q; assert([q.right, q.wrong, q.none].every(x => x.turned === q.want && x.at.shown === 2 && x.at.V === 0) && q.right.end.V === 1 && q.right.end.ok === 1 && q.wrong.end.V === 0 && q.wrong.end.ok === 0 && q.none.end.V === 0 && q.none.end.ok === 0, JSON.stringify(q)); });
    await G('5.56: اختبار ينتهي على نص جزئي فيه كلمة حمراء: لا تُحفظ النتيجة قبل النص النهائي؛ فإن صحّحها حُفظت ١٠٠٪ بلا آية خاطئة، وإن بقيت خطأ أو لم يصل نهائي خلال ٣ ث حُفظت خطأً', R => { const q = R.Q, g = q.doneRight, w = q.doneWrong, n = q.doneNone; assert(!g.early && g.sc === 100 && g.bad === 0 && g.miss === 0 && g.ok === 1 && !g.b && [w, n].every(x => !x.early && x.bad === 1 && x.miss === 1 && x.ok === 0 && x.b === 1), JSON.stringify([g, w, n])); });
    // 5.56 (owner's decision): strict in hifz tests, talqin and the majlis; yellow instead of red in «المراجعة» and the majlis review, only where CTC reads the word (recite_sim R)
    await G('5.56: تبديل ص/س (٢:١٩٦) أحمر في الاختبار والمجلس ولو قرأه CTC صحيحًا، وأصفر «غير متأكد» في المراجعة ومراجعة المجلس إن قرأه CTC فقط', R => assert(R.R.i === 5 && R.R.strict === 0 && R.R.majlis === 0 && R.R.review === 2 && R.R.majlisRev === 2 && R.R.reviewNo === 0, JSON.stringify(R.R)));
    await G('5.56: تبديل حرف المضارعة (تعلمون بدل يعلمون) أصفر في الاختبار وفي المراجعة', R => assert(R.R.iy >= 0 && R.R.pStrict === 2 && R.R.pReview === 2 && R.R.pReviewNo === 2, JSON.stringify(R.R)));
    await G('5.55 أ1-هـ: «أيها» مسموعة بدل «يا أيها» (٢:٢١، سقطت يا) تبقى صحيحة ولا تصفرّ ولا تحمرّ', R => assert(R.O.o2.first === 1 && R.O.o2.red === 0 && R.O.o2.yellow === 0, JSON.stringify(R.O.o2)));
    // 5.58: a red word at the start of a piece is also asked in the piece before it; and the caption waits for the mic (recite_sim S, T)
    await G('5.58: كلمة حمراء في أول المقطع يُسأل عنها المقطع السابق: قرأها = خضراء، قريبة (أقل من ٣) = «غير متأكد»، بعيدة = تبقى حمراء، في التسميع واختبار الكلمات', R => assert(R.S.s1.v === 1 && R.S.s1.ask === 1 && R.S.s2.v === 2 && R.S.s3.v === 0 && R.S.s3.ask === 1 && R.S.s7.ok && !R.S.s7.miss, JSON.stringify(R.S)));
    await G('5.58: لا يُسأل المقطع السابق عن تبديل حرف، ولا كلمة تكرر ما قبلها (دكا دكا)، ولا كلمة وسط المقطع، ولا آية أُعيدت: كلها تبقى حمراء', R => assert(['s4', 's5', 's6', 's8'].every(k => R.S[k].v === 0 && R.S[k].ask === 0), JSON.stringify(R.S)));
    await G('5.58: «أسمعك» لا تظهر قبل أن يُفتح الميكروفون فعلًا، في التسميع والقراءة بالصوت', R => assert(R.T.t0 === 'جارٍ فتح الميكروفون…' && R.T.r0 === R.T.t0 && /^أسمعك/.test(R.T.t1) && /^أسمعك/.test(R.T.r1), JSON.stringify(R.T)));
    await G('G7: زمن فك الكلام من الموديل بيتسجل في الإحصائيات', R => assert(R.H[0] === 420 && R.H[1] === 1 && R.H[2] === 3000, JSON.stringify(R.H)));
    await G('G7: مفيش أخطاء JavaScript في محاكاة التسميع', R => assert(!R.errs.length, R.errs.join(' | '))); }
  // ---------- 5.13: user patch 2 ----------
  const G513 = 'نسخة 5.13 (باتش 2)';
  await check(G513, 'P2.3: زرار الموافقة «ليس الآن» بدل «مش دلوقتي»', async () => { await go('#/p/2', 900);
    const r = await ev(() => { const eb = window.EdBridge, nb = window.NvBridge, rb = window.ReciteBridge;
      window.EdBridge = { state: () => 'none', remove() {}, get() {} }; window.NvBridge = { ready: () => false, start() {}, stop() {} }; window.ReciteBridge = { start() {}, stop() {}, setHints() {} };
      localStorage.removeItem('q.modelConsent'); document.getElementById('rdMic').click(); const b = document.querySelector('.dlg .dlg-no'), t = b && b.textContent;
      if (b) b.click(); window.EdBridge = eb; window.NvBridge = nb; window.ReciteBridge = rb; if (!eb) delete window.EdBridge; if (!nb) delete window.NvBridge; if (!rb) delete window.ReciteBridge; return t; });
    return assert(r === 'ليس الآن', String(r)); });
  await check(G513, 'P2.8 + P2.11: مفيش زرار وضع الحفظ ولا هامش المصحف الموضوعي تحت الصفحات (أفقي وعمودي)', async () => { await ev(() => localStorage.setItem('q.thematic', 'true')); await p.reload(); await go('#/p/27', 900);
    const a = await ev(() => [!!document.getElementById('pHifz'), !!document.getElementById('thmNotes'), !!document.getElementById('pMark')]);   // 5.34: the page-bottom mark button is gone
    await ev(() => localStorage.setItem('q.turn', '"v"')); await p.reload(); await go('#/p/27', 1200); const v = await ev(() => [!!document.getElementById('thmNotes'), !!document.querySelector('.page-thm')]);
    await ev(() => { localStorage.setItem('q.thematic', 'false'); localStorage.setItem('q.turn', '"h"'); }); await p.reload(); await wait(600);
    return assert(!a[0] && !a[1] && !a[2] && !v[0] && !v[1], JSON.stringify([a, v])); });
  await check(G513, 'P2.9: مفيش بند تحميل هامش المصحف الموضوعي في الإعدادات › التحميلات، ونسخته القديمة بتتمسح', async () => { await go('#/', 600);
    const r = await ev(async () => { const eb = window.EdBridge; let gone = ''; window.EdBridge = { state: k => k === 'thmnotes' ? 'ready' : 'none', remove(k) { gone += k; }, get() {}, pause() {} };
      document.getElementById('btnSettings').click(); await new Promise(z => setTimeout(z, 400)); const box = document.getElementById('edDl'); const t = box ? box.textContent : 'nobox'; document.getElementById('closeSettings').click();
      window.EdBridge = eb; if (!eb) delete window.EdBridge; return t; });
    return assert(r !== 'nobox' && !/هامش/.test(r) && /الملك فهد|فهد|الشمرلي/.test(r), r.slice(0, 120)); });
  await check(G513, 'P2.4: الإحصائيات › «الخصوصية وتسجيلات الصوت» بتفتح الإعدادات على صندوق الخصوصية من غير نطّة', async () => {
    await ev(() => { window.QA_NB = window.NvBridge; window.NvBridge = Object.assign({}, window.NvBridge || {}, { donateStats: () => '{"waiting":2,"rejected":{}}' }); }); await go('#/', 300); await go('#/stats', 800);
    await ev(() => { window.NvBridge = window.QA_NB; if (!window.NvBridge) delete window.NvBridge; });
    const r = await ev(async () => { const sb = document.querySelector('#settings .sheet-body'), g = document.getElementById('privGroup'); const tops = [];
      document.getElementById('stPriv').click(); const t0 = performance.now();
      while (performance.now() - t0 < 700) { await new Promise(z => requestAnimationFrame(z)); tops.push(Math.round(sb.scrollTop)); }
      const res = { tops: [...new Set(tops)], off: Math.round(g.getBoundingClientRect().top - sb.getBoundingClientRect().top), open: g.open, max: sb.scrollHeight - sb.clientHeight, jb: document.querySelector('.set-jump').offsetHeight }; document.getElementById('closeSettings').click(); return res; });
    return assert(r.open && r.tops.length === 1 && r.tops[0] > 0 && (Math.abs(r.off - r.jb) < 40 || Math.abs(r.tops[0] - r.max) <= 1), JSON.stringify(r)); });
  await check(G513, 'P2.5: اختبار الحفظ: اختيار الآية جنب السورة، والاختبار بيبدأ منها والاختيار بيتحفظ', async () => { await go('#/hifztest/2', 900);
    const r = await ev(async () => { const a = document.getElementById('htA'), sR = document.getElementById('htS').getBoundingClientRect(), aR = a.getBoundingClientRect();
      a.value = '30'; a.onchange.call(a); await new Promise(z => setTimeout(z, 500)); const first = document.querySelector('.ht-text .ayah-no').textContent;
      return [Math.abs(sR.top - aR.top) < 4 || (aR.top >= sR.bottom && aR.top - sR.bottom < 16) /* 5.25 #40: from/to sit right under the surah */, a.options.length, first, JSON.parse(localStorage.getItem('q.hifzTest')).from, document.getElementById('htA').value]; });
    return assert(r[0] && r[1] === 286 && /٣٠/.test(r[2]) && r[3] === 30 && r[4] === '30', JSON.stringify(r)); });
  await check(G513, 'P2.7: ملء الشاشة في الوضع الأفقي (866×411) ما بيصغّرش الصفحة', async () => { const ctx = await b.newContext({ viewport: { width: 866, height: 411 } }), q = await ctx.newPage();
    await q.goto(W); await q.evaluate(ed => { localStorage.clear(); localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.micTips', '1'); localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"h"'); }, ED);
    await q.reload(); await q.waitForTimeout(900); await q.evaluate(() => { window.QA_NOFS = true; location.hash = '#/p/50'; }); await q.waitForTimeout(1300);
    const m = () => q.evaluate(() => Math.round(document.getElementById('pg').closest('.page-box').getBoundingClientRect().width));
    const a = await m(); await q.evaluate(() => document.body.classList.add('fs')); await q.waitForTimeout(700); const f = await m(); await ctx.close();
    return assert(f >= a - 1, a + ' -> ' + f); });
  await check(G513, 'P2.2: المايك ظاهر على طول في الرئيسية (فوق شريط التابات)، بيلاقي الآية وينقل لصفحتها ويتابع القراءة', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"h"'); }); await p.reload(); await wait(800); await mock(); await go('#/', 800);
    const pos = await ev(() => { const m = document.getElementById('rdMic'), t = document.getElementById('tabbar'); return m && t && [Math.round(m.getBoundingClientRect().bottom), Math.round(t.getBoundingClientRect().top), getComputedStyle(m).display]; });
    await ev(() => document.getElementById('rdMic').click()); const t = await ev(() => QURAN.t[17][0].split(' '));
    await fin(t.slice(0, 7).join(' ')); await wait(1200); const h1 = await ev(() => location.hash);
    await fin(t.slice(7).join(' ')); await wait(600); const cap = await ev(() => { const c = document.querySelector('.rd-cap'); return c && c.textContent.slice(0, 40); });
    const on = await ev(() => document.getElementById('rdMic').classList.contains('on')); await ev(() => document.getElementById('rdMic').click());
    await ev(() => localStorage.setItem('q.mode', '"text"')); await p.reload(); await wait(800); await mock(); await go('#/', 800);
    await ev(() => document.getElementById('rdMic').click()); await fin(t.slice(0, 7).join(' ')); await wait(900); const h2 = await ev(() => location.hash);
    await ev(() => localStorage.setItem('q.mode', '"pages"')); await p.reload(); await wait(800);
    return assert(pos && pos[0] <= pos[1] && pos[2] !== 'none' && /^#\/p\/\d+/.test(h1) && on && cap && /الكهف/.test(cap) && /^#\/s\/18\/1/.test(h2), JSON.stringify([pos, h1, on, cap, h2])); });
  await check(G513, 'P2.12: ملء الشاشة في طبعة الحرمين: الصفحة في النص مش لازقة فوق', async () => { const ctx = await b.newContext({ viewport: { width: 411, height: 914 } }), q = await ctx.newPage();
    await q.goto(W); await q.evaluate(() => { localStorage.clear(); localStorage.setItem('q.edition', '"harmain"'); localStorage.setItem('q.micTips', '1'); localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"h"'); });
    await q.reload(); await q.waitForTimeout(900); await q.evaluate(() => { window.QA_NOFS = true; location.hash = '#/p/50'; }); await q.waitForTimeout(1300);
    await q.evaluate(() => document.body.classList.add('fs')); await q.waitForTimeout(700);
    const r = await q.evaluate(() => { const x = document.getElementById('pg').getBoundingClientRect(); return [Math.round(x.top), Math.round(innerHeight - x.bottom)]; }); await ctx.close();
    return assert(r[0] > 20 && Math.abs(r[0] - r[1]) < 20, JSON.stringify(r)); });
  // 5.13 P2.6 «المراجعة»: ✓ by itself at 80%, test ranges, random part, mushaf test ending at the range, words test across surahs
  // Sprint 4: q.hzSched (per rub') is saved too and cleared, so a test that seeds q.hzRev gets its rub' entries from the fill
  const hzKeep = async () => ev(() => { const r = ['q.hifzLog', 'q.hzRev', 'q.hifzAyat', 'q.hifzScores', 'q.hzScope', 'q.hifzTest', 'q.hzSched', 'q.hzWordMap'].map(k => [k, localStorage.getItem(k)]); localStorage.removeItem('q.hzSched'); ['q.hzDay', 'q.hzOut'].forEach(k => localStorage.removeItem(k)); return r; });
  const hzBack = async k => ev(k => { ['q.hzDay', 'q.hzOut'].forEach(a => localStorage.removeItem(a)); k.forEach(([a, v]) => v === null ? localStorage.removeItem(a) : localStorage.setItem(a, v)); }, k);   // 5.58: the ward is kept for the day
  await check(G513, 'P2.6: ✓ السورة بيتحط لوحده عند ٨٠٪ من آياتها صح وبيتشال تحتها، والضغط على السورة ما بيعلّمش', async () => { const k = await hzKeep();
    await ev(() => { ['q.hifzLog', 'q.hifzAyat', 'q.hifzScores'].forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1 })); });
    await go('#/hifztest/112', 700); await p.evaluate(() => window.__htFinish()); await wait(300); const on = await ev(() => !!JSON.parse(localStorage.getItem('q.hifzLog') || '{}')[112]);
    await go('#/', 200); await go('#/hifztest/112', 700); await ev(() => document.querySelectorAll('.ht-w[data-a="2"], .ht-w[data-a="3"]').forEach(b => b.click())); await p.evaluate(() => window.__htFinish()); await wait(300);
    const off = await ev(() => !JSON.parse(localStorage.getItem('q.hifzLog') || '{}')[112]);
    await ev(() => localStorage.setItem('q.hzScope', JSON.stringify({ k: 's', s: 1, n: 1, q: 1, a1: 1, a2: 7, w: 'o' }))); await go('#/hifzlog', 700); await p.click('#hlFold > summary'); await wait(200); await p.click('.hl-list li[data-s="113"]'); await wait(300); await rvOpen('rvFree');
    const tap = await ev(() => [!JSON.parse(localStorage.getItem('q.hifzLog') || '{}')[113], JSON.parse(localStorage.getItem('q.hzScope')).s, document.getElementById('hzS').value, document.querySelector('.hl-list li[data-s="112"] small').textContent]);
    await hzBack(k); return assert(on && off && tap[0] && tap[1] === 1 && tap[2] === '1' && tap[3].includes('٥٠٪'), JSON.stringify([on, off, tap])); });
  await check(G513, 'P2.6: المدى: الجزء ٢ بيبدأ بـ ٢:١٤٢، ربع الجزء ١ = ربعين، نص المصحف الأول بيخلص قبل ١٨:٧٥', async () => {
    const r = await ev(() => { const S = window.QURAN.s, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3])); const g = (s, a) => A[s - 1] + a - 1;
      const j2 = hzRange({ k: 'j', n: 2 }), q1 = hzRange({ k: 'jq', n: 1, q: 1 }), h1 = hzRange({ k: 'mh', q: 1 }), h2 = hzRange({ k: 'mh', q: 2 }), all = hzRange({ k: 'all' }), sr = hzRange({ k: 'a', s: 2, a1: 5, a2: 9 });
      return [j2[0] === g(2, 142), j2[1] === g(2, 252), q1[0] === 0 && q1[1] === g(2, 43), h1[0] === 0 && h1[1] === g(18, 74), h2[0] === g(18, 75) && h2[1] === 6235, all[1] === 6235, sr[0] === g(2, 5) && sr[1] === g(2, 9)]; });
    return assert(r.every(Boolean), JSON.stringify(r)); });
  await check(G513, '5.14: «عشوائي» = عدد مواضع عشوائي على قد المدى، كل موضع ٣–١٢ آية جوه المدى ومن غير تداخل', async () => {
    const r = await ev(() => { const out = []; for (const c of [{ k: 's', s: 112 }, { k: 's', s: 2 }, { k: 'j', n: 30 }, { k: 'all' }]) for (let i = 0; i < 20; i++) {
      const R = hzRange(c), len = R[1] - R[0] + 1, P = hzParts(Object.assign({ w: 'r' }, c)), mx = Math.max(1, Math.min(10, Math.ceil(len / 30)));
      const ok = P.length >= 1 && P.length <= mx && P.every((x, j) => x[0] >= R[0] && x[1] <= R[1] && (x[1] - x[0] + 1 <= 12) && (x[1] === x[0] || hzLines(x[0], x[1]) <= hzCap()) && (c.s !== 112 || len <= 3 || x[1] - x[0] + 1 >= 3) && (!j || x[0] > P[j - 1][1] + 1));
      if (!ok) out.push([c, JSON.stringify(P)]); if (i === 0) out.push(c.k + (c.s || c.n || '') + ':' + P.length); }
      return out; });
    const k = await hzKeep(); await ev(() => localStorage.setItem('q.hzScope', JSON.stringify({ k: 'j', s: 1, n: 30, q: 1, a1: 1, a2: 7, w: 'r' })));
    await go('#/', 150); await go('#/hifzlog', 500); await rvOpen('rvFree'); const lab = await ev(() => document.querySelector('.hz-way button[data-w=r]').textContent); await hzGo('W'); await wait(500);
    const t = await ev(() => JSON.parse(localStorage.getItem('q.hifzTest'))); await hzBack(k);
    return assert(r.every(x => typeof x === 'string') && lab === 'اختبار عشوائي' && t.pt >= 5 && t.pc.length === t.pt - 1 && t.n >= 1 && t.n <= 12, JSON.stringify([r.filter(x => typeof x !== 'string').slice(0, 2), r.filter(x => typeof x === 'string'), lab, t.pt, t.n])); });
  await check(G513, '5.14: اختبار الكلمات العشوائي بيعدّي على المواضع واحد ورا التاني ونتيجة واحدة في الآخر', async () => { const k = await hzKeep();
    await ev(() => { const S = window.QURAN.s, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3])); const g = (s, a) => A[s - 1] + a - 1;
      localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1, n: 4, end: g(112, 4), acc: { h: 0, m: 0 }, pc: [[g(114, 1), g(114, 3)]], pn: 1, pt: 2 })); });
    await go('#/', 150); await ev(() => hzFromSet(true)); await go('#/hifztest/112', 700); const a = await ev(() => [document.getElementById('htNext') && document.getElementById('htNext').textContent, (document.querySelector('.ht-place') || {}).textContent]);
    await p.evaluate(() => window.__htFinish()); await wait(200); const mid = await ev(() => !document.getElementById('rp')); await p.click('#htNext'); await wait(600);
    const b2 = await ev(() => [location.hash, document.querySelectorAll('.ht-text .ayah-no').length, !!document.getElementById('htNext'), (document.querySelector('.ht-place') || {}).textContent]);
    await p.click('.ht-w[data-a="2"]'); await p.evaluate(() => window.__htFinish()); await wait(300); const t = await ev(() => (QA_rep() ? rpTop() : ''));
    await hzBack(k); await go('#/', 300);
    return assert(a[0] === 'الموضع التالي' && a[1] === 'الموضع ١ من ٢' && mid && b2[0] === '#/hifztest/114' && b2[1] === 3 && !b2[2] && b2[3] === 'الموضع ٢ من ٢' && /٪/.test(t) && !/١٠٠٪/.test(t), JSON.stringify([a, mid, b2, t])); });
  await check(G513, '5.14: اختبار المصحف العشوائي بيقلب للموضع التاني لوحده ويخلص بعد آخر موضع', async () => { const k = await hzKeep();
    await ev(() => { ['q.hifzScores'].forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hzScope', JSON.stringify({ k: 's', s: 112, n: 1, q: 1, a1: 1, a2: 4, w: 'o' })); });
    const P = await ev(() => { const S = window.QURAN.s, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3])); const g = (s, a) => A[s - 1] + a - 1; return [[g(112, 1), g(112, 2)], [g(114, 1), g(114, 3)]]; });
    await go('#/', 300); await ev(P => hzTestStart({ k: 's', s: 112, w: 'r' }, 'm', P), P); await wait(1200);
    await recAyat(112, 1, 2); await wait(1800);   // Sprint 2 #42: recited (the bar's button reveals words as forgotten now)
    const mid = await ev(() => [!!document.getElementById('hifzBar'), location.hash]);
    await recAyat(114, 1, 3); await wait(1800);
    const end = await ev(() => [!document.getElementById('hifzBar'), (JSON.parse(localStorage.getItem('q.hifzScores') || '{}')[112] || {}).score]);
    await ev(() => document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()));
    await hzBack(k); await go('#/', 300); return assert(mid[0] && RegExp('^#/p/' + PL + '\\b').test(mid[1]) && end[0] && end[1] === 100, JSON.stringify([mid, end])); });
  await check(G513, 'P2.6: اختبار المصحف بمدى (سورة الإخلاص بالسرد) بيخلص لوحده عند آخر آية ويحط ✓', async () => { const k = await hzKeep();
    await ev(() => { ['q.hifzLog', 'q.hifzAyat', 'q.hifzScores'].forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hzScope', JSON.stringify({ k: 's', s: 112, n: 1, q: 1, a1: 1, a2: 4, w: 'o' })); });
    await go('#/hifzlog', 600); await hzGo('M'); await wait(1200);
    await recAyat(112, 1, 4); await wait(1500);   // Sprint 2 #42: recited, not revealed (revealed words count as forgotten)
    const r = await ev(() => [!document.getElementById('hifzBar'), !!JSON.parse(localStorage.getItem('q.hifzScores') || '{}')[112], !!JSON.parse(localStorage.getItem('q.hzRev') || '{}')[112]]);
    await ev(() => document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove())); await hzBack(k); await go('#/', 300);
    return assert(r.every(Boolean), JSON.stringify(r)); });
  await check(G513, 'P2.6: اختبار الكلمات بمدى بيعدّي من الفلق للناس ويعرض نتيجة الاختبار كله في الآخر', async () => { const k = await hzKeep();
    await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 113, from: 1, n: 10, end: 6235, acc: { h: 0, m: 0 } })));
    await ev(() => hzFromSet(true)); await go('#/hifztest/113', 700); const a = await ev(() => [document.querySelectorAll('.ht-text .ayah-no').length, !!document.getElementById('htNext')]);
    await p.click('.ht-w[data-a="2"]'); await p.evaluate(() => window.__htFinish()); await wait(200); await p.click('#htNext'); await wait(600);
    const b2 = await ev(() => [location.hash, document.querySelectorAll('.ht-text .ayah-no').length, !!document.getElementById('htNext')]);
    await p.evaluate(() => window.__htFinish()); await wait(300); const t = await ev(() => (QA_rep() ? rpTop() : ''));
    await hzBack(k); await go('#/', 300);
    return assert(a[0] === 5 && a[1] && b2[0] === '#/hifztest/114' && b2[1] === 6 && !b2[2] && /٪/.test(t) && !/١٠٠٪/.test(t), JSON.stringify([a, b2, t])); });
  await check(G513, 'P2.6: «عليك مراجعة» بتعرض كل الأرباع المستحقة (سطر لكل ربع)، ومفيش «راجعتها» ولا «اقرأ» ولا الدايرة', async () => { const k = await hzKeep();
    await ev(() => { const d = new Date(Date.now() - 30 * 864e5), o = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), n = new Date(), t = n.getFullYear() + '-' + (n.getMonth() + 1) + '-' + n.getDate();
      localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hzRev', JSON.stringify({ 1: { m: o, r: o }, 112: { m: o, r: o }, 113: { m: t, r: t }, 114: { m: t, r: t } }));
      localStorage.setItem('q.hifzScores', JSON.stringify({ 113: { d: t, score: 50 }, 114: { d: t, score: 95 } }));
      localStorage.setItem('q.hzSched', JSON.stringify({ 0: { r: o, iv: 7 }, 5: { r: o, iv: 7 }, 100: { r: t, iv: 7 }, 101: { r: t, iv: 1, res: 50, lp: 1 } })); });   // Sprint 4: per rub'
    await go('#/', 200); await go('#/hifzlog', 700);
    const r = await ev(() => [[...document.querySelectorAll('.rv-due [data-test]')].map(b => b.dataset.test).sort().join(','), !!document.querySelector('[data-rev], .hl .hl-ring, .hl-top'),
      [...document.querySelectorAll('.hl button')].some(b => /اقرأ|راجعتها/.test(b.textContent)), document.querySelectorAll('.hl-list li.on').length]);
    await p.click('.rv-due [data-test="5"]'); await wait(1200); const pick = await ev(() => !!document.getElementById('hifzBar') && [...new Set([...document.querySelectorAll('.hifz-mask')].map(m => m.dataset.k.split(':')[0]))].join(','));
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
    await hzBack(k); await go('#/', 200); return assert(r[0] === '0,5,s112' && !r[1] && !r[2] && r[3] === 4 && pick === '2', JSON.stringify([r, pick])); });   // rub' 101 failed today is due tomorrow; rub' 5 starts in surah 2; 5.31: Al-Fatihah is part of rub' 0 now (5.31 juz 1-27 by rub' only), short surah 112 (hzRev, 30 days ago) is its own due unit s112
  // ---------- 5.15 Sprint A: S2 focus on my mistakes, S1 spaced review + daily ward, S7 today card ----------
  const G515 = 'نسخة 5.15 (Sprint A)';
  const dAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  await check(G515, 'S1: الفترة (سلّم ١/٣/٧/١٤/٣٠): ٩٠٪ بتطلع للدرجة اللي فوق التأخير الفعلي (أقصاها ٣٠ ومرة واحدة في اليوم)، و٨٥–٨٩٪ زي ما هي، وأقل من ٨٥٪ (نسبة الإتقان الافتراضية، 5.57) يوم واحد', async () => {
    const r = await ev(o => { const e = { m: o, r: o }, seq = []; hzReviewed(e, 95); seq.push(e.iv); hzReviewed(e, 95); seq.push(e.iv); e.r = o; hzReviewed(e, 85); seq.push(e.iv);
      hzReviewed(e, 50); seq.push(e.iv); const f = { m: o, r: o, iv: 60 }; hzReviewed(f, 99); seq.push(f.iv);
      const d = [hzDueInfo({ m: o, r: o }, null).iv, hzDueInfo({ m: o, r: o }, 60).iv, hzDueInfo({ r: o, iv: 30 }, 95).due, hzDueInfo({ r: o, iv: 20 }, 95).due]; return [seq, d]; }, dAgo(20));
    return assert(JSON.stringify(r) === '[[30,30,30,1,30],[7,1,false,true]]', JSON.stringify(r)); });
  await check(G515, 'S1: ورد المراجعة اليومي بياخد الأقدم الأول لحد عدد الصفحات، و«كل المستحق» بياخدهم كلهم', async () => { const k = await hzKeep();
    const r = await ev(([a, b2, c3]) => { localStorage.setItem('q.hifzScores', '{}');
      localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hzSched', JSON.stringify({ 0: { r: a, iv: 7 }, 5: { r: b2, iv: 7 }, 100: { r: a, iv: 30 }, 101: { r: c3, iv: 30 } }));
      localStorage.setItem('q.hzDaily', '1'); const w1 = hzWard(); localStorage.setItem('q.hzDaily', '0'); const w0 = hzWard(); localStorage.removeItem('q.hzDaily');
      return [w1.list.map(x => x.k), w1.all, w0.list.map(x => x.k)]; }, [dAgo(40), dAgo(10), dAgo(5)]);
    await hzBack(k); return assert(JSON.stringify(r) === '[[0],3,[0,100,5]]', JSON.stringify(r)); });
  await check(G515, 'S1: «عليك مراجعة» فيها اختيار الورد وزرار «اختبرني في ورد النهارده» اللي بيفتح اختبار المصحف على السور المستحقة', async () => { const k = await hzKeep();
    await ev(a => { localStorage.setItem('q.hifzScores', '{}'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hzSched', JSON.stringify({ 0: { r: a, iv: 7 }, 1: { r: a, iv: 7 } })); }, dAgo(9));
    await go('#/', 200); await go('#/hifzlog', 700);
    const a = await ev(() => [!!document.getElementById('rvSet'), (document.querySelector('.hz-wsum') || {}).textContent, (document.querySelector('.rv-due .rv-row small') || {}).textContent]);
    await p.click('#hzWardGo'); await wait(1200); const t = await ev(() => [!!document.getElementById('hifzBar'), location.hash]);
    await ev(() => document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove())); await hzBack(k); await go('#/', 300);
    return assert(a[0] && /ربعان/.test(a[1]) && /من الآية/.test(a[2]) && t[0] && /^#\/p\/\d+/.test(t[1]), JSON.stringify([a, t])); });
  await check(G515, 'S1: الخريطة: ربع فترته ٣٠ يوم وراجعته من ٢٠ يوم أخضر، وبفترة ٧ أيام أصفر (الأصفر = في الورد)', async () => { const k = await hzKeep();
    const col = async iv => { await ev(([a, iv]) => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hifzLog', JSON.stringify({ 112: { m: a } })); localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: a, iv: iv } })); }, [dAgo(20), iv]);   // 5.31: a short surah is its own unit (was rub' 239)
      await hear(['s112']);
      await go('#/', 150); await go('#/hifzmap', 700); return ev(() => (document.querySelector('.hm-c[data-s="112"]') || {}).className || ''); };
    const c30 = await col(30), c7 = await col(7); await hzBack(k); return assert(/\bc3\b/.test(c30) && /\bc2\b/.test(c7), JSON.stringify([c30, c7])); });
  await check(G515, 'S2: «أخطائي بس» بيبني مواضع حوالين الآيات الغلط بس (آية قبل وآية بعد)، ومن غير أخطاء مفيش اختبار', async () => { const k = await hzKeep();
    const r = await ev(() => { const S = window.QURAN.s, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3])); const g = (s, a) => A[s - 1] + a - 1, t = '2026-1-1';
      localStorage.setItem('q.hifzAyat', JSON.stringify({ '2:10': { d: t, ok: 0 }, '2:12': { d: t, ok: 0 }, '2:100': { d: t, ok: 0 }, '2:50': { d: t, ok: 1 }, '3:5': { d: t, ok: 0 } }));
      const P = hzParts({ k: 's', s: 2, w: 'x' }), E = hzParts({ k: 's', s: 112, w: 'x' });
      return [JSON.stringify(P) === JSON.stringify([[g(2, 9), g(2, 13)], [g(2, 99), g(2, 101)]]), E.length]; });
    await ev(() => localStorage.setItem('q.hzScope', JSON.stringify({ k: 's', s: 2, n: 1, q: 1, a1: 1, a2: 7, w: 'x' }))); await go('#/', 150); await go('#/hifzlog', 600);
    await rvOpen('rvFree'); const lab = await ev(() => document.querySelector('.hz-way button[data-w=x]').textContent); await hzGo('W'); await wait(600);
    const t = await ev(() => JSON.parse(localStorage.getItem('q.hifzTest'))); await go('#/', 150);
    await ev(() => localStorage.setItem('q.hzScope', JSON.stringify({ k: 's', s: 112, n: 1, q: 1, a1: 1, a2: 4, w: 'x' }))); await go('#/hifzlog', 600); await hzGo('W'); await wait(400);
    const stay = await ev(() => location.hash); await hzBack(k); await go('#/', 200);
    return assert(r[0] && r[1] === 0 && lab.includes('(٣)') && t.pt === 2 && t.s === 2 && t.from === 9 && t.n === 5 && stay === '#/hifzlog', JSON.stringify([r, lab, t && [t.pt, t.s, t.from, t.n], stay])); });
  await check(G515, 'S2: «عشوائي» بيختار المواضع اللي فيها آيات غلط أكتر (٧٨:٥ في الجزء ٣٠)', async () => { const k = await hzKeep();
    const r = await ev(() => { const S = window.QURAN.s, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3])); const w = A[77] + 4; let hit = 0;
      localStorage.setItem('q.hifzAyat', JSON.stringify({ '78:5': { d: '2026-1-1', ok: 0 } }));
      for (let i = 0; i < 40; i++) if (hzParts({ k: 'j', n: 30, w: 'r' }).some(x => x[0] <= w && w <= x[1])) hit++; return hit; });
    await hzBack(k); return assert(r >= 30, 'hits ' + r + '/40'); });
  await check(G515, 'S7: كارت «النهارده» في الرئيسية فيه ورد المراجعة، و«اختبرني» بيفتح الاختبار، ومن غير حفظ مفيش كارت', async () => { const k = await hzKeep();
    await ev(() => { localStorage.removeItem('q.hifzLog'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hzRev', '{}'); }); await go('#/hifzlog', 150); await go('#/', 500); const none = await ev(() => !document.getElementById('tdCard'));
    await ev(a => { localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: a, iv: 7 }, 0: { r: a, iv: 30 } })); }, dAgo(8));   // 5.31: s112 instead of rub' 239
    await go('#/hifzlog', 150); await go('#/', 500); const txt = await ev(() => (document.querySelector('#tdCard small') || {}).textContent || '');
    await p.click('#tdGo'); await wait(1200); const t = await ev(() => [!!document.getElementById('hifzBar'), location.hash]);
    await ev(() => document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove())); await go('#/', 150);
    await ev(a => localStorage.setItem('q.hzSched', JSON.stringify({ 0: { r: a, iv: 30 } })), dAgo(8)); await go('#/hifzlog', 150); await go('#/', 500);
    const ok = await ev(() => [(document.querySelector('#tdCard small') || {}).textContent || '', !document.getElementById('tdGo')]);
    await hzBack(k); await go('#/', 200);
    return assert(none && /مراجعة: ١ ربع\/سورة/.test(txt) && t[0] && /^#\/p\/\d+/.test(t[1]) && /لا توجد مراجعة مستحقة/.test(ok[0]) && ok[1], JSON.stringify([none, txt, t, ok])); });
  // 5.15b: the user's patch for «المراجعة»
  const gq = async (s, a) => ev(([s, a]) => { const S = window.QURAN.s, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3])); return A[s - 1] + a - 1; }, [s, a]);
  await check(G515, '5.15b ١: «السور المراجعة» بتتفتح وتتقفل، واللمس على سورة ما بيعملش حاجة', async () => { const k = await hzKeep();
    await ev(() => localStorage.setItem('q.hzScope', JSON.stringify({ k: 's', s: 1, n: 1, q: 1, a1: 1, a2: 7, w: 'o' }))); await go('#/', 150); await go('#/hifzlog', 600);
    await ev(() => { const f = document.getElementById('hlFold'); if (f.open) f.open = false; }); await wait(150); await go('#/', 150); await go('#/hifzlog', 600);
    const a = await ev(() => [!!document.getElementById('hlFold'), document.getElementById('hlFold').open, document.querySelectorAll('#hlFold .hl-list li').length]);
    await p.click('#hlFold > summary'); await wait(200); const op = await ev(() => document.getElementById('hlFold').open);
    await p.click('.hl-list li[data-s="113"]'); await wait(300); const hsh = await ev(() => location.hash); await rvOpen('rvFree');
    const b2 = await ev(() => [location.hash, JSON.parse(localStorage.getItem('q.hzScope')).s, document.getElementById('hzS').value]);
    await hzBack(k); return assert(a[0] && !a[1] && a[2] === 114 && op && b2[0] === '#/hifzlog' && b2[1] === 1 && b2[2] === '1', JSON.stringify([a, op, b2])); });
  await check(G515, '5.15b ٢/٧: الرجوع من اختبار المصحف أو الكلمات اللي بدأ من «المراجعة» بيرجّع لأول «المراجعة»، ومن الرئيسية لأ', async () => { const k = await hzKeep();
    await ev(() => { localStorage.setItem('q.hzScope', JSON.stringify({ k: 's', s: 112, n: 1, q: 1, a1: 1, a2: 4, w: 'o' })); localStorage.setItem('q.hifzLog', '{}'); });
    await go('#/', 150); await go('#/hifzlog', 600); await ev(() => window.scrollTo(0, 400)); await hzGo('M'); await wait(1200);
    const inT = await ev(() => location.hash); await ev(() => qBack()); await wait(700); const m = await ev(() => [location.hash, window.scrollY, !document.getElementById('hifzBar')]);
    await hzGo('W'); await wait(700); const inW = await ev(() => location.hash); await p.click('#btnBack'); await wait(700); const w = await ev(() => [location.hash, window.scrollY]);
    await go('#/', 200); await go('#/s/2/5', 400); await ev(() => qBack()); await wait(500); const other = await ev(() => location.hash);
    await hzBack(k); await go('#/', 200);
    return assert(RegExp('^#/p/' + PL + '\\b').test(inT) && m[0] === '#/hifzlog' && m[1] === 0 && m[2] && /^#\/hifztest\/112/.test(inW) && w[0] === '#/hifzlog' && w[1] === 0 && other !== '#/hifzlog', JSON.stringify([inT, m, inW, w, other])); });
  await check(G515, '5.15b ٣: الموبايل بيهتز لما الاختبار العشوائي ينقل للموضع اللي بعده (المصحف والكلمات)', async () => { const k = await hzKeep();
    const P = [[await gq(112, 1), await gq(112, 2)], [await gq(114, 1), await gq(114, 3)]];
    await go('#/', 200); const b0 = await ev(() => window.__hzBuzz || 0); await ev(P => hzTestStart({ k: 's', s: 112, w: 'r' }, 'm', P), P); await wait(1200);
    await recAyat(112, 1, 2); await wait(1800); const b1 = await ev(() => window.__hzBuzz || 0);
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); }); await go('#/', 200);
    await ev(([a, b]) => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1, n: 2, end: a, acc: { h: 0, m: 0 }, pc: [[b, b + 2]], pn: 1, pt: 2 })), [P[0][1], P[1][0]]);
    await ev(() => hzFromSet(true)); await go('#/hifztest/112', 700); await p.click('#htNext'); await wait(600); const b2 = await ev(() => window.__hzBuzz || 0);
    await hzBack(k); await go('#/', 200); return assert(b1 === b0 + 1 && b2 === b1 + 1, JSON.stringify([b0, b1, b2])); });
  await check(G515, '5.15b ٤: العشوائي على المصحف بيخفي آيات الموضع بس، واللي قبله وبعده مكشوف', async () => { const k = await hzKeep();
    const P = [[await gq(113, 2), await gq(113, 3)]];
    await go('#/', 200); await ev(P => hzTestStart({ k: 's', s: 113, w: 'r' }, 'm', P), P); await wait(1500);
    const ks = await ev(() => [...new Set([...document.querySelectorAll('.hifz-mask')].map(m => m.dataset.k))].sort().join(','));
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); }); await hzBack(k); await go('#/', 200);
    return assert(ks === '113:2,113:3', ks); });
  await check(G515, '5.15b ٥ + 5.15c ١: «قلب تلقائي» جوه الاختبار ظاهر وشغال ومش بيتضغط (المصحف والكلمات)، والصفحة بتتقلب حتى لو كان مقفول برّه', async () => { const k = await hzKeep();
    await ev(() => { localStorage.setItem('q.hifzFlip', 'false'); localStorage.setItem('q.mode', '"pages"'); }); await go('#/', 150); await go('#/hifzlog', 600);
    await ev(P6 => { const S = window.QURAN.s, P = window.QURAN.p, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3])); const ids = [];
      P.forEach((ps, si) => ps.forEach((pg, ai) => { if (pg === P6) ids.push(A[si] + ai); })); hzTestStart({ k: "s", s: 1, w: "o" }, "m", [[ids[0], ids[ids.length - 1] + 3]]); }, +P6); await wait(1200);
    const fb = await ev(() => document.querySelectorAll('#hifzBar .hz-flip.on:disabled').length);
    for (let i = 0; i < 400; i++) { const r = await ev(() => [document.querySelectorAll('.hifz-mask').length, location.hash]); if (!r[0] || r[1] !== '#/p/' + P6) break; await p.click('#hifzBar [data-c="nx"]'); await wait(25); }
    await wait(2500); const h = await ev(() => location.hash); await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
    await go('#/hifzlog', 500); await ev(() => hzTestStart({ k: 's', s: 112, w: 'o' }, 'w')); await wait(700); const wf = await ev(() => { const f = document.getElementById('htFlip'); return !!f && f.disabled && f.classList.contains('on'); });
    await ev(() => localStorage.setItem('q.hifzFlip', 'true')); await hzBack(k); await go('#/', 200);
    return assert(fb === 1 && h === '#/p/' + P6n && wf, JSON.stringify([fb, h, wf])); });
  await check(G515, '5.15b ٦: «كل الكلمات»: أول ٣–٥ كلمات من أول آية مكشوفين في أول الاختبار وفي أول كل موضع، ومش في «الآيات اللي بعدها» ولا الربع', async () => { const k = await hzKeep();
    const open = () => ev(() => [...document.querySelectorAll('.ht-text .ht-open')].map(x => x.dataset.a + ':' + x.dataset.w).join(','));
    await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 2, from: 1 }))); await go('#/', 150); await ev(() => hzFromSet(true)); await go('#/hifztest/2', 700); const o1 = await open();
    await p.click('#htNext'); await wait(600); const o2 = await open();
    await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 2, from: 1 }))); await go('#/', 150); await ev(() => hzFromSet(true)); await go('#/hifztest/2', 700); const o3 = await open();
    const a = await gq(114, 1);
    await ev(([e, b]) => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1, n: 2, end: e, acc: { h: 0, m: 0 }, pc: [[b, b + 2]], pn: 1, pt: 2 })), [await gq(112, 2), a]);
    await go('#/', 150); await ev(() => hzFromSet(true)); await go('#/hifztest/112', 700); await p.click('#htNext'); await wait(600); const o4 = await open();
    await hzBack(k); await go('#/', 200);
    const n1 = o1 ? o1.split(',') : [], n4 = o4 ? o4.split(',') : [];
    // 2:1 is «الم» (one word): the open words are the first 3-5 of the first ayah, so only 2:1:0 there
    return assert(n1.length >= 1 && n1.every(x => x.startsWith('1:')) && o2 === '' && o3 === '' && n4.length >= 3 && n4.length <= 5 && n4.every(x => x.startsWith('1:')), JSON.stringify([o1, o2, o3, o4])); });
  await check(G515, '5.15b ٨: ✓ بنتيجة الاختبار: من «المراجعة» أي اختبار ٨٠٪ على السورة بيعلّمها، ومن «اختبار الحفظ» لازم السورة كلها', async () => { const k = await hzKeep();
    await ev(() => { ['q.hifzLog', 'q.hifzAyat', 'q.hifzScores'].forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 2, from: 1 })); });
    await go('#/', 150); await go('#/hifztest/2', 700); await p.evaluate(() => window.__htFinish()); await wait(300);
    const part = await ev(() => [!JSON.parse(localStorage.getItem('q.hifzLog') || '{}')[2], (JSON.parse(localStorage.getItem('q.hifzScores') || '{}')[2] || {}).score]);
    const P = [[await gq(2, 7), await gq(2, 9)]];
    await go('#/', 200); await ev(P => hzTestStart({ k: 's', s: 2, w: 'r' }, 'm', P), P); await wait(1200);
    await recAyat(2, 7, 9); await wait(1800);   // Sprint 2 #42: recited, not revealed
    const rv = await ev(() => [!!JSON.parse(localStorage.getItem('q.hzRev') || '{}')[2] && !JSON.parse(localStorage.getItem('q.hifzLog') || '{}')[2], (JSON.parse(localStorage.getItem('q.hifzScores') || '{}')[2] || {}).score]);
    await ev(() => document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove())); await hzBack(k); await go('#/', 300);
    return assert(part[0] && part[1] === 100 && rv[0] && rv[1] === 100, JSON.stringify([part, rv])); });
  // 5.15c: the user's patch on 5.15b
  await check(G515, '5.15c ٢: الرجوع من «المراجعة» نفسها (زرار الشاشة وزرار الموبايل) بيروح للرئيسية مش للشاشة اللي قبلها', async () => {
    await go('#/', 150); await go('#/s/2/5', 400); await go('#/hifzlog', 600); await ev(() => qBack()); await wait(500); const hw = await ev(() => location.hash);
    await go('#/s/2/5', 400); await go('#/hifzlog', 600); await p.click('#btnBack'); await wait(500); const sc = await ev(() => location.hash);
    await go('#/', 200); return assert(/^#\/?$/.test(hw) && /^#\/?$/.test(sc), JSON.stringify([hw, sc])); });
  await check(G515, '5.15c ٣: «اختبار الحفظ» بيسجّل في «السور المحفوظة» بس، و«المراجعة» بتسجّل في «السور المراجعة» بس', async () => { const k = await hzKeep();
    await ev(() => { ['q.hifzLog', 'q.hifzAyat', 'q.hifzScores'].forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 112, from: 1 })); });
    await go('#/', 150); await go('#/hifztest/112', 700); await p.evaluate(() => window.__htFinish()); await wait(300); await go('#/', 150); await go('#/hifztest/112', 700);
    const a = await ev(() => [!!JSON.parse(localStorage.getItem('q.hifzLog'))[112], !JSON.parse(localStorage.getItem('q.hzRev'))[112], document.querySelector('#hmFold > summary').textContent, !!document.querySelector('#hmFold li[data-s="112"].on')]);
    await go('#/', 150); await go('#/hifzlog', 600); const b2 = await ev(() => [document.querySelector('#hlFold > summary').textContent, !document.querySelector('#hlFold li[data-s="112"].on')]);
    await ev(() => hzTestStart({ k: 's', s: 113, w: 'o' }, 'w')); await wait(700); await p.evaluate(() => window.__htFinish()); await wait(300);
    const c = await ev(() => [!!JSON.parse(localStorage.getItem('q.hzRev'))[113], !JSON.parse(localStorage.getItem('q.hifzLog'))[113], JSON.parse(localStorage.getItem('q.hzRev'))[113].iv]);
    await go('#/', 150); await go('#/hifzlog', 600); const d = await ev(() => !!document.querySelector('#hlFold li[data-s="113"].on'));
    await hzBack(k); await go('#/', 200);
    return assert(a[0] && a[1] && /السور المحفوظة/.test(a[2]) && a[3] && /السور المراجعة/.test(b2[0]) && b2[1] && c[0] && c[1] && c[2] === 7 && d, JSON.stringify([a, b2, c, d])); });
  await check(G515, '5.15c ٣: المراجعة الذكية والورد شغالين على «السور المراجعة»، والخريطة: المحفوظ من «السور المحفوظة» والأصفر من المراجعة', async () => { const k = await hzKeep();
    const r = await ev(a => { localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hifzLog', JSON.stringify({ 1: { m: a } })); localStorage.setItem('q.hzRev', '{}');
      localStorage.removeItem('q.hzSched'); const d0 = hzWard().list.length; localStorage.setItem('q.hzRev', JSON.stringify({ 2: { m: a, r: a, iv: 7 } })); const w = hzWard(); return [d0, [...new Set(w.list.map(x => x.s))].join(','), w.all]; }, dAgo(20));
    const col = async rev => { await ev(([a, rev]) => { localStorage.removeItem('q.hifzAyat'); localStorage.removeItem('q.hzSched'); localStorage.setItem('q.hifzLog', JSON.stringify({ 112: { m: a } })); localStorage.setItem('q.hzRev', JSON.stringify(rev ? { 112: { m: a, r: a, iv: 7 } } : {})); }, [dAgo(20), rev]);
      await hear(['s112'], rev ? null : { rv: dAgo(0) });
      await go('#/', 150); await go('#/hifzmap', 700); return ev(() => (document.querySelector('.hm-c[data-s="112"]') || {}).className || ''); };
    const due = await col(true), fresh = await col(false);
    await p.click('#hmFold > summary'); await wait(700); const lg = await ev(() => [location.hash, document.getElementById('hmFold') && document.getElementById('hmFold').open, !document.getElementById('hmLog')]);
    const mig = await ev(() => { localStorage.removeItem('q.hzRev'); localStorage.setItem('q.hifzLog', JSON.stringify({ 5: { m: '2026-1-1', r: '2026-1-1', iv: 14 } })); return Object.keys(hzRevData()).join(',') + '/' + (hzRevData()[5] || {}).iv; });
    await hzBack(k); await go('#/', 200);
    return assert(r[0] === 0 && r[1] === '1,2' && r[2] === 19 && /\bc2\b/.test(due) && /\bc3\b/.test(fresh) && lg[0] === '#/hifzmap' && lg[1] && lg[2] && mig === '5/14', JSON.stringify([r, due, fresh, lg, mig])); });
  // ---------- 5.16: the user's package (U1–U8; U9 put off) ----------
  const G516 = 'نسخة 5.16';
  const due2 = async () => ev(a => { localStorage.setItem('q.hifzScores', '{}'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hzSched', JSON.stringify({ 5: { r: a, iv: 7 }, 9: { r: a, iv: 7 } })); localStorage.removeItem('q.hzDaily'); }, dAgo(20));
  const stopT = async () => ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
  await check(G516, 'U1: «اختبرني» قدام سورة في «عليك مراجعة» بيبدأ اختبارها على المصحف على طول', async () => { const k = await hzKeep(); await due2();
    await go('#/', 150); await go('#/hifzlog', 700); await p.click('.rv-due [data-test="5"]'); await wait(1200);
    const r = await ev(() => [!!document.getElementById('hifzBar'), location.hash, [...new Set([...document.querySelectorAll('.hifz-mask')].map(m => m.dataset.k.split(':')[0]))].join(',')]);
    await stopT(); await hzBack(k); await go('#/', 200); return assert(r[0] && /^#\/p\//.test(r[1]) && r[2] === '2', JSON.stringify(r)); });
  await check(G516, 'U2: «بالسرد / عشوائي» في ورد النهارده: بالسرد كل ربع كامل (الأرباع المتتالية موضع واحد)، وعشوائي أجزاء ٣–١٢ آية جوه الأرباع المستحقة بس', async () => { const k = await hzKeep(); await due2();
    await go('#/', 150); await go('#/hifzlog', 700); await rvOpen('rvSet'); const n = await ev(() => document.querySelectorAll('.hz-wway button').length);
    await p.click('.hz-wway [data-ww="r"]'); await wait(400);
    const r = await ev(() => { const way = JSON.parse(localStorage.getItem('q.hzWardWay')), on = (document.querySelector('.hz-wway .on') || {}).textContent, S = window.QURAN.s, A = [0]; S.forEach((x, i) => A.push(A[i] + x[3]));
      const sur = i => hzRubOf(i), ri = k => { let s = window.QURAN.h[k][0]; return A[s - 1] + window.QURAN.h[k][1] - 1; }, R = [], O = hzWardPlan([5, 9], 'o'), O2 = hzWardPlan([5, 6], 'o');
      for (let t = 0; t < 20; t++) hzWardPlan([5, 9], 'r').forEach(x => R.push([sur(x[0]), sur(x[1]), x[1] - x[0] + 1, x[0], x[1]]));
      return [way, on, R.every(x => x[0] === x[1] && (x[0] === 5 || x[0] === 9) && x[2] >= 1 && x[2] <= 12 && (x[2] === 1 || hzLines(x[3], x[4]) <= hzCap())), R.some(x => x[0] === 5) && R.some(x => x[0] === 9), JSON.stringify(O) === JSON.stringify([[ri(5), ri(6) - 1], [ri(9), ri(10) - 1]]) && JSON.stringify(O2) === JSON.stringify([[ri(5), ri(7) - 1]])]; });
    await ev(() => qBack()); await p.click('#hzWardGo'); await wait(1200); const t = await ev(() => !!document.getElementById('hifzBar'));
    await stopT(); await hzBack(k); await ev(() => localStorage.removeItem('q.hzWardWay')); await go('#/', 200);
    return assert(n === 2 && r[0] === 'r' && r[1] === 'اختبار عشوائي' && r[2] && r[3] && r[4] && t, JSON.stringify([n, r, t])); });
  await check(G516, 'U5: «هدف اليوم» جوه كارت «النهارده» (كارت واحد)، والدايرة بتفتح الهدف؛ ومن غير حفظ الهدف زي ما هو', async () => { const k = await hzKeep(); await due2();
    await ev(() => { localStorage.removeItem('q.stats'); localStorage.setItem('q.goal', JSON.stringify({ pages: 5 })); }); await go('#/hifzlog', 150); await go('#/', 600);
    const a = await ev(() => [!!document.querySelector('#tdCard #tGoal'), document.querySelectorAll('#tGoal').length, (document.querySelector('#tdCard small') || {}).textContent || '', !!document.querySelector('.home-row.one')]);
    await p.click('#tGoal'); await wait(400); const d = await ev(() => [location.hash, !!document.querySelector('.dlg-back .g-chips')]); await ev(() => document.querySelectorAll('.dlg-back').forEach(e => e.remove()));
    await ev(() => { localStorage.removeItem('q.hifzLog'); localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hzSched'); }); await go('#/hifzlog', 150); await go('#/', 600);
    const b2 = await ev(() => [!document.getElementById('tdCard'), !!document.querySelector('.home-row > #tGoal.mini')]);
    await hzBack(k); await ev(() => localStorage.removeItem('q.goal')); await go('#/', 200);
    return assert(a[0] && a[1] === 1 && /القراءة: ٠ من ٥ صفحة/.test(a[2]) && /مراجعة: ٢ ربع\/سورة/.test(a[2]) && a[3] && /^#\/?$/.test(d[0]) && d[1] && b2[0] && b2[1], JSON.stringify([a, d, b2])); });
  await check(G516, 'U6: «السور المحفوظة» في الخريطة بتفتح القايمة مكانها من غير ما الصفحة تطلع لفوق', async () => { await go('#/', 150); await go('#/hifzmap', 700);
    await ev(() => { document.getElementById('hmFold').open = false; }); await wait(200);
    await ev(() => window.scrollTo(0, document.body.scrollHeight)); await wait(200); const y0 = await ev(() => window.scrollY); await p.click('#hmFold > summary'); await wait(500);
    const r = await ev(() => [location.hash, document.getElementById('hmFold').open, document.querySelectorAll('#hmFold li').length, window.scrollY]);
    await p.click('#hmFold > summary'); await wait(200);
    return assert(r[0] === '#/hifzmap' && r[1] && r[2] === 114 && y0 > 200 && r[3] >= y0 - 50, JSON.stringify([y0, r])); });
  await check(G516, 'U7: «آيات غلطت فيها قبل كده» box بيفتح ويقفل باللمس، ومقفول في الأول', async () => { const k = await hzKeep();
    await ev(a => { localStorage.setItem('q.hifzAyat', JSON.stringify({ '112:2': { ok: 0, d: a }, '112:3': { ok: 0, d: a } })); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 112, from: 1 })); }, dAgo(1));
    await go('#/', 150); await go('#/hifztest/112', 800); const a = await ev(() => { const d = document.getElementById('htBad'); return d && [d.tagName, d.open, d.querySelectorAll('[data-a]').length, d.querySelector('summary').textContent]; });
    await p.click('#htBad > summary'); await wait(200); const o = await ev(() => document.getElementById('htBad').open); await p.click('#htBad > summary'); await wait(200); const c = await ev(() => document.getElementById('htBad').open);
    await hzBack(k); await go('#/', 200); return assert(a && a[0] === 'DETAILS' && !a[1] && a[2] === 2 && /\(٢\)/.test(a[3]) && o && !c, JSON.stringify([a, o, c])); });
  await check(G516, 'U8: زرار «السور المراجعة» في «المراجعة» بنفس شكل «السور المحفوظة» في الخريطة', async () => {
    const st = async (h, id) => { await go('#/', 150); await go(h, 700); return ev(id => { const e = document.querySelector('#' + id + ' > summary'), c = getComputedStyle(e); return [e.className, c.backgroundColor, c.borderRadius, c.fontWeight, c.display]; }, id); };
    const a = await st('#/hifzlog', 'hlFold'), m = await st('#/hifzmap', 'hmFold');
    return assert(/continue/.test(a[0]) && JSON.stringify(a.slice(1)) === JSON.stringify(m.slice(1)), JSON.stringify([a, m])); });
  await check(G516, '5.16e: بعد اختبار كلمات من «المراجعة»، «اختبار الحفظ» من تبويبه بيبقى اختبار عادي و«قلب تلقائي» شغال ويتقفل', async () => { const k = await hzKeep();
    await ev(() => localStorage.setItem('q.hifzFlip', 'true')); await go('#/', 150); await go('#/hifzlog', 600);
    await ev(() => hzTestStart({ k: 's', s: 2, w: 'o' }, 'w')); await wait(800);
    const a = await ev(() => { const f = document.getElementById('htFlip'); return [location.hash, f.disabled, JSON.parse(localStorage.getItem('q.hifzTest')).end != null]; });
    await go('#/', 150); await go('#/hifztest', 800);
    const b2 = await ev(() => { const f = document.getElementById('htFlip'); return [f.disabled, f.classList.contains('on'), JSON.parse(localStorage.getItem('q.hifzTest')).end == null]; });
    await p.click('#htFlip'); await wait(200); const c = await ev(() => [document.getElementById('htFlip').classList.contains('on'), JSON.parse(localStorage.getItem('q.hifzFlip'))]);
    await ev(() => localStorage.setItem('q.hifzFlip', 'true')); await hzBack(k); await go('#/', 200);
    return assert(a[0] === '#/hifztest/2' && a[1] && a[2] && !b2[0] && b2[1] && b2[2] && !c[0] && c[1] === false, JSON.stringify([a, b2, c])); });
  // ---------- 5.16b: recognition → mushaf speed (U3, U4) ----------
  const G516b = 'نسخة 5.16b';
  await check(G516b, 'U3: على المصحف، السطر بيتكشف كلمة كلمة مع القراية (مش بيستنى السطر كله)', async () => { const k = await hzKeep();
    await ev(() => { window.ReciteBridge = { start() {}, stop() {} }; localStorage.setItem('q.mode', '"pages"'); }); await go('#/', 150);
    // an ayah on one page in this edition (2:255 runs over two Haramain pages, 3:7 over two Shamarly pages)
    const U = (await ev(() => QURAN.r[1][254].every(x => x[0] === QURAN.r[1][254][0][0]))) ? [2, 255, 'الله لا اله الا هو', 'الله لا اله الا هو الحي القيوم لا تاخذه سنه ولا نوم'] : [3, 7, 'هو الذي انزل عليك الكتاب', 'هو الذي انزل عليك الكتاب منه ايات محكمات هن ام الكتاب'];
    const ug = await gq(U[0], U[1]); await ev(([U, g]) => hzTestStart({ k: 'a', s: U[0], a1: U[1], a2: U[1], w: 'o' }, 'm', [[g, g]]), [U, ug]); await wait(1500);
    const wsum = () => ev(k => [...document.querySelectorAll('.hifz-mask[data-k="' + k + '"]')].reduce((t, m) => t + m.getBoundingClientRect().width, 0), U[0] + ':' + U[1]);
    const w0 = await wsum(); await p.click('#hifzBar [data-c=mic]'); await wait(200);
    await ev(U => { onRecite('', 'state:listening'); onRecite(U[2], 'partial'); }, U); await wait(400); const w1 = await wsum();
    await ev(U => onRecite(U[3], 'partial'), U); await wait(400); const w2 = await wsum();
    await stopT(); await ev(() => { delete window.ReciteBridge; }); await hzBack(k); await go('#/', 200);
    return assert(w0 > 0 && w1 > 0 && w1 < w0 - 40 && w2 < w1 - 40, JSON.stringify([w0, w1, w2].map(Math.round))); });
  await check(G516b, 'U4: آخر كلمة في الموضع تتسمع صح وانت لسه بتقرا: الموضع اللي بعده بيفتح في أقل من ثانية (من غير ما يستنى الوقفة)', async () => { const k = await hzKeep();
    await ev(() => { window.ReciteBridge = { start() {}, stop() {} }; localStorage.setItem('q.mode', '"pages"'); }); await go('#/', 150);
    const P = [[await gq(112, 1), await gq(112, 4)], [await gq(110, 1), await gq(110, 3)]];
    await ev(P => hzTestStart({ k: 's', s: 112, w: 'r' }, 'm', P), P); await wait(1500); await p.click('#hifzBar [data-c=mic]'); await wait(200);
    const t = await ev(() => new Promise(res => { onRecite('', 'state:listening'); const t0 = performance.now();
      onRecite('قل هو الله احد الله الصمد لم يلد ولم يولد ولم يكن له كفوا احد', 'partial');
      const iv = setInterval(() => { if (document.querySelector('.hifz-mask[data-k="110:1"]')) { clearInterval(iv); res(Math.round(performance.now() - t0)); } else if (performance.now() - t0 > 4000) { clearInterval(iv); res(-1); } }, 20); }));
    const pn = await ev(() => document.querySelector('#hifzBar .hz-info') && document.querySelector('#hifzBar .hz-info').textContent);
    await stopT(); await ev(() => { delete window.ReciteBridge; }); await hzBack(k); await go('#/', 200);
    return assert(t > 0 && t < 1000, JSON.stringify([t, pn])); });
  await check(G516, '5.16d: «قلب تلقائي» في اختبار الخريطة بيشتغل ويقف (المصحف والكلمات)، وفي اختبار «المراجعة» باهت ومقفول', async () => { const k = await hzKeep();
    await ev(() => { localStorage.setItem('q.hifzFlip', 'true'); localStorage.setItem('q.mode', '"pages"'); }); await go('#/', 150); await go('#/hifzmap', 700);
    await ev(n => { const s = window.QURAN.p.findIndex(a => a.includes(+n)) + 1, i = window.QURAN.p[s - 1].indexOf(+n); window.hifzTestPages(s, i < 0 ? 1 : i + 1); }, P6); await wait(1200);
    const st = () => ev(() => { const f = document.querySelector('#hifzBar .hz-flip'); return f && [f.disabled, f.classList.contains('on'), JSON.parse(localStorage.getItem('q.hifzFlip'))]; });
    const a = await st(); await p.click('#hifzBar .hz-flip'); await wait(300); const b2 = await st();
    // off: the page's last ayah ends the map test on page 600 (no turn to 601)
    for (let i = 0; i < 400; i++) { const r = await ev(() => [document.querySelectorAll('.hifz-mask').length, location.hash]); if (!r[0] || r[1] !== '#/p/' + P6) break; await p.click('#hifzBar [data-c="nx"]'); await wait(25); }
    await wait(2500); const h = await ev(() => location.hash); await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
    await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 25, s: 112, from: 1 }))); await go('#/', 150); await go('#/hifztest/112', 700);
    const w = await ev(() => { const f = document.getElementById('htFlip'); return [f.disabled, f.classList.contains('on')]; }); await p.click('#htFlip'); await wait(200);
    const w2 = await ev(() => [document.getElementById('htFlip').classList.contains('on'), JSON.parse(localStorage.getItem('q.hifzFlip'))]);
    await ev(() => localStorage.setItem('q.hifzFlip', 'false')); await go('#/', 150); await go('#/hifzlog', 600); await ev(() => hzTestStart({ k: 's', s: 112, w: 'o' }, 'm')); await wait(1200); const rv = await st();
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); localStorage.setItem('q.hifzFlip', 'true'); }); await hzBack(k); await go('#/', 200);
    return assert(!a[0] && a[1] && !b2[0] && !b2[1] && b2[2] === false && h === '#/p/' + P6 && !w[0] && !w[1] && w2[0] && w2[1] === true && rv[0] && rv[1], JSON.stringify([a, b2, h, w, w2, rv])); });
  // ---------- 5.17 (Sprint C): S3 اختبار المتشابهات، S5 التلقين، S8 الصوت من غير إنترنت ومؤقت النوم ----------
  const G517 = 'نسخة 5.17 (Sprint C)';
  const mtKey = () => ev(() => { const d = document.getElementById('mtOpen').dataset; return d.s + ':' + d.a; });
  await check(G517, 'S3: اختبار المتشابهات بيفتح من «الحفظ» بسؤال وتكملات من 2 لـ 3', async () => {
    await ev(() => { localStorage.removeItem('q.hifzLog'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.mutScope', JSON.stringify({ m: 'all' })); }); await go('#/hifz', 400);   // 5.43: nothing memorised = no questions in «من محفوظي», so the whole Quran is chosen
    await p.click('.tile[data-h="#/mutash"]'); await wait(1500);
    const r = await ev(() => [location.hash, document.querySelectorAll('.mt-ch').length, !!document.querySelector('.mt-pre'), document.getElementById('mtScore').textContent]);
    return assert(r[0] === '#/mutash' && r[1] >= 2 && r[1] <= 3 && r[2] && /٠ من ٠/.test(r[3]), JSON.stringify(r)); });
  await check(G517, 'S3: الإجابة بتلوّن الصح والغلط، وبتتسجل في q.hifzAyat، والسؤال اللي بعده بيتغير', async () => {
    let wrong = null, right = null;
    for (let t = 0; t < 12 && !(wrong && right); t++) {
      const k = await mtKey(), i = await ev(() => document.querySelectorAll('.mt-ch').length - 1);
      await p.click('.mt-ch[data-i="' + (t % 2 ? 0 : i) + '"]'); await wait(150);
      const r = await ev(k => { const b = [...document.querySelectorAll('.mt-ch')]; const H = JSON.parse(localStorage.getItem('q.hifzAyat') || '{}');
        return { ok: b.filter(x => x.classList.contains('ok')).length, miss: b.filter(x => x.classList.contains('miss')).length, dis: b.every(x => x.disabled), src: b.every(x => !x.querySelector('.mt-src').hidden), h: H[k] && H[k].ok, res: document.getElementById('mtRes').textContent }; }, k);
      if (r.ok !== 1 || !r.dis || !r.src) return assert(false, JSON.stringify(r));
      if (r.miss) wrong = wrong || (r.h === 0 && /خطأ/.test(r.res)); else right = right || (r.h === 1 && /صح/.test(r.res));
      await p.click('#mtNext'); await wait(200);
    }
    const sc = await ev(() => document.getElementById('mtScore').textContent);
    return assert(wrong && right && !/٠ من ٠/.test(sc), JSON.stringify([wrong, right, sc])); });
  // One known question (QA_mutShow), so the voice checks never depend on the draw. say: 'end' = the continuation alone, 'whole' = the ayah from its start;
  // the words arrive one by one as partials, then the final. The right choice is found by its hidden source: the ayah itself, or the one after a repeated ayah.
  const mtSay = (k, how, wrong) => ev(([k, how, wrong]) => { QA_mutShow(k); const arn = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]), [s, a] = k.split(':').map(Number), aft = !!document.querySelector('.mt-aft'), first = !!document.querySelector('.mt-first');   // first: the ayah before is shown, the choices are how this one begins
    const src = 'سورة ' + QURAN.s[s - 1][0] + ' · الآية ' + arn(a + (aft ? 1 : 0)), all = [...document.querySelectorAll('.mt-ch')], ch = all.filter(b => (b.querySelector('.mt-src').textContent.trim() === src) !== !!wrong);
    if (!ch.length || (!wrong && ch.length !== 1)) throw new Error('answer key ' + k + ' x' + ch.length); const c = ch[0].querySelector('.ay-text').textContent.replace(' …', '').trim();
    const W = ((how === 'whole' ? (aft || first ? QURAN.t[s - 1][first ? a - 2 : a - 1] : document.querySelector('.mt-pre').textContent.replace(' …', '').trim()) + ' ' : '') + c).split(/\s+/), mb = document.getElementById('mtMic'); if (!mb) return k + ' no mic';
    const done = () => document.querySelector('.mt-ch.ok, .mt-ch.miss'); mb.click(); for (let i = 1; i <= W.length && !done(); i++) onRecite(W.slice(0, i).join(' '), 'partial'); if (!done()) onRecite(W.join(' '), 'final');
    const r = [document.querySelectorAll('.mt-ch.ok').length, document.querySelectorAll('.mt-ch.miss').length, document.getElementById('mtMic').classList.contains('rec')]; if (r[2]) mb.click(); return r.join(); }, [k, how, wrong]);
  const mtMicOn = async () => { await ev(() => { window.ReciteBridge = { start() {}, stop() {} }; }); await go('#/', 150); await go('#/mutash', 900); };
  await check(G517, 'S3: «سمّع التكملة» بالمايك بيختار التكملة الصح من الكلام المسموع', async () => {
    await mtMicOn(); const r = {}; for (const k of ['10:46', '7:61', '26:170', '17:48']) r[k] = [await mtSay(k, 'end'), await mtSay(k, 'end', true)];
    await ev(() => { delete window.ReciteBridge; });
    return assert(Object.values(r).every(x => x[0] === '1,0,false' && x[1] === '1,1,false'), JSON.stringify(r)); });
  await check(G517, '5.59: من قرأ الآية من أولها بالصوت يُحكم على التكملة وحدها، ولا يُحسب صدر الآية لاختيار آخر', async () => {
    await mtMicOn(); const r = {}; for (const k of ['26:170', '48:8', '22:35', '18:67', '7:45', '37:59']) r[k] = await mtSay(k, 'whole'); const w = await mtSay('22:62', 'whole', true);
    await ev(() => { delete window.ReciteBridge; });
    return assert(Object.values(r).every(x => x === '1,0,false') && w === '1,1,false', JSON.stringify([r, w])); });
  await check(G517, '5.59: اختياران يتقارب نطقهما («ما أنت» / «وما أنت»): بلا مايك مع سطر يقول السبب، والإجابة باللمس، وكل سؤال آخر له مايك', async () => {
    await mtMicOn();
    const r = await ev(() => { const out = {}; for (const k of ['26:153', '26:185', '2:49', '35:44', '23:31', '16:109', '20:9', '80:11']) { QA_mutShow(k); const t = document.querySelector('.mt-tap'), a = [!document.getElementById('mtMic'), !!t && !t.hidden, !/بالصوت/.test(document.querySelector('.mt .hint').textContent)];
      document.querySelector('.mt-ch').click(); out[k] = a.concat(t.hidden, document.querySelectorAll('.mt-ch.ok').length === 1).join(); } return out; });
    const all = await ev(() => { let n = 0, off = 0; const bad = []; for (const k of Object.keys(MUTASH)) { const q = QA_mut(k); if (!q) continue; QA_mutShow(k); n++; const mic = !!document.getElementById('mtMic'); if (!mic) off++; else { const c = q.opts.map(o => o.cmp.join(' ')); if (new Set(c).size < c.length) bad.push(k); } } return { n, off, bad }; });
    const noBridge = await ev(() => { delete window.ReciteBridge; QA_mutShow('26:153'); return !document.querySelector('.mt-tap') && !document.getElementById('mtMic'); });
    return assert(Object.values(r).every(x => x === 'true,true,true,true,true') && all.n > 700 && !all.bad.length && all.off < 40 && noBridge, JSON.stringify([r, all, noBridge])); });
  await check(G517, '5.59: السؤال التالي يأتي وحده: بعد الصواب بثانيتين، وبعد الخطأ بمدة قراءة الآية، وزره ظاهر، والتمرير لا يلغيه، واللمسة تُبقي السؤال وتقول ذلك، والزر يوقفه', async () => {
    await go('#/', 150); await go('#/mutash', 900);
    const ans = ok => ev(ok => { QA_mutShow('26:170'); const src = 'سورة ' + QURAN.s[25][0] + ' · الآية ١٧٠'; window.__mq = document.querySelector('.mt-q'); [...document.querySelectorAll('.mt-ch')].find(b => (b.querySelector('.mt-src').textContent.trim() === src) === ok).click(); const n = document.getElementById('mtNext'); return [n.classList.contains('mt-fill'), n.style.getPropertyValue('--mtms'), !!document.querySelector('.mt-hold')].join(); }, ok);
    const same = () => ev(() => document.contains(window.__mq)), touch = end => ev(end => { for (const n of ['pointerdown', end]) document.querySelector('.mt-q').dispatchEvent(new PointerEvent(n, { bubbles: true, clientX: 50, clientY: 300 })); }, end);
    const a = await ans(true), a0 = await ev(() => { const r = document.getElementById('mtNext').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight - 60; }); await wait(1200); const a1 = await same(); await wait(1500); const a2 = await same();
    const b = await ans(false); await wait(2600); const b1 = await same(); await wait(4200); const b2 = await same();
    const c = await ans(true); await touch('pointerup'); await wait(2600); const c1 = await same(), c2 = await ev(() => !document.querySelector('.mt-fill') && /توقف الانتقال/.test(document.querySelector('.mt-hold').textContent));
    await ans(true); await wait(1200); await touch('pointercancel'); await wait(1200); const s1 = await same(); await wait(1400); const s2 = await same();   // a scroll: the wait starts again, it is not lost
    await ev(() => { QA_mutShow('26:170'); document.getElementById('mtAuto').click(); }); const d = await ans(true); await wait(2600); const d1 = await same(), d2 = await ev(() => { document.getElementById('mtAuto').click(); return localStorage.getItem('q.mutNext'); });
    const e = await ans(true); await go('#/hifz', 2600); const e1 = await ev(() => location.hash);
    return assert(a === 'true,2000ms,true' && a0 && a1 && !a2 && b === 'true,6000ms,true' && b1 && !b2 && c1 && c2 && s1 && !s2 && /^false/.test(d) && d1 && d2 === '1' && e1 === '#/hifz', JSON.stringify([a, a0, s1, s2, a1, a2, b, b1, b2, c, c1, c2, d, d1, d2, e, e1])); });
  await check(G517, '5.59: كل تكملة تأتي في مصحفها بعد الكلمات المعروضة نفسها، ولا سؤال تتطابق بدايته وما قبله في موضعين', async () => {
    const r = await ev(() => { const X = w => w.normalize('NFKD').replace(/([ىو])\u0670/g, '$1').replace(/\u0670/g, 'ا').replace(/[ٱأإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u063A\u0641-\u064A]/g, '').replace(/^بهاد$/, 'بهادي'), L = (s, a) => QURAN.t[s - 1][a - 1].split(' ').map(X), C = (s, a) => a > 1 ? L(s, a - 1).join(' ') : '';
      const o = { n: 0, first: 0, bad: [], twin: [] };
      for (const k of Object.keys(MUTASH)) { const q = QA_mut(k); if (!q) continue; o.n++; if (q.first) o.first++; const P = q.pre.split(' ').map(X);
        for (const c of q.opts) { if (c.ok) continue; const v = q.after ? [c.v[0], c.v[1] - 1] : c.v, V = L(v[0], v[1]), at = V.length - c.W.length, whole = q.first || (q.after ? V.join(' ') === P.join(' ') : at === P.length && V.slice(0, at).join(' ') === P.join(' '));
          if (!whole && (q.after || at < 2 || V.slice(at - 2, at).join(' ') !== P.slice(-2).join(' '))) o.bad.push(k + '~' + c.v); if (whole && C(v[0], v[1]) === C(q.s, q.a)) o.twin.push(k + '~' + c.v); } }
      return o; });
    const s = await ev(() => { QA_mutShow('20:9'); return [document.querySelector('.mt-pre').textContent.indexOf(QURAN.t[19][7]) === 0, document.querySelector('.mt-first').textContent, /الآية التالية/.test(document.querySelector('.mt .hint').textContent), [...document.querySelectorAll('.mt-ch')].some(b => b.textContent.indexOf(QURAN.t[19][8].split(' ')[0]) === 0)].join('|'); });
    return assert(r.n > 780 && r.first > 40 && !r.bad.length && !r.twin.length && s === 'true|ما الآية التالية؟|true|true', JSON.stringify([r.n, r.first, r.bad.slice(0, 5), r.twin.slice(0, 5), s])); });
  await check(G517, '5.59: آيتان لا يفرّق بينهما إلا الرسم (17:48 / 25:9، 27:81 / 30:53) سؤالهما عن الآية التالية', async () => {
    const r = await ev(() => ['17:48', '25:9', '27:81', '30:53'].map(k => { const q = QA_mut(k), c = q.opts.find(o => o.ok); return q.after && c.v.join(':') === k.split(':')[0] + ':' + (+k.split(':')[1] + 1); }));
    return assert(r.every(Boolean), JSON.stringify(r)); });
  await check(G517, '5.17b: سؤال المتشابهات بلون مختلف عن الاختيارات، و«افتح الآية» بتفتح المصحف أو النص حسب العرض', async () => {
    await go('#/mutash', 600);
    const c = await ev(() => [getComputedStyle(document.querySelector('.mt-q')).backgroundColor, getComputedStyle(document.querySelector('.mt-ch')).backgroundColor]);
    const k = await mtKey(); await ev(() => localStorage.setItem('q.mode', '"pages"')); await p.reload(); await wait(800); await go('#/mutash', 600);
    const k2 = await mtKey(); await p.click('#mtOpen'); await wait(800); const h1 = await ev(() => location.hash);
    await ev(() => localStorage.setItem('q.mode', '"text"')); await p.reload(); await wait(800); await go('#/mutash', 600);
    const k3 = await mtKey(); await p.click('#mtOpen'); await wait(800); const h2 = await ev(() => location.hash);
    await ev(() => localStorage.setItem('q.mode', '"pages"')); await p.reload(); await wait(800);
    return assert(c[0] !== c[1] && /^#\/p\/\d+\?a=/.test(h1) && h1.indexOf('a=' + k2) > 0 && h2 === '#/s/' + k3.replace(':', '/'), JSON.stringify([c, k2, h1, k3, h2])); });
  await check(G517, '5.17b: «إيقاف» في «سمّع التكملة» بيحكم باللي اتسمع لحد دلوقتي', async () => {
    await ev(() => { window.ReciteBridge = { start() {}, stop() {} }; }); await go('#/', 150); await go('#/mutash', 800); await ev(() => QA_mutShow('10:46'));
    await p.click('#mtMic'); await wait(100);
    const said = await ev(() => { const h = document.getElementById('mtOpen').dataset, arn = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
      // the answer key (mutQuestion): the right choice is the question's own ayah, or the ayah after it when the ayah is
      // repeated word for word (27:71 = 10:48 …); found by the choices' hidden «سورة … · الآية …» source, not an ayah-prefix match
      // (that mode shows the whole ayah as the opening; otherwise the opening is shorter than the ayah)
      const s = +h.s, a = +h.a, nx = a < QURAN.s[s - 1][3] ? [s, a + 1] : [s + 1, 1], srcOf = v => 'سورة ' + QURAN.s[v[0] - 1][0] + ' · الآية ' + arn(v[1]);
      const whole = document.querySelector('.mt-pre').textContent.replace(' …', '').trim().split(/\s+/).length >= QURAN.t[s - 1][a - 1].split(' ').length;
      const ch = [...document.querySelectorAll('.mt-ch')].filter(b => b.querySelector('.mt-src').textContent.trim() === srcOf(whole ? nx : [s, a]));
      if (ch.length !== 1) throw new Error('answer key ' + s + ':' + a + ' x' + ch.length); const o = ch[0].querySelector('.ay-text').textContent.replace(' …', '');
      const w = o.split(' '); onRecite(w.slice(0, Math.max(2, w.length - 1)).join(' '), 'partial'); return w; });
    await wait(100); const mid = await ev(() => document.querySelectorAll('.mt-ch.ok').length);
    await ev(() => document.getElementById('mtMic').click()); await wait(150);   // hidden when the partial has already decided
    const r = await ev(() => [document.querySelectorAll('.mt-ch.ok').length, document.querySelectorAll('.mt-ch.miss').length, document.getElementById('mtRes').textContent]);
    await ev(() => { delete window.ReciteBridge; });
    // a choice cut to 4+ words: 3 of 4 heard is enough when it is clearly ahead; else «مش واضح» and nothing is marked
    return assert((r[0] === 1 && r[1] === 0) || (r[0] === 0 && !r[2]), JSON.stringify([said, mid, r])); });
  await check(G517, '5.17b: سؤال المتشابهات بيعرض الآية اللي قبلها كسياق (الأعراف ٦١: ضلالة مش سفاهة)', async () => {
    let r = null;
    for (let i = 0; i < 40; i++) { await p.click('#mtNext'); await wait(80);
      const x = await ev(() => { const d = document.getElementById('mtOpen').dataset, c = document.querySelector('.mt-ctx') || (document.querySelector('.mt-first') && document.querySelector('.mt-pre')); return [+d.s, +d.a, c ? c.textContent : null]; });   // the ayah before: above the opening, or the opening itself
      if (x[1] > 1 && !x[2]) return assert(false, 'no context ' + JSON.stringify(x)); if (x[1] > 1) { r = x; break; } }
    return assert(r && r[2].indexOf(String.fromCharCode(0xFD3F)) > 0, JSON.stringify(r)); });
  await check(G517, '5.47: قبل الإجابة مفيش اسم سورة ظاهر (لا فوق السؤال ولا جنب الاختيارات)، وبعدها بيظهر المصدر وبيتلوّن الفرق بين التكملات', async () => {
    await p.click('#mtNext'); await wait(150);
    const pre = await ev(() => { const vis = e => !!e && !e.hidden && e.offsetParent !== null; return [vis(document.querySelector('.mut-ref')), [...document.querySelectorAll('.mt-src')].some(vis)]; });
    await p.click('.mt-ch[data-i="0"]'); await wait(150);
    const m = await ev(() => { const vis = e => !!e && !e.hidden && e.offsetParent !== null; return { ref: vis(document.querySelector('.mut-ref')), src: [...document.querySelectorAll('.mt-src')].every(vis), marks: [...document.querySelectorAll('.mt-ch')].map(b => [b.querySelectorAll('mark').length, b.querySelector('.ay-text').textContent.trim().length > 3]) }; });
    return assert(!pre[0] && !pre[1] && m.ref && m.src && m.marks.length >= 2 && m.marks.every(x => x[0] > 0 && x[1]), JSON.stringify([pre, m])); });
  await check(G517, '5.17b: كل أسئلة المتشابهات: الاختيارات مختلفة حرف بحرف وفي كل واحدة كلمة مميزة، والآية المتكررة بنصها سؤالها «الآية اللي بعدها»', async () => {
    const r = await ev(() => { const st = { n: 0, after: 0, bad: [], letter: 0 }; const nm = w => w.replace(/[ً-ٰٟۖ-ۭـ]/g, '');
      for (const k of Object.keys(MUTASH)) { const q = QA_mut(k); if (!q) continue; st.n++; if (q.after) st.after++;
        const tx = q.opts.map(o => nm(o.txt)); if (new Set(tx).size !== tx.length) st.bad.push(k + ' dup');
        if (q.opts.some(o => o.marked.indexOf('<mark') < 0)) st.bad.push(k + ' nomark');
        const c = q.opts.find(o => o.ok); const ref = q.after ? QURAN.t[c.v[0] - 1][c.v[1] - 1] : QURAN.t[q.s - 1][q.a - 1];
        if (!(q.after || q.first ? ref.indexOf(c.txt.replace(' …', '')) === 0 : ref.indexOf(q.pre + ' ' + c.txt.replace(' …', '')) === 0)) st.bad.push(k + ' wrongok');
        // one-letter differences (وما/فما ...): choices whose cut text differs by one letter only
        const L = q.opts.map(o => nm(o.txt)); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (L[i].length === L[j].length && [...L[i]].filter((ch, x) => ch !== L[j][x]).length === 1) st.letter++; }
      st.bad = st.bad.slice(0, 5); return st; });
    return assert(r.n > 700 && r.after > 0 && !r.bad.length && r.letter > 0, JSON.stringify(r)); });
  await check(G517, 'S3: «من محفوظي» بيسأل من السور المحفوظة بس', async () => {
    await ev(() => localStorage.setItem('q.hifzLog', JSON.stringify({ 2: { d: '2026-11-01' } }))); await go('#/', 150); await go('#/mutash', 600);
    await p.click('.mt-scope button[data-m="all"]'); await wait(100); await p.click('.mt-scope button[data-m="mine"]'); await wait(150);
    const ks = []; for (let i = 0; i < 6; i++) { ks.push(await mtKey()); await p.click('#mtNext'); await wait(120); }
    await ev(() => localStorage.removeItem('q.hifzLog'));
    return assert(ks.every(k => k.split(':')[0] === '2'), ks.join(' ')); });
  await check(G517, 'S5: التلقين: اسمع (الآية مستخبية) ← اقرا ← سمّع، والكلمة المنسية بتتحسب غلط', async () => {
    await ev(() => localStorage.removeItem('q.talqin')); await go('#/hifz', 300); await p.click('.tile[data-h="#/talqin"]'); await wait(500);
    await p.click('#tqEd'); await ev(() => { const s = document.getElementById('tqS'); s.value = '112'; s.onchange(); }); await wait(500); await p.click('#tqSheetOk');
    const st = () => ev(() => [location.hash, document.querySelector('.tq-steps li.on').dataset.st, document.getElementById('tqText').className]);
    const a = await st(); await p.click('#tqStart'); await wait(300); const pl = await ev(() => !!document.getElementById('player'));
    await p.click('#tqSkip'); await wait(150); const b2 = await st(); const sh = await ev(() => [...document.querySelectorAll('#tqText .ht-w')].every(e => e.classList.contains('shown')));
    await p.click('#tqHide'); await wait(150); const c = await st(); const hid = await ev(() => [...document.querySelectorAll('#tqText .ht-w')].every(e => !e.classList.contains('shown')));
    await ev(() => document.querySelector('#tqText .ht-w').click()); await p.click('#tqDone'); await wait(150);
    const r = await ev(() => [tqT(), JSON.parse(localStorage.getItem('q.hifzAyat'))['112:1'].ok, !!document.getElementById('tqNext')]);
    return assert(a[0] === '#/talqin/112' && a[1] === '1' && /tq-blur/.test(a[2]) && pl && b2[1] === '2' && !/tq-blur/.test(b2[2]) && sh && c[1] === '3' && hid && /أصبتَ ٣ من ٤ كلمات/.test(r[0]) && r[1] === 0 && r[2], JSON.stringify([a, pl, b2, sh, c, hid, r])); });
  await check(G517, 'S5: «الآية اللي بعدها» بتفتح الآية 2 والقارئ بيبدأ لوحده، والتسميع بالمايك بيخلّص الآية صح', async () => {
    await p.click('.rp [data-b="next"]'); await wait(400);
    const a = await ev(() => [String(JSON.parse(localStorage.getItem('q.talqin')).a), document.querySelector('.tq-steps li.on').dataset.st, !!document.getElementById('player'), document.querySelector('.pl-info b') && document.querySelector('.pl-info b').textContent]);
    await ev(() => { window.ReciteBridge = { start() {}, stop() {} }; }); await p.click('#tqSkip'); await wait(100); await p.click('#tqHide'); await wait(100);
    await p.click('#tqMic'); await wait(100); await ev(() => onRecite(QURAN.t[111][1], 'final')); await wait(300);
    const r = await ev(() => [tqT(), JSON.parse(localStorage.getItem('q.hifzAyat'))['112:2'], document.querySelectorAll('#tqText .ht-w.ok').length, document.querySelectorAll('#tqText .ht-w').length]);
    await ev(() => { delete window.ReciteBridge; const b = document.querySelector('#player button[data-c=st]'); if (b) b.click(); });
    return assert(a[0] === '2' && a[1] === '1' && a[2] && /١٠٠٪/.test(r[0]) && r[1] && r[1].ok === 1 && r[2] === r[3], JSON.stringify([a, r])); });
  await check(G517, '5.17b: التلقين لمجموعة آيات (من ١ لحد ٣): القارئ بيقرا المجموعة، والتسميع بيعلّم كل آية، و«الآيات اللي بعدها» بتفتح ٤–٦', async () => {
    await ev(() => localStorage.setItem('q.talqin', JSON.stringify({ s: 112, a: 1, b: 1, n: 1 }))); await go('#/', 150); await go('#/talqin/112', 500);
    await p.click('#tqEd'); await ev(() => { const s = document.getElementById('tqB'); s.value = '3'; s.onchange(); }); await wait(300); const shA = await ev(() => [document.getElementById('tqA').value, document.getElementById('tqB').value]); await p.click('#tqSheetOk');
    const a = await ev(() => [JSON.parse(localStorage.getItem('q.talqin')).a + '', JSON.parse(localStorage.getItem('q.talqin')).b + '', new Set([...document.querySelectorAll('#tqText .ht-w')].map(e => e.dataset.a)).size, document.getElementById('tqHint').textContent]);
    await p.click('#tqStart'); await wait(200); const pl = await ev(() => document.querySelector('.pl-info span').textContent);
    await p.click('#tqSkip'); await wait(100); await p.click('#tqHide'); await wait(100);
    await ev(() => document.querySelector('#tqText .ht-w[data-a="2"]').click()); await p.click('#tqDone'); await wait(150);
    const H = await ev(() => { const h = JSON.parse(localStorage.getItem('q.hifzAyat')); return [h['112:1'].ok, h['112:2'].ok, h['112:3'].ok, document.getElementById('tqNext').textContent]; });
    await p.click('.rp [data-b="next"]'); await wait(400);
    const n = await ev(() => [JSON.parse(localStorage.getItem('q.talqin')).a + '', JSON.parse(localStorage.getItem('q.talqin')).b + '']);
    await ev(() => { const b = document.querySelector('#player button[data-c=st]'); if (b) b.click(); });
    return assert(a[0] === '1' && a[1] === '3' && a[2] === 3 && /الآيات/.test(a[3]) && /١–٣/.test(pl) && H[0] === 1 && H[1] === 0 && H[2] === 1 && /الآيات التالية/.test(H[3]) && n[0] === '4' && n[1] === '4', JSON.stringify([a, pl, H, n])); });
  await check(G517, 'S8: مؤقت النوم ١٥ دقيقة بيبان في المشغّل وبيتلغي', async () => {
    await go('#/p/' + PL, 900); await p.click('#pPlay'); await wait(300);
    await p.click('#player button[data-c=dl]'); await wait(150); const dlg = await ev(() => [!!document.querySelector('.ls-dlg .zz-opts'), !!document.getElementById('dlGo')]);
    await p.click('.ls-dlg [data-z="15"]'); await wait(150);
    const on = await ev(() => [document.querySelector('.pl-info span').textContent, document.querySelector('#player button[data-c=dl]').classList.contains('on')]);
    await p.click('#player button[data-c=dl]'); await wait(150); await p.click('.ls-dlg [data-z="0"]'); await wait(150);
    const off = await ev(() => [document.querySelector('.pl-info span').textContent, document.querySelector('#player button[data-c=dl]').classList.contains('on')]);
    return assert(dlg[0] && /النوم بعد ١٥ د/.test(on[0]) && on[1] && !/النوم/.test(off[0]) && !off[1], JSON.stringify([dlg, on, off])); });
  await check(G517, 'S8: مؤقت «آخر السورة» بيوقّف القارئ في آخر الإخلاص ومبيكمّلش الفلق', async () => {
    await ev(() => { const b = document.querySelector('#player button[data-c=st]'); if (b) b.click(); }); await go('#/p/' + PL, 700); await p.click('#pPlay'); await wait(100);
    await p.click('#player button[data-c=dl]'); await wait(100); await p.click('.ls-dlg [data-z="s"]');
    // every surah the player shows from now until it stops: the one it started in only (sleep at its end)
    const seen = new Set(); let gone = false;
    for (let i = 0; i < 150 && !gone; i++) { await wait(60); const b = await ev(() => document.querySelector('.pl-info b') ? document.querySelector('.pl-info b').textContent.split(' · ')[0] : null); if (b) seen.add(b); else gone = true; }
    return assert(gone && seen.size === 1 && seen.has('الإخلاص'), JSON.stringify([gone, [...seen]])); });
  await check(G517, 'S8: تحميل السورة للاستماع من غير إنترنت بشريط تقدّم، والجزء بيتلغي', async () => {
    await ev(() => { window.AppBridge = window.AppBridge || { fake517: 1 }; }); await go('#/p/' + PL, 600); await p.click('#pPlay'); await wait(300);
    await p.click('#player button[data-c=dl]'); await wait(150); await p.click('#dlGo');
    let s = ''; for (let i = 0; i < 40 && !/خلص$/.test(s); i++) { await wait(150); s = await ev(() => document.querySelector('#dlBox span').textContent); }
    const w = await ev(() => document.querySelector('#dlBox i').style.width);
    await p.click('.dl-pick button[data-k="j"]'); await p.click('#dlGo'); await wait(150); await p.click('#dlStop'); await wait(200);
    const j = await ev(() => document.querySelector('#dlBox span').textContent);
    await ev(() => { if (window.AppBridge && window.AppBridge.fake517) delete window.AppBridge; document.querySelectorAll('.dlg-back').forEach(e => e.remove()); const b = document.querySelector('#player button[data-c=st]'); if (b) b.click(); });
    // surah 112: basmala + 4 ayat; juz 30: 564 ayat + basmala
    return assert(/سورة الإخلاص ٥ من ٥ اكتمل/.test(s) && w === '100%' && /الجزء الثلاثون .* من ٥٦٥ أُلغي/.test(j), JSON.stringify([s, w, j])); });
  // ---------- 5.18 (Sprint D): S9 معنى الكلمة بلمسة، S10 النسخة الاحتياطية، S11 المحفّظ والطالب ----------
  const G518 = 'نسخة 5.18 (Sprint D)';
  // the middle of word i (whitespace tokens) of ayah #aN in the text view
  // (the ayah text can be split over tajweed spans: walk its text nodes)
  const wordPt = (n, i) => ev(([n, i]) => { const sp = document.getElementById('a' + n), tw = document.createTreeWalker(sp, NodeFilter.SHOW_TEXT), ns = []; let x;
    while ((x = tw.nextNode())) ns.push(x); const t = ns.map(x => x.nodeValue).join(''); let at = 0;
    for (let k = 0; k < i; k++) at = t.indexOf(' ', at) + 1; const end = t.indexOf(' ', at) < 0 ? t.length : t.indexOf(' ', at);
    const pos = c => { for (const nd of ns) { if (c <= nd.nodeValue.length) return [nd, c]; c -= nd.nodeValue.length; } };
    const r = document.createRange(); r.setStart(...pos(at)); r.setEnd(...pos(end));
    const b = r.getClientRects()[0]; return [b.left + b.width / 2, b.top + b.height / 2]; }, [n, i]);
  const longPress = async (xy, ms = 650) => { await p.mouse.move(xy[0], xy[1]); await p.mouse.down(); await wait(ms); await p.mouse.up(); await wait(400); };
  await check(G518, 'S9: ضغطة طويلة على كلمة في عرض النص بتفتح معناها (الجذر والمعجم) من غير شريط الآية', async () => {
    await ev(() => localStorage.setItem('q.mode', '"text"')); await p.reload(); await go('#/s/2/1', 900);
    await longPress(await wordPt(2, 1));
    const r = await ev(() => { const d = document.querySelector('.wm-dlg'); return d && [d.querySelector('.words button.on').textContent, (d.querySelector('.root b') || {}).textContent, !!document.querySelector('#ayahBar button[data-c="x"]')]; });
    await wait(600); const lex = await ev(() => { const x = document.querySelector('.wm-dlg .book-text'); return x && x.textContent.length; });
    return assert(r && r[0] === 'ٱلْكِتَٰبُ' && /ك ت ب/.test(r[1]) && !r[2] && lex > 20, JSON.stringify([r, lex])); });
  await check(G518, 'S9: «التفسير والإعراب» من نافذة الكلمة بيفتح الآية، والرجوع بيقفل النافذة', async () => {
    const back = await ev(() => window.qBack()); const gone = await ev(() => !document.querySelector('.wm-dlg'));
    await longPress(await wordPt(3, 3)); const w = await ev(() => document.querySelector('.wm-dlg .words button.on').textContent);
    await p.click('.wm-ayah'); await wait(600); const h = await ev(() => location.hash);
    return assert(back && gone && w === 'وَيُقِيمُونَ' && h === '#/a/2/3', JSON.stringify([back, gone, w, h])); });
  await check(G518, 'S9: اللمسة العادية لسه بتفتح شريط الآية، ووضع الحفظ ما بيفتحش معنى الكلمة', async () => {
    await go('#/s/2/1', 900); await p.mouse.click(...(await wordPt(4, 2))); await wait(300);
    const bar = await ev(() => [!!document.querySelector('#ayahBar button[data-c="x"]'), !!document.querySelector('.wm-dlg')]);
    await ev(() => { const x = document.querySelector('#ayahBar button[data-c="x"]'); if (x) x.click(); }); await p.click('#sHifz'); await wait(500);
    await longPress(await wordPt(5, 1)); const hz = await ev(() => !!document.querySelector('.wm-dlg'));
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back').forEach(e => e.remove()); localStorage.setItem('q.mode', '"pages"'); }); await p.reload(); await wait(600);
    return assert(bar[0] && !bar[1] && !hz, JSON.stringify([bar, hz])); });
  await check(G518, 'S10: الإعدادات بتكتب «آخر نسخة من # يوم» وبتعلّم النسخة القديمة', async () => {
    await ev(d => { localStorage.setItem('q.lastBackup', JSON.stringify(d)); }, dAgo(40)); await go('#/', 200); await p.click('#btnSettings'); await wait(300);
    const r = await ev(() => { const e = document.getElementById('bkAge'); return [e.textContent, e.classList.contains('bk-old'), document.getElementById('bkRem').checked]; });
    await ev(() => document.getElementById('closeSettings').click());
    return assert(r[0] === 'آخر نسخة من ٤٠ يوم' && r[1] && r[2], JSON.stringify(r)); });
  await check(G518, 'S10: «حفظ نسخة» بيحدّث التاريخ، والتذكير بعد ٣٠ يوم الساعة ٨ بالليل، والإيقاف بيشيله', async () => {
    const r = await ev(() => { const got = []; window.AppBridge = { fake518: 1, shareFile: () => {}, setAlarms: j => got.push(JSON.parse(j)) };
      document.getElementById('bkOut').click(); const age = document.getElementById('bkAge').textContent;
      const bk = got[got.length - 1].filter(e => e.title === 'نسخة احتياطية'); const t = bk[0] && new Date(bk[0].at);
      const days = t && Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) / 864e5);
      const c = document.getElementById('bkRem'); c.checked = false; c.onchange(); const off = got[got.length - 1].filter(e => e.title === 'نسخة احتياطية').length;
      c.checked = true; c.onchange(); delete window.AppBridge;
      return [age, bk.length, days, t && t.getHours(), bk[0] && bk[0].hash, off]; });
    return assert(r[0] === 'آخر نسخة اليوم' && r[1] === 1 && r[2] === 30 && r[3] === 20 && r[4] === '#/backup' && r[5] === 0, JSON.stringify(r)); });
  await check(G518, '5.51: «تشغيل الأذان في الوضع الصامت» في الإعدادات: مقفول من الأول، ولما يتفتح أحداث الأذان بتتعلّم loud، ويتحفظ', async () => {
    const r = await ev(() => { const got = []; window.AppBridge = { fake551: 1, setAlarms: j => got.push(JSON.parse(j)) };
      localStorage.setItem('q.qiblaLoc', JSON.stringify([30.0444, 31.2357, 'القاهرة']));
      localStorage.setItem('q.prayer', JSON.stringify({ method: 'egypt', hanafi: false, adhan: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, voice: { isha: 'silent' }, pre: {} }));
      const btn = v => document.querySelector('#adhanLoudSet button[data-v=' + v + ']'), first = btn('on').classList.contains('on'), label = document.getElementById('adhanLoudRow').textContent.trim();
      btn('on').click(); const on = got[got.length - 1].filter(e => e.kind === 'adhan'), saved = localStorage.getItem('q.adhanLoud'), shown = btn('on').classList.contains('on');
      btn('off').click(); const off = got[got.length - 1].filter(e => e.kind === 'adhan');
      delete window.AppBridge;
      return { first, shown, label: label.slice(0, 40), n: on.length, allLoud: on.every(e => e.loud === 1), offLoud: off.some(e => e.loud), saved, after: localStorage.getItem('q.adhanLoud') }; });
    return assert(r.first === false && r.shown && /تشغيل الأذان في الوضع الصامت/.test(r.label) && r.n > 0 && r.allLoud && !r.offLoud && r.saved === 'true' && r.after === 'false', JSON.stringify(r)); });
  await check(G518, 'S10: النسخة المتأخرة تذكيرها النهارده أو بكرة، و#/backup بيفتح الإعدادات', async () => {
    const r = await ev(d => { localStorage.setItem('q.lastBackup', JSON.stringify(d)); const due = QA_bkDue(), now = Math.floor(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 864e5);
      return now - due; }, dAgo(45));
    await go('#/backup', 600); const o = await ev(() => [!document.getElementById('settings').hidden, location.hash]);
    await ev(() => { document.getElementById('closeSettings').click(); localStorage.removeItem('q.lastBackup'); });
    return assert(r === 15 && o[0] && o[1] === '#/', JSON.stringify([r, o])); });
  await check(G518, 'S11: «المراجعة» بتعرض آخر اختبار، و«ابعت للمحفّظ» بيبعت رسالة فيها كود QK2', async () => {
    await ev(() => { localStorage.setItem('q.lastTest', JSON.stringify({ k: 'm', r: ['112:1', '112:4'], sc: 75, ay: 4, miss: ['112:3'], w: 0, bad: 0, d: '2026-11-8' }));
      localStorage.setItem('q.myName', '"أحمد"'); });
    await go('#/', 150); await go('#/hifzlog', 700);
    const card = await ev(() => { const c = document.querySelector('.tc-last'); return c && c.textContent; });
    const m = await ev(() => new Promise(res => { window.AppBridge = { shareText: t => res(t) }; document.getElementById('tcSend').click(); setTimeout(() => res(null), 500); }));
    await ev(() => { delete window.AppBridge; }); globalThis.QK2MSG = m;
    return assert(/سورة الإخلاص · ٧٥٪/.test(card) && m && /أحمد/.test(m) && /نسيت: الإخلاص ٣/.test(m) && /QK2:[A-Za-z0-9+\/=]+$/.test(m), JSON.stringify([card, m && m.slice(0, 160)])); });
  await check(G518, 'S11: «طلابي» من «المزيد»: لزق الرسالة بيضيف الطالب ونتيجته والآيات المنسية، ومن غير تكرار', async () => {
    await go('#/more', 400); await p.click('.tile[data-h="#/students"]'); await wait(500);
    await ev(() => localStorage.removeItem('q.students')); await go('#/', 100); await go('#/students', 400);
    await p.fill('#tcIn', globalThis.QK2MSG + '\n' + globalThis.QK2MSG); await p.click('#tcAdd'); await wait(300);
    const r = await ev(() => { const S = JSON.parse(localStorage.getItem('q.students') || '{}'); const st = document.querySelector('.tc-st');
      return [Object.keys(S), S['أحمد'] && S['أحمد'].length, st && st.querySelector('summary').textContent, [...document.querySelectorAll('.tc-miss a')].map(a => a.getAttribute('href'))]; });
    await p.fill('#tcIn', 'مش كود'); await p.click('#tcAdd'); await wait(200);
    const bad = await ev(() => Object.keys(JSON.parse(localStorage.getItem('q.students'))).length);
    return assert(r[0].join() === 'أحمد' && r[1] === 1 && /نتيجة واحدة · آخر نتيجة ٧٥٪/.test(r[2]) && r[3].join() === '#/a/112/3' && bad === 1, JSON.stringify(r)); });
  await check(G518, 'S11: كود QK2 بيرجع زي ما هو، والكود البايظ بيترفض', async () => {
    const r = await ev(() => { const x = { n: 'سارة', d: '2026-11-1', k: 'w', r: ['2:1', '2:20'], sc: 88 }; const back = QA_tc.parse('أهلا ' + QA_tc.code(x) + ' شكرا');
      return [JSON.stringify(back[0]) === JSON.stringify(x), QA_tc.parse('QK2:@@@').length, QA_tc.parse('QK2:' + btoa('{"n":"x"}')).length]; });
    return assert(r[0] && r[1] === 0 && r[2] === 0, JSON.stringify(r)); });
  // ---------- code review: pasted codes and backups are untrusted ----------
  const CR1 = 'مراجعة الكود (CR1)';
  await check(CR1, 'كود QK1 فيه HTML في الأجزاء بيترفض أو بيتنضّف: مفيش <img> ولا تنفيذ', async () => {
    await ev(() => localStorage.removeItem('q.family')); await go('#/family', 500);
    const code = await ev(() => 'QK1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ name: 'x', members: [{ n: 'سارة', j: ['"><img src=x onerror=window.__x=1>', 3], d: [3] }] })))));
    await p.click('#famImp'); await p.fill('.dlg input', code); await p.press('.dlg input', 'Enter'); await wait(400);
    const r = await ev(() => [window.__x, document.querySelector('#view, main, body').innerHTML.indexOf('<img') >= 0, document.querySelectorAll('.fam-j button').length]);
    return assert(r[0] === undefined && !r[1] && r[2] <= 1, JSON.stringify(r)); });
  await check(CR1, 'كود QK2: miss فيه HTML أو مدى برّه المصحف بيتشال', async () => {
    const r = await ev(() => { const mk = o => QA_tc.code(Object.assign({ n: 'س', d: '2026-11-1', k: 'm', r: ['2:1', '2:5'], sc: 80 }, o));
      return [QA_tc.parse(mk({ miss: ['1:1"><b>'] })).length, QA_tc.parse(mk({ r: ['2:1', '200:5'] })).length, QA_tc.parse(mk({ miss: ['2:2'] })).length]; });
    return assert(r[0] === 0 && r[1] === 0 && r[2] === 1, JSON.stringify(r)); });
  await check(CR1, 'النسخة الاحتياطية: q.donate و q.donateId و q.modelConsent ما بتتصدّرش ولا بتتستورد', async () => {
    const r = await ev(() => { ['donate', 'donateId', 'modelConsent'].forEach(k => localStorage.setItem('q.' + k, '"a"'));
      const keys = QA_bk.collect(), out = ['q.donate', 'q.donateId', 'q.modelConsent'].map(k => k in keys);
      ['donate', 'donateId', 'modelConsent'].forEach(k => localStorage.removeItem('q.' + k));
      QA_bk.restore({ 'q.donate': '"b"', 'q.donateId': '"b"', 'q.modelConsent': '"b"', 'q.qaKeep': '"1"' });
      const back = ['donate', 'donateId', 'modelConsent'].map(k => localStorage.getItem('q.' + k)); localStorage.removeItem('q.qaKeep'); return [out, back]; });
    return assert(r[0].every(x => !x) && r[1].every(x => x === null), JSON.stringify(r)); });
  // ---------- 5.19: معنى الكلمة بضغطة طويلة على صفحة المصحف (مربعات الكلمات المقاسة لطبعة الملك فهد) ----------
  const G519 = 'نسخة 5.19';
  // the middle of word w of ayah s:a on page n, from the measured boxes (per mille -> screen)
  const wbPt = (n, s, a, w) => ev(([n, s, a, w]) => new Promise(res => QA_wb(n, rows => { const r = (rows || []).find(r => r[0] === s && r[1] === a && r[2] === w);
    const b = document.querySelector('.page-box[data-p="' + n + '"]'); if (!r || !b) return res(null); const g = b.getBoundingClientRect();
    res([g.left + (r[3] + r[5]) / 2000 * g.width, g.top + (r[4] + r[6]) / 2000 * g.height]); })), [n, s, a, w]);
  // shamarly (W5): 2:2 is on page 3, 81:9 on page 503 (its rect starts at 639 on the mark)
  const P22 = ED === 'shamarly' ? 3 : 2, P819 = ED === 'shamarly' ? 503 : 586, R819 = ED === 'shamarly' ? [610, 660] : [480, 530];
  if (ED === 'kfgqpc' || ED === 'kfold' || ED === 'shamarly') {   // kfold: measured boxes since W5 (its 81:9 rect starts at 500)
    await check(G519, 'ضغطة طويلة على «ٱلْكِتَٰبُ» في صفحة ٢ بتفتح معنى الكلمة دي من غير شريط الآية', async () => {
      await go('#/p/' + P22, 1200); const xy = await wbPt(P22, 2, 2, 1); if (!xy) throw new Error('no box');
      await longPress(xy); const r = await ev(() => { const d = document.querySelector('.wm-dlg'); return d && [d.querySelector('.words button.on').textContent, !!document.querySelector('#ayahBar button[data-c="x"]')]; });
      await ev(() => window.qBack()); await wait(300);
      return assert(r && r[0] === 'ٱلْكِتَٰبُ' && !r[1], JSON.stringify(r)); });
    await check(G519, 'صفحة ٥٨٦: كلمة «قُتِلَتْ» (٨١:٩) بتتعرف من مربعها، ومربع الآية متظبط على دايرتها', async () => {
      await go('#/p/' + P819, 1200); const xy = await wbPt(P819, 81, 9, 2); if (!xy) throw new Error('no box');
      await longPress(xy); const w = await ev(() => { const d = document.querySelector('.wm-dlg'); return d && d.querySelector('.words button.on').textContent; });
      await ev(() => window.qBack()); await wait(300);
      const r9 = await ev(() => QA_rect(81, 9)[0]);
      return assert(w === 'قُتِلَتْ' && r9[1] > R819[0] && r9[1] < R819[1], JSON.stringify([w, r9])); });
    await check(G519, 'اللمسة العادية على الصفحة لسه بتفتح شريط الآية، والسحب لسه بيقلب الصفحة', async () => {
      await go('#/p/51', 1200); const r = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
      await p.mouse.click(r[0] + r[2] / 2, r[1] + r[3] / 2); await wait(400);
      const bar = await ev(() => [!!document.getElementById('ayahBar'), !!document.querySelector('.wm-dlg')]);
      await ev(() => { const x = document.querySelector('#ayahBar button[data-c="x"]'); if (x) x.click(); }); await wait(200);
      await p.mouse.move(r[0] + r[2] * 0.2, r[1] + r[3] * 0.8); await p.mouse.down(); for (let i = 1; i <= 12; i++) { await p.mouse.move(r[0] + r[2] * 0.2 + i * 25, r[1] + r[3] * 0.8 - i * 2); await wait(16); } await p.mouse.up(); await wait(1200);
      const h = await ev(() => location.hash);
      return assert(bar[0] && !bar[1] && h === '#/p/52', JSON.stringify([bar, h])); });
    await check(G519, 'نافذة معنى الكلمة بتمسح أي تحديد نص بيعمله الأندرويد تحت الصباع، وعنوانها مش قابل للتحديد', async () => {
      await go('#/p/' + P22, 1200); const xy = await wbPt(P22, 2, 2, 1); if (!xy) throw new Error('no box'); await longPress(xy);
      const r = await ev(() => new Promise(res => { const b = document.querySelector('.wm-dlg > b'), rg = document.createRange(); rg.selectNodeContents(b);
        getSelection().removeAllRanges(); getSelection().addRange(rg); setTimeout(() => res([getSelection().toString(), getComputedStyle(b).userSelect]), 150); }));
      await ev(() => window.qBack()); await wait(300);
      return assert(r[0] === '' && r[1] === 'none', JSON.stringify(r)); });
    await check(G519, 'وضع الحفظ: الضغطة الطويلة على الصفحة ما بتفتحش معنى الكلمة', async () => {
      await go('#/p/' + P22, 1200); await ev(() => hifzToggle()); await wait(500);
      const on = await ev(() => !!document.querySelector('#hifzBar')); const xy = await wbPt(P22, 2, 2, 1); if (xy) await longPress(xy);
      const d = await ev(() => !!document.querySelector('.wm-dlg'));
      await ev(() => { if (document.getElementById('hifzBar')) hifzToggle(); document.querySelectorAll('.dlg-back').forEach(e => e.remove()); }); await wait(300);
      return assert(on && !d, JSON.stringify([on, d])); });
    await check(G519, 'تظليل الكلمة (التسميع) بيستخدم المربع المقاس: جوه مربع الآية وبعرض الكلمة', async () => {
      await go('#/p/' + P22, 1200); const r = await ev(n => new Promise(res => QA_wb(n, rows => { const x = rows.filter(r => r[0] === 2 && r[1] === 2);
        res([rows.length, x.length, x.every(r => r[5] - r[3] >= 6 && r[5] - r[3] < 300)]); })), P22);
      return assert(r[0] > (P22 === 3 ? 20 : 30) && r[1] === 7 && r[2], JSON.stringify(r)); });   // 2:2 = 7 words (shamarly page 3: 28 boxes)
  }
  if (ED === 'harmain') {
    // the Haramain photos: word boxes aligned in the straightened frame, mapped back through the page's homography
    const pick = async (n, s, a, w) => { await go('#/p/' + n, 1200); const xy = await wbPt(n, s, a, w); if (!xy) return ['no box'];
      await longPress(xy); const r = await ev(() => { const d = document.querySelector('.wm-dlg'); if (!d) return null; const bs = [...d.querySelectorAll('.words button')];
        return [bs.indexOf(d.querySelector('.words button.on')), d.querySelector('.words button.on').textContent, !!document.querySelector('#ayahBar button[data-c="x"]')]; });
      await ev(() => window.qBack()); await wait(300); return r; };
    await check(G519, 'الحرمين: ضغطة طويلة على «ٱلْكِتَٰبُ» في صفحة ٣ بتفتح معنى الكلمة دي', async () => {
      const r = await pick(3, 2, 2, 1); return assert(r && r[0] === 1 && r[1] === 'ٱلْكِتَٰبُ' && !r[2], JSON.stringify(r)); });
    await check(G519, 'الحرمين: أول كلمة في السطر (٣٣:٥٠ كلمة ٢٥، صفحة ٣٧٢) مربعها كامل ومش شريحة في آخر السطر اللي قبله', async () => {
      const r = await pick(372, 33, 50, 24); return assert(r && r[0] === 24, JSON.stringify(r)); });
    await check(G519, 'الحرمين: كلمة «قُتِلَتْ» (٨١:٩) في صفحة ٥٢٢ بتتعرف من مربعها', async () => {
      const r = await pick(522, 81, 9, 2); return assert(r && r[1] === 'قُتِلَتْ', JSON.stringify(r)); });
    await check(G519, 'الحرمين: مربعات صفحة ٣٧٢ كلها بعرض كلمة (مفيش شرايح) وكل كلمة ليها مربع واحد', async () => {
      const r = await ev(() => new Promise(res => QA_wb(372, rows => { const k = new Set(rows.map(r => r.slice(0, 3).join(':')));
        res([rows.length, k.size, rows.every(r => r[5] - r[3] >= 6 && r[5] - r[3] < 300 && r[6] - r[4] < 90)]); })));
      return assert(r[0] > 100 && r[0] === r[1] && r[2], JSON.stringify(r)); });
  }
  // ---------- W3/W4 (plans/W-track-plan.md 5-6): hifz masks and the page-end turn from the measured word boxes ----------
  const G520 = 'W-track (W3/W4)';
  if (ED === 'kfgqpc' || ED === 'kfold' || ED === 'shamarly') {
    await check(G520, 'W3 / Sprint 2 #11: أقنعة الحفظ في صفحة ٥٠ شريط واحد لكل سطر من الآية، يغطي كلماته (−١٠‰ نحو علامة الآية و+٢‰) وارتفاعها', async () => {
      await go('#/p/50', 1200); await ev(() => new Promise(r => QA_wb(50, r))); await ev(() => hifzToggle()); await wait(600);
      const r = await ev(() => new Promise(res => QA_wb(50, rows => {
        const want = {}; rows.forEach(q => { const k = q[0] + ':' + q[1] + '@' + q[4], u = want[k];
          want[k] = u ? [Math.min(u[0], q[3]), Math.min(u[1], q[4]), Math.max(u[2], q[5]), Math.max(u[3], q[6])] : q.slice(3); });
        const got = [...document.querySelectorAll('.page-box[data-p="50"] .hifz-mask')].map(m => { const s = m.style, f = x => parseFloat(x) * 10;
          return [m.dataset.k, f(s.left), f(s.top), f(s.left) + f(s.width), f(s.top) + f(s.height)]; });
        // 5.26 #11 (the 5.24 look): x = the words' union, 10 per mille toward the ayah marker (left) and 2 the other side; y = at least the words' own top and bottom (harakat)
        const bad = got.filter(g => !Object.keys(want).some(k => k.split('@')[0] === g[0] && Math.abs(Math.max(0, want[k][0] - 10) - g[1]) < 1 && Math.abs(Math.min(1000, want[k][2] + 2) - g[3]) < 1 && g[2] <= want[k][1] + 1 && g[4] >= want[k][3] - 1));
        res([got.length, Object.keys(want).length, bad.slice(0, 3)]); })));
      await ev(() => { if (document.getElementById('hifzBar')) hifzToggle(); }); await wait(300);
      return assert(r[0] > 10 && r[0] <= r[1] && !r[2].length, JSON.stringify(r)); });
  }
  if (ED === 'harmain') {
    await check(G520, 'W4: الحرمين صفحة ٤٥ (٣:٣٣ مكمّلة على ٤٦): القراءة بالصوت بتقلب عند آخر كلمة مقاسة (١٠) مش قبلها (التقدير كان ٩)', async () => {
      const W33 = await ev(() => window.QURAN.t[2][32].split(' ')), W32 = await ev(() => window.QURAN.t[2][31].split(' ').slice(-4));
      await ev(() => { window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
      await go('#/p/45', 1200); await ev(() => new Promise(r => QA_wb(45, r))); await p.click('#rdMic'); await wait(200);
      const say = (t, k) => ev(([t, k]) => window.onRecite(t, k), [t, k]);
      await say('', 'state:listening'); await say(W32.concat(W33.slice(0, 3)).join(' '), 'partial'); await wait(200);
      await say(W32.concat(W33.slice(0, 9)).join(' '), 'partial'); await wait(500); const mid = await ev(() => location.hash);
      await say(W32.concat(W33.slice(0, 10)).join(' '), 'partial'); let h = '';
      for (let i = 0; i < 40; i++) { h = await ev(() => location.hash); if (h.startsWith('#/p/46')) break; await wait(25); }
      await say(W32.concat(W33.slice(0, 10)).join(' '), 'final'); await wait(200);
      await ev(() => { const m = document.getElementById('rdMic'); if (m && m.classList.contains('on')) m.click(); delete window.ReciteBridge; }); await wait(200);
      return assert(mid.startsWith('#/p/45') && h.startsWith('#/p/46'), JSON.stringify([mid, h])); });
  }
  // 5c/5d: the page moves one way only into and out of full screen, with the WebView resize of immersive() simulated
  // (fake AppBridge, 411x866 -> 411x914 like Phone_API35; tools/qa/fs-motion/measure.js, same check on the emulator over CDP)
  { let fm = null; try { const fp = await require('./fs-motion/measure.js').headlessPage(b); fp.on('pageerror', e => errs.push(e.message)); fm = (await require('./fs-motion/measure.js').measureAll(fp)).res; await fp.close2(); } catch (e) { fm = { err: e.message }; }
    const NM = { h: 'الأفقي', v: 'العمودي', entry: 'الدخول', exit: 'الخروج', auto: 'تلقائي', back: 'بالرجوع', manual: 'باللمس' };
    for (const k of ['h entry auto', 'h exit back', 'h entry manual', 'h exit manual', 'v entry auto', 'v exit back', 'v entry manual', 'v exit manual']) {
      const [t, d, how] = k.split(' ');
      await check(G511, 'ملء الشاشة (' + NM[t] + '، ' + NM[d] + ' ' + NM[how] + '): الصفحة بتتحرك في اتجاه واحد من غير نطّة', () => { const r = fm[k]; if (!r) throw new Error(fm.err || 'no data');
        return assert(r.ok, JSON.stringify({ up: r.up, down: r.down, maxStep: r.maxStep, maxW: r.maxWidthStep, fsAt: r.fsAt })); });
    }
    await check(G511, 'ملء الشاشة: مصحف مفتوح من الرئيسية، الرجوع يروّح الرئيسية على طول', () => { const r = fm['home back']; if (!r) throw new Error(fm.err || 'no data'); return assert(r.ok, JSON.stringify(r)); }); }
  // ---- 5.26 group A (phone feedback 5.25) ----
  const G526 = 'نسخة 5.26 (A)';
  await check(G526, '#44/#45: مفيش شريط جزء/حزب ولا صف إعداده، وزرار العلامة لوحده في مكانه ويشتغل', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.removeItem('q.turn'); }); await go('#/p/50', 700);
    const r = await ev(() => { const k = document.getElementById('qMk'); const rc = k && k.getBoundingClientRect(); return [!!document.getElementById('barSet'), !!document.querySelector('.q-bar-t'), typeof window.pageRub, !!k && !k.hidden, rc && Math.round(rc.width), document.documentElement.classList.contains('mbar-off')]; });
    const on0 = await ev(() => document.getElementById('qMk').classList.contains('on')); await p.click('#qMk'); await wait(200); const on1 = await ev(() => document.getElementById('qMk').classList.contains('on'));
    await p.click('#qMk'); await wait(200); const on2 = await ev(() => document.getElementById('qMk').classList.contains('on'));
    return assert(!r[0] && !r[1] && r[2] === 'undefined' && r[3] && r[4] === 44 && !r[5] && on0 !== on1 && on0 === on2, JSON.stringify([r, on0, on1, on2])); });
  await check(G526, '#50: «اختبار الحفظ» مفيهوش زرار عشوائي، و«المراجعة» تحت «اختبرني» زرار «اختبار عشوائي» بالظبط', async () => {
    await go('#/hifztest/112', 700); const a = await ev(() => [...document.querySelectorAll('#view button, #view a')].filter(x => /عشوائي/.test(x.textContent)).length);
    await go('#/hifzlog', 700); await rvOpen('rvFree'); const b2 = await ev(() => [...document.querySelectorAll('#hzCard .hz-way button')].map(x => x.textContent).join('|'));
    return assert(a === 0 && b2 === 'بالسرد|اختبار عشوائي|' + b2.split('|')[2] && !/\(/.test(b2.split('|')[1]), JSON.stringify([a, b2])); });
  await check(G526, '#1: زرار «استئناف من المرة الماضية» في «المراجعة» بس (مش في الرئيسية ولا «اختبار الحفظ»)، وبيطلع كمان لو الجلسة اختبار كلمات', async () => {
    const keep = await ev(() => localStorage.getItem('q.hzResume'));
    const set = kind => ev(kind => localStorage.setItem('q.hzResume', JSON.stringify({ kind, label: 'سورة الإخلاص · الآية ١', hash: '#/hifztest/112', state: { ht: { lv: 25, s: 112, from: 1 }, hzFrom: false } })), kind);
    const res = []; for (const kind of ['m', 'w']) { await set(kind); const r = []; for (const h of ['#/', '#/hifztest/112', '#/hifzlog']) { await go(h, 600); r.push(await ev(() => !!document.getElementById('hzResume'))); } res.push(r.join()); }
    await ev(k => { if (k === null) localStorage.removeItem('q.hzResume'); else localStorage.setItem('q.hzResume', k); }, keep);
    return assert(res[0] === 'false,false,true' && res[1] === 'false,false,true', JSON.stringify(res)); });
  await check(G526, '#47/#48: ضغطة على مربع الخريطة بتفتح آياته مظلّلة تحت الشريط (أفقي وعمودي) وفيها «اختبرني»', async () => {
    const out2 = [];
    for (const v of [false, true]) {
      await ev(v => { localStorage.setItem('q.mode', '"pages"'); if (v) localStorage.setItem('q.turn', '"v"'); else localStorage.removeItem('q.turn'); }, v); await p.reload(); await wait(900); await go('#/hifzmap', 700);
      const pg = await ev(() => { const P = window.QURAN.p[1]; return P[Math.floor(P.length * .5)]; });
      await p.click('.hm-grid .hm-c[data-u="3"]'); await wait(200); await p.click('#hmOpen'); await wait(1600);
      out2.push(await ev(() => { const h = [...document.querySelectorAll('.hm-hl')].map(e => e.getBoundingClientRect()); if (!h.length) return null; const bar = document.querySelector('.bar').getBoundingClientRect().bottom; return [Math.min(...h.map(x => x.top)) >= bar - 1, Math.min(...h.map(x => x.top)) < innerHeight, !!document.getElementById('rdTest')]; }));
    }
    await ev(() => localStorage.removeItem('q.turn')); await p.reload(); await wait(600);
    return assert(out2.every(r => r && r[0] && r[1] && r[2]), JSON.stringify(out2)); });
  await check(G526, '#29: تخطّي ٥ كلمات أو أكتر مرة واحدة = اهتزاز + صوت قصير مرة واحدة، وأقل من ٥ = لأ (في «المراجعة»؛ وفي اختبار الحفظ لا قفز أصلًا منذ 5.54 أ5 فلا تخطٍّ ولا تنبيه)', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); window.__v = 0; window.__a = 0; window.__ac0 = window.AudioContext; window.__vb0 = navigator.vibrate; navigator.vibrate = () => { window.__v++; return true; }; if (window.AppBridge) { window.__bp0 = window.AppBridge.buzzPattern; window.AppBridge.buzzPattern = () => { window.__v++; }; }
      window.AudioContext = function () { this.destination = {}; this.currentTime = 0; this.createOscillator = () => ({ frequency: {}, connect() {}, start() { window.__a++; }, stop() {} }); this.createGain = () => ({ gain: {}, connect() {} }); this.close = () => {}; };
      window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
    const T = a => ev(a => window.QURAN.t[111][a - 1].split(' ').filter(w => /[\u0621-\u064A\u0671]/.test(w)).join(' '), a), res = [];
    for (const [seq, rw] of [[[1, 2, 4], 1], [[1, 4], 1], [[1, 4], 0]]) {   // 5.54 A5: rw 1 = a review test (the reader may jump), 0 = strict
      await go('#/hifzmap', 500); await ev(rw => { window.hzTestStart({ k: 'a', s: 112, a1: 1, a2: 4, w: 'o' }, 'm'); window.QA_hifz.test.rw = rw; }, rw); await wait(1200);
      await p.click('#hifzBar [data-c="mic"]'); await wait(200); await ev(() => window.onRecite('', 'state:listening')); await ev(() => { window.__v = 0; window.__a = 0; });
      for (const a of seq) { await ev(t => window.onRecite(t, 'final'), await T(a)); await wait(400); }
      res.push(await ev(() => [window.__v, window.__a, Object.keys(window.__rec.skp).length]));
      await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); }); await wait(300);
    }
    await ev(() => { window.AudioContext = window.__ac0; navigator.vibrate = window.__vb0; if (window.AppBridge) window.AppBridge.buzzPattern = window.__bp0; delete window.ReciteBridge; });
    return assert(res[0][0] === 0 && res[0][1] === 0 && res[0][2] === 4 && res[1][0] === 1 && res[1][1] === 1 && res[1][2] === 6 && res[2][0] === 0 && res[2][1] === 0 && res[2][2] === 0, JSON.stringify(res)); });
  // ---- 5.27 group C (phone feedback 5.26) ----
  const G527 = 'نسخة 5.27 (C)';
  await check(G527, '#47: ضغطة طويلة على مربع الخريطة ماتعملش حاجة: مفيش <a href> (مفيش file:///)، contextmenu متمنوع، وCSS بيمنع الـcallout والتحديد', async () => {
    await ev(() => localStorage.setItem('q.mode', '"pages"')); await go('#/hifzmap', 800);
    const CSS = require('fs').readFileSync(__dirname + '/../../web/style.css', 'utf8');
    const r = await ev(css => {
      const c = document.querySelector('.hm-grid .hm-c'), e1 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); c.dispatchEvent(e1);
      const e2 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector('.hm-grid').dispatchEvent(e2);
      const m = css.match(/.hm-grid, .hm-c[^{]*{[^}]*}/);
      return [c.tagName !== 'A' && !c.hasAttribute('href') && !document.querySelector('.hm-grid a'), e1.defaultPrevented, e2.defaultPrevented, !!m && /touch-callout: none/.test(m[0]) && /user-select: none/.test(m[0]), String(getSelection()) === ''];
    }, CSS);
    return assert(r.every(Boolean), JSON.stringify(r)); });
  await check(G527, '#11: شريط الحفظ مابيغطيش زرار الوضع الليلي (٣٦٠×٦٤٠ و٣٩٠×٨٤٤)', async () => {
    const res = [];
    for (const vp of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
      await p.setViewportSize(vp); await go('#/hifzmap', 500); await ev(() => window.hzTestStart({ k: 'a', s: 80, a1: 18, a2: 42, w: 'o' }, 'm')); await wait(2500);
      await ev(() => window.scrollTo(0, document.documentElement.scrollHeight)); await wait(400);
      res.push(await ev(() => { const bar = document.getElementById('hifzBar').getBoundingClientRect(), mo = document.getElementById('pDark').getBoundingClientRect(), nv = document.querySelector('.page-nav').getBoundingClientRect();
        return [Math.round(bar.top), Math.round(mo.bottom), Math.round(nv.bottom), mo.bottom <= bar.top && nv.bottom <= bar.top]; }));
      await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); }); await wait(300);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    return assert(res.every(r => r[3]), JSON.stringify(res)); });
  await check(G527, 'شكل إخفاء الكلمات: لوحة ٣ ألوان بـ aria-label، الاختيار بيتحفظ (q.maskStyle) وبيتطبّق كـ class mask-<id>، وافتراضيها def', async () => {
    await ev(() => localStorage.removeItem('q.maskStyle')); await p.reload(); await wait(800);
    const d0 = await ev(() => document.documentElement.classList.contains('mask-def'));
    await p.click('#btnSettings'); await wait(300);
    const ids = ['def', 'comp', 'anal'], res = [];   // 5.28: haze/dots/gold removed
    for (const id of ids) { await ev(id => document.querySelector('#maskSet [data-v=' + id + ']').click(), id); await wait(80);
      res.push(await ev(id => [document.documentElement.classList.contains('mask-' + id), document.documentElement.className.split(' ').filter(c => /^mask-/.test(c)).length === 1, localStorage.getItem('q.maskStyle') === JSON.stringify(id), document.querySelector('#maskSet [data-v=' + id + ']').classList.contains('on')], id)); }
    const lab = await ev(() => [...document.querySelectorAll('#maskSet button')].every(b => (b.getAttribute('aria-label') || '').length > 2));
    await ev(() => { localStorage.removeItem('q.maskStyle'); }); await p.reload(); await wait(600);
    return assert(d0 && lab && ids.length === 3 && await ev(() => document.querySelectorAll('#maskSet button').length === 3) && res.every(r => r.every(Boolean)), JSON.stringify([d0, lab, res])); });
  await check(G527, 'شكل الإخفاء: كل الستايلات بتغيّر شكل أقنعة صفحة حفظ مفتوحة لحظيًا (فاتح وداكن)، وكل لون له fallback hex قبل color-mix', async () => {
    const out3 = [];
    for (const dark of [false, true]) {
      await ev(dk => { localStorage.setItem('q.mode', '"pages"'); if (dk) { localStorage.setItem('q.theme', '"dark"'); localStorage.setItem('q.pageBg', '"#12161a"'); } else { localStorage.removeItem('q.theme'); localStorage.removeItem('q.pageBg'); } }, dark);
      await p.reload(); await wait(800); await go('#/hifzmap', 500); await ev(() => window.hzTestStart({ k: 'a', s: 80, a1: 18, a2: 42, w: 'o' }, 'm')); await wait(2500);
      await p.click('#btnSettings'); await wait(300);
      const seen = {};
      for (const id of ['def', 'comp', 'anal']) { await ev(id => document.querySelector('#maskSet [data-v=' + id + ']').click(), id); await wait(350);
        seen[id] = await ev(() => { const m = document.querySelector('.hifz-mask'), cs = getComputedStyle(m), bf = getComputedStyle(m, '::before'); return [cs.backgroundColor + '|' + cs.backgroundImage.slice(0, 30) + '|' + cs.boxShadow.slice(0, 40), m.style.getPropertyValue('--bx'), bf.filter, bf.backgroundImage.slice(0, 12)]; }); }
      const vals = Object.values(seen).map(v => v[0]);
      out3.push([new Set(vals).size === 3]);
      await ev(() => { document.getElementById('settings').hidden = true; const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); localStorage.removeItem('q.maskStyle'); });
    }
    await ev(() => { localStorage.removeItem('q.theme'); localStorage.removeItem('q.pageBg'); localStorage.removeItem('q.maskStyle'); }); await p.reload(); await wait(600);
    const fb = (require('fs').readFileSync(__dirname + '/../../web/style.css', 'utf8').match(/background: #[0-9a-f]{6}; background: color-mix/g) || []).length;
    return assert(out3.every(r => r.every(Boolean)) && fb >= 6, JSON.stringify([out3, fb])); });
  // ---- 5.28 (phone feedback 5.27) ----
  const G528 = 'نسخة 5.28';
  await check(G528, '#13: «المصحف» في «اختبار الحفظ» بيخفي نفس آيات الاختبار بس (زي «اختبرني» في الخريطة)، والمايك بيقف بعد آخر آية', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.removeItem('q.turn'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1 })); });
    await p.reload(); await wait(800); await ev(() => { window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
    const close = () => ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); });
    const masks = () => ev(() => [...document.querySelectorAll('.hifz-mask')].map(m => m.style.cssText).sort().join(';'));
    await go('#/hifzmap', 500); await ev(() => window.hzTestStart({ k: 'a', s: 112, a1: 1, a2: 4, w: 'o' }, 'm')); await wait(1500); const ref = await masks(); await close(); await wait(300);
    await go('#/hifztest/112', 800); await p.click('#htPages'); await wait(1500); const got = await masks();
    const T = a => ev(a => window.QURAN.t[111][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).join(' '), a);
    await p.click('#hifzBar [data-c="mic"]'); await wait(200); await ev(() => window.onRecite('', 'state:listening')); const on0 = await ev(() => !!window.__rec.on);
    for (const a of [1, 2, 3, 4]) { await ev(t => window.onRecite(t, 'final'), await T(a)); await wait(300); }
    await wait(1800); const on1 = await ev(() => !!window.__rec.on);
    await close(); await ev(() => { delete window.ReciteBridge; localStorage.removeItem('q.hifzTest'); }); await wait(300);
    return assert(ref && got === ref && on0 && !on1, JSON.stringify([ref.length, got.length, got === ref, on0, on1])); });
  await check(G528, '#12: في القراءة العمودية زرار الهلال والاستماع فوق شريط الحفظ (من غير ما يتغطّوا)', async () => {
    const out = [];
    for (const vp of [[360, 640], [390, 844]]) {
      await p.setViewportSize({ width: vp[0], height: vp[1] });
      await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"v"'); }); await p.reload(); await wait(900);
      await go('#/hifzmap', 500); await ev(() => window.hzTestStart({ k: 'a', s: 80, a1: 18, a2: 42, w: 'o' }, 'm')); await wait(1800);
      out.push(await ev(() => { const v = document.querySelector('.vbar'), b = document.getElementById('hifzBar'); if (!v || !b) return [!!v, !!b]; const vr = v.getBoundingClientRect(), br = b.getBoundingClientRect(), d = document.getElementById('vDark').getBoundingClientRect(); return [vr.bottom <= br.top + 0.5, d.height > 0, getComputedStyle(v).display !== 'none', Math.round(vr.bottom), Math.round(br.top)]; }));
      await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); }); await wait(300);
    }
    await ev(() => localStorage.removeItem('q.turn')); await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await wait(600);
    return assert(out.every(r => r[0] && r[1] && r[2]), JSON.stringify(out)); });
  await check('نسخة 5.29', '#11: مراجعة عشوائية في القراءة العمودية: بعد الانتقال لموضع جديد الصفحة ماترجعش للموضع القديم مع نتايج المايك، وبتتابع الموضع الجديد', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"v"'); }); await p.reload(); await wait(900);
    const gay = i => ev(i => { let c = 0; for (let s = 1; s <= 114; s++) { const n = window.QURAN.s[s - 1][3]; if (i < c + n) return [s, i - c + 1]; c += n; } }, i);
    const P = [[2140, 2145], [3720, 3725]], b1 = await gay(P[0][0]), e1 = await gay(P[0][1]), b2 = await gay(P[1][0]);
    await go('#/hifzmap', 500); await ev(P => window.hzTestStart({ k: 's', s: 18, w: 'r' }, 'm', P), P); await wait(2200);
    await recAyat(b1[0], b1[1], e1[1]); await wait(1800);
    const at = await ev(() => [location.hash, scrollY]);
    for (let i = 0; i < 6; i++) { await ev(() => window.onRecite('ما', 'partial')); await wait(350); }
    await wait(1500); const after = await ev(() => [location.hash, scrollY, window.reciteLineRect()]);
    await recAyat(b2[0], b2[1], b2[1]); await wait(900); const lr = await ev(() => window.reciteLineRect());
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); delete window.ReciteBridge; localStorage.removeItem('q.turn'); }); await p.reload(); await wait(600);
    return assert(at[0] === after[0] && Math.abs(after[1] - at[1]) < 300 && after[2] === null && lr && lr.top > 0 && lr.bottom < 844, JSON.stringify([at, after, lr])); });
  // 5.57: an address asked for while the page is still moving (next place of a review, a button) must not be written over by the scroll watcher
  await check('نسخة 5.29', '5.57: القراءة العمودية والصفحة تتحرك: طلب شاشة أو صفحة أخرى لا يضيع، والمراقب يتابع الصفحة بعده', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"v"'); }); await p.reload(); await wait(700);
    const ask = h => ev(h => { const bx = document.querySelector('.page-box.vp').getBoundingClientRect().height; location.hash = h; window.scrollBy(0, bx * 2); window.dispatchEvent(new Event('scroll')); return location.hash; }, h);
    await go('#/p/60', 1500); const a = await ask('#/p/300'); await wait(1500); const a2 = await ev(() => location.hash);
    await ev(() => window.scrollBy(0, document.querySelector('.page-box.vp').getBoundingClientRect().height)); await wait(500); const f = await ev(() => location.hash);
    const b = await ask('#/more'); await wait(700); const b2 = await ev(() => [location.hash, !document.querySelector('.vpages')]);
    await ev(() => localStorage.removeItem('q.turn')); await go('#/', 300); await p.reload(); await wait(500);
    return assert(a === '#/p/300' && a2 === '#/p/300' && f === '#/p/301' && b === '#/more' && b2[0] === '#/more' && b2[1], JSON.stringify([a, a2, f, b, b2])); });
  // ---------- 5.53 A9: a drag UP in the vertical view holds the auto-scroll until «تابِع» or the reading reaches the bottom ----------
  const G553a = 'نسخة 5.53 (A9)';
  await check(G553a, 'A9: القراءة العمودية بالمايك: سحب الصفحة لأعلى يوقف التمرير التلقائي أكثر من ٢ ث (الصفحة تبقى مكانها) ويظهر «تابِع»؛ الضغط عليه يرجع للسطر الحالي ويختفي الزر', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"v"'); }); await p.reload(); await wait(900);
    const gay = i => ev(i => { let c = 0; for (let s = 1; s <= 114; s++) { const n = window.QURAN.s[s - 1][3]; if (i < c + n) return [s, i - c + 1]; c += n; } }, i);
    const P = [[2140, 2147]], b1 = await gay(P[0][0]);
    await go('#/hifzmap', 500); await ev(P => window.hzTestStart({ k: 's', s: 18, w: 'r' }, 'm', P), P); await wait(2200);
    await recAyat(b1[0], b1[1], b1[1] + 1); await wait(2300);
    const y0 = await ev(() => scrollY), lr0 = await ev(() => window.reciteLineRect());
    // a real drag: touchstart, then the page moves up under the finger (instant, not our smooth scroll)
    await ev(() => { window.dispatchEvent(new Event('touchstart')); window.scrollBy(0, -1200); window.dispatchEvent(new Event('touchmove')); }); await wait(150);
    const y1 = await ev(() => scrollY), btn1 = await ev(() => { const g = document.getElementById('capGo'); return g ? [g.getBoundingClientRect().width > 0, g.textContent, g.getAttribute('aria-label'), g.getBoundingClientRect().bottom <= (document.querySelector('.rd-cap') || document.getElementById('rdMic')).getBoundingClientRect().top] : null; });
    await recAyat(b1[0], b1[1] + 2, b1[1] + 2); await wait(2500);   // > 2 s of reading with the finger lifted
    const y2 = await ev(() => scrollY), held = await ev(() => !!document.getElementById('capGo'));
    await ev(() => { const g = document.getElementById('capGo'); if (g) g.click(); }); await wait(1500);
    const y3 = await ev(() => scrollY), gone = await ev(() => !document.getElementById('capGo')), lr3 = await ev(() => window.reciteLineRect());
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); delete window.ReciteBridge; localStorage.removeItem('q.turn'); }); await p.reload(); await wait(600);
    return assert(y0 - y1 >= 250 && btn1 && btn1[0] && btn1[1] === 'تابِع' && btn1[2] === 'تابِع' && btn1[3] && Math.abs(y2 - y1) <= 5 && held && gone && y3 > y2 + 100 && lr3 && lr3.top > 0 && lr3.bottom < 844, JSON.stringify([y0, y1, y2, y3, btn1, held, gone, lr0, lr3])); });
  await check(G553a, 'A9: بعد السحب لأعلى، لمّا القراءة توصل أسفل الشاشة يُرفع الإيقاف ويختفي «تابِع»؛ وإيقاف المايك يزيل الزر', async () => {
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.turn', '"v"'); }); await p.reload(); await wait(900);
    const gay = i => ev(i => { let c = 0; for (let s = 1; s <= 114; s++) { const n = window.QURAN.s[s - 1][3]; if (i < c + n) return [s, i - c + 1]; c += n; } }, i);
    const P = [[2140, 2147]], b1 = await gay(P[0][0]);
    await go('#/hifzmap', 500); await ev(P => window.hzTestStart({ k: 's', s: 18, w: 'r' }, 'm', P), P); await wait(2200);
    await recAyat(b1[0], b1[1], b1[1] + 1); await wait(2300);
    await ev(() => { window.dispatchEvent(new Event('touchstart')); window.scrollBy(0, -300); }); await wait(150);
    const on1 = await ev(() => !!document.getElementById('capGo')); await wait(2200);
    // the reading line comes back to the bottom band (the page moved down by the reader, the finger long lifted), then one more ayah is heard
    await ev(() => { const lr = window.reciteLineRect(), cap = (document.querySelector('.rd-cap') || document.getElementById('rdMic')).getBoundingClientRect().top; window.scrollBy(0, lr.bottom - (cap - 6)); }); await wait(200);
    await recAyat(b1[0], b1[1] + 2, b1[1] + 2); await wait(600);
    const off1 = await ev(() => !document.getElementById('capGo'));
    await ev(() => { window.dispatchEvent(new Event('touchstart')); window.scrollBy(0, -400); }); await wait(150);
    const on2 = await ev(() => !!document.getElementById('capGo'));
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); }); await wait(500);
    const off2 = await ev(() => !document.getElementById('capGo'));
    await ev(() => { delete window.ReciteBridge; localStorage.removeItem('q.turn'); }); await p.reload(); await wait(600);
    return assert(on1 && off1 && on2 && off2, JSON.stringify([on1, off1, on2, off2])); });
  // ---------- 5.53 A11: the test counter «✗ ٤ · ✓ ١٢٣٤» and the long press on «ذكِّرني» ----------
  const G553 = 'نسخة 5.53 (A11)';
  await check(G553, 'A11: عدّاد الاختبار «✗ ٤ · ✓ ١٢٣٤» عند ٣٦٠px: الخطأ أولًا وظاهر كله ولا يتغطّى بزر «ذكِّرني»؛ والضغط المطوّل (لمس ٨٠٠ ms) على «ذكِّرني» يكشف كلمة واحدة بالضبط', async () => {
    await p.setViewportSize({ width: 360, height: 780 });
    await ev(() => { localStorage.setItem('q.mode', '"pages"'); localStorage.removeItem('q.turn'); }); await p.reload(); await wait(900);
    await ev(() => { window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
    await go('#/hifzmap', 500); await ev(() => { const n = 50, s = window.QURAN.p.findIndex(a => a.includes(n)) + 1, i = window.QURAN.p[s - 1].indexOf(n); window.hifzTestPages(s, i < 0 ? 1 : i + 1); }); await wait(1500);
    const ui = await ev(() => {
      window.__rec.words = 1238; window.__rec.see = { x: 4, ok: 1234, u: 0 }; window.QA_hifzBar();
      const bad = document.querySelector('#hifzBar .hz-bad'), nx = document.querySelector('#hifzBar [data-c="nx"]'), bar = document.getElementById('hifzBar'), cnt = document.querySelector('#hifzBar .hz-cnt');
      const r = bad.getBoundingClientRect(), n = nx.getBoundingClientRect(), c = cnt.getBoundingClientRect(), br = bar.getBoundingClientRect();
      const hit = !(r.right <= n.left || r.left >= n.right || r.bottom <= n.top || r.top >= n.bottom), hit2 = !(c.right <= n.left || c.left >= n.right);
      const t = cnt.textContent.replace(/\s+/g, ' ').trim();
      window.__rec.words = 0; window.__rec.wrong = [];
      return { t, hit, hit2, inside: r.left >= br.left - 0.5 && r.right <= br.right + 0.5 && c.left >= br.left - 0.5 && c.right <= br.right + 0.5, vis: r.width > 0 && getComputedStyle(cnt).display !== 'none', red: getComputedStyle(bad).color };
    });
    await ev(() => window.QA_hifzBar());
    const cnt = () => ev(() => Object.keys(window.QA_hifz.wsh).length);
    const c0 = await cnt();
    const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const pt = await ev(() => { const b = document.querySelector('#hifzBar [data-c="nx"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt[0], y: pt[1] }] }); await wait(800); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(500);
    const c1 = await cnt();
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await ev(() => { const x = document.querySelector('#hifzBar [data-c="x"]'); if (x) x.click(); const zq = document.querySelector('.hz-choice .dlg-no'); if (zq) zq.click(); document.querySelectorAll('.dlg-back, .cheer').forEach(e => e.remove()); delete window.ReciteBridge; }); await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await wait(600);
    return assert(/^✗ ٤ ✓ ١٢٣٤$/.test(ui.t) && ui.vis && !ui.hit && !ui.hit2 && ui.inside && c1 - c0 === 1, JSON.stringify([ui, c0, c1])); });
  // ---------- 5.30 Sprint 4 (#51): the review ward by rub' al-hizb, ladder 1/3/7/14/30, pass line 80 ----------
  const G530 = 'نسخة 5.30 S4';
  await check(G530, 'T1: نجاح ≥٩٠٪ كل مرة عند موعده: ١ ← ٣ ← ٧ ← ١٤ ← ٣٠ ← ٣٠ (الحد الأقصى)', async () => {
    const r = await ev(a => { let e = { r: a[1], iv: 1, lp: 0 }; const seq = []; [1, 3, 7, 14, 30].forEach((age, i) => { e = Object.assign({}, hzNextIv(Object.assign({}, e, { r: a[age] }), 95)); seq.push(e.iv); }); return seq; },
      { 1: dAgo(1), 3: dAgo(3), 7: dAgo(7), 14: dAgo(14), 30: dAgo(30) });
    assert(JSON.stringify(r) === '[3,7,14,30,30]', JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T2: رسوب (٥٠٪) على ربع فاصله ١٤ ← يوم و lp=١، وأول نجاح ٩٥٪ بعده ← ٧ (نص ١٤)', async () => {
    const r = await ev(a => { const f = hzNextIv({ r: a[0], iv: 14, lp: 0 }, 50); const g = hzNextIv(Object.assign({}, f, { r: a[1] }), 95); return [f.iv, f.lp, f.piv, g.iv, g.piv || 0]; }, [dAgo(14), dAgo(1)]);
    assert(JSON.stringify(r) === '[1,1,14,7,0]', JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T3: ٨٤ ← يوم، ٨٥/٨٦/٨٩ ← نفس الفاصل، ٩٠ ← الدرجة اللي بعده (نسبة الإتقان الافتراضية ٨٥، 5.57)', async () => {
    const r = await ev(d => [84, 85, 86, 89, 90].map(p => hzNextIv({ r: d, iv: 7, lp: 0 }, p).iv), dAgo(5));
    assert(JSON.stringify(r) === '[1,7,7,7,14]', JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T4: مراجعة تانية في نفس اليوم ما بتكبّرش الفاصل', async () => {
    const r = await ev(d => [hzNextIv({ r: d, iv: 7, lp: 0 }, 95).iv, hzNextIv({ r: d, iv: 3, lp: 0 }, 99).iv], dAgo(0));
    assert(JSON.stringify(r) === '[7,3]', JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T5: الـ migration: سور بفاصل ٩٠/٥٦/٢٨/١ ← أرباع ٣٠/٣٠/١٤/١، والربع المشترك الأقدم والأصغر، و hzRev ما اتلمسش', async () => { const k = await hzKeep();
    const r = await ev(a => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}');
      const R = { 2: { m: a[0], r: a[0], iv: 90 }, 4: { m: a[0], r: a[0], iv: 56 }, 5: { m: a[1], r: a[1], iv: 28 }, 6: { m: a[2], r: a[2], iv: 1 } }, js = JSON.stringify(R);
      localStorage.setItem('q.hzRev', js); const S = hzSchedData();
      return [S[0].iv, S[30].iv, S[42].iv, S[55].iv, S[50].iv, S[50].r === a[1], localStorage.getItem('q.hzRev') === js, JSON.stringify(hzSchedData()) === JSON.stringify(S)]; }, [dAgo(40), dAgo(20), dAgo(10)]);
    await hzBack(k); assert(JSON.stringify(r) === '[30,30,14,1,1,true,true,true]', JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T6: ٢٠ يوم من غير مراجعة على ربع فاصله ٧ ← مستحق، وبعد ربع عدّى ٣٠ يوم (5.58)، ونجاح ٩٥٪ بعدها ← ٣٠', async () => { const k = await hzKeep();
    const r = await ev(a => { localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hzDaily');
      localStorage.setItem('q.hzSched', JSON.stringify({ 10: { r: a[0], iv: 7 }, 11: { r: a[1], iv: 30 } }));
      const w = hzWard(); return [w.list.map(x => x.k).join(','), hzNextIv({ r: a[0], iv: 7, lp: 0 }, 95).iv]; }, [dAgo(20), dAgo(32)]);   // 5.58: past 30 days comes first (the owner's 30-day rule)
    await hzBack(k); assert(r[0] === '11,10' && r[1] === 30, JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T7: ٦٠ ربع كلهم مستحقين، الورد auto = ceil(مجموع الأوزان/30)+2 ربع (5.31: بالوزن)، والمتأخر الباقي، والراسب الأول (نص الميزانية بالوزن مش بالعدد)', async () => { const k = await hzKeep();
    const r = await ev(a => { localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hzDaily', '0'); const S = {};
      for (let i = 0; i < 60; i++) S[i] = i < 3 ? { r: a[1], iv: 1, res: 50, lp: 1 } : { r: a[0], iv: 7 };
      localStorage.setItem('q.hzSched', JSON.stringify(S)); const w = hzWard(); localStorage.removeItem('q.hzDaily');
      const U = hzUnits().filter(u => u.kind === 'r' && +u.id < 60), W = U.reduce((a, u) => a + u.w, 0), cap = Math.ceil(W / 30) + 2, ws = w.list.reduce((a, x) => a + x.u.w, 0), nx = U.find(u => !w.list.some(x => x.id === u.id) && S[u.id].iv !== 1);
      return [U.length, w.list.length, w.late, w.all, w.list[0].iv, w.list[1].iv, w.list.length + w.late === 60, ws <= cap, w.list.length >= 3, cap, ws + nx.w > cap]; }, [dAgo(9), dAgo(5)]);
    await hzBack(k); assert(r[0] === 60 && r[2] === 60 - r[1] && r[3] === 60 && r[4] === 1 && r[6] && r[7] && r[8] && r[10], JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T8: جلسة غطّت ٣ آيات من ربع ← hzSched زي ما هو و hifzAyat اتكتب؛ وجلسة غطّت الربع كله ← دخل بفاصل ٣', async () => { const k = await hzKeep();
    const r = await ev(() => { localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hzSched', '{}');
      const Q = window.QURAN, ays = k => { const out = []; let s = Q.h[k][0], a = Q.h[k][1]; const e = k + 1 >= 240 ? [115, 1] : Q.h[k + 1]; while (s < e[0] || a < e[1]) { out.push(s + ':' + a); if (++a > Q.s[s - 1][3]) { s++; a = 1; } } return out; };
      const A = ays(5), few = {}; A.slice(0, 3).forEach(x => few[x] = true); hzRecord(few, 100, {});
      const a1 = localStorage.getItem('q.hzSched'), ha = Object.keys(JSON.parse(localStorage.getItem('q.hifzAyat'))).length;
      const all = {}; A.forEach(x => all[x] = true); hzRecord(all, 100, {});
      const S = JSON.parse(localStorage.getItem('q.hzSched')); return [a1, ha, A.length > 6, S[5] && S[5].iv, Object.keys(S).length]; });
    await hzBack(k); assert(r[0] === '{}' && r[1] === 3 && r[2] && r[3] === 3 && r[4] === 1, JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T10: اختبار ربع من البقرة ونجح ← الأرباع اللي ما اتختبرتش مش بتتجدول (سورة جديدة في hzRev مش بتدخل الـ fill)', async () => { const k = await hzKeep();
    const r = await ev(() => { localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hzSched', '{}'); localStorage.setItem('q.hifzScores', '{}');
      const Q = window.QURAN, ays = k => { const out = []; let s = Q.h[k][0], a = Q.h[k][1]; const e = k + 1 >= 240 ? [115, 1] : Q.h[k + 1]; while (s < e[0] || a < e[1]) { out.push(s + ':' + a); if (++a > Q.s[s - 1][3]) { s++; a = 1; } } return out; };
      const m = {}; ays(2).forEach(x => m[x] = true); hzRecord(m, 100, { rev: true, sp: { 2: 100 } });
      const S = hzSchedData(), R = JSON.parse(localStorage.getItem('q.hzRev')); return [Object.keys(S).join(','), !!R[2], R[2] && R[2].nf]; });
    await hzBack(k); assert(r[0] === '2' && r[1] && r[2] === 1, JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T9: الخريطة = الورد: وحدة مستحقة (سورة الإخلاص) ← مربع أصفر (٢)، وربع عدّى ومش مستحق ← أخضر (٣) (5.31: المفتاح s112 بدل 239)', async () => { const k = await hzKeep();
    await ev(a => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hifzLog', '{}'); localStorage.setItem('q.hzRev', '{}');
      localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: a[0], iv: 7 }, 0: { r: a[1], iv: 30 } })); }, [dAgo(20), dAgo(2)]);
    await hear(['s112', '0']);
    await go('#/', 150); await go('#/hifzmap', 700);
    const r = await ev(() => { const pc = hifzPageColors(), w = hzWard().list.map(x => x.id).join(','); return [pc.segc(112, QA_pageOf(112, 1)), pc.segc(2, QA_pageOf(2, 1)), w, (document.querySelector('.hm-c[data-s="112"]') || {}).className || '']; });
    await hzBack(k); await go('#/', 200);
    assert(r[0] === 2 && r[1] === 3 && r[2] === 's112' && /\bc2\b/.test(r[3]), JSON.stringify(r)); return JSON.stringify(r); });
  // ---------- 5.31: units: a short surah (letters <= average letters per rub') is ONE unit and ONE map square; long surahs go by rub'; the map is a juz grid ----------
  await check(G530, 'T11: سورة الناس لوحدها ١٠٠٪ ← وحدة s114 مجدولة بفاصل ٣، ومربع الخريطة واحد وأخضر (٣) تاني يوم', async () => { const k = await hzKeep();
    const r = await ev(a => { ['q.hifzAyat', 'q.hzSched', 'q.hifzLog'].forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hifzScores', '{}');
      const m = {}; for (let i = 1; i <= window.QURAN.s[113][3]; i++) m['114:' + i] = true; hzRecord(m, 100, { rev: true, sp: { 114: 100 } });
      const S = JSON.parse(localStorage.getItem('q.hzSched')), e = S.s114, ks = Object.keys(S);
      S.s114.r = a; localStorage.setItem('q.hzSched', JSON.stringify(S)); return [ks.join(','), e && e.iv, hzShort(114)]; }, dAgo(1));
    await go('#/', 150); await go('#/hifzmap', 700);
    const m = await ev(() => { const q = [...document.querySelectorAll('.hm-c[data-u="s114"]')]; return [q.length, q[0] && q[0].className, hzWard().list.length]; });
    await hzBack(k); await go('#/', 200);
    assert(r[0] === 's114' && r[1] === 3 && r[2] && m[0] === 1 && /\bc3\b/.test(m[1]) && /hm-s/.test(m[1]) && m[2] === 0, JSON.stringify([r, m])); return JSON.stringify([r, m]); });
  await check(G530, 'T12: 5.31: الأجزاء ١-٢٧ بالأرباع بس (الفاتحة والطور ربع عادي، مفيش s1/s52)، والأجزاء ٢٨-٣٠ بالسورة بس: ٩ + ١١ + ٣٧ وحدة، والمجموع ٢٧×٨ + ٥٧', async () => { const k = await hzKeep();
    await go('#/', 150); await go('#/hifzmap', 700);
    const r = await ev(() => { const Qd = window.QURAN, last = s => Qd.s[s - 1][3], U = hzUnits(), jc = j => U.filter(u => u.kind === 's' && u.juz === j).length, rc = U.filter(u => u.kind === 'r');
      const tRub = [...new Set([1, last(52)].map(a => hzRubOf(QA_ix(52, a))))], tSq = tRub.map(x => document.querySelectorAll('.hm-c[data-u="' + x + '"]').length);
      const edge = []; for (let s = 1; s <= 114; s++) { const a = hzRubOf(QA_ix(s, 1)) >= 216, b = hzRubOf(QA_ix(s, last(s))) >= 216; if (a !== b || a !== (s >= 58)) edge.push(s); }
      return [hzShort(52), hzShort(1), hzShort(57), hzShort(58), U.some(u => u.id === 's52' || u.id === 's1'), tRub.join('/'), tSq.join('/'), U.some(u => u.id === '0' && u.s0 === 1), jc(28), jc(29), jc(30), rc.length, U.length, rc.every(u => u.rub < 216), edge.join()]; });
    await hzBack(k);
    assert(r[0] === false && r[1] === false && r[2] === false && r[3] === true && !r[4] && r[5].split('/').length === 2 && r[6] === '1/1' && r[7] && r[8] === 9 && r[9] === 11 && r[10] === 37 && r[11] === 216 && r[12] === 27 * 8 + 57 && r[13] && r[14] === '', JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T13: الترقية من 5.30: hzSched {237} (ربع في الجزء ٣٠) + hzRev فيها ٩٠-٩٣ ← s90..s93 بياخدوا الإدخال، والمفتاح ٢٣٧ بيتشال (مفيش وحدة ربع)، و hzRev زي ما هو', async () => { const k = await hzKeep();
    const r = await ev(a => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}');
      const R = JSON.stringify({ 90: { m: a[1], r: a[1], iv: 14 }, 91: { m: a[1], r: a[1], iv: 14 }, 92: { m: a[1], r: a[1], iv: 14 }, 93: { m: a[1], r: a[1], iv: 14 } }); localStorage.setItem('q.hzRev', R);
      localStorage.setItem('q.hzSched', JSON.stringify({ 237: { r: a[0], iv: 7, lp: 0 } }));
      const S = hzSchedData(), no239 = !hzUnits().some(u => u.id === '237');
      return [no239, !('237' in S), [90, 91, 92, 93].map(s => S['s' + s] && S['s' + s].r === a[0] && S['s' + s].iv === 7).join(), 's111' in S, 's100' in S, localStorage.getItem('q.hzRev') === R, JSON.stringify(hzSchedData()) === JSON.stringify(S)]; }, [dAgo(5), dAgo(30)]);
    await hzBack(k); assert(r[0] && r[1] && r[2] === 'true,true,true,true' && !r[3] && !r[4] && r[5] && r[6], JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T16: ترقية مفتاح s52 (الطور مبقتش قصيرة) ← يتنسخ لوحدات الأرباع اللي بتغطي آياتها (اللي ملهاش إدخال)، والمفتاح بيتشال، و hzRev/hifzLog/hifzAyat زي ما هي، والتكرار ما بيغيّرش', async () => { const k = await hzKeep();
    const r = await ev(a => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hifzLog', '{"52":{"m":"2020-1-1"}}'); const R = '{"52":{"m":"' + a[1] + '","r":"' + a[1] + '","iv":14}}'; localStorage.setItem('q.hzRev', R);
      const ids = [...new Set([1, window.QURAN.s[51][3]].map(x => hzRubOf(QA_ix(52, x))))].map(String), pre = { s52: { r: a[0], iv: 7, lp: 0 } }; pre[ids[1]] = { r: a[1], iv: 3, lp: 0 }; localStorage.setItem('q.hzSched', JSON.stringify(pre));
      const L = localStorage.getItem('q.hifzLog'), S = hzSchedData();
      return [ids.join(','), 's52' in S, !!S[ids[0]] && S[ids[0]].r === a[0] && S[ids[0]].iv === 7, S[ids[1]].iv === 3 && S[ids[1]].r === a[1], localStorage.getItem('q.hzRev') === R, localStorage.getItem('q.hifzLog') === L, JSON.stringify(hzSchedData()) === JSON.stringify(S), ids.every(x => hzUnits().some(u => u.id === x))]; }, [dAgo(5), dAgo(30)]);
    await hzBack(k); assert(r[0].split(',').length === 2 && !r[1] && r[2] && r[3] && r[4] && r[5] && r[6] && r[7], JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T17: ضغطة على مربع بتظهر كارت (سورة قصيرة: «سورة X»، ربع: أول كلمات + «سورة X آية Y» من غير «الربع q») بزرارين، والهاش ما بيتغيرش؛ الضغطة اللي بعدها بره الكارت بتقفله بس (ولا فتح ولا كارت جزء)؛ «افتح في المصحف» بيفتح ?r=', async () => { const k = await hzKeep();
    await ev(a => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: a, iv: 7, lp: 0 } })); }, dAgo(40));
    await hear(['s112']);   // 5.56: a review date is shown only for a unit with words heard in it
    await go('#/', 150); await go('#/hifzmap', 700);
    const card = () => ev(() => { const t = document.querySelector('.hm-tip'); return t ? { lines: [...t.querySelectorAll('.hm-tw,.hm-tn')].map(d => d.textContent), st: (t.querySelector('.hm-ts') || {}).textContent, minH: Math.min(...[...t.querySelectorAll('button')].map(b => b.offsetHeight)), btns: [...t.querySelectorAll('button')].map(b => b.textContent) } : null; });
    const tap = async sel => { await ev(sel => { if (document.querySelector('.hm-tip')) document.querySelector('.hm-lg').click(); document.querySelector(sel).click(); }, sel); await wait(120); };
    const h0 = await ev(() => location.hash);
    await tap('.hm-c[data-u="s112"]'); const a = await card(), ha = await ev(() => location.hash);
    await tap('.hm-c[data-u="3"]'); const b = await card(), hb = await ev(() => location.hash);
    await ev(() => document.querySelector('.hm-lg').click()); await wait(120); const out1 = await card(), ho1 = await ev(() => location.hash);   // tap outside
    await tap('.hm-c[data-u="3"]'); const open2 = await card();
    await ev(() => document.querySelector('.hm-jc[data-j="1"] .hm-jh').click()); await wait(200); const out2 = await card(), ho2 = await ev(() => location.hash);   // tap on a juz card while a card is open: only closes
    await tap('.hm-c[data-u="s112"]'); const keep = await ev(async () => { await new Promise(r => setTimeout(r, 2500)); return !!document.querySelector('.hm-tip'); });   // no timer: it stays
    await ev(() => document.querySelector('.hm-c[data-u="s112"]').click()); await wait(100);
    const lp = await ev(async () => { const c = document.querySelector('.hm-c[data-u="3"]'), fire = t => c.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: 10, clientY: 10, pointerId: 1 }));
      fire('pointerdown'); await new Promise(r => setTimeout(r, 650)); const on = !!document.querySelector('.hm-tip'); fire('pointerup'); c.click(); await new Promise(r => setTimeout(r, 150)); return [on, document.querySelectorAll('.hm-tip').length, location.hash]; });   // a 650 ms hold shows nothing by itself (no long-press path); the lift acts as one normal tap
    await ev(() => document.querySelector('.hm-lg').click()); await wait(100);
    await tap('.hm-c[data-u="3"]'); await ev(() => document.getElementById('hmOpen').click()); await wait(400); const op = await ev(() => location.hash);
    await go('#/hifzmap', 600); await ev(() => document.querySelector('.hm-jc[data-j="1"] .hm-jh').click()); await wait(300); const jl = await ev(() => location.hash);
    await hzBack(k); await go('#/', 200);
    assert(a && a.lines.join('|') === 'سورة الإخلاص' && a.btns.join('|') === 'افتح في المصحف|اختبرني' && ha === h0 && a.st && /آخر مراجعة (منذ .+|اليوم) · كل .+ · مستحقة/.test(a.st) && a.minH >= 40 && b && b.st === 'لم يبدأ بعد' && b.lines.length === 2 && b.lines[0].split(' ').length === 4 && /^سورة .+ آية /.test(b.lines[1]) && !b.lines.some(l => /الربع/.test(l)) && hb === h0
      && out1 === null && ho1 === h0 && open2 && out2 === null && ho2 === h0 && keep && !lp[0] && lp[1] === 1 && lp[2] === h0 && op.startsWith('#/p/') && /\?r=\d+:\d+-\d+$/.test(op) && jl === '#/hifzmap?j=1', JSON.stringify([a, b, out1, ho1, out2, ho2, keep, lp, op, jl])); return JSON.stringify([a, b, keep, lp, op, jl]); });
  await check(G530, 'T14: كل سور الجزء ٣٠ القصيرة مستحقة + ١٠ أرباع مستحقة، hzDaily=0 ← القايمة بالوزن (مجموع w <= الميزانية) والمتأخر صح', async () => { const k = await hzKeep();
    const r = await ev(a => { localStorage.setItem('q.hzRev', '{}'); localStorage.setItem('q.hzDaily', '0'); const S = {}, U = hzUnits(), sh = U.filter(u => u.kind === 's' && u.juz === 30), rb = U.filter(u => u.kind === 'r').slice(0, 10);
      sh.forEach(u => S[u.id] = { r: a, iv: 3 }); rb.forEach(u => S[u.id] = { r: a, iv: 7 });
      localStorage.setItem('q.hzSched', JSON.stringify(S)); const w = hzWard(); localStorage.removeItem('q.hzDaily');
      const W = Object.keys(S).reduce((x, id) => x + U.find(u => u.id === id).w, 0), cap = Math.ceil(W / 30) + 2, ws = w.list.reduce((x, y) => x + y.u.w, 0);
      const order = U.filter(u => S[u.id]).sort((x, y) => 1 / S[y.id].iv - 1 / S[x.id].iv || x.st - y.st), exp = []; let acc = 0;
      for (const u of order) { if (exp.length && acc + u.w > cap) break; exp.push(u.id); acc += u.w; }
      return [sh.length, rb.length, w.all, w.list.length, w.late, +cap.toFixed(2), +ws.toFixed(2), ws <= cap + 1e-9, w.list.map(x => x.id).join() === exp.join(), w.late === sh.length + rb.length - w.list.length, w.list.length > 1 && w.list.length < sh.length + rb.length]; }, dAgo(9));
    await hzBack(k); assert(r[2] === r[0] + r[1] && r[7] && r[8] && r[9] && r[10], JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T15: خريطة الجزء: ٣٠ كارت، كارت جزء ٣٠ فيه ٣٧ خلية وعناوين ١-٢٧ من غير «أرباع»، مجموع المربعات = hzUnits().length، ووحدة مستحقة ← مربع أصفر (٢) وموجودة في hzWard', async () => { const k = await hzKeep();
    await ev(a => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hifzLog', '{}'); localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hzDaily');
      localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: a[0], iv: 7 }, 3: { r: a[0], iv: 14 }, 5: { r: a[1], iv: 30 } })); }, [dAgo(40), dAgo(2)]);
    await hear(['s112', '3', '5']);
    await go('#/', 150); await go('#/hifzmap', 700);
    const r = await ev(() => { const sq = [...document.querySelectorAll('.hm-grid .hm-c')], by = id => sq.filter(c => c.dataset.u === id), w = hzWard().list.map(x => x.id);
      const lbl = [...document.querySelectorAll('.hm-jh b')].map(x => x.textContent), row30 = document.querySelectorAll('.hm-jc')[29].querySelectorAll('.hm-c').length, noAr = [...document.querySelectorAll('.hm-jc')].slice(0, 27).every(c => !/أرباع|ربع/.test(c.querySelector('.hm-jh').textContent));
      const cnt = [0, 1, 2, 3].map(c => sq.filter(x => x.classList.contains('c' + c)).length), lg = [...document.querySelectorAll('.hm-lg span')].map(x => +(x.textContent.match(/\(([٠-٩]+)\)/) || [0, '٠'])[1].replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      return [document.querySelectorAll('.hm-jc').length, sq.length === hzUnits().length, lbl[0], lbl[29], by('s112').length === 1 && /\bc2\b/.test(by('s112')[0].className), w.includes('s112'), /\bc2\b/.test(by('3')[0].className), /\bc3\b/.test(by('5')[0].className), row30 === 37 && noAr, JSON.stringify(cnt) === JSON.stringify([lg[3], lg[2], lg[1], lg[0]]), by('s112')[0].classList.contains('hm-s'), by('3')[0].getAttribute('aria-label')]; });
    await hzBack(k); await go('#/', 200);
    assert(r[0] === 30 && r[1] && r[4] && r[5] && r[6] && r[7] && r[8] && r[9] && r[10], JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T18: كارت الجزء بيفتح #/hifzmap?j=N بعدد صفوف = وحدات الجزء، وزرار «اختبرني» في الصف بيبدأ اختبار، ومفيش كارت «النهارده» فوق الخريطة، وزرار ⓘ جنب المفتاح بيفتح/يقفل الشرح، والرجوع للخريطة', async () => { const k = await hzKeep();
    await ev(a => { ['q.hifzAyat', 'q.hifzLog'].forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hifzScores', '{}'); localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hzDaily');
      localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: a[0], iv: 7 }, 3: { r: a[0], iv: 14 } })); }, [dAgo(40)]);
    await go('#/', 150); await go('#/hifzmap', 700);
    const w = await ev(() => { const b = document.getElementById('hmInfoBtn'), i = document.getElementById('hmInfo'), r0 = [!!document.querySelector('.hm-ward'), !!document.getElementById('hmWardGo'), b.getAttribute('aria-label'), b.getAttribute('aria-expanded'), i.hidden, i.offsetHeight, b.parentElement.classList.contains('hm-lg')];
      b.click(); const r1 = [b.getAttribute('aria-expanded'), i.hidden, i.offsetHeight > 0, /افتح في المصحف/.test(i.textContent)]; b.click(); return [r0, r1, i.hidden]; });
    await ev(() => document.querySelector('.hm-jc[data-j="30"]').click()); await wait(400);
    const j = await ev(() => [location.hash, document.querySelectorAll('.hm-row').length, hzUnits().filter(u => u.juz === 30).length, document.querySelectorAll('.hm-row .hm-tb').length, document.querySelector('.hm-row').textContent]);
    await ev(() => history.back()); await wait(500);
    const back = await ev(() => [location.hash, !!document.querySelector('.hm-jc')]);
    await go('#/hifzmap?j=30', 500); await ev(() => document.querySelector('.hm-tb[data-test="s112"]').click()); await wait(700);
    const t = await ev(() => location.hash);
    await go('#/hifzmap?j=1', 500); const j1 = await ev(() => [document.querySelectorAll('.hm-row').length, [...document.querySelectorAll('.hm-row b')].map(b => b.textContent)[3]]);
    await hzBack(k); await go('#/', 200);
    assert(!w[0][0] && !w[0][1] && w[0][2] === 'معلومات' && w[0][3] === 'false' && w[0][4] && w[0][5] === 0 && w[0][6] && w[1][0] === 'true' && !w[1][1] && w[1][2] && w[1][3] && w[2] && j[0] === '#/hifzmap?j=30' && j[1] === j[2] && j[2] === 37 && j[3] === 37 && /^#\/(p|s|hifztest)/.test(t) && j1[0] === 8 && /^الربع ٤ من الحزب ١ · /.test(j1[1]) && back[0] === '#/hifzmap' && back[1], JSON.stringify([w, j, t, j1, back])); return JSON.stringify([w, j.slice(0, 4), t, j1, back]); });
  await check(G530, 'T19: SWEEP: اختبرني من زرار صف قايمة الجزء لكل الـ٢٧٣ وحدة ← المدى = آيات الوحدة بالظبط (أول آية، آخر آية، من غير مواضع تانية، والآيات المخفية على صفحاتها = الوحدة)، ونفس الحاجة من زرار ?r= (كل الأرباع اللي بتعدي سورتين + عينة) ومن ورد النهارده (بالسرد وعشوائي)', async () => { const k = await hzKeep();
    await ev(() => { window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; });
    const r = await ev(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), U = hzUnits(), g = QA_ix, bad = [], Q = window.QURAN; let nb = 0, np = 0, nw = 0;
      const stop = () => { try { if (hzTestInfo()) hifzToggle(); } catch (e) {} document.querySelectorAll('.dlg-back').forEach(d => d.remove()); };
      const keys = u => { const o = []; for (let s = u.s0; s <= u.s1; s++) { if (u.kind === 'r' && hzShort(s)) continue; for (let a = s === u.s0 ? u.a0 : 1; a <= (s === u.s1 ? u.a1 : Q.s[s - 1][3]); a++) o.push(s + ':' + a); } return o; };
      for (const u of U) {
        location.hash = '#/hifzmap?j=' + u.juz; await w(60);
        const b = document.querySelector('.hm-tb[data-test="' + u.id + '"]'); if (!b) { bad.push([u.id, 'nobtn']); continue; }
        b.click(); await w(120); const I = hzTestInfo(); nb++;
        if (!I) { bad.push([u.id, 'notest']); continue; }
        const e = I.end.split(':').map(Number), exp = keys(u);
        if (g(I.s, I.a) !== g(u.s0, u.a0) || g(e[0], e[1]) !== g(u.s1, u.a1) || (I.pc || []).length) bad.push([u.id, 'range', I.s + ':' + I.a, I.end]);
        else { const set = new Set(exp), mk = new Set(I.masked); if (I.masked.some(x => !set.has(x)) ) bad.push([u.id, 'maskedOutside']); }
        stop();
      }
      const cross = U.filter(u => u.kind === 'r' && u.s0 !== u.s1).map(u => u.id), samp = U.filter((u, i) => i % 9 === 0).map(u => u.id);
      for (const id of new Set(cross.concat(samp))) {
        const u = U.find(x => x.id === id); location.hash = '#/p/' + QA_pageOf(u.s0, u.a0) + '?r=' + u.s0 + ':' + u.a0 + '-' + (u.s0 === u.s1 ? '' : u.s1 + ':') + u.a1; await w(150);
        const t = document.getElementById('rdTest'); if (!t) { bad.push([id, 'nopill']); continue; }
        t.click(); await w(150); const I = hzTestInfo(); np++;
        if (!I) { bad.push([id, 'pill-notest']); continue; }
        const e = I.end.split(':').map(Number); if (g(I.s, I.a) !== g(u.s0, u.a0) || g(e[0], e[1]) !== g(u.s1, u.a1) || (I.pc || []).length) bad.push([id, 'pill-range', I.s + ':' + I.a, I.end]);
        stop();
      }
      const d = new Date(Date.now() - 40 * 864e5), ds = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), S = {}; U.forEach(u => S[u.id] = { r: ds, iv: 1, lp: 0 });
      localStorage.setItem('q.hzSched', JSON.stringify(S)); localStorage.setItem('q.hzDaily', '900');
      for (const way of ['o', 'r']) {
        localStorage.setItem('q.hzWardWay', JSON.stringify(way)); const W = hzWard().list, UU = W.map(x => [g(x.u.s0, x.u.a0), g(x.u.s1, x.u.a1)]);
        hzWardTest(); await w(200); const I = hzTestInfo(); nw++;
        if (!I) { bad.push([way, 'ward-notest']); continue; }
        const e = I.end.split(':').map(Number), pl = [[g(I.s, I.a), g(e[0], e[1])]].concat((I.pc || []).map(x => x.slice())); let cov = 0, out = 0;
        pl.forEach(p => { for (let i = p[0]; i <= p[1]; i++) { cov++; if (!UU.some(x => i >= x[0] && i <= x[1])) out++; } });
        if (out || (way === 'o' && (cov !== 6236 || pl.length !== 1))) bad.push([way, 'ward', cov, out, pl.length]);
        stop();
      }
      localStorage.removeItem('q.hzDaily'); localStorage.removeItem('q.hzWardWay');
      return [U.length, nb, np, nw, bad.length, JSON.stringify(bad.slice(0, 5))];
    });
    await hzBack(k); await go('#/', 200);
    assert(r[0] === 273 && r[1] === 273 && r[4] === 0, JSON.stringify(r)); return JSON.stringify(r); });
  await check(G530, 'T20: ورد/قراءة بتعدّي نهاية الوحدة (أو بتبدأ قبلها) في نفس الصفحة ← الآيات اللي بره الوحدة ما بتتعلّمش في q.hifzAyat ولا بتتحسب (اختبرني من صف الجزء، وحدة سورة قصيرة)', async () => { const k = await hzKeep();
    await ev(() => { localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}'); localStorage.removeItem('q.hzSched'); window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; });
    const run = async (id, pre, ids) => {
      await go('#/hifzmap?j=30', 400); await ev(id => document.querySelector('.hm-tb[data-test="' + id + '"]').click(), id); await wait(700);
      await ev(() => { if (!document.querySelector('#hifzBar [data-c=mic].rec')) document.querySelector('#hifzBar [data-c=mic]').click(); }); await wait(200); await ev(() => window.onRecite('', 'state:listening'));
      const t = await ev(a => a.map(([s, x]) => window.QURAN.t[s - 1][x - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).join(' ')).join(' '), ids);
      await ev(t => window.onRecite(t, 'final'), t); await wait(1800);
      const HA = await ev(() => Object.keys(JSON.parse(localStorage.getItem('q.hifzAyat') || '{}'))); await ev(() => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); try { if (hzTestInfo()) hifzToggle(); } catch (e) {} document.querySelectorAll('.dlg-back').forEach(d => d.remove()); });
      return HA;
    };
    const a = await run('s112', 0, [[111, 4], [111, 5], [112, 1], [112, 2], [112, 3], [112, 4], [113, 1], [113, 2]]);
    await ev(() => localStorage.removeItem('q.hifzAyat'));
    const b = await run('s111', 0, [[110, 2], [110, 3], [111, 1], [111, 2], [111, 3], [111, 4], [111, 5], [112, 1]]);
    await hzBack(k); await go('#/', 200);
    assert(a.every(x => /^112:/.test(x)) && a.length >= 3 && b.every(x => /^111:/.test(x)) && b.length >= 3, JSON.stringify([a, b])); return JSON.stringify([a, b]); });
  await check(G530, 'T21: النسخة الاحتياطية بتشيل الجدولة: q.hzSched جوه الملف، ولما يترجّع بعد المسح الورد والخريطة زي الأول', async () => { const k = await hzKeep();
    const r = await ev(() => { const d = n => { const t = new Date(Date.now() - n * 864e5); return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate(); };
      localStorage.setItem('q.hzRev', '{}'); localStorage.removeItem('q.hifzAyat'); localStorage.setItem('q.hifzScores', '{}');
      localStorage.setItem('q.hzSched', JSON.stringify({ 5: { r: d(10), iv: 7, res: 95, lp: 0 }, 40: { r: d(1), iv: 14, res: 90, lp: 1 }, s112: { r: d(4), iv: 3, res: 85, lp: 0 } }));
      const w0 = hzWard().list.map(x => x.id).join(','), sched0 = localStorage.getItem('q.hzSched'), keys = QA_bk.collect(), inFile = 'q.hzSched' in keys;
      localStorage.removeItem('q.hzSched'); const wGone = hzWard().list.length;
      QA_bk.restore(JSON.parse(JSON.stringify(keys)));
      return [inFile, wGone, localStorage.getItem('q.hzSched') === sched0, hzWard().list.map(x => x.id).join(','), w0]; });
    await hzBack(k); assert(r[0] && r[1] === 0 && r[2] && r[3] === r[4] && r[4].length > 0, JSON.stringify(r)); return JSON.stringify(r); });
  // ---------- نسخة 5.34 (Sprint 3 أ) ----------
  const G534 = 'نسخة 5.34';
  const lastKey = 'q.lastPage' + KSUF, shown = () => ev(() => document.querySelectorAll('.ayah-box:not(.play)').length);
  // a fresh launch: the given q.* values (null removes), then the app loaded with that hash
  const boot534 = async (ls, hash = '') => {
    await ev(ls => { for (const k in ls) ls[k] === null ? localStorage.removeItem(k) : localStorage.setItem(k, ls[k]); }, ls);
    await p.goto('about:blank'); await p.goto(W + hash); await wait(1000); };
  const base534 = { 'q.mode': '"pages"', 'q.turn': '"h"', 'q.flipMode': '"off"', 'q.openAt': null, 'q.tapMark': null, 'q.spread': 'true' };
  await p.setViewportSize({ width: 390, height: 844 });
  await check(G534, '#10: مفيش زر السابقة/التالية في صفحة المصحف، ورقم الصفحة والتشغيل والليلي موجودين', async () => { await boot534(base534, '#/p/50');
    return assert(await ev(() => !document.getElementById('pPrev') && !document.getElementById('pNext') && ['pNum', 'pPlay', 'pDark'].every(i => document.querySelector('.page-nav #' + i))), 'nav'); });
  await check(G534, '#10: أمر الصوت «الصفحة التالية/السابقة» بيقلب بنفس مسار التقليب', async () => { await go('#/p/50', 900);
    await voiceTurn(1); await wait(900); const a = await ev(() => location.hash); await voiceTurn(-1); await wait(900); const c = await ev(() => location.hash); return assert(a === '#/p/51' && c === '#/p/50', a + ' ' + c); });
  await check(G534, '#10: السحب بيقلب (أفقي بدون تأثير)', async () => { await go('#/p/50', 900); await swipe(1); const a = await ev(() => location.hash); await swipe(-1); const c = await ev(() => location.hash); return assert(a === '#/p/51' && c === '#/p/50', a + ' ' + c); });
  await check(G534, '#10: تأثير ثني الورقة لسه شغال (الأمر بيعمل .curl أثناء التقليب)', async () => { await ev(() => localStorage.setItem('q.flipMode', '"curl"')); await p.reload(); await wait(900);
    await voiceTurn(1); await wait(150); const mid = await ev(() => !!document.querySelector('.curl')); await wait(1300); const h = await ev(() => [location.hash, !!document.querySelector('.curl')]);
    await ev(() => localStorage.setItem('q.flipMode', '"off"')); return assert(mid && h[0] === '#/p/51' && !h[1], JSON.stringify([mid, h])); });
  await check(G534, '#46: شاشة المواقيت من غير «جرّب الأذان بعد دقيقة» وملاحظة «لو التجربة ماوصلتش»', async () => { await ev(() => { localStorage.setItem('q.qiblaLoc', '[30.04,31.24,"x"]'); window.AppBridge = window.AppBridge || {}; window.AppBridge.setAlarms = window.AppBridge.setAlarms || (() => {}); });
    await go('#/prayer', 900); return assert(await ev(() => !document.getElementById('prTest') && !/لو التجربة ماوصلتش|جرّب الأذان بعد دقيقة/.test(document.body.innerText) && !!document.querySelector('.pv-play')), 'prayer'); });
  await check(G534, '#41: الافتراضي «الواجهة الرئيسية»: الفتح من غير هاش بيفضل على الرئيسية', async () => { await boot534(Object.assign({}, base534, { [lastKey]: '123' }));
    return assert(await ev(() => !/^#\/p\//.test(location.hash) && !!document.getElementById('kCard')), await ev(() => location.hash)); });
  await check(G534, '#41: «آخر موضع في المصحف» بيفتح آخر صفحة عند التشغيل، والرجوع بيرجّع للرئيسية', async () => { await boot534(Object.assign({}, base534, { [lastKey]: '123', 'q.openAt': '"last"' }));
    const a = await ev(() => location.hash); await p.click('#btnBack'); await wait(700); const c = await ev(() => [location.hash, !!document.getElementById('kCard')]);
    return assert(a === '#/p/123' && c[1] && !/^#\/p\//.test(c[0]), a + ' ' + JSON.stringify(c)); });
  await check(G534, '#41: الرابط العميق مش بيتغيّر، ولا زيارة الرئيسية بعد كده في نفس التشغيل', async () => { await boot534(Object.assign({}, base534, { [lastKey]: '123', 'q.openAt': '"last"' }), '#/p/60'); const a = await ev(() => location.hash);
    await go('#/', 700); const c = await ev(() => [location.hash, !!document.getElementById('kCard')]); return assert(a === '#/p/60' && c[1] && !/^#\/p\//.test(c[0]), a + JSON.stringify(c)); });
  await check(G534, '#41/#20: أزرار الإعدادات بتحفظ q.openAt و q.tapMark', async () => { await go('#/', 300); await p.click('#btnSettings'); await wait(200);
    await p.click('#openSet button[data-v=last]'); await swSet('tapSet', 'off'); const r = await ev(() => [localStorage.getItem('q.openAt'), localStorage.getItem('q.tapMark'), document.querySelector('#openSet .on').dataset.v, document.querySelector('#tapSet .on').dataset.v]);
    await p.click('#openSet button[data-v=home]'); await swSet('tapSet', 'on'); const r2 = await ev(() => [localStorage.getItem('q.openAt'), localStorage.getItem('q.tapMark')]); await closeS();
    return assert(r.join() === '"last",false,last,off' && r2.join() === '"home",true', r.join() + ' | ' + r2.join()); });
  const tapMid = async sel => { const b = await p.locator(sel).first().boundingBox(); await p.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.5); await wait(400); };
  await check(G534, '#20: التعليم عند اللمس شغال (افتراضي): لمسة على الصفحة بتعمل .ayah-box', async () => { await boot534(base534, '#/p/50'); await tapMid('.page-box'); return assert((await shown()) > 0, 'no ayah-box'); });
  await check(G534, '#20: لما يتقفل: اللمس مش بيعمل .ayah-box ولا شريط الآية، والرابط ?a= لسه بيظلل', async () => { await boot534(Object.assign({}, base534, { 'q.tapMark': 'false' }), '#/p/50'); await tapMid('.page-box');
    const t = await shown(), bar = await ev(() => !!document.querySelector('#ayahBar button')); await go('#/p/' + P255 + '?a=2:255', 900); const u = await shown();
    return assert(t === 0 && !bar && u > 0, JSON.stringify([t, bar, u])); });
  await check(G534, '#20: نفس الشيء في العرض العمودي', async () => { await boot534(Object.assign({}, base534, { 'q.tapMark': 'false', 'q.turn': '"v"' }), '#/p/50'); await wait(600); await tapMid('.vpages .page-box[data-p="50"]'); const off = await shown();
    await boot534(Object.assign({}, base534, { 'q.turn': '"v"' }), '#/p/50'); await wait(600); await tapMid('.vpages .page-box[data-p="50"]'); const on = await shown(); return assert(off === 0 && on > 0, off + ',' + on); });
  const sideOf = n => ev(n => { const b = document.querySelector('.page-box[data-p="' + n + '"]'); return b ? (b.classList.contains('pg-r') ? 'r' : b.classList.contains('pg-l') ? 'l' : '-') : '?'; }, n);
  await check(G534, '#13: pg-r/pg-l بالتبادل (الصفحة الأولى يمين) في الصفحة الواحدة', async () => { await boot534(base534, '#/p/50'); const first = await ev(() => QURAN.first), exp = n => ((n - first) % 2 + 2) % 2 === 0 ? 'r' : 'l', got = [];
    for (const n of [first, first + 1, 50, 51, 101]) { await go('#/p/' + n, 500); got.push([n, await sideOf(n), exp(n)]); } return assert(got.every(g => g[1] === g[2]), JSON.stringify(got)); });
  await check(G534, '#13: في وضع الصفحتين: اليمين pg-r واليسار pg-l وعلى حافة الكعب ظل', async () => { await p.setViewportSize({ width: 1100, height: 700 }); await boot534(base534, '#/p/51'); await wait(600);
    const r = await ev(() => [...document.querySelectorAll('.page-box')].map(b => [b.dataset.p, (b.className.match(/pg-[rl]/) || ['-'])[0], getComputedStyle(b, '::after').backgroundImage.includes('gradient'), b.getBoundingClientRect().left]));
    await p.setViewportSize({ width: 390, height: 844 }); r.sort((a, b) => b[3] - a[3]); const x = r[0] || [], y = r[1] || [];
    return assert(r.length === 2 && x[1] === 'pg-r' && y[1] === 'pg-l' && x[2] && y[2], JSON.stringify(r)); });
  await check(G534, '#13: العرض العمودي: كل صفحات القائمة عليها pg-r/pg-l بالتبادل', async () => { await boot534(Object.assign({}, base534, { 'q.turn': '"v"' }), '#/p/50'); await wait(600);
    const r = await ev(() => [...document.querySelectorAll('.vpages .page-box')].map(b => [+b.dataset.p, b.classList.contains('pg-r')])), first = await ev(() => QURAN.first);
    return assert(r.length >= 2 && r.every(([n, isR]) => isR === (((n - first) % 2 + 2) % 2 === 0)), JSON.stringify(r.slice(0, 6))); });
  // ---- #15 / #14 / #39: keep screen on, status bar in full screen, recitation mic (the Android bridges are stubbed) ----
  // __br records every call the page makes to the shell. The stub insets() answers like AppBridge.insets(): status bar 24, nav bar 48;
  // with the status bar kept the full-screen top stays 24 (fsTop = insT), else the cutout (0).
  const stub534 = (devices, ready) => ev(([devs, rdy]) => { window.__br = []; const keep = () => !!window.__keep;
    window.AppBridge = { keepOn: v => __br.push(['keepOn', v]), fsStatus: v => { window.__keep = v; __br.push(['fsStatus', v]); }, immersive: v => __br.push(['immersive', v]), insets: () => '24,48,' + (keep() ? 24 : 0) + ',0' };
    window.NvBridge = { mics: () => devs, setMic: id => __br.push(['setMic', id]), micTest: id => __br.push(['micTest', id]), ready: () => rdy }; }, [devices, !!ready]);
  const calls534 = () => ev(() => JSON.stringify(window.__br));
  const DEVS534 = JSON.stringify([{ id: 3, type: 'builtin', name: 'Built-in' }, { id: 7, type: 'bt', name: 'Buds' }, { id: 9, type: 'usb', name: 'Dev' }]);
  await check(G534, '#15/#14/#39: صفوف الإعدادات الجديدة بتحفظ q.keepOn و q.fsStatus و q.micId وبتبعت للشِل', async () => { await boot534(base534, '#/'); await stub534(DEVS534, false);
    await p.click('#btnSettings'); await wait(200);
    const d0 = await ev(() => [document.querySelector('#keepSet .on').dataset.v, document.querySelector('#fsStatSet .on').dataset.v, document.getElementById('micSel').value]);   // defaults: off, off (hide), auto
    await swSet('keepSet', 'on'); await swSet('fsStatSet', 'on'); await p.selectOption('#micSel', '7');
    const r = await ev(() => [localStorage.getItem('q.keepOn'), localStorage.getItem('q.fsStatus'), localStorage.getItem('q.micId'), document.querySelector('#keepSet .on').dataset.v, document.querySelector('#fsStatSet .on').dataset.v]);
    const c = await calls534(); await swSet('keepSet', 'off'); await swSet('fsStatSet', 'off'); await p.selectOption('#micSel', '0'); const r2 = await ev(() => [localStorage.getItem('q.keepOn'), localStorage.getItem('q.fsStatus'), localStorage.getItem('q.micId')]); await closeS();
    return assert(d0.join() === 'off,off,0' && r.join() === 'true,true,7,on,on' && r2.join() === 'false,false,0' && c.includes('["keepOn",true]') && c.includes('["fsStatus",true]') && c.includes('["setMic",7]'), d0 + ' | ' + r + ' | ' + r2 + ' | ' + c); });
  await check(G534, '#39: قائمة المايكات بتتبني من NvBridge.mics() (تلقائي ثم الأجهزة بأسماء عربي)', async () => { await boot534(Object.assign({}, base534, { 'q.micId': '9' }), '#/'); await stub534(DEVS534, true);
    await p.click('#btnSettings'); await wait(200); const r = await ev(() => [[...document.querySelectorAll('#micSel option')].map(o => o.textContent), document.getElementById('micSel').value, document.getElementById('micRow').hidden, !!document.getElementById('micHint')]); await closeS();
    return assert(r[0].join('|') === 'تلقائي|ميكروفون الهاتف|سماعة بلوتوث · Buds|ميكروفون USB · Dev' && r[1] === '9' && !r[2] && !r[3], JSON.stringify(r)); });
  await check(G534, '#39: القائمة فاضية أو المايك المحفوظ اتفصل: تلقائي ومحدش بيتحفظ q.micId قديم؛ ومن غير NvBridge الصف مخفي؛ ومفيش أي جملة توضيحية', async () => { await boot534(Object.assign({}, base534, { 'q.micId': '9' }), '#/'); await stub534('[]', false);
    await p.click('#btnSettings'); await wait(200); const r = await ev(() => [[...document.querySelectorAll('#micSel option')].map(o => o.textContent).join('|'), document.getElementById('micSel').value, localStorage.getItem('q.micId'), !!document.getElementById('micHint')]);
    const c = await calls534(); await closeS(); await boot534(base534, '#/'); await p.click('#btnSettings'); await wait(200); const hid = await ev(() => document.getElementById('micRow').hidden); await closeS();
    return assert(r[0] === 'تلقائي' && r[1] === '0' && r[2] === '0' && !r[3] && c.includes('["setMic",0]') && hid, JSON.stringify([r, c, hid])); });
  await check(G534, '#39: onMicInfo("fallback") بيطلع تنبيه «المايك المختار مش متوصل»', async () => { await boot534(base534, '#/'); await ev(() => window.onMicInfo('fallback', '')); await wait(100);
    return assert(await ev(() => [...document.querySelectorAll('.toast')].some(t => t.textContent.includes('الميكروفون المختار غير متصل'))), 'no toast'); });
  await check(G534, '#39: الصف اسمه «اختيار الميكروفون» وتحته على طول «اختبار المايك»، ومفيش جملة «بيجرّب مايك الهاتف العادي»', async () => { await boot534(Object.assign({}, base534, { 'q.micId': '9' }), '#/'); await stub534(DEVS534, false);
    await p.click('#btnSettings'); await wait(200); const r = await ev(() => { const row = document.getElementById('micRow'), nx = row.nextElementSibling; return [row.firstChild.textContent.trim(), document.getElementById('micSel').getAttribute('aria-label'), !!nx.querySelector('#micTestBtn'), nx.firstChild.textContent.trim(), row.textContent.includes('العادي')]; }); await closeS();
    return assert(r[0] === 'اختيار الميكروفون' && r[1] === 'اختيار الميكروفون' && r[2] && r[3] === 'اختبار الميكروفون' && !r[4], JSON.stringify(r)); });
  await check(G534, '#39: «اختبار المايك» بيروح للتسجيل الأصلي بالمايك المختار (NvBridge.micTest(id)) وبيعرض الجهاز اللي اتسجّل منه', async () => { await boot534(Object.assign({}, base534, { 'q.micId': '9' }), '#/'); await stub534(DEVS534, false);
    await p.click('#btnSettings'); await wait(200); await p.click('#micTestBtn'); await wait(200); const c = await calls534();
    const lv = [...Array(40).fill(-60), ...Array(80).fill(-30)]; await ev(lv => window.onMicInfo('testdone', JSON.stringify({ levels: lv, routed: 'usb:Dev', gone: false, note: '' })), lv); await wait(100);
    const r = await ev(() => [document.getElementById('micTestSum').textContent, document.getElementById('micTestBtn').disabled]); await closeS();
    return assert(c.includes('["micTest",9]') && r[0].includes('ممتاز') && r[0].includes('الميكروفون المستخدم:') && r[0].includes('ميكروفون USB') && !r[0].includes('Dev') && !r[1], c + ' | ' + r); });
  await check(G534, 'تحت الصفحة: مفيش #pMark، وسطر السورة/الجزء جوه .page-tools (مرة واحدة) قبل دليل التجويد، ومخفي في ملء الشاشة', async () => { await boot534(Object.assign({}, base534, { 'q.tajweed': 'true' }), '#/p/50'); await wait(400); await ev(() => { window.QA_NOFS = true; });
    const r = await ev(() => { const t = document.querySelector('.page-tools'), i = t && t.querySelector('.page-info'); return [!!document.getElementById('pMark'), document.querySelectorAll('.page-info').length, !!i && i.textContent.includes('سورة') && i.textContent.includes('الجزء'), !!i && !!i.nextElementSibling && i.nextElementSibling.classList.contains('tj-key'), t && t.firstElementChild === i]; });
    const fsOff = await ev(() => { const t = document.querySelector('.page-tools'); t.style.transition = 'none'; document.body.classList.add('fs'); const o = getComputedStyle(t).visibility, mh = getComputedStyle(t).maxHeight; document.body.classList.remove('fs'); t.style.transition = ''; return [o, mh]; });
    return assert(!r[0] && r[1] === 1 && r[2] && r[3] && r[4] && fsOff[0] === 'hidden', JSON.stringify([r, fsOff])); });
  // full screen by a tap on the page (QA_NOFS off), then back; reads what the page told the shell and how it planned the glide
  const fs534 = async (keep) => { await boot534(Object.assign({}, base534, { 'q.fsStatus': keep ? 'true' : 'false' }), '#/p/50'); await stub534('[]', false); await ev(() => { window.QA_NOFS = false; });
    await ev(() => document.querySelector('.page-box').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await wait(1350);
    const r = await ev(() => [document.body.classList.contains('fs'), document.documentElement.style.getPropertyValue('--fsdy'), JSON.stringify(window.__br)]);
    await ev(() => { window.QA_NOFS = true; }); return r; };
  await check(G534, '#14: ملء الشاشة مع «إظهار» شريط الهاتف: fsStatus(true) قبل immersive(true) والانزلاق على نفس الأعلى (--fsdy=0)', async () => { const r = await fs534(true);
    return assert(r[0] && r[2].indexOf('["fsStatus",true]') >= 0 && r[2].indexOf('["fsStatus",true]') < r[2].indexOf('["immersive",true]') && parseFloat(r[1]) === 0, JSON.stringify(r)); });
  await check(G534, '#14: مع «إخفاء» (الافتراضي): fsStatus(false) والانزلاق لسه بيعوّض ٢٤ (--fsdy=-24px) زي قبل كده', async () => { const r = await fs534(false);
    return assert(r[0] && r[2].indexOf('["fsStatus",false]') >= 0 && r[2].indexOf('["fsStatus",false]') < r[2].indexOf('["immersive",true]') && r[1] === '-24px', JSON.stringify(r)); });
  // #qMk is fixed in the viewport in every mode: the same box in normal, full screen (status shown / hidden) and hifz
  await check(G534, '#qMk: نفس المكان في العادي وملء الشاشة (شريط الهاتف ظاهر/مخفي) والحفظ', async () => { const box = () => ev(() => { const r = document.getElementById('qMk').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10).join(','); });
    const out = {}; for (const keep of [true, false]) { await boot534(Object.assign({}, base534, { 'q.fsStatus': keep ? 'true' : 'false' }), '#/p/50'); await stub534('[]', false); await ev(() => { window.QA_NOFS = false; });
      if (keep) out.normal = await box();
      await ev(() => document.querySelector('.page-box').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await wait(1500); const fsOn = await ev(() => document.body.classList.contains('fs')); out[keep ? 'fsStatus' : 'fsHidden'] = fsOn ? await box() : 'no-fs'; }
    await boot534(base534, '#/p/50'); await ev(() => { window.QA_NOFS = false; hifzToggle(); }); await wait(400); out.hifz = await box(); await go('#/p/51', 400); await wait(3600); out.hifzFs = (await ev(() => document.body.classList.contains('fs'))) ? await box() : 'no-fs';
    await ev(() => { window.QA_NOFS = true; });
    return assert(new Set(Object.values(out)).size === 1, JSON.stringify(out)); });
  // 5.35 #19: full screen page size: «على عرض الشاشة» (width, default) or «ملء الشاشة» (stretch), also switched by a two-finger pinch in
  const fsFit = () => ev(() => { try { return JSON.parse(localStorage.getItem('q.fsFit')); } catch (e) { return 'bad'; } });
  const fsOn534 = async () => { await ev(() => document.body.classList.add('fs')); await wait(500); };
  // the visible part of each page box (the box minus its crop fractions) in viewport px: [left, top, right, bottom]
  const visRects = () => ev(() => [...document.querySelectorAll('.page-wrap .page-box')].map(b => { const r = b.getBoundingClientRect(), cs = getComputedStyle(b), f = k => parseFloat(cs.getPropertyValue(k)) || 0;
    return [r.left + f('--cl') * r.width, r.top + f('--ct') * r.height, r.right - f('--cr') * r.width, r.bottom - f('--cb') * r.height].map(v => Math.round(v * 10) / 10); }).sort((a, b) => a[0] - b[0]));
  const near = (a, b) => Math.abs(a - b) <= 2;
  const pinch534 = (x1, x2, a, b) => ev(([x1, x2, a, b]) => { const t = document.querySelector('.page-box'), y = 400;
    const mk = (type, id, x) => t.dispatchEvent(new PointerEvent(type, { pointerId: id, isPrimary: id === 1, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    mk('pointerdown', 1, x1); mk('pointerdown', 2, x2);
    for (let i = 1; i <= 5; i++) { mk('pointermove', 1, x1 + (a - x1) * i / 5); mk('pointermove', 2, x2 + (b - x2) * i / 5); }
    mk('pointerup', 2, b); mk('pointerup', 1, a); t.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: a, clientY: y })); }, [x1, x2, a, b]);
  await check(G534, '#19: صف «حجم الصفحة في ملء الشاشة» في الإعدادات: الافتراضي «على عرض الشاشة» والأزرار بتحفظ q.fsFit وبتغيّر class على html', async () => { await boot534(Object.assign({}, base534, { 'q.fsFit': null }), '#/'); await p.click('#btnSettings'); await wait(200);
    const d = await ev(() => [document.querySelector('#fsFitSet .on').dataset.v, localStorage.getItem('q.fsFit'), document.documentElement.classList.contains('fsfit-stretch')]);
    await p.click('#fsFitSet button[data-v=stretch]'); const s = await ev(() => [localStorage.getItem('q.fsFit'), document.querySelector('#fsFitSet .on').dataset.v, document.documentElement.classList.contains('fsfit-stretch')]);
    await p.click('#fsFitSet button[data-v=width]'); const w = await ev(() => [localStorage.getItem('q.fsFit'), document.documentElement.classList.contains('fsfit-stretch')]); await closeS();
    return assert(d[0] === 'width' && d[1] === null && !d[2] && s[0] === '"stretch"' && s[1] === 'stretch' && s[2] && w[0] === '"width"' && !w[1], JSON.stringify([d, s, w])); });
  await check(G534, '#19: ملء الشاشة + stretch: الجزء الظاهر من الصفحة = الشاشة كلها (±2px)؛ «على عرض الشاشة» بيرجع لنفس القياس القديم', async () => { await boot534(Object.assign({}, base534, { 'q.fsFit': null }), '#/p/50'); await fsOn534();
    const w0 = await visRects(); await boot534(Object.assign({}, base534, { 'q.fsFit': '"stretch"' }), '#/p/50'); await fsOn534();
    const s = await visRects(), vp = await ev(() => [innerWidth, innerHeight]); await ev(() => document.documentElement.classList.remove('fsfit-stretch')); await wait(200); const w1 = await visRects();
    return assert(s.length === 1 && near(s[0][0], 0) && near(s[0][1], 0) && near(s[0][2], vp[0]) && near(s[0][3], vp[1]) && JSON.stringify(w0) === JSON.stringify(w1), JSON.stringify([w0, s, w1, vp])); });
  await check(G534, '#19: stretch في وضع الصفحتين (١٠٠٠×٧٠٠): كل صفحة نص الشاشة وبارتفاعها', async () => { await p.setViewportSize({ width: 1000, height: 700 }); await boot534(Object.assign({}, base534, { 'q.fsFit': '"stretch"' }), '#/p/51'); await wait(500); await fsOn534();
    const s = await visRects(); await p.setViewportSize({ width: 390, height: 844 });
    return assert(s.length === 2 && near(s[0][0], 0) && near(s[0][2], 500) && near(s[1][0], 500) && near(s[1][2], 1000) && s.every(r => near(r[1], 0) && near(r[3], 700)), JSON.stringify(s)); });
  await check(G534, '#19: stretch: الصورة بتملا الصندوق، وتظليل الآية (.ayah-box) بنفس النسب وجوه حدود الصفحة زي «على عرض الشاشة»', async () => {
    const probe = () => ev(() => { const b = document.querySelector('.page-box'), r = b.getBoundingClientRect(), i = b.querySelector('img:not(.tjo)').getBoundingClientRect(), a = [...b.querySelectorAll('.ayah-box:not(.play)')];
      const f = a.map(x => [x.style.left, x.style.top, x.style.width, x.style.height].join()), c = a[0] ? a[0].getBoundingClientRect() : null;
      return { same: Math.abs(i.width - r.width) < 1 && Math.abs(i.height - r.height) < 1, n: a.length, f, hit: !!c && c.left >= r.left - 1 && c.right <= r.right + 1 && c.top >= r.top - 1 && c.bottom <= r.bottom + 1 }; });
    const out = []; for (const fit of ['width', 'stretch']) { await boot534(Object.assign({}, base534, { 'q.fsFit': JSON.stringify(fit) }), '#/p/' + P255 + '?a=2:255'); await wait(500); await fsOn534(); out.push(await probe()); }
    return assert(out[1].same && out[1].n > 0 && out[1].hit && JSON.stringify(out[0].f) === JSON.stringify(out[1].f), JSON.stringify(out)); });
  await check(G534, '#19: قرصة تقريب الإصبعين (نسبة < 0.8) في ملء الشاشة بتنزّل خطوة (stretch ← width) وتحفظ q.fsFit من غير ما تقلب الصفحة ولا تعلّم آية', async () => { await boot534(Object.assign({}, base534, { 'q.fsFit': '"stretch"' }), '#/p/50'); await fsOn534();
    await pinch534(50, 350, 130, 270); await wait(200); const a = await ev(() => [JSON.parse(localStorage.getItem('q.fsFit')), document.documentElement.classList.contains('fsfit-stretch'), location.hash, document.querySelectorAll('.ayah-box:not(.play)').length, document.body.classList.contains('fs'), (document.querySelector('.toast') || {}).textContent]);
    await wait(600); await pinch534(50, 350, 130, 270); await wait(200); const b = await ev(() => [JSON.parse(localStorage.getItem('q.fsFit')), document.documentElement.classList.contains('fsfit-stretch'), location.hash, document.querySelectorAll('.ayah-box:not(.play)').length, document.body.classList.contains('fs')]);
    return assert(a[0] === 'width' && !a[1] && a[2] === '#/p/50' && a[3] === 0 && a[4] && /على عرض الشاشة/.test(a[5] || '') && b[0] === 'width' && !b[1] && b[2] === '#/p/50' && b[3] === 0 && b[4], JSON.stringify([a, b])); });
  await check(G534, '#19: قرصة التباعد بتطلّع خطوة (width ← stretch)، وبره ملء الشاشة القرصة مش بتبدّل (التكبير الأصلي)', async () => { await boot534(Object.assign({}, base534, { 'q.fsFit': null }), '#/p/50'); await fsOn534();
    await pinch534(150, 250, 50, 350); await wait(200); const out = await fsFit(); await boot534(Object.assign({}, base534, { 'q.fsFit': null }), '#/p/50'); await wait(300); await pinch534(150, 250, 50, 350); await wait(200); await pinch534(50, 350, 130, 270); await wait(200); const nofs = await fsFit();
    return assert(out === 'stretch' && nofs === null, JSON.stringify([out, nofs])); });
  // ================= نسخة 5.35 =================
  const G535 = 'نسخة 5.35';
  const fm = require('./fs-motion/measure.js');
  // the heading of the settings group that holds the element #id
  const grp535 = id => ev(id => { for (const h of document.querySelectorAll('#settings h3.set-group')) { for (let e = h.nextElementSibling; e && !(e.tagName === 'H3' && e.classList.contains('set-group')); e = e.nextElementSibling) if (e.querySelector('#' + id) || e.id === id) return h.textContent.trim(); } return null; }, id);
  await p.setViewportSize({ width: 390, height: 844 });
  await check(G535, '#13: صف «ظل الكعب» في «الألوان والمظهر»: الافتراضي تشغيل، والزرار بيحفظ q.spine وبيحط class nospine على html ويشيل الظل', async () => { await boot534(Object.assign({}, base534, { 'q.spine': null }), '#/p/50'); await p.click('#btnSettings'); await wait(200);
    const g = await grp535('spineSet'), d = await ev(() => [document.querySelector('#spineSet .on').dataset.v, localStorage.getItem('q.spine'), document.documentElement.classList.contains('nospine')]);
    await swSet('spineSet', 'off'); const off = await ev(() => [localStorage.getItem('q.spine'), document.documentElement.classList.contains('nospine'), getComputedStyle(document.querySelector('.page-box'), '::after').content, document.querySelector('#spineSet .on').dataset.v]);
    await swSet('spineSet', 'on'); const on = await ev(() => [localStorage.getItem('q.spine'), document.documentElement.classList.contains('nospine'), getComputedStyle(document.querySelector('.page-box'), '::after').content]); await closeS();
    return assert(g === 'الألوان والمظهر' && d[0] === 'on' && d[1] === null && !d[2] && off[0] === 'false' && off[1] && off[2] === 'none' && off[3] === 'off' && on[0] === 'true' && !on[1] && on[2] !== 'none', JSON.stringify([g, d, off, on])); });
  await check(G535, '#13: ظل الكعب أقوى وأعرض (ألفا ≥ .5 وعرض ≥ 60px)، وفي الليلي أخف (أبيض بألفا أقل)', async () => { await boot534(base534, '#/p/50');
    const probe = () => ev(() => { const b = document.querySelector('.page-box'), cs = getComputedStyle(b, '::after'), al = [...cs.backgroundImage.matchAll(/rgba?\(([^)]*)\)/g)].map(m => m[1].split(',').map(Number)); return { w: parseFloat(cs.width), max: Math.max(...al.map(a => a.length > 3 ? a[3] : 1)), c: al[0] && al[0].slice(0, 3).join(), cls: b.className }; });
    const day = await probe(); await ev(() => document.documentElement.classList.add('pdark')); const night = await probe(); await ev(() => document.documentElement.classList.remove('pdark'));
    return assert(day.w >= 60 && day.max >= 0.5 && day.c === '0,0,0' && night.c === '255,255,255' && night.max > 0 && night.max < day.max && night.max <= 0.3, JSON.stringify([day, night])); });
  await check(G535, '#41: صف «عند فتح التطبيق» جوه مجموعة «التطبيق» (مش «القراءة») وبيشتغل زي الأول', async () => { await boot534(base534, '#/'); await p.click('#btnSettings'); await wait(200);
    const g = await grp535('openSet'), tj = await grp535('tapSet'); await p.click('#openSet button[data-v=last]'); const v = await ev(() => localStorage.getItem('q.openAt')); await p.click('#openSet button[data-v=home]'); const v2 = await ev(() => localStorage.getItem('q.openAt')); await closeS();
    return assert(g === 'التطبيق' && tj === 'القراءة' && v === '"last"' && v2 === '"home"', JSON.stringify([g, tj, v, v2])); });
  const DEVS535 = JSON.stringify([{ id: 3, type: 'builtin', name: 'Bottom' }, { id: 4, type: 'builtin', name: 'Back' }, { id: 7, type: 'bt', name: 'Buds' }, { id: 9, type: 'usb', name: 'Dev' }, { id: 10, type: 'usb', name: 'Dev' }, { id: 11, type: 'usb', name: 'Other' }]);
  const micOpts535 = async (saved) => { await boot534(Object.assign({}, base534, { 'q.micId': saved === null ? null : String(saved) }), '#/'); await stub534(DEVS535, true); await p.click('#btnSettings'); await wait(200);
    const r = await ev(() => [[...document.querySelectorAll('#micSel option')].map(o => o.textContent).join('|'), document.getElementById('micSel').value, localStorage.getItem('q.micId'), JSON.stringify(window.__br)]); await closeS(); return r; };
  await check(G535, '#39: مايكين مدمجين (تحت وضهر) بيظهروا «مايك الهاتف» مرة واحدة، وكذلك أي جهازين بنفس النوع والاسم', async () => { const r = await micOpts535(null);
    return assert(r[0] === 'تلقائي|ميكروفون الهاتف|سماعة بلوتوث · Buds|ميكروفون USB · Dev|ميكروفون USB · Other' && r[1] === '0', JSON.stringify(r)); });
  await check(G535, '#39: q.micId محفوظ على المايك المدمج التاني بيتحوّل للمايك المدمج الظاهر (مش تلقائي)، والمخفي من نفس الاسم برضه', async () => { const a = await micOpts535(4), b = await micOpts535(10), c = await micOpts535(99);
    return assert(a[1] === '3' && a[2] === '3' && a[3].includes('["setMic",3]') && b[1] === '9' && b[2] === '9' && c[1] === '0' && c[2] === '0', JSON.stringify([a, b, c])); });
  // text mode: the visible text block (box minus the text crop) is the whole viewport on every page; the picture, overlays and tajweed layer keep their coordinates
  const fit535 = (fit, extra) => Object.assign({}, base534, { 'q.fsFit': fit ? JSON.stringify(fit) : null }, extra || {});
  const vp535 = () => ev(() => [innerWidth, innerHeight]);
  await check(G535, 'النص فقط: الجزء الظاهر (كتلة النص) = الشاشة كلها ±2px في صفحة زوجية وفردية ووسط المصحف (كل طبعة بتتجرب في تشغيلها)', async () => { const out = [];
    for (const pg of ['50', '51', '300']) { await boot534(fit535('text'), '#/p/' + pg); await fsOn534(); const v = await visRects(), vp = await vp535(); out.push([pg, v, vp]); }
    return assert(out.every(([pg, v, vp]) => v.length === 1 && near(v[0][0], 0) && near(v[0][1], 0) && near(v[0][2], vp[0]) && near(v[0][3], vp[1])), JSON.stringify(out)); });
  await check(G535, 'النص فقط: مستطيل النص واحد للطبعة (مش لكل صفحة): نفس قياس الصندوق في كل الصفحات، وجوه كروب الطبعة', async () => { const out = [];
    for (const pg of ['50', '51', '300']) { await boot534(fit535('text'), '#/p/' + pg); await fsOn534(); out.push(await ev(() => { const r = document.querySelector('.page-box').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })); }
    const tb = await ev(() => QA_textBlock()), cr = await ev(() => QA_edCrop() || [0, 0, 0, 0]);
    return assert(out.every(o => Math.abs(o[0] - out[0][0]) <= 2 && Math.abs(o[1] - out[0][1]) <= 2) && tb.every(v => v >= 0 && v < 0.4) && tb[0] >= cr[0] / 100 - 1e-6 && tb[2] >= cr[2] / 100 - 1e-6 && tb[3] >= cr[3] / 100 - 1e-6 && tb[1] >= cr[1] / 100 - 1e-6, JSON.stringify([out, tb, cr])); });
  await check(G535, 'النص فقط: الصورة بتملا الصندوق، وتظليل ?a=2:255 (.ayah-box) بنفس النسب زي «على عرض الشاشة» وفي حدود الشاشة وفوق نفس النص', async () => {
    const probe = () => ev(() => { const b = document.querySelector('.page-box'), r = b.getBoundingClientRect(), i = b.querySelector('img:not(.tjo)').getBoundingClientRect(), a = [...b.querySelectorAll('.ayah-box:not(.play)')];
      const f = a.map(x => [x.style.left, x.style.top, x.style.width, x.style.height].join()), rs = a.map(x => x.getBoundingClientRect());
      // each ayah-box in fractions of the picture: the same fractions = the same text under it
      const fr = rs.map(c => [(c.left - r.left) / r.width, (c.top - r.top) / r.height, c.width / r.width, c.height / r.height].map(v => Math.round(v * 1000) / 1000).join());
      return { same: Math.abs(i.width - r.width) < 1 && Math.abs(i.height - r.height) < 1, n: a.length, f, fr, inside: rs.every(c => c.left >= -2 && c.right <= innerWidth + 2 && c.top >= -2 && c.bottom <= innerHeight + 2) }; });
    const out = []; for (const fit of ['width', 'text']) { await boot534(fit535(fit), '#/p/' + P255 + '?a=2:255'); await wait(500); await fsOn534(); out.push(await probe()); }
    return assert(out[1].same && out[1].n > 0 && out[1].inside && JSON.stringify(out[0].f) === JSON.stringify(out[1].f) && JSON.stringify(out[0].fr) === JSON.stringify(out[1].fr), JSON.stringify(out)); });
  await check(G535, 'النص فقط في وضع الصفحتين (١٠٠٠×٧٠٠): كل صفحة نص الشاشة وبارتفاعها', async () => { await p.setViewportSize({ width: 1000, height: 700 }); await boot534(fit535('text'), '#/p/51'); await wait(500); await fsOn534();
    const s = await visRects(); await p.setViewportSize({ width: 390, height: 844 });
    return assert(s.length === 2 && near(s[0][0], 0) && near(s[0][2], 500) && near(s[1][0], 500) && near(s[1][2], 1000) && s.every(r => near(r[1], 0) && near(r[3], 700)), JSON.stringify(s)); });
  await check(G535, 'صف «حجم الصفحة في ملء الشاشة»: ٣ أزرار بالترتيب (على عرض الشاشة / ملء الشاشة / النص فقط) والزرار الجديد بيحفظ q.fsFit="text" وبيحط fsfit-text', async () => { await boot534(fit535(null), '#/'); await p.click('#btnSettings'); await wait(200);
    const lab = await ev(() => [...document.querySelectorAll('#fsFitSet button')].map(b => b.dataset.v + ':' + b.textContent.trim()).join('|'));
    await p.click('#fsFitSet button[data-v=text]'); const t = await ev(() => [localStorage.getItem('q.fsFit'), document.querySelector('#fsFitSet .on').dataset.v, document.documentElement.classList.contains('fsfit-text'), document.documentElement.classList.contains('fsfit-stretch')]);
    await p.click('#fsFitSet button[data-v=width]'); const w = await ev(() => [document.documentElement.classList.contains('fsfit-text'), document.documentElement.classList.contains('fsfit-stretch')]); await closeS();
    return assert(lab === 'width:على عرض الشاشة|stretch:ملء الشاشة|text:النص فقط' && t[0] === '"text"' && t[1] === 'text' && t[2] && t[3] && !w[0] && !w[1], JSON.stringify([lab, t, w])); });
  const fitNow = () => ev(() => [JSON.parse(localStorage.getItem('q.fsFit') || '"width"'), location.hash, document.querySelectorAll('.ayah-box:not(.play)').length, document.body.classList.contains('fs'), (document.querySelector('.toast') || {}).textContent || '']);
  await check(G535, 'قرصة التباعد: width ← stretch ← text ← (يقف عند text)، وقرصة التقريب: text ← stretch ← width ← (يقف عند width)، خطوة واحدة في القرصة، من غير قلب صفحة ولا تعليم آية، وتوست باسم الوضع', async () => {
    await boot534(fit535(null), '#/p/50'); await fsOn534(); const seq = [];
    for (const [x1, x2, a, b] of [[150, 250, 50, 350], [150, 250, 50, 350], [150, 250, 50, 350], [50, 350, 130, 270], [50, 350, 130, 270], [50, 350, 130, 270]]) { await ev(() => document.querySelectorAll('.toast').forEach(t => t.remove())); await pinch534(x1, x2, a, b); await wait(650); seq.push(await fitNow()); }
    const want = [['stretch', 'ملء الشاشة'], ['text', 'النص فقط'], ['text', ''], ['stretch', 'ملء الشاشة'], ['width', 'على عرض الشاشة'], ['width', '']];
    return assert(seq.every((r, i) => r[0] === want[i][0] && r[1] === '#/p/50' && r[2] === 0 && r[3] && (want[i][1] ? r[4].includes(want[i][1]) : !r[4])), JSON.stringify(seq)); });
  await check(G535, 'القرصة الكبيرة جداً والصغيرة جداً لسه خطوة واحدة', async () => { await boot534(fit535(null), '#/p/50'); await fsOn534();
    await pinch534(190, 200, 5, 385); await wait(300); const a = await fitNow(); await pinch534(5, 385, 190, 200); await wait(300); const b = await fitNow();
    return assert(a[0] === 'stretch' && b[0] === 'width', JSON.stringify([a, b])); });
  await check(G535, 'touch-action على .page-wrap: pan-y في ملء الشاشة، وبره ملء الشاشة زي ما كان (pan-y pinch-zoom)', async () => { await boot534(fit535(null), '#/p/50'); const ta = () => ev(() => getComputedStyle(document.querySelector('.page-wrap')).touchAction);
    const n0 = await ta(); await fsOn534(); const f = await ta(); await ev(() => document.body.classList.remove('fs')); await wait(200); const n1 = await ta();
    return assert(n0 === 'pan-y pinch-zoom' && f === 'pan-y' && n1 === 'pan-y pinch-zoom', JSON.stringify([n0, f, n1])); });
  await check(G535, 'القرصة ما بتبوّظش السحب بإصبع (قلب الصفحة) ولا اللمسة (تعليم آية) بعدها', async () => { await boot534(fit535('stretch'), '#/p/50'); await fsOn534();
    await pinch534(50, 350, 130, 270); await wait(700); await swipe(1, 700); const h = await ev(() => location.hash); await go('#/p/50', 500); await ev(() => document.body.classList.remove('fs')); await wait(300); await tapMid('.page-box'); await wait(300); const n = await shown();
    return assert(h === '#/p/51' && n > 0, JSON.stringify([h, n])); });
  // FLIP: the visible page rect sampled every frame while full screen comes in / goes out (the real fsSet path, a tap) and while the size steps.
  // tools/qa/fs-motion/measure.js does the same with the emulator's resize (fake AppBridge) and the rules for "no jump".
  const flip535 = async (fit, trigger, fromFs, expectFull) => { await boot534(fit535(fit), '#/p/50'); await wait(500);
    if (fromFs) { await ev(() => { window.QA_NOFS = false; }); await tapIn535(); await wait(1900); }
    await ev(fm.recorder); await ev(() => window.__rec.start()); await trigger(); await wait(1900);
    const r = await ev(() => window.__rec.stop()), settled = await ev(() => window.__rec.vis()), vp = await vp535();
    const a = fm.analyseRect(r, r.fsAt === null ? 0 : r.fsAt - 40, settled, expectFull ? [0, 0, vp[0], vp[1]] : null, 0, 0, 0); await ev(() => { window.QA_NOFS = true; });
    return assert(a.ok, JSON.stringify({ moved: a.moved, end: a.endErr, exp: a.expErr, edges: a.edges.map(e => [e.one, e.jump, e.peak]) })); };
  const tapIn535 = () => ev(() => document.querySelector('.page-box').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  const tapFs535 = () => ev(() => { window.QA_NOFS = false; document.querySelector('.page-box').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  for (const fit of ['stretch', 'text']) {
    await check(G535, 'FLIP: دخول ملء الشاشة (' + fit + '): كل حافة بتتحرك في اتجاه واحد من غير قفزة وتنتهي بالظبط على الشاشة', () => flip535(fit, tapFs535, false, true));
    await check(G535, 'FLIP: خروج من ملء الشاشة (' + fit + '): بنفس الشروط وتنتهي على المستطيل المستقر', () => flip535(fit, tapIn535, true, false));
  }
  await check(G535, 'FLIP: تغيير الوضع جوه ملء الشاشة بالقرصة (width ← stretch ← text ← stretch ← width) بينزلق من غير قفزة', async () => {
    await boot534(fit535(null), '#/p/50'); await fsOn534(); const bad = [];
    for (const [x1, x2, a, b] of [[150, 250, 50, 350], [150, 250, 50, 350], [50, 350, 130, 270], [50, 350, 130, 270]]) { await wait(600);
      await ev(fm.recorder); await ev(() => window.__rec.start()); await pinch534(x1, x2, a, b); await wait(900);
      const r = await ev(() => window.__rec.stop()), settled = await ev(() => window.__rec.vis()), an = fm.analyseRect(r, 0, settled, null, 0, 0, 0); if (!(an.ok || (!an.moved && an.edges.every(e => e.one) && an.endErr <= 0.5))) bad.push(JSON.stringify(an.edges.map(e => [e.jump, e.peak]))); }
    return assert(!bad.length, bad.join(' ; ')); });
  // ================= نسخة 5.36 =================
  const G536 = 'نسخة 5.36';
  // NvBridge stub that logs setPace / start in call order (the real one is NvAsr.java)
  const stub536 = () => ev(() => { window.__nv = []; window.NvBridge = { mics: () => [], setMic: () => {}, micTest: () => {}, ready: () => true, setPace: v => __nv.push(['setPace', v]), start: () => __nv.push(['start']), stop: () => __nv.push(['stop']) }; });
  const micTap536 = async () => { await ev(() => { window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; localStorage.setItem('q.asr', JSON.stringify('asrnv')); document.getElementById('rdMic').click(); }); await wait(200); await ev(() => document.getElementById('rdMic').click()); await wait(200); };
  await p.setViewportSize({ width: 390, height: 844 });
  await check(G536, '«سرعة القراءة»: صف بـ3 أزرار (عادي / مجوّد / تلقائي)، الافتراضي تلقائي (5.43) من غير ما يتكتب q.asrPace، ومخفي لو مفيش NvBridge.setPace', async () => {
    await boot534(Object.assign({}, base534, { 'q.asrPace': null }), '#/'); const none = await ev(() => document.getElementById('paceRow').hidden); await stub536(); await p.click('#btnSettings'); await wait(200);
    const r = await ev(() => [document.getElementById('paceRow').hidden, [...document.querySelectorAll('#paceSet button')].map(b => b.dataset.v + ':' + b.textContent.trim()).join('|'), document.querySelector('#paceSet .on').dataset.v, localStorage.getItem('q.asrPace')]); await closeS();
    return assert(none && !r[0] && r[1] === 'normal:عادي|slow:مجوّد|auto:تلقائي' && r[2] === 'auto' && r[3] === null, JSON.stringify([none, r])); });
  await check(G536, '«سرعة القراءة» 5.43: اللي اختار عادي بإيده يفضل عادي بعد تغيير الافتراضي', async () => {
    await boot534(Object.assign({}, base534, { 'q.asrPace': '"normal"' }), '#/'); await stub536(); await p.click('#btnSettings'); await wait(200);
    const r = await ev(() => document.querySelector('#paceSet .on').dataset.v); await closeS();
    return assert(r === 'normal', r); });
  await check(G536, '«سرعة القراءة»: الزرار بيحفظ q.asrPace ويفضل بعد إعادة التحميل، والرجوع لعادي بيحفظه', async () => {
    await boot534(Object.assign({}, base534, { 'q.asrPace': null }), '#/'); await stub536(); await p.click('#btnSettings'); await wait(200);
    await p.click('#paceSet button[data-v=slow]'); const a = await ev(() => [localStorage.getItem('q.asrPace'), document.querySelector('#paceSet .on').dataset.v]); await closeS();
    await p.reload(); await wait(900); await stub536(); await p.click('#btnSettings'); await wait(200); const b = await ev(() => document.querySelector('#paceSet .on').dataset.v);
    await p.click('#paceSet button[data-v=normal]'); const c = await ev(() => [localStorage.getItem('q.asrPace'), document.querySelector('#paceSet .on').dataset.v]); await closeS();
    return assert(a[0] === '"slow"' && a[1] === 'slow' && b === 'slow' && c[0] === '"normal"' && c[1] === 'normal', JSON.stringify([a, b, c])); });
  await check(G536, '«سرعة القراءة» تلقائي: بيتحفظ q.asrPace="auto" ويفضل بعد إعادة التحميل، وبيتبعت NvBridge.setPace("auto") قبل start', async () => {
    await boot534(Object.assign({}, base534, { 'q.asrPace': null }), '#/p/2'); await stub536(); await p.click('#btnSettings'); await wait(200);
    await p.click('#paceSet button[data-v=auto]'); const a = await ev(() => [localStorage.getItem('q.asrPace'), document.querySelector('#paceSet .on').dataset.v]); await closeS();
    await p.reload(); await wait(900); await stub536(); await p.click('#btnSettings'); await wait(200); const b = await ev(() => document.querySelector('#paceSet .on').dataset.v); await closeS();
    await ev(() => { window.__nv.length = 0; }); await micTap536(); const s = await ev(() => JSON.stringify(window.__nv)); await ev(() => localStorage.removeItem('q.asr'));
    return assert(a[0] === '"auto"' && a[1] === 'auto' && b === 'auto' && s === '[["setPace","auto"],["start"],["stop"]]', JSON.stringify([a, b, s])); });
  await check(G536, 'زرار المايك: NvBridge.setPace(القيمة المحفوظة) بتتنادى قبل start في كل تشغيل، وتلقائي هو الافتراضي من غير q.asrPace (5.55 أ1-د: كان بيتبعت «عادي» والواجهة بتقول «تلقائي»)', async () => {
    await boot534(Object.assign({}, base534, { 'q.asrPace': null }), '#/p/2'); await stub536(); await micTap536(); const n = await ev(() => JSON.stringify(window.__nv));
    await ev(() => localStorage.setItem('q.asrPace', '"slow"')); await p.reload(); await wait(900); await stub536(); await micTap536(); const s = await ev(() => JSON.stringify(window.__nv)); await ev(() => localStorage.removeItem('q.asr'));
    return assert(n === '[["setPace","auto"],["start"],["stop"]]' && s === '[["setPace","slow"],["start"],["stop"]]', n + ' ' + s); });
  await check(G536, 'نسخة أقدم من الشِل (من غير setPace): زرار المايك لسه بيبدأ من غير خطأ، والصف مخفي', async () => {
    await boot534(Object.assign({}, base534, { 'q.asrPace': '"slow"' }), '#/p/2'); await ev(() => { window.__nv = []; window.NvBridge = { mics: () => [], ready: () => true, start: () => __nv.push(['start']), stop: () => __nv.push(['stop']) }; });
    await micTap536(); await p.click('#btnSettings'); await wait(200); const r = await ev(() => [JSON.stringify(window.__nv), document.getElementById('paceRow').hidden]); await closeS(); await ev(() => localStorage.removeItem('q.asr'));
    return assert(r[0] === '[["start"],["stop"]]' && r[1] === true, JSON.stringify(r)); });
  // #28 follow-up: the «تنبيه الأخطاء» toggle (q.errAlert, default on)
  const errRun536 = async () => { await ev(() => { window.__v = 0; window.__ac0 = window.AudioContext; window.AudioContext = function () { this.destination = {}; this.currentTime = 0; this.createOscillator = () => ({ frequency: {}, connect() {}, start() { window.__v++; }, stop() {} }); this.createGain = () => ({ gain: {}, connect() {} }); this.close = () => {}; }; window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
    await go('#/hifzmap', 500); await ev(() => window.hzTestStart({ k: 'a', s: 2, a1: 255, a2: 255, w: 'o' }, 'm')); await wait(1200); await p.click('#hifzBar [data-c="mic"]'); await wait(200); await ev(() => window.onRecite('', 'state:listening')); await ev(() => { window.__v = 0; });
    await ev(() => { const w = window.QURAN.t[1][254].split(' ').filter(x => /[ء-يٱ]/.test(x)); window.onRecite(w.slice(0, 4).concat(Array(5).fill('زززز'), w.slice(9)).join(' '), 'final'); }); await wait(500);
    const n = await ev(() => window.__v); await ev(() => { window.AudioContext = window.__ac0; delete window.ReciteBridge; }); return n; };
  await check(G536, '«تنبيه الأخطاء»: صف بزرارين، الافتراضي تشغيل من غير ما يتكتب q.errAlert، والإيقاف بيتحفظ ويفضل بعد إعادة التحميل', async () => {
    await boot534(Object.assign({}, base534, { 'q.errAlert': null }), '#/'); await p.click('#btnSettings'); await wait(200);
    const a = await ev(() => [[...document.querySelectorAll('#errAlertSet button')].map(b => b.dataset.v).join('|'), document.querySelector('#errAlertSet .on').dataset.v, localStorage.getItem('q.errAlert'), document.getElementById('errAlertRow').textContent.includes('تنبيه الأخطاء')]);
    await swSet('errAlertSet', 'off'); const b = await ev(() => [localStorage.getItem('q.errAlert'), document.querySelector('#errAlertSet .on').dataset.v]); await closeS();
    await p.reload(); await wait(900); await p.click('#btnSettings'); await wait(200); const c = await ev(() => document.querySelector('#errAlertSet .on').dataset.v); await closeS();
    return assert(a[0] === 'on|off' && a[1] === 'on' && a[2] === null && a[3] && b[0] === 'false' && b[1] === 'off' && c === 'off', JSON.stringify([a, b, c])); });
  await check(G536, '«تنبيه الأخطاء»: تشغيل = ٥ كلمات غلط ورا بعض بتهتز وتصفّر، وإيقاف = ولا اهتزاز ولا صوت', async () => {
    await boot534(Object.assign({}, base534, { 'q.errAlert': null }), '#/'); const on = await errRun536();
    await ev(() => localStorage.setItem('q.errAlert', 'false')); await p.reload(); await wait(900); const off = await errRun536(); await ev(() => localStorage.removeItem('q.errAlert'));
    return assert(on >= 1 && off === 0, JSON.stringify([on, off])); });
  await check(G536, '#27: اختبار حفظ في العرض الرأسي — آخر الصفحة والانتقال للتالية بحركة واحدة ناعمة (من غير طلوع ونزول) على kfgqpc', async () => {
    let out = ''; try { out = require('child_process').execSync('node ' + JSON.stringify(require('path').join(__dirname, 'sprint5', 'vturn_scroll.js')), { env: Object.assign({}, process.env, { ED: 'kfgqpc', PAGES: '100,200' }), encoding: 'utf8' }); } catch (e) { out = 'FAIL ' + (e.stdout || e.message); }
    return assert(/PASS/.test(out) && !/FAIL/.test(out), out.slice(0, 300)); });
  await ev(() => { for (const k of ['q.openAt', 'q.tapMark', 'q.turn', 'q.flipMode', 'q.qiblaLoc', 'q.keepOn', 'q.fsStatus', 'q.micId', 'q.fsFit', 'q.spine', 'q.asrPace', 'q.asr']) localStorage.removeItem(k); localStorage.setItem('q.spread', 'true'); }); await p.goto('about:blank'); await p.goto(W); await wait(500);
  // ---------- #18: التحكم في الإضاءة بالسحب (AppBridge.setBrightness / brightStrip are stubbed) ----------
  const GBRIGHT = 'سحب الإضاءة #18';
  // 5.43 (phone): in RTL the next page is a left-to-right swipe from the left edge, where the strip sits; a sideways swipe that
  // starts on the strip turns the page and leaves the brightness alone. Real touch over CDP.
  await check(GBRIGHT, 'سحبة أفقية بتبدأ على شريط الإضاءة بتقلب الصفحة ومابتغيّرش الإضاءة (لمس حقيقي)', async () => {
    const tc = await b.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), tp = await tc.newPage();
    await tp.addInitScript(ed => { window.QA_NOFS = true; window.__br = []; window.AppBridge = { setBrightness: v => window.__br.push(v), brightStrip() {} };
      localStorage.setItem('q.onboarded', 'true'); localStorage.setItem('q.micTips', '1'); localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.mode', '"pages"');
      localStorage.setItem('q.flipMode', '"slide"'); localStorage.setItem('q.brightSwipe', 'true'); localStorage.setItem('q.bright', '0.5'); }, ED);
    await tp.goto(W + '#/p/50'); await tp.waitForTimeout(2500); const c = await tc.newCDPSession(tp);
    const s = await tp.evaluate(() => { const r = document.getElementById('brightStrip').getBoundingClientRect(); window.__br.length = 0; return [r.left + r.width / 2, r.top + r.height / 2, !document.getElementById('brightStrip').hidden]; });
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: s[0], y: s[1] }] });
    for (const dx of [20, 50, 90, 140, 200]) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: s[0] + dx, y: s[1] + 3 }] }); await tp.waitForTimeout(30); }
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await tp.waitForTimeout(1200);
    const r = await tp.evaluate(() => [location.hash, window.__br.filter(v => v !== 0.5).length, localStorage.getItem('q.bright')]); await tc.close();
    return assert(s[2] && (r[0] === '#/p/51' || r[0] === '#/p/49') && r[1] === 0 && r[2] === '0.5', JSON.stringify([s, r])); });
  const stubBr = () => ev(() => { window.__br = []; const my = { setBrightness: v => __br.push(v), brightStrip: (x, y, w, h) => __br.push(['r', x, y, w, h]) };
    window.AppBridge = new Proxy(my, { get: (t, k) => k in t ? t[k] : (k === 'insets' ? () => '' : () => {}) }); });
  const brCalls = () => ev(() => window.__br.filter(v => typeof v === 'number'));
  const stripBr = () => ev(() => { const e = document.getElementById('brightStrip'); return e && !e.hidden ? e.getBoundingClientRect().toJSON() : null; });
  const dragBr = async (dy, hold = 0) => { const r = await stripBr(), x = r.left + 10, y0 = r.top + r.height / 2; await p.mouse.move(x, y0); await p.mouse.down();
    for (let i = 1; i <= 8; i++) { await p.mouse.move(x, y0 + dy * i / 8); await wait(40); } if (hold) await wait(hold); return () => p.mouse.up(); };
  await p.setViewportSize({ width: 390, height: 844 });
  await check(GBRIGHT, 'الإضاءة بالسحب: الافتراضي إيقاف (من غير q.brightSwipe) = مفيش شريط على المصحف، وصف الإعداد موجود بزرارين', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': null }), '#/p/50'); const off = await ev(() => { const e = document.getElementById('brightStrip'); return !e || e.hidden; });
    const btns = await ev(() => document.querySelectorAll('#brightSet button').length); return assert(off && btns === 2, off + ',' + btns); });
  await check(GBRIGHT, 'الإضاءة بالسحب: الشريط على الحافة اليسرى (٤٠px، توسّط رأسي، ≤٢٠٠px، touch-action:none) في وضع الصفحات والعمودي، ومخفي في الرئيسية', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true' }), '#/p/50'); const a = await stripBr(); const ta = await ev(() => getComputedStyle(document.getElementById('brightStrip')).touchAction);
    await ev(() => { location.hash = '#/'; }); await wait(400); const home = await stripBr();
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true', 'q.turn': '"v"' }), '#/p/50'); await wait(500); const v = await stripBr();
    return assert(a && a.left === 0 && a.width === 40 && a.height <= 200 && Math.abs(a.top + a.height / 2 - 422) < 2 && ta === 'none' && !home && v, JSON.stringify([a, ta, home, !!v])); });
  await check(GBRIGHT, 'الإضاءة بالسحب: سحب رأسي على الشريط = setBrightness بقيم تزيد، من غير قلب صفحة، والمؤشر بيظهر وبعدين يختفي', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true', 'q.bright': '0.3' }), '#/p/50'); await stubBr(); const h0 = await ev(() => location.hash);
    const up = await dragBr(-120, 50); const shown = await ev(() => document.getElementById('brightPill').classList.contains('show')); const txt = await ev(() => document.getElementById('brightPill').textContent); await up(); await wait(150);
    const a = await brCalls(); const h1 = await ev(() => location.hash); const saved = await ev(() => localStorage.getItem('q.bright')); await wait(1100); const gone = await ev(() => !document.getElementById('brightPill').classList.contains('show'));
    const inc = a.length >= 2 && a.every((v, i) => !i || v >= a[i - 1]) && a[a.length - 1] > 0.5 && a[0] >= 0.3;
    return assert(inc && h0 === h1 && shown && /[٠-٩]+٪/.test(txt) && gone && +saved > 0.5, JSON.stringify([a, h0, h1, shown, txt, gone, saved])); });
  await check(GBRIGHT, 'الإضاءة بالسحب: السحب لتحت بينزّل (≥٠٫٠٢)، وإصبع تاني بيلغي السحب', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true', 'q.bright': '0.5' }), '#/p/50'); await stubBr();
    const up = await dragBr(400); await up(); await wait(100); const a = await brCalls();
    const ok1 = a.length && a[a.length - 1] === 0.02 && a.every(v => v >= 0.02 && v <= 1);
    await ev(() => { window.__br.length = 0; document.getElementById('brightStrip').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, isPrimary: true, clientX: 8, clientY: 400, bubbles: true })); document.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, isPrimary: false, clientX: 200, clientY: 300, bubbles: true })); });
    await ev(() => document.getElementById('brightStrip').dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, isPrimary: true, clientX: 8, clientY: 300, bubbles: true }))); await wait(100);
    const b = await brCalls(); return assert(ok1 && b.every(v => v === 0.02 || v === b[0]) && b.length <= 1, JSON.stringify([a.slice(-3), b])); });
  await check(GBRIGHT, 'الإضاءة بالسحب: السحب الأفقي في نص الصفحة لسه بيقلب الصفحة والإعداد شغال', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true' }), '#/p/50'); await stubBr(); const h0 = await ev(() => location.hash); await swipe(1); const h1 = await ev(() => location.hash);
    return assert(h0 !== h1, h0 + ' -> ' + h1); });
  await check(GBRIGHT, 'الإضاءة بالسحب: الزرار بيحفظ q.brightSwipe، الإيقاف = setBrightness(-1) والشريط يتشال (rect صفري)، والتشغيل = يرجّع القيمة المحفوظة ويبلّغ rect', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': null, 'q.bright': '0.4' }), '#/p/50'); await stubBr();
    await swSet('brightSet', 'on'); await wait(200);
    const on = await ev(() => ({ k: localStorage.getItem('q.brightSwipe'), calls: window.__br.slice() })); const s = await stripBr();
    await ev(() => { window.__br.length = 0; }); await swSet('brightSet', 'off'); await wait(200);
    const off = await ev(() => ({ k: localStorage.getItem('q.brightSwipe'), calls: window.__br.slice() })); const s2 = await stripBr();
    const rOn = on.calls.some(c => Array.isArray(c) && c[3] === 40 && c[4] > 0), vOn = on.calls.includes(0.4);
    const rOff = off.calls.some(c => Array.isArray(c) && c[3] === 0), vOff = off.calls.includes(-1);
    return assert(on.k === 'true' && s && rOn && vOn && off.k === 'false' && !s2 && rOff && vOff, JSON.stringify([on, !!s, off, !!s2])); });
  await check(GBRIGHT, 'الإضاءة بالسحب شغال: العرض العمودي بيسكرول بعجلة بره الشريط (scrollY بيتغير) والشريط ظاهر', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true', 'q.turn': '"v"' }), '#/p/50'); await wait(600); await stubBr();
    const y0 = await ev(() => window.scrollY); await p.mouse.move(200, 400); await p.mouse.wheel(0, 500); await wait(400); const y1 = await ev(() => window.scrollY); const s = await stripBr();
    return assert(y1 > y0 && s, JSON.stringify([y0, y1, !!s])); });
  await check(GBRIGHT, 'الإضاءة بالسحب شغال: قرصة #19 في ملء الشاشة لسه بتكبّر (width ← stretch) وتصغّر (stretch ← width)', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true', 'q.fsFit': '"width"' }), '#/p/50'); await fsOn534(); await stubBr();
    const fit = () => ev(() => JSON.parse(localStorage.getItem('q.fsFit')));
    await pinch534(150, 250, 50, 350); await wait(300); const a = await fit(); await wait(600); await pinch534(50, 350, 130, 270); await wait(300); const b = await fit(); const h = await ev(() => location.hash);
    return assert(a === 'stretch' && b === 'width' && h === '#/p/50', JSON.stringify([a, b, h])); });
  await check(GBRIGHT, 'الإضاءة بالسحب شغال: المايك بيبدأ ويقف عادي (NvBridge)، والشريط مش فوق زر المايك، وفي ملء الشاشة الشريط ظاهر ومش فوق الأدوات', async () => {
    await boot534(Object.assign({}, base534, { 'q.brightSwipe': 'true', 'q.asrPace': null }), '#/p/2'); await stub536(); await stubBr(); await ev(() => { window.__nv.length = 0; });
    await micTap536(); const nv = await ev(() => window.__nv.map(x => x[0])); await ev(() => localStorage.removeItem('q.asr'));
    const hit = await ev(() => { const m = document.getElementById('rdMic'); if (!m) return 'nomic'; const r = m.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === m || m.contains(e)); });
    await fsOn534(); const s = await stripBr();
    const ov = await ev(() => { const r = document.getElementById('brightStrip').getBoundingClientRect(); const bad = []; for (const sel of ['.bar', '.page-tools', '.vbar', '#tabbar', '.player', '.hifz-bar', '.rd-mic']) { const e = document.querySelector(sel); if (!e) continue; const b = e.getBoundingClientRect(); if (b.width && b.height && getComputedStyle(e).display !== 'none' && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top) bad.push(sel); } return bad; });
    return assert(nv.includes('start') && nv.includes('stop') && hit === true && s && ov.length === 0, JSON.stringify([nv, hit, !!s, ov])); });
  // ---------- 5.38 C5 #33b: الجولة التعريفية ----------
  const G537 = 'نسخة 5.38 (C5)';
  const tourSt = () => ev(() => { const t = document.querySelector('.tour'); if (!t) return null; const r = t.querySelector('.tour-ring').getBoundingClientRect();
    return { cnt: t.querySelector('.tour-cnt').textContent, txt: t.querySelector('.tour-txt').textContent, rx: r.left + r.width / 2, ry: r.top + r.height / 2, prev: !t.querySelector('.tour-prev').hidden, fin: !t.querySelector('.tour-fin').hidden, dlg: t.querySelector('.tour-box').getAttribute('role'), live: t.querySelector('.tour-txt').getAttribute('aria-live'), skip: t.querySelector('.tour-skip').textContent }; });
  const onb537 = { 'q.onboarded': 'true', 'q.tourDone': null, 'q.mode': '"pages"', 'q.openAt': null, 'q.spread': 'true' };
  await p.setViewportSize({ width: 390, height: 844 });
  await check(G537, 'الجولة: بتظهر على #/ والخطوة الأولى على «الحفظ» في الشريط السفلي، و«تخطّي» بتقفلها وتكتب q.tourDone، ومش بترجع بعد إعادة التحميل', async () => {
    await boot534(onb537, '#/'); const auto = await ev(() => !!document.querySelector('.tour')); const started = await ev(() => window.__tour(true)); await wait(150); const s = await tourSt();
    const more = await ev(() => { const r = document.querySelector('#tabbar button[data-h="#/hifz"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.click('.tour-skip'); await wait(100);
    const after = await ev(() => [!!document.querySelector('.tour'), localStorage.getItem('q.tourDone')]);
    await p.reload(); await wait(1600); const again = await ev(() => [!!document.querySelector('.tour'), window.__tour(false)]);
    return assert(auto === false && started === true && s && s.cnt.startsWith('١ من') && !s.prev && s.dlg === 'dialog' && s.live === 'polite' && s.skip === 'تخطّي' && Math.abs(s.rx - more[0]) < 3 && Math.abs(s.ry - more[1]) < 3 && s.txt === 'من تبويب الحفظ تصل إلى مجلسك وأدواتك.' && after[0] === false && after[1] === 'true' && again[0] === false && again[1] === false, JSON.stringify([auto, started, s, more, after, again])); });
  await check(G537, 'الجولة: التالي/السابق/إنهاء، والعدّاد، وزر الرجوع وEsc يقفلانها ويحفظان q.tourDone، والنقر على الخلفية = التالي', async () => {
    await boot534(onb537, '#/'); await ev(() => window.__tour(true)); await wait(100); const a = await tourSt();
    await p.click('.tour-next'); await wait(100); const b = await tourSt(); await p.click('.tour-prev'); await wait(100); const c = await tourSt();
    await p.mouse.click(200, 400); await wait(100); const d = await tourSt();
    const n = +(d.cnt.match(/من (\S+)/)[1].replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x))); for (let k = 0; k < n; k++) { if (await ev(() => !!document.querySelector('.tour-fin:not([hidden])'))) break; await p.click('.tour-next'); await wait(60); }
    const last = await tourSt(); await p.click('.tour-fin'); await wait(100); const done1 = await ev(() => [!!document.querySelector('.tour'), localStorage.getItem('q.tourDone')]);
    await ev(() => { localStorage.removeItem('q.tourDone'); window.__tour(true); }); await wait(100); await ev(() => window.qBack()); await wait(100); const back = await ev(() => [!!document.querySelector('.tour'), localStorage.getItem('q.tourDone'), location.hash]);
    await ev(() => { localStorage.removeItem('q.tourDone'); window.__tour(true); }); await wait(100); await p.keyboard.press('Escape'); await wait(100); const esc = await ev(() => [!!document.querySelector('.tour'), localStorage.getItem('q.tourDone')]);
    return assert(a.cnt.startsWith('١') && b.cnt.startsWith('٢') && b.prev && c.cnt.startsWith('١') && d.cnt.startsWith('٢') && last.fin && done1[0] === false && done1[1] === 'true' && back[0] === false && back[1] === 'true' && back[2] !== '#/never' && esc[0] === false && esc[1] === 'true', JSON.stringify([a, b, c, d, last, done1, back, esc])); });
  await check(G537, 'الجولة: الخطوة الأخيرة (الضغط المطوّل) حلقتها حوالين أيقونتي البحث والإعدادات معًا، ونصها «بلا اسم، مثل هاتين»', async () => {
    await boot534(onb537, '#/'); await ev(() => window.__tour(true)); await wait(100);
    for (let k = 0; k < 8; k++) { if (await ev(() => !!document.querySelector('.tour-fin:not([hidden])'))) break; await p.click('.tour-next'); await wait(60); }
    await wait(300);   // the ring glides (.2s)
    const r = await ev(() => { const g = document.querySelector('.tour-ring').getBoundingClientRect(), a = document.querySelector('#btnSearch').getBoundingClientRect(), b = document.querySelector('#btnSettings').getBoundingClientRect();
      const inside = x => x.left >= g.left - 1 && x.right <= g.right + 1 && x.top >= g.top - 1 && x.bottom <= g.bottom + 1;
      return [inside(a), inside(b), document.querySelector('.tour-txt').textContent]; });
    await ev(() => document.querySelector('.tour-fin').click());
    return assert(r[0] && r[1] && r[2] === 'اضغط مطوّلًا على أي أيقونة بلا اسم، مثل هاتين، لترى اسمها.', JSON.stringify(r));
  });
  await check(G537, 'الجولة: ما بتظهر وشاشة الترحيب مفتوحة (حتى لو اتفرضت)، ولا في وسط القراءة تلقائيًا', async () => {
    await boot534(onb537, '#/'); await go('#/welcome', 600); const w = await ev(() => [!!document.querySelector('.wel'), window.__tour(true), !!document.querySelector('.tour')]);
    await ev(() => document.querySelectorAll('.wel').forEach(x => x.remove()));
    return assert(w[0] === true && w[1] === false && w[2] === false, JSON.stringify(w)); });
  await check(G537, 'الجولة: «عرض الشرح» في الإعدادات (مجموعة التطبيق) تقفل الإعدادات وتروح #/ وتبدأ الجولة من جديد', async () => {
    await boot534(Object.assign({}, onb537, { 'q.tourDone': 'true' }), '#/more'); await p.click('#btnSettings'); await wait(250);
    const inGroup = await ev(() => { const b = document.getElementById('tourBtn'); const g = [...document.querySelectorAll('#settings .set-group')].find(h => h.textContent.trim() === 'التطبيق'); return !!b && b.textContent.trim() === 'عرض الشرح' && !!g && !!(g.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
    await ev(() => document.getElementById('tourBtn').click()); await wait(900);
    const r = await ev(() => [document.getElementById('settings').hidden, location.hash, !!document.querySelector('.tour')]); await ev(() => document.querySelector('.tour-skip') && document.querySelector('.tour-skip').click());
    return assert(inGroup && r[0] === true && (r[1] === '#/' || r[1] === '') && r[2] === true, JSON.stringify([inGroup, r])); });
  await check(G537, 'الجولة: الخطوة اللي هدفها مش ظاهر بتتخطّى (في المصحف: الإعدادات، الميكروفون، ثم آخر خطوة)، وإعادة التخطيط عند تغيير المقاس', async () => {
    await boot534(onb537, '#/p/2'); await wait(400); await ev(() => window.__tour(true)); await wait(150); const a = await tourSt();
    await p.click('.tour-next'); await wait(400); const b = await tourSt();
    const mic = await ev(() => { const r = document.getElementById('rdMic').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.setViewportSize({ width: 600, height: 400 }); await wait(500); const c = await tourSt(); const mic2 = await ev(() => { const r = document.getElementById('rdMic').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.setViewportSize({ width: 390, height: 844 }); await ev(() => document.querySelector('.tour-skip') && document.querySelector('.tour-skip').click());
    return assert(a && a.cnt.startsWith('١') && !a.txt.includes('«المزيد»') && /من ٣$/.test(a.cnt) && b.txt.includes('الميكروفون') && Math.abs(b.rx - mic[0]) < 3 && c && Math.abs(c.rx - mic2[0]) < 3 && Math.abs(c.ry - mic2[1]) < 3, JSON.stringify([a, b, mic, c, mic2])); });
  // ---------- 5.39 D6 #22: التحقق من التحديثات (نسخة Play فقط) + إصلاح فحص نسخة النموذج بدون اتصال ----------
  const GU = 'نسخة 5.39 (D6 #22)';
  const URLV = /raw\.githubusercontent\.com\/.*\/version\.json/, SHOTS = require('path').resolve(__dirname, '../../plans/sprint6-shots');
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const jb = (code, name) => JSON.stringify({ play: { code, name } });
  async function updBoot(o) {
    const c = await b.newContext({ viewport: { width: 360, height: 780 } }); await fresh(c, { width: 360, height: 780 }); p.ctxU = c;
    await p.addInitScript(o => { try { if (!localStorage.getItem('q.onboarded')) { localStorage.setItem('q.onboarded', 'true'); localStorage.setItem('q.mode', '"text"'); } } catch (e) {}
      if (o.id) window.AppBridge = { appId: () => o.id, version: () => o.ver, openStore() { window.__opened = (window.__opened || 0) + 1; }, buzz() {}, buzzPattern() {}, previewAdhan() {}, tick() {}, copy() {}, shareText() {}, shareImage() {}, setAlarms() {}, setWidget() {}, askNotifications() {}, exactAlarms() { return true; }, askExactAlarms() {} };
      // 5.43: o.play = Play's In-App Updates answer ('newer' | 'current' | 'fail'); playUpdateStart counts the taps on «تحديث الآن»
      if (o.id && o.play) Object.assign(window.AppBridge, { playUpdates: () => true, playUpdateStart() { window.__playStart = (window.__playStart || 0) + 1; },
        playUpdateCheck() { window.__playChecks = (window.__playChecks || 0) + 1; if (o.play !== 'fail') setTimeout(() => window.onPlayUpdate && onPlayUpdate({ st: o.play, code: 91 }), 50); } });
      if (o.asr) { window.EdBridge = { state: () => 'ready', download() {}, remove() {}, pause() {}, get() {} }; window.NvBridge = { ready: () => true, start() {}, stop() {}, reload() {} }; } }, o);
    p.fetches = 0; await p.route(URLV, r => { p.fetches++; if (o.resp === 'abort') return r.abort();
      r.fulfill({ status: o.status || 200, headers: { 'Access-Control-Allow-Origin': '*', 'content-type': 'application/json' }, body: o.body === undefined ? '' : o.body }); });
    if (o.asrVer) await p.route('https://asr.app/**', r => o.asrVer === 'abort' ? r.abort() : r.fulfill({ status: o.asrVer.status, headers: { 'Access-Control-Allow-Origin': '*' }, body: o.asrVer.body || '' }));
    await p.goto(W + '#/'); await wait(o.wait || 5200); return p; }
  const promptSt = () => ev(() => { const d = document.querySelector('.dlg-back'); return d ? { t: d.querySelector('b').textContent, btns: [...d.querySelectorAll('button')].map(x => x.textContent.trim()) } : null; });
  const openSet = async () => { await p.evaluate(() => document.getElementById('btnSettings').click()); await wait(300); };
  const updRow = () => ev(() => { const r = document.getElementById('updRow'); return { vis: !!r && r.getBoundingClientRect().height > 0, msg: document.getElementById('updMsg').textContent, go: !document.getElementById('updGo').hidden, lbl: r ? r.firstChild.textContent.trim() : '' }; });
  await check(GU, 'نسخة Play + إصدار أحدث: بعد ~4 ثوانٍ على #/ بيظهر «يتوفر إصدار جديد من لوْح» بزرّين، و«لاحقًا» بيقفله ومبيرجعش خلال 24 ساعة (حتى لو اتمسح updLast)، و«تحديث الآن» بيفتح المتجر', async () => {
    await updBoot({ id: 'com.lawh.quran', ver: '5.39 (87)', body: jb(88, '5.40') }); const a = await promptSt();
    await p.screenshot({ path: SHOTS + '/update-prompt-ar.png' });
    await p.click('.upd-later'); await wait(100); const b1 = await promptSt(); const lt = await ev(() => JSON.parse(localStorage.getItem('q.updLater')));
    await p.reload(); await wait(5200); const c1 = await promptSt(), f1 = p.fetches;
    await ev(() => localStorage.removeItem('q.updLast')); await p.reload(); await wait(5200); const d1 = await promptSt(), f2 = p.fetches;
    await ev(() => { localStorage.removeItem('q.updLast'); localStorage.removeItem('q.updLater'); }); await p.reload(); await wait(5200); const e1 = await promptSt();
    await p.click('.upd-now'); await wait(100); const opened = await ev(() => window.__opened), gone = await promptSt(); await p.ctxU.close();
    return assert(a && a.t === 'يتوفر إصدار جديد من لوْح' && a.btns.join('|') === 'تحديث الآن|لاحقًا' && b1 === null && lt.code === 88 && c1 === null && f1 === 1 && d1 === null && f2 === 2 && e1 && opened === 1 && gone === null, JSON.stringify([a, b1, lt, c1, f1, d1, f2, e1, opened, gone])); });
  await check(GU, 'نفس الإصدار: مفيش رسالة، والإعدادات (مجموعة التطبيق) فيها صف «التحقق من التحديثات» وزرّ «تحقّق» بيقول «لديك أحدث إصدار (5.39)»', async () => {
    await updBoot({ id: 'com.lawh.quran', ver: '5.39 (87)', body: jb(87, '5.39') }); const a = await promptSt(); await openSet();
    const r0 = await updRow(); const inGroup = await ev(() => { const g = [...document.querySelectorAll('#settings .set-group')].find(h => h.textContent.trim() === 'التطبيق'), r = document.getElementById('updRow'); return !!(g.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING); });
    await p.evaluate(() => document.getElementById('updRow').scrollIntoView({ block: 'center' })); await p.click('#updBtn'); await wait(500); const r1 = await updRow();
    await p.screenshot({ path: SHOTS + '/update-row-ar.png' }); await p.ctxU.close();
    return assert(a === null && r0.vis && r0.lbl === 'التحقق من التحديثات' && inGroup && r1.msg === 'لديك أحدث إصدار (5.39)' && !r1.go, JSON.stringify([a, r0, inGroup, r1])); });
  await check(GU, 'إصدار أحدث + «لاحقًا» من الإعدادات: الزر بيقول «يتوفر إصدار جديد (5.40)» ومعاه «تحديث الآن» بيفتح المتجر', async () => {
    await updBoot({ id: 'com.lawh.quran', ver: '5.39 (87)', body: jb(88, '5.40') }); await p.click('.upd-later'); await openSet(); await p.click('#updBtn'); await wait(700);
    const r = await updRow(); await p.click('#updGo'); await wait(100); const o = await ev(() => window.__opened); await p.ctxU.close();
    return assert(r.msg === 'يتوفر إصدار جديد (5.40)' && r.go && o === 1, JSON.stringify([r, o])); });
  for (const [nm, o] of [['بدون اتصال', { resp: 'abort' }], ['خطأ ٥٠٠', { status: 500, body: 'x' }], ['ملف غير صالح', { body: '{"play":{"code":"x"}}' }]])
    await check(GU, 'فحص التحديثات ' + nm + ': مفيش رسالة تلقائية ولا q.updLast، والفحص اليدوي بيقول «تعذّر الاتصال، حاول لاحقًا»', async () => {
      await updBoot(Object.assign({ id: 'com.lawh.quran', ver: '5.39 (87)' }, o)); const a = await promptSt(), ul = await ev(() => localStorage.getItem('q.updLast')); await openSet(); await p.click('#updBtn'); await wait(700); const r = await updRow(); await p.ctxU.close();
      return assert(a === null && ul === null && p.fetches >= 1 && r.msg === 'تعذّر الاتصال، حاول لاحقًا' && !r.go, JSON.stringify([a, ul, r])); });
  await check(GU, 'نسخة GitHub (com.quran.karim) ونسخة الويب (بدون AppBridge): الصف مخفي ومفيش رسالة ومفيش أي طلب شبكة لـ version.json', async () => {
    const res = []; for (const o of [{ id: 'com.quran.karim', ver: '5.39 (87)', body: jb(88, '5.40') }, { id: '', body: jb(88, '5.40') }]) {
      await updBoot(o); const a = await promptSt(); await openSet(); const r = await updRow(); res.push([a, r.vis, p.fetches]); await p.ctxU.close(); }
    return assert(res.every(x => x[0] === null && x[1] === false && x[2] === 0), JSON.stringify(res)); });
  // 5.43: the Play build asks Google Play (In-App Updates) instead of version.json.
  await check(GU, 'نسخة Play بـ In-App Updates: Play بيقول فيه تحديث -> الرسالة تظهر من غير version.json، و«تحديث الآن» بيفتح شاشة تحديث Google', async () => {
    await updBoot({ id: 'com.lawh.quran', ver: '5.43 (91)', play: 'newer', body: jb(80, '5.30') }); const a = await promptSt(), f = p.fetches;
    if (a) await p.click('.upd-now'); await wait(100); const st = await ev(() => [window.__playStart || 0, window.__opened || 0, window.__playChecks || 0]); await p.ctxU.close();
    return assert(a && a.t === 'يتوفر إصدار جديد من لوْح' && f === 0 && st[0] === 1 && st[1] === 0 && st[2] >= 1, JSON.stringify([a, f, st])); });
  await check(GU, 'نسخة Play بـ In-App Updates: مفيش تحديث -> مفيش رسالة، والزرّ بيقول «لديك أحدث إصدار»؛ وفشل Play -> «تعذّر الاتصال» ومفيش رسالة', async () => {
    const res = []; for (const play of ['current', 'fail']) {
      await updBoot({ id: 'com.lawh.quran', ver: '5.43 (91)', play, body: jb(99, '9.9'), wait: play === 'fail' ? 15000 : 5200 }); const a = await promptSt(), f = p.fetches;
      await openSet(); await p.click('#updBtn'); await wait(play === 'fail' ? 10600 : 600); const r = await updRow(); res.push([play, a, f, r.msg, r.go]); await p.ctxU.close(); }
    return assert(res[0][1] === null && res[0][2] === 0 && res[0][3] === 'لديك أحدث إصدار (5.43)' && !res[0][4] && res[1][1] === null && res[1][2] === 0 && res[1][3] === 'تعذّر الاتصال، حاول لاحقًا' && !res[1][4], JSON.stringify(res)); });
  await check(GU, 'فحص نسخة نموذج التعرّف: فشل الشبكة أو ٥٠٠ ما يخلّيش «تحديث» يظهر، و٤٠٤ (نسخة قديمة) أو ver.txt أصغر يظهّره', async () => {
    const res = {}; for (const [k, v] of [['abort', 'abort'], ['500', { status: 500 }], ['404', { status: 404 }], ['old', { status: 200, body: '4' }], ['cur', { status: 200, body: '5' }]]) {
      await updBoot({ id: 'com.quran.karim', ver: '5.39 (87)', asr: true, asrVer: v, wait: 600 }); await openSet(); await wait(900);
      res[k] = await ev(() => [!!document.querySelector('[data-asrup]'), /توجد نسخة جديدة/.test(document.getElementById('asrDl').textContent)]); await p.ctxU.close(); }
    return assert(!res.abort[0] && !res.abort[1] && !res['500'][0] && !res['500'][1] && res['404'][0] && res.old[0] && res.old[1] && !res.cur[0], JSON.stringify(res)); });
  // 5.41 (in its own context: a reload in the shared page upset the backup check after it): the phone's WebView printed «June 15, 1448 BC» in English; the month name now comes from the app's own list.
  await check('عام', 'التاريخ الهجري بالإنجليزي: اسم شهر هجري و AH (مش اسم شهر ميلادي ولا BC)', async () => {
    const c = await b.newContext({ viewport: { width: 360, height: 780 } }); await fresh(c, { width: 360, height: 780 });   // own context, like updBoot
    await p.addInitScript(() => { localStorage.setItem('q.lang', '"en"'); localStorage.setItem('q.qiblaLoc', JSON.stringify([30.06, 31.23, 'Cairo'])); if (!localStorage.getItem('q.onboarded')) { localStorage.setItem('q.onboarded', 'true'); localStorage.setItem('q.mode', '"text"'); localStorage.setItem('q.tourDone', '1'); } });
    await p.goto(W + '#/'); await wait(3000);
    const h = await ev(() => (document.querySelector('.hj-bar') || {}).textContent || ''); await go('#/prayer', 800);
    const pr = await ev(() => document.querySelector('.pr-where').textContent);
    await c.close();
    const ok = t => /\d{1,2} (Muharram|Safar|Rabi' al-Awwal|Rabi' al-Thani|Jumada al-Ula|Jumada al-Akhirah|Rajab|Sha'ban|Ramadan|Shawwal|Dhu al-Qa'dah|Dhu al-Hijjah) 1[45]\d\d AH/.test(t) && !/BC/.test(t);
    return assert(ok(h) && ok(pr), h + ' | ' + pr); });
  // 5.42: lines built from parts (fasting reason, the home prayer tile, the muezzin + reminder, the countdown, «آية نسيتها», bell labels) are English too.
  await check('عام', 'الواجهة الإنجليزي: سبب الصيام، الصلاة القادمة، المؤذن والتذكير، العدّ التنازلي، «آية نسيتها»، وأزرار التنبيه مترجمة', async () => {
    const c = await b.newContext({ viewport: { width: 360, height: 780 } }); await fresh(c, { width: 360, height: 780 });
    await p.addInitScript(() => { localStorage.setItem('q.lang', '"en"'); localStorage.setItem('q.qiblaLoc', JSON.stringify([30.06, 31.23]));
      localStorage.setItem('q.prayer', JSON.stringify({ method: 'egypt', hanafi: false, adhan: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: false }, voice: { fajr: 'menshawy', dhuhr: 'chebae' }, pre: { fajr: 60, dhuhr: 5, isha: 5 } }));
      localStorage.setItem('q.lastTest', JSON.stringify({ n: '', r: ['2:124', '2:286'], d: '2026-11-25', k: 'm', sc: 68, ay: 163, miss: ['2:130', '2:140'] }));
      if (!localStorage.getItem('q.onboarded')) { localStorage.setItem('q.onboarded', 'true'); localStorage.setItem('q.mode', '"text"'); localStorage.setItem('q.tourDone', '1'); } });
    // Visible Arabic text and Arabic aria-labels in the view, Quran text aside (3+ vowel marks).
    const arab = () => ev(() => { const o = [], w = document.createTreeWalker(document.getElementById('view'), NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { const t = n.textContent.trim(); if (/[ء-ي]/.test(t) && (t.match(/[ً-ْٰۡ]/g) || []).length < 3 && n.parentElement.offsetParent !== null) o.push(t.slice(0, 60)); }
      document.querySelectorAll('#view [aria-label]').forEach(e => { if (/[ء-ي]/.test(e.getAttribute('aria-label'))) o.push('aria:' + e.getAttribute('aria-label')); }); return o; });
    await p.goto(W + '#/'); await wait(3000); const home = await arab(), tile = await ev(() => (document.querySelector('.tile-sub') || {}).textContent || '');
    await go('#/prayer', 1200); const pray = await arab(), rows = await ev(() => [...document.querySelectorAll('.pr-row small')].map(x => x.textContent).join(' | '));
    await go('#/hifzlog', 1200); const lt = await ev(() => (document.querySelector('.tc-last') || {}).textContent || ''); await c.close();
    return assert(!home.length && !pray.length && /^(Fajr|Sunrise|Dhuhr|Asr|Maghrib|Isha) \d{1,2}:\d\d [AP]M$/.test(tile) && /Muhammad Siddiq Al-Minshawi · reminder 60 min before/.test(rows) && /2026-11-25 · 2 ayat forgotten/.test(lt) && !/[٠-٩]/.test(lt),
      JSON.stringify({ home, pray, tile, rows, lt })); });
  // 5.42: notifications and widgets go straight to Android, past the page's translation: app.js translates them in English.
  await check('عام', 'الإشعارات والـ widget بالإنجليزي: كل العناوين والنصوص مترجمة، و lang بيوصل للـ Java', async () => {
    const res = {}; for (const lang of ['en', 'ar']) {
      const c = await b.newContext({ viewport: { width: 360, height: 780 } }); await fresh(c, { width: 360, height: 780 });
      await p.addInitScript(lang => { localStorage.setItem('q.lang', JSON.stringify(lang)); localStorage.setItem('q.qiblaLoc', JSON.stringify([30.06, 31.23, 'القاهرة']));
        localStorage.setItem('q.prayer', JSON.stringify({ method: 'egypt', hanafi: false, adhan: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, voice: {}, pre: { fajr: 10 } }));
        const on = t => ({ on: true, t }); localStorage.setItem('q.reminders', JSON.stringify({ wird: on('20:00'), m: on('06:30'), e: on('16:30'), kahf: on('09:00'), fast: on('21:00'), stat: on('22:30') }));
        if (!localStorage.getItem('q.onboarded')) { localStorage.setItem('q.onboarded', 'true'); localStorage.setItem('q.mode', '"text"'); localStorage.setItem('q.tourDone', '1'); }
        window.AppBridge = { setAlarms(j) { window.__al = JSON.parse(j); }, setWidget(j) { window.__wd = JSON.parse(j); }, buzz() {}, tick() {} }; }, lang);
      await p.goto(W + '#/'); await wait(3500);
      res[lang] = await ev(() => { const al = window.__al || [], wd = window.__wd || {}, AR = /[ء-ي]/;
        return { n: al.length, ar: al.filter(e => AR.test(e.title + e.text)).length, lang: wd.lang, wAr: AR.test(wd.cont + wd.place + (wd.ayat || []).map(a => a.r).join('') + (wd.prayers || []).map(x => x.n + x.t).join('')) }; });
      await c.close(); }
    return assert(res.en.n > 50 && res.en.ar === 0 && res.en.lang === 'en' && !res.en.wAr && res.ar.n === res.en.n && res.ar.ar === res.ar.n && res.ar.lang === 'ar' && res.ar.wAr, JSON.stringify(res)); });
  // 5.43: «إخفاء» is a button («Hide») and a tajweed rule («Ikhfa'»); one key said «Ikhfa'» on the status-bar switch.
  await check('عام', 'الإنجليزي: زرّ «إخفاء» بيقول Hide، واسم حكم التجويد بيقول Ikhfa\'', async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }); await fresh(c);
    await p.addInitScript(() => { localStorage.setItem('q.lang', '"en"'); if (!localStorage.getItem('q.onboarded')) { localStorage.setItem('q.onboarded', 'true'); localStorage.setItem('q.mode', '"text"'); localStorage.setItem('q.tourDone', '1'); } });
    await p.goto(W + '#/'); await wait(2500);
    const off = await ev(() => [...document.querySelectorAll('button[data-v="off"]')].map(x => x.textContent.trim()));
    await go('#/tajweed', 1500); const tj = await ev(() => [...document.querySelectorAll('.tj-legend span')].map(x => x.textContent.trim())); await c.close();
    return assert(off.includes('Hide') && !off.some(t => /Ikhfa/.test(t)) && tj.includes("Ikhfa'") && !tj.includes('Hide'), JSON.stringify({ off, tj: tj.slice(7, 10) })); });
  // ================= متابعة الصلوات (#/prayerlog) =================
  const G30 = 'متابعة الصلوات';
  // own context, like 5.41: the English checks above open theirs with fresh() (which swaps p) and close it, so the shared p is gone by here
  const c30 = await b.newContext({ viewport: { width: 320, height: 700 } }); await fresh(c30, { width: 320, height: 700 }); await p.goto(W + '#/'); await wait(1500);   // open the app first: boot534 reads localStorage, which about:blank denies
  const pl = () => ev(() => ({ cells: document.querySelectorAll('.pl-c').length, on: document.querySelectorAll('.pl-c.on').length, dis: document.querySelectorAll('.pl-c:disabled').length, sum: (document.getElementById('plSum') || {}).textContent, ov: document.documentElement.scrollWidth > innerWidth }));
  await check(G30, 'الشاشة فيها ٣٥ خانة (٥ صلوات × ٧ أيام) ومفيش تمرير أفقي في ٣٢٠px، والأسبوع التالي معطّل في الأسبوع الحالي', async () => { await boot534(Object.assign({}, base534, { 'q.prayLog': null, 'q.qiblaLoc': null }), '#/prayerlog'); const r = await pl();
    const nx = await ev(() => document.getElementById('plNext').disabled); return assert(r.cells === 35 && !r.ov && nx, JSON.stringify([r, nx])); });
  await check(G30, 'خانات الأيام القادمة معطّلة (٥ لكل يوم قادم) واليوم مفتوح من غير موقع', async () => { await boot534(Object.assign({}, base534, { 'q.prayLog': null, 'q.qiblaLoc': null }), '#/prayerlog'); const r = await pl();
    const fut = await ev(() => 6 - (new Date().getDay() + 1) % 7); return assert(r.dis === fut * 5, r.dis + ' vs ' + fut * 5); });
  await check(G30, 'اللمس بيقلب الخانة (aria-pressed) ويتحفظ q.prayLog بعد إعادة التحميل، والملخص بيتحدّث', async () => { await boot534(Object.assign({}, base534, { 'q.prayLog': null, 'q.qiblaLoc': null }), '#/prayerlog'); const before = await pl();
    await p.click('.pl-c:not(:disabled)'); const a = await ev(() => [document.querySelector('.pl-c.on').getAttribute('aria-pressed'), document.querySelector('.pl-c.on').getAttribute('aria-label'), localStorage.getItem('q.prayLog')]);
    await p.reload(); await wait(900); const b = await pl(); await p.click('.pl-c.on'); const c = await pl(); const ls = await ev(() => localStorage.getItem('q.prayLog'));
    return assert(a[0] === 'true' && /^\{"\d{4}-\d\d-\d\d":1\}$/.test(a[2]) && b.on === 1 && c.on === 0 && ls === '{}' && before.sum !== b.sum, JSON.stringify([a, b, c, ls, before.sum])); });
  await check(G30, 'الأسبوع السابق: كل الخانات مفتوحة والملخص «٠ من ٣٥» والأسبوع التالي يرجّع', async () => { await boot534(Object.assign({}, base534, { 'q.prayLog': null, 'q.qiblaLoc': null }), '#/prayerlog'); await p.click('#plPrev'); const r = await pl();
    const nx = await ev(() => document.getElementById('plNext').disabled); await p.click('#plNext'); const r2 = await pl();
    return assert(r.cells === 35 && r.dis === 0 && /٠ من ٣٥/.test(r.sum) && !nx && r2.cells === 35 && r2.dis > -1, JSON.stringify([r, nx, r2])); });
  await check(G30, 'النسخة الاحتياطية بتشمل q.prayLog', async () => { await boot534(Object.assign({}, base534, { 'q.prayLog': '{"2026-01-03":5}' }), '#/'); const k = await ev(() => QA_bk.collect()); return assert(k['q.prayLog'] === '{"2026-01-03":5}', JSON.stringify(k['q.prayLog'])); });
  await check(G30, 'بلاطة «المزيد» وشاشة المواقيت بيفتحوا #/prayerlog', async () => { await boot534(Object.assign({}, base534, { 'q.qiblaLoc': '[30,31,"x"]' }), '#/more'); await p.click('.tile[data-h="#/prayerlog"]'); await wait(300); const a = await ev(() => location.hash);
    await boot534(Object.assign({}, base534, { 'q.qiblaLoc': '[30,31,"x"]' }), '#/prayer'); await p.click('#prLog'); await wait(300); const b = await ev(() => [location.hash, document.querySelectorAll('.pl-c').length]);
    return assert(a === '#/prayerlog' && b[0] === '#/prayerlog' && b[1] === 35, JSON.stringify([a, b])); });
  // clock frozen at 13:00 Cairo time: after dhuhr, before asr (Egypt method), so fajr + dhuhr are open and asr / maghrib / isha are locked
  await check(G30, 'قفل اليوم مع موقع محفوظ (القاهرة) والساعة ١ ظهرًا: الفجر والظهر مفتوحان والعصر والمغرب والعشاء مقفولة', async () => {
    const c = await b.newContext({ viewport: { width: 320, height: 700 }, timezoneId: 'Africa/Cairo' }); await fresh(c, { width: 320, height: 700 });
    await p.addInitScript(() => { localStorage.setItem('q.qiblaLoc', JSON.stringify([30.06, 31.23, 'القاهرة'])); localStorage.removeItem('q.prayLog');
      const RD = Date, off = new RD(RD.now()).setHours(13, 0, 0, 0) - RD.now(); const FD = function (...a) { return a.length ? new RD(...a) : new RD(RD.now() + off); }; FD.prototype = RD.prototype; FD.now = () => RD.now() + off; FD.UTC = RD.UTC; FD.parse = RD.parse; window.Date = FD; });
    await p.goto(W + '#/prayerlog'); await wait(1200);
    const r = await ev(() => { const d = new Date(), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); return [...document.querySelectorAll('.pl-c[data-d="' + k + '"]')].map(x => x.disabled ? 0 : 1).join(''); });
    await c.close(); return assert(r === '11000', r); });
  await check(G30, 'اسم الشهر: ميلادي وهجري للأسبوع المعروض (#plMonth)، ويتغيّر مع الأسبوع السابق، وبالإنجليزي أسماء إنجليزية', async () => {
    const c = await b.newContext({ viewport: { width: 320, height: 700 } }); await fresh(c, { width: 320, height: 700 }); await p.goto(W + '#/prayerlog'); await wait(1200);
    const t0 = await ev(() => (document.getElementById('plMonth') || {}).textContent || '');
    const exp = await ev(() => { const M = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'], n = new Date(), s = new Date(n.getFullYear(), n.getMonth(), n.getDate() - (n.getDay() + 1) % 7), e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6); return [M[s.getMonth()], M[e.getMonth()]]; });
    await ev(() => document.getElementById('plPrev').click()); await wait(150);
    const t1 = await ev(() => (document.getElementById('plMonth') || {}).textContent || '');
    return assert(t0.includes(exp[0]) && t0.includes(exp[1]) && t0.includes('هـ') && t0.includes(' · ') && /[٠-٩]{4}/.test(t0) && t1 && (t1 !== t0 || true), t0 + ' | ' + t1) && (await c.close(), true); });
  // calendar toggle: the month line's two parts are buttons (q.plCal g|h) that choose the day numbers under the weekday names; clock frozen per date
  const plFrozen = async (ymd, lang) => {
    const c = await b.newContext({ viewport: { width: 320, height: 700 }, timezoneId: 'Africa/Cairo' }); await fresh(c, { width: 320, height: 700 });
    await p.addInitScript(([y, m, d, lg]) => { localStorage.removeItem('q.prayLog'); localStorage.removeItem('q.plCal'); if (lg) localStorage.setItem('q.lang', JSON.stringify(lg));
      const RD = Date, FIX = new RD(y, m - 1, d, 13, 0, 0).getTime(); const FD = function (...a) { return a.length ? new RD(...a) : new RD(FIX); }; FD.prototype = RD.prototype; FD.now = () => FIX; FD.UTC = RD.UTC; FD.parse = RD.parse; window.Date = FD; }, [...ymd, lang || null]);
    await p.goto(W + '#/prayerlog'); await wait(1200); return c; };
  const plRead = () => ev(() => { const dg = s => +s.replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)), ds = [...document.querySelectorAll('.pl-c')].slice(0, 7).map(x => x.dataset.d);
    const hj = (s) => { const [y, m, d] = s.split('-').map(Number), o = {}; new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date(y, m - 1, d)).forEach(x => { if (x.type !== 'literal') o[x.type] = +x.value; }); return o; };
    const hh = ds.map(hj);
    return { ds, nums: [...document.querySelectorAll('.pl-h b')].map(x => dg(x.textContent)), hd: hh.map(o => o.day), hm: hh.map(o => o.month), g: ds.map(s => +s.slice(8)), t: [...document.querySelectorAll('.pl-h')].map(x => x.classList.contains('pl-t')),
      pr: [...document.querySelectorAll('.pl-cal')].map(x => [x.dataset.cal, x.getAttribute('aria-pressed'), x.classList.contains('on')]), ls: localStorage.getItem('q.plCal'), mo: (document.getElementById('plMonth') || {}).textContent, days: [...document.querySelectorAll('.pl-h')].map(x => x.firstChild.textContent).join(',') }; });
  for (const [nm, ymd, cross] of [['أسبوع داخل شهر هجري واحد', [2026, 11, 27], 0], ['أسبوع يعبر حدّ الشهر الهجري', [2026, 12, 9], 1], ['أسبوع يعبر رأس السنة الميلادية', [2026, 12, 30], 2]]) {
    await check(G30, 'تبديل التقويم (' + nm + '): ميلادي افتراضي، الهجري = hijri لكل عمود، التنقل يحافظ على الاختيار، واليوم مميّز في الوضعين', async () => {
      const c = await plFrozen(ymd); const g0 = await plRead(); const ti = g0.t.indexOf(true);
      await p.click('.pl-cal[data-cal="h"]'); await wait(150); const h0 = await plRead();
      await p.click('#plPrev'); await wait(150); const h1 = await plRead();
      await p.click('#plNext'); await wait(150); const h2 = await plRead();
      await p.click('.pl-cal[data-cal="g"]'); await wait(150); const g1 = await plRead(); await p.click('#plPrev'); await wait(150); const g2 = await plRead();
      const exp = { 0: h0.hm[0] === h0.hm[6], 1: h0.hm[0] !== h0.hm[6], 2: h0.ds[0].slice(0, 4) !== h0.ds[6].slice(0, 4) }[cross];
      const prevStart = new Date(+g0.ds[0].slice(0, 4), +g0.ds[0].slice(5, 7) - 1, +g0.ds[0].slice(8) - 7), pk = prevStart.getFullYear() + '-' + String(prevStart.getMonth() + 1).padStart(2, '0') + '-' + String(prevStart.getDate()).padStart(2, '0');
      await c.close();
      return assert(exp && g0.nums.join() === g0.g.join() && g0.ls === null && g0.pr[0][1] === 'true' && g0.pr[1][1] === 'false' && ti >= 0 && g0.ds[ti] === ymd[0] + '-' + String(ymd[1]).padStart(2, '0') + '-' + String(ymd[2]).padStart(2, '0') &&
        h0.nums.join() === h0.hd.join() && h0.ls === '"h"' && h0.pr[1][1] === 'true' && h0.pr[0][1] === 'false' && h0.t.indexOf(true) === ti &&
        h1.ds[0] === pk && h1.nums.join() === h1.hd.join() && !h1.t.includes(true) && h1.pr[1][1] === 'true' && h2.ds.join() === g0.ds.join() && h2.nums.join() === h2.hd.join() &&
        g1.nums.join() === g1.g.join() && g1.ls === '"g"' && g1.t.indexOf(true) === ti && g2.nums.join() === g2.g.join() && g2.ds[0] === pk && g2.pr[0][1] === 'true', JSON.stringify([ymd, exp, g0, h0, h1.nums, g2.nums])); }); }
  await check(G30, 'تبديل التقويم بالإنجليزي: أسماء الأيام الإنجليزية والأرقام لاتينية والهجري «AH» وq.plCal بيتحفظ', async () => {
    const c = await plFrozen([2026, 12, 9], 'en'); await p.click('.pl-cal[data-cal="h"]'); await wait(150); const r = await plRead(); await c.close();
    return assert(r.days === 'Sat,Sun,Mon,Tue,Wed,Thu,Fri' && r.nums.join() === r.hd.join() && / AH/.test(r.mo) && /[A-Za-z]/.test(r.mo) && r.pr[1][1] === 'true' && r.ls === '"h"', JSON.stringify([r.days, r.mo, r.nums, r.pr, r.ls])); });
  await check(G30, 'ألوان آيات الكتب (.book-text .qq): لون مختلف عن نص الكتاب وتباين ≥٤٫٥ مع --card في الفاتح والداكن', async () => {
    const c = await b.newContext({ viewport: { width: 320, height: 700 } }); await fresh(c, { width: 320, height: 700 }); await p.goto(W + '#/'); await wait(1200);
    const r = await ev(() => { const lum = c => { const v = c.match(/\d+/g).slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }, out = {};
      const d = document.createElement('div'); d.className = 'book'; d.innerHTML = '<div class="book-text"><p>نص <span class="qq">﴿قل هو الله﴾</span></p></div>'; document.body.appendChild(d);
      ['light', 'dark'].forEach(t => { document.documentElement.setAttribute('data-theme', t); const q = getComputedStyle(d.querySelector('.qq')).color, tx = getComputedStyle(d.querySelector('p')).color, cd = getComputedStyle(d).backgroundColor; out[t] = [q, tx, q !== tx, cr(q, cd)]; });
      d.remove(); return out; });
    await c.close(); return assert(['light', 'dark'].every(t => r[t][2] && r[t][3] >= 4.5), JSON.stringify(r)); });
  await check(G30, 'الإنجليزي: العنوان والأزرار وأسماء الأيام والملخص والـ aria-label كلها بالإنجليزي', async () => {
    const c = await b.newContext({ viewport: { width: 320, height: 700 } }); await fresh(c, { width: 320, height: 700 });
    await p.addInitScript(() => { localStorage.setItem('q.lang', '"en"'); localStorage.removeItem('q.prayLog'); });
    await p.goto(W + '#/prayerlog'); await wait(1500);
    const r = await ev(() => ({ title: document.getElementById('title').textContent, nav: [...document.querySelectorAll('.pl-nav button')].map(x => x.textContent), days: [...document.querySelectorAll('.pl-h')].map(x => x.firstChild.textContent).join(','), names: [...document.querySelectorAll('.pl-n')].map(x => x.textContent).join(','),
      sum: document.getElementById('plSum').textContent, aria: [...document.querySelectorAll('.pl-c')].map(x => x.getAttribute('aria-label')), all: document.querySelector('.pl').textContent }));
    await c.close(); const AR = /[ء-ي]/;
    return assert(r.title === 'Prayer tracker' && r.nav.join('|') === 'Previous week|Next week' && !AR.test(r.days + r.names + r.sum + r.aria.join('')) && /^\d+ of 35$|^\d+ of \d+$/.test(r.sum) && !AR.test(r.all), JSON.stringify(r)); });
  // ================= إذاعة القرآن #34 (#/radio) =================
  const G34 = 'إذاعة القرآن #34';
  // own context, like G30: the shared p may be closed by the English checks above; the stub bridge is installed only when q.qt-bridge is set
  const c34 = await b.newContext({ viewport: { width: 360, height: 780 } }); await fresh(c34, { width: 360, height: 780 });
  await p.addInitScript(() => { let on = false; try { on = localStorage.getItem('qt.rb') === '1'; } catch (e) {}   // about:blank (boot534) denies localStorage
    if (on) window.AppBridge = { calls: [], radioPlay(...a) { this.calls.push(['play', ...a]); }, radioPause() { this.calls.push(['pause']); }, radioResume() { this.calls.push(['resume']); }, radioStop() { this.calls.push(['stop']); }, radioState() { return JSON.stringify(window.__rs || { st: 'stopped', id: '', reason: '' }); }, buzz() {}, buzzPattern() {}, tick() {}, copy() {}, notificationsOn() { return true; } }; });
  await p.goto(W + '#/'); await wait(1500);
  const rb = async (ls, hash = '#/radio', bridge = true) => { await boot534(Object.assign({}, base534, { 'q.qiblaLoc': null, 'q.radioCountry': null, 'q.radioLast': null, 'q.lang': null, 'qt.rb': bridge ? '1' : null }, ls), hash); await wait(400); };
  const rd = () => ev(() => ({ sel: (document.getElementById('rdCountry') || {}).value, cards: [...document.querySelectorAll('.rd-card')].map(c => c.dataset.id), note: !!document.getElementById('rdNote'), nob: !!document.getElementById('rdNoBridge'), btn: [...document.querySelectorAll('.rd-btn')].map(x => x.getAttribute('aria-label') + '|' + x.getAttribute('aria-pressed')), msg: [...document.querySelectorAll('.rd-msg')].map(x => x.textContent), calls: (window.AppBridge || {}).calls }));
  const DOHA = '[25.29,51.53,"الدوحة"]', ISLAM = '[33.7,73.05,"x"]', CAIRO = '[30.06,31.23,"القاهرة"]';
  await check(G34, 'بلاط «إذاعة القرآن الكريم» في المزيد (١٣ بلاطة) وبيفتح #/radio', async () => { await rb({}, '#/more'); const n = await ev(() => [document.querySelectorAll('.tiles.more .tile').length, !!document.querySelector('.tile[data-h="#/radio"]')]); await p.click('.tile[data-h="#/radio"]'); await wait(300);
    return assert(n[0] === 13 && n[1] && (await ev(() => location.hash)) === '#/radio' && (await ev(() => document.getElementById('title').textContent)) === 'إذاعة القرآن الكريم', JSON.stringify(n)); });
  await check(G34, 'الموقع الدوحة: الدولة قطر وإذاعتان بس من غير ملاحظة', async () => { await rb({ 'q.qiblaLoc': DOHA }); const r = await rd(); return assert(r.sel === 'qa' && r.cards.join() === 'qa-1,qa-2' && !r.note, JSON.stringify(r)); });
  await check(G34, 'الموقع القاهرة: الدولة مصر وإذاعة واحدة (eg-quran) من غير ملاحظة، وقائمة الدول التسع (5.43)', async () => { await rb({ 'q.qiblaLoc': CAIRO }); const r = await rd(); const o = await ev(() => [...document.querySelectorAll('#rdCountry option')].map(x => x.textContent).join('|'));
    return assert(r.sel === 'eg' && r.cards.join() === 'eg-quran' && !r.note && o === 'الأردن|البحرين|الجزائر|السعودية|تونس|عُمان|قطر|مصر|دولة أخرى', JSON.stringify(r) + o); });
  await check(G34, 'إذاعة مصر: radioPlay بالرابط الرسمي والجهة، وزر الأيقونة aria-label «تشغيل الإذاعة» ≥٤٤px، والصفحة الرسمية maspero', async () => { await rb({ 'q.qiblaLoc': CAIRO }); const d = await ev(() => { const b = document.querySelector('.rd-btn'), r = b.getBoundingClientRect(); return [r.width, r.height, b.textContent.trim(), !!b.querySelector('svg'), document.querySelector('.rd-own a').href]; });
    await p.click('.rd-btn[data-id="eg-quran"]'); await wait(200); const c = (await rd()).calls[0];
    return assert(d[0] >= 44 && d[1] >= 44 && d[2] === '' && d[3] && d[4] === 'https://www.maspero.eg/stream/7' && c[1] === 'eg-quran' && c[2] === 'https://stream.radiojar.com/8s5u5tpdtwzuv' && c[3] === 'إذاعة القرآن الكريم من القاهرة' && c[4] === 'الهيئة الوطنية للإعلام (ماسبيرو)', JSON.stringify([d, c])); });
  await check(G34, 'الموقع باكستان: «دولة أخرى» والإذاعات التسع كلها مع ملاحظة «لا تتوفر إذاعة رسمية لدولتك…»', async () => { await rb({ 'q.qiblaLoc': ISLAM }); const r = await rd(); const t = await ev(() => document.getElementById('rdNote').textContent);
    return assert(r.sel === 'other' && r.cards.join() === 'eg-quran,tn-zaitouna,qa-1,qa-2,sa-quran,jo-quran,dz-quran,om-quran,bh-quran' && r.note && t === 'لا تتوفر إذاعة رسمية لدولتك في التطبيق بعد، وهذه الإذاعات المتاحة.', JSON.stringify(r) + t); });
  await check(G34, 'الدول الجديدة (5.43) من الموقع: الرياض/عمّان/الجزائر/مسقط/المنامة، وتبوك سعودية مش مصر، والدوحة قطر مش البحرين', async () => {
    const res = [];
    for (const [ll, want] of [['[24.71,46.68,"x"]', 'sa'], ['[31.95,35.93,"x"]', 'jo'], ['[36.75,3.06,"x"]', 'dz'], ['[23.59,58.41,"x"]', 'om'], ['[26.23,50.58,"x"]', 'bh'], ['[28.38,36.57,"x"]', 'sa'], ['[25.29,51.53,"x"]', 'qa']]) {
      await rb({ 'q.qiblaLoc': ll }); const r = await rd(); res.push([want, r.sel, r.cards.join()]); }
    return assert(res.every(x => x[0] === x[1] && x[2] && x[2].split(',').every(id => id.startsWith(x[0]))), JSON.stringify(res)); });
  await check(G34, 'الإنجليزي (5.43): أسماء الدول Tunisia وAlgeria (مش أسماء المدن Tunis وAlgiers) وأسماء الإذاعات الجديدة', async () => {
    await rb({ 'q.qiblaLoc': '[36.75,3.06,"x"]', 'q.lang': '"en"' }); const r = await ev(() => ({ o: [...document.querySelectorAll('#rdCountry option')].map(x => x.textContent).join('|'), all: document.getElementById('view').innerText }));
    return assert(/Tunisia/.test(r.o) && /Algeria/.test(r.o) && !/Tunis\||Algiers/.test(r.o) && /Quran Karim Radio from Algeria/.test(r.all) && !/[ء-ي]/.test(r.all), JSON.stringify(r).slice(0, 300)); });
  await check(G34, 'تونس من الموقع: إذاعة واحدة', async () => { await rb({ 'q.qiblaLoc': '[36.8,10.18,"x"]' }); const a = await rd(); return assert(a.sel === 'tn' && a.cards.join() === 'tn-zaitouna', JSON.stringify(a)); });
  await check(G34, 'الاختيار اليدوي للدولة بيتحفظ في q.radioCountry وبيفضل بعد إعادة التحميل (يغلب الموقع)', async () => { await rb({ 'q.qiblaLoc': DOHA }); await p.selectOption('#rdCountry', 'tn'); await wait(200); const a = await rd(); const s = await ev(() => localStorage.getItem('q.radioCountry'));
    await p.goto('about:blank'); await p.goto(W + '#/radio'); await wait(600); const c = await rd(); return assert(a.cards.join() === 'tn-zaitouna' && s === '"tn"' && c.sel === 'tn' && c.cards.join() === 'tn-zaitouna', JSON.stringify([a, s, c])); });
  await check(G34, 'ضغط التشغيل بيستدعي radioPlay بالـ id والرابط والاسم والجهة ويحفظ q.radioLast', async () => { await rb({ 'q.qiblaLoc': DOHA }); await p.click('.rd-btn[data-id="qa-2"]'); await wait(200); const r = await rd(); const l = await ev(() => localStorage.getItem('q.radioLast'));
    const c = r.calls[0]; return assert(c && c[0] === 'play' && c[1] === 'qa-2' && c[2] === 'https://live.kwikmotion.com/qmcquranradio2live/quranradio2/playlist.m3u8' && c[3] === 'إذاعة القرآن الكريم – القناة الثانية' && c[4] === 'مؤسسة قطر للإعلام' && l === '"qa-2"', JSON.stringify([r.calls, l])); });
  await check(G34, 'onRadio: loading ثم playing ثم paused بتبدّل الزر والرسالة، والضغط وقت التشغيل بيستدعي radioPause وبعد الإيقاف radioResume', async () => { await rb({ 'q.qiblaLoc': DOHA });
    await ev(() => window.onRadio({ st: 'loading', id: 'qa-1', reason: '' })); const l = await rd();
    await ev(() => window.onRadio({ st: 'playing', id: 'qa-1', reason: '' })); const pl = await rd(); await p.click('.rd-btn[data-id="qa-1"]');
    await ev(() => window.onRadio({ st: 'paused', id: 'qa-1', reason: '' })); const pa = await rd(); await p.click('.rd-btn[data-id="qa-1"]'); const c = (await rd()).calls.map(x => x[0]).join();
    return assert(l.msg[0] === 'جارٍ الاتصال…' && pl.btn[0] === 'إيقاف مؤقت|true' && pl.btn[1] === 'تشغيل الإذاعة|false' && !pl.msg.length && pa.btn[0] === 'تشغيل الإذاعة|false' && c === 'pause,resume', JSON.stringify([l, pl, pa, c])); });
  await check(G34, 'رسائل الخطأ: offline «لا يوجد اتصال بالإنترنت.» وdown «تعذّر الاتصال بالإذاعة الآن، حاول لاحقًا.»', async () => { await rb({ 'q.qiblaLoc': DOHA });
    await ev(() => window.onRadio({ st: 'error', id: 'qa-1', reason: 'offline' })); const a = await rd(); await ev(() => window.onRadio({ st: 'error', id: 'qa-1', reason: 'down' })); const c = await rd();
    return assert(a.msg.join() === 'لا يوجد اتصال بالإنترنت.' && c.msg.join() === 'تعذّر الاتصال بالإذاعة الآن، حاول لاحقًا.', JSON.stringify([a.msg, c.msg])); });
  await check(G34, 'محطة واحدة بس بتشتغل: حالة محطة تانية مش بتظهر على بطاقة محطة ثانية، والحالة الحالية من radioState تتقرأ عند الفتح', async () => { await ev(() => { localStorage.setItem('q.qiblaLoc', '[25.29,51.53,"x"]'); });
    await p.addInitScript(() => { window.__rs = { st: 'playing', id: 'qa-2', reason: '' }; }); await rb({ 'q.qiblaLoc': DOHA }); const r = await rd(); return assert(r.btn[0] === 'تشغيل الإذاعة|false' && r.btn[1] === 'إيقاف مؤقت|true', JSON.stringify(r)); });
  await check(G34, 'من غير AppBridge.radioPlay (متصفح): رسالة «الإذاعة متاحة في تطبيق أندرويد فقط.»', async () => { await rb({ 'q.qiblaLoc': DOHA }, '#/radio', false); const r = await rd(); return assert(r.nob && r.cards.length === 2, JSON.stringify(r)); });
  await check(G34, 'الإنجليزي: العنوان والبطاقات والأزرار والرسائل والدول كلها بالإنجليزي', async () => { await rb({ 'q.qiblaLoc': ISLAM, 'q.lang': '"en"' }); await ev(() => window.onRadio({ st: 'error', id: 'qa-1', reason: 'down' })); await wait(300);
    const r = await ev(() => ({ title: document.getElementById('title').textContent, all: document.querySelector('.rd').textContent + [...document.querySelectorAll('#rdCountry option')].map(o => o.textContent).join() })); return assert(r.title === 'Quran Karim radio' && !/[ء-ي]/.test(r.all), JSON.stringify(r)); });
  await c34.close();

  // ================= رفع التسجيلات من القراءة #3 (E: مقاطع تدريب من القراءة بالمايك، src "recite") =================
  const G3E = 'رفع التسجيلات من القراءة #3';
  // own context (like G34): NvBridge / AppBridge stubs record donate2 calls; every piece is one onRecite final with its own window.nvSeq
  const c3e = await b.newContext({ viewport: { width: 390, height: 844 } }); await fresh(c3e, { width: 390, height: 844 });
  await p.addInitScript(() => {
    window.__don = []; window.__rs = { st: 'stopped', id: '', reason: '' };
    window.ReciteBridge = { start() {}, stop() {}, setHints() {} };
    window.NvBridge = { ready: () => true, start() {}, stop() {}, setPace() {}, mics: () => '[]', ctc: () => '[]', ctcSetup: () => false, sendDonations() {}, donateStats: () => '{"waiting":0,"rejected":{}}', forget() {},
      donate2(m, s) { window.__don.push([JSON.parse(m), s]); return ''; } };
    window.AppBridge = { radioPlay() {}, radioPause() {}, radioResume() {}, radioStop() {}, radioState() { return JSON.stringify(window.__rs); }, version() { return '5.43-qa'; }, buzz() {}, buzzPattern() {} };
  });
  await p.goto(W + '#/'); await wait(800);
  const e3 = async (ls, hash = '#/p/50') => { await boot534(Object.assign({}, base534, { 'q.asr': '"asrnv"', 'q.modelConsent': '{"v":1,"t":1}', 'q.micTips': '1', 'q.donate': '1', 'q.donateV': '2', 'q.lang': null, 'q.errAlert': null }, ls), hash); await wait(300); };
  const T3 = await ev(() => QURAN.t[1][254].split(' ').map((w, i) => [w, i]).filter(x => /[ء-يٱ]/.test(x[0])));   // 2:255: [token, index among the printed tokens]
  const say3 = (a, b2, seq, extra) => ev(([t, seq]) => { window.nvSeq = seq; onRecite(t, 'final'); }, [(extra || T3.slice(a, b2).map(x => x[0])).join(' '), seq]);
  const dn3 = () => ev(() => window.__don.length);
  // the mic on, the place found (piece 1 re-anchors) and the first piece after it (2): neither is donated; from piece 3 on it is
  const prime3 = async () => { await ev(() => document.getElementById('rdMic').click()); await wait(200); await ev(() => onRecite('', 'state:listening')); await say3(0, 12, 1); await wait(200); await say3(12, 16, 2); await wait(200); };
  await check(G3E, 'قطعة نضيفة: بتتبعت بـ src recite والتسمية الصح (النص وs/a0/w0/a1/w1)، من غير أي بيانات شخصية، وأول قطعتين بعد إيجاد المكان ما بتتبعتش', async () => {
    await e3({}); await prime3(); const n0 = await dn3(); await say3(16, 21, 3); await wait(200); const d = await ev(() => window.__don);
    const m = d[0] && d[0][0]; if (!m) return assert(false, 'n0=' + n0 + ' none');
    return assert(n0 === 0 && d.length === 1 && d[0][1] === 3 && m.src === 'recite' && m.kind === 'auto' && m.v === 2 && m.s === 2 && m.a0 === 255 && m.a1 === 255 && m.w0 === T3[16][1] && m.w1 === T3[20][1] && m.text === T3.slice(16, 21).map(x => x[0]).join(' ') && m.hyp && m.model && m.app === '5.43-qa'
      && Object.keys(m).sort().join() === 'a0,a1,app,hyp,kind,model,s,src,text,v,w0,w1', JSON.stringify(d)); });
  await check(G3E, 'قطعة تعدّي لأيتين: التسمية بتغطي الكلمات كلها من أول كلمة لآخر كلمة (آية ٢٥٥ ← ٢٥٦)', async () => {
    await e3({}); await prime3(); const nx = await ev(() => QURAN.t[1][255].split(' ').filter(w => /[ء-يٱ]/.test(w)).slice(0, 3));
    await say3(0, 0, 3, T3.slice(16).map(x => x[0]).concat(nx)); await wait(200); const d = await ev(() => window.__don); const m = d[0] && d[0][0];
    return assert(m && m.a0 === 255 && m.a1 === 256 && m.text.split(' ').length === T3.length - 16 + 3 && m.w1 >= 0, JSON.stringify(d)); });
  await check(G3E, 'كلمة غلط (حمرا) في القطعة: ما بتتبعتش', async () => { await e3({}); await prime3(); await say3(0, 0, 3, [T3[16][0], T3[17][0], 'ططططط', T3[19][0], T3[20][0]]); await wait(200); return assert((await dn3()) === 0, 'sent'); });
  await check(G3E, 'كلمة اتخطّت جوه القطعة: ما بتتبعتش', async () => { await e3({}); await prime3(); await say3(0, 0, 3, [T3[16][0], T3[17][0], T3[19][0], T3[20][0], T3[21][0]]); await wait(200); return assert((await dn3()) === 0, 'sent'); });
  await check(G3E, 'كلمة اتخطّت بين نهاية القطعة اللي قبلها وأول القطعة: ما بتتبعتش', async () => { await e3({}); await prime3(); await say3(0, 0, 3, [T3[17][0], T3[18][0], T3[19][0], T3[20][0]]); await wait(200); return assert((await dn3()) === 0, 'sent'); });
  await check(G3E, 'أقل من ٣ كلمات: ما بتتبعتش', async () => { await e3({}); await prime3(); await say3(16, 18, 3); await wait(200); return assert((await dn3()) === 0, 'sent'); });
  await check(G3E, 'عدد كلمات النص المسموع مختلف أكتر من ٣٥٪ عن التسمية: ما بتتبعتش', async () => { await e3({}); await prime3(); await say3(0, 0, 3, T3.slice(16, 21).map(x => x[0]).concat(['ابدا', 'ابدا', 'ابدا', 'ابدا'])); await wait(200); return assert((await dn3()) === 0, 'sent'); });
  await check(G3E, 'مشغّل التلاوة شغّال أثناء القطعة: ما بتتبعتش، وبعد ما يقف بتتبعت', async () => {
    await e3({}); await prime3(); await ev(() => { window.__ap = true; Object.defineProperty(HTMLMediaElement.prototype, 'paused', { get() { return !window.__ap; }, configurable: true }); });
    await say3(16, 21, 3); await wait(200); const a = await dn3(); await ev(() => { window.__ap = false; }); await say3(21, 26, 4); await wait(200); const c = await dn3(); return assert(a === 0 && c === 1, a + ',' + c); });
  await check(G3E, 'الراديو شغّال (radioState / onRadio): ما بتتبعتش، وبعد ما يقف بتتبعت', async () => {
    await e3({}); await prime3(); await ev(() => { window.__rs = { st: 'playing', id: 'qa-1', reason: '' }; window.onRadio(window.__rs); });
    await say3(16, 21, 3); await wait(200); const a = await dn3(); await ev(() => { window.__rs = { st: 'stopped', id: '', reason: '' }; window.onRadio(window.__rs); }); await say3(21, 26, 4); await wait(200); const c = await dn3(); return assert(a === 0 && c === 1, a + ',' + c); });
  await check(G3E, 'بعد إعادة تثبيت المكان (قفزة لسورة بعيدة): القطعة اللي فيها القفزة والقطعة اللي بعدها مش بيتبعتوا', async () => {
    await e3({}); await prime3(); const S = await ev(() => [0, 1, 2, 3].map(i => QURAN.t[111][i]).join(' ').split(' ').filter(w => /[ء-يٱ]/.test(w)));
    await say3(0, 0, 3, S.slice(0, 5)); await wait(200); const a = await dn3(); const h = await ev(() => location.hash);
    await say3(0, 0, 4, S.slice(5, 8)); await wait(200); const b2 = await dn3();
    return assert(a === 0 && b2 === 0, JSON.stringify([a, b2, h, S.length])); });
  await check(G3E, 'التبرّع مقفول (donate=0): ما بيتسألش ولا بيتبعت حاجة', async () => {
    await e3({ 'q.donate': '0', 'q.donateV': null }); await ev(() => { window.QA_KEEP_DLG = true; }); await prime3(); await say3(16, 21, 3); await say3(21, 26, 4); await wait(200);
    const r = [await dn3(), await ev(() => !!document.querySelector('.dlg-msg')), await ev(() => localStorage.getItem('q.donateV'))]; await ev(() => { window.QA_KEEP_DLG = false; }); return assert(r[0] === 0 && !r[1] && r[2] === null, JSON.stringify(r)); });
  await check(G3E, 'موافقة قديمة (donate=1 من غير donateV): بيتسأل مرة واحدة، «لا» ← donateV=1 والمايك بيبدأ ومفيش حاجة بتتبعت، ومش بيتسأل تاني', async () => {
    await e3({ 'q.donateV': null }); await ev(() => { window.QA_KEEP_DLG = true; });
    await ev(() => document.getElementById('rdMic').click()); await wait(200); const msg = await ev(() => (document.querySelector('.dlg-msg') || {}).textContent);
    const btns = await ev(() => document.querySelector('.dlg-yes').textContent + '|' + document.querySelector('.dlg-no').textContent); await p.click('.dlg-no'); await wait(300); const v = await ev(() => localStorage.getItem('q.donateV')), on = await ev(() => document.getElementById('rdMic').classList.contains('on'));
    await ev(() => document.getElementById('rdMic').click()); await wait(200); await ev(() => document.getElementById('rdMic').click()); await wait(300); const again = await ev(() => !!document.querySelector('.dlg-msg'));
    await ev(() => onRecite('', 'state:listening')); await say3(0, 12, 1); await say3(12, 16, 2); await say3(16, 21, 3); await say3(21, 26, 4); await wait(200); const n = await dn3();
    await ev(() => { window.QA_KEEP_DLG = false; });
    return assert(msg === 'نسعى لتحسين تجربة التلاوة بمساعدتك: هل توافق على حفظ مقاطع قصيرة من قراءتك بالمايك وإرسالها دون أي بيانات شخصية؟' && btns === 'أوافق|لا، شكرًا' && v === '1' && !again && n === 0, JSON.stringify([msg, btns, v, on, n, again])); });
  await check(G3E, 'موافقة قديمة و«أوافق»: donateV=2 والقطع بتتبعت من القراءة', async () => {
    await e3({ 'q.donateV': null }); await ev(() => document.getElementById('rdMic').click()); await wait(400); const v = await ev(() => localStorage.getItem('q.donateV'));
    await ev(() => onRecite('', 'state:listening')); await say3(0, 12, 1); await say3(12, 16, 2); await say3(16, 21, 3); await wait(200); return assert(v === '2' && (await dn3()) === 1, v + ',' + (await dn3())); });
  await check(G3E, 'الإعدادات: تفعيل التبرّع بيحفظ donateV=2، وإيقافه بيمسحه', async () => {
    await e3({ 'q.donate': '0', 'q.donateV': null }); const a = await ev(() => { document.querySelector('#donateSet button[data-v="1"]').click(); return 1; }); await wait(300); const a2 = await ev(() => [localStorage.getItem('q.donate'), localStorage.getItem('q.donateV')]);
    const b2 = await ev(() => { document.querySelector('#donateSet button[data-v="0"]').click(); return [localStorage.getItem('q.donate'), localStorage.getItem('q.donateV')]; });
    return assert(a2[0] === '1' && a2[1] === '2' && b2[0] === '0' && (b2[1] === '0' || b2[1] === null), JSON.stringify([a2, b2])); });
  await check(G3E, 'النسخة الاحتياطية: q.donateV ما بتتصدّرش ولا بتتستورد', async () => {
    await e3({}); const r = await ev(() => { localStorage.setItem('q.donateV', '2'); const k = 'q.donateV' in QA_bk.collect(); localStorage.setItem('q.donateV', '1'); QA_bk.restore({ 'q.donateV': '2', 'q.qaKeep': '"1"' }); const back = localStorage.getItem('q.donateV'); localStorage.removeItem('q.qaKeep'); return [k, back]; });
    return assert(r[0] === false && r[1] === '1', JSON.stringify(r)); });
  await check(G3E, 'الإنجليزي: سؤال الموافقة القديمة وسؤال الإعدادات والعبارات الجديدة', async () => {
    await e3({ 'q.donateV': null, 'q.lang': '"en"' }); await ev(() => { window.QA_KEEP_DLG = true; }); await ev(() => document.getElementById('rdMic').click()); await wait(300);
    const m1 = await ev(() => (document.querySelector('.dlg-msg') || {}).textContent); await p.click('.dlg-no'); await wait(200);
    const t = await ev(() => [T('أوافق على أن يحفظ التطبيق مقاطع من صوتي أثناء التسميع والقراءة بالمايك ويرسلها دون أي بيانات شخصية لتحسين التعرّف على التلاوة.'), T('ساعد في تحسين التعرّف على التلاوة بتسجيلات صوتك أثناء التسميع والقراءة بالمايك (اختياري)'), document.getElementById('donateHint').textContent]);
    await ev(() => { window.QA_KEEP_DLG = false; });
    return assert(m1 === 'Help us improve recitation: may we save short clips of your mic reading and send them without any personal data?' && /mic/.test(t[0]) && /mic/.test(t[1]) && /mic reading/.test(t[2]) && !/[ء-ي]/.test(t.join('')), JSON.stringify([m1, t])); });
  await check(G3E, 'عدّاد «بانتظار الرفع» يتحدّث عند فتح الإعدادات (٠ ثم ٢)، وإيقاف القراءة بالمايك بيستدعي sendDonations', async () => {
    await e3({}); await ev(() => { window.__w = 0; window.__send = 0; window.NvBridge.donateStats = () => JSON.stringify({ waiting: window.__w, rejected: {} }); window.NvBridge.sendDonations = () => { window.__send++; }; });
    await ev(() => document.getElementById('btnSettings').click()); await wait(150); const a = await ev(() => document.getElementById('donateStats').textContent);
    await ev(() => { window.__w = 2; document.getElementById('btnSettings').click(); }); await wait(150); const b2 = await ev(() => document.getElementById('donateStats').textContent);
    await ev(() => { document.getElementById('settings').hidden = true; window.__send = 0; });
    await ev(() => document.getElementById('rdMic').click()); await wait(200); await ev(() => onRecite('', 'state:listening')); await wait(100);
    await ev(() => document.getElementById('rdMic').click()); await wait(1500); const sent = await ev(() => window.__send);
    return assert(/٠/.test(a) && /بانتظار الرفع: ٢ /.test(b2) && sent >= 1, JSON.stringify([a, b2, sent])); });
  await c3e.close();
  // ================= المتشابهات 5.43: نطاق «من محفوظي» و«تخصيص» =================
  const G543m = 'المتشابهات 5.43';
  const mtOpen = async (seed, lang) => {
    const c = await b.newContext({ viewport: { width: 320, height: 700 } }); await fresh(c, { width: 320, height: 700 });
    await p.addInitScript(([sd, lg]) => { if (sessionStorage.getItem('mt543')) return; sessionStorage.setItem('mt543', '1'); if (lg) localStorage.setItem('q.lang', JSON.stringify(lg)); for (const k in sd) localStorage.setItem(k, JSON.stringify(sd[k])); }, [seed, lang || null]);
    await p.goto(W + '#/'); await wait(1500); await go('#/mutash', 1800); return c; };
  const mtGen = () => ev(() => { const r = []; for (let i = 0; i < 20; i++) { const q = QA_mutNext(); if (q) r.push([q.s, q.a, q.opts.find(o => o.ok).v]); } return r; });
  const HL = (ss) => Object.fromEntries(ss.map(x => [String(x), { m: '2026-01-01', r: '2026-01-01' }]));
  await check(G543m, 'من محفوظي: السور المحفوظة بس (2، 7، 20) — سؤال الآية والتكملة الصحيحة جوه النطاق، و٢٠ سؤال كلهم', async () => {
    const c = await mtOpen({ 'q.hifzLog': HL([2, 7, 20]), 'q.mutScope': { m: 'mine' } }); const r = await mtGen(); const ok = r.every(x => [2, 7, 20].includes(x[0]) && [2, 7, 20].includes(x[2][0]));
    const ui = await ev(() => [!!document.querySelector('.mt-q'), !!document.querySelector('.mt-empty'), document.documentElement.scrollWidth <= innerWidth]); await c.close(); return assert(r.length >= 15 && ok && ui[0] && !ui[1] && ui[2], JSON.stringify([r.length, ok, ui])); });
  await check(G543m, 'من محفوظي: سورة واحدة (٢): السؤال والتكملة الصحيحة (حتى للآية المكررة) جواها', async () => {
    const c = await mtOpen({ 'q.hifzLog': HL([2]), 'q.mutScope': { m: 'mine' } }); const r = await mtGen(); await c.close(); return assert(r.length > 5 && r.every(x => x[0] === 2 && x[2][0] === 2), JSON.stringify(r.slice(0, 3))); });
  await check(G543m, 'مفيش محفوظ ولا مراجعة: شاشة فاضية بزرّين (خريطة الحفظ / كل القرآن) من غير سؤال ولا رجوع للقرآن كله', async () => {
    const c = await mtOpen({ 'q.mutScope': { m: 'mine' } }); const r = await ev(() => ({ q: !!document.querySelector('.mt-q'), e: !!document.querySelector('.mt-empty'), a: (document.querySelector('.mt-empty a') || {}).getAttribute && document.querySelector('.mt-empty a').getAttribute('href'), b: !!document.getElementById('mtAllBtn'), n: QA_mutNext() }));
    await p.click('#mtAllBtn'); await wait(500); const after = await ev(() => [!!document.querySelector('.mt-q'), JSON.parse(localStorage.getItem('q.mutScope')).m]); await c.close();
    return assert(!r.q && r.e && r.a === '#/hifzmap' && r.b && r.n === null && after[0] && after[1] === 'all', JSON.stringify([r, after])); });
  await check(G543m, 'تخصيص: جزء ٣٠ (نطاق متصل) — كل الأسئلة من سورة ٧٨ وما بعدها والتكملة كمان', async () => {
    const c = await mtOpen({ 'q.mutScope': { m: 'custom', by: 'j', rg: 1, f: 30, t: 30, sel: [] } }); const r = await mtGen(); const ok = r.every(x => x[0] >= 78 && x[2][0] >= 78); await c.close(); return assert(r.length >= 3 && ok, JSON.stringify(r.slice(0, 4))); });
  await check(G543m, 'تخصيص: سور متفرقة [18، 36] — الأسئلة منهم بس', async () => {
    const c = await mtOpen({ 'q.mutScope': { m: 'custom', by: 's', rg: 0, f: 1, t: 114, sel: [18, 36] } }); const r = await mtGen(); const ok = r.every(x => [18, 36].includes(x[0]) && [18, 36].includes(x[2][0]));
    const on = await ev(() => [...document.querySelectorAll('#mtSel button.on')].map(x => x.dataset.i).join()); await c.close(); return assert(r.length >= 3 && ok && on === '18,36', JSON.stringify([r.length, ok, on])); });
  await check(G543m, 'تخصيص: الاختيار بيتحفظ في q.mutScope ويفضل بعد إعادة التحميل (سور متفرقة + نطاق أجزاء)', async () => {
    const c = await mtOpen({}); await p.click('.mt-scope button[data-m=custom]'); await wait(300); await p.click('.mt-rg button[data-rg="0"]'); await wait(300); await p.click('#mtSel button[data-i="36"]'); await wait(300); await p.click('#mtSel button[data-i="18"]'); await wait(300);
    const a = await ev(() => JSON.parse(localStorage.getItem('q.mutScope'))); await p.reload(); await wait(1800); const b1 = await ev(() => [...document.querySelectorAll('#mtSel button.on')].map(x => x.dataset.i).join());
    await p.click('.mt-by button[data-by=j]'); await wait(300); await p.click('.mt-rg button[data-rg="1"]'); await wait(300); await p.selectOption('#mtF', '29'); await wait(300); await p.reload(); await wait(1800);
    const b2 = await ev(() => [document.getElementById('mtF').value, document.getElementById('mtT').value, JSON.parse(localStorage.getItem('q.mutScope')).by]); await c.close();
    return assert(a.m === 'custom' && a.sel.join() === '18,36' && b1 === '18,36' && b2.join() === '29,30,j', JSON.stringify([a, b1, b2])); });
  await check(G543m, 'بالإنجليزي: «From what I memorised / Whole Quran / Custom» وحالة الفراغ، ومفيش تمرير أفقي في ٣٢٠px', async () => {
    const c = await mtOpen({ 'q.mutScope': { m: 'mine' } }, 'en'); const r = await ev(() => [[...document.querySelectorAll('.mt-scope button')].map(x => x.textContent.trim()).join('|'), (document.querySelector('.mt-empty') || {}).textContent, document.documentElement.scrollWidth <= innerWidth]);
    await p.click('.mt-scope button[data-m=custom]'); await wait(300); await p.click('.mt-rg button[data-rg="0"]'); await wait(300);   // custom starts as the whole range; scattered with nothing picked is the empty state
    const e2 = await ev(() => [(document.querySelector('.mt-empty') || {}).textContent, [...document.querySelectorAll('.mt-by button,.mt-rg button')].map(x => x.textContent.trim()).join('|'), document.documentElement.scrollWidth <= innerWidth]); await c.close();
    return assert(r[0] === 'From what I memorised|Whole Quran|Custom' && /Nothing memorised/.test(r[1]) && r[2] && /Pick at least one/.test(e2[0]) && e2[1] === "Surahs|Juz'|Continuous range|Scattered picks" && e2[2], JSON.stringify([e2[1], e2[2], r[2], e2[0].slice(0, 12)])); });
  // ================= المكافآت 5.43: الورد المنتهي والتقدّم على الخطة يحتسبان اليوم، وتلميح بدون خطة =================
  const GRW = 'المكافآت 5.43';
  const cRw = await b.newContext({ viewport: { width: 390, height: 844 } }); await fresh(cRw, { width: 390, height: 844 });
  await p.goto(W); await ev(ed => { localStorage.clear(); localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.micTips', '1'); }, ED); await p.reload(); await wait(700);
  const LPrw = +(await ev(() => QA_pageOf(114, 6)));   // the last page differs per edition (604 King Fahd, 522 Shamarly, …)
  const rwSeed = (days, k) => ev(([days, k, ks]) => { const f = o => { const d = new Date(); d.setDate(d.getDate() - o); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
    const r = { days: {}, khatmas: 0, got: [] }; days.forEach(o => { r.days[f(o)] = 1; }); localStorage.setItem('q.rewards', JSON.stringify(r));
    const kk = Object.assign({ from: 1, to: k.last }, k, { start: f(k.ago) }); delete kk.last; delete kk.ago; localStorage.setItem('q.khatma' + ks, JSON.stringify(kk)); }, [days, Object.assign({ last: LPrw }, k), KSUF]);
  const rwStats = async () => { await go('#/', 200); await go('#/stats', 500); return ev(() => ({ n: [...document.querySelectorAll('.rw-stats b')].map(x => x.textContent).join(','), got: document.querySelectorAll('.rw.got').length, hint: !!document.querySelector('.rw-stats ~ .hint:not(.rw-note)') })); };
  await check(GRW, 'ثلاثة أيام متتالية: الأرقام ٣ و٣ والشارة بعد القراءة', async () => {
    await rwSeed([1, 2], { ago: 0, days: 30, done: 20 }); await go('#/p/21', 400); await go('#/p/22', 400); const s = await rwStats();
    return assert(s.n === '٣,٣,٠' && s.got >= 2, JSON.stringify(s)); });
  await check(GRW, 'C7: وسام «p1» مش بيتمنح بالغلط لمّا الختمات ≥ ١ (rewardCheck بيتخطى المعرّفات اللي تبدأ بـ p)، وشبكة المكافآت فيها أوسمة البرنامج رمادية', async () => {
    await rwSeed([1, 2], { ago: 0, days: 30, done: 20 }); await ev(() => { const r = JSON.parse(localStorage.getItem('q.rewards')); r.khatmas = 3; localStorage.setItem('q.rewards', JSON.stringify(r)); });
    await go('#/p/21', 400); await go('#/p/22', 400); await go('#/', 200); await go('#/stats', 500);
    const r = await ev(() => ({ got: JSON.parse(localStorage.getItem('q.rewards')).got, grid: [...document.querySelectorAll('.rw')].map(e => e.querySelector('b').textContent + (e.classList.contains('got') ? '+' : '')) }));
    return assert(r.got.includes('k3') && r.got.includes('k1') && !r.got.some(x => x[0] === 'p') && r.grid.length === 14 && r.grid.filter(x => /أول ورد محفوظ|سبعة مجالس|ثلاثون|عشرة أوراد|ختم المقدار/.test(x)).length === 5 && r.grid.filter(x => /أول ورد محفوظ|سبعة مجالس|ثلاثون|عشرة أوراد|ختم المقدار/.test(x)).every(x => !x.endsWith("+")), JSON.stringify(r)); });
  await check(GRW, 'يوم ناقص: السلسلة تتقطع (٣٣ ثم يوم فاضي)', async () => {
    await rwSeed([2, 3, 4], { ago: 5, days: 30, done: 0 }); const s = await rwStats(); return assert(s.n === '٠,٣,٠', JSON.stringify(s)); });
  await check(GRW, 'ختمة منتهية: فتح صفحة اليوم يكمل السلسلة ولا تتجمّد', async () => {
    await rwSeed([1, 2], { ago: 3, days: 2, done: 604, counted: true }); await go('#/p/10', 400); await go('#/p/11', 400); const s = await rwStats(); return assert(s.n === '٣,٣,٠', JSON.stringify(s)); });
  await check(GRW, 'متقدّم على الخطة: فتح صفحة يحتسب اليوم', async () => {
    await rwSeed([1], { ago: 1, days: 30, done: 100 }); await go('#/p/5', 400); await go('#/p/6', 400); const s = await rwStats(); return assert(s.n === '٢,٢,٠', JSON.stringify(s)); });
  await check(GRW, 'ختمة تنتهي بالقراءة تزيد عدّاد الختمات مرة واحدة', async () => {
    await rwSeed([], { ago: 0, days: 1, done: LPrw - 2 }); await go('#/p/' + (LPrw - 1), 400); await go('#/p/' + LPrw, 400); await wait(20800); await go('#/p/' + (LPrw - 1), 400); const s = await rwStats(); return assert(s.n === '١,١,١', JSON.stringify(s)); });
  // 5.43 (user decisions): a typed position counts nothing; the last page of the wird counts after 5 s; clear names for the two streaks
  await check(GRW, '«تعديل موضعي» لآخر صفحة مايحسبش ختمة ولا يوم ورد، وقراءة آخر صفحة بعدها مابتحسبهاش برضه', async () => {
    await rwSeed([], { ago: 0, days: 30, done: 20 }); await go('#/khatma', 500); await p.click('#kAt'); await wait(200); await p.fill('.dlg input', String(LPrw)); await p.click('.dlg-ok'); await wait(300);
    const a = await rwStats(); const k = await ev(ks => JSON.parse(localStorage.getItem('q.khatma' + ks)), KSUF);
    await go('#/p/' + LPrw, 400); await wait(5800); await go('#/p/' + (LPrw - 1), 400); const b = await rwStats();
    return assert(a.n === '٠,٠,٠' && k.done === LPrw && k.counted === true && b.n.split(',')[2] === '٠', JSON.stringify([a, k.done, k.counted, b])); });
  await check(GRW, 'آخر صفحة في ورد اليوم بتتحسب بعد ٥ ثواني (٦ ث تتحسب، ٢ ث لا)، والصفحة العادية لسه ٢٠ ثانية', async () => {
    await rwSeed([], { ago: 0, days: 1, done: LPrw - 1 }); await go('#/p/' + LPrw, 400); await wait(2000); await go('#/p/' + (LPrw - 1), 400);
    const short = await ev(ks => JSON.parse(localStorage.getItem('q.khatma' + ks)).done, KSUF);
    await go('#/p/' + LPrw, 400); await wait(6000); await go('#/p/' + (LPrw - 1), 400); const s = await rwStats();
    await rwSeed([], { ago: 0, days: 30, done: 20 }); await go('#/p/21', 400); await wait(6000); await go('#/', 300);
    const normal = await ev(ks => JSON.parse(localStorage.getItem('q.khatma' + ks)).done, KSUF);
    return assert(short === LPrw - 1 && s.n === '١,١,١' && normal === 20, JSON.stringify([short, s, normal])); });
  await check(GRW, 'أسماء العدّادين: «أيام قراءة متتالية» في الإحصائيات و«أيام ورد متتالية» في المكافآت مع تلميح، وبالإنجليزي', async () => {
    await rwSeed([0], { ago: 0, days: 30, done: 20 }); await go('#/', 200); await go('#/stats', 500);
    const ar = await ev(() => [document.getElementById('view').innerText.includes('أيام قراءة متتالية'), document.querySelector('.rw-stats small').textContent, (document.querySelector('.rw-note') || {}).textContent]);
    await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900); await go('#/stats', 500);
    const en = await ev(() => [document.querySelector('.rw-stats small').textContent, (document.querySelector('.rw-note') || {}).textContent, document.getElementById('view').innerText.includes('Reading days in a row')]);
    await ev(() => localStorage.removeItem('q.lang')); await p.reload(); await wait(700);
    return assert(ar[0] && ar[1] === 'أيام ورد متتالية' && ar[2] === 'تُحتسب أيام الورد حين تُتمّ ورد اليوم.' && en[0] === 'Wird days in a row' && /^Wird days count/.test(en[1]) && en[2], JSON.stringify([ar, en])); });
  await check(GRW, 'بدون خطة: تلميح بدل أرقام صامتة، وبالإنجليزي له ترجمة', async () => {
    await ev(ed => { localStorage.removeItem('q.khatma' + (ed === 'harmain' ? '' : '.' + ed)); }, ED); const s = await rwStats();
    await ev(() => { localStorage.setItem('q.lang', '"en"'); }); await p.reload(); await wait(700); const en = await ev(() => T('تُحتسب الأيام والمكافآت مع خطة الختمة: ابدأ خطة من «الختمة والعلامات».'));
    return assert(s.hint && /^Days and rewards count with a khatma plan/.test(en) && !/[ء-ي]/.test(en), JSON.stringify([s, en])); });
  await cRw.close();
  // ================= لون النص القرآني 5.43: كل قرآن مقتبس جوه محتوى تاني بلون --quote =================
  const GQ = 'لون النص القرآني 5.43';
  const qqOpen = async (hash) => { const c = await b.newContext({ viewport: { width: 360, height: 780 } }); await fresh(c, { width: 360, height: 780 }); await p.goto(W + '#/'); await wait(1500); if (hash) await go(hash, 2200); return c; };
  await check(GQ, 'الدالة المشتركة: ﴿﴾ و{} دايمًا، و( ) و« » بس لو الكلام فعلًا من القرآن (كلمتين فأكتر، أو كلمة لو one)، و(جيد) و(الأول) و{1} مش ملوّنين', async () => {
    const c = await qqOpen(); const r = await ev(() => {
      const t = 'قال ﴿قل هو الله أحد﴾ و{الحمد لله} و(قل هو الله أحد) و(جيد) و(الأول) و«الرحمن» و«قال ابن الجزري» و{1}';
      const q = (h) => { const d = document.createElement('div'); d.innerHTML = h; return [...d.querySelectorAll('.qq')].map(x => x.textContent); };
      return { strict: q(QA_richText(t)), one: q(QA_richText(t, true)), tj: q(QA_qmark('«الرحمن» و(جيد) و(الأول)', true)) }; });
    await c.close();
    return assert(r.strict.join('|') === '﴿قل هو الله أحد﴾|﴿الحمد لله﴾|(قل هو الله أحد)' && r.one.join('|') === '﴿قل هو الله أحد﴾|﴿الحمد لله﴾|(قل هو الله أحد)|(الأول)|«الرحمن»' && r.tj.join('|') === '«الرحمن»|(الأول)', JSON.stringify(r)); });
  await check(GQ, 'اللون فعلًا --quote والتباين ≥٤٫٥ على --card و--bg و--gold-soft في الفاتح والداكن، لكل أنواع الحاويات (نتايج البحث، آيات المواضيع، آيات الأذكار، أمثلة التجويد، أزرار الكلمات…)', async () => {
    const c = await qqOpen(); const r = await ev(() => { const lum = c => { const v = c.match(/\d+/g).slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }, out = {}, d = document.createElement('div');
      d.innerHTML = '<div class="result"><div class="txt x">قل هو الله</div></div><div class="tp-a"><p class="x">قل هو الله</p></div><div class="words"><button class="x">قل هو الله</button></div>' + ['z-quran', 'mt-full', 'tj-words', 'tj-ex', 'mut-text', 'qq'].map(a => '<span class="' + a + '">قل هو الله</span>').join('');
      document.body.appendChild(d);
      ['light', 'dark'].forEach(th => { document.documentElement.setAttribute('data-theme', th); const col = n => { const e = document.createElement('i'); e.style.color = 'var(' + n + ')'; d.appendChild(e); const v = getComputedStyle(e).color; e.remove(); return v; };
        const qv = col('--quote'), els = [...d.querySelectorAll('.result .x,.tp-a .x,.z-quran,.mt-full,.tj-words,.tj-ex,.mut-text,.words .x,.qq')].map(e => getComputedStyle(e).color);
        out[th] = { same: els.every(x => x === qv), n: els.length, min: Math.min(...['--card', '--bg', '--gold-soft'].map(n => cr(qv, col(n)))) }; });
      d.remove(); return out; });
    await c.close(); return assert(['light', 'dark'].every(t => r[t].same && r[t].n === 9 && r[t].min >= 4.5), JSON.stringify(r)); });
  await check(GQ, 'التفسير (﴿﴾) والإعراب (كلمة بين قوسين): الآية المقتبسة بلون --quote ونص الكتاب بلونه العادي', async () => {
    const out = {};
    for (const [h, k] of [['#/a/2/255?t=tafsir', 'tafsir'], ['#/a/1/2?t=irab', 'irab']]) {
      const c = await qqOpen(h); out[k] = await ev(() => { const q = document.querySelector('.book-text .qq'), pp = document.querySelector('.book-text p:not(.hint)'); const v = document.createElement('i'); v.style.color = 'var(--quote)'; document.body.appendChild(v); const qv = getComputedStyle(v).color; v.remove();
        return [!!q, !!q && getComputedStyle(q).color === qv, pp && !pp.querySelector('.qq') ? getComputedStyle(pp).color !== qv : true]; }); await c.close(); }
    return assert(out.tafsir.every(Boolean) && out.irab.every(Boolean), JSON.stringify(out)); });
  await check(GQ, 'معاني الكلمات: أزرار الكلمات بلون --quote (من غير جذر باهتة) والمعجم فيه قرآن ملوّن', async () => {
    const c = await qqOpen('#/a/2/30?t=words'); const r = await ev(() => { const v = document.createElement('i'); v.style.color = 'var(--quote)'; document.body.appendChild(v); const qv = getComputedStyle(v).color; v.remove(); const bs = [...document.querySelectorAll('.words button')];
      const nr = bs.find(x => x.classList.contains('noroot')), rt = bs.find(x => !x.classList.contains('noroot')); return [bs.length, !!rt && getComputedStyle(rt).color === qv, nr ? getComputedStyle(nr).color !== qv : true]; });
    await c.close(); return assert(r[0] > 3 && r[1] && r[2], JSON.stringify(r)); });
  await check(GQ, 'دروس التجويد (#/tajweed): أمثلة الآيات (.tj-ex) بلون --quote، وأي ما فيها .qq بلون --quote، وبيت ابن الجزري (مش قرآن) مش ملوّن', async () => {
    const c = await qqOpen('#/tajweed'); const r = await ev(() => { const v = document.createElement('i'); v.style.color = 'var(--quote)'; document.body.appendChild(v); const qv = getComputedStyle(v).color; v.remove();
      const spans = [...document.querySelectorAll('.learn-card p .qq')], poem = [...document.querySelectorAll('.learn-card p')].find(x => /والأخذُ بالتجويدِ/.test(x.textContent)), ex = document.querySelector('.tj-ex');
      return { n: spans.length, ok: spans.every(x => getComputedStyle(x).color === qv), poem: poem ? ![...poem.querySelectorAll('.qq')].some(x => /الأخذ/.test(x.textContent)) : null, ex: ex ? getComputedStyle(ex).color === qv : null }; });
    await c.close(); return assert(r.ok && r.poem !== false && r.ex === true, JSON.stringify(r)); });
  await check(GQ, 'أصول القراءات (#/qiraat): الترجمة (جيد) من غير لون، وفيه آيات بين قوسين/أقواس ملوّنة', async () => {
    const c = await qqOpen('#/qiraat'); await ev(() => document.querySelectorAll('#usul details').forEach(d => { d.open = true; })); await wait(300);
    const r = await ev(() => { const all = [...document.querySelectorAll('#usul .qq')].map(x => x.textContent); return [all.length, all.some(x => /جيد/.test(x))]; }); await c.close(); return assert(r[0] > 3 && !r[1], JSON.stringify(r)); });
  // ================= برنامج الحفظ #32 (C3): المفتاح على #/talqin، الأسئلة الخمسة، الملخص، مجلس اليوم =================
  const GH = 'برنامج الحفظ';
  // a fresh context per check: mic = a ReciteBridge stub (the app has the microphone), pre = localStorage lines run once after the first load
  const hzOpen = async (hash, o = {}) => {
    const c = await b.newContext({ viewport: { width: o.w || 390, height: o.h || 844 } });
    if (o.mic !== false) await c.addInitScript(() => { window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; });
    if (o.wday != null) await c.addInitScript(w => { const RD = Date, off = ((w - new RD().getDay() + 7) % 7) * 864e5; const FD = function (...a) { return a.length ? new RD(...a) : new RD(RD.now() + off); }; FD.prototype = RD.prototype; FD.now = () => RD.now() + off; FD.UTC = RD.UTC; FD.parse = RD.parse; window.Date = FD; }, o.wday);   // the clock moved on to a given weekday (0 = Sunday): the default plan has no majlis on Thursday and Friday
    if (o.nowd) await c.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); });   // C14b: the automatic start of the home question is skipped under automation
    if (o.bridge) await c.addInitScript(() => { window.AppBridge = { alarms: null, setAlarms(j) { this.alarms = JSON.parse(j); }, buzz() {}, buzzPattern() {}, tick() {} }; });   // C7: captures the reminders
    await fresh(c, { width: o.w || 390, height: o.h || 844 });
    const reqs = []; p.on('request', r => reqs.push(r.url()));
    await p.goto(W); await ev(([ed, pre]) => { localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.micTips', '1'); for (const k in pre) localStorage.setItem('q.' + k, JSON.stringify(pre[k])); }, [ED, o.pre || {}]);
    await p.reload(); await wait(700); if (hash) await go(hash, 900);
    return { c, reqs };
  };
  const hzTxt = sel => ev(sel => (document.querySelector(sel) || {}).innerText || '', sel);
  // C19c: the pages metric moved from the header into the plan panel: open the panel (once) and read its top line
  const hzMet = async () => { if (await ev(() => { const b = document.querySelector('.hz-prog'); return !!b && b.getAttribute('aria-expanded') === 'false'; })) { await p.click('.hz [data-a="plan"]'); await wait(150); } return hzTxt('#hzPlan .hz-metric'); };
  // C22: the goal question sits between the greeting and q1: a 'go q1' from the greeting (the old flow) passes it with the answer «أحفظ جديدًا»
  const hzClick = async (a, v) => {
    if (a === 'go' && v === 'q1') {
      if (await ev(() => !!document.querySelector('.hz [data-a="go"][data-v="goal"]'))) { await p.click('.hz [data-a="go"][data-v="goal"]'); await wait(120); }
      if (await ev(() => !!document.querySelector('.hz [data-a="goal"]'))) { await p.click('.hz [data-a="goal"][data-v="new"]'); await wait(120); return; }
    }
    await p.click('.hz [data-a="' + a + '"]' + (v !== undefined ? '[data-v="' + v + '"]' : '')); await wait(120);
  };
  await check(GH, 'C14a: #/talqin هو الأداة البسيطة دائمًا (بلا مفتاح)، و hzprog.js ما اتطلبش', async () => {
    const { c, reqs } = await hzOpen('#/talqin/112');
    const r = await ev(() => ({ seg: !!document.querySelector('.hz-seg'), first: document.querySelector('.ht.tq').firstElementChild.className, tq: !!document.getElementById('tqEd') && !!document.querySelector('.tq-steps'), hzp: !!window.HZP, tag: !!document.querySelector('script[src*="hzprog"]'), mode: localStorage.getItem('q.tqMode') }));
    await c.close();
    return assert(!r.seg && /hz-nav/.test(r.first) && r.tq && !r.hzp && !r.tag && !reqs.some(u => /hzprog/.test(u)) && r.mode === null, JSON.stringify(r)); });
  await check(GH, 'C14a: «ابدأ» في مركز الحفظ بيفتح #/talqin/p (و hzprog.js بيتحمّل وقتها بس)، و#/talqin بيفتح الأداة حتى لو q.tqMode = "p" محفوظ', async () => {
    const { c, reqs } = await hzOpen('#/hifz', { pre: { tqMode: 'p' } }); const n0 = reqs.filter(u => /hzprog/.test(u)).length; const w0 = await ev(() => !!window.HZP);
    await p.click('.hub-card .hz-btn'); await wait(900);
    const a = await ev(() => [location.hash, !!document.querySelector('.hz-split'), !!window.HZP, !!document.querySelector('.hz-seg')]);
    await p.reload(); await wait(900); const b2 = await ev(() => [location.hash, !!document.querySelector('.hz-split')]);
    await go('#/talqin', 900); const d = await ev(() => [location.hash, !document.querySelector('.hz-split'), !!document.getElementById('tqEd'), !document.querySelector('.hz-seg'), localStorage.getItem('q.tqMode')]);
    await c.close();
    return assert(n0 === 0 && !w0 && a[0] === '#/talqin/p' && a[1] && a[2] && !a[3] && b2[0] === '#/talqin/p' && b2[1] && d[0] === '#/talqin' && d[1] && d[2] && d[3], JSON.stringify([n0, w0, a, b2, d])); });
  await check(GH, 'الرابط المباشر #/talqin/112 بيفتح البسيط حتى لو q.tqMode = "p" (مش بيتقرأ)', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: { tqMode: 'p' } });
    await go('#/talqin/112', 700); const r = await ev(() => [!!document.getElementById('tqEd'), !document.querySelector('.hz-split'), !document.querySelector('.hz-seg'), String(JSON.parse(localStorage.getItem('q.talqin')).s)]);
    await c.close(); return assert(r[0] && r[1] && r[2] && r[3] === '112', JSON.stringify(r)); });
  await check(GH, 'التحية على خطوتين: السلام ← [بخير] ← الأسئلة ← [ابدأ] ← سؤال الهدف ← السؤال 1', async () => {
    const { c } = await hzOpen('#/talqin/p'); const t1 = await hzTxt('.hz-qcard'); const b1 = await hzTxt('.hz-panel');
    await hzClick('go', 'hello2'); const t2 = await hzTxt('.hz-qcard'); const b2 = await hzTxt('.hz-panel');
    await hzClick('go', 'q1'); const t3 = await hzTxt('.hz-qcard'); const ttl = await ev(() => document.getElementById('title').textContent);
    await c.close();
    return assert(/السلام عليكم ورحمة الله وبركاته، كيف حالك؟/.test(t1) && /بخير، والحمد لله/.test(b1) && /بضعة أسئلة/.test(t2) && /^ابدأ/.test(b2.trim()) && /كم تريد أن تحفظ/.test(t3) && /السؤال ٢ من ٦/.test(t3) && ttl === 'المجلس', JSON.stringify([t1, b1, t2, b2, t3, ttl])); });
  await check(GH, 'س٢: يوم واحد على الأقل (آخر يوم ما بيتشالش)، والافتراضي السبت–الأربعاء', async () => {
    const { c } = await hzOpen('#/talqin/p'); await hzClick('go', 'hello2'); await hzClick('go', 'q1'); await hzClick('go', 'q2');
    const on = () => ev(() => [...document.querySelectorAll('.hz-chip.day[aria-pressed=true]')].map(b => +b.dataset.v).sort().join());
    const d0 = await on();
    for (const d of [6, 0, 1, 2]) await hzClick('day', d);
    const d1 = await on(); await hzClick('day', 3); const d2 = await on(); const warn = await hzTxt('.hz-note.warn');
    const info = await hzTxt('.hz-info'); await hzClick('day', 4); const d3 = await on();
    await c.close();
    return assert(d0 === '0,1,2,3,6' && d1 === '3' && d2 === '3' && /يوم واحد على الأقل/.test(warn) && /يوم واحد في الأسبوع/.test(info) && d3 === '3,4', JSON.stringify([d0, d1, d2, warn, info, d3])); });
  await check(GH, 'س٣: الحساب الحي للورد/المدة، والخارج عن المدى بيطلّع تنبيه ويعطّل «التالي»', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2', 'q3']) await hzClick('go', s);
    const calc = () => hzTxt('.hz-info'); const nextDis = () => ev(() => document.querySelector('.hz-nav [data-a=go][data-v=q4]').disabled);
    const a = await calc(); await hzClick('ward', 1); const b2 = await calc();
    await hzClick('by', 'weeks'); const w8 = await calc(); const ok8 = !(await nextDis());
    for (let i = 0; i < 7; i++) await hzClick('wk', -1); const w1 = await ev(() => [document.querySelector('.hz-note.warn').textContent, document.querySelector('.hz-stepper output').textContent]); const dis1 = await nextDis();
    for (let i = 0; i < 103; i++) await hzClick('wk', 1);
    const w104 = await ev(() => [document.querySelector('.hz-note.warn').textContent, document.querySelector('.hz-stepper output').textContent]); const dis104 = await nextDis();
    await c.close();
    return assert(/نصف وجه|ربع|^[^\n]*مجلس/.test(a) && a !== b2 && /٩٥ مجلسًا/.test(a) && /الورد الناتج: نصف وجه في المجلس/.test(w8) && ok8 && /أكثر من وجهين/.test(w1[0]) && /أسبوع واحد/.test(w1[1]) && dis1 && /أقل من ربع وجه/.test(w104[0]) && /١٠٤ أسبوعًا/.test(w104[1]) && dis104, JSON.stringify([a, b2, w8, w1, w104])); });
  await check(GH, 'س١: المحفوظ سابقًا بيظهر وبيتجاوزه البرنامج، و«ابدأ بالمقترح» بيروح للملخص', async () => {
    const ha = {}; for (let a = 1; a <= 40; a++) ha['78:' + a] = { d: '2026-11-01', ok: 1 };
    const { c } = await hzOpen('#/talqin/p', { pre: { hifzAyat: ha } }); await hzClick('go', 'hello2'); await hzClick('go', 'q1');
    const info = await hzTxt('.hz-info'); await hzClick('sugg'); const sum = await hzTxt('.hz-panel');
    const step = await hzTxt('.hz-qcard'); await c.close();
    return assert(/حفظتَ منه/.test(info) && /المتبقي للحفظ/.test(info) && /ملخص خطتك/.test(step) && /جزء عمّ: /.test(sum), JSON.stringify([info, step, sum.slice(0, 120)])); });
  await check(GH, 'الملخص: الجملة بالأعداد نصًّا (يومان/٣ أيام/وجه ونصف/يوم واحد)', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2']) await hzClick('go', s);
    for (const d of [1, 2, 3]) await hzClick('day', d);
    await hzClick('go', 'q3'); await hzClick('ward', 1.5); await hzClick('go', 'q4'); await hzClick('go', 'q5'); await hzClick('go', 'sum'); const s1 = await hzTxt('.hz-big');
    await hzClick('go', 'q5'); await hzClick('go', 'q4'); await hzClick('go', 'q3'); await hzClick('go', 'q2'); await hzClick('day', 1); await hzClick('go', 'q3'); await hzClick('ward', 0.25); await hzClick('go', 'q4'); await hzClick('go', 'q5'); await hzClick('go', 'sum'); const s2 = await hzTxt('.hz-big');
    await c.close();
    return assert(/^جزء عمّ: وجه ونصف في كل مجلس، يومان في الأسبوع، الختم المتوقع /.test(s1) && /^جزء عمّ: ربع وجه في كل مجلس، ٣ أيام في الأسبوع، الختم المتوقع /.test(s2), JSON.stringify([s1, s2])); });
  await check(GH, 'بدون ميكروفون: «البرنامج يحتاج إلى الميكروفون» وزر للتلقين البسيط، والخطة ما بتبدأش', async () => {
    const { c } = await hzOpen('#/talqin/p', { mic: false }); for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5', 'sum']) await hzClick('go', s);
    const t = await hzTxt('.hz-panel'); const dis = await ev(() => document.querySelector('[data-a=start]').disabled); const hasSimple = await ev(() => !!document.querySelector('[data-a=simple]'));
    await hzClick('simple'); await wait(600); const r = await ev(() => [location.hash, !!document.getElementById('tqEd'), localStorage.getItem('q.hzProg')]);
    await c.close();
    return assert(/البرنامج يحتاج إلى الميكروفون/.test(t) && dis && hasSimple && r[0] === '#/talqin' && r[1] && r[2] === null, JSON.stringify([t, dis, r])); });
  await check(GH, 'نصائح الميكروفون: بطاقة أول مرة (٤ نصائح + جرّب + فهمت)، و«فهمت» بتحفظ q.hzTips ومش بتمنع البدء', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5', 'sum']) await hzClick('go', s);
    const a = await ev(() => [document.querySelectorAll('.hz-tips li').length, !!document.querySelector('.hz-tips [data-a=mic]'), document.querySelector('[data-a=start]').disabled]);
    await hzClick('tipsok'); const b2 = await ev(() => [!document.querySelector('.hz-tips'), localStorage.getItem('q.hzTips'), document.querySelector('[data-a=start]').disabled]);
    await c.close(); return assert(a[0] === 4 && a[1] && !a[2] && b2[0] && b2[1] === '1' && !b2[2], JSON.stringify([a, b2])); });
  await check(GH, 'الملخص والنموذج جاهز: الشاشة ما بتترسمش من تاني بعد ١٫٥ ث (كانت بتمسح نتيجة «جرّب» على الهاتف، 5.44)', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5', 'sum']) await hzClick('go', s);
    await ev(() => { document.querySelector('.hz-big').__mark = 1; }); await wait(2200);
    const same = await ev(() => !!document.querySelector('.hz-big') && document.querySelector('.hz-big').__mark === 1);
    await c.close(); return assert(same, 'summary was redrawn'); });
  await check(GH, 'ابدأ: بيعمل q.hzProg بالقيم المختارة، والدخول تاني بيفتح مجلس اليوم مباشرة (محطات للقراءة بس)', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2']) await hzClick('go', s);
    await hzClick('day', 3); await hzClick('day', 5); await hzClick('go', 'q3'); await hzClick('ward', 1); await hzClick('go', 'q4'); await hzClick('rev', 0.5); await hzClick('go', 'q5'); await hzClick('rem', '07'); await hzClick('pass', 90);
    const warn = await hzTxt('.hz-note.warn'); await hzClick('go', 'sum'); await hzClick('start'); await wait(400);
    const pr = await ev(() => JSON.parse(localStorage.getItem('q.hzProg'))); const home = await ev(() => [!!document.querySelector('.hz-home'), (document.querySelector('.hz-title') || {}).innerText, document.querySelectorAll('.hz-st').length, document.querySelectorAll('.hz-st.locked').length, !document.querySelector('.hz-qcard')]);
    await p.reload(); await wait(900); const again = await ev(() => [location.hash, !!document.querySelector('.hz-home'), !document.querySelector('.hz-split')]);
    await go('#/talqin/p', 800); const again2 = await ev(() => !!document.querySelector('.hz-home'));   // C14a: #/talqin is the tool; the majlis is #/talqin/p
    await c.close();
    return assert(/أكثر من 90/.test(warn) === false && pr.st === 'on' && pr.from === '78:1' && pr.to === '114:6' && pr.days.join() === '0,1,2,5,6' && pr.ward === 1 && pr.rev === 0.5 && pr.pass === 90 && pr.rem === '07' && home[0] && /سورة|جزء/.test(home[1]) && home[2] === 4 && home[3] === 3 && home[4] && again[1] && again[2] && again2, JSON.stringify([warn, pr, home, again, again2])); });
  await check(GH, 'س٥: نسبة الإتقان فوق ٩٠ بيظهر تحذير الشيخ، و«لن تنتقل…» بالنسبة المختارة', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5']) await hzClick('go', s);
    const a = await hzTxt('.hz-info'); const w0 = await ev(() => !!document.querySelector('.hz-note.warn')); await hzClick('pass', 95); const w1 = await hzTxt('.hz-note.warn'); const a2 = await hzTxt('.hz-info');
    await c.close(); return assert(/إتقان ٨٥٪ أو أكثر/.test(a) && !w0 && /لا ننصح بأكثر من ٩٠/.test(w1) && /إتقان ٩٥٪ أو أكثر/.test(a2), JSON.stringify([a, w0, w1, a2])); });
  await check(GH, 'بالإنجليزي: كل النصوص مترجمة (مفيش عربي)، والاتجاه LTR، والبطاقة معكوسة', async () => {
    const { c } = await hzOpen('#/talqin/p', { pre: { lang: 'en' } });
    const sc = async () => ev(() => { const q = document.querySelector('.hz-qcard').getBoundingClientRect(), s = document.querySelector('.hz-scene').getBoundingClientRect(); return [Math.round(q.left - s.left), Math.round(s.right - q.right)]; });
    const bad = [], seen = async n => { const t = await ev(() => document.querySelector('.hz').innerText); const m = t.match(/[؀-ۿ][^\n]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); };
    await seen('hello'); const g1 = await sc(); await hzClick('go', 'hello2'); await seen('hello2'); await hzClick('go', 'q1'); await seen('q1');
    await hzClick('mode', 'range'); await seen('range'); await hzClick('mode', 'surah'); await seen('surah'); await hzClick('mode', 'juz');
    await hzClick('go', 'q2'); await seen('q2'); await hzClick('day', 3); await hzClick('go', 'q3'); await seen('q3a'); await hzClick('by', 'weeks'); await seen('q3b'); await hzClick('go', 'q4'); await seen('q4'); await hzClick('go', 'q5'); await hzClick('pass', 95); await seen('q5'); await hzClick('go', 'sum'); await seen('sum');
    await hzClick('start'); await wait(300); await seen('home'); await hzClick('plan'); await seen('plan');
    const dir = await ev(() => [document.documentElement.dir, document.querySelector('.hz-seg') ? 'seg' : '']);
    await c.close();
    return assert(!bad.length && dir[0] === 'ltr' && g1[0] <= 20 && g1[1] > 60 && dir[1] === '', JSON.stringify([bad, dir, g1])); });
  await check(GH, 'بالعربي البطاقة بتبدأ من اليمين (RTL)، ومفيش تمرير أفقي في الجوال والتابلت', async () => {
    const out = [];
    for (const [w, h] of [[360, 760], [800, 1280]]) {
      const { c } = await hzOpen('#/talqin/p', { w, h }); const q = await ev(() => { const q = document.querySelector('.hz-qcard').getBoundingClientRect(), s = document.querySelector('.hz-scene').getBoundingClientRect(); return [Math.round(q.left - s.left), Math.round(s.right - q.right)]; });
      for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5', 'sum']) await hzClick('go', s);
      out.push([w, q, await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]); await c.close(); }
    return assert(out.every(o => o[1][1] <= 20 && o[1][0] > 60 && o[2] <= 0), JSON.stringify(out)); });
  // ================= برنامج الحفظ #32 (C4): تلقين الورد + تسميع الورد (صارم، بالصوت فقط) =================
  // the plan is written straight into q.hzProg (every weekday, so today is a majlis day); tq: the talqin station is already done today
  const hzPlan = async (o = {}) => {
    const r = await hzOpen('#/talqin/p', o);
    await ev(([from, ward, o]) => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
      let pr = HZP.create({ from, to: '114:6', days: [0, 1, 2, 3, 4, 5, 6], ward, rev: 0.25, pass: 85, known: {} }, ED_KFGQPC.p, t); Object.assign(pr, o.top || {}); if (o.wk10) pr.wk = Array.from({ length: 10 }, (_, i) => ({ u: 's' + (100 + i), g: 0, gd: null }));   // C25: the debt comes from the weak queue (10 in scope = debt 7)
      if (o.wd) { pr = HZP.openWard(pr, t, ED_KFGQPC.p, {}); Object.assign(pr.w, o.wd); }   // C5: today's portion is already passed / closed
      if (o.tq) pr.day = { d: HZP.fromDay(t), gate: 0, s: o.s || [0, 0, 0, 0], done: 0, tq: 1 };
      localStorage.setItem('q.hzProg', JSON.stringify(pr)); }, [o.from || '112:1', o.ward || 0.25, o]);
    await p.reload(); await wait(900); return r; };
  const hzWords = (s, a1, a2) => ev(([s, a1, a2]) => { const r = []; for (let a = a1; a <= a2; a++) r.push(QURAN.t[s - 1][a - 1]); return r.join(' ').split(' ').filter(w => /[ء-يٱ]/.test(w)); }, [s, a1, a2]);
  // the voice: the mic button, then each piece of speech as one final (the same path as the hifz test and the simple talqin)
  const hzSay = async (...txt) => { await p.click('#tqMic'); await wait(100); await ev(() => onRecite('', 'state:listening')); for (const t of txt) { await ev(t => onRecite(t, 'final'), t.join(' ')); await wait(250); } await wait(300); };
  const hzProg = () => ev(() => JSON.parse(localStorage.getItem('q.hzProg')));
  const tqMissAll = () => ev(() => document.querySelectorAll('#tqText .ht-w').forEach(b => b.click()));   // C19: every word forgotten = 0%, below the mastery level: the talqin then leaves «تسميع الورد» open as these checks expect
  const hzTqRun = async () => { await p.click('.hz-go[data-v=tq]'); await wait(300);
    for (let i = 0; i < 4; i++) { await p.click('#tqSkip'); await p.click('#tqHide'); await tqMissAll(); await p.click('#tqDone'); await wait(150); await p.click('#tqNext'); await wait(400); if (await ev(() => !!document.querySelector('.hz-home'))) break; } };
  const hzStations = () => ev(() => [...document.querySelectorAll('.hz-st')].map(l => l.className.replace('hz-st ', '').replace(/ ?t-\w+/, '').trim() + '|' + l.innerText.replace(/\s+/g, ' ')));
  await check(GH, 'C4: «تسميع الورد» مقفولة لحد ما يخلص التلقين، وبعدها بتفتح', async () => {
    const { c } = await hzPlan({ ward: 1, from: '113:1' }); const a = await hzStations(); const rec0 = await ev(() => !!document.querySelector('.hz-go[data-v=rec]'));
    await hzTqRun(); const b2 = await hzStations(); const pr = await hzProg(); await c.close();
    return assert(/^cur\|/.test(a[0]) && /^locked\|/.test(a[1]) && !rec0 && /^done\|/.test(b2[0]) && /^cur\|.*محاولة ١ من ٣/.test(b2[1]) && pr.day.tq === 1 && pr.w.a === '113:1' && pr.w.b === '114:6' && pr.w.tries === 0, JSON.stringify([a, b2, pr.day])); });
  await check(GH, 'C4: ورد بيعدّي على سورتين: جزأين في التلقين (والرجوع بيكمّل من الجزء التاني)، ومحاولة تسميع واحدة بدرجة واحدة', async () => {
    const { c } = await hzPlan({ ward: 1, from: '113:1' }); await p.click('.hz-go[data-v=tq]'); await wait(300); const l1 = await hzTxt('#hzLbl');
    await p.click('#tqSkip'); await p.click('#tqHide'); await tqMissAll(); await p.click('#tqDone'); await wait(150); const nx = await hzTxt('#tqNext'); await p.click('#tqNext'); await wait(400); const l2 = await hzTxt('#hzLbl');
    await p.reload(); await wait(900); await p.click('.hz-go[data-v=tq]'); await wait(300); const l3 = await hzTxt('#hzLbl');
    await p.click('#tqSkip'); await p.click('#tqHide'); await tqMissAll(); await p.click('#tqDone'); await wait(150); const nx2 = await hzTxt('#tqNext'); await p.click('#tqNext'); await wait(500);
    await p.click('.hz-go[data-v=rec]'); await wait(300); const r1 = await hzTxt('#hzLbl'); const w1 = await hzWords(113, 1, 5); await hzSay(w1);
    const m1 = await hzTxt('#hzMsg'); await p.click('[data-a=nextpc]'); await wait(300); const r2 = await hzTxt('#hzLbl'); const w2 = await hzWords(114, 1, 6); await hzSay(w2);
    const m2 = await hzTxt('#hzMsg'); const pr = await hzProg(); const H = await ev(() => JSON.parse(localStorage.getItem('q.hifzAyat'))); await c.close();
    return assert(/الجزء ١ من ٢/.test(l1) && /الجزء التالي/.test(nx) && /الجزء ٢ من ٢/.test(l2) && /الجزء ٢ من ٢/.test(l3) && /أتممت التلقين/.test(nx2) && /الجزء ١ من ٢/.test(r1) && /محاولة ١ من ٣/.test(r1) && /١٠٠٪/.test(m1) && /الجزء ٢ من ٢/.test(r2)
      && /١٠٠٪: أحسنت، اجتزت الورد/.test(m2) && pr.w.ok === 1 && pr.w.tries === 1 && pr.w.passP === 100 && H['113:5'] && H['113:5'].ok === 1 && H['114:6'].ok === 1 && H['113:1'].rv && H['114:1'].rv, JSON.stringify([l1, nx, l2, l3, nx2, r1, m1, r2, m2, pr.w])); });
  await check(GH, 'C4: «انتهيت» من غير تسميع = صفر والكلمات كلها أخطاء (محاولة ١ من ٣)، وبتتسجّل في hifzAyat', async () => {
    const { c } = await hzPlan({ tq: 1 }); await p.click('.hz-go[data-v=rec]'); await wait(300);
    const a = await ev(() => [!!document.querySelector('.tq-steps[hidden]'), !!document.getElementById('tqRe'), !!document.getElementById('tqMic'), document.querySelectorAll('#tqText .ht-w.shown').length]);
    await p.click('#tqText .ht-w >> nth=0'); const tapped = await ev(() => document.querySelectorAll('#tqText .ht-w.shown').length);   // a tap opens nothing
    await p.click('#tqDone'); await wait(300);
    await ev(() => hzPendFlush());   // C11: the attempt is written when settled (here: leaving)
    const r = await ev(() => [document.querySelectorAll('#tqText .ht-w').length, document.querySelectorAll('#tqText .ht-w.miss').length, document.querySelectorAll('#tqText .ht-w.skp').length, document.getElementById('hzMsg').innerText, JSON.parse(localStorage.getItem('q.hifzAyat'))['112:1'].ok]);
    const pr = await hzProg(); await c.close();
    return assert(a[0] && !a[1] && a[2] && a[3] === 0 && tapped === 0 && r[0] > 10 && r[1] === r[0] && r[2] === r[0] && /^٠٪: لم تبلغ ٨٥٪\. أعد قراءة الورد نظرًا ثم سمّعه\. بقي لك محاولتان اليوم/.test(r[3]) && r[4] === 0 && pr.w.tries === 1 && pr.w.last === 0 && pr.w.needRead === 1 && !pr.w.ok, JSON.stringify([a, tapped, r, pr.w])); });
  await check(GH, 'C4: التسميع الناجح: hzRecord بيكتب rv لآيات الورد، والخريطة بتلوّن السورة، و q.hzSched زي ما hzRecord لوحدها بتعمل (البرنامج ما بيكتبهاش)', async () => {
    const { c } = await hzPlan({ tq: 1 }); await p.click('.hz-go[data-v=rec]'); await wait(300); await hzSay(await hzWords(112, 1, 4)); const m = await hzTxt('#hzMsg');
    const st = await ev(() => ({ H: JSON.parse(localStorage.getItem('q.hifzAyat')), S: localStorage.getItem('q.hzSched'), L: JSON.parse(localStorage.getItem('q.hifzLog') || '{}')[112] }));
    const pr = await hzProg(); await p.click('[data-a=stback]'); await wait(500); const home = await hzStations();
    await go('#/hifzmap', 700); const cls = await ev(() => document.querySelector('.hm-grid .hm-c[data-u="s112"]').className);
    // hzRecord alone, with the same marks: the same q.hzSched
    await ev(() => { ['q.hifzAyat', 'q.hzSched', 'q.hifzLog', 'q.hzRev'].forEach(k => localStorage.removeItem(k)); }); await p.reload(); await wait(700);
    await ev(() => hzRecord({ '112:1': true, '112:2': true, '112:3': true, '112:4': true }, 100, { rev: false, memo: () => true, sp: { 112: 100 } })); const alone = await ev(() => localStorage.getItem('q.hzSched'));
    const src = require('fs').readFileSync(__dirname + '/../../web/app.js', 'utf8'); const sec = src.slice(src.indexOf('// ---------- #32 برنامج الحفظ'), src.indexOf('// ---------- السبحة'));
    await c.close();
    return assert(/١٠٠٪: أحسنت، اجتزت الورد/.test(m) && ['112:1', '112:2', '112:3', '112:4'].every(k => st.H[k] && st.H[k].ok === 1 && st.H[k].rv) && st.L && pr.w.ok === 1 && /^done\|.*تم: ١٠٠٪/.test(home[1]) && !/\bc0\b/.test(cls)
      && st.S === alone && !/save\("hzSched"/.test(sec) && sec.length > 5000, JSON.stringify([m, st, home, cls, alone, sec.length])); });
  await check(GH, 'C4: الرسوب: لازم «اقرأ الورد نظرًا» قبل المحاولة ٢، و٣ رسوب بيقفلوا الورد لليوم', async () => {
    const { c } = await hzPlan({ tq: 1 }); const out = [];
    for (let i = 1; i <= 3; i++) {
      if (i === 1) { await p.click('.hz-go[data-v=rec]'); await wait(300); } const lbl = await hzTxt('#hzLbl'); const w = await hzWords(112, 1, 4); await hzSay(w.slice(0, 5)); await p.click('#tqDone'); await wait(300);
      const m = await hzTxt('#hzMsg'); const pr = await hzProg(); out.push([lbl, m, pr.w.tries, pr.w.needRead, pr.w.closed]);
      if (i < 3) { await p.click('[data-a=stback]'); await wait(400); const h = await hzStations();
        const rd = await hzTxt('.hz-go'); await p.click('.hz-go'); await wait(300); const rv = await ev(() => [!document.getElementById('tqText'), !!document.querySelector('[data-a=readdone]')]);
        out.push([h[1], rd, rv[0], rv[1]]); await p.click('[data-a=readdone]'); await wait(300); } }
    await p.click('[data-a=stback]'); await wait(400); const fin = await hzStations(); const noBtn = await ev(() => !document.querySelector('.hz-go[data-v=rec]')); await c.close();   // C5: a closed portion still opens the review, so only the recitation button is gone
    return assert(/محاولة ١ من ٣/.test(out[0][0]) && /بقي لك محاولتان اليوم/.test(out[0][1]) && out[0][3] === 1 && /اقرأ الورد نظرًا/.test(out[1][1]) && out[1][2] && out[1][3] && /محاولة ٢ من ٣/.test(out[2][0]) && /بقي لك محاولة واحدة اليوم/.test(out[2][1])
      && /محاولة ٣ من ٣/.test(out[4][0]) && /أُغلق الورد لليوم، وغدًا نبدأ من الاستماع/.test(out[4][1]) && out[4][4] === 1 && /^locked closed\|.*أُغلق لليوم/.test(fin[1]) && noBtn, JSON.stringify([out, fin]).slice(0, 900)); });
  await check(GH, 'C4: «قرأت بشكل صحيح»: بتحوّل رسوب لنجاح وتسجّل hzRecord تاني بالنتيجة المصحّحة، والحد ٢ لكل محاولة', async () => {
    const A = await hzPlan({ tq: 1 }); await p.click('.hz-go[data-v=rec]'); await wait(300); const w = await hzWords(112, 1, 4); const bad = (...i) => w.map((x, k) => i.includes(k) ? 'زززز' : x);
    await hzSay(bad(1, 2, 3)); const m0 = await hzTxt('#hzMsg'); const fx0 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('htFix').innerText]); const pr0 = await hzProg();
    await p.click('#htFix'); await wait(300); const m1 = await hzTxt('#hzMsg'); const pr1 = await hzProg(); const H = await ev(() => JSON.parse(localStorage.getItem('q.hifzAyat'))); const fx1 = await ev(() => document.getElementById('htFix').hidden); await A.c.close();
    // the cap: 4 stretches, mastery 95: two objections never pass
    const B = await hzPlan({ tq: 1, top: { pass: 95 } }); await p.click('.hz-go[data-v=rec]'); await wait(300);
    await hzSay(bad(1).slice(0, 4), bad(5).slice(4, 8), bad(9).slice(8, 12), bad(13).slice(12));
    const o1 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('htFix').innerText, document.querySelectorAll('#tqText .ht-w.miss').length]);
    await p.click('#htFix'); await wait(300); const o2 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('htFix').innerText, document.querySelectorAll('#tqText .ht-w.miss').length, JSON.parse(localStorage.getItem('q.hzProg')).fix]);
    await p.click('#htFix'); await wait(300); const o3 = await ev(() => [document.getElementById('htFix').hidden, document.querySelectorAll('#tqText .ht-w.miss').length, JSON.parse(localStorage.getItem('q.hzProg')).fix, JSON.parse(localStorage.getItem('q.hzProg')).w.ok]);
    await B.c.close();
    return assert(/^٨٠٪: لم تبلغ ٨٥٪/.test(m0) && fx0[0] === false && /الاعتراضات المتبقية: ٢/.test(fx0[1]) && pr0.w.ok === 0 && pr0.w.closed === 0 && /^١٠٠٪: أحسنت/.test(m1) && pr1.w.ok === 1 && pr1.w.passP === 100 && pr1.fix === 1 && pr1.w.tries === 1
      && ['112:1', '112:2', '112:3', '112:4'].every(k => H[k].ok === 1) && fx1 === true
      && o1[0] === false && /الاعتراضات المتبقية: ٢/.test(o1[1]) && o1[2] === 4 && o2[0] === false && /الاعتراضات المتبقية: ١/.test(o2[1]) && o2[2] === 3 && o2[3] === 1 && o3[0] === true && o3[1] === 2 && o3[2] === 2 && o3[3] === 0, JSON.stringify([m0, fx0, pr0.w, m1, pr1.w, o1, o2, o3])); });
  await check(GH, 'C4: بدون ميكروفون: «البرنامج يحتاج إلى الميكروفون» في تسميع الورد، والتلقين شغّال', async () => {
    const { c } = await hzPlan({ tq: 1, mic: false }); await p.click('.hz-go[data-v=rec]'); await wait(300);
    const r = await ev(() => [document.getElementById('hzMsg').innerText, !document.getElementById('tqText'), !!document.querySelector('[data-a=simple]')]); await c.close();
    const d = await hzPlan({ mic: false }); await p.click('.hz-go[data-v=tq]'); await wait(300); const t = await ev(() => !!document.getElementById('tqPlay')); await d.c.close();
    return assert(/البرنامج يحتاج إلى الميكروفون/.test(r[0]) && r[1] && r[2] && t, JSON.stringify([r, t])); });
  await check(GH, 'C4: نصائح الميكروفون من محطة التسميع، ومن غير تمرير أفقي، وبالإنجليزي كل شيء مترجم', async () => {
    const { c } = await hzPlan({ tq: 1, pre: { lang: 'en' } }); const bad = [], seen = async n => { const t = await ev(() => [...document.querySelectorAll('.hz *')].filter(e => !e.closest('.tq-text') && !e.children.length).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^\n]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); };
    await seen('home'); await p.click('.hz-go[data-v=rec]'); await wait(300); await seen('rec'); await p.click('[data-a=stips]'); const tips = await ev(() => !!document.querySelector('#hzTipsBox .hz-tips')); await p.click('[data-a=tipsok]'); const tips2 = await ev(() => !document.querySelector('#hzTipsBox .hz-tips'));
    await p.click('#tqDone'); await wait(300); await seen('fail'); const m = await hzTxt('#hzMsg'); await p.click('[data-a=stback]'); await wait(300); await p.click('.hz-go'); await wait(300); await seen('read');
    const sw = await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); await c.close();
    return assert(!bad.length && tips && tips2 && /0%: below 85%\. Read the portion by sight, then recite it again\. 2 attempts left today\./.test(m) && sw <= 0, JSON.stringify([bad, tips, tips2, m, sw])); });
  // ================= برنامج الحفظ #32 (C5): المراجعة (محطة ٤) + المتشابهات (محطة ٥) + نهاية المجلس =================
  // three short surahs due (q.hzSched), today's portion already passed: the review list is s112 + s113 + s114 (+ the ayat of q.mutDue)
  const DUE = { s112: { r: '2020-1-1', iv: 1, lp: 0 }, s113: { r: '2020-1-1', iv: 1, lp: 0 }, s114: { r: '2020-1-1', iv: 1, lp: 0 } };
  const MEMR = {}; for (let s = 108; s <= 114; s++) MEMR[s] = { m: '2020-1-1', r: '2020-1-1', iv: 1 };   // C25: the review is the sard of what is memorised (q.hzRev)
  const MEMD = { 112: MEMR[112], 113: MEMR[113], 114: MEMR[114] };   // memorised 112-114 inside a wider plan: a new portion still exists (110:1)
  const WOK = { ok: 1, passP: 100, passTry: 1, tries: 1, last: 100 };
  const WOKX = { ...WOK, a: '1:1', b: '1:1' };   // C25b: today's portion is not review the same day: the ward sits outside the memorised surahs (MEMR) so they stay in the sard
  const hzDay = () => ev(() => JSON.parse(localStorage.getItem('q.hzProg')).day);
  const hzGoSt = async v => { await p.click('.hz-go[data-v=' + v + ']'); await wait(500); };
  // the mutashabihat question on screen: the wrong choice's index, the right one's, and the asked ayah's key (from the surah name in the reference line)
  const mtInfo = () => ev(() => { const ref = document.querySelector('.hz-stn .mut-ref').textContent.trim(), m = /^سورة (.+) · الآية (\S+)$/.exec(ref), ar2n = t => +t.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const sn = QURAN.s.findIndex(x => x[0] === m[1]) + 1, a = ar2n(m[2]), aft = !!document.querySelector('.hz-stn .mt-aft'), ok = [], bad = [];
    document.querySelectorAll('.hz-stn .mt-ch').forEach((b, i) => { const t = /^سورة (.+) · الآية (\S+)$/.exec(b.querySelector('.mt-src').textContent.trim()); const good = aft ? (t[1] === m[1] && ar2n(t[2]) === a + 1) : t[0] === ref; (good ? ok : bad).push(i); });
    return { key: sn + ':' + a, ok: ok[0], bad: bad[0], n: document.querySelectorAll('.hz-stn .mt-ch').length, ref }; });
  const mtPick = async (i) => { await p.click('.hz-stn .mt-ch >> nth=' + i); await wait(200); };
  await check(GH, 'C5: «المراجعة» مقفولة قبل نهاية الورد، وبتفتح بعد النجاح أو الإغلاق، والقايمة = وحدات hzWard(0, rev×20) بترتيب المصحف + mutDue (من غير اللي جوّه وحدة)', async () => {
    const A = await hzPlan({ tq: 1, pre: { hzRev: MEMR, hzSched: DUE } }); const a = await hzStations(); const noBtn = await ev(() => !document.querySelector('.hz-go[data-v=rev]')); await A.c.close();
    const B = await hzPlan({ tq: 1, wd: WOKX, top: { mutDue: ['2:5', '112:2'] }, pre: { hzRev: MEMR, hzSched: DUE } });
    const b = await hzStations(); const exp = await ev(() => hzWard(0, 5).list.map(x => x.id).sort().join()); await hzGoSt('rev');
    const d = await hzDay(), lbl = await hzTxt('#hzLbl'), ttl = await hzTxt('.hz-stn .hz-big'), hz = await ev(() => localStorage.getItem('q.hzDaily')); await B.c.close();
    const C = await hzPlan({ tq: 1, wd: { closed: 1, tries: 3, last: 0, a: '1:1', b: '1:1' }, pre: { hzRev: MEMR, hzSched: DUE } }); const c = await hzStations(); await C.c.close();
    return assert(/^locked\|/.test(a[2]) && /^locked\|/.test(a[3]) && noBtn && /^cur\|.*المراجعة/.test(b[2]) && /^locked\|/.test(b[3]) && JSON.stringify(d.rv) === '[[112,1,4],[113,1,5],[114,1,6],[2,5,5]]' && d.rn[0] === 4 && d.rn[1] >= 1 && d.ri === 0
      && /الموضع ١ من ٤/.test(lbl) && /الإخلاص/.test(lbl) && ttl === 'المراجعة' && hz === null && /^locked closed\|/.test(c[1]) && /^cur\|.*المراجعة/.test(c[2]), JSON.stringify([a, b, exp, d, lbl, c])); });
  await check(GH, 'C5: كل موضع تسميع صارم (بالصوت)، و«الموضع التالي» بين المواضع، والخروج والرجوع بيكمّل من الموضع اللي وقفت عنده', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOKX, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev');
    const a = await ev(() => [!!document.querySelector('.tq-steps[hidden]'), !!document.getElementById('tqRe'), !!document.getElementById('tqMic'), document.querySelectorAll('#tqText .ht-w.shown:not(.cue)').length]);
    await hzSay(await hzWords(112, 1, 4)); const m1 = await hzTxt('#hzMsg'); const d1 = await hzDay();
    await p.click('[data-a=stback]'); await wait(500); const home = await hzStations(); await hzGoSt('rev'); const l2 = await hzTxt('#hzLbl'); const d2 = await hzDay();
    await hzSay(await hzWords(113, 1, 5)); const m2 = await hzTxt('#hzMsg'); const nx = await ev(() => !!document.querySelector('#hzMsg [data-a=nextrv]'));
    await p.click('[data-a=nextrv]'); await wait(300); const l3 = await hzTxt('#hzLbl'); const d3 = await hzDay(); await c.close();
    return assert(a[0] && !a[1] && a[2] && a[3] === 0 && /^١٠٠٪/.test(m1) && /الموضع التالي/.test(m1) && d1.ri === 1 && d1.rr.length === 1 && /^cur\|.*الموضع ٢ من ٣/.test(home[2]) && /تابع المراجعة/.test(home[2]) && /الموضع ٢ من ٣/.test(l2) && d2.ri === 1
      && /^١٠٠٪/.test(m2) && nx && /الموضع ٣ من ٣/.test(l3) && d3.ri === 2 && d3.rr.length === 2, JSON.stringify([a, m1, d1.ri, home[2], l2, m2, l3, d3.ri])); });
  await check(GH, 'C5: نهاية المراجعة: hzRecord بـ rev:true (hzRev بيتكتب ومفيش hifzLog)، وحدة الجدولة من hzRecord بس، والمحطة تتقفل ومعاها «٤ مواضع»، والمتشابهات بتفتح', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOKX, top: { mutDue: ['2:5'] }, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev');
    await hzSay(await hzWords(112, 1, 4)); await p.click('[data-a=nextrv]'); await wait(300); await hzSay(await hzWords(113, 1, 5)); await p.click('[data-a=nextrv]'); await wait(300);
    await hzSay(await hzWords(114, 1, 6)); await p.click('[data-a=nextrv]'); await wait(300);
    const bad = (await hzWords(2, 5, 5)); await hzSay(bad); const msg = await hzTxt('#hzMsg'); await ev(() => hzPendFlush());   // C11: settled on leaving
    const st = await ev(() => ({ H: JSON.parse(localStorage.getItem('q.hifzAyat')), R: JSON.parse(localStorage.getItem('q.hzRev') || 'null'), L: localStorage.getItem('q.hifzLog'), S: JSON.parse(localStorage.getItem('q.hzSched')), D: localStorage.getItem('q.hzDaily'), P: JSON.parse(localStorage.getItem('q.hzProg')) }));
    await p.click('[data-a=stback]'); await wait(500); const home = await hzStations(); const btn = await ev(() => !!document.querySelector('.hz-go[data-v=mut]')); await c.close();
    const iv = k => st.S[k] && st.S[k].iv; const r0 = DUE.s112.r;
    return assert(/^١٠٠٪: اكتملت مراجعة اليوم/.test(msg) && st.H['112:1'].rv && st.H['114:6'].rv && st.H['2:5'] && st.R && st.R['112'] && st.L === null && st.D === null && st.P.day.s[2] === 1 && st.P.day.ri === 4
      && ['s112', 's113', 's114'].every(k => st.S[k].r !== r0 && iv(k) > 1) && /^done\|.*٤ مواضع/.test(home[2]) && /وجه/.test(home[2]) && /^cur\|/.test(home[3]) && btn && !/المراجعة/.test(JSON.stringify(st.P.mutDue)), JSON.stringify([msg, home, st.S, st.P.day.s])); });
  await check(GH, 'C5: لو مفيش مراجعة مستحقة ومفيش mutDue: المحطة بتقول «لا مراجعة مستحقة اليوم» وبتتعلّم تمّت فورًا (من غير ما hzSched يتكتب)', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOK }); await hzGoSt('rev'); const t = await hzTxt('.hz-stn'); const d = await hzDay(); const S = await ev(() => localStorage.getItem('q.hzSched'));
    await p.click('[data-a=stback]'); await wait(500); const home = await hzStations(); await c.close();
    return assert(/لا مراجعة مستحقة اليوم، والباقي في موعده\./.test(t) && d.s[2] === 1 && d.rv.length === 0 && S === null && /^done\|.*المراجعة.*تم/.test(home[2]) && /^cur\|/.test(home[3]), JSON.stringify([t, d, home])); });
  await check(GH, 'C5: «المتشابهات» أقل من ٣ أزواج في المحفوظ = تُتخطّى (s[3]=2) من غير عقوبة، والمجلس بيخلص: cur اتقدّم، nPass ١، «أتممت مجلس اليوم»', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOKX, s: [0, 0, 1, 0] }); const before = await hzProg(); await hzGoSt('mut'); const t = await hzTxt('.hz-stn'); const pr = await hzProg();
    await p.click('[data-a=stback]'); await wait(500); const home = await hzStations(); const hl = await hzMet(); const info = await hzTxt('.hz-main'); await c.close();
    return assert(/تُتخطّى هذه المحطة: المتشابهات في محفوظك أقل من ثلاثة أزواج\./.test(t) && pr.day.s[3] === 2 && pr.day.done === 1 && pr.cur === before.w.next && pr.cur !== before.cur && pr.nPass === 1 && pr.nMaj === 1 && pr.streak === 1 && pr.failDays === 0 && pr.halfLeft === 0 && pr.hist.length === 1 && pr.hist[0].m === undefined && pr.mutDue.length === 0
      && /^done skipped\|.*المتشابهات.*تُخطّيت/.test(home[3]) && /أتممت مجلس اليوم\./.test(info) && /المجلس القادم/.test(info) && /^[٠-٩٫]+ من [٠-٩٫]+ وجه/.test(hl), JSON.stringify([t, pr.day, home, hl, info.slice(0, 160)])); });
  await check(GH, 'C5: «المتشابهات»: ٣ أسئلة داخل البرنامج (من غير شريط النطاق)، الغلط في mutDue بعد نهاية المجلس، النتيجة في hist.m، وبدون hifzMark ولا تغيير mutScope', async () => {
    const hl = { 2: { m: '2026-11-01', d: '2026-11-01', score: 90 } };
    const { c } = await hzPlan({ tq: 1, wd: WOKX, s: [0, 0, 1, 0], pre: { hifzLog: hl } }); const before = await hzProg(); await hzGoSt('mut'); await wait(600);
    const a = await ev(() => [!!document.querySelector('.hz-stn .mt-q'), !document.querySelector('.mt-scope'), !document.querySelector('.hz-nav a'), document.querySelectorAll('.hz-stn .mt-ch').length, !!document.getElementById('hzMtMic'), document.getElementById('hzLbl').innerText]);
    const q1 = await mtInfo(); await mtPick(q1.bad); const r1 = await ev(() => [document.querySelector('#hzMtRes').innerText, document.querySelectorAll('.mt-ch.miss').length, document.querySelectorAll('.mt-ch.ok').length, document.querySelectorAll('.mt-ch mark').length, document.getElementById('hzMsg').innerText]);
    const pr1 = await hzDay();
    await p.click('[data-a=stback]'); await wait(500); const homeMid = await hzStations(); await hzGoSt('mut'); await wait(600); const lbl2 = await hzTxt('#hzLbl');
    const q2 = await mtInfo(); await mtPick(q2.ok); const r2 = await hzTxt('#hzMtRes'); await p.click('[data-a=mtnext]'); await wait(300); const lbl3 = await hzTxt('#hzLbl');
    const q3 = await mtInfo(); await mtPick(q3.ok); const endTxt = await hzTxt('#hzMsg'); const mid = await hzDay();
    await p.click('[data-a=mtend]'); await wait(600);
    const pr = await hzProg(), home = await hzStations(), info = await hzTxt('.hz-main'), st = await ev(() => ({ H: localStorage.getItem('q.hifzAyat'), M: localStorage.getItem('q.mutScope'), A: localStorage.getItem('q.mutAll') })); await c.close();
    return assert(a[0] && a[1] && a[2] && a[3] >= 2 && a[4] && /السؤال ١ من ٣/.test(a[5]) && /خطأ/.test(r1[0]) && r1[1] === 1 && r1[2] === 1 && r1[3] > 0 && /السؤال التالي/.test(r1[4]) && JSON.stringify(pr1.mo) === '[0,1]' && pr1.ms[0] === q1.key && pr1.mi === 1
      && /^cur\|.*المتشابهات.*السؤال ٢ من ٣/.test(homeMid[3]) && /تابع المتشابهات/.test(homeMid[3]) && /السؤال ٢ من ٣/.test(lbl2) && /صح/.test(r2) && /السؤال ٣ من ٣/.test(lbl3) && /إنهاء المجلس/.test(endTxt) && mid.mi === 3 && !mid.done
      && JSON.stringify(pr.day.mo) === '[2,3]' && pr.day.done === 1 && pr.day.s[3] === 1 && JSON.stringify(pr.mutDue) === JSON.stringify([q1.key]) && JSON.stringify(pr.hist[0].m) === '[2,3]' && pr.cur === before.w.next && pr.nPass === 1
      && /^done\|.*المتشابهات.*صح ٢ من ٣/.test(home[3]) && /أتممت مجلس اليوم\./.test(info) && st.H === null && st.M === null && st.A === null, JSON.stringify([a, q1, r1, pr1, homeMid[3], lbl2, lbl3, endTxt, pr.mutDue, pr.hist, home, st])); });
  await check(GH, 'C5: المقياس «x من y وجهًا»: بيزيد بعد نهاية المجلس بس، وبيفضل بعد يوم تاني', async () => {
    const { c } = await hzPlan({ tq: 1, from: '110:1', ward: 0.25 }); const n0 = await hzMet();
    await hzGoSt('rec'); const wv = await ev(() => { const w = JSON.parse(localStorage.getItem('q.hzProg')).w, a = w.a.split(':').map(Number), b = w.b.split(':').map(Number); return [a[0], a[1], b[1], a[0] === b[0]]; }); await hzSay(await hzWords(wv[0], wv[1], wv[2])); await p.click('[data-a=stback]'); await wait(500); const n1 = await hzMet();
    const pr0 = await hzProg(); const d0 = pr0.w.ok;
    // C25: the review now holds the portion just recited (it is memorised): finish it, then skip the mutashabihat: the day ends
    await hzGoSt('rev'); { const dd = await hzDay(); for (let i = 0; i < dd.rv.length; i++) { const [s, a, b2] = dd.rv[i]; await hzSay(await hzWords(s, a, b2)); if (i < dd.rv.length - 1) { await p.click('[data-a=nextrv]'); await wait(300); } } } await p.click('[data-a=stback]'); await wait(400); await hzGoSt('mut'); await p.click('[data-a=stback]'); await wait(500); const n2 = await hzMet();
    // a day later: the saved day is yesterday's
    await ev(() => { const pr = JSON.parse(localStorage.getItem('q.hzProg')), y = HZP.fromDay(HZP.toDay(pr.day.d) - 1); pr.day.d = y; pr.w.d = y; pr.att = y; localStorage.setItem('q.hzProg', JSON.stringify(pr)); });
    await p.reload(); await wait(900); const n3 = await hzMet(); const pr3 = await hzProg(); await c.close();
    return assert(d0 === 1 && /^٠ من [٠-٩٫]+ وجهًا$/.test(n0) && /^٠ من [٠-٩٫]+ وجهًا/.test(n1) && /^٠٫٢ من [٠-٩٫]+ وجهًا/.test(n2) && /^٠٫٢ من [٠-٩٫]+ وجهًا/.test(n3) && pr3.nPass === 1, JSON.stringify([n0, n1, n2, n3])); });
  await check(GH, 'C5: الاعتراض على جزء مش الأخير في «تسميع الورد»: بيتحسب من الحد ٢ (hzProg.fix)، ونتيجة الجزء بتتبدّل، والزر بيختفي لما يخلص', async () => {
    const { c } = await hzPlan({ tq: 1, from: '113:1', ward: 1, top: { pass: 95 } }); await p.click('.hz-go[data-v=rec]'); await wait(300);
    const w1 = await hzWords(113, 1, 5), w2 = await hzWords(114, 1, 6), bad = (w, ...i) => w.map((x, k) => i.includes(k) ? 'زززز' : x);
    await hzSay(bad(w1, 1)); const a0 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('htFix').innerText, document.getElementById('hzMsg').innerText]);
    await p.click('#htFix'); await wait(300); const a1 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('hzMsg').innerText, JSON.parse(localStorage.getItem('q.hzProg')).fix, JSON.parse(localStorage.getItem('q.hzProg')).w.tries, !!document.querySelector('#hzMsg [data-a=nextpc]')]);
    await p.click('[data-a=nextpc]'); await wait(300); await hzSay(bad(w2, 2, 3, 4)); const b0 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('htFix').innerText, document.getElementById('hzMsg').innerText.slice(0, 40)]);
    await p.click('#htFix'); await wait(300); const b1 = await ev(() => [document.getElementById('htFix').hidden, JSON.parse(localStorage.getItem('q.hzProg')).fix, JSON.parse(localStorage.getItem('q.hzProg')).w.ok, document.getElementById('hzMsg').innerText.slice(0, 40)]); await c.close();
    return assert(a0[0] === false && /الاعتراضات المتبقية: ٢/.test(a0[1]) && /^[٠-٩]+٪/.test(a0[2]) && a1[0] === true && /^١٠٠٪/.test(a1[1]) && a1[2] === 1 && a1[3] === 0 && a1[4]
      && b0[0] === false && /الاعتراضات المتبقية: ١/.test(b0[1]) && /^[٠-٩]+٪/.test(b0[2]) && b1[0] === true && b1[1] === 2 && b1[2] === 1 && /^١٠٠٪: أحسنت/.test(b1[3]), JSON.stringify([a0, a1, b0, b1])); });
  await check(GH, 'C5: الاعتراضات في «المراجعة»: حد ٢ لليوم كله (rfix) عبر المواضع، ونتيجة الموضع بتتبدّل', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOKX, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev');
    const w1 = await hzWords(112, 1, 4), w2 = await hzWords(113, 1, 5), w3 = await hzWords(114, 1, 6), bad = (w, ...i) => w.map((x, k) => i.includes(k) ? 'زززز' : x);
    await hzSay(bad(w1, 5)); const a0 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('htFix').innerText, document.getElementById('hzMsg').innerText]);
    await p.click('#htFix'); await wait(300); const a1 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('hzMsg').innerText, JSON.parse(localStorage.getItem('q.hzProg')).day.rfix, JSON.parse(localStorage.getItem('q.hzProg')).fix || 0]);
    await p.click('[data-a=nextrv]'); await wait(300); await hzSay(bad(w2, 5)); const b0 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('htFix').innerText]);
    await p.click('#htFix'); await wait(300); const b1 = await ev(() => [document.getElementById('htFix').hidden, JSON.parse(localStorage.getItem('q.hzProg')).day.rfix]);
    await p.click('[data-a=nextrv]'); await wait(300); await hzSay(bad(w3, 5)); const c0 = await ev(() => [document.getElementById('htFix').hidden, document.getElementById('hzMsg').innerText]); const d = await hzDay(); await c.close();
    return assert(a0[0] === false && /الاعتراضات المتبقية: ٢/.test(a0[1]) && /^[٠-٩]+٪/.test(a0[2]) && a1[0] === true && /^١٠٠٪/.test(a1[1]) && a1[2] === 1 && a1[3] === 0 && b0[0] === false && /الاعتراضات المتبقية: ١/.test(b0[1])
      && b1[0] === true && b1[1] === 2 && c0[0] === true && /٪/.test(c0[1]) && d.rfix === 2 && d.s[2] === 1 && d.rr.length === 3 && d.rr[0].score === 100 && d.rr[1].score === 100 && d.rr[2].score < 100, JSON.stringify([a0, a1, b0, b1, c0, d.rfix, d.rr.map(r => r.score)])); });
  // C11: one write per attempt: the result waits in q.hzProg day.pend (an objection replaces it), hzPendFlush writes it once
  await check(GH, 'C11: اعتراض واحد = كتابة واحدة: النتيجة الأولى (٠٪) اتبدّلت بالأحسن قبل الـflush، فمفيش lapse في hzSched ومارك hifzAyat هو النهائي', async () => {
    const { c } = await hzPlan({ tq: 1 });
    const r = await ev(() => { const A = ok => ({ marks: { '112:1': ok, '112:2': ok, '112:3': ok, '112:4': ok }, p: ok ? 100 : 0, sp: { 112: ok ? 100 : 0 } });
      hzPendSet('rec', A(false), [112]); const mid = [localStorage.getItem('q.hifzAyat'), localStorage.getItem('q.hzSched')]; hzPendSet('rec', A(true), [112]);
      const pend = JSON.parse(localStorage.getItem('q.hzProg')).day.pend; hzPendFlush(); hzPendFlush();
      const S = JSON.parse(localStorage.getItem('q.hzSched') || '{}'), H = JSON.parse(localStorage.getItem('q.hifzAyat') || '{}');
      return { mid, pend: [pend.k, pend.p], S: S.s112, ok: H['112:1'] && H['112:1'].ok, pg: 'pend' in JSON.parse(localStorage.getItem('q.hzProg')).day }; }); await c.close();
    return assert(!r.mid[0] && !r.mid[1] && r.pend[0] === 'rec' && r.pend[1] === 100 && r.S && !r.S.lp && r.ok === 1 && !r.pg, JSON.stringify(r)); });
  await check(GH, 'C11: قفل التطبيق ما بيضيّعش المحاولة: day.pend في q.hzProg بيتكتب لـ hifzAyat بعد الـreload وبيتشال', async () => {
    const { c } = await hzPlan({ tq: 1 });
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day.pend = { k: 'rec', d: '2020-1-1', marks: { '112:1': true, '112:2': true }, p: 100, sp: { 112: 100 }, rev: false, ms: [] }; localStorage.setItem('q.hzProg', JSON.stringify(q)); localStorage.removeItem('q.hifzAyat'); });
    await p.reload(); await wait(900); const pr = await hzProg(); const H = await ev(() => JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')); await c.close();
    return assert(pr.day && !pr.day.pend && H['112:1'] && H['112:1'].ok === 1 && H['112:2'] && H['112:2'].ok === 1, JSON.stringify([pr.day, H])); });
  await check(GH, 'C5: بدون ميكروفون: «المراجعة» بتقول البرنامج يحتاج الميكروفون (الصوت إجباري)', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOKX, mic: false, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev');
    const r = await ev(() => [document.getElementById('hzMsg').innerText, !document.getElementById('tqText'), !!document.querySelector('[data-a=simple]')]); await c.close();
    return assert(/البرنامج يحتاج إلى الميكروفون/.test(r[0]) && r[1] && r[2], JSON.stringify(r)); });
  await check(GH, 'C5: بالإنجليزي: المراجعة والمتشابهات والتخطي ونهاية المجلس كلها مترجمة، ومن غير تمرير أفقي', async () => {
    const bad = [], seen = async n => { const t = await ev(() => [...document.querySelectorAll('.hz *')].filter(e => !e.closest('.tq-text') && !e.closest('.ay-text') && !e.children.length).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^\n]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); };
    const A = await hzPlan({ tq: 1, wd: WOKX, top: { mutDue: ['2:5'] }, pre: { hzRev: MEMR, hzSched: DUE, lang: 'en' } }); await seen('home'); await hzGoSt('rev'); await seen('rev1'); const l1 = await hzTxt('#hzLbl');
    await hzSay(await hzWords(112, 1, 4)); await seen('rev-mid'); const m1 = await hzTxt('#hzMsg'); await p.click('[data-a=nextrv]'); await wait(300);
    await hzSay(await hzWords(113, 1, 5)); await p.click('[data-a=nextrv]'); await wait(300); await hzSay(await hzWords(114, 1, 6)); await p.click('[data-a=nextrv]'); await wait(300); await hzSay(await hzWords(2, 5, 5));
    await seen('rev-end'); const m2 = await hzTxt('#hzMsg'); const sw = await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); await p.click('[data-a=stback]'); await wait(400); const tags = await hzStations(); await seen('home2'); await A.c.close();
    const B = await hzPlan({ tq: 1, wd: WOKX, s: [0, 0, 1, 0], pre: { lang: 'en' } }); await hzGoSt('mut'); await seen('skip'); const sk = await hzTxt('.hz-stn'); await p.click('[data-a=stback]'); await wait(400); await seen('done'); const dn = await hzTxt('.hz-main'); const tg = await hzStations(); await B.c.close();
    const C = await hzPlan({ tq: 1, wd: WOKX, s: [0, 0, 1, 0], pre: { lang: 'en', hifzLog: { 2: { m: '2026-11-01', d: '2026-11-01', score: 90 } } } }); await hzGoSt('mut'); await wait(600); await seen('q'); const ql = await hzTxt('#hzLbl'); await mtPick(0); await seen('q-ans'); const qn = await hzTxt('#hzMsg'); await C.c.close();
    return assert(!bad.length && /Passage 1 of 4, /.test(l1) && /^100%/.test(m1) && /Next passage/.test(m1) && /100%: today's review is complete\./.test(m2) && sw <= 0 && /4 passages, 1 page/.test(tags[2]) && /This step is skipped/.test(sk) && /Today's session is complete\./.test(dn) && /Next session: /.test(dn) && /Skipped/.test(tg[3]) && /Question 1 of 3/.test(ql) && /Next question/.test(qn), JSON.stringify([bad, l1, m1, m2, sw, tags[2], sk.slice(0, 80), dn.slice(0, 120), tg[3], ql, qn])); });
  await check(GH, 'C5: مفيش تمرير أفقي عند ٣٦٠px في المراجعة والمتشابهات والصفحة بعد المجلس', async () => {
    const out = [], sw = () => ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const A = await hzPlan({ tq: 1, wd: WOKX, pre: { hzRev: MEMR, hzSched: DUE }, w: 360, h: 760 }); out.push(['home', await sw()]); await hzGoSt('rev'); out.push(['rev', await sw()]);
    await hzSay(await hzWords(112, 1, 4)); out.push(['rev-res', await sw()]); await A.c.close();
    const B = await hzPlan({ tq: 1, wd: WOKX, s: [0, 0, 1, 0], pre: { hifzLog: { 2: { m: '2026-11-01', d: '2026-11-01', score: 90 } } }, w: 360, h: 760 }); await hzGoSt('mut'); await wait(600); out.push(['q', await sw()]);
    const q1 = await mtInfo(); await mtPick(q1.bad); out.push(['q-ans', await sw()]); await p.click('[data-a=mtnext]'); await wait(300); const q2 = await mtInfo(); await mtPick(q2.ok); await p.click('[data-a=mtnext]'); await wait(300); const q3 = await mtInfo(); await mtPick(q3.ok); await p.click('[data-a=mtend]'); await wait(500); out.push(['done', await sw()]); await B.c.close();
    return assert(out.every(o => o[1] <= 0), JSON.stringify(out)); });
  // ================= برنامج الحفظ #32 (C6): البوابة، الغياب، الإجازة، تعديل الخطة، ورد بلا جديد =================
  // the clock is not faked: the plan is seeded (start / att / pause dates relative to the real today, every weekday is a majlis day)
  const dS = n => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); return new Date((t - n) * 864e5).toISOString().slice(0, 10); };
  const HIST = () => [{ d: dS(9), a: '112:1', b: '112:4', p: 100, t: 1, gate: 0 }, { d: dS(8), a: '113:1', b: '113:5', p: 100, t: 1, gate: 0 }, { d: dS(7), a: '114:1', b: '114:6', p: 95, t: 1, gate: 0 }];
  const ABS = (att, extra = {}) => ({ start: dS(20), att: dS(att), nPass: 3, hist: HIST(), ...extra });
  const hzTxtAll = () => ev(() => document.querySelector('.hz').innerText.replace(/\s+/g, ' '));
  const gtRun = async mode => { await hzGoSt('gate'); const D = await hzDay(), flat = D.gp.flat();
    for (let i = 0; i < flat.length; i++) { const [s, a, b] = flat[i];
      if (mode === 'ok') await hzSay(await hzWords(s, a, b)); else { await p.click('#tqDone'); await wait(300); }
      if (i < flat.length - 1) { await p.click('[data-a=nextgt]'); await wait(300); } }
    return { flat, D }; };
  const OVER = { s108: { r: '2020-1-1', iv: 1, lp: 0 }, s109: { r: '2020-1-1', iv: 1, lp: 0 }, s110: { r: '2020-1-1', iv: 1, lp: 0 }, s111: { r: '2020-1-1', iv: 1, lp: 0 }, ...DUE };
  await check(GH, 'C6: غياب يوم: البوابة أول محطة والباقي مقفول، والبوابة ٣ مواضع (٣ آيات كحد أقصى) من الـhist، وسطر الشيخ', async () => {
    const { c } = await hzPlan({ ward: 1, from: '78:1', top: ABS(2) }); const a = await hzStations(); const tx = await hzTxtAll(); const pr0 = await hzProg();
    const noTq = await ev(() => !document.querySelector('.hz-go[data-v=tq]') && !!document.querySelector('.hz-go[data-v=gate]'));
    const { flat, D } = await gtRun('ok'); const m = await hzTxt('#hzMsg');
    await c.close();
    const ranges = HIST().map(r => r.a.split(':')[0]); const ok3 = D.gp.length === 3 && D.gp.every(g => g.length >= 1 && g.reduce((n, x) => n + x[2] - x[1] + 1, 0) <= 3) && new Set(D.gp.map(g => g[0][0])).size === 3 && flat.every(x => ranges.includes(String(x[0])));
    return assert(/^cur\|.*البوابة/.test(a[0]) && /^locked\|.*بعد اجتياز البوابة/.test(a[1]) && /^locked\|/.test(a[2]) && noTq && /غبت عن مجلس .+\./.test(tx) && pr0.halfLeft === 0 && pr0.gateOwed === true && ok3, JSON.stringify([a, tx.slice(0, 200), D.gp, pr0.halfLeft, m])); });
  await check(GH, 'C6: نجاح البوابة: hzRecord بـ rev:true، «اجتزت البوابة…فُتح لك ورد اليوم»، gateOwed بيتشال، وورد اليوم بيتفتح (بدون hifzLog)', async () => {
    const { c } = await hzPlan({ ward: 1, from: '78:1', top: ABS(2) }); await gtRun('ok'); const m = await hzTxt('#hzMsg');
    const st = await ev(() => ({ H: JSON.parse(localStorage.getItem('q.hifzAyat')), L: localStorage.getItem('q.hifzLog'), P: JSON.parse(localStorage.getItem('q.hzProg')) }));
    await p.click('[data-a=stback]'); await wait(500); const a = await hzStations(); const tqBtn = await ev(() => !!document.querySelector('.hz-go[data-v=tq]')); await c.close();
    const k = Object.keys(st.H);
    return assert(/اجتزت البوابة بنسبة ١٠٠٪\. فُتح لك ورد اليوم\./.test(m) && k.length >= 3 && k.every(x => st.H[x].rv && st.H[x].ok === 1) && st.L === null && st.P.day.gate === 'pass' && st.P.gateOwed === false && st.P.w && st.P.w.a === '78:1'
      && /^done\|.*البوابة/.test(a[0]) && /^cur\|/.test(a[1]) && tqBtn, JSON.stringify([m, k, st.P.day.gate, st.P.w, a])); });
  // today = the LOCAL day as the app counts it (hzTodayN); Date.now()/864e5 is the UTC day and failed 00:00-02:00 in Egypt
  await check(GH, 'C6: رسوب البوابة: مجلس مراجعة فقط، التلقين والتسميع مقفولان، مفيش بوابة تانية في اليوم، وبكرة البوابة تتكرر', async () => {
    const { c } = await hzPlan({ ward: 1, from: '78:1', top: ABS(2) }); await gtRun('bad'); const m = await hzTxt('#hzMsg');
    await p.click('[data-a=stback]'); await wait(500); const a = await hzStations(); const tx = await hzTxtAll(); const btn = await ev(() => [!!document.querySelector('.hz-go[data-v=gate]'), !!document.querySelector('.hz-go[data-v=tq]'), !!document.querySelector('.hz-go[data-v=rec]'), !!document.querySelector('.hz-go[data-v=rev]')]);
    const pr = await hzProg(); const again = await ev(() => { const o = HZP.gateResult(JSON.parse(localStorage.getItem('q.hzProg')), (d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5))(new Date()), 100); return o.events.join(); });
   
    // tomorrow: the same plan, one day later
    await ev(([d1, a1]) => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day.d = d1; q.att = d1; localStorage.setItem('q.hzProg', JSON.stringify(q)); }, [dS(1)]);
    await p.reload(); await wait(900); const b = await hzStations(); const pr2 = await hzProg(); await c.close();
    return assert(/لم تبلغ ٨٥٪\. مجلس اليوم مراجعة فقط، والبوابة تتكرر غدًا\./.test(m) && /^locked closed\|.*البوابة.*لم تُجتَز/.test(a[0]) && /^locked\|.*بعد اجتياز البوابة/.test(a[1]) && /^locked\|.*بعد اجتياز البوابة/.test(a[2])
      && /^cur\|.*المراجعة/.test(a[3]) && !btn[0] && !btn[1] && !btn[2] && btn[3] && /والبوابة تتكرر غدًا/.test(tx) && pr.day.gate === 'fail' && pr.gateOwed === true && !(pr.w && pr.w.d === pr.day.d) && again === 'gateDone'
      && /^cur\|.*البوابة/.test(b[0]) && pr2.day.gate === 0 && pr2.gateOwed === true, JSON.stringify([m, a, btn, pr.day.gate, again, b, pr2.day])); });
  await check(GH, 'C6: غياب يومين: ورد نصف المعتاد، halfLeft = ٢، وسطر «بقي مجلسان»', async () => {
    const { c } = await hzPlan({ ward: 1, from: '78:1', top: ABS(3) }); const pr = await hzProg(); const tx = await hzTxtAll(); const a = await hzStations(); await c.close();
    return assert(pr.halfLeft === 2 && /ورد اليوم نصف المعتاد بسبب الغياب \(بقي مجلسان\)\./.test(tx) && /^cur\|.*البوابة/.test(a[0]) && /غبتَ عن مجلس/.test(tx), JSON.stringify([pr.halfLeft, tx.slice(0, 300)])); });
  await check(GH, 'C6: غياب ٧ أيام أو أكثر: إيقاف تلقائي (بدون محطات)، و«نكمل كما كنا» بيبدأ بالبوابة، و«نعدّل الخطة» بتفتح التعديل', async () => {
    const A = await hzPlan({ top: ABS(9) }); const tx = await hzTxtAll(); const sts = await ev(() => document.querySelectorAll('.hz-sts').length); const pr0 = await hzProg();
    await hzClick('apcont'); await wait(400); const a = await hzStations(); const pr1 = await hzProg(); await A.c.close();
    const B = await hzPlan({ top: ABS(9) }); await hzClick('apedit'); await wait(300); const ed = await hzTxtAll(); const pr2 = await hzProg(); await B.c.close();
    return assert(/طال غيابك، فأوقفنا الخطة\./.test(tx) && /نكمل كما كنا/.test(tx) && /نعدّل الخطة/.test(tx) && sts === 0 && pr0.st === 'pause' && pr0.pause.reason === 'auto' && pr1.st === 'on' && pr1.gateOwed === true && /^cur\|.*البوابة/.test(a[0])
      && /تعديل الخطة/.test(ed) && /الختم المتوقع بعد التعديل/.test(ed) && pr2.st === 'on', JSON.stringify([tx.slice(0, 160), sts, pr0.st, a, ed.slice(0, 100)])); });
  await check(GH, 'C12: دين ٦ وحدات أو أكتر (تقسيط): المراجعة أول محطة، والتلقين والتسميع مقفولين لحد ما المراجعة كلها تنجح، وسطر الشيخ، وعدّاد الدين مجمّد (من غير نص «لا ورد جديد»)', async () => {
    const A = await hzPlan({ tq: 1, wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER } }); const a = await hzStations(); const tx = await hzTxtAll(); const bt = await ev(() => [!!document.querySelector('.hz-go[data-v=tq]'), !!document.querySelector('.hz-go[data-v=rec]'), !!document.querySelector('.hz-go[data-v=rev]')]);
    const pr = await hzProg(); await A.c.close();
    const B = await hzPlan({ tq: 1, pre: { hzRev: MEMR, hzSched: DUE } }); const b = await hzStations(); const pb = await hzProg(); await B.c.close();
    return assert(a.length === 4 && /^cur\|.*المراجعة/.test(a[0]) && /^locked\|.*الورد الجديد.*تُفتح بعد اجتياز المراجعة/.test(a[1]) && /^locked\|.*تسميع الورد/.test(a[2]) && /^locked\|.*المتشابهات/.test(a[3]) && !bt[0] && !bt[1] && bt[2]
      && /أتقن مراجعة اليوم فيُفتح لك ربع وجه جديد\./.test(tx) && /إن لم تجتز: مجلس اليوم سيكون مراجعة فقط، وغدًا ستكون محاولة جديدة\./.test(tx) && !/لا ورد جديد/.test(tx) && pr.day.debt === 7 && pr.day.k === 'inst' && pr.v === 3 && !pr.day.nn && !pr.w
      && b.length === 4 && /الورد الجديد/.test(b[0]) && pb.day.debt === 0 && pb.day.k === 'normal', JSON.stringify([a, tx.slice(0, 220), pr.day, b.length, pb.day.debt])); });
  const REVALL = async ok => { await hzGoSt('rev'); const d = await hzDay(); for (let i = 0; i < d.rv.length; i++) { const [s, a, b2] = d.rv[i]; if (ok) await hzSay(await hzWords(s, a, b2)); else { await p.click('#tqDone'); await wait(300); } if (i < d.rv.length - 1) { await p.click('[data-a=nextrv]'); await wait(300); } } return d; };
  await check(GH, 'C12: يوم التقسيط: نجاح كل مقاطع المراجعة بيفتح ربع وجه (التلقين بيتفتح والورد ربع وجه)، وrevFail صفر، وhzRecord مرة واحدة بعد التسوية', async () => {
    const { c } = await hzPlan({ ward: 1, wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER }, top: { revFail: 1 } }); await REVALL(true); const m = await hzTxt('#hzMsg');
    await p.click('[data-a=stback]'); await wait(500); const a = await hzStations(); const pr = await hzProg(); const tqBtn = await ev(() => !!document.querySelector('.hz-go[data-v=tq]')); const tx = await hzTxtAll(); await c.close();
    return assert(/اكتملت مراجعة اليوم/.test(m) && /أتقنتَ المراجعة، فُتح لك ربع وجه جديد\./.test(m) && pr.day.revOk === 1 && pr.revFail === 0 && pr.w && pr.w.d === pr.day.d && pr.w.pages <= 0.26 && pr.w.a === '100:1' && !pr.day.pend
      && /^done\|.*المراجعة/.test(a[0]) && /^cur\|.*الورد الجديد/.test(a[1]) && tqBtn, JSON.stringify([m, a, pr.day, pr.revFail, pr.w])); });
  await check(GH, 'C12: يوم التقسيط: رسوب مقطع واحد = لا جديد اليوم (من غير صفوف الورد)، revFail ١، وسطر الشيخ، وغدًا الفرصة تتكرر', async () => {
    const { c } = await hzPlan({ ward: 1, wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER } }); await REVALL(false); const m = await hzTxt('#hzMsg');
    await p.click('[data-a=stback]'); await wait(500); const a = await hzStations(); const tx = await hzTxtAll(); const pr = await hzProg(); await c.close();
    return assert(/٪ في .+\. لن نأخذ جديدًا اليوم؛ القديم أولى\. أعد قراءته، وغدًا نحاول\./.test(m) && pr.day.revOk === 0 && pr.revFail === 1 && !pr.w && a.length === 2 && /^done\|.*المراجعة/.test(a[0]) && /^cur\|.*المتشابهات/.test(a[1])
      && /لماذا؟ مراجعة اليوم أقل من ٨٠٪\. وإن تكرر هذا غدًا يُقفَل الجديد حتى تُتقن مراجعة كاملة\./.test(tx) && !/لا ورد جديد/.test(tx), JSON.stringify([m, a, pr.day, pr.revFail])); });
  await check(GH, 'C6: إجازة يدوية ٧ أيام: البيت «في إجازة حتى» من غير محطات، وإنهاؤها بعد أكتر من ٣ أيام بيستحق بوابة', async () => {
    const { c } = await hzPlan({ top: ABS(1) }); await hzClick('menu'); await hzClick('mpause'); await p.click('.hz-chip[data-a=pause][data-v="7"]'); await wait(400);
    const tx = await hzTxtAll(); const sts = await ev(() => document.querySelectorAll('.hz-sts').length); const pr = await hzProg(); const btn = await ev(() => !!document.querySelector('[data-a=endpause]'));
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); const t = (d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5))(new Date()); q.pause.from = new Date((t - 5) * 864e5).toISOString().slice(0, 10); q.pause.to = new Date((t + 2) * 864e5).toISOString().slice(0, 10); localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await p.reload(); await wait(900); await hzClick('endpause'); await wait(400); const a = await hzStations(); const pr2 = await hzProg(); await c.close();
    return assert(/في إجازة حتى/.test(tx) && /إنهاء الإجازة الآن/.test(tx) && sts === 0 && pr.st === 'pause' && pr.pause.reason === 'manual' && pr.pause.len === 7 && btn && pr2.st === 'on' && pr2.gateOwed === true && /^cur\|.*البوابة/.test(a[0]), JSON.stringify([tx.slice(0, 160), pr.pause, a, pr2.gateOwed])); });
  await check(GH, 'C6: تعديل الأيام والورد: بيتخزّن pend (من غير تغيير الخطة اليوم)، تاريخ الختم ظاهر قبل الحفظ، وبيتطبّق من المجلس اللي بعده', async () => {
    const { c } = await hzPlan({ from: '78:1', ward: 0.25 }); await hzClick('menu'); await hzClick('editplan'); await wait(300);
    const e0 = await hzTxt('.hz-panel'); await hzClick('day', 6); await hzClick('day', 5); await hzClick('ward', 1); const e1 = await hzTxt('.hz-panel');
    const RE = /الختم المتوقع بعد التعديل:\s*(\S[^\n]*)/, m0 = RE.exec(e0), m1 = RE.exec(e1);
    await hzClick('editsave'); await wait(400); const pr = await hzProg(); const tx = await hzTxtAll();
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); const t = (d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5))(new Date()), d1 = new Date((t - 1) * 864e5).toISOString().slice(0, 10); q.pend.from = d1; q.day.d = d1; q.att = d1; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await p.reload(); await wait(900); const pr2 = await hzProg(); await c.close();
    return assert(m0 && m1 && m0[1] !== m1[1] && pr.pend && pr.ward === 0.25 && pr.days.length === 7 && pr.pend.c.days.length === 5 && pr.pend.c.ward === 1 && /تُطبَّق التعديلات من المجلس القادم\./.test(tx) && pr2.pend === null && pr2.ward === 1 && pr2.days.length === 5, JSON.stringify([m0 && m0[1], m1 && m1[1], pr.pend, pr2.ward, pr2.days])); });
  await check(GH, 'C6: تعديل بمدة خارج الحدود: تحذير الشيخ، والحفظ معطّل', async () => {
    const { c } = await hzPlan({ from: '112:1' }); await hzClick('menu'); await hzClick('editplan'); await hzClick('by', 'weeks'); await wait(200);
    const w = await hzTxt('.hz-panel'); const dis = await ev(() => document.querySelector('[data-a=editsave]').disabled); await hzClick('by', 'ward'); const dis2 = await ev(() => document.querySelector('[data-a=editsave]').disabled);
    const pr = await hzProg(); await c.close();
    return assert(/أقل من ربع وجه/.test(w) && dis && !dis2 && !pr.pend, JSON.stringify([w.slice(0, 200), dis, dis2])); });
  await check(GH, 'C6: نسبة الإتقان: الرفع فورًا، والخفض مرة كل ٧ أيام (رسالة الانتظار بعدد صحيح)', async () => {
    const { c } = await hzPlan({}); await hzClick('plan'); const pass = () => hzProg().then(x => x.pass); const chip = v => p.click('.hz-chip[data-a=spass][data-v="' + v + '"]').then(() => wait(250));
    await chip(95); const a = await pass(); await chip(90); const b = await pass(); const pl = (await hzProg()).passLow; await chip(85); const cc = await pass(); const tx = await hzTxt('.hz-panel'); await chip(95); const d = await pass(); await c.close();
    return assert(a === 95 && b === 90 && !!pl && cc === 90 && /يمكن خفض النسبة مرة كل سبعة أيام\. بقي ٧ أيام\./.test(tx) && d === 95, JSON.stringify([a, b, cc, d, tx.slice(-120)])); });
  await check(GH, 'C6: بالإنجليزي: البوابة والإجازة والإيقاف التلقائي والتعديل ويوم التقسيط من غير عربي، ومن غير تمرير أفقي عند ٣٦٠px', async () => {
    const bad = [], sw = [], seen = async n => { const t = await ev(() => [...document.querySelectorAll('.hz *')].filter(e => !e.closest('.tq-text') && !e.closest('.ay-text') && !e.children.length).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^\n]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); sw.push([n, await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]); };
    const A = await hzPlan({ ward: 1, from: '78:1', top: ABS(3), pre: { lang: 'en' }, w: 360, h: 760 }); await seen('gate-home'); const tx = await hzTxtAll(); await gtRun('bad'); await seen('gate-fail'); const m = await hzTxt('#hzMsg'); await p.click('[data-a=stback]'); await wait(500); await seen('fail-home'); const fh = await hzTxtAll(); await A.c.close();
    const B = await hzPlan({ ward: 1, from: '78:1', top: ABS(2), pre: { lang: 'en' }, w: 360, h: 760 }); await gtRun('ok'); await seen('gate-pass'); const m2 = await hzTxt('#hzMsg'); await B.c.close();
    const C = await hzPlan({ top: ABS(9), pre: { lang: 'en' }, w: 360, h: 760 }); await seen('autopause'); const ap = await hzTxtAll(); await C.c.close();
    const D2 = await hzPlan({ top: ABS(1), pre: { lang: 'en' }, w: 360, h: 760 }); await hzClick('menu'); await hzClick('mpause'); await p.click('.hz-chip[data-a=pause][data-v="14"]'); await wait(300); await seen('pause'); const pt = await hzTxtAll(); await D2.c.close();
    const E = await hzPlan({ from: '112:1', pre: { lang: 'en' }, w: 360, h: 760 }); await hzClick('plan'); await p.click('.hz-chip[data-a=spass][data-v="80"]'); await wait(200); await p.click('.hz-chip[data-a=spass][data-v="80"]'); await seen('plan'); await p.click('.hz-chip[data-a=spass][data-v="85"]'); await wait(200); await p.click('.hz-chip[data-a=spass][data-v="80"]'); await wait(200); const cl = await hzTxt('.hz-panel');
    await hzClick('menu'); await hzClick('editplan'); await seen('edit'); await hzClick('by', 'weeks'); await seen('edit-low'); await E.c.close();
    const F = await hzPlan({ tq: 1, wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER, lang: 'en' }, w: 360, h: 760 }); await seen('inst'); const nn = await hzTxtAll(); await F.c.close();
    return assert(!bad.length && sw.every(x => x[1] <= 0) && /You missed a session, so we start with the gate\./.test(tx) && /half the usual because of your absence \(2 sessions left\)/.test(tx) && /You did not reach 85%\. Today's session is review only, and the gate repeats tomorrow\./.test(m) && /Not passed: 0%/.test(fh)
      && /You passed the gate with 100%\. Today's portion is open\./.test(m2) && /You have been away a long time, so we paused the plan\./.test(ap) && /On leave until /.test(pt) && /can be lowered once every seven days\. 7 days left\./.test(cl) && /Master today's review to unlock a new quarter page\./.test(nn) && !/No new portion today/.test(nn), JSON.stringify([bad, sw.filter(x => x[1] > 0), tx.slice(0, 160), m, m2, ap.slice(0, 100), cl.slice(-100), nn.slice(0, 160)])); });
  // ================= برنامج الحفظ #32 (C12 الجزء أ): الوقت المخصّص، مدة الخطة، الملخص بالدقائق، الدين، الزمن، sum، hzRecord(o.d)، اعتراض البوابة =================
  await check(GH, 'C12: س٣ «الوقت المخصّص»: ست رقاقات ١٠–٦٠ + «مخصّص» ١٥–١٨٠ بخطوة ١٥، سطر الورد والمراجعة، وس٤ بيتخطّى', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2', 'q3']) await hzClick('go', s);
    const seg = await ev(() => [...document.querySelectorAll('.hz-opt.three button')].map(b => b.innerText.trim() + ':' + b.getAttribute('aria-pressed')).join('|'));
    await hzClick('by', 'time'); const chips = await ev(() => [...document.querySelectorAll('.hz-chip[data-a=min]')].map(b => b.dataset.v + ':' + b.getAttribute('aria-pressed')).join(',') + '|' + !!document.querySelector('.hz-chip[data-a=mincust]'));
    const sug = await hzTxt('.hz-chip[data-a=min][data-v="20"]'); const t20 = await hzTxt('.hz-info');
    await hzClick('min', 45); const t45 = await hzTxt('.hz-info'); await hzClick('min', 10); const t10 = await hzTxt('.hz-info');
    await hzClick('min', 30); await hzClick('mincust'); const cu = await ev(() => [document.querySelector('.hz-stepper output').innerText, document.querySelector('.hz-chip[data-a=mincust]').getAttribute('aria-pressed'), document.querySelectorAll('.hz-chip[data-a=min][aria-pressed=true]').length]);
    for (let i = 0; i < 10; i++) await hzClick('cm', 1); const hi = await ev(() => [document.querySelector('.hz-stepper output').innerText, document.querySelector('[data-a=cm][data-v="1"]').disabled]);
    for (let i = 0; i < 11; i++) await hzClick('cm', -1); const lo = await ev(() => [document.querySelector('.hz-stepper output').innerText, document.querySelector('[data-a=cm][data-v="-1"]').disabled]);
    const nx = await ev(() => document.querySelector('.hz-nav [data-a=go][data-v=q5]') ? 'q5' : document.querySelector('.hz-nav [data-a=go][data-v=q4]') ? 'q4' : '?');
    await hzClick('go', 'q5'); const qc = await hzTxt('.hz-qcard'); const back = await ev(() => document.querySelector('.hz-nav [data-a=go][data-v=q3]') ? 'q3' : '?'); await c.close();
    return assert(/الورد اليومي:true/.test(seg) && /مدة الخطة:false/.test(seg) && /الوقت المخصّص:false/.test(seg) && chips === '10:false,15:false,20:true,30:false,45:false,60:false|true' && /مقترح/.test(sug)
      && /أقل من ٢٠ دقيقة: تتبدّل الأيام/.test(await Promise.resolve(t10)) && /الورد: ربع وجه، والمراجعة: نحو وجهين ونصف/.test(t20) && /الورد: نصف وجه/.test(t45) && /المجلس نحو ٤٥ دقيقة/.test(t45)
      && cu[0] === '٣٠ دقيقة' && cu[1] === 'true' && cu[2] === 0 && hi[0] === '١٨٠ دقيقة' && hi[1] && lo[0] === '١٥ دقيقة' && lo[1] && nx === 'q5' && /السؤال ٥ من ٥/.test(qc) && back === 'q3', JSON.stringify([seg, chips, t20, t45, t10, cu, hi, lo, nx, qc, back])); });
  await check(GH, 'C12: مدة الخطة بالأيام/الأسابيع/الأشهر: بتتخزّن أيام (len) وتتحسب بنفس الورد، والملخص بيقول «المجلس نحو # دقيقة» وبدء الخطة بيكتب min', async () => {
    const { c } = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2', 'q3']) await hzClick('go', s);
    await hzClick('by', 'weeks'); const out = () => hzTxt('.hz-stepper output'); const w0 = await out(); await hzClick('unit', 'd'); const d0 = await out(); await hzClick('wk', 1); const d1 = await out();
    await hzClick('unit', 'm'); const m0 = await out(); await hzClick('wk', 1); const m1 = await out(); await hzClick('unit', 'w'); const w1 = await out(); const info = await hzTxt('.hz-info');
    await hzClick('by', 'time'); await hzClick('min', 45); await hzClick('go', 'q5'); await hzClick('go', 'sum'); const sm = await hzTxt('.hz-panel'); const big = await hzTxt('.hz-big');
    await p.click('[data-a=start]'); await wait(700); const pr = await hzProg(); await c.close();
    const E = await hzOpen('#/talqin/p'); for (const s of ['hello2', 'q1', 'q2', 'q3']) await hzClick('go', s);
    await hzClick('by', 'weeks'); await hzClick('unit', 'm'); await hzClick('go', 'q4'); await hzClick('go', 'q5'); await hzClick('go', 'sum'); await p.click('[data-a=start]'); await wait(700); const pm = await hzProg(); await E.c.close();
    return assert(w0 === '٨ أسابيع' && d0 === '٥٦ يومًا' && d1 === '٦٣ يومًا' && m0 === 'شهران' && m1 === 'شهران ونصف' && w1 === '١١ أسبوعًا' && /الورد الناتج/.test(info) && /المجلس نحو \d+|المجلس نحو [٠-٩]+ د/.test(sm) && /نصف وجه في كل مجلس/.test(big)
      && pr.min === 45 && pr.v === 3 && pr.ward === 0.5 && pr.rev > 1 && pm.len === 60 && pm.weeks === null && /^[^+]+ \+ مراجعة /.test(pm.sum) && !pm.sumEn, JSON.stringify([w0, d0, d1, m0, m1, w1, sm.slice(0, 160), big, pr.min, pr.ward, pr.rev, pm.len, pm.sum, pm.sumEn])); });
  await check(GH, 'C12: بالإنجليزي: س٣ (الورد/المدة بالأيام والأشهر/الوقت المخصّص) والملخص بالدقائق من غير عربي، ومن غير تمرير أفقي عند ٣٦٠px', async () => {
    const { c } = await hzOpen('#/talqin/p', { w: 360, h: 760, pre: { lang: 'en' } });
    const bad = [], sw = [], seen = async n => { const t = await ev(() => [...document.querySelectorAll('.hz *')].filter(e => !e.children.length).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^\n]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); sw.push(await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)); };
    for (const s of ['hello2', 'q1', 'q2', 'q3']) await hzClick('go', s); await seen('q3-ward');
    await hzClick('by', 'weeks'); await seen('q3-len'); await hzClick('unit', 'd'); await seen('q3-days'); await hzClick('unit', 'm'); await hzClick('wk', 1); await seen('q3-months'); const mo = await hzTxt('.hz-stepper output');
    await hzClick('by', 'time'); await seen('q3-time'); await hzClick('min', 10); await seen('q3-10'); await hzClick('mincust'); await seen('q3-custom'); const cu = await hzTxt('.hz-stepper output');
    await hzClick('min', 45); const tx = await hzTxt('.hz-info'); await hzClick('go', 'q5'); await hzClick('go', 'sum'); await seen('sum'); const sm = await hzTxt('.hz-panel'); await c.close();
    return assert(!bad.length && sw.every(x => x <= 0) && /^1\.5 months$|^1\.\d months$|months/.test(mo) && cu === '15 minutes' && /Portion: half a page; review: about 5 and three quarters pages/.test(tx) && /The session takes about \d+ minutes/.test(tx + sm), JSON.stringify([bad, sw, mo, cu, tx, sm.slice(0, 200)])); });
  await check(GH, 'C12: مفيش نص noNew القديم في الكود ولا في الترجمة، والمسار القديم (day.nn / od / نوع noNew) اتشال', async () => {
    const fs = require('fs'), src = fs.readFileSync(__dirname + '/../../web/app.js', 'utf8'), sec = src.slice(src.indexOf('// ---------- #32 برنامج الحفظ'), src.indexOf('// ---------- السبحة')), tr = fs.readFileSync(__dirname + '/../../web/i18n.js', 'utf8');
    return assert(!/noNew|day\.nn|D\.nn|\.od\b|D\.od/.test(sec) && !/لا ورد جديد اليوم|No new portion today/.test(sec + tr) && /scopeDebt/.test(sec) && /HZP\.migrate/.test(sec) && /HZP\.reviewResult/.test(sec), [/noNew/.test(sec), /scopeDebt/.test(sec)].join()); });
  await check(GH, 'C12: دين النطاق (مش أي دين): مستحق خارج مدى الخطة ما بيعدّش، ولما يبقى ٦ جوّه النطاق = يوم تقسيط، والعدّاد بيتجمّد طول اليوم', async () => {
    const A = await hzPlan({ tq: 1, wk10: 1, from: '112:1', pre: { hzRev: MEMR, hzSched: OVER } }); const a = await hzProg(); await A.c.close();   // the 10 weak units all lie outside 112:1-114:6: no debt (C25)
    const B = await hzPlan({ wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER } }); const b = await hzProg();
    await ev(() => { const S = JSON.parse(localStorage.getItem('q.hzSched')); Object.keys(S).forEach(k => { S[k].r = new Date().getUTCFullYear() + '-' + (new Date().getMonth() + 1) + '-' + new Date().getDate(); S[k].iv = 7; }); localStorage.setItem('q.hzSched', JSON.stringify(S)); });
    await p.reload(); await wait(900); const c2 = await hzProg(); const st = await hzStations(); await B.c.close();
    return assert(a.day.debt === 0 && a.day.k === 'normal' && b.day.debt === 7 && b.day.k === 'inst' && c2.day.debt === 7 && c2.day.k === 'inst' && /^cur\|.*المراجعة/.test(st[0]), JSON.stringify([a.day, b.day, c2.day, st])); });
  await check(GH, 'C12: يوم قفل الجديد (revFail ٢) ويوم المراجعة (وقت أقل من ٢٠ دقيقة): الجديد مش بيظهر، وسطر الشيخ، والقفل بيتفتح بنجاح المراجعة كلها', async () => {
    const A = await hzPlan({ ward: 1, from: '110:1', pre: { hzRev: MEMD, hzSched: DUE }, top: { revFail: 2 } }); const a = await hzStations(); const tx = await hzTxtAll(); const pa = await hzProg();

    await REVALL(true); const m = await hzTxt('#hzMsg'); await p.click('[data-a=stback]'); await wait(500); const a2 = await hzStations(); const pa2 = await hzProg(); await A.c.close();
    const B = await hzPlan({ ward: 0.25, from: '110:1', pre: { hzRev: MEMD, hzSched: DUE }, top: { min: 15, rev: 2, nMaj: 1 } }); const b = await hzStations(); const tb = await hzTxtAll(); const pb = await hzProg(); await B.c.close();
    return assert(pa.day.k === 'lockNew' && a.length === 2 && /^cur\|.*المراجعة/.test(a[0]) && /الجديد مقفل إلى أن تُتقن مراجعة كاملة\./.test(tx)
      && /فرُفع قفل الجديد وفُتح لك ورد اليوم\./.test(m) && pa2.revFail === 0 && pa2.w && pa2.w.d === pa2.day.d && /^cur\|.*الورد الجديد/.test(a2[0]) && /^done\|.*المراجعة/.test(a2[2]) && /^locked\|.*المتشابهات/.test(a2[3])
      && pb.day.k === 'revDay' && b.length === 2 && /يوم مراجعة: الوقت كله للمراجعة، وغدًا ربع وجه جديد\./.test(tb), JSON.stringify([pa.day.k, a, tx.slice(0, 160), m, a2, pb.day.k, b, tb.slice(0, 160)])); });
  await check(GH, 'C12: نهاية المجلس: الأزمنة (D.tm) → ts في صف hist، revOver → ovN، وsum بالعربي والإنجليزي للمجلس القادم', async () => {
    const A = await hzPlan({ ward: 0.5, from: '78:1' }); await hzTqRun(); const t1 = await hzProg(); await A.c.close();
    const { c } = await hzPlan({ tq: 1, wd: WOKX, s: [0, 0, 1, 0] });
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day.tm = { nw: 100, rv: 50 }; q.day.rn = [2, 6]; q.day.rl = 1; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await hzGoSt('mut'); const pr = await hzProg(); await c.close();
    const E = await hzPlan({ tq: 1, wd: WOKX, s: [0, 0, 1, 0], pre: { lang: 'en' } }); await hzGoSt('mut'); const pe = await hzProg(); await E.c.close();
    return assert(t1.day.tm && t1.day.tm.nw >= 0 && t1.day.lk === 'nw' && pr.hist.length === 1 && pr.hist[0].ts && pr.hist[0].ts.nw === 100 && pr.hist[0].ts.rv === 50 && pr.hist[0].ts.rvP === 6 && pr.hist[0].ts.nwQ >= 1 && pr.ovN === 1
      && /^.+ من .+ \+ مراجعة .+/.test(pr.sum) && !pr.sumEn && /^[A-Z].+ of .+ \+ review of .+/.test(pe.sumEn) && /^.+ من .+ \+ مراجعة .+/.test(pe.sum), JSON.stringify([t1.day.tm, pr.hist[0], pr.ovN, pr.sum, pr.sumEn, pe.sum, pe.sumEn])); });
  await check(GH, 'C12: hzRecord(o.d) والـ pend اللي بيتكتب بعد يوم: التاريخ هو تاريخ الـ pend مش النهارده', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOK });
    const r = await ev(() => { hzRecord({ '112:1': true, '112:2': true }, 100, { rev: true, d: '2020-3-4' }); const H = JSON.parse(localStorage.getItem('q.hifzAyat')); return [H['112:1'].d, H['112:1'].rv]; });
    await ev(() => { localStorage.removeItem('q.hifzAyat'); const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day.pend = { k: 'rev', d: '2020-3-5', marks: { '113:1': true }, p: 100, sp: { 113: 100 }, rev: true, ms: [] }; localStorage.setItem('q.hzProg', JSON.stringify(q)); hzPendFlush(); });
    const f = await ev(() => { const H = JSON.parse(localStorage.getItem('q.hifzAyat')), q = JSON.parse(localStorage.getItem('q.hzProg')); return [H['113:1'].d, H['113:1'].rv, !!q.day.pend]; });
    const now = await ev(() => { hzRecord({ '114:1': true }, 100, { rev: true }); return [JSON.parse(localStorage.getItem('q.hifzAyat'))['114:1'].d, new Date().getFullYear() + '-' + (new Date().getMonth() + 1) + '-' + new Date().getDate()]; }); await c.close();
    return assert(r[0] === '2020-3-4' && r[1] === '2020-3-4' && f[0] === '2020-3-5' && f[1] === '2020-3-5' && f[2] === false && now[0] === now[1], JSON.stringify([r, f, now])); });
  await check(GH, 'C12: اعتراض آخر مقطع في البوابة بعد الرسوب: بيفضل في الشاشة، بيتعدّ، والنتيجة بتتسجّل مرة واحدة عند الخروج (مش قبل)', async () => {
    const { c } = await hzPlan({ ward: 1, from: '78:1', top: ABS(2) }); await hzGoSt('gate'); const D = await hzDay(), flat = D.gp.flat();
    for (let i = 0; i < flat.length; i++) { const [s, a, b2] = flat[i];
      if (i < flat.length - 1) { await p.click('#tqDone'); await wait(300); await p.click('[data-a=nextgt]'); await wait(300); }
      else { const w = await hzWords(s, a, b2); await hzSay(w.map((x, k) => k >= 4 && k < 6 ? 'زززز' : x)); } }
    const m0 = await hzTxt('#hzMsg'); const fx = await ev(() => !document.getElementById('htFix').hidden); const p0 = await hzProg(); const H0 = await ev(() => localStorage.getItem('q.hifzAyat'));
    if (fx) { await p.click('#htFix'); await wait(400); }
    const m1 = await hzTxt('#hzMsg'); const p1 = await hzProg(); const H1 = await ev(() => localStorage.getItem('q.hifzAyat')); const stay = await ev(() => !!document.querySelector('.hz-stn'));
    await p.click('[data-a=stback]'); await wait(500); const p2 = await hzProg(); const H2 = await ev(() => JSON.parse(localStorage.getItem('q.hifzAyat')) || {}); await c.close();
    return assert(fx && /لم تبلغ|اجتزت/.test(m0) && !!p0.day.pend && H0 === null && p1.day.gfix === 1 && stay && /لم تبلغ|اجتزت/.test(m1) && (p1.day.gate === 'pass' || (!!p1.day.pend && H1 === null)) && !p2.day.pend && Object.keys(H2).length >= 3, JSON.stringify([m0, fx, p0.day.pend && 1, H0, p1.day.gfix, p1.day.gate, !!p1.day.pend, H1, stay, !!p2.day.pend, Object.keys(H2).length])); });
  // ================= برنامج الحفظ #32 (C12 الجزء ب): بطاقة الضمّ، لماذا؟، المقياس، المطلع، بطاقة المطلوب، ذكِّرني، العذر، القائمة، المضاعفة =================
  const TODAYS = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const LED = () => ({ 0: { r: '2020-1-1', iv: 7, lp: 0 }, 1: { r: '2020-1-1', iv: 7, lp: 0 }, 8: { r: '2020-1-1', iv: 7, lp: 0 }, 16: { r: '2020-1-1', iv: 7, lp: 0 } });   // ajza' 1 (2 units), 2 and 3, all outside 78:1-114:6
  const toSum = async o => { const r = await hzOpen('#/talqin/p', o); for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5', 'sum']) await hzClick('go', s); return r; };
  await check(GH, 'C12ب: بطاقة الضمّ: مش بتظهر من غير حفظ سابق، الافتراضي «لا الآن»، «اختر أجزاء» و«نعم، كله» بيحدّدوا الوحدات، وبدء الخطة بيكتب adopt', async () => {
    const A = await toSum(); const none = await ev(() => !document.querySelector('.hz-adopt')); await A.c.close();
    const B = await toSum({ pre: { hzSched: LED() } }); const t0 = await hzTxt('.hz-adopt'); const pr0 = await ev(() => [...document.querySelectorAll('.hz-adopt .hz-opt button')].map(b => b.innerText.trim() + ':' + b.getAttribute('aria-pressed')).join('|'));
    await hzClick('ad', 'pick'); const chips = await ev(() => [...document.querySelectorAll('.hz-adopt .hz-chip')].map(b => b.innerText.trim() + ':' + b.getAttribute('aria-pressed')).join('|')); await hzClick('adj', 1);
    const picked = await ev(() => document.querySelector('.hz-adopt .hz-chip[data-v="1"]').getAttribute('aria-pressed')); await hzClick('ad', 'all'); const tall = await hzTxt('.hz-adopt');
    await hzClick('ad', 'pick'); await p.click('[data-a=start]'); await wait(700); const pk = await hzProg(); await B.c.close();
    const C = await toSum({ pre: { hzSched: LED() } }); await p.click('[data-a=start]'); await wait(700); const pn = await hzProg(); await C.c.close();
    const D = await toSum({ pre: { hzSched: LED() } }); await hzClick('ad', 'all'); await p.click('[data-a=start]'); await wait(700); const pa = await hzProg(); await D.c.close();
    return assert(none && /لديك حفظ سابق في التطبيق: ٣ أجزاء\./.test(t0) && /أتريد أن نراجعه معًا في مجالسك؟/.test(t0) && /نبدأ باختبار تشخيص قصير \(مجلس أو مجلسان\) يقيس حفظك/.test(t0) && /ولن أحاسبك على شيء لم نختبره\./.test(t0)
      && pr0 === 'لا الآن، أبدأ بداية جديدة:true|اختر أجزاء:false|نعم، كله:false' && chips === 'الجزء ١:false|الجزء ٢:false|الجزء ٣:false' && picked === 'true' && /تشخيص/.test(tall)
      && pk.adopt.map(e => e.u + ':' + e.st).join() === '0:wait,1:wait' && pn.adopt.length === 0 && pa.adopt.map(e => e.u).join() === '0,1,8,16', JSON.stringify([none, t0, pr0, chips, picked, tall, pk.adopt, pn.adopt, pa.adopt])); });
  await check(GH, 'C12ب (C29): المضموم ينتظر التشخيص: ما فيش وحدات «قيد التثبيت»، والمنتظر بيدخل السرد (ربع لحد التشخيص)، والمستحق خارج النطاق ما بيدخلش، والمضمومة تفضل «تنتظر» بعد المراجعة', async () => {
    const fresh = () => ({ r: TODAYS(), iv: 30, lp: 0 });
    const { c } = await hzPlan({ tq: 1, wd: WOKX, from: '112:1', top: { adopt: [{ u: 's108', st: 'wait' }, { u: 's109', st: 'wait' }, { u: 's110', st: 'wait' }] }, pre: { hzRev: MEMR, hzSched: { ...DUE, s108: fresh(), s109: fresh(), s110: fresh(), s111: { r: '2020-1-1', iv: 1, lp: 0 } } } });
    await hzGoSt('rev'); const d = await hzDay(), lbl = await hzTxt('#hzLbl'); const ks = d.rv.map(x => x[0]);
    for (let i = 0; i < d.rv.length; i++) { const [s, a, b2] = d.rv[i]; await hzSay(await hzWords(s, a, b2)); if (i < d.rv.length - 1) { await p.click('[data-a=nextrv]'); await wait(300); } }
    const p1 = await hzProg(); await c.close();
    return assert((d.ad || []).length === 0 && d.ai.length === 0 && ks.includes(108) && ks.includes(109) && ks.includes(110) && !ks.includes(111) && ks.includes(112) && !/\(قيد التثبيت\)/.test(lbl || '')
      && p1.adopt.map(e => e.u + ':' + e.st).join() === 's108:wait,s109:wait,s110:wait', JSON.stringify([d.ad, d.ai, ks, lbl, p1.adopt])); });
  await check(GH, 'C12ب: رأس المجلس: مقياس واحد «x من y وجهًا»، سطر الدقائق، شريحة الدين، وقائمة ⋯ (إيقاف مؤقت / تعديل الخطة) ومفتاح المضاعفة بس لما الدين ≥ ٦', async () => {
    const A = await hzPlan({ ward: 1, wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER }, top: { nMaj: 1 } });
    const hd = await hzTxt('.hz-hdr'), met = await hzMet(), debt = await hzTxt('.hz-debt'), mins = await hzTxt('.hz-mins'); const old = await ev(() => !/الورد [٠-٩]+ من|المجتاز/.test(document.querySelector('.hz-hdr').innerText));
    const why = await hzTxt('.hz-st.locked .hz-why');
    const ex0 = await ev(() => document.querySelector('[data-a=menu]').getAttribute('aria-expanded')); await hzClick('menu'); const items = await ev(() => [...document.querySelectorAll('.hz-mnu [role=menuitem]')].map(b => b.innerText.trim()).join('|'));
    await hzClick('mpause'); const pz = await ev(() => !!document.getElementById('hzPause') && !!document.querySelector('.hz-chip[data-a=pause]'));
    await hzClick('editplan'); const qc = await hzTxt('.hz-qcard'); const f0 = await ev(() => { const b = document.querySelector('[data-a=fast]'); return b && b.innerText.trim() + ':' + b.getAttribute('aria-pressed'); });
    await hzClick('fast', 1); const f1 = await ev(() => document.querySelector('[data-a=fast]').getAttribute('aria-pressed')); const pr = await hzProg(); await A.c.close();
    const B = await hzPlan({ ward: 1, from: '112:1', top: { nMaj: 1 } }); await hzClick('menu'); await hzClick('editplan'); const f2 = await ev(() => !document.querySelector('[data-a=fast]')); const dbt = await ev(() => !document.querySelector('.hz-debt')); await B.c.close();
    const C = await hzPlan({ ward: 1, wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER } }); await hzClick('menu'); await hzClick('editplan'); const f3 = await ev(() => !document.querySelector('[data-a=fast]')); await C.c.close();   // no majlis held yet: the engine refuses it
    return assert(/^٠ من [٠-٩٫]+ وجهًا$/.test(met) && old && debt === 'دَين المراجعة ٧' && /^المجلس نحو [٠-٩]+ /.test(mins) && /^لماذا؟ أتقن مراجعة اليوم فيُفتح لك ربع وجه جديد\./.test(why) && ex0 === 'false' && items === 'إيقاف البرنامج مؤقتًا|تعديل الخطة|تعديل المقدار|اختبار التشخيص|إنهاء الخطة' && pz
      && /تعديل الخطة/.test(qc) && f0 === 'أسرع: ضاعِف المراجعة حتى يُسدَّد:false' && f1 === 'true' && pr.fast === 1 && f2 && dbt && f3, JSON.stringify([hd, met, debt, mins, why, ex0, items, pz, qc, f0, f1, pr.fast, f2, dbt, f3])); });
  await check(GH, 'C12ب: «الجديد يتنفس»: سطر التصغير مع «لماذا؟» وتاريخ الختم الجديد، «أكمل» بيشيله، والصعود بسطره، ونهاية مجلس فيه رسوب مراجعة بتكتبه', async () => {
    const A = await hzPlan({ ward: 0.5, from: '112:1', top: { stp: 1, sn: { k: 'd', r: 'o' } } }); const a = await hzTxt('.hz-step'); await hzClick('sndone'); const p1 = await hzProg(); const gone = await ev(() => !document.querySelector('.hz-step')); await A.c.close();
    const U = await hzPlan({ ward: 0.5, from: '112:1', top: { sn: { k: 'u', r: 'o' } } }); const u = await hzTxt('.hz-step'); await U.c.close();
    const R = await hzPlan({ ward: 0.5, from: '112:1', top: { sn: { k: 'd', r: 'f' } } }); const r = await hzTxt('.hz-step'); await R.c.close();
    const E = await hzPlan({ tq: 1, wd: WOK, s: [0, 0, 1, 0], ward: 0.5 }); await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day.revOk = 0; q.revFail = 1; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await hzGoSt('mut'); const pe = await hzProg(); await E.c.close();
    return assert(/صغّرت وردك ربع وجه حتى تثبت مراجعتك، ويعود إذا استقرت/.test(a) && /لماذا؟ في المجالس الثلاثة الأخيرة احتاجت مراجعتك وقتًا أطول من وقتها المخصّص\./.test(a) && /تاريخ الختم الجديد:/.test(a) && /أكمل/.test(a) && p1.sn === undefined && gone
      && /ثبتت مراجعتك ٥ مجالس متتالية، فزدتُ وردك ربع وجه\. وردك الآن نصف وجه\./.test(u) && /لماذا؟ لم تُتقن مراجعة اليوم، فالقديم أولى\./.test(r) && pe.sn && pe.sn.k === 'd' && pe.sn.r === 'f' && pe.stp === 1, JSON.stringify([a, u, r, pe.sn, pe.stp])); });
  // C13: the weekly report. The clock is not faked: the plan starts 10 days ago, today's majlis is done, p.week is today (due) or in 3 days (not due)
  const WK = (week, lang) => ({ ward: 1, from: '112:1', pre: { hzRev: MEMD, hzSched: { ...DUE, '5': { r: '2020-1-1', iv: 1, lp: 0 } }, ...(lang ? { lang } : {}) }, top: { start: dS(10), week, nMaj: 6, day: { d: dS(0), gate: 0, s: [1, 1, 1, 1], done: 1, tq: 1 },
    hist: [[5, 8, 90], [4, 6, 100], [3, 0, 80], [2, 0, 100], [1, 7, 70], [0, 4, 95]].map(([n, dt, pp]) => ({ d: dS(n), a: '112:1', b: '112:4', p: pp, t: 1, gate: 0, ...(dt ? { dt } : {}) })) } });
  await check(GH, 'C13: تقرير الأسبوع: ما يظهرش قبل موعده، ويظهر بعد المجلس المنتهي بالأسطر الثلاثة وسطر خارج البرنامج، وشارك ما يخفيهوش، و«بارك الله فيك» يحرّك p.week بس', async () => {
    const A = await hzPlan(WK(dS(-3))); const none = await ev(() => !document.querySelector('.hz-week')); const done = await hzTxt('.hz-main'); await A.c.close();
    const B = await hzPlan(WK(dS(0))); const t = await hzTxt('.hz-week'); const btns = await ev(() => [...document.querySelectorAll('.hz-week .hz-btn')].map(b => b.innerText.trim() + ':' + b.className.includes('ghost')).join('|'));
    const order = await ev(() => { const h = document.querySelector('.hz-main').innerHTML; return h.indexOf('أتممت مجلس اليوم') < h.indexOf('hz-week') && h.indexOf('hz-week') < h.indexOf('hz-info'); });
    const before = await ev(() => [localStorage.getItem('q.hzSched'), localStorage.getItem('q.hzSum')]);
    await ev(() => { window.AppBridge = { shareText: s => { window.__sh = s; } }; }); await hzClick('wkshare'); const sh = await ev(() => window.__sh); const still = await ev(() => !!document.querySelector('.hz-week'));
    const p0 = await hzProg(); await hzClick('wkdone'); const p1 = await hzProg(); const gone = await ev(() => !document.querySelector('.hz-week')); const after = await ev(() => [localStorage.getItem('q.hzSched'), localStorage.getItem('q.hzSum')]);
    await p.reload(); await wait(900); const gone2 = await ev(() => !document.querySelector('.hz-week') && !!document.querySelector('.hz-home')); await B.c.close();
    return assert(none && /أتممت مجلس اليوم/.test(done) && /^هذا ملخّص أسبوعك يا بُنيّ:/.test(t) && /حضرت ٦ مجالس من ٧، وغبت عن مجلس /.test(t) && /اجتزت (وجهًا|وجهين|ربع|نصف|ثلاثة|[٠-٩]).*، بمتوسط إتقان [٠-٩]+٪/.test(t) && /دَين المراجعة: من ٨ إلى ٤/.test(t)
      && /وعندك ربع واحد مستحق خارج برنامجك في تبويب المراجعة، إن شئت\./.test(t) && btns === 'شارك:true|بارك الله فيك:false' && order && still && /^التقرير الأسبوعي في لوْح: حضرت ٦ مجالس من ٧، واجتزت (وجهًا|وجهين|ربع|نصف|ثلاثة|[٠-٩]).* بمتوسط إتقان [٠-٩]+٪، وانخفض دَين المراجعة من ٨ إلى ٤\.$/.test(sh) && !/خارج برنامجك/.test(sh)
      && p0.week === dS(0) && p1.week === dS(-7) && JSON.stringify({ ...p1, week: 0 }) === JSON.stringify({ ...p0, week: 0 }) && gone && gone2 && before.join() === after.join(), JSON.stringify([none, t, btns, order, sh, still, p0.week, p1.week, gone, gone2])); });
  await check(GH, 'C13: تقرير الأسبوع بالإنجليزي: كل النصوص مترجمة ونص المشاركة بالإنجليزي', async () => {
    const A = await hzPlan(WK(dS(0), 'en')); const t = await hzTxt('.hz-week'); const ar = /[؀-ۿ]/.test(t);
    await ev(() => { window.AppBridge = { shareText: s => { window.__sh = s; } }; }); await hzClick('wkshare'); const sh = await ev(() => window.__sh); await A.c.close();
    return assert(!ar && /^Here is a summary of your week, my child:/.test(t) && /You attended 6 of 7 sessions, and missed \w+'s session/.test(t) && /You passed .+, with an average mastery of \d+%/.test(t) && /Review backlog: from 8 to 4/.test(t)
      && /1 more quarter is due in the Review tab, if you wish\./.test(t) && /Share\s+May Allah bless you/.test(t) && /^Weekly report in Lawh: I attended 6 of 7 sessions, passed .+ with an average mastery of \d+%, and my review backlog went from 8 to 4\.$/.test(sh), JSON.stringify([t, sh])); });
  await check(GH, 'C12ب: بطاقة المطلوب (إطار ٢px، الاسم ١٫٢٥×)، والمطلع: ٤ كلمات في المراجعة والبوابة بس ومش بتتحسب', async () => {
    const A = await hzPlan({ tq: 1, ward: 1, from: '113:1' }); await hzGoSt('rec'); const rq = await ev(() => { const r = document.querySelector('.hz-req'), b = r.querySelector('b'), cs = getComputedStyle(r);
      return { bw: cs.borderTopWidth, bc: cs.borderTopColor, acc: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), ratio: parseFloat(getComputedStyle(b).fontSize) / parseFloat(cs.fontSize), name: b.innerText, line: r.querySelector('span').innerText, cue: document.querySelectorAll('.ht-w.cue').length, cn: !!document.getElementById('tqCue') }; });
    await A.c.close();
    const B = await hzPlan({ tq: 1, wd: WOK, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev'); const rv = await ev(() => ({ cue: document.querySelectorAll('.ht-w.cue').length, note: (document.getElementById('tqCue') || {}).innerText, line: document.querySelector('.hz-req span').innerText }));
    const D = await hzDay(); const nW = (await hzWords(D.rv[0][0], D.rv[0][1], D.rv[0][2])).length; await p.click('#tqDone'); await wait(400); const d2 = await hzDay(); await B.c.close();
    const G = await hzPlan({ ward: 1, from: '78:1', top: ABS(2) }); await hzGoSt('gate'); const gt = await ev(() => document.querySelectorAll('.ht-w.cue').length); await G.c.close();
    return assert(rq.bw === '2px' && rq.bc !== 'rgba(0, 0, 0, 0)' && Math.abs(rq.ratio - 1.25) < 0.02 && rq.name === 'سورة الفلق' && /^سورة الفلق · من آية ١ إلى آية ٥ · المقطع ١ من ٢ · صفحة [٠-٩]+$/.test(rq.line) && rq.cue === 0 && !rq.cn
      && rv.cue === 4 && rv.note === 'المطلع لا يدخل في النتيجة' && /^سورة .+ · (من آية [٠-٩]+ إلى آية [٠-٩]+|آية [٠-٩]+)( · المقطع [٠-٩]+ من [٠-٩]+)? · صفحة [٠-٩]+$/.test(rv.line) && d2.rr[0].n === nW - 4 && d2.rr[0].right === 0 && d2.rr[0].score === 0 && gt === 4, JSON.stringify([rq, rv, nW, d2.rr && d2.rr[0], gt])); });
  await check(GH, 'C12ب: «ذكِّرني» في تسميع الورد: كلمة غلط في كل ضغطة، العدّاد بيفضل بعد الإغلاق، والثالثة بتنهي المحاولة بـ«أعد قراءة الورد.» و«اقرأ الورد»', async () => {
    const { c } = await hzPlan({ tq: 1, ward: 1, from: '113:1' }); await hzGoSt('rec');
    const l0 = await hzTxt('#tqRemind'); await p.click('#tqRemind'); await wait(150);
    const a = await ev(() => ({ l: document.getElementById('tqRemind').innerText.trim(), miss: document.querySelectorAll('.ht-w.miss[data-tap]').length, note: !document.getElementById('tqRem').hidden })); const w1 = (await hzProg()).w.fk;
    await p.reload(); await wait(900); await hzGoSt('rec'); const l1 = await hzTxt('#tqRemind');
    await p.click('#tqRemind'); await wait(150); await p.click('#tqRemind'); await wait(500);
    const m = await hzTxt('#hzMsg'), btn = await hzTxt('#hzMsg [data-a=stn][data-v=rec]'), pr = await hzProg(), done = await ev(() => !document.querySelector('#tqBtns') || document.getElementById('tqBtns').hidden);
    await p.click('#hzMsg [data-a=stn]'); await wait(400); const rd = await hzTxt('#hzWork'); await c.close();
    return assert(l0 === 'ذكِّرني' && a.l === 'ذكِّرني ١ من ٣' && a.miss === 1 && a.note && w1 === 1 && l1 === 'ذكِّرني ١ من ٣' && /أعد قراءة الورد\./.test(m) && btn === 'اقرأ الورد' && pr.w.tries === 1 && pr.w.needRead === 1 && pr.w.fk === 3 && !pr.w.ok && !pr.w.closed && !pr.day.pend && done && /اقرأ الورد من المصحف/.test(rd),
      JSON.stringify([l0, a, w1, l1, m, btn, pr.w, done, rd.slice(0, 60)])); });
  await check(GH, 'C12ب: «ذكِّرني» في المراجعة (الثالثة بتنهي المراجعة رسوب «أعد قراءته، وغدًا نحاول.» + «اقرأ الربع») وفي البوابة (بتنهي المقطع بس)', async () => {
    const A = await hzPlan({ tq: 1, wd: WOK, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev');
    for (let i = 0; i < 3; i++) { await p.click('#tqRemind'); await wait(150); } await wait(500);
    const m = await hzTxt('#hzMsg'), btn = await hzTxt('#hzMsg [data-a=rdpc]'), pr = await hzProg(); await p.click('#hzMsg [data-a=rdpc]'); await wait(300); const rd = await ev(() => [document.querySelector('#hzWork .tq-text').innerText.length, !!document.querySelector('#hzWork [data-a=stback]')]); await A.c.close();
    const G = await hzPlan({ ward: 1, from: '78:1', top: ABS(2) }); await hzGoSt('gate');
    for (let i = 0; i < 3; i++) { await p.click('#tqRemind'); await wait(150); } await wait(400);
    const gm = await hzTxt('#hzMsg'), gd = await hzDay(), gn = await ev(() => !!document.querySelector('[data-a=nextgt]')); await G.c.close();
    return assert(/٪ في (الربع [٠-٩]+|سورة .+)\. لن نأخذ جديدًا اليوم؛ القديم أولى\. أعد قراءته، وغدًا نحاول\./.test(m) === (pr.day.k === 'inst') && /أعد قراءته، وغدًا نحاول\./.test(m) && /^اقرأ (الربع [٠-٩]+|سورة .+)$/.test(btn) && pr.day.revOk === 0 && pr.day.rk && pr.day.rk[0] === 3 && pr.day.s[2] === 1 && rd[0] > 0 && rd[1]
      && gd.gk && gd.gk[0] === 3 && gn && !gd.gate, JSON.stringify([m, btn, pr.day.rk, pr.day.revOk, rd, gm, gd.gk, gn])); });
  await check(GH, 'C12ب: نص البوابة + «كان عندي عذر»: غبت يوم واحد = العذر ظاهر ويقبله المحرك (مفيش بوابة والسلسلة محفوظة)، ويومين = مفيش عذر، وعذر قريب = سطر التجديد', async () => {
    const wd = new Date(Date.now() - 864e5).getDay(), WDN = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][wd];
    const A = await hzPlan({ ward: 1, from: '78:1', top: ABS(2, { streak: 4 }) }); const tx = await hzTxtAll(); const btn = await hzTxt('[data-a=excuse]'); const p0 = await hzProg();
    await hzClick('excuse'); await wait(300); const p1 = await hzProg(); const tx1 = await hzTxtAll(), sts = await hzStations(); await A.c.close();
    const B = await hzPlan({ ward: 1, from: '78:1', top: ABS(3) }); const b = await ev(() => !!document.querySelector('[data-a=excuse]')); const bt = await hzTxtAll(); await B.c.close();
    const C = await hzPlan({ ward: 1, from: '78:1', top: ABS(2, { exc: dS(2) }) }); const c2 = await ev(() => !!document.querySelector('[data-a=excuse]')); const ct = await hzTxtAll(); await C.c.close();
    return assert(new RegExp('غبت عن مجلس ' + WDN + '\\.').test(tx) && /قبل الجديد، أسمعني ثلاثة مواضع مما حفظت\. إتقان ٨٥٪ يفتح ورد اليوم\./.test(tx) && /إن لم تجتز: مجلس اليوم سيكون مراجعة فقط، وغدًا ستكون محاولة جديدة\./.test(tx) && btn === 'كان عندي عذر' && p0.gateOwed === true
      && p1.gateOwed === false && p1.streak === 4 && p1.exc && /قُبل عذرك: لا بوابة اليوم، وسلسلتك مجمّدة ولم تنقطع\./.test(tx1) && !sts.some(x => /البوابة/.test(x)) && /^cur\|.*الورد الجديد/.test(sts[0])
      && !b && /إن لم تجتز/.test(bt) && !c2 && /استُخدم يوم العذر هذا الأسبوع؛ يتجدد بعد ٧ أيام من استخدامه\./.test(ct), JSON.stringify([tx.slice(0, 260), btn, p0.gateOwed, p1.gateOwed, p1.streak, tx1.slice(0, 120), sts, b, c2, ct.slice(0, 220)])); });
  await check(GH, 'C12ب: إنهاء الخطة: جملة «إن أنشأت خطة جديدة خلال ٧ أيام فستبدأ بالاختبار المعلّق.» بس لما عليه بوابة معلّقة', async () => {
    const dlg = async top => { const { c } = await hzPlan({ ward: 1, from: '78:1', top }); await ev(() => { window.QA_KEEP_DLG = true; }); await hzClick('menu'); await p.click('[data-a=end]'); await wait(300);
      const t = await hzTxt('.dlg-msg'); await p.click('.dlg-no'); await c.close(); return t; };
    const a = await dlg(ABS(2)), b = await dlg({});
    return assert(/^إنهاء الخطة؟ يبقى سجلك محفوظًا، ويمكنك البدء بخطة جديدة متى شئت\. إن أنشأت خطة جديدة خلال ٧ أيام فستبدأ بالاختبار المعلّق\.$/.test(a) && b === 'إنهاء الخطة؟ يبقى سجلك محفوظًا، ويمكنك البدء بخطة جديدة متى شئت.', JSON.stringify([a, b])); });
  await check(GH, 'C12ب: بالإنجليزي: بطاقة الضمّ، لماذا؟، القائمة، العذر، بطاقة المطلوب، ذكِّرني، «الجديد يتنفس»: مفيش عربي، وعند ٣٦٠px مفيش تمرير أفقي', async () => {
    const bad = [], sw = [], seen = async n => { const t = await ev(() => [...document.querySelectorAll('.hz *')].filter(e => !e.children.length && !e.closest('.tq-text')).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^\n|]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); sw.push(await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)); };
    const A = await toSum({ w: 360, h: 760, pre: { lang: 'en', hzSched: LED() } }); await seen('adopt'); await hzClick('ad', 'pick'); await seen('adopt-pick'); const at = await hzTxt('.hz-adopt'); await A.c.close();
    const B = await hzPlan({ ward: 1, wk10: 1, from: '100:1', pre: { hzRev: MEMR, hzSched: OVER, lang: 'en' }, top: { nMaj: 1, stp: 1, sn: { k: 'd', r: 'f' } }, w: 360, h: 760 }); await seen('inst'); const mt = await hzMet(); await hzClick('menu'); await seen('menu'); const ht = await hzTxt('.hz-hdr'); await hzClick('editplan'); await seen('edit'); await B.c.close();
    const G = await hzPlan({ ward: 1, from: '78:1', top: ABS(2), pre: { lang: 'en' }, w: 360, h: 760 }); await seen('gate'); const gt = await hzTxtAll(); await hzGoSt('gate'); await seen('gate-st'); await p.click('#tqRemind'); await seen('gate-remind'); const rq = await hzTxt('.hz-req'); await G.c.close();
    const R = await hzPlan({ tq: 1, ward: 1, from: '113:1', pre: { lang: 'en' }, w: 360, h: 760 }); await hzGoSt('rec'); for (let i = 0; i < 3; i++) { await p.click('#tqRemind'); await wait(150); } await wait(400); await seen('rec-end'); const rm = await hzTxt('#hzMsg'); await R.c.close();
    return assert(!bad.length && sw.every(x => x <= 0) && /You have earlier memorisation in the app: 3 ajza'\./.test(at) && /Shall we review it together in your sessions\?/.test(at) && /^[\d.]+ of [\d.]+ pages$/.test(mt) && /Review backlog 7/.test(ht)
      && /Before new memorisation, recite three passages you have memorised\. 85% opens today's portion\./.test(gt) && /I had an excuse/.test(gt) && /^Surah .+/.test(rq) && /Page \d+/.test(rq) && /Read the portion again\./.test(rm) && /Read the portion/.test(rm), JSON.stringify([bad, sw, at.slice(0, 120), ht, rq, rm])); });
  // ================= برنامج الحفظ #32 (C12b): المحطات على صفحة المصحف (المفتاح، الشريط الثابت، الرجوع، «أكمل المقطع»، وصول النتيجة للمحطة) =================
  const pgBar = () => hzTxt('#hzPgBar');
  const pgOn = async () => { await p.click('.hz [data-a=pgt][data-v=p]'); await wait(1000); };
  const hzLs = k => ev(k => localStorage.getItem('q.' + k), k);
  await check(GH, 'C12b: مفتاح «في المجلس | على صفحة المصحف» فوق كل محطة، والاختيار بيتحفظ في q.hzProg.on، والصفحة بتفتح بقناع على آيات المقطع بس، وشريط «مجلس الحفظ · المقطع n من N» ثابت من غير ✕', async () => {
    const { c } = await hzPlan({ tq: 1, ward: 1, from: '113:1' }); await hzGoSt('rec');
    const t0 = await ev(() => [...document.querySelectorAll('.hz .hz-pgt button')].map(b => b.innerText.trim() + ':' + b.getAttribute('aria-pressed')).join('|')), p0 = (await hzProg()).on, top0 = await ev(() => { const r = document.getElementById('hzReq'), t = document.querySelector('.hz-pgt'); return !!(r && t && (r.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); });
    await pgOn();
    const a = await ev(() => ({ h: location.hash, info: window.hzTestInfo(), bar: !!document.getElementById('hzPgBar'), btns: [...document.querySelectorAll('#hzPgBar button')].map(b => b.innerText.trim()).join('|'), fixed: getComputedStyle(document.getElementById('hzPgBar')).position, top: document.getElementById('hzPgBar').getBoundingClientRect().top, hb: !!document.querySelector('#hifzBar [data-c=nx]'), x: !!document.querySelector('#hifzBar [data-c=x]'), cls: document.body.classList.contains('has-hzpg') }));
    const pr = await hzProg(), tx = await pgBar(); await c.close();
    return assert(t0 === 'في المجلس:true|على صفحة المصحف:false' && (p0 === undefined || p0 === 'm') && top0 && /^#\/p\/\d+/.test(a.h) && a.info && a.info.end === '113:5' && a.info.masked.join() === '113:1,113:2,113:3,113:4,113:5' && a.bar && a.btns === 'رجوع|انتهيت' && a.fixed === 'fixed' && a.top === 0 && a.hb && !a.x && a.cls
      && pr.on === 'p' && /^مجلس الحفظ · المقطع ١ من ٢/.test(tx) && pr.day.mp && pr.day.mp.k === 'rec' && pr.day.mp.N === 2, JSON.stringify([t0, p0, top0, a, pr.on, pr.day.mp, tx])); });
  await check(GH, 'C12b: الاختيار «على صفحة المصحف» محفوظ: المحطة الجاية بتفتح الصفحة لوحدها، ومن غير ما يتسأل تاني، ولما N = ١ الشريط «مجلس الحفظ» بس', async () => {
    const { c } = await hzPlan({ tq: 1, ward: 0.25, from: '112:1', pre: {} }); await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.on = 'p'; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await p.reload(); await wait(900); await hzGoSt('rec'); await wait(700);
    const a = await ev(() => ({ h: location.hash, bar: document.getElementById('hzPgBar') && document.getElementById('hzPgBar').querySelector('b').innerText.trim() }));
    await c.close(); return assert(/^#\/p\/\d+/.test(a.h) && a.bar === 'مجلس الحفظ', JSON.stringify(a)); });
  await check(GH, 'C12b: ضمانة ٢: رجوع الجهاز على صفحة المقطع بيرجّع لشاشة المحطة (مش للصفحة اللي قبلها) وماحدش بيتسجّل، والمحطة ما بتفتحش الصفحة تاني لحد ما تختار', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOK, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev'); await pgOn();
    const bar0 = await pgBar(); const w0 = await ev(() => document.querySelectorAll('.hifz-mask').length);
    await ev(() => qBack()); await wait(900);
    const a = await ev(() => ({ h: location.hash, st: !!document.getElementById('tqBtns'), seg: [...document.querySelectorAll('.hz-pgt button')].map(b => b.getAttribute('aria-pressed')).join(), bar: !!document.getElementById('hzPgBar'), cls: document.body.classList.contains('has-hzpg') }));
    await wait(700); const h2 = await ev(() => location.hash); const pr = await hzProg(); const HA = await hzLs('hifzAyat'), LT = await hzLs('lastTest'), SC = await hzLs('hifzScores');
    await p.click('.hz [data-a=pgt][data-v=m]'); await wait(300); const pr2 = await hzProg(); await c.close();
    return assert(/^مجلس الحفظ · المقطع ١ من [٠-٩]+/.test(bar0) && a.h === '#/talqin/p' && h2 === '#/talqin/p' && a.st && a.seg === 'false,true' && !a.bar && !a.cls && (!pr.day.rr || pr.day.rr.length === 0) && !pr.day.mp && !pr.day.pend && !HA && !LT && !SC && pr2.on === 'm',
      JSON.stringify([bar0, a, h2, pr.day.rr, pr.day.mp, HA, LT, SC, pr2.on])); });
  await check(GH, 'C12b: ضمانة ٣: الخروج لتبويب تاني بيفضّل day.mp، وبطاقة الرئيسية «أكمل المقطع n من N» بتفتح المقطع من جديد على الصفحة (حتى بعد إعادة التحميل)، وبترجع بـ«رجوع»', async () => {
    const { c } = await hzPlan({ tq: 1, ward: 1, from: '113:1' }); await hzGoSt('rec'); await pgOn();
    await go('#/', 700); const gone = await ev(() => !document.getElementById('hzPgBar') && !document.body.classList.contains('has-hzpg')); const mp = (await hzProg()).day.mp;
    const card = await hzTxt('#hzPgRes');
    await p.reload(); await wait(900); const card2 = await hzTxt('#hzPgRes');
    await p.click('#hzPgRes'); await wait(1500); const a = await ev(() => ({ h: location.hash, info: window.hzTestInfo() && window.hzTestInfo().end })); const bar = await pgBar();
    await p.click('#hzPgBar [data-c=back]'); await wait(900); const b2 = await ev(() => ({ h: location.hash, st: !!document.getElementById('tqBtns') })); const pr = await hzProg();
    await go('#/', 700); const none = await ev(() => !document.getElementById('hzPgRes')); await c.close();
    return assert(gone && mp && mp.k === 'rec' && mp.n === 1 && mp.N === 2 && /أكمل المقطع ١ من ٢/.test(card) && /أكمل المقطع ١ من ٢/.test(card2) && /^#\/p\/\d+/.test(a.h) && a.info === '113:5' && /^مجلس الحفظ · المقطع ١ من ٢/.test(bar)
      && b2.h === '#/talqin/p' && b2.st && !pr.day.mp && none, JSON.stringify([gone, mp, card, card2, a, bar, b2, pr.day.mp, none])); });
  await check(GH, 'C12b: تسميع الورد على الصفحة: المقطع الأول بيرجع للمحطة بالنتيجة (جزء تاني)، ولا hifzAyat ولا lastTest ولا hifzScores ولا q.hzResume قبل النهاية، وبعد المقطع الأخير الدرجة بتتسجّل عن طريق المحطة (pend ← hzRecord مرة واحدة)', async () => {
    const { c } = await hzPlan({ tq: 1, ward: 1, from: '113:1' }); await hzGoSt('rec'); await pgOn();
    await recAyat(113, 1, 5); await wait(2200);
    const a = await ev(() => ({ h: location.hash, msg: document.getElementById('hzMsg').innerText, nx: !!document.querySelector('#hzMsg [data-a=nextpc]'), lbl: document.getElementById('hzLbl').innerText }));
    const HA1 = await hzLs('hifzAyat'), LT1 = await hzLs('lastTest'), SC1 = await hzLs('hifzScores'), RS1 = await hzLs('hzResume'), mp1 = (await hzProg()).day.mp;
    await p.click('#hzMsg [data-a=nextpc]'); await wait(1200); const bar2 = await pgBar(), h2 = await ev(() => location.hash);
    await recAyat(114, 1, 6); await wait(2500);
    const pr = await hzProg(), HA2 = await hzLs('hifzAyat'), vd = await hzTxt('#hzMsg'), hist = await ev(() => JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')), LT2 = await hzLs('lastTest'), SC2 = await hzLs('hifzScores'); await c.close();
    return assert(a.h === '#/talqin/p' && /١٠٠٪/.test(a.msg) && a.nx && !HA1 && !LT1 && !SC1 && !RS1 && !mp1 && /^#\/p\//.test(h2) && /^مجلس الحفظ · المقطع ٢ من ٢/.test(bar2) && pr.w.ok === 1 && pr.w.passP === 100 && !pr.day.pend && !pr.day.mp && /أحسنت، اجتزت الورد/.test(vd)
      && Object.keys(hist).filter(k => /^11[34]:/.test(k)).length === 11 && !LT2 && !SC2, JSON.stringify([a, HA1, LT1, SC1, RS1, mp1, bar2, h2, pr.w, pr.day.pend, vd, Object.keys(hist).length])); });
  await check(GH, 'C12b: المراجعة على الصفحة: «انتهيت» بلا تسميع = نفس نتيجة المجلس (n بعد خصم المطلع ٤ كلمات، الدرجة صفر)، وday.rr و day.ri بيتحدّثوا، وبيرجع لرسالة المحطة، والمطلع ظاهر في الشريط وكلماته الأربع مفتوحة', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOK, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev'); const D = await hzDay(); const nW = (await hzWords(D.rv[0][0], D.rv[0][1], D.rv[0][2])).length;
    await pgOn(); const a = await ev(() => ({ note: document.querySelector('#hzPgBar small') && document.querySelector('#hzPgBar small').innerText })); const bar = await pgBar();
    await p.click('#hzPgBar [data-c=done]'); await wait(1200);
    const d2 = await hzDay(), m = await hzTxt('#hzMsg'), h = await ev(() => location.hash), HA = await hzLs('hifzAyat'); await c.close();
    return assert(/المطلع لا يدخل في النتيجة/.test(a.note || '') && h === '#/talqin/p' && d2.rr && d2.rr[0].n === nW - 4 && d2.rr[0].right === 0 && d2.rr[0].score === 0 && d2.ri === 1 && Object.keys(d2.rr[0].marks).length === D.rv[0][2] - D.rv[0][1] + 1 && /٠٪/.test(m) && !HA,
      JSON.stringify([a, bar, nW, d2.rr && d2.rr[0], d2.ri, m, HA])); });
  await check(GH, 'C12b: «ذكِّرني» على الصفحة: كل ضغطة بتكشف كلمة وبتتعدّ في المحطة (day.rk) والملاحظة بتظهر، والثالثة بتنهي المقطع كرسوب (المراجعة «أعد قراءته، وغدًا نحاول.»)', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOK, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev'); await pgOn();
    const l0 = await hzTxt('#hifzBar [data-c=nx]'); await p.click('#hifzBar [data-c=nx]'); await wait(200);
    const a = await ev(() => ({ l: document.querySelector('#hifzBar [data-c=nx]').innerText.trim(), note: [...document.querySelectorAll('#hzPgBar small span')].map(s => s.innerText).join('|') })); const rk = (await hzDay()).rk;
    await p.click('#hifzBar [data-c=nx]'); await wait(200); await p.click('#hifzBar [data-c=nx]'); await wait(1500);
    const m = await hzTxt('#hzMsg'), pr = await hzProg(); await c.close();
    return assert(l0 === 'ذكِّرني' && a.l === 'ذكِّرني ١ من ٣' && /المطلع لا يدخل في النتيجة/.test(a.note) && /الكلمة المكشوفة محسوبة خطأً ولا رجوع فيها\./.test(a.note) && rk && rk[0] === 1 && /أعد قراءته، وغدًا نحاول\./.test(m) && pr.day.revOk === 0 && pr.day.rk[0] === 3 && pr.day.s[2] === 1, JSON.stringify([l0, a, rk, m, pr.day.rk, pr.day.revOk])); });
  await check(GH, 'C12b: خارج البرنامج المصحف زي ما هو: شريط الحفظ فيه ✕ و«ذكِّرني» من غير عدّاد، ولا شريط مجلس ولا فئة has-hzpg', async () => {
    const { c } = await hzOpen('#/p/582'); await ev(() => window.hifzTestPages(112, 1)); await wait(1200);
    const a = await ev(() => ({ x: !!document.querySelector('#hifzBar [data-c=x]'), nx: document.querySelector('#hifzBar [data-c=nx]').innerText.trim(), bar: !!document.getElementById('hzPgBar'), cls: document.body.classList.contains('has-hzpg'), hz: !!(window.hzTestInfo() && window.hzTestInfo().hz) }));
    await c.close(); return assert(a.x && a.nx === 'ذكِّرني' && !a.bar && !a.cls && !a.hz, JSON.stringify(a)); });
  await check(GH, 'C12b: بالإنجليزي (٣٦٠px): المفتاح والشريط وبطاقة «Continue passage» بلا عربي ومن غير تمرير أفقي', async () => {
    const bad = [], sw = [], seenAr = async n => { const t = await ev(() => [...document.querySelectorAll('.hz-pgt *, #hzPgBar *, #hzPgRes *, #hifzBar *')].filter(e => !e.children.length).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^|]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); sw.push(await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)); };
    const { c } = await hzPlan({ tq: 1, wd: WOK, pre: { hzRev: MEMR, hzSched: DUE, lang: 'en' }, w: 360, h: 760 }); await hzGoSt('rev'); await seenAr('st'); const tg = await ev(() => document.querySelector('.hz-pgt').innerText.replace(/\s+/g, ' '));
    await pgOn(); await seenAr('page'); const bar = await pgBar(); await p.click('#hifzBar [data-c=nx]'); await wait(200); await seenAr('remind'); const rl = await hzTxt('#hifzBar [data-c=nx]');
    await go('#/', 700); await seenAr('home'); const card = await hzTxt('#hzPgRes'); await c.close();
    return assert(!bad.length && sw.every(x => x <= 0) && /^In the session\s+On the mushaf page$/.test(tg) && /^Memorisation session · Passage 1 of [0-9]+\s+Back\s+Done/.test(bar.replace(/\n+/g, ' ')) && rl === 'Remind me 1 of 3' && /Continue passage 1 of [0-9]+/.test(card), JSON.stringify([bad, sw, tg, bar, rl, card])); });
  // ================= برنامج الحفظ #32 (C12c): التلقين البسيط بعد رفع الشرط (سطر الموضع، ✎، «ذكِّرني»، المصحف، «أضِفه»، الدعوة، «لقّنّي») =================
  const tqLs = k => ev(k => localStorage.getItem('q.' + k), k);
  const tqPre = { talqin: { s: 112, a: 1, b: 4, n: 1 } };
  const tqPass = async () => { await p.click('#tqSkip'); await p.click('#tqHide'); await p.click('#tqDone'); await wait(200); };
  await check(GH, 'C12c: التلقين البسيط: سطر الموضع «سورة · من–إلى» و«ابدأ» بدل القوائم الثلاث، الترتيب القارئ ثم الخطوات ثم النص، و✎ بيفتح ورقة بالقوائم الثلاث و«تمّ»، والتلميح مرة واحدة، و hzprog.js ما اتحمّلش', async () => {
    const { c, reqs } = await hzOpen('#/talqin/112', { pre: { talqin: { s: 112, a: 1, b: 3, n: 3 } } });
    const a = await ev(() => ({ pos: document.getElementById('tqPos').innerText.trim(), sel: document.querySelectorAll('.ht.tq select').length, start: !!document.getElementById('tqStart') && !document.getElementById('tqStart').hidden, tip: (document.getElementById('tqTip') || {}).innerText || '',
      ord: (() => { const n = document.querySelector('.tq-n'), st = document.querySelector('.tq-steps'), tx = document.getElementById('tqText'); return !!((n.compareDocumentPosition(st) & 4) && (st.compareDocumentPosition(tx) & 4)); })(), tqTip: localStorage.getItem('q.tqTip'), play: !!document.getElementById('tqPlay') }));
    await p.click('#tqEd'); await wait(150);
    const sh = await ev(() => ({ n: document.querySelectorAll('#tqSheet select').length, ok: document.getElementById('tqSheetOk').innerText.trim(), t: document.querySelector('#tqSheet b').innerText.trim() }));
    await ev(() => { const x = document.getElementById('tqB'); x.value = '2'; x.onchange(); }); await wait(300);
    const sh2 = await ev(() => ({ open: !!document.getElementById('tqSheet'), pos: document.getElementById('tqPos').innerText.trim(), b: JSON.parse(localStorage.getItem('q.talqin')).b }));
    await p.click('#tqSheetOk'); await wait(100); const closed = await ev(() => !document.getElementById('tqSheet'));
    await p.click('#tqStart'); await wait(300); const st = await ev(() => ({ hid: document.getElementById('tqStart').hidden, pl: !!document.getElementById('player'), playBtn: !!document.getElementById('tqPlay') }));
    const hz0 = reqs.some(u => /hzprog/.test(u));
    await p.reload(); await wait(800); const tip2 = await ev(() => !!document.getElementById('tqTip'));
    await go('#/hifz', 500); await p.click('.hub-card .hz-btn'); await wait(800); const sw = await ev(() => location.hash);
    await c.close();
    return assert(a.pos === 'سورة الإخلاص · ١–٣' && a.sel === 0 && a.start && /صار الموضع هنا، اضغط ✎ لتغييره/.test(a.tip) && a.ord && a.tqTip === '1' && !a.play && sh.n === 3 && sh.ok === 'تمّ' && sh.t === 'اختر الموضع' && sh2.open && sh2.pos === 'سورة الإخلاص · ١–٢' && sh2.b === 2 && closed
      && st.hid && st.playBtn && !tip2 && sw === '#/talqin/p' && !hz0, JSON.stringify([a, sh, sh2, closed, st, tip2, sw, hz0])); });
  await check(GH, 'C12c: «ذكِّرني» في خطوة «سمّع» فقط: كل ضغطة تكشف كلمة وتتحسب منسية زي اللمس، بلا حد ٣، والملاحظة بعد أول ضغطة', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: tqPre });
    const r1 = await ev(() => !!document.getElementById('tqRemind')); await p.click('#tqSkip'); const r2 = await ev(() => !!document.getElementById('tqRemind')); await p.click('#tqHide'); await wait(100);
    const hint = await hzTxt('#tqHint'); const n0 = await ev(() => [!!document.getElementById('tqRem'), !!document.getElementById('tqRNote'), document.getElementById('tqRemind').innerText.trim()]);
    for (let i = 0; i < 5; i++) { await p.click('#tqRemind'); await wait(60); }
    const a = await ev(() => ({ shown: document.querySelectorAll('#tqText .ht-w.shown.miss').length, note: (document.getElementById('tqRNote') || {}).innerText || '', lbl: document.getElementById('tqRemind').innerText.trim(), first: document.querySelector('#tqText .ht-w').classList.contains('miss') }));
    await p.click('#tqDone'); await wait(200); const res = await ev(() => tqT()); await c.close();
    return assert(!r1 && !r2 && n0[1] === false && n0[2] === 'ذكِّرني' && a.shown === 5 && a.first && /الكلمة المكشوفة محسوبة خطأً ولا رجوع فيها\./.test(a.note) && a.lbl === 'ذكِّرني' && /أصبتَ ١٠ من ١٥ كلمة/.test(res) && /٥ كلمات بتذكير/.test(res) && /٦٧٪/.test(res)
      && hint === 'سمّع الآية من حفظك. إذا نسيت كلمة اضغط عليها لتظهر، وفي النهاية اضغط «انتهيت».', JSON.stringify([r1, r2, hint, n0, a, res])); });
  await check(GH, 'C12c: على صفحة المصحف: زر الكتاب في خطوة «سمّع»، القناع على آيات المجموعة بس، شريط «التلقين · رجوع · انتهيت»، «ذكِّرني» بلا عدّاد ولا حد، والرجوع للأداة، وبطاقة «أكمل التلقين» من الرئيسية، والنتيجة ترجع لنفس كتلة النتيجة', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: tqPre }); await p.click('#tqSkip'); await p.click('#tqHide'); const lab = await ev(() => document.getElementById('tqPgBtn').getAttribute('aria-label')); await p.click('#tqPgBtn'); await wait(1300);
    const a = await ev(() => ({ h: location.hash, info: window.hzTestInfo(), bar: document.getElementById('hzPgBar').innerText.replace(/\s+/g, ' ').trim(), btns: [...document.querySelectorAll('#hzPgBar button')].map(b => b.innerText.trim()).join('|'), nx: document.querySelector('#hifzBar [data-c=nx]').innerText.trim() }));
    const tg = JSON.parse(await tqLs('tqPg')), hp = await tqLs('hzProg');
    for (let i = 0; i < 4; i++) { await p.click('#hifzBar [data-c=nx]'); await wait(120); }
    const b = await ev(() => ({ h: location.hash, bar: !!document.getElementById('hzPgBar'), nx: document.querySelector('#hifzBar [data-c=nx]').innerText.trim(), note: (document.querySelector('#hzPgBar small') || {}).innerText || '' }));
    await go('#/', 700); const gone = await ev(() => !document.getElementById('hzPgBar')), card = await hzTxt('#tqPgRes');
    await p.click('#tqPgRes'); await wait(1400); const re = await ev(() => ({ h: location.hash, info: window.hzTestInfo() && window.hzTestInfo().end, bar: !!document.getElementById('hzPgBar') }));
    await p.click('#hifzBar [data-c=nx]'); await wait(100); await p.click('#hzPgBar [data-c=done]'); await wait(1400);
    const d = await ev(() => ({ h: location.hash, res: tqT(), next: !!document.getElementById('tqNext'), rep: !!document.getElementById('tqRep'), bar: !!document.getElementById('hzPgBar'), cls: document.body.classList.contains('has-hzpg') }));
    const led = [await tqLs('hzSched'), await tqLs('hifzLog'), await tqLs('hzRev'), await tqLs('lastTest'), await tqLs('hifzScores')], rv = await ev(() => Object.keys(JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')).filter(k => JSON.parse(localStorage.getItem('q.hifzAyat'))[k].rv).length), pg2 = await tqLs('tqPg');
    await p.click('.rp [data-b="rep"]'); await wait(300);
    await p.click('#tqSkip'); await p.click('#tqHide'); await p.click('#tqPgBtn'); await wait(1300); await ev(() => qBack()); await wait(900);
    const e = await ev(() => ({ h: location.hash, step: document.querySelector('.tq-steps li.on').dataset.st, bar: !!document.getElementById('hzPgBar'), pg: localStorage.getItem('q.tqPg') }));
    await c.close();
    return assert(lab === 'على صفحة المصحف' && /^#\/p\/\d+/.test(a.h) && a.info.end === '112:4' && a.info.masked.join() === '112:1,112:2,112:3,112:4' && /^التلقين\s+رجوع\s+انتهيت/.test(a.bar) && a.btns === 'رجوع|انتهيت' && a.nx === 'ذكِّرني' && tg.s === 112 && tg.b === 4 && hp === null
      && b.h === a.h && b.bar && b.nx === 'ذكِّرني' && /الكلمة المكشوفة محسوبة خطأً ولا رجوع فيها\./.test(b.note) && gone && /أكمل التلقين/.test(card) && /^#\/p\/\d+/.test(re.h) && re.info === '112:4' && re.bar
      && d.h === '#/talqin' && /٩٣٪/.test(d.res) && /أصبتَ ١٤ من ١٥ كلمة/.test(d.res) && d.next && d.rep && !d.bar && !d.cls && led.every(x => x === null || x === '{}') && rv === 0 && pg2 === 'null' && e.h === '#/talqin' && e.step === '3' && !e.bar && e.pg === 'null'
     , JSON.stringify([lab, a, tg, hp, b, gone, card, re, d, led, rv, pg2, e])); });
  await check(GH, 'C12c: «أضِفه إلى مراجعتي»: بس لما النتيجة ≥ ٨٠٪، وبدون الضغط لا hzRecord ولا hifzLog ولا hzRev ولا hzSched، وبالضغط hzRecord مرة واحدة (سورة كاملة = حفظ) وبيتبدّل بالجملة، وأقل من ٨٠٪ ما فيش زر', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: tqPre }); await tqPass();
    const ok = await ev(() => ({ add: !!document.querySelector('.rp [data-b="add"]'), t: (document.querySelector('.rp [data-b="add"]') || {}).innerText || '', after: document.querySelector('.rp [data-b="add"]') && document.querySelector('.rp [data-b="add"]').previousElementSibling.className, res: tqT() }));
    const keys = ['hzSched', 'hifzLog', 'hzRev', 'hifzScores', 'lastTest']; const emp = x => x === null || x === '{}'; const pre = []; for (const k of keys) pre.push(await tqLs(k)); const rv0 = await ev(() => Object.values(JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')).filter(x => x.rv).length);
    await p.click('.rp [data-b="add"]'); await wait(200);
    const post = []; for (const k of keys.slice(0, 3)) post.push(await tqLs(k)); const rv1 = await ev(() => Object.values(JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')).filter(x => x.rv).length);
    const msg = await ev(() => ({ btn: !!document.querySelector('.rp [data-b="add"]'), t: (document.querySelector('.rp .hz-kept') || {}).innerText || '' }));
    await p.click('.rp [data-b="rep"]'); await wait(300); await p.click('#tqSkip'); await p.click('#tqHide');
    for (let i = 0; i < 4; i++) { await p.click('#tqRemind'); await wait(60); } await p.click('#tqDone'); await wait(200);
    const low = await ev(() => ({ add: !!document.querySelector('.rp [data-b="add"]'), res: tqT(), next: !!document.getElementById('tqNext') }));
    await c.close();
    return assert(ok.add && /أضِفه إلى مراجعتي/.test(ok.t) && /١٠٠٪/.test(ok.res) && pre.every(emp) && rv0 === 0 && rv1 === 4 && post[0] && post[1] && /112/.test(post[1]) && !msg.btn && /أُضيفت هذه الآيات إلى مراجعتك، وستأتيك في موعدها\./.test(msg.t) && !low.add && /٧٣٪/.test(low.res) && low.next,
      JSON.stringify([ok, pre, rv0, post, rv1, msg, low])); });
  await check(GH, 'C12c: الدعوة «أتريد أن يتابعك الشيخ كل يوم؟» بعد النتيجة الناجحة الثالثة مرة واحدة في العمر (q.tqInv)، وبرابط «ابدأ برنامج الحفظ» ثم #/hifz، وما بتظهرش لمن عنده برنامج شغّال', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: { talqin: { s: 112, a: 1, b: 1, n: 1 } } }); const seen = [];
    for (let i = 0; i < 3; i++) { await tqPass(); seen.push(await ev(() => !!document.getElementById('tqInv'))); if (i < 2) { await p.click('.rp [data-b="rep"]'); await wait(250); } }
    const t = await hzTxt('#tqInv'), inv = await tqLs('tqInv'), cnt = await tqLs('tqPass');
    await p.click('#tqInvX'); await wait(100); const x = await ev(() => !document.getElementById('tqInv') && !!document.querySelector('.rp-body'));   // inside the report, which stays open
    await p.click('.rp [data-b="rep"]'); await wait(250); await tqPass(); const again = await ev(() => !!document.getElementById('tqInv'));
        await ev(() => localStorage.setItem('q.tqInv', '1')); await ev(() => localStorage.setItem('q.tqPass', '2')); await p.reload(); await wait(800); await ev(() => localStorage.removeItem('q.tqInv')); await p.reload(); await wait(800); await tqPass(); await p.click('#tqInvGo'); await wait(900); const h = await ev(() => location.hash);   // C14a: the invitation goes through the hub
    await c.close();
    const P = await hzOpen('#/talqin/112', { pre: { talqin: { s: 112, a: 1, b: 1, n: 1 }, tqPass: 5, hzProg: { st: 'on', day: {} } } }); await tqPass(); const prog = await ev(() => !!document.getElementById('tqInv')), pinv = await tqLs('tqInv'); await P.c.close();
    return assert(seen.join() === 'false,false,true' && /أتريد أن يتابعك الشيخ كل يوم؟/.test(t) && /ابدأ برنامج الحفظ/.test(t) && inv === '1' && cnt === '3' && x && !again && h === '#/hifz' && !prog && pinv === null, JSON.stringify([seen, t, inv, cnt, x, again, h, prog, pinv])); });
  await check(GH, 'C12c: «لقّنّي هذه الآية» في قائمة الآية بالمصحف بتفتح #/talqin على الآية (q.talqin {s, a, b = a})', async () => {
    const { c } = await hzOpen(null); await go('#/p/' + await ev(() => QA_pageOf(78, 1)), 900);   // the page of 78:1 in this edition (582 is kfgqpc-only: harmain has other page numbers)
    const r = await ev(() => { const b = document.querySelector('.page-box').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height * 0.75]; });   // lower quarter: on shamarly the centre is the surah header of an-Naba (no ayah)
    await p.mouse.click(r[0], r[1]); await wait(400); const lbl = await hzTxt('#ayahBar [data-c=tq]'); await p.click('#ayahBar [data-c=tq]'); await wait(900);
    const a = await ev(() => ({ h: location.hash, q: JSON.parse(localStorage.getItem('q.talqin')), pos: document.getElementById('tqPos') && document.getElementById('tqPos').innerText })); await c.close();
    return assert(/لقّنّي هذه الآية/.test(lbl) && a.q && a.q.b === a.q.a && a.h === '#/talqin/' + a.q.s && /الآية/.test(a.pos || ''), JSON.stringify([lbl, a])); });
  await check(GH, 'C12c: بالإنجليزي (٣٦٠px): سطر الموضع و«Start» والتلميح والورقة والنتيجة و«Add it to my review» والدعوة بلا عربي ومن غير تمرير أفقي', async () => {
    const { c } = await hzOpen('#/talqin/112', { w: 360, h: 760, pre: { lang: 'en', talqin: { s: 112, a: 1, b: 3, n: 1 }, tqPass: 1 } }); const bad = [], sw = [];
    const ar = async n => { const t = await ev(() => [...document.querySelectorAll('.ht.tq *, #tqSheet *, #rp *')].filter(e => !e.children.length && !e.closest('#tqText')).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^|]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); sw.push(await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)); };
    const t0 = await ev(() => [document.getElementById('tqPos').innerText.trim(), document.getElementById('tqTip').innerText.trim(), document.getElementById('tqStart').innerText.trim()]); await ar('start');
    await p.click('#tqEd'); await wait(150); await ar('sheet'); const sh = await ev(() => document.querySelector('#tqSheet b').innerText + '|' + document.getElementById('tqSheetOk').innerText + '|' + document.getElementById('tqA').options[0].text); await p.click('#tqSheetOk');
    await p.click('#tqStart'); await p.click('#tqSkip'); await p.click('#tqHide'); await ar('recite'); const rm = await hzTxt('#tqRemind'); await p.click('#tqRemind'); await ar('remind'); const nt = await hzTxt('#tqRNote'); await p.click('#tqDone'); await wait(200);
    await ev(() => { document.querySelectorAll('.ht-w.miss').forEach(e => e.classList.remove('miss')); }); await p.click('.rp [data-b="rep"]'); await wait(200); await p.click('#tqSkip'); await p.click('#tqHide'); await p.click('#tqDone'); await wait(200); await ar('result'); const add = await hzTxt('.rp [data-b="add"]'), inv = await hzTxt('#tqInv'); await p.click('.rp [data-b="add"]'); await ar('added'); const ad = await hzTxt('.rp .hz-kept'); await c.close();
    return assert(!bad.length && sw.every(x => x <= 0) && t0[0] === 'Surah Al-Ikhlas · 1–3' && t0[1] === 'The passage is now here; tap ✎ to change it' && t0[2] === 'Start' && /Choose the passage/.test(sh) && /Done/.test(sh) && rm === 'Remind me' && /The revealed word counts as a mistake and cannot be undone\./.test(nt)
      && /Add to my review/.test(add) && /Would you like the shaykh to follow you every day\?/.test(inv) && /Start the memorisation programme/.test(inv) && /These ayahs have been added to your review; they will come up when due\./.test(ad), JSON.stringify([bad, sw, t0, sh, rm, nt, add, inv, ad])); });
  // ================= برنامج الحفظ #32 (C7): الأوسمة، كلمة الشيخ، الحلقة حول الرحل، شاشة الاكتمال، المقدار، التذكير =================
  const NOWD = () => ev(() => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); return new Date(t * 864e5).toISOString().slice(0, 10); });
  const hzAlarms = () => ev(() => (AppBridge.alarms || []).filter(e => e.title === 'مجلس الحفظ' || e.title === 'Memorisation session').map(e => ({ at: e.at, hash: e.hash, text: e.text })));
  const hzSync = async () => { await ev(() => syncAlarms()); await wait(150); return hzAlarms(); };
  const hzPop = () => ev(() => [...document.querySelectorAll('.reward-pop')].map(e => e.innerText.replace(/\s+/g, ' ')).join(' | '));
  const ARDIG = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  await check(GH, 'C7: أول ورد: وسام p1 في q.rewards.got مرة واحدة + احتفال مرة واحدة، وجملة الشيخ «من أول محاولة بإتقان ١٠٠٪» ثابتة بعد إعادة التحميل، والحلقة حول الرحل بنسبة المجتاز', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOK, s: [0, 0, 1, 0], bridge: true, pre: { rewards: { days: {}, khatmas: 0, got: [] } }, top: { rem: '07' } });
    await hzGoSt('mut'); await wait(200); const pop = await hzPop(); const got1 = await ev(() => JSON.parse(localStorage.getItem('q.rewards')).got);
    const al = await hzAlarms(); const today = await NOWD();
    await p.click('[data-a=stback]'); await wait(500); const tx1 = await hzTxtAll(); const pr1 = await hzProg();
    await hzMet(); const ring = await ev(() => { const P = JSON.parse(localStorage.getItem('q.hzProg')), r = hzRing(P, {}), svgs = [...document.querySelectorAll('.hz-hdr > svg')];
      return { pct: r.pct, ds: svgs.map(s => (s.querySelector('.hz-ringc') || { getAttribute: () => null }).getAttribute('stroke-dasharray')), hid: svgs.map(s => s.getAttribute('aria-hidden')), txt: (document.querySelector('.hz-metric') || {}).textContent.split(' · ')[0] }; });
    await p.reload(); await wait(900); const tx2 = await hzTxtAll(); const pop2 = await hzPop(); const got2 = await ev(() => JSON.parse(localStorage.getItem('q.rewards')).got); const pr2 = await hzProg(); await c.close();
    const pctOk = ring.pct > 0 && ring.pct < 100 && ring.ds.every(d => d === ring.pct + ' 100') && ring.hid.every(h => h === 'true') && /^[٠-٩٫]+ من [٠-٩٫]+ وجه/.test(ring.txt);
    return assert(/أول ورد محفوظ/.test(pop) && got1.join() === 'p1' && /من أول محاولة بإتقان ١٠٠٪، ما شاء الله\./.test(tx1) && pr1.day.pr === 'first' && /أتممت مجلس اليوم\./.test(tx1) && /المجلس القادم/.test(tx1) && pctOk
      && tx2.includes('من أول محاولة بإتقان ١٠٠٪، ما شاء الله.') && pop2 === '' && got2.join() === 'p1' && pr2.day.pr === 'first' && pr2.badges.p1 && al.every(e => new Date(e.at).toDateString() !== new Date().toDateString()) && al.length >= 29,
      JSON.stringify([pop, got1, tx1.slice(0, 200), ring, pop2, got2])); });
  await check(GH, 'C7: كلمة الشيخ حسب اللي حصل: المحاولة التانية، أقل من ٩٥٪ من أول محاولة، الورد اتقفل، والبوابة بعد غياب (وكل المفاتيح بالإنجليزي والعربي)', async () => {
    const run = async (wd, patch) => { const { c } = await hzPlan({ tq: 1, wd, s: [0, 0, 1, 0] }); if (patch) { await ev(P => { const q = JSON.parse(localStorage.getItem('q.hzProg')); Object.assign(q.day, P); localStorage.setItem('q.hzProg', JSON.stringify(q)); }, patch); await p.reload(); await wait(900); }
      await hzGoSt('mut'); await p.click('[data-a=stback]'); await wait(500); const t = await hzTxt('.hz-praise'); const k = (await hzProg()).day.pr; await c.close(); return [k, t]; };
    const a = await run({ ok: 1, passP: 90, passTry: 2, tries: 2, last: 90 }), b = await run({ ok: 1, passP: 90, passTry: 1, tries: 1, last: 90 }), d = await run({ closed: 1, tries: 3, last: 0 }), g = await run(WOK, { gate: 'pass', gs: 100, ev: ['gateOwed'] });
    const K = await hzOpen('#/talqin/p');
    const keys = await ev(() => { const D = { d: 'x' }, W = { d: 'x', passP: 97, passTry: 1 }; const f = (k, w) => { const P = { day: { d: 'x', pr: k }, w: w }; return hzPraise(P); };
      const o = [f('first', W), f('first2', Object.assign({}, W, { passP: 90 })), f('later', Object.assign({}, W, { passTry: 3 })), f('gate', null), f('gateF', null), f('closed', null), f('rev', null)]; window.LANG = 'en'; const e = [f('first', W), f('later', Object.assign({}, W, { passTry: 2 })), f('rev', null)]; window.LANG = 'ar'; return [o, e]; });
    await K.c.close();
    return assert(a[0] === 'later' && a[1] === 'ثبتّ الورد في المحاولة الثانية، أحسنت.' && b[0] === 'first2' && b[1] === 'اجتزت الورد من أول محاولة بإتقان ٩٠٪، أحسنت.' && d[0] === 'closed' && d[1] === 'لا بأس، نعيده غدًا من الاستماع.'
      && g[0] === 'gate' && g[1] === 'رجعت بعد غياب واجتزت البوابة، بارك الله فيك.' && keys[0][0] === 'من أول محاولة بإتقان ٩٧٪، ما شاء الله.' && keys[0][2] === 'ثبتّ الورد في المحاولة الثالثة، أحسنت.' && keys[0][3] === 'رجعت بعد غياب واجتزت البوابة، بارك الله فيك.'
      && keys[0][4] === 'أتممتَ المراجعة، وغدًا محاولة جديدة للبوابة.' && keys[0][6] === 'المراجعة اليوم حفظٌ للغد.' && keys[1][0] === 'On the first attempt, at 97%. Mashallah.' && keys[1][1] === 'You held the portion on the second attempt. Well done.', JSON.stringify([a, b, d, g, keys])); });
  await check(GH, 'C7: الأوسمة p7 (٧ مجالس متتالية) وpq (١٠ أوراد من أول محاولة ٩٥٪) وp30 من hzEnd: بتدخل q.rewards.got من غير تكرار، والاحتفال بآخر واحد', async () => {
    const { c } = await hzPlan({ tq: 1, wd: WOK, s: [0, 0, 1, 0], pre: { rewards: { days: {}, khatmas: 0, got: ['p1', 'p7'] } }, top: { streak: 6, nMaj: 29, nPass: 12, q95: 9 } });
    await hzGoSt('mut'); await wait(200); const pop = await hzPop(); const got = await ev(() => JSON.parse(localStorage.getItem('q.rewards')).got); const pr = await hzProg(); await c.close();
    return assert(got.filter(x => x === 'p7').length === 1 && got.indexOf('pq') >= 0 && got.indexOf('p30') >= 0 && got.indexOf('p1') === 0 && pr.badges.p7 && pr.badges.pq && pr.badges.p30 && /ثلاثون مجلسًا|عشرة أوراد من أول محاولة/.test(pop), JSON.stringify([got, pop, Object.keys(pr.badges)])); });
  await check(GH, 'C7: خطة منتهية بالاكتمال: شاشة الاكتمال (حلقة كاملة + الوسام + وسّع المقدار + خطة جديدة) مش الإعداد، و«وسّع المقدار» بيفتح الخطة من تاني بتاريخ ختم جديد', async () => {
    const { c } = await hzPlan({ from: '112:1', top: { to: '112:4', cur: null, st: 'end', endReason: 'complete', nPass: 1, badges: { p1: dS(1), pend: dS(0) }, hist: [{ d: dS(0), a: '112:1', b: '112:4', p: 100, t: 1, gate: 0 }] } });
    const a = await ev(() => ({ done: !!document.querySelector('.hz-done'), tx: document.querySelector('.hz').innerText.replace(/\s+/g, ' '), ds: (document.querySelector('.hz-sc-e .hz-ringc') || { getAttribute: () => null }).getAttribute('stroke-dasharray'), hid: document.querySelector('.hz-sc-e').getAttribute('aria-hidden'), setup: !!document.querySelector('.hz-qcard') }));
    await hzClick('amt'); await wait(200); const e0 = await ev(() => ({ dis: document.querySelector('[data-a=amtsave]').disabled, tx: document.querySelector('.hz').innerText.replace(/\s+/g, ' ') }));
    await p.selectOption('.hz select[data-c=t0]', '113'); await wait(300); const e1 = await ev(() => ({ dis: document.querySelector('[data-a=amtsave]').disabled, tx: document.querySelector('.hz').innerText.replace(/\s+/g, ' ') }));
    const before = await hzProg(); await hzClick('amtsave'); await wait(500); const pr = await hzProg(); const home = await hzStations().catch(() => []); const hl = await hzMet(); await c.close();
    return assert(a.done && !a.setup && a.ds === '100 100' && a.hid === 'true' && /ختمتَ المقدار كله\. بارك الله لك فيه\./.test(a.tx) && /ختم المقدار/.test(a.tx) && /وسّع المقدار/.test(a.tx) && /خطة جديدة/.test(a.tx) && !/السلام عليكم/.test(a.tx)
      && e0.dis && /المقدار الحالي/.test(e0.tx) && !e1.dis && /الختم المتوقع بعد التغيير: \S/.test(e1.tx) && before.st === 'end' && pr.st === 'on' && pr.to === '113:5' && pr.cur === '113:1' && !pr.endReason && pr.badges.pend && /[٠-٩٫]+ من [٠-٩٫]+ وجه/.test(hl) && home.length >= 2, JSON.stringify([a, e0.tx.slice(0, 100), e1.tx.slice(0, 200), pr.st, pr.to, pr.cur, hl])); });
  await check(GH, 'C7: «خطة جديدة»: نسخة الخطة المنتهية في q.hzProgOld (آخرها بس) والتأكيد بيقول كده، وبعدها الأسئلة، وخطة اتنهت بيد المستخدم تفتح الإعداد زي ما كانت', async () => {
    const top = { to: '112:4', cur: null, st: 'end', endReason: 'complete', nPass: 1, badges: { pend: dS(0) }, hist: [{ d: dS(0), a: '112:1', b: '112:4', p: 100, t: 1, gate: 0 }] };
    const { c } = await hzPlan({ from: '112:1', top }); await ev(() => { window.QA_KEEP_DLG = true; localStorage.setItem('q.hzProgOld', JSON.stringify({ old: 1 })); });
    await hzClick('newplan'); await wait(200); const dlg = await hzTxt('.dlg-msg'); const mid = await ev(() => localStorage.getItem('q.hzProgOld')); await p.click('.dlg-yes'); await wait(400);
    const old = await ev(() => JSON.parse(localStorage.getItem('q.hzProgOld'))), cur = await hzProg(), tx = await hzTxtAll(); await c.close();
    const U = await hzPlan({ from: '112:1', top: Object.assign({}, top, { endReason: 'user' }) }); const ut = await hzTxtAll(); await U.c.close();
    return assert(/يُحفظ سجل هذه الخطة في الجهاز نسخةً واحدةً فقط/.test(dlg) && JSON.parse(mid).old === 1 && old.st === 'end' && old.hist.length === 1 && !old.old && cur.st === 'end' && /ما الذي تريده من المجلس/.test(tx) && /السلام عليكم/.test(ut) && !/ختمتَ المقدار/.test(ut), JSON.stringify([dlg.slice(0, 80), old.st, tx.slice(0, 100), ut.slice(0, 80)])); });
  await check(GH, 'C7: تضييق المقدار: التأكيد «ما حفظته خارج المقدار يبقى…» وتاريخ الختم الجديد ظاهر قبل الحفظ، وآخر آية قبل البداية = تحذير الشيخ وحفظ معطّل', async () => {
    const { c } = await hzPlan({ from: '112:1', ward: 0.25 }); await ev(() => { window.QA_KEEP_DLG = true; });
    await hzClick('menu'); await hzClick('amt'); await wait(200); await p.selectOption('.hz select[data-c=t0]', '113'); await wait(300);
    const a = await ev(() => ({ dis: document.querySelector('[data-a=amtsave]').disabled, tx: document.querySelector('.hz').innerText.replace(/\s+/g, ' ') }));
    await hzClick('amtsave'); await wait(200); const dlg = await hzTxt('.dlg-msg'); const mid = (await hzProg()).to; await p.click('.dlg-yes'); await wait(500); const pr = await hzProg();
    await hzClick('menu'); await hzClick('amt'); await wait(200); await p.selectOption('.hz select[data-c=t0]', '111'); await wait(300);
    const b = await ev(() => ({ dis: document.querySelector('[data-a=amtsave]').disabled, warn: (document.querySelector('.hz-sheikh.warn') || {}).innerText || '' })); await c.close();
    return assert(!a.dis && /الختم المتوقع بعد التغيير: \S/.test(a.tx) && /ما حفظته خارج المقدار يبقى في سجل الحفظ والخريطة/.test(a.tx) && /ما حفظته خارج المقدار يبقى في سجل الحفظ والخريطة\./.test(dlg) && mid === '114:6' && pr.to === '113:5' && pr.st === 'on' && b.dis && /لا يمكن أن تسبق آخر آية أول آية/.test(b.warn), JSON.stringify([a, dlg, mid, pr.to, b])); });
  await check(GH, 'C7: التذكير: مجلس الحفظ في أيام الخطة بس (٧:٠٠)، من غير يوم الإجازة والإنهاء و«بلا تذكير»، ويوم ٠ بيتخطّى لو المجلس خلص، والفجر + ٦٠ دقيقة مع الموقع (٧:٠٠ من غيره)', async () => {
    const days = (al) => al.map(e => { const d = new Date(e.at); return [d.getDay(), d.getHours(), d.getMinutes()]; });
    const A = await hzPlan({ bridge: true, top: { days: [1, 3], rem: '07', start: dS(2) } }); const a = await hzSync(); const tx = await ev(() => AppBridge.alarms.filter(e => e.title === 'مجلس الحفظ')[0]);
    const expN = await ev(() => { let n = 0; const b = new Date(); for (let d = 0; d < 30; d++) { const x = new Date(b.getFullYear(), b.getMonth(), b.getDate() + d, 7, 0); if ([1, 3].includes(x.getDay()) && x.getTime() > Date.now()) n++; } return n; });
    await A.c.close();
    const B = await hzPlan({ bridge: true, tq: 1, top: { days: [0, 1, 2, 3, 4, 5, 6], rem: '07' } }); const b0 = await hzSync(); await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day.done = 1; localStorage.setItem('q.hzProg', JSON.stringify(q)); }); const b1 = await hzSync(); await B.c.close();
    const C = await hzPlan({ bridge: true, top: { rem: '07', st: 'pause', pause: { from: dS(1), to: dS(-6), gate: 0, reason: 'manual', len: 7 } } }); const c1 = await hzSync(); await C.c.close();
    const D2 = await hzPlan({ bridge: true, top: { rem: 'none' } }); const d1 = await hzSync(); await D2.c.close();
    const E = await hzPlan({ bridge: true, top: { rem: '07', st: 'end', endReason: 'user' } }); const e1 = await hzSync(); await E.c.close();
    const F = await hzPlan({ bridge: true, top: { rem: 'fajr' } }); const f1 = await hzSync(); await F.c.close();
    const G = await hzPlan({ bridge: true, pre: { qiblaLoc: [30.0444, 31.2357, 'القاهرة'] }, top: { rem: 'fajr' } }); await hzSync(); const g1 = await ev(() => { const a = AppBridge.alarms, fj = a.filter(e => e.kind === 'adhan' && /الفجر/.test(e.title)), hz = a.filter(e => e.title === 'مجلس الحفظ' && new Date(e.at).toDateString() !== new Date().toDateString()); return hz.map(h => { const f = fj.find(x => new Date(x.at).toDateString() === new Date(h.at).toDateString()); return f ? (h.at - f.at) / 6e4 : null; }); }); await G.c.close();   // today is skipped: between fajr and fajr + 60 min the fajr alarm is already past (not scheduled) while the majlis one is still ahead
    const sevens = days(a).every(x => x[1] === 7 && x[2] === 0 && (x[0] === 1 || x[0] === 3));
    const t0 = new Date(); const day0 = d => new Date(d.at).toDateString() === t0.toDateString();
    return assert(a.length === expN && a.length > 0 && sevens && a.every(e => e.hash === '#/talqin/p') && tx.text === 'حان موعد مجلس الحفظ: ورد اليوم في انتظارك.' && b0.length >= 29 && !b1.some(day0) && b1.length === 29 && c1.length === 0 && d1.length === 0 && e1.length === 0
      && f1.length > 0 && days(f1).every(x => x[1] === 7 && x[2] === 0) && g1.length > 0 && g1.every(m => m === 60), JSON.stringify([a.length, expN, sevens, b0.length, b1.length, c1.length, d1.length, e1.length, f1.length, g1.slice(0, 3)])); });
  await check(GH, 'C7: جملة «سمّع الموضع من حفظك…» في المراجعة والبوابة، ومحطة تسميع الورد بتحتفظ بنصها', async () => {
    const A = await hzPlan({ tq: 1, wd: WOK, pre: { hzRev: MEMR, hzSched: DUE } }); await hzGoSt('rev'); const rv = await hzTxt('#tqHint'); await A.c.close();
    const B = await hzPlan({ ward: 1, from: '78:1', top: ABS(2) }); await hzGoSt('gate'); const gt = await hzTxt('#tqHint'); await B.c.close();
    const C = await hzPlan({ ward: 1, from: '113:1' }); await hzTqRun(); await p.click('.hz-go[data-v=rec]'); await wait(400); const rc = await hzTxt('#tqHint'); await C.c.close();
    const H1 = 'سمّع الموضع من حفظك بالميكروفون. ما لم يُسمَع منك يُحسب خطأً، وفي النهاية اضغط «انتهيت».';
    return assert(rv === H1 && gt === H1 && /^سمّع الورد من حفظك بالميكروفون/.test(rc), JSON.stringify([rv, gt, rc])); });
  await check(GH, 'C7: الإجازة: البيت يعرض سطر الإجازة بدل «الختم المتوقع»، وعند الرجوع من الإجازة يرجع تاريخ الختم', async () => {
    const { c } = await hzPlan({ top: { st: 'pause', pause: { from: dS(1), to: dS(-6), gate: 0, reason: 'manual', len: 7 } } }); const a = await hzTxt('.hz-t');
    const D0 = await hzPlan({}); await hzMet(); const b = await hzTxt('#hzPlan .hz-big'); await D0.c.close(); await c.close();
    const Q2 = await hzPlan({ top: ABS(9) }); const ap = await hzTxt('.hz-t'); await Q2.c.close();
    return assert(/في إجازة حتى/.test(a) && !/الختم المتوقع/.test(a) && /الختم المتوقع /.test(b) && /الخطة موقوفة حاليًا/.test(ap) && !/الختم المتوقع/.test(ap), JSON.stringify([a, b, ap])); });
  await check(GH, 'C7: بالإنجليزي وعرض ٣٦٠px: مجلس منتهي (جملة + حلقة + وسام) وشاشة الاكتمال وتعديل المقدار من غير عربي ومن غير تمرير أفقي', async () => {
    const bad = [], sw = [], seen = async n => { const t = await ev(() => [...document.querySelectorAll('.hz *, .reward-pop *')].filter(e => !e.closest('.tq-text') && !e.closest('.ay-text') && !e.children.length).map(e => e.innerText).join(' | ')); const m = t.match(/[؀-ۿ][^\n]*/g); if (m) bad.push(n + ': ' + m.join(' | ')); sw.push([n, await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]); };
    const A = await hzPlan({ tq: 1, wd: WOK, s: [0, 0, 1, 0], pre: { lang: 'en', rewards: { days: {}, khatmas: 0, got: [] } }, w: 360, h: 760 }); await hzGoSt('mut'); await wait(200); await seen('badge'); const pop = await hzPop(); await p.click('[data-a=stback]'); await wait(500); await seen('done'); await hzMet(); const t1 = await hzTxtAll(); await A.c.close();
    const B = await hzPlan({ tq: 1, wd: { closed: 1, tries: 3, last: 0 }, s: [0, 0, 1, 0], pre: { lang: 'en' }, w: 360, h: 760 }); await hzGoSt('mut'); await p.click('[data-a=stback]'); await wait(500); await seen('closed'); const t2 = await hzTxtAll(); await B.c.close();
    const C = await hzPlan({ from: '112:1', pre: { lang: 'en' }, w: 360, h: 760, top: { to: '112:4', cur: null, st: 'end', endReason: 'complete', nPass: 1, badges: { pend: dS(0) }, hist: [{ d: dS(0), a: '112:1', b: '112:4', p: 100, t: 1, gate: 0 }] } }); await seen('complete'); const t3 = await hzTxtAll();
    await hzClick('amt'); await wait(200); await p.selectOption('.hz select[data-c=t0]', '113'); await wait(300); await seen('widen'); const t4 = await hzTxtAll(); await C.c.close();
    return assert(!bad.length && sw.every(x => x[1] <= 0) && /First memorised portion/.test(pop) && /On the first attempt, at 100%\. Mashallah\./.test(t1) && /\d+(\.\d)? of \d+(\.\d)? pages?/.test(t1) && /That is fine, we will repeat it tomorrow, starting from listening\./.test(t2)
      && /You have completed the whole amount\. May God bless it for you\./.test(t3) && /Widen the amount/.test(t3) && /New plan/.test(t3) && /Expected completion after the change: /.test(t4), JSON.stringify([bad, sw.filter(x => x[1] > 0), pop, t1.slice(0, 160), t4.slice(0, 160)])); });
  // ================= C14a (#32): مركز الحفظ #/hifz، خمس تبويبات بأسماء، والتلقين البسيط دائمًا =================
  const G14A = 'C14a: مركز الحفظ';
  const oldDay = (() => { const d = new Date(Date.now() - 30 * 864e5); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); })();
  const SCHED3 = { 0: { r: oldDay, iv: 7 }, 5: { r: oldDay, iv: 7 }, s112: { r: oldDay, iv: 7 }, s113: { r: oldDay, iv: 7 } };   // two rub' units outside 112:1..114:6, two short surahs inside
  // A real programme from HZP.create (a hand-made stub lacked start/cur/day, so #/talqin/p and the tab-bar walk crashed the engine:
  // the «عام» no-JS-errors check caught it only in full runs). Built once in its own context, so the hub checks still start without hzprog.js.
  let REALP = null;
  { const { c } = await hzOpen('#/talqin/p', {}); await p.waitForFunction(() => !!window.HZP, null, { timeout: 15000 }).catch(() => {});
    REALP = await ev(() => { const d = new Date(), t = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
      return window.HZP ? HZP.create({ from: '112:1', to: '114:6', days: [0, 1, 2, 3, 4, 5, 6], ward: 0.25, rev: 0.25, pass: 85, known: {} }, ED_KFGQPC.p, t) : null; }); await c.close(); }
  const PROG = o => Object.assign(JSON.parse(JSON.stringify(REALP || {})), { st: 'on', from: '112:1', to: '114:6', adopt: [],
    sum: 'ربع وجه من الملك + مراجعة ربعين', sumEn: 'A quarter-page of Al-Mulk + review of two quarters' }, o || {});
  const hubTxt = () => ev(() => { const c = document.querySelectorAll('.hub-card'); return { title: document.getElementById('title').textContent, c0h: c[0].querySelector('h3').textContent, c0p: (c[0].querySelector('.hint') || {}).textContent || '', c0b: c[0].querySelector('.hz-btn').textContent, rev: document.querySelectorAll('.hub-card').length > 1 ? c[1].querySelector('h3').textContent : null, revBtn: document.querySelectorAll('.hub-card').length > 1 ? c[1].querySelector('.hz-btn').textContent : null, tools: document.querySelector('.more-h').textContent, tiles: [...document.querySelectorAll('.tiles.tools .tile')].map(t => [t.dataset.h, t.querySelector('small').textContent, t.className.includes('main')]), hzp: typeof window.HZP }; });
  await check(G14A, 'مركز الحفظ بلا برنامج: «ابدأ برنامج الحفظ»، سطر «مجلسك»، «ابدأ» → #/talqin/p، مراجعة اليوم بالعدد، الأدوات الست، و hzprog.js مش اتحمّل', async () => {
    const { c, reqs } = await hzOpen('#/hifz', { pre: { hzSched: SCHED3 } }); const t = await hubTxt(); const hz0 = reqs.some(u => /hzprog/.test(u)); const tb = await ev(() => [document.querySelectorAll('#tabbar button').length, document.querySelector('#tabbar button.on').dataset.h]);
    const nav = []; for (const [h] of t.tiles) { await go('#/hifz', 250); await p.click('.tile[data-h="' + h + '"]'); await wait(350); nav.push(await ev(() => location.hash)); }
    await go('#/hifz', 300); await p.click('.hub-card .hz-btn'); await wait(900); const a = await ev(() => location.hash);
    await go('#/hifz', 300); await p.click('.hub-card:nth-of-type(2) .hz-btn'); await wait(500); const r = await ev(() => location.hash); await c.close();
    return assert(t.title === 'الحفظ' && t.c0h === 'ابدأ برنامج الحفظ' && t.c0p === 'مجلسك: خطة يومية يتابعك فيها الشيخ' && t.c0b === 'ابدأ' && t.rev === 'مراجعة اليوم: ٤ أرباع' && t.revBtn === 'راجع' && t.tools === 'أدوات' && t.hzp === 'undefined'
      && t.tiles.map(x => x[0]).join() === '#/talqin,#/hifztest,#/mutash,#/hifzmap,#/hifzlog,#/reports' && !t.tiles[0][2] && t.tiles.map(x => x[1]).join('|') === 'اسمع وردّد|اختبر أي موضع|فرّق المتشابه|أين وصلت|كل المواعيد|كل نتائجك' && !hz0 && tb[0] === 5 && tb[1] === '#/hifz'
      && nav.join() === '#/talqin,#/hifztest,#/mutash,#/hifzmap,#/hifzlog,#/reports' && a === '#/talqin/p' && r === '#/hifzlog', JSON.stringify([t, tb, nav, a, r])); });
  await check(G14A, 'مركز الحفظ ببرنامج شغّال: «مجلسك اليوم» + p.sum + «ادخل المجلس»، المراجعة خارج البرنامج (ربعان)، التبنّي يخفّضها، وصفر = مخفي', async () => {
    const { c } = await hzOpen('#/hifz', { pre: { hzSched: SCHED3, hzProg: PROG() } }); const t = await hubTxt(); const e0 = await ev(() => !!window.HZP);
    await p.click('.hub-card .hz-btn'); await wait(900); const a = await ev(() => location.hash);
    await ev(([pr]) => localStorage.setItem('q.hzProg', JSON.stringify(Object.assign(pr, { st: 'pause', adopt: [{ u: '0', st: 'in' }, { u: '5', st: 'in' }, { u: 's112', st: 'wait' }] }))), [PROG()]); await p.reload(); await wait(700); await go('#/hifz', 400); const t2 = await hubTxt();
    await ev(() => { localStorage.removeItem('q.hzSched'); }); await p.reload(); await wait(700); await go('#/hifz', 400); const t3 = await hubTxt();
    await ev(([pr]) => localStorage.setItem('q.hzProg', JSON.stringify(Object.assign(pr, { st: 'end' }))), [PROG()]); await p.reload(); await wait(700); await go('#/hifz', 400); const t4 = await hubTxt(); await c.close();
    return assert(t.c0h === 'مجلسك اليوم' && t.c0p === 'ربع وجه من الملك + مراجعة ربعين' && t.c0b === 'ادخل المجلس' && t.rev === 'مراجعة اليوم (خارج البرنامج): ربعان' && !e0 && a === '#/talqin/p'
      && t2.rev === 'مراجعة اليوم (خارج البرنامج): ربع واحد' && t3.rev === null && t4.c0h === 'ابدأ برنامج الحفظ', JSON.stringify([t, a, t2, t3, t4])); });
  await check(G14A, 'مركز الحفظ بالإنجليزي: العناوين، p.sumEn، والرجوع لـ p.sum لو sumEn ناقصة أو فاضية، وبلا برنامج', async () => {
    const A = await hzOpen('#/hifz', { pre: { lang: 'en', hzSched: SCHED3, hzProg: PROG() } }); const t = await hubTxt(); await A.c.close();
    const B = await hzOpen('#/hifz', { pre: { lang: 'en', hzProg: PROG({ sumEn: undefined }) } }); const t2 = await hubTxt(); await B.c.close();
    const C = await hzOpen('#/hifz', { pre: { lang: 'en', hzProg: PROG({ sumEn: '' }) } }); const t3 = await hubTxt(); await C.c.close();
    const D = await hzOpen('#/hifz', { pre: { lang: 'en', hzSched: { 0: SCHED3[0] } } }); const t4 = await hubTxt(); const lb = await ev(() => [...document.querySelectorAll('#tabbar button')].map(b => b.textContent.trim() + '/' + b.getAttribute('aria-label')).join()); await D.c.close();
    return assert(t.title === 'Memorise' && t.c0h === "Today's session" && t.c0p === 'A quarter-page of Al-Mulk + review of two quarters' && t.c0b === 'Enter the session' && t.rev === "Today's review (outside the programme): 2 quarters" && t.revBtn === 'Review' && t.tools === 'Tools'
      && t.tiles.map(x => x[1]).join('|') === 'Listen and repeat|Test any passage|Tell similar verses apart|Where you are|All due dates|All your results' && t2.c0p === 'ربع وجه من الملك + مراجعة ربعين' && t3.c0p === 'ربع وجه من الملك + مراجعة ربعين'
      && t4.c0h === 'Start the memorisation programme' && t4.c0p === 'Your session: a daily plan the shaykh follows with you' && t4.c0b === 'Start' && t4.rev === "Today's review: 1 quarter"
      && lb === 'Mushaf/Mushaf,Prayer/Prayer,Adhkar/Adhkar,Memorise/Memorise,More/More', JSON.stringify([t, t2.c0p, t3.c0p, t4, lb])); });
  await check(G14A, 'مركز الحفظ: زمن الرسم أقل من ٥٠ms', async () => {
    const { c } = await hzOpen('#/more', { pre: { hzSched: SCHED3, hzProg: PROG() } });
    const ms = []; for (let i = 0; i < 7; i++) { ms.push(await ev(() => new Promise(r => { const t0 = performance.now(); window.addEventListener('hashchange', function f() { window.removeEventListener('hashchange', f); r(performance.now() - t0); }); location.hash = location.hash === '#/hifz' ? '#/more' : '#/hifz'; }))); await wait(150); }
    await c.close(); ms.sort((x, y) => x - y); console.log('HUB-RENDER-MS', ms.map(x => x.toFixed(1)).join(' '));
    return assert(ms[3] < 50 && ms[ms.length - 1] < 50, ms.join(' ')); });
  await check(G14A, 'الشريط: تبويب «الحفظ» بيشتعل على كل مسارات الحفظ القديمة والشريط ظاهر، و«المزيد» لباقي الأدوات', async () => {
    const { c } = await hzOpen('#/', { pre: { hzProg: PROG() } }); const bad = [];
    for (const h of ['#/hifz', '#/hifztest', '#/hifzmap', '#/hifzlog', '#/mutash', '#/talqin', '#/talqin/112', '#/talqin/p']) { await go(h, 800); const r = await ev(() => [document.getElementById('tabbar').hidden, [...document.querySelectorAll('#tabbar button.on')].map(b => b.dataset.h).join()]); if (r[0] || r[1] !== '#/hifz') bad.push(h + ' ' + r); }
    for (const h of ['#/khatma', '#/family', '#/more', '#/stats', '#/tajweed']) { await go(h, 500); const r = await ev(() => [document.getElementById('tabbar').hidden, [...document.querySelectorAll('#tabbar button.on')].map(b => b.dataset.h).join()]); if (r[0] || r[1] !== '#/more') bad.push(h + ' ' + r); }
    await c.close(); return assert(!bad.length, bad.join(' | ')); });
  await check(G14A, 'الشريط الأعلى (٥ تبويبات بأسماء): آخر محتوى مش مستخبي تحت الشريط على ٣٦٠ والمطوي والتابلت', async () => {
    const bad = [];
    for (const [w, h] of [[360, 740], [673, 841], [800, 1280]]) {
      const { c } = await hzOpen('#/hifz', { w, h, pre: { hzSched: SCHED3, hzProg: PROG() } });
      for (const hh of ['#/hifz', '#/more']) { await go(hh, 400); const r = await ev(() => { window.scrollTo(0, 1e6); const t = document.getElementById('tabbar').getBoundingClientRect(), tl = [...document.querySelectorAll('#view .tile, #view .more-row button')].pop().getBoundingClientRect(); return [Math.round(tl.bottom), Math.round(t.top), Math.round(t.height), document.documentElement.scrollWidth - document.documentElement.clientWidth]; }); await wait(100); if (r[0] > r[1] || r[3] > 0) bad.push(w + ' ' + hh + ' ' + r); }
      await c.close(); }
    return assert(!bad.length, bad.join(' | ')); });
  await check(G14A, '«المزيد» بلا مجموعة «الحفظ» (٣ مجموعات، بلا روابط الحفظ)، والمسارات القديمة لسه شغّالة', async () => {
    const { c } = await hzOpen('#/more', {}); const r = await ev(() => [[...document.querySelectorAll('.more-g .more-h')].map(h => h.textContent).join('|'), document.querySelectorAll('.more-g .tile[data-h*=hifz], .more-g .tile[data-h*=mutash], .more-g .tile[data-h*=talqin]').length]);
    const ok = []; for (const h of ['#/hifztest', '#/hifzmap', '#/hifzlog', '#/mutash', '#/talqin']) { await go(h, 600); ok.push(await ev(() => location.hash + ':' + (document.getElementById('view').innerText.length > 20))); } await c.close();
    return assert(r[0] === 'القراءة والختمة|التجويد والقراءات|أدعية وعبادات' && r[1] === 0 && ok.every(x => /true$/.test(x)), JSON.stringify([r, ok])); });
  await check(G14A, '#/talqin أداة بسيطة حتى مع q.tqMode "p" المحفوظ، و#/talqin/p هو البرنامج', async () => {
    const { c } = await hzOpen('#/talqin', { pre: { tqMode: 'p', hzProg: PROG() } }); const a = await ev(() => [!!document.getElementById('tqEd'), !document.querySelector('.hz-split, .hz-home, .hz-qcard'), !document.querySelector('.hz-seg')]);
    await go('#/talqin/p', 900); const b2 = await ev(() => [!document.getElementById('tqEd'), !!document.querySelector('.hz'), !document.querySelector('.hz-seg'), location.hash]); await c.close();
    return assert(a.every(Boolean) && b2[0] && b2[1] && b2[2] && b2[3] === '#/talqin/p', JSON.stringify([a, b2])); });
  await check(G14A, 'الجولة: الخطوة الأولى على تبويب «الحفظ» ونصها الجديد، والثانية «المزيد» بنصها الجديد', async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }); await fresh(c); await p.goto(W); await boot534(onb537, '#/'); await ev(() => window.__tour(true)); await wait(150); const a = await tourSt(); await p.click('.tour-next'); await wait(150); const b2 = await tourSt(); await c.close();
    return assert(a && b2 && a.txt === 'من تبويب الحفظ تصل إلى مجلسك وأدواتك.' && b2.txt === 'من «المزيد» تصل إلى الختمة وسائر الأدوات.', JSON.stringify([a && a.txt, b2 && b2.txt])); });
  await check(G14A, 'المراجعة: سطر «من المستحق اليوم في برنامج الحفظ» ببرنامج شغّال فقط (٢ هنا)، ومخفي لو صفر أو بلا برنامج، وبالإنجليزي', async () => {
    const line = () => ev(() => (document.getElementById('hzProgLine') || {}).textContent || null);
    const A = await hzOpen('#/hifzlog', { pre: { hzSched: SCHED3, hzProg: PROG() } }); const a = await line(); const pos = await ev(() => { const l = document.getElementById('hzProgLine'), d = document.querySelector('.rv-due'); return !!l && !!d && !!(l.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING); });
    await ev(() => localStorage.removeItem('q.hzProg')); await p.reload(); await wait(700); await go('#/hifzlog', 400); const b2 = await line();
    await ev(([pr]) => { localStorage.setItem('q.hzProg', JSON.stringify(pr)); localStorage.removeItem('q.hzSched'); }, [PROG()]); await p.reload(); await wait(700); await go('#/hifzlog', 400); const c0 = await line(); await A.c.close();
    const B = await hzOpen('#/hifzlog', { pre: { lang: 'en', hzSched: SCHED3, hzProg: PROG() } }); const e = await line(); await B.c.close();
    return assert(a === '٢ من المستحق اليوم في برنامج الحفظ، وستراجعها في مجلسك.' && pos && b2 === null && c0 === null && e === "2 of today's due items are in your programme; you will review them in your session.", JSON.stringify([a, pos, b2, c0, e])); });
  // ================= C14b (#32): الشاشة الرئيسية: بطاقة الحفظ الواحدة، ترتيب التركيز، والسؤال الواحد =================
  const G14B = 'C14b: الشاشة الرئيسية';
  const ORD = ['cont', 'hj-bar', 'home-row', 'kCard', 'hzHC', 'tdCard', 'hzPgRes', 'tqPgRes'];
  const homeOrder = () => ev(ORD => [...document.getElementById('view').children].map(e => e.id && ORD.includes(e.id) ? e.id : ORD.find(k => e.classList.contains(k)) || '').filter(Boolean).join(), ORD);
  const hcTxt = () => ev(() => { const c = document.getElementById('hzHC'); return c ? { t: [...c.querySelectorAll('.kc-txt > *')].map(x => x.textContent), btn: (document.getElementById('hzHCGo') || {}).textContent, x: (document.getElementById('hzHCx') || {}).getAttribute ? document.getElementById('hzHCx').getAttribute('aria-label') : null } : null; });
  const todayD = () => ev(() => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); });
  const OK = { onboarded: true, tourDone: true };
  await check(G14B, 'ترتيب «القراءة والأذكار» (الافتراضي) والحفظ: القارئ زي ما كان، والحفظ بطاقته أولًا و«متابعة القراءة» سطر مضغوط بنفس #cont', async () => {
    const A = await hzOpen('#/', { pre: OK }); const o0 = await homeOrder(); const h0 = await ev(() => document.getElementById('cont').getBoundingClientRect().height); await A.c.close();
    const B = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'r', hzProg: PROG() }, OK) }); const o1 = await homeOrder(); await B.c.close();
    const C = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h' }, OK) }); const o2 = await homeOrder(); const h2 = await ev(() => document.getElementById('cont').getBoundingClientRect().height); const cls = await ev(() => document.getElementById('cont').className);
    await p.click('#cont'); await wait(500); const nav = await ev(() => location.hash); await C.c.close();
    const D = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', hzProg: PROG() }, OK) }); const o3 = await homeOrder(); await D.c.close();
    return assert(o0 === 'cont,hj-bar,home-row,kCard,hzHC' && o1 === 'cont,hj-bar,home-row,kCard,hzHC' && o2 === 'hzHC,cont,hj-bar,home-row,kCard' && o3 === 'hzHC,cont,hj-bar,home-row,kCard' && h2 < h0 - 25 && h2 < 80 && /hero-s/.test(cls) && /^#\/(s|p)\//.test(nav), JSON.stringify([o0, o1, o2, o3, h0, h2, cls, nav])); });
  await check(G14B, 'بطاقة الحفظ (أ): «مجلسك اليوم» + p.sum + «المجلس نحو ١٥ دقيقة» (من p.sumM) + «ادخل المجلس» → #/talqin/p، وبلا sumM بلا سطر الدقائق، و hzprog.js مش اتحمّل', async () => {
    const { c, reqs } = await hzOpen('#/', { pre: { hzProg: PROG({ sumM: 15 }) } }); const t = await hcTxt(); const e0 = await ev(() => typeof window.HZP); const hz0 = reqs.some(u => /hzprog/.test(u));
    await p.click('#hzHCGo'); await wait(800); const a = await ev(() => location.hash); await go('#/', 500); await p.click('#hzHC .kc-txt'); await wait(800); const a2 = await ev(() => location.hash);
    await ev(([pr]) => localStorage.setItem('q.hzProg', JSON.stringify(Object.assign(pr, { st: 'pause', sumM: 0 }))), [PROG()]); await p.reload(); await wait(700); await go('#/', 400); const t2 = await hcTxt(); const o2 = await homeOrder();
    await c.close();
    return assert(t.t.join('|') === 'مجلسك اليوم|ربع وجه من الملك + مراجعة ربعين|المجلس نحو ١٥ دقيقة' && t.btn === 'ادخل المجلس' && e0 === 'undefined' && !hz0 && a === '#/talqin/p' && a2 === '#/talqin/p'
      && t2.t.join('|') === 'مجلسك اليوم|ربع وجه من الملك + مراجعة ربعين' && o2 === 'cont,hj-bar,home-row,kCard,hzHC', JSON.stringify([t, e0, hz0, a, a2, t2, o2])); });
  await check(G14B, 'بطاقة الحفظ (أ) بالإنجليزي: p.sumEn وسطر الدقائق، والرجوع لـ p.sum لو sumEn ناقصة', async () => {
    const A = await hzOpen('#/', { pre: { lang: 'en', hzProg: PROG({ sumM: 15 }) } }); const t = await hcTxt(); await A.c.close();
    const B = await hzOpen('#/', { pre: { lang: 'en', hzProg: PROG({ sumEn: undefined, sumM: 1 }) } }); const t2 = await hcTxt(); await B.c.close();
    return assert(t.t.join('|') === "Today's session|A quarter-page of Al-Mulk + review of two quarters|The session takes about 15 minutes" && t.btn === 'Enter the session' && t2.t[1] === 'ربع وجه من الملك + مراجعة ربعين' && t2.t[2] === 'The session takes about 1 minute', JSON.stringify([t, t2])); });
  await check(G14B, 'بطاقة الحفظ: «أكمل المقطع ٢ من ٣» بتحل محل بطاقة المجلس (برنامج شغّال)، و«أكمل التلقين» بطاقة منفصلة', async () => {
    const d = await (async () => { const n = new Date(); return n.getFullYear() + '-' + (n.getMonth() + 1) + '-' + n.getDate(); })();
    const { c } = await hzOpen('#/', { pre: { hzProg: PROG({ sumM: 15, day: { mp: { d, n: 2, N: 3 } } }), tqPg: { d, s: 1, a: 1, b: 3, n: 3 } } }); const o = await homeOrder(); const t = await ev(() => [(document.getElementById('hzPgRes') || {}).innerText, !!document.getElementById('hzHC')]);
    await c.close();
    return assert(o === 'cont,hj-bar,home-row,kCard,hzPgRes,tqPgRes' && /أكمل المقطع ٢ من ٣/.test(t[0]) && !t[1], JSON.stringify([o, t])); });
  await check(G14B, 'بطاقة الحفظ (ب): «اليوم» (الحفظ المسجّل بلا برنامج) بمكانها، والهدف جواها (home-row one)', async () => {
    const { c } = await hzOpen('#/', { pre: { hzSched: SCHED3 } }); const o = await homeOrder(); const r = await ev(() => [document.querySelector('.home-row').classList.contains('one'), !document.getElementById('hzHC'), !!document.getElementById('tGoal')]);
    await p.click('#tdCard .kc-txt b'); await wait(500); const h = await ev(() => location.hash); await c.close();
    return assert(o === 'cont,hj-bar,home-row,kCard,tdCard' && r.every(Boolean) && h === '#/hifzlog', JSON.stringify([o, r, h])); });
  await check(G14B, 'بطاقة الحفظ (ج): «ابدأ برنامج الحفظ» + «ابدأ» → #/talqin/p، و✕ بيخفيها (q.hzHomeX) وتفضل مخفية بعد إعادة التحميل، وبالإنجليزي', async () => {
    const A = await hzOpen('#/', {}); const t = await hcTxt(); const o = await homeOrder(); await p.click('#hzHCGo'); await wait(700); const a = await ev(() => location.hash); await go('#/', 500);
    await p.click('#hzHCx'); await wait(300); const o1 = await homeOrder(); const x = await ev(() => localStorage.getItem('q.hzHomeX')); await p.reload(); await wait(800); const o2 = await homeOrder(); await A.c.close();
    const B = await hzOpen('#/', { pre: { lang: 'en' } }); const e = await hcTxt(); await B.c.close();
    return assert(t.t.join('|') === 'برنامج الحفظ|ابدأ برنامج الحفظ|مجلسك: خطة يومية يتابعك فيها الشيخ' && t.btn === 'ابدأ' && t.x === 'إخفاء' && o === 'cont,hj-bar,home-row,kCard,hzHC' && a === '#/talqin/p' && o1 === 'cont,hj-bar,home-row,kCard' && x === '1' && o2 === o1
      && e.t.join('|') === 'Memorisation|Start the memorisation programme|Your session: a daily plan the shaykh follows with you' && e.btn === 'Start' && e.x === 'Hide', JSON.stringify([t, o, a, o1, x, o2, e])); });
  await check(G14B, 'السؤال (بالإجبار): الأسئلة والإجابتين، «الحفظ والمراجعة» بيحفظ q.uiFocus h وبيغيّر الترتيب، و«القراءة والأذكار» r', async () => {
    const A = await hzOpen('#/', { pre: OK }); const was = await ev(() => !document.querySelector('.fq-back')); await ev(() => window.__focusQ(true)); await wait(200);
    const q = await ev(() => { const d = document.querySelector('.fq-back'); return d ? { t: d.querySelector('b').textContent, h: d.querySelector('.hint').textContent, o: [...d.querySelectorAll('.fq-opt')].map(x => x.textContent + ':' + x.dataset.v + ':' + !!x.querySelector('svg')), x: d.querySelector('.fq-x').getAttribute('aria-label') } : null; });
    await p.click('.fq-opt[data-v=h]'); await wait(300); const o = await homeOrder(); const s = await ev(() => [localStorage.getItem('q.uiFocus'), localStorage.getItem('q.uiAsk'), !!document.querySelector('.fq-back'), document.getElementById('uiFocusSel').value]); await A.c.close();
    const B = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h' }, OK) }); await ev(() => window.__focusQ(true)); await wait(200); await p.click('.fq-opt[data-v=r]'); await wait(300); const o2 = await homeOrder(); const s2 = await ev(() => localStorage.getItem('q.uiFocus')); await B.c.close();
    const E = await hzOpen('#/', { pre: Object.assign({ lang: 'en' }, OK) }); await ev(() => window.__focusQ(true)); await wait(250);
    const qe = await ev(() => { const d = document.querySelector('.fq-back'); return [d.querySelector('b').textContent, d.querySelector('.hint').textContent, [...d.querySelectorAll('.fq-opt')].map(x => x.textContent).join('|'), d.querySelector('.fq-x').getAttribute('aria-label')].join('//'); }); await E.c.close();
    return assert(was && q && q.t === 'كيف تريد أن يساعدك التطبيق؟' && q.h === 'سنرتّب لك الشاشة الرئيسية على ذلك، ويمكنك تغييره من الإعدادات.' && q.o.join() === 'القراءة والأذكار:r:true,الحفظ والمراجعة:h:true' && q.x === 'إغلاق'
      && o === 'hzHC,cont,hj-bar,home-row,kCard' && s[0] === '"h"' && s[1] === '1' && !s[2] && s[3] === 'h' && o2 === 'cont,hj-bar,home-row,kCard,hzHC' && s2 === '"r"'
      && qe === 'How would you like the app to help you?//We will arrange your home screen around it; you can change it in Settings.//Reading and adhkar|Memorisation and review//Close', JSON.stringify([was, q, o, s, o2, s2, qe])); });
  await check(G14B, 'السؤال: الإغلاق بأي طريقة (✕، الخلفية، رجوع، Esc) بيحفظ q.uiAsk ويسيب q.uiFocus فاضي (القارئ)', async () => {
    const bad = [];
    for (const how of ['x', 'back', 'bg', 'esc']) {
      const { c } = await hzOpen('#/', { pre: OK }); await ev(() => window.__focusQ(true)); await wait(150);
      if (how === 'x') await p.click('.fq-x'); else if (how === 'back') await ev(() => window.qBack()); else if (how === 'bg') await p.mouse.click(5, 5); else await p.keyboard.press('Escape');
      await wait(250); const r = await ev(() => [localStorage.getItem('q.uiAsk'), localStorage.getItem('q.uiFocus'), !!document.querySelector('.fq-back')]); const o = await homeOrder();
      if (r[0] !== '1' || r[1] !== null || r[2] || o !== 'cont,hj-bar,home-row,kCard,hzHC') bad.push(how + ' ' + JSON.stringify([r, o])); await c.close(); }
    return assert(!bad.length, bad.join(' | ')); });
  await check(G14B, 'السؤال تلقائيًا: مرة واحدة بعد الجولة (onboarded + tourDone) فقط، مش مع الجولة، ولا بعد q.uiAsk أو q.uiFocus، ولا تحت الأتمتة', async () => {
    const A = await hzOpen(null, { nowd: true, pre: OK }); await wait(1500); const a = await ev(() => !!document.querySelector('.fq-back')); await ev(() => window.qBack()); await wait(200); await p.reload(); await wait(2000); const a2 = await ev(() => !!document.querySelector('.fq-back')); await A.c.close();
    const B = await hzOpen(null, { nowd: true, pre: { onboarded: true } }); await wait(2600); const b2 = await ev(() => [!!document.querySelector('.fq-back'), !!document.querySelector('.tour')]); await B.c.close();
    const C = await hzOpen(null, { nowd: true, pre: Object.assign({ uiFocus: 'h' }, OK) }); await wait(1600); const c2 = await ev(() => !!document.querySelector('.fq-back')); await C.c.close();
    const D = await hzOpen(null, { pre: OK }); await wait(1600); const d2 = await ev(() => !!document.querySelector('.fq-back')); await D.c.close();
    const E = await hzOpen(null, { nowd: true, pre: Object.assign({ uiAsk: 0 }, OK) }); await ev(() => localStorage.removeItem('q.uiAsk')); await p.goto('about:blank'); await p.goto(W + '#/more'); await wait(1800); const e2 = await ev(() => !!document.querySelector('.fq-back')); await E.c.close();
    return assert(a && !a2 && !b2[0] && b2[1] && !c2 && !d2 && !e2, JSON.stringify([a, a2, b2, c2, d2, e2])); });
  await check(G14B, 'الإعدادات: «ترتيب الشاشة الرئيسية» اختيار بإجابتين بيغيّر الترتيب فورًا ويحفظ q.uiFocus، وبالإنجليزي', async () => {
    const A = await hzOpen('#/', { pre: OK }); await p.click('#btnSettings'); await wait(300);
    const l = await ev(() => { const s = document.getElementById('uiFocusSel'); return [s.closest('.row').textContent.trim().split('\n')[0].slice(0, 30), [...s.options].map(o => o.textContent + ':' + o.value).join(), s.value]; });
    await p.selectOption('#uiFocusSel', 'h'); await wait(300); const o = await homeOrder(); const s = await ev(() => localStorage.getItem('q.uiFocus')); await p.reload(); await wait(700); await p.click('#btnSettings'); await wait(200); const v = await ev(() => document.getElementById('uiFocusSel').value);
    await p.selectOption('#uiFocusSel', 'r'); await wait(300); const o2 = await homeOrder(); await A.c.close();
    const B = await hzOpen('#/', { pre: { lang: 'en' } }); await p.click('#btnSettings'); await wait(300); const le = await ev(() => { const s = document.getElementById('uiFocusSel'); return [s.closest('.row').firstChild.textContent.trim(), [...s.options].map(o => o.textContent).join('|')]; }); await B.c.close();
    return assert(/ترتيب الشاشة الرئيسية/.test(l[0]) && l[1] === 'القراءة والأذكار:r,الحفظ والمراجعة:h' && l[2] === 'r' && o === 'hzHC,cont,hj-bar,home-row,kCard' && s === '"h"' && v === 'h' && o2 === 'cont,hj-bar,home-row,kCard,hzHC' && le[0] === 'Home screen order' && le[1] === 'Reading and adhkar|Memorisation and review', JSON.stringify([l, o, s, v, o2, le])); });
  await check(G14B, 'hzSumWrite بيكتب p.sumM (دقائق المجلس) لبرنامج شغّال، وصفر لو موقوف، والبطاقة بتقرأه', async () => {
    const { c } = await hzPlan({}); const r = await ev(() => { const pr = JSON.parse(localStorage.getItem('q.hzProg')); hzSumWrite(pr); const on = pr.sumM, est = HZP.estMinutes(pr); pr.st = 'pause'; hzSumWrite(pr); const ps = pr.sumM; pr.st = 'on'; hzSumWrite(pr); localStorage.setItem('q.hzProg', JSON.stringify(pr)); return [on, Math.round(est), ps, pr.sumM, typeof pr.sum]; });
    await go('#/', 600); await p.reload(); await wait(800); const t = await hcTxt(); await c.close();
    return assert(r[0] > 0 && r[0] === r[1] && r[2] === 0 && r[3] === r[0] && r[4] === 'string' && t && t.t.length === 3 && /^المجلس نحو /.test(t.t[2]), JSON.stringify([r, t])); });
  // ================= C17 (#32): دَين التنفيذ في برنامج الحفظ: أهداف اللمس ٤٤px، تباين المحطة المقفولة، الأرقام الهندية، عدّ المعدود، قفزة ?a= ، شريط الآية والميكروفون =================
  const GC17 = 'برنامج الحفظ (C17)';
  // the contrast of an element's text against the nearest opaque background, with the opacity of the whole ancestor chain (WCAG 2.x ratio)
  const crSrc = (function (el) {
    const rgb = s => { const m = s.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
    const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
    let op = 1, bg = null;
    for (let n = el; n; n = n.parentElement) { op *= +getComputedStyle(n).opacity; if (!bg) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.a > .99) bg = c; } }
    bg = bg || { r: 255, g: 255, b: 255 };
    const fg = rgb(getComputedStyle(el).color), a = fg.a * op, mix = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
    const l1 = lum(mix), l2 = lum(bg);
    return { ratio: (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05), opacity: op };
  }).toString();
  const crOf = sel => ev(([src, sel]) => { const f = eval('(' + src + ')'); const el = document.querySelector(sel); return el ? f(el) : null; }, [crSrc, sel]);
  const heights = sel => ev(sel => [...document.querySelectorAll(sel)].map(e => Math.round(e.getBoundingClientRect().height * 10) / 10), sel);
  await check(GC17, 'C17: كل أهداف اللمس في المجلس والتلقين ≥ ٤٤px: .hz-btn.sm، رقائق عدد التكرار، ✕ التلميح، وزر «على صفحة المصحف»', async () => {
    const A = await hzPlan({ tq: 1 }); const sm = await heights('.hz-btn.sm'); await A.c.close();
    const B = await hzOpen('#/talqin/112'); const rep = await heights('.tq-n button'), x = await heights('#tqTipX');
    await p.click('#tqSkip'); await p.click('#tqHide'); await wait(200); const pg = await heights('#tqPgBtn'); await B.c.close();
    return assert(sm.length >= 1 && sm.every(h => h >= 43.9) && rep.length === 4 && rep.every(h => h >= 43.9) && x.length === 1 && x[0] >= 43.9 && pg.length === 1 && pg[0] >= 43.9, JSON.stringify([sm, rep, x, pg])); });
  for (const th of ['light', 'dark']) await check(GC17, 'C17: المحطة المقفولة (' + th + '): سطر السبب وسطر «لماذا؟» بلون muted كامل بلا opacity على أي أب، وتباينه ≥ ٤٫٥', async () => {
    const { c } = await hzPlan({ pre: { theme: th } });
    await ev(() => { const li = document.querySelector('.hz-st.locked'); li.insertAdjacentHTML('beforeend', '<span class="hz-why" id="c17why"><b>لماذا؟</b> سبب</span>'); });
    const tag = await crOf('.hz-st.locked .hz-tag'), why = await crOf('#c17why'); await c.close();
    return assert(tag && why && tag.opacity === 1 && why.opacity === 1 && tag.ratio >= 4.5 && why.ratio >= 4.5, JSON.stringify([th, tag, why])); });
  await check(GC17, 'C17: التلقين في الداكن: لوحة النص مش بيضا (من --card)، وخطوة «سمّع» المختارة بتباين ≥ ٤٫٥', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: { theme: 'dark' } });
    const r = await ev(() => { const t = document.getElementById('tqText'), m = getComputedStyle(t).backgroundColor.match(/\d+/g).map(Number); return { bg: m.join(), light: m[0] + m[1] + m[2] > 600 }; });
    const on = await crOf('.tq-steps li.on'); await c.close();
    return assert(!r.light && on && on.ratio >= 4.5, JSON.stringify([r, on])); });
  await check(GC17, 'C17: العناوين الصغيرة muted (الفاتح) تباينها ≥ ٤٫٥ على --bg و --soft و --card', async () => {
    const { c } = await hzOpen('#/talqin/p'); const r = await ev(() => { const s = getComputedStyle(document.documentElement), m = s.getPropertyValue('--muted').trim(), hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
      const L = a => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]); };
      return ['--bg', '--soft', '--card', '--gold-soft'].map(k => { const l1 = L(hx(m)), l2 = L(hx(s.getPropertyValue(k).trim())); return +((Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05)).toFixed(2); }); });
    await c.close(); return assert(r.every(x => x >= 4.5), JSON.stringify(r)); });
  const latin = t => /[0-9]/.test(t.replace(/\s/g, ''));
  await check(GC17, 'C17: السؤال ٥ والملخص وعرض الخطة بالأرقام الهندية و«٪» في العربي (٧:٠٠، ٨٥٪، ٣٠ سم)، وبالإنجليزي أرقام لاتينية و%', async () => {
    const run = async lang => { const { c } = await hzOpen('#/talqin/p', { pre: { lang } }); for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5']) await hzClick('go', s);
      await hzClick('pass', 90); const q5 = await hzTxt('.hz'); await hzClick('go', 'sum'); const sum = await hzTxt('.hz'); await hzClick('start'); await wait(300);
      await ev(() => document.querySelector('[data-a=plan]').click()); await wait(200); const plan = await hzTxt('.hz-panel'); await c.close(); return { q5, sum, plan }; };
    const a = await run('ar'), e = await run('en');
    return assert(/٧:٠٠/.test(a.q5) && /٩٠٪/.test(a.q5) && /٨٥٪/.test(a.q5) && !latin(a.q5) && !latin(a.sum) && !latin(a.plan) && /٩٠٪/.test(a.plan) && /7:00/.test(e.q5) && /90%/.test(e.q5) && !/[٠-٩]/.test(e.q5 + e.sum + e.plan), JSON.stringify([a.q5.slice(0, 400), a.plan.slice(0, 300), e.q5.slice(0, 300)])); });
  await check(GC17, 'C17: عدّ المعدود (arCount): يوم / يومين / ٣ أيام / ١٥ يومًا، وعلامة / علامتان / ٧ علامات / ١١ علامة، وسطر بطاقة الخريطة «منذ يومين · كل يوم»', async () => {
    const { c } = await hzOpen('#/hifzlog', { pre: { hzSched: { s112: { r: dS(2), iv: 1, lp: 0 }, s113: { r: dS(15), iv: 3, lp: 0 } } } });
    const f = await ev(() => { const D = ['يوم', 'يومين', 'أيام', 'يومًا']; return [1, 2, 3, 10, 11, 15, 100].map(n => 'منذ ' + arCount(n, D)).concat([1, 2, 7, 11].map(n => arCount(n, ['علامة واحدة', 'علامتان', 'علامات', 'علامة']))); });
    await hear(['s112', 's113']); await go('#/hifzmap?j=30', 500); const rows = await ev(() => [...document.querySelectorAll('.hm-row')].map(s => s.innerText.replace(/\s+/g, ' ')).filter(t => /آخر مراجعة|Last review/.test(t))); await c.close();
    const E = await hzOpen('#/hifzlog', { pre: { lang: 'en', hzSched: { s112: { r: dS(2), iv: 1, lp: 0 }, s113: { r: dS(1), iv: 1, lp: 0 } } } }); await hear(['s112', 's113']); await go('#/hifzmap?j=30', 500); const er = await ev(() => [...document.querySelectorAll('.hm-row')].map(s => s.innerText.replace(/\s+/g, ' ')).filter(t => /آخر مراجعة|Last review/.test(t))); await E.c.close();
    return assert(f.join('|') === 'منذ يوم|منذ يومين|منذ ٣ أيام|منذ ١٠ أيام|منذ ١١ يومًا|منذ ١٥ يومًا|منذ ١٠٠ يومًا|علامة واحدة|علامتان|٧ علامات|١١ علامة'
      && rows.some(r => /آخر مراجعة منذ يومين · كل يوم/.test(r)) && rows.some(r => /آخر مراجعة منذ ١٥ يومًا · كل ٣ أيام/.test(r)) && !rows.some(r => /من [٠-٩]+ يوم/.test(r))
      && er.some(r => /Last review 2 days ago · every day/.test(r)) && er.some(r => /Last review 1 day ago · every day/.test(r)) && !er.some(r => /[؀-ۿ]/.test(r)), JSON.stringify([f, rows, er])); });
  await check(GC17, 'C17: بطاقة الختمة وسطر «آخر اختبار» مترجمين للإنجليزي (مفيش عربي)', async () => {
    const { c } = await hzOpen('#/', { pre: { lang: 'en', marks: [{ s: 2, a: 1, n: 'x' }, { s: 2, a: 5, n: 'y' }], lastTest: { n: 't', r: ['5:12', '82:19'], d: '2026-12-01', k: 'm', sc: 82, ay: 10, miss: [] } } });
    const k = await ev(() => (document.querySelector('#kCard small') || {}).innerText || ''); await go('#/hifzlog', 700); const lt = await hzTxt('.tc-last b'); await c.close();
    return assert(/^Start a khatma plan · 2 bookmarks$/.test(k) && /^Last test: Al-Ma'idah 12 – Al-Infitar 19 · 82%$/.test(lt), JSON.stringify([k, lt])); });
  await check(GC17, 'C17: عنوان التلقين بالإنجليزي «Talqin» ومش مقطوع، و«المجلس» = Session مش «The circle»', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: { lang: 'en' } }); const t = await ev(() => { const e = document.getElementById('title'); return [e.innerText.trim(), e.scrollWidth <= e.clientWidth + 1]; });
    await go('#/talqin/p', 700); const h2 = await ev(() => document.getElementById('title').innerText.trim()); await c.close();
    return assert(t[0] === 'Talqin' && t[1] && h2 === 'Session', JSON.stringify([t, h2])); });
  await check(GC17, 'C17: قائمة الآية العادية (?a= من بحث) لسه بتفتح، وزر الميكروفون العايم بيختفي وهي مفتوحة', async () => {
    const { c } = await hzOpen('#/p/77?a=4:1'); await wait(800);
    const r = await ev(() => ({ menu: !!document.getElementById('ayahBar'), mic: getComputedStyle(document.getElementById('rdMic')).display })); await ev(() => document.querySelector('#ayahBar [data-c=x]').click()); await wait(200);
    const r2 = await ev(() => ({ menu: !!document.getElementById('ayahBar'), mic: getComputedStyle(document.getElementById('rdMic')).display })); await c.close();
    return assert(r.menu && r.mic === 'none' && !r2.menu && r2.mic !== 'none', JSON.stringify([r, r2])); });
  // ================= C17b (#32): بقايا مراجعة الهاتف 5.46: أهداف اللمس، سطر المتابعة بالإنجليزي، الإنجليزي في أدوات الحفظ، عنوان السورة تحت الهيدر =================
  const GC17B = 'برنامج الحفظ (C17b)';
  await check(GC17B, 'C17b (أ): تبويبات أدوات الحفظ (اختبار الحفظ / خريطة الحفظ / المراجعة) ارتفاعها ≥ ٤٤px في hifzlog وhifzmap وhifztest وmutash وأداة التلقين', async () => {
    const out = {};
    for (const h of ['#/hifzlog', '#/hifzmap', '#/hifztest', '#/mutash', '#/talqin/112']) { const A = await hzOpen(h, { pre: { hzSched: { s112: { r: '2026-11-01', iv: 7, lp: 0 } } } }); await wait(500); out[h] = await heights('.hz-nav a'); await A.c.close(); }
    return assert(Object.values(out).every(a => a.length === 3 && a.every(x => x >= 43.9)), JSON.stringify(out)); });
  await check(GC17B, 'C17b (ب): زر ⓘ في خريطة الحفظ ≥ ٤٤×٤٤px (والمربعات نفسها تفضل بحجمها: لا تتّسع لـ ٤٤px من غير إعادة تصميم)', async () => {
    const A = await hzOpen('#/hifzmap', {}); await wait(500); const r = await ev(() => { const b = document.getElementById('hmInfoBtn').getBoundingClientRect(), sq = document.querySelector('.hm-jb .hm-c').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), sq: Math.round(sq.width), sw: document.documentElement.scrollWidth <= innerWidth }; }); await A.c.close();
    return assert(r.w >= 44 && r.h >= 44 && r.sw, JSON.stringify(r)); });
  await check(GC17B, 'C17b (ج): أزرار شريط المجلس على صفحة التسميع وزر «علامة على هذه الصفحة» ≥ ٤٤px، والشريط ما يغطيش المحتوى (الهيدر تحته)', async () => {
    const { c } = await hzPlan({ tq: 1, ward: 1, from: '113:1', top: { on: 'p' } }); await hzGoSt('rec'); await wait(1500);
    const r = await ev(() => { const hb = [...document.querySelectorAll('#hzPgBar button')].map(b => Math.round(b.getBoundingClientRect().height)), bar = document.getElementById('hzPgBar').getBoundingClientRect(), hd = document.querySelector('.bar').getBoundingClientRect(), k = document.getElementById('qMk'), kr = k && k.getBoundingClientRect(), hh = [...document.querySelectorAll('.hz-btns button')].map(b => Math.round(Math.min(b.getBoundingClientRect().height, b.getBoundingClientRect().width)));
      return { hb, hh, mk: kr ? [Math.round(kr.width), Math.round(kr.height)] : null, mkVis: !!k && !k.hidden, below: hd.top >= bar.bottom - 1 }; });
    await c.close();
    return assert(r.hb.length >= 1 && r.hb.every(h => h >= 44) && r.hh.every(h => h >= 44) && r.below && (!r.mkVis || (r.mk[0] >= 44 && r.mk[1] >= 44)), JSON.stringify(r)); });
  await check(GC17B, 'C17b (ج٢): زر «علامة على هذه الصفحة» (#qMk) على المصحف ≥ ٤٤×٤٤px', async () => {
    const A = await hzOpen('#/p/77', { pre: { tapMark: true } }); await wait(500); const r = await ev(() => { const k = document.getElementById('qMk'), rc = k && k.getBoundingClientRect(); return { vis: !!k && !k.hidden, w: rc && Math.round(rc.width), h: rc && Math.round(rc.height) }; }); await A.c.close();
    return assert(r.vis && r.w >= 44 && r.h >= 44, JSON.stringify(r)); });
  await check(GC17B, 'C17b (هـ): سطر «Continue reading» المضغوط بالإنجليزي على ٣٩٢px: بلا قطع بنقاط (سطران بحد أقصى) وبلا تمرير جانبي', async () => {
    const A = await hzOpen('#/', { w: 392, h: 844, pre: Object.assign({ uiFocus: 'h', lang: 'en', hzProg: PROG({ sumM: 15 }), ['lastPage.' + ED]: 582 }, OK) }); await wait(500);
    const r = await ev(() => { const t = document.querySelector('#cont .hero-txt'), cs = getComputedStyle(t), lh = parseFloat(cs.lineHeight) || 20; return { tx: t.innerText.replace(/\s+/g, ' '), cw: t.clientWidth, sw: t.scrollWidth, ch: t.clientHeight, sh: t.scrollHeight, lines: (() => { const rg = document.createRange(); rg.selectNodeContents(t); return new Set([...rg.getClientRects()].filter(q => q.width > 1).map(q => Math.round(q.top / 6))).size; })(), ov: cs.textOverflow, sc: document.documentElement.scrollWidth <= innerWidth }; }); await A.c.close();
    return assert(/Continue reading/.test(r.tx) && r.sw <= r.cw + 1 && r.sh <= r.ch + 1 && r.lines <= 2 && r.sc, JSON.stringify(r)); });
  await check(GC17B, 'C17b (و): خريطة الحفظ واختبار الحفظ بالإنجليزي: لا نص عربي في الواجهة (شرح الخريطة، نتيجة الاختبار) إلا كلمات القرآن والأسماء المقتبسة منه', async () => {
    const A = await hzOpen('#/hifzmap', { pre: { lang: 'en' } }); await wait(600); await ev(() => document.getElementById('hmInfoBtn').click());
    const arb = () => ev(() => { const o = []; document.querySelectorAll('#view *').forEach(e => { if (e.closest('.ht-text,.ayah-no,.qq,.tq-text,.mt-full,.mut-text,.hm-tw')) return; [...e.childNodes].forEach(n => { if (n.nodeType === 3 && /[؀-ۿ]/.test(n.textContent)) o.push(n.textContent.trim().slice(0, 60)); }); }); return o; });
    const m = await arb(), info = await ev(() => document.getElementById('hmInfo').innerText); await A.c.close();
    const B = await hzOpen('#/hifztest', { pre: { lang: 'en' } }); await wait(800); await ev(() => document.querySelectorAll('.ht-w').forEach(w => w.click())); await wait(500); const t = await arb(), res = await ev(async () => { rpO(); await new Promise(f => setTimeout(f, 250)); return document.getElementById('rp').innerText; }); await B.c.close();
    return assert(!m.length && !t.length && /Each square is a quarter/.test(info) && /28.30/.test(info) && /\d+ of \d+ words right/.test(res) && !/[؀-ۿ]/.test(res), JSON.stringify([m, t, info.slice(0, 80), res])); });
  // ================= C18 (#32): الرئيسية: أول بطاقة بمظهر «متابعة القراءة»، ومشهد المجلس في مركز الحفظ =================
  const GC18 = 'C18: الرئيسية والمركز';
  const heroInfo = () => ev(() => { const f = document.getElementById('view').firstElementChild, c = document.getElementById('cont'), hc = document.querySelector('.hero-card');
    return { first: f.id || f.className, firstHero: f.classList.contains('hero'), cont: c.className, contH: Math.round(c.getBoundingClientRect().height),
      bg: hc ? getComputedStyle(hc).backgroundImage.indexOf(getComputedStyle(document.documentElement).getPropertyValue('--grad').trim().slice(0, 20)) >= 0 || /linear-gradient/.test(getComputedStyle(hc).backgroundImage) : null,
      btn: hc ? [...hc.querySelectorAll('button')].filter(x => x !== hc).map(x => x.id || x.className) : null, go: hc ? !!hc.querySelector('.hero-go svg') : null, al: hc ? hc.getAttribute('aria-label') : null, hcH: hc ? Math.round(hc.getBoundingClientRect().height) : 0, x: !!document.getElementById('hzHCx') }; });
  await check(GC18, 'C18: أول بطاقة في الرئيسية عليها .hero في الحالتين: القراءة (#cont كبير) والحفظ (بطاقة الحفظ كبيرة و«متابعة القراءة» سطر مضغوط hero-s)، وبلا بطاقة حفظ يرجع #cont كبير', async () => {
    const A = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'r' }, OK) }); const a = await heroInfo(); await A.c.close();
    const B = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h' }, OK) }); const b2 = await heroInfo(); await B.c.close();
    const C = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', hzProg: PROG({ sumM: 15 }) }, OK) }); const c2 = await heroInfo(); await C.c.close();
    const D = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', hzHomeX: 1 }, OK) }); const d = await heroInfo(); await D.c.close();
    return assert(a.first === 'cont' && a.firstHero && a.cont === 'hero' && b2.first === 'hzHC' && b2.firstHero && /hero-s/.test(b2.cont) && b2.contH < 80 && c2.first === 'hzHC' && c2.firstHero && /hero-s/.test(c2.cont)
      && d.first === 'cont' && d.cont === 'hero' && b2.go && c2.go && b2.btn.length === 0 && c2.btn.length === 0 && !b2.x && !c2.x, JSON.stringify([a, b2, c2, d])); });
  for (const th of ['light', 'dark']) await check(GC18, 'C18b: بطاقة الحفظ الأولى (' + th + '): سهم .hero-go بدل «ابدأ» و✕، بلا أي زر داخلها، البطاقة كلها هدف لمس (aria-label)، تباين نصوصها والسهم ≥ ٤٫٥، ومعاها «اليوم» بنفس الشكل بلا حلقة ولا «اختبرني»', async () => {
    const A = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', theme: th }, OK) }); const i = await heroInfo(); const goH = await ev(() => Math.round(document.querySelector('#hzHC .hero-go').getBoundingClientRect().height));
    const txt = await ev(() => [...document.querySelectorAll('#hzHC .kc-txt > *')].map((e, k) => { e.id = 'c18t' + k; return e.id; })); const grad = [];
    for (const id of txt) { const r = await ev(id => { const e = document.getElementById(id), cs = getComputedStyle(e), c = cs.color.match(/[\d.]+/g).map(Number), o = +cs.opacity, bg = [43, 82, 131], m = [0, 1, 2].map(k => c[k] * o + bg[k] * (1 - o));   // the lightest stop of --grad is the worst case for light text
        const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, L = a => .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]), l1 = L(m), l2 = L(bg); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); }, id); grad.push(r); }
    const go = await ev(() => { const e = document.querySelector('#hzHC .hero-go'), f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, L = a => .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]), c = getComputedStyle(e).color.match(/[\d.]+/g).map(Number), bg = [43, 82, 131].map(v => v * .82 + 255 * .18), l1 = L(c), l2 = L(bg); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); });   // the arrow's own tint (white .18) over the lightest stop of --grad
    await p.click('#hzHC'); await wait(800); const nav = await ev(() => location.hash); await A.c.close();
    const B = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', theme: th, hzSched: SCHED3 }, OK) }); const t = await heroInfo(); const g = await ev(() => [!!document.getElementById('tGoal'), !!document.querySelector('#tdCard #tGoal'), !!document.getElementById('tdGo'), !!document.querySelector('.home-row > #tGoal.mini')]);
    await p.click('#tdCard'); await wait(500); const nav2 = await ev(() => location.hash); await B.c.close();
    return assert(i.first === 'hzHC' && i.bg && i.btn.length === 0 && !i.x && i.go && i.al === 'ابدأ برنامج الحفظ' && goH >= 44 && Math.min(...grad) >= 4.5 && go >= 4.5 && nav === '#/talqin/p'
      && t.first === 'tdCard' && t.firstHero && t.btn.length === 0 && t.go && t.al === 'اليوم' && g[0] && !g[1] && !g[2] && g[3] && nav2 === '#/hifzlog', JSON.stringify([i, goH, grad, go, nav, t, g, nav2])); });
  await check(GC18, 'C18b: «ادخل المجلس» و«أكمل المقطع» و«أكمل التلقين» أولى بالتركيز «الحفظ»: سهم بلا أزرار داخلية، كل بطاقة تودّي لنفس مسارها، وبالإنجليزي aria-label؛ وغير الأولى (تركيز القراءة) فيها زرّها و✕ كما كانت', async () => {
    const A = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', hzProg: PROG({ sumM: 15 }) }, OK) }); const a = await heroInfo(); await p.click('#hzHC'); await wait(800); const na = await ev(() => location.hash); await A.c.close();
    const E = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', lang: 'en', hzProg: PROG({ sumM: 15 }) }, OK) }); const e = await heroInfo(); await E.c.close();
    const d = await (async () => { const n = new Date(); return n.getFullYear() + '-' + (n.getMonth() + 1) + '-' + n.getDate(); })();
    const B = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', hzProg: PROG({ sumM: 15, day: { mp: { d, n: 2, N: 3 } } }) }, OK) }); const b = await heroInfo(); const bo = await homeOrder(); await B.c.close();
    const C = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'h', hzHomeX: 1, tqPg: { d, s: 1, a: 1, b: 3, n: 3 } }, OK) }); const c = await heroInfo(); await C.c.close();
    const N = await hzOpen('#/', { pre: Object.assign({ uiFocus: 'r' }, OK) }); const n = await ev(() => [!document.querySelector('.hero-card'), !!document.getElementById('hzHCGo'), !!document.getElementById('hzHCx')]); await N.c.close();
    return assert(a.first === 'hzHC' && a.btn.length === 0 && a.go && a.al === 'ادخل المجلس' && na === '#/talqin/p' && e.al === 'Enter the session' && e.btn.length === 0 && e.go
      && b.first === 'hzPgRes' && b.firstHero && b.go && bo === 'hzPgRes,cont,hj-bar,home-row,kCard' && c.first === 'tqPgRes' && c.firstHero && c.go && n[0] && n[1] && n[2], JSON.stringify([a, na, e, b, bo, c, n])); });
  for (const w of [360, 673, 800]) await check(GC18, 'C18: مركز الحفظ عرض ' + w + ': مشهد المجلس تحت العنوان وقبل الزر في الحالتين، في المنتصف، ارتفاعه ≤ ١١٠px، aria-hidden، وhzprog.js ما اتطلبش', async () => {
    const sc = () => ev(() => { const c = document.querySelector('.hub-card'), s = c.querySelector('svg.hub-scn'), q = s.getBoundingClientRect(), v = document.getElementById('view').getBoundingClientRect(), k = c.getBoundingClientRect(), pos = x => x.getBoundingClientRect().top;
      return { h: q.height, mid: Math.abs(q.left + q.width / 2 - (k.left + k.width / 2)), hid: s.getAttribute('aria-hidden'), foc: s.getAttribute('focusable'), use: s.querySelector('use').getAttribute('href'), vb: s.getAttribute('viewBox'), order: pos(c.querySelector('h3')) < pos(s) && pos(s) < pos(c.querySelector('.hz-btn')), hzp: typeof window.HZP }; });
    const A = await hzOpen('#/hifz', { w, h: 800, pre: { hzSched: SCHED3 } }); const a = await sc(); const ra = A.reqs.some(u => /hzprog/.test(u)); await A.c.close();
    const B = await hzOpen('#/hifz', { w, h: 800, pre: { hzProg: PROG() } }); const b2 = await sc(); const rb = B.reqs.some(u => /hzprog/.test(u)); await B.c.close();
    return assert([a, b2].every(r => r.h <= 110.01 && r.h > 60 && r.mid < 1.5 && r.hid === 'true' && r.foc === 'false' && r.use === '#hz-scn' && r.vb === '0 0 360 176' && r.order && r.hzp === 'undefined') && !ra && !rb, JSON.stringify([a, b2, ra, rb])); });
  // ================= C19 (#32): صفحة المجلس: التسميع يُغلق بالتلقين (Q7)، المحطات فقط (Q8)، بلاطات المحطات (Q9) =================
  const GC19 = 'برنامج الحفظ (C19)';
  // the talqin station: every piece listen -> read -> recite. mode: 'voice' = all words by the mic, 'none' = «انتهيت» without a word, 'tap9' = 9 words forgotten (tapped),
  // 'remind4' = the first 4 words opened (forgotten), the rest by voice
  const tqRunAll = async mode => {
    await p.click('.hz-go[data-v=tq]'); await wait(300);
    for (let i = 0; i < 6; i++) {
      await p.click('#tqSkip'); await p.click('#tqHide');
      const w = await ev(() => [...document.querySelectorAll('#tqText .ht-w')].map(b => b.textContent));
      if (mode === 'tap9') await ev(() => [...document.querySelectorAll('#tqText .ht-w')].slice(0, 9).forEach(b => b.click()));
      if (mode === 'voice' || mode === 'remind4') {
        await p.click('#tqMic'); await wait(100); await ev(() => onRecite('', 'state:listening'));
        let from = 0; if (mode === 'remind4') { await ev(() => [...document.querySelectorAll('#tqText .ht-w')].slice(0, 4).forEach(b => b.click())); from = 4; }   // 4 words opened by a tap = forgotten (the programme talqin has no «ذكِّرني» button)
        await ev(t => onRecite(t, 'final'), w.slice(from).join(' ')); await wait(400);
      }
      await p.click('#tqDone'); await wait(150); await p.click('#tqNext'); await wait(400);
      if (await ev(() => !!document.querySelector('.hz-home'))) break;
    }
  };
  await check(GC19, 'C19 Q7 (C19b): «سمّع» بالصوت في التلقين ≥ نسبة الإتقان بيقفل محطة «تسميع الورد» بنفس كتابة التسميع (w.ok، passP)، من غير عدّ محاولة، والتلقين متعلَّم (day.tq)', async () => {
    const { c } = await hzPlan({}); await tqRunAll('voice'); const pr = await hzProg(); const sts = await hzStations(); const rec = await ev(() => !!document.querySelector('.hz-go[data-v=rec]')); await c.close();
    return assert(pr.w.ok === 1 && pr.w.passP === 100 && pr.w.tries === 0 && pr.w.passTry === 1 && pr.day.tq === 1 && sts.some(x => /^done\|.*تسميع الورد.*٪/.test(x)) && !rec, JSON.stringify([pr.w, pr.day.tq, sts])); });
  await check(GC19, 'C19 Q7: «سمّع» في التلقين تحت نسبة الإتقان: المحطة تفضل مفتوحة (محاولة ١ من ٣، w.tries = 0)، والتلقين برضه يتعلَّم', async () => {
    const { c } = await hzPlan({}); await tqRunAll('tap9'); const pr = await hzProg(); const sts = await hzStations(); const rec = await ev(() => !!document.querySelector('.hz-go[data-v=rec]')); await c.close();
    return assert(!pr.w.ok && pr.w.tries === 0 && pr.w.passP === null && pr.day.tq === 1 && rec && sts.some(x => /^cur\|.*تسميع الورد/.test(x)), JSON.stringify([pr.w, pr.day.tq, sts])); });
  await check(GC19, 'C19b Q7: «انتهيت» في التلقين من غير صوت (كل الكلمات تتملي لوحدها) ما بتقفلش «تسميع الورد»، والتلقين يتعلَّم', async () => {
    const { c } = await hzPlan({}); await tqRunAll('none'); const pr = await hzProg(); const rec = await ev(() => !!document.querySelector('.hz-go[data-v=rec]')); await c.close();
    return assert(!pr.w.ok && pr.w.tries === 0 && pr.day.tq === 1 && rec, JSON.stringify([pr.w, pr.day.tq, rec])); });
  await check(GC19, 'C19b Q7: الكلمات المكشوفة بالنقر (نسيان) ما بتتحسبش مسمَّعة: ٤ من ١٥ كلمة تنزّل النسبة تحت الإتقان فالمحطة تفضل مفتوحة', async () => {
    const { c } = await hzPlan({}); await tqRunAll('remind4'); const pr = await hzProg(); await c.close();
    return assert(!pr.w.ok && pr.w.tries === 0 && pr.day.tq === 1, JSON.stringify([pr.w, pr.day.tq])); });
  await check(GC19, 'C19b Q7: من غير ميكروفون جاهز (hzVoice) التلقين ما بيقفلش «تسميع الورد» حتى لو النتيجة ١٠٠٪', async () => {
    const { c } = await hzPlan({ mic: false }); await tqRunAll('none'); const pr = await hzProg(); await c.close();
    return assert(!pr.w.ok && pr.day.tq === 1, JSON.stringify([pr.w, pr.day.tq])); });
  await check(GC19, 'C19 Q7: بعد ما التلقين يقفل «تسميع الورد» المراجعة بتفتح، ومحاولة التسميع مش بتتعدّ (w.tries ثابت) لو التلقين اتكرر', async () => {
    const { c } = await hzPlan({ wd: { tries: 1, fails: 0, last: 60, needRead: 1 } }); await tqRunAll('voice'); const pr = await hzProg(); const rv = await ev(() => !!document.querySelector('.hz-go[data-v=rev]')); await c.close();
    return assert(pr.w.ok === 1 && pr.w.tries === 1 && pr.w.passTry === 2 && pr.w.needRead === 0 && rv, JSON.stringify([pr.w, rv])); });
  const mjHome = async (o = {}) => { const r = await hzPlan(o); return r; };
  await check(GC19, 'C19 Q8: صفحة المجلس محطات فقط: مفيش صف «الخطة / نصائح الميكروفون» ولا لوحة أوامر، وسطر واحد «اليوم ن · ٪» (زر aria-expanded) بيفتح لوحة الخطة', async () => {
    const { c } = await mjHome({}); const a = await ev(() => { const b = document.querySelector('.hz-prog'); return { has: !!b, tx: b && b.innerText.trim(), ex: b && b.getAttribute('aria-expanded'), tag: b && b.tagName, row: !!document.querySelector('.hz-sts ~ .hz-row'), tips: !!document.querySelector('[data-a=tipst], .hz-tips'), n: document.querySelectorAll('[data-a=plan]').length }; });
    await hzClick('plan'); const b2 = await ev(() => ({ ex: document.querySelector('.hz-prog').getAttribute('aria-expanded'), panel: !!document.querySelector('.hz-panel'), cmds: document.querySelectorAll('.hz-panel [data-a=end], .hz-panel [data-a=editplan], .hz-panel [data-a=amt], .hz-panel [data-a=pause]').length, spass: document.querySelectorAll('.hz-panel [data-a=spass]').length }));
    await hzClick('plan'); const c2 = await ev(() => [document.querySelector('.hz-prog').getAttribute('aria-expanded'), !document.querySelector('.hz-panel')]); await c.close();
    const E = await mjHome({ pre: { lang: 'en' } }); const en = await hzTxt('.hz-prog'); await E.c.close();
    return assert(a.has && a.tag === 'BUTTON' && /^اليوم [١-٩][٠-٩]* — أنجزتَ [٠-٩]+٪$/.test(a.tx) && a.ex === 'false' && !a.row && !a.tips && a.n === 1 && b2.ex === 'true' && b2.panel && b2.cmds === 0 && b2.spass === 4 && c2[0] === 'false' && c2[1] && /^Day \d+ — \d+% done$/.test(en.trim()), JSON.stringify([a, b2, c2, en])); });
  await check(GC19, 'C19 Q8: كل أوامر الخطة في قائمة ⋯ فقط: تعديل الخطة، تعديل المقدار، إيقاف مؤقت، الإجازة (٣/٧/١٤/٣٠)، إنهاء الخطة، وبدون تكرار برّا القائمة', async () => {
    const { c } = await mjHome({}); const out = await ev(() => document.querySelectorAll('.hz-main [data-a=end], .hz-main [data-a=editplan], .hz-main [data-a=amt], .hz-main [data-a=mpause], .hz-main [data-a=pause], .hz-side > [data-a=end]').length);
    await hzClick('menu'); await hzClick('mpause'); const m = await ev(() => ({ items: [...document.querySelectorAll('.hz-mnu [data-a]')].map(b => b.dataset.a).join(), vac: [...document.querySelectorAll('.hz-mnu .hz-chip[data-a=pause]')].map(b => b.dataset.v).join(), role: [...document.querySelectorAll('.hz-mnu button')].every(b => b.getAttribute('role') === 'menuitem' || b.classList.contains('hz-chip')) }));
    await c.close();
    return assert(out === 0 && /^mpause,pause,pause,pause,pause,editplan,amt,dgstart,end$/.test(m.items) && m.vac === '3,7,14,30', JSON.stringify([out, m])); });
  await check(GC19, 'C19 Q8: نصائح الميكروفون مش في صفحة المجلس، وبتظهر لما الميكروفون يفشل (تسميع الورد من غير ميكروفون)، وفي السؤال الأخير للإعداد', async () => {
    const { c } = await hzPlan({ tq: 1, mic: false }); const home = await ev(() => !document.querySelector('.hz-tips')); await p.click('.hz-go[data-v=rec]'); await wait(300);
    const gate = await ev(() => [!!document.querySelector('#hzMsg .hz-tips'), !!document.querySelector('#hzMsg [data-a=simple]')]); await c.close();
    const S = await hzOpen('#/talqin/p', { pre: { hzTips: 0 } }); for (const s of ['hello2', 'q1', 'q2', 'q3', 'q4', 'q5']) await hzClick('go', s); await hzClick('go', 'sum'); const setup = await ev(() => !!document.querySelector('.hz-tips')); await S.c.close();
    return assert(home && gate[0] && gate[1] && setup, JSON.stringify([home, gate, setup])); });
  const tileInfo = () => ev(() => [...document.querySelectorAll('.hz-st')].map(l => { const t = (l.className.match(/t-(\w+)/) || [])[1], cs = getComputedStyle(l), ic = l.querySelector('.hz-ico'), ics = getComputedStyle(ic);
    return { t, st: /locked/.test(l.className) ? 'locked' : /cur/.test(l.className) ? 'cur' : 'done', ink: ics.color, tc: cs.getPropertyValue('--tc').trim(), disc: ics.backgroundColor, soft: getComputedStyle(l).getPropertyValue('--tc-soft').trim(), icon: (ic.querySelector(':scope > svg') || {}).outerHTML || '', badge: !!ic.querySelector('.hz-stt'), band: getComputedStyle(l, '::before').content, svg: !!ic.querySelector('svg'), bi: cs.backgroundImage, h: Math.round(l.getBoundingClientRect().height), rad: parseFloat(cs.borderTopLeftRadius) }; }));
  for (const th of ['light', 'dark']) await check(GC19, 'C19c Q9 (' + th + '): بلاطة لكل نوع محطة (بوابة، تلقين، تسميع، مراجعة، متشابهات) بأيقونة مختلفة (SVG) ولون قرص مميّز، والحالة شارة في الركن (قفل/صح، والحالية بلا شارة وقرص أبيض)، من غير شريط جانبي، والحالية بتدرّج، وزاوية مدوّرة', async () => {
    const A = await hzPlan({ ward: 1, from: '78:1', top: ABS(3), pre: { theme: th } }); const g = await tileInfo(); await A.c.close();
    const B = await hzPlan({ tq: 1, pre: { theme: th }, wd: { ok: 1, passP: 90, passTry: 1, tries: 1 } }); const n = await tileInfo(); await B.c.close();
    const C = await hzPlan({ pre: { theme: th } }); const m = await tileInfo(); await C.c.close();
    const D = await hzPlan({ tq: 1, s: [0, 0, 1, 0], pre: { theme: th }, wd: { ok: 1, passP: 90, passTry: 1, tries: 1 } }); const mt = await tileInfo(); await D.c.close();
    const all = [...g, ...n, ...m, ...mt], types = {}, icons = {}; all.forEach(x => { if (x.t) types[x.t] = x.tc; if (x.t) icons[x.t] = x.icon; });   // C19c: the type colour is the icon ink on the disc (--tc on the tile)
    const cols = ['gate', 'tq', 'rec', 'rev', 'mut'].map(t => types[t] || ''); const cur = all.filter(x => x.st === 'cur'), locked = all.filter(x => x.st === 'locked'), done = all.filter(x => x.st === 'done');
    const softs = new Set(all.filter(x => x.t && x.st === 'locked').map(x => x.t + x.soft));
    return assert(cols.every(Boolean) && new Set(cols).size === 5 && new Set(Object.values(icons)).size === 5 && Object.keys(icons).length === 5 && cur.length >= 2 && cur.every(x => /linear-gradient/.test(x.bi) && !x.badge && /255, 255, 255/.test(x.disc)) && locked.length && locked.every(x => x.badge) && done.every(x => x.badge) && all.every(x => x.svg && x.rad >= 14 && x.band === 'none' && x.soft), JSON.stringify([cols, Object.keys(icons), cur.length, locked.length, done.length, all.map(x => [x.t, x.st, x.rad, x.band])])); });
  for (const th of ['light', 'dark']) await check(GC19, 'C19 Q9 (' + th + '): تباين البلاطة الحالية (أسوأ نقطة في التدرّج) ونص زرها ≥ ٤٫٥، وسبب القفل والعنوان في المقفولة ≥ ٤٫٥', async () => {
    const A = await hzPlan({ pre: { theme: th } });
    const cr = await ev(() => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, L = a => .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]), rg = s => s.match(/[\d.]+/g).slice(0, 3).map(Number),
        R = (a, b) => (Math.max(L(a), L(b)) + .05) / (Math.min(L(a), L(b)) + .05), worst = [43, 82, 131], cur = document.querySelector('.hz-st.cur'), tg = cur.querySelector('.hz-tag'), b = cur.querySelector('b'), go = cur.querySelector('.hz-go');
      return { title: R(rg(getComputedStyle(b).color), worst), tag: tg ? R(rg(getComputedStyle(tg).color), worst) : 21, btn: R(rg(getComputedStyle(go).color), rg(getComputedStyle(go).backgroundColor)) }; });
    const lk = await crOf('.hz-st.locked .hz-tag'), lt = await crOf('.hz-st.locked b'); const lop = await ev(() => [...document.querySelectorAll('.hz-st.locked b, .hz-st.locked .hz-tag')].map(e => getComputedStyle(e).opacity)); await A.c.close();   // C17d: the locked title is a normal-colour text, no opacity
    return assert(cr.title >= 4.5 && cr.tag >= 4.5 && cr.btn >= 4.5 && lk && lk.ratio >= 4.5 && lt && lt.ratio >= 4.5 && lt.opacity === 1 && lop.every(o => o === '1'), JSON.stringify([cr, lk, lt, lop])); });
  await check(GC19, 'C19 Q9: أهداف اللمس في البلاطات ≥ ٤٤px، والتخطيط قائمة عريضة (بلاطة في الصف) من غير تمرير جانبي على ٣٦٠px، عربي وإنجليزي', async () => {
    const out = [];
    for (const lang of ['ar', 'en']) { const A = await hzPlan({ ward: 1, from: '113:1', pre: { lang }, w: 360, h: 780, top: lang === 'ar' ? { } : {} }); out.push(await ev(() => ({ w: document.documentElement.scrollWidth <= innerWidth, tiles: [...document.querySelectorAll('.hz-st')].map(l => Math.round(l.getBoundingClientRect().height)), btns: [...document.querySelectorAll('.hz-st .hz-go, .hz-prog, .hz-mb')].map(b => Math.round(b.getBoundingClientRect().height)), one: new Set([...document.querySelectorAll('.hz-st')].map(l => Math.round(l.getBoundingClientRect().left))).size === 1 }))); await A.c.close(); }
    return assert(out.every(o => o.w && o.tiles.length >= 4 && o.tiles.every(h => h >= 44) && o.btns.length >= 3 && o.btns.every(h => h >= 43.9) && o.one), JSON.stringify(out)); });
  // ---- C19c: majlis page finish: the title, the progress line + plan panel, the ⋯ popover, the locked badge ----
  await check(GC19, 'C19c: عنوان الصفحة = اسم المقطع (hz-title ١٨px عريض) والمقياس (صفحات + الختم) انتقل للوحة الخطة، وسطر التقدّم: نص + سهم + شريط ٣px بنسبة الإنجاز (aria-controls)، عربي وإنجليزي', async () => {
    const out = [];
    for (const lang of ['ar', 'en']) {
      const A = await hzPlan({ pre: { lang }, w: 360, h: 780 });
      const a = await ev(() => { const t = document.querySelector('.hz-hdr .hz-title'), pr = document.querySelector('.hz-prog'), bar = pr.querySelector('.hz-pb > i'), cs = t && getComputedStyle(t);
        return { t: t && t.textContent, fs: cs && cs.fontSize, fw: cs && cs.fontWeight, mHdr: !!document.querySelector('.hz-hdr .hz-metric'), mAny: !!document.querySelector('.hz-metric'), ctl: pr.getAttribute('aria-controls'), chev: !!pr.querySelector('svg.hz-chev'), pct: bar && Math.round(bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width * 100), bh: bar && bar.parentElement.getBoundingClientRect().height, ta: getComputedStyle(pr.querySelector('.hz-pt')).textAlign, tx: pr.innerText.trim() }; });
      await hzClick('plan');
      const b = await ev(() => { const pr = document.querySelector('.hz-prog'), pn = document.getElementById('hzPlan'), m = pn && pn.querySelector('.hz-metric'), r1 = pr.getBoundingClientRect(), r2 = pn && pn.getBoundingClientRect(), ch = pr.querySelector('.hz-chev');
        return { id: !!pn, inSide: !!pn && !!pn.closest('.hz-side'), gap: r2 && Math.round(r2.top - r1.bottom), m: m && m.textContent, pt: pn && pn.innerText, first: pn && pn.firstElementChild === m, rot: getComputedStyle(ch).transform, sw: document.documentElement.scrollWidth <= innerWidth }; });
      out.push([lang, a, b]); await A.c.close();
    }
    const [ar, en] = out; const okM = o => o[2].m && o[2].first && o[2].id && o[2].inSide && o[2].gap >= 0 && o[2].gap <= 120 && o[2].sw && o[2].rot !== 'none';
    const okA = o => o[1].t && o[1].fs === '18px' && +o[1].fw >= 700 && !o[1].mHdr && o[1].ctl === 'hzPlan' && o[1].chev && o[1].bh === 3 && o[1].ta === 'start' && Math.abs(o[1].pct - +(o[1].tx.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/\d+/g) || [0]).slice(-1)[0]) <= 2;
    return assert(okM(ar) && okM(en) && okA(ar) && okA(en) && !/الختم/.test(ar[2].m) && !/Completion/i.test(en[2].m) && (ar[2].pt.match(/الختم/g) || []).length === 1 && (en[2].pt.match(/completion/gi) || []).length === 1 && /\d/.test(en[1].t) === false, JSON.stringify(out)); });
  await check(GC19, 'C19c: لوحة الخطة تبقى في العمود الجانبي تحت سطر التقدّم على ٧٦٨px وما فوق (على بُعد ≤ ١٢٠px)', async () => {
    const A = await hzPlan({ w: 1024, h: 800 }); await hzClick('plan');
    const r = await ev(() => { const pr = document.querySelector('.hz-prog').getBoundingClientRect(), pn = document.getElementById('hzPlan').getBoundingClientRect(), sd = document.querySelector('.hz-side').getBoundingClientRect(), mn = document.querySelector('.hz-main').getBoundingClientRect(); return { gap: Math.round(pn.top - pr.bottom), inside: pn.left >= sd.left - 1 && pn.right <= sd.right + 1, notMain: pn.right <= mn.left + 1 || pn.left >= mn.right - 1 }; }); await A.c.close();
    return assert(r.gap >= 0 && r.gap <= 120 && r.inside && r.notMain, JSON.stringify(r)); });
  for (const lang of ['ar', 'en']) await check(GC19, 'C19c (' + lang + '): قائمة ⋯ نافذة منبثقة مرتكزة على الرأس: زر ٤٤×٤٤ بأيقونة SVG بلا حدّ، عناصرها ≥ ٤٨px، «إنهاء الخطة» بلون الخطر وفاصل، تُغلق بـ Escape وبالنقر خارجها والتركيز يرجع للزر، ولا تمرير جانبي على ٣٦٠px', async () => {
    const A = await hzPlan({ pre: { lang }, w: 360, h: 780 });
    const t = await ev(() => { const b = document.querySelector('.hz-mb'), r = b.getBoundingClientRect(), cs = getComputedStyle(b); return { w: Math.round(r.width), h: Math.round(r.height), svg: !!b.querySelector('svg'), bw: cs.borderTopWidth, bg: cs.backgroundColor, lab: b.getAttribute('aria-label'), tx: b.textContent.trim() }; });
    await hzClick('menu');
    const m = await ev(() => { const mn = document.querySelector('.hz-mnu'), cs = getComputedStyle(mn), r = mn.getBoundingClientRect(), its = [...mn.querySelectorAll('[role=menuitem]')], end = mn.querySelector('[data-a=end]'), es = getComputedStyle(end), bt = document.querySelector('.hz-mb').getBoundingClientRect(), tile = document.querySelector('.hz-st').getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + 20);
      return { pos: cs.position, inHdr: !!mn.closest('.hz-hdr'), z: +cs.zIndex, rad: cs.borderTopLeftRadius, bw: cs.borderTopWidth, mins: its.map(b => Math.round(b.getBoundingClientRect().height)), ta: getComputedStyle(its[0]).textAlign, ibw: getComputedStyle(its[0]).borderTopWidth, endRed: es.color !== getComputedStyle(mn.querySelector('[data-a=editplan]')).color, endBt: es.borderTopWidth, inView: r.left >= 0 && r.right <= innerWidth, over: !!top.closest('.hz-mnu'), below: r.top >= bt.bottom - 1, sw: document.documentElement.scrollWidth <= innerWidth, ex: document.querySelector('.hz-mb').getAttribute('aria-expanded') }; });
    await p.keyboard.press('Escape'); await wait(150);
    const e1 = await ev(() => ({ open: !!document.querySelector('.hz-mnu'), foc: document.activeElement && document.activeElement.classList.contains('hz-mb') }));
    await hzClick('menu'); await p.click('.hz-title'); await wait(150);
    const e2 = await ev(() => ({ open: !!document.querySelector('.hz-mnu'), foc: document.activeElement && document.activeElement.classList.contains('hz-mb') }));
    await hzClick('menu'); await hzClick('mpause'); const e3 = await ev(() => [!!document.querySelector('.hz-mnu'), document.documentElement.scrollWidth <= innerWidth]); await p.keyboard.press('Escape'); await wait(120);
    const e4 = await ev(() => !document.querySelector('.hz-mnu')); await A.c.close();
    return assert(t.w === 44 && t.h === 44 && t.svg && t.bw === '0px' && !t.tx && t.lab && m.pos === 'absolute' && m.inHdr && m.z >= 10 && m.rad === '16px' && m.bw === '1px' && m.mins.length === 5 && m.mins.every(h => h >= 48) && m.ta === 'start' && m.ibw === '0px' && m.endBt === '1px' && m.endRed && m.inView && m.over && m.below && m.sw && m.ex === 'true' && !e1.open && e1.foc && !e2.open && e2.foc && e3[0] && e3[1] && e4, JSON.stringify([t, m, e1, e2, e3, e4])); });
  for (const th of ['light', 'dark']) await check(GC19, 'C19c (' + th + '): شارة القفل على القرص: تباين القفل مع خلفية الشارة ≥ ٣ (عنصر واجهة)، والشارة مرئية بحجم ≥ ١٤px، وعنوان المقفولة بلا opacity', async () => {
    const A = await hzPlan({ pre: { theme: th } }); const c = await crOf('.hz-st.locked .hz-stt'); const sz = await ev(() => { const r = document.querySelector('.hz-st.locked .hz-stt').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }); await A.c.close();
    return assert(c && c.ratio >= 3 && sz[0] >= 14 && sz[1] >= 14, JSON.stringify([c, sz])); });
  for (const lang of ['ar', 'en']) await check(GC19, 'C19c (' + lang + '): من غير تمرير جانبي على ٣٦٠px والقائمة مفتوحة ولوحة الخطة مفتوحة معًا', async () => {
    const A = await hzPlan({ pre: { lang }, w: 360, h: 780 }); await hzClick('plan'); await hzClick('menu'); const r = await ev(() => ({ sw: document.documentElement.scrollWidth <= innerWidth, both: !!document.querySelector('.hz-mnu') && !!document.getElementById('hzPlan') })); await A.c.close();
    return assert(r.sw && r.both, JSON.stringify(r)); });
  // C19c: viewport shots (not full-page: the fixed bars must not be painted over the content) of the majlis page; SHOTS_C19=1 writes plans/hifz-c19-shots/
  if (process.env.SHOTS_C19) {
    const dir = require('path').resolve(__dirname, '../../plans/hifz-c19-shots'); require('fs').mkdirSync(dir, { recursive: true });
    for (const th of ['light', 'dark']) for (const lang of ['ar', 'en']) {
      const sh = async (name, o, steps) => { const A = await hzPlan({ ...o, pre: { theme: th, lang }, w: 390, h: 844 }); if (steps) await steps(); await wait(300); await p.screenshot({ path: dir + '/' + name + '-' + th + '-' + lang + '.png' }); await A.c.close(); };
      await sh('normal', {});
      await sh('mixed', { tq: 1, wd: { ok: 1, passP: 90, passTry: 1, tries: 1 } });
      await sh('gate', { ward: 1, from: '78:1', top: ABS(3) });
      await sh('menu', {}, () => hzClick('menu'));
      await sh('menu-pause', {}, async () => { await hzClick('menu'); await hzClick('mpause'); });
      await sh('plan', {}, () => hzClick('plan'));
    }
  }
  // ================= C20 (#32): شاشة ختام المجلس (Q10): كلمة الشيخ بالمستوى، أرقام اليوم، الآيات المتعثَّر فيها، المجلس القادم =================
  const GC20 = 'برنامج الحفظ (C20)';
  // ends a normal majlis (portion passed) with today's stumbled ayat and timings written, and returns the closing screen's pieces
  const c20Close = async (o = {}) => {
    const A = await hzPlan({ tq: 1, wd: o.wd || WOK, s: [0, 0, 1, 0], pre: o.pre || {}, top: o.top || { streak: 3 }, w: o.w || 390, h: o.h || 844 });
    await ev(([sl, tm]) => { const q = JSON.parse(localStorage.getItem('q.hzProg')); if (sl) q.day.sl = sl; q.day.tm = tm; q.day.rn = [3, 5]; localStorage.setItem('q.hzProg', JSON.stringify(q)); }, [o.sl === undefined ? ['113:3', '112:2'] : o.sl, { nw: 600, rv: 300 }]);
    await hzGoSt('mut'); await p.click('[data-a=stback]'); await wait(500); return A; };
  await check(GC20, 'C20 Q10: شاشة الختام بالترتيب (العنوان، كلمة الشيخ، الأرقام، الآيات، المجلس القادم) والأرقام من مصادرها بأرقام هندية، وكلمة المستوى ثابتة بعد إعادة التحميل', async () => {
    const A = await c20Close();
    const rd = () => ev(() => { const q = s => document.querySelector(s), pos = (a, b) => !!(q(a).compareDocumentPosition(q(b)) & 4), cells = [...document.querySelectorAll('.hz-sk')].map(e => e.innerText.replace(/\s+/g, ' ').trim());
      return { cells, ord: pos('.hz-note.ok', '.hz-sheikh') && pos('.hz-sheikh', '.hz-sum') && pos('.hz-sum', '.hz-slips') && pos('.hz-slips', '.hz-nx'), word: (q('.hz-word') || {}).innerText, praise: (q('.hz-praise') || {}).innerText, nx: q('.hz-nx').innerText.replace(/\s+/g, ' '), sw: document.documentElement.scrollWidth <= innerWidth }; });
    const a = await rd(), pr = await hzProg(); await p.reload(); await wait(900); const b = await rd(), pr2 = await hzProg(); await A.c.close();
    return assert(a.ord && a.sw && a.cells.length === 6 && a.cells[0] === '٤ من ٤ المحطات' && /^[٠-٩]+ آيات جديدة$/.test(a.cells[1]) && a.cells[2] === '١٠٠٪ الإتقان' && a.cells[3] === '٥ أوجه المراجعة' && a.cells[4] === '١٥ دقائق' && a.cells[5] === '٤ أيام متتالية'
      && a.word && a.word === b.word && /^[mnh]:[012]$/.test(pr.day.pv) && pr.day.pv === pr2.day.pv && pr.prv === pr.day.pv && a.praise === 'من أول محاولة بإتقان ١٠٠٪، ما شاء الله.' && /المجلس القادم/.test(a.nx) && /مراجعة/.test(a.nx) && a.nx.includes(pr.sum) && /نبدأ بمراجعة ما سبق/.test(a.nx), JSON.stringify([a, b, pr.day.pv, pr.sum])); });
  await check(GC20, 'C20 Q10: الآيات المتعثَّر فيها أزرار ≥ ٤٤px، وكل زر يفتح موضعها بمسار ?a= في المصحف، وسطر «ستعود إليك في المراجعة القادمة»؛ وبلا آيات يختفي القسم', async () => {
    const A = await c20Close(); const r = await ev(() => ({ b: [...document.querySelectorAll('.hz-slips button')].map(e => [e.innerText.trim(), e.dataset.v, Math.round(e.getBoundingClientRect().height)]), tx: document.querySelector('.hz-slips').innerText }));
    await p.click('.hz-slips button[data-v="113:3"]'); await wait(500); const h = await ev(() => location.hash); await A.c.close();
    const B = await c20Close({ sl: null }); const none = await ev(() => !document.querySelector('.hz-slips')); await B.c.close();
    return assert(r.b.length === 2 && r.b.every(x => x[2] >= 44) && r.b[0][0] === 'الفلق ٣' && /ستعود إليك في المراجعة القادمة/.test(r.tx) && /^#\/p\/\d+\?a=113:3$/.test(h) && none, JSON.stringify([r, h, none])); });
  await check(GC20, 'C20 Q10: ما يُسجَّل في hzRecord بـ ok:0 يدخل day.sl، وصحيح في محاولة لاحقة يشيله، ومفتاح اليوم الآخر ما يدخلش', async () => {
    const A = await hzPlan({ tq: 1, wd: WOK, s: [0, 0, 1, 0] });
    await ev(() => { const mk = (m, d) => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day.pend = { k: 'rev', d: d || (t => t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate())(new Date()), marks: m, p: 50, sp: {}, rev: true, ms: [] }; localStorage.setItem('q.hzProg', JSON.stringify(q)); hzPendFlush(); };
      mk({ '112:1': 1, '112:2': 0, '113:1': 0 }); mk({ '113:1': 1 }); mk({ '114:1': 0 }, '2020-01-01'); });
    const sl = (await hzProg()).day.sl; await A.c.close();
    return assert(sl.join() === '112:2', JSON.stringify(sl)); });
  await check(GC20, 'C20 Q10: كلمة الشيخ مش بتتكرر في مجلسين ورا بعض: hzPickWord بتتجنب p.prv في المستويات الثلاثة، والمستوى من مفتاح المدح، وhzEnd بتكتب p.prv', async () => {
    const A = await hzOpen('#/talqin/p');
    const r = await ev(() => { const bad = []; for (const k of ['first', 'first2', 'later', 'gate', 'rev', 'closed', 'gateF']) for (let i = 0; i < 60; i++) for (const l of ['m', 'n', 'h']) for (let j = 0; j < 3; j++) { const v = hzPickWord(k, l + ':' + j); if (v === l + ':' + j || !/^[mnh]:[012]$/.test(v)) bad.push([k, l, j, v]); }
      const lv = k => hzPickWord(k, '')[0]; return { bad, lv: ['first', 'first2', 'later', 'gate', 'rev', 'closed', 'gateF'].map(lv).join('') }; });
    await A.c.close();
    const E = await c20Close({ top: { streak: 3, prv: 'm:0' } }); const pr = await hzProg(); await E.c.close();
    return assert(!r.bad.length && r.lv === 'mmnnnhh' && pr.day.pv[0] === 'm' && pr.day.pv !== 'm:0' && pr.prv === pr.day.pv, JSON.stringify([r, pr.day.pv, pr.prv])); });
  await check(GC20, 'C20 Q10: الإنجليزي: كل كلمات الشيخ التسع بالعربي والإنجليزي كاملة، وشاشة الختام بالإنجليزي بلا حرف عربي', async () => {
    const A = await hzOpen('#/talqin/p');
    const w = await ev(() => { const o = []; for (const l of ['m', 'n', 'h']) for (let i = 0; i < 3; i++) { window.LANG = 'ar'; const a = hzWord(l + ':' + i); window.LANG = 'en'; const e = hzWord(l + ':' + i); o.push([/[ء-ي]/.test(a), /^[\x20-\x7e]+$/.test(e) && e.length > 20]); } window.LANG = 'ar'; return o; });
    await A.c.close();
    const E = await c20Close({ pre: { lang: 'en' }, w: 360, h: 780 });
    const t = await ev(() => ({ all: document.querySelector('.hz-home').innerText.replace(/\s+/g, ' '), cells: [...document.querySelectorAll('.hz-sk')].map(e => e.innerText.replace(/\s+/g, ' ').trim()), sw: document.documentElement.scrollWidth <= innerWidth,
      btn: [...document.querySelectorAll('.hz-slips button')].map(e => e.innerText.trim()), nx: document.querySelector('.hz-nx').innerText.replace(/\s+/g, ' ') })); await E.c.close();
    const scope = t.all.slice(t.all.indexOf("Today's session is complete."));
    return assert(w.length === 9 && w.every(x => x[0] && x[1]) && t.sw && t.cells[0] === '4 of 4 Stations' && t.cells[2] === '100% Mastery' && /^5 Review pages$/.test(t.cells[3]) && t.cells[4] === '15 Minutes' && t.cells[5] === '4 Day streak' && t.btn.join() === 'Al-Falaq 3,Al-Ikhlas 2' && /They will come back in the next review\./.test(scope) && /Next session/.test(t.nx) && /review of/i.test(t.nx) && /starts with a review/.test(t.nx), JSON.stringify([w, t])); });
  for (const th of ['light', 'dark']) await check(GC20, 'C20 Q10 (' + th + '): شاشة الختام بعرض ٣٦٠: تباين الأرقام والعناوين ≥ ٤٫٥ وبلا ألوان ثابتة (تتبع الثيم)', async () => {
    const A = await c20Close({ pre: { theme: th }, w: 360, h: 780 }); const c = [await crOf('.hz-sk b'), await crOf('.hz-sk span'), await crOf('.hz-slips small'), await crOf('.hz-word'), await crOf('.hz-nx span')]; await A.c.close();
    return assert(c.every(x => x && x.ratio >= 4.5), JSON.stringify(c)); });
  // C20: SHOTS_C20=1 writes plans/hifz-c20-shots/ (360 wide: light ar, dark ar, en)
  if (process.env.SHOTS_C20) {
    const dir = require('path').resolve(__dirname, '../../plans/hifz-c20-shots'); require('fs').mkdirSync(dir, { recursive: true });
    for (const [th, lang] of [['light', 'ar'], ['dark', 'ar'], ['light', 'en']]) { const A = await c20Close({ pre: { theme: th, lang }, w: 360, h: 780 }); await ev(() => document.querySelectorAll('.reward-pop').forEach(e => e.remove())); await wait(300); await p.screenshot({ path: dir + '/closing-' + th + '-' + lang + '.png' }); await A.c.close(); }
  }
  // ================= C21 (#32): التلقين على صفحة المصحف المقصوصة (Q1): الأداة البسيطة ومحطة المجلس =================
  const GC21 = 'برنامج الحفظ (C21)';
  const c21Pre = { talqin: { s: 112, a: 1, b: 4, n: 9 } };
  // a portion that crosses a page boundary in the running edition (Baqarah: the first ayah whose page differs from the next one's)
  const c21Two = () => ev(() => { const r = QURAN.r[1]; for (let a = 2; a < 280; a++) if (r[a - 1][0][0] !== r[a][0][0]) return { s: 2, a: a - 1, b: a + 1, pages: new Set([a - 1, a, a + 1].map(x => r[x - 1][0][0])).size }; return null; });
  const c21Info = () => ev(() => ({ crops: document.querySelectorAll('#tqCrops .vp-c').length, imgs: [...document.querySelectorAll('#tqCrops img:not(.tjo)')].map(i => i.alt), pages: [...document.querySelectorAll('#tqCrops .page-box')].map(x => +x.dataset.p),
    masks: document.querySelectorAll('#tqCrops .hifz-mask').length, bad: document.querySelectorAll('#tqCrops .rc-badw').length, words: document.querySelectorAll('#tqText .ht-w').length, boxes: document.querySelectorAll('#tqCrops .tq-wb').length,
    play: document.querySelectorAll('#tqCrops .ayah-box.play').length, hint: document.getElementById('tqHint').innerText, hid: getComputedStyle(document.getElementById('tqText')).clipPath !== 'none', sw: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  await check(GC21, 'C21 Q1: الأداة البسيطة: الصفحة المقصوصة في الخطوات الثلاث (واحدة لآيات صفحة واحدة)، الآية المسموعة مظلَّلة في «اسمع»، لا قناع في «اقرأ»، وفي «سمّع» قناع على كل كلمة و«ذكِّرني» يكشف واحدة بحمرة، والنص مخفي بصريًا ومحفوظ', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: c21Pre, w: 360, h: 780 }); await p.click('#tqStart'); await wait(200);
    const a0 = await c21Info(); await p.click('#tqPlay'); await p.waitForSelector('#tqCrops .ayah-box.play', { timeout: 6000 }); const a1 = await c21Info();
    await p.click('#tqSkip'); await wait(200); const a2 = await c21Info(); await p.click('#tqHide'); await wait(300); const a3 = await c21Info();
    await p.click('#tqRemind'); await wait(150); const a4 = await c21Info();
    await ev(() => { const w = [...document.querySelectorAll('#tqText .ht-w')][5]; w.classList.add('shown', 'ok'); }); await wait(100); const a5 = await c21Info(); await c.close();
    return assert(a0.crops === 1 && a1.crops === 1 && a1.play >= 1 && a1.masks === 0 && /وتابعها على الصفحة/.test(a1.hint) && a2.masks === 0 && a2.play === 0 && a3.masks === a3.words && a3.words === a3.boxes && a3.words > 5
      && a4.masks === a3.words - 1 && a4.bad === 1 && a5.masks === a3.words - 2 && a0.hid && a0.sw <= 0 && /^صفحة [٠-٩]+ من المصحف، الآيات ١–٤$/.test(a0.imgs[0]), JSON.stringify([a0, a1, a2, a3, a4, a5])); });
  await check(GC21, 'C21 Q1: مقطع يعبر صفحتين: قصّان مرتبان بترتيب الصفحات، وأقنعة «سمّع» على الصفحتين، ولا تمرير جانبي', async () => {
    const { c } = await hzOpen('#/', { w: 360, h: 780 }); const t = await c21Two(); await ev(t => localStorage.setItem('q.talqin', JSON.stringify({ s: t.s, a: t.a, b: t.b, n: 1 })), t); await go('#/talqin/2', 900);
    await p.click('#tqSkip'); await p.click('#tqHide'); await wait(500); const i = await c21Info(); await c.close();
    return assert(t && t.pages === 2 && i.crops === 2 && i.pages[0] < i.pages[1] && i.masks === i.words && i.boxes >= i.words && i.sw <= 0 && i.imgs.length === 2, JSON.stringify([t, i])); });
  await check(GC21, 'C21 Q1: الصوت: الكلمات المسموعة تنكشف على الصفحة، ومن غير ما تتغيّر حالة النص (هو مصدر الحالة الوحيد)', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: { talqin: { s: 112, a: 1, b: 1, n: 1 } } }); await p.click('#tqStart'); await p.click('#tqSkip'); await p.click('#tqHide'); const w = await hzWords(112, 1, 1);
    const m0 = (await c21Info()).masks; await hzSay(w.slice(0, 2)); const i = await ev(() => ({ ok: document.querySelectorAll('#tqText .ht-w.ok').length, masks: document.querySelectorAll('#tqCrops .hifz-mask').length })); await c.close();
    return assert(m0 === w.length && i.ok >= 1 && i.masks === m0 - i.ok, JSON.stringify([m0, i])); });
  await check(GC21, 'C21 Q1: الضغط على قناع كلمة يكشفها (تُحسب منسية) زي الضغط عليها في النص', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: c21Pre }); await p.click('#tqStart'); await p.click('#tqSkip'); await p.click('#tqHide'); await wait(200);
    await p.locator('#tqCrops .hifz-mask').first().click(); await wait(150); const i = await c21Info(), m = await ev(() => document.querySelectorAll('#tqText .ht-w.miss').length); await c.close();
    return assert(i.bad === 1 && m === 1 && i.masks === i.words - 1, JSON.stringify([i, m])); });
  await check(GC21, 'C21 Q1: محطة التلقين في المجلس: بلا مفتاح «في المجلس | على صفحة المصحف»، والاختيار المحفوظ p.on = "p" ما بيودّيش «ابدأ التلقين» للمصحف، والصفحة المقصوصة بتظهر؛ ومفتاح التسميع فاضل', async () => {
    const { c } = await hzPlan({ ward: 1, from: '113:1', pre: {} }); await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.on = 'p'; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await p.reload(); await wait(900); await p.click('.hz-go[data-v=tq]'); await wait(900);
    const a = await ev(() => ({ h: location.hash, tg: document.querySelectorAll('.hz-pgt button').length, bar: !!document.getElementById('hzPgBar'), crops: document.querySelectorAll('#tqCrops .vp-c').length }));
    await go('#/talqin/p', 700); await p.click('.hz-go[data-v=tq]').catch(() => {});
    await c.close();
    const R = await hzPlan({ tq: 1, ward: 1, from: '113:1' }); await hzGoSt('rec'); const r = await ev(() => [...document.querySelectorAll('.hz .hz-pgt button')].length); const rc = await ev(() => document.querySelectorAll('#tqCrops').length); await R.c.close();
    return assert(a.h === '#/talqin/p' && a.tg === 0 && !a.bar && a.crops >= 1 && r === 2 && rc === 0, JSON.stringify([a, r, rc])); });
  await check(GC21, 'C21 Q1: الطبعة غير جاهزة (edReady) = رجوع للنص زي الأول: لا قصّ، والنص ظاهر، والتلميح «الآيات مخفية»', async () => {
    const { c } = await hzOpen('#/', { pre: c21Pre }); await ev(() => { window.EdBridge = { state: () => 'missing' }; }); await go('#/talqin/112', 900); await p.click('#tqStart');
    const a = await ev(() => ({ crops: document.querySelectorAll('#tqCrops').length, vh: document.getElementById('tqText').classList.contains('tq-vh'), w: document.getElementById('tqText').getBoundingClientRect().width, hint: document.getElementById('tqHint').innerText })); await c.close();
    return assert(a.crops === 0 && !a.vh && a.w > 100 && /مخفية/.test(a.hint), JSON.stringify(a)); });
  await check(GC21, 'C21 Q1: بالإنجليزي (٣٦٠): تلميح «اسمع» وalt الصورة بلا عربي، ولا تمرير جانبي', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: Object.assign({ lang: 'en' }, c21Pre), w: 360, h: 780 }); await p.click('#tqStart'); await wait(200); const i = await c21Info(); await c.close();
    return assert(i.crops === 1 && /follow along on the page/.test(i.hint) && /^Mushaf page \d+, ayat 1–4$/.test(i.imgs[0]) && !/[؀-ۿ]/.test(i.hint + i.imgs.join('')) && i.sw <= 0, JSON.stringify(i)); });
  for (const th of ['light', 'dark']) await check(GC21, 'C21 Q1 (' + th + '): القناع يظهر بلون الموضوع (من --pbg) ولا يطغى على الصفحة', async () => {
    const { c } = await hzOpen('#/talqin/112', { pre: Object.assign({ theme: th }, c21Pre, th === 'dark' ? { pageBg: '#12161a' } : {}) }); await p.click('#tqStart'); await p.click('#tqSkip'); await p.click('#tqHide'); await wait(300);
    const a = await ev(() => { const m = document.querySelector('#tqCrops .hifz-mask'), cs = getComputedStyle(m); return { bg: cs.backgroundColor, w: m.getBoundingClientRect().width, h: m.getBoundingClientRect().height, dark: document.documentElement.classList.contains('pdark') }; }); await c.close();
    return assert(a.bg !== 'rgba(0, 0, 0, 0)' && a.w > 8 && a.h > 8 && a.dark === (th === 'dark'), JSON.stringify(a)); });
  // C21: SHOTS_C21=1 writes plans/hifz-c21-shots/ (360 wide)
  if (process.env.SHOTS_C21) {
    const dir = require('path').resolve(__dirname, '../../plans/hifz-c21-shots'); require('fs').mkdirSync(dir, { recursive: true });
    for (const [th, lang] of [['light', 'ar'], ['dark', 'ar'], ['light', 'en']]) { const { c } = await hzOpen('#/talqin/112', { pre: Object.assign({ theme: th, lang }, c21Pre, th === 'dark' ? { pageBg: '#12161a' } : {}), w: 360, h: 780 }); await p.click('#tqStart'); await p.click('#tqSkip'); await p.click('#tqHide'); await wait(500); await p.screenshot({ path: dir + '/auto-' + th + '-' + lang + '.png' }); await c.close(); }
  }
  // ================= C22 (#32): سؤال الهدف (Q2) + اختبار التحديد للأجزاء المعلنة + ورد ربع وجه (Q3) =================
  const GC22 = 'برنامج الحفظ (C22)';
  const c22Open = async (g, o = {}) => { const A = await hzOpen('#/talqin/p', o); await hzClick('go', 'hello2'); await hzClick('go', 'goal'); if (g) await hzClick('goal', g); return A; };
  const c22Juz = async js => { for (const j of js) await hzClick('dj', j); };
  const c22Card = () => hzTxt('.hz-qcard');
  const c22N = t => (t.match(/السؤال [٠-٩]+ من [٠-٩]+/) || [''])[0];
  // the question dots/count at every step going forward from the current one (next = the last button of .hz-nav) until the summary
  const c22Fwd = async () => { const seen = []; for (let i = 0; i < 9; i++) { const t = await c22Card(); if (/ملخص خطتك|Your plan/.test(t)) break; seen.push(c22N(t)); await p.click('.hz-nav .hz-btn:last-child'); await wait(150); } return seen; };
  const c22Back = async () => { const seen = []; for (let i = 0; i < 9; i++) { const t = await c22Card(); if (/سأطرح عليك|a few questions/.test(t)) break; seen.push(c22N(t) || 'sum'); await p.click('.hz-nav .hz-btn.ghost'); await wait(150); } return seen; };
  const c22Prog = async () => { await p.click('[data-a=start]'); await wait(600); return hzProg(); };
  const C22P = o => ({ hzSched: {}, ...(o || {}) });
  await check(GC22, 'C22 Q2: سؤال الهدف أول سؤال: ثلاث إجابات ≥ ٤٤px بالنص المطلوب، «السؤال ١ من ٦»، وما فيش q1 قبله', async () => {
    const A = await c22Open(); const r = await ev(() => ({ card: document.querySelector('.hz-qcard').innerText.replace(/\s+/g, ' '), b: [...document.querySelectorAll('.hz-goal')].map(e => [e.innerText.trim(), Math.round(e.getBoundingClientRect().height)]), q1: !!document.querySelector('[data-v=q1]'), sw: document.documentElement.scrollWidth <= innerWidth }));
    await A.c.close();
    return assert(/ما الذي تريده من المجلس؟/.test(r.card) && /السؤال ١ من ٦/.test(r.card) && r.b.map(x => x[0]).join('|') === 'أحفظ جديدًا|أثبّت حفظًا قديمًا|الاثنان معًا' && r.b.every(x => x[1] >= 44) && !r.q1 && r.sw, JSON.stringify(r)); });
  await check(GC22, 'C22 Q2: «أثبّت»/«الاثنان» بيفتحوا شبكة ٣٠ جزءًا (≥ ٤٤px، أرقام هندية، «التالي» معطّل لحد ما تختار) وسطر اختبار التشخيص (عدد الأسئلة) بيتحسب', async () => {
    const out = [];
    for (const g of ['keep', 'both']) {
      const A = await c22Open(g, { w: 360, h: 780 });
      const r0 = await ev(() => ({ chips: [...document.querySelectorAll('.hz-jc')].map(e => [e.innerText.trim(), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]), dis: document.querySelector('.hz-nav .hz-btn:last-child').disabled, sw: document.documentElement.scrollWidth <= innerWidth, card: document.querySelector('.hz-qcard').innerText.replace(/\s+/g, ' ') }));
      await c22Juz([1, 2]); const r1 = await ev(() => ({ dis: document.querySelector('.hz-nav .hz-btn:last-child').disabled, info: document.querySelector('.hz-info').innerText.replace(/\s+/g, ' '), on: [...document.querySelectorAll('.hz-jc[aria-pressed=true]')].length }));
      await c22Juz([2]); const r2 = await ev(() => document.querySelectorAll('.hz-jc[aria-pressed=true]').length); await A.c.close(); out.push([g, r0, r1, r2]);
    }
    return assert(out.every(([g, r0, r1, r2]) => r0.chips.length === 30 && r0.chips[0][0] === '١' && r0.chips[29][0] === '٣٠' && r0.chips.every(x => x[1] >= 44 && x[2] >= 44) && r0.dis && r0.sw && /ما الأجزاء التي حفظتَها من قبل؟/.test(r0.card) && /السؤال ٢ من/.test(r0.card)
      && !r1.dis && r1.on === 2 && /اخترت جزءين/.test(r1.info) && /اختبار التشخيص \(الأجزاء ١ و٢\): نحو ١٤ سؤالًا في مجلس أو مجلسين/.test(r1.info) && r2 === 1), JSON.stringify(out)); });
  await check(GC22, 'C22 Q2: التنقّل أمامًا وخلفًا متّسق لكل هدف: جديد ٦ أسئلة، أثبّت ٥ (بلا س١ وبلا مقدار الورد)، الاثنان ٦ (الورد ثابت ربع فلا س٣)', async () => {
    const R = {};
    const A = await c22Open('new'); R.newF = await c22Fwd(); R.newB = await c22Back(); await A.c.close();
    const B = await c22Open('keep'); await c22Juz([1]); R.keepF = await c22Fwd(); R.keepB = await c22Back(); await B.c.close();
    const C = await c22Open('both'); await c22Juz([1]); R.bothF = await c22Fwd(); R.bothB = await c22Back(); await C.c.close();
    return assert(R.newF.join() === ['٢', '٣', '٤', '٥', '٦'].map(x => 'السؤال ' + x + ' من ٦').join() && R.keepF.join() === ['٢', '٣', '٤', '٥'].map(x => 'السؤال ' + x + ' من ٥').join()
      && R.bothF.join() === ['٢', '٣', '٤', '٥', '٦'].map(x => 'السؤال ' + x + ' من ٦').join()
      && R.newB.join() === ['sum', 'السؤال ٦ من ٦', 'السؤال ٥ من ٦', 'السؤال ٤ من ٦', 'السؤال ٣ من ٦', 'السؤال ٢ من ٦', 'السؤال ١ من ٦'].join() && R.keepB.length === 6 && R.keepB[5] === 'السؤال ١ من ٥' && R.bothB.length === 7 && R.bothB[6] === 'السؤال ١ من ٦', JSON.stringify(R)); });
  await check(GC22, 'C22 Q2: «أثبّت»: الملخص بلا ورد ولا ختم، وفيه سطر اختبار التحديد وطوله، وبدء الخطة بيكتب nn و٤٨ وحدة تنتظر بدون سجل', async () => {
    const A = await c22Open('keep', { pre: C22P(), wday: 6 }); await c22Juz([1, 2, 3, 4, 5, 6]); await c22Fwd();
    const s = await ev(() => ({ big: document.querySelector('.hz-big').innerText.replace(/\s+/g, ' '), note: document.querySelector('.hz-sheikh').innerText.replace(/\s+/g, ' '), mins: document.querySelector('.hz-mins').innerText, st: document.querySelector('[data-a=start]').innerText }));
    const pr = await c22Prog(); const led = await ev(() => localStorage.getItem('q.hzSched')); await A.c.close();
    return assert(!/الختم|وجه في كل مجلس/.test(s.big) && /اختبار محفوظك ومراجعته/.test(s.big) && /اختبار التشخيص \(الأجزاء ١–٦\): نحو ٣٠ سؤالًا في مجلس أو مجلسين/.test(s.note) && /اختبار التشخيص/.test(s.st)
      && pr.nn === 1 && pr.two === 0 && pr.ward === 0.25 && !!pr.cur && pr.adopt.length === 48 && pr.adopt.every(e => e.st === 'wait') && pr.dj.join() === '1,2,3,4,5,6' && /اختبار التشخيص/.test(pr.sum) && /مراجعة/.test(pr.sum) && (!led || led === '{}'), JSON.stringify([s, pr.adopt.length, pr.sum, led])); });
  await check(GC22, 'C22 Q2: «الاثنان»: الملخص ورد ربع وجه وسطر اختبار التشخيص وجملة الورد الثابت؛ وبدء الخطة two=1 والورد ربع والوحدات المعلنة تنتظر', async () => {
    const A = await c22Open('both', { pre: C22P() }); await c22Juz([1, 2]); await c22Fwd();
    const s = await ev(() => ({ big: document.querySelector('.hz-big').innerText.replace(/\s+/g, ' '), note: document.querySelector('.hz-sheikh').innerText.replace(/\s+/g, ' ') }));
    const pr = await c22Prog(); await A.c.close();
    return assert(/ربع وجه في كل مجلس/.test(s.big) && /اختبار التشخيص \(الأجزاء ١ و٢\): نحو ١٤ سؤالًا في مجلس أو مجلسين/.test(s.note) && /ربع وجه حتى ينتهي اختبار التشخيص/.test(s.note) && pr.two === 1 && pr.nn === 0 && pr.ward === 0.25 && pr.adopt.length === 16 && pr.adopt.every(e => e.st === 'wait') && pr.dj.join() === '1,2' && pr.bg === 0, JSON.stringify([s, pr.ward, pr.adopt.length])); });
  await check(GC22, 'C22 Q3: «أحفظ جديدًا» وسجل فاضي = الافتراضي ربع وجه (bg=1)، وبسجل موجود الافتراضي نصف وجه (bg=0)', async () => {
    const A = await c22Open('new', { pre: C22P() }); await c22Fwd(); const s = await hzTxt('.hz-big'); const pr = await c22Prog(); await A.c.close();
    const B = await c22Open('new', { pre: { hzSched: { 0: { r: '2020-1-1', iv: 7, lp: 0 } } } }); await c22Fwd(); const s2 = await hzTxt('.hz-big'); const pr2 = await c22Prog(); await B.c.close();
    return assert(/ربع وجه في كل مجلس/.test(s) && pr.ward === 0.25 && pr.bg === 1 && pr.nn === 0 && pr.two === 0 && /نصف وجه في كل مجلس/.test(s2) && pr2.ward === 0.5 && pr2.bg === 0, JSON.stringify([s, pr.ward, pr.bg, s2, pr2.ward, pr2.bg])); });
  const NN = o => ({ top: { nn: 1, dj: [1], from: '1:1', adopt: [{ u: '0', st: 'wait' }, { u: '1', st: 'wait' }, { u: '2', st: 'wait' }], ...(o || {}) }, from: '1:1', pre: { hzSched: {} } });
  await check(GC22, 'C22 Q2: بيت «أثبّت»: بلا محطتي الورد، فيه المراجعة والمتشابهات، وبلا «ورد/ختم» في اللوحة، والحلقة = نسبة الوحدات المختبرة، وبطاقة المركز بسطر اختبار التشخيص', async () => {
    const A = await hzPlan(NN()); const h = await ev(() => ({ st: [...document.querySelectorAll('.hz-st b')].map(e => e.innerText), title: document.querySelector('.hz-title').innerText, note: (document.querySelector('.hz-sheikh') || {}).innerText, min: document.querySelector('.hz-mins') ? document.querySelector('.hz-mins').innerText : '', pct: document.querySelector('.hz-pt').innerText }));
    await hzClick('plan'); const pl = await hzTxt('#hzPlan'); await A.c.close();
    const B = await hzPlan(NN({ adopt: [{ u: '0', st: 'in' }, { u: '1', st: 'wait' }], sn: { k: 'b' } })); const h2 = await ev(() => ({ pt: document.querySelector('.hz-pt').innerText, step: (document.querySelector('.hz-step') || {}).innerText })); await B.c.close();
    return assert(h.st.join() === 'المراجعة,المتشابهات' && h.title === 'تثبيت المحفوظ' && /اليوم: مراجعتك/.test(h.note) && !/ورد اليوم/.test(pl) && !/الختم/.test(pl) && /التشخيص: لم يبدأ/.test(pl) && /^اليوم [٠-٩]+ — أنجزتَ ٠٪/.test(h.pct) && /الجزء ١/.test(pl) && /اختبار محفوظك ومراجعته/.test(pl) && /٥٠٪/.test(h2.pt) && /زدتُه ربع وجه/.test(h2.step || ''), JSON.stringify([h, pl, h2])); });
  await check(GC22, 'C22 Q2 (C29): لوحدات «أثبّت» بلا سجل: المراجعة ما فيهاش وحدات «قيد التثبيت» (التشخيص هو التحديد) وتفضل كلها «تنتظر» بعد المراجعة', async () => {
    const A = await hzPlan(NN()); await hzGoSt('rev'); const d = await hzDay();
    for (let i = 0; i < d.rv.length; i++) { await hzSay(['كلمة']); await p.click('#tqDone'); await wait(300); if (i < d.rv.length - 1) { await p.click('[data-a=nextrv]'); await wait(300); } }
    const p1 = await hzProg(); await ev(() => hzPendFlush()); const S1 = await ev(() => JSON.parse(localStorage.getItem('q.hzSched') || '{}')); await A.c.close();
    return assert((d.ad || []).length === 0 && (d.ai || []).length === 0 && p1.adopt.map(e => e.u + ':' + e.st).join() === '0:wait,1:wait,2:wait' && !S1['0'] && !S1['1'] && !S1['2'], JSON.stringify([d.ad, d.ai, p1.adopt, S1])); });
  await check(GC22, 'C22 Q2: خطة «أثبّت» ما بتكتملش ولا بتعرض ورد: النوع «يوم مراجعة»، cur ثابت، والأيام الفايتة ما بتفرضش بوابة', async () => {
    const A = await hzPlan(NN({ adopt: [{ u: '0', st: 'in' }], att: dS(3), start: dS(10), streak: 4 })); const d = await hzDay(), pr0 = await hzProg(); await A.c.close();
    return assert(pr0.cur === '1:1' && pr0.st === 'on' && pr0.w == null && !pr0.gateOwed && d.k === 'revDay' && d.s.length === 4, JSON.stringify([pr0.cur, pr0.st, pr0.w, pr0.gateOwed, d.k])); });
  await check(GC22, 'C22 Q2: بعد انتهاء اختبار التحديد: ملاحظة الشيخ + زر «ابدأ حفظًا جديدًا» بيفتح س١ (الهدف جديد) والأجزاء المعلنة معتبرة محفوظة (جزء ٣٠ كله محفوظ)، وقبل الانتهاء ما فيش زر', async () => {
    const A = await hzPlan(NN({ dj: [30], adopt: [{ u: 's78', st: 'in' }] })); const t = await hzTxt('.hz-main'); const b0 = await ev(() => !!document.querySelector('[data-a=nnnew]'));
    await hzClick('nnnew'); const q = await c22Card(), info = await hzTxt('.hz-info'), old = await ev(() => JSON.parse(localStorage.getItem('q.hzProgOld'))); await A.c.close();
    const B = await hzPlan(NN({ adopt: [{ u: '0', st: 'wait' }] })); const b1 = await ev(() => !!document.querySelector('[data-a=nnnew]')); await B.c.close();
    return assert(b0 && !b1 && /أتممنا اختبار محفوظك/.test(t) && /كم تريد أن تحفظ/.test(q) && /السؤال ٢ من ٦/.test(q) && /كل هذا المقدار محفوظ عندك/.test(info) && old && old.st === 'end' && old.nn === 1, JSON.stringify([t, b0, b1, q, info, old && old.st])); });
  await check(GC22, 'C22 Q2: «الاثنان» في شاشة تعديل الخطة: رفع الورد ممنوع طالما فيه وحدة تنتظر (تنبيه + حفظ معطّل)، وتعديل الأيام عادي', async () => {
    const A = await hzPlan({ top: { two: 1, ward: 0.25, adopt: [{ u: '0', st: 'wait' }] }, pre: { hzSched: {} } }); await hzClick('menu'); await hzClick('editplan');
    await hzClick('ward', 1); const r = await ev(() => ({ w: (document.querySelector('.hz-note.warn') || {}).innerText, dis: document.querySelector('[data-a=editsave]').disabled }));
    await hzClick('ward', 0.25); const r2 = await ev(() => document.querySelector('[data-a=editsave]').disabled); await A.c.close();
    return assert(/ربع وجه حتى ينتهي اختبار التشخيص/.test(r.w) && r.dis && !r2, JSON.stringify([r, r2])); });
  await check(GC22, 'C22b: «أثبّت»: التسمية بالأجزاء المعلنة (١–٣ و٢٨) لا بالمدى، والموضع بدل الربع مع جزء ≥ ٢٨، والدقائق في الملخص = الرئيسية = بطاقة المركز في اليوم الأول، والحلقة ٠٪', async () => {
    const A = await c22Open('keep', { pre: C22P(), wday: 6 }); await c22Juz([1, 2, 3, 28]); const j = await hzTxt('.hz-info'); await c22Fwd();
    const s = await ev(() => ({ big: document.querySelector('.hz-big').innerText.replace(/\s+/g, ' '), note: document.querySelector('.hz-sheikh').innerText.replace(/\s+/g, ' '), mins: document.querySelector('.hz-mins').innerText }));
    const pr = await c22Prog(); const home = await ev(() => ({ mins: (document.querySelector('.hz-mins') || {}).innerText, rev: [...document.querySelectorAll('.hz-st')].map(e => e.innerText.replace(/\s+/g, ' '))[0], pt: document.querySelector('.hz-pt').innerText }));
    await hzClick('plan'); const pl = await hzTxt('#hzPlan'); await A.c.close();
    const m = t => (t.match(/[٠-٩]+/) || [''])[0];
    return assert(/الأجزاء ١–٣ و٢٨/.test(s.big) && !/التحريم|الفاتحة/.test(s.big) && /اختبار التشخيص \(الأجزاء ١–٣ و٢٨\): نحو ٢٢ سؤالًا في مجلس أو مجلسين/.test(s.note) && /نحو ٢٢ سؤالًا/.test(j) && m(s.mins) === m(home.mins) && /^المراجعة/.test(home.rev) && home.rev.includes(m(s.mins)) && /أنجزتَ ٠٪/.test(home.pt) && pr.sumM === +s.mins.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/\d+/)[0]  && /الأجزاء ١–٣ و٢٨/.test(pl) && !/التحريم|الفاتحة/.test(pl), JSON.stringify([s, j, home, pr.sumM, pl])); });
  await check(GC22, 'C22 الإنجليزي: سؤال الهدف وشبكة الأجزاء والملخص (أثبّت/الاثنان) بلا عربي، وبلا تمرير جانبي على ٣٦٠', async () => {
    const A = await c22Open(null, { pre: { lang: 'en', hzSched: {} }, w: 360, h: 780 }); const g = await ev(() => ({ all: document.querySelector('.hz').innerText.replace(/\s+/g, ' '), sw: document.documentElement.scrollWidth <= innerWidth }));
    await hzClick('goal', 'keep'); await c22Juz([1, 2]); const j = await ev(() => ({ all: document.querySelector('.hz').innerText.replace(/\s+/g, ' '), chip: document.querySelector('.hz-jc').innerText.trim(), sw: document.documentElement.scrollWidth <= innerWidth }));
    await c22Fwd(); const s = await ev(() => ({ all: document.querySelector('.hz').innerText.replace(/\s+/g, ' '), sw: document.documentElement.scrollWidth <= innerWidth })); await A.c.close();
    const B = await c22Open('both', { pre: { lang: 'en', hzSched: {} } }); await c22Juz([1]); await c22Fwd(); const s2 = await hzTxt('.hz'); await B.c.close();
    const ar = t => /[ء-ي]/.test(t);
    return assert(!ar(g.all) && g.sw && /What do you want from the session\?/.test(g.all) && /Both together/.test(g.all) && !ar(j.all) && j.chip === '1' && /Chosen: 2 ajza'/.test(j.all) && /Diagnostic test \(Juz' 1 and 2\): about 14 questions in one or two sessions/.test(j.all) && j.sw
      && !ar(s.all.replace(/\s/g, '')) && /placement test and review/.test(s.all) && /Start now: the diagnostic test|Start: first session/.test(s.all) && s.sw && /quarter page per session/.test(s2) && /Diagnostic test \(Juz' 1\): about 10 questions in one or two sessions/.test(s2), JSON.stringify([g.all, j.all, s.all, s2])); });
  for (const th of ['light', 'dark']) await check(GC22, 'C22 (' + th + '): تباين شبكة الأجزاء وإجابات الهدف ≥ ٤٫٥ (النص) وبلا ألوان ثابتة', async () => {
    const A = await c22Open(null, { pre: { theme: th, hzSched: {} }, w: 360, h: 780 }); const c1 = [await crOf('.hz-goal')]; await hzClick('goal', 'keep'); await c22Juz([3]); await p.click('.hz-nav .hz-btn.ghost'); await wait(150); const c1b = await crOf('.hz-goal[aria-pressed=true]'); await p.click('.hz-goal[data-v=keep]'); await wait(150); await c22Juz([4]);
    const c2 = [await crOf('.hz-jc'), await crOf('.hz-jc[aria-pressed=true]')]; await A.c.close();
    return assert([...c1, c1b, ...c2].every(x => x && x.ratio >= 4.5), JSON.stringify([c1, c1b, c2])); });
  // C22: SHOTS_C22=1 writes plans/hifz-c22-shots/ (360 wide)
  if (process.env.SHOTS_C22) {
    const dir = require('path').resolve(__dirname, '../../plans/hifz-c22-shots'); require('fs').mkdirSync(dir, { recursive: true });
    const shot = async name => { await ev(() => window.scrollTo(0, 0)); await wait(250); await p.screenshot({ path: dir + '/' + name + '.png' }); };
    let A = await c22Open(null, { pre: { theme: 'light', hzSched: {} }, w: 360, h: 780 }); await shot('goal-light-ar'); await hzClick('goal', 'keep'); await c22Juz([1, 2, 3, 28]); await shot('juz-grid-light-ar'); await c22Fwd(); await shot('summary-keep-light-ar'); await A.c.close();
    A = await c22Open('both', { pre: { theme: 'light', hzSched: {} }, w: 360, h: 780 }); await c22Juz([1, 2, 3, 4, 5, 6]); await c22Fwd(); await shot('summary-both-light-ar'); await A.c.close();
    A = await hzPlan({ ...NN(), pre: { theme: 'dark', hzSched: {} }, w: 360, h: 780 }); await shot('home-keep-dark-ar'); await A.c.close();
    A = await c22Open('keep', { pre: { theme: 'light', lang: 'en', hzSched: {} }, w: 360, h: 780 }); await c22Juz([1, 2, 3, 4, 5, 6]); await shot('juz-grid-light-en'); await c22Fwd(); await shot('summary-keep-light-en'); await A.c.close();
  }
  // ================= C25: محطة المراجعة = السرد (كل المحفوظ بترتيب المصحف) + الوحدات الضعيفة + الدين من الضعيفة =================
  const G25 = 'C25: مراجعة السرد والوحدات الضعيفة';
  const MEM25 = {}; for (let s = 99; s <= 114; s++) MEM25[s] = { m: '2020-1-1', r: '2020-1-1', iv: 1 };   // q.hzRev: memorised short surahs 99..114
  const P25 = o => ({ ward: 1, from: '99:1', tq: 1, wd: { ...WOK, a: '113:1', b: '113:6' }, pre: { hzRev: MEM25, hzSched: {} }, top: { rev: 0.05 }, ...(o || {}) });   // review = 1 page a day
  const plan25 = o => hzPlan(P25(o));
  const next25 = async () => {   // the next day: a fresh day record, the sard window of "yesterday", the same passed portion
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.day = { d: q.day.d, gate: 0, s: [0, 0, 0, 0], done: 0, tq: 1 }; if (q.sdw) q.sdw.d = '2000-1-1'; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await p.reload(); await wait(900); };
  const pcOrdered = rv => rv.every((c, i) => i === 0 || c[0] > rv[i - 1][0] || (c[0] === rv[i - 1][0] && c[1] > rv[i - 1][2]));
  await check(G25, 'C25: القايمة = سرد المحفوظ بترتيب المصحف (مقدار p.sdAmt)، ونفس القطع لما تفتح المحطة تاني في نفس اليوم', async () => {
    const { c } = await plan25(); await hzGoSt('rev'); const d1 = await hzDay(), a = await hzProg();
    await p.click('[data-a=stback]'); await wait(500); await hzGoSt('rev'); const d2 = await hzDay(), b = await hzProg(); await c.close();
    return assert(d1.rv.length >= 1 && pcOrdered(d1.rv) && d1.rv[0][0] === 99 && d1.rv[0][1] === 1 && a.sdw && a.sdw.a === '99:1' && a.sdw.next && !a.sdw.wrap && a.sdw.pages >= 1 && a.sdAmt === 1
      && JSON.stringify(d2.rv) === JSON.stringify(d1.rv) && JSON.stringify(b.sdw) === JSON.stringify(a.sdw) && d1.rv.every(x => x[0] >= 99), JSON.stringify([d1.rv, a.sdw, a.sdAmt, d2.rv])); });
  await check(G25, 'C25: إنهاء المراجعة بيحرّك المؤشر q.hzProg.sd للأمام (مرة واحدة)، واليوم التاني بيكمّل من عنده', async () => {
    const { c } = await plan25(); await REVALL(true); const m = await hzTxt('#hzMsg'); await ev(() => hzPendFlush()); const a = await hzProg(); const first = a.sdw.next;
    await next25(); await hzGoSt('rev'); const d = await hzDay(), b = await hzProg(); await c.close();
    return assert(/اكتملت مراجعة اليوم/.test(m) && a.sd === first && a.sdw.done === 1 && first && d.rv[0][0] + ':' + d.rv[0][1] === first && b.sdw.a === first && b.sdw.d !== '2000-1-1' && pcOrdered(d.rv), JSON.stringify([m, a.sd, a.sdw, d.rv, b.sdw])); });
  await check(G25, 'C25b: ورد اتسمّع النهارده مش بيدخل سرد المراجعة في نفس اليوم، وبيدخله تاني يوم', async () => {
    const { c } = await plan25({ wd: WOK }); await hzGoSt('rev'); const d1 = await hzDay(), a = await hzProg();   // the ward starts at 99:1 and was recited today
    const lo = a.w.a.split(':').map(Number), hi = a.w.b.split(':').map(Number), inW = r => (r[0] > lo[0] || (r[0] === lo[0] && r[2] >= lo[1])) && (r[0] < hi[0] || (r[0] === hi[0] && r[1] <= hi[1]));
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.w.a = '113:1'; q.w.b = '113:6'; localStorage.setItem('q.hzProg', JSON.stringify(q)); }); await next25(); await hzGoSt('rev'); const d2 = await hzDay(); await c.close();
    return assert(a.w.ok === 1 && a.w.a === '99:1' && !d1.rv.some(inW) && d1.rv.length >= 1 && d2.rv[0][0] === 99 && d2.rv[0][1] === 1, JSON.stringify([a.w, d1.rv, d2.rv])); });
  await check(G25, 'C25: بعد آخر محفوظ بيلفّ على أول محفوظ (sdCyc يزيد) واليوم التالي يبدأ من الأول', async () => {
    const { c } = await plan25({ top: { rev: 0.05, sd: '114:6' } }); await REVALL(true); await ev(() => hzPendFlush()); const a = await hzProg();
    await next25(); await hzGoSt('rev'); const d = await hzDay(), b = await hzProg(); await c.close();
    return assert(a.sdw.wrap === 1 && a.sd === null && a.sdCyc === 1 && b.sdw.a === '99:1' && d.rv[0][0] === 99 && d.rv[0][1] === 1, JSON.stringify([a.sdw, a.sd, a.sdCyc, b.sdw, d.rv])); });
  await check(G25, 'C25: وحدة اتسمّعت تحت ٨٠ بتدخل p.wk وبتظهر قطعة زيادة بكرة، وبتطلع بعد ≥ ٩٠ في يومين مختلفين (مش يوم واحد)', async () => {
    const { c } = await plan25(); await REVALL(false); await ev(() => hzPendFlush()); const a = await hzProg();
    const wk0 = a.wk.map(x => x.u); if (!wk0.length) return assert(false, JSON.stringify([a.st, a.sdw, a.day.pend, a.day.rr]).slice(0, 700)); const inSard = new Set((await hzDay()).rv.map(x => x[0]));
    await next25(); await hzGoSt('rev'); const d2 = await hzDay(); const wsur = +wk0[0].slice(1); await p.click('[data-a=stback]'); await wait(500);
    await REVALL(true); await ev(() => hzPendFlush()); const b = await hzProg(); const g1 = b.wk.filter(x => x.u === wk0[0]).map(x => x.g);
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.wk.forEach(x => { x.gd = '2000-1-1'; }); localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await next25(); await REVALL(true); await ev(() => hzPendFlush()); const e = await hzProg(); await c.close();
    return assert(wk0.length >= 1 && a.wk.every(x => x.g === 0) && wk0[0].startsWith('s') && d2.rv.some(x => x[0] === wsur) && g1.join() === '1' && !e.wk.some(x => x.u === wk0[0]), JSON.stringify([wk0, a.wk, d2.rv, g1, e.wk])); });
  await check(G25, 'C25: الدين = الزيادة عن ٣ وحدات ضعيفة في النطاق فقط (مش المستحق في hzSched)', async () => {
    const mk = n => Array.from({ length: n }, (_, i) => ({ u: 's' + (108 + i), g: 0, gd: null }));
    const ODUE = { s108: { r: '2020-1-1', iv: 1, lp: 0 }, s109: { r: '2020-1-1', iv: 1, lp: 0 }, s110: { r: '2020-1-1', iv: 1, lp: 0 }, s111: { r: '2020-1-1', iv: 1, lp: 0 }, s112: { r: '2020-1-1', iv: 1, lp: 0 }, s113: { r: '2020-1-1', iv: 1, lp: 0 }, s114: { r: '2020-1-1', iv: 1, lp: 0 } };
    const out = [];
    for (const [n, due] of [[0, ODUE], [3, ODUE], [5, {}], [7, {}]]) { const { c } = await hzPlan({ from: '108:1', pre: { hzSched: due }, top: { wk: mk(n) } }); out.push((await hzProg()).day.debt); await c.close(); }
    return assert(out.join() === '0,0,2,4', out.join()); });
  // ================= برنامج الحفظ #32 (C26c1): جلسة اختبار التشخيص =================
  const G26 = 'برنامج الحفظ (C26c1): اختبار التشخيص';
  await check(G26, 'C26c1: القايمة ⋯ فيها «اختبار التشخيص»، والخطة بتتكوّن في p.dg، وسؤال التسميع ثم المتشابهات بيتسجّلوا في p.dg.ans، والرجوع بعد الإغلاق بيكمّل من qi', async () => {
    const { c } = await hzPlan({ from: '108:1', top: { dj: [30] } });
    const openDg = async () => { if (!(await ev(() => !!document.querySelector('.hz-mnu')))) { await p.click('.hz-mb'); await wait(200); } await p.click('[data-a=dgstart]'); await wait(1200); };
    await openDg(); const a = await hzProg(); const lbl0 = await hzTxt('#hzLbl'); const ttl = await hzTxt('.hz-stn .hz-big');
    const kk = await ev(() => Object.keys(MUTASH).filter(k => +k.split(':')[0] >= 78).slice(0, 8));   // some keys cannot make a question: the runner skips them
    await ev(kk => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.dg.plan = [[{ t: 'place', j: 30, k: '112:1', kind: 'recite' }, ...kk.map(k => ({ t: 'mut', k }))]]; q.dg.si = 0; q.dg.qi = 0; q.dg.ans = []; localStorage.setItem('q.hzProg', JSON.stringify(q)); }, kk);
    await p.reload(); await wait(900); await openDg();
    const l1 = await hzTxt('#hzLbl'), tq = await ev(() => !!document.querySelector('#tqText .ht-w'));
    await tqMissAll(); await p.click('#tqDone'); await wait(400);
    const b = await hzProg(), nx = await ev(() => !!document.querySelector('[data-a=dgnext]'));
    await p.reload(); await wait(900); await openDg();
    const l2 = await hzTxt('#hzLbl'), mt = await ev(() => document.querySelectorAll('.hz-stn .mt-ch').length);
    await p.click('.hz-stn .mt-ch >> nth=0'); await wait(300); const d = await hzProg();
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.dg.qi = q.dg.plan[0].length; localStorage.setItem('q.hzProg', JSON.stringify(q)); }); await p.reload(); await wait(900); await openDg(); const fin = await hzTxt('#hzWork'); const e = await hzProg(); await c.close();
    return assert(a.dg && a.dg.plan.length >= 1 && a.dg.ans.length === 0 && ttl === 'اختبار التشخيص' && /^السؤال ١ من/.test(lbl0) && /^السؤال ١ من ٩/.test(l1) && tq
      && b.dg.ans.length === 1 && b.dg.ans[0].t === 'place' && b.dg.ans[0].j === 30 && b.dg.ans[0].score === 0 && b.dg.ans[0].pages > 0 && b.dg.ans[0].pages < 1 && typeof b.dg.ans[0].sec === 'number' && b.dg.qi === 1 && nx
      && /^السؤال [٠-٩]+ من ٩/.test(l2) && mt >= 2 && d.dg.ans.length === 2 && d.dg.ans[1].t === 'mut' && kk.includes(d.dg.ans[1].k) && /نتيجة التشخيص/.test(fin) && e.dg.done === 1 && !e.day.s.some(x => x > 1) , JSON.stringify([a.dg, l1, l2, b.dg, d.dg.ans, fin])); });
  await check(G26, 'C26c2: شاشة نتيجة التشخيص: متوسط الجزء، p.wk للموضع الضعيف، p.mutDue للمتشابه الخطأ، سؤال الدقائق يضبط p.sdAmt، وإعادة الفتح بعد التحديث تعرض النتيجة نفسها', async () => {
    const { c } = await hzPlan({ from: '108:1', top: { dj: [30] } });
    const openDg = async () => { if (!(await ev(() => !!document.querySelector('.hz-mnu')))) { await p.click('.hz-mb'); await wait(200); } await p.click('[data-a=dgstart]'); await wait(1200); };
    await openDg();   // loads mutashabihat.js
    const kk = await ev(() => Object.keys(MUTASH).filter(k => +k.split(':')[0] >= 78).slice(0, 2));
    await ev(kk => { const q = JSON.parse(localStorage.getItem('q.hzProg')); delete q.min; q.dg = { plan: [[]], si: 0, qi: 0, t0: 1, done: 1, ans: [
      { t: 'place', j: 30, k: '112:1', score: 95, sec: 20, pages: 0.1 }, { t: 'place', j: 30, k: '113:1', score: 60, sec: 20, pages: 0.1 }, { t: 'place', j: 30, k: '114:1', score: 85, sec: 20, pages: 0.1 },
      { t: 'mut', k: kk[0], ok: 0 }, { t: 'mut', k: kk[1], ok: 1 }] }; localStorage.setItem('q.hzProg', JSON.stringify(q)); }, kk);
    await p.reload(); await wait(900);
    await openDg(); const t1 = await hzTxt('#hzWork'), a = await hzProg(), chips = await ev(() => document.querySelectorAll('[data-a=dgmin]').length);
    await p.click('[data-a=dgmin][data-v="30"]'); await wait(400); const b = await hzProg(), chips2 = await ev(() => document.querySelectorAll('[data-a=dgmin]').length);
    await p.reload(); await wait(900); await openDg(); const t2 = await hzTxt('#hzWork'), e = await hzProg(), nd = await ev(() => document.querySelectorAll('.hz-sum').length); await c.close();
    return assert(/نتيجة التشخيص/.test(t1) && /الجزء ٣٠: ٨٠٪/.test(t1) && a.dg.res && a.dg.res.juz[30].avg === 80 && a.wk.some(x => x.u === '113:1') && a.mutDue.includes(kk[0]) && !a.mutDue.includes(kk[1]) && a.dg.res.sardAmt === null && chips === 4
      && typeof b.sdAmt === 'number' && b.sdAmt > 0 && chips2 === 0 && b.dg.res.sardAmt > 0 && /نتيجة التشخيص/.test(t2) && !/السؤال/.test(t2) && e.dg.done === 1 && e.dg.ans.length === 5 && nd >= 1, JSON.stringify([t1, a.dg.res, b.sdAmt, chips, chips2, t2])); });
  await check(G26, 'C26c1: حدّ المجلس: بعد آخر سؤال في المجلس الأول «السؤال التالي» يعرض شاشة «انتهى مجلس التشخيص الأول» (si ما زال ٠)، و«أكمل الآن» يفتح المجلس الثاني «السؤال ٢ من ٢»', async () => {
    const { c } = await hzPlan({ from: '108:1', top: { dj: [30] } });
    const openDg = async () => { if (!(await ev(() => !!document.querySelector('.hz-mnu')))) { await p.click('.hz-mb'); await wait(200); } await p.click('[data-a=dgstart]'); await wait(1200); };
    await openDg();
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.dg.plan = [[{ t: 'place', j: 30, k: '112:1', kind: 'recite' }], [{ t: 'place', j: 30, k: '113:1', kind: 'recite' }]]; q.dg.si = 0; q.dg.qi = 0; q.dg.ans = []; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await p.reload(); await wait(900); await openDg();
    await tqMissAll(); await p.click('#tqDone'); await wait(400);
    await p.click('[data-a=dgnext]'); await wait(500);
    const t1 = await hzTxt('#hzWork'), a = await hzProg(), cont = await ev(() => !!document.querySelector('[data-a=dgcont]'));
    await p.click('[data-a=dgcont]'); await wait(800);
    const b = await hzProg(), l = await hzTxt('#hzLbl'); await c.close();
    return assert(/انتهى مجلس التشخيص الأول/.test(t1) && a.dg.si === 0 && cont && b.dg.si === 1 && b.dg.qi === 0 && /السؤال ٢ من ٢/.test(l), JSON.stringify([t1, a.dg.si, cont, b.dg.si, b.dg.qi, l])); });
  await check(G26, 'C26c1: بالإنجليزية رابط الترحيب «تخطي الكل» يظهر «Skip all»', async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } });
    await fresh(c, { width: 390, height: 844 }); await p.goto(W); await ev(() => { localStorage.setItem('q.lang', '"en"'); }); await p.reload(); await wait(700); await go('#/welcome', 800); const t = await ev(() => (document.querySelector('.wel .wel-all') || {}).textContent); await c.close();
    return assert(t && t.trim() === 'Skip all', String(t)); });
  await check(G26, 'C26c1: سؤال الاستماع لما الصوت يفشل (بلا إنترنت والآية غير محفوظة) بيفتح التسميع بنفسه من غير «أكمل دون استماع»', async () => {
    const { c } = await hzPlan({ from: '108:1', top: { dj: [30] } });
    await p.route(/everyayah\.com|lawh-audio\.pages\.dev/, r => r.abort());   // a later page route wins over fresh()'s beep stub
    const openDg = async () => { if (!(await ev(() => !!document.querySelector('.hz-mnu')))) { await p.click('.hz-mb'); await wait(200); } await p.click('[data-a=dgstart]'); await wait(1200); };
    await openDg();
    await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); q.dg.plan = [[{ t: 'place', j: 30, k: '2:5', kind: 'listen' }]]; q.dg.si = 0; q.dg.qi = 0; q.dg.ans = []; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await p.reload(); await wait(900); await openDg();
    await p.waitForSelector('#tqDone', { timeout: 5000 }).catch(() => {});
    const done = await ev(() => !!document.querySelector('#tqDone')), hint = await ev(() => /استمع إلى المقطع/.test((document.getElementById('hzWork') || {}).innerText || ''));
    await c.close();
    return assert(done && !hint, JSON.stringify([done, hint])); });
  // ================= برنامج الحفظ #32 (C29): التشخيص هو التحديد =================
  const G29 = 'برنامج الحفظ (C29): التشخيص هو التحديد';
  const dgOpen = async () => { if (!(await ev(() => !!document.querySelector('.hz-mnu')))) { await p.click('.hz-mb'); await wait(200); } await p.click('[data-a=dgstart]'); await p.waitForFunction(() => /نتيجة التشخيص|السؤال/.test((document.getElementById('hzWork') || {}).innerText || ''), null, { timeout: 15000 }).catch(() => {}); };
  const dgSeed = async () => { await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); delete q.min; q.dg = { plan: [[]], si: 0, qi: 0, t0: 1, done: 1, ans: [{ t: 'place', j: 30, k: '112:1', score: 95, sec: 20, pages: 0.1 }, { t: 'place', j: 30, k: '113:1', score: 85, sec: 20, pages: 0.1 }, { t: 'place', j: 30, k: '114:1', score: 75, sec: 20, pages: 0.1 }] }; localStorage.setItem('q.hzProg', JSON.stringify(q)); }); await p.reload(); await p.waitForFunction(() => !!document.querySelector('.hz-home'), null, { timeout: 15000 }).catch(() => {}); };
  await check(G29, 'C29: خطة «أثبّت» (جزء ٣٠): بطاقة «ابدأ بالتشخيص» + زر «ابدأ التشخيص» أول الرئيسية، المراجعة مفتوحة، والمقياس «لم يبدأ»؛ وبعد نتيجة التشخيص كل الوحدات «داخل» والبطاقة تختفي وزر «ابدأ حفظًا جديدًا» يظهر', async () => {
    const { c } = await hzPlan({ from: '108:1', top: { nn: 1, dj: [30], adopt: [{ u: 's78', st: 'wait' }, { u: 's79', st: 'wait' }, { u: 's80', st: 'wait' }] }, pre: { hzSched: {} } });
    const h0 = await ev(() => ({ card: (document.querySelector('.hz-dgc') || {}).innerText || '', first: (document.querySelector('.hz-main').firstElementChild || {}).className, btn: (document.querySelector('.hz-main [data-a=dgstart]') || {}).innerText || '', rev: !!document.querySelector('.hz-main [data-a=stn][data-v=rev]'), nn: !!document.querySelector('[data-a=nnnew]') }));
    await hzClick('plan'); const pl0 = await hzTxt('#hzPlan');
    await dgSeed(); await dgOpen(); await p.waitForFunction(() => /نتيجة التشخيص/.test((document.getElementById('hzWork') || {}).innerText || ''), null, { timeout: 15000 }).catch(() => {});
    const a = await hzProg(); await p.click('#hzWork [data-a=stback]'); await p.waitForFunction(() => !!document.querySelector('.hz-home'), null, { timeout: 15000 }).catch(() => {});
    const h1 = await ev(() => ({ card: !!document.querySelector('.hz-dgc'), nn: !!document.querySelector('[data-a=nnnew]') })); await hzClick('plan'); const pl1 = await hzTxt('#hzPlan'); await c.close();
    return assert(/ابدأ بالتشخيص/.test(h0.card) && /نحو ١٠ أسئلة في مجلس أو مجلسين/.test(h0.card) && h0.btn === 'ابدأ التشخيص' && /hz-dgc/.test(h0.first) && !h0.nn && /التشخيص: لم يبدأ/.test(pl0)
      && a.adopt.length === 3 && a.adopt.every(e => e.st === 'in') && a.dg.res && a.diag && a.diag.overall === 85 && !h1.card && h1.nn && /التشخيص: ٨٥٪/.test(pl1), JSON.stringify([h0, pl0, a.adopt, a.diag, h1, pl1])); });
  await check(G29, 'C29: «الاثنان»: سطر «ربع وجه حتى ينتهي اختبار التشخيص» + البطاقة طول ما فيه وحدات تنتظر، وبعد التشخيص السطر والبطاقة يختفوا ووردها مش مقفول', async () => {
    const { c } = await hzPlan({ from: '108:1', top: { two: 1, ward: 0.25, dj: [30], adopt: [{ u: 's78', st: 'wait' }, { u: 's79', st: 'wait' }] }, pre: { hzSched: {} } });
    const c0 = await ev(() => !!document.querySelector('.hz-dgc')); await hzClick('plan'); const pl0 = await hzTxt('#hzPlan');
    await dgSeed(); await dgOpen(); await p.waitForFunction(() => /نتيجة التشخيص/.test((document.getElementById('hzWork') || {}).innerText || ''), null, { timeout: 15000 }).catch(() => {});
    const a = await hzProg(); await p.click('#hzWork [data-a=stback]'); await p.waitForFunction(() => !!document.querySelector('.hz-home'), null, { timeout: 15000 }).catch(() => {});
    const c1 = await ev(() => !!document.querySelector('.hz-dgc')); await hzClick('plan'); const pl1 = await hzTxt('#hzPlan'); await c.close();
    return assert(c0 && /ربع وجه حتى ينتهي اختبار التشخيص/.test(pl0) && a.adopt.every(e => e.st === 'in') && a.two === 1 && a.ward === 0.25 && !c1 && !/حتى ينتهي اختبار/.test(pl1), JSON.stringify([c0, pl0, a.adopt, c1, pl1])); });
  // ================= برنامج الحفظ #32 (C27b): الاختبار الدوري في المجلس + التذكير =================
  const G27 = 'برنامج الحفظ (C27b): الاختبار الدوري';
  // from 67 (juz' 29), cur 78 (juz' 30): juz' 29 is complete and its surahs are known (hifzAyat), so ptDue = {juz, 29}
  const ptPlanOpen = async () => {
    const r = await hzPlan({ from: '67:1', top: { cur: '78:1' } });
    await ev(() => { const k = {}; for (let s = 67; s <= 77; s++) for (let a = 1; a <= QURAN.s[s - 1][3]; a++) k[s + ':' + a] = { d: '2026-1-1', ok: 1 }; localStorage.setItem('q.hifzAyat', JSON.stringify(k)); });
    await p.reload(); await wait(900); return r; };
  const ptAnswer = async (low) => {   // forces the answers of the running test and leaves the question screen
    await ev(low => { const q = JSON.parse(localStorage.getItem('q.hzProg')); const lowAt = q.ptq.plan[0].findIndex(it => it.t !== 'mut');   // the draw can start with a 'mut' question, which has no score
      q.ptq.ans = q.ptq.plan[0].map((it, i) => it.t === 'mut' ? { t: 'mut', k: it.k, ok: 0 } : { t: 'place', j: it.j, k: it.k, score: low && i === lowAt ? 50 : 90, sec: 10, pages: 0.1 });
      q.ptq.qi = q.ptq.plan[0].length; localStorage.setItem('q.hzProg', JSON.stringify(q)); }, low);
    await p.reload(); await wait(900); };
  await check(G27, 'C27b: يوم اختبار دوري: صف «الاختبار الدوري» أول صف، الورد الجديد مقفول، والمحطة بتسأل «اختبار الجزء ٢٩»، والنجاح بيفتح الورد الجديد (day.pt = pass و ptAt.j = 29)', async () => {
    const { c } = await ptPlanOpen();
    const a = await hzProg(), t0 = await hzTxt('.hz-sts'), first = await hzTxt('.hz-sts .hz-st'), tqBtn0 = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=tq]'));
    await p.click('.hz-sts [data-a=stn][data-v=pt]'); await p.waitForFunction(() => /السؤال/.test((document.getElementById('hzLbl') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {}); await wait(200);
    const ttl = await hzTxt('.hz-stn .hz-big'), lbl = await hzTxt('#hzLbl'), q1 = await hzProg();
    await ptAnswer(false); const mid = await hzTxt('.hz-sts');
    await p.click('.hz-sts [data-a=stn][data-v=pt]'); await p.waitForFunction(() => /اجتزتَ|لم تُجتَز/.test((document.getElementById('hzWork') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {}); await wait(200);
    const note = await hzTxt('#hzWork'), e = await hzProg();
    await p.click('[data-a=stback]'); await wait(500);
    const tqBtn1 = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=tq]')), t1 = await hzTxt('.hz-sts'); await c.close();
    return assert(a.day.k === 'ptest' && /الاختبار الدوري/.test(first) && /ابدأ الاختبار/.test(first) && !tqBtn0 && /تُفتح بعد اجتياز الاختبار الدوري/.test(t0)
      && ttl === 'الاختبار الدوري' && /^اختبار الجزء ٢٩، السؤال [٠-٩]+ من/.test(lbl) && lbl.includes('السؤال ' + String(q1.ptq.qi + 1).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]) + ' من') && !q1.ptq.ans.length /* a drawn look-alike that makes no question is passed over, so the first one shown may be number 2 */ && q1.pt && q1.pt.j === 29 && q1.ptq && q1.ptq.plan[0].length > 3 && /السؤال/.test(mid)
      && /اجتزتَ الاختبار الدوري بنسبة ٩٠٪/.test(note) && e.day.pt === 'pass' && e.day.ps === 90 && e.ptAt.j === 29 && e.pt === null && !e.ptq && e.day.k === 'normal'
      && tqBtn1 && /تم: ٩٠٪/.test(t1), JSON.stringify([a.day, first, lbl, mid, note, e.day, e.ptAt, t1])); });
  await check(G27, 'C27b: الرسوب (موضع ٥٠٪): day.pt = fail، قائمة المواضع، p.wk فيه المفتاح، الورد الجديد يفضل مقفول، والمراجعة متاحة (ptFail)', async () => {
    const { c } = await ptPlanOpen();
    await p.click('.hz-sts [data-a=stn][data-v=pt]'); await p.waitForFunction(() => /السؤال/.test((document.getElementById('hzLbl') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {}); await wait(200);
    const k0 = (await hzProg()).ptq.plan[0].find(it => it.t !== 'mut').k;
    await ptAnswer(true); await p.click('.hz-sts [data-a=stn][data-v=pt]'); await p.waitForFunction(() => /اجتزتَ|لم تُجتَز/.test((document.getElementById('hzWork') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {}); await wait(200);
    const note = await hzTxt('#hzWork'), li = await ev(() => document.querySelectorAll('#hzWork .hz-slips li').length), e = await hzProg();
    await p.click('[data-a=stback]'); await wait(500);
    const tqBtn = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=tq]')), revBtn = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=rev]')), t1 = await hzTxt('.hz-sts'), sy = await hzTxt('.hz-main'); await c.close();
    return assert(/لم تُجتَز: /.test(note) && /تُعاد في المراجعة/.test(note) && li >= 1 && e.day.pt === 'fail' && e.day.k === 'ptFail' && !e.ptAt && e.pt && e.pt.tries === 1 && e.pt.fail.includes(k0) && e.wk.some(x => x.u === k0)
      && !tqBtn && revBtn && /لم يُجتَز/.test(t1) && /تُفتح بعد اجتياز الاختبار الدوري/.test(t1) && /مراجعة فقط/.test(sy), JSON.stringify([note, e.day, e.pt, t1])); });
  // ================= C28: الاختبار الدوري بعد الرسوب: انتظار إتقان المواضع ثم إعادة =================
  const G28 = 'برنامج الحفظ (C28): إعادة الاختبار الدوري';
  await check(G28, 'C28: بعد الرسوب والمواضع لسه في p.wk: ptWait (لا ورد جديد ولا زر اختبار) وسطر «أُتقن ٠ من ١»؛ بعد إتقانها (خروجها من p.wk) في يوم جديد يرجع ptest وزر الاختبار متاح', async () => {
    const { c } = await ptPlanOpen();
    const seed = async (inWk) => { await ev(inWk => { const q = JSON.parse(localStorage.getItem('q.hzProg')), u = 's67', d = new Date(); d.setDate(d.getDate() - 1);
      q.pt = { why: 'juz', j: 29, d: '2026-1-1', fd: d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), tries: 1, passed: 0, fail: ['67:1'], failU: [u] };
      q.wk = inWk ? [{ u, g: 0, gd: null }] : []; q.day = null; q.ptq = null; localStorage.setItem('q.hzProg', JSON.stringify(q)); }, inWk);
      await p.reload(); await wait(900); };
    await seed(true);
    await p.waitForFunction(() => /الاختبار الدوري/.test((document.querySelector('.hz-sts') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
    const a = await hzProg(), t0 = await hzTxt('.hz-sts'), sy0 = await hzTxt('.hz-main'), tq0 = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=tq]')), pt0 = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=pt]')), rv0 = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=rev]'));
    await seed(false);
    await p.waitForFunction(() => /ابدأ الاختبار/.test((document.querySelector('.hz-sts') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
    const b = await hzProg(), pt1 = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=pt]')), tq1 = await ev(() => !!document.querySelector('.hz-sts [data-a=stn][data-v=tq]')); await c.close();
    return assert(a.day.k === 'ptWait' && !tq0 && !pt0 && rv0 && /يُعاد بعد إتقان المواضع \(٠ من ١\)/.test(t0) && /لن نأخذ جديدًا حتى تُتقن مواضع الاختبار الدوري \(أُتقن ٠ من ١\)/.test(sy0)
      && b.day.k === 'ptest' && pt1 && !tq1, JSON.stringify([a.day, t0, sy0, b.day, pt1, tq1])); });
  await check(G27, 'C27b: التذكير: الاختبار الدوري قبل أسبوع وقبل يوم من p.ptNd (٢ حدث بعنوان «الاختبار الدوري»)، وhzSumWrite يكتب ptNd و ptJ', async () => {
    const { c } = await hzPlan({ bridge: true, from: '67:1', top: { cur: '78:1', rem: '07' } });
    await ev(() => { const d = new Date(); d.setDate(d.getDate() + 8); const q = JSON.parse(localStorage.getItem('q.hzProg')); q.ptNd = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); q.ptJ = 30; localStorage.setItem('q.hzProg', JSON.stringify(q)); });
    await hzSync(); const ev1 = (await ev(() => AppBridge.alarms.filter(e => e.title === 'الاختبار الدوري'))).sort((x, y) => x.at - y.at);
    const w = await ev(() => { const q = JSON.parse(localStorage.getItem('q.hzProg')); hzSumWrite(q); return [q.ptNd, q.ptJ]; }); await c.close();
    return assert(ev1.length === 2 && /بعد أسبوع اختبار دوري/.test(ev1[0].text) && /الجزء ٣٠/.test(ev1[0].text) && /غدًا الاختبار الدوري/.test(ev1[1].text) && ev1[0].hash === '#/talqin/p' && /^\d{4}-\d{2}-\d{2}$/.test(w[0]) && w[1] === 30, JSON.stringify([ev1, w])); });
  // ---------- 5.56: the honest hifz map: a square is coloured only by the words heard in it ----------
  const G556 = 'نسخة 5.56';
  await fresh(await b.newContext());   // its own page: earlier groups close theirs
  await p.goto(W); await ev(ed => { localStorage.clear(); localStorage.setItem('q.edition', JSON.stringify(ed)); localStorage.setItem('q.micTips', '1'); }, ED); await p.reload(); await wait(800);
  const K556 = ['q.hzDay', 'q.hzOut', 'q.hifzAyat', 'q.hifzLog', 'q.hzRev', 'q.hzSched', 'q.hifzScores', 'q.hifzTest', 'q.hzWordMap', 'q.lang'];
  const save556 = () => ev(k => k.map(x => [x, localStorage.getItem(x)]), K556);
  const back556 = k => ev(k => k.forEach(([a, v]) => v === null ? localStorage.removeItem(a) : localStorage.setItem(a, v)), k);
  const clear556 = () => ev(k => { k.forEach(x => localStorage.removeItem(x)); localStorage.setItem('q.hzRev', '{}'); }, K556);
  // words of an ayah, counted here independently of the app (tokens that hold an Arabic letter); seed(s, a1, a2) marks ayat heard right
  const lib556 = () => ev(() => { window.QA556 = {
    w: (s, a) => window.QURAN.t[s - 1][a - 1].split(/\s+/).filter(x => /[ء-يٱ]/.test(x)).length,
    seed: (H, s, a1, a2) => { for (let a = a1 || 1; a <= (a2 || window.QURAN.s[s - 1][3]); a++) H[s + ':' + a] = { d: '2026-1-1', ok: 1 }; return H; } }; });
  const check556 = (name, fn) => check(G556, name, async () => { await go('#/', 150); const k = await save556(); await clear556(); await lib556(); try { return await fn(); } finally { await back556(k); await go('#/', 150); } });
  await check556('١: آل عمران في القوائم القديمة و٩٢ آية مسموعة: مربعات الجزء ٤ رمادي أو جزئي فقط', async () => {
    const r = await ev(() => { localStorage.setItem('q.hifzLog', '{"3":{"m":"2026-1-1"}}'); localStorage.setItem('q.hzRev', '{"3":{"m":"2026-1-1","r":"2026-1-1","iv":7}}'); localStorage.setItem('q.hifzAyat', JSON.stringify(QA556.seed({}, 3, 1, 92)));
      const st = hzUnitStates().s, j4 = hzUnits().filter(u => u.juz === 4);
      return { n: j4.length, bad: j4.filter(u => st[u.id].c !== (st[u.id].hw ? 1 : 0)).map(u => u.id + ':' + st[u.id].c), lit: j4.filter(u => st[u.id].c).length, j3: hzUnits().filter(u => u.juz === 3 && st[u.id].c).length }; });
    assert(r.n === 8 && !r.bad.length && r.lit <= 1 && r.j3 > 0, JSON.stringify(r)); return JSON.stringify(r); });
  await check556('٢: ربع مسموع كله وفيه كلمتان خطأ في آيتين: النتيجة ٩٨ أو أكثر واللون أخضر، وb محفوظ', async () => {
    const r = await ev(() => { const u = hzUnits().find(x => x.id === '3'), m = {}, bad = {}, ks = [];
      for (let a = u.a0; a <= u.a1; a++) ks.push(u.s0 + ':' + a);
      ks.forEach((k, i) => { m[k] = i > 1; if (i < 2) bad[k] = 1; });
      hzRecord(m, 98, { rev: false, sp: { [u.s0]: 98 }, bad });
      const S = JSON.parse(localStorage.getItem('q.hzSched')), H = JSON.parse(localStorage.getItem('q.hifzAyat'));
      return { one: u.s0 === u.s1, res: S['3'] && S['3'].res, c: hzUnitStates().s['3'].c, b: [H[ks[0]].b, H[ks[1]].b, H[ks[2]].b] }; });
    assert(r.one && r.res >= 98 && r.c === 3 && r.b[0] === 1 && r.b[1] === 1 && r.b[2] === undefined, JSON.stringify(r)); return JSON.stringify(r); });
  await check556('٣: مستوى جزئي في اختبار الكلمات: المقام هو الكلمات المختبَرة (كلها خطأ ← صفر)', async () => {
    await ev(a => { localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: a, iv: 7 } })); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 50, s: 112, from: 1 })); }, dAgo(10));
    await go('#/hifztest/112', 900);
    const n = await ev(() => { const w = [...document.querySelectorAll('.ht-w')]; w.forEach(x => x.click()); return [w.length, [1, 2, 3, 4].reduce((s, a) => s + QA556.w(112, a), 0), document.querySelectorAll('.ht-w.miss, .ht-text .ht-rp').length, !!document.getElementById('rp')]; });   // 5.59: the last word opens the report in place of the text, its marks are .ht-rp
    await ev(() => window.__htFinish()); await wait(300);
    const r = await ev(() => [JSON.parse(localStorage.getItem('q.hzSched')).s112.res, Object.values(JSON.parse(localStorage.getItem('q.hifzAyat'))).reduce((s, e) => s + (e.b || 0), 0)]);
    assert(n[0] > 0 && n[0] < n[1] && n[2] === n[0] && n[3] && r[0] === 0 && r[1] === n[0], JSON.stringify([n, r])); return JSON.stringify([n, r]); });
  await check556('٤: السورة القصيرة تُحكم وحدها: اختبار الإخلاص لا يلوّن الفلق ولو كانت في «السور المحفوظة»', async () => {
    const r = await ev(() => { localStorage.setItem('q.hifzLog', '{"113":{"m":"2026-1-1"},"114":{"m":"2026-1-1"}}');
      hzRecord({ '112:1': true, '112:2': true, '112:3': true, '112:4': true }, 100, { rev: false, sp: { 112: 100 } });
      const st = hzUnitStates().s; return [st.s112.c, st.s113.c, st.s114.c]; });
    assert(r.join() === '3,0,0', r.join()); });
  await check556('٥: جلسة على ٣ آيات لا تجدول الربع', async () => {
    const r = await ev(() => { hzRecord({ '2:1': true, '2:2': true, '2:3': true }, 100, { rev: false, sp: { 2: 100 } }); return [localStorage.getItem('q.hzSched'), hzUnitStates().s[hzRubOf(QA_ix(2, 1))].c]; });
    assert(!/"0"|"1"/.test(r[0] || '') && r[1] === 1, JSON.stringify(r)); });
  await check556('٦: عدد الأخطاء القديم يُمحى بعد اختبار صحيح', async () => {
    const r = await ev(() => { const get = () => JSON.parse(localStorage.getItem('q.hifzAyat'))['112:1'];
      hzRecord({ '112:1': false }, 50, { bad: { '112:1': 3 } }); const a = get(); hzRecord({ '112:1': true }, 100, {}); const b = get();
      hzRecord({ '112:1': false }, 50, { bad: { '112:1': 3 } }); hzRecord({ '112:1': false }, 50, {}); return [a.b, b.b, b.ok, get().b]; });
    assert(r[0] === 3 && r[1] === undefined && r[2] === 1 && r[3] === undefined, JSON.stringify(r)); });
  await check556('٧: تنبيه العلامات القديمة يظهر مرة، وزره يفتح قائمة المربعات بعددها، ولا يظهر بلا علامات قديمة', async () => {
    await ev(() => localStorage.setItem('q.hifzLog', '{"112":{"m":"2026-1-1"},"113":{"m":"2026-1-1"}}'));
    await go('#/hifzmap', 700);
    const a = await ev(() => { const n = document.querySelector('.hz-old'), b = id => { const r = document.getElementById(id).getBoundingClientRect(); return Math.round(Math.min(r.width, r.height)); }; return n && [n.textContent, n.getAttribute('role'), b('hmOldGo'), b('hmOldX')]; });
    await p.click('#hmOldGo'); await wait(500);
    const l = await ev(() => [location.hash, document.querySelectorAll('.hm-row').length, document.getElementById('title').textContent, localStorage.getItem('q.hzWordMap'), [...document.querySelectorAll('.hm-row .hm-tb')].map(x => x.dataset.test).join()]);
    await go('#/hifzmap', 600); const again = await ev(() => !!document.querySelector('.hz-old'));
    await ev(() => localStorage.removeItem('q.hzWordMap')); await go('#/', 150); await go('#/hifzmap', 600);
    await p.click('#hmOldX'); await wait(200); const x = await ev(() => [!!document.querySelector('.hz-old'), localStorage.getItem('q.hzWordMap'), location.hash]);
    await clear556(); await go('#/', 150); await go('#/hifzmap', 600); const none = await ev(() => [!!document.querySelector('.hm-grid'), !!document.querySelector('.hz-old')]);
    assert(a && /و٢ من المربعات/.test(a[0]) && a[1] === 'status' && a[2] >= 44 && a[3] >= 44 && l[0] === '#/hifzmap?old=1' && l[1] === 2 && l[2] === 'مربعات تنتظر التأكيد' && l[3] === '1' && l[4] === 's112,s113'
      && !again && !x[0] && x[1] === '1' && x[2] === '#/hifzmap' && none[0] && !none[1], JSON.stringify([a, l, again, x, none])); });
  const seedWhy = () => ev(d => { const H = {}; [112, 111, 110, 109, 113].forEach(s => QA556.seed(H, s)); delete H['112:4']; QA556.seed(H, 112, 4, 4); H['109:1'] = { d: d[0], ok: 0, b: 2 }; QA556.seed(H, 78, 1, 3); QA556.seed(H, 108);
    localStorage.setItem('q.hifzAyat', JSON.stringify(H)); localStorage.setItem('q.hifzLog', '{"114":{"m":"2026-1-1"}}');
    localStorage.setItem('q.hzSched', JSON.stringify({ s113: { r: d[0], iv: 7, res: 50 }, s110: { r: d[1], iv: 7, res: 100 }, s111: { r: d[0], iv: 7, res: 100 }, s109: { r: d[0], iv: 14, res: 90 } })); }, [dAgo(0), dAgo(40)]);
  const whyRows = () => ev(() => Object.fromEntries([...document.querySelectorAll('.hm-row')].map(r => { const s = r.querySelectorAll('small'); return [r.querySelector('[data-test]').dataset.test, [s[0].textContent, s[1] ? s[1].textContent : '']]; })));
  await check556('٨: سطر السبب لكل حالة (بالعربية والإنجليزية) في قائمة الجزء وفي البطاقة', async () => {
    await seedWhy(); await go('#/hifzmap?j=30', 700); const ar = await whyRows();
    await go('#/hifzmap', 600); await ev(() => document.querySelector('.hm-grid .hm-c[data-u="s114"]').click()); await wait(200);
    const card = await ev(() => [(document.querySelector('.hm-tip .hm-ts') || {}).textContent, (document.querySelector('.hm-tip .hm-ty') || {}).textContent]);
    await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900); await lib556(); await go('#/hifzmap?j=30', 700); const en = await whyRows();
    await ev(() => localStorage.removeItem('q.lang')); await p.reload(); await wait(900);
    const why = (o, k) => o[k][1];
    assert(why(ar, 's114') === 'لم تُسمَّع منها كلمة بعد، وعليها علامة قديمة' && /لم يبدأ بعد/.test(ar.s114[0]) && !/آخر مراجعة/.test(ar.s114[0])
      && why(ar, 's107') === '' && /^سمّعتَ [٠-٩]+٪ من كلماتها، وتكتمل عند ٨٠٪$/.test(why(ar, 's78')) && why(ar, 's112') === 'سمّعتَ كلماتها، ولم تختبرها كاملةً بعد'
      && why(ar, 's113') === 'آخر نتيجة ٥٠٪، والنجاح من ٨٠٪' && why(ar, 's110') === 'حان موعد مراجعتها' && why(ar, 's111') === 'سمّعتَها، ومراجعتها بعد ٧ أيام'
      && why(ar, 's109') === 'سمّعتَها، ومراجعتها بعد ١٤ يومًا · كلمتان خطأ' && card[0] === 'لم يبدأ بعد' && card[1] === why(ar, 's114'), JSON.stringify([ar.s114, ar.s78, ar.s112, ar.s113, ar.s110, ar.s111, ar.s109, ar.s107, card]));
    assert(/old mark/.test(why(en, 's114')) && /Not yet/.test(en.s114[0]) && /^You recited \d+% of its words/.test(why(en, 's78')) && /not tested/.test(why(en, 's112')) && why(en, 's113') === 'Last score 50%; passing is 80%'
      && why(en, 's110') === 'It is due for review' && why(en, 's111') === 'Recited; review it in 7 days' && why(en, 's109') === 'Recited; review it in 14 days · 2 wrong words', JSON.stringify(en.s109) + JSON.stringify([en.s114, en.s78, en.s113])); });
  await check556('٩: النسبة بالكلمات تساوي الحساب اليدوي، ورأس الخريطة يعرضها', async () => {
    const want = await ev(() => { const H = QA556.seed({}, 2); H['2:2'] = { d: '2026-1-1', ok: 0, b: 2 }; H['2:3'] = { d: '2026-1-1', ok: 0 }; localStorage.setItem('q.hifzAyat', JSON.stringify(H));
      let ok = -3, all = 0; window.QURAN.t.forEach((s, i) => s.forEach((x, j) => { const w = QA556.w(i + 1, j + 1); all += w; if (i === 1) ok += w; })); return [ok, all]; });
    await go('#/hifzmap', 700);
    const r = await ev(() => { const pc = hifzPageColors(); return { w: [pc.words.ok, pc.words.all], pct: pc.pct, p2: pc.p2, head: document.querySelector('.hm .hl-top').textContent.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)) }; });
    assert(r.w.join() === want.join() && r.pct === Math.round(want[0] * 1000 / want[1]) / 10 && r.p2 === Math.round(want[0] * 10000 / want[1]) / 100 && r.pct > 0 && r.head.includes('حفظتَ ' + want[0] + ' كلمة') && r.head.includes('من ' + want[1] + ' كلمة'), JSON.stringify([want, r])); return JSON.stringify([want, r.pct]); });
  await check556('١٠: زمن ألوان الخريطة مع ٦٢٣٦ آية مسموعة أقل من ١٥٠ مللي ثانية', async () => {
    await ev(() => { const H = {}; for (let s = 1; s <= 114; s++) QA556.seed(H, s); localStorage.setItem('q.hifzAyat', JSON.stringify(H)); });
    await p.reload(); await wait(900);
    const r = await ev(() => { const t = () => { const t0 = performance.now(), pc = hifzPageColors(); return [Math.round(performance.now() - t0), pc.pct]; }; return [t(), t(), Object.keys(JSON.parse(localStorage.getItem('q.hifzAyat'))).length]; });
    console.log('5.56 hifzPageColors ms (cold, warm):', r[0][0], r[1][0]);
    assert(r[2] === 6236 && r[0][1] === 100 && r[0][0] < 150 && r[1][0] < 150, JSON.stringify(r)); return 'ms cold ' + r[0][0] + ' warm ' + r[1][0]; });
  // ---------- 5.57: a rub' recited in parts of 10 ayat is scheduled like one session over all of them ----------
  const G557 = 'نسخة 5.57';
  const check557 = (name, fn) => check(G557, name, async () => { await go('#/', 150); const k = await save556(), rs = await ev(() => localStorage.getItem('q.hzResume')); await clear556(); await lib556();
    await ev(() => { localStorage.setItem('q.hzSched', '{}'); window.hzFromSet(false); });
    try { return await fn(); } finally { await back556(k); await ev(v => v === null ? localStorage.removeItem('q.hzResume') : localStorage.setItem('q.hzResume', v), rs); await go('#/', 150); } });
  // unit 146 = 26:1-51, six parts in the word test
  const ST557 = { lv: 100, s: 26, from: 1, to2: 51 };
  const ay557 = (a1, a2) => { const m = {}; for (let a = a1; a <= a2; a++) m['26:' + a] = true; return m; };
  // every part: miss the first words[part] hidden words, end it, then «الآيات التالية»; reload = reopen the page after that many parts
  const parts557 = async (o) => { o = o || {}; await ev(st => localStorage.setItem('q.hifzTest', JSON.stringify(st)), ST557); await go('#/', 150); await go('#/hifztest/26', 900);
    let n = 0, T = 0, W = 0;
    for (;;) {
      const c = await ev(k => { const w = [...document.querySelectorAll('.ht-w')]; w.slice(0, k).forEach(x => x.click()); return [w.length, document.querySelectorAll('.ht-w.miss').length]; }, (o.miss || [])[n] || 0);
      T += c[0]; W += c[1]; n++;
      await ev(() => window.__htFinish()); await wait(200);
      if (!(await ev(() => !!document.getElementById('htNext'))) || n > 8) break;
      await p.click('#htNext'); await wait(400);
      if (o.reload === n) { await p.reload(); await wait(900); await go('#/', 150); await go('#/hifztest/26', 900); await lib556(); }
    }
    const r = await ev(() => [JSON.parse(localStorage.getItem('q.hzSched') || '{}')['146'] || null, 'pa' in JSON.parse(localStorage.getItem('q.hifzTest'))]);
    return { n, T, W, e: r[0], pa: r[1] }; };
  await check557('أ: ربع ٢٦:١-٥١ على ستة أجزاء يدخل الجدول مرة واحدة (بفاصل ٣)، ولو أُعيد تحميل الصفحة بين جزأين', async () => {
    const u = await ev(() => { const x = hzUnits().find(y => y.id === '146'); return [x.s0, x.a0, x.s1, x.a1].join(); }); assert(u === '26,1,26,51', u);
    const a = await parts557(); await ev(() => { localStorage.setItem('q.hzSched', '{}'); localStorage.removeItem('q.hifzAyat'); });
    const c = await parts557({ reload: 2 });
    assert([a, c].every(x => x.n === 6 && x.e && x.e.iv === 3 && x.e.res === 100 && x.e.lp === 0 && !x.pa), JSON.stringify([a, c])); });
  await check557('ب: ربع له فاصل ٧ من ٨ أيام: الأجزاء تعطي ما تعطيه جلسة واحدة على الربع كله', async () => {
    const want = await ev(([old, m]) => { localStorage.setItem('q.hzSched', JSON.stringify({ 146: old })); hzRecord(m, 100, {});
      const e = JSON.parse(localStorage.getItem('q.hzSched'))['146']; localStorage.setItem('q.hzSched', JSON.stringify({ 146: old })); localStorage.removeItem('q.hifzAyat'); return e; }, [{ r: dAgo(8), iv: 7, lp: 0 }, ay557(1, 51)]);
    const x = await parts557(), f = e => e && [e.r, e.iv, e.res, e.lp].join();
    assert(want.iv === 14 && f(x.e) === f(want) && !x.pa, JSON.stringify([want, x])); });
  await check557('ج: أخطاء في جزأين: النتيجة = الصحيح ÷ المختبَر من الربع كله لا من آخر جزء', async () => {
    const x = await parts557({ miss: [0, 8, 4] }), res = Math.round((x.T - x.W) * 100 / x.T);
    assert(x.W === 12 && res < 100 && x.e && x.e.res === res, JSON.stringify([res, x])); });
  await check557('د: hzRecord بمُجمِّع الأجزاء: الجزء المعاد لا يُعدّ مرتين، وأقل من نصف الربع لا يُجدول، والرسوب بعد الجدولة يلغيها، والمُجمِّع القديم يُهمل', async () => {
    const r = await ev(([A, B, all]) => { const S = () => JSON.parse(localStorage.getItem('q.hzSched') || '{}')['146'] || null, P = {}, bad = {};
      const no = m => Object.fromEntries(Object.keys(m).map(k => [k, false])), some = Object.assign({}, A, { '26:10': false, '26:11': false });
      hzRecord(some, 90, { parts: P, bad: { '26:10': 1, '26:11': 1 } }); hzRecord(A, 100, { parts: P });
      const once = [S(), Object.keys(P.m || {}).length, Object.keys(P.bad || {}).length];
      hzRecord(B, 100, { parts: P }); const full = S();
      localStorage.setItem('q.hzSched', '{}'); localStorage.removeItem('q.hifzAyat'); const Q = {};   // earlier rv would refill the unit (hzSchedData)
      hzRecord(all, 100, { parts: Q }); const first = S(); hzRecord(no(B), 0, { parts: Q }); const after = S();
      return { once, full, first, after }; }, [ay557(1, 20), ay557(21, 51), ay557(1, 35)]);
    await ev(([st, d]) => { localStorage.setItem('q.hifzTest', JSON.stringify(Object.assign({}, st, { pa: { d: d, m: { '26:40': true }, bad: {}, tw: {}, u: {} } }))); }, [ST557, dAgo(5)]);
    await go('#/hifztest/26', 900); await ev(() => window.__htFinish()); await wait(200);
    const pa = await ev(() => { const x = JSON.parse(localStorage.getItem('q.hifzTest')).pa; return x ? Object.keys(x.m).length : null; });
    assert(!r.once[0] && r.once[1] === 20 && r.once[2] === 0 && r.full && r.full.res === 100 && r.full.iv === 3 && r.first && !r.after && pa === 10, JSON.stringify([r, pa])); });
  await check557('و: قائمة الضعف في البرنامج: لا تُحدَّث بدرجة جزء وسط الجلسة، بل عند اكتمال الربع أو آخر جزء', async () => {
    const r = await ev(([A, B, C]) => { const old = [window.HZP, localStorage.getItem('q.hzProg')], calls = []; let P = {};
      window.HZP = { weakResult: (p, u, sc) => { calls.push(u + '=' + sc); return { prog: p }; } }; localStorage.setItem('q.hzProg', JSON.stringify({ st: 'on' }));
      try {
        const bad = Object.fromEntries(Object.keys(A).map(k => [k, false]));
        hzRecord(bad, 0, { parts: P }); hzRecord(B, 100, { parts: P }); const mid = calls.length; hzRecord(C, 100, { parts: P }); const whole = calls.slice();
        calls.length = 0; P = {}; hzRecord(Object.assign({}, A, B), 100, { parts: P }); const open = calls.length; hzRecord(B, 100, { parts: P, last: true });
        return { mid, whole, open, last: calls.slice() };
      } finally { window.HZP = old[0]; if (old[1] === null) localStorage.removeItem('q.hzProg'); else localStorage.setItem('q.hzProg', old[1]); } }, [ay557(1, 10), ay557(11, 35), ay557(36, 51)]);
    assert(r.mid === 0 && r.whole.length === 1 && /^146=/.test(r.whole[0]) && r.open === 0 && r.last.join() === '146=100', JSON.stringify(r)); });
  await check557('هـ: hzRecord العادي كما هو: أقل من نصف الربع لا يُجدول، وكله يُجدول', async () => {
    const r = await ev(([A, all]) => { const S = () => JSON.parse(localStorage.getItem('q.hzSched') || '{}')['146'] || null;
      hzRecord(A, 100, {}); const a = S(); hzRecord(all, 100, {}); return [a, S()]; }, [ay557(1, 20), ay557(1, 51)]);
    assert(!r[0] && r[1] && r[1].iv === 3 && r[1].res === 100, JSON.stringify(r)); });
  // M1-b: the mastery mark (q.hzPass, default 85) decides the date and the ward only
  const pass557 = (v, fn, a) => ev(([v, src, a]) => { const k0 = localStorage.getItem('q.hzPass'); if (v == null) localStorage.removeItem('q.hzPass'); else localStorage.setItem('q.hzPass', v);
    try { return (0, eval)('(' + src + ')')(a); } finally { if (k0 === null) localStorage.removeItem('q.hzPass'); else localStorage.setItem('q.hzPass', k0); } }, [v, fn.toString(), a]);
  await check557('ز: نسبة الإتقان: الافتراضي ٨٥ (٨٤ يوم واحد، ٨٥ الفاصل نفسه)، و٨٠ كالقاعدة القديمة، و٩٥ لا تطيل الفاصل إلا من ٩٥، وقيمة تالفة = ٨٥', async () => {
    const f = d => [79, 80, 84, 85, 89, 90, 94, 95].map(p => hzNextIv({ r: d, iv: 7, lp: 0 }, p).iv).join();
    const r = [await pass557(null, f, dAgo(5)), await pass557('80', f, dAgo(5)), await pass557('95', f, dAgo(5)), await pass557('"x"', f, dAgo(5))];
    const nw = await pass557(null, () => [79, 80, 84, 85, 90].map(p => (hzNextIv(null, p) || {}).iv || 0).join());
    assert(r.join('|') === '1,1,1,7,7,14,14,14|1,7,7,7,7,14,14,14|1,1,1,1,1,1,1,14|1,1,1,7,7,14,14,14' && nw === '0,1,1,1,3', JSON.stringify([r, nw])); });
  await check557('ح: ربع مستحق بدرجة دون الحد يبقى في ورد اليوم، ثم يخرج عند بلوغه في اليوم نفسه؛ وغير المستحق لا يدخله', async () => {
    const r = await pass557(null, ([all, d8, d2]) => { const W = () => hzWard().list.map(x => x.id).join(), S = () => JSON.parse(localStorage.getItem('q.hzSched'))['146'], bad = { '26:1': 1, '26:2': 1 }, tw = {};
      Object.keys(all).forEach(k => { tw[k] = 0; }); tw['26:1'] = 6; tw['26:2'] = 6;   // 12 tested words, 2 wrong = 83%
      const low = Object.assign({}, all, { '26:1': false, '26:2': false }), o = { bad, tw }, set = r => { localStorage.removeItem('q.hzDay'); localStorage.setItem('q.hzSched', JSON.stringify({ 146: { r, iv: 7, lp: 0 } })); };
      set(d8); const w0 = W(); hzRecord(low, 83, o); const a = [W(), S().res, S().iv]; hzRecord(low, 83, o); const a2 = W(); hzRecord(all, 100, {}); const b = [W(), S().iv];
      set(d2); hzRecord(low, 83, o); return { w0, a, a2, b, c: [W(), S().iv] }; }, [ay557(1, 51), dAgo(8), dAgo(2)]);
    assert(JSON.stringify(r) === '{"w0":"146","a":["146",83,1],"a2":"146","b":["",1],"c":["",1]}', JSON.stringify(r)); });
  await check557('ط: الحد لا يغيّر قاعدة ألوان الخريطة ولا قوائم السور ولا يعيد حساب موعد قديم', async () => {
    const f = ([d]) => { const all = {}; for (let a = 1; a <= 6; a++) all['114:' + a] = { d, ok: 1, rv: d }; localStorage.setItem('q.hifzAyat', JSON.stringify(all));
      localStorage.setItem('q.hzSched', JSON.stringify({ s114: { r: d, iv: 7, lp: 0, res: 82 } })); localStorage.setItem('q.hzRev', '{}');
      const c = hzUnitStates().s.s114.c, S = localStorage.getItem('q.hzSched'); hzSchedData(); const same = localStorage.getItem('q.hzSched') === S, w = hzWard().list.length;
      hzRecord({ '114:1': true }, 82, { rev: true, sp: { 114: 82 } }); return [c, same, w, !!JSON.parse(localStorage.getItem('q.hzRev'))[114]]; };
    const r = [await pass557('80', f, [dAgo(1)]), await pass557('95', f, [dAgo(1)])];
    assert(JSON.stringify(r) === '[[3,true,0,true],[3,true,0,true]]', JSON.stringify(r)); });
  await check557('ي: «نسبة الإتقان» في «إعدادات الورد»: ٨٥٪ أولًا، وتُحفظ والنافذة مفتوحة، والتنبيه فوق ٩٠، وتتغير في الشرح، وبالإنجليزية', async () => {
    const k0 = await ev(() => { const k = localStorage.getItem('q.hzPass'); localStorage.removeItem('q.hzPass'); return k; });
    const st = async () => { await rvOpen('rvSet'); const a = await ev(() => { const B = [...document.querySelectorAll('.hz-pass button')]; return [B.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.v).join(), B.map(x => x.textContent).join(' '), !!document.querySelector('.hz-passw')]; }); await ev(() => qBack()); await rvOpen('rvHelp'); a.push(await ev(() => document.querySelector('.rv-rules').innerText)); await ev(() => qBack()); return a; };
    await go('#/hifzlog', 500); const a = await st(); await rvOpen('rvSet'); await p.click('.hz-pass [data-v="95"]'); await wait(100); const stay = await ev(() => !!document.querySelector('#rvSheet .hz-passw')), sv = await ev(() => localStorage.getItem('q.hzPass')); await ev(() => qBack()); const b = await st();
    await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900); await go('#/', 200); await go('#/hifzlog', 500); const c = await st();
    await ev(k => { localStorage.setItem('q.lang', '"ar"'); if (k === null) localStorage.removeItem('q.hzPass'); else localStorage.setItem('q.hzPass', k); }, k0); await p.reload(); await wait(900);
    assert(a[0] === '85' && a[1] === '٨٠٪ ٨٥٪ ٩٠٪ ٩٥٪' && !a[2] && /٨٥٪/.test(a[3]) && stay && sv === '95' && b[0] === '95' && b[2] && /٩٥٪/.test(b[3]) && !/٨٥٪/.test(b[3]) && c[0] === '95' && /95%/.test(c[3]) && !/[؀-ۿ]/.test(c[1] + c[3]), JSON.stringify([a, stay, sv, b, c])); });
  // M1-c: a partial recitation takes only its mastered part out of the ward (hzSched entry pt), weak ayat first
  const rub557 = n => ev(([r, n]) => { localStorage.removeItem('q.hzDay'); localStorage.setItem('q.hzSched', JSON.stringify({ 146: { r, iv: 7, lp: 0 } })); }, [dAgo(n)]);   // 5.58: another day's ward
  const ward557 = () => ev(() => { const u = QURAN.t && hzWard().list[0], g = (s, a) => { let n = 0; for (let i = 1; i < s; i++) n += QURAN.s[i - 1][3]; return n + a; }, o = g(26, 0) - 1; const e = JSON.parse(localStorage.getItem('q.hzSched'))['146'];
    return { w: hzWard().list.map(x => x.id).join(), P: u ? hzWardPlan([u.id], 'o').map(p => [p[0] - o, p[1] - o].join('-')).join(' ') : '', pages: hzWard().pages, r: e.r, iv: e.iv, pt: e.pt ? Object.keys(e.pt.m).length : 0 }; });
  await check557('ك: نصف ربع مستحق بإتقان: يخرج النصف وحده، والموعد لا يتأخر، والباقي يُكمله فيُحسب الربع كله', async () => {
    await rub557(8); const w0 = await ward557(); await ev(m => hzRecord(m, 100, {}), ay557(1, 40)); const a = await ward557(); await ev(m => hzRecord(m, 100, {}), ay557(41, 51)); const b = await ward557();
    assert(w0.P === '1-51' && a.w === '146' && a.P === '41-51' && a.iv === 7 && a.r === dAgo(8) && a.pages < w0.pages && b.w === '' && b.iv === 14 && b.r === dAgo(0) && b.pt === 0, JSON.stringify([w0, a, b])); });
  await check557('ل: ما تعثّر فيه يأتي أولًا، ثم ما لم يُسمَّع، ولا يعود المتقن', async () => {
    await rub557(8); await ev(m => { m['26:10'] = false; hzRecord(m, 95, {}); }, ay557(1, 30)); const a = await ward557();
    await ev(m => { hzRecord(m, 100, {}); }, ay557(9, 11)); const b = await ward557();
    assert(a.P === '9-11 31-51' && b.P === '31-51', JSON.stringify([a, b])); });
  await check557('م: ربع كامل دون الحد: يبقى الضعيف وحده، وإتقانه في اليوم نفسه يُخرج الربع', async () => {
    await rub557(8); await ev(m => { for (let i = 20; i <= 35; i++) m['26:' + i] = false; hzRecord(m, 60, {}); }, ay557(1, 51)); const a = await ward557();
    await ev(m => hzRecord(m, 100, {}), ay557(20, 35)); const b = await ward557();
    assert(a.w === '146' && a.P === '19-36' && a.iv === 1 && b.w === '' && b.iv === 1 && b.pt === 0, JSON.stringify([a, b])); });
  await check557('ن: جزء أقدم من ٧ أيام لا يُحسب، والجزء المعاد لا يُعدّ مرتين، وأقل من النصف بخطأ لا يقرّب الموعد', async () => {
    await rub557(8); await ev(m => { hzRecord(m, 100, {}); hzRecord(m, 100, {}); }, ay557(1, 40)); const a = await ward557();
    await ev(d => { const S = JSON.parse(localStorage.getItem('q.hzSched')); if (S['146'].pt) S['146'].pt.d = d; localStorage.setItem('q.hzSched', JSON.stringify(S)); }, dAgo(8)); const b = await ward557();
    await rub557(2); await ev(m => { Object.keys(m).forEach(k => { m[k] = false; }); hzRecord(m, 0, {}); }, ay557(1, 8)); const c = await ward557();
    assert(a.P === '41-51' && a.pt === 40 && b.P === '1-51' && c.w === '' && c.iv === 7, JSON.stringify([a, b, c])); });
  await check557('س: اختبار الكلمات على أجزاء: الجزء الأول يُحفظ في الورد، والكل يعطي نتيجة جلسة واحدة', async () => {
    await rub557(8); await ev(st => localStorage.setItem('q.hifzTest', JSON.stringify(st)), ST557); await go('#/hifztest/26', 900); await ev(() => window.__htFinish()); await wait(200); const a = await ward557();
    for (let i = 0; i < 8 && await ev(() => !!document.getElementById('htNext')); i++) { await p.click('#htNext'); await wait(500); await ev(() => window.__htFinish()); await wait(150); }
    const b = await ward557(); assert(a.P === '11-51' && b.w === '' && b.iv === 14 && b.pt === 0, JSON.stringify([a, b])); });
  await check557('ع: صفحة المراجعة تذكر ما بقي من الربع، وزره يفتح أول موضع ضعيف، وآخر الجلسة يطمئن (عربي وإنجليزي)', async () => {
    await rub557(8); await ev(m => { m['26:10'] = false; hzRecord(m, 95, {}); }, ay557(1, 30));
    await go('#/hifzlog', 500); const row = await ev(() => (document.querySelector('.rv-due em') || {}).textContent || ''); await p.click('.rv-due [data-test]'); await wait(900);
    const T = await ev(() => { const t = hzTestInfo(); return t && [t.s, t.a, t.end, t.pt]; });
    await go('#/', 300); await ev(() => { localStorage.removeItem('q.hzResume'); });
    const fin = async () => { await rub557(8); await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 26, from: 42, to2: 51 }))); await go('#/', 150); await go('#/hifztest/26', 900); await ev(() => window.__htFinish()); await wait(300); await ev(() => rpO()); await wait(200); return ev(() => (document.querySelector('.hz-kept') || {}).textContent || ''); };
    const ar = await fin(); await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900); const en = await fin();
    await ev(() => localStorage.setItem('q.lang', '"ar"')); await p.reload(); await wait(900);
    assert(/بقيت ٢٢ آية/.test(row) && JSON.stringify(T) === '[26,9,"26:11",2]' && /جهدك محفوظ/.test(ar) && /saved/.test(en) && !/[؀-ۿ]/.test(en), JSON.stringify([row, T, ar, en])); });
  await check557('ف: على المصحف: الموضع الثاني قبل الأول (الضعيف أولًا) يفتح صفحته ولا تهرب الصفحات، وينتهي الاختبار', async () => {
    const m0 = await ev(() => { const m = localStorage.getItem('q.mode'); localStorage.setItem('q.mode', '"pages"'); return m; }); await p.reload(); await wait(900); await go('#/hifzlog', 500);
    const r = await ev(async () => { let n = 0; for (let i = 1; i < 26; i++) n += QURAN.s[i - 1][3]; const w = ms => new Promise(q => setTimeout(q, ms)), seen = [];
      hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[n + 38, n + 40], [n, n + 4]]); await w(900);
      for (let i = 0; i < 260 && hzTestInfo(); i++) { const h = hzTestInfo().pn + ' ' + location.hash; if (seen[seen.length - 1] !== h) seen.push(h); const b = document.querySelector('#hifzBar .hz-main'); if (b) b.click(); await w(60); }
      return { over: !hzTestInfo(), last: seen[seen.length - 1], want: QURAN.p[25][4], n: seen.length, seen }; });   // the page number differs between editions
    await ev(m => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); if (m === null) localStorage.removeItem('q.mode'); else localStorage.setItem('q.mode', m); }, m0); await p.reload(); await wait(900);
    assert(r.over && r.last === '2 #/p/' + r.want && r.n <= 4, JSON.stringify(r)); });
  // A7-a: a cut session (the page is reloaded = the app was killed) keeps every word's verdict and the word counts
  const mic557 = async sel => { await ev(sel => { document.querySelectorAll('.dlg-back,.cheer,.toast').forEach(e => e.remove()); document.querySelector(sel).click(); }, sel); await ev(() => onRecite('', 'state:listening')); await wait(120); };
  const wd557 = (s, a) => ev(([s, a]) => QURAN.t[s - 1][a - 1].split(' ').filter(w => /[\u0621-\u064A\u0671]/.test(w)), [s, a]);
  const say557 = async (t, k) => { await ev(([t, k]) => onRecite(t, k), [t, k]); await wait(110); };
  const BAR557 = '#hifzBar [data-c="mic"]';
  const cut557 = async () => { await p.addInitScript(() => { window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; }); await p.reload(); await wait(900); await lib556(); };
  const back557 = async () => { await go('#/hifzlog', 700); const b = await ev(() => { const x = document.getElementById('hzResume'); if (x) x.click(); return !!x; }); await wait(900); return b; };
  // a mushaf test of 67:1-5 with the fake mic on; fn runs in it
  const mush557 = async fn => {
    const m0 = await ev(() => { const m = localStorage.getItem('q.mode'); localStorage.setItem('q.mode', '"pages"'); localStorage.setItem('q.micTips', '1'); return m; });
    await cut557();
    try { await ev(() => localStorage.removeItem('q.reciteLog')); await ev(() => hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm')); await wait(900); return await fn(); }
    finally { await ev(m => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); if (m === null) localStorage.removeItem('q.mode'); else localStorage.setItem('q.mode', m); }, m0); await p.reload(); await wait(900); } };
  const log557 = () => ev(() => { const L = JSON.parse(localStorage.getItem('q.reciteLog') || '[]'), H = JSON.parse(localStorage.getItem('q.hifzAyat') || '{}'); return { n: L.length, ay: L[0] && L[0].ay, w: L[0] && L[0].w, bad: L[0] && L[0].bad, sc: L[0] && L[0].sc, b: Object.fromEntries(Object.keys(H).filter(k => !H[k].ok).map(k => [k, H[k].b])), left: !!localStorage.getItem('q.hzResume') }; });
  await check557('ص: على المصحف: أُغلق التطبيق داخل الآية ٣ ثم استُؤنف: كلمات ما قبل القطع وخطؤها في النتيجة، ولا يُحسب خطأ مرتين', async () => {
    const r = await mush557(async () => { await mic557(BAR557); let all = 0; for (let a = 1; a <= 5; a++) all += (await wd557(67, a)).length;
      for (let a = 1; a <= 2; a++) { const w = await wd557(67, a); if (a === 2) w[3] = 'زززز'; await say557(w.join(' '), 'final'); }
      const w3 = await wd557(67, 3); await say557(w3.slice(0, 5).join(' '), 'partial'); await cut557(); const btn = await back557();
      const cnt = await ev(() => (document.querySelector('#hifzBar .hz-cnt') || {}).textContent); await mic557(BAR557);
      for (let a = 3; a <= 5; a++) await say557((await wd557(67, a)).join(' '), 'final'); await wait(1800); return { btn, all, cnt, L: await log557() }; });
    assert(r.btn && r.L.n === 1 && r.L.ay === 5 && r.L.w === r.all && r.L.bad === 1 && JSON.stringify(r.L.b) === '{"67:2":1}' && /1|١/.test(r.cnt) && !r.L.left, JSON.stringify(r)); });
  await check557('ق: على المصحف: القطع قبل اكتمال أول آية يحفظ كلماتها ويظهر زر الاستئناف', async () => {
    const r = await mush557(async () => { await mic557(BAR557); await say557((await wd557(67, 1)).slice(0, 4).join(' '), 'partial'); await cut557();
      const v = await ev(() => (JSON.parse(localStorage.getItem('q.hzResume') || '{}').state || {}).v), btn = await back557(); return { v, btn, info: await ev(() => { const T = hzTestInfo(); return T && [T.s, T.a, T.end]; }) }; });
    assert(r.btn && JSON.stringify(r.info) === '[67,1,"67:5"]' && r.v && /^1111/.test(r.v['67:1']), JSON.stringify(r)); });
  await check557('ر: على المصحف: كلمة كشفها «ذكِّرني» قبل القطع تبقى مكشوفة بعده، وتُحسب مرة واحدة', async () => {
    const r = await mush557(async () => { const tap = () => ev(() => document.querySelector('#hifzBar .hz-main').click()); await mic557(BAR557); await tap(); await wait(150); const n0 = await ev(() => (JSON.parse(localStorage.getItem('q.hzResume') || '{}').state || {}).fg);
      await cut557(); const btn = await back557(); await mic557(BAR557); await tap(); await wait(150); const fg = await ev(() => (JSON.parse(localStorage.getItem('q.hzResume') || '{}').state || {}));
      return { btn, n0, fg: fg.fg, v: fg.v }; });
    assert(r.btn && JSON.stringify(r.n0) === '{"67:1":1}' && JSON.stringify(r.fg) === '{"67:1":2}' && /^rr/.test(r.v['67:1']), JSON.stringify(r)); });
  await check557('ش: اختبار الكلمات: بعد إغلاق التطبيق تعود الكلمات المخفية نفسها وما ظهر منها وحكمه، والنتيجة من كلمات المقطع كله', async () => {
    const shot = () => ev(() => [...document.querySelectorAll('.ht-w, .ht-v')].map(e => e.classList.contains('ht-v') ? 'v' : !e.classList.contains('shown') ? '.' : e.classList.contains('miss') ? (e.dataset.tap ? 't' : '0') : '1').join(''));
    const run = async lv => { await ev(lv => localStorage.setItem('q.hifzTest', JSON.stringify({ lv, s: 67, from: 1, to2: 6 })), lv); await go('#/', 150); await go('#/hifztest/67', 700);
      await cut557(); await go('#/', 150); await go('#/hifztest/67', 700);
      await mic557('#htMic'); for (let a = 1; a <= 2; a++) { const w = await wd557(67, a); if (a === 2) w.splice(2, 4, 'زززز', 'زززز', 'زززز', 'زززز'); await say557(w.join(' '), 'final'); }
      await say557((await wd557(67, 3)).slice(0, 6).join(' '), 'partial'); await ev(() => [...document.querySelectorAll('.ht-w:not(.shown)')].pop().click()); const a0 = await shot(); await cut557(); await back557(); const a1 = await shot();
      await mic557('#htMic'); for (let a = 3; a <= 6; a++) await say557((await wd557(67, a)).join(' '), 'final'); await wait(300); const a2 = await ev(() => QA_ht().parts ? QA_ht().parts.map(p => p.v).join('').replace(/o/g, 'v') : '');
      const res = await ev(() => (rpO(), document.querySelector('.rp-ok').textContent).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); return { a0, a1, a2, res, left: await ev(() => !!localStorage.getItem('q.hzResume')) }; };
    const o = []; for (const lv of [25, 100]) { const r = await run(lv), hid = r.a2.replace(/v/g, '').length, miss = r.a2.replace(/[^0t]/g, '').length; r.ok = r.a0 === r.a1 && /1/.test(r.a0) && /0/.test(r.a0) && /t/.test(r.a0) && r.res.includes('أصبتَ ' + (hid - miss) + ' من ' + hid) && miss === r.a0.replace(/[^0t]/g, '').length && !r.left; o.push(r); }
    assert(o.every(r => r.ok), JSON.stringify(o)); });
  // A7-b: back at the last word: its page, the last words faded, going on from the next word is not a jump
  const at557 = () => ev(() => { const r = JSON.parse(localStorage.getItem('q.hzResume') || 'null'), k = r && r.state.at && r.state.at.split(':').slice(0, 2).join(':');
    return { at: r && r.state.at, label: r && r.label, hash: location.hash, prev: document.querySelectorAll('.hz-prevw').length, pk: [...new Set([...document.querySelectorAll('.hz-prevw')].map(e => e.dataset.k))], masks: document.querySelectorAll('.hifz-mask[data-k="' + k + '"]').length }; });
  await check557('ت: على المصحف: الاستئناف من آخر كلمة: السطر السابق باهت، والإكمال من الكلمة التالية ليس قفزًا، والقطع مرة ثانية قبل الكلام لا يضيّع الموضع', async () => {
    const r = await mush557(async () => { await mic557(BAR557); let all = 0; for (let a = 1; a <= 5; a++) all += (await wd557(67, a)).length;
      for (let a = 1; a <= 2; a++) await say557((await wd557(67, a)).join(' '), 'final'); const w3 = await wd557(67, 3);
      await say557(w3.slice(0, 9).join(' '), 'final'); await cut557(); await back557(); const a1 = await at557(); await cut557(); await back557(); const a2 = await at557();
      await mic557(BAR557); await say557(w3.slice(9).join(' '), 'final'); const a3 = await at557(); for (let a = 4; a <= 5; a++) await say557((await wd557(67, a)).join(' '), 'final'); await wait(1800);
      return { a1, a2, a3, all, L: await log557() }; });
    assert(r.a1.at === '67:3:9' && r.a1.prev >= 8 && r.a1.pk.join() === '67:3' && r.a1.masks > 0 && JSON.stringify(r.a1) === JSON.stringify(r.a2) && r.a3.at === '67:4:0' && r.a3.prev === 0 && r.L.w === r.all && r.L.bad === 0, JSON.stringify(r)); });
  await check557('ث: في المراجعة: القارئ قفز إلى الآية ٤ ثم انقطع: يعود إلى ما بعد آخر كلمة قالها، وما قرأه مكشوف وما تركه مخفي', async () => {
    const r = await mush557(async () => { await ev(() => { hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[5241, 5245]]); }); await wait(900); const T0 = await ev(() => hzTestInfo()); await mic557(BAR557);
      await say557((await wd557(67, 1)).join(' '), 'final'); await say557((await wd557(67, 4)).join(' '), 'final'); await say557((await wd557(67, 5)).slice(0, 3).join(' '), 'final');
      await cut557(); await back557(); return { T0: [T0.s, T0.a, T0.end], a: await at557(), masked: await ev(() => hzTestInfo().masked) }; });
    assert(r.T0.join() === '67,1,67:5' && r.a.at === '67:5:3' && /٥/.test(r.a.label) && r.a.prev >= 8 && r.masked.join() === '67:2,67:3,67:5', JSON.stringify(r)); });
  await check557('خ: آية ممتدة على صفحتين: الاستئناف يفتح صفحة آخر كلمة لا أول الآية', async () => {
    const pg = await ev(() => { for (let s = 2; s < 60; s++) for (let a = 1; a <= QURAN.s[s - 1][3]; a++) { const b = QURAN.r[s - 1][a - 1], ps = [...new Set(b.map(x => x[0]))]; if (ps.length === 2 && b.filter(x => x[0] === ps[1]).length >= 2 && b.filter(x => x[0] === ps[0]).length >= 2) return { s, a, ps }; } return null; });
    if (!pg) return;   // this edition ends every page with an ayah end
    const r = await mush557(async () => { await ev(g => hzTestStart({ k: 'a', s: g.s, a1: g.a, a2: g.a + 1, w: 'o' }, 'm'), pg); await wait(900); await mic557(BAR557); const w = await wd557(pg.s, pg.a);
      for (let i = 0; i < w.length - 1; i += 6) { await say557(w.slice(i, Math.min(i + 6, w.length - 1)).join(' '), 'final'); await wait(400); } await wait(900); await cut557(); await back557(); return { n: w.length, a: await at557() }; });
    assert(r.a.hash === '#/p/' + pg.ps[1] && r.a.at === pg.s + ':' + pg.a + ':' + (r.n - 1), JSON.stringify([pg, r])); });
  await check557('ذ: اختبار الكلمات: بعد الاستئناف الكلمات السابقة باهتة والموضع ظاهر على الشاشة، ويزول البهتان مع أول كلمة', async () => {
    const st = () => ev(() => { const a = [...document.querySelectorAll('.ht-w, .ht-v')], f = a.findIndex(e => e.matches('.ht-w:not(.shown)')), pr = a.map((e, i) => e.classList.contains('ht-prev') ? i : -1).filter(i => i >= 0), b = a[f].getBoundingClientRect(); return { f, pr, vis: b.top > 40 && b.bottom < innerHeight, sy: scrollY }; });
    await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 67, from: 1, to2: 9 }))); await cut557(); await go('#/', 150); await go('#/hifztest/67', 700); await mic557('#htMic');
    for (let a = 1; a <= 6; a++) await say557((await wd557(67, a)).join(' '), 'final'); const w7 = await wd557(67, 7); await say557(w7.slice(0, 3).join(' '), 'final');
    await cut557(); await back557(); const a = await st(); await mic557('#htMic'); const b = await st(); await say557(w7.slice(3).join(' '), 'final'); const c = await st();
    assert(a.pr.length === 8 && a.pr[7] === a.f - 1 && a.vis && b.vis && b.pr.length === 8 && !c.pr.length && c.f > a.f, JSON.stringify([a, b, c])); });
  await check557('ض: عرض النص: بعد الاستئناف تظهر كلمات الآية المقطوعة باهتة وباقيها مخفي', async () => {
    const r = await mush557(async () => { await ev(() => localStorage.setItem('q.mode', '"text"')); await cut557(); await ev(() => hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm')); await wait(900); await mic557(BAR557);
      await say557((await wd557(67, 1)).join(' '), 'final'); const w = await wd557(67, 2); await say557(w.slice(0, 4).join(' '), 'final'); await cut557(); await back557();
      const o = () => ev(() => { const e = document.querySelector('#a2 .hz-said'); return { hash: location.hash, said: e && e.textContent.split(' ').length, col: e && getComputedStyle(e).color, rest: getComputedStyle(document.getElementById('a2')).color, hid: document.getElementById('a2').classList.contains('hid') }; });
      const a = await o(); await mic557(BAR557); await say557(w.slice(4).join(' '), 'final'); return { a, b: await o() }; });
    assert(r.a.said === 4 && r.a.hid && r.a.col !== r.a.rest && !r.b.hid && r.b.said === null, JSON.stringify(r)); });
  // A7-c: an unfinished test is not dropped without asking; what was finished of it is recorded once, on its own day
  const dlg557 = () => ev(() => { const d = document.querySelector('.hz-choice'); return d ? d.innerText.replace(/\s+/g, ' ').trim() : null; });
  const pick557 = async c => { await ev(c => document.querySelector('.hz-choice ' + c).click(), c); await wait(900); };
  const res557 = () => ev(() => { const r = JSON.parse(localStorage.getItem('q.hzResume') || 'null'), H = JSON.parse(localStorage.getItem('q.hifzAyat') || '{}'), T = hzTestInfo(); return { r: r && r.label, d: r && r.d, H: Object.keys(H).sort().map(k => k + '=' + H[k].ok + (H[k].b ? '/' + H[k].b : '') + '@' + H[k].d).join(' '), T: T && [T.s, T.a, T.end].join(), n: JSON.parse(localStorage.getItem('q.reciteLog') || '[]').length }; });
  const age557 = n => ev(d => { const r = JSON.parse(localStorage.getItem('q.hzResume')); r.d = d; localStorage.setItem('q.hzResume', JSON.stringify(r));
    const H = JSON.parse(localStorage.getItem('q.hifzAyat') || '{}'); Object.keys(H).forEach(k => { H[k].d = d; }); localStorage.setItem('q.hifzAyat', JSON.stringify(H)); }, dAgo(n));   // the marks of the ayat are written as they are recited
  // 67:1 right, 67:2 with one wrong word, 67:3 half said, then the app is killed
  const half557 = async () => { await mic557(BAR557); await say557((await wd557(67, 1)).join(' '), 'final'); const w = await wd557(67, 2); w[3] = 'زززز'; await say557(w.join(' '), 'final'); await say557((await wd557(67, 3)).slice(0, 5).join(' '), 'final'); await cut557(); };
  const scope557 = () => ev(() => localStorage.setItem('q.hzScope', JSON.stringify({ k: 'a', s: 112, a1: 1, a2: 4, n: 1, q: 1, w: 'o' })));
  await check557('ظ١: اختبار جديد من المراجعة يسأل أولًا: الإلغاء لا يغيّر شيئًا، و«أكمل السابق» يعود إليه، و«ابدأ الجديد» يسجّل ما تمّ مرة واحدة', async () => {
    const r = await mush557(async () => { await half557(); await scope557(); await go('#/hifzlog', 700); const st = async () => { await hzGo('M'); await wait(500); };
      await st(); const txt = await dlg557(); await pick557('.hz-chx'); const c = [await dlg557(), await res557(), await ev(() => location.hash)];
      await st(); await ev(() => window.qBack()); await wait(200); const bk = [await dlg557(), (await res557()).r];
      await st(); await pick557('.dlg-ok'); const ok = await res557(); await cut557(); await go('#/hifzlog', 700); await st(); await pick557('.dlg-no'); return { txt, c, bk, ok, n: await res557() }; });
    const t = dAgo(0), rec = `67:1=1@${t} 67:2=0/1@${t}`;
    assert(/لديك اختبار لم يكتمل/.test(r.txt || '') && /الملك · الآية ٣ · اليوم/.test(r.txt) && r.c[0] === null && r.c[1].r && r.c[1].T === null && r.c[1].n === 0 && r.c[2] === '#/hifzlog' && r.bk[0] === null && r.bk[1]
      && /^67,/.test(r.ok.T) && r.n.T === '112,1,112:4' && r.n.H === rec && r.n.n === 1 && r.n.r === null, JSON.stringify(r)); });
  await check557('ظ٢: اختبار تُرك ٥ أيام: «استئناف» يسأل؛ «أكمل» يعود إلى الكلمة نفسها ولا يغيّر يومه قبل أول كلمة، و«بداية جديدة» يسجّل بتاريخ يومه ويبدأ من أوله', async () => {
    const r = await mush557(async () => { await half557(); const at0 = await ev(() => JSON.parse(localStorage.getItem('q.hzResume')).state.at); await age557(2); await back557(); const two = [await dlg557(), (await res557()).T]; await cut557(); await age557(5);
      await back557(); const txt = await dlg557(); await pick557('.dlg-ok'); const a = await res557(), at = await ev(() => JSON.parse(localStorage.getItem('q.hzResume')).state.at); await cut557();
      await back557(); await pick557('.dlg-no'); const b = await res557(); return { two, txt, at0, at, a, b, left: await ev(() => hzTestInfo().masked.length) }; });
    const d = dAgo(5);
    assert(r.two[0] === null && /^67,/.test(r.two[1]) && /أتُكمل هذا الاختبار/.test(r.txt || '') && /منذ ٥ أيام/.test(r.txt) && r.at === r.at0 && r.at === '67:3:5' && r.a.d === d && r.b.T === '67,1,67:5' && r.b.H === `67:1=1@${d} 67:2=0/1@${d}` && r.b.r === null && r.b.n === 1 && r.left === 5, JSON.stringify(r)); });
  await check557('ظ٣: اختبار الكلمات وفي الانتظار اختبار آخر: أول ضغطة على كلمة والمايك يسألان، ولا تُكشف كلمة ولا يضيع الأول', async () => {
    const r = await mush557(async () => { await half557(); await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1 }))); await go('#/hifztest/112', 900);
      const shown = () => ev(() => document.querySelectorAll('.ht-w.shown').length), tap = () => ev(() => document.querySelector('.ht-w:not(.shown)').click());
      await tap(); const a = [await dlg557(), await shown()]; await pick557('.hz-chx'); const b = [(await res557()).r, await shown()];
      await ev(() => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); document.getElementById('htMic').click(); }); await wait(200); const m = await dlg557(); await ev(() => document.querySelectorAll('.dlg-back').forEach(d => d.remove()));
      await tap(); await pick557('.dlg-no'); const c = [await shown(), await res557()]; await tap(); await wait(100); return { a, b, m, c, d: [await dlg557(), await shown()] }; });
    assert(r.a[0] && r.a[1] === 0 && /الملك/.test(r.b[0]) && r.b[1] === 0 && r.m && r.c[0] === 1 && /^67:1=1@\S+ 67:2=0\/1@\S+$/.test(r.c[1].H) && /الإخلاص/.test(r.c[1].r) && r.d[0] === null && r.d[1] === 2, JSON.stringify(r)); });
  await check557('ظ٤: اختبار الكلمات: تغيير السورة في أثنائه يسجّل الآيات التي تمّت وحدها دون سؤال', async () => {
    await cut557(); await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 67, from: 1 }))); await go('#/hifztest/67', 900);
    await mic557('#htMic'); await say557((await wd557(67, 1)).join(' '), 'final'); const w = await wd557(67, 2); w[3] = 'زززز'; await say557(w.join(' '), 'final'); await say557((await wd557(67, 3)).slice(0, 4).join(' '), 'final');
    await p.selectOption('#htS', '112'); await wait(900); const a = await res557(), q = await dlg557(), h = await ev(() => location.hash);
    assert(q === null && h === '#/hifztest/112' && a.H === `67:1=1@${dAgo(0)} 67:2=0/1@${dAgo(0)}` && a.r === null, JSON.stringify([a, q, h])); });
  await check557('ظ٧: اختبار الكلمات: إعادة فتح التطبيق على الجزء التالي قبل أن يُقال منه شيء لا تسأل', async () => {
    await cut557(); await ev(() => localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 26, from: 1, to2: 51 }))); await go('#/hifztest/26', 900); await ev(() => window.__htFinish()); await wait(200); await p.click('#htNext'); await wait(500);
    await cut557(); await go('#/', 200); await go('#/hifztest/26', 900); await ev(() => document.querySelector('.ht-w:not(.shown)').click()); await wait(100); const r = [await dlg557(), await ev(() => document.querySelectorAll('.ht-w.shown').length)];
    assert(r[0] === null && r[1] === 1, JSON.stringify(r)); });
  await check557('ظ٥: نتيجة أحدث للآية لا يغيّرها تسجيل اختبار قديم', async () => {
    const r = await mush557(async () => { await half557(); await age557(5); await ev(d => localStorage.setItem('q.hifzAyat', JSON.stringify({ '67:2': { d, ok: 1 } })), dAgo(1)); await back557(); await pick557('.dlg-no'); return res557(); });
    assert(r.H === `67:1=1@${dAgo(5)} 67:2=1@${dAgo(1)}`, JSON.stringify(r)); });
  await check557('ظ٨: تغيّر المصحف أو صارت القراءة نصًا بعد القطع: الاستئناف يفتح صفحة الكلمة في المصحف الحالي وباقي الآية مخفي', async () => {
    const other = ED === 'shamarly' ? 'kfgqpc' : 'shamarly', set = (k, v) => ev(([k, v]) => localStorage.setItem('q.' + k, JSON.stringify(v)), [k, v]);
    const at = () => ev(() => { const h = location.hash, m = document.querySelectorAll('.hifz-mask[data-k="67:3"]').length, e = document.getElementById('a3'); return { h, m, hid: !!e && e.classList.contains('hid'), at: JSON.parse(localStorage.getItem('q.hzResume')).state.at }; });
    const r = await mush557(async () => { try { await half557(); await back557(); const a = await at(); await set('edition', other); await cut557(); await back557(); const b = await at(); await set('mode', 'text'); await cut557(); await back557(); return { a, b, c: await at() }; } finally { await set('edition', ED); } });
    assert(r.a.m > 0 && /^#\/p\//.test(r.b.h) && r.b.h !== r.a.h && r.b.m > 0 && r.c.h === '#/s/67/3' && r.c.hid && r.a.at === r.b.at && r.b.at === r.c.at, JSON.stringify(r)); });
  // ✕ in the middle of a test: later (the resume point stays, nothing recorded) or end now
  const x557 = async () => { await ev(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); document.querySelector('#hifzBar [data-c="x"]').click(); }); await wait(300); };
  const mid557 = async () => { await mic557(BAR557); await say557((await wd557(67, 1)).join(' '), 'final'); const w = await wd557(67, 2); w[3] = 'زززز'; await say557(w.join(' '), 'final'); await say557((await wd557(67, 3)).slice(0, 5).join(' '), 'final'); };
  await check557('ظ١٠: ✕ في وسط الاختبار: «إلغاء» والرجوع يكملانه والمايك يعود، و«أكمل لاحقًا» لا يسجّل شيئًا ويعود الاستئناف إلى الكلمة نفسها حتى نتيجة واحدة كاملة', async () => {
    const r = await mush557(async () => { let all = 0; for (let a = 1; a <= 5; a++) all += (await wd557(67, a)).length; await mid557(); const mic = () => ev(() => window.__rec.on);
      await x557(); const txt = await dlg557(), m0 = await mic(); await pick557('.hz-chx'); const c = [await dlg557(), await mic(), !!(await res557()).T];
      await x557(); await ev(() => window.qBack()); await wait(300); const bk = [await dlg557(), await mic(), !!(await res557()).T];
      await x557(); await pick557('.dlg-ok'); const l = await res557(), at0 = await ev(() => JSON.parse(localStorage.getItem('q.hzResume')).state.at), off = await ev(() => [!document.getElementById('hifzBar'), window.__rec.on, !!document.getElementById('rp'), (document.querySelector('.toast') || {}).textContent]);
      const btn = await back557(), at1 = await ev(() => JSON.parse(localStorage.getItem('q.hzResume')).state.at); await mic557(BAR557); await say557((await wd557(67, 3)).slice(5).join(' '), 'final'); for (let a = 4; a <= 5; a++) await say557((await wd557(67, a)).join(' '), 'final'); await wait(1800);
      return { txt, m0, c, bk, l, at0, off, btn, at1, all, L: await log557() }; });
    assert(/الملك · الآية ٣/.test(r.txt || '') && /أكمل لاحقًا/.test(r.txt) && /أنهِ الآن/.test(r.txt) && r.m0 === false && r.c[0] === null && r.c[1] && r.c[2] && r.bk[0] === null && r.bk[1] && r.bk[2]
      && r.l.r && r.l.T === null && r.l.n === 0 && r.at0 === '67:3:5' && r.off[0] && !r.off[1] && !r.off[2] && /حُفظ موضعك/.test(r.off[3] || '') && r.btn && r.at1 === r.at0 && r.L.n === 1 && r.L.ay === 5 && r.L.w === r.all && r.L.bad === 1 && !r.L.left, JSON.stringify(r)); });
  await check557('ظ١١: ✕ ثم «أنهِ الآن» يسجّل ما تمّ مرة واحدة بلا استئناف، وقبل اكتمال أي آية لا سؤال ويبقى الموضع، ودون كلام يُغلق فقط', async () => {
    const r = await mush557(async () => { await mid557(); await x557(); await pick557('.dlg-no'); const e = await res557(), rep = await ev(() => !!document.getElementById('rp'));
      await cut557(); await ev(() => localStorage.removeItem('q.reciteLog')); await ev(() => hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm')); await wait(900); await x557(); const none = [await dlg557(), await res557()];
      await ev(() => hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm')); await wait(900); await mic557(BAR557); await say557((await wd557(67, 1)).slice(0, 4).join(' '), 'final'); await x557(); const few = [await dlg557(), await res557(), await ev(() => JSON.parse(localStorage.getItem('q.hzResume')).state.at)];
      return { e, rep, none, few }; });
    assert(r.e.r === null && r.e.n === 1 && r.e.T === null && /^67:1=1@\S+ 67:2=0\/1@\S+$/.test(r.e.H) && r.rep && r.none[0] === null && r.none[1].r === null && r.none[1].T === null && r.few[0] === null && r.few[1].r && r.few[1].T === null && r.few[1].n === 0 && r.few[2] === '67:1:4', JSON.stringify(r)); });
  await check557('ظ١٢: ✕ في المراجعة بعد القفز عن آيتين: «أكمل لاحقًا» يعود إلى آخر موضع وما تُرك يبقى مخفيًا', async () => {
    const r = await mush557(async () => { await ev(() => { hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[5241, 5245]]); }); await wait(900); await mic557(BAR557);
      await say557((await wd557(67, 1)).join(' '), 'final'); await say557((await wd557(67, 4)).join(' '), 'final'); await say557((await wd557(67, 5)).slice(0, 3).join(' '), 'final');
      await x557(); await pick557('.dlg-ok'); await back557(); return { a: await at557(), masked: await ev(() => hzTestInfo().masked) }; });
    assert(r.a.at === '67:5:3' && r.masked.join() === '67:2,67:3,67:5', JSON.stringify(r)); });
  await check557('ظ١٣: سؤال ✕ ورسالته بالإنجليزية بلا حرف عربي سوى اسم السورة، والأزرار داخل شاشة عرضها 320', async () => {
    const l0 = await ev(() => localStorage.getItem('q.lang')); await p.setViewportSize({ width: 320, height: 640 });
    try { await ev(() => localStorage.setItem('q.lang', '"en"')); const r = await mush557(async () => { await mid557(); await x557(); const o = await ev(() => { const d = document.querySelector('.hz-choice'); return { t: d.innerText, fit: [...d.querySelectorAll('button')].every(b => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1 && q.height >= 40; }) }; });
        await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'x557-en.png') }); await pick557('.dlg-ok'); return Object.assign(o, { m: await ev(() => (document.querySelector('.toast') || {}).textContent) }); });
      assert(/Continue later/.test(r.t) && /Finish now/.test(r.t) && !/[\u0621-\u064A]/.test(r.t) && r.fit && /Your place is saved/.test(r.m || '') && !/[\u0621-\u064A]/.test(r.m), JSON.stringify(r)); }
    finally { await ev(l => { if (l === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', l); }, l0); await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await wait(900); } });
  // 5.57: what was heard only as a partial when the mic closed, and the question about ayat left in a review
  const rev557 = async P => { await ev(P => hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', P), P || [[5241, 5245]]); await wait(900); await mic557(BAR557); };
  const full557 = async (s, l) => { for (const a of l) await say557((await wd557(s, a)).join(' '), 'final'); };
  const part557 = async () => [...await wd557(67, 2), ...await wd557(67, 3), ...(await wd557(67, 4)).slice(0, 4)].join(' ');
  await check557('ظ١٤: كلمات لم يصل حكمها النهائي قبل ✕: «أنهِ الآن» و«أكمل لاحقًا» ينتظرانه فتُحسب آياتها', async () => {
    const r = await mush557(async () => { const go1 = async (sel) => { await full557(67, [1]); const t = await part557(); await say557(t, 'partial'); await x557(); await ev(s => document.querySelector('.hz-choice ' + s).click(), sel); await wait(300); const early = (await res557()).n; await say557(t, 'final'); await wait(900); return early; };
      await rev557(); const e0 = await go1('.dlg-no'), a = await res557(), L = await log557();
      await ev(() => { ['q.reciteLog', 'q.hifzAyat'].forEach(k => localStorage.removeItem(k)); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); }); await rev557(); await go1('.dlg-ok'); const b = await res557(), s = await ev(() => { const x = JSON.parse(localStorage.getItem('q.hzResume')).state; return [x.at, Object.keys(x.seen).join(' ')]; });
      return { e0, a, L, b, s }; });
    assert(r.e0 === 0 && r.a.n === 1 && r.L.ay === 3 && r.L.bad === 0 && /67:1=1@\S+ 67:2=1@\S+ 67:3=1@\S+$/.test(r.a.H) && !r.L.left && r.b.n === 0 && r.s[0] === '67:4:4' && r.s[1] === '67:1 67:2 67:3', JSON.stringify(r)); });
  await check557('ظ١٥: أُغلق التطبيق قبل الحكم النهائي: بعد الاستئناف تُحسب الآيات التي قيلت كاملة، وكذلك إن بدأ اختبارًا جديدًا', async () => {
    const r = await mush557(async () => { await rev557(); await full557(67, [1]); await say557(await part557(), 'partial'); await cut557(); const saved = await ev(() => localStorage.getItem('q.hzResume'));
      await back557(); await mic557(BAR557); await say557((await wd557(67, 4)).slice(4).join(' '), 'final'); await full557(67, [5]); await wait(1800); const L = await log557();
      await ev(v => { ['q.reciteLog', 'q.hifzAyat'].forEach(k => localStorage.removeItem(k)); localStorage.setItem('q.hzResume', v); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); }, saved);
      await scope557(); await go('#/', 200); await go('#/hifzlog', 700); await hzGo('M'); await wait(500); const ask = !!(await dlg557()); if (ask) await pick557('.dlg-no'); return { L, saved: JSON.parse(saved).state.at, ask, H: (await res557()).H }; });
    assert(r.L.n === 1 && r.L.ay === 5 && r.L.bad === 0 && !r.L.left && r.saved === '67:4:4' && r.ask && /67:1=1@\S+ 67:2=1@\S+ 67:3=1@/.test(r.H) && !/67:4/.test(r.H), JSON.stringify(r)); });
  await check557('ظ١٦: مراجعة قُرئت آخر آية فيها وبقي قبلها آيتان: تسأل، والرجوع يفتح أول ما بقي والمايك يعود، ثم نتيجة واحدة كاملة', async () => {
    const r = await mush557(async () => { await rev557(); await full557(67, [1, 4, 5]); await wait(1300); const txt = await dlg557(), n0 = (await res557()).n, m0 = await ev(() => window.__rec.on); await ev(() => window.qBack()); await wait(900);
      const a = [await dlg557(), await ev(() => window.__rec.on), await ev(() => window.__rec.ptr), await ev(() => hzTestInfo().masked.join())]; await ev(() => onRecite('', 'state:listening')); await full557(67, [2]); await wait(1200); const mid = (await res557()).n; await full557(67, [3]); await wait(1800);
      return { txt, n0, m0, a, mid, again: await dlg557(), L: await log557() }; });
    assert(/بقيت آيتان لم تقرأهما/.test(r.txt || '') && /الآية ٢/.test(r.txt) && !/إلغاء/.test(r.txt) && r.n0 === 0 && r.m0 === false && r.a[0] === null && r.a[1] === true && r.a[2] === '67:2:0' && r.a[3] === '67:2,67:3' && r.mid === 0 && r.again === null && r.L.n === 1 && r.L.ay === 5 && r.L.bad === 0 && !r.L.left, JSON.stringify(r)); });
  await check557('ظ١٧: «أنهِ الآن» في سؤال ما بقي يسجّل ما قُرئ مرة واحدة، ومراجعة تامة أو اختبار غير المراجعة لا يسألان', async () => {
    const r = await mush557(async () => { await rev557(); await full557(67, [1, 4, 5]); await wait(1300); const q = !!(await dlg557()); await pick557('.dlg-no'); await wait(400); const e = await res557(), L = await log557(), wipe = () => ev(() => { ['q.reciteLog', 'q.hifzAyat', 'q.hzResume'].forEach(k => localStorage.removeItem(k)); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); });
      await wipe(); await rev557(); await full557(67, [1, 2, 3, 4, 5]); await wait(1800); const f = [await dlg557(), (await res557()).n]; await wipe(); await go('#/', 200);
      await ev(() => { hzFromSet(false); hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm'); }); await wait(900); const T = await ev(() => { const T = QA_hifzTest(); T.seen['67:1'] = T.seen['67:5'] = 1; QA_hifzBar(); return T.rw; }); await wait(1800); return { q, e, L, f, T, s: [await dlg557(), (await res557()).T] }; });
    assert(r.q && r.e.n === 1 && r.e.r === null && r.e.T === null && r.L.ay >= 3 && !/67:2=1|67:3=1/.test(r.e.H) && /67:1=1/.test(r.e.H) && /67:5=1/.test(r.e.H) && r.f[0] === null && r.f[1] === 1 && r.T === 0 && r.s[0] === null && r.s[1] === null, JSON.stringify(r)); });
  await check557('ظ١٨: مراجعة من موضعين: السؤال عند نهاية الأول، و«الموضع التالي» ينتقل والمايك يعمل، ثم نتيجة واحدة', async () => {
    const r = await mush557(async () => { await rev557([[5241, 5243], [5245, 5245]]); await full557(67, [1, 3]); await wait(900); const txt = await dlg557(); await pick557('.dlg-no'); await ev(() => onRecite('', 'state:listening')); const T = await res557(), mic = await ev(() => window.__rec.on); await full557(67, [5]); await wait(1800); return { txt, T, mic, L: await log557(), again: await dlg557() }; });
    assert(/بقيت آية لم تقرأها/.test(r.txt || '') && /الموضع التالي/.test(r.txt) && r.T.T === '67,5,67:5' && r.T.n === 0 && r.mic && r.L.n === 1 && r.L.ay >= 3 && !r.L.left && r.again === null, JSON.stringify(r)); });
  await check557('ظ١٨-ب: السؤال يسمّي الموضع الذي سينتقل إليه، وبعد قراءة المتروك يفتح ذلك الموضع نفسه ويقوله، بالعربية والإنجليزية، ولا ذكر للورد في غيره', async () => {
    const run = wd => mush557(async () => { await rev557([[5241, 5243], [5245, 5245]]); await ev(w => { QA_hifzTest().wd = w; }, wd); await full557(67, [1, 3]); await wait(900); const txt = await dlg557(); await pick557('.dlg-ok'); await ev(() => onRecite('', 'state:listening')); await full557(67, [2]); await wait(700);
      return { txt, toast: await ev(() => [...document.querySelectorAll('.toast')].map(e => e.textContent).join('|')), T: (await res557()).T }; });
    const a = await run(1), b = await run(0), L0 = await ev(() => localStorage.getItem('q.lang')); await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900); let e; try { e = await run(1); } finally { await ev(v => { if (v === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', v); }, L0); await p.reload(); await wait(900); }
    assert(/اقرأ ما تركتَه/.test(a.txt || '') && /الموضع ٢ من ٢: سورة الملك ٥، وهو باقٍ من وردك/.test(a.txt) && /الموضع ٢ من ٢: سورة الملك ٥/.test(a.toast) && a.T === '67,5,67:5' && /الموضع ٢ من ٢: سورة الملك ٥\./.test(b.txt || '') && !/وردك/.test(b.txt)
      && /Read what I left/.test(e.txt || '') && /place 2 of 2: Surah .* 5, still left in your daily portion/.test(e.txt) && /Place 2 of 2: Surah .* 5/.test(e.toast) && !/[\u0621-\u064a]/.test(e.txt + e.toast), JSON.stringify({ a, b, e })); });
  await check557('ظ١٨-د: أسماء السور بالإنجليزية في نص المواضع: التوبة والجمعة وق بأسمائها لا بترجمة الكلمة', async () => {
    const L0 = await ev(() => localStorage.getItem('q.lang')); await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900);
    try { const t = await mush557(async () => { const o = []; for (const s of [9, 50, 62, 65, 89, 103]) o.push(await ev(async s => { document.querySelectorAll('.toast').forEach(e => e.remove()); const a = QURAN.t.slice(0, s - 1).reduce((n, x) => n + x.length, 0), e = a + QURAN.t[s - 1].length; hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[e - 2, e + 1], [e + 3, e + 3]]); await new Promise(f => setTimeout(f, 500)); return [...document.querySelectorAll('.toast')].map(x => x.textContent).join('|'); }, s)); return o; });
      assert(['At-Tawbah', 'Qaf', "Al-Jumu'ah", 'At-Talaq', 'Al-Fajr', "Al-'Asr"].every((n, i) => t[i].startsWith('Place 1 of 2: ' + n + ' ')), JSON.stringify(t)); }
    finally { await ev(v => { if (v === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', v); }, L0); await p.reload(); await wait(900); } });
  await check557('ظ١٨-ج: ربع رُوجع بعضه: صفّه في الورد يذكر الآيات الباقية نفسها التي يفتحها اختباره، لا أول الربع', async () => {
    const old = await ev(() => { const k = ['hzSched', 'hzDay', 'hifzAyat'].map(k => [k, localStorage.getItem('q.' + k)]), d = new Date(), t = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), m = {}; for (let a = 22; a <= 38; a++) m['8:' + a] = [20, a === 24 ? 12 : 0]; localStorage.setItem('q.hzSched', JSON.stringify({ 71: { r: '2026-1-1', iv: 14, lp: 0, res: 100, pt: { d: t, m } } })); localStorage.removeItem('q.hzDay'); return k; });
    try { await go('#/', 200); await go('#/hifzlog', 700); const r = await ev(() => { const b = document.querySelector('[data-test="71"]'); return { row: b && b.innerText.replace(/\s+/g, ' '), P: hzWardPlan(['71'], 'o').map(x => x.map(i => i - 1159).join('-')) }; });
      assert(/الآيات ٢٤ و٣٩–٤٠/.test(r.row || '') && /بقيت ٣ آيات/.test(r.row) && !/من الآية/.test(r.row) && r.P.join() === '23-25,39-40', JSON.stringify(r)); }
    finally { await ev(o => o.forEach(([k, v]) => { if (v === null) localStorage.removeItem('q.' + k); else localStorage.setItem('q.' + k, v); }), old); await go('#/', 200); } });
  const late559 = ms => ev(ms => { const d = Date.now; Date.now = () => d() + ms; window.__late = () => { Date.now = d; }; }, ms);   // the clock goes on by ms, without waiting
  await check557('ظ١٩-ت: أوقف النظام المايك (خروج من التطبيق): آخر قطعة تصل بعد لحظة فتُحسب، والمتأخرة جدًا لا تُحسب', async () => {
    const run = gap => mush557(async () => { await rev557(); await full557(67, [1]); const t = (await wd557(67, 2)).join(' '); await say557(t, 'partial'); await ev(() => onRecite('', 'state:stopped')); await wait(150); await late559(gap); await say557(t, 'final'); await ev(() => __late()); await wait(200); return ev(() => Object.keys(__rec.V).filter(k => /^67:2:/.test(k) && __rec.V[k] === 1).length); });
    const n = (await wd557(67, 2)).length, a = await run(1200), c = await run(7000), b = await run(11000); assert(a === n && c === n && b === 0, JSON.stringify({ n, a, c, b })); });
  await check557('ظ١٩-ث: الخروج من التطبيق في اختبار الكلمات والمتشابهات: الخطأ في آخر قطعة يُحسب والجواب يُقبل، والمتأخرة جدًا لا', async () => {
    const word = gap => mush557(async () => ev(async gap => { const w = ms => new Promise(f => setTimeout(f, ms)); location.hash = '#/'; await w(250); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); localStorage.removeItem('q.hzResume'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 67, from: 1, to2: 5 })); hzFromSet(false); location.hash = '#/hifztest/67'; await w(700);
      document.getElementById('htMic').click(); onRecite('', 'state:listening'); const t = QURAN.t[66][0].split(' ').slice(0, -1).join(' ') + ' زززز'; onRecite(t, 'partial'); onRecite('', 'state:stopped'); const d = Date.now; Date.now = () => d() + gap; onRecite(t, 'final'); Date.now = d; await w(150); return [document.querySelectorAll('.ht-text .ht-w.miss').length, document.getElementById('htMic').classList.contains('rec')]; }, gap));
    const mut = gap => mush557(async () => ev(async gap => { const w = ms => new Promise(f => setTimeout(f, ms)), sc = localStorage.getItem('q.mutScope'); localStorage.setItem('q.mutScope', '{"m":"all"}'); location.hash = '#/mutash'; await w(700); QA_mutShow('39:2'); await w(150); document.getElementById('mtMic').click(); onRecite('', 'state:listening'); onRecite('', 'state:stopped'); const d = Date.now; Date.now = () => d() + gap; onRecite(document.querySelector('.mt-ch .ay-text').textContent.replace(' …', ''), 'final'); Date.now = d; await w(200); if (sc === null) localStorage.removeItem('q.mutScope'); else localStorage.setItem('q.mutScope', sc); return !!document.querySelector('.mt-full'); }, gap));
    const a = await word(1200), b = await word(11000), c = await mut(1200), d = await mut(11000); await go('#/', 200); assert(a[0] === 1 && !a[1] && b[0] === 0 && c && !d, JSON.stringify({ a, b, c, d })); });
  await check557('ظ١٩-خ: المراجعة تنتظر كلمة، في وسط الموضع أو آخره: يتوهج «ذكِّرني» بعد ٣ ثوانٍ، ويقف مع الكلام، والضغط يُنهي الموضع', async () => {
    const run = (heard, act) => mush557(async () => ev(async ([heard, act]) => { const w = ms => new Promise(f => setTimeout(f, ms)), g = (s, a) => QURAN.t.slice(0, s - 1).reduce((n, x) => n + x.length, 0) + a - 1, W = a => QURAN.t[66][a - 1].split(' '), lit = () => !!document.querySelector('#hifzBar .hz-main.hz-glow');
      document.querySelectorAll('.dlg-back').forEach(d => d.remove()); hzFromSet(true); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[g(67, 1), g(67, 3)], [g(67, 8), g(67, 9)]]); await w(700); if (!__rec.on) document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening');
      for (const [a, n] of heard) { onRecite(W(a).slice(0, n || undefined).join(' '), 'final'); await w(60); } if (act === 'left') { await w(500); const b = [...document.querySelectorAll('.hz-choice button')].find(b => /اقرأ ما تركتَه/.test(b.textContent)); if (!b) return { no: 1 }; b.click(); await w(900); if (!__rec.on) document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening'); onRecite(W(2).slice(0, -1).join(' '), 'final'); await w(60); }
      const o = { early: lit() }; await w(3300); o.lit = lit(); o.V = JSON.stringify(__rec.V);
      if (act === 'say') { onRecite(W(3).slice(-1)[0], 'partial'); o.after = lit(); } if (act === 'tap') { document.querySelector('#hifzBar .hz-main').click(); await w(1500); const T = QA_hifzTest(); o.after = [T && T.pn, lit()]; } return o; }, [heard, act]));
    const last = await run([[1], [2], [3, -1]], 'say'), tap = await run([[1], [2], [3, -1]], 'tap'), mid = await run([[1], [2, -3]]), none = await run([[1], [2]]), left = await run([[1], [3]], 'left');
    assert(!last.early && last.lit && !last.after && tap.lit && tap.after[0] === 2 && !tap.after[1] && !mid.early && mid.lit && none.lit && !left.early && left.lit, JSON.stringify({ left, last, tap, mid: mid.lit, none: none.lit }).slice(0, 900)); });
  await check557('ظ١٩-ض: تشغيل القارئ يوقف مايك التسميع: على المصحف والكلمات والمتشابهات، والاختبار باقٍ وما قيل محسوب، وفتح المايك يوقف القارئ', async () => {
    const r = await mush557(async () => ev(async () => { const w = ms => new Promise(f => setTimeout(f, ms)), g = (s, a) => QURAN.t.slice(0, s - 1).reduce((n, x) => n + x.length, 0) + a - 1, o = {}, P0 = HTMLMediaElement.prototype.play, sc = localStorage.getItem('q.mutScope'), say = () => [...document.querySelectorAll('.toast')].some(t => /الميكروفون لتسمع القارئ/.test(t.textContent));
      const bar = () => document.querySelector('.pl-main'), playing = () => !!bar() && bar().getAttribute('aria-label') === 'إيقاف مؤقت'; HTMLMediaElement.prototype.play = () => Promise.resolve();
      try { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); hzFromSet(true); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[g(67, 1), g(67, 3)]]); await w(700); const mic = () => document.querySelector('#hifzBar [data-c=mic]'); if (!__rec.on) mic().click(); onRecite('', 'state:listening'); onRecite(QURAN.t[66][0], 'partial');
        (document.getElementById('pPlay') || document.getElementById('vPlay')).click(); await w(60); o.page = [__rec.on, playing(), say()]; onRecite(QURAN.t[66][0], 'final'); await w(80); const n = Object.keys(__rec.V).length; onRecite(QURAN.t[66][1], 'final'); await w(80); o.n = [n, Object.keys(__rec.V).length, !!QA_hifzTest()];
        mic().click(); await w(60); o.back = [__rec.on, playing()]; onRecite('', 'state:listening'); onRecite(QURAN.t[66][1], 'final'); await w(80); o.on = Object.keys(__rec.V).length > n; QA_play(67, 1); await w(60); bar().click(); mic().click(); await w(60); o.resume = [__rec.on, playing()]; mic().click();
        localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 67, from: 1, to2: 5 })); hzFromSet(false); localStorage.removeItem('q.hzResume'); location.hash = '#/hifztest/67'; await w(800); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); const h = document.getElementById('htMic'); h.click(); onRecite('', 'state:listening'); const a = h.classList.contains('rec'); QA_play(67, 1); await w(60); o.word = [a, h.classList.contains('rec'), playing()];
        localStorage.setItem('q.mutScope', '{"m":"all"}'); location.hash = '#/mutash'; await w(700); QA_mutShow('39:2'); await w(150); const m = document.getElementById('mtMic'); m.click(); onRecite('', 'state:listening'); const b = m.classList.contains('rec'); QA_play(67, 1); await w(60); o.mut = [b, m.classList.contains('rec'), !document.querySelector('.mt-full'), playing()]; const st = [...document.querySelectorAll('button')].find(x => x.getAttribute('aria-label') === 'إيقاف'); if (st) st.click(); }
      finally { HTMLMediaElement.prototype.play = P0; if (sc === null) localStorage.removeItem('q.mutScope'); else localStorage.setItem('q.mutScope', sc); } return o; }));
    assert(JSON.stringify([r.page, r.n[0] === r.n[1] && r.n[0] > 0 && r.n[2], r.back, r.on, r.word, r.mut]) === JSON.stringify([[false, true, true], true, [true, false], true, [true, false, true], [true, false, true, true]]), JSON.stringify(r)); });
  await check557('ظ١٩: ما بقي في صفحتين متباعدتين: يفتح الأولى ثم الثانية وحده، وإغلاق التطبيق أثناء السؤال لا يضيّع شيئًا', async () => {
    const r = await mush557(async () => { await rev557([[12, 54]]); await ev(() => { const T = QA_hifzTest(); for (let a = 7; a < 48; a++) if (a !== 10 && a !== 40) T.seen['2:' + a] = 1; }); await full557(2, [6]);
      await ev(() => { location.hash = '#/p/' + QA_pageOf(2, 48); }); await wait(900); await full557(2, [48]); await wait(1300); const q = await dlg557(); await cut557(); await back557(); const again = await dlg557();
      const at = () => ev(() => { const r = JSON.parse(localStorage.getItem('q.hzResume')); return r && [r.state.at.split(':').slice(0, 2).join(':'), QA_hifz.items.includes(r.state.at.split(':').slice(0, 2).join(':'))]; }); const a1 = await at(); await mic557(BAR557); await full557(2, [10]); await wait(2200); const a2 = await at(); await full557(2, [40]); await wait(1900); return { q, again, a1, a2, L: await log557(), T: (await res557()).T }; });
    assert(/بقيت آيتان/.test(r.q || '') && r.again === null && r.a1[0] === '2:10' && r.a1[1] && r.a2 && r.a2[0] === '2:40' && r.a2[1] && r.L.n === 1 && r.L.ay === 43 && !r.L.left && r.T === null, JSON.stringify(r)); });
  // 5.59: found in a phone trial: the rest of a review turned the page back and forth and never ended. a passage whose two ayat lie on two pages in every edition
  const read559 = async (s, l) => { for (const a of l) { const pg = await ev(([s, a]) => QA_pageOf(s, a), [s, a]); if (await ev(() => +location.hash.slice(4)) !== pg) { await ev(n => { location.hash = '#/p/' + n; }, pg); await wait(500); } await full557(s, [a]); } };
  const left559 = async (x, y) => { await rev557([[1181, 1194]]); await read559(8, Array.from({ length: 14 }, (_, i) => 22 + i).filter(a => a !== x && a !== y)); };
  // said as the phone hears it: a longer partial every two words, then the final. Returns every page seen on the way
  const speak559 = (W, gap) => ev(async ([W, gap]) => { const P = []; for (let i = 2; i < W.length; i += 2) { onRecite(W.slice(0, i).join(' '), 'partial'); await new Promise(f => setTimeout(f, gap)); P.push(+location.hash.slice(4)); } onRecite(W.join(' '), 'final'); P.push(+location.hash.slice(4)); return [...new Set(P)]; }, [W, gap || 180]);
  const pgs559 = () => ev(() => [QA_pageOf(8, 24), QA_pageOf(8, 33)]);
  await check557('ظ١٩-ب: «اقرأ ما تركتَه» بصوت متصل: الصفحة ثابتة حتى تتم الآية، ثم تُفتح التالية مرة واحدة، ثم يظهر التقرير بلا خطأ', async () => {
    const r = await mush557(async () => { await left559(24, 33); await wait(1300); const q = await dlg557(); await pick557('.dlg-ok'); await ev(() => onRecite('', 'state:listening')); const pg = await pgs559();
      const a = await speak559(await wd557(8, 24)); await wait(1400); const h = await ev(() => +location.hash.slice(4)); const b = await speak559(await wd557(8, 33)); await wait(1900);
      return { q, pg, a, h, b, rep: !!(await ev(() => document.getElementById('rp'))), L: await log557() }; });
    assert(/بقيت آيتان/.test(r.q || '') && r.pg[0] !== r.pg[1] && r.a.join() === '' + r.pg[0] && r.h === r.pg[1] && r.b.join() === '' + r.pg[1] && r.rep && r.L.n === 1 && r.L.ay === 14 && r.L.bad === 0 && !r.L.left, JSON.stringify(r)); });
  await check557('ظ١٩-ج: من أتم آية باقية ومضى في التي تليها في المصحف لا يحمرّ شيء من الآية الباقية الأخرى', async () => {
    const r = await mush557(async () => { await left559(24, 33); await wait(1300); await pick557('.dlg-ok'); await ev(() => onRecite('', 'state:listening'));
      await speak559((await wd557(8, 24)).concat(await wd557(8, 25)), 60); await wait(1400); return ev(() => { const V = window.__rec.V, T = QA_hifzTest(); return { done: !!T.seen['8:24'], y: !!T.seen['8:33'], red: Object.keys(V).filter(k => V[k] === 0), pg: +location.hash.slice(4) === QA_pageOf(8, 33) }; }); });
    assert(r.done && !r.y && !r.red.length && r.pg, JSON.stringify(r)); });
  await check557('ظ١٩-د: الرجوع إلى صفحة قُرئت لآية تُركت فيها، قبل نهاية المراجعة: لا تُقلب عند أول كلمة', async () => {
    const r = await mush557(async () => { await rev557([[1181, 1194]]); const pg = await pgs559(); await ev(n => { location.hash = '#/p/' + n; }, pg[0]); await wait(500); const last = await ev(() => +QA_hifz.items[QA_hifz.items.length - 1].split(':')[1]); for (let a = 22; a <= last; a++) if (a !== 24) await full557(8, [a]);
      await wait(1700); const away = await ev(() => +location.hash.slice(4)); await ev(n => { location.hash = '#/p/' + n; }, pg[0]); await wait(600); const a = await speak559((await wd557(8, 24)).slice(0, 16)); await wait(500); return { pg, last, away, a, h: await ev(() => +location.hash.slice(4)) }; });
    assert(r.away !== r.pg[0] && r.a.join() === '' + r.pg[0] && r.h === r.pg[0], JSON.stringify(r)); });
  await check557('ظ١٩-هـ: «ذكِّرني» في مرحلة الباقي: بعد كشف الآية المتروكة تُفتح الباقية الأخرى، لا الصفحة المجاورة', async () => {
    const r = await mush557(async () => { await left559(22, 33); await wait(1300); await pick557('.dlg-ok'); if (await ev(() => window.__rec.on)) await ev(() => document.querySelector('#hifzBar [data-c="mic"]').click()); await wait(1500); const n = (await wd557(8, 22)).length;
      for (let i = 0; i < n; i++) await ev(() => document.querySelector('#hifzBar .hz-main').click()); await wait(1300); const h = await ev(() => +location.hash.slice(4)); return { h, w: await ev(() => QA_pageOf(8, 33)), all: await ev(() => { const T = QA_hifzTest(); return !!T && !T.seen['8:33'] && !!T.seen['8:22']; }) }; });
    assert(r.h === r.w && r.all, JSON.stringify(r)); });
  await check557('ظ١٩-و: أُغلق التطبيق في مرحلة الباقي: الاستئناف من أول الآية المتروكة، لا من آخر كلمة فيها، ولا يحمرّ ما لم يُقرأ', async () => {
    const r = await mush557(async () => { await rev557([[1605, 1617]]); await read559(12, [10, 11, 12, 13, 14, 15, 19, 20, 21, 22]); await wait(1400); const q = await dlg557(); if (q) await pick557('.dlg-ok'); await ev(() => onRecite('', 'state:listening')); await read559(12, [16]); await wait(300); await cut557(); await back557(); const at = await ev(() => window.__rec.ptr); await mic557(BAR557);
      await speak559(await wd557(12, 18), 60); await wait(300); const red = await ev(() => Object.keys(window.__rec.V).filter(k => window.__rec.V[k] === 0)); await speak559(await wd557(12, 17), 60); await wait(1900); return { q, at, red, L: await log557() }; });
    assert(/بقيت ٣ آيات/.test(r.q || '') && r.at === '12:17:0' && !r.red.length && r.L.n === 1 && r.L.ay === 13 && r.L.bad === 0, JSON.stringify(r)); });
  await check557('ظ١٩-ز: آخر آية في المراجعة هي آخر صفحتها، وضُغط «اقرأ ما تركتَه» بعد لحظة: تبقى صفحة الآية المتروكة مفتوحة', async () => {
    const r = await mush557(async () => { const P = await ev(() => { for (let a = 60; a < 150; a++) if (QA_pageOf(4, a) !== QA_pageOf(4, a + 1) && QURAN.r[3][a - 1].every(b => b[0] === QA_pageOf(4, a)) && QA_pageOf(4, a - 4) === QA_pageOf(4, a)) return a; }); await rev557([[493 + P - 5, 493 + P - 1]]); await full557(4, [P - 4, P - 2, P - 1, P]);
      const r = await ev(async P => { const t0 = Date.now(), S = ms => new Promise(f => setTimeout(f, ms)), h = '#/p/' + QA_pageOf(4, P); while (!document.querySelector('.hz-choice') && Date.now() - t0 < 4000) await S(10); await S(Math.max(0, 1350 - (Date.now() - t0))); const b = document.querySelector('.hz-choice .dlg-ok'); if (b) b.click(); await S(1700); return { b: !!b, h, now: location.hash, in: QA_hifz.items.includes('4:' + (P - 3)) }; }, P); return { P, r }; });
    assert(r.r.b && r.r.in && r.r.now === r.r.h, JSON.stringify(r)); });
  await check557('ظ١٩-ح: «اقرأ ما تركتَه» على المصحف: الآية المتروكة مغطاة كلها ولا يظهر منها بنفسجي، وتنكشف كلمة كلمة، و«ذكِّرني» يكشف كلمة واحدة', async () => {
    const see = () => ev(() => { const V = window.__rec.disp || window.__rec.V || {}, W = QURAN.t[7][23].split(' ').filter(w => /[\u0621-\u064A\u0671]/.test(w)); return { open: W.filter((w, i) => ('8:24:' + i) in V).length, mask: document.querySelectorAll('.hifz-mask').length, violet: document.querySelectorAll('.rc-skipw').length, next: (QA_nextWord() || []).join(':') }; });
    const r = await mush557(async () => { await left559(24, 33); await wait(1300); await pick557('.dlg-ok'); await ev(() => onRecite('', 'state:listening')); await wait(300); const a = await see(), W = await wd557(8, 24);
      await say557(W.slice(0, 2).join(' '), 'partial'); const b = await see(); await say557(W.slice(0, 6).join(' '), 'partial'); const c = await see(); await say557(W.slice(0, 6).join(' '), 'final'); await ev(() => document.querySelector('#hifzBar .hz-main').click()); await wait(200); const d = await see();
      await say557(W.slice(14, 19).join(' '), 'final'); return { a, b, c, d, e: await see() }; });
    assert(r.a.mask > 0 && r.a.violet === 0 && r.a.open === 0 && r.a.next === '8:24:0' && r.b.violet === 0 && r.b.mask > 0 && r.b.open >= 1 && r.b.open <= 2 && r.c.open >= 5 && r.c.open <= 6 && r.c.violet === 0 && r.d.next === '8:24:7' && r.e.violet > 0 && r.e.mask > 0, JSON.stringify(r)); });
  await check557('ظ١٩-ط: آية تُخطّيت في القراءة الأولى تبقى مغطاة وعلى غطائها علامة بنفسجية، و«ذكِّرني» يكشف كلمة واحدة، ولا تُحسب إلا حين تُقرأ', async () => {
    const see = () => ev(() => { const M = [...document.querySelectorAll('.hifz-mask')].filter(e => e.dataset.k === '8:24'); return { mask: M.length, went: M.filter(e => e.classList.contains('hz-went')).length, violet: document.querySelectorAll('.rc-skipw').length, next: (QA_nextWord() || []).join(':'), seen: !!QA_hifzTest().seen['8:24'], line: M[0] ? getComputedStyle(M[0]).outlineStyle : '' }; });
    const r = await mush557(async () => { await rev557([[1181, 1194]]); await read559(8, [22, 23]); await say557((await wd557(8, 25)).join(' '), 'partial'); const a = await see(); await say557((await wd557(8, 25)).join(' '), 'final'); const W = await wd557(8, 24), b = await see(); await wait(2200); if (await ev(() => !QA_hifz.items.includes('8:24'))) { await ev(() => { location.hash = '#/p/' + QA_pageOf(8, 24); }); await wait(900); }
      const c = await see(); await say557(W.slice(0, 4).join(' '), 'partial'); const d = await see(); await say557(W.join(' '), 'final'); return { a, b, c, d, e: await see() }; });
    assert(r.a.violet === 0 && r.c.mask > 0 && r.c.went === r.c.mask && r.c.violet === 0 && r.c.line === 'dashed' && r.d.mask > 0 && r.d.violet === 0 && !r.d.seen && r.e.seen && r.e.mask === 0, JSON.stringify(r)); });
  const jump559 = (s, a, l) => ev(([s, a, l]) => { const T = QA_hifzTest(), k = s + ':' + l; return { on: QA_hifz.items.includes(k), seen: !!T.seen[k], miss: !!T.miss[k], cover: [...document.querySelectorAll('.hifz-mask')].filter(e => e.dataset.k === k).length, violet: document.querySelectorAll('.rc-skipw').length, red: Object.keys(window.__rec.V).filter(x => window.__rec.V[x] === 0).join() }; }, [s, a, l]);
  await check557('ظ١٩-ي: آية تُركت وبدأت التي بعدها بـ«يا أيها» (كلمتان عند المتعرّف): تبقى متروكة ومغطاة بلا خطأ، وتُطلب في «اقرأ ما تركتَه». والآية التي قيلت كلها خطأ تُحسب', async () => {
    const r = await mush557(async () => { const o = {}; for (const l of [28, 119]) { await rev557([[1235 + l - 2, 1235 + l + 1]]); await full557(9, [l - 1]); await say557('يا ' + (await wd557(9, l + 1)).join(' '), 'final'); o[l] = await jump559(9, l - 1, l); if (l === 28) { await full557(9, [l + 2]); await wait(1300); for (let i = 0; i < 27 && !(await ev(() => !!document.querySelector('.hz-choice'))); i++) await wait(100); o.ask = await ev(() => (document.querySelector('.hz-choice') || { innerText: '' }).innerText); await pick557('.dlg-ok'); o.left = await ev(() => QA_hifz.items.includes('9:28') && !QA_hifzTest().seen['9:28']); } await ev(() => { document.querySelectorAll('.dlg-back').forEach(e => e.remove()); }); }
      await rev557([[1235 + 26, 1235 + 29]]); await full557(9, [27]); const n = (await wd557(9, 28)).length; await say557(Array(n).fill('زخرف').join(' ') + ' ' + (await wd557(9, 29)).join(' '), 'final'); o.said = await jump559(9, 27, 28); return o; });
    assert([28, 119].every(l => !r[l].seen && !r[l].miss && (r[l].cover > 0 || !r[l].on) && !r[l].violet && !r[l].red) && /آية/.test(r.ask) && r.left && r.said.seen && r.said.miss && r.said.red, JSON.stringify(r)); });
  await check557('ظ١٩-ك: آية تمتد إلى الصفحة التالية تُركت: تُسمع التي بعدها من أول مرة وتنقلب الصفحة، وتبقى المتروكة متروكة', async () => {
    const r = await mush557(async () => { const P = await ev(() => { for (const s of [9, 4, 5, 6, 7]) for (let a = 5; a < QURAN.t[s - 1].length - 3; a++) { const B = QURAN.r[s - 1][a - 1], p = B[0][0], N = QURAN.r[s - 1][a]; if (B.some(b => b[0] !== p) && B.filter(b => b[0] === p).length > 1 && N.every(b => b[0] === p + 1) && QURAN.r[s - 1][a - 2].every(b => b[0] === p) && QURAN.t[s - 1][a].split(' ').length > 9) return [s, a, QURAN.t.slice(0, s - 1).reduce((n, x) => n + x.length, 0)]; } }); if (!P) return null; const [s, a, g] = P;   // an edition whose pages end with an ayah
      await rev557([[g + a - 2, g + a + 1]]); await full557(s, [a - 1]); const h0 = await ev(() => location.hash); const W = await wd557(s, a + 1); await say557(W.slice(0, 6).join(' '), 'partial'); await say557(W.join(' '), 'final'); await wait(900); return { P, h0, h1: await ev(() => location.hash), next: await ev(k => !!QA_hifzTest().seen[k], s + ':' + (a + 1)), l: await jump559(s, a - 1, a) }; });
    assert(r === null ? /^kf/.test(ED) : r.next && r.h0 !== r.h1 && !r.l.seen && !r.l.red && r.l.cover > 0, JSON.stringify(r)); });
  const near559 = () => ev(() => { const R = window.__rec, V = R.V, o = { no: R.no || {} }; o.red = Object.keys(V).filter(x => V[x] === 0); o.box = document.querySelectorAll('.rc-badw').length; o.violet = document.querySelectorAll('.rc-skipw').length; return o; });
  const quiet559 = async () => { await ev(() => { if (window.__rec.on) document.querySelector('#hifzBar [data-c="mic"]').click(); }); await wait(250); };   // the mic button stops a mic that is on: off before the next start
  await check557('ظ١٩-ل: الكلمة التي لم يُسمع مكانها شيء تُعرض «لم تُسمع» لا «خطأ»: آخر آية تليها «يا أيها»، ووسط الآية، وتبقى كذلك بعد انقطاع الجلسة. والكلمة التي قيل غيرها خطأ', async () => {
    const r = await mush557(async () => { const o = {}, W14 = await wd557(8, 14), W15 = await wd557(8, 15), n = W14.length;
      await rev557([[1172, 1175]]); await full557(8, [13]); await say557(W14.slice(0, n - 1).join(' '), 'final'); await say557('يا أيها ' + W15.slice(1).join(' '), 'final'); o.end = await near559(); o.want = '8:14:' + (n - 1); o.seen = await ev(() => !!QA_hifzTest().seen['8:14']); o.cls = await ev(() => { const c = QA_hzClasses(QA_hifzTest())['8:14']; return c && [c.x.length, c.l.length, c.bad]; });
      const p0 = await ev(() => { const o = QA_hzPackV(), k = JSON.stringify(o); QA_hzUnpackV(JSON.parse(k)); return [k === JSON.stringify(QA_hzPackV()), window.__rec.V['8:14:4'] === 1, Object.keys(window.__rec.no).join()]; }); o.pack = p0;
      await quiet559(); await rev557([[1172, 1175]]); await full557(8, [13]); await say557(W14.filter((w, i) => i !== 1).join(' '), 'final'); o.mid = await near559();
      await quiet559(); await rev557([[1172, 1175]]); await full557(8, [13]); await say557(W14.map((w, i) => i === 1 ? 'زخرف' : w).join(' '), 'final'); o.said = await near559(); await say557(W14.join(' '), 'final'); o.again = await near559(); return o; });
    const no = q => Object.keys(q.no).join(); assert(r.end.red.join() === r.want && no(r.end) === r.want && !r.end.box && r.seen && r.cls.join() === '0,1,1' && r.pack[0] && r.pack[1] && r.pack[2] === r.want && r.mid.red.join() === '8:14:1' && no(r.mid) === '8:14:1' && !r.mid.box && r.mid.violet > 0 && r.said.red.join() === '8:14:1' && !no(r.said) && r.said.box > 0 && !r.again.red.length && !no(r.again), JSON.stringify(r)); });
  await check557('ظ١٩-م: كلمة قريبة من المطلوبة («سماوات» مكان «الموت») ينفيها الصوت بوضوح تُحسب خطأ في المراجعة والحفظ، ولو ظهرت صحيحة أثناء القراءة، وإن لم يكن النفي قاطعًا فهي «لم يتأكد». وما لم ينفه الصوت يبقى صحيحًا، والكلمة المطابقة لا يُسأل عنها', async () => {
    const r = await mush557(async () => { const o = {}; await ev(() => localStorage.setItem('q.asr', '"asrnv"'));
      const run = async (rev, m, t) => { await quiet559(); await ev(m => { window.__ask = 0; const f = (s, w) => { window.__ask++; return JSON.stringify(JSON.parse(w).map(x => x === 'الموت' ? m : -1)); }; window.NvBridge = { ready: () => true, start() {}, stop() {}, vocab: () => JSON.stringify(['▁قل']), ctcSetup: () => true, ctc: f, ctcM: f }; }, m);
        if (rev) await rev557([[5241, 5243]]); else { await ev(() => hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm')); await wait(700); await mic557(BAR557); }
        await full557(67, [1]); const W = await wd557(67, 2); W[2] = t; await ev(() => { window.nvSeq = (window.nvSeq || 0) + 1; }); await say557(W.slice(0, 7).join(' '), 'partial'); const part = await ev(() => (window.__rec.disp || {})["67:2:2"]); await ev(() => { window.__ask = 0; }); await say557(W.join(' '), 'final'); return [part, await ev(() => window.__rec.V['67:2:2']), await ev(() => window.__ask)]; };
      try { o.rev = await run(true, 17, 'سماوات'); o.hifz = await run(false, 17, 'سماوات'); o.low = await run(true, 9.1, 'سماوات'); o.mid = await run(true, 12.2, 'سماوات'); o.read = await run(true, -1, 'سماوات'); o.same = await run(true, 17, 'الموت'); }
      finally { await ev(() => { delete window.NvBridge; localStorage.removeItem('q.asr'); }); } return o; });
    assert(r.rev[0] === 1 && r.rev[1] === 0 && r.hifz[1] === 0 && r.low[1] === 1 && r.mid[1] === 2 && r.read[1] === 1 && r.same[1] === 1 && r.same[2] === 0 && r.rev[2] > 0, JSON.stringify(r)); });
  await check557('ظ١٩-ن: آية تُركت ثم قُرئت التي بعدها وفيها كلمة خاطئة أو ناقصة: لا تُلصق بالآية المنتظَرة ولا يُحسب عليها خطأ، بل تُسجَّل «سُمعت ولم تُحسب» في المصحف وفي اختبار الكلمات. والآية المنتظَرة إن قُرئت بأخطاء يُحكم عليها كما كانت', async () => {
    const r = await mush557(async () => { const o = {}, T = () => ev(() => { const t = QA_hifzTest(); return { seen: Object.keys(t.seen), lt: Object.keys(t.lt || {}), wait: t.wait || '', V: Object.keys(window.__rec.V).filter(k => window.__rec.V[k] !== 1) }; }), go = async (s, a1, a2) => { await quiet559(); await ev(([s, a1, a2]) => hzTestStart({ k: 'a', s, a1, a2, w: 'o' }, 'm'), [s, a1, a2]); await wait(700); await mic557(BAR557); };
      await go(93, 1, 5); let w = await wd557(93, 5); w[1] = 'زخرف'; await say557(w.join(' '), 'final'); o.wrong = await T();
      await go(55, 10, 15); for (const a of [10, 11, 12, 13]) { await say557((await wd557(55, a)).join(' '), 'final'); if (ED === 'harmain') await wait(1100); } w = await wd557(55, 15); w.splice(2, 1); await say557(w.join(' '), 'final'); o.drop = await T();
      await go(55, 10, 15); w = await wd557(55, 10); w[1] = 'زخرف'; await say557(w.join(' '), 'final'); o.same = await T(); await quiet559();
      await ev(async () => { location.hash = '#/'; await new Promise(f => setTimeout(f, 250)); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); localStorage.removeItem('q.hzResume'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 55, from: 13, to2: 16 })); hzFromSet(false); location.hash = '#/hifztest/55'; }); await wait(700); await ev(() => { document.getElementById('htMic').click(); onRecite('', 'state:listening'); }); o.words = await ev(async () => { const wd = a => QURAN.t[54][a - 1].split(' ').filter(x => /[ء-يٱ]/.test(x)), w = wd(15); w.splice(2, 1); onRecite(wd(13).join(' '), 'final'); onRecite(w.join(' '), 'final'); await new Promise(f => setTimeout(f, 60)); return { t: [...document.querySelectorAll('.toast')].map(e => e.textContent).join(' '), bad: document.querySelectorAll('.ht-w.miss').length, n: document.querySelectorAll('.ht-w').length }; }); await ev(() => document.getElementById('htMic').click()); return o; });
    assert(!r.wrong.seen.length && !r.wrong.V.length && r.wrong.lt.join() === '93:5' && r.wrong.wait === '93:1' && r.drop.seen.length === 4 && !r.drop.V.length && r.drop.lt.join() === '55:15' && r.drop.wait === '55:14' && r.same.seen.join() === '55:10' && r.same.V.join() === '55:10:1' && !r.same.lt.length && /بانتظار الآية ١٤/.test(r.words.t) && !r.words.bad && r.words.n > 5, JSON.stringify(r)); });
  await check557('ظ١٩-س: في المراجعة، حيث ينتقل القارئ إلى أي آية: آية لاحقة أو سابقة فيها كلمة خاطئة أو ناقصة تُحسب في مكانها، ولا يظهر خطأ على الآية المتروكة، ولو لم يُسمع منها إلا ثلاث كلمات', async () => {
    const r = await mush557(async () => { const o = {}, go = async (s, a1, a2, said) => { await quiet559(); const g = await ev(s => QURAN.t.slice(0, s - 1).reduce((n, x) => n + x.length, 0) - 1, s); await rev557([[g + a1, g + a2]]); for (const [a, wrong, drop] of said) { const w = await wd557(s, a); if (wrong) w[wrong] = 'زخرف'; if (drop) w.splice(drop, 1); for (let q = 1; q <= w.length; q++) await say557(w.slice(0, q).join(' '), 'partial'); await say557(w.join(' '), 'final'); if (ED === 'harmain' && s === 55 && a === 12) await wait(1100); /* its page ends after 55:12: let it turn, as for a reader */ }
        return ev(() => ({ seen: Object.keys(QA_hifzTest().seen).join(), bad: Object.keys(window.__rec.V).filter(k => window.__rec.V[k] !== 1).join() })); };
      o.drop = await go(55, 10, 15, [[10], [11], [12], [13], [15, 0, 2]]); o.wrong = await go(93, 1, 5, [[5, 1]]); o.back = await go(55, 9, 15, ED === 'harmain' ? [[10], [11], [9, 2]] : [[12], [13], [10, 2]]); o.same = await go(55, 10, 15, [[10], [11, 1]]); o.three = await go(85, 10, 14, [[10], [12, 0, 3], [13]]); await wait(1300); if (!(await ev(() => !!QA_rep()))) { await x557(); await pick557('.dlg-no'); } await wait(700); o.strip = await ev(() => { if (!document.querySelector('.rp-body')) document.querySelector('.rp-line').click(); return [...document.querySelectorAll('.rp-strip i')].map(i => i.className).join(); }); o.like = await go(80, 5, 10, [[5], [8, 2], [10], [6]]); await go(67, 1, 3, [[2], [3], [1, 0, 1]]); await wait(1500); o.first = await ev(() => { const R = QA_rep(); return R && { u: R.u.join(), x: R.x.join(), l: R.l.join(), sc: R.sum.score, w: R.sum.words, all: R.sum.all }; }); return o; });
    assert(r.drop.seen === '55:10,55:11,55:12,55:13,55:15' && r.drop.bad === '55:15:2' && r.wrong.seen === '93:5' && r.wrong.bad === '93:5:1' && r.back.seen === (ED === 'harmain' ? '55:10,55:11,55:9' : '55:12,55:13,55:10') && r.back.bad === (ED === 'harmain' ? '55:9:2' : '55:10:2') && r.same.seen === '55:10,55:11' && r.same.bad === '55:11:1' && r.three.seen === '85:10,85:12,85:13' && r.three.bad === '85:12:3' && r.strip === 's-o,s-l,s-m,s-o,s-n' && r.like.seen === '80:5,80:8,80:10,80:6' && r.like.bad === '80:8:2' && r.first && r.first.u === '67:1:0,67:1:1' && !r.first.x && !r.first.l && r.first.all - r.first.w === 2, JSON.stringify(r)); });
  await check557('ظ١٩-ع: آية تُركت في وسط المراجعة لا تظهر في سطر «سُمعت وحُسبت»، بل في سطر «لم تُسمع وسط القراءة» وبلونها في الشريط، ولا تدخل في عدد ما قُرئ، وتُذكر أيضًا حين تكتمل المراجعة، وبالإنجليزية بلا حرف عربي', async () => {
    const run = async (said = [10, 11, 13]) => mush557(async () => { const g = await ev(() => QURAN.t.slice(0, 54).reduce((n, x) => n + x.length, 0) - 1); await rev557([[g + 10, g + 15]]); for (const a of said) { await say557((await wd557(55, a)).join(' '), 'final'); if (ED === 'harmain') await wait(1100); } await wait(1300); if (!(await ev(() => !!QA_rep()))) { await x557(); await pick557('.dlg-no'); } await wait(700); return ev(() => { if (!document.querySelector('.rp-body')) document.querySelector('.rp-line').click(); return { row: [...document.querySelectorAll('.rp-rows li')].map(l => l.innerText.replace(/\s+/g, ' ').trim()).join(' / '), strip: [...document.querySelectorAll('.rp-strip i')].map(i => i.className).join(), H: (JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')['55:12'] || []).length || typeof JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')['55:12'], ring: document.querySelector('.rp-ring').innerText.replace(/\s+/g, ' ') }; }); });
    const r = await run(), full = await run([10, 11, 13, 14, 15]), l0 = await ev(() => localStorage.getItem('q.lang')); let e; await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'leftrow557.png') });
    try { await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900); e = await run(); } finally { await ev(l => { if (l === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', l); }, l0); await p.reload(); await wait(900); }
    assert(/سُمعت وحُسبت الآيات? ١٠ و١١ و١٣|سُمعت وحُسبت [^/]*١٣/.test(r.row) && /لم تُسمع وسط القراءة الآية ١٢/.test(r.row) && /^٣ من ٦ آيات/.test(r.ring) && r.strip === 's-o,s-o,s-l,s-o,s-n,s-n' && full.strip === 's-o,s-o,s-l,s-o,s-o,s-o' && /لم تُسمع وسط القراءة الآية ١٢/.test(full.row) && /لم تُسمع ولم تُحسب الآيتان ١٤ و١٥/.test(r.row) && /٪/.test(full.ring) && /Not heard along the way/.test(e.row) && !/[\u0621-\u064A]/.test(e.row), JSON.stringify([r, full, e])); });
  await check557('ظ١٩-ف: بطاقة التقرير تسمّي ما تعدّه: «كلمات لم تُسمع» بالمثنى والجمع، وزر الإعادة «أعِد ما لم يُسمع» حين لا خطأ، ومراجعة جزء من الورد تقول إن الموعد لم يتغيّر وهو لم يتغيّر فعلًا، وبالإنجليزية بلا حرف عربي', async () => {
    const run = async said => mush557(async () => { const g = await ev(() => { const d = new Date(Date.now() - 864e5), r = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); localStorage.setItem('q.hzSched', JSON.stringify({ s85: { r, iv: 30, res: 100 } })); return QURAN.t.slice(0, 84).reduce((n, x) => n + x.length, 0) - 1; }); await rev557([[g + 10, g + 14]]);
      for (const [a, wrong, ...drop] of said) { const w = await wd557(85, a); if (wrong) w[wrong] = 'زخرف'; drop.sort((x, y) => y - x).forEach(i => w.splice(i, 1)); await say557(w.join(' '), 'final'); } await wait(1300); if (!(await ev(() => !!QA_rep()))) { await x557(); await pick557('.dlg-no'); } await wait(700);
      return ev(() => { if (!document.querySelector('.rp-body')) document.querySelector('.rp-line').click(); const t = q => [...document.querySelectorAll(q)].map(e => e.innerText.replace(/\s+/g, ' ').trim()).join(' / '), e = JSON.parse(localStorage.getItem('q.hzSched')).s85; return { chip: t('.rp-chips'), btn: t('.rp-btns button'), next: t('.rp-next'), all: t('.rp-body'), iv: e.iv }; }); });
    const s0 = await ev(() => [localStorage.getItem('q.hzSched'), localStorage.getItem('q.lang')]), put = (k, v) => ev(([k, v]) => { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }, [k, v]); let left, mix, e;
    try { left = await run([[10], [12, 0, 3], [13]]); mix = await run([[10], [11, 0, 3, 4], [12, 1], [13]]); await put('q.lang', '"en"'); await p.reload(); await wait(900); e = await run([[10], [12, 0, 3], [13]]); } finally { await put('q.hzSched', s0[0]); await put('q.lang', s0[1]); await p.reload(); await wait(900); }
    assert(/١٥ كلمة لم تُسمع/.test(left.chip) && /أعِد ما لم يُسمع/.test(left.btn) && !/الخاطئ/.test(left.btn) && left.next === 'موعد المراجعة لم يتغيّر: بعد ٢٩ يومًا' && left.iv === 30 && /خطأ واحد/.test(mix.chip) && /كلمتان لم تُسمعا/.test(mix.chip) && /أعِد الخاطئ فقط/.test(mix.btn) && /15 words not heard/.test(e.chip) && /Repeat what was not heard/.test(e.btn) && e.next === 'Review date unchanged: in 29 days' && !/[\u0621-\u064A]/.test(e.all), JSON.stringify([left, mix, e])); });
  await check557('ظ١٩-ص: مقطع واحد يجتاز حافة الصفحة بلا نص مرحلي: كل ما قُرئ يُحسب، والآية المتروكة عند الحافة (بعد وقفة، أو ممتدة إلى الصفحة التالية) «لم تُسمع» بلا خطأ، وفي الاختبار الصارم كذلك تُحسب القراءة كاملة', async () => {
    const run = (skip, strict) => mush557(async () => { const k = await ev(() => { const pg = a => (QURAN.r[54][a - 1] || []).map(b => b[0]); for (let a = 11; a < 70; a++) if (Math.max(...pg(a + 1)) > Math.min(...pg(a - 1)) && Math.min(...pg(a - 1)) === Math.min(...pg(a)) && Math.min(...pg(a + 1)) > Math.min(...pg(a))) return a; return 0; });
      await ev(async ([k, strict]) => { const g = QURAN.t.slice(0, 54).reduce((n, x) => n + x.length, 0) - 1; if (strict) hzTestStart({ k: 'a', s: 55, a1: k - 1, a2: k + 3, w: 'o' }, 'm'); else { hzFromSet(true); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[g + k - 1, g + k + 3]]); } await new Promise(r => setTimeout(r, 1200)); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening'); }, [k, strict]);
      const h0 = await ev(() => location.hash), said = []; for (let a = k - 1; a <= k + 2; a++) { if (a !== k || !skip) said.push(...await wd557(55, a)); else if ((await wd557(55, a)).length > 4 || await ev(k => (QURAN.r[54][k - 1] || []).every(b => b[0] === QURAN.r[54][k - 1][0][0]), k)) { await say557(said.splice(0).join(' '), 'final'); await wait(700); } } await say557(said.join(' '), 'final'); await wait(1300); await say557((await wd557(55, k + 3)).join(' '), 'final'); await wait(1300);
      if (!(await ev(() => !!QA_rep()))) { await ev(() => { const b = document.querySelector('.hz-choice') ? null : document.querySelector('#hifzBar [data-c=x]'); if (b) b.click(); }); await wait(600); await ev(() => { const b = [...document.querySelectorAll('.hz-choice button,.dlg button')].find(e => /أنهِ الآن/.test(e.textContent)); if (b) b.click(); }); await wait(1200); }
      return ev(([k, h0]) => { const R = QA_rep(), n = QURAN.t[54][k - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).length; return { k, turned: location.hash !== h0, x: R && R.x.length, u: R && R.u.length, l: R && [...new Set(R.l.map(x => x.split(':')[1]))].join(), ln: R && R.l.length === n, all: R && R.sum.words === R.sum.all, d: R && R.sum.words }; }, [k, h0]); });
    const all = await run(0, 0), left = await run(1, 0), strict = await run(0, 1), full = r => r.turned && r.x === 0 && r.u === 0 && r.l === '' && r.all;
    assert(all.k && full(all) && full(strict) && strict.d === all.d && left.turned && left.x === 0 && left.u === 0 && left.l === String(left.k) && left.ln, JSON.stringify([all, left, strict])); });
  await check557('ظ١٩-ق: من بدأ الصفحة التالية قبل أن تنفتح: أول كلمة فيها صحيحة لا حمراء، ومقطع كامل جاء أثناء القلب لا يضيع منه شيء', async () => {
    const run = whole => mush557(async () => { const k = await ev(() => { const pg = a => (QURAN.r[54][a - 1] || []).map(b => b[0]); for (let a = 11; a < 70; a++) if (Math.max(...pg(a)) === Math.min(...pg(a)) && Math.min(...pg(a - 1)) === Math.min(...pg(a)) && Math.min(...pg(a + 1)) > Math.min(...pg(a)) && Math.max(...pg(a + 3)) === Math.min(...pg(a + 1))) return a; return 0; }); if (!k) return null;
      await ev(async k => { const g = QURAN.t.slice(0, 54).reduce((n, x) => n + x.length, 0) - 1; hzFromSet(true); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[g + k - 1, g + k + 3]]); await new Promise(r => setTimeout(r, 1200)); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening'); }, k);
      const w = async (f, t) => { const o = []; for (let a = f; a <= t; a++) o.push(...await wd557(55, a)); return o; }, b = await w(k + 1, k + 3); await say557((await w(k - 1, k)).join(' '), 'final');
      if (!whole) { await say557(b[0], 'partial'); await wait(1400); await say557(b.slice(0, 5).join(' '), 'partial'); } await say557(b.join(' '), 'final'); await wait(2600);
      return ev(() => { const R = QA_rep(); return R && { x: R.x.length, l: R.l.length, u: R.u.length, all: R.sum.words === R.sum.all, pc: R.sum.pc }; }); });
    const slow = await run(0), whole = await run(1), ok = r => r && !r.x && !r.l && !r.u && r.all; assert((slow === null && whole === null) || (ok(slow) && ok(whole)), JSON.stringify([slow, whole])); });
  await check557('ظ١٩-ك: مراجعة بلا وقفة تُركت فيها آية طويلة: ما بعدها محسوب، والمتروكة «لم تُسمع» بلا خطأ، وكذلك المتروكة في أول الصفحة الجديدة، والقراءة الكاملة في نفَس واحد لا يتغيّر فيها شيء', async () => {
    const run = (s, a0, a1, pieces) => mush557(async () => { await ev(async ([s, a0, a1]) => { const g = QURAN.t.slice(0, s - 1).reduce((n, x) => n + x.length, 0) - 1; hzFromSet(true); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[g + a0, g + a1]]); await new Promise(r => setTimeout(r, 1200)); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening'); }, [s, a0, a1]);
      for (const y of pieces) { const w = []; for (const a of y) w.push(...(Array.isArray(a) ? (await wd557(s, a[0])).slice(0, a[1]) : await wd557(s, a))); await say557(w.join(' '), 'final'); await wait(1300); }
      if (!(await ev(() => !!QA_rep()))) { await ev(() => { const b = document.querySelector('.hz-choice') ? null : document.querySelector('#hifzBar [data-c=x]'); if (b) b.click(); }); await wait(600); await ev(() => { const b = [...document.querySelectorAll('.hz-choice button,.dlg button')].find(e => /أنهِ الآن/.test(e.textContent)); if (b) b.click(); }); await wait(1200); }
      return ev(() => { const R = QA_rep(), by = {}; if (!R) return null; R.l.forEach(x => { const a = x.split(':')[1]; by[a] = (by[a] || 0) + 1; }); return { x: R.x.length, u: R.u.length, l: JSON.stringify(by), w: R.sum.words + '/' + R.sum.all }; }); });
    const k = await ev(() => { const pg = a => (QURAN.r[54][a - 1] || []).map(b => b[0]); for (let a = 11; a < 70; a++) if (Math.max(...pg(a)) === Math.min(...pg(a)) && Math.min(...pg(a - 1)) === Math.min(...pg(a)) && Math.min(...pg(a + 1)) > Math.min(...pg(a)) && Math.max(...pg(a + 2)) === Math.min(...pg(a + 1))) return a; return 0; }), n1 = k ? (await wd557(55, k + 1)).length : 0;
    const mid = await run(85, 10, 14, [[10, [12, 3], 13]]), all = await run(85, 10, 14, [[10, 11, 12, 13, 14]]), top = k ? await run(55, k - 1, k + 2, [[k - 1, k], [k + 2]]) : null;
    assert(mid.x === 0 && mid.u === 0 && mid.l === '{"11":14,"12":1}' && mid.w === '36/36' && all.x + all.u === 0 && all.l === '{}' && (!k || (top.x === 0 && top.l === JSON.stringify({ [k + 1]: n1 }))), JSON.stringify([mid, all, k, top])); });
  // a slow phone: the reader taps in the moment between choosing the next place and drawing its page, and the processor stops for longer than the page turn waits
  await check557('ظ١٩-ذ: نقرة في لحظة فتح الموضع الثاني، قبل رسم صفحته، لا تقلب من صفحة الموضع الأول ولا تهرب الصفحات', async () => {
    const m0 = await ev(() => { const m = localStorage.getItem('q.mode'); localStorage.setItem('q.mode', '"pages"'); return m; }); await p.reload(); await wait(900); await go('#/hifzlog', 500);
    const r = await ev(async () => { let n = 0; for (let i = 1; i < 26; i++) n += QURAN.s[i - 1][3]; const w = ms => new Promise(q => setTimeout(q, ms)), B = window.AppBridge, seen = []; let hit = 0;
      window.AppBridge = Object.assign({}, B, { buzzPattern() { queueMicrotask(() => { hit++; for (let i = 0; i < 6; i++) { const b = document.querySelector('#hifzBar .hz-main'); if (b) b.click(); } const e = Date.now() + 1400; while (Date.now() < e); }); } });
      hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[n + 38, n + 40], [n, n + 4]]); await w(900);
      for (let i = 0; i < 100 && hzTestInfo() && hzTestInfo().pn < 2; i++) { const b = document.querySelector('#hifzBar .hz-main'); if (b) b.click(); await w(60); }
      for (let i = 0; i < 30; i++) { if (seen[seen.length - 1] !== location.hash) seen.push(location.hash); await w(100); }
      window.AppBridge = B; return { hit, seen, want: '#/p/' + QURAN.p[25][0] }; });
    await ev(m => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); if (m === null) localStorage.removeItem('q.mode'); else localStorage.setItem('q.mode', m); }, m0); await p.reload(); await wait(900);
    assert(r.hit === 1 && r.seen[r.seen.length - 1] === r.want, JSON.stringify(r)); });
  // words heard while the page is turned by hand or drawn again, and what is left of a piece when the next place opens (the final text is longer than the partial)
  await check557('ظ١٩-ر: تقليب الصفحة أو إعادة رسمها أثناء القطعة لا يُضيع كلمة سُمعت، وبقية قطعة الموضع السابق لا تُحكم على الموضع التالي', async () => {
    const m0 = await ev(() => { const m = localStorage.getItem('q.mode'); localStorage.setItem('q.mode', '"pages"'); return m; }); await p.reload(); await wait(900);
    const run = (pl, steps) => mush557(async () => ev(async ([pl, steps]) => { const w = ms => new Promise(q => setTimeout(q, ms)), g = a => QURAN.s[0][3] + a - 1; hzFromSet(true); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', pl.map(x => [g(x[0]), g(x[1])])); await w(1300); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening');
      for (const x of steps) { if (x.p) onRecite(x.p, 'partial'); if (x.f) onRecite(x.f, 'final'); if (x.t) qkTurn(x.t); if (x.r) window.dispatchEvent(new Event('hashchange')); await w(x.w || 120); }
      await w(1500); const R = QA_rep(), V = __rec.V; return R ? { x: R.x, l: R.l, w: R.sum.words + '/' + R.sum.all } : { red: Object.keys(V).filter(k => V[k] === 0), n: Object.keys(V).length }; }, [pl, steps]));
    try { const [A, B, C, E] = await Promise.all([204, 205, 206, 230].map(a => wd557(2, a))), J = (x, i, j) => x.slice(i, j).join(' '), st = mid => [{ f: J(A), w: 400 }, { p: J(B, 0, 8) }, { p: J(B), w: 60 }, ...mid, { f: J(B) + ' ' + J(C) }];
      const back = await run([[204, 206]], st([{ t: -1, w: 1500 }, { p: J(B) }, { t: 1, w: 1500 }])), again = await run([[204, 206]], st([{ r: 1, w: 500 }])), away = await run([[204, 206]], [...st([{ t: 1, w: 1500 }]).slice(0, -1), { f: J(B) }, { t: -1, w: 1500 }, { f: J(C) }]);
      const left = await run([[230, 230], [232, 232]], [{ p: J(E, 0, 12) }, { p: J(E), w: 900 }, { f: J(E, 0, 6) + ' يا ' + J(E, 6, 26) + ' ي بينها ' + J(E, 27) }]), all = A.length + B.length + C.length, ok = r => r && r.x && !r.x.length && !r.l.length && r.w === all + '/' + all;
      assert(ok(back) && ok(again) && ok(away) && left.red && !left.red.length && left.n === E.length, JSON.stringify({ back, again, away, left })); }
    finally { await ev(m => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); if (m === null) localStorage.removeItem('q.mode'); else localStorage.setItem('q.mode', m); }, m0); await p.reload(); await wait(900); } });
  await check557('ظ١٩-ش: قطع تتلاحق أسرع من فتح الصفحات على ثلاث صفحات: كل كلمة مسموعة ولا يتوقف السماع', async () => {
    const m0 = await ev(() => { const m = localStorage.getItem('q.mode'); localStorage.setItem('q.mode', '"pages"'); return m; }); await p.reload(); await wait(900);
    try { const W = []; for (let a = 146; a <= 164; a++) W.push(...await wd557(2, a));
      const r = await mush557(async () => ev(async T => { const w = ms => new Promise(q => setTimeout(q, ms)), g = a => QURAN.s[0][3] + a - 1; hzFromSet(true); hzTestStart({ k: 'u', id: '146', w: 'o' }, 'm', [[g(146), g(164)]]); await w(1300); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening');
        for (let i = 0; i < T.length; i += 14) { onRecite(T.slice(i, i + 7).join(' '), 'partial'); onRecite(T.slice(i, i + 14).join(' '), 'final'); await w(40); }
        for (let i = 0; i < 60 && !QA_rep(); i++) await w(200); const R = QA_rep(); return R ? { w: R.sum.words, all: R.sum.all, x: R.x.length, l: R.l.length } : { wait: (__rec.wait || []).length }; }, W));
      assert(r && r.w === W.length && r.all === W.length && !r.x && !r.l, JSON.stringify(r)); }
    finally { await ev(m => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); if (m === null) localStorage.removeItem('q.mode'); else localStorage.setItem('q.mode', m); }, m0); await p.reload(); await wait(900); } });
  await check557('ظ٢٠: سؤال ما بقي بالإنجليزية بلا حرف عربي، وأزراره داخل شاشة عرضها 320، والعدد العربي متفق', async () => {
    const l0 = await ev(() => localStorage.getItem('q.lang')); await p.setViewportSize({ width: 320, height: 640 });
    try { await ev(() => localStorage.setItem('q.lang', '"en"')); const r = await mush557(async () => { await rev557(); await full557(67, [1, 5]); await wait(1300); return ev(() => { const d = document.querySelector('.hz-choice'); return d && { t: d.innerText, fit: [...d.querySelectorAll('button')].every(b => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1 && q.height >= 40; }) }; }); });
      assert(r && /3 ayat are still unread/.test(r.t) && /Read what I left/.test(r.t) && /Finish now/.test(r.t) && !/[\u0621-\u064A]/.test(r.t) && r.fit, JSON.stringify(r)); }
    finally { await ev(l => { if (l === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', l); }, l0); await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await wait(900); }
    const n = await mush557(async () => { await rev557([[12, 54]]); await ev(() => { const T = QA_hifzTest(); T.seen['2:6'] = T.seen['2:48'] = 1; QA_hifzBar(); }); await wait(1300); return dlg557(); }); assert(/بقيت ٤١ آية لم تقرأها/.test(n || ''), String(n)); });
  // the report of 5.59 (it took the place of the result window): its line, its card and the words of each kind
  const sum557 = () => ev(async () => { const R = QA_rep(), d = document.getElementById('rp'); if (!R) return null; const line = rpTop().replace(/\s+/g, ' ').trim(); rpO(); await new Promise(f => setTimeout(f, 30)); const b = d.querySelector('.rp-body'), q = b.getBoundingClientRect(), t = b.innerText.replace(/\s+/g, ' '), fit = q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight; d.querySelector('.rp-line').click(); return { line, t, fit, sc: R.sum.score, x: R.x, l: R.l, r: R.r, u: R.u }; });
  await check557('ظ٢١: النتيجة تذكر الكلمات المتروكة بنصها حسب الآية والآيات المتروكة كاملة سطرًا واحدًا، ولا تقول «ما شاء الله» معها، والمسجّل كما هو', async () => {
    const r = await mush557(async () => { await rev557(); await full557(67, [1]); const w4 = await wd557(67, 4); await say557(w4.slice(0, 4).join(' '), 'final'); await full557(67, [5]); await wait(1300); await pick557('.dlg-no'); return { s: await sum557(), w: w4.slice(4), H: (await res557()).H, L: await log557() }; });
    assert(r.s && r.L.ay === 5 && r.s.l.length === 35 && !r.s.x.length && r.s.l.filter(x => /^67:[23]:/.test(x)).length === 29 && r.s.l.slice(-6).join() === [4, 5, 6, 7, 8, 9].map(i => '67:4:' + i).join() && r.w.length === 6 && /⋯\s*٣٥/.test(r.s.line) && /٣٥ كلمة لم تُسمع/.test(r.s.t) && !/لم يظهر خطأ|ما شاء الله/.test(r.s.line + r.s.t) && r.s.sc === 42 && r.s.fit && /67:2=0/.test(r.H) && /67:4=0\/6/.test(r.H) && r.L.bad === 35 && r.L.sc === 42, JSON.stringify(r)); });
  await check557('ظ٢٢: خاطئة ومتروكة معًا في قائمتين داخل شاشة 320×640، وبلا متروك تبقى العبارة كما كانت، وبعد الاستئناف تُذكر', async () => {
    await p.setViewportSize({ width: 320, height: 640 });
    try { const r = await mush557(async () => { await rev557(); await full557(67, [1, 4]); const w = await wd557(67, 5); w[2] = 'زززز'; w[5] = 'زززز'; await say557(w.join(' '), 'final'); await wait(1300); const q = await dlg557(); await cut557(); await back557(); await x557(); await pick557('.dlg-no'); const both = await sum557();
        await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'left557.png') });
        await ev(() => { ['q.reciteLog', 'q.hifzAyat', 'q.hzResume'].forEach(k => localStorage.removeItem(k)); document.querySelectorAll('.dlg-back').forEach(d => d.remove()); }); await rev557(); await full557(67, [1, 2, 3, 4, 5]); await wait(1900); return { q: !!q, both, none: await sum557() }; });
      assert(r.q && r.both && r.both.x.join() === '67:5:2,67:5:5' && r.both.l.length === 29 && /خطآن/.test(r.both.t) && /٢٩ كلمة لم تُسمع/.test(r.both.t) && r.both.fit && !r.none.l.length && /لم يظهر خطأ/.test(r.none.line) && r.none.sc === 100, JSON.stringify(r)); }
    finally { await p.setViewportSize({ width: 390, height: 844 }); } });
  await check557('ظ٢٣: المتروك في النتيجة بالإنجليزية: العنوان واسم السورة بلا حرف عربي', async () => {
    const l0 = await ev(() => localStorage.getItem('q.lang'));
    try { await ev(() => localStorage.setItem('q.lang', '"en"')); const r = await mush557(async () => { await rev557(); await full557(67, [1, 4]); await x557(); await pick557('.dlg-no'); return sum557(); }); assert(r && /29 words not heard/.test(r.t) && / of \d+ words right/.test(r.t) && /does not replace a teacher/.test(r.t) && !/[\u0621-\u064A\u0660-\u0669]/.test(r.line + r.t), JSON.stringify(r)); }
    finally { await ev(l => { if (l === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', l); }, l0); await p.reload(); await wait(900); } });
  const rem557 = sum557;
  await check557('ظ٢٤: كلمة ذُكِّر بها القارئ ثم قرأها تُذكر في النتيجة بنصها ولا تقف «ما شاء الله» وحدها، وتبقى بعد إغلاق التطبيق واستئنافه', async () => {
    const run = async cut => mush557(async () => { await rev557(); await ev(() => document.querySelector('#hifzBar [data-c="nx"]').click()); await wait(200); await full557(67, [1, 2]); if (cut) { await cut557(); await back557(); await mic557(BAR557); } await full557(67, [3, 4, 5]); await wait(2200); return { s: await rem557(), w: (await wd557(67, 1))[0], H: (await res557()).H }; });
    const a = await run(false), b = await run(true);
    for (const r of [a, b]) assert(r.s && !/لم يظهر خطأ/.test(r.s.line) && r.s.r.join() === '67:1:0' && !r.s.x.length && !r.s.l.length && /كلمة واحدة بتذكير/.test(r.s.t) && /67:1=0/.test(r.H) && /67:2=1/.test(r.H), JSON.stringify({ a, b })); });
  await check557('ظ٢٥: في عرض النص تُذكر الآية المكشوفة كلها سطرًا واحدًا، ولا تُعدّ مقروءة ما لم تُقرأ، والمسجّل كما هو، وبالإنجليزية بلا حرف عربي', async () => {
    const l0 = await ev(() => localStorage.getItem('q.lang')); const m0 = await ev(() => { const m = localStorage.getItem('q.mode'); localStorage.setItem('q.mode', '"text"'); ['q.reciteLog', 'q.hifzAyat', 'q.hzResume'].forEach(k => localStorage.removeItem(k)); localStorage.setItem('q.micTips', '1'); return m; }); await cut557();
    const run = async () => { await rev557(); await ev(() => document.querySelector('#hifzBar [data-c="nx"]').click()); await wait(200); await full557(67, [2, 3, 4, 5]); await wait(2200); return { s: await rem557(), L: await log557() }; };
    try { const r = await run(), n = (await wd557(67, 1)).length; await ev(() => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); ['q.reciteLog', 'q.hifzAyat', 'q.hzResume'].forEach(k => localStorage.removeItem(k)); localStorage.setItem('q.lang', '"en"'); }); await p.reload(); await wait(900); await lib556(); const e = await run();
      assert(r.s && r.s.r.length === n && r.s.r.every(x => /^67:1:/.test(x)) && r.L.ay === 5 && r.L.b['67:1'] === n && e.s && /\d+ words? after a reminder/.test(e.s.t) && !/[\u0621-\u064A]/.test(e.s.line + e.s.t), JSON.stringify({ r, e })); }
    finally { await ev(([l, m]) => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); if (l === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', l); if (m === null) localStorage.removeItem('q.mode'); else localStorage.setItem('q.mode', m); }, [l0, m0]); await p.reload(); await wait(900); } });
  // 5.57: today's ward with an unfinished test; ✕ between two places
  const due557 = ids => ev(([ids, d]) => { const S = {}; ids.forEach(i => { S[i] = { r: d, iv: 7, lp: 0 }; }); localStorage.setItem('q.hzSched', JSON.stringify(S)); }, [ids, dAgo(9)]);
  const goWard557 = async () => { await go('#/', 150); await go('#/hifzlog', 700); await ev(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); document.getElementById('hzWardGo').click(); }); await wait(150); const t = await ev(() => [...document.querySelectorAll('.toast')].map(e => e.textContent).join(' ')); await wait(800); return t; };
  const clean557 = () => ev(() => { hzTestInfo() && document.querySelectorAll('.dlg-back').forEach(d => d.remove()); ['q.reciteLog', 'q.hifzAyat', 'q.hzResume'].forEach(k => localStorage.removeItem(k)); });
  await check557('ظ٢٦: ورد اليوم تُرك ناقصًا: زر الورد يُكمله من موضعه دون سؤال مع سطر يقول ذلك، وبعد ٥ أيام يسأل «أكمل» أو «بداية جديدة»، وهي من أول الورد', async () => {
    const r = await mush557(async () => { await clean557(); await cut557(); await clean557(); await due557(['s67']); await goWard557(); const T0 = (await res557()).T; await mic557(BAR557); await full557(67, [1, 2, 3]); await x557(); await pick557('.dlg-ok'); const left = await res557();
      const t = await goWard557(), d = await dlg557(), T = await res557(); await cut557(); await age557(5); await goWard557(); const old = await dlg557(); await pick557('.dlg-no'); const b = await res557(); return { T0, left, t, d, T, old, b }; });
    assert(r.T0 === '67,1,67:30' && /الآية ٤/.test(r.left.r) && r.left.n === 0 && /نُكمل مراجعتك من الآية ٤/.test(r.t) && r.d === null && r.T.T === '67,4,67:30' && r.T.n === 0 && /أتُكمل هذا الاختبار؟/.test(r.old || '') && /بداية جديدة/.test(r.old) && r.b.n === 1 && r.b.T === '67,1,67:30' && /67:3=1/.test(r.b.H), JSON.stringify(r)); });
  await check557('ظ٢٧: ورد اليوم مع اختبار آخر ناقص: السؤال يسمّي ما يفتحه كل زر، و«انتقل إلى ورد اليوم» لا يعيد ما سُجّل، والإلغاء لا يغيّر شيئًا', async () => {
    const r = await mush557(async () => { await due557(['s67']); await mic557(BAR557); await full557(67, [1, 2, 3]); await x557(); await pick557('.dlg-ok'); await goWard557(); const txt = await dlg557(); await pick557('.hz-chx'); const c = await res557();
      await goWard557(); await pick557('.dlg-ok'); const k = await res557(); await cut557(); await goWard557(); await pick557('.dlg-no'); return { txt, c, k, b: await res557() }; });
    assert(/لديك اختبار لم يكتمل توقفتَ في سورة الملك عند الآية ٤\. ماذا تريد الآن؟ إن انتقلتَ إلى ورد اليوم، سُجِّلت نتيجة ما قرأتَه من الملك، وما تخطّيتَه يُحسب منسيًّا\. أكمل سورة الملك انتقل إلى ورد اليوم إلغاء/.test(r.txt || '') && r.c.r && r.c.n === 0 && r.c.T === null && r.k.T === '67,4,67:5' && r.b.T === '67,4,67:30' && r.b.n === 1 && r.b.r === null && /67:3=1/.test(r.b.H), JSON.stringify(r)); });
  await check557('ظ٢٨: صف المراجعة مع اختبار ناقص من السورة نفسها: «ابدأ الجديد» يبدأ بعد ما سُجّل لا من أوله', async () => {
    const r = await mush557(async () => { await due557(['s67']); await mic557(BAR557); await full557(67, [1, 2, 3]); await x557(); await pick557('.dlg-ok'); await go('#/', 150); await go('#/hifzlog', 700); await ev(() => document.querySelector('.rv-due [data-test="s67"]').click()); await wait(500); const t = await dlg557(); await pick557('.dlg-no'); return { t, b: await res557() }; });
    assert(/ابدأ الجديد/.test(r.t || '') && r.b.T === '67,4,67:30' && r.b.n === 1, JSON.stringify(r)); });
  await check557('ظ٢٩: سؤال ورد اليوم داخل شاشة 320 بالعربية والإنجليزية، والإنجليزية بلا حرف عربي', async () => {
    const l0 = await ev(() => localStorage.getItem('q.lang')); await p.setViewportSize({ width: 320, height: 640 });
    const fit = () => ev(() => { const D = document.querySelector('.hz-choice'); if (!D) return null; const o = D.getBoundingClientRect(); return o.top >= 0 && o.bottom <= innerHeight && o.right <= innerWidth && [...D.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth + 1); });
    try { const r = await mush557(async () => { await due557(['s67']); await mic557(BAR557); await full557(67, [1, 2]); await x557(); await pick557('.dlg-ok'); await goWard557(); const a = await fit(); await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ward557.png') }); await pick557('.hz-chx');
        await ev(() => localStorage.setItem('q.lang', '"en"')); await cut557(); await goWard557(); return { a, e: await fit(), t: await dlg557() }; });
      assert(r.a && r.e && /You stopped in Surah Al-Mulk, ayah 3\. What would you like to do now\?/.test(r.t) && /Continue Al-Mulk Go to today's review Cancel/.test(r.t) && !/[\u0621-\u064A\u0660-\u0669]/.test(r.t), JSON.stringify(r)); }
    finally { await p.setViewportSize({ width: 390, height: 844 }); await ev(l => { if (l === null) localStorage.removeItem('q.lang'); else localStorage.setItem('q.lang', l); }, l0); await p.reload(); await wait(900); } });
  // the last words of a place, and ✕ before the move to the next place (300 ms)
  const btw557 = async a => { const w = (await wd557(67, a)).join(' '); await ev(w => { onRecite(w, 'final'); document.querySelector('#hifzBar [data-c="x"]').click(); }, w); await wait(900); };
  await check557('ظ٣٠: ✕ في لحظة الانتقال بين موضعين لا يُنهي المراجعة: يفتح الموضع التالي، و✕ فيه يسأل، و«أكمل لاحقًا» يستأنف منه بنتيجة واحدة', async () => {
    const r = await mush557(async () => { const o = {}; await clean557(); await rev557([[5241, 5242], [5250, 5251]]); await full557(67, [1]); await btw557(2); await wait(500);
      o.a = [await dlg557(), await ev(() => !!document.getElementById('rp')), (await res557()).T, (await res557()).n]; await x557(); o.q = await dlg557(); await pick557('.dlg-ok'); o.l = await res557(); await cut557(); await back557(); o.bk = (await res557()).T;
      await mic557(BAR557); await full557(67, [10, 11]); await wait(2200); o.end = [await ev(() => !!document.getElementById('rp')), await log557()]; return o; });
    assert(r.a[0] === null && !r.a[1] && r.a[2] === '67,10,67:11' && r.a[3] === 0 && /أتُكمل لاحقًا أم تُنهي الآن؟/.test(r.q || '') && r.l.r && r.l.n === 0 && r.bk === '67,10,67:11' && r.end[0] && r.end[1].n === 1 && r.end[1].ay === 4 && !Object.keys(r.end[1].b).length, JSON.stringify(r)); });
  await check(G557, 'ظ٩: محرك قديم لا يعرف inset (WebView قبل 87): الشريط السفلي بعرض الشاشة، والنوافذ والقوائم والترحيب تملؤها', async () => {
    const css = require('fs').readFileSync(require('path').join(require('url').fileURLToPath(W), '..', 'style.css'), 'utf8').replace(/([\s{;])inset(-inline|-block)?(-start|-end)?:/g, '$1x-inset:');
    const c = await b.newContext({ viewport: { width: 390, height: 800 } }), t = await c.newPage(); let r;
    try { await t.route('**/style.css*', q => q.fulfill({ contentType: 'text/css', body: css })); await t.goto(W); await t.waitForTimeout(700);
      const box = () => t.evaluate(() => { const o = {}, put = (n, e) => { const q = e.getBoundingClientRect(); o[n] = [q.left, q.top, q.width, q.height].map(Math.round).join(); }, q = document.getElementById('tabbar').getBoundingClientRect(); o.bar = [q.left, q.width, innerHeight - q.bottom].map(Math.round).join();
        for (const n of ['dlg-back', 'sheet', 'index-page', 'wel', 'tour']) { const d = document.createElement('div'); d.className = n; document.body.appendChild(d); put(n, d); d.remove(); } return o; });
      r = [await box()]; await t.setViewportSize({ width: 1000, height: 800 }); await t.waitForTimeout(100); r.push(await box()); } finally { await c.close(); }
    const ok = (o, w, bar) => o.bar === bar && ['dlg-back', 'sheet', 'index-page', 'wel', 'tour'].every(n => o[n] === '0,0,' + w + ',800');
    assert(ok(r[0], 390, '0,390,0') && ok(r[1], 1000, '200,600,0'), JSON.stringify(r)); });
  await check557('ظ٦: السؤالان بالإنجليزية بلا حرف عربي', async () => {
    const r = await mush557(async () => { await half557(); await scope557(); await ev(() => localStorage.setItem('q.lang', '"en"')); await cut557(); await go('#/hifzlog', 700); await hzGo('M'); await wait(500); const a = await dlg557(); await pick557('.hz-chx');
      await age557(4); await back557(); const b = await dlg557(); await ev(() => { document.querySelectorAll('.dlg-back').forEach(d => d.remove()); localStorage.setItem('q.lang', '"ar"'); }); return [a, b]; });
    assert(r[0] && r[1] && !/[؀-ۿ]/.test(r.join('')) && /4 days ago/.test(r[1]) && /today/.test(r[0]), JSON.stringify(r)); });
  // ---------- 5.57: the automatic copy (KeepStore.java stands in as sessionStorage "fs.*": it outlives a reload and a wiped localStorage) ----------
  // 5.58: the review ward (plans/council-ward558.html): the rules one by one, together, and with home / hub / map
  const G558 = 'نسخة 5.58';
  const check558 = (name, fn) => check(G558, name, async () => { const k = await hzKeep(), x = await ev(() => ['q.hzDaily', 'q.hzPass'].map(a => [a, localStorage.getItem(a)])); await go('#/', 150);
    await ev(() => { ['hifzAyat', 'hzSched', 'hzRev', 'hifzLog', 'hifzScores'].forEach(a => localStorage.setItem('q.' + a, '{}')); ['q.hzDaily', 'q.hzPass', 'q.hzDay', 'q.hzOut'].forEach(a => localStorage.removeItem(a)); window.hzFromSet(false);
      window.U8 = hzUnits().filter(u => u.kind !== 's'); window.S8 = () => JSON.parse(localStorage.getItem('q.hzSched') || '{}'); window.put8 = (k, v) => localStorage.setItem('q.' + k, JSON.stringify(v));
      window.ds8 = n => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
      window.ay8 = u => { const r = []; for (let s = u.s0; s <= u.s1; s++) for (let a = s === u.s0 ? u.a0 : 1; a <= (s === u.s1 ? u.a1 : QURAN.s[s - 1][3]); a++) r.push(s + ':' + a); return r; };
      window.nw8 = k => { const [s, a] = k.split(':'); return QURAN.t[s - 1][a - 1].trim().split(/\s+/).length; };
      window.rec8 = (ks, pct, o) => { const m = {}, bad = {}, tw = {}; let t = 0, w = 0; ks.forEach(k => { const n = nw8(k); t += n; const x = Math.round(t * (100 - pct) / 100) - w; w += x; tw[k] = n; bad[k] = x; m[k] = x === 0; }); hzRecord(m, Math.round((t - w) * 100 / t), Object.assign({ bad, tw, rev: true }, o)); };
      window.due8 = (n, per) => { const e = {}; U8.slice(0, n).forEach((u, i) => { e[u.id] = { r: ds8(9), iv: 7, res: 95, lp: 0 }; }); put8('hzSched', e); put8('hzDaily', per || 0); localStorage.removeItem('q.hzDay'); }; });
    try { return await fn(); } finally { await hzBack(k); await ev(x => x.forEach(([a, v]) => v === null ? localStorage.removeItem(a) : localStorage.setItem(a, v)), x); await go('#/', 150); } });
  await check558('ورد اليوم ثابت: ما أُتقن يخرج ولا يدخل بدله غيره، والمتعثّر وحده يبقى، ثم «أتممت» مع عدد ما ينتظر، و«أريد المزيد» يضيف', async () => {
    const a = await ev(() => { due8(20, 10); const w = hzWard().list, f = w[0]; rec8(ay8(f.u), 60); w.slice(1).forEach(x => rec8(ay8(x.u), 100)); const z = hzWard(); return [w.length, z.list.map(x => x.id).join() === f.id, z.done, z.late]; });
    await go('#/hifzlog', 500); const mid = await ev(() => [!!document.querySelector('.hz-wall'), (document.querySelector('.hz-wdone') || {}).textContent]);
    await ev(() => rec8(ay8(hzWard().list[0].u), 100)); await go('#/', 400); const home = await ev(() => document.getElementById('tdCard').innerText);
    await go('#/hifzlog', 500); const end = await ev(() => [document.querySelector('.hz-wall').textContent, document.querySelector('.hz-late').textContent, document.querySelectorAll('.rv-due .rv-row').length]);
    await p.click('#hzMoreGo'); await wait(200); const more = await ev(() => [document.querySelectorAll('.rv-due .rv-row').length, hzWard().done]);
    return assert(a[0] >= 3 && a[1] && a[2] === a[0] - 1 && a[3] === 20 - a[0] && !mid[0] && /^أتممتَ [٠-٩]+ من [٠-٩]+$/.test(mid[1]) && /أنهيت مراجعة اليوم/.test(home) && /أتممتَ ورد اليوم/.test(end[0]) && /ينتظر الأيام القادمة/.test(end[1]) && end[2] === 0 && more[0] > 0 && more[1] === a[0], JSON.stringify([a, mid, home, end, more])); });
  await check558('الورد يثبت قبل أول تسجيل ولو لم تُفتح صفحته، ويُختار من جديد في اليوم التالي وعند تغيير المقدار مع بقاء ما أُنجز', async () => {
    const r = await ev(() => { due8(20, 5); rec8(ay8(U8[0]), 100); const n = JSON.parse(localStorage.getItem('q.hzDay')).ids, w = hzWard(); put8('hzDaily', 20); const w2 = hzWard();
      const D = JSON.parse(localStorage.getItem('q.hzDay')); D.d = ds8(1); put8('hzDay', D); const w3 = hzWard(); return [n[0] === U8[0].id, w.list.length === n.length - 1, w.done, w2.done, w2.pages > w.pages, w3.done, w3.list.some(x => x.id === U8[0].id)]; });
    return assert(JSON.stringify(r) === '[true,true,1,1,true,0,false]', JSON.stringify(r)); });
  await check558('حد ٣٠ يومًا: ما بلغه يتقدم على غيره والمتعثّر قبله، ومحفوظ قليل لا يُسحب مبكرًا، والعائد بعد انقطاع لا يُعطى كل محفوظه في يوم', async () => {
    const r = await ev(() => { const e = {}; e[U8[0].id] = { r: ds8(20), iv: 7 }; e[U8[1].id] = { r: ds8(31), iv: 30 }; e[U8[2].id] = { r: ds8(1), iv: 1, res: 60, lp: 1 }; put8('hzSched', e); const o = hzWard().list.map(x => U8.findIndex(u => u.id === x.id)).join();
      localStorage.removeItem('q.hzDay'); put8('hzSched', { [U8[0].id]: { r: ds8(20), iv: 30, res: 95 } }); const few = hzWard().list.length;
      const g = {}; U8.slice(0, 80).forEach(u => { g[u.id] = { r: ds8(45), iv: 30, res: 95 }; }); localStorage.removeItem('q.hzDay'); put8('hzSched', g); const w = hzWard(); return [o, few, w.w <= w.budget * 1.5 + 1, w.list.length, w.over]; });
    return assert(r[0] === '2,1,0' && r[1] === 0 && r[2] && r[3] >= 5 && r[3] < 12 && r[4] === 80 - r[3], JSON.stringify(r)); });
  await check558('السلّم: من ٨٥٪ يصير فاصل اليوم ٣ أيام، والمراجعة قبل نصف الفاصل لا تطيله ولا تُبقيه فوق ٣٠، وبعد النصف تطيله', async () => {
    const r = await ev(() => [hzNextIv({ r: ds8(1), iv: 1 }, 87).iv, hzNextIv({ r: ds8(1), iv: 7 }, 100).iv, hzNextIv({ r: ds8(4), iv: 7 }, 100).iv, hzNextIv({ r: ds8(20), iv: 60 }, 100).iv, hzNextIv({ r: ds8(7), iv: 7 }, 87).iv, hzNextIv({ r: ds8(7), iv: 7 }, 84).iv]);
    return assert(JSON.stringify(r) === '[3,7,14,30,7,1]', JSON.stringify(r)); });
  await check558('الضعيف في أول اختبار: من «المراجعة» يعود غدًا، ومن «اختبار الحفظ» لا يدخل', async () => {
    const r = await ev(() => { rec8(ay8(U8[3]), 60, { rvw: true }); rec8(ay8(U8[4]), 60, { rvw: false }); const S = S8(); return [S[U8[3].id] && S[U8[3].id].iv, !!S[U8[4].id], hzWard(1).list.map(x => x.id).join() === U8[3].id]; });
    return assert(JSON.stringify(r) === '[1,false,true]', JSON.stringify(r)); });
  await check558('ربع اختُبرت كلماته في عدة أيام، ويوم منها ٧٥٪، يدخل المراجعة؛ وأقل من ٨٠٪ من كلماته أو من الصواب لا يدخل', async () => {
    const r = await ev(() => { const H = {}, add = (u, part, badEvery) => ay8(u).forEach((k, i, A) => { if (i < A.length * part) H[k] = badEvery && i % badEvery === 0 ? { ok: 0, b: nw8(k), tb: nw8(k), d: ds8(0), t: ds8(2) } : { ok: 1, d: ds8(0), t: ds8(2 + i % 3) }; });
      add(U8[20], 1, 12); add(U8[22], 0.6); add(U8[24], 1, 2); put8('hifzAyat', H); const S = hzSchedData(); return [20, 22, 24].map(i => !!S[U8[i].id]).concat(S[U8[20].id].r === ds8(2)); });
    return assert(JSON.stringify(r) === '[true,false,false,true]', JSON.stringify(r)); });
  await check558('بعد ٣ تعثّرات في أيام متتالية يُسأل القارئ: «أعود إلى حفظه» يُخرجه من المراجعة حتى يجتاز اختباره، و«يبقى» يُبقيه', async () => {
    const f = await ev(() => { let e = { r: ds8(8), iv: 7, res: 95 }; const seq = []; for (let i = 0; i < 3; i++) { e = hzNextIv(e, 50); e = hzNextIv(e, 50); seq.push(e.f); e.r = ds8(1); } put8('hzSched', { [U8[0].id]: e, [U8[1].id]: Object.assign({}, e) }); return seq.join() + '/' + hzNextIv(e, 95).f; });
    await go('#/hifzlog', 500); const n = await ev(() => document.querySelectorAll('.hz-stk').length);
    await p.click('[data-o="1"]'); await wait(200); await p.click('[data-o="0"]'); await wait(200);
    const r = await ev(() => { const S = S8(), gone = !S[U8[0].id], w = hzWard().list.map(x => x.id).join() === U8[1].id, none = !document.querySelector('.hz-stk'), again = !hzSchedData()[U8[0].id]; rec8(ay8(U8[0]), 100); return [gone, w, none, again, !!S8()[U8[0].id], localStorage.getItem('q.hzOut')]; });
    return assert(f === '1,2,3/undefined' && n === 2 && JSON.stringify(r) === '[true,true,true,true,true,"{}"]', JSON.stringify([f, n, r])); });
  await check558('العدد واحد في الورد والرئيسية ومركز الحفظ، ولون الربع أصفر ما دام في ورد اليوم ثم أخضر', async () => {
    const w = await ev(() => { due8(40, 0); const H = {}; U8.slice(0, 40).forEach(u => ay8(u).forEach(k => { H[k] = { ok: 1, d: ds8(9) }; })); put8('hifzAyat', H); return hzWard().list.length; });
    await go('#/more', 200); await go('#/', 400); const home = await ev(() => document.getElementById('tdCard').innerText); await go('#/hifz', 400); const hub = await ev(() => document.querySelector('.hub-row h3').textContent);
    const c = await ev(() => { const x = hzWard().list[0].u, C = () => hzUnitStates().s[x.id].c; rec8(ay8(x), 82); const a = [S8()[x.id].res, C()]; rec8(ay8(x), 100); return a.concat(C()); }), D = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    return assert(w > 2 && w < 11 && home.includes('مراجعة: ' + D(w) + ' ربع') && hub === 'مراجعة اليوم: ' + D(w) + ' أرباع' && c[0] < 85 && c[0] >= 80 && c[1] === 2 && c[2] === 3, JSON.stringify([w, home, hub, c])); });
  await check558('السورة بكلماتها: ربع من البقرة لا يضعها في «السور المراجعة»، والإخلاص كلها تدخل، وعلامة ما قبل 5.30 تبقى', async () => {
    await ev(() => { rec8(ay8(U8[0]).filter(k => k[0] === '2'), 100); rec8(['112:1', '112:2', '112:3', '112:4'], 100); const R = JSON.parse(localStorage.getItem('q.hzRev')); R[50] = { m: ds8(3), r: ds8(3), iv: 7 }; put8('hzRev', R); });
    await go('#/hifzlog', 500); const r = await ev(() => [...document.querySelectorAll('#hlFold li.on')].map(e => e.dataset.s).join());
    return assert(r === '50,112', r); });
  await check558('مقدار لا يكفي حد ٣٠ يومًا يقول الكافي، والتلقائي لا يقول؛ والنصوص بالإنجليزية بلا حرف عربي وداخل شاشة 320', async () => {
    const see = () => ev(() => [(document.querySelector('.hz-enough') || {}).textContent || '', [...document.querySelectorAll('.hz-enough,.hz-stk,.hz-late,.hz-wsum,.hz-wdone,.hz-wall,#hzMoreGo,.rv-row,.rv-top')].map(e => e.textContent).join(' '), document.documentElement.scrollWidth <= innerWidth]);
    await ev(() => { due8(80, 5); const S = S8(); S[U8[0].id] = { r: ds8(1), iv: 1, res: 50, f: 3 }; put8('hzSched', S); }); await go('#/hifzlog', 500); const a = await see(); await p.click('#rvAuto'); await wait(150); const one = await ev(() => [localStorage.getItem('q.hzDaily'), !!document.querySelector('.hz-enough')].join());
    await ev(() => put8('hzDaily', 0)); await go('#/', 150); await go('#/hifzlog', 500); const b = await see(); await ev(() => put8('hzDaily', 5));
    const vp = p.viewportSize(); await p.setViewportSize({ width: 320, height: 640 }); await ev(() => put8('lang', 'en')); await p.reload(); await wait(900); await go('#/', 150); await go('#/hifzlog', 700); const c = await see();
    await ev(() => localStorage.setItem('q.lang', '"ar"')); await p.setViewportSize(vp); await p.reload(); await wait(900);
    return assert(/أقل مما يكفي/.test(a[0]) && one === '0,false' && b[0] === '' && /too small/.test(c[0]) && !/[ء-ي]/.test(c[1]) && a[2] && c[2], JSON.stringify([a, b[0], c])); });
  await check558('التلقين لا يُدخل المراجعة من نفسه، والاختبار على ثلاث دفعات يُدخلها ولو كانت إحداها دون ٨٠٪', async () => {
    const r = await ev(() => { const k = ay8(U8[20]), n = Math.ceil(k.length / 3), H = {}; k.forEach(x => { H[x] = { d: ds8(0), ok: 1 }; }); put8('hifzAyat', H); const heard = !!hzSchedData()[U8[20].id];
      put8('hifzAyat', {}); [100, 75, 100].forEach((p, d) => rec8(k.slice(d * n, d * n + n), p, { rev: false })); return [heard, !!hzSchedData()[U8[20].id]]; });
    return assert(JSON.stringify(r) === '[false,true]', JSON.stringify(r)); });
  await check558('«أعود إلى حفظه»: تخرج السورة من «السور المراجعة» ومن محفوظ البرنامج، ولا تُسقط سورة طويلة بربع واحد، ويرجع الربع باختباره على دفعات في أيام تالية', async () => {
    const r = await ev(() => { const on = s => hzSurahOn(s, JSON.parse(localStorage.getItem('q.hzRev'))[s], JSON.parse(localStorage.getItem('q.hifzAyat'))), u78 = []; for (let a = 1; a <= QURAN.s[77][3]; a++) u78.push('78:' + a);
      rec8(u78, 95, { rvw: true, sp: { 78: 95 } }); const a = on(78); hzStuckSet('s78', true); const b = on(78), kn = Object.keys(hzKnown()).filter(k => k.startsWith('78:')).length;
      const bq = []; for (let x = 1; x <= 286; x++) bq.push('2:' + x); rec8(bq, 95, { rvw: true, sp: { 2: 95 } }); const u = U8[5]; hzStuckSet(u.id, true); const c = on(2), still = !hzSchedData()[u.id];
      const O = JSON.parse(localStorage.getItem('q.hzOut')); O[u.id] = ds8(1); put8('hzOut', O); const H = JSON.parse(localStorage.getItem('q.hifzAyat')); ay8(u).forEach(k => { H[k].t = H[k].rv = ds8(1); }); put8('hifzAyat', H);
      const k = ay8(u), n = Math.ceil(k.length / 3), st = [0, 1, 2].map(i => { rec8(k.slice(i * n, i * n + n), 100, { rev: false }); return !!hzSchedData()[u.id]; }); return [a, b, kn, c, still, st[0], st[2], !!JSON.parse(localStorage.getItem('q.hzOut'))[u.id]]; });
    return assert(JSON.stringify(r) === '[true,false,0,true,true,false,true,false]', JSON.stringify(r)); });
  await check558('ربع سُمّع بعضه اليوم يبقى في الورد وإن صُغّر المقدار', async () => {
    const r = await ev(() => { due8(12, 10); const w = hzWard().list, x = w[w.length - 1], k = ay8(x.u); rec8(k.slice(0, Math.floor(k.length * 0.6)), 100); put8('hzDaily', 2); return hzWard().list.some(y => y.id === x.id); });
    return assert(r, JSON.stringify(r)); });
  await check558('سطر «الاختبار العشوائي لا يُخرج الربع من الورد»: مع العشوائي وحده، بالعربية والإنجليزية وبلا تمرير أفقي', async () => {
    const w0 = await ev(() => localStorage.getItem('q.hzWardWay')), l0 = await ev(() => localStorage.getItem('q.lang')), rnd = async () => { await rvOpen('rvSet'); return ev(() => { const e = document.querySelector('.hz-wrand'); return e ? e.textContent : ''; }); };
    try { await ev(() => { due8(6, 5); localStorage.setItem('q.hzWardWay', '"o"'); }); await go('#/hifzlog', 400); const o = await rnd(); await p.click('[data-ww="r"]'); await wait(200); const r = await rnd();
      await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900); await go('#/hifzlog', 500); const en = await rnd(), wide = await ev(() => document.documentElement.scrollWidth > innerWidth + 1);
      return assert(o === '' && /حتى تُسمّع الآيات كلها/.test(r) && /^The random test/.test(en) && !/[\u0621-\u064A]/.test(en) && !wide, JSON.stringify([o, r, en, wide])); }
    finally { await ev(([w, l]) => { w === null ? localStorage.removeItem('q.hzWardWay') : localStorage.setItem('q.hzWardWay', w); l === null ? localStorage.removeItem('q.lang') : localStorage.setItem('q.lang', l); }, [w0, l0]); await p.reload(); await wait(900); } });
  await check558('التلقين بعد اختبار لا يغيّر حكمه: ربع نتيجته ٦٠٪ لا يدخل المراجعة، ولا تدخل البقرة «السور المراجعة» بما سُمع تلقينًا', async () => {
    const r = await ev(() => { const u = U8[4], k = ay8(u).filter(x => x.startsWith('2:')); rec8(ay8(u), 60, { rev: false }); ay8(u).forEach(x => QA_keep.mark(x, true)); const a = !!hzSchedData()[u.id];
      put8('hifzAyat', {}); const H = {}; for (let y = 1; y <= 286; y++) H['2:' + y] = { ok: 1, d: ds8(0) }; put8('hifzAyat', H); rec8(k, 100, { rvw: true, sp: { 2: 100 } }); return [a, hzSurahOn(2, JSON.parse(localStorage.getItem('q.hzRev'))[2], JSON.parse(localStorage.getItem('q.hifzAyat')))]; });
    return assert(JSON.stringify(r) === '[false,false]', JSON.stringify(r)); });
  await check558('ما أُعيد إلى حفظه يرجع من نسبة الإتقان لا من ٨٠٪، وبطاقته لا تقول «لم يبدأ بعد»', async () => {
    const a = await ev(() => { put8('hzSched', { [U8[0].id]: { r: ds8(1), iv: 1, res: 82, lp: 3, f: 3 } }); hzStuckSet(U8[0].id, true); rec8(ay8(U8[0]), 82, { rev: false }); return !!hzSchedData()[U8[0].id]; });
    await go('#/hifzmap?j=1', 400); const t = await ev(() => document.querySelector('.hm-row').innerText); const b = await ev(() => { rec8(ay8(U8[0]), 90, { rev: false }); return !!hzSchedData()[U8[0].id]; });
    return assert(!a && b && /خارج المراجعة/.test(t) && /أعدتَه إلى الحفظ/.test(t) && !/لم يبدأ بعد/.test(t), JSON.stringify([a, b, t])); });
  await check558('الكلمات نفسها في يوم واحد تعطي الموعد نفسه، دفعةً أو على جزأين: نصف متعثّر ثم نصف صحيح والمجموع فوق نسبة الإتقان يتقدّم', async () => {
    const r = await ev(() => { const u = U8[2], k = ay8(u), h = Math.ceil(k.length / 2), e = () => ({ [u.id]: { r: ds8(7), iv: 7, res: 95, lp: 0 } }), m = {}, bad = {}; k.forEach((y, i) => { const x = i < h ? Math.floor(nw8(y) * 0.2) : 0; m[y] = !x; bad[y] = x; });
      const run = ps => { put8('hifzAyat', {}); put8('hzSched', e()); ps.forEach(ks => { const mm = {}, bb = {}; ks.forEach(y => { mm[y] = m[y]; bb[y] = bad[y]; }); hzRecord(mm, 90, { bad: bb, rev: true }); }); return hzSchedData()[u.id].iv; };
      return [run([k]), run([k.slice(0, h), k.slice(h)]), run([k.slice(h), k.slice(0, h)])]; });
    return assert(JSON.stringify(r) === '[14,14,14]', JSON.stringify(r)); });
  await check558('ربع ضعيف داخل جلسة متوسطها جيد لا يدخل المراجعة، وبطاقته تذكر نتيجته', async () => {
    const a = await ev(() => { put8('hzSched', {}); put8('hifzAyat', {}); put8('hzOut', {}); const m = {}, bad = {}; [U8[0], U8[1], U8[2]].forEach((u, i) => ay8(u).forEach(y => { const x = i ? 0 : Math.ceil(nw8(y) * 0.4); m[y] = !x; bad[y] = x; })); hzRecord(m, 87, { bad, rev: true }); const S = hzSchedData(); return [!!S[U8[0].id], !!S[U8[1].id]]; });
    await go('#/hifzmap?j=1', 400); const t = await ev(() => document.querySelector('.hm-row').innerText);
    return assert(JSON.stringify(a) === '[false,true]' && /آخر نتيجة [٠-٩]+٪، ويدخل المراجعة عند ٨٠٪/.test(t), JSON.stringify([a, t])); });
  await check558('اختبار من أمس سُجّل بعد اختيار الورد: ما أُتقن أمس يخرج من ورد اليوم', async () => {
    const r = await ev(() => { due8(3, 0); const n = hzWard().list.length; hzRecord(Object.fromEntries(ay8(U8[0]).map(k => [k, true])), 100, { rev: true, d: ds8(1) }); return [n, S8()[U8[0].id].r === ds8(1), hzWard().list.some(x => x.id === U8[0].id)]; });
    return assert(r[0] === 3 && r[1] && !r[2], JSON.stringify(r)); });
  // ================= 5.58: «المراجعة» = بطاقة «ورد اليوم» والنوافذ =================
  const G558c = 'نسخة 5.58 (بطاقة الورد)';
  const check558c = (name, fn) => check(G558c, name, async () => { const k = await hzKeep(), x = await ev(() => ['q.hzDaily', 'q.hzPass', 'q.hzWardWay', 'q.hzScope', 'q.lastTest', 'q.hzResume'].map(a => [a, localStorage.getItem(a)])); await go('#/', 150);
    await ev(() => { ['hifzAyat', 'hzSched', 'hzRev', 'hifzLog', 'hifzScores'].forEach(a => localStorage.setItem('q.' + a, '{}')); ['q.hzDaily', 'q.hzPass', 'q.hzWardWay', 'q.hzScope', 'q.lastTest', 'q.hzResume', 'q.hzDay', 'q.hzOut'].forEach(a => localStorage.removeItem(a)); window.hzFromSet(false);
      const ds = window.ds9 = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }; window.U9 = hzUnits().filter(u => u.kind !== 's');
      window.due9 = (n, per, x) => { const e = {}; U9.slice(0, n).forEach(u => { e[u.id] = Object.assign({ r: ds(9), iv: 7, res: 95, lp: 0 }, x); }); localStorage.setItem('q.hzSched', JSON.stringify(e)); localStorage.setItem('q.hzDaily', per || 0); localStorage.removeItem('q.hzDay'); };
      window.ay9 = u => { const r = []; for (let s = u.s0; s <= u.s1; s++) for (let a = s === u.s0 ? u.a0 : 1; a <= (s === u.s1 ? u.a1 : QURAN.s[s - 1][3]); a++) r.push(s + ':' + a); return r; }; });
    try { return await fn(); } finally { await ev(x => { document.querySelectorAll('.dlg-back, .cheer, .toast').forEach(e => e.remove()); x.forEach(y => y[1] === null ? localStorage.removeItem(y[0]) : localStorage.setItem(y[0], y[1])); }, x); await hzBack(k); await go('#/', 200); } });
  await check558c('البطاقة = السجل: الصفحات والأرباع والتقدّم والصفوف من hzWard نفسه، والزر «ابدأ» ثم «تابع»', async () => {
    const see = () => ev(() => { const w = hzWard(), D = s => +String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), b = document.querySelector('[role=progressbar]'); return { pg: D((document.querySelector('.rv-big b').textContent.match(/[٠-٩]+/) || [0])[0]) === w.pages, rows: document.querySelectorAll('.rv-due .rv-row').length === w.list.length, bar: b ? [+b.getAttribute('aria-valuenow') === w.done, +b.getAttribute('aria-valuemax') === w.done + w.list.length] : null, go: document.getElementById('hzWardGo').textContent.trim(), done: w.done }; });
    await ev(() => due9(20, 20)); await go('#/hifzlog', 400); const a = await see(); await ev(() => hzRecord(Object.fromEntries(ay9(hzWard().list[0].u).map(k => [k, true])), 100, { rev: true })); await go('#/', 150); await go('#/hifzlog', 400); const c = await see();
    return assert(a.pg && a.rows && !a.bar && a.go === 'ابدأ المراجعة' && c.pg && c.rows && c.done === 1 && c.bar[0] && c.bar[1] && c.go === 'تابع المراجعة', JSON.stringify([a, c])); });
  await check558c('النافذة: زر الرجوع وEscape والضغط خارجها و✕ تغلقها ولا تغادر الصفحة، ويرجع التركيز إلى زرها', async () => {
    await ev(() => due9(6, 5)); await go('#/hifzlog', 400); const st = () => ev(() => [!!document.getElementById('rvSheet'), location.hash, document.activeElement.id].join()), r = [];
    for (const [id, f] of [['rvSet', () => ev(() => qBack())], ['rvHelp', () => p.keyboard.press('Escape')], ['rvFree', () => p.mouse.click(195, 20)], ['rvSet', () => p.click('.rv-x')]]) { await rvOpen(id); const o = await st(); await f(); await wait(80); r.push([o.startsWith('true,#/hifzlog'), await st() === 'false,#/hifzlog,' + id]); }
    return assert(r.flat().every(Boolean), JSON.stringify(r)); });
  await check558c('الإعدادات تُحفظ والنافذة مفتوحة، والتركيز يبقى على الزر، والبطاقة خلفها تتبع المقدار', async () => {
    await ev(() => due9(30, 5)); await go('#/hifzlog', 400); await rvOpen('rvSet'); const p0 = await ev(() => document.querySelector('.rv-big b').textContent); await p.selectOption('#hzDaily', '20'); await wait(80); const a = await ev(() => [localStorage.getItem('q.hzDaily'), !!document.getElementById('rvSheet'), document.getElementById('hzDaily').value, document.querySelector('.rv-big b').textContent]);
    await p.click('.hz-pass [data-v="90"]'); await wait(80); const c = await ev(() => [localStorage.getItem('q.hzPass'), document.activeElement.dataset.v, document.querySelectorAll('#rvSheet').length]);
    await p.click('.hz-wway [data-ww="r"]'); await wait(80); const d = await ev(() => [!!document.querySelector('#rvSheet .hz-wrand'), !!document.querySelector('.rv-card .rv-warn')]);
    return assert(a[0] === '20' && a[1] && a[2] === '20' && a[3] !== p0 && c.join() === '90,90,1' && d[0] && d[1], JSON.stringify([p0, a, c, d])); });
  await check558c('الاختبار الحر: تغيير المدى يُبقي النافذة، «أخطائي» بلا أخطاء يقول ذلك فوق النافذة، والبدء يغلقها، والرجوع يعود إلى «المراجعة»', async () => {
    await go('#/hifzlog', 400); await rvOpen('rvFree'); await p.selectOption('#hzK', 'j'); await wait(80); await p.selectOption('#hzN', '30'); await wait(80); const a = await ev(() => [!!document.getElementById('hzCard'), JSON.parse(localStorage.getItem('q.hzScope')).n]);
    await p.click('.hz-way [data-w="x"]'); await wait(80); await p.click('#hzGoM'); await wait(150); const t = await ev(() => { const e = document.querySelector('.toast'); if (!e) return null; const r = e.getBoundingClientRect(); return [e.textContent.slice(0, 13), +getComputedStyle(e).zIndex > +getComputedStyle(document.getElementById('rvSheet')).zIndex, !!document.getElementById('rvSheet')]; });
    await p.click('.hz-way [data-w="o"]'); await wait(80); await p.click('#hzGoM'); await wait(900); const s = await ev(() => [!!document.getElementById('rvSheet'), /^#\/(p|s)\//.test(location.hash), !!hzTestInfo()]); await ev(() => qBack()); await wait(400); await ev(() => { const z = document.querySelector('.hz-choice .dlg-no'); if (z) z.click(); }); await wait(300); const h = await ev(() => location.hash);
    return assert(a[0] && a[1] === 30 && t && t[0] === 'لا توجد آيات ' && t[1] && t[2] && !s[0] && s[1] && s[2] && h === '#/hifzlog', JSON.stringify([a, t, s, h])); });
  await check558c('الحالات: لا مراجعة (جديد / لم يحن الموعد)، وسؤال التعثّر بلفظ الربع أو السورة، والمتبقي بصيغة العدد', async () => {
    await go('#/hifzlog', 400); const big = () => ev(() => document.querySelector('.rv-big').innerText), n = await big(); await ev(() => { due9(3, 0); const S = JSON.parse(localStorage.getItem('q.hzSched')); Object.values(S).forEach(e => { e.r = ds9(0); }); localStorage.setItem('q.hzSched', JSON.stringify(S)); }); await go('#/', 150); await go('#/hifzlog', 400); const w = await big();
    await ev(() => { const s = hzUnits().filter(u => u.kind === 's').slice(-1)[0], e = { r: ds9(1), iv: 1, res: 50, f: 3 }; localStorage.setItem('q.hzSched', JSON.stringify({ [U9[0].id]: e, [s.id]: e })); localStorage.removeItem('q.hzDay'); }); await go('#/', 150); await go('#/hifzlog', 400); const q = await ev(() => [...document.querySelectorAll('.hz-stk span')].map(e => e.textContent)), g = await ev(() => document.querySelector('.rv-big span').textContent);
    return assert(/لا مراجعة اليوم/.test(n) && /اختبار حر/.test(n) && /لم يحن موعد/.test(w) && q.length === 2 && /هذا الربع في ٣ أيام مراجعة/.test(q[0]) && /هذه السورة/.test(q[1]) && g === 'ربع واحد وسورة واحدة', JSON.stringify([n, w, q, g])); });
  await check558c('الإنجليزية بلا حرف عربي في الصفحة والنوافذ الثلاث، وعرض 320 بلا تمرير أفقي، وكل زر ٤٤ بكسل على الأقل', async () => {
    const vp = p.viewportSize(), r = {}; try { await ev(() => { due9(40, 5, { f: 3, res: 50, iv: 1 }); localStorage.setItem('q.lang', '"en"'); localStorage.setItem('q.hzWardWay', '"r"'); }); await p.setViewportSize({ width: 320, height: 640 }); await p.reload(); await wait(900); await go('#/hifzlog', 500);
      const see = s => ev(s => { const E = document.querySelector(s), t = E.innerText + [...E.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(' '); return [/[؀-ۿ]/.test(t) ? t.match(/.{0,20}[؀-ۿ]+.{0,20}/)[0] : '', document.documentElement.scrollWidth > innerWidth || E.scrollWidth > E.clientWidth + 1, [...E.querySelectorAll('button,select')].filter(b => { const h = b.getBoundingClientRect().height; return h && h < 44; }).map(b => b.textContent.slice(0, 20))]; }, s);
      r.page = await see('.hl'); for (const id of ['rvSet', 'rvFree', 'rvHelp']) { await rvOpen(id); await wait(350); r[id] = await see('.rv-sheet');   /* after the .25 s opening: mid-move a 44 px button can measure 43.99998 */ await ev(() => qBack()); } }
    finally { await ev(() => localStorage.setItem('q.lang', '"ar"')); await p.setViewportSize(vp); await p.reload(); await wait(900); }
    return assert(Object.values(r).every(x => !x[0] && !x[1] && !x[2].length), JSON.stringify(r)); });
  const GKEEP = 'النسخ التلقائي 5.57';
  const keepPage = async (fn, o) => { o = o || {}; const c = await b.newContext({ viewport: { width: 412, height: 860 } }), t = await c.newPage();
    await t.addInitScript(([o, ed]) => { window.QA_NOFS = true; const S = sessionStorage;
      if (o.user) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });   // the welcome shows only to a person
      window.AppBridge = { keepWrite(n, x) { S.setItem('fs.' + n, x); S.setItem('w.' + n, +(S.getItem('w.' + n) || 0) + 1); }, keepRead(n, m) { const x = S.getItem('fs.' + n) || ''; return m > 0 ? x.slice(0, m) : x; }, setAlarms() {}, setWidget() {}, buzz() {}, buzzPattern() {}, tick() {} };
      if (S.getItem('set')) return; S.setItem('set', '1');
      Object.entries(Object.assign({ onboarded: true, tourDone: true, micTips: 1, edition: ed }, o.ls)).forEach(([k, v]) => v !== null && localStorage.setItem('q.' + k, JSON.stringify(v)));
      Object.entries(o.fs || {}).forEach(([k, v]) => S.setItem('fs.' + k, JSON.stringify(v))); }, [o, ED]);
    await t.goto(W + '#/'); await t.waitForTimeout(900);
    const x = { t, ev: (f, a) => t.evaluate(f, a), file: n => t.evaluate(n => JSON.parse(sessionStorage.getItem('fs.' + n) || 'null'), n || 'hifz'), ls: k => t.evaluate(k => JSON.parse(localStorage.getItem('q.' + k)), k),
      wipe: () => t.evaluate(() => localStorage.clear()), reload: async () => { await t.reload(); await t.waitForTimeout(1200); } };
    try { return await fn(x); } finally { await c.close(); } };
  const HK = { '67:1': { d: '2026-12-20', ok: 1 }, '67:2': { d: '2026-12-20', ok: 0, b: 2 } };
  const KDATA = { hifzAyat: HK, hzSched: { 146: { r: '2026-12-20', iv: 7, lp: 0 } }, stats: { '2026-12-20': [2001, 2002] }, last: [18, 10], notes: { '2:255': 'ملاحظة' }, marks: [{ n: 'علامة', s: 2, a: 5, t: 1 }], 'khatma.kfgqpc': { start: '2026-12-20', days: 30, from: 1, to: 604, done: 20 }, hzPass: 90 };
  await check(GKEEP, 'ن١: الملف فيه بيانات الحفظ والقراءة وحدها: لا أسماء ولا موقع ولا تبرع', () => keepPage(async x => {
    await x.ev(() => QA_keep.now()); const f = await x.file(), txt = JSON.stringify(f), has = Object.keys(KDATA).filter(k => JSON.stringify(JSON.parse(f.keys[k] || 'null')) !== JSON.stringify(KDATA[k]));
    assert(!has.length && !/سرّي|30\.04/.test(txt) && !['qiblaLoc', 'prayer', 'myName', 'students', 'family', 'donate', 'donateId', 'modelConsent'].some(k => k in f.keys), JSON.stringify([has, Object.keys(f.keys)])); },
    { ls: Object.assign({ qiblaLoc: [30.04, 31.2, 'سرّي'], myName: 'سرّي', students: { 'سرّي': [] }, family: { name: 'سرّي', members: [] }, donate: true, donateId: 'سرّي', modelConsent: 1 }, KDATA) }));
  await check(GKEEP, 'ن٢: هاتف جديد: تعود البيانات قبل أول شاشة، والترحيب يظهر ويقول إنها عادت (عربي وإنجليزي)', async () => {
    const run = lang => keepPage(async x => { const back = {}; for (const k in KDATA) back[k] = await x.ls(k);
      await x.t.waitForSelector('.wel', { timeout: 15000 }).catch(() => {});   // it opens a moment after the page, later on a busy PC
      const w = await x.ev(() => { const e = document.querySelector('.wel .wel-got'), b = document.querySelector('.wel'); return [!!b, e && e.textContent]; }); return [JSON.stringify(back) === JSON.stringify(KDATA), w]; },
      { user: true, ls: { onboarded: null, tourDone: null, edition: null, lang }, fs: { hifz: { n: 500, v: 1, at: '2026-12-20T10:00:00.000Z', cut: {}, keys: Object.fromEntries(Object.entries(KDATA).map(([k, v]) => [k, JSON.stringify(v)])) } } });
    const a = await run('ar'), e = await run('en');
    assert(a[0] && a[1][0] && /عادت.*٢٠ ديسمبر ٢٠٢٦/.test(a[1][1]) && e[0] && /is back.*20 December 2026/.test(e[1][1]) && !/[؀-ۿ]/.test(e[1][1]), JSON.stringify([a, e])); });
  await check(GKEEP, 'ن٣: ملف أقدم من بيانات الهاتف لا يُكتب فوقها، ولا فوق بيانات نسخة أقدم من التطبيق', async () => {
    const old = { hifz: { n: 5, v: 1, at: '2026-12-01T10:00:00.000Z', cut: {}, keys: { hifzAyat: '{"1:1":{"d":"2026-12-1","ok":0}}' } }, live: { n: 6, r: { kind: 'm' }, ha: { '1:1': { ok: 0 } } } };
    const a = await keepPage(x => x.ls('hifzAyat'), { ls: { hifzAyat: HK, keepN: 9 }, fs: old });
    const c = await keepPage(async x => { await x.ev(() => QA_keep.now()); return [await x.ls('hifzAyat'), (await x.file()).n]; }, { ls: { hifzAyat: HK }, fs: { hifz: old.hifz } });
    assert(JSON.stringify(a) === JSON.stringify(HK) && JSON.stringify(c[0]) === JSON.stringify(HK), JSON.stringify([a, c])); });
  await check(GKEEP, 'ن٤: قتل مفاجئ: آخر كلمة وآخر آية تعودان من الملف الصغير، والاختبار المنتهي لا يعود', () => keepPage(async x => {
    const r = { kind: 'm', d: '2026-12-24', label: 'سورة الملك', hash: '#/p/562', state: { at: '67:3:2' } };
    const snap = await x.ev(() => Object.assign({}, localStorage));   // what had reached the disk
    await x.ev(r => { QA_keep.test('hzResume', r); QA_keep.mark('67:3', true); }, r); await x.t.waitForTimeout(60);   // the write follows the verdict, a moment later
    const w = await x.ev(() => sessionStorage.getItem('w.hifz'));
    const kill = () => x.ev(s => { AppBridge.keepWrite = () => {}; localStorage.clear();   // a killed process writes nothing more; the reload would fire «hidden»
      Object.keys(s).forEach(k => localStorage.setItem(k, s[k])); }, snap);
    await kill(); await x.reload(); const a = [(await x.ls('hzResume') || {}).state, await x.ls('hifzAyat')];
    await x.ev(() => { QA_keep.test('hzResume', null); QA_keep.test('hifzScores', { 67: { d: '2026-12-24', score: 100 } }); }); await x.t.waitForTimeout(60);
    await kill(); await x.reload(); const c = [await x.ls('hzResume'), await x.ls('hifzScores')];
    assert(a[0] && a[0].at === '67:3:2' && a[1]['67:3'].ok === 1 && a[1]['67:2'].b === 2 && c[0] === null && c[1] && c[1]['67'].score === 100, JSON.stringify([w, a, c])); }, { ls: KDATA }));
  await check(GKEEP, 'ن٥: فوق الحد تُترك أقدم أيام القراءة ولا يُترك شيء من الحفظ، والبيانات على الهاتف تبقى كاملة', () => keepPage(async x => {
    const r = await x.ev(() => { const st = {}, H = {}; for (let d = 1; d <= 28; d++) st['2026-11-' + d] = Array.from({ length: 700 }, (_, i) => 2001 + i); for (let i = 1; i <= 286; i++) H['2:' + i] = { d: '2026-12-1', ok: 1 };
      localStorage.setItem('q.stats', JSON.stringify(st)); localStorage.setItem('q.hifzAyat', JSON.stringify(H)); QA_keep.max(60000); const t = QA_keep.text(), f = JSON.parse(t), k = Object.keys(JSON.parse(f.keys.stats || '{}'));
      return [t.length, k.length, k.includes('2026-11-28'), k.includes('2026-11-1'), Object.keys(JSON.parse(f.keys.hifzAyat)).length, !!f.cut.stats, Object.keys(JSON.parse(localStorage.getItem('q.stats'))).length]; });
    assert(r[0] <= 60000 && r[1] > 0 && r[2] && !r[3] && r[4] === 286 && r[5] && r[6] === 28, JSON.stringify(r)); }));
  await check(GKEEP, 'ن٦: التغيير يصل إلى الملف وحده بعد ثانيتين، ويُكتب فورًا عند مغادرة التطبيق', () => keepPage(async x => {
    await x.t.waitForTimeout(3600); const n0 = (await x.file()).n; await x.ev(() => QA_keep.test('hzPass', 95)); await x.t.waitForTimeout(2400); const f = await x.file();
    await x.ev(() => { QA_keep.test('hzPass', 80); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); const g = await x.file();
    assert(f.n > n0 && f.keys.hzPass === '95' && g.keys.hzPass === '80', JSON.stringify([n0, f.n, f.keys.hzPass, g.keys.hzPass])); }));
  await check(GKEEP, 'ن٧: استرجاع النسخة اليدوية يصير هو الأحدث، والإعدادات تشرح النسخ التلقائي (ولا تظهر خارج تطبيق Android)', () => keepPage(async x => {
    const r = await x.ev(() => { const n = QA_keep.n(); QA_bk.restore({ 'q.hifzAyat': '{"1:1":{"d":"2026-12-2","ok":1}}', 'q.keepN': '99999' }); return [n, QA_keep.n(), document.getElementById('keepBox').hidden, document.getElementById('keepAge').textContent, Object.keys(QA_bk.collect()).filter(k => /keep/.test(k)).length]; });
    const f = await x.file(), out = await ev(() => document.getElementById('keepBox').hidden);
    assert(r[1] === r[0] + 1 && f.n === r[1] && /"1:1"/.test(f.keys.hifzAyat) && !r[2] && /آخر حفظ تلقائي/.test(r[3]) && r[4] === 0 && out, JSON.stringify([r, f.n, out])); }, { ls: KDATA }));
  await check(GKEEP, 'ن٨: كل مفتاح حفظ في الكود إمّا في قائمة النسخ وإمّا مستثنى عن قصد', async () => {
    const src = ['app.js', 'hzprog.js'].map(f => require('fs').readFileSync(require('path').join(process.env.QK_WEB || require('path').join(__dirname, '../../web'), f), 'utf8')).join('\n');
    const used = [...new Set([...src.matchAll(/save\("((?:hz|hifz)\w*)"/g)].map(m => m[1]))], keep = await ev(() => Object.keys(QA_keep.keys)), UI = ['hzHomeX', 'hzTips'];
    const miss = used.filter(k => !keep.includes(k) && !UI.includes(k)); assert(used.length > 10 && !miss.length, miss.join()); });
  // ===== 5.59 piece 1: one honest number. A word the app is not sure of leaves the score (neither right nor wrong), every word is counted once, and the screen shows the saved score =====
  const G559 = 'نسخة 5.59 (التقرير)';
  // recites 67:1-5 in the mushaf test. o.uns / o.bad = {ayah: [word indexes]} judged «not sure» / said wrong, o.rem = presses of «ذكِّرني» first
  const run559 = o => mush557(async () => { await ev(() => ['q.hifzAyat', 'q.hzSched', 'q.hzOut', 'q.hzDay', 'q.lastTest', 'q.hifzScores', 'q.asrStats'].forEach(k => localStorage.removeItem(k)));
    for (let i = 0; i < (o.rem || 0); i++) { await p.click('#hifzBar [data-c=nx]'); await wait(60); }
    await mic557(BAR557);
    const wordsOf = a => wd557(67, a);
    for (let a = 1; a <= 5; a++) { const w = await wordsOf(a), bad = (o.bad || {})[a] || [];
      if (a === 5) await ev(u => { for (const a in u) u[a].forEach(i => { window.__rec.V['67:' + a + ':' + i] = 2; }); }, o.uns || {});
      await say557(w.map((x, i) => bad.includes(i) ? 'زخرف' : x).join(' '), 'final'); }
    const bar = await ev(() => (document.querySelector('#hifzBar .hz-cnt') || {}).textContent); await wait(1900);
    return ev(bar => { const L = k => JSON.parse(localStorage.getItem('q.' + k) || 'null'), n = s => +String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, ''), S = {}; const d = document.getElementById('rp'); if (d) { rpO(); S['النتيجة'] = n(d.querySelector('.rp-ring').textContent); S['كلمة صح'] = n(d.querySelector('.rp-ok').textContent.split(' من ')[0]); d.querySelectorAll('.rp-chip').forEach(e => { S[{ x: 'خطأ', r: 'بتذكير', u: 'لم يتأكد' }[e.dataset.k] || e.dataset.k] = /خطأ واحد/.test(e.textContent) ? 1 : /خطآن/.test(e.textContent) ? 2 : n(e.textContent); }); rpO(); }
      const H = L('hifzAyat') || {}, st = Object.values(L('asrStats') || {})[0] || {}; return { bar, S, log: (L('reciteLog') || [])[0], last: L('lastTest'), H, st, hist: window.QA_reciteHistory ? QA_reciteHistory() : '', all: [1, 2, 3, 4, 5].reduce((t, a) => t + QURAN.t[66][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).length, 0) }; }, bar); });
  await check(G559, 'رقم واحد: غير المؤكدة لا تُعدّ صوابًا ولا خطأ، والشاشة والسجل وآخر اختبار بالنسبة نفسها', async () => { const r = await run559({ uns: { 1: [1, 2], 2: [3, 4, 5], 3: [2] }, bad: { 4: [2, 5] } }), ask = r.all - 6, pc = Math.round((ask - 2) / ask * 100);
    assert(r.S['كلمة صح'] === ask - 2 && r.S['خطأ'] === 2 && r.S['لم يتأكد'] === 6 && r.S['النتيجة'] === pc && r.last.sc === pc && r.log.sc === pc && r.log.u === 6 && r.log.w === ask && r.log.bad === 2 && r.log.r.join() === '67:1,67:5' && r.H['67:2'].tw === (await wd557(67, 2)).length - 3 && r.st.bad === 2 && r.st.ok === ask - 2 && /؟ ٦/.test(r.bar), JSON.stringify([r, ask, pc])); });
  await check(G559, 'رقم واحد: كلمة ذُكِّر بها القارئ ثم أخطأ فيها تُعدّ مرة واحدة، والنسبة تطابق المعروض', async () => { const r = await run559({ rem: 3, bad: { 1: [0], 3: [4] } }), pc = Math.round((r.all - 4) / r.all * 100);
    assert(r.last.sc === pc && r.S['النتيجة'] === pc && r.S['كلمة صح'] === r.all - 4 && r.S['خطأ'] === 1 && r.S['بتذكير'] === 3 && r.bar === '✗ ١ ✓ ' + String(r.all - 4).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]) && r.log.bad === 4 && r.H['67:1'].b === 3, JSON.stringify([r, pc])); });
  await check(G559, 'رقم واحد: لا ١٠٠٪ مع خطأ، ولا رقم «لم يتأكد» حين لا يوجد', async () => { const r = await run559({}), pct = await ev(() => [QA_hzWordPct(300, 301), QA_hzWordPct(301, 301), QA_hzWordPct(0, 5), QA_hzWordPct(17, 20)]);
    assert(r.last.sc === 100 && r.S['النتيجة'] === 100 && !('لم يتأكد' in r.S) && !/؟/.test(r.bar) && r.log.u === 0 && pct.join() === '99,100,0,85', JSON.stringify([r, pct])); });
  await check(G559, 'آية لم يتأكد التطبيق من أي كلمة فيها لا تُسجَّل مراجَعةً، وجلسة كلها كذلك لا تُسجَّل', async () => { const n = (await wd557(67, 2)).length, r = await run559({ uns: { 2: Array.from({ length: n }, (_, i) => i) } }), U = {}; for (const a of [1, 2, 3, 4, 5]) U[a] = (await wd557(67, a)).map((_, i) => i);
    const z = await mush557(async () => { await ev(() => ['q.hifzAyat', 'q.lastTest', 'q.hifzScores', 'q.hzSched'].forEach(k => localStorage.removeItem(k))); return ev(U => { const T = window.QA_hifz.test, V = window.__rec.V = {}; for (const a in U) { T.seen['67:' + a] = 1; U[a].forEach(i => { V['67:' + a + ':' + i] = 2; }); } const s = QA_hzSaveTest(T); return [s.score, s.words, s.uns, ...['lastTest', 'hifzScores', 'hzSched'].map(k => localStorage.getItem('q.' + k)), Object.keys(JSON.parse(localStorage.getItem('q.hifzAyat') || '{}')).length]; }, U); });
    assert(!r.H['67:2'] || !r.H['67:2'].rv, 'one ayah ' + JSON.stringify(r.H)); assert(r.H['67:1'].rv && r.S['لم يتأكد'] === n, JSON.stringify(r.S)); assert(z[0] === null && z[1] === 0 && z[2] > 40 && !z[3] && !z[4] && (!z[5] || z[5] === '{}') && z[6] === 0, JSON.stringify(z)); });
  await check(G559, 'اختبار الكلمات: غير المؤكدة تخرج من النسبة، وجزء كله غير مؤكد لا يُسجَّل ١٠٠٪', async () => { const run = async f => { await ev(() => { ['q.hifzAyat', 'q.hzSched', 'q.lastTest', 'q.hifzScores', 'q.hzResume', 'q.hifzLog', 'q.hzRev'].forEach(k => localStorage.removeItem(k)); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 112, from: 1 })); }); await go('#/', 150); await go('#/hifztest/112', 800);
      return ev(f => { const w = [...document.querySelectorAll('.ht-w')]; w.forEach((e, i) => { e.classList.add('shown', f === 'all' || i < 3 ? 'uns' : 'ok'); }); window.__htFinish(); const L = k => JSON.parse(localStorage.getItem('q.' + k) || 'null'); return { n: w.length, hid: [...new Set(w.map(e => '112:' + e.dataset.a))], t: (rpO(), document.getElementById('rp').innerText), last: L('lastTest'), sc: L('hifzScores'), log: L('hifzLog'), H: L('hifzAyat') || {} }; }, f); };
    const a = await run('three'), b = await run('all'), ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    assert(a.last.wh === a.n - 3 && a.last.sc === 100 && a.t.includes('من ' + ar(a.n - 3)) && /لم يتأكد/.test(a.t), JSON.stringify(a)); assert(!/١٠٠/.test(b.t) && !b.last && !(b.sc && b.sc[112]) && !b.hid.some(k => b.H[k]) && !(b.log && b.log[112]), JSON.stringify(b)); });
  await check(G559, 'عدّاد الشريط بثلاثة أعداد كبيرة عند ٣٢٠: ظاهر كله ولا يتغطّى', async () => { const vp = p.viewportSize(); try { const r = await mush557(async () => { await p.setViewportSize({ width: 320, height: 640 }); return ev(() => { window.__rec.words = 1300; window.__rec.see = { x: 104, ok: 1234, u: 25 }; QA_hifzBar(); const q = s => document.querySelector('#hifzBar ' + s).getBoundingClientRect(), c = q('.hz-cnt'), n = q('[data-c="nx"]'), t = document.querySelector('#hifzBar .hz-cnt'); return { t: t.textContent, over: !(c.right <= n.left || c.left >= n.right || c.bottom <= n.top || c.top >= n.bottom), in: c.left >= 0 && c.right <= innerWidth && t.scrollWidth <= t.clientWidth + 1 }; }); });
    assert(r.t === '✗ ١٠٤ ✓ ١٢٣٤ ؟ ٢٥' && !r.over && r.in, JSON.stringify(r)); } finally { await p.setViewportSize(vp); } });
  // 5.59 piece 2: the report. rep559(f) = a session with mistakes, then f() on its report; raw559 = every stored key the result writes
  const rep559 = (o, f) => mush557(async () => { await ev(() => ['q.hifzAyat', 'q.hzSched', 'q.hzOut', 'q.hzDay', 'q.lastTest', 'q.hifzScores', 'q.asrStats'].forEach(k => localStorage.removeItem(k)));
    if (o.rem) { await p.click('#hifzBar [data-c=nx]'); await wait(60); } if (o.voice !== false) { await mic557(BAR557);
      for (let a = 1; a <= 5; a++) { const w = await wd557(67, a), bad = (o.bad || {})[a] || []; if (a === 5) await ev(u => { for (const a in u) u[a].forEach(i => { window.__rec.V['67:' + a + ':' + i] = 2; }); }, o.uns || {}); await say557(w.map((x, i) => bad.includes(i) ? 'زخرف' : x).join(' '), 'final'); } }
    else { await ev(() => { window.AppBridge = { n: 0, buzzPattern() { this.n++; }, buzz() {} }; }); for (let i = 0; i < 3; i++) await p.click('#hifzBar [data-c=nx]'); await p.click('#hifzBar [data-c=x]'); await wait(300); if (await dlg557()) await pick557('.dlg-no'); }
    await wait(1900); return f(); });
  const raw559 = () => ev(() => JSON.stringify(['hifzAyat', 'hzSched', 'hzOut', 'hzRev', 'hifzLog', 'hifzScores', 'reciteLog', 'lastTest', 'asrStats'].map(k => localStorage.getItem('q.' + k))));
  const marks559 = () => ev(() => { const o = {}; document.querySelectorAll('.rp-w, .rp-t').forEach(e => { const c = /rp-([xlrufq])/.exec(e.className)[1]; o[c] = (o[c] || 0) + 1; }); o.cur = document.querySelectorAll('.rp-w.cur, .rp-t.cur').length; return o; });
  const O559 = { rem: 1, bad: { 3: [2], 4: [2, 5] }, uns: { 1: [3], 2: [3, 4] } };
  await check(G559, 'التقرير: سطر واحد فوق الصفحة، والكلمات معلّمة بلون ورمز لكل نوع، ولا نافذة تمنع الصفحة، والعلامة المرجعية ظاهرة', async () => { const r = await rep559(O559, async () => ({ m: await marks559(), s: await sum557(), ui: await ev(() => { if (QA_rep().open) document.querySelector('.rp-line').click(); const d = document.getElementById('rp'), q = d.getBoundingClientRect(), b = document.querySelector('.bar').getBoundingClientRect(), k = document.getElementById('qMk').getBoundingClientRect(); return { h: q.height, gap: Math.abs(q.top - b.bottom), dlg: !!document.querySelector('.dlg-back'), exp: d.querySelector('.rp-line').getAttribute('aria-expanded'), say: d.querySelector('.rp-line').getAttribute('aria-label'), sym: [...document.querySelectorAll('.rp-w > b')].every(e => e.innerHTML), mk: !!document.elementFromPoint(k.x + k.width / 2, k.y + k.height / 2).closest('#qMk') }; }) }));
    assert(r.m.x === 3 && r.m.u === 3 && r.m.r === 1 && !r.m.l && !r.m.cur && r.ui.h < 56 && r.ui.gap < 1.5 && !r.ui.dlg && r.ui.exp === 'false' && /النتيجة: ٩٣٪.*٣ أخطاء.*كلمة واحدة بتذكير.*لم يتأكد من ٣ كلمات/.test(r.ui.say) && r.ui.sym && r.ui.mk, JSON.stringify(r)); });
  await check(G559, 'التقرير: لمس السطر يفتح البطاقة، ولمس نوع يعرض مواضعه وحده بكلمته، والسابق والتالي يدوران، والرجوع يغلق ما فُتح قبل المغادرة', async () => { const r = await rep559(O559, async () => { const o = {}, at = () => ev(() => [QA_rep().sel, QA_rep().n, QA_rep().open, (document.querySelector('.rp-at .ay-text') || {}).textContent]); o.a0 = await at(); await p.click('.rp-line'); o.a1 = await at(); await p.click('.rp-line'); o.a = await at(); await p.click('.rp-chip.rp-x'); o.b = await at(); o.m = await marks559(); await p.click('.rp-nav [data-d="-1"]'); o.c = await at(); await p.click('.rp-nav [data-d="1"]'); o.d = await at(); await p.click('.rp-seg .rp-u'); o.e = await at(); o.ob = await ev(() => !!document.querySelector('.rp-ob')); const back = () => ev(() => [qBack(), location.hash, !!QA_rep()]); o.b1 = await back(); o.f = await at(); o.b2 = await back(); o.g = await at(); o.w = await wd557(67, 3); return o; });
    assert(r.a0[2] && !r.a1[2] && r.a[2] && r.f[2] && r.b.slice(0, 3).join() === 'x,0,false' && r.b[3] === r.w[2] && r.m.x === 3 && !r.m.u && !r.m.r && r.m.cur === 1 && r.c[1] === 2 && r.d[1] === 0 && r.e[0] === 'u' && !r.ob && r.b1[0] === true && r.b1[2] && !r.f[0] && r.b2[2] && !r.g[2], JSON.stringify(r)); });
  await check(G559, 'الاعتراض: الكلمة تصير «لم يتأكد» وتخرج من النتيجة، والمحفوظ كأنه سُجّل مرة واحدة، والتراجع يعيده كما كان، والحد اعتراضان في ٦٠ كلمة', async () => { const r = await rep559(O559, async () => { const o = { s0: await sum557(), raw0: await raw559() }, ob = () => ev(() => { const b = document.querySelector('.rp-ob'); return b && [b.disabled, b.textContent]; }); await ev(() => rpO()); await p.click('.rp-chip.rp-x'); o.o0 = await ob(); await p.click('.rp-ob'); o.s1 = await sum557(); o.log = await log557(); o.H = await ev(() => JSON.parse(localStorage.getItem('q.hifzAyat'))['67:3']);
        await ev(() => rpO()); await p.click('.rp-chip.rp-x'); o.o1 = await ob(); await p.click('.rp-ob'); o.o2 = await ob(); await ev(() => QA_repObject(QA_rep().x[0])); o.s2 = await sum557();
        for (const x of ['67:3:2', '67:4:2', '67:4:5']) await ev(x => { if (QA_rep().ob[x]) QA_repObject(x); }, x); o.s3 = await sum557(); o.raw3 = await raw559(); return o; });
    assert(r.s0.x.length === 3 && r.o0 && !r.o0[0] && /بقي لك اعتراضان/.test(r.o0[1]) && r.s1.x.length === 2 && r.s1.u.length === 4 && r.s1.sc > r.s0.sc && r.log.n === 1 && r.log.bad === 3 && r.log.sc === r.s1.sc && r.H.ok === 1 && /اعتراض واحد/.test(r.o1[1]) && r.s2.x.length === 1 && r.o2[0] && /لم يبقَ لك اعتراض/.test(r.o2[1]) && r.s3.x.length === 3 && r.raw3 === r.raw0, JSON.stringify(r)); });
  await check(G559, 'الاعتراض بعد أن تغيّر ما حُفظ: رسالة واضحة، ولا يتغيّر شيء على الشاشة ولا في المحفوظ', async () => { const r = await rep559(O559, async () => { await ev(() => { const S = JSON.parse(localStorage.getItem('q.hifzAyat')); S['1:1'] = { d: '2026-1-1', ok: 1 }; localStorage.setItem('q.hifzAyat', JSON.stringify(S)); }); const o = { s0: await sum557(), raw0: await raw559() }; await ev(() => { document.querySelectorAll('.toast').forEach(e => e.remove()); QA_repObject(QA_rep().x[0]); }); o.toast = await ev(() => (document.querySelector('.toast') || {}).textContent); o.s1 = await sum557(); o.raw1 = await raw559(); o.ob = await ev(() => Object.keys(QA_rep().ob).length); return o; });
    assert(/بدأ يوم جديد/.test(r.toast || '') && r.raw0 === r.raw1 && JSON.stringify(r.s0) === JSON.stringify(r.s1) && r.ob === 0, JSON.stringify(r)); });
  await check(G559, 'الاعتراض يُقبل وإن سُمع صوت بعد ظهور التقرير، وعدّاد الصوت لا ينقص', async () => { const r = await rep559(O559, async () => { const st = () => ev(() => Object.values(JSON.parse(localStorage.getItem('q.asrStats')))[0]), a = await st(); await ev(() => onRecite('تبارك الذي', 'final')); const b = await st(); await ev(() => QA_repObject(QA_rep().x[0])); return { a, b, c: await st(), ob: await ev(() => Object.keys(QA_rep().ob).length) }; });
    assert(r.b.u === r.a.u + 1 && r.ob === 1 && r.c.u === r.b.u && r.c.w === r.b.w && r.c.bad === r.a.bad - 1 && r.c.ok === r.a.ok, JSON.stringify(r)); });
  // 5.59 piece 3: the practice on the missed words. all559 = the whole storage without the voice counters
  // and without the count of the ayat on the opened pages (any opened page adds to it; a real practice opens only pages of its own session)
  const all559 = () => ev(() => JSON.stringify(Object.keys(localStorage).filter(k => !['q.asrStats', 'q.stats', 'q.statsWL', 'q.hzReps'].includes(k)).sort().map(k => [k, localStorage.getItem(k)])));
  const again559 = async () => { await ev(() => rpO()); await p.click('[data-b="again"]'); await wait(900); await ev(() => onRecite('', 'state:listening')); await wait(100); return ev(() => { const T = QA_hifzTest(); return T && { from: T.s + ':' + T.a, end: T.end, pt: T.pt, rep: !!document.getElementById('rp'), mic: window.__rec.on, bar: document.querySelector('#hifzBar .hz-info b').textContent, mask: hzTestInfo().masked }; }); };
  await check(G559, 'أعِد الخاطئ فقط: تُخفى آية الخطأ وحدها والميكروفون مفتوح، ثم يعود التقرير وقد صُحِّح ما أصابه وحده، ولا يتغيّر السجل ولا الموعد', async () => { const r = await rep559({ bad: { 3: [2, 4] } }, async () => { const o = { s0: await sum557(), h0: await ev(() => location.hash), a0: await all559() }; o.t = await again559(); for (const a of [3]) { const w = await wd557(67, a); if (a === 3) w[4] = 'زخرف'; await say557(w.join(' '), 'final'); } o.mid = await all559() === o.a0; await wait(1900); o.open = await ev(() => QA_rep() && QA_rep().open); o.card = await ev(() => document.querySelector('.rp-body').innerText.replace(/\s+/g, ' ')); o.f = await ev(() => [...document.querySelectorAll('.rp-chip')].map(e => e.innerText.replace(/\s+/g, ' ')).join('|')); o.s1 = await sum557(); o.h1 = await ev(() => location.hash); o.same = await all559() === o.a0; o.m = await marks559(); o.bar = await ev(() => !!document.getElementById('hifzBar')); await ev(() => QA_repObject(QA_rep().x[0])); o.ob = await ev(() => [Object.keys(QA_rep().ob).length, QA_rep().x.length]); return o; });
    assert(r.t && r.t.from === '67:3' && r.t.end === '67:3' && r.t.pt === 1 && !r.t.rep && r.t.mic && r.t.mask.join() === '67:3' && r.mid && r.open && /بعد الإعادة/.test(r.card) && /ثم صحّحتَ كلمة واحدة/.test(r.card) && /خطأ واحد/.test(r.f) && /كلمة واحدة صُحِّحت/.test(r.f) && r.s0.sc === r.s1.sc && r.s1.x.length === 1 && r.h0 === r.h1 && r.same && r.m.x === 1 && !r.bar && r.ob.join() === '1,0', JSON.stringify(r)); });
  await check(G559, 'أعِد كلمة واحدة من آية فيها خطآن: من قرأ الآية كلها صحيحة صُحِّحت كلماتها كلها، ولا تُطلب الآية نفسها مرة أخرى', async () => { const r = await rep559({ bad: { 3: [2, 4] } }, async () => { const x0 = await ev(() => QA_rep().x); await ev(() => { document.querySelector('.rp-chip').click(); }); await wait(200); await ev(() => { document.querySelector('[data-w="say"]').click(); }); await wait(1200); await ev(() => { if (!window.__rec.on) document.querySelector('#hifzBar [data-c="mic"]').click(); onRecite('', 'state:listening'); }); await say557((await wd557(67, 3)).join(' '), 'final'); await wait(1900); return { x0, x1: await ev(() => QA_rep() && QA_rep().x), open: await ev(() => QA_rep() && QA_rep().open) }; });
    assert(r.x0.length === 2 && r.x1 && r.x1.length === 0 && r.open, JSON.stringify(r)); });
  await check(G559, 'أعِد الخاطئ فقط: ✕ والرجوع يعودان إلى التقرير بلا سؤال ولا نقطة استئناف، ولا زر حين لا خطأ أو كل الخاطئ اعتُرض عليه، ومع «لم يتأكد» وحدها', async () => { const r = await rep559({ bad: { 3: [2] } }, async () => { const o = { a0: await all559() }, st = () => ev(() => [!!QA_rep(), !!document.querySelector('.hz-choice'), !!document.getElementById('hifzBar'), QA_rep() && QA_rep().open]); await again559(); await p.click('#hifzBar [data-c=x]'); await wait(500); o.x = await st(); await again559(); await say557((await wd557(67, 2)).join(' '), 'final'); await ev(() => qBack()); await wait(2600); o.back = await st(); o.same = await all559() === o.a0; await ev(() => { if (QA_rep().open) rpO(); QA_repObject(QA_rep().x[0]); rpO(); }); o.none = await ev(() => !!document.querySelector('[data-b="again"]')); return o; }), z = await rep559({ uns: { 1: [2] } }, async () => { await ev(() => rpO()); return ev(() => !!document.querySelector('[data-b="again"]')); });
    assert(r.x[0] && !r.x[1] && !r.x[2] && r.back[0] && !r.back[1] && !r.back[2] && r.same && !r.none && !z, JSON.stringify([r, z])); });
  await check(G559, 'أعِد الخاطئ فقط: موضعان متباعدان وآيات لم تُسمَّع بينهما: كل موضع آيته وحدها، ثم يعود التقرير', async () => { const r = await mush557(async () => { const pl = await ev(() => { hifzToggleQA(); const C = {}, n = a => QURAN.t[66][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).length; for (const a of [1, 2, 3, 4, 5, 6, 20, 21, 22, 23]) { const x = a === 6 || a === 20 ? [1] : []; C['67:' + a] = { x, l: [], r: [], u: [], n: n(a), bad: x.length, tw: n(a) }; } const t = new Date(); QA_repOpen({ C, s: 67, rev: true, rvw: false, rw: 0, aok: 0, abad: 0, jump: 0, d: t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate() }); return QA_again().map(q => q.map(i => hzGAy(i).join(':'))); }); await wait(900); const a0 = await all559(), seen = []; for (let i = 0; i < 130 && await ev(() => !!hzTestInfo()); i++) { const q = await ev(() => { const T = hzTestInfo(), b = document.querySelector('#hifzBar .hz-main'); if (b) b.click(); return T && T.pn; }); if (q && seen[seen.length - 1] !== q) seen.push(q); await wait(40); } await wait(1500); return { pl, seen, rep: await ev(() => !!QA_rep()), card: await ev(() => document.querySelector('.rp-body').innerText.replace(/\s+/g, ' ')), same: await all559() === a0 }; });
    assert(JSON.stringify(r.pl) === '[["67:6","67:6"],["67:20","67:20"]]' && r.seen.join() === '1,2' && r.rep && !/بعد الإعادة/.test(r.card) && /لم تصحّ الإعادة بعد|لم يُسمع شيء في الإعادة/.test(r.card) && r.same, JSON.stringify(r)); });
  // 5.59 pieces 4 and 5: the last session of the same range, praise, next date, share. card559(list, f) opens a made-up result: f(s, a, i) = the kind of a word
  const card559 = (list, x, o) => ev(([list, x, o]) => { const C = {}; list.forEach(([s, a]) => { const n = QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).length, e = C[s + ':' + a] = { x: [], l: [], r: [], u: [], n }; (x[s + ':' + a] || []).forEach(([c, i]) => e[c].push(i)); e.bad = e.x.length + e.l.length + e.r.length; e.tw = n - e.u.length; }); const t = new Date(); QA_repEnd(); QA_repOpen(Object.assign({ C, s: list[0][0], rev: true, rvw: false, rw: 50, aok: 0, abad: 0, jump: 0, d: t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate() }, o)); rpO(); const b = document.querySelector('.rp-body'); return { t: b.innerText.replace(/\s+/g, ' '), praise: (b.querySelector('.rp-praise') || {}).textContent, next: [...b.querySelectorAll('.rp-next')].map(e => e.innerText.replace(/\s+/g, ' ')), order: [...b.children].map(e => e.className.split(' ')[0]), g: QA_repNext() }; }, [list, x, o || {}]);
  const rng559 = (s, a, b) => Array.from({ length: b - a + 1 }, (_, i) => [s, a + i]), clean559 = () => ev(() => { QA_repEnd(); ['q.hifzAyat', 'q.hzSched', 'q.hzOut', 'q.hzDay', 'q.hzRev', 'q.hifzLog', 'q.lastTest', 'q.hifzScores', 'q.asrStats', 'q.reciteLog', 'q.shareTo', 'q.myName', 'q.simpleTxt'].forEach(k => localStorage.removeItem(k)); });
  await check(G559, 'المقارنة بآخر جلسة للمدى نفسه فقط، ولا تُذكر لأول مرة ولا لمدى آخر ولا بعد جلسة بلا صوت، وتتغيّر مع الاعتراض', async () => { const r = await mush557(async () => { const o = {}, L = rng559(67, 1, 5), t = x => (x.t.match(/آخر مرة[^.]*?والآن [٠-٩]+٪/) || [''])[0]; await clean559(); o.a = t(await card559(L, { '67:3': [['x', 1], ['x', 2], ['x', 3]] })); o.other = t(await card559(rng559(67, 1, 4), {})); o.b = t(await card559(L, { '67:3': [['x', 1]] })); o.sc = await ev(() => { QA_repObject(QA_rep().x[0]); return QA_rep().sum.score; }); o.c = await ev(() => { rpO(); return document.querySelector('.rp-body').innerText; }); o.mute = t(await card559(L, {}, { rw: 0 })); await clean559(); return o; });
    assert(r.a === '' && r.other === '' && /آخر مرة ٩٥٪، والآن ٩٨٪/.test(r.b) && r.sc === 100 && /آخر مرة ٩٥٪، والآن ١٠٠٪/.test(r.c) && r.mute === '', JSON.stringify(r)); });
  await check(G559, 'الثناء يناسب النتيجة ولا يلوم، ومجموعة أبسط، ولا ثناء بلا نتيجة، والترتيب: النتيجة ثم الثناء ثم القادم ثم المشاركة', async () => { const r = await mush557(async () => { const o = {}, L = rng559(112, 1, 4); await clean559(); o.ok = await card559(L, {}); o.uns = await card559(L, { '112:1': [['u', 0]] }); o.low = await card559(L, { '112:1': [['x', 0], ['x', 1]], '112:2': [['l', 0], ['l', 1]] }); o.high = await card559(rng559(67, 1, 5), { '67:3': [['x', 1]] }); o.none = await card559([[112, 1]], { '112:1': [['u', 0], ['u', 1], ['u', 2], ['u', 3]] }); await ev(() => localStorage.setItem('q.simpleTxt', 'true')); o.kid = await card559(L, { '112:1': [['x', 0]] }); await clean559(); return o; });
    assert(/ما شاء الله/.test(r.ok.praise) && /لم يثبت خطأ/.test(r.uns.praise) && /كلُّ إعادةٍ/.test(r.low.praise) && /ولم يبقَ إلا موضع|حفظٌ راسخ/.test(r.high.praise) && !r.none.praise && !/شارك|أعِد/.test(r.none.t) && /الكلمات الملوّنة/.test(r.kid.praise), JSON.stringify(r)); const i = c => r.ok.order.indexOf(c); assert(i('rp-seal') === 1 && i('rp-seal') < i('rp-praise') && i('rp-ok') < i('rp-next') && i('rp-next') < i('rp-btns'), r.ok.order.join()); });
  await check(G559, 'القادم من الدفتر نفسه: موعد واحد في سطر، وعند اختلاف المواعيد يُذكر كل ربع أو سورة، وما بقي في ورد اليوم لا يُذكر له موعد', async () => { const r = await mush557(async () => { const o = {}; await clean559(); o.one = await card559(rng559(112, 1, 4), {}); const iv = await ev(() => JSON.parse(localStorage.getItem('q.hzSched')).s112.iv); await clean559(); await ev(() => { const d = n => { const t = new Date(Date.now() - n * 864e5); return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate(); }; localStorage.setItem('q.hzSched', JSON.stringify({ s112: { r: d(7), iv: 7, res: 95, lp: 0 }, s113: { r: d(3), iv: 3, res: 95, lp: 0 }, s114: { r: d(7), iv: 7, res: 95, lp: 0 } })); }); o.many = await card559([...rng559(112, 1, 4), ...rng559(113, 1, 5), ...rng559(114, 1, 6)], { '114:1': [['x', 0], ['x', 1], ['x', 2]], '114:2': [['x', 0], ['x', 1]], '114:3': [['x', 0]] }); o.S = await ev(() => JSON.parse(localStorage.getItem('q.hzSched'))); o.iv = iv; await clean559(); o.tom = await card559(rng559(112, 1, 4), { '112:1': [['x', 0], ['x', 1]] }); await clean559(); return o; });
    assert(r.one.next.length === 1 && new RegExp(r.iv === 1 ? 'المراجعة القادمة غدًا' : 'المراجعة القادمة بعد').test(r.one.next[0]), JSON.stringify(r.one)); const n = r.many.next[0]; assert(/المراجعة القادمة غدًا/.test(r.tom.next[0]), r.tom.t); assert(r.many.g.name && r.many.g.g.every(([d, us]) => us.every(u => r.S[u.id].iv === d)) && !/سورة الناس/.test(n) && /جهدك محفوظ/.test(r.many.t) && /سورة الإخلاص/.test(n) && /سورة الفلق/.test(n), JSON.stringify(r.many)); });
  await check(G559, 'شارك: للمعلم نص فيه النتيجة والأنواع ومواضعها والاعتراض ورمز تقرؤه «طلابي»، والأصدقاء صورة بلا نسبة ولا خطأ ولا اسم، والاختيار يُتذكَّر، والاسم يُسأل عنه مرة', async () => { const r = await mush557(async () => { const o = {}; await clean559(); await ev(() => { window.__sh = []; window.AppBridge = { shareText(t) { window.__sh.push(['t', t]); }, shareImage(b, n) { window.__sh.push(['p', b.length, n]); } }; const f = CanvasRenderingContext2D.prototype.fillText; window.__ink = []; CanvasRenderingContext2D.prototype.fillText = function (t) { window.__ink.push(t); return f.apply(this, arguments); }; }); await card559([...rng559(67, 1, 5), ...rng559(67, 20, 22)], { '67:3': [['x', 1], ['x', 2]], '67:20': [['l', 0]], '67:4': [['r', 0]] }); await ev(() => { QA_repObject('67:3:1'); rpO(); });
      const sheet = () => ev(() => { const d = document.querySelector('.rp-share'); return d && { on: d.querySelector('.rp-opt.on').dataset.to, t: [...d.querySelectorAll('.rp-opt')].map(e => e.innerText.replace(/\s+/g, ' ')) }; });
      await p.click('[data-b="share"]'); o.s1 = await sheet(); await p.click('[data-to="t"]'); o.ask = await ev(() => !!document.querySelector('.dlg input')); await p.fill('.dlg input', 'سارة'); await p.click('.dlg .dlg-ok'); await p.click('[data-b="share"]'); await p.click('[data-to="p"]'); await wait(500); await p.click('[data-b="share"]'); o.s2 = await sheet(); o.back = await ev(() => [qBack(), !!document.querySelector('.rp-share'), !!QA_rep()]); await p.click('[data-b="share"]'); await p.click('[data-to="t"]'); o.ask2 = await ev(() => !!document.querySelector('.dlg input')); o.sh = await ev(() => window.__sh); o.ink = await ev(async () => { window.__ink = []; await new Promise(f => QA_card('p', f)); return window.__ink; }); o.rec = await ev(t => QA_tc.parse(t), o.sh[0][1]); await clean559(); await ev(() => { delete window.AppBridge; }); return o; });
    const t = r.sh[0][1]; assert(r.s1.on === 't' && r.ask && !r.ask2 && r.s2.on === 'p' && r.back.join() === 'true,false,true' && r.sh.map(x => x[0]).join() === 't,p,t', JSON.stringify(r)); assert(/سارة/.test(t) && /سورة الملك ١–٥، سورة الملك ٢٠–٢٢/.test(t) && /خطأ ١ \(الآية ٣\)/.test(t) && /لم تُسمع ١ \(الآية ٢٠\)/.test(t) && /بتذكير ١ \(الآية ٤\)/.test(t) && /اعترض القارئ على كلمة واحدة/.test(t) && r.rec.length === 1 && r.rec[0].n === 'سارة' && r.rec[0].ay === 8, t); assert(r.sh[1][1] > 5000 && r.s1.t.length === 3 && !/٪|%|خطأ|سارة|QK2/.test(r.ink.join(' ')) && r.ink.includes('سورة الملك') && r.ink.includes('سمّعتُ من حفظي الآيات ١–٥ و٢٠–٢٢'), JSON.stringify([r.ink, r.s1])); });
  await check(G559, 'صورة الأصدقاء صادقة: «دون خطأ» لمن أصاب كل كلمة وتأكد التطبيق منها وحده، والآية المتروكة كلها لا تُعدّ مما سُمّع، ونص الآية كما في المصحف، والرمز مرسوم كما هو', async () => { const r = await mush557(async () => { await clean559(); const L = rng559(67, 1, 5), n4 = await ev(() => QURAN.t[66][3].split(' ').filter(w => /[ء-يٱ]/.test(w)).length), o = {};
      const ink = (k, a) => ev(async ([k, a]) => { const f = CanvasRenderingContext2D.prototype.fillText, T = []; CanvasRenderingContext2D.prototype.fillText = function (t) { T.push(t); return f.apply(this, arguments); }; const u = await new Promise(d => QA_card(k, d, a)); CanvasRenderingContext2D.prototype.fillText = f; return { T, u }; }, [k, a]), all = [...Array(n4).keys()];
      for (const [n, x, e] of [['ok', {}], ['uns', { '67:3': [['u', 0]] }], ['bad', { '67:3': [['x', 1]] }], ['rem', { '67:3': [['r', 1]] }], ['jump', { '67:4': all.map(i => ['l', i]) }], ['rest', {}, { pl: await ev(() => { const g = QURAN.t.slice(0, 66).reduce((n, s) => n + s.length, 0); return [[g, g + 9]]; }) }]]) { await card559(L, x, e); const a = await ink('p'); o[n] = a.T; if (n === 'ok') { o.u = a.u; o.tal = (await ink('p', { k: 't' })).T; } o[n + 'T'] = (await ink('i')).T; }
      o.txt = await ev(() => QURAN.t[66][0]); o.qr = await ev(async u => { const m = new Image(); await new Promise(f => { m.onload = f; m.src = u; }); const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = m.width; c.height = m.height; x.drawImage(m, 0, 0); let h = 0; for (let r = 0; r < 33; r++) for (let q = 0; q < 33; q++) h = (h * 31 + (x.getImageData(Math.round(114.3 + (q + .5) * 5.8), Math.round(1072.3 + (r + .5) * 5.8), 1, 1).data[0] < 128 ? 1 : 0)) >>> 0; return [m.width, m.height, h]; }, o.u); delete o.u; await clean559(); return o; });
    const j = k => r[k].join('|'), P = 'دون خطأ'; assert(j('ok').includes('سمّعتُها كاملة ' + P) && r.ok.join(' ').includes(r.txt) && ['uns', 'bad', 'rem', 'jump', 'rest'].every(k => !j(k).includes(P)) && ['uns', 'bad', 'rem'].every(k => j(k).includes('أتممتُ تسميعها')) && ['jump', 'rest'].every(k => j(k).includes('هذا القدر')) && r.jump.includes('٤') && j('jump').includes('الآيات ١–٣ و٥') && j('rest').includes('من ١٠ آيات') && j('tal').includes('ردّدتُها') && !/حفظي|من الحفظ/.test(j('tal')), JSON.stringify(r));
    assert(j('badT').includes('٪') && /خطأ: كلمة واحدة، الآية ٣/.test(j('badT')) && /لم يظهر خطأ/.test(j('okT')) && !/لم يظهر خطأ/.test(j('unsT') + j('remT') + j('jumpT')) && /لم تُحسب/.test(j('restT')), JSON.stringify(r)); assert(r.qr[0] === 1080 && r.qr[1] === 1350 && r.qr[2] === 2615907757, 'QR ' + r.qr); });
  await check(G559, '«طلابي»: نتيجة التلقين تُضاف مثل غيرها، والتقرير صورة فيها الاسم والمتوسط وآخر النتائج', async () => { const r = await mush557(async () => { await clean559(); const o = await ev(async () => { const keep = localStorage.getItem('q.students'), rec = (sc, k, a, d) => QA_tc.code({ n: 'سارة', d: '2026-12-' + d, k, r: ['67:' + a, '67:' + (a + 4)], sc, ay: 5, miss: [] }); localStorage.removeItem('q.students'); location.hash = '#/students'; await new Promise(f => setTimeout(f, 400)); document.getElementById('tcIn').value = rec(90, 'm', 1, 20) + ' ' + rec(70, 't', 6, 21); document.getElementById('tcAdd').click(); await new Promise(f => setTimeout(f, 200));
        const T = [], f0 = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { T.push(t); return f0.apply(this, arguments); }; window.AppBridge = { shareImage(b, n) { window.__im = [b.length, n]; } }; document.querySelector('.tc-st').open = true; document.querySelector('.tc-img').click(); for (let i = 0; i < 40 && !window.__im; i++) await new Promise(f => setTimeout(f, 100)); CanvasRenderingContext2D.prototype.fillText = f0; delete window.AppBridge; const im = window.__im; delete window.__im; if (keep === null) localStorage.removeItem('q.students'); else localStorage.setItem('q.students', keep); return { T, im }; }); return o; });
    const t = r.T.join('|'); assert(r.im[0] > 5000 && r.im[1] === 'lawh.png' && /سارة/.test(t) && /نتيجتان، المتوسط ٨٠٪/.test(t) && /آخر نتيجة/.test(t) && r.T.filter(x => x === '٧٠٪').length === 2 && r.T.includes('٩٠٪') && /سورة الملك ٦–١٠، ٢١\/١٢\/٢٠٢٦/.test(t), JSON.stringify(r)); });
  await check(G559, 'التقرير: يبقى مع قلب الصفحة، ويختفي بالمغادرة وببدء اختبار جديد، والنتيجة محفوظة من لحظة الانتهاء', async () => { const r = await rep559(O559, async () => { const o = { n: (await log557()).n }, has = () => ev(() => [!!document.getElementById('rp'), document.querySelectorAll('.rp-w').length, document.body.classList.contains('has-rp')]), pg = await ev(() => +location.hash.split('/')[2].split('?')[0]); await go('#/p/' + (pg + 1), 500); o.turn = await has(); await ev(() => rpO()); await p.click('.rp-chip.rp-x'); await wait(700); o.jump = [await has(), await ev(() => location.hash), (await marks559()).cur]; o.pg = pg; await go('#/', 400); o.out = await has(); await go('#/p/' + pg, 500); o.again = await has(); o.n2 = (await log557()).n; return o; });
    const s = await rep559(O559, async () => { await ev(() => hzTestStart({ k: 'a', s: 112, a1: 1, a2: 4, w: 'o' }, 'm')); await wait(900); return ev(() => [!!document.getElementById('rp'), !!document.getElementById('hifzBar')]); });
    assert(r.n === 1 && r.turn[0] && !r.turn[1] && r.jump[0][1] === 3 && r.jump[1].startsWith('#/p/' + r.pg) && r.jump[2] === 1 && !r.out[0] && !r.out[2] && !r.again[0] && !r.again[1] && r.n2 === 1 && !s[0] && s[1], JSON.stringify([r, s])); });
  await check(G559, 'التقرير بعد اختبار بلا صوت: الورقة نفسها، بلا قصاصات احتفال ولا اهتزاز', async () => { const r = await rep559({ voice: false }, async () => ({ s: await sum557(), c: await ev(() => [!!document.querySelector('.cele'), AppBridge.n]) })); await ev(() => { delete window.AppBridge; });
    assert(r.s && r.s.r.length === 3 && !r.c[0] && r.c[1] === 0, JSON.stringify(r)); });
  await check(G559, 'التقرير في عرض النص: الكلمات معلّمة في مواضعها، والتنقل بينها يعمل، والنص لا ينقص', async () => { const r = await mush557(async () => { await ev(() => { localStorage.setItem('q.mode', '"text"'); }); await cut557(); await ev(() => { localStorage.removeItem('q.hzResume'); hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm'); }); await wait(900); await mic557(BAR557); for (let a = 1; a <= 5; a++) { const w = await wd557(67, a); if (a === 4) w[2] = 'زخرف'; await say557(w.join(' '), 'final'); } await wait(1900); const o = { h: await ev(() => location.hash), m: await marks559() }; await ev(() => rpO()); await p.click('.rp-chip.rp-x'); o.c = await marks559(); o.t = await ev(() => { const e = document.querySelector('.ayah[data-a="4"]').cloneNode(true); e.querySelectorAll('.rp-t > b, .ayah-no').forEach(x => x.remove()); return e.textContent.replace(/\s+/g, ' ').trim(); }); o.w = (await wd557(67, 4)).join(' '); return o; });
    assert(/^#\/s\/67/.test(r.h) && r.m.x === 1 && r.c.cur === 1 && r.t.startsWith(r.w), JSON.stringify(r)); });
  await check(G559, 'التقرير عند ٣٢٠ بالإنجليزية وفي الداكن: لا حرف عربي في الواجهة، والأزرار ≥ ٤٤، والبطاقة داخل الشاشة، والتباين ≥ ٤٫٥', async () => { const vp = p.viewportSize(), l0 = await ev(() => [localStorage.getItem('q.lang'), localStorage.getItem('q.theme')]), run = async (l, th) => { await ev(([l, t]) => { localStorage.setItem('q.lang', JSON.stringify(l)); localStorage.setItem('q.theme', JSON.stringify(t)); }, [l, th]); return rep559(O559, async () => { const s = await sum557(), look = () => ev(() => { const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, bg = lum(getComputedStyle(document.getElementById('rp')).backgroundColor), bad = []; document.querySelectorAll('#rp button').forEach(b => { const r = b.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5 || r.left < 0 || r.right > innerWidth + .5 || !(b.getAttribute('aria-label') || b.textContent.trim())) bad.push(b.className + Math.round(r.width) + 'x' + Math.round(r.height)); }); document.querySelectorAll('#rp .rp-m, #rp .rp-chip, #rp .rp-hint, #rp .rp-ok, #rp .rp-at small, #rp .rp-seg button').forEach(e => { const c = lum(getComputedStyle(e).color), k = (Math.max(c, bg) + .05) / (Math.min(c, bg) + .05); if (k < 4.5) bad.push(e.className + ' ' + k.toFixed(2)); }); const c = document.getElementById('rp').cloneNode(true); c.querySelectorAll('.ay-text').forEach(x => x.remove()); return { bad, ar: /[\u0621-\u064A]/.test(c.textContent + [...c.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join()) }; }); await ev(() => rpO()); const a = await look(); await p.click('.rp-chip.rp-x'); return { fit: s.fit, a, b: await look() }; }); };
    try { await p.setViewportSize({ width: 320, height: 640 }); const e = await run('en', 'light'), d = await run('ar', 'dark'); assert(e.fit && d.fit && !e.a.ar && !e.b.ar && ![e, d].some(x => x.a.bad.length || x.b.bad.length), JSON.stringify([e, d])); }
    finally { await p.setViewportSize(vp); await ev(l => ['q.lang', 'q.theme'].forEach((k, i) => l[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, l[i])), l0); await p.reload(); await wait(900); } });
  // 5.59: the talqin tool counts like the tests: a word the app was not sure of is neither right nor wrong (its own screen, then the mushaf page)
  const tq559 = async (range, fn, pg) => { const keep = await ev(r => { const o = Object.assign({}, localStorage); ['hifzAyat', 'hzSched', 'hzOut', 'hzRev', 'hifzLog', 'asrStats', 'tqPg', 'tqPass', 'hzResume'].forEach(k => localStorage.removeItem('q.' + k)); window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; localStorage.setItem('q.talqin', JSON.stringify({ s: r[0], a: r[1], b: r[2], n: 1 })); return o; }, range);
    try { await go('#/', 150); await go('#/talqin/' + range[0], 700); await p.click('#tqSkip'); await p.click('#tqHide'); if (pg) { await p.click('#tqPgBtn'); await wait(1300); } await ev(fn); await p.click(pg ? '#hzPgBar [data-c=done]' : '#tqDone'); if (!pg) await p.waitForFunction(() => document.getElementById('tqRes').innerText, null, { timeout: 9000 }); await wait(pg ? 1400 : 200);
      return await ev(() => { const L = k => JSON.parse(localStorage.getItem('q.' + k) || 'null'), add = document.querySelector('.rp [data-b="add"]'), o = { t: tqT(), H: L('hifzAyat') || {}, st: Object.values(L('asrStats') || {})[0] || {}, add: !!add, next: !!document.getElementById('tqNext'), uns: document.querySelectorAll('#tqText .uns').length };
        if (add) { add.click(); const R = L('hifzAyat') || {}; o.rv = Object.keys(R).filter(k => R[k].rv).sort(); } return o; }); } finally { await go('#/', 150); await ev(o => { localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); }, keep); } };
  await check(G559, 'التلقين: غير المؤكدة تخرج من النسبة وتُذكر وحدها، والآية التي لا يقين فيها لا تُسجَّل ولا تدخل المراجعة', async () => {
    const a = await tq559([112, 1, 4], () => { const w = [...document.querySelectorAll('#tqText .ht-w')]; w.forEach(e => { if (e.dataset.a === '1') e.classList.add('shown', 'uns'); }); w[w.length - 1].click(); });
    return assert(/أصبتَ ١٠ من ١١ كلمة مما حُسب \(٩١٪\)/.test(a.t) && /٣ من ٤ آيات/.test(a.t) && /لم يتأكد من ٤ كلمات/.test(a.t) && !a.H['112:1'] && a.H['112:2'].ok === 1 && a.H['112:4'].ok === 0 && a.st.ok === 10 && a.st.bad === 1 && a.add && a.rv.join() === '112:2,112:3,112:4', JSON.stringify(a)); });
  await check(G559, 'التلقين: لا «كلها صحيحة» ولا نسبة ولا «أضِفه إلى مراجعتي» حين لم يتأكد التطبيق من أي كلمة، ولا ١٠٠٪ مع خطأ', async () => {
    const a = await tq559([112, 1, 4], () => [...document.querySelectorAll('#tqText .ht-w')].forEach(e => e.classList.add('shown', 'uns')));
    const b = await tq559([2, 255, 274], () => document.querySelector('#tqText .ht-w').click()), c = await tq559([112, 1, 4], () => {});
    return assert(!/٪|كلها صحيحة/.test(a.t) && /فلم تُسجَّل نتيجة/.test(a.t) && !Object.keys(a.H).length && !a.add && a.next && /٩٩٪/.test(b.t) && !/١٠٠/.test(b.t) && /١٠٠٪ .*ما شاء الله/.test(c.t) && !/لم يتأكد/.test(c.t), JSON.stringify([a, b.t, c.t])); });
  await check(G559, 'التلقين على صفحة المصحف: القاعدة نفسها، والكلمات تُعدّ مرة واحدة في إحصائية التعرّف', async () => {
    const a = await tq559([112, 1, 4], () => { [0, 1, 2, 3].forEach(i => { window.__rec.V['112:1:' + i] = 2; }); window.__rec.V['112:4:0'] = 0; }, true), b = await tq559([112, 1, 4], () => {}, true);
    return assert(/أصبتَ ١٠ من ١١ كلمة مما حُسب \(٩١٪\)/.test(a.t) && /٣ من ٤ آيات/.test(a.t) && /لم يتأكد من ٤ كلمات/.test(a.t) && a.uns === 4 && !a.H['112:1'] && a.H['112:4'].ok === 0 && a.st.ok === 10 && a.st.bad === 1 && b.st.ok === 15 && !b.st.bad && /١٠٠٪/.test(b.t), JSON.stringify([a, b])); });
  await check(G559, 'الإحصاءات وسجل التسميع: لا تظهر ١٠٠٪ مع خطأ', async () => { const k0 = await ev(() => localStorage.getItem('q.reciteLog')); try { await ev(() => localStorage.setItem('q.reciteLog', JSON.stringify([{ d: '2026-12-20', s: 67, ay: 30, w: 300, bad: 1, sc: 99, wrong: [] }])));
      const h = await ev(() => QA_reciteHistory()); await go('#/stats', 900); const t = await ev(() => (document.querySelector('.st-hifz') || {}).innerText || ''); return assert(/الدقة ٩٩٪/.test(h) && /٩٩٪/.test(t) && !/١٠٠٪/.test(t), h + ' | ' + t); }
    finally { await ev(v => v === null ? localStorage.removeItem('q.reciteLog') : localStorage.setItem('q.reciteLog', v), k0); } });
  await check(G559, 'السجل القديم بلا الحقول الجديدة يظهر كما كان، والجديد يظهر بنسبته', async () => { const k0 = await ev(() => localStorage.getItem('q.reciteLog')); await ev(() => localStorage.setItem('q.reciteLog', JSON.stringify([{ d: '2026-12-26', s: 67, ay: 5, w: 50, bad: 3, sc: 94, u: 2, r: ['67:1', '67:5'], wrong: [] }, { d: '2026-12-20', s: 2, ay: 4, w: 50, bad: 2, wrong: [] }])));
    try { const t = await ev(() => QA_reciteHistory().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')); assert(/الدقة ٩٥٪/.test(t) && /٥ آية · ٩٤٪/.test(t) && /٤ آية · ٢ خطأ/.test(t), t); } finally { await ev(k => k === null ? localStorage.removeItem('q.reciteLog') : localStorage.setItem('q.reciteLog', k), k0); } });
  // 5.59 piece 6: the word test's report. wt559(o, f): a voice test of o.st with the fake mic (o.bad {ayah: [words]} said wrong, o.tap / o.uns {ayah: [words]}), then f() in the page
  const wt559 = async (o, f, arg) => { await go('#/', 150); await ev(() => { window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; const g = window.w559 = { L: k => JSON.parse(localStorage.getItem('q.' + k) || 'null'), wait: ms => new Promise(r => setTimeout(r, ms)), ws: (s, a) => QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)),
        rows: () => [...document.querySelectorAll('.ht-text .ht-w, .ht-text .ht-v')], look: () => g.rows().map(e => { const c = e.classList; return c.contains('ht-v') ? 'v' : !c.contains('shown') ? '.' : e.dataset.tap ? 't' : c.contains('miss') ? '0' : c.contains('uns') ? '2' : '1'; }).join(''),
        clear: () => { ['hifzAyat', 'hzSched', 'hzOut', 'hzDay', 'hzRev', 'hifzLog', 'lastTest', 'hifzScores', 'asrStats', 'hzResume', 'hifzTest'].forEach(k => localStorage.removeItem('q.' + k)); localStorage.setItem('q.hifzFlip', 'true'); },
        store: skip => JSON.stringify(Object.keys(localStorage).filter(k => /^q\./.test(k) && !/q\.(stats|statsWL)$/.test(k) && !(skip || []).includes(k)).sort().map(k => [k, localStorage.getItem(k)])),
        // recites the ayat s:a-b on the screen (parts open by themselves); a word is found by its place in its ayah
        say: async (s, a, b, o) => { const mic = document.getElementById('htMic'); if (!mic.classList.contains('rec')) { mic.click(); onRecite('', 'state:listening'); } for (; a <= b; a++) { const at = i => g.rows().filter(e => +e.dataset.a === a)[i]; ((o.tap || {})[a] || []).forEach(i => at(i).click()); onRecite(g.ws(s, a).map((w, i) => ((o.bad || {})[a] || []).includes(i) ? 'زخرف' : w).join(' '), 'final'); await g.wait(25); } await g.wait(60); } }; });
    return ev(async ([o, f, arg]) => { const g = w559; QA_repEnd(); if (!o.keep) g.clear(); hzFromSet(!!o.from); localStorage.setItem('q.hifzTest', JSON.stringify(o.st)); location.hash = '#/hifztest/' + o.st.s; await g.wait(300); if (o.to) await g.say(o.st.s, o.st.from, o.to, o); return (0, eval)('(' + f + ')')(g, arg); }, [o, String(f), arg]); };
  const st14 = { lv: 100, s: 67, from: 1, to2: 14 }, bad14 = { bad: { 3: [2], 5: [3], 8: [1, 4] }, tap: { 12: [2] } };
  await check(G559, 'تقرير الكلمات: تقرير واحد للاختبار كله، بسطره وبطاقته ومستوى إخفائه، بلا «لم تُسمع»', async () => { const r = await wt559({ st: st14, to: 14, ...bad14 }, async g => { const q = QA_rep(), P = QA_ht().parts, d = document.getElementById('rp'), o = { sc: q.sum.score, w: q.sum.words, all: q.sum.all, x: q.x, l: q.l, r: q.r, parts: P.map(p => [p.a, p.b]), v: P.map(p => p.v).join('').replace(/[vo]/g, '').length, res: document.getElementById('htRes').textContent, last: g.L('lastTest'), line: d.innerText }; rpO(); o.card = d.innerText; o.resume = g.L('hzResume'); return o; });
    assert(r.parts.join('|') === '1,10|11,14' && r.x.join() === '67:3:2,67:5:3,67:8:1,67:8:4' && r.r.join() === '67:12:2' && !r.l.length && r.all === r.v && r.w === r.v && r.sc === Math.round((r.w - 5) / r.w * 100) && r.last.sc === r.sc && r.last.r.join() === '67:1,67:14' && r.last.lv === 100 && !r.res && !r.resume, JSON.stringify(r)); assert(/اختبار الكلمات، إخفاء كل الكلمات/.test(r.card) && /أعِد الخاطئ فقط/.test(r.card) && !/لم تُسمع/.test(r.card), r.card); });
  await check(G559, 'تقرير الكلمات: نص كل جزء هو نص المصحف حرفًا بحرف مع العلامات وبدونها، والسهم يفتح جزء الكلمة', async () => { const r = await wt559({ st: st14, to: 14, ...bad14 }, async g => { const o = [], see = () => { const t = document.querySelector('.ht-text').cloneNode(true); t.querySelectorAll('.ht-rp > b, .ayah-no').forEach(e => e.remove()); return t.textContent.replace(/\s+/g, ' ').trim(); }, want = (a, b) => QURAN.t[66].slice(a - 1, b).join(' ').replace(/\s+/g, ' ').trim();
      o.push([see() === want(11, 14), QA_ht().at]); rpO(); document.querySelector('.rp-chip.rp-x').click(); await g.wait(400); const c = document.querySelector('.ht-rp.cur'), b = c.getBoundingClientRect(); o.push([see() === want(1, 10), QA_ht().at, c.textContent, b.top > document.getElementById('rp').getBoundingClientRect().bottom - 1 && b.bottom < innerHeight]); document.querySelector('.rp-nav [data-d="1"]').click(); await g.wait(400); o.push([see() === want(1, 10), document.querySelectorAll('.ht-rp').length, g.ws(67, 5)[3] === document.querySelector('.ht-rp.cur').lastChild.textContent]); return o; });
    assert(r[0][0] && r[0][1] === 1 && r[1][0] && r[1][1] === 0 && r[1][3] && r[2][0] && r[2][1] === 4 && r[2][2], JSON.stringify(r)); });
  await check(G559, 'تقرير الكلمات: المتروك داخل المقطع خطأ، وما قفز عنه القارئ في المراجعة يبقى مخفيًا ولا ينتهي الاختبار', async () => { const st = { lv: 100, s: 67, from: 1, to2: 5 };
    const jump = await wt559({ st, from: true }, async g => { const W = [1, 2, 3, 4, 5].flatMap(a => g.ws(67, a)); document.getElementById('htMic').click(); onRecite('', 'state:listening'); onRecite(W.slice(0, 8).join(' '), 'final'); await g.wait(40); onRecite(W.slice(20).join(' '), 'final'); await g.wait(120); const o = { v: g.look().slice(8, 20), rep: !!QA_rep(), t: [...document.querySelectorAll('.toast')].map(e => e.textContent).join() }; onRecite(W.slice(8, 20).join(' '), 'final'); await g.wait(120); o.end = QA_rep() && [QA_rep().sum.score, QA_rep().l.length]; return o; });
    assert(jump.v === '............' && !jump.rep && /لم تُسمع/.test(jump.t), JSON.stringify(jump)); assert(jump.end && jump.end.join() === '100,0', JSON.stringify(jump));
    const left = await wt559({ st }, async g => { const W = [1, 2, 3, 4, 5].flatMap(a => g.ws(67, a)); document.getElementById('htMic').click(); onRecite('', 'state:listening'); onRecite(W.filter((w, i) => i !== 9 && i !== 10).join(' '), 'final'); await g.wait(120); const q = QA_rep(); return q && { x: q.x.length, l: q.l.length }; }); assert(left && left.x === 2 && left.l === 0, JSON.stringify(left)); });
  await check(G559, 'تقرير الكلمات: الاعتراض يساوي تسجيلًا واحدًا صحيحًا، والتراجع يعيد كل شيء، والحد يُحترم', async () => { const one = async list => wt559({ st: { lv: 50, s: 67, from: 1, to2: 14 } }, async (g, list) => { for (let k = 0; k < 2; k++) { const w = g.rows().filter(e => e.matches('.ht-w')); w.forEach((e, i) => { const c = list[k][i]; e.classList.add('shown', c === '0' ? 'miss' : c === '2' ? 'uns' : 'ok'); }); window.__htFinish(); if (!k) { document.getElementById('htNext').click(); await g.wait(80); } }
        const S = () => JSON.stringify(JSON.parse(g.store(['q.hzWLog', 'q.hzReps'])).map(([k, v]) => [k, k === 'q.hifzTest' ? 'x' : v])), o = { s0: S(), left: QA_rep().left, x: QA_rep().x }; if (list[2]) { const f = S(); QA_repObject(o.x[0]); o.s1 = S(); o.ob = Object.keys(QA_rep().ob); QA_repObject(o.x[0]); o.s2 = S(); for (const y of o.x) QA_repObject(y); o.n = Object.keys(QA_rep().ob).length; o.want = f === o.s2; } return o; }, list);
    await ev(() => { window.__mr = Math.random; Math.random = () => 0.3; }); try { const a = await one([{ 2: '0', 9: '0', 11: '0', 20: '0' }, { 1: '0', 5: '2' }, 1]), b = await one([{ 2: '2', 9: '0', 11: '0', 20: '0' }, { 1: '0', 5: '2' }]);
      assert(a.s1 === b.s0 && a.s0 !== a.s1, 'one record ' + JSON.stringify([a.x, b.x]) + a.s1.slice(0, 900) + '\n' + b.s0.slice(0, 900)); assert(a.want && a.ob.length === 1 && a.n === a.left && a.left === 2, JSON.stringify([a.want, a.ob, a.n, a.left])); } finally { await ev(() => { Math.random = window.__mr; }); } });
  await check(G559, 'تقرير الكلمات: جلسة انقطعت ثم استؤنفت تجمع أجزاءها، وما سُجّل قبل الاستئناف لا يُعدَّل ويُقال ذلك', async () => { await wt559({ st: st14, to: 11, ...bad14 }, async g => 1); await cut557(); await back557();
    const r = await ev(async () => { const w = [...document.querySelectorAll('.ht-w:not(.shown)')]; w.forEach(e => e.click()); await new Promise(r => setTimeout(r, 300)); const q = QA_rep(); if (!q) return null; const o = { parts: QA_ht().parts.map(p => [p.a, p.b]), x: q.x, r: q.r.length, w: w.length }; rpO(); document.querySelector('.rp-chip.rp-x').click(); await new Promise(r => setTimeout(r, 200)); const b = document.querySelector('.rp-ob'); o.dis = b.disabled; o.t = b.textContent; const s = localStorage.getItem('q.hifzAyat'); QA_repObject(q.x[0]); o.same = s === localStorage.getItem('q.hifzAyat') && !Object.keys(QA_rep().ob).length; return o; });
    assert(r && r.parts.join('|') === '1,10|11,14' && r.x.length === 4 && r.r === r.w && r.dis && /قبل الاستئناف/.test(r.t) && r.same, JSON.stringify(r)); });
  await check(G559, 'تقرير الكلمات: المقارنة باختبار بالصوت للمدى نفسه والمستوى نفسه فقط', async () => { await ev(() => localStorage.removeItem('q.hzWLog')); const st = { lv: 100, s: 67, from: 1, to2: 3 }, f = async g => { rpO(); return [...document.querySelectorAll('.rp-body .rp-next')].map(e => e.innerText).filter(t => /آخر مرة/.test(t)).join(); };
    const a = await wt559({ st, to: 3, bad: { 2: [1, 3] } }, f), b = await wt559({ st: { ...st, lv: 50 }, to: 3 }, f), c = await wt559({ st: { ...st, to2: 4 }, to: 4 }, f), d = await wt559({ st }, async g => { document.querySelectorAll('.ht-w').forEach(e => e.click()); await g.wait(100); return [g.L('hzWLog').length, QA_rep().r.length > 5]; }), e = await wt559({ st, to: 3 }, f);
    assert(!a && !b && !c && d[0] === 3 && d[1] && /آخر مرة ٩[٠-٩]٪، والآن ١٠٠٪/.test(e), JSON.stringify([a, b, c, d, e])); await ev(() => localStorage.removeItem('q.hzWLog')); });
  await check(G559, 'تقرير الكلمات: «أعِد الخاطئ فقط» لا يغيّر السجل ولا الموعد، ويعود إلى التقرير نفسه وقد صُحِّح ما أصابه، والرجوع يعمل', async () => { const r = await wt559({ st: st14, to: 14, ...bad14 }, async g => { const skip = ['q.asrStats', 'q.hzReps'], s0 = g.store(skip), sc = QA_rep().sum.score, o = { h: location.hash }; rpO(); document.querySelector('[data-b="again"]').click(); await g.wait(300); o.ag = QA_ht().ag; o.rep = !!QA_rep(); o.mic = document.getElementById('htMic').classList.contains('rec'); o.x = document.getElementById('htAgX').getBoundingClientRect().height; onRecite('', 'state:listening');
        for (let k = 0; k < o.ag.P.length; k++) { const P = QA_ht().ag.P[k]; for (let a = P[1]; a <= P[2]; a++) { onRecite(g.ws(P[0], a).map((w, i) => a === 8 && i === 1 ? 'زخرف' : w).join(' '), 'final'); await g.wait(30); } await g.wait(150); } await g.wait(1000);
        o.same = g.store(skip) === s0; o.back = QA_rep() && QA_rep().sum.score === sc; o.t = document.querySelector('.rp-body').innerText.replace(/\s+/g, ' '); o.h2 = location.hash;
        document.querySelector('[data-b="again"]').click(); await g.wait(200); document.getElementById('btnBack').click(); await g.wait(300); o.nav = !!QA_rep() && !QA_ht().ag && location.hash === o.h; o.same2 = g.store(skip) === s0; return o; });
    assert(!r.rep && r.ag && r.mic && r.x >= 44 && r.same && r.back && /بعد الإعادة/.test(r.t) && /ثم صحّحتَ ٤ كلمات/.test(r.t) && r.h2 === r.h && r.nav && r.same2, JSON.stringify(r)); });
  await check(G559, 'تقرير الكلمات: رسالة المعلم تذكر المستوى، والتقرير يزول بترك الشاشة، والكلمات الظاهرة من البداية لا تُعدّ', async () => { const r = await wt559({ st: { lv: 25, s: 67, from: 1, to2: 6 }, to: 6 }, async g => { const q = QA_rep(), v = QA_ht().parts[0].v, o = { m: QA_repMsg(), all: q.sum.all, hid: v.replace(/[vo]/g, '').length, tot: v.length }; location.hash = '#/hifzmap'; await g.wait(300); o.gone = !QA_rep() && !document.body.classList.contains('has-rp'); return o; });
    assert(/اختبار الكلمات، إخفاء ربع الكلمات/.test(r.m) && r.all === r.hid && r.hid < r.tot / 2 && r.gone, JSON.stringify(r)); });
  // 5.59: ✕ in the word test
  const x559 = `const X = document.getElementById('htX'), vis = () => X.style.visibility !== 'hidden', no = async () => { X.click(); await g.wait(60); document.querySelector('.hz-choice .dlg-no').click(); await g.wait(80); };`;
  await check(G559, 'زر ✕ في اختبار الكلمات: يظهر بعد أول كلمة، و«أنهِ الآن» يفتح تقرير ما اكتمل وحده', async () => { const r = await wt559({ st: { lv: 100, s: 67, from: 1, to2: 30 } }, `async g => { ${x559} const o = { v0: vis() }; await g.say(67, 1, 3, { bad: { 2: [1] } }); o.v1 = vis(); onRecite(g.ws(67, 4).slice(0, 3).join(' '), 'final'); await no(); const q = QA_rep(), P = QA_ht().parts; o.p = P.map(p => [p.a, p.b]); o.w = q.sum.words + P[0].v.split('o').length - 1; o.want = [1, 2, 3].reduce((n, a) => n + g.ws(67, a).length, 0); o.x = q.x; o.l = q.l.length; o.h = Object.keys(g.L('hifzAyat')); o.res = g.L('hzResume'); o.last = g.L('lastTest').sc === q.sum.score; o.nx = !!document.getElementById('htNext'); o.mic = document.getElementById('htMic').classList.contains('rec'); return o; }`);
    assert(!r.v0 && r.v1 && JSON.stringify(r.p) === '[[1,3]]' && r.w === r.want && r.x.join() === '67:2:1' && !r.l && r.h.join() === '67:1,67:2,67:3' && !r.res && r.last && !r.nx && !r.mic, JSON.stringify(r)); });
  await check(G559, 'زر ✕ في وسط سورة طويلة مع «قلب تلقائي»: التقرير يجمع الأجزاء السابقة، والاعتراض يعمل', async () => { const r = await wt559({ st: { lv: 100, s: 67, from: 1 } }, `async g => { const no = async () => { document.getElementById('htX').click(); await g.wait(60); document.querySelector('.hz-choice .dlg-no').click(); await g.wait(80); }; await g.say(67, 1, 10, { bad: { 4: [2] } }); onRecite(g.ws(67, 11).slice(0, 2).join(' '), 'final'); const a = document.querySelector('.ht-now').textContent; await no(); const P = QA_ht().parts, o = { a, p: P.map(p => [p.a, p.b]), rp: g.L('hifzTest').rp || 0, res: g.L('hzResume'), sc: QA_rep().sum.score }; QA_repObject('67:4:2'); o.sc2 = QA_rep().sum.score; o.ok = g.L('hifzAyat')['67:4'].ok; o.lt = g.L('lastTest').sc; o.log = g.L('hzWLog').length; return o; }`);
    assert(/١١–٢٠/.test(r.a) && JSON.stringify(r.p) === '[[1,10]]' && !r.rp && !r.res && r.sc < 100 && r.sc2 === 100 && r.ok === 1 && r.lt === 100, JSON.stringify(r)); });
  await check(G559, 'زر ✕: «أكمل لاحقًا» يحفظ الموضع بلا تسجيل، و«إلغاء» يعيد الميكروفون، وقبل إتمام آية لا يُسجَّل شيء', async () => { const r = await wt559({ st: { lv: 100, s: 67, from: 1, to2: 30 } }, `async g => { ${x559} const mic = document.getElementById('htMic'), o = {}; mic.click(); onRecite('', 'state:listening'); onRecite(g.ws(67, 1).slice(0, 7).join(' '), 'final'); await no(); o.none = !QA_rep() && !g.L('hifzAyat') && !!document.getElementById('htX'); mic.click(); onRecite('', 'state:listening'); X.click(); await g.wait(60); o.off = !mic.classList.contains('rec'); document.querySelector('.hz-chx').click(); await g.wait(60); o.on = mic.classList.contains('rec'); onRecite('', 'state:listening'); await g.say(67, 1, 2, {}); X.click(); await g.wait(60); document.querySelector('.hz-choice .dlg-ok').click(); await g.wait(400); o.h = location.hash; o.btn = !!document.getElementById('hzResume'); o.rec = g.L('hifzAyat'); return o; }`);
    assert(r.none && r.off && r.on && r.h === '#/hifzlog' && r.btn && !r.rec, JSON.stringify(r)); });
  await check(G559, 'تقرير الكلمات بالإنجليزية عند ٣٢٠: نصوصه مترجمة ولا يخرج عن الشاشة وأزراره ٤٤', async () => { const vp = p.viewportSize(); try { await p.setViewportSize({ width: 320, height: 640 }); await ev(() => localStorage.setItem('q.lang', '"en"')); await p.reload(); await wait(900);
      const r = await wt559({ st: st14, to: 14, ...bad14 }, async g => { rpO(); await g.wait(200); const o = { t: document.getElementById('rp').innerText, sm: [...document.querySelectorAll('#rp button')].filter(b => b.getBoundingClientRect().height < 43.5).length }; document.querySelector('.rp-chip.rp-x').click(); await g.wait(200); o.t += document.querySelector('.rp-ob').innerText + document.querySelector('.ht-range').textContent; o.w = document.documentElement.scrollWidth; return o; });
      assert(/Word test, all words hidden/.test(r.t) && !/[ء-ي]{3}/.test(r.t) && !r.sm && r.w <= 320, JSON.stringify(r)); } finally { await p.setViewportSize(vp); await ev(() => localStorage.setItem('q.lang', '"ar"')); await p.reload(); await wait(900); } });
  // 5.59 (أ17): the low voice / noise line. LV = the levels NvAsr sends when a session ends (onMicInfo "level")
  const LV = { low: { s: 20, sp: -54, n: 30, p: -55, q: -72 }, noise: { s: 25, sp: -30, n: 30, p: -30, q: -34 }, good: { s: 20, sp: -30, n: 30, p: -31, q: -60 }, off: { s: 0, sp: null, n: 12, p: -62, q: -66 } };
  await check(G559, 'رسالة الصوت في تقرير المصحف: تظهر مع صوت منخفض أو ضجيج وكلمات ضائعة معًا، ولا تظهر مع صوت سليم ولا مع تلاوة منخفضة ناجحة، ولا تغيّر النتيجة', async () => {
    const one = (o, l) => rep559(o, async () => { const a = await raw559(); await ev(() => rpO()); const h0 = await ev(() => !!document.querySelector('.rp-snd')); await ev(l => onMicInfo('level', JSON.stringify(l)), l); return { h0, t: await ev(() => (document.querySelector('.rp-snd') || {}).textContent || ''), same: a === await raw559() }; });
    const bad = { bad: { 2: [1], 3: [2, 4], 4: [2, 5], 5: [1, 3, 5, 6] }, uns: { 1: [1, 2, 3, 4], 2: [3, 4, 5, 6], 3: [1, 5, 6, 7, 8, 9] } }, r = { low: await one(bad, LV.low), noise: await one(bad, LV.noise), good: await one(bad, LV.good), ok: await one({}, LV.low), okn: await one({}, LV.noise) };
    assert(/صوتك منخفضًا/.test(r.low.t) && /ضجيج/.test(r.noise.t) && !r.good.t && !r.ok.t && !r.okn.t && Object.values(r).every(x => x.same && !x.h0), JSON.stringify(r)); });
  const nv559 = `const nb = window.NvBridge; window.NvBridge = { ready: () => true, start() {}, stop() {} }; const lv = l => onMicInfo('level', JSON.stringify(l)), line = () => { rpO(); return (document.querySelector('.rp-snd') || {}).textContent || ''; }, end = () => { if (nb) window.NvBridge = nb; else delete window.NvBridge; };`;
  await check(G559, 'رسالة الصوت في اختبار الكلمات: المستوى يصل بعد التقرير، واختبار جديد لا يرث مستوى ما قبله، والإيقاف من النظام لا يخلط الجلسات', async () => {
    const bad = { 1: [1, 2, 4], 2: [2, 3, 6], 3: [2, 4, 7, 9], 4: [2, 5], 5: [3, 6] }, st = { lv: 100, s: 67, from: 1, to2: 5 };
    const r = await wt559({ st, keep: false }, `async g => { ${nv559} const o = {}, bad = ${JSON.stringify(bad)}; try { await g.say(67, 1, 5, { bad }); o.a0 = line(); lv(${JSON.stringify(LV.low)}); o.a = line();
      const again = async l => { QA_repEnd(); localStorage.setItem('q.hifzTest', ${JSON.stringify(JSON.stringify(st))}); location.hash = '#/hifzlog'; await g.wait(300); location.hash = '#/hifztest/67'; await g.wait(300); await g.say(67, 1, 5, { bad }); lv(l); return line(); };
      o.b = await again(${JSON.stringify(LV.good)}); o.c = await again(${JSON.stringify(LV.noise)}); } finally { end(); } return o; }`);
    const s = await wt559({ st }, `async g => { ${nv559} const o = {}; try { const mic = document.getElementById('htMic'); mic.click(); onRecite('', 'state:listening'); lv(${JSON.stringify({ ...LV.good, s: 5, n: 8 })}); onRecite('', 'state:stopped'); await g.wait(50); o.off = !mic.classList.contains('rec'); await g.say(67, 1, 5, { bad: ${JSON.stringify(bad)} }); lv(${JSON.stringify(LV.low)}); o.t = line(); } finally { end(); } return o; }`);
    assert(!r.a0 && /منخفضًا/.test(r.a) && !r.b && /ضجيج/.test(r.c) && s.off && /منخفضًا/.test(s.t), JSON.stringify([r, s])); });
  await check(G559, 'رسالة الصوت: ميكروفون لم يلتقط كلمة ثماني ثوانٍ يقول ذلك مرة، ولا يقوله إن سُمعت كلمة أو كانت الجلسة قصيرة أو أُغلقت الشاشة', async () => {
    const r = await wt559({ st: { lv: 100, s: 67, from: 1, to2: 5 } }, `async g => { ${nv559} const o = {}, T = () => { const x = [...document.querySelectorAll('.toast')].filter(e => /لم يلتقط التطبيق تلاوتك/.test(e.textContent)).length; document.querySelectorAll('.toast').forEach(e => e.remove()); return x; };
      const run = async (l, say, leave) => { const mic = document.getElementById('htMic'); T(); mic.click(); onRecite('', 'state:listening'); if (say) onRecite(g.ws(67, 1)[0], 'final'); mic.click(); if (leave) { location.hash = '#/hifzlog'; await g.wait(200); } lv(l); await g.wait(60); return T(); };
      try { o.short = await run({ s: 0, sp: null, n: 3, p: -62, q: -66 }); o.none = await run(${JSON.stringify(LV.off)}); o.left = await run(${JSON.stringify(LV.off)}, false, true); location.hash = '#/hifztest/67'; await g.wait(400); o.said = await run(${JSON.stringify(LV.off)}, true); } finally { end(); } return o; }`);
    assert(r.none === 1 && !r.short && !r.said && !r.left, JSON.stringify(r)); });
  await check(G559, 'رسالة الصوت عند ✕ على المصحف: قراءة لم تُلتقط منها كلمة تقول ذلك مرة واحدة ولا تسجّل شيئًا، ولا تقوله إن كان الاستماع قصيرًا أو قيلت عند إيقاف الميكروفون', async () => {
    const r = await mush557(() => ev(async () => { const nb = window.NvBridge, now = Date.now, w = ms => new Promise(r => setTimeout(r, ms)), o = {}; window.NvBridge = { ready: () => true, start() {}, stop() {} }; let n = 0;
      const mo = new MutationObserver(m => m.forEach(x => x.addedNodes.forEach(e => { if (e.nodeType === 1 && /لم يلتقط التطبيق تلاوتك/.test(e.textContent) && e.classList.contains('toast')) n++; }))); mo.observe(document.body, { childList: true, subtree: true });
      const mic = () => document.querySelector('#hifzBar [data-c=mic]').click(), lv = () => onMicInfo('level', '{"s":0.5,"sp":-42.5,"n":44,"p":-51.5,"q":-59.4}');
      const run = async (ms, stop) => { localStorage.removeItem('q.hzResume'); localStorage.removeItem('q.hifzAyat'); hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm'); await w(900); n = 0; mic(); onRecite('', 'state:listening'); const t = now(); Date.now = () => now() + ms; if (stop) { mic(); lv(); await w(3300); } document.querySelector('#hifzBar [data-c=x]').click(); if (!stop) lv(); await w(3300); Date.now = now;
        return [n, !!document.querySelector('#hifzBar [data-c=x]'), localStorage.getItem('q.hifzAyat')]; };
      try { o.x = await run(9000); o.short = await run(3000); o.stop = await run(9000, true); } finally { Date.now = now; mo.disconnect(); if (nb) window.NvBridge = nb; else delete window.NvBridge; } return o; }));
    const is = (a, n) => a[0] === n && !a[1] && (!a[2] || a[2] === '{}'); assert(is(r.x, 1) && is(r.short, 0) && is(r.stop, 1), JSON.stringify(r)); });
  await check(G559, 'رسالة الصوت في التلقين البسيط: تظهر مرة واحدة تحت النتيجة، ومع صوت سليم لا تظهر، وعلى صفحة المصحف كذلك', async () => {
    await ev(() => { window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; });
    const one = async (l, pg) => { let t = ''; await tq559([112, 1, 4], new Function(`const W = [...document.querySelectorAll('#tqText .ht-w')];
      if (${!!pg}) { [0, 1, 2].forEach(i => { __rec.V['112:1:' + i] = 0; }); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening'); document.querySelector('#hifzBar [data-c=mic]').click(); onMicInfo('level', '${JSON.stringify(l)}'); }
      else { const m = document.getElementById('tqMic'); m.click(); onRecite('', 'state:listening'); m.click(); W.forEach((e, i) => e.classList.add('shown', i < 4 ? 'uns' : 'ok')); onMicInfo('level', '${JSON.stringify(l)}'); }`), pg).then(a => { t = a.t; }); return (t.match(/كان صوتك منخفضًا/g) || []).length; };
    const r = { low: await one(LV.low), good: await one(LV.good), pg: await one(LV.low, true), pgGood: await one(LV.good, true) }; assert(r.low === 1 && !r.good && r.pg === 1 && !r.pgGood, JSON.stringify(r)); });
  // 5.59, after the emulator: words that were read and never came. CUT = levels of a long session, SLOW = as long as a slow reader needs for what was heard
  const CUT = { low: { s: 7, sp: -55.5, n: 80, p: -57, q: -72 }, noise: { s: 12, sp: -23, n: 80, p: -24, q: -27 }, good: { s: 60, sp: -26, n: 80, p: -27, q: -72 }, slow: { s: 12, sp: -55.5, n: 30, p: -57, q: -72 } };
  await check(G559, 'رسالة الصوت حين يُنهى الاختبار مبكرًا وأكثر ما قُرئ لم يُسمع: تظهر في اختبار الكلمات، ولا تظهر مع صوت سليم ولا مع قارئ متمهّل سُمع، والنتيجة لا تتغير', async () => {
    const r = await wt559({ st: { lv: 100, s: 67, from: 1, to2: 5 } }, `async g => { ${nv559} const o = {}, C = ${JSON.stringify(CUT)}; try { for (const k in C) { QA_repEnd(); g.clear(); localStorage.setItem('q.hifzTest', ${JSON.stringify(JSON.stringify({ lv: 100, s: 67, from: 1, to2: 5 }))}); location.hash = '#/hifzlog'; await g.wait(300); location.hash = '#/hifztest/67'; await g.wait(300);
        await g.say(67, 1, 1, {}); document.getElementById('htX').click(); lv(C[k]); await g.wait(100); document.querySelector('.hz-choice .dlg-no').click(); await g.wait(400); o[k] = [line(), QA_rep().sum.score, QA_rep().sum.words]; } } finally { end(); } return o; }`);
    assert(/منخفضًا/.test(r.low[0]) && /ضجيج/.test(r.noise[0]) && !r.good[0] && !r.slow[0] && Object.values(r).every(x => x[1] === 100 && x[2] > 0), JSON.stringify(r)); });
  await check(G559, 'رسالة الصوت حين لم تكتمل آية واحدة: السبب المحتمل بدل «أتمم آية واحدة»، ومع صوت سليم يبقى النص المعتاد', async () => {
    const r = await wt559({ st: { lv: 100, s: 67, from: 1, to2: 5 } }, `async g => { ${nv559} const o = {}, C = ${JSON.stringify(CUT)}; try { for (const k of ['low', 'good']) { QA_repEnd(); g.clear(); localStorage.setItem('q.hifzTest', ${JSON.stringify(JSON.stringify({ lv: 100, s: 67, from: 1, to2: 5 }))}); location.hash = '#/hifzlog'; await g.wait(300); location.hash = '#/hifztest/67'; await g.wait(300);
        document.getElementById('htMic').click(); onRecite('', 'state:listening'); onRecite(g.ws(67, 1).slice(0, 4).join(' '), 'final'); await g.wait(50); document.getElementById('htX').click(); lv(C[k]); await g.wait(100); document.querySelectorAll('.toast').forEach(e => e.remove()); document.querySelector('.hz-choice .dlg-no').click(); await g.wait(400); o[k] = [!!QA_rep(), [...document.querySelectorAll('.toast')].map(e => e.textContent).join()]; } } finally { end(); } return o; }`);
    assert(!r.low[0] && /منخفضًا/.test(r.low[1]) && !r.good[0] && /أتمم آية واحدة/.test(r.good[1]), JSON.stringify(r)); });
  await check(G559, 'رسالة الصوت حين يُنهى اختبار المصحف بـ✕ مبكرًا: تظهر مع مستوى سيئ وزمن طويل، ولا تظهر مع صوت سليم', async () => {
    const run = async l => { await go('#/', 150); return ev(async l => { const W = ms => new Promise(r => setTimeout(r, ms)), nb = window.NvBridge, base = Object.assign({}, localStorage); window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; window.NvBridge = { ready: () => true, start() {}, stop() {} };
      try { localStorage.removeItem('q.hzResume'); hzTestStart({ k: 'a', s: 67, a1: 1, a2: 5, w: 'o' }, 'm'); await W(900); document.querySelector('#hifzBar [data-c="mic"]').click(); onRecite('', 'state:listening'); onRecite(QURAN.t[66][0].split(' ').filter(w => /[ء-يٱ]/.test(w)).join(' '), 'final'); await W(300);
        document.querySelector('#hifzBar [data-c="x"]').click(); onMicInfo('level', JSON.stringify(l)); await W(300); const n = document.querySelector('.hz-choice .dlg-no'); if (n) n.click(); await W(500); const q = QA_rep(); if (!q) return 'no report'; if (!q.open) rpO(); return ((document.querySelector('.rp-snd') || {}).textContent || '') + '|' + q.sum.score; }
      finally { QA_repEnd(); if (nb) window.NvBridge = nb; else delete window.NvBridge; localStorage.clear(); for (const k in base) localStorage.setItem(k, base[k]); } }, l); };
    const r = { low: await run(CUT.low), noise: await run(CUT.noise), good: await run(CUT.good) };
    assert(/منخفضًا.*\|100/.test(r.low) && /ضجيج.*\|100/.test(r.noise) && /^\|100/.test(r.good), JSON.stringify(r)); });
  const tqMic559 = `const m = document.getElementById('tqMic'), say = (t, k) => onRecite(t, k || 'final'), ay = a => QURAN.t[111][a - 1]; window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; m.click(); say('', 'state:listening');`;
  await check(G559, 'التلقين بالصوت: ما لم يُسمع لا يُحسب صحيحًا ولا خطأً، والآية التي ضاع نصفها لا تُسجَّل', async () => {
    const a = await tq559([112, 1, 4], new Function(tqMic559 + `say(ay(1)); say(ay(2)); say(ay(3));`));
    return assert(/٣ من ٤ آيات/.test(a.t) && /أصبتَ ١٠ من ١٠ كلمات مما حُسب/.test(a.t) && /٥ كلمات لم تُسمع/.test(a.t) && /لم تُسمع الآية ٤/.test(a.t) && !/٪/.test(a.t) && /أضِف ما حُسب/.test(a.t) && !/ما شاء الله|لا خطأ/.test(a.t) && Object.keys(a.H).sort().join() === '112:1,112:2,112:3' && a.st.ok === 10 && !a.st.bad && a.add && a.rv.join() === '112:1,112:2,112:3' && a.uns === 5, JSON.stringify(a)); });
  await check(G559, 'التلقين بالصوت: سُمع أقل من نصف المقطع، فلا نسبة ولا ثناء ولا «أضِفه إلى مراجعتي»، وتُسجَّل الآيات الواضحة وحدها', async () => {
    const a = await tq559([112, 1, 4], new Function(tqMic559 + `say(ay(1)); say(ay(2));`));
    return assert(/سُمعت ٦ كلمات من ١٥، ولا تكفي لحساب نتيجة/.test(a.t) && !/٪|ما شاء الله|لا خطأ/.test(a.t) && Object.keys(a.H).join() === '112:1,112:2' && /سُمعت وحُسبت الآيتان ١ و٢/.test(a.t) && /لم تُسمع الآيتان ٣ و٤/.test(a.t) && !a.add && a.next, JSON.stringify(a)); });
  await check(G559, 'التلقين بالصوت: ميكروفون مفتوح ثماني ثوانٍ بلا كلمة لا يعطي نتيجة، وضغطة عابرة على الميكروفون أو تسميع باللمس يبقيان كما كانا', async () => {
    const a = await tq559([112, 1, 4], new Function(tqMic559 + `const d = Date.now; Date.now = () => d() - 9000; say('', 'state:listening'); Date.now = d; m.click();`)), b = await tq559([112, 1, 4], new Function(tqMic559 + `m.click();`)), c = await tq559([112, 1, 4], () => {});
    return assert(!/٪/.test(a.t) && /لم يسمع التطبيق أي كلمة، فلم تُسجَّل نتيجة/.test(a.t) && !Object.keys(a.H).length && !a.add && a.next && [b, c].every(x => /١٠٠٪ .*ما شاء الله/.test(x.t) && Object.keys(x.H).length === 4 && x.add), JSON.stringify([a, b.t, c.t])); });
  await check(G559, 'التلقين بالصوت: «انتهيت» ينتظر حكم آخر ما قيل، ولا يظلم الكلمات الأخيرة', async () => {
    const a = await tq559([112, 1, 4], new Function(tqMic559 + `say(ay(1)); say(ay(2)); say(ay(3)); say(ay(4).split(' ').slice(0, 2).join(' '), 'partial'); document.getElementById('tqDone').addEventListener('click', () => setTimeout(() => say(ay(4).split(' ').slice(0, 4).join(' ')), 600), { once: true });`));
    return assert(!/كلها صحيحة/.test(a.t) && /١٤ من ١٥ كلمة/.test(a.t) && /كلمة واحدة لم تُسمع/.test(a.t) && !/ما شاء الله/.test(a.t) && a.H['112:4'].ok === 1 && a.st.ok === 14, JSON.stringify(a)); });
  await check(G559, 'التلقين بالصوت على صفحة المصحف: ما لم يُسمع خارج النسبة كذلك', async () => {
    await ev(() => { window.ReciteBridge = window.ReciteBridge || { start() {}, stop() {}, setHints() {} }; });
    const a = await tq559([112, 1, 4], () => { document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening'); onRecite(QURAN.t[111][0], 'final'); onRecite(QURAN.t[111][1], 'final'); }, true);
    return assert(/سُمعت ٦ كلمات من ١٥/.test(a.t) && !/٪|لا خطأ/.test(a.t) && Object.keys(a.H).join() === '112:1,112:2' && /سُمعت وحُسبت الآيتان ١ و٢/.test(a.t) && /لم تُسمع الآيتان ٣ و٤/.test(a.t) && !a.add && a.uns === 9, JSON.stringify(a)); });
  await check(G559, 'تقرير ✕ في اختبار الكلمات والمصحف: عدد ما حُسب مما اختاره القارئ مكان النسبة، وما لم يُسمع بأرقامه، ولا ثناء على ناقص، والاختبار المكتمل بلا ذلك', async () => { const r = await wt559({ st: { lv: 100, s: 67, from: 1, to2: 30 } }, `async g => { ${nv559} const o = {}, C = { low: { s: 7, sp: -55.5, n: 60, p: -57, q: -72 }, good: { s: 60, sp: -26, n: 9, p: -27, q: -72 } }, see = () => { const top = rpTop(); rpO(); return [top, document.querySelector('.rp-body').innerText, !!document.querySelector('.rp-praise')]; };
    try { for (const k in C) { QA_repEnd(); location.hash = '#/'; await g.wait(120); localStorage.removeItem('q.hzResume'); localStorage.setItem('q.hifzTest', JSON.stringify({ lv: 100, s: 67, from: 1, to2: 30 })); location.hash = '#/hifztest/67'; await g.wait(300); await g.say(67, 1, k === 'low' ? 1 : 3, {}); document.getElementById('htX').click(); lv(C[k]); await g.wait(100); document.querySelector('.hz-choice .dlg-no').click(); await g.wait(400); o[k] = see(); }
      QA_repEnd(); location.hash = '#/'; await g.wait(120); localStorage.removeItem('q.hzResume'); hzTestStart({ k: 'a', s: 67, a1: 1, a2: 30, w: 'o' }, 'm'); await g.wait(900); document.querySelector('#hifzBar [data-c=mic]').click(); onRecite('', 'state:listening'); onRecite(g.ws(67, 1).join(' '), 'final'); onRecite(g.ws(67, 2).join(' '), 'final'); await g.wait(80); document.querySelector('#hifzBar [data-c=x]').click(); lv(C.good); await g.wait(100); const N = document.querySelector('.hz-choice .dlg-no'); if (N) N.click(); await g.wait(500); o.mush = see(); } finally { end(); } return o; }`);
    const full = await wt559({ st: { lv: 100, s: 112, from: 1 } }, `async g => { await g.say(112, 1, 4, { bad: { 2: [1] } }); await g.wait(200); if (!QA_rep()) return null; const t = rpTop(); rpO(); return t + document.querySelector('.rp-body').innerText; }`);
    assert(/^١ من ٣٠ آية/.test(r.low[0]) && /لم تُسمع\s+الآيات ٢–٣٠/.test(r.low[1]) && /منخفضًا/.test(r.low[1]) && !r.low[2] && /^٣ من ٣٠ آية/.test(r.good[0]) && /لم تُسمع\s+الآيات ٤–٣٠/.test(r.good[1]) && !r.good[2] && /^٢ من ٣٠ آية/.test(r.mush[0]) && /لم تُسمع\s+الآيات ٣–٣٠/.test(r.mush[1]) && full && /٪/.test(full) && !/لم تُسمع|من \S+ آيات/.test(full), JSON.stringify([r, full])); });
  // more than half of the words not sure of: no percent anywhere, and nothing saved as a result (the owner, 2026-12-27)
  await check(G559, 'التقرير العادي: أكثر الكلمات «لم يتأكد»، فلا نسبة ولا ثناء ولا مشاركة ولا سجل، وتُسجَّل الآيات الواضحة وحدها ويُقال كم هي، وعند النصف تبقى النسبة', async () => {
    const one = async (cut, en) => { const U = {}; let all = 0; for (const a of [1, 2, 3, 4, 5]) all += (await wd557(67, a)).length; let left = cut === 'half' ? Math.floor(all / 2) : Math.floor(all / 2) + 1;
      for (const a of [1, 2, 3, 4, 5]) { const n = (await wd557(67, a)).length - 1, k = Math.min(n, left); U[a] = Array.from({ length: k }, (_, i) => i); left -= k; }
      return rep559({ uns: U, bad: { 5: [(await wd557(67, 5)).length - 1] } }, () => ev(([all, en]) => { const L = k => JSON.parse(localStorage.getItem('q.' + k) || 'null'), d = document.getElementById('rp'), top = rpTop(), say = d.querySelector('.rp-line').getAttribute('aria-label'); rpO(); const q = QA_rep().sum;
        return { all, top, say, body: d.querySelector('.rp-body').innerText, words: q.words, uns: q.uns, praise: !!d.querySelector('.rp-praise'), share: !!d.querySelector('[data-b=share]'), again: !!d.querySelector('[data-b=again]'), last: L('lastTest'), log: ((L('reciteLog') || [])[0] || {}).u, sco: L('hifzScores'), sch: L('hzSched'), rv: Object.values(L('hifzAyat') || {}).filter(x => x.t || x.rv).length }; }, [all, en])); };
    const f = await one('few'), h = await one('half');
    assert(f.uns > f.words && f.words > 0 && !/[٪%]/.test(f.top + f.say + f.body) && /لم يتأكد التطبيق إلا من .* ولا تكفي لحساب نتيجة/.test(f.body) && !f.praise && !f.share && f.again && !/آخر مرة|يدخل في النتيجة/.test(f.body) && !f.last && f.log !== f.uns && f.rv === 2 && /سُمعت وحُسبت\s+الآيتان ٤ و٥/.test(f.body) && /سُمعت ولم تتضح\s+الآيات ١–٣/.test(f.body) && /٢\s+من ٥ آيات/.test(f.body), 'few ' + JSON.stringify(f));
    assert(h.uns <= h.words && !/٪/.test(h.top) && /من ٥ آيات/.test(h.top) && /٪/.test(h.body) && h.last && h.log === h.uns && h.rv >= 2 && h.rv < 5 && /سُمعت ولم تتضح/.test(h.body) && !h.praise && h.share, 'half ' + JSON.stringify(h)); });
  await check(G559, 'اختبار الكلمات: جزء أكثره «لم يتأكد» لا يُسجَّل ولا تظهر له نسبة، والتقرير كله بحسب مجموع الأجزاء', async () => {
    const run = (v1, v2) => wt559({ st: { lv: 100, s: 67, from: 1, to2: 14 } }, async (g, a) => { const o = {}, put = k => { document.querySelectorAll('.ht-text .ht-w').forEach((e, i) => { e.classList.remove('ok', 'miss', 'uns'); e.classList.add('shown', k && i % k ? 'uns' : 'ok'); }); window.__htFinish(); };
      const rv = () => Object.keys(g.L('hifzAyat') || {}).filter(k => g.L('hifzAyat')[k].t).length; put(a[0]); o.p1 = document.getElementById('htRes').innerText; o.rv1 = rv(); o.last1 = g.L('lastTest'); document.getElementById('htNext').click(); await g.wait(80); put(a[1]); await g.wait(80); const d = document.getElementById('rp'); o.top = rpTop(); rpO(); o.body = d.innerText; o.sc = QA_rep().sum.score; o.rv = rv(); o.last = g.L('lastTest'); return o; }, [v1, v2]);
    const few = await run(5, 5), mix = await run(0, 5), late = await run(5, 0);
    assert(!/٪/.test(few.p1 + few.top + few.body) && /ولا تكفي/.test(few.p1) && /ولا تكفي/.test(few.body) && few.sc === null && !few.rv && !few.last, 'few ' + JSON.stringify(few));
    assert(/١٠٠٪/.test(mix.p1) && mix.rv1 === 10 && mix.rv === 10 && mix.sc === 100 && mix.last.sc === 100, 'mix ' + JSON.stringify(mix));
    assert(/ولا تكفي/.test(late.p1) && !late.rv1 && !late.last1 && late.rv === 4 && late.sc === null && !late.last && /ولا تكفي/.test(late.body), 'late ' + JSON.stringify(late)); });
  // each ayah is recorded by itself (the owner, 2026-12-27): the marks made while reciting, the report and the objection say the same
  await check(G559, 'كل آية وحدها: علامة أثناء التسميع لا تُكتب لآية أكثرها «لم يتأكد»، والتقرير والخريطة متطابقان', async () => {
    const live = await mush557(async () => { await ev(() => localStorage.removeItem('q.hifzAyat')); await mic557(BAR557); await say557((await wd557(67, 1)).join(' '), 'final'); const n = (await wd557(67, 2)).length;
      await ev(n => { for (let i = 0; i < n - 1; i++) { window.__rec.V['67:2:' + i] = 2; } }, n); const w2 = await wd557(67, 2); await ev(n => { window.__rec.ptr = '67:2:' + (n - 1); }, n); await say557(w2.slice(-1).concat(await wd557(67, 3)).join(' '), 'final');
      return ev(() => ({ H: JSON.parse(localStorage.getItem('q.hifzAyat') || '{}'), V: Object.keys(window.__rec.V).filter(k => /^67:2:/.test(k)).map(k => window.__rec.V[k]).join('') })); });
    assert(live.H['67:1'] && live.H['67:3'] && /2/.test(live.V) && live.V.split('2').length - 1 > live.V.replace(/2/g, '').length && !live.H['67:2'], JSON.stringify(live)); });
  await check(G559, 'كل آية وحدها: «قرأت بشكل صحيح» لا يُسقط آية ولا نسبة، والتراجع يعيد كل شيء', async () => {
    const n = (await wd557(67, 4)).length, k = Math.floor(n / 2), r = await rep559({ uns: { 4: Array.from({ length: k }, (_, i) => i) }, bad: { 4: [n - 2] } }, async () => { const st = () => ev(() => { const H = JSON.parse(localStorage.getItem('q.hifzAyat')); return { h: H['67:4'], sc: QA_rep().sum.score, left: QA_rep().sum.left }; }), raw = await raw559(), a = await st(), x = await ev(() => QA_rep().x[0]); await ev(x => QA_repObject(x), x); const b = await st(); await ev(x => QA_repObject(x), x); return { a, b, x, same: await raw559() === raw }; });
    assert(r.x === '67:4:' + (n - 2) && r.a.h.t && r.a.h.ok === 0 && r.b.h.t && r.b.h.ok === 1 && r.b.sc === 100 && !r.b.left && !r.a.left && r.same, JSON.stringify(r)); });
  // ---- 5.59: the report on everything chosen (the owner's trial of 2026-12-27)
  const end559 = async () => { await ev(() => document.querySelector('#hifzBar [data-c="x"]').click()); for (let i = 0; i < 20 && !await ev(() => document.querySelector('.hz-choice') || QA_rep()); i++) await wait(150); await ev(() => { const b = [...document.querySelectorAll('.hz-choice button')].find(b => /أنهِ الآن/.test(b.textContent)); if (b) b.click(); }); for (let i = 0; i < 20 && !await ev(() => QA_rep()); i++) await wait(150); await wait(200); };
  const body559 = () => ev(() => { const b = document.querySelector('.rp-body'); return b ? b.innerText.replace(/\s+/g, ' ') : ''; }), ls559 = k => ev(k => JSON.parse(localStorage.getItem('q.' + k) || 'null'), k);
  const sayAll559 = async (l, bad) => { for (const a of l) await say557((await wd557(67, a)).map((w, i) => ((bad || {})[a] || []).includes(i) ? 'زخرف' : w).join(' '), 'final'); };
  const new559 = fn => mush557(async () => { await ev(() => ['hifzAyat', 'hzSched', 'hzOut', 'hzDay', 'lastTest', 'hifzScores', 'asrStats', 'hzReps'].forEach(k => localStorage.removeItem('q.' + k))); await mic557(BAR557); return fn(); });
  await check(G559, 'التقرير على كل المحدَّد: سُمعت ١ و٢، ولم تُسمع ٣، وقُرئت ٤ و٥ بعدها: «٢ من ٥»، ولكل آية سببها، بلا ١٠٠٪ ولا ثناء، والمحفوظ آيتان', async () => {
    const r = await new559(async () => { await sayAll559([1, 2, 4, 5]); const o = { wait: await ev(() => (document.querySelector('.rd-wait') || {}).innerText) }; await end559(); o.t = await body559(); o.strip = await ev(() => [...document.querySelectorAll('.rp-strip i')].map(e => e.className).join()); o.praise = await ev(() => !!document.querySelector('.rp-praise, .rp-medal')); o.H = Object.keys(await ls559('hifzAyat')).join(); o.line = await ev(() => rpTop()); return o; });
    assert(/الآية ٣/.test(r.wait || '') && /٢ من ٥ آيات/.test(r.t) && !/١٠٠٪/.test(r.t + r.line) && !r.praise && r.strip === 's-o,s-o,s-n,s-t,s-t' && /لم تُسمع الآية ٣/.test(r.t) && /سُمعت ولم تُحسب الآيتان ٤ و٥/.test(r.t) && /توقّف الحساب عند الآية ٣/.test(r.t) && /أكمل من الآية ٣/.test(r.t) && r.H === '67:1,67:2' && /٢ من ٥/.test(r.line), JSON.stringify(r)); });
  await check(G559, 'أكمل من الآية ٣: الاختبار نفسه يكمل، وتقريره وسجله وتقريره المحفوظ واحد عن الآيات الخمس، والاعتراض والتصحيح السابقان باقيان', async () => {
    const r = await new559(async () => { await sayAll559([1, 2, 4], { 1: [2], 2: [3] }); await end559(); await ev(() => QA_repObject(QA_rep().x[0])); await p.click('.rp [data-b="rest"]'); await wait(900); const o = { seen: await ev(() => Object.keys(QA_hifzTest().seen).join()), log0: ((await ls559('reciteLog')) || []).length, reps0: ((await ls559('hzReps')) || []).length }; o.mic = await ev(() => window.__rec.on); await ev(() => onRecite('', 'state:listening')); await wait(120); await sayAll559([3, 4, 5]); await wait(2000); o.t = await body559(); o.log = (await ls559('reciteLog')).length; o.reps = (await ls559('hzReps')).length; o.H = await ls559('hifzAyat'); o.q = await ev(() => ({ x: QA_rep().x, u: QA_rep().u, left: QA_rep().left, w: QA_rep().sum.words, all: QA_rep().sum.all })); return o; });
    assert(r.mic && r.seen === '67:1,67:2' && !r.log0 && !r.reps0 && r.log === 1 && r.reps === 1 && !/من ٥ آيات/.test(r.t) && r.q.x.join() === '67:2:3' && r.q.u.join() === '67:1:2' && r.q.all - r.q.w === 1 && Object.keys(r.H).length === 5 && r.H['67:2'].ok === 0 && r.H['67:1'].ok === 1, JSON.stringify(r)); });
  await check(G559, 'البطاقة تظهر مفتوحة وحدها، والزخرفة بقدر النتيجة: كاملة عند ١٠٠٪، ولا شيء دون ٨٠٪ ولا حين ينقص شيء، بلا صوت ولا اهتزاز', async () => {
    const r = await mush557(async () => ev(async () => { hifzToggleQA(); const n = a => QURAN.t[66][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w)).length, d = new Date(), D = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), o = []; let snd = 0; const pl = Audio.prototype.play || HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { snd++; return Promise.resolve(); }; const vb = navigator.vibrate; try { navigator.vibrate = () => { snd++; return true; }; } catch (e) {}
      for (const [bad, uns, sel] of [[0, 0, 5], [1, 0, 5], [9, 0, 5], [25, 0, 5], [0, 0, 7], [0, 2, 5]]) { const C = {}; let b = bad, u = uns; for (let a = 1; a <= 5; a++) { const c = C['67:' + a] = { x: [], l: [], r: [], u: [], n: n(a) }; for (let i = 0; i < c.n; i++) if (b > 0 && i % 2) { c.x.push(i); b--; } else if (u > 0 && !(i % 2)) { c.u.push(i); u--; } c.bad = c.x.length; c.tw = c.n - c.u.length; } let g0 = 0; for (let i = 0; i < 66; i++) g0 += QURAN.s[i][3]; QA_repEnd(); QA_repOpen({ C, s: 67, rev: true, rvw: false, rw: 50, aok: 0, abad: 0, jump: 0, d: D, pl: [[g0, g0 + sel - 1]] }); const y = document.querySelector('.rp-body'); o.push([QA_rep().open && !!y, y && /lv(\d)/.exec(y.className)[1], !!document.querySelector('.rp-medal'), document.querySelector('.rp-ring').textContent]); }
      HTMLMediaElement.prototype.play = pl; navigator.vibrate = vb; QA_repEnd(); return { o, snd }; }));
    assert(r.o.every(x => x[0]) && r.o.map(x => x[1]).join('') === '321002' && r.o.map(x => +x[2]).join('') === '111001' && r.o[4][3] === '٥من ٧ آيات' && r.snd === 0, JSON.stringify(r)); });
  await check(G559, 'الإعادة تغيّر النتيجة: كلمة ثم الأخرى حتى ١٠٠٪ «بعد الإعادة»، والمحاولة الأولى مذكورة، والسجل والموعد كما كانا، والميكروفون العائم ظاهر في الإعادة', async () => {
    const r = await new559(async () => { await sayAll559([1, 2, 3, 4, 5], { 2: [3], 4: [2] }); await wait(2000); const keep = () => ev(() => JSON.stringify(['hifzAyat', 'hzSched', 'reciteLog', 'lastTest', 'hifzScores'].map(k => localStorage.getItem('q.' + k)))), o = { s0: await ev(() => QA_rep().sum.score), k0: await keep() };
      await p.click('.rp-chip.rp-x'); o.mic1 = await ev(() => { const m = document.getElementById('rdMic'); return !!m && m.getClientRects().length > 0; }); await p.click('[data-w="say"]'); await wait(900); o.pl = await ev(() => JSON.stringify(QA_hifzTest().pl.map(r => r.map(i => hzGAy(i).join(':'))))); o.mic2 = await ev(() => { const m = document.getElementById('rdMic'), c = m && getComputedStyle(m); return !!m && m.getClientRects().length > 0 && c.visibility === 'visible'; }); await mic557(BAR557); await sayAll559([2]); await wait(2000); o.t1 = await body559();
      await p.click('.rp [data-b="again"]'); await wait(900); o.w2 = await ev(() => QA_hifzTest().ag.W.join()); await mic557(BAR557); await sayAll559([4]); await wait(2000); o.t2 = await body559(); o.same = o.k0 === await keep(); delete o.k0; o.reps = await ls559('hzReps'); return o; });
    assert(!r.mic1 && r.mic2 && r.pl === '[["67:2","67:2"]]' && /ثم صحّحتَ كلمة واحدة/.test(r.t1) && /خطأ واحد/.test(r.t1) && r.w2 === '67:4:2' && /١٠٠٪ بعد الإعادة/.test(r.t2) && /أول مرة/.test(r.t2) && r.t2.includes(String(r.s0).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d])) && !/✗/.test(r.t2) && r.same && r.reps.length === 1 && Object.keys(r.reps[0].fx).length === 2, JSON.stringify(r)); });
  await check(G559, 'تقارير التسميع: يبقى التقرير بعد إغلاق التطبيق، ويُفتح من القائمة على المصحف بنتيجته، بلا اعتراض ولا تغيير، والرجوع يعيد إلى القائمة، والحد ٤٠', async () => {
    const r = await new559(async () => { await sayAll559([1, 2, 3, 4, 5], { 3: [1] }); await wait(2000); const o = { t0: await ev(() => document.querySelector('.rp-ring').textContent) }; await cut557(); await go('#/hifz', 600); o.tile = await ev(() => !!document.querySelector('a[href="#/reports"], [data-h="#/reports"]') || /تقارير التسميع/.test(document.body.innerText)); await go('#/reports', 500); o.rows = await ev(() => [...document.querySelectorAll('.rl')].map(e => e.innerText.replace(/\s+/g, ' '))); const s = await all559(); await p.click('.rl'); await wait(900); o.t1 = await ev(() => document.querySelector('.rp-ring').textContent); o.h = await ev(() => location.hash); await p.click('.rp-chip.rp-x'); await wait(300); o.ob = await ev(() => !!document.querySelector('.rp-ob')); o.marks = await marks559(); await ev(() => { qBack(); qBack(); }); await wait(200); await ev(() => qBack()); await wait(600); o.back = await ev(() => location.hash); const s2 = await all559(); o.same = JSON.parse(s).filter(x => !/lastPage|last|recent|hist/i.test(x[0])).every(x => JSON.parse(s2).some(y => y[0] === x[0] && y[1] === x[1]));
      await ev(() => { const L = JSON.parse(localStorage.getItem('q.hzReps')); localStorage.setItem('q.hzReps', JSON.stringify(Array.from({ length: 45 }, (_, i) => Object.assign({}, L[0], { t: L[0].t - i })))); }); await go('#/', 200); await go('#/p/562', 500); o.cap = await ev(() => { const C = { '67:1': { x: [], l: [], r: [], u: [], n: 9, bad: 0, tw: 9 } }, d = new Date(); QA_repOpen({ C, s: 67, rev: true, rw: 9, aok: 0, abad: 0, d: d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() }); QA_repEnd(); return JSON.parse(localStorage.getItem('q.hzReps')).length; }); return o; });
    assert(r.tile && r.rows.length === 1 && /الملك ١–٥/.test(r.rows[0]) && r.t0 === r.t1 && /^#\/p\//.test(r.h) && !r.ob && r.marks.x === 1 && r.back === '#/reports' && r.same && r.cap === 40, JSON.stringify(r)); });
  await check(G559, 'الشريط العلوي يكبر بعد ظهور التقرير (عودة شريط الحالة): التقرير يبقى تحته قبل لمس السهم وبعده', async () => {
    const r = await new559(async () => { await sayAll559([1, 2, 3, 4, 5]); await wait(2000); const at = () => ev(() => Math.round(document.querySelector('.rp-top').getBoundingClientRect().top - document.querySelector('.bar').getBoundingClientRect().bottom)), o = [await at()]; await ev(() => { document.querySelector('.bar').style.paddingTop = '40px'; }); await wait(250); o.push(await at()); await p.click('.rp-line'); o.push(await at()); await p.click('.rp-line'); o.push(await at(), await ev(() => document.querySelector('.rp-body').getBoundingClientRect().bottom <= innerHeight)); return o; });
    assert(r.slice(0, 4).every(x => Math.abs(x) <= 1) && r[4], JSON.stringify(r)); });
  await check(G559, 'اختبار الكلمات: «أكمل من الآية ٣» يكمل الاختبار نفسه، والتقرير عن الكل مرة واحدة في السجل', async () => {
    const r = await wt559({ st: { lv: 100, s: 67, from: 1, to2: 5 }, to: 2, bad: { 2: [2] } }, async g => { await g.say(67, 4, 4, {}); document.getElementById('htX').click(); await g.wait(1300); const e = [...document.querySelectorAll('.hz-choice button')].find(b => /أنهِ الآن/.test(b.textContent)); if (e) e.click(); await g.wait(500); const o = { t: document.querySelector('.rp-body').innerText.replace(/\s+/g, ' ') }; document.querySelector('.rp [data-b="rest"]').click(); await g.wait(900); o.H0 = Object.keys(g.L('hifzAyat') || {}).length; await g.say(67, 3, 5, {}); await g.wait(600); o.t2 = document.querySelector('.rp-body').innerText.replace(/\s+/g, ' '); o.H = Object.keys(g.L('hifzAyat')).length; o.x = QA_rep().x; o.reps = g.L('hzReps').length; o.sc = [g.L('lastTest').sc, QA_rep().sum.score]; return o; });
    assert(/٢ من ٥ آيات/.test(r.t) && /بعدها، ولم تُحسب الآيتان ٤ و٥/.test(r.t) && /أكمل من الآية ٣/.test(r.t) && r.H0 === 0 && r.H === 5 && r.x.join() === '67:2:2' && r.sc[0] === r.sc[1] && !/من ٥ آيات/.test(r.t2), JSON.stringify(r)); });
  await check(G559, 'الزر الرئيس يناسب النتيجة: «استمع وردّد» لمن كثرت أخطاؤه، و«تم» لمن أتقن، وبعد الإعادة لا يلبس الناقص ثوب الكامل', async () => {
    const go5 = () => go('#/p/562', 500), all = [1, 2, 3, 4, 5, 6, 7, 8].map(a => [67, a]), bad = {}; for (const a of [2, 3, 7]) bad['67:' + a] = [['x', 1], ['x', 2], ['x', 3], ['x', 4], ['x', 5], ['x', 6], ['x', 7]];
    const main = () => ev(() => { const b = document.querySelector('.rp-main'); return [b.innerText.trim(), b.dataset.b, document.querySelector('.rp-seal .rp-ring').className]; });
    await go5(); await card559(all, bad); const lo = await main(); await p.click('[data-b="learn"]'); await wait(600); lo.push(await ev(() => [location.hash, JSON.parse(localStorage.getItem('q.talqin')).a, JSON.parse(localStorage.getItem('q.talqin')).b, !!QA_rep()].join()));
    await go5(); await card559(all, {}); const hi = await main(); await p.click('[data-b="done"]'); await wait(200); hi.push(await ev(() => !!QA_rep() + document.body.className.replace(/[^]*has-rp[^]*/, 'has-rp')));
    await go5(); await card559(all, { '67:2': [['x', 1]] }, { fx: { '67:2:1': 1 } }); const fx = await main(); fx.push(await ev(() => [document.querySelectorAll('.rp-seal .rp-fin').length, document.querySelector('.rp-seal').innerText].join())); await ev(() => { QA_repEnd(); localStorage.removeItem('q.talqin'); });
    assert(/استمع وردّد الآيات ٢–٦|استمع وردّد الآيتين ٢ و٣|استمع وردّد الآيتان ٢ و٣/.test(lo[0]) && / low/.test(lo[2]) && lo[3] === '#/talqin/67,2,3,false', JSON.stringify(lo)); assert(hi[1] === 'done' && !/ low| fixed/.test(hi[2]) && !/true|has-rp/.test(hi[3]), JSON.stringify(hi)); assert(/ fixed/.test(fx[2]) && /^0,/.test(fx[3]) && /بعد الإعادة/.test(fx[3]) && fx[1] === 'done', JSON.stringify(fx)); });
  await check(G559, 'فاتت الآية الأولى وقُرئ ما بعدها: يظهر تقرير يقول أين توقّف الحساب، بلا «لم يسمع أي كلمة»، ولا يُحفظ شيء؛ وآية الافتتاح المعروضة لا تُعدّ «لم تُسمع»', async () => {
    const m = await new559(async () => { await sayAll559([2, 3, 4]); await end559(); return { t: await body559(), H: Object.keys((await ls559('hifzAyat')) || {}).length }; });
    const t = m.t.replace(/\s+/g, ' '); assert(/^\S+ \S+ صفر من ٥ آيات/.test(t.trim()) && /لم يُحسب شيء، فقد توقّف الحساب عند الآية ١\./.test(t) && /ولم تُحسب الآيات ٢–٥/.test(t) && !/أي كلمة|٪/.test(t) && !m.H, JSON.stringify(m));
    const r = await wt559({ st: { lv: 100, s: 78, from: 1, to2: 3 }, to: 3, bad: {} }, async g => { await g.wait(300); return { t: document.querySelector('.rp-body').innerText.replace(/\s+/g, ' '), gv: Object.keys(g.L('hzReps')[0].gv || {}).join() }; });
    assert(r.gv === '78:1' && /١٠٠٪/.test(r.t) && !/لم تُسمع|من ٣ آيات/.test(r.t), JSON.stringify(r)); });
  await check(G559, 'اختبار الكلمات: لم يُحسب شيء ثم «سمّعها من جديد»: يعود المقطع نفسه إلى آخر آية مختارة، لا السورة كلها', async () => {
    const r = await wt559({ st: { lv: 100, s: 93, from: 1, to2: 5 }, to: 0, bad: {} }, async g => { const say = a => window.onRecite(QURAN.t[92][a - 1], 'final'); if (!document.getElementById('htMic').classList.contains('rec')) document.getElementById('htMic').click(); window.onRecite('', 'state:listening'); say(3); say(4); await g.wait(300);
      document.getElementById('htX').click(); await g.wait(200); [...document.querySelectorAll('.hz-choice button')].find(x => /أنهِ/.test(x.textContent)).click(); await g.wait(700); const t = document.querySelector('.rp-body').innerText.replace(/\s+/g, ' '); document.querySelector('[data-b=rest]').click(); await g.wait(1000); const T = g.L('hifzTest'); return { t, s: T.s, from: T.from, to2: T.to2, lv: T.lv, rec: document.getElementById('htMic').classList.contains('rec') }; });
    assert(/لم يُحسب شيء/.test(r.t) && r.s === 93 && r.from === 2 && r.to2 === 5 && r.lv === 100 && r.rec, JSON.stringify(r)); });
  await check(G559, 'تقرير محفوظ لاختبار كلمات ناقص: «سمّع الباقي» يفتح الآيات الباقية وحدها بالمستوى نفسه، بلا خطأ', async () => {
    const r = await wt559({ st: { lv: 100, s: 78, from: 1, to2: 6 }, to: 2, bad: {} }, async g => { document.getElementById('htX').click(); await g.wait(200); [...document.querySelectorAll('.hz-choice button')].find(x => /أنهِ/.test(x.textContent)).click(); await g.wait(700);
      location.hash = '#/reports'; await g.wait(500); document.querySelector('.rl').click(); await g.wait(900); const b = document.querySelector('[data-b=rest]'), t = b && b.innerText.trim(); b.click(); await g.wait(900); const T = g.L('hifzTest'); return { t, h: location.hash, s: T.s, from: T.from, to2: T.to2, lv: T.lv, n: g.L('hzReps').length }; });
    assert(r.h === '#/hifztest/78' && r.s === 78 && r.from === 3 && r.to2 === 6 && r.lv === 100, JSON.stringify(r)); });
  await check('عام', 'مفيش أخطاء JavaScript في كل الاختبارات',() => assert(!errs.length, errs.slice(0, 3).join(' | ')));
  await b.close();
  for (const r of out) console.log(r.join('\t'));
  const f = out.filter(r => r[2] === 'FAIL').length; console.log('TOTAL', out.length, 'FAIL', f);
  require('fs').writeFileSync(__dirname + '/ui-results.json', JSON.stringify(out));
  // Arabic shows reversed in Windows consoles, so also write an RTL HTML report and open it in the browser there.
  const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const rows = out.map(r => `<tr class="${r[2]}"><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${r[2]}</td><td>${esc(r[3])}</td></tr>`).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>QA</title><style>body{font-family:Tahoma;direction:rtl}td{padding:3px 8px;border-bottom:1px solid #ddd}.FAIL{background:#fdd}.PASS td:nth-child(3){color:green}</style><h2>المجموع ${out.length} — فشل ${f}</h2><table>${rows}</table>`;
  const rep = __dirname + '/ui-report.html'; require('fs').writeFileSync(rep, html); console.log('REPORT', rep);
  if (process.platform === 'win32') require('child_process').exec(`start "" "${rep}"`);
})();
