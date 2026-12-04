Continue task #32 «برنامج الحفظ»: Phase 3, session 5: C15 + C16 (the last). Session 4 is done: C13 weekly report (5a546bc), C14a hub #/hifz + 5th tab + tqSwitch removed (4643822), C14b home hifz card + the one question q.uiFocus (a80157e), finish-review CSS fixes (6631df0). Tests at the end: impact --run 336/218/29 FAIL 0 per checkpoint, hzprog 54/0, REGISTRY OK; app open median 5.44 ~109 ms vs ~114–119 ms now. Reply in mixed Egyptian Arabic + English.

Rules: same as plans/hifz-resume-phase3-s4.md (who does what, checkpoint steps, usage ≤ 50% before each checkpoint, strings فصحى + checked English, commit only our files, LF, no push/release without the owner's OK).

Read first: the last section of progress.md (2026-12-04 session 4) and its Resume line; plans/hifz-deliberation-3-structure.html §5 (C15, C16 rows).

CP	Content
C15	Registry + checklist: features.json anchors for onRecite, hzPgRemLbl, key q. (impact listed them unmapped); every #32 feature has features.json + qa-items.json entries; qa_render.js; impact --check-registry OK.
C16	Release 5.45: full QA 4 editions (tools/qa/run-parallel.js), bump versionName/versionCode + index.html version + sw.js cache, build signed 7d8b31d2 (verify signer), versioned APK name, phone test on bee81250 (phone-test-safety rules): tab labels at 360 / fold / tablet, hub AR + EN with and without a programme, device back from #/talqin/p and the tools → hub, the one question once, home card ✕, weekly report (move p.week back to test), ✎ sheet + fixed top bars on small screens, «لقّنّي هذه الآية» fits the ayah bar.

Owner to approve: «ترتيب الشاشة الرئيسية» / "Home screen order" (settings row). Still open from C12: adoption from the edit screen («ضمّ لاحق»), calibration «suggest smaller plan» card, setup debt card (debt ≥ 6 at start), «اقرأ الربع n» read-only view. Note: hub/review counts call due units «أرباع» though juz 28–30 units are whole short surahs.
Still pending, each only on the owner's OK: push the local commits (88af689..HEAD on chore/backlog-cleanup); replace the v5.44 APK asset; the Play AAB.
