# #32 Hifz programme — resume prompt (Phase 3, session 1 of 4: C10 + C11, 2026-12-04)

Paste into a new session (working dir `D:\Quran App\quran-karim`, branch `chore/backlog-cleanup`):

---
Continue task #32 «برنامج الحفظ»: start **Phase 3 (implementation), session 1: C10 + C11**. Phase 1 (design) and Phase 2
(prototype, P2.1–P2.5) are finished, and the owner approved the prototype with comments, which are already applied.
Reply in mixed Egyptian Arabic + English.

**Rules:**
- **Who does what:** Opus plans and reviews (effort low); qk-dev implements; qk-scout does lookups; qk-qa runs checks.
  Re-check doubtful cheap-model output with a stronger model.
- **Every checkpoint:** goal check (say it + write it in `progress.md`), then `node tools/qa/impact.js` (qk-impact), then
  analogical reasoning (precedent `file:line`, invariant, what not to copy; show it before the first edit), then implement,
  then `node tools/qa/impact.js --run`, then one local commit with only our files, then a Resume line, then a usage check
  (stop at 90%; context ≥300k → back up and continue in a new session).
- **Strings:** every new/changed UI string in فصحى Arabic + checked English in `web/i18n.js`, per `plans/sprint6-glossary.html`
  and the strings in the prototype pages (`data-en` attributes are the approved English).
- **Commits:** never stage other sessions' files (`store/`, `plans/sprint6-shots/`, `tools/qa/ui-results.json`, `build-src/`,
  `tools/asr/eval/`, `tools/asr/gpu/*.bak*`, `HANDOFF.md`, `plans/swap-scratch/`). Never push or release without the owner's OK.

**Read first (source of truth):**
1. The last sections of `progress.md` and their Resume line.
2. `plans/hifz-deliberation-3-structure.html` **§5** (the unified plan, C10–C16 table) and **4.2–4.9**.
3. `plans/hifz-program-design-v2.html` **2.1** (change table A–M vs 5.44), **2.11** (recite screen, cue = 4 words,
   «ذكِّرني» = 1 wrong word, 3rd ends the attempt in the programme), **2.12** (daily time, calibration, excuse day,
   «الجديد يتنفس» option ج).
4. The approved prototype `plans/hifz-proto/index.html` (+ the 5 pages): it is the UI reference for C12–C14. Owner decisions
   are the «✓ القرار» lines there.

**Owner decisions from the prototype round (P2.5) that change the engine/UI spec:**
- «ذكِّرني» everywhere (never «فكّرني»); EN "Remind me".
- Q3 third option is «الوقت المخصّص» with chips 10/15/20/30/45/60 + «مخصّص» (15–180 min, step 15).
- Plan length can be entered in **days / weeks / months** (unit switch); store it as days.
- No «نظرًا» wording; failed review → «أعد قراءته، وغدًا نحاول.» + «اقرأ الربع n»; 3rd «ذكِّرني» → «أعد قراءة الورد.» + «اقرأ الورد».
- Gate: «إن لم تجتز: مجلس اليوم سيكون مراجعة فقط، وغدًا ستكون محاولة جديدة.»
- «الجديد يتنفس» why-line: «في المجالس الثلاثة الأخيرة احتاجت مراجعتك وقتًا أطول من وقتها المخصّص.»
- Majlis header: one «⋯» menu (Pause the programme / Edit the plan) instead of two buttons.
- Home with hifz focus: today's session card first, «متابعة القراءة» a compact row under it.
- Tab bar: 5 tabs, labels shown under all icons; hifz tab icon = eyeoff. Talqin tile text «اسمع وردّد».
- Weekly report heading «هذا ملخّص أسبوعك يا بُنيّ:» / "Here is a summary of your week, my child:"; share text starts
  «التقرير الأسبوعي في لوْح:»; no explanatory hint in the share sheet.
- Tablet: docks and sheets limited to the 600px content column.

**This session (deliberation 3 §5):**

| CP | Content | Who | Check |
|---|---|---|---|
| C10 | Engine in `web/hzprog.js`: scope/adopt, instalments, revFail, first majlis, gate carry-over, «ذكِّرني» counting (1 wrong word), daily time + custom minutes + calibration + excuse day + new amount («الجديد يتنفس»), plan length in days, migration to v3. | Opus plans, qk-dev implements | a unit test per new row; the old suite stays 35/0 |
| C11 | Deferred writes for `hzRecord` (`day.pend`). | qk-dev, then Opus review | one interruption = one lp; closing the app never loses the attempt |

C10 and C11 may run together (different files). Then **stop** and report; the next sessions are (C12+C12b), (C12c+C13+C14),
(C15+C16, build 5.45 signed 7d8b31d2 + phone test).

**Still pending, each only on the owner's OK:** push the local commits (`88af689`..HEAD on `chore/backlog-cleanup`);
replace the v5.44 APK asset on `drmalek1987/quran-karim-builds` (md5 `fc9f827a…`); the Play AAB.
Local backup of this work: `D:\Quran App\backups\hifz-phase2-proto-2026-12-04.zip` + `.bundle`.
