Continue task #32 «برنامج الحفظ»: Phase 3, session 4: C13 + C14 (one after the other, both edit web/app.js). Session 3 is done: C12b (programme stations on the mushaf page, local commit 8d1aad8) and C12c (simple talqin, local commit 529805d). Tests at the end of C12c: hzprog 54/0, impact --run TOTAL 198 FAIL 0, registry OK, i18n_scan no new gaps; C12b: impact --run TOTAL 362 FAIL 0, mushaf pixel diff vs HEAD 0 px. Reply in mixed Egyptian Arabic + English.

Rules:

Who does what: Opus plans and reviews (effort low); qk-dev implements; qk-scout does lookups; qk-qa runs checks. Re-check doubtful cheap-model output with a stronger model.
Every checkpoint: goal check (say it + write it in progress.md), then node tools/qa/impact.js (qk-impact), then analogical reasoning (precedent file:line, invariant, what not to copy; show it before the first edit), then implement, then node tools/qa/impact.js --run, then one local commit with only our files, then a Resume line, then a usage check (stop at 90%; context ≥300k → back up and continue in a new session).
Usage pacing: C12b cost ~325k subagent tokens + QA ~70k (~23% of the 5-hour window); C12c ~250k (~13%). Check get_usage BEFORE starting a checkpoint: start one only if the 5-hour window is ≤ 50%; otherwise stop at the clean checkpoint and report.
Strings: every new/changed UI string in فصحى Arabic + checked English in web/i18n.js (put() for static strings, hzEn() inline for sentences with numbers), per plans/sprint6-glossary.html and the prototype pages (data-en = approved English). «ذكِّرني» / "Remind me" everywhere (never «فكّرني»); no «نظرًا» wording.
Commits: never stage other sessions' files (store/, plans/sprint6-shots/, tools/qa/ui-results.json, build-src/, tools/asr/eval/, tools/asr/gpu/*.bak*, HANDOFF.md, plans/swap-scratch/, .claude/launch.json, tools/page_geometry/, tools/kfold/). Restore tools/qa/ui-results.json with git checkout after test runs. Keep files LF (check with git ls-files --eol). Never push or release without the owner's OK.
Read first (source of truth):

The last section of progress.md (2026-12-04 session 3: C12b + C12c) and its Resume line.
plans/hifz-deliberation-3-structure.html §5 (C13, C14 rows), §4.4 (UI structure), §4.5 (wireframes أ–هـ), §4.6 (q.uiFocus, q.hzHomeX, sum), §4.8 (new strings), §4.9 last lines (hub lines «مجلسك: …» / «التلقين: …»).
plans/hifz-program-design-v2.html E (weekly report + share + out-of-scope due line).
Approved prototypes in plans/hifz-proto/ (index.html «✓ القرار» lines): copy strings, not CSS tokens.
This session:

CP	Content	Who	Check
C13	Weekly report from the sheikh every 7 days + optional «شارك» button + the out-of-scope due line (a reminder, no accountability). Readers of p.sumEn must fall back to p.sum.	qk-dev, then Opus review	ui.js with the clock moved forward; impact --run 0 FAIL
C14	UI structure: route #/hifz (hub: «مجلسك اليوم» or «ابدأ برنامج الحفظ», «مراجعة اليوم (خارج البرنامج)», tools grid with 3-word descriptions), 5th tab «الحفظ» (never a 6th; 72px tab / 12px label at 360), remove the «الحفظ» group from «المزيد» while old links (#/hifztest, #/hifzmap, #/hifzlog, #/mutash, #/talqin) still work and light the tab, one changing home hifz card (q.hzHomeX ✕), the one question after the update (q.uiFocus, changeable in settings; ignored = reader), tour text («من تبويب الحفظ تصل إلى مجلسك وأدواتك»), the «n منها في برنامج الحفظ» line in «المراجعة», and REMOVE tqSwitch (moved here from C12c: #/talqin is always the tool, #/talqin/p keeps working, q.tqMode no longer read; the C12c invitation link and the old programme entry must go through the hub). Hub must not load hzprog.js (reads q.hzProg.sum), target < 50 ms; app open time vs 5.44.	qk-dev, then Opus review + impeccable finish-reviewer	all ui.js groups that pass through the tab bar or «المزيد» (qk-impact); matrix 360/fold/tablet; app open time vs 5.44
Open notes (decide when relevant):

Empty review counts as passed (so lockNew cannot stay locked with nothing due): owner may want to confirm.
Programme review lists in-scope units only; out-of-scope due units stay in the plain review (C13 line + C14 «مراجعة اليوم»).
Still to place from C12: adoption from the edit screen («ضمّ لاحق»), calibration «suggest smaller plan» card (prototype 5C), setup debt card (debt ≥ 6 at start), «اقرأ الربع n» opens a read-only view.
Registry gap (C15): add features.json anchors for onRecite, hzPgRemLbl, key q.
Phone check (C16): the ✎ sheet + fixed top bars on small screens; «لقّنّي هذه الآية» fits the ayah bar.
C12 screenshots: only a few of plans/hifz-c12-shots/ and plans/hifz-c12b-shots/ were looked at; glance at the rest.
Then stop and report. Next session: C15 + C16 (features/qa-items, full QA 4 editions, build 5.45 signed 7d8b31d2 + phone test).

Still pending, each only on the owner's OK: push the local commits (88af689..HEAD on chore/backlog-cleanup); replace the v5.44 APK asset on drmalek1987/quran-karim-builds (md5 fc9f827a…); the Play AAB.
