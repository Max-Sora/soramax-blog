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
function option(id,value){
  const el=document.getElementById(id);
  if([...el.options].some(x=>x.value===value))el.value=value;
}
function validPos(i,n){return Number.isInteger(i)&&i>=0&&i<n;}

(() => {
  "use strict";
  const {Session,starter,example,replay,hold,links}=window.CampQueue;
  const $=id=>document.getElementById(id);
  const verbs={join:"申请",drop:"断线",back:"返回",cancel:"取消"};
  const names={start:"营地开放",clock:"时钟推进",expire:"宽限到期",restart:"已从快照重启",
    hold:"断线保位",resume:"返回原座",retain:"恢复候补位置",admit:"入场",queue:"进入候补",
    cancel:"取消并释放",present:"已经在场或候补，保留原票",unchanged:"连接状态未变",
    stale:"请求已失效，未改动席位"};
  const groups={connection:["hold","resume","retain","expire","restart"],refused:["present","unchanged","stale"]};
  const rooms=[];
  let current=0, session, pos=null, timer=null, logKey="";
  const live=()=>rooms[current];
  const reading=()=>pos!==null;
  const index=()=>pos??session.frames.length-1;
  const frame=()=>session.frames[index()];
  const people=f=>f.seats.filter(Boolean).concat(f.line);
  const fmt=n=>String(n).padStart(2,"0");
  function selected() {
    const n=Number($("pid").value);
    return Number.isInteger(n)&&n>0&&n<=999?"P"+String(n).padStart(3,"0"):null;
  }
  function notice(text="") {
    $("notice").hidden=!text;
    $("notice").textContent=text;
  }
  function stop(){clearInterval(timer);timer=null;$("play").textContent="播放";}
  function addRoom(s) {
    rooms.push({session:s,buffer:[],pick:1});
    const option=document.createElement("option");
    option.textContent="营地 "+fmt(rooms.length)+" · "+s.gate.capacity+" 座";
    option.value=rooms.length-1;
    $("rooms").append(option);
    resume(rooms.length-1);
  }
  function resume(n) {
    stop();
    current=n;
    session=live().session;
    $("rooms").value=n;
    $("pid").value=live().pick;
    $("stage").checked=Boolean(live().buffer.length);
    logKey="";
    pos=null;
    notice();
    render();
  }
  function review(s) {
    session=s;logKey="";
    $("filter").value="all";
    notice();
    jump(0);
  }
  function jump(n) {
    stop();
    pos=Math.max(0,Math.min(n,session.frames.length-1));
    render();
  }
  function run(ops,dt=0,restart=false) {
    if(reading())return false;
    try {
      session.run(ops,session.gate.now+dt,restart);
      const last=session.current;
      notice(ops.length>1?"本批 "+ops.length+" 条 · "+session.frames.slice(-ops.length).map(f=>f.id+" "+names[f.code]).join(" / "):
        ops.length?describe(last,session.frames.at(-2)):"");
      render();
      return true;
    } catch(e){notice(e.message);return false;}
  }
  function describe(f,prior) {
    const who=f.ids?.join("、") || f.id || "";
    const verb=f.op?verbs[f.op[0]]+" · ":"";
    const place=f.id?f.line.findIndex(x=>x.id===f.id):-1;
    const rank=place<0?"":" · 现排第 "+(place+1)+" 位";
    const moves=f.moves.map(([id,n])=>id+" → "+fmt(n)+" 座");
    const sync=prior?links(prior,f).map(([,p,on])=>(p==="A"?"P001":"P002")+(on?" 接通营地":" 暂停同步")):[];
    return who+" "+verb+names[f.code]+rank+(moves.length?" · "+moves.join("，"):"")+(sync.length?" · "+sync.join("，"):"");
  }
  function seats(f) {
    const grace=session.gate.grace;
    const occupied=f.seats.filter(Boolean);
    const held=occupied.filter(hold).length;
    const ends=people(f).filter(hold).map(x=>x.until);
    const due=Math.min(...ends);
    $("usage").textContent=occupied.length===f.seats.length?"已满员":"可入场 "+(f.seats.length-occupied.length)+" 人";
    $("seats").innerHTML=f.seats.map((x,i)=>{
      const ticks=hold(x)?x.until-f.now:0;
      const status=!x?"等待入场":ticks?"保留 "+ticks+" 拍":"在线";
      const ratio=x?(ticks?ticks/grace:1):0;
      const rail=Array.from({length:12},(_,j)=>'<i class="'+(j<ratio*12?"on":"")+'"></i>').join("");
      return '<button class="seat '+(!x?"vacant":ticks?"held":"ready")+
        (x&&x.id===selected()?" selected":"")+'" '+(x?'data-id="'+x.id+'"':"disabled")+
        '><span>'+fmt(i+1)+' 座</span><b>'+(x?.id||"—")+'</b><span>'+status+'</span><span class="rail" aria-hidden="true">'+rail+'</span></button>';
    }).join("");
    $("counts").textContent="在线 "+(occupied.length-held)+"　保位 "+held+"　容量 "+f.seats.length;
    $("status").textContent="宽限 "+grace+" 拍 · 重启 "+f.restarts+" 次";
    $("now").textContent="T+"+f.now;
    $("deadline").textContent=ends.length?"最近到期 T+"+due+" · 剩 "+(due-f.now)+" 拍":"当前无人保位";
    $("due").disabled=reading()||!ends.length;
    $("returns").disabled=reading()||!ends.length;
    $("size").textContent=f.line.length+" 人";
    $("line").innerHTML=f.line.map((x,i)=>'<button data-id="'+x.id+'" class="queueRow '+
      (hold(x)?"held ":"")+(x.id===selected()?"selected":"")+'"><span>'+fmt(i+1)+'</span><b>'+x.id+
      '</b><span>#'+x.ticket+'</span><span>'+(hold(x)?"断线 · 余 "+(x.until-f.now)+" 拍":"等待递补")+'</span></button>').join("")
      ||'<p class="hint">暂无候补，下一张票为 #'+(f.serial+1)+'</p>';
  }
  function selection(f) {
    const id=selected(), x=people(f).find(x=>x.id===id);
    const seat=x?f.seats.indexOf(x):-1;
    $("selected").textContent=!id?"请输入 1–999":!x?id+" · 尚无席位或票，可申请":
      id+" · #"+x.ticket+" · "+(seat>=0?fmt(seat+1)+" 座":"第 "+(f.line.indexOf(x)+1)+" 位")+
      (hold(x)?" · T+"+x.until+" 到期":" · 已连接");
    for(const el of document.querySelectorAll("[data-op]"))el.disabled=reading()||!id;
    for(const id of ["stage","step","five","restart","downtime"])$(id).disabled=reading();
    $("repeat").disabled=reading()||!session.batches.some(b=>b.ops.length);
    $("commit").disabled=reading()||!live().buffer.length;
    $("commit").textContent="提交批次"+(!reading()&&live().buffer.length?" ("+live().buffer.length+")":"");
    $("buffer").innerHTML=reading()?"":live().buffer.map(([op,p],i)=>
      '<button data-remove="'+i+'" title="移出暂存">'+p+" "+verbs[op]+" ×</button>").join("");
  }
  function timeline(f) {
    const frames=session.frames,i=index();
    $("event").textContent="T+"+f.now+" · "+describe(f,frames[i-1]);
    $("first").disabled=$("prev").disabled=!i;
    $("next").disabled=i===frames.length-1;
    $("play").disabled=frames.length===1;
    $("seek").value=0;
    $("seek").max=frames.length-1;
    $("seek").value=i;
    $("pos").textContent=(i+1)+" / "+frames.length;
    $("live").disabled=!reading();
    $("mode").textContent=reading()?"只读回放":"现场";
    const filter=$("filter").value;
    const key=filter+":"+frames.length+":"+i;
    if(key===logKey)return;
    logKey=key;
    const indices=[];
    for(let j=0;j<frames.length;j++) {
      const item=frames[j];
      if(filter==="all"||(filter==="move"?item.moves.length:groups[filter].includes(item.code)))indices.push(j);
    }
    const focus=indices.filter(n=>n<=i).length;
    const start=Math.max(0,Math.min(indices.length-80,focus-40));
    const shown=indices.slice(start,start+80);
    $("log").innerHTML=shown.map(j=>{
      const item=frames[j];
      return '<button id="f'+j+'" data-frame="'+j+'" class="'+(j===i?"current ":"")+
        (groups.refused.includes(item.code)?"refused":"")+'"><code>#'+(j+1)+'</code><code>T+'+item.now+
        '</code><span>'+describe(item,frames[j-1])+'</span></button>';
    }).join("")||'<p class="hint">此筛选下尚无事件</p>';
    const row=$("f"+(indices[focus-1]??indices[0]));
    const box=$("log");
    if(row)box.scrollTop+=row.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight/2;
  }
  function render() {
    $("adopt").disabled=!reading()||session===live().session;
    const f=frame();
    seats(f);selection(f);timeline(f);
  }
  $("rooms").onchange=e=>resume(Number(e.target.value));
  $("create").onclick=()=>{
    try{
      addRoom(new Session(Number($("capacity").value),Number($("grace").value)));
      $("setup").open=false;
    }catch(e){notice(e.message);}
  };
  $("pid").oninput=()=>{
    if(!reading()&&selected())live().pick=Number($("pid").value);
    selection(frame());seats(frame());
  };
  for(const key of ["line","seats"])$(key).onclick=e=>{
    const id=e.target.closest("[data-id]")?.dataset.id;
    if(id){$("pid").value=Number(id.slice(1));$("pid").oninput();}
  };
  for(const btn of document.querySelectorAll("[data-op]"))btn.onclick=()=>{
    if(reading()||!selected())return;
    const op=session.plan(btn.dataset.op,selected());
    if($("stage").checked){
      if(live().buffer.length>=64)return notice("每批最多 64 条");
      live().buffer.push(op);selection(frame());
      notice("已暂存 "+live().buffer.length+" 条。可继续选择人物或推进时钟。");
    }else run([op]);
  };
  $("buffer").onclick=e=>{
    const i=e.target.closest("[data-remove]")?.dataset.remove;
    if(!reading()&&i!==undefined){live().buffer.splice(Number(i),1);selection(frame());notice();}
  };
  $("commit").onclick=()=>{
    if(run(live().buffer)){live().buffer=[];$("stage").checked=false;selection(frame());}
  };
  $("returns").onclick=()=>run(people(frame()).filter(hold).map(x=>session.plan("back",x.id)));
  $("repeat").onclick=()=>run(session.batches.findLast(b=>b.ops.length).ops);
  $("step").onclick=()=>run([],1);
  $("five").onclick=()=>run([],5);
  $("due").onclick=()=>run([],Math.min(...people(frame()).filter(hold).map(x=>x.until))-frame().now);
  $("restart").onclick=()=>{
    const t=Number($("downtime").value);
    if(!Number.isInteger(t)||t<0||t>9999)return notice("停机拍数须为 0–9999");
    run([],t,true);
  };
  $("demo").onclick=()=>review(example());
  $("live").onclick=()=>resume(current);
  $("first").onclick=()=>jump(0);
  $("prev").onclick=()=>jump(index()-1);
  $("next").onclick=()=>jump(index()+1);
  $("seek").oninput=e=>jump(Number(e.target.value));
  $("play").onclick=()=>{
    if(timer)return stop();
    if(index()===session.frames.length-1)jump(0);
    $("play").textContent="暂停";
    timer=setInterval(()=>{
      pos=index()+1;
      render();
      if(pos===session.frames.length-1)stop();
    },540);
  };
  $("filter").onchange=render;
  $("log").onclick=e=>{
    const i=e.target.closest("[data-frame]")?.dataset.frame;
    if(i!==undefined)jump(Number(i));
  };
  $("import").onclick=()=>$("upload").click();
  $("upload").onchange=async e=>{
    const file=e.target.files[0];e.target.value="";
    if(!file)return;
    try{
      if(file.size>1_000_000)throw Error("录像超过 1 MB");
      review(replay(JSON.parse((await file.text()).replace(/^\uFEFF/,""))));
    }catch(err){notice("无法导入 · "+err.message);}
  };
  $("export").onclick=()=>{
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify(session.export())],{type:"application/json"}));
    a.download="reedbank-queue-"+session.gate.now+".json";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $("adopt").onclick=()=>{addRoom(session);notice("已按录像末尾新建营地，原营地仍可切回。");};
  remember("seats",()=>({
    rooms:rooms.map(r=>({data:r.session.export(),buffer:r.buffer,pick:r.pick})),
    current,pos,movie:session===live().session?null:session.export(),
    stage:$("stage").checked,filter:$("filter").value
  }),s=>{
    if(!Array.isArray(s.rooms)||!validPos(s.current,s.rooms.length))throw Error();
    const staged=s.rooms.map(r=>{
      if(!validPos(r.pick-1,999)||!Number.isInteger(r.pick)||!Array.isArray(r.buffer)||r.buffer.length>64)throw Error();
      r.buffer.forEach(window.CampQueue.validateOp);
      return {...r,session:replay(r.data)};
    });
    const shown=s.movie?replay(s.movie):staged[s.current].session;
    if((s.movie||s.pos!==null)&&!validPos(s.pos,shown.frames.length))throw Error();
    for(const r of staged){
      addRoom(r.session);live().pick=r.pick;live().buffer=r.buffer;
    }
    resume(s.current);option("filter",s.filter);$("stage").checked=!!s.stage;
    session=shown;pos=s.pos;logKey="";render();
  });
  if(!rooms.length)addRoom(starter());
})();
