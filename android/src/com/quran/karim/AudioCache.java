package com.quran.karim;

import android.content.Context;
import android.webkit.WebResourceResponse;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;

/**
 * Recitation audio (everyayah.com or the app's own server lawh-audio.pages.dev, one file per ayah). The web app fetches these URLs; each is answered from the copy
 * saved on the phone, or downloaded once and saved, so an ayah heard once plays later without internet.
 */
class AudioCache {
    static final String PREFIX = "https://everyayah.com/data/", PREFIX2 = "https://lawh-audio.pages.dev/";

    /** The accepted audio prefix the url starts with, or null. */
    static String prefixOf(String url) {
        if (url.startsWith(PREFIX)) return PREFIX;
        if (url.startsWith(PREFIX2)) return PREFIX2;
        return null;
    }
    private final File dir;

    AudioCache(Context c) { dir = new File(c.getFilesDir(), "audio"); }

    WebResourceResponse serve(String url) {
        String pre = prefixOf(url);
        if (pre == null) return null;
        String rel = url.substring(pre.length());
        int q = rel.indexOf('?'); if (q >= 0) rel = rel.substring(0, q);
        if (!rel.matches("[A-Za-z0-9_.-]+/[0-9]{6}\\.mp3")) return null;
        File f = new File(dir, rel);
        try {
            // playback and read-ahead may ask together; an empty file (a download cut at its start) is fetched again
            synchronized (rel.intern()) { if (!f.exists() || f.length() == 0) download(url, f); }
            return response(200, "OK", new FileInputStream(f));
        } catch (Exception e) {
            return response(404, "Not Found", null);
        }
    }

    private static void download(String url, File f) throws Exception {
        f.getParentFile().mkdirs();
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(30000);
        try {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            File tmp = new File(f.getPath() + ".part");
            InputStream in = c.getInputStream();
            OutputStream out = new FileOutputStream(tmp);
            byte[] buf = new byte[16384]; int n; long got = 0, want = c.getContentLength();
            try { while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); got += n; } } finally { out.close(); in.close(); }
            // A connection that ended early must not be kept as the ayah's recording for ever.
            if (got == 0 || (want > 0 && got != want)) { tmp.delete(); throw new Exception("short"); }
            if (f.exists()) f.delete();
            if (!tmp.renameTo(f)) throw new Exception("rename");
        } finally { c.disconnect(); }
    }

    private static WebResourceResponse response(int code, String reason, InputStream body) {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");   // the page is a file:// page fetching an https URL
        h.put("Cache-Control", "no-store");
        return new WebResourceResponse("audio/mpeg", null, code, reason, h, body);
    }
}
