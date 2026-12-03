# _ref.md: visual reference for the static hifz prototype pages

Paths are relative to `D:/Quran App/quran-karim/`. Line numbers are from the current tree.

## 1. Theme variables and base

### 1.1 `:root` (web/style.css:17-30)
```css
:root {
  --bg: #f2f3f6;
  --card: #ffffff;
  --text: #15201c;
  --muted: #6c7671;
  --line: #e8e4da;
  --accent: #1e3a5f;
  --quote: #0f6b4f;   /* Quran quotes inside books: green, 6.5:1 on --card */
  --accent-ink: #ffffff;
  --soft: #e7edf5;
  --gold: #c09a2e;
  --gold-soft: #f7f0da;
  --hl: #f3ecc8;
  --grad: linear-gradient(135deg, #122540 0%, #1e3a5f 55%, #2b5283 100%);
  --shadow: 0 1px 2px rgba(15, 45, 35, .05), 0 6px 20px rgba(15, 45, 35, .07);
  --shadow-lg: 0 10px 40px rgba(10, 40, 30, .22);
  --quran-size: 28px;
  --pattern: url("data:image/svg+xml,...8-point star lattice, see style.css:29...");
}
```

### 1.2 Dark theme (style.css:37-43, `:root[data-theme="dark"]`)
Also repeated for `prefers-color-scheme: dark` when there is no `data-theme="light"` (style.css:45-53, same values).
```css
:root[data-theme="dark"] {
  --quote: #7fd1a4;
  --bg: #0b0f17; --card: #141a26; --text: #e8ebf1; --muted: #97a0ae; --line: #222b3a;
  --accent: #6b9bd8; --soft: #16233a; --gold: #d6b15e; --gold-soft: #2c2716; --hl: #3a3420;
  --grad: linear-gradient(135deg, #0f1e35 0%, #1e3a5f 60%, #2b5283 100%);
  --shadow: 0 1px 2px rgba(0, 0, 0, .35), 0 8px 24px rgba(0, 0, 0, .3);
}
```
Variables NOT overridden in dark: `--text`/others are overridden above; `--accent-ink`, `--quran-size`, `--pattern`, `--shadow-lg` keep their `:root` values.

### 1.3 `--hz-*` (hifz) variables
- Light and dark defined at style.css:1448-1450: `--hz-cap`, `--hz-turban`, `--hz-turban-sh`, `--hz-face`, `--hz-warn`, `--hz-warn-soft`.
- Light: `--hz-warn: #9e3b33; --hz-warn-soft: #f6e2df;` (style.css:1448).
- Dark (style.css:1449): `--hz-warn: #e58a80; --hz-warn-soft: #331e1c;`.
- Sheikh drawing (app.js:6795) uses `var(--line)`, `var(--gold)`, `var(--soft)`, `var(--card)`, `var(--muted)`, so it follows the theme.

### 1.4 Base font and body
- Body (style.css:56-60): `background: var(--bg); color: var(--text); font-family: "Cairo", system-ui, "Noto Sans Arabic", sans-serif;`. No `font-size` in that rule, so the browser default applies.
- Cairo is loaded as `@font-face` at style.css:3-16 (weights 400/600/700, Arabic and Latin subsets). Quran text uses "Amiri Quran" (style.css:2-6).
- `html.en body` switches to Cairo + system-ui (style.css:660).
- Layout: `main { max-width: 760px; margin: 0 auto; padding: 14px 16px 48px; }` (style.css:86). `.hz { min-width: 0; padding-bottom: 24px; }` (style.css:1452). `.ht { padding-bottom: 90px }` (style.css:1169).

## 2. Tab bar

