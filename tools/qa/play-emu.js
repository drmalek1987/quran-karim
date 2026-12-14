// Play build on the emulator (com.lawh.quran, a DEBUGGABLE=1 copy for WebView CDP): the adhan really sounds
// (preview + a scheduled alert), and tanwir / Darwish open from the .br books MainActivity serves.
// Usage: node tools/qa/play-emu.js   (emulator-5554 only; never a real phone)
const cp = require('child_process');
const { cdpPage } = require('./fs-motion/measure.js');
const PKG = process.env.PKG || 'com.lawh.quran', DEV = 'emulator-5554';   // PKG=com.quran.karim for the GitHub build
const sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function report(name, ok, info) { ok ? pass++ : fail++; console.log((ok ? 'PASS' : 'FAIL') + '\t' + name + '\t' + (info || '')); }
const uid = () => (sh('shell dumpsys package ' + PKG).match(/(?:appId|userId)=(\d+)/) || [])[1];
// players of our uid that are playing right now (AudioService player list)
function playing() {
  const out = sh('shell dumpsys audio'), u = uid();
  return out.split('\n').filter(l => /AudioPlaybackConfiguration/.test(l) && new RegExp('u/pid:' + u + '/').test(l) && /state:started/.test(l)).map(l => l.trim().slice(0, 160));
}

(async () => {
  sh('shell pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');
  sh('shell appops set ' + PKG + ' SCHEDULE_EXACT_ALARM allow');
  sh('shell am force-stop ' + PKG);
  sh('shell am start -n ' + PKG + '/com.quran.karim.MainActivity'); await sleep(6000);
  const pid = sh('shell pidof ' + PKG).trim();
  sh('forward tcp:9223 localabstract:webview_devtools_remote_' + pid);
  const p = await cdpPage('http://127.0.0.1:9223'), ev = (f, a) => p.evaluate(f, a);
  report('Play APK: appId + flags', true, JSON.stringify(await ev(() => ({ id: AppBridge.appId(), h: window.NO_HARMAIN, b: window.NO_BOOKS, a: window.NO_ADHAN_AUDIO }))));

  // 1) preview: the real MediaPlayer on res/raw/adhan_<voice>
  for (const v of ['makkah', 'refaat']) {
    await ev(v => AppBridge.previewAdhan(v), v); await sleep(2500);
    const pl = playing(); report('معاينة المؤذن ' + v + ' بتشغّل صوت فعلًا', pl.length > 0, pl[0] || 'no player started');
    await ev(() => AppBridge.previewAdhan('')); await sleep(800);
  }
  report('إيقاف المعاينة بيوقف الصوت', playing().length === 0, '');

  // 2) books served from .br by MainActivity, on three ayat
  async function bookText(s, a, tab, chip) {
    await ev(h => { location.hash = h; }, '#/a/' + s + '/' + a); await sleep(1200);
    const ok = await ev(t => { const b = document.querySelector('.ay-tabs [data-t="' + t + '"]'); if (b) b.click(); return !!b; }, tab);
    if (!ok) return 'no tab ' + tab; await sleep(400);
    if (chip) await ev(c => { const b = document.querySelector('[data-b="' + c + '"]'); if (b) b.click(); }, chip);
    for (let i = 0; i < 30; i++) { await sleep(300); const t = await ev(() => (document.querySelector('.book-text') || {}).textContent || '');
      if (t && !/جارٍ التحميل/.test(t)) return t.trim(); }
    return 'still loading';
  }
  for (const [s, a] of [[2, 255], [18, 10], [112, 1]]) {
    const tw = await bookText(s, a, 'tafsir', 'tanwir'), ir = await bookText(s, a, 'irab');
    report('على الجهاز: التحرير والتنوير ' + s + ':' + a, tw.length > 80, tw.length + '');
    report('على الجهاز: إعراب درويش ' + s + ':' + a, ir.length > 40, ir.length + '');
  }

  // 3) a scheduled adhan alert 45 s from now with the muezzin's voice (Alarms -> notification channel sound, USAGE_ALARM)
  // app in the background first, like a real alert: going to the background re-syncs the real alarms, so the test event comes after
  sh('shell input keyevent KEYCODE_HOME'); await sleep(2500);
  const at = Date.now() + 45000;
  await ev(at => AppBridge.setAlarms(JSON.stringify([{ at, kind: 'adhan', v: 'refaat', title: 'صلاة اختبار', text: 'اختبار الأذان', hash: '#/prayer' }])), at);
  await sleep(1000);
  const stored = sh('shell "run-as ' + PKG + ' cat shared_prefs/alarms.xml"');
  report('حدث الاختبار متخزن في Alarms', stored.includes(String(at)), stored.includes(String(at)) ? 'at=' + at : stored.slice(0, 200).replace(/\s+/g, ' '));
  // the notification sound is played by system_server (uid 1000) with USAGE_ALARM, from the channel's sound;
  // only a player that was not there before the event counts (an earlier alarm tone may still be ringing)
  const alarmPlayers = () => sh('shell dumpsys audio').split('\n').filter(l => /AudioPlaybackConfiguration/.test(l) && /state:started/.test(l) && /USAGE_ALARM/.test(l)).map(l => l.trim().slice(0, 150));
  const piid = l => (l.match(/piid:(\d+)/) || [])[1], before = new Set(alarmPlayers().map(piid));
  let heard = [];
  for (let i = 0; i < 35 && !heard.length; i++) { await sleep(1500); if (Date.now() > at - 2000) heard = alarmPlayers().filter(l => !before.has(piid(l))); }
  const dn = sh('shell dumpsys notification --noredact'), esc = PKG.replace(/\./g, '\\.');
  const posted = new RegExp('pkg=' + esc + ' [^\\n]*\\n?[^\\n]*channel=adhan_refaat').test(dn) || new RegExp('key=0\\|' + esc + '\\|2\\|[^\\n]*channel=adhan_refaat').test(dn);
  const chSound = (dn.match(/mId='adhan_refaat'[^}]*?mSound=([^,]*)/) || [])[1] || '';
  report('تنبيه الأذان وصل كإشعار في قناة adhan_refaat', posted, posted ? 'posted' : 'none');
  report('قناة الأذان بصوت ملف المؤذن (مش نغمة المنبّه)', new RegExp('^android\\.resource://' + esc + '/\\d+$').test(chSound), chSound);
  report('صوت التنبيه اشتغل فعلًا (USAGE_ALARM، player جديد)', heard.length > 0, heard[0] || 'no new alarm player');
  console.log('CHANNEL_SOUND_ID\t' + (chSound.split('/').pop() || ''));
  console.log('TOTAL\t' + pass + ' PASS, ' + fail + ' FAIL');
  await p.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERROR ' + e.message); process.exit(2); });
