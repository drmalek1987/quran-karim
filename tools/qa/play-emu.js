// Play build on the emulator (com.lawh.quran, a DEBUGGABLE=1 copy for WebView CDP): the adhan really sounds
// (preview + a scheduled alert), and tanwir / Darwish open from the .br books MainActivity serves.
// Usage: node tools/qa/play-emu.js   (emulator-5554; PKG=com.quran.karim for the GitHub build)
// LOUD=1: the «تشغيل الأذان في الوضع الصامت» path (event loud:1 -> AdhanService). On the emulator the ringer is set to SILENT for the
// alert and back to NORMAL after, and «إيقاف الأذان» is pressed through uiautomator. LOUD=0 SILENT=1 is the control (channel sound).
// A real phone only with DEV=<serial> and a separate test package (APP_ID=com.lawh.quran.test): no taps, the run stops
// if a call is active, and the test notification is cancelled right away so the adhan does not ring on.
const cp = require('child_process');
const { cdpPage } = require('./fs-motion/measure.js');
const PKG = process.env.PKG || 'com.lawh.quran', DEV = process.env.DEV || 'emulator-5554', EMU = /^emulator-/.test(DEV);
const LOUD = process.env.LOUD === '1', SILENT = LOUD || process.env.SILENT === '1';   // PKG=com.quran.karim for the GitHub build
const sh = c => cp.execSync('adb -s ' + DEV + ' ' + c, { encoding: 'utf8', maxBuffer: 64 << 20 });
// only the player lines: a phone's full dumpsys audio (with its history) is many MB
const players = () => sh('shell "dumpsys audio | grep AudioPlaybackConfiguration"');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
// phone safety: never act during a call
function safe(where) { const c = sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || []; if (c.some(x => !/=0$/.test(x))) throw new Error('STOP: call active at ' + where); }
function report(name, ok, info) { ok ? pass++ : fail++; console.log((ok ? 'PASS' : 'FAIL') + '\t' + name + '\t' + (info || '')); }
const uid = () => (sh('shell dumpsys package ' + PKG).match(/(?:appId|userId)=(\d+)/) || [])[1];
// players of our uid that are playing right now (AudioService player list)
function playing() {
  const out = players(), u = uid();
  return out.split('\n').filter(l => /AudioPlaybackConfiguration/.test(l) && new RegExp('u/pid:' + u + '/').test(l) && /state:started/.test(l)).map(l => l.trim().slice(0, 160));
}

