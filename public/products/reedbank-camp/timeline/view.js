"use strict";
const $=id=>document.getElementById(id);
let d,frames,last;
const tags={start:"启用",link:"链路",issue:"发起",ack:"回执",loss:"丢包",gap:"乱序",
  retry:"去重",commit:"提交",reject:"拒绝",pull:"查询",delta:"增量",snapshot:"快照",end:"结束",push:"应用"};
const name=p=>p==="S"?"主机":p;
let pos=0,timer=null;
const x=i=>1000*i/last, y=r=>89-83*r/Math.max(1,d.states.length-1);
const colors=["#263c40","#007a72","#b4502a"];
function chart(){
 let svg="";
 for(let i=0;i<last;i++) for(let k=0;k<2;k++){
   if(!frames[i].online[k]) svg+='<rect x="'+x(i)+'" width="'+(x(i+1)-x(i)+.1)+'" height="94" fill="'+colors[k+1]+'" opacity=".11"/>';
 }
 for(let k=0;k<3;k++){
   let path="M0 89";
   frames.forEach((f,i)=>{if(i&&f.rev[k]!==frames[i-1].rev[k]) path+=" H"+x(i)+" V"+y(f.rev[k]);});
   svg+='<path d="'+path+' H1000" stroke="'+colors[k]+'" stroke-width="2.5" fill="none" stroke-dasharray="'+["none","12 6","3 4"][k]+'"/>';
 }
 $("chart").innerHTML=svg+'<line id="cursor" y1="0" y2="94" stroke="#d58721" stroke-width="3"/>';
}
function board(f,j){
 const [rev,stock,grid]=d.states[f.rev[j]], authority=d.states[f.rev[0]][2];
 const off=j&&!f.online[j-1], lag=f.rev[0]-rev;
 const cells=grid.map((p,i)=>{
  const diff=p?.[2]!==authority[i]?.[2];
  return '<div class="cell '+(p?p[0]:"")+(diff?" diff":"")+'"><span>'+d.cells[i]+(p?' · '+p[0]+' r'+p[2]:"")+'</span><b>'+(p?p[1]:"·")+'</b></div>';
 }).join("");
 const status=j?(off?"已断线":lag?"落后 "+lag+" 版":"已同步"):"权威状态";
 const hint=j?"待确认 "+f.waiting[j-1]+"　缓存变更 "+f.gaps[j-1]:"占用 "+grid.filter(Boolean).length+" / 12　日志窗口 3";
 return '<article class="'+(off?"off":"")+'"><div class="row"><h2 class="'+["","A","B"][j]+'">'+
 ["主机","玩家 A","玩家 B"][j]+' · '+status+'</h2><span class="chip">r'+rev+'</span></div>'+
 '<div class="stock">苇材 <b>'+stock[0]+'</b>麻绳 <b>'+stock[1]+'</b></div><div class="grid">'+cells+'</div><small>'+hint+'</small></article>';
}
function list(){
 const selected=$("filter").value;
 $("list").innerHTML=frames.map((f,i)=>selected&&!selected.split(" ").includes(f.tag)?"":(
 '<button id="e'+i+'" data-i="'+i+'"><span>T+'+f.t+'</span><b class="'+f.who+'">'+name(f.who)+'</b><span>'+tags[f.tag]+'</span><span>'+f.msg+'</span><code>'+f.rev.join(" / ")+'</code></button>')).join("");
}
function stop(){
 clearInterval(timer);timer=null;$("play").textContent="播放";
}
function draw(i){
 $("e"+pos)?.classList.remove("selected");
 pos=Math.max(0,Math.min(last,i));
 const f=frames[pos];
 $("counter").textContent=(pos+1)+" / "+frames.length;
 $("seek").value=pos;
 $("prev").disabled=!pos;$("next").disabled=pos===last;
 $("cursor").setAttribute("x1",x(pos));$("cursor").setAttribute("x2",x(pos));
 $("headline").innerHTML="<b>T+"+f.t+"　"+name(f.who)+" / "+tags[f.tag]+"</b>"+f.msg;
 $("boards").innerHTML=[0,1,2].map(j=>board(f,j)).join("");
 const row=$("e"+pos),box=$("list");
 if(row){
   row.classList.add("selected");
   const top=row.getBoundingClientRect().top-box.getBoundingClientRect().top;
   if(top<0||top+row.offsetHeight>box.clientHeight)box.scrollTop+=top-box.clientHeight/2;
 }
 if(pos===last)stop();
}
function jump(i){stop();draw(i);}
function play(){
 if(pos===last)draw(0);
 $("play").textContent="暂停";
 timer=setInterval(()=>draw(pos+1),Number($("speed").value));
}
$("play").onclick=()=>timer?stop():play();
$("speed").onchange=()=>{if(timer){stop();play();}};
$("prev").onclick=()=>jump(pos-1);$("next").onclick=()=>jump(pos+1);
$("seek").oninput=e=>jump(Number(e.target.value));
$("filter").onchange=()=>{list();draw(pos);};
$("chart").onclick=e=>{const r=$("chart").getBoundingClientRect();jump(Math.round(last*(e.clientX-r.left)/r.width));};
$("list").onclick=e=>{const row=e.target.closest("button");if(row)jump(Number(row.dataset.i));};

