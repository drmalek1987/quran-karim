// Play-build checks after the 2026-12-14 owner decision (store/licences-status.md): the Play build keeps the adhan
// recordings and Ibn Ashur's tanwir; Darwish's i'rab/balagha is gone from every build since 5.59 (publisher refused, 2026-12-27); the Haramain edition is back since 2026-12-16 (Dar Misr permission).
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
  report('flags.js: NO_HARMAIN=false, NO_BOOKS=[], NO_ADHAN_AUDIO=false', flags.h === false && JSON.stringify(flags.b) === '[]' && flags.a === false, JSON.stringify(flags));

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

  // Books: tanwir (tafsir chip) and the i'rab tab (al-Jadwal alone), each with real text on three ayat; no balagha tab, no Darwish.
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
    const who = await p.evaluate(() => window.BOOKS.books.filter(b => b.kind === 'irab').map(b => b.id).join());
    report('الإعراب من «الجدول» وحده على ' + s + ':' + a, ir.length > 40 && who === 'jadwal', who + ' ' + ir.length + ' ' + ir.slice(0, 50));
    report('لا تبويب للبلاغة على ' + s + ':' + a, bl === 'no tab balagha', bl.slice(0, 50));
  }

  report('لا ملفات لكتاب الدرويش في النسخة', !require('fs').existsSync(path.join(WEB, 'books/darwish')), '');

  // Haramain is back: its button sits in the edition picker next to the others (its pages download as harmain.zip, like the rest).
  const ed = await p.evaluate(() => ({ btn: [...document.querySelectorAll('button[data-v]')].map(x => x.dataset.v).filter(v => /^(kfgqpc|kfold|shamarly|harmain)$/.test(v)),
    any: document.querySelectorAll('[data-ed="harmain"]').length }));
  report('طبعة الحرمين ظاهرة في اختيار الطبعة', ed.btn.includes('kfgqpc') && ed.btn.includes('harmain'), JSON.stringify(ed));
  // someone whose saved edition is Haramain stays on it
  await p.evaluate(() => localStorage.setItem('q.edition', '"harmain"')); await p.goto(URL + '#/'); await p.reload(); await wait(900);
  const cur = await p.evaluate(() => [...document.querySelectorAll('button[data-v][data-ed="harmain"], #edPick .on, .seg .on')].map(x => x.dataset.v || x.textContent).join(','));
  report('اللي مختار الحرمين بيفتح عليها', /harmain|الحرمين/.test(cur), cur);

  // Credits in the About box: Ibn Ashur, Athan-MP3 present, Darwish gone (both languages' boxes).
  const ab = await p.evaluate(() => [...document.querySelectorAll('.about-box')].map(x => x.textContent).join(' '));
  report('حول التطبيق: ابن عاشور + Athan-MP3 بلا درويش (عربي و EN)', !/درويش/.test(ab) && /ابن عاشور/.test(ab) && /Athan-MP3/.test(ab) && !/Darwish/.test(ab) && /Ibn 'Ashur/.test(ab), '');

  // The hifz programme «مجلسك» (#/talqin/p) is held back from Play (owner decision 2026-12-14, window.NO_MAJLIS); the rest of hifz stays.
  await p.evaluate(() => { localStorage.setItem('q.edition', '"kfgqpc"'); localStorage.removeItem('q.hzProg'); });
  const mj = await p.evaluate(() => window.NO_MAJLIS);
  report('flags.js: NO_MAJLIS=true (برنامج مجلسك محجوب)', mj === true, String(mj));
  async function majlisChecks(label) {
    await p.goto(URL + '#/'); await p.reload(); await wait(900);
    const hc = await p.evaluate(() => document.querySelectorAll('#hzHC, #hzPgRes').length);
    report('الرئيسية بلا كرت المجلس (' + label + ')', hc === 0, String(hc));
    await p.goto(URL + '#/hifz'); await wait(700);
    const hub = await p.evaluate(() => ({ prog: document.querySelectorAll('[data-go="#/talqin/p"]').length, line: document.querySelectorAll('#hzProgLine').length,
      tiles: ['#/hifztest', '#/hifzmap', '#/hifzlog', '#/mutash', '#/talqin'].filter(h => document.querySelector('.tile[data-h="' + h + '"]')).length }));
    report('مركز الحفظ: بلا كرت البرنامج وأدواته باقية (' + label + ')', hub.prog === 0 && hub.line === 0 && hub.tiles === 5, JSON.stringify(hub));
    await p.goto(URL + '#/talqin/p'); await wait(700);
    const h = await p.evaluate(() => location.hash);
    report('#/talqin/p يرجع إلى #/hifz (' + label + ')', h === '#/hifz', h);
    await p.evaluate(() => { __calls.length = 0; syncAlarms(); });
    const hashes = await p.evaluate(() => { const c = __calls.filter(c => c[0] === 'alarms').pop(); return c ? JSON.parse(c[1]).filter(e => e.hash === '#/talqin/p').length : -1; });
    report('التنبيهات بلا #/talqin/p (' + label + ')', hashes === 0, String(hashes));
  }
  await majlisChecks('بلا برنامج');
  await p.evaluate(() => { const d = new Date(Date.now() + 7 * 864e5), z = n => ('0' + n).slice(-2);
    localStorage.setItem('q.hzProg', JSON.stringify({ st: 'on', rem: 'morning', days: [0, 1, 2, 3, 4, 5, 6], start: '2020-01-01', sum: 'ورد اليوم', sumM: 20, nn: 0,
      ptNd: d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()), ptJ: 30, day: { d: '2020-01-01' } })); });
  await majlisChecks('برنامج قائم');
  // The programme's badges («سبعة مجالس متتالية» …) would advertise it in #/stats › المكافآت: none of them in Play.
  await p.evaluate(() => { location.hash = '#/stats'; }); await p.waitForTimeout(800);
  const bd = await p.evaluate(() => { const g = document.querySelector('.rw-grid'); return g ? { n: g.children.length, txt: g.textContent } : null; });
  report('#/stats › المكافآت: مفيهاش أوسمة برنامج الحفظ (مجالس / أوراد محفوظة)', !!bd && bd.n > 0 && !/مجالس|مجلسًا|ورد محفوظ|ختم المقدار/.test(bd.txt), bd ? bd.n + ' badges' : 'no grid');

  await b.close();
  console.log('TOTAL\t' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
