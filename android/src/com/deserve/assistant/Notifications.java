package com.deserve.assistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

final class Notifications {
    static final String CHANNEL_ID = "reminders";
    static final String DOWNLOAD_CHANNEL_ID = "downloads";
    static final String PINNED_CHANNEL_ID = "pinned2";
    static final int PINNED_ID = 1001;
    static final String PINNED_PREFS = "pa_pinned";
    static final String PINNED_KEY = "json";

    static void ensureChannel(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID,
                ctx.getString(R.string.channel_name), NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription(ctx.getString(R.string.channel_desc));
        nm.createNotificationChannel(channel);
    }

    static void ensureDownloadChannel(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (nm.getNotificationChannel(DOWNLOAD_CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(DOWNLOAD_CHANNEL_ID,
                "下载完成", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("视频下载完成或失败时提醒");
        nm.createNotificationChannel(channel);
    }

    static void notifyDownload(Context ctx, String title, String text) {
        if (Build.VERSION.SDK_INT >= 33
                && ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        ensureDownloadChannel(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        Intent open = new Intent(ctx, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = new Notification.Builder(ctx, DOWNLOAD_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setShowWhen(true)
                .setWhen(System.currentTimeMillis());
        nm.notify(("dl-" + System.currentTimeMillis()).hashCode(), b.build());
    }

    static void ensurePinnedChannel(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (nm.getNotificationChannel(PINNED_CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(PINNED_CHANNEL_ID,
                "今日任务常驻", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("在通知栏常驻显示今天未完成的任务");
        channel.setShowBadge(false);
        channel.enableVibration(false);
        channel.setSound(null, null);
        nm.createNotificationChannel(channel);
    }

    static void updatePinned(Context ctx, String json) {
        SharedPreferences sp = ctx.getSharedPreferences(PINNED_PREFS, Context.MODE_PRIVATE);
        sp.edit().putString(PINNED_KEY, json == null ? "" : json).apply();
        showPinned(ctx);
    }

    static void showPinned(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        SharedPreferences sp = ctx.getSharedPreferences(PINNED_PREFS, Context.MODE_PRIVATE);
        String json = sp.getString(PINNED_KEY, "");
        if (json == null || json.isEmpty()) {
            nm.cancel(PINNED_ID);
            return;
        }
        if (Build.VERSION.SDK_INT >= 33
                && ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        int count = 0;
        JSONArray lines = null;
        try {
            JSONObject o = new JSONObject(json);
            count = o.optInt("count", 0);
            lines = o.optJSONArray("lines");
        } catch (Exception ignored) {
        }
        if (count <= 0 || lines == null || lines.length() == 0) {
            nm.cancel(PINNED_ID);
            return;
        }
        ensurePinnedChannel(ctx);

        StringBuilder big = new StringBuilder();
        int max = 10;
        for (int i = 0; i < lines.length() && i < max; i++) {
            if (i > 0) big.append('\n');
            big.append("· ").append(lines.optString(i));
        }
        if (lines.length() > max) big.append("\n… 还有 ").append(lines.length() - max).append(" 项");

        Intent open = new Intent(ctx, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = new Notification.Builder(ctx, PINNED_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle("今天还有 " + count + " 件事没做完")
                .setContentText(lines.optString(0))
                .setStyle(new Notification.BigTextStyle().bigText(big))
                .setContentIntent(pi)
                .setOngoing(true)
                .setAutoCancel(false)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_STATUS)
                .setVisibility(Notification.VISIBILITY_PUBLIC);
        nm.notify(PINNED_ID, b.build());
    }
}
