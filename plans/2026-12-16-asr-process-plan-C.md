# خطة C: تشغيل موديل التسميع في عملية مستقلة (`:asr`): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**الحالة:** خطة احتياطية فقط (قرار المالك 2026-12-16: A الآن، وC خطة احتياطية). **لا تُنفَّذ** إلا إذا تحقق شرط التفعيل أدناه، ثم يوافق المالك صراحةً.

**Goal:** تعود ذاكرة موديل التسميع (نحو 300 MB native) إلى النظام **كاملةً وفورًا** عند الخمول، دون أن يبطؤ التسميع أثناء الاستخدام.

**Architecture:** ينتقل `OrtSession` ومعه `session.run` فقط إلى `AsrService`، وهي bound service تعمل في عملية مستقلة `android:process=":asr"`. يبقى في العملية الرئيسية كل ما عدا ذلك: الميكروفون، والـ features، والـ greedy text decoding، والـ Ctc، والـ donations. تُرسَل الـ features إلى الخدمة عبر `SharedMemory` (API 27+) و`Messenger`، وتعود log-probs بالطريقة نفسها. عند الخمول تفكّ العملية الرئيسية الارتباط (unbind)، فتقتل الخدمة عمليتها، ويستعيد النظام الذاكرة كلها في الحال. على API أقل من 27 يبقى المسار الحالي داخل العملية كما هو.

**Tech Stack:** Java 8 source level، Android SDK (`Service`, `Messenger`, `SharedMemory`)، ONNX Runtime 1.22 Java، والبناء بـ `build-win.py` (بلا Gradle).

**Spec:** [play-2027-02-requirements.md](play-2027-02-requirements.md)، وفيه قياسات الهاتف وجدول A/B لخيارات ORT.

## شرط التفعيل (متى نفتح هذه الخطة)
- تُظهر Android vitals › Memory للتطبيق «لوح» قيمة P90 فوق العتبة (أو علامة bad behavior) لعملية `com.lawh.quran` في أي حالة (foreground/background/cached)، **أو**
- يبقى أقل من 6 أسابيع على 2027-02-15 والبيانات ما زالت غير متاحة، ويقرر المالك التنفيذ احتياطًا.

## Global Constraints
- لا يتغير أي شيء في الدقة: الموديل نفسه وخيارات ORT نفسها (`ALL_OPT`، و`setIntraOpNumThreads(min(4, cores))`، وarena مفعّل). جدول A/B أثبت أن تغيير الخيارات يبطئ التسميع.
- **ميزانية الـ latency** (هاتف M2007J3SY، الفاتحة مرتين من سماعات الكمبيوتر، 3 جولات): partial median ≤ **127 ms** (الخط الأساسي 122)، وfinal p90 ≤ **350 ms** (الخط الأساسي 319). إذا تجاوزها التنفيذ تُلغى الخطة ونبقى على A.
- العودة إلى التطبيق قبل 60 ثانية من الخمول لا تعيد تحميل الموديل (`IDLE_RELEASE_MS = 60000`، الثابت الموجود في NvAsr).
- مكتبات ORT الـ native تبقى داخل الـ APK/AAB (سياسة Play تمنع تنزيل native code)، والعملية الجديدة تحمّلها من المكان نفسه.
- Play build ‏minSdk 24 وGitHub ‏minSdk 21: المسار البعيد يعمل فقط حين `Build.VERSION.SDK_INT >= 27`، وما دون ذلك يبقى المسار المحلي الحالي.
- حجم الحزمة: features حتى 30 ثانية تساوي 80×3001 float ≈ 0.96 MB، وlog-probs حتى ~1.5 MB. هذا يتجاوز حد Binder ‏(1 MB)، **لذلك SharedMemory إلزامي، ولا Bundle arrays**.
- كل نص UI جديد (لا يُتوقع أي نص) يكون بالفصحى مع ترجمة إنجليزية في i18n.js.

