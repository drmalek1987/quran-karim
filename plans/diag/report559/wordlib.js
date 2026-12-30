// Shared by the word-test scripts of 5.59: opens the app of WEB (default web/) with a fake mic and helpers in the page
const path = require('path'), cp = require('child_process'), root = cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(), pw = require(path.join(root, '@playwright/test/node_modules/playwright'));
const WEB = path.resolve(process.env.QK_WEB || path.join(__dirname, '../../../web')), URL0 = require('url').pathToFileURL(path.join(WEB, 'index.html')).href;
const open = async (b, o = {}) => { const p = await (await b.newContext({ viewport: o.vp || { width: 360, height: 740 }, deviceScaleFactor: o.dpr || 1 })).newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.addInitScript(o => { window.QA_NOFS = true; window.ReciteBridge = { start() {}, stop() {}, setHints() {} }; let sd = o.seed || 1; if (o.seed) Math.random = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    const s = Object.assign({ tour: 1, micTips: 1, mode: 'pages', skipTip: true }, o.ls); for (const k in s) if (localStorage.getItem('q.' + k) === null) localStorage.setItem('q.' + k, JSON.stringify(s[k])); }, o);
  await p.goto(URL0); await p.waitForTimeout(900);
  await p.evaluate(() => { document.querySelectorAll('.dlg-back,.tour,.tour-back').forEach(x => x.remove());
    window.L = k => JSON.parse(localStorage.getItem('q.' + k) || 'null'); window.wait = ms => new Promise(f => setTimeout(f, ms));
    window.words = (s, a) => QURAN.t[s - 1][a - 1].split(' ').filter(w => /[ء-يٱ]/.test(w));
    window.say = (t, k) => onRecite(t, k || 'final'); window.mic = () => { document.getElementById('htMic').click(); say('', 'state:listening'); };
    window.look = () => [...document.querySelectorAll('.ht-text .ht-w, .ht-text .ht-v')].map(e => { const c = e.classList; return c.contains('ht-v') ? 'v' : !c.contains('shown') ? '.' : e.dataset.tap ? 't' : c.contains('miss') ? '0' : c.contains('uns') ? '2' : '1'; }).join('');
    // a fresh word test: st = q.hifzTest, from = opened from «المراجعة»
    window.start = async (st, from) => { location.hash = '#/'; await wait(80); localStorage.removeItem('q.hzResume'); localStorage.setItem('q.hifzTest', JSON.stringify(st)); hzFromSet(!!from); location.hash = '#/hifztest/' + st.s; await wait(250); }; });
  return p; };
module.exports = { pw, open, WEB };
