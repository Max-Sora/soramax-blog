// Pure shift reducer. No clock, DOM, storage or network.
const Hosting = ((data)=>{
  "use strict";
  const RULES={turns:8,start:76,target:310,minDone:14,maxPaid:2,build:[0,54,72],period:data.period};
  const catalog={
    thermal:{label:"热图工作室",base:19},
    baseline:{label:"星图计算社",base:26},
    heartbeat:{label:"长夜档案馆",base:57}
  };
  function valid(test,message){if(!test)throw new Error(message)}
  const sum=(a,key)=>a.reduce((s,r)=>s+r[key],0);
  function random(seed,turn){
    let n=(Math.imul(seed+29,2654435761)^Math.imul(turn,1013904223))>>>0;
    return max=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return Math.floor(n*max/4294967296)};
  }
  function create(seed=2068){
    valid(Number.isInteger(seed)&&seed>=1&&seed<=999999,"种子应为 1 到 999999 的整数");
    return {seed,turn:1,racks:1,heat:42,cash:RULES.start,cooling:false,queue:[],ledger:[],actions:[],rate:100};
  }
  function ended(s){return s.turn>RULES.turns}
  function market(s){
    if(ended(s))return [];
    const pick=random(s.seed,s.turn);
    return ["thermal","baseline",s.turn===8?"thermal":"heartbeat"].map((kind,i)=>{
      const m=data.batches[kind],cpu=m.cpu[pick(m.cpu.length)];
      const ttl=kind==="heartbeat"?2+pick(2):kind==="thermal"?1+pick(2):1;
      const base=catalog[kind].base+pick(6);
      const limit=[80,100,100,125,125][pick(5)];
      return {id:s.turn*10+i,kind,cpu,mem:m.mem,base,limit,deadline:Math.min(8,s.turn+ttl-1)};
    });
  }
  const price=(o,rate)=>Math.floor((o.base*rate+50)/100);
  function resources(s){
    valid(!ended(s),"本局已结束");
    const offset=random(s.seed,100+s.turn)(data.points.length);
    const ticks=Array.from({length:10},(_,i)=>data.points[(offset+i)%data.points.length]);
    const game=ticks.reduce((n,t)=>n+t[0],0),reserved=Math.max(data.headroom,...ticks.map(t=>t[1]));
    const total=s.racks*200,ram=s.racks*128;
    const fault=s.turn===4;
    const hot=s.heat>=74&&!s.cooling;
    const unavailable=Math.min(total-game,(fault?140:0)+(hot?60:0));
    return {total,ram,game,reserved,fault,hot,unavailable,cpu:total-game-unavailable,mem:ram-reserved,
            priorityUsed:ticks.reduce((n,t)=>n+Math.min(data.priority,t[0]),0)};
  }
  function forecast(s){
    const r=resources(s);
    let cpuLeft=r.cpu,memLeft=r.mem;
    const orders=[...s.queue].sort((a,b)=>a.deadline-b.deadline||a.id-b.id).map(o=>{
      const used=o.mem<=memLeft?Math.min(o.left,200,cpuLeft):0;
      cpuLeft-=used;
      if(used)memLeft-=o.mem;
      const left=o.left-used;
      const outcome=!left?"done":o.deadline===s.turn?"paid":"waiting";
      return {...o,used,left,outcome,income:outcome==="done"?o.quote:0,
              penalty:outcome==="paid"?Math.ceil(o.quote/2):0};
    });
    const used=r.cpu-cpuLeft;
    const income=sum(orders,"income"),penalty=sum(orders,"penalty");
    const power=2*s.racks+Math.ceil((used+r.game)/100)+(s.cooling?5:0);
    const heat=Math.max(30,s.heat+Math.ceil(20*(used+r.game)/r.total)-10+(r.fault?6:0)-(s.cooling?18:0));
    return {...r,turn:s.turn,orders,cpuLeft,memLeft,used,heat,income,penalty,power,
            net:income-penalty-power,done:orders.filter(o=>o.outcome==="done").length,
            paid:orders.filter(o=>o.outcome==="paid").length};
  }
  function totals(s){
    const done=sum(s.ledger,"done"),paid=sum(s.ledger,"paid");
    const income=sum(s.ledger,"income"),penalty=sum(s.ledger,"penalty"),power=sum(s.ledger,"power");
    const capex=RULES.build.slice(1,s.racks).reduce((n,v)=>n+v,0);
    const profit=income-penalty-power-capex;
    valid(s.cash===RULES.start+profit,"点数账目不平");
    return {done,paid,income,penalty,power,capex,profit,won:ended(s)&&s.cash>=RULES.target&&done>=RULES.minDone&&paid<=RULES.maxPaid};
  }
  function play(state,action){
    valid(!ended(state),"本局已结束");
    valid(typeof action==="string"&&state.actions.length<2048,"操作无效或记录过长");
    const s={...state,queue:[...state.queue],actions:[...state.actions,action]};
    if(action==="build"){
      const fee=RULES.build[s.racks];
      valid(s.racks<3&&s.cash>=fee,"机位已满或点数不足");
      s.racks++;s.cash-=fee;
    }else if(action==="cool"){
      s.cooling=!s.cooling;
    }else if(action==="next"){
      const result=forecast(s);
      s.cash+=result.net;s.heat=result.heat;s.cooling=false;
      s.queue=result.orders.filter(o=>o.outcome==="waiting").map(({used,outcome,income,penalty,...o})=>o);
      s.ledger=[...state.ledger,result];s.turn++;
    }else if(/^rate:(80|100|125)$/.test(action)){
      s.rate=Number(action.split(":")[1]);
    }else if(/^take:[0-2]$/.test(action)){
      const o=market(s)[Number(action.at(-1))];
      valid(!s.queue.some(q=>q.id===o.id),"重复接单");
      valid(s.rate<=o.limit,"超出租户预算");
      s.queue.push({...o,left:o.cpu,quote:price(o,s.rate),accepted:s.turn});
    }else if(/^undo:[0-2]$/.test(action)){
      const id=s.turn*10+Number(action.at(-1));
      valid(s.queue.some(o=>o.id===id&&o.accepted===s.turn),"仅可撤回本班新单");
      s.queue=s.queue.filter(o=>o.id!==id);
    }else throw new Error("未知操作");
    totals(s);
    return s;
  }
  function save(s){return JSON.stringify({v:1,seed:s.seed,actions:s.actions})}
  function load(text){
    valid(typeof text==="string"&&text.length<=32768,"存档过长");
    const x=JSON.parse(text);
    valid(x&&x.v===1&&Array.isArray(x.actions)&&x.actions.length<=2048&&
          Object.keys(x).sort().join()==="actions,seed,v","存档版本或字段错误");
    return x.actions.reduce(play,create(x.seed));
  }
  function compare(a,b){
    valid(a.seed===b.seed,"只能比较相同种子");
    const n=Math.min(a.ledger.length,b.ledger.length);
    const through=s=>n===0?create(s.seed):load(save({...s,actions:s.actions.slice(0,
      s.actions.reduce((idx,v,i)=>{if(v==="next")idx.push(i);return idx},[])[n-1]+1)}));
    const view=s=>{const at=through(s);return {cash:at.cash,...totals(at)}};
    return {turns:n,current:view(a),previous:view(b)};
  }
  return {RULES,catalog,create,market,price,resources,forecast,totals,play,ended,save,load,compare};
})(typeof module!=="undefined"?require("./data.js"):HostingData);
if(typeof module!=="undefined")module.exports=Hosting;