### 2.1 TABS and render (web/app.js)
- Array at app.js:5400:
```js
var TABS = [["#/", "book", "المصحف"], ["#/prayer", "clock", "الصلاة"], ["#/azkar", "sun", "الأذكار"], ["#/more", "grid", "المزيد"]];
```
- `tabbar()` at app.js:5401-5416. Creates `<nav id="tabbar">` once and appends it to body:
```js
bar.innerHTML = TABS.map(function (t) { return '<button data-h="' + t[0] + '" aria-label="' + t[2] + '">' + ic(t[1]) + "</button>"; }).join("");
```
- Visible when the hash matches `#/` or a list of prefixes (app.js:5410). `#/more` is active for `duas|tasbih|khatma|hifz|family|topics|tajweed|qiraat|stats` (app.js:5413-5414). Hifz routes like `#/talqin` and `#/hifzlog` show the bar, but `#/more` is only highlighted for prefixes in that regex, so **check the regex at app.js:5411-5414 before adding a fifth tab**. The `show` regex at app.js:5410 also lists `talqin|hifztest|hifzmap|hifzlog`.
- Markup: `<nav id="tabbar" hidden?><button data-h="#/" aria-label="المصحف" class="on"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">…</svg></button>…</nav>`. Icons only, no text labels. `body.has-tabs` is toggled.

### 2.2 CSS (web/style.css)
```css
#tabbar { position: fixed; inset-inline: 0; bottom: 0; z-index: 9; display: grid; grid-template-columns: repeat(4, 1fr); background: var(--card); border-top: 1px solid var(--line); ... }   /* :877 (height not set explicitly, comes from buttons + padding) */
#tabbar[hidden] { display: none; }                                                   /* :879 */
#tabbar button { position: relative; border: 0; background: none; color: var(--muted); display: grid; place-items: center; min-width: 48px; min-height: 48px; padding: 0; border-radius: 14px; cursor: pointer; ... }   /* :881 */
#tabbar button .ic { width: 24px; height: 24px; }                                    /* :882 */
#tabbar button.on { color: var(--accent); background: rgba(30,58,95,.09); }          /* :883 */
#tabbar button.on::after { content: ""; position: absolute; top: 0; left: 50%; width: 22px; height: 3px; margin-left: -11px; border-radius: 0 0 3px 3px; background: currentColor; }   /* :884 */
#tabbar button:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }   /* :885 */
```
- Line 877 is cut off in the grep; read `style.css:877` for the full `#tabbar` declaration (it includes the padding and background).
- Label font size: none, since the bar is icon-only. The `aria-label` carries the name.
- Icon size 24px, active state uses accent colour plus a 22px top indicator. Transition on hide/show at style.css:1013.
- Body gets `has-tabs`, which pads `main` (check `has-tabs` in style.css before relying on it).

### 2.3 `ic(name)` and the sprite
- `function ic(n)` at app.js:99: `'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + "</svg>"`.
- `var IC = {…}` at app.js:56-98. Names: sun, moon, compass, copy, book, text, x, right, left, play, wave, aplay, apause, astop, anext, aprev, mark, medal, target, edit, list, plus, users, share, home, grid, hands, gear, mic, chart, calendar, clock, bell, beads, trash, eye, eyeoff, rep, check, dl, pin.
- `var HZ_IC` at app.js:6809 (hifz station glyphs, separate from `IC`): `lock`, `ok`, `dot`. It uses `viewBox="0 0 16 16"`, `stroke-width="1.8"`.
- No brain, talqin, or hifz icon exists. Reuse `eyeoff` for the hifz test, `grid` for the map, `check` for the review log, `wave` for talqin, `mic` for recitation.

### 2.4 Verbatim SVG markup (`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">` + inner)
Current 4 tabs:
- book (app.js:62): `<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>`
- clock (app.js:~80): `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`
- sun (app.js:57): `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`
- grid (app.js:~76): `<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>`

Candidates for «الحفظ» (hifz):
- eyeoff (app.js:~91): `<path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>` (the current hifz test icon)
- mic (app.js:~84): `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>`
- wave (app.js:~62): `<path d="M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0"/><path d="M2 18c2-4 4-4 6 0s4 4 6 0 4-4 6 0" opacity=".5"/><path d="M2 6c2-4 4-4 6 0s4 4 6 0 4-4 6 0" opacity=".5"/>`
- check (app.js:~92): `<path d="m5 12 5 5 9-10"/>`
- list (app.js:~70): `<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>`
- target (app.js:~72): `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>`

