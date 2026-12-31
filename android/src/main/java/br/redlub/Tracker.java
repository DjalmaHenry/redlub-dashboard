package br.redlub;

import android.app.*;
import android.location.*;
import android.os.*;
import android.content.*;
import org.json.JSONObject;

public class Tracker extends Service implements LocationListener {
 LocationManager manager;
 public IBinder onBind(Intent i){return null;}
 public int onStartCommand(Intent intent,int flags,int id){
  Store.init(this);
  if(Store.key().isEmpty()||!Store.prefs.getBoolean("autoGps",false)||!BootReceiver.ready(this)){stopSelf();return START_NOT_STICKY;}
  NotificationManager nm=getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel("gps","Rastreamento",NotificationManager.IMPORTANCE_LOW));
  PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Main.class),PendingIntent.FLAG_IMMUTABLE);
  startForeground(1,new Notification.Builder(this,"gps").setSmallIcon(android.R.drawable.ic_menu_mylocation)
    .setContentTitle("RedLub • GPS ativo").setContentText("Localização compartilhada com a empresa. Toque para gerenciar.")
    .setOngoing(true).setContentIntent(open).build());
  manager=getSystemService(LocationManager.class);
  try{
   for(String provider:new String[]{"gps","network"})if(manager.getAllProviders().contains(provider))
    manager.requestLocationUpdates(provider,30000,0,this);
  }catch(SecurityException e){stopSelf();return START_NOT_STICKY;}
  return START_STICKY;
 }
 public void onLocationChanged(Location p){
  Store.last=p;
  Store.executor.execute(()->{
   if(!Store.prefs.getBoolean("autoGps",false))return;
   try{Store.request(new JSONObject().put("acao","gps").put("instante",p.getTime()).put("lat",p.getLatitude()).put("lng",p.getLongitude()).put("precisao",p.getAccuracy()));}
   catch(SecurityException e){stopSelf();}
   catch(Exception ignored){/* Next fix will refresh the live position. */}
  });
 }
 public void onDestroy(){if(manager!=null)manager.removeUpdates(this);Store.last=null;super.onDestroy();}
 public void onStatusChanged(String s,int n,Bundle b){}
 public void onProviderEnabled(String s){}
 public void onProviderDisabled(String s){}
}
