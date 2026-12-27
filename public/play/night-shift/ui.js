"use strict";
const G=Hosting, $=id=>document.getElementById(id), R=G.RULES;
const ns="nightshift.v1.",cache=new Map();
let persisted=true, toastTimer;
function put(key,text){
  cache.set(key,text);
  try{localStorage.setItem(ns+key,text)}catch{persisted=false}
}
function read(key){
  try{return cache.get(key)??localStorage.getItem(ns+key)}catch{persisted=false;return cache.get(key)}
}
function restore(key){
  const text=read(key);
  if(!text)return null;
  try{return G.load(text)}catch{return null}
}
let s=restore("auto")||G.create();
const money=n=>(n>0?"+":"")+n;
function toast(text){
  clearTimeout(toastTimer);$("toast").textContent=text;
  toastTimer=setTimeout(()=>$("toast").textContent="",2900);
}
function modal(title,html){
  $("dialogTitle").textContent=title;
  $("content").innerHTML=html+'<p class="error" role="alert" id="error"></p>';
  if(!$("modal").open)$("modal").showModal();
  $("modal").scrollTop=0;
}
function closeModal(){$("modal").close()}
$("close").onclick=closeModal;
const btn=(act,label,cls="",disabled=false)=>'<button data-act="'+act+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
const line=(label,num,cls="")=>'<div class="row"><span>'+label+'</span><b class="'+cls+'">'+num+'</b></div>';
const stat=(label,value,goal,cls="")=>'<div class="stat"><small>'+label+'</small><strong class="'+cls+'">'+value+'</strong><em>'+goal+'</em></div>';
function gauge(label,filled,total,fixed,lost,unit){
 const width=n=>"width:"+100*n/total+"%";
 return '<div class="gauge"><label><b>'+label+'</b><span>剩余 '+(total-filled-fixed-lost)+' / '+total+' '+unit+'</span></label><div class="rail"><i class="fixed" style="'+width(fixed)+'"></i><i class="lost" style="'+width(lost)+'"></i><i style="'+width(filled)+'"></i></div></div>';
}
function draw(){
  const over=G.ended(s),t=G.totals(s), f=over?s.ledger.at(-1):G.forecast(s);
  $("seed").textContent="#"+s.seed+" ▾";
  $("stats").innerHTML='<div class="stat"><small>夜班进度</small><strong>'+Math.min(s.turn,8)+'</strong><em>/ 8 班</em><div class="shifts">'+Array.from({length:8},(_,i)=>'<i class="'+(i<s.turn-1?"past":i===s.turn-1?"now":"")+'"></i>').join("")+'</div></div>'+
    stat("余额 · 点",s.cash,"/ "+R.target,s.cash<0?"bad":"gold")+stat("交付 · 单",t.done,"/ "+R.minDone,"mint")+stat("赔付 · 单",t.paid,"≤ "+R.maxPaid,t.paid>2?"bad":"");
  $("hall").innerHTML=Art.hall(s)+'<div class="hallTop"><h2>A 区机房 <b class="mint">● '+s.racks+'/3 台</b></h2><span class="temp '+(s.heat>=74?"bad":"")+'">'+s.heat+'°C'+(over?"":" → "+f.heat+"°C")+'</span></div>';
  let alert=f.fault?"供电故障，本班损失 140 ms。":s.turn===3?"预警！下班供电故障，损失 140 ms。":f.hot?"温度过高，降频损失 60 ms。":"";
  $("resources").innerHTML=gauge("CPU · 时隙",f.used,f.total,f.game,f.unavailable,"ms")+gauge("内存",f.mem-f.memLeft,f.ram,f.reserved,0,"MiB")+
    '<p class="note">'+(over?"末班结算记录":'<b class="bad">'+alert+'</b> <span style="color:#bcafff">紫色</span> 游戏保障 '+f.game+' ms / '+f.reserved+' MiB · <span class="mint">青色</span> 订单')+'</p>'+
    (over?"":'<div class="buttons">'+btn("build",s.racks===3?"机位已满":"＋ 扩容 · "+R.build[s.racks]+" 点","warm",s.racks===3||s.cash<R.build[s.racks])+btn("cool",s.cooling?"✓ 强冷已开 · 取消":"❄ 强冷 · 5 点",s.cooling?"active":"")+'</div>');
  $("rates").style.display=over?"none":"grid";
  $("rates").innerHTML=[80,100,125].map((v,i)=>btn("rate:"+v,["促销 80%","标准 100%","高价 125%"][i],s.rate===v?"chosen":"")).join("");
  const message=t.won?"通关 · 机房盈利":"挑战结束 · 未达标";
  $("offers").innerHTML=over?'<div class="pane"><h2 class="gold">'+message+'</h2><p>余额 '+s.cash+' 点，交付 '+t.done+' 单，赔付 '+t.paid+' 单。</p>'+btn("result","查看结算","primary")+'</div>':
  G.market(s).map((o,i)=>{
    const order=s.queue.find(x=>x.id===o.id),quote=order?order.quote:G.price(o,s.rate),ok=o.limit>=s.rate;
    return '<article class="offer '+(order?"taken":"")+'">'+Art.icon(o.kind)+'<div><h3>'+G.catalog[o.kind].label+'</h3><div class="terms">'+o.cpu+' ms · '+o.mem+' MiB</div><small><span class="deadline">'+(o.deadline===s.turn?"本班交付":"第 "+o.deadline+" 班末交付")+'</span> · 限 '+G.price(o,o.limit)+' 点</small></div><div><div class="price '+(!order&&!ok?"bad":"gold")+'">'+quote+' <small>点</small></div>'+
    (order?btn("undo:"+i,"撤回"):btn("take:"+i,ok?"接单":"超价","primary",!ok))+'</div></article>';
  }).join("");
  $("queue").innerHTML='<div class="heading"><h2>'+(over?"末班记录":"交付队列")+' · '+f.orders.length+'</h2><span>到期优先 · 同期按单号</span></div>'+
    (f.orders.length?'<div class="orders">'+f.orders.map(o=>'<div class="ticket"><span>#'+o.id+' '+G.catalog[o.kind].label+' · 第'+o.deadline+'班</span><b class="'+(o.penalty?"bad":o.income?"mint":"gold")+'">'+(o.income?"交付 +"+o.income:o.penalty?"超时 −"+o.penalty:"余 "+o.left+" ms")+'</b></div>').join("")+'</div>':'<p class="empty">队列空闲。选择报价后接单，班末自动结算。长单最多推进 200 ms / 班。</p>');
  $("settle").innerHTML=over?'<div><b class="gold">'+message+'</b></div>'+btn("restart","同种子再战 →","primary"):
    '<div><div><span class="settleTitle">本班预计 </span><b class="'+(f.net>=0?"mint":"bad")+'">'+money(f.net)+' 点</b></div><div class="statline">交付 +'+f.income+'　电费 −'+f.power+'　<span class="'+(f.penalty?"bad":"")+'">赔付 −'+f.penalty+'</span></div></div>'+btn("next",s.turn===8?"末班结算 →":"结算本班 →","primary");
}
function install(next){
  s=next;put("auto",G.save(s));draw();
}
function start(seed){
  const next=G.create(seed);
  if(s.ledger.length)put("ref."+s.seed,G.save(s));
  closeModal();install(next);window.scrollTo(0,0);toast("第 1 班开始 · 种子 "+s.seed);
}
function summary(){
 const t=G.totals(s);
 modal("第 8 班结束 · #"+s.seed,'<div class="headline '+(t.won?'mint':'gold')+'">'+(t.won?"通关！夜班大亨":"未达标，再试一局")+'</div>'+
 '<div class="summary">'+line("交付 ≥ 14 单",t.done+" 单",t.done>=14?"mint":"bad")+line("赔付 ≤ 2 单",t.paid+" 单",t.paid<=2?"mint":"bad")+line("余额 ≥ 310 点",s.cash+" 点",s.cash>=310?"mint":"bad")+'</div>'+
 '<p>收入 '+t.income+' − 赔款 '+t.penalty+' − 电费 '+t.power+' − 扩容 '+t.capex+' = 净收益 '+t.profit+' 点。初始 76 点。</p><div class="buttons">'+btn("versus","同种对比")+btn("restart","同种子再战","primary")+'</div>');
}
function compare(){
 const ref=restore("ref."+s.seed);
 if(!ref||!s.ledger.length)return modal("同种对比 · #"+s.seed,"<p>至少结算一班，然后以相同种子重新开始。上一局将保留作对照。新局结算一班后，可对比相同班数的结果。</p>"+btn("new","选择种子"));
 const {turns,current:c,previous:p}=G.compare(s,ref);
 modal("同种对比 · #"+s.seed,'<p>仅对比两局均已结算的前 '+turns+' 班。相同种子下订单、故障和游戏负载一致。</p><table><tr><th>累计</th><th>上一局</th><th>本局</th><th>变化</th></tr>'+
 Object.entries({cash:"余额",profit:"净收益",done:"交付单",paid:"赔付单",penalty:"赔款",power:"电费",capex:"扩容"}).map(([k,v])=>'<tr><td>'+v+'</td><td>'+p[k]+'</td><td>'+c[k]+'</td><td>'+money(c[k]-p[k])+'</td></tr>').join("")+'</table>');
}
function saveDialog(){
 const prev=restore("manual");
 modal("存档与继续",'<p>'+(persisted?"每次操作在本浏览器自动保存。手动存档为独立槽。":"当前浏览器未提供持久存储，请复制存档文本。")+'<br>手动槽 '+(prev?'#'+prev.seed+' · 已结算 '+prev.ledger.length+' 班':'空')+'</p><div class="buttons">'+btn("saveSlot",prev?"覆盖手动槽":"手动保存","primary")+btn("loadSlot","读取手动槽","",!prev)+'</div><label>跨浏览器存档文本<textarea id="code" spellcheck="false"></textarea></label><div class="buttons">'+btn("selectCode","全选文本")+btn("import","导入并继续")+'</div><small>读档或导入将替换当前进度，请先保留所需存档。</small>');
 $("code").value=G.save(s);
 $("code").dispatchEvent(new Event("nightshift:save-ready", {bubbles:true}));
}
function newDialog(){
 modal("重新开局",'<label>挑战种子 · 1 至 999999<input type="number" id="newSeed" value="'+s.seed+'" min="1" max="999999" inputmode="numeric"></label><p>开新局会替换自动进度。已结算的本局将成为其种子的对照，手动槽保持不变。</p><div class="buttons">'+btn("roll","随机种子")+btn("start","开始新局","primary")+'</div>');
}
$("saves").onclick=saveDialog;$("seed").onclick=newDialog;$("compare").onclick=compare;
$("help").onclick=()=>modal("八班经营手册",'<p>从 76 点起步。第 8 班结束时余额至少 310 点，交付至少 14 单且赔付不超过 2 单，即可通关。</p><p>① 选报价档，租户只接受限价内的报价。接单时锁价，本班新单可撤回。未接的订单在班末离开。</p><p>② 每台二手机柜每班提供 200 ms 和 128 MiB。先保障游戏，再按到期班次和单号处理。内存不够就跳过；单笔每班最多用 200 ms。可提前看队列预测。</p><p>③ 第 4 班供电故障损失最多 140 ms。开班温度达到 74°C 时再损失 60 ms；强冷解除过热降频并额外降 18°C，电费增加 5 点。</p><p>④ 交付得报价，班末到期未完成则无收入并赔报价一半，向上取整。扩容立刻扣点。余额可为负。所有价格仅为游戏点数。</p>'+btn("dismiss","明白了","primary"));
$("log").onclick=()=>modal("收支账本",'<p>初始 76 点 · 扩容已支出 '+G.totals(s).capex+' 点 · 现余 '+s.cash+' 点</p><table><tr><th>班次</th><th>收入</th><th>电费</th><th>赔款</th><th>经营净额</th></tr>'+s.ledger.map(l=>'<tr><td>'+l.turn+(l.fault?" 故障":"")+'</td><td>'+l.income+'</td><td>'+l.power+'</td><td>'+l.penalty+'</td><td>'+money(l.net)+'</td></tr>').join("")+'</table>');
document.addEventListener("click",e=>{
 const b=e.target.closest("button[data-act]");if(!b||b.disabled)return;
 const a=b.dataset.act;
 try{
   if(a==="dismiss")return closeModal();
   if(a==="saveSlot"){put("manual",G.save(s));closeModal();return toast(persisted?"已保存至手动槽":"仅本页临时保存，请复制文本")}
   if(a==="loadSlot"||a==="import"){
     const other=G.load(a==="loadSlot"?read("manual"):$("code").value);
     closeModal();install(other);return toast("已恢复 · #"+s.seed);
   }
   if(a==="selectCode")return $("code").select();
   if(a==="result")return summary();
   if(a==="versus")return compare();
   if(a==="new")return newDialog();
   if(a==="roll"){$("newSeed").value=1+Math.floor(Math.random()*999999);return}
   if(a==="start")return start(Number($("newSeed").value));
   if(a==="restart")return start(s.seed);
   install(G.play(s,a));
   if(a==="next"){
     const l=s.ledger.at(-1);
     if(G.ended(s))return summary();
     toast("第 "+l.turn+" 班 · 交付 "+l.done+" 单，赔付 "+l.paid+" 单，净额 "+money(l.net)+" 点");
   }else if(a==="build")toast("扩容成功 · "+s.racks+" 台在线");
 }catch(err){if($("modal").open)$("error").textContent=err instanceof SyntaxError?"无法解析存档文本":err.message;else toast(err.message)}
});
draw();
if(!persisted)toast("无法自动存档，请使用存档文本");
