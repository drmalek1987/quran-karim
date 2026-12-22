package com.quran.karim;

import android.app.Activity;
import android.content.Context;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Owner-only diagnostic log («سجل التشخيص»): what the recogniser heard and how the page judged it, kept on the phone.
 * Compiled only when build-win.py runs with DIAG=1 (never with PLAY=1); MainActivity finds it by reflection, like PlayUpdate.
 *   files/diag/log-YYYY-MM-DD.jsonl  one JSON object a line (pieces, CTC answers, page verdicts, the reader's answers)
 *   files/diag/p<time>.flac          the whole audio of each final piece, also the ones trimmed at a forced cut
 * Not files/donate: DonateJob uploads that folder. Nothing here is ever sent; tools/qa/diag_pull.py copies it over adb.
 */
final class Diag implements NvAsr.Tap {
    private static final long MAX_BYTES = 1L << 30;   // the oldest audio goes first
    private final File dir;
    private final ExecutorService io = Executors.newSingleThreadExecutor();   // FLAC + disk never delay the recogniser's thread

    private Diag(Context c) { dir = new File(c.getFilesDir(), "diag"); dir.mkdirs(); }

    /** Called by MainActivity (reflection) before the page loads. */
    static void attach(Activity a, WebView web) {
        Diag d = new Diag(a.getApplicationContext());
        NvAsr.tap = d;
        web.addJavascriptInterface(d, "DiagBridge");
    }

    /** One line from the page (diag.js). */
    @JavascriptInterface
    public void log(final String json) { line(json); }

    @Override public void piece(final int seq, final float[] y, String text, double dropS, double keepS, int tm, boolean flush) {
        final long t = System.currentTimeMillis();
        try {
            JSONObject o = new JSONObject();
            o.put("t", t); o.put("k", "piece"); o.put("seq", seq); o.put("text", text); o.put("len", y.length * 1000L / 16000);
            o.put("drop", dropS); o.put("keep", keepS > 1e6 ? -1 : keepS); o.put("tm", tm); o.put("flush", flush); o.put("audio", "p" + t + ".flac");
            line(o.toString());
        } catch (Exception e) { /* a diagnostic line lost, never the recitation */ }
        io.execute(new Runnable() { public void run() {
            try {
                short[] pcm = new short[y.length];
                for (int i = 0; i < y.length; i++) pcm[i] = (short) Math.max(-32768, Math.min(32767, Math.round(y[i] * 32767)));
                write(new File(dir, "p" + t + ".flac"), FlacEncoder.encode(pcm), false);
                trim();
            } catch (Throwable e) { /* as above */ }
        } });
    }

    @Override public void ctc(int seq, String words, String answer) {
        try {
            JSONObject o = new JSONObject();
            o.put("t", System.currentTimeMillis()); o.put("k", "ctc"); o.put("seq", seq); o.put("words", words); o.put("res", answer);
            line(o.toString());
        } catch (Exception e) { /* as above */ }
    }

    private void line(final String s) {
        final String day = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
        io.execute(new Runnable() { public void run() {
            try { write(new File(dir, "log-" + day + ".jsonl"), (s + "\n").getBytes("UTF-8"), true); } catch (Throwable e) { /* as above */ }
        } });
    }

    private void trim() {
        File[] f = dir.listFiles(new java.io.FilenameFilter() { public boolean accept(File d, String n) { return n.endsWith(".flac"); } });
        if (f == null) return;
        long sum = 0; for (File x : f) sum += x.length();
        if (sum <= MAX_BYTES) return;
        Arrays.sort(f);   // p<time>: name order is time order
        for (File x : f) { if (sum <= MAX_BYTES) break; sum -= x.length(); x.delete(); }
    }

    private static void write(File f, byte[] b, boolean append) throws Exception {
        FileOutputStream o = new FileOutputStream(f, append); try { o.write(b); } finally { o.close(); }
    }
}
