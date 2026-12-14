// Play-build checks after the 2026-12-14 owner decision (store/licences-status.md): the Play build keeps the adhan
// recordings, Ibn Ashur's tanwir and Darwish's i'rab/balagha; only the Haramain edition is left out.
// Usage: QK_WEB=<build>/assets/web node tools/qa/play-restore.js   (QK_WEB = the web folder a PLAY=1 build staged)
const path = require('path');
const { chromium } = (() => { try { return require('playwright'); } catch (e) {
  const root = require('child_process').execSync('npm root -g', { encoding: 'utf8', shell: true }).trim();
  for (const sub of ['playwright', '@playwright/test/node_modules/playwright']) try { return require(path.join(root, sub)); } catch (e2) {}
  throw e; } })();
const WEB = path.resolve(process.env.QK_WEB || path.join(__dirname, '../../web'));
const URL = require('url').pathToFileURL(WEB + '/index.html').href;
const AYAT = [[2, 255], [18, 10], [112, 1]];   // three ayat from different books/files
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function report(name, ok, info) { ok ? pass++ : fail++; console.log((ok ? 'PASS' : 'FAIL') + '\t' + name + '\t' + (info || '')); }

(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  // A fake Android bridge that records what the page asks the phone to do (preview sound, scheduled alarms).
  await p.addInitScript(() => { window.__calls = []; window.AppBridge = {
    previewAdhan: v => __calls.push(['preview', v]), setAlarms: j => __calls.push(['alarms', j]),
    askNotifications: () => {}, appId: () => 'com.lawh.quran' }; });
  await p.goto(URL);
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('q.edition', '"kfgqpc"');
    localStorage.setItem('q.qiblaLoc', JSON.stringify([30.0444, 31.2357, 'القاهرة']));
    localStorage.setItem('q.prayer', JSON.stringify({ method: 'egypt', hanafi: false, adhan: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, voice: { fajr: 'refaat' }, pre: {} })); });
  await p.reload(); await wait(800);

  const flags = await p.evaluate(() => ({ h: window.NO_HARMAIN, b: window.NO_BOOKS, a: window.NO_ADHAN_AUDIO }));
  report('flags.js: NO_HARMAIN=true, NO_BOOKS=[], NO_ADHAN_AUDIO=false', flags.h === true && JSON.stringify(flags.b) === '[]' && flags.a === false, JSON.stringify(flags));

  // Muezzins: all nine voices + alarm + silent in the picker, preview sends the voice id, alarms carry the chosen voice.
  await p.goto(URL + '#/prayer'); await wait(900);
  const opts = await p.evaluate(() => [...document.querySelector('.pv-v').options].map(o => o.value));
  report('مواقيت الصلاة: ٩ مؤذنين + المنبّه + صامت في القائمة', opts.length === 11 && opts.includes('makkah') && opts.includes('refaat'), opts.join(','));
  await p.evaluate(() => { const r = document.querySelector('[data-open]'); r && r.click(); });
  await wait(200);
  await p.evaluate(() => document.querySelector('.pv-play').click()); await wait(200);
  const prev = await p.evaluate(() => __calls.filter(c => c[0] === 'preview').map(c => c[1]));
  report('المؤذن: زر المعاينة يطلب صوت المؤذن من الهاتف', prev.length > 0 && prev[0] && prev[0] !== 'alarm', JSON.stringify(prev));
  await p.evaluate(() => syncAlarms());
  const al = await p.evaluate(() => { const c = __calls.filter(c => c[0] === 'alarms').pop(); return c ? JSON.parse(c[1]).filter(e => e.kind === 'adhan').map(e => e.v) : []; });
  report('التنبيه: مواعيد الأذان بصوت المؤذن (الفجر = رفعت)', al.length > 0 && al.includes('refaat') && !al.includes('alarm'), al.slice(0, 5).join(','));

  // Books: tanwir (tafsir chip) + Darwish i'rab and balagha tabs, each with real text on three ayat.
  async function bookText(s, a, tab, chip) {
    await p.goto(URL + '#/a/' + s + '/' + a); await wait(500);
    const has = await p.evaluate(t => !!document.querySelector('.ay-tabs [data-t="' + t + '"]'), tab);
    if (!has) return 'no tab ' + tab;
    await p.click('.ay-tabs [data-t="' + tab + '"]'); await wait(300);
    if (chip) { if (!(await p.$('[data-b="' + chip + '"]'))) return 'no chip ' + chip; await p.click('[data-b="' + chip + '"]'); }
    for (let i = 0; i < 30; i++) { await wait(200); const t = await p.evaluate(() => (document.querySelector('.book-text') || {}).textContent || '');
      if (t && !/جارٍ التحميل/.test(t)) return t.trim(); }
    return 'still loading';
  }
  for (const [s, a] of AYAT) {
    const tw = await bookText(s, a, 'tafsir', 'tanwir'), ir = await bookText(s, a, 'irab'), bl = await bookText(s, a, 'balagha');
    report('التحرير والتنوير يفتح على ' + s + ':' + a, tw.length > 80, tw.length + ' ' + tw.slice(0, 50));
    report('إعراب درويش يفتح على ' + s + ':' + a, ir.length > 40, ir.length + ' ' + ir.slice(0, 50));
    report('بلاغة درويش تفتح على ' + s + ':' + a, bl.length > 0 && !/no tab|still loading/.test(bl), bl.length + ' ' + bl.slice(0, 50));
  }

  // Haramain stays out: not in the edition list and no edition files.
  // the edition picker keeps its other buttons; Haramain's button, credits and files are gone
  const ed = await p.evaluate(() => ({ btn: [...document.querySelectorAll('button[data-v]')].map(x => x.dataset.v).filter(v => /^(kfgqpc|kfold|shamarly|harmain)$/.test(v)),
    any: document.querySelectorAll('[data-ed="harmain"]').length }));
  report('طبعة الحرمين مش ظاهرة (زرار الطبعة والـ credit والملفات)', ed.btn.includes('kfgqpc') && !ed.btn.includes('harmain') && ed.any === 0 && !require_exists(), JSON.stringify(ed));
  // someone whose saved edition was Haramain does not land on it
  await p.evaluate(() => localStorage.setItem('q.edition', '"harmain"')); await p.goto(URL + '#/'); await p.reload(); await wait(900);
  const cur = await p.evaluate(() => [...document.querySelectorAll('button[data-v][data-ed="harmain"], #edPick .on, .seg .on')].map(x => x.dataset.v || x.textContent).join(','));
  report('اللي كان مختار الحرمين ما بيفتحش عليها', !/harmain|الحرمين/.test(cur), cur);
  function require_exists() { return require('fs').existsSync(path.join(WEB, 'editions', 'harmain-w')); }

  // Credits in the About box: Darwish, Ibn Ashur, Athan-MP3 present (both languages' boxes).
  const ab = await p.evaluate(() => [...document.querySelectorAll('.about-box')].map(x => x.textContent).join(' '));
  report('حول التطبيق: درويش + ابن عاشور + Athan-MP3 (عربي و EN)', /درويش/.test(ab) && /ابن عاشور/.test(ab) && /Athan-MP3/.test(ab) && /Darwish/.test(ab) && /Ibn 'Ashur/.test(ab), '');

  await b.close();
  console.log('TOTAL\t' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