## Review Focus
1. **قتل عملية `:asr` أثناء التسميع** (بسبب LMK أو crash): يجب أن تصل إلى الصفحة `state:error:load …` أو تعيد العملية الرئيسية الربط وتكمل، وألا يتجمد زر الميكروفون في حالة busy. ← اختبار في Task 3.
2. **ضغط زر التسميع ثم الإيقاف بسرعة** قبل اكتمال الربط (bind): يجب ألا تبقى الخدمة مربوطة، وألا يُفتح الميكروفون بعد stop. ← Task 3.
3. **تحديث الموديل** (Settings › Downloads › `reload()`): يجب أن تُحمَّل الملفات الجديدة في الجلسة التالية داخل `:asr`. ← Task 3.
4. **trim أو الخروج أثناء decode جارٍ:** لا native crash. يُفكّ الارتباط بعد عودة الرد أو انتهاء مهلته. ← Task 2.
5. **API 24–26 (Play) و21–26 (GitHub):** المسار المحلي يعمل كما هو اليوم. ← Task 4 (اختبار على محاكي Phone_API35 مع فرض المسار المحلي بمفتاح اختبار، إضافة إلى مراجعة الكود).

---

### Task 1: `AsrEngine` interface + `LocalEngine` (نقل بلا تغيير في السلوك)

**Files:**
- Create: `android/src/com/quran/karim/AsrEngine.java`
- Create: `android/src/com/quran/karim/LocalEngine.java`
- Modify: `android/src/com/quran/karim/NvAsr.java` (`load()`, `decode()`, `release()`, `shutdown()`)

**Interfaces:**
- Produces:
  - `interface AsrEngine { void ensureLoaded(File model) throws Exception; float[][] run(float[] feats, int nMel, int T) throws Exception; void release(); }`. ‏`run` يعيد `lp[0]` بالشكل `[frames][vocab]`.
  - `final class LocalEngine implements AsrEngine`، وتحمل اليوم `OrtEnvironment`/`OrtSession`/`SessionOptions` كما هي في NvAsr.java:360-369.
- NvAsr يحتفظ بالحقل `private AsrEngine engine` ويستدعي `engine.run(x, NM, T)` بدل `session.run`. الـ argmax والنص و`lastLp` تبقى في NvAsr.

- [ ] **Step 1:** انقل إنشاء الجلسة وتشغيلها إلى `LocalEngine` دون تغيير الخيارات. وأبقِ `tables()` و`vocab` في NvAsr (هي لا تحتاج الجلسة).
- [ ] **Step 2:** البناء: `.venv\Scripts\python.exe -I build-win.py` مع `APK_SUFFIX=-c1`. المتوقع: سطر `quran-karim-v<ver>-c1.apk … bytes`.
- [ ] **Step 3: التحقق على الهاتف** بسكربت Task 4 (`asr-bench.sh base`). المتوقع: partial median ضمن ±5 ms من 122، وذروة anon+swap ≈ 357 MB (لا تغيير، فهذا refactor فقط).
- [ ] **Step 4:** Commit: `refactor(asr): AsrEngine + LocalEngine, no behaviour change`.

### Task 2: `AsrService` في `:asr` + `RemoteEngine` عبر SharedMemory

**Files:**
- Create: `android/src/com/quran/karim/AsrService.java`
- Create: `android/src/com/quran/karim/RemoteEngine.java`
- Modify: `android/AndroidManifest.xml`، بإضافة `<service android:name=".AsrService" android:process=":asr" android:exported="false" />` بجوار RadioService (السطر 65).

