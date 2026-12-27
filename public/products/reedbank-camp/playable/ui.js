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

/* Browser-only presentation and transport controls. */
(() => {
  "use strict";
  const {Room,spec,kinds,compare,balance,demo,replay} = window.XCamp;
  const $ = id => document.getElementById(id);
  const art = ["mist","kiln","bridge","lamp","undo"];
  const icon = kind => '<svg aria-hidden="true"><use href="#'+art[kinds.indexOf(kind)]+'"/></svg>';
  const role = p => p==="S" ? "主机":"玩家 "+p;
  const pieceName = piece => piece ? piece[0]+" 的"+piece[1]+" r"+piece[2] : "空地";
  const signed = n => (n>0?"+":"")+n;
  let live = new Room();
  let room = live, pos = null, seat = "A", tool = "雾帆", pin = null, timer = null;
  let lastSeat = "A", livePin = null, previousLog = "";
  const at = () => pos ?? room.frames.length-1;
  const frame = () => room.frames[at()];
  const stateOf = (f,p) => p==="S" ? f.S : f[p].state;
  const reading = () => pos !== null;
  function notice(text="") {
    $("notice").hidden = !text;
    $("notice").textContent = text;
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    $("play").textContent = "播放";
  }
  function act(action) {
    if (reading()) return;
    try {
      notice();
      if(live.actions.length>=3000) throw Error("已达录像上限，请导出保存。");
      const before=live.export();
      live.act(action);
      if(live.frames.length>20000||live.queue.length>2000){
        live=room=replay(before);
        throw Error("本次操作超出录像容量，已保留上一步。");
      }
      if (action[0]==="build") seat = live.turn;
      render();
    } catch (e) { notice(e.message); }
  }
  function browse(i) {
    if (!reading() && room===live) lastSeat = seat;
    pos = Math.max(0,Math.min(i,room.frames.length-1));
    render();
  }
  function jump(i) { stop(); browse(i); }
  function openMovie(movie) {
    if (!reading()) lastSeat = seat;
    if (room===live) livePin = pin;
    room = movie;
    pin = null;
    seat = "S";
    previousLog = "";
    notice();
    jump(0);
  }
  function resume() {
    stop();
    if (room!==live) pin = livePin;
    room = live;
    seat = lastSeat;
    pos = null;
    previousLog = "";
    notice();
    render();
  }
  function board(f,state,diff) {
    const locked = reading() || seat==="S";
    $("title").textContent = reading() ? (room===live?"本局回放":"录像回放") :
      seat==="S"?"主机总览":"轮到 "+seat+(f[seat].online?"":" · 离线");
    $("seats").innerHTML = ["A","B","S"].map(p =>
      '<button data-seat="'+p+'" class="'+p+'" aria-pressed="'+(seat===p)+'">'+role(p)+'</button>').join("");
    $("grid").innerHTML = state[2].map((piece,i)=>{
      const cell = spec.cells[i];
      const changed = diff.changes.some(([id])=>id===cell);
      const css = "tile "+(piece?.[0]||"")+(changed?" changed":"")+(f.cell===cell?" focus":"");
      const description = cell+" · "+pieceName(piece);
      return '<button class="'+css+'" data-cell="'+cell+'" aria-label="'+description+'" title="'+description+'"'+
        (locked?" disabled":"")+'><span class="cellid">'+cell+'</span>'+
        (piece ? icon(piece[1])+'<span class="owner">'+piece[0]+' · '+piece[1]+'</span>' :
          '<span class="plus">+</span>')+'</button>';
    }).join("");
    $("recipes").innerHTML = kinds.map(k=>{
      const price = spec.cost[k];
      return '<button data-kind="'+k+'" aria-pressed="'+(tool===k)+'"'+(locked?" disabled":"")+'>'+
        icon(k)+k+'<small>'+(price?"苇 "+price[0]+" · 绳 "+price[1]:"原价退料")+'</small></button>';
    }).join("");
    $("hint").textContent = reading()?"回放只读 · 可切换视角或固定快照。点「返回现场」继续原局。":
      seat==="S"?"主机只读 · 切换至玩家 A 或 B 建造。":
      f.tag==="issue"?f.msg+(f[f.who].online?"。等待主机裁决，可继续下单或送达全部。":"。重连 "+f.who+" 后才会送出。"):
      (tool==="撤销"?"点击本人建好的设施，按你看到的版本申请拆除。":"选设施后点格子，自动换手。可点同格争夺。")+
      (f[seat].online?" 用「送达全部」结算。":" 离线请求将在重连后送出。");
  }
  function ledger(state) {
    const {used,valid} = balance(state);
    $("check").textContent = valid?"✓ 物料守恒":"库存异常";
    $("stock").innerHTML = '<div class="resources">'+["苇材","麻绳"].map((name,j)=>
      '<div class="resource">'+name+'　<b>'+state[1][j]+'</b>+ '+used[j]+' = '+spec.stock[j]+
      '<meter min="0" max="'+spec.stock[j]+'" value="'+state[1][j]+'"></meter></div>').join("")+'</div>';
    $("version").textContent = role(seat)+"所见 · r"+state[0];
  }
  function network(f) {
    $("clock").textContent = "T+"+f.tick+" · 在途 "+f.inflight;
    const lock = reading()?" disabled":"";
    const channels = spec.players.map(p=>{
      const c = f[p];
      const options = Array.from({length:8},(_,i)=>'<option'+(i+1===c.delay?" selected":"")+'>'+(i+1)+'</option>').join("");
      return '<div class="channel"><div class="status"><b class="'+p+'">'+p+' · '+(c.online?"在线":"断线")+
        ' r'+c.state[0]+'</b><small>待确认 '+c.waiting+'　乱序缓存 '+c.gaps+'</small></div>'+
        '<div class="link"><label>单程 <select data-delay="'+p+'" aria-label="'+p+' 单程延迟"'+lock+'>'+options+'</select> 拍</label>'+
        '<button data-retry="'+p+'"'+(reading()||!c.online||!c.waiting?" disabled":"")+'>重发</button>'+
        '<button data-link="'+p+'" class="'+(c.online?"":"offline")+'"'+lock+'>'+(c.online?"断线":"重连")+'</button></div></div>';
    }).join("");
    if ($("links").dataset.rendered !== channels) {
      $("links").innerHTML = channels;
      $("links").dataset.rendered = channels;
    }
    $("step").disabled = $("auto").disabled = reading();
    $("flush").disabled = reading() || !f.inflight;
    let reject = null;
    for (let i=at();i>=0;i--) if (room.frames[i].tag==="reject") {reject=room.frames[i];break;}
    $("conflict").className = reject?"warn":"";
    $("conflict").textContent = reject ? "最近拒绝 T+"+reject.tick+" · "+reject.msg+"，未扣料" :
      "主机 r"+f.S[0]+" · "+(f.inflight?"传输中，先到的合法请求获胜。":
      f.A.online&&f.B.online?"同一拍到达时先发先得。":"离线期间可继续下单。");
  }
  function eventList() {
    const filter = $("filter").value;
    const key = [filter,room.frames.length].join("-");
    const box = $("log");
    if (previousLog!==key) {
      previousLog = key;
      const allow = {decision:["reject","commit","duplicate"],network:["link","gap","pull","snapshot","drop","delta"]};
      box.innerHTML = room.frames.map((f,i)=>filter!=="all"&&!allow[filter].includes(f.tag)?"":(
        '<button id="row'+i+'" class="'+f.tag+'" data-row="'+i+'"><span>#'+(i+1)+'</span><span>T+'+f.tick+'</span><span>'+
        f.msg+'</span><code>主/A/B '+[f.S[0],f.A.state[0],f.B.state[0]].join("/")+'</code></button>')).join("");
    }
    box.querySelector(".selected")?.classList.remove("selected");
    const row = $("row"+at());
    if (row) {
      row.classList.add("selected");
      const top = row.getBoundingClientRect().top-box.getBoundingClientRect().top;
      if (top<0 || top+row.offsetHeight>box.clientHeight) box.scrollTop+=top-box.clientHeight/2;
    } else if (!reading()) box.scrollTop=box.scrollHeight;
  }
  function render() {
    const f = frame(), state = stateOf(f,seat);
    const base = pin || {state:f.S, text:"同帧主机 r"+f.S[0]};
    const diff = compare(base.state,state);
    board(f,state,diff);
    ledger(state);
    network(f);
    $("pin").textContent = pin?"取消固定":"固定当前快照";
    $("live").disabled = !reading();
    $("adopt").disabled = !reading()||room===live;
    $("seek").max = room.frames.length-1;
    $("seek").value = at();
    $("count").textContent = (at()+1)+" / "+room.frames.length;
    $("prev").disabled = at()===0;
    $("next").disabled = at()===room.frames.length-1;
    $("play").disabled = room.frames.length<2;
    $("caption").textContent = (reading()?"回放":"现场")+"　T+"+f.tick+"　"+f.msg;
    $("comparison").innerHTML = base.text+" → "+role(seat)+" r"+state[0]+
      "　苇材 "+signed(diff.stock[0])+" · 麻绳 "+signed(diff.stock[1])+" · "+diff.changes.length+" 格变化"+
      (diff.changes.length?"<br>":"")+diff.changes.map(([id,from,to])=>
        "<span>"+id+"　"+pieceName(from)+" → "+pieceName(to)+"</span>").join("");
    eventList();
  }
  function onButton(id,run) {
    $(id).onclick = event => {
      const button = event.target.closest("button");
      if (button && !button.disabled) run(button.dataset);
    };
  }
  onButton("seats",d=>{seat=d.seat; render();});
  onButton("grid",d=>act(["build",seat,d.cell,tool]));
  onButton("recipes",d=>{tool=d.kind;render();});
  onButton("links",d=>{
    if (d.retry) act(["retry",d.retry]);
    else if (d.link) act(["link",d.link,!live.clients[d.link].online]);
  });
  $("links").onchange = e=>act(["delay",e.target.dataset.delay,Number(e.target.value)]);
  $("step").onclick = ()=>act(["step",1]);
  $("flush").onclick = ()=>act(["drain"]);
  setInterval(()=>{if (!reading() && $("auto").checked && live.queue.length) act(["step",1]);},650);
  $("pin").onclick = ()=>{
    pin = pin ? null : anchor(room,[at(),seat]);
    render();
  };
  $("live").onclick = resume;
  $("prev").onclick = ()=>jump(at()-1);
  $("next").onclick = ()=>jump(at()+1);
  $("seek").oninput = e=>jump(Number(e.target.value));
  $("filter").onchange = eventList;
  onButton("log",d=>jump(Number(d.row)));
  $("play").onclick = ()=>{
    if (timer) return stop();
    if (at()===room.frames.length-1) jump(0);
    $("play").textContent = "暂停";
    timer = setInterval(()=>{
      browse(at()+1);
      if (at()===room.frames.length-1) stop();
    },480);
  };
  $("sample").onclick = ()=>openMovie(demo());
  $("load").onclick = ()=>$("file").click();
  $("file").onchange = async e=>{
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size>1_000_000) throw Error("录像超过 1 MB");
      openMovie(replay(JSON.parse((await file.text()).replace(/^\uFEFF/,""))));
    } catch (error) { notice("未导入 · "+error.message); }
  };
  $("save").onclick = ()=>{
    if (room.actions.length>3000 || room.frames.length>20000 || room.frames.some(f=>f.inflight>2000)) {
      notice("长局录像可能超过本页导入上限，仍可导出完整操作记录供本地分析。");
    }
    const link = document.createElement("a");
    const blob = new Blob([JSON.stringify(room.export())],{type:"application/json"});
    link.href = URL.createObjectURL(blob);
    link.download = "x-camp-t"+room.tick+".json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  function anchor(r,ref){
    if(!ref||!validPos(ref[0],r.frames.length)||!["A","B","S"].includes(ref[1]))return null;
    const [i,p]=ref,state=stateOf(r.frames[i],p);
    return {ref,state,text:"固定 #"+(i+1)+" "+role(p)+" r"+state[0]};
  }
  $("adopt").onclick=()=>{
    live=room;lastSeat=live.turn;livePin=null;pin=null;resume();
    notice("已从录像末尾续建，在途请求仍待送达。");
  };
  render();
  remember("build",()=>({
    live:live.export(),movie:room===live?null:room.export(),pos,seat,lastSeat,tool,
    pin:pin?.ref,livePin:livePin?.ref,filter:$("filter").value
  }),s=>{
    const base=replay(s.live), shown=s.movie?replay(s.movie):base;
    if((s.movie||s.pos!==null)&&!validPos(s.pos,shown.frames.length))throw Error();
    live=base;room=shown;pos=s.pos;
    if(["A","B","S"].includes(s.seat))seat=s.seat;
    if(["A","B","S"].includes(s.lastSeat))lastSeat=s.lastSeat;
    if(kinds.includes(s.tool))tool=s.tool;
    option("filter",s.filter);
    $("auto").checked=false;
    pin=anchor(room,s.pin);livePin=anchor(live,s.livePin);
    previousLog="";render();
  });
})();