Station glyphs (app.js:6809-6812, `HZ_IC`, viewBox 0 0 16 16):
- lock: `<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5.2a2.5 2.5 0 015 0V7"/>` (stroke, `stroke-width="1.8"`)
- dot: `<circle cx="8" cy="8" r="3.4"/>` (fill currentColor)
- ok: a check path with `stroke-width="2"`.

## 3. Home (`showHome`, app.js:974-1000)

Order of blocks in `view.innerHTML` (app.js:985-995):
1. `hero(title, sub)` (app.js:1007-1010): the continue-reading card, `<button class="hero" id="cont">`. Inner: `.hero-txt` (`<small>متابعة القراءة</small><b>title</b><span>sub</span>`) then `.hero-go` (play icon).
2. `.hj-bar` Hijri date and fasting hint (`<div class="hj-bar">`, app.js:~990). Present when `hijri()` returns a value.
3. `.home-row` (2-col grid, `<div class="home-row one?">`): `<button class="mini" id="tPrayer">` (prayer tile, clock icon) plus `goalCard()` (app.js:6023): `<button class="mini goal" id="tGoal">` with `.g-ring` and a `<span>هدف اليوم<small>…</small></span>`. If `todayCard()` returns something, the goal card is dropped and `.home-row.one` (style.css:1268) gives one column.
4. `khatmaCard()` (app.js:4096-4104): `<button class="kcard" id="kCard">` with `<span class="tile-ic kh">` (target icon), `.kc-txt` (`<b>الختمة والعلامات</b><small>…</small>`), `<i class="kbar">` progress, and a `left` icon.
5. `todayCard()` (app.js:4085-4094): `<div class="kcard td-card" id="tdCard" role="button">` with `.g-ring` (`#tGoal`), `.kc-txt` (`<b>اليوم</b><small>…</small>`), and `<button class="td-go" id="tdGo">اختبرني</button>` when a review ward exists. Returns `""` when there is no hifz data.
6. `<div id="idx">` and `rdMicHtml()` (mic for live recitation).

CSS:
- `.hero` (style.css:102-104): `display:flex; padding:18px; border-radius:22px; color:#fff; background: var(--pattern), var(--grad); box-shadow: 0 10px 28px rgba(12,80,60,.3);`. `.hero b` is 20px; `.hero small` 12.5px; `.hero-go` is 48x48, radius 16px.
- `.mini` (style.css:895): flex, `background: var(--card); border-radius: 18px; padding: 12px; box-shadow: var(--shadow); font-size: 13px; font-weight: 600; min-height: 64px;`. `.mini > .ic` 26px accent. `.mini small` 12px muted.
- `.home-row` (style.css:894): `grid-template-columns: 1fr 1fr; gap: 10px; margin: 0 0 12px;`.
- `.kcard` (style.css:540-541): full-width flex, `padding: 12px 14px; border-radius: 18px; background: var(--card); box-shadow: var(--shadow);`. `.kcard > .ic` 18px muted. `.tile-ic.kh` gradient gold (style.css:546).
- `.kh-sec` (style.css:550): section card `background: var(--card); border-radius: 20px; padding: 14px 16px 16px;`.
- `.hj-bar` (style.css:811): `border-radius: 16px; background: var(--card); padding: 8px 14px; font-size: 14px; font-weight: 600;`.

**There is no `.card` class in style.css** (grep returned none). The card surfaces are `.kcard`, `.mini`, `.hero`, `.hz-card` (style.css:1247: `padding:14px; border-radius:16px; background:var(--soft)`), and `.hz-hdr` (style.css:1512: `background: var(--card); border:1px solid var(--line); border-radius:16px; padding: 8px 12px; box-shadow: var(--shadow)`).

