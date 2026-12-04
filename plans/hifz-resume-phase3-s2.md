# #32 Hifz programme — resume prompt (Phase 3, session 2 of 4: C12 + C12b, written 2026-12-04)

Paste into a new session (working dir `D:\Quran App\quran-karim`, branch `chore/backlog-cleanup`):

---
Continue task #32 «برنامج الحفظ»: **Phase 3, session 2: C12 + C12b**. Session 1 is done: C10 (engine v3 in `web/hzprog.js`,
hzprog 54/0) and C11 (deferred `hzRecord` via `day.pend` in `web/app.js`, impact --run 154/0), local commit `b70cb1f`.
Reply in mixed Egyptian Arabic + English.

**Rules:**
- **Who does what:** Opus plans and reviews (effort low); qk-dev implements; qk-scout does lookups; qk-qa runs checks.
  Re-check doubtful cheap-model output with a stronger model.
- **Every checkpoint:** goal check (say it + write it in `progress.md`), then `node tools/qa/impact.js` (qk-impact), then
  analogical reasoning (precedent `file:line`, invariant, what not to copy; show it before the first edit), then implement,
  then `node tools/qa/impact.js --run`, then one local commit with only our files, then a Resume line, then a usage check
  (stop at 90%; context ≥300k → back up and continue in a new session).
- **Strings:** every new/changed UI string in فصحى Arabic + checked English in `web/i18n.js`, per `plans/sprint6-glossary.html`
  and the prototype pages (`data-en` attributes are the approved English). «ذكِّرني» / "Remind me" everywhere (never «فكّرني»);
  no «نظرًا» wording.
- **Commits:** never stage other sessions' files (`store/`, `plans/sprint6-shots/`, `tools/qa/ui-results.json`, `build-src/`,
  `tools/asr/eval/`, `tools/asr/gpu/*.bak*`, `HANDOFF.md`, `plans/swap-scratch/`). Never push or release without the owner's OK.
- C12 and C12b both edit `web/app.js` → run them **one after the other**, not in parallel.

**Read first (source of truth):**
1. The last section of `progress.md` (2026-12-04 C10/C11) and its Resume line + "Notes for C12".
2. `plans/hifz-deliberation-3-structure.html` §4.3 (adoption rules), §4.6 (data model), §4.8 (strings), §5 (C12, C12b rows).
3. `plans/hifz-program-design-v2.html` 2.1 rows A–K, 2.4 (rules table), 2.11 (recite screen + mushaf mode), 2.12 (time).
4. The approved prototype `plans/hifz-proto/p22-setup.html` and `p22-majlis.html` (+ `index.html` «✓ القرار» lines): the UI
   reference. Copy their strings, not their CSS tokens blindly (use `web/style.css` variables).
5. The engine API: header of `web/hzprog.js` and the "v3 …" tests in `tools/qa/hzprog_test.js` (exports: migrate, timePlan,
   minOk, estMinutes, effWard, stpMax, revBudget, scopeDebt, inScope, adopt, unadopt, adoptToday, adoptResult, instOpen,
   reviewResult, setFast, remind, REMIND_MAX, excuse, weekDue, weekDone; create(cfg,pg,today,old), end(prog,today), calc "days").

**This session:**

| CP | Content | Who | Check |
|---|---|---|---|
| C12 | Programme UI on the v3 engine: switch `hzOpenDay` to `info.debt = HZP.scopeDebt(p, due)` (then remove the legacy noNew path in the app); `HZP.migrate` on load; setup Q3 third option «الوقت المخصّص» (chips 10/15/20/30/45/60 + «مخصّص» 15–180 step 15) and plan length in days/weeks/months (stored as days); summary «المجلس نحو # دقيقة»; adoption card («لا الآن» default / «اختر أجزاء» / «نعم، كله», adoption length in majalis) + adopted units «قيد التثبيت» 2/session inside the review station; instalment order (review first, ¼ page opens only if the whole review passes) + `reviewResult`; locked/step-down «لماذا؟» lines (the approved «الجديد يتنفس» why-line); single metric «x من y وجهًا» in the header; opening cue (first 4 words, first attempt of review/gate pieces, not scored); request card (2px accent frame, 1.25× name, «سورة · من–إلى · المقطع n من N · صفحة p»); «ذكِّرني» in rec/rev/gate (1 wrong word each, 3rd ends the attempt: rec → «أعد قراءة الورد.» + «اقرأ الورد»; failed review → «أعد قراءته، وغدًا نحاول.» + «اقرأ الربع n»); gate text «إن لم تجتز: مجلس اليوم سيكون مراجعة فقط، وغدًا ستكون محاولة جديدة.» + excuse button «كان عندي عذر»; header «⋯» menu (Pause the programme / Edit the plan); `endMajlis` summary gets `revOver` + `ts` (station times, idle >2 min not counted); `q.hzProg.sum` written at majlis end; fast toggle in Edit while debt ≥ 6; end-plan sentence about the 7-day carried gate and `q.hzProgOld` passed to `create`. | qk-dev | screenshots `plans/hifz-c12-shots/` (360 + 800, light/dark, AR/EN), `tools/qa/i18n_scan` no new gaps, simple talqin unchanged until C12c, ui.js «برنامج الحفظ» + new checks per rule |
| C12b | Recite (and talqin) on the mushaf page from the majlis: toggle «في المجلس \| على صفحة المصحف» per recite station, saved in `q.hzProg.on`; user's current edition, mask only on the piece's ayat, context ayat visible; 3 anti-lost guards (fixed bar «مجلس الحفظ · المقطع n من N · رجوع», device back → majlis, home card «أكمل المقطع n من N»); result goes back to the majlis through the same pend/verdict path. Precedents: hifzToggle (~2534), mask (~1512), mushaf test (~2673), hifzFollow (~2749) — grep, line numbers moved. | qk-dev, then Opus review | qk-impact on mushaf + hifz groups, pixel diff of the mushaf outside the programme (must be identical) |

**Open notes from session 1 (decide in C12):**
- A pend flushed on a later day is stamped with that day (`hzRecord` uses `todayStr()`; `pend.d` is stored but unused) — consider an optional `o.d`.
- Gate: an objection on the last piece is ignored after the verdict (pre-existing) — fix it with the pend path if cheap.
- `dayPlan` v3 needs its returned prog saved before `reviewResult`; use `instWard` (¼) on `inst` days.

Then **stop** and report. Next sessions: (C12c + C13 + C14), then (C15 + C16: features/qa-items, full QA 4 editions, build 5.45
signed 7d8b31d2 + phone test).

**Still pending, each only on the owner's OK:** push the local commits (`88af689`..HEAD on `chore/backlog-cleanup`);
replace the v5.44 APK asset on `drmalek1987/quran-karim-builds` (md5 `fc9f827a…`); the Play AAB.