**Interfaces:**
- Consumes: `AsrEngine` و`LocalEngine` من Task 1. الخدمة نفسها تستخدم `LocalEngine` داخل عمليتها.
- Produces:
  - رسائل `Messenger`: `MSG_LOAD=1` (arg: مسار الموديل String)، و`MSG_RUN=2` (`SharedMemory` features + `nMel` + `T` + `seq`)، و`MSG_RELEASE=3`. الردود: `MSG_LOADED=11` (أو `MSG_ERROR=19` مع النص)، و`MSG_RESULT=12` (`SharedMemory` lp + `frames` + `vocab` + `seq`).
  - `final class RemoteEngine implements AsrEngine`: ‏`ensureLoaded` تربط الخدمة (`bindService(…, BIND_AUTO_CREATE | BIND_IMPORTANT)`) وتنتظر `MSG_LOADED` لمدة أقصاها **10 s**. أما `run` فيعمل متزامنًا على الـ worker (`work`) وينتظر `MSG_RESULT` بـ timeout **3 s**، ويرمي استثناءً عند تجاوزه.
  - `RemoteEngine.release()` تفكّ الارتباط (unbind). وفي الخدمة `onUnbind` تغلق الجلسة ثم تستدعي `stopSelf(); android.os.Process.killProcess(android.os.Process.myPid())`. **هذا القتل هو جوهر الخطة: الذاكرة تعود في الحال.**
- يقرر NvAsr المسار في `load()`: `engine = Build.VERSION.SDK_INT >= 27 ? new RemoteEngine(act) : new LocalEngine();`.

- [ ] **Step 1:** اكتب `AsrService`: ‏`Handler` على `HandlerThread` واحد. هذا يحافظ على علّة اليوم: كل عمليات الجلسة متسلسلة، فلا يُغلق موديل تحت decode جارٍ.
- [ ] **Step 2:** اكتب `RemoteEngine`: الكتابة إلى `SharedMemory.create("asrIn", bytes)` ثم `mapReadWrite().asFloatBuffer().put(feats)`. تُعاد مخازن SharedMemory استخدامها حسب السعة (تُكبَّر فقط عند الحاجة) حتى لا تُنشأ في كل decode.
- [ ] **Step 3:** ‏`release()` في NvAsr (الموجودة من A) تستدعي `engine.release()` على الـ worker، مع الحارس `if (on) return;` نفسه.
- [ ] **Step 4:** البناء (`APK_SUFFIX=-c2`) ثم التثبيت. فحص: `adb shell ps -A | grep com.quran.karim:asr` يظهر عملية `:asr` بعد الضغط على الميكروفون، ويختفي خلال ≤ 65 s من الخروج إلى الخلفية.
- [ ] **Step 5:** Commit: `feat(asr): run the model in its own :asr process (API 27+)`.

### Task 3: الأخطاء ودورة الحياة (Review Focus 1–4)

**Files:**
- Modify: `RemoteEngine.java`, `NvAsr.java`

**Interfaces:**
- Consumes: Task 2.
- Produces: `RemoteEngine` تسجّل `IBinder.DeathRecipient`. عند موت `:asr` أثناء التسميع تعيد الربط مرة واحدة (أقصى 10 s). إذا فشلت يصل `tell("", "state:error:load asr process")`، وهي نفس صيغة الخطأ الحالية في NvAsr.java:137.

- [ ] **Step 1 (Focus 1):** أثناء التسميع نفّذ: `adb shell kill $(adb shell pidof com.quran.karim:asr)`. المتوقع: التسميع يستأنف خلال ≤ 2 s (إعادة ربط)، وإن لم يستأنف تظهر رسالة الخطأ ولا يبقى الزر في حالة busy. سجّل ذلك عبر `adb logcat -s QKAsr`.
- [ ] **Step 2 (Focus 2):** ضغطتان على الميكروفون متتاليتان في أقل من 300 ms (تشغيل ثم إيقاف). المتوقع بعد 2 s: لا يوجد `source client` للحزمة في `dumpsys audio`، و`:asr` تختفي بعد المهلة.
- [ ] **Step 3 (Focus 3):** استدعاء `NvBridge.reload()` من صفحة الإعدادات (أو بـ CDP على build debuggable)، ثم تسميع. المتوقع: سطر `MSG_LOAD` جديد في logcat.
- [ ] **Step 4 (Focus 4):** أثناء decode جارٍ نفّذ: `adb shell am send-trim-memory com.quran.karim COMPLETE`. المتوقع: لا native crash (`adb logcat -b crash` فارغ)، ويحدث unbind بعد الرد.
- [ ] **Step 5:** Commit: `fix(asr): :asr death, quick stop, reload, trim during decode`.

