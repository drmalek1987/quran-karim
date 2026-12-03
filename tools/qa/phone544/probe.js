// node probe.js <file.js>: runs the file's body as an async function in the app page (after the same safety check), prints JSON
const cp = require('child_process'), fs = require('fs');
const { cdpPage } = require('D:/Quran App/quran-karim/tools/qa/fs-motion/measure.js');
const sh = c => cp.execSync('adb -s bee81250 ' + c, { encoding: 'utf8' });
(async () => {
  if ((sh('shell dumpsys telephony.registry').match(/mCallState=(\d)/g) || []).some(x => !/=0$/.test(x))) throw new Error('STOP call');
  if (!/com\.quran\.karim/.test((sh('shell dumpsys window').match(/mCurrentFocus=.*/) || [''])[0])) throw new Error('STOP focus');
  const pid = sh('shell pidof com.quran.karim').trim(); sh('forward tcp:9222 localabstract:webview_devtools_remote_' + pid);
  const p = await cdpPage('http://127.0.0.1:9222');
  const body = fs.readFileSync(process.argv[2], 'utf8');
  const r = await p.evaluate(new Function('return (async () => {' + body + '})()'));
  console.log(JSON.stringify(r, null, 1)); process.exit(0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
