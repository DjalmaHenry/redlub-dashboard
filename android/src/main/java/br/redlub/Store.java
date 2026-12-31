package br.redlub;

import android.content.*;
import android.location.Location;
import org.json.*;
import java.io.*;
import java.net.*;
import java.util.concurrent.*;

final class Store {
 static SharedPreferences prefs;
 static final ScheduledExecutorService executor=Executors.newSingleThreadScheduledExecutor();
 static volatile Location last;
 static volatile String status="Aguardando conexão";
 static volatile Runnable repaint;
 static synchronized void init(Context context){
  if(prefs!=null)return;
  prefs=context.getSharedPreferences("motorista",0);
  executor.scheduleWithFixedDelay(Store::sync,0,45,TimeUnit.SECONDS);
 }
 static String key(){return prefs.getString("key","");}
 static JSONObject json(String name){
  try{return new JSONObject(prefs.getString(name,"{}"));}catch(JSONException e){throw new IllegalStateException(e);}
 }
 static synchronized JSONArray queue(){
  try{return new JSONArray(prefs.getString("queue","[]"));}catch(JSONException e){throw new IllegalStateException(e);}
 }
 static synchronized void add(JSONObject event)throws Exception{
  event.put("id",java.util.UUID.randomUUID().toString()).put("instante",System.currentTimeMillis());
  Location point=last;
  if(point!=null&&Math.abs(System.currentTimeMillis()-point.getTime())<120000){
   event.put("lat",point.getLatitude()).put("lng",point.getLongitude());
  }
  if(!prefs.edit().putString("queue",queue().put(event).toString()).commit())throw new IOException("Falha ao salvar no celular");
  executor.execute(Store::sync);
 }
 static String request(JSONObject event)throws Exception{
  boolean pairing=event!=null&&event.has("codigo");
  HttpURLConnection conn=(HttpURLConnection)new URL("https://redlub-coletas.redlub-recife.workers.dev/api/mobile"+(pairing?"/vincular":"")).openConnection();
  try{
   conn.setConnectTimeout(12000);conn.setReadTimeout(20000);
   if(!pairing)conn.setRequestProperty("Authorization","Bearer "+key());
   if(event!=null){
    conn.setDoOutput(true);conn.setRequestProperty("Content-Type","application/json");
    try(OutputStream out=conn.getOutputStream()){out.write(event.toString().getBytes("UTF-8"));}
   }
   int code=conn.getResponseCode();
   if(code==403)throw new SecurityException();
   if(code==409||code==400)throw new IllegalArgumentException();
   if(code!=200)throw new IOException();
   StringBuilder text=new StringBuilder();
   try(BufferedReader input=new BufferedReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))){
    String line;while((line=input.readLine())!=null)text.append(line);
   }
   return text.toString();
  }finally{conn.disconnect();}
 }
 static void sync(){
  if(key().isEmpty())return;
  try{
   JSONArray batch=queue();
   for(int i=0;i<batch.length();i++)request(batch.getJSONObject(i));
   String result=request(null);
   new JSONObject(result).getJSONArray("routes");
   synchronized(Store.class){
    JSONArray pending=queue();
    for(int i=0;i<batch.length();i++)pending.remove(0);
    if(!prefs.edit().putString("data",result).putString("queue",pending.toString()).commit())throw new IOException();
   }
   if(prefs.getBoolean("revoked",false))prefs.edit().putBoolean("revoked",false).apply();
   status="Sincronizado";
  }catch(SecurityException e){prefs.edit().putBoolean("revoked",true).apply();status="Chave inválida ou revogada";}
  catch(IllegalArgumentException e){status="Conflito na fila • confira com a administração";}
  catch(Exception e){status="Sem conexão • dados locais";}
  Runnable callback=repaint;if(callback!=null)callback.run();
 }
}
