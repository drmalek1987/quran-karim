Continue task #32 «برنامج الحفظ»: Phase 4 (release 5.46), from deliberation 4. Reply in mixed Egyptian Arabic + English.

State: 5.45 is built and checked but NOT released (quran-karim-v5.45.apk, signer 7d8b31d2, full QA 4 editions pass, phone test 11/11, phone review report plans/hifz-phone-review.html). The owner chose to ship 5.45 as it is and do all of this in 5.46. Push / builds release / AAB of 5.45 still need the owner's explicit OK in chat; ask once at the start. Local commits on chore/backlog-cleanup since 88af689 are not pushed.

Read first:
- progress.md: the last section (2026-12-05) and its Resume line.
- The deliberation, now owner-approved: https://claude.ai/artifact/3SFg641jj6pygzJrERVAut (a Claude Docs doc: read it with the docs tools, never web-fetch). The local copy plans/hifz-deliberation-4-workflow.html is the first draft only, without rounds 6, Q7–Q10 or the owner's answers.
- Evidence: plans/hifz-phone-review.html (10 findings), plans/hifz-phone-review/walk/ (the mushaf-talqin walk), tools/qa/phone545/{phone545,review,walk}.js (CDP phone scripts).

Rules: same as plans/hifz-resume-phase3-s4.md.
- Opus plans and reviews; qk-dev (Sonnet) edits; qk-scout and qk-qa (Haiku) look up and check; Opus and Fable agents at effort low.
- Usage: no per-checkpoint 5-hour gate (owner removed it 2026-12-05); check get_usage between checkpoints and stop + back up at 90% (memory usage-stop-75).
- UI strings in فصحى Arabic + checked English (i18n.js).
- Commit only our files. LF. Restore tools/qa/ui-results.json after test runs.
- No push or release without the owner's OK.
- Phone tests only under the phone-test-safety rules: CDP JS only, safe() before each step, snapshot/restore localStorage, 07:00–23:00, reinstall the release APK after.

Analogical reasoning (owner, 2026-12-05): «شكلي لا دور له حقيقي». So for each checkpoint, write its RESULT in the doc under that checkpoint before the first edit (and in progress.md): the precedent file:line it checked, and which decision it changed or limited. If it changed nothing, say so plainly. If that repeats, propose dropping the step. No ceremony.

