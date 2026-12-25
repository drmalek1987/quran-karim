package com.quran.karim;

import android.content.Context;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 5.57: the reader's hifz and reading data outside the WebView, in files/keep.
 * hifz.json = all of it, and the only file Android's own backup takes (res/xml/backup_rules.xml, backup_rules_old.xml).
 * live.json = the running test only, written with every word; it never leaves the phone.
 * The web app decides what goes in and which copy is newer (web/app.js, «النسخ التلقائي»).
 */
class KeepStore {
    // one thread, so the files are written in the order the page asked for and the page never waits for the disk
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();

    private static File file(Context c, String name) {
        return "hifz".equals(name) || "live".equals(name) ? new File(new File(c.getFilesDir(), "keep"), name + ".json") : null;
    }

    static void write(Context c, final String name, final String text) {
        final File f = file(c, name);
        if (f == null || text == null) return;
        IO.execute(new Runnable() {
            public void run() {
                try {
                    f.getParentFile().mkdirs();
                    File tmp = new File(f.getPath() + ".tmp");
                    FileOutputStream out = new FileOutputStream(tmp);
                    try {
                        out.write(text.getBytes("UTF-8"));
                        if ("hifz".equals(name)) out.getFD().sync();   // the whole copy survives a power cut too; the small one is too frequent for that
                    } finally { out.close(); }
                    tmp.renameTo(f);   // in one step: a reader never sees half a file
                } catch (Exception e) { }   // disk full: the page's own storage still has everything
            }
        });
    }

    /** The file's text, or its first max bytes (max > 0); "" when there is none. */
    static String read(Context c, String name, int max) {
        File f = file(c, name);
        if (f == null || !f.exists()) return "";
        try {
            FileInputStream in = new FileInputStream(f);
            try {
                byte[] b = new byte[(int) (max > 0 ? Math.min(max, f.length()) : f.length())];
                int o = 0, n;
                while (o < b.length && (n = in.read(b, o, b.length - o)) > 0) o += n;
                return new String(b, 0, o, "UTF-8");
            } finally { in.close(); }
        } catch (Exception e) { return ""; }
    }
}