function mount(trace,view){
 stop();d=trace;frames=d.frames;last=frames.length-1;
 $("filter").value=view?.filter??"";$("speed").value=view?.speed??"220";
 const c=d.counts;
 $("intro").textContent="种子 "+d.seed+"　·　"+d.commands.length+" 条指令　·　"+frames.length+" 个事件　·　T+"+d.ticks+" 收敛";
 $("result").innerHTML="<b>三端一致 · r"+(d.states.length-1)+"</b><br>两次复算一致　·　库存守恒";
 $("stats").textContent="已提交 "+(c.commit||0)+"　拒绝 "+(c.reject||0)+"　去重 "+(c.retry||0)+"　乱序缺口 "+(c.gap||0)+"　有效增量 "+(c.delta||0)+"　有效快照 "+(c.snapshot||0);
$("note").textContent="虚拟链路仿真 · 格内标注所有者和建造版本，虚线框表示与主机不同。材料消耗（苇材 / 麻绳）　"+
 Object.entries(d.costs).map(([k,v])=>k+" "+v.join("/")).join("　")+"。回执只清除待确认项。";
$("seek").max=last;
document.querySelectorAll("[data-tag]").forEach(btn=>{
 const i=frames.findIndex(f=>btn.dataset.tag==="reject"?f.tag==="reject"&&f.msg.includes("格子已占"):f.tag===btn.dataset.tag);
 btn.disabled=i<0;btn.onclick=()=>jump(i);
});

 chart();list();draw(view?.index??Math.max(0,frames.findIndex(f=>f.tag==="snapshot")-1));
}
// One ephemeral UI session per view. Only canonical operations, never file handles or derived HTML.
function remember(view, snapshot, restore) {
  const key="soramax.products.reedbank-camp.v1."+view;
  const label=document.getElementById("tabStatus");
  const toggle=document.getElementById("keep");
  const warn=()=>{label.textContent="未暂存，请手动导出";};
  function persist(){
    try {
      sessionStorage.setItem(key,JSON.stringify(toggle.checked?snapshot():false));
      label.textContent=toggle.checked?"同标签续局 · 长期请导出":"仅手动导出";
    } catch {
      try {sessionStorage.setItem(key,"false");}catch{}
      warn();
    }
  }
  try {
    const saved=JSON.parse(sessionStorage.getItem(key));
    toggle.checked=saved!==false;
    if(saved){
      restore(saved);
      label.textContent="已续局 · 长期请导出";
    } else if(saved===false) label.textContent="仅手动导出";
  } catch {label.textContent="暂存不可用，请导入文件";}
  toggle.onchange=persist;
  // Save before navigation, including browser Back and refresh.
  window.addEventListener("pagehide",persist);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)persist();});
  for(const type of ["click","change","input"])document.addEventListener(type,()=>queueMicrotask(persist));
}
