/* Two-player recovery challenge. No wall clock, browser API or external service. */
(function(root, factory){
  if(typeof module!=="undefined" && module.exports) module.exports=factory(
    require("./playable/engine.js"),require("./reconnect-queue/queue.js"),
    require("./craft-dependencies/planner.js"),require("./craft-dependencies/samples.js"),
    require("./points.js"));
  else root.CampRecovery=factory(root.XCamp,root.CampQueue,root.CraftPlanner,root.CraftSamples,root.CampPoints);
})(globalThis,function(Camp,Queue,Planner,Samples,Archive){
  "use strict";
  const FORMAT="camp-recovery/1", DEADLINE=24, GRACE=5;
  const cells=Camp.spec.cells, players=Camp.spec.players;
  const ids={A:"P001",B:"P002"};
  const points=Archive.points;
  const target=points.at(-1).state[2].map((piece,i)=>piece?.[1]||({"A3":"雾帆","D3":"灯桩"})[cells[i]]);
  const base=Samples["营地 · 原始四配方"];
  const requireValid=(condition,msg)=>{if(!condition)throw Error(msg);};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const canonical=x=>JSON.stringify(x,(_,v)=>v && typeof v==="object"&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  const same=(a,b)=>canonical(a)===canonical(b);
  const other=p=>p==="A"?"B":"A";
  const missing=state=>cells.filter((_,i)=>state[2][i]?.[1]!==target[i]);

  // Replay the real, out-of-order receipt prefix. A counter is a high-water mark.
  function openRoom(seq){
    const pt=points.find(x=>x.seq===seq);
    requireValid(pt,"恢复点无效");
    const r=new Camp.Room();
    for(const cmd of Archive.commands.slice(0,seq)){
      const reply=r.host.submit(cmd);
      r.record("submit",cmd,reply);
      if(reply[2])r.history.push(reply[3]);
    }
    requireValid(same(r.host.state,pt.state)&&r.host.receipts.size===seq,"恢复点与原主机不符");
    const snapshot=r.host.sync(0);
    const src=r.record("sync",0,snapshot);
    for(const p of players){
      const c=r.clients[p];
      c.counter=pt.next_id[p]-1;
      r.record("receive",[p,src],c.receive(snapshot));
      r.act(["delay",p,1]);
    }
    return r;
  }

  // Work out the real refund first. Incorrect buildings must leave their cells.
  // The planner then handles all outstanding facilities as a simultaneous goal.
  function forecast(state){
    const [,stock,grid]=state;
    const left=[...stock],clear=[],goal={},sites={};
    for(let i=0;i<grid.length;i++){
      const piece=grid[i],kind=target[i];
      if(piece?.[1]===kind)continue;
      if(piece){
        clear.push([piece[0],cells[i],piece[1]]);
        Camp.spec.cost[piece[1]].forEach((v,j)=>left[j]+=v);
      }
      (sites[kind]??=[]).push(cells[i]);
      goal[kind]=(goal[kind]||0)+1;
    }
    if(!Object.keys(goal).length)return {clear,build:[],count:0};
    const items={...base.items,苇材:left[0],麻绳:left[1],空地:missing(state).length};
    const model={...base,items,goal};
    const plan=Planner.solve(model);
    if(plan.status!=="reachable")return {clear,build:[],count:null};
    requireValid(Planner.replay(model,plan.sequence).met,"配方复算错误");
    const build=plan.sequence.map(id=>{
      const kind=Object.keys(base.recipes.find(r=>r.id===id).give)[0];
      return [sites[kind].shift(),kind];
    });
    return {clear,build,count:clear.length+build.length};
  }

  class Game {
    constructor(){
      this.time=0;
      this.branch=0;
      this.actions=[];
      this.log=[];
      this.epochs=[];
      this.status="playing";
      this.start(42);
      this.gate([this.q.plan("drop",ids.A)]);
      this.note("storm","暴雨切断 A 的链路。T+5 前可保位返回。");
    }
    start(seq){
      this.room=openRoom(seq);
      this.seq=seq;
      this.q=new Queue.Session(2,GRACE);
      this.q.run(["P001","P002"].map(id=>this.q.plan("join",id)),this.time);
      this.boats=new Map();
      this.turn="A";
      this.credits={A:0,B:0};
      this.epochs.push({seq,room:this.room,q:this.q});
    }
    note(code,text){this.log.push({at:this.time,branch:this.branch,code,text});}
    get state(){return this.room.host.state;}
    seat(p){
      const f=this.q.current,i=f.seats.findIndex(x=>x?.id===ids[p]);
      const pos=f.line.findIndex(x=>x.id===ids[p]);
      return {slot:i+1,until:f.seats[i]?.until??null,rank:pos+1,
        online:i>=0 && !Queue.hold(f.seats[i])};
    }
    gate(ops){
      const before=this.q.frames.length;
      let expired=0;
      this.q.run(ops,this.time);
      for(let i=before;i<this.q.frames.length;i++){
        const f=this.q.frames[i];
        for(const link of Queue.links(this.q.frames[i-1],f))this.room.act(link);
        if(f.code==="expire"){
          for(const p of players)if(f.ids.includes(ids[p])){
            expired++;
            const c=this.room.clients[p];
            // Transfer expired intents to the audit trail. Nothing is refunded:
            // unsubmitted commands never debited stock, committed ones stay committed.
            const voided=Array.from(c.outbox.values());
            c.outbox=new Map();
            this.note("expired",p+" 保位到期，未确认队列封存 "+voided.length+" 条。需重新排队。");
            this.log.at(-1).voided=voided;
          }
        }
        for(const [who,slot] of f.moves){
          if(who==="P003"||who==="P004"){
            this.boats.set(who,this.time+3);
            this.note("boat","救援艇占用 "+slot+" 号席至 T+"+(this.time+3));
          }else this.note("admit",(who===ids.A?"A":"B")+" 获准入座并请求同步");
        }
      }
      // Only occupy newly freed seats. A second boat must not queue ahead of a return.
      const spaces=Math.min(expired,this.q.current.seats.filter(x=>!x).length);
      if(spaces){
        const free=["P003","P004"].filter(id=>!this.boats.has(id));
        this.gate(free.slice(0,spaces).map(id=>this.q.plan("join",id)));
      }
    }
    link(p){
      const s=this.seat(p);
      requireValid(!s.rank,"已在候补队中");
      const op=s.online?"drop":s.slot?"back":"join";
      this.gate([this.q.plan(op,ids[p])]);
      if(op==="drop")this.note("drop",p+" 断线，保位至 T+"+this.seat(p).until);
      else if(op==="back")this.note("resume",p+" 原座返回，重发未确认请求");
      else if(this.seat(p).rank)this.note("wait",p+" 重新排队，当前第 "+this.seat(p).rank+" 位");
    }
    advance(n){
      for(let j=0;j<n && this.time<DEADLINE && this.status==="playing";j++){
        this.time++;
        const due=[];
        for(const [who,at] of this.boats)if(at<=this.time){
          due.push(this.q.plan("cancel",who));
          this.boats.delete(who);
        }
        this.gate(due);
        const before=this.room.frames.length;
        this.room.act(["step",1]);
        for(const f of this.room.frames.slice(before)){
          if(f.tag==="commit")this.credits[f.who]++;
          if(["commit","reject","duplicate","snapshot","delta","drop","gap"].includes(f.tag))
            this.note(f.code==="ok"||!f.code?f.tag:f.code,f.msg);
        }
        this.evaluate();
      }
    }
    evaluate(){
      const r=this.room;
      requireValid(Camp.balance(r.host.state).valid,"物料不守恒");
      for(const p of players){
        requireValid(this.seat(p).online===r.clients[p].online,"席位与链路不符");
      }
      const ready=players.every(p=>{
        const c=r.clients[p];
        return c.online && !c.pending.size && !c.outbox.size &&
          same(c.state,r.host.state) && this.credits[p]>0;
      });
      if(ready && !r.queue.length && !missing(r.host.state).length){
        this.status="won";
        this.note("won","十二格全部复原，双端一致，共享仓结平。");
      }else if(this.time>=DEADLINE){
        this.status="lost";
        this.note("lost","涨潮封岸，未能在期限内完成交接。");
      }
    }
    act(action){
      requireValid(this.status==="playing","本局已经结束");
      requireValid(Array.isArray(action)&&this.actions.length<160,"操作格式错误或已达 160 条上限");
      const [op,p,cell,kind]=action;
      const valid=(length,ok)=>requireValid(length===action.length && ok,"操作无效");
      switch(op){
        case "build":{
          valid(4,p===this.turn&&cells.includes(cell)&&Camp.kinds.includes(kind));
          const seat=this.seat(p);
          requireValid(seat.slot,"已失去席位，请重新申请或交棒");
          this.room.act(action);
          this.note("issue",this.room.current.msg);
          this.turn=other(p);
          this.advance(1);
          break;
        }
        case "pass":
          valid(2,p===this.turn);
          this.turn=other(p);this.note("pass",p+" 交棒给 "+this.turn);
          this.advance(1);break;
        case "link":
          valid(2,players.includes(p));this.link(p);break;
        case "retry":
          valid(2,players.includes(p)&&this.seat(p).online&&this.room.clients[p].outbox.size>0);
          this.room.act(action);this.note("retry",p+" 重发最早一条未确认请求");break;
        case "wait":
          valid(2,Number.isInteger(p)&&p>=1&&p<=5);
          this.note("clock","原地等待 "+p+" 拍");this.advance(p);break;
        case "restore":
          valid(2,points.some(x=>x.seq===p));
          requireValid(!this.branch&&this.time+2<DEADLINE,"仅可回退一次，且需留足时间");
          this.time+=2;
          this.branch++;
          this.start(p);
          this.note("restore","另起分支，从 #"+p+" 恢复至 r"+this.state[0]+"。旧分支不再收包。");
          break;
        default:throw Error("未知操作");
      }
      this.actions.push([...action]);
      return this.view();
    }
    view(){
      const clients={};
      for(const p of players){
        const c=this.room.clients[p];
        clients[p]={...this.seat(p),state:c.state,number:c.counter,
          pending:[...c.pending],outbox:[...c.outbox.values()]};
      }
      return {time:this.time,branch:this.branch,seq:this.seq,turn:this.turn,status:this.status,
        credits:{...this.credits},state:this.state,clients,gate:this.q.gate.snapshot(),
        packets:clone(this.room.queue),boats:[...this.boats]};
    }
    save(){
      return {format:FORMAT,pin:Archive.pin,actions:clone(this.actions),head:this.view()};
    }
  }
  function load(doc){
    requireValid(doc?.format===FORMAT&&doc.pin===Archive.pin&&Array.isArray(doc.actions)&&
      doc.actions.length<=160,"存档格式、来源或操作数量不符");
    const game=new Game();
    for(const action of doc.actions)game.act(action);
    requireValid(same(game.save(),doc),"存档与逐条重算不一致");
    return game;
  }
  return {Game,load,points,target,missing,forecast,DEADLINE,GRACE,FORMAT};
});
