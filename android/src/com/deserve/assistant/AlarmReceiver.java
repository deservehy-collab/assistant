package com.deserve.assistant;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.net.Uri;

public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        String id = intent.getStringExtra("id");
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        if (id == null || id.isEmpty()) id = "alarm";
        if (title == null || title.isEmpty()) title = "提醒";
        if (body == null) body = "";

        if (Alarms.SNOOZE.equals(action)) {
            Alarms.scheduleSnooze(ctx, intent);
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) nm.cancel(id.hashCode());
            return;
        }

        showNotification(ctx, id, title, body);
        if (Alarms.ACTION.equals(action)) Alarms.rescheduleNext(ctx, id);
    }

    private void showNotification(Context ctx, String id, String title, String body) {
        Notifications.ensureChannel(ctx);

        Intent open = new Intent(ctx, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(ctx, id.hashCode(), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent snooze = new Intent(ctx, AlarmReceiver.class)
                .setAction(Alarms.SNOOZE)
                .setData(Uri.parse("pa://snooze/" + Uri.encode(id)))
                .putExtra("id", id)
                .putExtra("title", title)
                .putExtra("body", body);
        PendingIntent snoozePi = PendingIntent.getBroadcast(ctx, 0, snooze,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Action snoozeAction = new Notification.Action.Builder(
                Icon.createWithResource(ctx, R.drawable.ic_notify), "10 分钟后提醒", snoozePi).build();

        Notification.Builder builder = new Notification.Builder(ctx, Notifications.CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(content)
                .addAction(snoozeAction)
                .setAutoCancel(true)
                .setShowWhen(true)
                .setWhen(System.currentTimeMillis());

        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(id.hashCode(), builder.build());
    }
}
