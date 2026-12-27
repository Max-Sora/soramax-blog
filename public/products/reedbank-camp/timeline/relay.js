"use strict";
// No IO. Event order, packet draws and state layouts follow the original Python model.
(function(root){
const players=["A","B"], cells=[..."123"].flatMap(r=>[..."ABCD"].map(c=>c+r));
const costs={"雾帆":[2,1],"炭窑":[3,1],"绳桥":[2,2],"灯桩":[1,1]};
const reasons={ok:"已提交",occupied:"格子已占",short:"材料不足",changed:"目标已变",denied:"非本人设施"};
const labels={cmd:"请求",ack:"回执",push:"变更",pull:"补发请求",sync:"同步包"};
const check=(x,m)=>{if(!x)throw Error(m)};
const integer=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const exact=(x,names)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===names.length&&names.every(n=>Object.hasOwn(x,n));
function equal(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}
function validate(input){
  check(exact(input,["seed","links","orders"]),"输入应仅含 seed、links、orders");
  const {seed,links,orders}=input;
  check(integer(seed,0,4294967295),"种子应为 0 到 4294967295 的整数");
  if(links!==null){
    check(Array.isArray(links)&&links.length<=12,"断连应为最多 12 段的数组");
    const until={A:-1,B:-1};
    links.forEach((l,i)=>{
      check(Array.isArray(l)&&l.length===3&&players.includes(l[0])&&integer(l[1],0,89)&&integer(l[2],l[1]+1,90),"断连第 "+(i+1)+" 段应为 [玩家,断开,恢复]，0 ≤ 断开 < 恢复 ≤ 90");
      check(until[l[0]]<l[1],"同一玩家的断连请按时间排列，重叠或相接时请合并");
      until[l[0]]=l[2];
    });
  }
  if(orders!==null){
    check(Array.isArray(orders)&&integer(orders.length,1,80),"指令应为 1 到 80 条的数组");
    orders.forEach((o,i)=>{
      check(Array.isArray(o)&&integer(o[0],0,84)&&players.includes(o[1])&&cells.includes(o[2])&&
        (o[3]==="撤销"?o.length===5&&integer(o[4],1,80):o.length===4&&Object.keys(costs).includes(o[3])),
        "指令第 "+(i+1)+" 条的时刻、玩家、格位、设施或撤销版本有误");
    });
  }
  return input;
}
// MT19937 init_by_array with one unsigned seed word, matching Random(int).
function random(seed){
  const s=new Uint32Array(624);s[0]=19650218;
  const mix=(i,m)=>Math.imul(s[i-1]^(s[i-1]>>>30),m);
  for(let i=1;i<624;i++)s[i]=mix(i,1812433253)+i;
  let i=1;
  for(let j=0;j<1247;j++){
    s[i]=(s[i]^mix(i,j<624?1664525:1566083941))+(j<624?seed:-i);
    if(++i===624){s[0]=s[623];i=1}
  }
  s[0]=0x80000000;i=624;
  function word(){
    if(i===624){
      for(let j=0;j<624;j++){
        const y=(s[j]&0x80000000)|(s[(j+1)%624]&0x7fffffff);
        s[j]=s[(j+397)%624]^(y>>>1)^((y&1)?0x9908b0df:0);
      }
      i=0;
    }
    let y=s[i++];y^=y>>>11;y^=(y<<7)&0x9d2c5680;y^=(y<<15)&0xefc60000;return (y^(y>>>18))>>>0;
  }
  function below(n){let v;do{v=word()>>>Math.clz32(n)}while(v>=n);return v}
  return {below,choice:a=>a[below(a.length)],unit:()=>((word()>>>5)*67108864+(word()>>>6))/9007199254740992};
}
const scripted=[[0,"A","B2","雾帆"],[0,"B","B2","炭窑"],[6,"B","A1","灯桩"],[12,"A","C1","绳桥"],
  [25,"B","B1","雾帆"],[26,"B","D1","灯桩"],[27,"B","C2","绳桥"],[28,"B","D2","炭窑"],[29,"B","A3","灯桩"],
  [35,"A","B3","绳桥"],[36,"B","A1","撤销",2],[41,"B","A1","雾帆"],[46,"B","A1","撤销",2]];
function run(input){
  const {seed,links,orders}=validate(input), rng=random(seed);
  const states=[[0,[22,13],Array(12).fill(null)]], commands=[], frames=[], counts={}, log=[], receipts=new Map();
  let host=states[0],tick=0,away,waiting=0,winner;
  const clients=players.map(()=>({online:true,state:states[0],pending:new Map(),out:new Map(),number:0,highest:0}));
  const client=p=>clients[players.indexOf(p)], agenda=Array.from({length:171},()=>[]);
  const inc=(k,n=1)=>counts[k]=(counts[k]||0)+n;
  function mark(tag,who,msg){
    frames.push({t:tick,tag,who,msg,rev:[host[0],...clients.map(c=>c.state[0])],online:clients.map(c=>c.online),
      gaps:clients.map(c=>c.pending.size),waiting:clients.map(c=>c.out.size)});
  }
  function send(kind,p,data){
    const copies=rng.unit()<.31?2:1;inc("copies",copies-1);
    for(let j=0;j<copies;j++){agenda[tick+1+rng.below(tick<55?3:9)].push([kind,p,data]);waiting++}
  }
  function link(p,on){
    const c=client(p);c.online=on;
    if(on){send("pull",p,c.state[0]);for(const cmd of c.out.values())send("cmd",p,cmd)}
    mark("link",p,on?"重连 · 从 r"+c.state[0]+" 请求补发":"断线 · 暂停接收");
  }
  function issue(p,cell,kind,target=0){
    const c=client(p),n=++c.number,cmd=[p,n,cell,kind,target];
    commands.push([tick,cmd]);c.out.set(n,cmd);
    if(c.online)send("cmd",p,cmd);
    mark("issue",p,p+"#"+n+" · "+cell+" "+kind+(kind==="撤销"?" r"+target:"")+(c.online?"":" · 离线暂存"));
  }
  function decide(cmd){
    const [p,n,cell,kind,target]=cmd,c=client(p),key=p+"#"+n,prior=receipts.get(key);
    const [prev,stock,grid]=host,ix=cells.indexOf(cell),old=grid[ix],undo=kind==="撤销";
    let code="ok",rev=prev;
    if(prior){
      check(equal(prior.cmd,cmd),"编号冲突");({code,rev}=prior);
      if(code==="ok")inc("accepted_replays");
    }else{
      if(undo&&old?.[2]!==target)code="changed";
      else if(undo&&old[0]!==p)code="denied";
      else if(!undo&&old)code="occupied";
      else {
        const price=costs[undo?old[1]:kind],next=stock.map((a,j)=>a+(undo?1:-1)*price[j]);
        if(Math.min(...next)<0)code="short";
        else{
          rev++;const board=grid.slice();board[ix]=undo?null:[p,kind,rev];
          // Reprice every occupied cell independently of the transaction.
          const left=[22,13];
          for(const piece of board)if(piece)costs[piece[1]].forEach((a,j)=>left[j]-=a);
          check(equal(left,next)&&rev===states.length,"材料或版本不守恒");
          host=[rev,next,board];states.push(host);
          const event=[rev,ix,board[ix],next];log.push(event);if(log.length>3)log.shift();
          if(n===1)winner=p;
          for(const dest of players)send("push",dest,[event]);
        }
      }
      receipts.set(key,{cmd,code,rev});inc(code);
      if(n<c.highest)inc("reordered_cmd");c.highest=Math.max(n,c.highest);
    }
    const tag=prior?"retry":code==="ok"?"commit":"reject";inc(tag);
    send("ack",p,[n,rev]);
    mark(tag,p,key+" · "+cell+" "+kind+" · "+(prior?"复用回执 · ":"")+reasons[code]+" r"+rev);
  }
  function deliver(kind,p,data){
    const c=client(p),old=c.state[0];
    if((!c.online&&["ack","push","sync"].includes(kind))||(tick>=55&&tick<96&&rng.unit()<.15)){
      inc("lost_"+kind);mark("loss",p,labels[kind]+"丢失");return;
    }
    if(kind==="cmd")return decide(data);
    if(kind==="ack"){
      const [n,r]=data;check(receipts.get(p+"#"+n)?.rev===r,"回执版本错误");
      if(c.out.delete(n))mark("ack",p,p+"#"+n+" · 收到回执 r"+r);
      return;
    }
    if(kind==="pull"){
      send("sync",p,data<host[0]-log.length?{snapshot:host}:log.filter(e=>e[0]>data));
      mark("pull",p,"请求 r"+data+" 之后的记录 · 主机 r"+host[0]);return;
    }
    if(data.snapshot){
      if(data.snapshot[0]>old){
        c.state=data.snapshot;
        for(const r of c.pending.keys())if(r<=c.state[0])c.pending.delete(r);
      }
    }else for(const e of data)if(e[0]>old)c.pending.set(e[0],e);
    while(c.pending.has(c.state[0]+1)){
      const [r,ix,piece,stock]=c.pending.get(c.state[0]+1),g=c.state[2].slice();
      c.pending.delete(r);g[ix]=piece;c.state=[r,stock,g];
    }
    const now=c.state[0];check(now>=old&&equal(c.state,states[now]),"副本偏离权威历史");
    let tag,what;
    if(kind==="sync"){
      tag=data.snapshot?"snapshot":"delta";what=data.snapshot?"快照 r"+data.snapshot[0]:"补发 "+data.length+" 条";
      if(now>old)inc(tag);
    }else if(data[0][0]>old+1){tag="gap";what="先到 r"+data[0][0]+" · 等待 r"+(old+1);inc(tag)}
    else if(now===old){inc("old_push");return}
    else {tag="push";what="收到 r"+data[0][0]}
    mark(tag,p,what+" · r"+old+" → r"+now);
  }
  function script(){
    if(links===null&&tick===62)away=rng.choice(players);
    for(const [p,start,end] of links??[["B",7,20],["A",23,49],[away,62,73]]){
      if(tick===start||tick===end)link(p,tick===end);
    }
    for(const [t,...args] of orders??scripted)if(tick===t)issue(...args);
    if(orders===null&&tick>=56&&tick<=84){
      const p=rng.choice(players),grid=client(p).state[2],occupied=grid.flatMap((x,i)=>x?[i]:[]);
      if(occupied.length&&rng.unit()<.38){
        const i=rng.choice(occupied);issue(p,cells[i],"撤销",grid[i][2]);
      }else issue(p,rng.choice(cells),rng.choice(Object.keys(costs)));
    }
  }
  const settled=()=>!waiting&&clients.every(c=>c.online&&!c.out.size&&!c.pending.size&&equal(c.state,host));
  mark("start","S","芦湾 · 共享仓启用");
  for(;tick<=160;tick++){
    script();
    for(const packet of agenda[tick]){waiting--;deliver(...packet)}
    if(tick<64)continue;
    for(const p of players){
      const c=client(p);if(!c.online)continue;
      if(tick%12===0)for(const cmd of c.out.values())send("cmd",p,cmd);
      if(tick<=130&&tick%13===0)send("pull",p,c.state[0]);
    }
    if(tick>=96&&settled())break;
  }
  check(tick<=160&&settled()&&commands.length===receipts.size&&(counts.commit||0)===host[0],"未清空队列或未收敛");
  if(links===null&&orders===null){
    check(counts.snapshot&&counts.delta&&players.map(p=>receipts.get(p+"#1").code).sort().join()==="occupied,ok","默认场景未覆盖恢复与争格");
    inc("won_"+winner);
  }
  mark("end","S","全部回执到齐 · 三端一致");
  return {seed,ticks:tick,counts,cells:cells.slice(),commands,states,frames,costs:structuredClone(costs)};
}
function replay(input){
  const trace=run(input);check(equal(trace,run(input)),"两次计算结果不一致");return trace;
}
function open(obj){
  let input,view,expected;
  switch(obj?.format){
    case "reedbank-cursor/1":
      check(exact(obj,["format","seed","index","filter","speed"])&&obj.seed===42,"旧书签应属于种子 42");
      input={seed:42,links:null,orders:null};view={index:obj.index,filter:obj.filter,speed:obj.speed};break;
    case "reedbank-cursor/2":
    case "reedbank-replay/1":{
      const full=obj.format==="reedbank-replay/1";
      check(exact(obj,full?["format","input","view","trace"]:["format","input","view"]),"工程字段不完整");
      input=obj.input;view=obj.view;if(full)expected=obj.trace;break;
    }
    default:
      if(obj&&Array.isArray(obj.frames)){input={seed:obj.seed,links:null,orders:null};expected=obj}
      else input=obj;
  }
  const trace=replay(input);
  if(expected!==undefined)check(equal(trace,expected),"复算结果不符，请检查输入和轨迹");
  if(view!==undefined)check(exact(view,["index","speed","filter"])&&integer(view.index,0,trace.frames.length-1)&&
    ["600","220","65"].includes(view.speed)&&["","commit reject retry","link pull delta snapshot gap","loss retry"].includes(view.filter),"书签位置、速度或筛选无效");
  return {trace,input,view};
}
const api=Object.freeze({run,replay,open,validate,equal});
if(typeof module!=="undefined")module.exports=api;else root.ReedRelay=api;
})(globalThis);
