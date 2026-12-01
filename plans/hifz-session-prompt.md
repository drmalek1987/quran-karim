# #32 Hifz programme — resume prompt (Phase 3 from C5)

Paste into a new session (working dir `D:\Quran App\quran-karim`):

---
Continue task #32 «برنامج الحفظ», Phase 3, from checkpoint **C5**. The user approved the design and the prototype, and C1–C4 are done and committed locally (branch `chore/backlog-cleanup`, not pushed).

**Read first:** `progress.md` (last section and its Resume line), `plans/hifz-program-design.html` (2.2–2.7 rules and data model, section 3 C5–C9), and `plans/hifz-inventory.md`.

**What exists:**
- **C1:** `web/hzprog.js` is the pure rules engine (`window.HZP`). Its tests are `tools/qa/hzprog_test.js` (32/0). Page data comes from `window.ED_KFGQPC.p`, never `Q.p`.
- **C2:** `tqSteps(root,s,a,b,N,opt)` in `web/app.js`, extracted from `showTalqin`. The simple talqin must stay identical; check it with an HTML diff of `.ht.tq`, ignoring the `.hz-seg` switch.
- **C3:** the switch (`q.tqMode`), the `#/talqin/p` route, `need("hzp")`, the setup (5 questions, summary, voice check, mic tips `q.hzTips`), and the majlis home. All of it is in the app.js section `// ---------- #32 برنامج الحفظ ----------`.
- **C4:** stations 2 and 3.
  - Recitation uses tqSteps' strict voice mode.
  - A portion that crosses surahs is split into one piece per surah, with one combined score.
  - The flow is: hzRecord(rev false, memo, sp), then HZP.reciteResult. There are 3 attempts, read-by-sight between attempts, and objections of max 2 (HZP.objection, which re-records).
  - The ui.js group «برنامج الحفظ» has 22 checks.

**Open items carried to C5:**
- `HZP.endMajlis` is not called yet, so `cur` does not advance.
- The home line «الورد n من N» drops by one after a pass, because `hzKnown` includes today's ayat. Compute N from the plan.
- Objections only apply to the last piece of a multi-piece attempt.
- Gate, noNew and reviewOnly days are still read-only.

**Next checkpoints:**
- **C5:** station 4 (review with the plan budget via hzWard, plus mutDue) and station 5 (3 mutash questions with the «mine» scope, skipped when pairs < 3), endMajlis with cur advancing, and the N fix.
- **C6:** the time rules: missed days and the gate (hzWardPlan way "r"), half portion, auto-pause, noNew, break, edit, mastery cooldown.
- **C7:** 5 badges in BADGES and q.rewards.got, sheikh praise, and the reminder in syncAlarms.
- **C8:** features.json and qa-items.json, full QA on 4 editions (run-parallel), matrix, open-time measurement.
- **C9:** build 5.44, signer 7d8b31d2, phone test; release only on the user's OK.

**Rules:**
- Work in Egyptian Arabic and English.
- Do a goal check and analogical reasoning (shown to the user) before each checkpoint.
- Run qk-impact after edits. Write فصحى plus checked EN for every string.
- In Arabic, use «،» instead of «·» next to Arabic-Indic digits, because «·» reads as zero.
- Opus plans and reviews; qk-dev (Sonnet) implements.
- Make a local commit per checkpoint, containing only the hifz files. Other sessions have unrelated changes in the tree; `tools/qa/ui-results.json` is generated.
- Never push or release without the user's OK.

**Tests:**
- PowerShell: `$env:NODE_PATH="$(npm root -g)"; $env:ED='kfgqpc'; $env:ONLY='برنامج الحفظ|نسخة 5.17 (Sprint C)'; node tools/qa/ui.js`
- i18n_scan needs `NODE_PATH=$(npm root -g)\@playwright\test\node_modules`. The baseline is MISSING 1125.
---
