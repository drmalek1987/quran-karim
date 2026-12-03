# P2.4 critique: hifz prototype (app UI inside the phones only)

Scope: the 5 pages at 360 light AR, 360 dark EN, 768 light AR + a Playwright touch-target audit. Constraints respected: theme variables only, Cairo + existing cards/buttons, approved decisions/strings untouched.
Fixes live in `proto.css` (block "P2.4 critique fixes"); they are visual only.

| # | page / screen | issue | severity | fix | applied? |
|---|---|---|---|---|---|
| 1 | p23 s1 (EN) | «May Allah bless you» wraps to 2 lines next to «Share»; the two buttons are unequal heights | high | stack the two-button row at phone width (`@container <=420px`, full-width buttons) | yes |
| 2 | all pages | many tap targets under 44px: `.hz-btn.sm` 40, pause/edit chips 34, «رجوع» 34, close X 36, dock buttons 40, review «اختبرني» 36, talqin repeat chips 28-33 wide, «في المجلس/على صفحة المصحف» 40, link «ابدأ برنامج…» 26 | high | min 44px height/width on all of them (page CSS overridden from proto.css) | yes (audit now 0 under 44) |
| 3 | p22-majlis s1, p23 s3 (locked stations) | whole locked card at opacity .6, so the reason «تُفتح بعد المحطة السابقة» (muted on card) falls to about 2.5:1 | high | dim only the icon + title; keep the reason line at full muted contrast | yes |
| 4 | p22b s1/s3 AR | step labels render «.1 اسمع» (Latin digit + dot reversed by bidi); digits are Latin in an Arabic-Indic screen | med | counter in `arabic-indic` + RLM in AR | yes (see 4b below) |
| 5 | p22-majlis s4, p23 s4 (gold-soft rows) | 12-13px muted text on `--gold-soft` is about 4.1:1 (light) | med | use `--text` at .8 opacity on those small lines | yes |
| 6 | p21 s3 «مركز الحفظ» 360 | tool tiles are cut by the tab bar with no hint that the page scrolls (last row «Memorisation map / Review log» half hidden) | med | none in prototype (a real scroll area); in the real app check the bottom padding clears the tab bar | no: check on device |
| 7 | 768 all pages | content stretched to 768px: wide cards, buttons 600px+ wide, short lines hard to scan | med | centre the content column at max 600px inside the scroll area | yes |
| 8 | 768 p22b/p22-majlis docks (`.tq-ab`, `.hz-dock`, sheets) | the floating dock and bottom sheets still span the full 768 width, not the 600px column | low | give docks/sheets `max-width: 600px; margin-inline: auto` (touches absolute positioning in each page) | no: for owner (layout of docks) |
| 9 | p21 s1/s2/s3 | home card «جلسة اليوم» vs «متابعة القراءة» hero: both heavy gradient/outlined cards; with a programme the primary action is clear only because the card is outlined in accent | med | keep: the accent outline is the signal; just check on device that the hero (reading) does not outrank the hifz button when the user chose «الحفظ» | no: for owner (hierarchy on home) |
| 10 | p21 s3 vs p22-majlis s1 | the same «ابدأ/أدخل» call is a full-width gradient button on the hub card, but a small `sm` button inside station rows; the primary action per screen is clear, the size language is consistent (sm only inside rows) | low | none (consistent) | n/a |
| 11 | p22-majlis s1, p23 s3 | pause/edit chips stacked at the header end now 44+44px tall, so the header grows (about 92px) | low | acceptable; alternative is a single «⋯» menu (changes the flow) | no: for owner |
| 12 | p22b s6 (EN) | the sheet «Listen / Repeat a passage / Bookmark / Share» chips are tight at 360: four chips with icons need 44px each and wrap on narrow phones | low | chips now 44px tall; check the 4-up row at 320px on a real device | partly |
| 13 | p23 s1 AR | EN sentence «This is your week, my son:» / «يا بُني» addresses males only | med | owner decision (not a style fix) | no: for owner |
| 14 | p21 s3 EN | tile subtitle «Listen and repeat, no commitment» is 4 words in a 3-word slot; wraps at 360 | low | owner decision (3 words «Listen and repeat») | no: for owner |
| 15 | tab bar all pages | design adds 12px labels the current app does not have; 5 tabs at 360 are 72px wide each: ok. «الحفظ» icon is the eye-off icon | low | owner decision (eyeoff vs wave; labels) | no: for owner |
| 16 | p22-majlis s1 EN | «Being consolidated» for «قيد التثبيت» is slightly clumsy (alternatives: «Consolidating», «Firming up») | low | owner decision (approved string) | no: for owner |
| 17 | p23 s1 EN | «You also have 6 quarters due outside your programme, in the Review tab, if you wish.» is long and ends on «if you wish» | low | shorten to «6 more quarters are due in the Review tab, if you wish.» (new wording) | no: for owner |
| 18 | p22-setup EN | far-khatm line «about 31 weeks away» + «The choice is yours.» reads cold | low | owner decision (new wording) | no: for owner |
| 19 | dark EN p21 s4 | the «What do you want most from Lawh?» sheet sits over a dimmed card; the dimmed card text is still readable behind the scrim and distracts | low | raise scrim opacity from .6 to .7 in dark | no: keep, scrim already uses the existing token pattern; owner may prefer stronger |
| 20 | p22b s5 | «أعد الآيات» / «الآيات التالية» outline vs filled: both full-height 44px+, the primary (filled) is clear; «أضِفه» is a third row below, clear | low | none | n/a |
| 21 | RTL/LTR mirroring | arrows (`.mir`), chevrons (`chev-l/r`), back arrows mirror correctly in EN; progress ring starts correctly; segmented control keeps reading order | low | none found | n/a |
| 22 | Arabic numbers | Arabic-Indic digits used throughout, ٣٫٥ with Arabic decimal; plural agreement ٣ أرباع / ٦ أرباع / ٣١ أسبوعًا correct; «يومين / يوم» dual correct | low | none found | n/a |
| 23 | p22b s3 / tq-steps | step chips «1. اسمع / 2. اقرأ / 3. سمّع» have 14px text; fine for adults, small for the elderly | low | the app's own text-size setting scales it; none | n/a |

Notes: the prototype toolbar/captions/notes (dashed) were excluded. Rows marked "no: for owner" are collected in `index.html` under «نقاط تحتاج قرارك».
