package br.redlub;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import java.time.*;
import java.util.*;
import org.json.*;

public final class Reminder extends BroadcastReceiver {
    static final String OPEN = "br.redlub.OPEN_TODAY";
    private static final int ID = 102;
    private static final String CHANNEL = "coletas";

    static void schedule(Context context, boolean restart) {
        Intent intent = new Intent(context, Reminder.class);
        if (!restart && PendingIntent.getBroadcast(context, ID, intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE) != null) return;
        PendingIntent alarm = PendingIntent.getBroadcast(context, ID, intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        long hour = AlarmManager.INTERVAL_HOUR;
        context.getSystemService(AlarmManager.class).setInexactRepeating(
                AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + hour, hour, alarm);
    }

    static String pending(Context context) {
        SharedPreferences prefs = context.getSharedPreferences("motorista", 0);
        if (prefs.getString("key", "").isEmpty() || prefs.getBoolean("revoked", false)) return "";
        String today = LocalDate.now(ZoneId.of("America/Recife")).toString();
        try {
            Map<String, ?> snapshot = prefs.getAll();
            if (!snapshot.containsKey("data")) return "";
            JSONObject data = new JSONObject((String) snapshot.get("data"));
            JSONArray routes = data.getJSONArray("routes");
            JSONArray stops = data.getJSONArray("stops");
            JSONArray queue = new JSONArray(snapshot.containsKey("queue") ? (String) snapshot.get("queue") : "[]");
            Map<String, Set<Integer>> pending = new LinkedHashMap<>();
            for (int i = 0; i < routes.length(); i++) {
                JSONObject route = routes.getJSONObject(i);
                if (today.equals(route.optString("dia")) && route.isNull("concluido")
                        && route.optString("expira").compareTo(today) >= 0)
                    pending.put(route.getString("id"), new HashSet<>());
            }
            for (int i = 0; i < stops.length(); i++) {
                JSONObject stop = stops.getJSONObject(i);
                Set<Integer> clients = pending.get(stop.optString("rota"));
                if (clients != null && stop.isNull("feito") && stop.isNull("adiado"))
                    clients.add(stop.getInt("cliente"));
            }
            for (int i = 0; i < queue.length(); i++) {
                JSONObject event = queue.getJSONObject(i);
                String route = event.optString("rota");
                Set<Integer> clients = pending.get(route);
                if (clients == null) continue;
                switch (event.optString("acao")) {
                    case "concluir": pending.remove(route); break;
                    case "adicionar": clients.add(event.getInt("cliente")); break;
                    case "coletar":
                    case "adiar": clients.remove(event.getInt("cliente")); break;
                    default: break;
                }
            }
            for (Map.Entry<String, Set<Integer>> entry : pending.entrySet())
                if (!entry.getValue().isEmpty()) return entry.getKey();
        } catch (JSONException ignored) {
            // Wait for a complete snapshot.
        }
        return "";
    }

    @Override public void onReceive(Context context, Intent intent) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (pending(context).isEmpty()) {
            manager.cancel(ID);
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return;
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,
                "Lembretes de coleta", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(context, Main.class).setAction(OPEN)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        String text = "Marque como coletados os clientes que você já atendeu hoje.";
        manager.notify(ID, new Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_agenda)
                .setContentTitle("Confira as coletas de hoje")
                .setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true).setTimeoutAfter(AlarmManager.INTERVAL_HOUR)
                .setContentIntent(PendingIntent.getActivity(context, ID, open, PendingIntent.FLAG_IMMUTABLE))
                .build());
    }
}

