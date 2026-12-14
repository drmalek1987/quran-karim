package com.quran.karim;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/**
 * «تشغيل الأذان في الوضع الصامت»: plays the adhan like an alarm clock. A notification channel's sound is muted by the phone's
 * silent/vibrate mode (Xiaomi included), so this foreground service plays it itself with USAGE_ALARM, which follows the
 * alarm volume and is not silenced by the ringer mode. Started by Alarms.notify when the page marked the event loud.
 */
public class AdhanService extends Service {
    static final String A_PLAY = "com.quran.karim.ADHAN_PLAY", A_STOP = "com.quran.karim.ADHAN_STOP";
    private static final String CH = "adhan_loud";
    private static final int NID = 2;            // the same id the regular adhan notification uses
    private static final long DEFAULT_TONE_MS = 60000;   // the phone's alarm tone may loop: cut it after a minute

    private final Handler h = new Handler(Looper.getMainLooper());
    private MediaPlayer mp;
    private Runnable cut;

    /** Starts the adhan; false when Android refuses a foreground start (the caller then uses the ordinary notification). */
    static boolean start(Context c, int raw, String title, String text, String hash) {
        try {
            Intent i = new Intent(c, AdhanService.class).setAction(A_PLAY).putExtra("raw", raw)
                .putExtra("title", title).putExtra("text", text).putExtra("hash", hash);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
            return true;
        } catch (RuntimeException e) { return false; }
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int startId) {
        String a = in == null ? "" : in.getAction();
        if (A_PLAY.equals(a)) {
            startFg(in.getStringExtra("title"), in.getStringExtra("text"), in.getStringExtra("hash"));
            play(in.getIntExtra("raw", 0));
        } else {
            // A_STOP, or a restart without an intent. A foreground start must still show a notification before it ends.
            if (Build.VERSION.SDK_INT >= 26 && !A_STOP.equals(a)) startFg("", "", "");
            finish();
        }
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() { release(); super.onDestroy(); }

    private void startFg(String title, String text, String hash) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        int imm = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        Intent open = new Intent(this, MainActivity.class).putExtra("hash", hash == null ? "" : hash)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, NID, open, PendingIntent.FLAG_UPDATE_CURRENT | imm);
        PendingIntent stop = PendingIntent.getService(this, NID, new Intent(this, AdhanService.class).setAction(A_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT | imm);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            // No channel sound: the service plays the adhan itself, so the notification must stay quiet.
            NotificationChannel nc = new NotificationChannel(CH, Alarms.tr(this, "الأذان في الوضع الصامت", "Adhan in silent mode"),
                NotificationManager.IMPORTANCE_HIGH);
            nc.setSound(null, null);
            if (nm != null) nm.createNotificationChannel(nc);
            b = new Notification.Builder(this, CH);
        } else b = new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_notif).setContentTitle(title == null ? "" : title).setContentText(text == null ? "" : text)
            .setStyle(new Notification.BigTextStyle().bigText(text == null ? "" : text))
            .setContentIntent(pi).setDeleteIntent(stop).setColor(0xff1e3a5f)
            .addAction(new Notification.Action.Builder(R.drawable.ic_notif, Alarms.tr(this, "إيقاف الأذان", "Stop adhan"), stop).build());
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NID, n, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NID, n);
        } catch (RuntimeException e) { /* not allowed to go foreground right now: play anyway */ }
    }

    private void play(int raw) {
        release();   // a new adhan while one is sounding replaces it
        try {
            Uri uri = raw != 0 ? Uri.parse("android.resource://" + getPackageName() + "/" + raw)
                : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            MediaPlayer p = new MediaPlayer();
            mp = p;
            p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            p.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);   // keep the CPU awake while it sounds (WAKE_LOCK is in the manifest)
            p.setDataSource(this, uri);
            p.setOnCompletionListener(new MediaPlayer.OnCompletionListener() { public void onCompletion(MediaPlayer m) { finish(); } });
            p.setOnErrorListener(new MediaPlayer.OnErrorListener() { public boolean onError(MediaPlayer m, int what, int extra) { finish(); return true; } });
            p.prepare();
            p.start();
            if (raw == 0) {
                cut = new Runnable() { public void run() { finish(); } };
                h.postDelayed(cut, DEFAULT_TONE_MS);
            }
        } catch (Exception e) { finish(); }
    }

    private void release() {
        if (cut != null) { h.removeCallbacks(cut); cut = null; }
        MediaPlayer p = mp; mp = null;
        if (p != null) {
            try { p.stop(); } catch (RuntimeException ignored) { }
            try { p.release(); } catch (RuntimeException ignored) { }
        }
    }

    private void finish() {
        release();
        stopForeground(true);
        stopSelf();
    }
}
