// 5.57 item 0: is the last localStorage write on disk when the process dies? Emulator only (never the owner's phone).
// Writes q.probe557 through CDP, waits <ms>, kills the app, opens it again and reads the key back.
// Usage: node kill_probe.js emulator-5554 com.quran.karim [how:ms ...]   e.g. crash:15000 homeThenKill:10000 (waits given = one run each)
const { execFileSync } = require('child_process'), [dev, pkg] = process.argv.slice(2);
if (!/^emulator-/.test(dev || '')) throw new Error('emulator only');
const adb = (...a) => execFileSync('adb', ['-s', dev, ...a], { encoding: 'utf8' }), sleep = ms => new Promise(r => setTimeout(r, ms));
const pid = () => { try { return adb('shell', 'pidof', pkg).trim(); } catch (e) { return ''; } };
async function connect() {   // retries until the page itself is there (right after the start its localStorage is refused)
  for (let i = 0; i < 20; i++) { const w = await dial(); try { if (await ev(w, "localStorage.length>=0&&document.readyState==='complete'")) return w; } catch (e) {} w.close(); await sleep(400); }
  throw new Error('page not ready');
}
async function dial() {
  for (let i = 0; i < 40; i++) {
    const id = pid();
    if (id) { try { adb('forward', 'tcp:9557', 'localabstract:webview_devtools_remote_' + id); const t = (await (await fetch('http://127.0.0.1:9557/json')).json()).find(x => x.type === 'page' && /index\.html/.test(x.url)); if (t) return new Promise((ok, no) => { const w = new WebSocket(t.webSocketDebuggerUrl); w.onopen = () => ok(w); w.onerror = no; }); } catch (e) {} }
    await sleep(500);
  }
  throw new Error('no page');
}
let n = 0;
const ev = (w, x) => new Promise((ok, no) => { const id = ++n; w.addEventListener('message', function f(m) { const d = JSON.parse(m.data); if (d.id !== id) return; w.removeEventListener('message', f); d.result.exceptionDetails ? no(new Error(JSON.stringify(d.result.exceptionDetails))) : ok(d.result.result.value); }); w.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: x, returnByValue: true } })); });
const launch = () => adb('shell', 'am', 'start', '-n', pkg + '/com.quran.karim.MainActivity');
const KILL = {
  crash: () => adb('shell', 'run-as', pkg, 'kill', '-9', pid()),   // sudden death while on screen
  homeThenKill: t => { adb('shell', 'input', 'keyevent', 'HOME'); execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},'+t+')']); adb('shell', 'run-as', pkg, 'kill', '-9', pid()); },   // leaves the screen (a call), then the system kills it
};
(async () => {
  launch(); let w = await connect(); await sleep(1500);
  const ms = [100, 1500, 6000], ask = process.argv.slice(4).map(x => x.split(':'));
  const plan = ask.length ? ask.map(x => [x[0], +x[1]]) : Object.keys(KILL).flatMap(h => ms.filter(t => h === 'crash' || t <= 1500).map(t => [h, t]));
  for (const [how, t] of plan) {
    const got = [];
    for (let r = 0; r < (ask.length ? 1 : 2); r++) {
      const v = how + t + '_' + Date.now();
      // a word every 400 ms for 2 s before the last one, as in a real recitation
      await ev(w, `(function(){var i=0;var h=setInterval(function(){localStorage.setItem('q.probe557','w'+(i++))},400);setTimeout(function(){clearInterval(h);localStorage.setItem('q.probe557',${JSON.stringify(v)})},2000)})()`);
      if (how === 'crash') { await sleep(2000 + t); KILL.crash(); } else { await sleep(2100); KILL.homeThenKill(t); } w.close(); await sleep(600); launch(); w = await connect();
      const x = await ev(w, "localStorage.getItem('q.probe557')"); got.push(x === v ? 'kept' : 'LOST(' + x + ')');
    }
    console.log(how, t + 'ms', got.join(' '));
  }
  await ev(w, "localStorage.removeItem('q.probe557')"); w.close();
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