Buttons:
- `.primary` (style.css:206): `width:100%; padding:14px; border:0; border-radius:16px; background: var(--grad); color: var(--accent-ink);`.
- `.continue` is the common secondary/action button used across screens (for example `#mSet`, `#hzGoM`, `.hz-go .continue`, style.css:1253). Look for `.continue {` near style.css:116.
- `.hz-btn` (style.css:1457): `min-height:46px; padding:8px 18px; border-radius:14px; background: var(--grad); color: var(--accent-ink); font: 700 16px/1.4 inherit;`. Variants `.ghost`, `.sm`, `.block`, `.warn` (style.css:1459).
- `.hz-chip` (style.css:1464) for toggle chips.

Headings: `h1` is not styled globally. `.bar h1` is 18px/700 (style.css:74). `.more-h` is 13px/700 muted (style.css:1208). `.hz-h` and `.hz-card h3` are 16px flex (style.css:1248). `.kh-sec h3` is 16px accent (style.css:551).

## 4. «المزيد» screen (`showMore`, app.js:5864-5882)

- Groups array at app.js:5865-5869. The first group is «الحفظ» (hifz). Its tiles are: `#/hifztest` (eyeoff, class `tjw`), `#/hifzmap` (grid, `tjw`), `#/hifzlog` (check, `qib`), `#/mutash` (list, `qra`), `#/talqin` (wave, `sun`).
- Markup (app.js:5872-5873): 
```html
<section class="more-g"><h3 class="more-h">الحفظ</h3>
  <div class="tiles more">
    <button class="tile main" data-h="#/hifztest"><span class="tile-ic tjw"><svg class="ic">…</svg></span>اختبار الحفظ</button>
    <button class="tile" data-h="#/hifzmap"><span class="tile-ic tjw">…</span>خريطة الحفظ</button>
    …
  </div>
</section>
```
- `.tile` is the group row/tile. Odd count → first tile spans the full row (`main`, app.js:5873).
- Styles: `.tile` (style.css:255-256): `flex:1; display:flex; align-items:center; gap:10px; padding:12px; border-radius:18px; background: var(--card); box-shadow: var(--shadow); font-size:14px; font-weight:600;`. `.tiles.more` (style.css:947): 2-col grid, and at 600px+ 3-col (style.css:1212). `.more-g` (style.css:1207) margin 0 0 14px. `.more-h` (style.css:1208).
- `.tile-ic` (style.css:257): 42x42, radius 14px, gradient background. Per-colour classes: `.tjw` (style.css:473, purple), `.qra` (style.css:474, gold), `.qib` (style.css:259, blue), `.sun` (style.css:258, orange), `.kh` (style.css:546).
- Settings and welcome buttons: `.more-row` (style.css:902) with `.continue` buttons.

## 5. Talqin (`showTalqin`, app.js:6685-6702)

Layout, top to bottom, inside `<div class="ht tq">` (app.js:6696):
1. `tqSwitch("s")` (app.js:6814-6817): segmented control `<div class="hz-seg" role="group">` with buttons `data-m="s"` (التلقين البسيط) and `data-m="p"` (برنامج الحفظ), `aria-pressed`. Bound by `tqSwitchBind` (app.js:6819), which calls `hzGo("#/talqin")` or `hzGo("#/talqin/p")`.
2. `hzNav("")` (app.js:4578-4583): `<nav class="z-sort hz-nav">` with three `<a>` (اختبار الحفظ, خريطة الحفظ, المراجعة).
3. `.ht-top > .ht-pick` (`display:grid; grid-template-columns:1fr 1fr`) with three `<select class="input">`: `#tqS` (surah, full width), `#tqA` (من الآية), `#tqB` (حتى الآية). Range is capped at `a+19` (app.js:6692, `b`). `onchange` on `#tqS` saves and `location.replace`s.
4. `.z-sort.tq-n`: label «القارئ يقرأ» then four buttons `data-n="1|3|5|7"`, the active one has `class="on"`. Labels are «مرة» for 1 and «مرات» otherwise.
5. `tqSteps(root, s, a, b, N, {step, onNext})` (app.js:6566) renders:
   - `<ol class="tq-steps">` with `<li data-st="1">اسمع</li><li data-st="2">اقرأ</li><li data-st="3">سمّع</li>` (app.js:6575). Hidden when strict.
   - `<p class="hint" id="tqHint">`.
   - `<div class="ht-text tq-text" id="tqText" lang="ar">` with words as `<button class="ht-w" data-a data-w>`.
   - `<div class="ht-ibs tq-btns" id="tqBtns">` filled with `.continue` buttons `#tqPlay` / `#tqSkip` / `#tqAgain` / `#tqHide`.
   - `<button class="continue" id="htFix" hidden>` and `<p class="ht-res" id="tqRes">`.

