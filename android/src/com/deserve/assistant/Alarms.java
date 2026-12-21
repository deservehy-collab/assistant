package com.deserve.assistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

final class Alarms {
    static final String ACTION = "com.deserve.assistant.ALARM";
    static final String SNOOZE = "com.deserve.assistant.SNOOZE";
    static final String SNOOZE_ALARM = "com.deserve.assistant.SNOOZE_ALARM";
    static final String PREFS = "pa_alarms";
    static final String KEY = "list";

    private static Intent baseIntent(Context ctx, String id) {
        return new Intent(ctx, AlarmReceiver.class)
                .setAction(ACTION)
                .setData(Uri.parse("pa://alarm/" + Uri.encode(id)));
    }

    private static PendingIntent pendingIntent(Context ctx, Intent intent, int extraFlags) {
        return PendingIntent.getBroadcast(ctx, 0, intent,
                extraFlags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void setAlarm(AlarmManager am, long at, PendingIntent pi) {
        try {
            if (am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    private static void scheduleOne(Context ctx, AlarmManager am, JSONObject o, long at) {
        String id = o.optString("id", "");
        if (id.isEmpty()) return;
        Intent intent = baseIntent(ctx, id)
                .putExtra("id", id)
                .putExtra("title", o.optString("title", "提醒"))
                .putExtra("body", o.optString("body", ""));
        setAlarm(am, at, pendingIntent(ctx, intent, PendingIntent.FLAG_UPDATE_CURRENT));
    }

    static void scheduleAll(Context ctx, String json) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);

        String previous = sp.getString(KEY, null);
        if (previous != null) {
            try {
                JSONArray old = new JSONArray(previous);
                for (int i = 0; i < old.length(); i++) {
                    JSONObject o = old.optJSONObject(i);
                    if (o == null) continue;
                    PendingIntent pi = pendingIntent(ctx, baseIntent(ctx, o.optString("id")),
                            PendingIntent.FLAG_NO_CREATE);
                    if (pi != null) pi.cancel();
                }
            } catch (Exception ignored) {
            }
        }

        JSONArray list;
        try {
            list = new JSONArray(json == null ? "[]" : json);
        } catch (Exception e) {
            return;
        }

        long now = System.currentTimeMillis();
        JSONArray keep = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o == null) continue;
            String repeat = o.optString("repeat", "none");
            long at = o.optLong("at", 0L);
            if (at <= now && !repeat.isEmpty() && !"none".equals(repeat)) {
                int guard = 0;
                while (at <= now && guard++ < 400) at = nextOccurrence(at, repeat);
            }
            if (at <= now) continue;
            try {
                o.put("at", at);
            } catch (Exception ignored) {
            }
            scheduleOne(ctx, am, o, at);
            keep.put(o);
        }
        sp.edit().putString(KEY, keep.toString()).apply();
    }

    static void rescheduleNext(Context ctx, String id) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String json = sp.getString(KEY, null);
        if (json == null) return;
        try {
            JSONArray list = new JSONArray(json);
            for (int i = 0; i < list.length(); i++) {
                JSONObject o = list.optJSONObject(i);
                if (o == null || !id.equals(o.optString("id"))) continue;
                String repeat = o.optString("repeat", "none");
                if (repeat.isEmpty() || "none".equals(repeat)) return;
                long at = o.optLong("at", 0L);
                long now = System.currentTimeMillis();
                int guard = 0;
                do {
                    at = nextOccurrence(at, repeat);
                } while (at <= now && guard++ < 400);
                o.put("at", at);
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                if (am != null) scheduleOne(ctx, am, o, at);
                sp.edit().putString(KEY, list.toString()).apply();
                return;
            }
        } catch (Exception ignored) {
        }
    }

    static void scheduleSnooze(Context ctx, Intent src) {
        String id = src.getStringExtra("id");
        if (id == null || id.isEmpty()) id = "alarm";
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(ctx, AlarmReceiver.class)
                .setAction(SNOOZE_ALARM)
                .setData(Uri.parse("pa://snooze/" + Uri.encode(id)))
                .putExtra("id", id)
                .putExtra("title", src.getStringExtra("title"))
                .putExtra("body", src.getStringExtra("body"));
        setAlarm(am, System.currentTimeMillis() + 10 * 60 * 1000L,
                pendingIntent(ctx, intent, PendingIntent.FLAG_UPDATE_CURRENT));
    }

    private static long nextOccurrence(long at, String repeat) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(at);
        if ("daily".equals(repeat)) {
            c.add(Calendar.DAY_OF_YEAR, 1);
        } else if ("weekly".equals(repeat)) {
            c.add(Calendar.DAY_OF_YEAR, 7);
        } else if ("workdays".equals(repeat)) {
            do {
                c.add(Calendar.DAY_OF_YEAR, 1);
            } while (c.get(Calendar.DAY_OF_WEEK) == Calendar.SATURDAY
                    || c.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY);
        } else if ("monthly".equals(repeat)) {
            c.add(Calendar.MONTH, 1);
        } else {
            return at + 86400000L;
        }
        return c.getTimeInMillis();
    }
}
