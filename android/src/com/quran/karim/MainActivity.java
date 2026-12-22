package com.quran.karim;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.webkit.ValueCallback;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Shows the bundled offline Quran web app (assets/web) full screen. */
public class MainActivity extends Activity {
    private EdStore eds;
    private static final String START = "file:///android_asset/web/index.html";
    private WebView web;
    private ValueCallback<Uri[]> pickCb;
    private PermissionRequest micReq;
    private ReciteBridge recite;
    private NvAsr nv;
    private AppBridge app;
    /** A screen asked for (widget, notification) while the page was still loading; opened once it has loaded. */
    private String pendingHash;
    private boolean loaded;

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == 7 && pickCb != null) {
            pickCb.onReceiveValue(res == RESULT_OK && data != null && data.getData() != null ? new Uri[] { data.getData() } : null);
            pickCb = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }
    private QiblaBridge qibla;
    private AudioCache audio;
    private SpeechBridge speech;
    /** The WebView's padding now (system bars + cutout) and the cutout alone (what is left in full screen), in px. */
    static volatile int insT, insB, cutT, cutB;
    // 5.39 #33a: the system splash (API 31+) stays up about a second, until the page is drawn, at most 3 s.
    private long t0, drawnAt;
    private volatile boolean contentDrawn;
    static volatile boolean fsKeepStatus;   // 5.34 #14: full screen leaves the status bar (AppBridge.fsStatus)

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        t0 = android.os.SystemClock.uptimeMillis();
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);
        // The page lives in the APK assets and everything else comes through shouldInterceptRequest: no raw file:// reads.
        s.setAllowFileAccess(false);
        // Pinch to zoom into a mushaf page.
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        audio = new AudioCache(this);
        s.setMediaPlaybackRequiresUserGesture(false);   // the recitation moves on to the next ayah by itself
        // <input type=file> (restoring a backup) needs the system file picker.
        web.setWebChromeClient(new WebChromeClient() {
            // Recording your own recitation (hifz test) asks for the microphone once, then the page gets it.
            @Override
            public void onPermissionRequest(final PermissionRequest r) {
                runOnUiThread(new Runnable() { public void run() {
                    boolean audio = false;
                    for (String res : r.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) audio = true;
                    if (!audio) { r.deny(); return; }
                    if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission("android.permission.RECORD_AUDIO") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        micReq = r; requestPermissions(new String[] { "android.permission.RECORD_AUDIO" }, 77); return;
                    }
                    r.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                } });
            }
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pickCb != null) pickCb.onReceiveValue(null);
                pickCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, 7); } catch (Exception e) { pickCb = null; return false; }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                loaded = true;
                if (Build.VERSION.SDK_INT >= 23 && !contentDrawn) {
                    view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                        public void onComplete(long id) { drawnAt = android.os.SystemClock.uptimeMillis(); contentDrawn = true; }
                    });
                }
                if (pendingHash != null) { String h = pendingHash; pendingHash = null; openHash(h); }
            }
            // Recitation audio: served from the copy on the phone, downloaded and kept the first time.
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (AudioCache.prefixOf(url) != null) return audio.serve(url);
                // Tafsir and other books are stored Brotli-compressed in the APK (tools/brotli_books.py).
                if (url.startsWith(EdStore.ASSET + "books/") && url.endsWith(".js")) {
                    try {
                        String rel = Uri.decode(url.substring("file:///android_asset/".length()));
                        return new WebResourceResponse("application/javascript", "utf-8",
                            new org.brotli.dec.BrotliInputStream(getAssets().open(rel + ".br")));
                    } catch (Exception e) { return null; }
                }
                if (url.startsWith(EdStore.ASR)) return eds != null ? eds.serveAsr(url) : null;
                return eds != null ? eds.serve(url) : null;
            }

            // String overload: newer Android versions still route through it, and it exists on API 21.
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if ("file".equals(u.getScheme())) return false;
                // Anything external opens in the browser; the app only goes online for recitation audio.
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        qibla = new QiblaBridge(this, web);
        web.addJavascriptInterface(qibla, "QiblaBridge");
        app = new AppBridge(this, web);
        web.addJavascriptInterface(app, "AppBridge");
        eds = new EdStore(this, web);
        web.addJavascriptInterface(eds, "EdBridge");
        speech = new SpeechBridge(this, web);
        web.addJavascriptInterface(speech, "SpeechBridge");
        recite = new ReciteBridge(this, web);
        web.addJavascriptInterface(recite, "ReciteBridge");
        nv = new NvAsr(this, web);
        web.addJavascriptInterface(nv, "NvBridge");
        // owner's diagnostic log: the class exists only in DIAG=1 builds (android/src-diag), like PlayUpdate in the Play build
        try { Class.forName("com.quran.karim.Diag").getDeclaredMethod("attach", android.app.Activity.class, WebView.class).invoke(null, this, web); } catch (Throwable t) { /* not in this build */ }
        // Android 15+ draws apps edge to edge: keep the page clear of the status bar, the navigation bar and a camera cutout.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff122540);
        root.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                    android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    android.graphics.Insets c = in.getInsets(WindowInsets.Type.displayCutout());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                    // for AppBridge.insets(): the page's full screen glide knows ahead where the WebView will be (5.11 G2)
                    insT = i.top; insB = i.bottom; cutT = c.top; cutB = c.bottom;
                    return WindowInsets.CONSUMED;
                }
            });
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 31) showSplash();
        // Android 13+ sends back here (enableOnBackInvokedCallback in the manifest; Android 16 no longer calls onBackPressed).
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                public void onBackInvoked() { goBack(); }
            });
        }
        String hash = getIntent().getStringExtra("hash");
        // Only an in-app route: the extra comes from outside (the activity is exported), so nothing else is glued to the URL.
        if (hash != null && hash.startsWith("#/")) web.loadUrl(START + hash);
        else if (state != null) web.restoreState(state);
        else web.loadUrl(START);
    }

    // The splash is our own view, a copy of the system one (cream + round icon), laid over the whole window.
    // 5.39 held the first draw instead, so the system splash stayed up; but MIUI shows no system splash at all,
    // only its own blank (dark grey in dark mode) window, which then stayed for a full second.
    // Drawing at once and covering the page works the same everywhere: on stock Android the system splash
    // hands over to an identical picture.
    private void showSplash() {
        final android.view.ViewGroup decor = (android.view.ViewGroup) getWindow().getDecorView();
        final FrameLayout splash = new FrameLayout(this);
        // light = @color/bg (cream); dark = the app's dark --bg. The page saves its theme in AppBridge.setThemeDark; "auto" follows the system.
        android.content.SharedPreferences tp = getSharedPreferences("theme", MODE_PRIVATE);
        boolean dark = tp.getBoolean("auto", true)
            ? (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES
            : tp.getBoolean("dark", false);
        splash.setBackgroundColor(dark ? 0xFF0B0F17 : 0xFFF7F2E7);
        splash.setClickable(true);               // touches must not reach the page under it
        float dp = getResources().getDisplayMetrics().density;
        // Like the system splash: the adaptive icon's layers at 240dp, seen through a 160dp circle
        // (not the AdaptiveIconDrawable itself: it applies the launcher's mask, a squircle on MIUI).
        int size = Math.round(240 * dp);
        final int inset = Math.round(40 * dp);
        android.widget.ImageView icon = new android.widget.ImageView(this);
        icon.setImageDrawable(new android.graphics.drawable.LayerDrawable(new android.graphics.drawable.Drawable[] {
            getDrawable(R.drawable.ic_launcher_bg), getDrawable(R.mipmap.ic_launcher_fg) }));
        icon.setOutlineProvider(new android.view.ViewOutlineProvider() {
            public void getOutline(View v, android.graphics.Outline o) { o.setOval(inset, inset, v.getWidth() - inset, v.getHeight() - inset); }
        });
        icon.setClipToOutline(true);
        splash.addView(icon, new FrameLayout.LayoutParams(size, size, android.view.Gravity.CENTER));
        decor.addView(splash, new FrameLayout.LayoutParams(-1, -1));
        final android.os.Handler h = new android.os.Handler(android.os.Looper.getMainLooper());
        h.post(new Runnable() {
            public void run() {
                long dt = android.os.SystemClock.uptimeMillis() - t0;
                if (dt < 3000 && !(contentDrawn && dt >= 1000)) { h.postDelayed(this, 50); return; }
                android.util.Log.i("QKStart", "contentDrawn=" + (contentDrawn ? drawnAt - t0 : -1) + " splashOff=" + dt + " api=" + Build.VERSION.SDK_INT);
                splash.animate().alpha(0f).setDuration(200).withEndAction(new Runnable() {
                    public void run() { decor.removeView(splash); }
                }).start();
            }
        });
    }

    // A notification or the widget opened the app while it was already running: go to that screen.
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        String hash = i.getStringExtra("hash");
        if (hash == null || !hash.startsWith("#/")) return;
        // The system closed the app in the background and is bringing the old screen back: the page is not there yet,
        // and a hash set now is lost (the widget's «كمّل القراءة» opened the last screen instead of its page).
        if (loaded) openHash(hash); else pendingHash = hash;
    }

    // The same hash again still goes there (the vertical mushaf may have been scrolled away from that page).
    private void openHash(String hash) {
        String h = org.json.JSONObject.quote(hash);
        web.evaluateJavascript("if(location.hash===" + h + ")window.dispatchEvent(new HashChangeEvent('hashchange'));else location.hash=" + h, null);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (nv != null) nv.foreground();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        qibla.resume();
    }

    @Override
    protected void onPause() {
        qibla.pause();
        app.stopAdhan();   // an adhan being tried in the prayer settings does not go on outside the app
        web.onPause();   // stops page animations (auto scroll) while the app is away; audio and JS go on
        super.onPause();
    }

    // Out of sight (Home, another app, the screen off): recitation recognition stops listening. The page hears
    // "state:stopped" like after its own stop.
    @Override
    protected void onStop() {
        nv.background();
        recite.background();
        super.onStop();
    }

    // Frees the recognition model under memory pressure (Play memory rule).
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (nv != null) nv.trim(level);
    }

    @Override
    protected void onDestroy() {
        speech.shutdown();
        recite.shutdown();
        nv.shutdown();
        app.stopAdhan();
        eds.closed();
        // The WebView goes with the activity (it kept the page, its timers and the bridges alive after a Back exit).
        try {
            if (web.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) web.getParent()).removeView(web);
            web.destroy();
        } catch (Exception ignored) { }
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == QiblaBridge.PERMISSION_REQUEST) qibla.onPermissionResult(results);
        if (code == ReciteBridge.PERMISSION_REQUEST) recite.onPermissionResult(results);
        if (code == NvAsr.PERMISSION_REQUEST) nv.onPermissionResult(results);
        if (code == NvAsr.TEST_PERMISSION_REQUEST) nv.onTestPermission(results);
        if (code == 77 && micReq != null) {
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) micReq.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            else micReq.deny();
            micReq = null;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { goBack(); }

    // An open sheet, dialog or ayah bar closes first, so back from Settings returns to the open page. Then qBack (app.js)
    // goes at most two screens back, then home, and two backs on the home screen leave the app.
    private void goBack() {
        web.evaluateJavascript("window.qBack ? qBack() : false", new ValueCallback<String>() {
            public void onReceiveValue(String closed) {
                if ("true".equals(closed)) return;
                if ("\"exit\"".equals(closed)) { finish(); return; }   // qBack: second back on the home screen
                if (web.canGoBack()) web.goBack();
                else finish();
            }
        });
    }
}
