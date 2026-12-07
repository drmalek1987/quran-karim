# Session prompt — hifz programme 5.47, continue from C26a

Paste into a new session: «اقرا plans/session-prompt-547b.md ونفّذه»

1. Restate the 9 session rules first (memory session-start-rules), before any tool call.
2. Read the tail of `progress.md` (2026-12-07) + `plans/plan-547.md` (plan, owner decisions, C26 split) and the deliberation doc
   https://claude.ai/artifact/3SFg641jj6pygzJrERVAut (Claude Docs tools, never web-fetch): the sections «خطة 5.47», «قرارات المالك»,
   C24/C25 reasoning, «مراجعة اختبار المتشابهات». Query new comments under body node 8b7393f2-b88a first.
3. State on 2026-12-07 (branch chore/backlog-cleanup, local only, NOT pushed):
   - 685e1e6 merge of release/5.46 · 4642ccf plan · 808d3c9 C24 (sard engine + weak queue in hzprog.js, hzprog 70/0) ·
     ec46151 C25 (review station = sard + 3 weak + adoption + mutDue; debt = weak overflow; weakResult from hzRecord0) ·
     5ff6664 C25b (today's ward p.w excluded from the same-day sard). UI «برنامج الحفظ» 166/0, C25 6/0, registry OK.
   - Owner decisions: mastery 80 pass / 90 leaves weak list (2 different days); diagnostic = 4 places per declared juz' + mutashabihat pairs,
     max 40 questions over 1–2 sessions, some «hear a passage, continue the next ayah»; before the diagnostic ends sard = one quarter (≈5 pages);
     mutashabihat tests (diagnostic, periodic, existing showMutashTest, hzMut station): no surah name before the answer, every 2 choices must
     differ by a letter/word in the shown part (extend the part or drop/swap the pair), colour the difference after the answer (supersedes 5.43 «no highlight»).
   - 5.46 is released (v5.46 on drmalek1987/quran-karim-builds, versionCode 94, installed on bee81250). No Play AAB until the programme is final.
4. Next (each checkpoint: goal check, reasoning result in the doc, qk-dev effort low, own review, `node tools/qa/impact.js <base> --run`
   (~20 min, run in background), one commit, Resume line):
   a. C26a — shared mutashabihat question renderer used by showMutashTest (app.js ~6658) and hzMut/hzMutQ (~8375) with the 3 owner rules; mutBuild (~6590) keeps building.
      Ask the owner only if «no surah name beside the answers» needs another reading (my reading: nothing before the answer, source in the result line).
   b. C26b — pure diagnostic engine in hzprog.js (sample plan with injected RNG, mastery per juz', speed from hist ts, sard amount from daily time, first weak list → wk).
   c. C26c — diagnostic UI in the majlis + results screen.
   d. C27 periodic test + reminders (syncAlarms app.js ~5110, endDate hzprog.js ~265); C28 fail flow (lockNew, retest after 2 different days);
      C29 rebuild C22 placement on the diagnostic (keep goal step / juz' grid / ¼ default; C22c patch plans/wip-c22c-paused.patch superseded);
      C30 registry + full QA run-parallel (4 editions, ~45 min, no build/emulator meanwhile) + bump 5.47 + signed build 7d8b31d2 + phone test.
5. Open: phone test of 5.46 on bee81250 still needs the owner to unlock (phone-test-safety). Push of chore/backlog-cleanup waits for the owner's OK.
6. Leave alone: modified plans/sprint6-shots/, store/fg-options/, plans/hifz-c22-shots/ pngs, untracked HANDOFF.md, build-src/, .claude/launch.json, plans/hifz-c16-shots/.
   `git checkout tools/qa/ui-results.json` after every ui.js run (regenerated noise).
7. Lessons: impact.js compares to a base commit (against HEAD after a commit it runs nothing); delegate to qk-dev with a full spec and review the diff yourself;
   todayStr() is not zero-padded (engine needs a day number); the full impact run takes ~20 min — run in background.
