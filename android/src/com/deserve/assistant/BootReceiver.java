package com.deserve.assistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        SharedPreferences sp = ctx.getSharedPreferences(Alarms.PREFS, Context.MODE_PRIVATE);
        String json = sp.getString(Alarms.KEY, null);
        if (json != null) Alarms.scheduleAll(ctx, json);
        Notifications.showPinned(ctx);
    }
}
