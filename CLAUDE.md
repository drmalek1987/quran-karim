# CLAUDE.md – Quran Karim app

Guide for Claude Code (or any developer) working in this repo. Requirements are in `SRS.md`, user-facing notes in `README.md`.

## What this is
An offline Quran reader for Android (and an iOS port in progress). The app is a plain HTML/CSS/JS web app in `web/`
wrapped by a tiny native Android shell in `android/` (WebView + Java bridges). No Gradle, no framework, no bundler.

## Layout
- `web/` – the whole UI. `app.js` (main app, router `#/...`, editions `EDS`, player, hifz, khatma), `asr.js` (on-device
  recitation recogniser, onnxruntime-web), `azkar.js`, `i18n.js`, `style.css`, `sw.js` (service worker for the web build;
  bump its cache name `quran-vNN` every release), `quran-data.js` (generated, do not edit), `books/` (tafsir/i'rab/dictionaries),
  `editions/<id>.js` (per-edition page/ayah-box data). Page images (`web/editions/<id>/`, `web/pages/`, `web/tjpages/`) are NOT in git.
- `android/` – `AndroidManifest.xml` (versionName/versionCode live here), `src/com/quran/karim/*.java`:
  `MainActivity` (WebView, back handling, edge-to-edge), `EdStore` (downloads + serves edition zips), `AudioCache`
  (caches everyayah.com audio), `QiblaBridge`, `AppBridge` (clipboard, haptics, share), `NvAsr` (native NVIDIA FastConformer
  via ONNX Runtime), `ReciteBridge`/`SpeechBridge` (mic), `Alarms`/`AlarmReceiver` (adhan), `QuranWidget`/`PrayerWidget`.
  `res/raw/adhan_*.ogg` are the adhan sounds; `libs/` holds onnxruntime + brotli jars; `jniLibs/arm64-v8a` holds the ONNX
  Runtime `.so` files, packaged in the APK/AAB since 5.21 (Google Play forbids downloaded native code; the model packs are data only).
- `data/` – source texts (Uthmani text, search text, page maps, ayah rects). `tools/make_data.py` builds `web/quran-data.js`.
- `tools/` – generators and QA: `kfgqpc/` (King Fahd pages from QPC V2 fonts), `shamarly/`, `kfold/`, `page_geometry/`
  (ayah boxes on scans, tajweed layers), `make_books.py`, `make_tajweed*.py`, `asr/` (model training/export kit for a GPU PC,
  `asr/gpu/*.bat`), `qa/` (`data.py`, `ui.js` Playwright).
- `store/` – Google Play listing, privacy policy, graphics, review notes. `plans/`, `BACKLOG.md`, `IDEAS-*.md` – planning.
- `.claude/skills/run-quran-karim` – skill that drives the web UI in headless Chromium. `.claude/skills/qk-impact` – change impact + QA registry.
- iOS (Capacitor 8) lives on branch `claude/project-thread-jfulu4`: `capacitor.config.json`, `package.json`,
  `web/ios/ed-bridge.js` (EdBridge via JSZip + Filesystem), `ios-native/`, `.github/workflows/ios-simulator.yml`.

## Data that is not in git (branch `editions` of github.com/drmalek1987/quran-karim)
Zips the app downloads at runtime: `kfgqpc.zip` (King Fahd, default), `kfold.zip` (older King Fahd print), `shamarly.zip`,
`harmain.zip` (Dar Misr scans, permission in writing 2026-12-16; in the Play build since 5.52), `asrnv.zip`+`asrnvp.zip` (NVIDIA ASR model + ORT
native libs), `asrrt.zip` (onnxruntime-web), `asrbase*/asrft*` (older Whisper packs, unused). Unzip one inside `web/` to run
that edition locally (paths inside are relative to `web/`).

## Build (Linux / WSL, no Gradle)
```
sudo apt-get install aapt apksigner zipalign dalvik-exchange python3 python3-pil zip openjdk-17-jdk
keytool -genkeypair -keystore debug.keystore -alias androiddebugkey -storepass android -keypass android \
        -keyalg RSA -validity 10000 -dname "CN=Android Debug"
ANDROID_JAR=/path/to/android-34/android.jar bash build.sh     # -> build/quran-karim-vX.Y.apk
PLAY=1 ... bash build.sh && bash build-aab.sh                  # Play bundle; needs keys/upload.jks + keys/upload-key.txt (your own)
```
- android-34 `android.jar` is required for 4.6+ (the ONNX code). Run from a normal local disk (the JVM fails on network mounts).
- APK file name always carries the version: `quran-karim-<versionName>.apk`.
- APKs are PRIVATE: upload them only to the releases of the private repo `drmalek1987/quran-karim-builds`
  (`gh release create vX.Y quran-karim-vX.Y.apk -R drmalek1987/quran-karim-builds --target main`). Never attach an APK/AAB to a
  release of the public repo `quran-karim` (it must stay public: the app downloads editions/models from its `editions` branch and
  GitHub Pages serves the privacy policy from `docs/`).
- Release checklist: bump `versionName`/`versionCode` in the manifest, the static version text in `web/index.html`
  («حول التطبيق»), and the cache name in `web/sw.js`.
  Play update prompt: from 5.43 the Play build asks Google Play itself (In-App Updates, `android/src-play/PlayUpdate.java`,
  Play Core AARs fetched + SHA-256-pinned by `build-win.py` when `PLAY=1`), so nothing is done by hand after a release.
  `version.json` on the `editions` branch only serves Play installs of 5.42 and older: update it ONE last time when 5.43 is
  live on Play (`play.code` 91 / `play.name` 5.43), then leave it.
- Web build: serve `web/` with any static server (`python3 -m http.server -d web`).

## Build on Windows (no WSL)
`build-win.py` is the Windows port of `build.sh` (SDK build-tools aapt2/d8/zipalign/apksigner + JDK 17, zipping in Python):
```
uv venv .venv --python 3.11 && uv pip install --python .venv\Scripts\python.exe brotli
.venv\Scripts\python.exe -I build-win.py            # -> quran-karim-vX.Y.apk; PLAY=1 for the Play build
```
- Finds `ANDROID_HOME` (default `%LOCALAPPDATA%\Android\Sdk`), build-tools 36.0.0 (`BUILD_TOOLS=`), and android-34 or the
  newest installed platform jar (android-37 works). Creates `debug.keystore` on first run.
- The `W zip: WARNING: header mismatch` lines while aligning are harmless (the APK verifies).
- Play bundle: `$env:PLAY="1"` then `build-win.py` then `build-aab-win.py` → `quran-karim-v<ver>-play.aab` (bundletool pinned + SHA-256
  checked into `tools/bin/`, signed with `keys/upload.jks`, alias `upload`, password from `QK_UPLOAD_PASS` or `keys/upload-key.txt`).
  `PLAY=1` builds application id **com.lawh.quran** with minSdk 24 (Play automatic protection rejects 21; GitHub build keeps 21, `MIN_SDK=` overrides) (Play name «لوح - حفظ وتسميع القرآن»; the Java package stays com.quran.karim via
  aapt2 --rename-manifest-package, ShareProvider authority = <appId>.share); the GitHub build stays com.quran.karim. Since 5.50 the adhan recordings and tanwir stay in, and since 5.52 the Haramain edition too (Dar Misr's written permission 2026-12-16, `store/licences-status.md`): default `PLAY_KEEP=adhan,tanwir,harmain`; `PLAY_KEEP=""` drops all three. Darwish's i'rab/balagha is in NO build since 5.59 (GitHub, Play or DIAG): its publisher refused on 2026-12-27; `REFUSED_BOOKS` in `build-win.py` stops a build that packs it again. The hifz programme «مجلسك» stays hidden on Play (`majlis` not in the default -> NO_MAJLIS). Check a Play build with `QK_WEB=build/assets/web node tools/qa/play-restore.js`. Upload steps:
  `store/PLAY-UPLOAD-GUIDE.md`, policy audit: `plans/play-store-plan.md`.
- Emulator: use the `Phone_API35` AVD (API 35 google_apis x86_64, 4 GB RAM, swiftshader GPU):
  `emulator -avd Phone_API35 -no-snapshot`, then `adb install -r --no-incremental quran-karim-vX.Y.apk`. The API 37 AVDs on
  this PC are unstable (surfaceflinger aborts in GoldfishMapper and restarts system_server; installs fail with "Broken pipe").
  If `sdkmanager` drops the connection, fetch the image zip from dl.google.com with `curl -C -` and unpack it under
  `system-images\android-35\google_apis\`.

## QA
`python3 tools/qa/data.py web` (data checks) and `ED=kfgqpc|kfold|shamarly|harmain node tools/qa/ui.js` (Playwright UI checks,
needs the edition unzipped in `web/`). There is no emulator in CI; phone testing is manual.

QA system (data + scripts, skill `.claude/skills/qk-impact`): `tools/qa/features.json` (feature registry with code anchors),
`tools/qa/qa-items.json` (the checklist, ISO 25010 + Play), `tools/qa/impact.js`, `tools/qa/qa_render.js`. `QA-checklist.md` and
`plans/qa-checklist.html` are generated (do not edit); release history lives in `QA-history.md`. A new feature or check also gets an
entry in both JSON files in the same change.
```
node tools/qa/impact.js [--run] [--deep]   # after editing: affected features, ui.js groups, phone items (--run runs only those groups)
node tools/qa/impact.js --check-registry   # before a release: every anchor / group still exists
node tools/qa/qa_render.js                 # regenerate QA-checklist.md + plans/qa-checklist.html
```
`ui.js` accepts several groups: `ONLY="a|b"`.

## Local model delegation (optional, saves Claude tokens)
If this Claude Code session happens to be linked to the author's own PC (device bridge) and an LM Studio local server
is reachable at `http://127.0.0.1:1234` (OpenAI-compatible API, model id `qwen3.5-4b` — supports vision, tool-use,
reasoning), prefer delegating small, mechanical sub-tasks to it instead of doing them yourself, to save tokens in this
session: reformatting/translating text, summarizing long log or build output, boilerplate scaffolding, quick
classification, simple data munging. Check reachability first (e.g. `GET /v1/models`) and silently fall back to doing
the task yourself if it's unreachable or the result looks wrong — never block on it. Do not delegate anything that
needs deep repo context, touches the Quran text/licensing rules below, or is a final code change you haven't reviewed
yourself; you own correctness either way.

## Conventions
- UI text is Arabic, RTL. Keep it offline-first: nothing may need the network except audio, edition/model downloads, and the
  opt-in voice donation upload.
- Settings and state live in `localStorage` keys prefixed `q.` (per edition: `q.lastPage.<id>`).
- Never commit signing keys, keystores, APK/AAB files, page images, or tokens (`.gitignore` covers these). HF tokens for the
  GPU kit live only in `hf_token.txt` on the training PC.
- Quran text must stay letter-identical to the verified source (quranenc Uthmani = KFGQPC Hafs v13); never OCR.
- Licences: KFGQPC fonts (free in software), quran-json CC BY-SA 4.0, tajweed data CC BY 4.0, OpenITI CC BY-NC-SA 4.0,
  NVIDIA FastConformer CC BY 4.0. The Haramain/Dar Misr scans need publisher permission before any store release.

## How to make changes (analogical reasoning)
For any new feature, refactor, or non-trivial bug fix, use the `analogical-reasoning` skill: cite the precedent
(`file:line`), state why it works, list what not to copy, then implement. Skip it for one-line/cosmetic changes.
Typical precedents in this repo:
- New screen/route → an existing `#/...` route in `web/app.js`; new strings → `web/i18n.js`; new setting → a `q.` key.
- New edition / downloadable pack → an existing entry in `EDS` (`web/app.js`) + `EdStore.java`.
- New native capability → an existing bridge (`AppBridge`, `QiblaBridge`) registered in `MainActivity.java`.
- New data generator → `tools/make_books.py` / `tools/make_data.py`; QA → `tools/qa/`.
