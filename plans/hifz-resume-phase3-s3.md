# #32 Hifz programme — resume prompt (Phase 3, session 3: C12b + C12c, written 2026-12-04)

Paste into a new session (working dir `D:\Quran App\quran-karim`, branch `chore/backlog-cleanup`):

---
Continue task #32 «برنامج الحفظ»: **Phase 3, session 3: C12b (+ C12c if usage allows)**. Session 2 is done: C12 (programme UI
on the v3 engine, local commit `ac94af0`; progress `0f80fd0`). Tests at the end of C12: hzprog 54/0, impact --run 14 groups
TOTAL 209 FAIL 0 («برنامج الحفظ» 79/0), registry OK, i18n_scan no new gaps. Reply in mixed Egyptian Arabic + English.

**Rules:**
- **Who does what:** Opus plans and reviews (effort low); qk-dev implements; qk-scout does lookups; qk-qa runs checks.
  Re-check doubtful cheap-model output with a stronger model.
- **Every checkpoint:** goal check (say it + write it in `progress.md`), then `node tools/qa/impact.js` (qk-impact), then
  analogical reasoning (precedent `file:line`, invariant, what not to copy; show it before the first edit), then implement,
  then `node tools/qa/impact.js --run`, then one local commit with only our files, then a Resume line, then a usage check
  (stop at 90%; context ≥300k → back up and continue in a new session).
- **Usage pacing:** each C12 part cost ~350k subagent tokens and ~35% of the 5-hour window. Check `get_usage` BEFORE starting
  a checkpoint: start one only if the 5-hour window is ≤ 50%; otherwise stop at the clean checkpoint and report.
- **Strings:** every new/changed UI string in فصحى Arabic + checked English in `web/i18n.js` (same convention as C12: `put()`
  for static strings, `hzEn()` inline for sentences with numbers), per `plans/sprint6-glossary.html` and the prototype pages
  (`data-en` = approved English). «ذكِّرني» / "Remind me" everywhere (never «فكّرني»); no «نظرًا» wording.
- **Commits:** never stage other sessions' files (`store/`, `plans/sprint6-shots/`, `tools/qa/ui-results.json`, `build-src/`,
  `tools/asr/eval/`, `tools/asr/gpu/*.bak*`, `HANDOFF.md`, `plans/swap-scratch/`, `.claude/launch.json`). Restore
  `tools/qa/ui-results.json` with `git checkout` after test runs. Keep files LF (check before commit). Never push or release
  without the owner's OK.
- C12b and C12c both edit `web/app.js` → run them one after the other, never in parallel.

**Read first (source of truth):**
- The last section of `progress.md` (2026-12-04 C12) and its Resume line + "C12 skipped (later)".
- `plans/hifz-deliberation-3-structure.html` §5 (C12b, C12c rows), §4.6 (data model: `q.hzProg.on`).
- `plans/hifz-program-design-v2.html` 2.11 (recite screen + mushaf mode).
- Approved prototype `plans/hifz-proto/p22-majlis.html` (+ `index.html` «✓ القرار» lines): copy strings, not CSS tokens.
- What C12 added in `web/app.js` (grep by name): `hzOpenDay(p, keep)`, `hzInstWard`, `hzRevList`/`hzRevDone`,
  `hzGtDone`/`hzGtOnObject`, `hzPendSet`/`hzPendFlush`, `hzRecord(o.d)`, `hzLap`/`hzTs`, `hzReqCard`, `hzRemind`,
  `tqSteps` opts `cue`/`remind` (strict only), `hzMetric`, `hzWhy`.

**This session:**

| CP | Content | Who | Check |
|---|---|---|---|
| C12b | Recite (and talqin) on the mushaf page from the majlis: toggle «في المجلس \| على صفحة المصحف» per recite station, saved in `q.hzProg.on`; the user's current edition, mask only on the piece's ayat, context ayat visible; 3 anti-lost guards (fixed bar «مجلس الحفظ · المقطع n من N · رجوع», device back → majlis, home card «أكمل المقطع n من N»); the result goes back to the majlis through the same pend/verdict path (`hzPendSet`, `reviewResult`, gate verdict); cue and «ذكِّرني» work there too. Precedents: `hifzToggle` (~2534), mask (~1512), mushaf test (~2673), `hifzFollow` (~2749) — grep, line numbers moved. | qk-dev, then Opus review | qk-impact on mushaf + hifz groups; pixel diff of the mushaf outside the programme (must be identical); screenshots `plans/hifz-c12b-shots/` (360 + 800, light/dark, AR/EN); ui.js new checks per guard |
| C12c | Per §5 C12c row (simple talqin changes that C12 deliberately left untouched). Read the row first; plan from it. | qk-dev, then Opus review | impact --run 0 FAIL; simple talqin ui.js checks |

**Open notes from C12 (decide when relevant):**
- `p.sumEn` is only written in English sessions (`T()` exists only there): any reader (hub, weekly report) must fall back to `p.sum`.
- Empty review counts as passed (so lockNew cannot stay locked with nothing due) — owner may want to confirm.
- Programme review now lists in-scope units only; out-of-scope due units stay in the plain review.
- Skipped in C12, still to place: adoption from the edit screen («ضمّ لاحق»), calibration «suggest smaller plan» card
  (prototype 5C), setup debt card (debt ≥ 6 at start), «اقرأ الربع n» opens a read-only view (not the full talqin read step).
- C12 screenshots: only 4 of 40 in `plans/hifz-c12-shots/` were looked at; glance at the rest (fixed header/bottom nav
  appearing mid-image is a fullPage-screenshot artefact, not a bug).

Then stop and report. Next sessions: (C13 + C14), then (C15 + C16: features/qa-items, full QA 4 editions,
build 5.45 signed 7d8b31d2 + phone test).

**Still pending, each only on the owner's OK:** push the local commits (`88af689..HEAD` on `chore/backlog-cleanup`); replace
the v5.44 APK asset on `drmalek1987/quran-karim-builds` (md5 fc9f827a…); the Play AAB.
---