CSS:
- `.tq .ht-pick` (style.css:1286): 2-col, `#tqS` spans full width.
- `.tq-steps` (style.css:1288-1292): flex, `li` radius 10px, `background: var(--card); color: var(--muted); font-size: 14px;` `.on` is accent with white text; `.done` is accent text.
- `.tq-text` (style.css:1293-1294): `font-size: 24px`; `.tq-blur` uses blur(7px).
- `.tq-btns` (style.css:1295-1296): `repeat(auto-fit, minmax(96px,1fr))`.
- `.tq-go` (style.css:1297): 2 col grid, gap 10px.
- `.ht-text` (style.css:942): `background: var(--pbg, var(--card)); border-radius: 18px; padding: 16px; font-family: "Amiri Quran"; font-size: calc(var(--quran-size, 26px) * .9); line-height: 2.3;`.
- `.ht-w` (style.css:943-944): `color: transparent; background: rgba(30,58,95,.12); border-bottom: 2px dashed var(--accent);` with `.shown`, `.miss` (red), `.ok`, `.uns` (yellow) variants.
- `.hz-seg` (style.css:1453-1456): 2 col grid, `background: var(--soft); padding:4px; border-radius:14px;` buttons `min-height:44px; border-radius:11px;` and `[aria-pressed="true"]` uses `var(--grad)` with `var(--accent-ink)`.
- `.hz-nav a` (style.css:1232-1234): `padding: 8px 6px; border-radius: 12px; background: rgba(127,127,127,.1); font-size:13px; font-weight:600;` `.on` accent.

## 6. Programme (`#/talqin/p`, majlis)

Entry: `showHzProg` (app.js:6842). It calls `hzMount(html)` (app.js:6827), which renders `<div class="hz">` + `tqSwitch("p")` + html.

Sheikh SVG (drawn once, sprite):
- `hzSprite()` (app.js:6791-6800) inserts `<svg id="hzSprite">` into body with `<symbol id="hz-scn" viewBox="0 0 360 176">`. It is a faceless sheikh, students, and a rahl, drawn with theme variables.
- Used as `<svg viewBox="…"><use href="#hz-scn" width="360" height="176"/></svg>`. Sizes: `.hz-scene svg` is `width:100%; height:auto` (style.css:1498), `.hz-sc-s` (header thumbnail) is `block-size: 56px` (style.css:1513), `.hz-sc-w` is hidden (style.css:1514), `.hz-sc-e` (summary) `min(100%, 360px)` (style.css:1529).
- Progress ring over it: `hzRingSvg(pct, sw)` (app.js:7386).

Header (`.hz-hdr`, 56px scale, style.css:1512): flex row, card background, border, radius 16px, `padding: 8px 12px`. Contains the 56px scene thumbnail and the text (`.hz-t` with `<b>` and `.hz-mute`). At narrow widths it becomes a column (style.css:1549).

Home layout (app.js:7565-7571): `.hz-home` (grid, gap 12px, style.css:1511) → `.hz-side` (header) and `.hz-main` (stations).

Station list (app.js:7548-7600):
- `<ul class="hz-sts">` (style.css:1518), rows `<li class="hz-st [done|cur|locked|closed|skipped]">` (style.css:1519-1527). Row markup (app.js:7548): `<li class="hz-st cls"><span class="hz-sth"><span class="hz-ico">ICON</span><b>name</b></span><span class="hz-tag">sub</span>BUTTON</li>`.
- States: `.locked` (opacity .6), `.cur` (accent border), `.done` (accent icon fill, style.css:1536), `.skipped` (muted icon, style.css:1537), `.closed`.
- Icons: `HZ_IC.lock`, `HZ_IC.ok`, `HZ_IC.dot` (app.js:6809).
- Buttons: `.hz-btn.sm.hz-go` with `data-a="stn"` and `data-v="tq|rec"` (app.js:7550).
- `.hz-tag` (style.css:1528 area): 13px muted, indented 36px.

