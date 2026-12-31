package br.redlub;

import android.app.*;
import static android.content.pm.PackageManager.PERMISSION_GRANTED;
import android.os.*;
import android.content.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import android.net.Uri;
import android.provider.Settings;
import android.location.LocationManager;
import org.json.*;
import java.util.*;

public class Main extends Activity {
 static final int GREEN=0xff006448, INK=0xff142822, LIGHT=0xffedf4f0;
 LinearLayout page;
 ScrollView scroll;
 String route="";
 boolean closed;
 int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
 LinearLayout box(){
  LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);
  panel.setPadding(dp(16),dp(12),dp(16),dp(12));return panel;
 }
 LinearLayout card(){
  LinearLayout panel=box();
  GradientDrawable bg=new GradientDrawable();bg.setColor(-1);bg.setCornerRadius(dp(16));panel.setBackground(bg);
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(12);page.addView(panel,lp);return panel;
 }
 TextView label(LinearLayout panel,String value,int size){
  TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(INK);
  if(size>=18)t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
  t.setPadding(0,dp(4),0,dp(6));panel.addView(t);return t;
 }
 Button button(LinearLayout panel,String title,Runnable action){
  Button b=new Button(this);b.setAllCaps(false);b.setText(title);b.setTextColor(-1);b.setMinHeight(dp(48));
  GradientDrawable bg=new GradientDrawable();bg.setColor(GREEN);bg.setCornerRadius(dp(12));b.setBackground(bg);
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(8);
  panel.addView(b,lp);b.setOnClickListener(v->action.run());return b;
 }
 void toast(String msg){Toast.makeText(this,msg,Toast.LENGTH_LONG).show();}
 public void onCreate(Bundle b){
  super.onCreate(b);Store.init(this);
  scroll=new ScrollView(this);scroll.setBackgroundColor(LIGHT);page=box();scroll.addView(page);setContentView(scroll);
  if(Build.VERSION.SDK_INT>=35)scroll.setOnApplyWindowInsetsListener((v,i)->{android.graphics.Insets s=i.getInsets(WindowInsets.Type.systemBars());v.setPadding(s.left,s.top,s.right,s.bottom);return i;});
 }
 public void onResume(){
  super.onResume();Store.repaint=()->runOnUiThread(this::draw);
  draw();Store.executor.execute(Store::sync);
  if(Store.prefs.getBoolean("tracking",false)&&checkSelfPermission("android.permission.ACCESS_FINE_LOCATION")==PERMISSION_GRANTED)startGps();
 }
 public void onPause(){Store.repaint=null;super.onPause();}
 public void onBackPressed(){if(route.isEmpty())super.onBackPressed();else{route="";draw();scroll.scrollTo(0,0);}}
 void startGps(){
  if(!getSystemService(LocationManager.class).isProviderEnabled("gps")){
   startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));return;
  }
  if(checkSelfPermission("android.permission.ACCESS_FINE_LOCATION")!=PERMISSION_GRANTED){
   requestPermissions(new String[]{"android.permission.ACCESS_COARSE_LOCATION","android.permission.ACCESS_FINE_LOCATION"},1);return;
  }
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PERMISSION_GRANTED){
   requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},2);return;
  }
  Store.prefs.edit().putBoolean("tracking",true).apply();
  startForegroundService(new Intent(this,Tracker.class));draw();
 }
 public void onRequestPermissionsResult(int id,String[] p,int[] answers){
  super.onRequestPermissionsResult(id,p,answers);
  if(answers.length>0&&answers[answers.length-1]==PERMISSION_GRANTED)startGps();else toast("Ative a localização precisa e as notificações nas permissões do app.");
 }
 void draw(){
  try{render();}catch(Exception e){toast("Confira a sincronização dos roteiros.");}
 }
 void render()throws Exception{
  page.removeAllViews();label(page,"RedLub   /   Coletas",22);
  if(Store.key().isEmpty()||Store.status.startsWith("Chave")){
   LinearLayout p=card();label(p,"Vincular celular",20);label(p,"Digite o código de uso único gerado em Rastreamento.",15);
   EditText key=new EditText(this);key.setHint("Código de 12 caracteres");p.addView(key);
   button(p,"Vincular",()->{
    String k=key.getText().toString().trim();
    if(!k.matches("[a-fA-F0-9]{12}")){toast("Confira o código");return;}
    if(!key.isEnabled())return;
    key.setEnabled(false);
    Store.executor.execute(()->{
     try{
      String session=new JSONObject(Store.request(new JSONObject().put("codigo",k))).getString("chave");
      if(!Store.prefs.edit().putString("key",session).commit())throw new java.io.IOException();
      Store.status="Conectando";
      Store.sync();
     }catch(Exception error){
      runOnUiThread(()->{key.setEnabled(true);toast(error instanceof SecurityException?"Código inválido, usado ou expirado":"Confira a conexão e tente novamente");});
     }
    });
   });return;
  }
  JSONArray queued=Store.queue();
  String today=java.time.LocalDate.now(java.time.ZoneId.of("America/Recife")).toString();
  label(page,Store.status+"  ·  "+queued.length()+" na fila",14);
  JSONObject data=Store.json("data");
  JSONArray routes=data.optJSONArray("routes"),stops=data.optJSONArray("stops");
  if(route.isEmpty()){
   button(page,closed?"Ver roteiros abertos":"Ver roteiros fechados",()->{closed=!closed;draw();});
   label(page,closed?"Fechados":"Abertos",24);
   if(routes!=null)for(int i=0;i<routes.length();i++){
    JSONObject r=routes.getJSONObject(i);String rid=r.getString("id");
    boolean done=!r.isNull("concluido")||r.getString("expira").compareTo(today)<0;
    for(int j=0;j<queued.length();j++){JSONObject e=queued.getJSONObject(j);if(rid.equals(e.optString("rota"))&&"concluir".equals(e.optString("acao")))done=true;}
    if(done!=closed)continue;
    int total=0,count=0;
    for(int j=0;j<stops.length();j++){JSONObject s=stops.getJSONObject(j);if(rid.equals(s.optString("rota"))){total++;if(!s.isNull("feito"))count++;}}
    LinearLayout p=card();String[] day=r.getString("dia").split("-");
    label(p,day[2]+"/"+day[1]+"/"+day[0],20);label(p,count+" coletadas de "+total+" paradas",15);
    button(p,"Abrir roteiro",()->{route=rid;draw();scroll.scrollTo(0,0);});
   }
   button(page,"Sincronizar",()->Store.executor.execute(Store::sync));
   LinearLayout p=card();label(p,"Localização da empresa",18);
   label(p,"Com GPS ativo, a RedLub recebe sua posição também em segundo plano, inclusive fora do roteiro.",15);
   boolean active=Store.prefs.getBoolean("tracking",false);
   button(p,active?"Pausar rastreamento":"Ativar rastreamento",()->{
    if(active){Store.prefs.edit().putBoolean("tracking",false).apply();stopService(new Intent(this,Tracker.class));draw();}
    else startGps();
   });return;
  }
  button(page,"‹  Roteiros",this::onBackPressed);
  if(routes==null)return;
  JSONObject r=null;
  for(int i=0;i<routes.length();i++)if(routes.getJSONObject(i).getString("id").equals(route))r=routes.getJSONObject(i);
  if(r==null){label(page,"Roteiro indisponível",18);return;}
  Map<Integer,JSONObject> list=new LinkedHashMap<>();
  for(int j=0;j<stops.length();j++){JSONObject s=stops.getJSONObject(j);if(route.equals(s.optString("rota")))list.put(s.getInt("cliente"),s);}
  boolean locked=closed||!r.isNull("concluido")||r.getString("dia").compareTo(today)>0||r.getString("expira").compareTo(today)<0;
  for(int j=0;j<queued.length();j++){
   JSONObject e=queued.getJSONObject(j);if(!route.equals(e.optString("rota")))continue;
   String action=e.optString("acao");
   if(action.equals("concluir"))locked=true;
   if(action.equals("km")){r.put("km_inicio",e.opt("inicio"));r.put("km_fim",e.opt("fim"));}
   int client=e.optInt("cliente");
   if(action.equals("adicionar"))list.put(client,e.getJSONObject("local"));
   JSONObject s=list.get(client);if(s==null)continue;
   if(action.equals("adiar"))s.put("adiado",true);
   if(action.equals("coletar")||action.equals("editar")){
    s.put("feito",true).put("litros",e.get("litros")).put("detergente",e.get("detergente")).put("valor_hcp",e.get("hcp")).put("valor_cliente",e.get("valor"));
   }
  }
  label(page,java.time.LocalDate.parse(r.getString("dia")).format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy")),20);
  JSONObject current=r;
  if(!locked){
   button(page,"Quilometragem",()->form(current,"km"));
   button(page,"Adicionar cliente",()->choose(data.optJSONArray("clients"),list));
  }
  boolean pending=false;int number=0;
  for(JSONObject s:list.values()){
   boolean done=!s.isNull("feito"),later=!s.isNull("adiado");
   LinearLayout p=card();label(p,(++number)+"   "+(done?"Coletado":later?"Adiado":"A coletar")+"   "+s.optString("horario",""),14);
   label(p,s.optString("nome"),20);label(p,s.optString("endereco","Endereço pendente"),15);
   label(p,s.optString("contato","")+"   Pix: "+s.optString("pix","—"),14).setTextIsSelectable(true);
   if(!s.isNull("valor_pix"))label(p,String.format(new Locale("pt","BR"),"Pix previsto  R$ %.2f",s.optDouble("valor_pix")/100),15);
   if(done)label(p,String.format(Locale.getDefault(),"%.2f L  ·  %.2f detergentes\nHCP R$ %.2f  ·  Cliente R$ %.2f",s.optDouble("litros",0),s.optDouble("detergente",0),s.optDouble("valor_hcp",0)/100,s.optDouble("valor_cliente",0)/100),15);
   if(!later&&!done){
    pending=true;
    button(p,"Abrir no mapa",()->navigate(s));
    if(!locked)button(p,"Adiar",()->confirm(s,"adiar","Adiar esta coleta?"));
   }
   if(!locked&&!later)button(p,done?"Editar coleta":"Marcar como coletado",()->form(s,done?"editar":"coletar"));
  }
  if(!locked&&!pending)button(page,"Concluir roteiro",()->confirm(current,"concluir","Concluir o roteiro?"));
 }
 void navigate(JSONObject s){
  String q=s.isNull("destinoLat")||s.isNull("destinoLng")?s.optString("endereco",""):s.optString("destinoLat")+","+s.optString("destinoLng");
  if(q.isEmpty()){toast("Destino sem endereço");return;}
  try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("geo:0,0?q="+Uri.encode(q))));}
  catch(ActivityNotFoundException e){toast("Instale um aplicativo de mapas.");}
 }
 void choose(JSONArray clients,Map<Integer,JSONObject> stops){
  List<JSONObject> options=new ArrayList<>();List<String> names=new ArrayList<>();
  for(int i=0;i<clients.length();i++){JSONObject item=clients.optJSONObject(i);if(!stops.containsKey(item.optInt("id"))){options.add(item);names.add(item.optString("nome"));}}
  new AlertDialog.Builder(this).setTitle("Adicionar cliente").setItems(names.toArray(new String[0]),(d,i)->{
   try{JSONObject c=options.get(i);c.put("cliente",c.getInt("id")).put("destinoLat",c.opt("lat")).put("destinoLng",c.opt("lng"));
    save(new JSONObject().put("acao","adicionar").put("local",c).put("cliente",c.getInt("id")));
   }catch(Exception e){toast("Erro ao adicionar");}
  }).show();
 }
 void confirm(JSONObject item,String action,String title){
  new AlertDialog.Builder(this).setTitle(title).setNegativeButton("Voltar",null).setPositiveButton("Confirmar",(d,w)->{
   try{save(new JSONObject().put("acao",action).put("cliente",item.optInt("cliente")));}catch(Exception e){toast("Erro ao salvar");}
  }).show();
 }
 void save(JSONObject e)throws Exception{
  Store.add(e.put("rota",route));draw();toast("Salvo no celular");
 }
 void form(JSONObject s,String action){
  boolean km=action.equals("km");
  String[] titles=km?new String[]{"Odômetro inicial","Odômetro final"}:new String[]{"Óleo (L)","Detergentes","Doação HCP (R$)","Cliente (R$)"};
  String[] keys=km?new String[]{"km_inicio","km_fim"}:new String[]{"litros","detergente","valor_hcp","valor_cliente"};
  String[] send=km?new String[]{"inicio","fim"}:new String[]{"litros","detergente","hcp","valor"};
  LinearLayout panel=box();EditText[] values=new EditText[keys.length];
  for(int i=0;i<keys.length;i++){
   label(panel,titles[i],14);EditText field=new EditText(this);field.setInputType(8194);
   if(!s.isNull(keys[i]))field.setText(String.valueOf(s.optDouble(keys[i])/(i>=2?100:1)));
   panel.addView(field);values[i]=field;
  }
  ScrollView body=new ScrollView(this);body.addView(panel);
  AlertDialog dialog=new AlertDialog.Builder(this).setTitle(km?"Quilometragem":s.optString("nome")).setView(body).setNegativeButton("Cancelar",null).setPositiveButton("Salvar",null).show();
  dialog.getButton(-1).setOnClickListener(v->{
   try{
    JSONObject e=new JSONObject().put("acao",action).put("cliente",s.optInt("cliente"));
    for(int i=0;i<keys.length;i++){
     String raw=values[i].getText().toString().trim().replace(',','.');
     if(raw.isEmpty()&&km)continue;
     double n=raw.isEmpty()?0:Double.parseDouble(raw);
     if(n<0||!Double.isFinite(n))throw new IllegalArgumentException();
     e.put(send[i],i>=2?Math.round(n*100):n);
    }
    if(km&&e.has("fim")&&e.has("inicio")&&e.getDouble("inicio")>e.getDouble("fim"))throw new IllegalArgumentException();
    save(e);dialog.dismiss();
   }catch(Exception error){toast("Confira os valores e o espaço no aparelho.");}
  });
 }
}