Owner decisions (all approved: s1 goal question first in setup, s2 page visible in «اسمع», s3 beginner ¼ page, s4 → 5.46):
- Q1 Cropped-mushaf talqin: the talqin screen (tool #/talqin and the majlis station) shows the mushaf page cropped to the portion instead of the text. A portion on two pages gets two crops; an edition that is not ready falls back to the text (edReady).
  - «اسمع»: page visible, reciter ×N, the ayah being read highlighted.
  - «اقرأ»: page visible.
  - «سمّع»: words masked (word boxes), «ذكِّرني» reveals the next word.
  - The «في المجلس / على صفحة المصحف» toggle goes from the talqin station only; it stays for recite / review / gate. A saved p.on = "p" no longer jumps «ابدأ التلقين» to the mushaf.
  - Today's bug (web/app.js:7566 hzPgOpen, k === "tq"): plain reading, no audio, «أتممت التلقين» closes the station unheard.
- Q2 Goal question first in setup: «ما الذي تريده من المجلس؟» — أحفظ جديدًا / أثبّت حفظًا قديمًا / الاثنان معًا.
  - Options 2 and 3 ask for the juz' memorised before (a 30-juz grid). Those juz' enter adoption as "waiting for the test" even when they are not in the ledger: create the ledger units.
  - «أثبّت» alone: the majlis is placement test (2 quarters per session) + review + mutashabihat, no new ward. After the placement test the sheikh offers to start memorising.
  - «الاثنان»: new ward ¼ page, not raised until the placement test ends.
  - The summary states the placement test and its length.
  - Precedents: adoption card web/app.js:7249, HZP.adopt :7391, adoptResult :7895, hzSetup :7132.
- Q3 Default ward ¼ page for anyone with no ledger and no declared old memorisation. Calibration after 5 sessions raises or lowers it.
- Q4 Home: the FIRST card, whatever it is, takes the «متابعة القراءة» hero style (gradient, height, round button). «متابعة القراءة» stays the compact row when it is not first.
- Q5 Hub: inside the first hub card, under the title and before the button, the existing majlis scene (symbol at web/app.js:7062).
  - Max 110 px tall at 360.
  - In both states: running programme and invitation.
  - Theme colours, aria-hidden, no hzprog.js load (ui.js checks that).
- Q6 Implementation debt (P2.4 critique fixes that stayed in proto.css + phone findings):
  - .hz-btn.sm 44 px (style.css:1502), repeat chips, ✕, «على صفحة المصحف».
  - Locked-station why line at full muted contrast (style.css:1562).
  - Arabic-Indic digits + «٪» in setup q5 / summary / plan.
  - Dark talqin text panel and step chips.
  - Small muted headings.
  - EN talqin header «Talqin», «Session» not «The circle».
  - Number wording: «منذ يومين»، «كل يوم»، «٧ علامات».
  - EN khatma card line + «آخر اختبار» line.
  - The ?a= jump shows the ayah start below header + session bar.
  - No auto ayah menu from a programme jump.
  - Mic FAB off the ayah bar.
- Q7 Merge talqin and recitation: when «سمّع» in talqin reaches the mastery %, the «تسميع الورد» station closes with it. Below it, the station stays open.
- Q8 The majlis page is for stations only:
  - Remove the plan block under المتشابهات.
  - One progress line under the title (day · %) that opens the plan panel.
  - Every plan command (edit plan, edit amount, vacation, end plan, pause) lives in the ⋯ menu only.
  - Mic tips only in setup or when the mic fails.
- Q9 Modern station tiles: rounded, colour + icon + state (locked / current / done) per station type. The current one uses the Q4 hero gradient. Theme variables (dark), ≥ 44 px; 2 per row or wide list at 360.
- Q10 Majlis closing screen after the last station. First check whether a summary or ending already exists and build on it.
  - The sheikh's word by performance (mastered / near / struggled or unfinished), several wordings per level, never the same in two sessions in a row. Address by the user's gender if known, else neutral.
  - Today's numbers: stations done, new ayat, mastery %, stumbled words (tappable → their places in the mushaf, and they enter the next review), review quarters, minutes, streak days.
  - Next session: its amount and date, and what is repeated.

Checkpoints (each: goal check, impact, the reasoning result above, implement, impact --run, one local commit, Resume line, usage check):
C17	Q6 debt.	qk-dev.	ui.js affected groups + tools/qa/phone545/review.js on the phone.
C18	Q4 + Q5 home and hub.	qk-dev.	ui.js C14a/C14b + shots 360 / fold / tablet.
C19	Q7 + Q8 + Q9 majlis page (merge, stations only, tiles).	qk-dev, Opus review.	ui.js «برنامج الحفظ» + C12*/C13 + impeccable finish-reviewer.
C20	Q10 closing screen.	qk-dev.	ui.js new checks + phone.
C21	Q1 cropped-mushaf talqin.	qk-dev, Opus review.	ui.js C12c + the 4 editions + walk.js on the phone.
C22	Q2 + Q3 goal question, declared-juz' adoption, placement test, ¼ page.	qk-dev (engine + hzprog tests), Opus review.	ui.js «برنامج الحفظ» + hzprog tests + phone as both personas.
C23	Registry (features.json + qa-items.json, qa_render, --check-registry) + release 5.46.	qk-qa.	Full QA run-parallel 4 editions; bump manifest/index.html/sw.js; signed build 7d8b31d2; phone545 + review.js + walk.js on bee81250.

Every new feature or check gets features.json + qa-items.json entries in the same change. The owner may add comments to the doc; read new comments (query utterances) at the start of each checkpoint.