Summary screen (`.hz-done`, app.js:7394): `<div class="hz-done">` with `<svg class="hz-sc-e" viewBox="0 0 360 176">` + ring, then `.hz-note.hz-sheikh.hz-praise` (sheikh sentence) and `.hz-row` buttons. CSS: style.css:1528-1530 (`display:grid; justify-items:center; text-align:center`).

Gate screen (C6, `hzGate`, app.js:7084-7090): shows `#hzMsg` content:
- Mic missing: `<div class="hz-note warn" role="alert"><b>البرنامج يحتاج إلى الميكروفون</b><br>…</div><button class="hz-btn ghost block" data-a="simple">`.
- Model missing: `<div class="hz-note warn" role="alert">` + `<button class="hz-btn block" data-a="dlm">`.
- Gate sheikh lines (app.js:7582): `.hz-note.hz-sheikh` with `role="status"`.
- Gate-day state also uses `HZK === "gate"`. The gate and the station list come from `hzGateList(p)` (app.js:7282).

Notes: `.hz-note` (style.css:1475-1477): `border-radius:12px; padding:9px 12px; border:1px solid var(--line); background: var(--gold-soft); font-size:15px;` `.warn` uses `--hz-warn-soft`, `.ok` uses `--soft` with an accent border. `.hz-info` (style.css:1474) is a soft box.

Q3 question with the segmented switch `hzQ` (app.js:6883-6893 and 6878):
- `hzQ(n, ed)` builds the question widgets. `n === 1` shows `.hz-chips` with `hzChip("mode", …)` (style.css:1463-1466). Chips: `.hz-chip` min-height 44px, radius 999px, `aria-pressed="true"` accent.
- Question layout (app.js:6878): `<div class="hz-split"><div class="hz-scene"><svg viewBox="0 -130 360 306"><use href="#hz-scn"/></svg><div class="hz-qcard" role="status">…</div></div><div class="hz-panel">…</div></div>`.
- `.hz-qcard` (style.css:1499-1505): absolute bubble over the scene, `border:1.5px solid var(--accent); border-radius:14px;` with a speech-tail pseudo element.
- `.hz-seg` for the hzQ "switch" is the same class as the talqin switch (style.css:1453).
- `.hz-lbl` (style.css:1478): block label, bold, margin `8px 0 2px`.
- `.hz-stepper` (style.css:1484-1486): +/- buttons around an `<output>`.
- `.hz-panel + .hz-panel` (style.css:1470): spacing.
- `.hz-row` (style.css:1487-1488): wrap row, `.hz-btn` flex 1 1 120px.

Scene background: `.hz-scene` (style.css:1497): radius 16px, `background: var(--card); border:1px solid var(--line); box-shadow: var(--shadow)`.

## 7. Review tab (`#/hifzlog`, app.js:4783-4830)

- Nav: `hzNav("#/hifzlog")` (app.js:4786) plus `hzResumeBtn()`.
- Last test card: `.tc-last` (app.js:4786) with a `<button class="continue" id="tcSend">` "أرسل للمحفّظ".
- Test card: `<section class="hz-card" id="hzCard"><h3>اختبرني</h3>` (style.css:1247-1248). Rows: `.hz-row` with `<select class="input">` (style.css:1249 `.hz-row select`), `.hint.hz-rng`, `.z-sort.hz-way` with buttons `data-w="o|r|x"`, and `.hz-go` (style.css:1253) with two `.continue` buttons (`#hzGoM`, `#hzGoW`).
- Due list `<section class="hz-due" id="hzDue">` (app.js:4801-4806): heading `<h3 class="hz-h">` with `ic("rep")`. Controls: `.hz-row.hz-daily` (select `hzDaily`), `.hint.hz-wsum`, `.hint.hz-late`, `.z-sort.hz-wway` with `data-ww="o|r"`, and `#hzWardGo` (`.continue.hz-wgo`).
- Row per due unit (app.js:4807-4809): `<div class="hl-due"><div><b>TITLE</b><small>detail</small></div>…</div>`. TITLE is «سورة X» for a whole short surah or «الربع N من الحزب M» for a rub'. The `small` gives last review age, interval, and last score if failed.
- `.hl-due` CSS: grep `hl-due` in style.css to confirm (not captured in this pass).
- `.hz-card` (style.css:1247): `padding:14px; border-radius:16px; background:var(--soft); margin-bottom:14px`.

