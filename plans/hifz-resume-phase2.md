# #32 Hifz programme — resume prompt (Phase 2 prototype, 2026-12-03)

Paste into a new session (working dir `D:\Quran App\quran-karim`):

---
Continue task #32 «برنامج الحفظ»: start **Phase 2 (prototype)**. The design (Phase 1) is finished, and the user approved it in the previous session. Reply in mixed Egyptian Arabic + English.

**Rules:**
- **Prototype only:** static HTML pages under `plans/hifz-proto/`. Do not edit `web/`, `android/` or any app code. App code starts in Phase 3, and only after the user's OK on the prototype.
- **Who does what:**
  - Opus plans and reviews (effort low).
  - qk-dev builds the pages.
  - qk-scout does lookups.
  - Re-check any doubtful cheap-model output with a stronger model.
- **Goal check:** before each step, say how it brings us closer to the goals and write it in `progress.md`.
- **Strings:** every UI string in فصحى Arabic + checked English, per `plans/sprint6-glossary.html` and the strings tables in the two design files.
- **Look and fit:**
  - Light + dark, at 360px and tablet width.
  - Use the theme's existing colours and variables from `web/style.css`, with no new colours. The sheikh has no facial features.
  - Use the impeccable skill (critique) for the UI review.
- **Commits:**
  - One local commit per step, with only our files.
  - Other sessions have unrelated changes in `store/`, `plans/sprint6-shots/`, `tools/qa/ui-results.json`, `build-src/` and `tools/asr/eval/`: never stage them.
  - Never push or release without the user's OK.
- **Checkpoints:** write a Resume line in `progress.md` at each one, and check usage between steps.

**Read first (the source of truth):**
1. The last sections of `progress.md` and their Resume line.
2. `plans/hifz-program-design-v2.html`:
   - **2.1**: the complete table of changes against 5.44, rows A–M, each with the round that decided it.
   - **2.11**: the recitation screen: the cue, the request card, «على صفحة المصحف» + 3 anti-lost guards, and «فكّرني» = 1 wrong word.
   - **2.12**: «وقتك اليومي», the 5-minute review page, calibration, the excuse day, and new-amount option **(ج) «الجديد يتنفس»** (the user's choice).
3. `plans/hifz-deliberation-3-structure.html`:
   - **4.2–4.4**: tab boundaries, scope/adoption, 5 tabs, the hub `#/hifz` and the one home card.
   - **4.5**: the wireframes.
   - **4.9**: the simple talqin after the constraint was lifted. Invariants: no commitment, one tap to the reciter, the 3 steps + N. Remove the s|p switch; the range becomes one line + ✎; add «فكّرني», the mushaf toggle and «أضِفه إلى مراجعتي» (≥80, explicit).
   - **§5**: the unified plan.
4. For the current look: `web/style.css`, `showHome` (app.js ~974), `showTalqin` (~6685) and the programme screens (`#/talqin/p`). Use the run-quran-karim skill to screenshot the real app for reference.

**Phase 2 steps (deliberation 3 §5):**

| Step | Content | Size |
|---|---|---|
| P2.1 | UI structure: tab bar with 5 tabs (المصحف، الصلاة، الأذكار، الحفظ، المزيد), the hub `#/hifz`, the home hifz card in its 3 states, and the one question `q.uiFocus`. | M |
| P2.2 | Programme screens: the adoption card, instalment order, the «لماذا؟» line, the single pages metric, the recitation screen (cue, request card, mushaf toggle + guards, «فكّرني»), the time-budget option in Q3 with the minutes summary, the excuse button on the gate screen, and a «الجديد يتنفس» step-down notice. | M |
| P2.2b | Simple talqin, new form: the range line + ✎ sheet, «فكّرني», the mushaf icon, «أضِفه إلى مراجعتي», the one-time invite, no switch. | S |
| P2.3 | Weekly report + share, the carried-over gate, and the «n منها في برنامج الحفظ» line in the review tab. | S |
| P2.4 | Opus review + impeccable critique, then send the user one index page (`plans/hifz-proto/index.html`) that links every screen, with the inline comment buttons (the same script as in the design files: localStorage `delibC:` + «📋 نسخ تعليقاتي»). | S |

Then **stop** and wait for the user's comments or OK for Phase 3 (C10–C16, deliberation 3 §5).

**Still pending, each only on the user's OK** (see `plans/hifz-resume-after-c9.md`):
- Push the local commits (`88af689` onwards).
- Replace the v5.44 APK asset on `drmalek1987/quran-karim-builds` with the fixed APK (md5 `fc9f827a…`).
- Play AAB.
