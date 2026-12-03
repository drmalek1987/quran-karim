// Screenshots + overflow check for the hifz prototype pages (plans/hifz-proto/*.html).
// Usage: node plans/hifz-proto/shoot.js p21-structure [p22-programme ...]
// For each page: 360 light/dark x AR/EN, 768 light AR and dark EN -> plans/hifz-proto/shots/<page>-<w>-<theme>-<lang>.png
// Then, at 360 in AR and EN, every state of every screen is shown in turn and any app button, tab label or
// heading whose text is cut (scrollWidth > clientWidth) is printed. Exit code 1 if anything overflows.
const path = require('path');
function loadPW() {  // same lookup as tools/qa/ui.js
  try { return require('playwright'); } catch (e) {}
  const cp = require('child_process');
  let root = ''; try { root = cp.execSync('npm root -g', { encoding: 'utf8', shell: true }).trim(); } catch (e) {}
  for (const c of [root, process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules')].filter(Boolean))
    for (const sub of ['playwright', 'playwright-core', '@playwright/test/node_modules/playwright', '@playwright/test/node_modules/playwright-core'])
      try { return require(path.join(c, sub)); } catch (e) {}
  throw new Error('playwright not found');
}
const { chromium } = loadPW();
const DIR = __dirname, SHOTS = path.join(DIR, 'shots');
const COMBOS = [[360, 'light', 'ar'], [360, 'dark', 'ar'], [360, 'light', 'en'], [360, 'dark', 'en'], [768, 'light', 'ar'], [768, 'dark', 'en']];

async function open(browser, page, w, theme, lang) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  const p = await ctx.newPage();
  await p.addInitScript(([w, theme, lang]) => {
    localStorage.setItem('hzproto:prefs', JSON.stringify({ theme, lang, w }));
  }, [w, theme, lang]);
  await p.goto('file:///' + path.join(DIR, page + '.html').replace(/\\/g, '/'));
  await p.evaluate(() => document.fonts.ready);
  return { ctx, p };
}

// Every app element whose text must not be cut: buttons, tab labels, headings inside the phones.
const OVERFLOW = () => {
  const bad = [];
  document.querySelectorAll('.phone button, .phone .tabbar *, .phone h1, .phone h2, .phone h3').forEach(el => {
    if (el.offsetParent && el.scrollWidth > el.clientWidth + 1) bad.push((el.closest('.screen')?.dataset.cm || '?') + ' | ' + el.textContent.trim().slice(0, 40));
  });
  return bad;
};

(async () => {
  const pages = process.argv.slice(2);
  if (!pages.length) { console.log('usage: node shoot.js <page> ...'); process.exit(2); }
  const browser = await chromium.launch();
  let fails = 0;
  for (const page of pages) {
    for (const [w, theme, lang] of COMBOS) {
      const { ctx, p } = await open(browser, page, w, theme, lang);
      await p.screenshot({ path: path.join(SHOTS, `${page}-${w}-${theme}-${lang}.png`), fullPage: true });
      if (w === 360 && theme === 'light') {
        // click through every state button of every screen; check overflow in each
        const btns = await p.$$('.screen .stbar button');
        const seen = new Set(await p.evaluate(OVERFLOW));
        for (const b of btns) { await b.click().catch(() => {}); (await p.evaluate(OVERFLOW)).forEach(x => seen.add(x)); }
        seen.forEach(x => { fails++; console.log(`OVERFLOW ${page} ${lang}: ${x}`); });
      }
      await ctx.close();
    }
    console.log(`${page}: shots done`);
  }
  await browser.close();
  console.log(fails ? `${fails} overflow(s)` : 'overflow check: 0');
  process.exit(fails ? 1 : 0);
})();
