package com.quran.karim;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Reminders and prayer-time notifications. The web app works out the next 30 days of events
 * ({at: epoch ms, title, text, hash, kind: "adhan"|"rem"}) and hands them over; this keeps one
 * alarm set for the next event, shows it when it fires and moves on to the one after.
 */
final class Alarms {
    static final String PREFS = "alarms", CH_REM = "reminders", CH_ADHAN = "adhan";
    private Alarms() { }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** The app's own language (Settings › لغة التطبيق), which the page sends with the widget data; Arabic until it has. */
    static boolean en(Context c) {
        try { return "en".equals(new JSONObject(prefs(c).getString("widget", "{}")).optString("lang")); } catch (Exception e) { return false; }
    }
    static String tr(Context c, String ar, String en) { return en(c) ? en : ar; }

    static void store(Context c, String json) {
        prefs(c).edit().putString("events", json).apply();
        schedule(c);
    }

    private static JSONArray events(Context c) {
        try { return new JSONArray(prefs(c).getString("events", "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    /** Sets the alarm for the first event still ahead (exact when Android allows it). */
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, 1, new Intent(c, AlarmReceiver.class).setAction("com.quran.karim.ALARM"),
            PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        am.cancel(pi);
        long now = System.currentTimeMillis(), next = Long.MAX_VALUE, last = prefs(c).getLong("last", 0);
        // The clock was set back (a wrong date corrected, a trip): "last" from the old clock must not hide what is ahead.
        if (last > now) { last = now; prefs(c).edit().putLong("last", now).apply(); }
        JSONArray ev = events(c);
        for (int i = 0; i < ev.length(); i++) {
            JSONObject o = ev.optJSONObject(i); if (o == null) continue;
            long at = o.optLong("at");
            if (at > now && at > last && at < next) next = at;
        }
        if (next == Long.MAX_VALUE) return;
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (Build.VERSION.SDK_INT >= 23) {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        } else if (Build.VERSION.SDK_INT >= 19) am.setExact(AlarmManager.RTC_WAKEUP, next, pi);
        else am.set(AlarmManager.RTC_WAKEUP, next, pi);
    }

    /** Shows what is due now (only the latest time, if the phone slept through several), then sets the next alarm. */
    static void fire(Context c) {
        try {
            long now = System.currentTimeMillis(), last = Math.min(prefs(c).getLong("last", 0), now), dueAt = 0;
            JSONArray ev = events(c);
            for (int i = 0; i < ev.length(); i++) {
                JSONObject o = ev.optJSONObject(i); if (o == null) continue;
                long at = o.optLong("at");
                // Within the last two hours: an event missed for longer is old news.
                if (at <= now + 30000 && at > last && at > now - 7200000L && at > dueAt) dueAt = at;
            }
            prefs(c).edit().putLong("last", dueAt != 0 ? dueAt : now).apply();
            // Every event at that time (an adhan and a reminder can fall on the same minute); each kind has its own notification.
            if (dueAt != 0) for (int i = 0; i < ev.length(); i++) {
                JSONObject e = ev.optJSONObject(i);
                if (e != null && e.optLong("at") == dueAt) try { notify(c, e); } catch (RuntimeException ignored) { }
            }
        } finally {
            schedule(c);   // whatever happened above, the chain of alarms goes on
        }
    }

    @SuppressWarnings("deprecation")
    // res/raw/adhan_<voice>, or 0. Looked up by name in the resource table's own package: the Play build renames only the
    // manifest package (com.lawh.quran), the resources stay under com.quran.karim, so getPackageName() would find nothing.
    static int adhanRaw(Context c, String voice) {
        if (voice == null || !voice.matches("[a-z0-9_]+")) return 0;
        android.content.res.Resources r = c.getResources();
        return r.getIdentifier("adhan_" + voice, "raw", r.getResourcePackageName(R.drawable.ic_notif));
    }

    private static void notify(Context c, JSONObject e) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        boolean adhan = "adhan".equals(e.optString("kind"));
        // Each muezzin gets its own channel, since Android fixes a channel's sound once it exists.
        String voice = e.optString("v", "alarm");
        int raw = adhan ? adhanRaw(c, voice) : 0;
        // «تشغيل الأذان في الوضع الصامت»: a service plays it on the alarm stream (channel sounds are muted by silent mode)
        boolean loud = adhan && e.optInt("loud") == 1 && !"silent".equals(voice);
        if (loud && Build.VERSION.SDK_INT >= 26 && AdhanService.start(c, raw, e.optString("title"), e.optString("text"), e.optString("hash", ""))) {
            try { RadioService.pauseFor(c, adhanMs(c, raw) + 5000); } catch (Throwable ignored) { }
            return;   // the service's notification replaces the regular one, so there is no double sound
        }
        Uri sound = raw != 0 ? Uri.parse("android.resource://" + c.getPackageName() + "/" + raw) : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        String ch = adhan ? (raw != 0 ? CH_ADHAN + "_" + voice : "silent".equals(voice) ? CH_ADHAN + "_silent" : CH_ADHAN) : CH_REM;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel nc = new NotificationChannel(ch, adhan ? tr(c, "الأذان", "Adhan") + (raw != 0 ? " (" + voice + ")" : "") : tr(c, "التذكيرات", "Reminders"),
                adhan ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
            if (adhan && "silent".equals(voice)) nc.setSound(null, null);
            else if (adhan) nc.setSound(sound, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
            nm.createNotificationChannel(nc);
        }
        Intent open = new Intent(c, MainActivity.class).putExtra("hash", e.optString("hash", ""))
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, (int) (e.optLong("at") / 1000), open,
            PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, ch) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_notif).setContentTitle(e.optString("title")).setContentText(e.optString("text"))
            .setStyle(new Notification.BigTextStyle().bigText(e.optString("text")))
            .setContentIntent(pi).setAutoCancel(true).setColor(0xff1e3a5f);
        if (Build.VERSION.SDK_INT < 26 && adhan) b.setSound("silent".equals(voice) ? null : sound).setPriority(Notification.PRIORITY_HIGH);
        else if (Build.VERSION.SDK_INT < 26) b.setDefaults(Notification.DEFAULT_ALL);
        try { nm.notify(adhan ? 2 : 3, b.build()); } catch (SecurityException ignored) { }
        // #34: the Quran radio, if playing, pauses while the adhan sounds and comes back after it
        if (adhan && !"silent".equals(voice)) try { RadioService.pauseFor(c, adhanMs(c, raw) + 5000); } catch (Throwable ignored) { }
    }

    /** Length of the adhan recording in ms (fallback 4 min; 1 min for the phone alarm tone, which the Play build uses). */
    private static long adhanMs(Context c, int raw) {
        if (raw == 0) return 60000;
        android.media.MediaMetadataRetriever r = new android.media.MediaMetadataRetriever();
        try {
            r.setDataSource(c, Uri.parse("android.resource://" + c.getPackageName() + "/" + raw));
            long d = Long.parseLong(r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION));
            return d > 0 ? d : 240000;
        } catch (Exception e) { return 240000; }
        finally { try { r.release(); } catch (Exception ignored) { } }
    }
}
