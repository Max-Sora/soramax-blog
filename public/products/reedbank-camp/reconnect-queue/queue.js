/* Virtual time only. No browser, storage or transport dependencies. */
(function(root, create) {
  const api = create();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CampQueue = api;
})(globalThis, function() {
  "use strict";
  const FORMAT = "camp-queue/1";
  const OPS = ["join","drop","back","cancel"];
  const MAX_TIME = 1_000_000_000;
  const check = (ok, why) => { if (!ok) throw new Error(why); };
  const int = (x,min=0,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x) && x>=min && x<=max;
  const person = id => typeof id==="string" && /^P(?!000)[0-9]{3}$/.test(id);
  const keys = (obj,fields) => obj && typeof obj==="object" && !Array.isArray(obj) &&
    Object.keys(obj).sort().join(",")===fields.split(" ").sort().join(",");
  function validateOp(op) {
    check(Array.isArray(op) && op.length===4 && OPS.includes(op[0]) && person(op[1]) &&
      int(op[2]) && int(op[3]) && (op[0]!=="join" || op[3]===0),"操作或合成人物编号无效");
  }
  function config(capacity, grace) {
    check(int(capacity,1,12) && int(grace,1,120),"容量须为 1–12，宽限期须为 1–120 拍");
  }
  function hold(x) {return x?.until != null;}
  const copy = x => x && {...x};

  // Mutable authority. Each person is indexed in exactly one of seats and line.
  class Gate {
    constructor(capacity=3,grace=5) {
      config(capacity,grace);
      this.capacity=capacity;
      this.grace=grace;
      this.now=0;
      this.serial=0;
      this.restarts=0;
      this.last=new Map();
      this.members=new Map();
      this.seats=Array(capacity).fill(null);
      this.line=[];
    }
    view() {
      return {now:this.now,serial:this.serial,restarts:this.restarts,
        seats:this.seats.map(copy),line:this.line.map(copy)};
    }
    snapshot() {
      return {format:"camp-gate/1",capacity:this.capacity,grace:this.grace,...this.view(),
        last:[...this.last.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0)};
    }
    static restore(doc) {
      check(keys(doc,"format capacity grace now serial restarts seats line last") &&
        doc.format==="camp-gate/1","快照结构无效");
      config(doc.capacity,doc.grace);
      check(int(doc.now,0,MAX_TIME) && int(doc.serial) && int(doc.restarts) &&
        Array.isArray(doc.seats) && doc.seats.length===doc.capacity &&
        Array.isArray(doc.line) && Array.isArray(doc.last) && doc.last.length<=999,"快照元数据无效");
      const gate=new Gate(doc.capacity,doc.grace);
      gate.now=doc.now;
      gate.serial=doc.serial;
      gate.restarts=doc.restarts;
      const tickets=new Set();
      for (const pair of doc.last) {
        check(Array.isArray(pair)&&pair.length===2,"请求历史无效");
        const [id,t]=pair;
        check(person(id)&&int(t,1,gate.serial)&&!tickets.has(t)&&!gate.last.has(id),"请求历史冲突");
        tickets.add(t);
        gate.last.set(id,t);
      }
      check(!gate.serial || tickets.has(gate.serial),"缺末次票号");
      function load(x) {
        check(keys(x,"id ticket rev until") && person(x.id) && int(x.ticket,1,gate.serial) &&
          x.ticket===gate.last.get(x.id) && !gate.members.has(x.id) && int(x.rev) &&
          (x.rev%2===0 ? x.until===null : int(x.until,gate.now+1,gate.now+gate.grace)),
          "占位或时限无效");
        const item=copy(x);
        gate.members.set(item.id,item);
        return item;
      }
      gate.seats=Array.from(doc.seats,x=>x===null?null:load(x));
      gate.line=Array.from(doc.line,load);
      gate.assertValid();
      return gate;
    }
    assertValid() {
      const taken=this.seats.filter(Boolean);
      const all=taken.concat(this.line);
      check(this.seats.length===this.capacity && (!this.line.length || taken.length===this.capacity),
        "有空位却未递补");
      check(all.length===this.members.size && new Set(all.map(x=>x.id)).size===all.length &&
        new Set(all.map(x=>x.ticket)).size===all.length,"重复占用");
      check(all.every(x=>this.members.get(x.id)===x && this.last.get(x.id)===x.ticket &&
        (x.until===null || x.until>this.now)),"成员索引或期限错误");
      let prev=Math.max(0,...taken.map(x=>x.ticket));
      for (const x of this.line) {
        check(x.ticket>prev,"候补顺序错误");
        prev=x.ticket;
      }
    }
    plan(verb,id) {
      const m=this.members.get(id);
      const op=[verb,id,this.last.get(id)||0,verb==="join"?0:(m?.rev||0)];
      validateOp(op);
      return op;
    }
    remove(x) {
      const i=this.seats.indexOf(x);
      if (i>=0) this.seats[i]=null;
      else this.line.splice(this.line.indexOf(x),1);
      this.members.delete(x.id);
    }
    fill() {
      const moves=[];
      while (this.line.length) {
        const i=this.seats.indexOf(null);
        if (i<0) break;
        const x=this.line.shift();
        this.seats[i]=x;
        moves.push([x.id,i+1]);
      }
      return moves;
    }
    advance(at, emit) {
      check(int(at,this.now,MAX_TIME),"虚拟时钟不能回退或越界");
      for (;;) {
        let due=Infinity;
        for (const x of this.members.values()) if (hold(x)) due=Math.min(due,x.until);
        if (due>at) break;
        this.now=due;
        // Expire the whole cohort before allocating any seats at this instant.
        const expired=[...this.members.values()].filter(x=>x.until===due).sort((a,b)=>a.ticket-b.ticket);
        for (const x of expired) this.remove(x);
        const moves=this.fill();
        this.assertValid();
        emit?.({code:"expire",ids:expired.map(x=>x.id),moves});
      }
      this.now=at;
    }
    execute(op) {
      validateOp(op);
      const [verb,id,t,rev]=op;
      const old=this.members.get(id);
      let code="stale",moves=[];
      if (verb==="join") {
        if (old) code="present";
        else if (t===(this.last.get(id)||0)) {
          check(this.serial<Number.MAX_SAFE_INTEGER,"票号已用尽");
          const x={id,ticket:++this.serial,rev:0,until:null};
          this.members.set(id,x);
          this.last.set(id,x.ticket);
          this.line.push(x);
          moves=this.fill();
          code=moves.length?"admit":"queue";
        }
      } else if (old && old.ticket===t && old.rev===rev) {
        if (verb==="cancel") {
          this.remove(old);
          moves=this.fill();
          code="cancel";
        } else if (verb==="drop" && !hold(old)) {
          old.until=this.now+this.grace;
          old.rev++;
          code="hold";
        } else if (verb==="back" && hold(old)) {
          old.until=null;
          old.rev++;
          code=this.seats.includes(old)?"resume":"retain";
        } else code="unchanged";
      }
      this.assertValid();
      return {code,id,op:[...op],moves};
    }
  }

  class Session {
    constructor(capacity=3,grace=5) {
      this.gate=new Gate(capacity,grace);
      this.batches=[];
      this.frames=[];
      this.commands=0;
      this.mark({code:"start",moves:[]});
    }
    mark(result) {this.frames.push({...this.gate.view(),...result});}
    get current() {return this.frames.at(-1);}
    plan(...args) {return this.gate.plan(...args);}
    // Requests in a batch carry the versions observed BEFORE the batch.
    run(ops=[],at=this.gate.now,restart=false) {
      check(Array.isArray(ops)&&ops.length<=64&&typeof restart==="boolean"&&
        int(at,this.gate.now,MAX_TIME),"操作批次或虚拟时钟无效");
      check(this.batches.length<2000 && this.commands+ops.length<=4000,"录像已达操作上限");
      const ids=new Set(this.gate.last.keys());
      for (const op of ops) {
        validateOp(op);
        if (op[0]==="join") ids.add(op[1]);
      }
      check(ids.size<=64,"每局最多 64 个不同的申请编号");
      if (restart) {
        this.gate=Gate.restore(JSON.parse(JSON.stringify(this.gate.snapshot())));
        this.gate.restarts++;
      }
      this.gate.advance(at,event=>this.mark(event));
      if (restart || !ops.length) this.mark({code:restart?"restart":"clock",moves:[]});
      for (const op of ops) this.mark(this.gate.execute(op));
      this.batches.push({at,restart,ops:ops.map(x=>[...x])});
      this.commands+=ops.length;
      return this.current;
    }
    export() {
      return {format:FORMAT,capacity:this.gate.capacity,grace:this.gate.grace,
        batches:this.batches.map(b=>({...b,ops:b.ops.map(o=>[...o])}))};
    }
  }
  function replay(doc) {
    check(keys(doc,"format capacity grace batches")&&doc.format===FORMAT&&
      Array.isArray(doc.batches)&&doc.batches.length<=2000,"需要 camp-queue/1 录像");
    config(doc.capacity,doc.grace);
    const s=new Session(doc.capacity,doc.grace);
    for (const b of doc.batches) {
      check(keys(b,"at restart ops"),"录像批次字段无效");
      s.run(b.ops,b.at,b.restart);
    }
    return s;
  }
  function starter() {
    const s=new Session(3,5);
    s.run(["P001","P002","P003","P004","P005","P006"].map(id=>s.plan("join",id)));
    s.run(["P001","P002","P004"].map(id=>s.plan("drop",id)),1);
    s.run([],2);
    return s;
  }
  function example() {
    const s=starter();
    const a=s.plan("back","P001"), late=s.plan("back","P002");
    s.run([a,a,s.plan("back","P004"),s.plan("join","P007")],4);
    s.run([s.plan("cancel","P005")],5);
    s.run([late],6,true);
    s.run([s.plan("join","P002"),s.plan("cancel","P003")],7);
    s.run([s.plan("drop","P006")],8);
    s.run([s.plan("back","P006")],10,true);
    return s;
  }

  // Fixed synthetic identities only. A new occupant never inherits an old camp client.
  function links(before,after) {
    const online=(f,id)=>f.seats.some(x=>x?.id===id && !hold(x));
    const ops=[];
    for (const [id,p] of [["P001","A"],["P002","B"]]) {
      if (online(before,id)!==online(after,id)) ops.push(["link",p,online(after,id)]);
    }
    return ops;
  }
  return {validateOp,Gate,Session,replay,starter,example,links,hold,FORMAT};
});
