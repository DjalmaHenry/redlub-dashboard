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
 static final int ACCENT=0xffE4002B, INK=0xff19191c, LIGHT=0xffF7F7F8;
 LinearLayout page,header,footer;
 int homeY,filter;
 LinearLayout row(LinearLayout parent){
  LinearLayout line=new LinearLayout(this);line.setGravity(Gravity.CENTER_VERTICAL);parent.addView(line);return line;
 }
 void style(Button b,boolean primary){
  GradientDrawable bg=new GradientDrawable();bg.setColor(primary?ACCENT:LIGHT);bg.setCornerRadius(dp(10));
  b.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x22000000),bg,null));
  b.setTextColor(primary?-1:INK);b.setTextSize(14);b.setPadding(dp(6),dp(6),dp(6),dp(6));b.setElevation(0);b.setStateListAnimator(null);
 }
 void tab(LinearLayout bar,String name,boolean selected,Runnable action){
  Button b=button(bar,name,action);style(b,selected);
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.setMargins(dp(2),0,dp(2),0);b.setLayoutParams(lp);
 }
 void jump(int y){scroll.post(()->scroll.scrollTo(0,y));}
 void tracking(){
  boolean active=Store.prefs.getBoolean("autoGps",false);
  new AlertDialog.Builder(this).setTitle("Rastreamento por GPS")
   .setMessage("A RedLub recebe a localização deste celular continuamente, inclusive fora do expediente, em segundo plano e após reiniciar. Para a retomada automática, em Permissões → Localização, escolha Permitir o tempo todo.")
   .setNegativeButton("Voltar",null).setPositiveButton(active?"Permissões":"Ativar",(dialog,which)->{
    if(active) permissions();
    else {Store.prefs.edit().putBoolean("autoGps",true).apply();startGps();}
   }).show();
 }
 void permissions(){
  startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));
 }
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
  GradientDrawable bg=new GradientDrawable();bg.setColor(-1);bg.setCornerRadius(dp(12));bg.setStroke(1,0xffdedee1);panel.setBackground(bg);
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(12);page.addView(panel,lp);return panel;
 }
 TextView label(LinearLayout panel,String value,int size){
  TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(INK);
  if(size>=18)t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
  t.setPadding(0,dp(4),0,dp(6));panel.addView(t);return t;
 }
 Button button(LinearLayout panel,String title,Runnable action){
  Button b=new Button(this);b.setAllCaps(false);b.setText(title);b.setTextColor(-1);b.setMinHeight(dp(48));
  style(b,true);
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(8);
  panel.addView(b,lp);b.setOnClickListener(v->action.run());return b;
 }
 void toast(String msg){Toast.makeText(this,msg,Toast.LENGTH_LONG).show();}
 public void onCreate(Bundle b){
  super.onCreate(b);Store.init(this);
  Reminder.schedule(this,false);
  if(b==null)openReminder(getIntent());
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(-1);
  header=box();footer=box();root.addView(header);
  scroll=new ScrollView(this);scroll.setBackgroundColor(LIGHT);page=box();scroll.addView(page);
  root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));root.addView(footer);
  if(Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((v,i)->{android.graphics.Insets s=i.getInsets(WindowInsets.Type.systemBars());v.setPadding(s.left,s.top,s.right,s.bottom);return i;});
  setContentView(root);
 }
 void openReminder(Intent intent){
  if(!Reminder.OPEN.equals(intent.getAction()))return;
  route=Reminder.pending(this);
  closed=false;filter=route.isEmpty()?0:1;homeY=0;
  intent.setAction(null);
 }
 @Override protected void onNewIntent(Intent intent){
  super.onNewIntent(intent);
  if(Reminder.OPEN.equals(intent.getAction())){
   openReminder(intent);draw();jump(0);
  }
 }
 public void onResume(){
  super.onResume();Store.repaint=()->runOnUiThread(this::draw);
  draw();Store.executor.execute(Store::sync);
  if(Build.VERSION.SDK_INT>=33 && !Store.prefs.getBoolean("reminderPermissionAsked",false)
      && checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PERMISSION_GRANTED){
   Store.prefs.edit().putBoolean("reminderPermissionAsked",true).apply();
   requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},3);
   return;
  }
  if(!Store.key().isEmpty()&&Store.prefs.getBoolean("autoGps",false)&&BootReceiver.ready(this)){
   startForegroundService(new Intent(this,Tracker.class));
  }else if(!Store.key().isEmpty()&&!Store.prefs.getBoolean("gpsExplained",false)){
   Store.prefs.edit().putBoolean("gpsExplained",true).apply();
   tracking();
  }
 }
 public void onPause(){Store.repaint=null;super.onPause();}
 public void onBackPressed(){if(route.isEmpty())super.onBackPressed();else{route="";draw();jump(homeY);}}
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

  startForegroundService(new Intent(this,Tracker.class));draw();
  if(!BootReceiver.backgroundAllowed(this))tracking();
 }
 public void onRequestPermissionsResult(int id,String[] p,int[] answers){
  super.onRequestPermissionsResult(id,p,answers);
  if(id==3)return;
  if(answers.length>0&&answers[answers.length-1]==PERMISSION_GRANTED)startGps();else toast("Ative a localização precisa e as notificações nas permissões do app.");
 }
 void draw(){
  int y=scroll.getScrollY();try{render();jump(y);}catch(Exception e){toast("Confira a sincronização dos roteiros.");}
 }
 void render()throws Exception{
  page.removeAllViews();header.removeAllViews();footer.removeAllViews();
  footer.setVisibility(View.GONE);
  boolean pairing=Store.key().isEmpty()||Store.status.startsWith("Chave");
  if(pairing)label(header,"RedLub",26).setTextColor(ACCENT);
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
      Store.prefs.edit().putBoolean("revoked",false).apply();
      Store.status="Conectando";
      Store.sync();
      runOnUiThread(()->{
       if(!isFinishing()&&!isDestroyed()){
        Store.prefs.edit().putBoolean("gpsExplained",true).apply();
        tracking();
       }
      });
     }catch(Exception error){
      runOnUiThread(()->{key.setEnabled(true);toast(error instanceof SecurityException?"Código inválido, usado ou expirado":"Confira a conexão e tente novamente");});
     }
    });
   });return;
  }
  JSONArray queued=Store.queue();
  String today=java.time.LocalDate.now(java.time.ZoneId.of("America/Recife")).toString();
  footer.setVisibility(View.VISIBLE);
  LinearLayout top=row(header);
  TextView title=label(top,route.isEmpty()?"Roteiros":"Paradas",23);
  title.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
  boolean ready=Store.prefs.getBoolean("autoGps",false)&&BootReceiver.ready(this);
  boolean enabled=getSystemService(LocationManager.class).isProviderEnabled("gps");
  Button gps=button(top,!enabled?"Ativar GPS":!ready?"Configurar GPS":BootReceiver.backgroundAllowed(this)?"GPS automático":"GPS limitado",()->{
   if(!enabled)startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
   else tracking();
  });
  gps.setLayoutParams(new LinearLayout.LayoutParams(-2,-2));style(gps,false);
  label(header,Store.status+(queued.length()>0?"  ·  "+queued.length()+" na fila":""),13).setTextColor(0xff56565c);
  LinearLayout actions=row(footer);
  JSONObject data=Store.json("data");
  JSONArray routes=data.optJSONArray("routes"),stops=data.optJSONArray("stops");
  if(route.isEmpty()){
   LinearLayout tabs=row(header);
   tab(tabs,"Abertos",!closed,()->{closed=false;draw();jump(0);});
   tab(tabs,"Fechados",closed,()->{closed=true;draw();jump(0);});
   tab(actions,"Sincronizar agora",false,()->{toast("Sincronizando…");Store.executor.execute(Store::sync);});
   int shown=0;
   if(routes!=null)for(int i=0;i<routes.length();i++){
    JSONObject r=routes.getJSONObject(i);String rid=r.getString("id");
    boolean done=!r.isNull("concluido")||r.getString("expira").compareTo(today)<0;
    for(int j=0;j<queued.length();j++){JSONObject e=queued.getJSONObject(j);if(rid.equals(e.optString("rota"))&&"concluir".equals(e.optString("acao")))done=true;}
    if(done!=closed)continue;shown++;
    int total=0,count=0;
    for(int j=0;j<stops.length();j++){JSONObject s=stops.getJSONObject(j);if(rid.equals(s.optString("rota"))){total++;if(!s.isNull("feito"))count++;}}
    LinearLayout p=card();String[] day=r.getString("dia").split("-");
    label(p,day[2]+"/"+day[1]+"/"+day[0],20);label(p,count+" coletadas de "+total+" paradas",15);
    ProgressBar progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
    progress.setProgressTintList(android.content.res.ColorStateList.valueOf(ACCENT));progress.setMax(Math.max(1,total));progress.setProgress(count);p.addView(progress);
    Runnable open=()->{homeY=scroll.getScrollY();route=rid;filter=0;draw();jump(0);};
    p.setOnClickListener(v->open.run());style(button(p,closed?"Ver detalhes":"Abrir roteiro  →",open),!closed);
   }
   if(shown==0)label(page,routes==null?"Aguardando a primeira sincronização":closed?"Nenhum roteiro fechado":"Nenhum roteiro aberto",17);
   return;
  }
  tab(actions,"← Voltar",false,this::onBackPressed);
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
  int collected=0,remaining=0;
  for(JSONObject item:list.values()){
   if(!item.isNull("feito"))collected++;else if(item.isNull("adiado"))remaining++;
  }
  title.setText(java.time.LocalDate.parse(r.getString("dia")).format(java.time.format.DateTimeFormatter.ofPattern("dd/MM"))+"   ·   "+collected+"/"+list.size());
  LinearLayout tabs=row(header);
  tab(tabs,"Todas",filter==0,()->{filter=0;draw();jump(0);});
  int left=remaining;
  tab(tabs,"Faltam "+left,filter==1,()->{filter=1;draw();jump(0);});
  tab(tabs,"Coletadas",filter==2,()->{filter=2;draw();jump(0);});
  JSONObject current=r;
  if(!locked){
   tab(actions,"Odômetro",false,()->form(current,"km"));
   if(remaining>0)tab(actions,"+ Cliente",true,()->choose(data.optJSONArray("clients"),list));
   else {
    tab(actions,"Concluir",true,()->confirm(current,"concluir","Concluir o roteiro?"));
    style(button(page,"Adicionar cliente",()->choose(data.optJSONArray("clients"),list)),false);
   }
  }
  if(filter==1&&remaining==0)label(page,"Todas as paradas foram atendidas ou adiadas.",16);
  if(filter==2&&collected==0)label(page,"Nenhuma coleta registrada.",16);
  int number=0;
  for(JSONObject s:list.values()){
   boolean done=!s.isNull("feito"),later=!s.isNull("adiado");
   number++;
   if((filter==1&&(done||later))||(filter==2&&!done))continue;
   LinearLayout p=card();label(p,number+"    "+(done?"✓  Coletado":later?"◷  Adiado":"A coletar")+"   "+s.optString("horario",""),14).setTextColor(done||later?0xff56565c:ACCENT);
   label(p,s.optString("nome"),20);label(p,s.optString("endereco","Endereço pendente"),15);
   String contact=s.optString("contato","").trim();
   String pix=s.optString("pix","").trim();
   if(!contact.isEmpty())label(p,"Contato   "+contact,15).setTextIsSelectable(true);
   if(!pix.isEmpty())label(p,"Pix   "+pix,15).setTextIsSelectable(true);
   if(!s.isNull("valor_pix"))label(p,String.format(new Locale("pt","BR"),"Pix previsto  R$ %.2f",s.optDouble("valor_pix")/100),15);
   if(done)label(p,String.format(Locale.getDefault(),"%.2f L  ·  %.2f detergentes\nHCP R$ %.2f  ·  Cliente R$ %.2f",s.optDouble("litros",0),s.optDouble("detergente",0),s.optDouble("valor_hcp",0)/100,s.optDouble("valor_cliente",0)/100),15);
   if(!later&&!done){
    LinearLayout line=row(p);
    tab(line,"Traçar rota",false,()->navigate(s));
    if(!locked)tab(line,"Adiar",false,()->confirm(s,"adiar","Adiar esta coleta?"));
   }
   if(!locked&&!later)style(button(p,done?"Editar coleta":"Marcar como coletado",()->form(s,done?"editar":"coletar")),!done);
  }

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
  LinearLayout panel=box();
  EditText search=new EditText(this);search.setSingleLine();search.setHint("Buscar por nome ou endereço");panel.addView(search);
  ListView results=new ListView(this);panel.addView(results,new LinearLayout.LayoutParams(-1,dp(300)));
  ArrayList<JSONObject> visible=new ArrayList<>();
  Runnable refresh=()->{
   visible.clear();names.clear();
   String term=search.getText().toString().trim().toLowerCase(Locale.ROOT);
   for(JSONObject item:options){
    String text=item.optString("nome")+"\n"+item.optString("endereco","");
    if(text.toLowerCase(Locale.ROOT).contains(term)){visible.add(item);names.add(text);}
   }
   results.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_list_item_1,names));
  };
  refresh.run();
  search.addTextChangedListener(new android.text.TextWatcher(){
   public void beforeTextChanged(CharSequence s,int a,int b,int c){}
   public void onTextChanged(CharSequence s,int a,int b,int c){}
   public void afterTextChanged(android.text.Editable s){refresh.run();}
  });
  AlertDialog picker=new AlertDialog.Builder(this).setTitle("Adicionar cliente").setView(panel).setNegativeButton("Cancelar",null).show();
  results.setOnItemClickListener((parent,view,i,id)->{
   try{JSONObject c=visible.get(i);c.put("cliente",c.getInt("id")).put("destinoLat",c.opt("lat")).put("destinoLng",c.opt("lng"));
    filter=0;
    save(new JSONObject().put("acao","adicionar").put("local",c).put("cliente",c.getInt("id")));
    picker.dismiss();scroll.post(()->scroll.fullScroll(View.FOCUS_DOWN));
   }catch(Exception e){toast("Erro ao adicionar");}
  });
 }
 void confirm(JSONObject item,String action,String title){
  new AlertDialog.Builder(this).setTitle(title).setNegativeButton("Voltar",null).setPositiveButton("Confirmar",(d,w)->{
   try{save(new JSONObject().put("acao",action).put("cliente",item.optInt("cliente")));}catch(Exception e){toast("Erro ao salvar");}
  }).show();
 }
 void save(JSONObject e)throws Exception{
  Store.add(e.put("rota",route));if("concluir".equals(e.optString("acao"))){route="";closed=true;draw();jump(0);toast("Roteiro concluído");return;}draw();toast("Salvo no celular");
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


