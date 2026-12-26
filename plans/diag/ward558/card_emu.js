// The ward card in the real app on the emulator: real touches, the system Back key, the names a screen reader gets (uiautomator), screenshots.
// usage: PKG=<test package> node plans/diag/ward558/card_emu.js     (DEV default emulator-5560; the package's data is replaced by made-up data: NEVER the owner's app)
const cp = require('child_process'), fs = require('fs'), path = require('path'), { cdpPage } = require('../../../tools/qa/fs-motion/measure.js');
const DEV = process.env.DEV || 'emulator-5560', PKG = process.env.PKG; if (!PKG || !/^emulator-/.test(DEV) || !/trial/.test(PKG)) throw 'a trial package on an emulator only';
const sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8', maxBuffer: 64 << 20 }), wait = ms => new Promise(r => setTimeout(r, ms));
const out = path.join(require('os').tmpdir(), 'card558'); fs.mkdirSync(out, { recursive: true });
const src = fs.readFileSync(path.join(__dirname, '../review-ui/proto.js'), 'utf8'), seed = src.slice(src.indexOf('const seed = ') + 13, src.indexOf('\nconst measure')).replace(/;$/, '');
let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log((v ? 'ok   ' : 'BAD  ') + n + (v ? '' : ' ' + JSON.stringify(x))); };
(async () => {
  const start = async () => { sh('shell am force-stop ' + PKG); sh('shell am start -n ' + PKG + '/com.quran.karim.MainActivity'); await wait(6000); const pid = sh('shell pidof ' + PKG).trim(); sh('forward tcp:9445 localabstract:webview_devtools_remote_' + pid); return cdpPage('http://127.0.0.1:9445'); };
  let p = await start(); await p.evaluate(() => { ['onboarded', 'tourDone'].forEach(k => localStorage.setItem('q.' + k, 'true')); localStorage.setItem('q.uiAsk', '1'); localStorage.setItem('q.theme', '"light"'); }); await wait(1500); await p.close(); sh('logcat -c'); p = await start();   // once more: no welcome window
  const ev = (f, a) => p.evaluate(f, a);
  const shot = n => fs.writeFileSync(path.join(out, 'emu-' + n + '.png'), cp.execSync('adb -s ' + DEV + ' exec-out screencap -p', { maxBuffer: 64 << 20 }));
  const load = async st => { await ev('st => { Object.keys(localStorage).filter(k => /^q\\.hz|^q\\.hifz/.test(k)).forEach(k => localStorage.removeItem(k)); (' + seed + ')(st); location.hash = "#/hifz"; }', st); await wait(300); await ev(() => { location.hash = '#/hifzlog'; }); await wait(900); await ev(() => document.querySelectorAll('.dlg-back:not(#rvSheet),.tour,.tour-back').forEach(x => x.remove())); };
  const ui = () => { sh('shell uiautomator dump /sdcard/u.xml'); return [...sh('shell cat /sdcard/u.xml').matchAll(/<node [^>]*>/g)].map(m => { const g = k => (m[0].match(new RegExp(' ' + k + '="([^"]*)"')) || [])[1] || '', b = g('bounds').match(/\d+/g).map(Number); return { t: (g('text') + ' ' + g('content-desc')).trim(), c: g('class').split('.').pop(), click: g('clickable') === 'true', x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, h: b[3] - b[1], w: b[2] - b[0] }; }); };
  const tap = async re => { const n = ui().find(x => re.test(x.t) && x.h > 0 && (x.click || /Button/.test(x.c))); if (!n) { ok('touch ' + re, false, 'not on screen'); return; } sh('shell input tap ' + Math.round(n.x) + ' ' + Math.round(n.y)); await wait(700); };
  const st = () => ev(() => ({ sheet: !!document.getElementById('rvSheet'), dlg: document.querySelectorAll('.dlg-back').length, hash: location.hash, pass: localStorage.getItem('q.hzPass'), act: document.activeElement.id }));
  await load('stuck'); ui(); await wait(800); const l = ui(), dp = +sh('shell wm density').match(/(\d+)\s*$/)[1] / 160;
  console.log(l.filter(x => x.t && x.c !== 'WebView').slice(0, 40).map(x => x.c + (x.click ? '*' : '') + ': ' + x.t).join('\n'));
  ok('the start button is on the first screen', l.some(x => /ابدأ المراجعة/.test(x.t) && x.click)); const small = l.filter(x => x.click && x.t && /Button/.test(x.c) && x.h / dp < 43.5 && x.y > 150); ok('buttons 44 px or more', !small.length, small.map(x => [x.t, x.h / dp]));
  ok('every button has a name', !l.some(x => x.click && /Button/.test(x.c) && !x.t), l.filter(x => x.click && !x.t)); shot('page');
  for (const [re, n] of [[/إعدادات الورد/, 'settings'], [/اختبار حر/, 'free'], [/كيف يعمل/, 'rules']]) {
    if (n !== 'settings') { await ev(() => scrollTo(0, 9e5)); await wait(300); }
    await tap(re); let s = await st(); ok(n + ' opens by touch', s.sheet, s); shot(n);
    if (n === 'settings') { await tap(/90|٩٠/); s = await st(); ok('mark 90 kept, the sheet stays', s.pass === '90' && s.sheet, s); }
    sh('shell input keyevent 4'); await wait(700); s = await st(); ok(n + ': system Back closes the sheet only', !s.sheet && s.hash === '#/hifzlog', s); }
  sh('shell input keyevent 4'); await wait(700); let s = await st(); ok('next Back leaves the page, the app stays', s.hash !== '#/hifzlog' && /mResumed.*|topResumed.*/.test(sh('shell "dumpsys activity activities | grep -m1 topResumed"')) , s);
  await load('typical'); await tap(/ابدأ المراجعة/); await wait(1500); s = await st(); ok('start opens the test', s.hash !== '#/hifzlog', s); shot('test'); sh('shell input keyevent 4'); await wait(900);
  await load('done'); shot('done'); await ev(() => { localStorage.setItem('q.theme', '"dark"'); document.documentElement.dataset.theme = 'dark'; }); await load('part'); shot('dark');
  const cr = sh('logcat -d -s AndroidRuntime:E chromium:E').split('\n').filter(x => /FATAL|Uncaught/.test(x)); ok('no crash, no page error', !cr.length, cr.slice(0, 3)); console.log(bad ? 'BAD ' + bad : 'CLEAN'); await p.close(); })().catch(e => { console.log('ERR', e.message || e); process.exit(1); });