(async () => {
  safe('start');
  if (+sh('shell getprop ro.build.version.sdk') >= 33) sh('shell pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS');   // Android 13+
  sh('shell appops set ' + PKG + ' SCHEDULE_EXACT_ALARM allow');
  sh('shell am force-stop ' + PKG);
  sh('shell am start -n ' + PKG + '/com.quran.karim.MainActivity'); await sleep(6000);
  const pid = sh('shell pidof ' + PKG).trim();
  sh('forward tcp:9223 localabstract:webview_devtools_remote_' + pid);
  const p = await cdpPage('http://127.0.0.1:9223'), ev = (f, a) => p.evaluate(f, a);
  report('Play APK: appId + flags', true, JSON.stringify(await ev(() => ({ id: AppBridge.appId(), h: window.NO_HARMAIN, b: window.NO_BOOKS, a: window.NO_ADHAN_AUDIO }))));

  // 1) preview: the real MediaPlayer on res/raw/adhan_<voice>
  for (const v of ['makkah', 'refaat']) {
    safe('preview ' + v);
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
    report('على الجهاز: الإعراب من «الجدول» وحده ' + s + ':' + a, ir.length > 40 && await ev(() => !document.querySelector('[data-t=balagha], [data-b=darwish]')), ir.length + '');
  }

  // 3) a scheduled adhan alert 45 s from now with the muezzin's voice (Alarms -> notification channel sound, USAGE_ALARM)
  // app in the background first, like a real alert: going to the background re-syncs the real alarms, so the test event comes after
  safe('alert'); sh('shell input keyevent KEYCODE_HOME'); await sleep(2500);
  if (SILENT && EMU) sh('shell cmd audio set-ringer-mode SILENT');   // the emulator only: the owner's phone settings are never changed
  const ringer = ((sh('shell "dumpsys audio | grep -m1 \'mode (internal)\'"').match(/= (\w+)/) || [])[1] || '?');
  const at = Date.now() + 45000;
  await ev(o => AppBridge.setAlarms(JSON.stringify([{ at: o.at, kind: 'adhan', v: 'refaat', loud: o.loud, title: 'صلاة اختبار', text: 'اختبار الأذان', hash: '#/prayer' }])), { at, loud: LOUD ? 1 : 0 });
  console.log('MODE\tloud=' + (LOUD ? 1 : 0) + ' ringer=' + ringer);
  await sleep(1000);
  const stored = sh('shell "run-as ' + PKG + ' cat shared_prefs/alarms.xml"');
  report('حدث الاختبار متخزن في Alarms', stored.includes(String(at)), stored.includes(String(at)) ? 'at=' + at : stored.slice(0, 200).replace(/\s+/g, ' '));
  // the notification sound is played by system_server (uid 1000) with USAGE_ALARM, from the channel's sound;
  // only a player that was not there before the event counts (an earlier alarm tone may still be ringing)
  const alarmPlayers = () => players().split('\n').filter(l => /AudioPlaybackConfiguration/.test(l) && /state:started/.test(l) && /USAGE_ALARM/.test(l)).map(l => l.trim().slice(0, 150));
  const piid = l => (l.match(/piid:(\d+)/) || [])[1], before = new Set(alarmPlayers().map(piid));
  let heard = [];
  for (let i = 0; i < 35 && !heard.length; i++) { await sleep(1500); if (Date.now() > at - 2000) heard = alarmPlayers().filter(l => !before.has(piid(l))); }
  const dn = sh('shell dumpsys notification --noredact'), esc = PKG.replace(/\./g, '\\.');
  const posted = new RegExp('pkg=' + esc + ' [^\\n]*\\n?[^\\n]*channel=adhan_refaat').test(dn) || new RegExp('key=0\\|' + esc + '\\|2\\|[^\\n]*channel=adhan_refaat').test(dn);
  const chSound = (dn.match(/mId='adhan_refaat'[^}]*?mSound=([^,]*)/) || [])[1] || '';
  if (!LOUD) {
    report('تنبيه الأذان وصل كإشعار في قناة adhan_refaat', posted, posted ? 'posted' : 'none');
    report('قناة الأذان بصوت ملف المؤذن (مش نغمة المنبّه)', new RegExp('^android\\.resource://' + esc + '/\\d+$').test(chSound), chSound);
    report('صوت التنبيه اشتغل فعلًا (USAGE_ALARM، player جديد)' + (SILENT ? ' [control: الهاتف صامت]' : ''), heard.length > 0, heard[0] || 'no new alarm player');
  } else {
    const u = uid(), mine = heard.filter(l => new RegExp('u/pid:' + u + '/').test(l));
    const loudPosted = new RegExp('key=0\\|' + esc + '\\|2\\|[^\\n]*channel=adhan_loud').test(dn) || /channel=adhan_loud/.test(dn);
    report('الهاتف صامت وقت التنبيه', ringer === 'SILENT', ringer);
    report('«تشغيل الأذان في الوضع الصامت»: الأذان اشتغل من التطبيق على USAGE_ALARM', mine.length > 0, mine[0] || heard[0] || 'no new alarm player');
    report('«تشغيل الأذان في الوضع الصامت»: إشعار واحد في قناة adhan_loud (من غير صوت قناة)', loudPosted && !/channel=adhan_refaat/.test(dn.split('NotificationRecord').filter(s => s.includes(PKG)).join('')), loudPosted ? 'posted' : 'none');
    if (EMU) {   // press «إيقاف الأذان» in the shade (emulator only)
      sh('shell cmd statusbar expand-notifications'); await sleep(1500);
      sh('shell uiautomator dump /sdcard/ui.xml'); const x = sh('shell cat /sdcard/ui.xml');
      const m = x.match(/text="(?:إيقاف الأذان|Stop adhan)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i) || x.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"[^>]*text="(?:إيقاف الأذان|Stop adhan)"/i);
      if (m) { sh('shell input tap ' + ((+m[1] + +m[3]) >> 1) + ' ' + ((+m[2] + +m[4]) >> 1)); await sleep(1500); }
      const still = players().split('\n').filter(l => new RegExp('u/pid:' + u + '/').test(l) && /state:started/.test(l));
      const gone = !new RegExp('channel=adhan_loud').test(sh('shell dumpsys notification --noredact').split('NotificationRecord').filter(s => s.includes(PKG)).join(''));
      report('زر «إيقاف الأذان» بيوقف الصوت ويشيل الإشعار', !!m && still.length === 0 && gone, (m ? 'tapped' : 'button not found') + ' players=' + still.length + ' gone=' + gone);
      sh('shell cmd statusbar collapse');
    }
  }
  if (SILENT && EMU) sh('shell cmd audio set-ringer-mode NORMAL');
  sh('shell am force-stop ' + PKG);   // removes the test notification, which stops its adhan sound
  console.log('CHANNEL_SOUND_ID\t' + (chSound.split('/').pop() || ''));
  console.log('TOTAL\t' + pass + ' PASS, ' + fail + ' FAIL');
  await p.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERROR ' + e.message); process.exit(2); });
