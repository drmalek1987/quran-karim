package com.quran.karim;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Recitation recognised on the phone by NVIDIA's Arabic FastConformer (CTC, int8), run with ONNX Runtime for Android,
 * exposed as window.NvBridge. The model is the "asrnv" + "asrnvp" download (EdStore), joined once into files/ed/asr/nv.onnx.
 * Speech is cut at pauses; while a piece is being said the words so far come back as window.onRecite(text, "partial"),
 * and the whole piece as onRecite(text, "final") — the same calls as the phone's recogniser (ReciteBridge), so the page
 * follows either the same way. States: onRecite("", "state:busy" | "state:listening" | "state:stopped" | "state:noperm" |
 * "state:error:<why>"). Features as NeMo makes them (and web/asr.js nvFeats): pre-emphasis, 25 ms symmetric Hann in a
 * 512-point FFT every 10 ms, 80 slaney mel bands, log, each band normalised over the piece.
 */
class NvAsr {
    static final int PERMISSION_REQUEST = 79, TEST_PERMISSION_REQUEST = 80;
    private static final int SR = 16000, NF = 512, WIN = 400, HOP = 160, NB = 257, NM = 80;
    private static final int PRE = SR * 3 / 10; private static final double QUIET_END = 0.5;
    // 5.21 VAD: speech blocks raise the room floor 10x more slowly (RISE_SPEECH; it used to climb to the voice mid-ayah and
    // cut it), except after CATCH_BLOCKS speech blocks in a row (a fan/AC switched on: catch up as before). bench.py
    // --frise_sp 0.0005 --quiet 0.5 --fcatch 5, G10b ctc_up: ALL 93.7 -> 97.3, noisy10/5 89.5/82.8 -> 96.8/93.8, last-word wait -0.18 s.
    private static final double RISE_SPEECH = 0.0005; private static final int CATCH_BLOCKS = 50;
    // 5.11 G7: a partial decodes only the audio after the piece's frozen point; once that is longer than FREEZE s, the part
    // up to the quietest 100 ms block of its last 2 s (a breath, below 0.6 x the median level) is decoded once and its text
    // kept. The FINAL piece is decoded whole as before (same verdicts). tools/asr/eval/stream_cut.py, 52 continuous
    // streams: mean partial decode 5.3 -> 3.7 s of audio (p90 10 -> 6 s), finals unchanged (89.5% words right).
    private static final int BLK = SR / 10; private static final double FREEZE = 6.0;
    // 5.36 reading pace (q.asrPace): 0 normal = today's rules exactly; 1 slow = a piece is held through up to SLOW_Q s of quiet
    // and joined with the next one (up to MCAP), then emitted as one final. bench.py speed_post --slowq 2.0 --mcap 30: ALL 97.3 -> 97.8.
    private static final double SLOW_Q = 2.0; private static final int MCAP = SR * 30;
    // Sprint 5b: 2 auto = like slow, but a piece is held only when its own decode is slow (isSlow: under SLOW_WPS words/s). The recorder
    // posts the decode of the piece to the worker thread at its 0.5 s of quiet (a "probe": the same decode the final needs) and keeps
    // recording; the worker answers fast (it emits the final from that decode) or slow (the recorder holds it, as pace 1).
    // Rule = tools/asr/eval/bench.py speed_post (slow_wps 1.0, slowq 2.0, mcap 30): ALL 97.3 -> 97.6, murattal clips touched 1%.
    private static final double SLOW_WPS = 1.0; private static final int CAP12 = SR * 12;
    // 5.55 أ1-ب: a piece cut by force (the 12 s cap) can split a word at its edge. The next piece starts with the last OVL_S of the cut one,
    // and each word is kept by only ONE of the two, by its START time: the cut piece keeps words starting before (its end - SPLIT_S),
    // the next one drops words starting before (OVL_S - SPLIT_S) from its start. Only the text is trimmed; the audio and log-probs stay whole.
    static final double OVL_S = 1.5, SPLIT_S = 1.0, NOCUT = Double.MAX_VALUE;
    private static final int OVL = (int) (SR * OVL_S);   // a multiple of BLK
    // 5.55 أ1-ب short tail: if the reader stops < MINTAIL_S after a forced cut, the next piece (overlap + a little new audio) has no context and
    // garbles the edge words the cut piece handed over. Then the words the cut piece WITHHELD (heldWords, from its own good decode) are used
    // instead, joined to the new words that start after the overlap (+ TAIL_MARGIN_S, so the garbled edge is skipped). Mirror: n2_bench.py short_tail().
    static final double MINTAIL_S = 1.5, TAIL_MARGIN_S = 0.15;
    /** 5.55 أ1-ب short tail: an overlap piece that ends by a pause / mic stop (not another forced cut) with < MINTAIL_S of its own audio after the overlap. */
    static boolean shortTail(boolean ov, boolean forced, int n) { return ov && !forced && n - OVL < (int) (MINTAIL_S * SR); }
    private volatile int pace = 0;
    @JavascriptInterface
    public void setPace(String p) { pace = "slow".equals(p) ? 1 : "auto".equals(p) ? 2 : 0; }
    // pure decision functions (tools/asr/speedbench/AutoParity.java checks them against the Python bench on its pieces)
    static boolean isSlow(String text, double sec) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty()) return false;
        return t.split("\\s+").length / Math.max(0.5, sec - 0.8) < SLOW_WPS;
    }
    /** The last OVL samples of a full piece move to its start (levels too); returns the new length. */
    static int keepTail(float[] seg, float[] be, int len) {
        int from = (len - OVL) / BLK * BLK, fb = from / BLK;
        System.arraycopy(seg, from, seg, 0, len - from);
        System.arraycopy(be, fb, be, 0, be.length - fb); java.util.Arrays.fill(be, be.length - fb, be.length, 0f);
        return len - from;
    }
    /** Seconds of speech in the SPLIT_S before sample `end` of a kept overlap (be = block levels, from block 0). */
    static double tailVoiced(float[] be, int from, int end, double floor) {
        double v = 0, th = Math.max(VMIN, floor * 3);
        for (int b = Math.max(from, end - (int) (SPLIT_S * SR)) / BLK; b < end / BLK && b < be.length; b++) if (be[b] > th) v += BLK / (double) SR;
        return v;
    }
    static boolean canJoin(long gapSamples, long joinedSamples) { return gapSamples <= (long) ((SLOW_Q - QUIET_END) * SR) && joinedSamples <= MCAP; }
    // one probe: the recorder thread reads v (0 pending, 1 fast, 2 slow); cancelled = the recorder gave the piece up (30 s cap, stop)
    private static final class Probe { volatile int v = 0; boolean cancelled = false; }
    // 5.55 أ1-ب short tail: words the last forced-cut final withheld (+ its audio / CTC group, for the page). Written and read only on the `work`
    // thread (single, FIFO: the cut final is queued before any task of the next piece; start() clears them there too).
    private volatile String heldWords = ""; private volatile float[] heldY; private volatile Ctc.Grp heldGrp; private volatile float[][] heldLp;
    private volatile String frozen = "";                                       // the frozen text of the piece being heard (worker thread)
    private final Activity act;
    private final WebView web;
    private final File dir;
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    // 5.58: opens the microphone, one session after another, beside `work` (which may be busy loading the model for 1-2 s)
    private final ExecutorService mics = Executors.newSingleThreadExecutor();
    private volatile boolean on = false, decoding = false;
    // 5.11 phone #16 (reading felt slow; 147 ms per decode of 3.9 s on M2007J3SY): a partial every 0.5 s of new speech
    // instead of 1 s, but never more often than twice the last decode time, so a slow phone is not kept busy.
    // Finals are untouched (same word verdicts).
    private volatile long partMs = 0;
    private OrtEnvironment env;
    private OrtSession session;
    // 2026-12-16 Play memory rule (anon RSS+swap P90): the session (~350 MB native) is closed 60 s after the app is hidden
    // or at once under memory pressure; a reload costs ~1.6 s on M2007J3SY, so a quick trip out and back keeps it.
    // The freed pages go back to the system at the allocator's next activity (trim, return), not at once: see
    // plans/play-2027-02-requirements.md and plan C (plans/2026-12-16-asr-process-plan-C.md) if Play reports too much.
    private static final long IDLE_RELEASE_MS = 60000;
    private final android.os.Handler idle = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable idleRelease = new Runnable() { public void run() { release(); } };
    private String[] vocab;
    private volatile Thread rec;
    private volatile int micId = 0;   // 5.34 #39: the input the reader chose (AudioDeviceInfo id), 0 = the phone decides
    // One number per mic session: a stop() then a quick start() must not let the old recording thread (or a decode
    // queued for it) carry on beside the new one. start/stop bump it; the thread and emit() check theirs.
    private final java.util.concurrent.atomic.AtomicInteger gen = new java.util.concurrent.atomic.AtomicInteger();
    // The session stop() just ended: only its flush final (the piece open when the mic stopped) may still be delivered.
    private volatile int stoppedGen = -1;
    // The last few whole pieces of speech by number: the page names the piece it matched (window.nvSeq is set just
    // before each final onRecite), so a donated clip is the audio of exactly those words even if the reader went on.
    private final java.util.LinkedHashMap<Integer, float[]> finals = new java.util.LinkedHashMap<Integer, float[]>();
    private int seq = 0;
    // P1b: the log-probs of the last final pieces (grouped by letter form), so the page can check its expected words on
    // them (ctc). ctcSetup gets each token's letters from the page's own norm().
    private final java.util.LinkedHashMap<Integer, Ctc.Grp> grps = new java.util.LinkedHashMap<Integer, Ctc.Grp>();
    // 5.58: the first piece of a cold start can be decoded before the page has sent the letter forms (ctcSetup needs the loaded vocab): its raw
    // log-probs wait here and are grouped when the page first asks about it.
    private final java.util.LinkedHashMap<Integer, float[][]> rawLps = new java.util.LinkedHashMap<Integer, float[][]>();
    private volatile Ctc ctc;
    private float[][] lastLp;

    /** The owner's diagnostic log (android/src-diag, DIAG=1 builds only); null in every other build. */
    interface Tap {
        void piece(int seq, float[] y, String text, double dropS, double keepS, int tm, boolean flush);
        void ctc(int seq, String words, String answer);
    }
    static volatile Tap tap;

    NvAsr(Activity a, WebView w) { act = a; web = w; dir = new File(new File(a.getFilesDir(), "ed"), "asr"); }

    private void tell(String text, String kind) { tell(text, kind, ""); }
    private void tell(final String text, final String kind, final String before) {
        act.runOnUiThread(new Runnable() { public void run() {
            web.evaluateJavascript(before + "window.onRecite && onRecite(" + org.json.JSONObject.quote(text) + "," + org.json.JSONObject.quote(kind) + ")", null);
        } });
    }

    @JavascriptInterface
    public boolean ready() { return nativeOk() && new File(dir, "asrnv/vocab.json").exists()
        && (new File(dir, "nv.onnx").exists() || (new File(dir, "asrnv/a.bin").exists() && new File(dir, "asrnvp/b.bin").exists())); }
    private static Boolean nativeFlag;
    /** True when this device can load the packaged ONNX Runtime libraries (arm64 only), checked once. */
    private static synchronized boolean nativeOk() {
        if (nativeFlag == null) {
            try { System.loadLibrary("onnxruntime"); System.loadLibrary("onnxruntime4j_jni"); nativeFlag = Boolean.TRUE; }
            catch (Throwable t) { nativeFlag = Boolean.FALSE; }
        }
        return nativeFlag;
    }

    @JavascriptInterface
    public void start() {
        act.runOnUiThread(new Runnable() { public void run() {
            idle.removeCallbacks(idleRelease);
            // Android 5.x has no runtime permissions (granted at install) and no checkSelfPermission.
            if (android.os.Build.VERSION.SDK_INT >= 23 && act.checkSelfPermission("android.permission.RECORD_AUDIO") != PackageManager.PERMISSION_GRANTED) {
                act.requestPermissions(new String[] { "android.permission.RECORD_AUDIO" }, PERMISSION_REQUEST); return;
            }
            if (on) return;
            on = true;
            final int g = gen.incrementAndGet();
            tell("", "state:busy");
            try {
                // 5.58: the microphone opens now and the model loads meanwhile (it used to open after the load, 1.7 s late on a cold start, and the first
                // words were lost). `work` is FIFO: the load is queued before any decode of this session, and after everything of the last one.
                work.execute(new Runnable() { public void run() {
                    try { load(); } catch (Throwable e) { if (gen.get() == g) { on = false; tell("", "state:error:load " + e.getMessage()); } return; }
                    frozen = ""; heldWords = ""; heldY = null; heldGrp = null; heldLp = null;   // 5.55 أ1-ب: nothing is held across sessions
                } });
                mics.execute(new Runnable() { public void run() { if (on && gen.get() == g) listen(g); } });
            } catch (java.util.concurrent.RejectedExecutionException e) { on = false; }   // the activity is closing
        } });
    }

    /** 5.34 #39: the inputs to choose from, JSON [{id, type, name}] (see MicRoute); [] below Android 6. */
    @JavascriptInterface
    public String mics() { return android.os.Build.VERSION.SDK_INT >= 23 ? MicRoute.list(act) : "[]"; }

    /** The mic for the next recordings (an id from mics()); 0 = automatic. */
    @JavascriptInterface
    public void setMic(int id) { micId = id; }

    // Tells the page about the mic route: window.onMicInfo(kind, text), kind "fallback" (chosen mic gone) or "routed" (what the
    // recorder really got). Not an onRecite state: the page's mic handlers stop on any state they do not know.
    private void micInfo(String kind, String text) {
        final String js = "window.onMicInfo && onMicInfo(" + org.json.JSONObject.quote(kind) + "," + org.json.JSONObject.quote(text) + ")";
        act.runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(js, null); } });
    }

    /**
     * 5.59: how loud a session was, from the 100 ms block levels listen() already has; it takes no part in the cutting or the decoding.
     * Sent once when the session ends as window.onMicInfo("level", json): s / sp = seconds of the blocks heard as speech and their 80th percentile
     * (dBFS), n / p = the same for every block after the first second, q = the quietest 0.3 s of those. The page decides what to say
     * (limits: plans/diag/report559/level_live.py, level_vad.py; checked against them by LevelParity.java there).
     */
    static final class Level {
        private final int[] all = new int[201], sp = new int[201];   // 0.5 dB bins, -100..0
        private int nAll = 0, nSp = 0, i = 0; private double e1 = -1, e2 = -1, q = Double.MAX_VALUE;
        private static int p80(int[] h, int n) { int c = 0, b = 0; for (; b < h.length - 1; b++) { c += h[b]; if (c >= 0.8 * n) break; } return b; }
        private static double r1(double v) { return Math.round(v * 10) / 10.0; }
        /** One block: its rms (0..1) and whether listen() took it as speech. */
        void add(double rms, boolean speech) {
            double e = rms * rms; int b = (int) Math.max(0, Math.min(200, Math.round((10 * Math.log10(e + 1e-10) + 100) * 2)));
            if (speech) { sp[b]++; nSp++; }
            if (i++ < 10) return;   // a recorder can start with a moment of digital silence
            all[b]++; nAll++;
            if (e1 >= 0 && e2 >= 0) q = Math.min(q, (e + e1 + e2) / 3);
            e2 = e1; e1 = e;
        }
        String json() {
            return "{\"s\":" + nSp / 10.0 + ",\"sp\":" + (nSp == 0 ? "null" : String.valueOf(p80(sp, nSp) / 2.0 - 100)) + ",\"n\":" + nAll / 10.0
                + ",\"p\":" + (nAll == 0 ? "null" : String.valueOf(p80(all, nAll) / 2.0 - 100)) + ",\"q\":" + (q == Double.MAX_VALUE ? "null" : String.valueOf(r1(10 * Math.log10(q + 1e-10)))) + "}";
        }
    }

    private volatile boolean testing = false;

    /**
     * 5.34 #39: the mic test (اختبار المايك): 6 s from the chosen mic (id from mics(), 0 = automatic), the same recorder and
     * routing as listen(). The answer comes as window.onMicInfo("testdone", JSON {levels: dBFS per 50 ms, routed: "kind:name",
     * gone: chosen mic missing}) or ("testfail", why); the page scores it (noise = first 2 s, speech = the rest).
     */
    @JavascriptInterface
    public void micTest(final int id) {
        act.runOnUiThread(new Runnable() { public void run() {
            if (android.os.Build.VERSION.SDK_INT >= 23 && act.checkSelfPermission("android.permission.RECORD_AUDIO") != PackageManager.PERMISSION_GRANTED) {
                act.requestPermissions(new String[] { "android.permission.RECORD_AUDIO" }, TEST_PERMISSION_REQUEST); return;
            }
            if (on || testing) { micInfo("testfail", "busy"); return; }
            testing = true;
            new Thread(new Runnable() { public void run() { try { micTestRun(id); } finally { testing = false; } } }).start();
        } });
    }

    private void micTestRun(int id) {
        AudioRecord ar = null; MicRoute route = null;
        try {
            int min = AudioRecord.getMinBufferSize(SR, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            ar = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SR, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, SR));
            if (ar.getState() != AudioRecord.STATE_INITIALIZED) { micInfo("testfail", "init"); return; }
            boolean gone = false;
            if (android.os.Build.VERSION.SDK_INT >= 23) {
                route = new MicRoute(act);
                try { gone = route.open(ar, id) == MicRoute.MISSING; } catch (Exception e) { gone = true; }
            }
            try { RadioService.pause(act); } catch (Throwable ignored) { }   // the radio steps aside for the microphone
            ar.startRecording();
            org.json.JSONArray levels = new org.json.JSONArray();
            short[] blk = new short[SR / 20];
            long end = android.os.SystemClock.elapsedRealtime() + 6000;
            String routed = "";
            while (android.os.SystemClock.elapsedRealtime() < end) {
                int n = ar.read(blk, 0, blk.length);
                if (n < 0) { micInfo("testfail", "read"); return; }
                if (n == 0) continue;
                double e = 0; for (int i = 0; i < n; i++) { double x = blk[i] / 32768.0; e += x * x; }
                levels.put(Math.round(10 * Math.log10(e / n + 1e-10) * 10) / 10.0);
                if (routed.isEmpty() && route != null) routed = MicRoute.routed(ar);   // known once the recorder runs
            }
            org.json.JSONObject o = new org.json.JSONObject();
            o.put("levels", levels); o.put("routed", routed); o.put("gone", gone); o.put("note", route == null ? "" : route.note);
            micInfo("testdone", o.toString());
        } catch (Throwable t) { micInfo("testfail", String.valueOf(t.getMessage()));
        } finally {
            if (ar != null) { try { ar.stop(); } catch (Exception ex) { } ar.release(); }
            if (route != null) route.close();   // the Bluetooth link goes back as soon as the test ends
        }
    }

    @JavascriptInterface
    public void stop() { stoppedGen = gen.get(); on = false; gen.incrementAndGet(); tell("", "state:stopped"); }

    /** The app left the screen: the microphone never stays open behind it. */
    void background() {
        if (on) stop();
        idle.removeCallbacks(idleRelease); idle.postDelayed(idleRelease, IDLE_RELEASE_MS);
    }

    // Back on screen: the model stays loaded.
    void foreground() { idle.removeCallbacks(idleRelease); }

    // TRIM_MEMORY_UI_HIDDEN is deliberately ignored (it comes as soon as the app is hidden; the 60 s delay handles that
    // case); release() itself skips while the mic is on.
    void trim(int level) {
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND
                || level == android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
                || level == android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL) {
            idle.removeCallbacks(idleRelease); release();
        }
    }

    // After a model update (Settings › Downloads) the next start() loads the new files instead of the open session.
    @JavascriptInterface
    public void reload() { release(); }

    private void release() {
        try {
            work.execute(new Runnable() { public void run() {
                if (on) return;
                try { if (session != null) session.close(); } catch (Exception e) { }
                session = null;
                // The native allocator keeps the freed pages (in swap, still counted by Play) until something trims it;
                // `dumpsys meminfo` did (304 -> 69 MB on M2007J3SY): same calls as its app side, heap query then a GC.
                android.os.Debug.getNativeHeapFreeSize();
                Runtime.getRuntime().gc();
            } });
        } catch (java.util.concurrent.RejectedExecutionException e) { }
    }

    /** The mic test asked for the permission: on a yes the page runs the test again. */
    void onTestPermission(int[] r) { micInfo(r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED ? "testretry" : "testfail", "noperm"); }

    void onPermissionResult(int[] r) { if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) start(); else tell("", "state:noperm"); }

    // Training clips, only when the reader turned «ساعد في تحسين التعرّف» on (see Donations). donate2 keeps piece `seq`
    // with the page's label (JSON) and returns "" or why it was not kept; sendDonations lets DonateJob send them.
    @JavascriptInterface
    public String donate2(String meta, int n) {
        float[] y; synchronized (finals) { y = finals.remove(n); }
        return Donations.save(act.getApplicationContext(), y, meta, n);
    }

    @JavascriptInterface
    public String vocab() { return vocab == null ? "[]" : new org.json.JSONArray(java.util.Arrays.asList(vocab)).toString(); }

    @JavascriptInterface
    public boolean ctcSetup(String formsJson) {
        try {
            org.json.JSONArray a = new org.json.JSONArray(formsJson); String[] f = new String[a.length()];
            for (int i = 0; i < f.length; i++) f[i] = a.getString(i);
            ctc = new Ctc(f); return true;
        } catch (Exception e) { return false; }
    }

    private Ctc.Grp grp(Ctc c, int seq) {
        synchronized (grps) {
            Ctc.Grp g = grps.get(seq); float[][] lp = g == null && c != null ? rawLps.remove(seq) : null;
            if (lp != null) { g = c.group(lp); grps.put(seq, g); }
            return g;
        }
    }

    /** Expected words (their letters, JSON array) on final piece seq -> JSON [1 matched | 0 skipped], or "" if unknown. */
    @JavascriptInterface
    public String ctc(int seq, String wordsJson) {
        try {
            Ctc c = ctc; Ctc.Grp g = grp(c, seq);
            if (c == null || g == null) return "";
            org.json.JSONArray a = new org.json.JSONArray(wordsJson); String[] w = new String[a.length()];
            for (int i = 0; i < w.length; i++) w[i] = a.getString(i);
            boolean[] m = c.forced(g, w); StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < m.length; i++) sb.append(i > 0 ? "," : "").append(m[i] ? 1 : 0);
            return sb.append("]").toString();
        } catch (Exception e) { return ""; }
    }

    /** S6: like ctc(), but a skipped word gives its margin (>= 0, log-prob units) instead of 0; matched = -1.
     *  The page shows a skipped word with a small margin as «مش متأكد» instead of red. */
    @JavascriptInterface
    public String ctcM(int seq, String wordsJson) {
        try {
            Ctc c = ctc; Ctc.Grp g = grp(c, seq);
            if (c == null || g == null) return "";
            org.json.JSONArray a = new org.json.JSONArray(wordsJson); String[] w = new String[a.length()];
            for (int i = 0; i < w.length; i++) w[i] = a.getString(i);
            boolean[] m = c.forced(g, w); float best = Float.NaN; StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < m.length; i++) {
                sb.append(i > 0 ? "," : "");
                if (m[i]) { sb.append(-1); continue; }
                if (Float.isNaN(best)) best = c.score(g, w, -1);
                sb.append(Math.round(Math.max(0f, best - c.score(g, w, i)) * 100) / 100f);
            }
            String res = sb.append("]").toString();
            Tap tp = tap; if (tp != null) tp.ctc(seq, wordsJson, res);
            return res;
        } catch (Exception e) { return ""; }
    }

    @JavascriptInterface
    public void sendDonations(boolean mobile) { DonateJob.schedule(act.getApplicationContext(), mobile); }

    @JavascriptInterface
    public String donateStats() { return Donations.stats(act.getApplicationContext()); }

    // Deletes this phone's clips here and on the relay; the answer comes back as window.onDonateForget(ok).
    @JavascriptInterface
    public void forget(final String oldIds) {
        new Thread(new Runnable() { public void run() {
            final boolean ok = Donations.forget(act.getApplicationContext(), oldIds == null ? "" : oldIds);
            act.runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript("window.onDonateForget && onDonateForget(" + ok + ")", null); } });
        } }).start();
    }

    // The session is closed on the worker, after any decode still running (closing it under a running decode can crash natively).
    void shutdown() {
        idle.removeCallbacks(idleRelease);
        on = false; gen.incrementAndGet();
        try {
            work.execute(new Runnable() { public void run() { try { if (session != null) session.close(); } catch (Exception e) { } session = null; } });
        } catch (java.util.concurrent.RejectedExecutionException e) { }
        work.shutdown(); mics.shutdown();
    }

    // The two halves are joined into one file the first time (ONNX Runtime maps it from there), then kept.
    private void load() throws Exception {
        if (session != null) return;
        File model = new File(dir, "nv.onnx"), a = new File(dir, "asrnv/a.bin"), b = new File(dir, "asrnvp/b.bin");
        // 5.8: the parts are deleted after a good join (the model was stored twice, ~132 MB). A new download brings the
        // parts back and they are joined again; an interrupted join keeps the parts, so it re-joins next time.
        boolean parts = a.exists() && b.exists();
        if (!parts && !model.exists()) throw new Exception("model missing");
        // Parts on disk always mean a new download (or a cut join): join again even when the size matches (model v2 = same size).
        if (parts) {
            // 5.16d (pack v3): the old joined model goes first, so an update never holds old + parts + new (~360 MB)
            if (session == null) model.delete();
            File tmp = new File(dir, "nv.onnx.part");
            OutputStream out = new FileOutputStream(tmp);
            byte[] buf = new byte[1 << 16]; int n;
            boolean joined = false;
            try {
                for (File f : new File[] { a, b }) { InputStream in = new FileInputStream(f); try { while ((n = in.read(buf)) > 0) out.write(buf, 0, n); } finally { in.close(); } }
                joined = true;
            } finally { out.close(); if (!joined) tmp.delete(); }   // a full disk: no half model left behind (the parts stay)
            if (!tmp.renameTo(model)) { tmp.delete(); throw new Exception("join"); }
        }
        if (parts && model.length() == a.length() + b.length()) { a.delete(); b.delete(); }
        org.json.JSONArray v = new org.json.JSONArray(read(new File(dir, "asrnv/vocab.json")));
        vocab = new String[v.length()];
        for (int i = 0; i < vocab.length; i++) vocab[i] = v.getString(i);
        // 5.21 (Google Play): the ONNX Runtime native libraries are packaged in the app (lib/arm64-v8a), never downloaded:
        // Play forbids loading native code that does not come from Play. Only the model data is downloaded.
        System.loadLibrary("onnxruntime");
        System.loadLibrary("onnxruntime4j_jni");
        env = OrtEnvironment.getEnvironment();
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        o.setIntraOpNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors())));
        o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
        session = env.createSession(model.getAbsolutePath(), o);
        tables();
    }


    private static String read(File f) throws Exception {
        InputStream in = new FileInputStream(f); java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[8192]; int n;
        try { while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); } finally { in.close(); }
        return bo.toString("UTF-8");
    }

    // The microphone, in 100 ms blocks. A piece of speech starts with the 0.3 s before the voice was heard (so the first
    // letter of a word after a pause is not cut) and ends after 0.5 s of quiet (or at 12 s), so a reciter's pauses and
    // long madd do not split a word; while it goes on, it is decoded about every half second for the words so far, unless the
    // last decode is still running. (Both tuned with tools/asr/eval/bench.py: word verdicts 86.8% -> 94.3% with rAlign.)
    private void listen(final int g) {
        // the last session's thread lets go of the microphone first (it ends within one 100 ms block)
        Thread old = rec;
        if (old != null && old.isAlive()) { try { old.join(2000); } catch (InterruptedException e) { return; } }
        if (!on || gen.get() != g) return;
        int min = AudioRecord.getMinBufferSize(SR, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord ar;
        try { ar = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SR, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, SR * 4)); }   // 2 s: the model may be loading on every core
        catch (Exception e) { micError(g); return; }
        if (ar.getState() != AudioRecord.STATE_INITIALIZED) { ar.release(); micError(g); return; }
        final AudioRecord mic = ar;
        final int pz = pace;   // read once: the pace cannot change in the middle of a session
        final MicRoute route = android.os.Build.VERSION.SDK_INT >= 23 ? new MicRoute(act) : null;   // always closed when the session ends
        if (route != null) {
            try { if (route.open(mic, micId) == MicRoute.MISSING) micInfo("fallback", "id " + micId); else if (micId != 0) micInfo("route", route.note); }
            catch (Exception e) { micInfo("fallback", ""); }   // e.g. no Bluetooth link: record from the phone instead
        }
        rec = new Thread(new Runnable() { public void run() {
            short[] blk = new short[SR / 10];
            float[] seg = new float[pz == 0 ? SR * 12 : MCAP]; int len = 0, lastPartial = 0, frz = 0, heldAt = 0;
            Probe pr = null; boolean held = false, probedQuiet = false, ov = false;   // ov: the piece began with the overlap of a forced cut
             int probeLen = 0, resumeAt = 0, capBase = 0;   // pace 2 (auto)
            float[] be = new float[seg.length / BLK + 1];                                    // each 100 ms block's level in the piece
            float[] pre = new float[PRE]; int preN = 0;                       // the last 0.3 s before speech
            double floor = 0.004, quiet = 0, voiced = 0; int run = 0;      // run: speech blocks in a row
            boolean bad = false; final Level lvl = new Level();
            try {
                try { RadioService.pause(act); } catch (Throwable ignored) { }   // the radio steps aside for the microphone
                mic.startRecording();   // throws when the microphone cannot be taken (inside the try: this is a bare thread)
                tell("", "state:listening");
                if (route != null && micId != 0) micInfo("routed", MicRoute.routed(mic) + " (asked id " + micId + ")");   // so a phone test can see where the sound comes from
                while (on && gen.get() == g) {
                    int n = mic.read(blk, 0, blk.length);
                    if (n < 0) { bad = true; break; }   // the recorder died (ERROR_DEAD_OBJECT...): end, do not spin
                    if (n == 0) continue;
                    double e = 0; for (int i = 0; i < n; i++) { double x = blk[i] / 32768.0; e += x * x; }
                    e = Math.sqrt(e / n);
                    double f0 = floor;
                    floor = e < floor ? e : floor * 0.995 + e * 0.005;   // the room's own level
                    boolean speech = e > Math.max(VMIN, floor * 3);
                    run = speech ? run + 1 : 0; lvl.add(e, speech);
                    if (speech && e >= f0 && run <= CATCH_BLOCKS) floor = f0 * (1 - RISE_SPEECH) + e * RISE_SPEECH;
                    double dt = n / (double) SR;
                    if (speech && len == 0) { System.arraycopy(pre, PRE - preN, seg, 0, preN); len = preN; for (int b = 0; b <= preN / BLK && b < be.length; b++) be[b] = 1f; }
                    if (speech || len > 0) { int k = Math.min(n, seg.length - len); for (int i = 0; i < k; i++) seg[len + i] = blk[i] / 32768f;
                        be[Math.min(be.length - 1, len / BLK)] = (float) e; if (k > 0) be[Math.min(be.length - 1, (len + k - 1) / BLK)] = (float) e; len += k; }
                    { int k = Math.min(n, PRE); System.arraycopy(pre, k, pre, 0, PRE - k);     // always keep the newest PRE samples
                      for (int i = 0; i < k; i++) pre[PRE - k + i] = blk[n - k + i] / 32768f; preN = Math.min(PRE, preN + k); }
                    if (speech) { voiced += dt; quiet = 0; } else if (len > 0) quiet += dt;
                    if (pz == 1) { if (speech) heldAt = 0; else if (len > 0 && quiet > QUIET_END && heldAt == 0) heldAt = len; }   // slow: where the held piece's speech ended
                    if (pz == 2) {   // auto: len/voiced/quiet may be changed here by an answered probe or a new one
                        if (speech && pr != null && resumeAt == 0) resumeAt = Math.max(probeLen, len - n - PRE);   // speech came back while the probe runs
                        if (pr != null && pr.v != 0) {   // answered
                            if (pr.v == 2) { held = true; heldAt = resumeAt == 0 ? probeLen : 0; pr = null; }
                            else {   // fast: the worker emitted seg[0..probeLen] itself; go on with what came after it, if speech did
                                int from = resumeAt / BLK * BLK, ovl = resumeAt > 0 ? Math.max(0, probeLen - from) : 0; pr = null; held = false; heldAt = 0; lastPartial = 0; frz = 0; capBase = 0; probedQuiet = false; resumeAt = 0; ov = ovl > 0;
                                if (from > 0 && from < len) {
                                    System.arraycopy(seg, from, seg, 0, len - from); len -= from; voiced = Math.min(voiced, (len - ovl) / (double) SR);   // the kept overlap alone is not voice
                                    int fb = from / BLK; System.arraycopy(be, fb, be, 0, be.length - fb); java.util.Arrays.fill(be, be.length - fb, be.length, 0f);
                                    if (ovl > 0) voiced += tailVoiced(be, 0, ovl, floor);   // 5.55 أ1-ب: same for a fast cap probe (the probe piece dropped the last SPLIT_S)
                                } else { if (ovl > 0) flushHeldLater(g, false); len = 0; quiet = 0; voiced = 0; ov = false; }   // 5.55 أ1-ب: held words must never be lost
                            }
                        }
                        if (speech && held) heldAt = 0;   // speech came back inside the held quiet: the piece now goes on (as pace 1), never cut at the old end
                        if (len > 0 && pr == null) {
                            if (!speech && quiet > QUIET_END && !probedQuiet) {      // the piece's own 0.5 s of quiet
                                probedQuiet = true;
                                if (voiced > 0.3) { probeLen = len; resumeAt = 0; capBase = len; pr = launchProbe(seg, len, g, ov ? OVL_S - SPLIT_S : 0, NOCUT, shortTail(ov, false, len) ? 2 : 0); }
                                else { if (ov) flushHeldLater(g, false); len = 0; ov = false; lastPartial = 0; quiet = 0; voiced = 0; frz = 0; heldAt = 0; held = false; probedQuiet = false; }
                            } else if (speech && len < seg.length && len - capBase >= CAP12) {   // 12 s of speech in a row: where pace 0 cuts the piece
                                probeLen = len; resumeAt = len - OVL; capBase = len; pr = launchProbe(seg, len, g, ov ? OVL_S - SPLIT_S : 0, len / (double) SR - SPLIT_S, 0);   // a fast answer keeps the last OVL (5.55 أ1-ب)
                            }
                        }
                        if (speech) probedQuiet = false;
                        if (len >= seg.length && pr != null) { synchronized (pr) { if (pr.v == 0) pr.cancelled = true; } pr = null; }
                    }
                    boolean end = len > 0 && (pz == 2 ? (len >= seg.length || (pr == null && held && quiet > SLOW_Q))
                                                      : (quiet > (pz == 1 ? SLOW_Q : QUIET_END) || len >= seg.length));
                    if (end) {
                        final int full = len; final boolean forced = len >= seg.length && quiet <= QUIET_END;   // cut by length, not by quiet
                        if (voiced > 0.3) { final float[] y = java.util.Arrays.copyOf(seg, pz != 0 && heldAt > 0 ? heldAt : len);
                            final double dr = ov ? OVL_S - SPLIT_S : 0, kp = forced ? y.length / (double) SR - SPLIT_S : NOCUT;
                            final int tm = shortTail(ov, forced, y.length) ? 2 : 0;   // 5.55 أ1-ب short tail
                            work.execute(new Runnable() { public void run() { emit(y, "final", g, false, null, 0, dr, kp, tm); } }); }
                        else if (ov) flushHeldLater(g, false);   // 5.55 أ1-ب: the piece after a forced cut is not emitted: its predecessor's withheld words still are
                        len = 0; lastPartial = 0; quiet = 0; voiced = 0; frz = 0; heldAt = 0; held = false; probedQuiet = false; resumeAt = 0; capBase = 0;
                        ov = forced;
                        if (forced) {   // 5.55 أ1-ب: the cut piece dropped the words after the split point, so THIS piece owns them: its speech there counts as voiced
                            len = keepTail(seg, be, full);   // (a reader who stops right after the cut still gets them at the quiet end / mic stop); the overlap before the split alone never makes a piece
                            voiced += tailVoiced(be, 0, len, floor);
                        }
                    } else if (len - lastPartial >= Math.max(SR / 2, partMs * 2 * SR / 1000) && voiced > 0.5 && !decoding && pr == null) {
                        lastPartial = len; decoding = true;
                        final int cut = freezeAt(be, frz, len);
                        final float[] y = java.util.Arrays.copyOfRange(seg, frz, cut > 0 ? cut : len); final int fz0 = frz;
                        if (cut > 0) frz = cut;
                        final double dr = ov ? Math.max(0, OVL_S - SPLIT_S - fz0 / (double) SR) : 0;   // y starts at fz0 in the piece
                        final int tm = ov && fz0 == 0 && cut <= 0 && len - OVL < (int) (MINTAIL_S * SR) ? 1 : 0;   // 5.55 أ1-ب: might still be a short tail
                        work.execute(new Runnable() { public void run() { emit(y, cut > 0 ? "freeze" : "partial", g, false, null, 0, dr, NOCUT, tm); } });
                    }
                }
            } catch (Throwable t) { bad = !(t instanceof java.util.concurrent.RejectedExecutionException);   // rejected = the activity is closing
            } finally { try { mic.stop(); } catch (Exception ex) { } mic.release(); if (route != null) route.close(); }
            micInfo("level", lvl.json());   // 5.59
            // The mic stopped mid-piece: judge what was heard instead of dropping it (same 0.3 s voiced threshold as a normal end).
            int s0 = 0;   // pace 2: a probe that already answered fast emitted seg[0..probeLen]; only what came after it is left to flush
            if (pz == 2 && pr != null) synchronized (pr) { if (pr.v == 0) pr.cancelled = true; else if (pr.v == 1) s0 = resumeAt == 0 ? len : resumeAt / BLK * BLK; }
            if (!bad && len > s0 && voiced > 0.3 && (s0 == 0 || len - s0 > SR * 3 / 10)) {
                final float[] y = java.util.Arrays.copyOfRange(seg, s0, pz != 0 && heldAt > s0 ? heldAt : len);
                final double dr = s0 > 0 ? (resumeAt > 0 && probeLen > s0 ? OVL_S - SPLIT_S : 0) : (ov ? OVL_S - SPLIT_S : 0);   // s0 > 0 after a fast cap probe: seg[s0..] IS the overlap
                final int tm = shortTail(s0 > 0 ? (resumeAt > 0 && probeLen > s0) : ov, false, y.length) ? 2 : 0;   // 5.55 أ1-ب short tail
                try { work.execute(new Runnable() { public void run() { emit(y, "final", g, true, null, 0, dr, NOCUT, tm); } }); } catch (java.util.concurrent.RejectedExecutionException e) { }
            }
            if (!bad) flushHeldLater(g, true);   // 5.55 أ1-ب: after the last final; a no-op when the final above already used / replaced the held words
            if (bad) micError(g);
        } });
        rec.start();
    }

    // Pace 2: decode seg[0..n] on the worker thread. Fast (or empty): emit it as the final from this same decode. Slow: only tell the recorder.
    private Probe launchProbe(float[] seg, int n, final int g, final double dropS, final double keepS, final int tm) {
        final float[] y = java.util.Arrays.copyOf(seg, n); final Probe p = new Probe();
        try { work.execute(new Runnable() { public void run() {
            String t; long ms;
            try {
                if (!live(g, false)) { p.v = 1; return; }
                long t0 = android.os.SystemClock.elapsedRealtime(); t = decode(louder(y), dropS, keepS, tm); ms = android.os.SystemClock.elapsedRealtime() - t0;
            } catch (Throwable e) { if (live(g, false)) tell("", "state:error:run " + e.getMessage()); p.v = 1; return; }
            boolean slow = isSlow(t, y.length / (double) SR);
            synchronized (p) { if (p.cancelled) return; p.v = slow ? 2 : 1; }
            if (!slow) emit(y, "final", g, false, t, ms, dropS, keepS, tm);   // text is given: dropS / keepS / tm here only tell emit how it was trimmed (withheld words, donation)
        } }); } catch (java.util.concurrent.RejectedExecutionException e) { p.v = 1; }
        return p;
    }

    // 5.55 أ1-ب short tail: queue (behind the previous final: the executor is FIFO) the emit of any words still withheld, as a final of their own.
    private void flushHeldLater(final int g, final boolean flush) {
        try { work.execute(new Runnable() { public void run() { flushHeld(g, flush); } }); } catch (java.util.concurrent.RejectedExecutionException e) { }
    }
    private void flushHeld(int g, boolean flush) {
        try {
            if (!live(g, flush)) return;
            String h = heldWords; float[] y = heldY; Ctc.Grp gr = heldGrp; float[][] lp = heldLp;
            heldWords = ""; heldY = null; heldGrp = null; heldLp = null;
            if (h.length() == 0 || y == null) return;
            frozen = "";
            int n = addFinal(null, gr, lp);   // CTC group only: the cut piece's audio holds 12 s of words, not just these, so it is never a training clip
            if (live(g, flush)) tell(h, "final", "window.nvSeq=" + n + ";");   // no decode of its own: nvMs / nvLen stay those of the cut final
        } catch (Throwable e) { if (live(g, flush)) tell("", "state:error:run " + e.getMessage()); }
    }

    private void micError(int g) { if (gen.get() == g) { on = false; decoding = false; tell("", "state:error:mic"); } }

    // Where to freeze the piece for partials (a sample index), or -1: see FREEZE.
    private static int freezeAt(float[] be, int frz, int len) {
        if (len - frz <= FREEZE * SR) return -1;
        int nb = Math.min(be.length, len / BLK), f0 = frz / BLK, w0 = Math.max(f0 + 1, nb - 20), w1 = nb - 2;
        if (w1 <= w0 || nb - f0 < 3) return -1;
        int best = w0; for (int i = w0; i < w1; i++) if (be[i] < be[best]) best = i;
        float[] m = java.util.Arrays.copyOfRange(be, f0, nb); java.util.Arrays.sort(m);
        return be[best] < 0.6f * m[m.length / 2] ? (best + 1) * BLK : -1;
    }

    // Still the session to answer? A flush passes after stop() (this exact session just stopped, no newer start since).
    private boolean live(int g, boolean flush) {
        return (on && gen.get() == g) || (flush && stoppedGen == g && gen.get() == g + 1 && !on);
    }

    private void emit(float[] y, String kind, int g, boolean flush) { emit(y, kind, g, flush, null, 0); }

    // text != null: the piece was already decoded by a pace 2 probe (probeMs = its time); lastLp is still that decode's (same worker thread)
    private void emit(float[] y, String kind, int g, boolean flush, String text, long probeMs) { emit(y, kind, g, flush, text, probeMs, 0, NOCUT); }

    // dropS / keepS: only words starting inside [dropS, keepS) of y are kept (the forced-cut overlap, see OVL_S)
    private void emit(float[] y, String kind, int g, boolean flush, String text, long probeMs, double dropS, double keepS) { emit(y, kind, g, flush, text, probeMs, dropS, keepS, 0); }

    // tm (5.55 أ1-ب short tail): 0 = dropS/keepS as given; 1 = partial of an overlap piece that may still be a short tail; 2 = its final, known to be one
    private void emit(float[] y, String kind, int g, boolean flush, String text, long probeMs, double dropS, double keepS, int tm) {
        try {
            if (!live(g, flush)) return;
            long t0 = android.os.SystemClock.elapsedRealtime();
            String t = text != null ? text : decode(louder(y), dropS, keepS, tm);
            // how long the decode took and how much audio it read: the page keeps the average (Stats, 5.11 G7)
            long ms = text != null ? probeMs : android.os.SystemClock.elapsedRealtime() - t0; if (!kind.equals("final")) partMs = ms;
            String before = "window.nvMs=" + ms + ";window.nvLen=" + (y.length * 1000L / SR) + ";";
            if (kind.equals("freeze")) { frozen = (frozen + " " + t).trim(); t = frozen; kind = "partial"; }
            else if (kind.equals("partial")) t = (frozen + " " + t).trim();
            else frozen = "";
            if (kind.equals("final")) {
                Ctc c = ctc; Ctc.Grp gr = null;
                if (c != null && lastLp != null) gr = c.group(lastLp);
                if (live(g, flush)) {   // 5.55 أ1-ب short tail: a forced-cut final keeps the words it withholds (same decode); any other final used / drops the old ones
                    String h = keepS != NOCUT && lastLp != null ? words(lastLp, y.length / (double) SR / lastLp.length, keepS, NOCUT) : "";
                    heldWords = h; heldY = h.length() > 0 ? y : null; heldGrp = h.length() > 0 ? gr : null; heldLp = h.length() > 0 && gr == null ? lastLp : null;
                }
                // 5.55 أ1-ب: a final whose text was trimmed at a forced cut does not match its audio, so it is never kept as a training clip (donate2 -> "gone")
                int n = addFinal(keepS != NOCUT || dropS > 0 || tm != 0 ? null : y, gr, lastLp);
                before += "window.nvSeq=" + n + ";";
                Tap tp = tap; if (tp != null) tp.piece(n, y, t, dropS, keepS, tm, flush);
            }
            if (live(g, flush) && t.length() > 0) tell(t, kind, before);
        } catch (Throwable e) {
            if (live(g, flush)) tell("", "state:error:run " + e.getMessage());
        } finally { if (!kind.equals("final")) decoding = false; }
    }

    private static void keepLast4(java.util.Set<Integer> keys, int n) {
        java.util.Iterator<Integer> it = keys.iterator(); while (it.hasNext()) if (it.next() <= n - 4) it.remove();
    }

    // Registers a final's audio (and CTC group) under a new number; the page names it by window.nvSeq.
    private int addFinal(float[] y, Ctc.Grp gr, float[][] lp) {
        int n;
        synchronized (finals) {
            n = ++seq; finals.put(n, y);
            java.util.Iterator<Integer> it = finals.keySet().iterator();
            while (finals.size() > 4) { it.next(); it.remove(); }
        }
        synchronized (grps) {
            if (gr != null) grps.put(n, gr); else if (lp != null) rawLps.put(n, lp);
            keepLast4(grps.keySet(), n); keepLast4(rawLps.keySet(), n);
        }
        return n;
    }

    // Quiet speech (a low voice, the phone held far) is raised to about -30 dBFS before the model, at most 30x; loud
    // speech is left as it is. With VMIN 0.0015 (was 0.006; the room-level rule floor*3 still holds in noise), bench.py
    // at -50 dBFS: word verdicts 5.8% -> 73.9%; clean 89.9 -> 90.1, white noise 74.3 -> 74.6.
    static final double VMIN = 0.0015;
    private static float[] louder(float[] y) {
        double e = 0; for (float v : y) e += v * v;
        double r = Math.sqrt(e / Math.max(1, y.length)), g = r > 0 ? Math.pow(10, -30 / 20.0) / r : 1;
        if (g <= 1) return y;
        g = Math.min(g, 30); float[] o = new float[y.length];
        for (int i = 0; i < y.length; i++) o[i] = (float) Math.max(-1, Math.min(1, y[i] * g));
        return o;
    }

    private String decode(float[] y, double dropS, double keepS, int tm) throws Exception {
        int T = y.length / HOP + 1;
        float[] x = feats(y, T);
        OnnxTensor f = OnnxTensor.createTensor(env, FloatBuffer.wrap(x), new long[] { 1, NM, T });
        OnnxTensor l = null; OrtSession.Result r = null;
        try {
            l = OnnxTensor.createTensor(env, LongBuffer.wrap(new long[] { T }), new long[] { 1 });
            java.util.Iterator<String> names = session.getInputNames().iterator();
            java.util.Map<String, OnnxTensor> in = new java.util.HashMap<String, OnnxTensor>();
            in.put(names.next(), f); in.put(names.next(), l);
            r = session.run(in);
            float[][][] lp = (float[][][]) r.get(0).getValue();
            lastLp = lp[0];
            double fd = y.length / (double) SR / lp[0].length;
            if (tm == 0) return words(lp[0], fd, dropS, keepS);
            String h = heldWords;
            if (h.trim().length() == 0) return words(lp[0], fd, dropS, keepS);   // 5.58: the cut piece withheld nothing, so every word after the split is this piece's own (bench558.py run())
            String w = words(lp[0], fd, OVL_S + TAIL_MARGIN_S, NOCUT);   // 5.55 أ1-ب short tail: the withheld words, then only the new ones
            return (h.trim() + " " + w.trim()).trim();
        } finally { if (r != null) r.close(); f.close(); if (l != null) l.close(); }
    }

    /** Greedy CTC text; a word is kept when its START (first non-blank frame of its first token) is in [dropS, keepS) seconds. */
    private String words(float[][] lp, double fd, double dropS, double keepS) {
        StringBuilder out = new StringBuilder(), cur = new StringBuilder(); double st = 0; boolean gap = true; int prev = -1;
        for (int t = 0; t < lp.length; t++) {
            float[] row = lp[t]; int best = 0; for (int j = 1; j < row.length; j++) if (row[j] > row[best]) best = j;
            if (best != prev && best < vocab.length) {
                String tok = vocab[best], w = tok.replace("\u2581", "");
                if (tok.startsWith("\u2581")) gap = true;
                if (w.length() > 0) {
                    if (gap) { addWord(out, cur, st, dropS, keepS); cur.setLength(0); st = t * fd; gap = false; }
                    cur.append(w); if (tok.endsWith("\u2581")) gap = true;
                }
            }
            prev = best;
        }
        addWord(out, cur, st, dropS, keepS);
        return out.toString();
    }
    private static void addWord(StringBuilder out, StringBuilder w, double st, double dropS, double keepS) {
        if (w.length() == 0 || st < dropS || st >= keepS) return;
        if (out.length() > 0) out.append(' ');
        out.append(w);
    }

    private float[] win, mel, fcos, fsin; private int[] rev;
    private void tables() {
        win = new float[NF]; int o = (NF - WIN) / 2;
        for (int i = 0; i < WIN; i++) win[o + i] = (float) (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
        double top = hz2mel(SR / 2.0); double[] pts = new double[NM + 2];
        for (int i = 0; i < NM + 2; i++) pts[i] = mel2hz(top * i / (NM + 1));
        mel = new float[NM * NB];
        for (int m = 0; m < NM; m++) {
            double lo = pts[m], c = pts[m + 1], hi = pts[m + 2], en = 2 / (hi - lo);
            for (int k = 0; k < NB; k++) { double fq = k * (double) SR / NF, w = Math.max(0, Math.min((fq - lo) / (c - lo), (hi - fq) / (hi - c))); mel[m * NB + k] = (float) (w * en); }
        }
        fcos = new float[NF / 2]; fsin = new float[NF / 2];
        for (int i = 0; i < NF / 2; i++) { fcos[i] = (float) Math.cos(-2 * Math.PI * i / NF); fsin[i] = (float) Math.sin(-2 * Math.PI * i / NF); }
        rev = new int[NF];
        for (int i = 0; i < NF; i++) { int r = 0, x = i; for (int b = 0; b < 9; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    }
    private static double hz2mel(double f) { return f < 1000 ? 3 * f / 200 : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27); }
    private static double mel2hz(double m) { return m < 15 ? 200 * m / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)); }

    private void fft(float[] re, float[] im) {
        for (int i = 0; i < NF; i++) { int j = rev[i]; if (j > i) { float t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
        for (int size = 2; size <= NF; size <<= 1) {
            int half = size >> 1, step = NF / size;
            for (int i = 0; i < NF; i += size) for (int j = 0; j < half; j++) {
                float c = fcos[j * step], s = fsin[j * step]; int a = i + j, b = a + half;
                float xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
                re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
            }
        }
    }

    private float[] feats(float[] y, int T) {
        int n = y.length, P = NF / 2;
        float[] pe = new float[n + 2 * P];
        pe[P] = y[0]; for (int i = 1; i < n; i++) pe[P + i] = y[i] - 0.97f * y[i - 1];
        float[] out = new float[NM * T], re = new float[NF], im = new float[NF], pw = new float[NB];
        for (int f = 0; f < T; f++) {
            for (int i = 0; i < NF; i++) { re[i] = pe[f * HOP + i] * win[i]; im[i] = 0; }
            fft(re, im);
            for (int k = 0; k < NB; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
            for (int m = 0; m < NM; m++) { double s = 0; int row = m * NB; for (int k = 0; k < NB; k++) s += mel[row + k] * pw[k]; out[m * T + f] = (float) Math.log(s + 5.960464477539063e-8); }
        }
        for (int m = 0; m < NM; m++) {
            double mu = 0, v = 0; for (int f = 0; f < T; f++) mu += out[m * T + f]; mu /= T;
            for (int f = 0; f < T; f++) { double d = out[m * T + f] - mu; v += d * d; }
            double sd = Math.sqrt(v / Math.max(1, T - 1)) + 1e-5;
            for (int f = 0; f < T; f++) out[m * T + f] = (float) ((out[m * T + f] - mu) / sd);
        }
        return out;
    }
}
