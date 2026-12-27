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
  const R=window.CampRecovery, C=window.XCamp;
  const $=id=>document.getElementById(id);
  const art=["mist","kiln","bridge","lamp","undo"];
  const icon=k=>'<svg aria-hidden="true"><use href="#'+art[C.kinds.indexOf(k)]+'"/></svg>';
  const warnings=["short","occupied","denied","changed","expired","lost"];
  let live=new R.Game(), game=live, mode="turn", tool="雾帆", movie=null, pos=0,timer=null;
  const locked=()=>Boolean(movie)||game.status!=="playing";
  const forecasts=new Map(R.points.map(p=>[p.seq,R.forecast(p.state)]));
  const points=[...R.points].reverse();
  $("point").innerHTML=points.map(p=>'<option value="'+p.seq+'">#'+p.seq+' · r'+p.state[0]+' · 苇 '+
    p.state[1][0]+' / 绳 '+p.state[1][1]+' · 建拆 '+forecasts.get(p.seq).count+' 次</option>').join("");
  $("point").value=30;
  function message(text="",style=""){
    $("flash").hidden=!text;$("flash").className=style;$("flash").textContent=text;
  }
  function renderBoard(){
    const actor=game.turn,client=game.room.clients[actor];
    const grid=mode==="turn"?client.state[2]:game.state[2];
    const preview=mode==="target";
    $("turn").textContent=(movie?"回放 · ":"")+(game.status==="won"?"已通关":game.status==="lost"?"潮水已至":
      "轮到 "+actor+" · "+(client.online?"在线":game.seat(actor).slot?"离线暂存":"等待入场"));
    for(const btn of $("views").querySelectorAll("button"))btn.setAttribute("aria-pressed",btn.dataset.view===mode);
    $("grid").innerHTML=grid.map((piece,i)=>{
      const goal=R.target[i],id=C.spec.cells[i],k=piece?.[1];
      const wrong=k!==goal, label=preview?goal:piece?(wrong?k+"→"+goal:k):"建"+goal;
      return '<button data-cell="'+id+'" class="tile '+(preview?"":(piece?.[0]||"empty")+(wrong?" bad":""))+
        '" title="'+id+" · 目标 "+goal+(piece?" · "+piece[0]+" "+k+" r"+piece[2]:" · 空格")+'" '+
        (locked()||mode!=="turn"||!game.seat(actor).slot?"disabled":"")+'>'+icon(preview?goal:k||goal)+
        '<span>'+id+'</span><strong>'+(preview?"":piece?.[0]||"")+'</strong><b>'+label+'</b></button>';
    }).join("");
    $("match").textContent="主机进度 "+(12-R.missing(game.state).length)+" / 12 格";
    $("tools").innerHTML=C.kinds.map((k,i)=>{
      const cost=C.spec.cost[k];
      return '<button data-tool="'+i+'" aria-pressed="'+(tool===k)+'" '+(locked()?"disabled":"")+'>'+
        icon(k)+k+"<small>"+(cost?"苇 "+cost[0]+" 绳 "+cost[1]:"原价退料")+"</small></button>";
    }).join("");
    const seat=game.seat(actor);
    const guide=movie?"正在回放，可在下方逐步查看或接手。":
      game.status!=="playing"?"可看本局回放，或点击新局再挑战。":
      mode!=="turn"?"此视角只读。切回当前视角或选配方继续建造。":
      !seat.slot?"请申请入场，等待递补或交棒给队友。":
      !seat.online?"离线计划不锁料。可先点格暂存，换手后仍需在到期前点「重连」。":
      !R.missing(game.state).length?"格局已复原。确认双方已建拆、都在线，再等待回执送达。":
      "选配方后点击地块。撤销需由原建造者操作。";
    $("guide").textContent=guide;
    for(const id of ["step","wait3","pass"])$(id).disabled=locked();
  }
  function comparison(){
    const pt=points.find(p=>p.seq===Number($("point").value));
    const diff=C.compare(game.state,pt.state);
    $("comparison").textContent=pt.name+" · 替换 "+diff.changes.length+" 格，剩 "+Math.max(0,R.DEADLINE-game.time-2)+" 拍。"+
      (forecasts.get(pt.seq).clear.length?"先处理 "+forecasts.get(pt.seq).clear.map(x=>x[0]+" 拆 "+x[1]).join("、")+"。":"");
    $("branch").textContent=game.branch?"已用 · #"+game.seq:"可回退 1 次";
    $("restore").disabled=locked()||game.branch>0||game.time+2>=R.DEADLINE;
  }
  function render(){
    const left=R.DEADLINE-game.time;
    $("clock").textContent="T+"+game.time+"　剩 "+left+" 拍";
    $("tide").innerHTML=Array.from({length:R.DEADLINE},(_,i)=>'<i class="'+(i<left?(left>5?"left":"low"):"")+'"></i>').join("");
    renderBoard();
    const [rev,stock]=game.state;
    $("stock").innerHTML='<span>苇材 <b>'+stock[0]+'</b> / 22</span><span>麻绳 <b>'+stock[1]+'</b> / 13</span>';
    $("balance").textContent=C.balance(game.state).valid?"✓ 物料守恒":"库存异常";
    $("sync").textContent="主机 r"+rev+" · 在途 "+game.room.queue.length+" 包 · 拆除按配方退回";
    $("members").innerHTML=C.spec.players.map(p=>{
      const c=game.room.clients[p],s=game.seat(p);
      const label=s.online?"在线":s.slot?"保位至 T+"+s.until:s.rank?"候补第 "+s.rank+" 位":"已超时";
      return '<div class="member"><div class="row"><b class="'+p+'">'+p+"　"+label+'</b><span>r'+c.state[0]+
        ' · 建拆 '+game.credits[p]+'</span></div><small>所见苇 '+c.state[1][0]+' / 绳 '+c.state[1][1]+
        '　待确认 '+c.outbox.size+'</small><div class="tools"><button id="link'+p+'" data-link="'+p+'" class="'+
        (s.online?"":"primary")+'" '+(locked()||s.rank?"disabled":"")+'>'+(s.online?"断线":s.slot?"重连":s.rank?"等待递补":"重新排队")+
        '</button><button id="retry'+p+'" data-retry="'+p+'" '+(locked()||!s.online||!c.outbox.size?"disabled":"")+'>重发待确认</button></div></div>';
    }).join("");
    $("boats").textContent=[...game.boats.values()].map(t=>"救援艇占座至 T+"+t).join("　");
    comparison();
    $("transport").hidden=!movie;
    $("prev").disabled=!pos;$("next").disabled=pos===movie?.length;
    $("seek").max=movie?.length||0;$("seek").value=pos;
    $("count").textContent=pos+" / "+(movie?.length||0);
    $("play").disabled=!movie?.length;
    $("take").disabled=game.status!=="playing";
    $("log").innerHTML=[...game.log].reverse().map(e=>'<div class="logrow '+(warnings.includes(e.code)?"warn":"")+
      '"><code>T+'+e.at+'</code><small>线 '+(e.branch+1)+'</small><span>'+e.text+'</span></div>').join("");
    $("log").scrollTop=0;
    $("tip").hidden=true;
    document.body.dataset.status=game.status;
    document.body.dataset.actions=game.actions.length;
    if(game.status==="won")message("重建成功！T+"+game.time+" 完成交接，双方已同步到 r"+rev+"。","win");
    if(game.status==="lost")message("涨潮封岸。还差 "+R.missing(game.state).length+" 格，检查双方建拆次数与回执。","alert");
  }
  function act(op){
    if(locked())return;
    try{
      const n=game.log.length;
      game.act(op);
      const added=game.log.slice(n);
      const event=added.find(e=>warnings.includes(e.code))||added.find(e=>e.code==="duplicate")||added.at(-1);
      message(event.text,warnings.includes(event.code)?"alert":"");
      mode="turn";render();
    }catch(e){message(e.message,"alert");}
  }
  function button(id,fn){
    $(id).onclick=e=>{const b=e.target.closest("button");if(b&&!b.disabled)fn(b.dataset);};
  }
  button("views",d=>{mode=d.view;renderBoard();});
  button("tools",d=>{tool=C.kinds[Number(d.tool)];mode="turn";renderBoard();});
  button("grid",d=>act(["build",game.turn,d.cell,tool]));
  button("members",d=>act(d.link?["link",d.link]:["retry",d.retry]));
  $("step").onclick=()=>act(["wait",1]);
  $("wait3").onclick=()=>act(["wait",3]);
  $("pass").onclick=()=>act(["pass",game.turn]);
  $("point").onchange=comparison;
  $("restore").onclick=()=>act(["restore",Number($("point").value)]);
  $("hint").onclick=()=>{
    const plan=R.forecast(game.state);
    $("tip").hidden=false;
    $("tip").textContent="按主机当前库存规划，不含在途意图。"+
      (plan.count===0?"还需确保双方都已贡献、上线且同步。":
      (plan.clear.length?"先由 "+plan.clear.map(([p,c])=>p+" 拆 "+c).join("、")+"。再建 ":"建造 ")+
      plan.build.map(([c,k])=>c+" "+k).join("、")+"。等待和交棒另计。");
  };
  function stop(){clearInterval(timer);timer=null;$("play").textContent="播放";}
  function seek(i){
    pos=i;game=new R.Game();
    for(const op of movie.slice(0,i))game.act(op);
    message("回放中 · 现场已暂停");render();
  }
  function resume(g){
    stop();live=g;game=g;movie=null;pos=0;mode="turn";tool="雾帆";
    message();render();
  }
  $("watch").onclick=()=>{
    stop();mode="turn";movie=$("movie").value==="live"?live.actions:window.CampRoutes[$("movie").value];seek(0);
  };
  $("prev").onclick=()=>{stop();seek(pos-1);};
  $("next").onclick=()=>{stop();seek(pos+1);};
  $("seek").oninput=e=>{stop();seek(Number(e.target.value));};
  $("play").onclick=()=>{
    if(timer)return stop();
    if(pos===movie.length)seek(0);
    $("play").textContent="暂停";
    timer=setInterval(()=>{seek(pos+1);if(pos===movie.length)stop();},800);
  };
  $("return").onclick=()=>resume(live);
  $("take").onclick=()=>resume(game);
  $("restart").onclick=()=>resume(new R.Game());
  $("save").onclick=()=>{
    const blob=new Blob([JSON.stringify(game.save())],{type:"application/json"});
    if(!document.dispatchEvent(new CustomEvent("camp-save",{detail:blob,cancelable:true})))return;
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);a.download="reedbank-t"+game.time+".json";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $("load").onclick=()=>$("file").click();
  $("file").onchange=async e=>{
    const file=e.target.files[0];e.target.value="";
    if(!file)return;
    try{
      if(file.size>1000000)throw Error("文件超过 1 MB");
      const saved=R.load(JSON.parse((await file.text()).replace(/^\uFEFF/,"")));
      resume(saved);
      if(game.status==="playing")message("存档已复算，可从 T+"+game.time+" 继续。");
    }catch(err){message("导入失败，保留现场 · "+err.message,"alert");}
  };
  render();
  remember("tide",()=>({
    live:live.save(),watching:movie!==null, source:$("movie").value,
    // The picker may have changed since the current replay started.
    reel:movie===live.actions?"live":Object.keys(window.CampRoutes).find(k=>window.CampRoutes[k]===movie),
    pos,mode,tool,point:$("point").value
  }),s=>{
    const restored=R.load(s.live);
    const reel=s.reel==="live"?restored.actions:Object.entries(window.CampRoutes).find(([id])=>id===s.reel)?.[1];
    if(s.watching&&(!reel||!validPos(s.pos,reel.length+1)))throw Error();
    live=game=restored;
    option("movie",s.source);option("point",s.point);
    if(C.kinds.includes(s.tool))tool=s.tool;
    if(["turn","host","target"].includes(s.mode))mode=s.mode;
    if(s.watching){movie=reel;seek(s.pos);}else render();
  });
})();