### Task 4: القياس والقبول + سكربت دائم

**Files:**
- Create: `tools/qa/asr-bench.sh`، وهو سكربت اليوم مجمّعًا: قواعد أمان الهاتف (mCallState=0 + mCurrentFocus قبل كل نقرة)، وتشغيل `fatiha2.wav` من سماعات الكمبيوتر، وقراءة RssAnon/VmSwap لكل عملية (الرئيسية و`:asr`)، وإحصاء decode ms.
- Modify: `android/src/com/quran/karim/NvAsr.java`: سجل `QKAsr` (load ms، وdecode ms) يُفعَّل فقط حين `SystemProperties debug.qk.asrlog=1` (بديل دائم ومطفأ افتراضيًا لسطور QKMEM-TEST التي حُذفت).
- Modify: `tools/qa/features.json`, `tools/qa/qa-items.json`، ثم `node tools/qa/qa_render.js` (فحص جديد: «ذاكرة التسميع بعد الخمول»).

**Interfaces:**
- `bash tools/qa/asr-bench.sh <label>` يطبع: `[label] load=… partial med=… p90=… | final med=… p90=… | main anon+swap asr=… bg65=… | :asr alive_after_65s=yes/no`.

- [ ] **Step 1:** شغّل السكربت 3 جولات على `-c1` (الخط الأساسي) و3 على `-c3`.
- [ ] **Step 2 (القبول):** يُقبل التنفيذ فقط إذا تحقق كل ما يلي: partial median ≤ 127 ms، وfinal p90 ≤ 350 ms، والعملية الرئيسية بعد 65 s في الخلفية ≤ **120 MB** anon+swap، و`:asr` غير موجودة. **إذا فشل أي بند يُلغى C ونبقى على A.**
- [ ] **Step 3 (Focus 5):** على محاكي Phone_API35 مع `setprop debug.qk.asrlocal 1` (مفتاح اختبار يفرض `LocalEngine`): يفتح التطبيق ويعمل `ready()` دون crash. ملاحظة: التسميع نفسه لا يعمل على x86_64، فيُكتفى بفحص المسار.
- [ ] **Step 4:** QA كامل (`tools/qa/run-parallel.js` + `data.py`) وقائمة الهاتف (phone-checklist) لكل features التسميع: الحفظ، والتسميع، والبحث الصوتي، واختبار الميكروفون، والتبرع بالصوت.
- [ ] **Step 5:** Commit + push، ثم APK بإصدار جديد (signer 7d8b31d2)، ثم AAB **دون رفع إلى Play إلا بموافقة المالك**.

## التكلفة والمخاطر (للمالك)
- الجهد: نحو يوم عمل (Tasks 1–3) ونصف يوم قياس وQA.
- **المكسب:** العملية الرئيسية تبقى نحو 100–120 MB دائمًا. ذاكرة الموديل (~300 MB) تُحسب على عملية `:asr` فقط أثناء التسميع، ثم تعود كلها بعد دقيقة من الخمول.
- **الكلفة على المستخدم:** أول تسميع بعد خمول أطول من دقيقة يكلّف ~1.2–1.6 s للتحميل، وهي الكلفة نفسها في A اليوم، ويضاف إليها بدء عملية (~100–300 ms، يُقاس في Task 4).
- **الخطر الأكبر:** زيادة الـ latency بسبب IPC. المتوقع أقل من 1 ms (نسخ ~1 MB في SharedMemory)، لكن شرط القبول في Task 4 يحسم ذلك.