## 8. Mushaf hifz mode

- Toggle button: `<button id="sHifz" aria-label="…">` inside `.page-tools` (app.js:1084), icon `eye` when on and `eyeoff` when off. Its click calls `hifzToggle()` (app.js:1101).
- `hifzToggle()` (app.js:2534): flips `hifz.on`, clears `hifz.shown`/`hifz.wsh`/`recite.*`, then `route()` and `hifzBar()`.
- `hifzBar()` at app.js:2800 renders `#hifzBar` (`.hifz-bar`, fixed bottom, style.css:611). `body.has-hifz` is toggled (app.js:2806). `.hifz-bar .rec` is red (style.css:1001).
- Mask builder: app.js:1511 removes old `.hifz-mask`. app.js:1548-1549 creates `<div class="hifz-mask" data-k="…">` absolutely positioned per word run. Positions are percentages of the page box: `left`, `top`, `width`, `height` (app.js:1549). Hidden text while hifz is on: app.js:1598 sets `visibility:hidden` on the page children except `.hifz-mask`.
- CSS: `.hifz-mask` (style.css:596): `position:absolute; border-radius:6px; background: color-mix(in srgb, var(--pbg) 82%, #1e3a5f); box-shadow: inset 0 0 0 1px …; pointer-events:none`.
  - Light: style.css:599 `background: #d3d5d4`.
  - Dark: style.css:597 and 600 `background: #2a3a3a`.
  - Completed mode `.mask-comp`: style.css:601-602 (pinkish).
  - Analysis mode `.mask-anal`: style.css:603-604 (teal).
- Word-test (`.ht-w`) masked words in test screens: `color: transparent` and a dashed bottom border (style.css:943-944). They become visible with `.shown`. The `.ht-text.peek` rule (style.css:1160) shows hidden words in muted colour.

## 9. i18n

- File: `web/i18n.js`. It is an IIFE. It reads `localStorage["q.lang"]` (line 6-7) and sets `window.LANG` to `"en"` or `"ar"`. Arabic is the default (no-op). English mode swaps text on screen with a MutationObserver.
- Format: one object map inside the IIFE, Arabic key → English value. Keys are the exact Arabic text with digits as `#`, a surah name as `@`, and a juz name as `%`. Example pair (i18n.js:21):
```js
"ابدأ القراءة": "Start reading",
```
  Another (i18n.js:133): `"ابدأ القراءة من أول المصحف": "Start reading from the beginning",`.
- Lookup: `function tr(text)` (i18n.js:593) normalises whitespace, returns `null` for non-Arabic, and checks exact lines first. `window.T = function (s) {…}` (i18n.js:623) returns the input if no translation exists.
- Surah names in English: `SURAH_EN` array (i18n.js ~line 10).
- About 378 quoted pairs in the file (grep count of `": "`).
- For the static prototype: write Arabic text directly in HTML. If an English variant is needed, use `html.en` class rules (style.css:660) and the same key/value style.

## Could not find / open items
- Exact `.continue` base rule was not captured. Look near style.css:116-206.
- `#tabbar` full declaration on style.css:877 was cut in grep; read that line directly.
- `.hl-due` CSS was not captured.
- No `font-size` on `body`. Base size is the browser default (16px).
- No brain or talqin icon exists in `IC`.
