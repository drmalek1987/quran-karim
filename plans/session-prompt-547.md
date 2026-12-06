# Session prompt — hifz programme 5.47 (round 7 redesign)

Paste into a new session: «اقرا plans/session-prompt-547.md ونفّذه»

1. Restate the 9 session rules first (memory session-start-rules), before any tool call.
2. Read the last section of `progress.md` (2026-12-05/06) and its Resume line, and the deliberation doc
   https://claude.ai/artifact/3SFg641jj6pygzJrERVAut (Claude Docs: read with the docs tools, never web-fetch):
   round 7 + «قرار المايسترو (الجولة ٧)». Read new doc comments first (query utterances under the body node 8b7393f2-b88a, afterSeq 53).
3. State on 2026-12-06:
   - 5.46 RELEASED: release v5.46 on drmalek1987/quran-karim-builds (APK md5 f8bf0b22…, sha256 4e600edf…, signer 7d8b31d2),
     branch release/5.46 (C17–C21 + dark-mode neutral shadows), installed on bee81250 (versionCode 94). No Play AAB until the programme is final.
   - chore/backlog-cleanup (pushed, head 48c7eb3) also has C22 + C22b (goal question, juz' grid, ¼-page default, placement-by-adoption) — NOT released, deferred to 5.47.
   - C22c (daily time for «أثبّت») is superseded by round 7: patch kept at plans/wip-c22c-paused.patch + git stash «C22c WIP paused». Do not apply it blindly.
   - Release bump commit 70dd891 (version 5.46 + QA-history) is only on release/5.46: merge release/5.46 into chore/backlog-cleanup first.
4. Owner decisions (round 7, final):
   - Review = sard (mushaf order, fixed daily amount, restart at the end) in EVERY review system of the majlis; the current schedule (hzRecord / hifzAyat) is kept only to find weak places, which repeat outside the cycle until they pass the mastery level.
   - One-time diagnostic test at the start: random sample per declared juz' + mutashabihat, over the first 1–2 sessions, framed «نتعرّف على حفظك»; outputs mastery per juz', recitation speed, daily sard amount fitting the user's time, first weak list.
   - Periodic test after each juz' memorised or review cycle: cumulative, random, capped sample (about half from the last juz', the rest spread), with mutashabihat; reminder a week and a day before; must pass before new continues.
   - Failing: new stops (lockNew); sessions = sard + the failed places; retest when each failed place passes the mastery level on two different days (no fixed count, at least 2 sessions).
5. Next:
   a. Phone test of 5.46 on bee81250 (phone-test-safety: call state + focus before each tap, CDP only on a debuggable copy, snapshot/restore localStorage, reinstall the release APK after) — needs the owner to unlock the phone.
   b. Merge release/5.46 into chore/backlog-cleanup.
   c. Write the 5.47 plan (checkpoints C24+ : sard engine + weak-place queue in hzprog.js with tests; diagnostic test; periodic tests + reminders (syncAlarms) + lockNew on fail; rebuild C22 placement on the diagnostic, keep the goal step / juz' grid / ¼ default; registry + release 5.47). Each checkpoint: goal check, reasoning result in the doc (precedent file:line, what it changed or limited), qk-dev, Opus review, impact --run against the checkpoint's base commit, one commit, Resume line. Owner approves the plan in the doc before any code.
6. Leave alone: modified plans/sprint6-shots/, store/fg-options/, untracked HANDOFF.md, build-src/, .claude/launch.json, plans/hifz-c22-shots/ local changes.
7. Lessons from this session: impact.js compares to a base commit (`node tools/qa/impact.js <base> --run`) — against HEAD after a commit it runs nothing; the build always outputs 70,233,667 bytes, so check md5 + aapt2 versionName + code markers, not size; the impeccable CLI has no narrow ignore for dark-glow / side-tab.
