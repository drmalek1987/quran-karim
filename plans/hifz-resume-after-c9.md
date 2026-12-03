# #32 Hifz programme — resume prompt (after C9, 2026-12-03)

Paste into a new session (working dir `D:\Quran App\quran-karim`):

---
Continue task #32 «برنامج الحفظ» after checkpoint C9. Reply in mixed Egyptian Arabic + English. Same rules as before:
- Show a goal check and the analogical reasoning (precedent file:line, invariant, what not to copy) before each change.
- Run qk-impact after edits.
- Every UI string in فصحى Arabic + checked English in web/i18n.js.
- Opus plans and reviews; qk-dev / qk-scout / qk-qa execute.
- One local commit per step with only our files. Other sessions have unrelated changes in store/, plans/sprint6-shots/ and tools/qa/ui-results.json: never stage them.
- Never push or release without the user's OK.
- Releases are signed 7d8b31d2.
- Check usage between steps.

**Read first:** the last section of `progress.md` and its Resume line, and `plans/phone-results-5.44.html`.

**State:**
- **On GitHub:**
  - C1–C9 are pushed to `main` and `chore/backlog-cleanup` up to `843d4fd`.
  - Release v5.44 on `drmalek1987/quran-karim-builds` holds the PRE-FIX APK (md5 `b48421cd…`).
- **Local, not pushed** (the user said "Not now"):
  - `88af689` fix: `hzWatchModel` no longer redraws the summary when the model is already ready; it wiped the «جرّب» mic-check result on the phone. ui.js check added.
  - `a17de8e` progress.
  - The backup commit (phone test scripts in `tools/qa/phone544/`, this prompt).
- **Fixed release APK:** `quran-karim-v5.44.apk`, md5 `fc9f827a…`, versionCode 92, signer 7d8b31d2. It is in the repo folder and installed on the phone bee81250.
- **Phone test 5.44:** 12/12 automated items pass. Cold start 302/635/1011 ms, the same as the baseline.
- **User's voice items still open** (plans/phone-test-5.44.html): 6, 7, 8, 10, 11, 16. The user's review record had 20 overdue units, so the test day was a no-new day (C6 rule).

**Next, each step only on the user's OK:**
1. Push `88af689`+ to main, and replace the v5.44 asset on quran-karim-builds with the fixed APK. Use `gh release upload v5.44 quran-karim-v5.44.apk --clobber -R drmalek1987/quran-karim-builds`, then verify the size and md5.
2. Collect the user's results for the voice items and fix any failures.
3. Play: `$env:PLAY="1"` → `build-win.py` → `build-aab-win.py` → upload (see `store/PLAY-UPLOAD-GUIDE.md`).

**Phone testing:**
- Use the scripts in `tools/qa/phone544/`:
  - `phone544.js`: full CDP run with no taps and a data snapshot + restore;
  - `probe.js <file>`: one-off JS in the app;
  - `qkstart_phone.py`: cold start.
- Build the test copy with `WebView.setWebContentsDebuggingEnabled(true)` before `new WebView` in MainActivity.java, revert the source right after the build, and keep the release APK aside first: build-win.py overwrites it.
- Before every step check for a call, an alarm and that the app is in front. After the test, reinstall the release and check its md5.
