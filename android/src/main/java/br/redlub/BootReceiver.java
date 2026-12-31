package br.redlub;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

public final class BootReceiver extends BroadcastReceiver {
    static boolean backgroundAllowed(Context context) {
        return Build.VERSION.SDK_INT < 29 ||
            context.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    static boolean ready(Context context) {
        return context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED &&
            (Build.VERSION.SDK_INT < 33 ||
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED);
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        Reminder.schedule(context,true);
        android.content.SharedPreferences prefs =
            context.getSharedPreferences("motorista", Context.MODE_PRIVATE);
        if (!prefs.getBoolean("autoGps", false) || prefs.getString("key", "").isEmpty()
                || !ready(context) || !backgroundAllowed(context)) return;
        try {
            context.startForegroundService(new Intent(context, Tracker.class));
        } catch (IllegalStateException | SecurityException restricted) {
            // The next foreground launch retries when the system permits it.
        }
    }
}
