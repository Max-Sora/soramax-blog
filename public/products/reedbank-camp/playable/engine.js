/* REEDBANK · standalone protocol adapter, no DOM, clocks, I/O or randomness. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.XCamp = api;
})(globalThis, function () {
  "use strict";
  function freeze(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  // Wire format and the following constants are checked against ../camp.py.
  const spec = freeze({
    cells: ["A1","B1","C1","D1","A2","B2","C2","D2","A3","B3","C3","D3"],
    cost: {"雾帆":[2,1],"炭窑":[3,1],"绳桥":[2,2],"灯桩":[1,1]},
    stock: [22,13], players: ["A","B"], window: 3
  });
  const {cells, cost, players} = spec;
  const kinds = freeze([...Object.keys(cost), "撤销"]);
  const initial = freeze([0, spec.stock, cells.map(() => null)]);
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const labels = freeze({ok:"通过", occupied:"格子已占", short:"材料不足",
    denied:"只能拆自己的设施", changed:"目标已变", collision:"编号冲突", invalid:"参数无效"});

  function balance([,stock,grid]) {
    const used = [0,0];
    for (const piece of grid) if (piece) {
      cost[piece[1]].forEach((n,j) => used[j] += n);
    }
    const valid = stock.every((n,j) => n >= 0 && n + used[j] === spec.stock[j]);
    return {used,valid};
  }
  function compare(before, after) {
    const changes = [];
    before[2].forEach((piece,i) => {
      if (!same(piece,after[2][i])) changes.push([cells[i],piece,after[2][i]]);
    });
    return {changes, stock:after[1].map((n,j) => n-before[1][j])};
  }

  class Host {
    constructor() {
      this.state = initial;
      this.log = [];
      this.receipts = new Map();
    }
    submit(cmd) {
      const [p,id,cell,kind,target] = cmd;
      const [rev,stock,grid] = this.state;
      const key = p+"#"+id;
      const refusal = code => freeze([[code,rev],false,null,this.state]);
      if (!players.includes(p) || !Number.isSafeInteger(id) || id < 1) return refusal("invalid");
      const prior = this.receipts.get(key);
      if (prior) return same(prior.cmd,cmd) ?
        freeze([prior.receipt,true,null,this.state]) : refusal("collision");
      const finish = (code,event=null) => {
        const receipt = [code,this.state[0]];
        this.receipts.set(key,{cmd:freeze([...cmd]),receipt});
        return freeze([receipt,false,event,this.state]);
      };
      const i = cells.indexOf(cell);
      const undo = kind === "撤销", old = grid[i];
      if (i < 0 || !kinds.includes(kind) || !Number.isSafeInteger(target) ||
          (!undo && target !== 0)) return finish("invalid");
      if (undo) {
        if (!old || old[2] !== target) return finish("changed");
        if (old[0] !== p) return finish("denied");
      } else if (old) return finish("occupied");
      const price = cost[undo ? old[1] : kind];
      const left = stock.map((n,j) => n + (undo ? price[j] : -price[j]));
      if (left.some(n => n < 0)) return finish("short");
      const next = [...grid];
      next[i] = undo ? null : [p,kind,rev+1];
      this.state = freeze([rev+1,left,next]);
      if (!balance(this.state).valid) throw Error("库存守恒失败");
      const event = [rev+1,i,next[i],left,[p,id]];
      this.log.push(event);
      if (this.log.length > spec.window) this.log.shift();
      return finish("ok",event);
    }
    sync(cursor) {
      if (!Number.isInteger(cursor) || cursor < 0 || cursor > this.state[0]) throw Error("版本越界");
      return cursor < this.state[0]-this.log.length ? this.state :
        freeze(this.log.filter(e => e[0] > cursor));
    }
  }

  class Replica {
    constructor() {
      this.state = initial;
      this.pending = new Map();
      this.outbox = new Map();
      this.online = true;
      this.delay = 2;
      this.counter = 0;
    }
    receive(packet) {
      if (typeof packet[0] === "number") {
        if (packet[0] > this.state[0]) {
          this.state = packet;
          for (const r of this.pending.keys()) if (r <= packet[0]) this.pending.delete(r);
        }
      } else {
        for (const event of packet) if (event[0] > this.state[0]) this.pending.set(event[0],event);
      }
      while (this.pending.has(this.state[0]+1)) {
        const [r,i,piece,left] = this.pending.get(this.state[0]+1);
        this.pending.delete(r);
        const grid = [...this.state[2]];
        grid[i] = piece;
        this.state = freeze([r,left,grid]);
      }
      return [this.state,[...this.pending.keys()].sort((a,b)=>a-b)];
    }
    view() {
      return {state:this.state, online:this.online, delay:this.delay,
        waiting:this.outbox.size, gaps:this.pending.size};
    }
  }

  class Room {
    constructor() {
      this.host = new Host();
      this.clients = {A:new Replica(),B:new Replica()};
      this.frames = [];
      this.actions = [];
      this.ops = [];
      this.results = [];
      this.history = [initial];
      this.tick = 0;
      this.turn = "A";
      this.queue = [];
      this.serial = 0;
      this.mark("start","S","芦湾开工 · 共用一座材料仓");
    }
    get current() { return this.frames[this.frames.length-1]; }
    mark(tag,who,msg,cell=null,code=null) {
      const {A,B} = this.clients;
      this.frames.push(freeze({tick:this.tick,turn:this.turn,tag,who,msg,cell,code,
        S:this.host.state,A:A.view(),B:B.view(),inflight:this.queue.length}));
    }
    // The oracle reconstructs payloads from operation IDs, never from JS results.
    record(op,arg,result) {
      this.results.push(freeze(result));
      return this.ops.push(freeze([op,arg]))-1;
    }
    send(kind,p,data) {
      this.queue.push({at:this.tick+this.clients[p].delay,seq:++this.serial,kind,p,data});
    }
    deliver({kind,p,data}) {
      const client = this.clients[p];
      if (kind === "cmd") {
        const result = this.host.submit(data);
        const source = this.record("submit",data,result);
        const [[code,r],replay,event,state] = result;
        if (event) {
          this.history.push(state);
          for (const dest of players) this.send("push",dest,source);
        }
        this.send("ack",p,[data[1],code]);
        const prefix = p+"#"+data[1]+" · "+data[2]+" "+data[3];
        const owner = state[2][cells.indexOf(data[2])];
        const detail = !replay && code === "occupied" ? "（"+owner[0]+" 的"+owner[1]+"）" : "";
        this.mark(replay?"duplicate":event?"commit":"reject",p,
          prefix+" · "+(replay?"复用原回执 · ":"")+labels[code]+detail+" r"+r,data[2],code);
      } else if (kind === "pull") {
        const packet = this.host.sync(data);
        const source = this.record("sync",data,packet);
        const snapshot = typeof packet[0] === "number";
        this.send(snapshot?"snapshot":"delta",p,source);
        this.mark("pull",p,p+" 从 r"+data+" 请求同步 · "+(snapshot?"整张快照":packet.length+" 条增量"));
      } else if (!client.online) {
        this.mark("drop",p,p+" 离线 · "+(kind==="ack"?"回执":"变更包")+"未送达");
      } else if (kind === "ack") {
        const [id,code] = data;
        client.outbox.delete(id);
        this.mark("ack",p,p+"#"+id+" 确认 · "+labels[code],null,code);
      } else {
        const old = client.state[0];
        const packet = kind === "push" ? [this.results[data][2]] : this.results[data];
        const result = client.receive(packet);
        this.record("receive",[p,data],result);
        const r = client.state[0];
        if (r < old || !same(this.history[r],client.state)) throw Error("副本版本错误");
        const gap = kind==="push" && packet[0][0] > old+1;
        const text = gap ? "乱序缓存，等待 r"+(old+1) :
          ({push:"变更",delta:"增量补发",snapshot:"快照恢复"})[kind];
        this.mark(gap?"gap":kind,p,p+" "+text+" · r"+old+" → r"+r+
          (r===old && !gap?"（无新版本）":""));
      }
    }
    advance(steps) {
      // Each direction samples its delay at send time. FIFO resolves equal arrivals.
      const end = steps === null ? Infinity : this.tick+steps;
      while (this.queue.length) {
        this.queue.sort((a,b)=>a.at-b.at || a.seq-b.seq);
        if (this.queue[0].at > end) break;
        const next = this.queue.shift();
        this.tick = next.at;
        this.deliver(next);
      }
      if (steps !== null && this.tick < end) {
        this.tick = end;
        this.mark("clock","S","时钟推进 · 在途 "+this.queue.length+" 包");
      }
    }
    act(action) {
      if (!Array.isArray(action)) throw Error("操作格式错误");
      const [op,p,a,b] = action;
      const valid = players.includes(p);
      const c = valid && this.clients[p];
      const check = (n,ok) => { if (action.length!==n || !ok) throw Error("不支持的操作"); };
      switch(op) {
        case "build": {
          check(4,valid && cells.includes(a) && kinds.includes(b));
          const target = b==="撤销" ? (c.state[2][cells.indexOf(a)]?.[2] || 0) : 0;
          const cmd = freeze([p,++c.counter,a,b,target]);
          c.outbox.set(cmd[1],cmd);
          if (c.online) this.send("cmd",p,cmd);
          this.turn = p==="A"?"B":"A";
          this.mark("issue",p,p+"#"+cmd[1]+" · "+a+" "+b+(c.online?" 已发出":" 离线暂存"),a);
          break;
        }
        case "delay":
          check(3,valid && Number.isInteger(a) && a>=1 && a<=8);
          c.delay = a;
          this.mark("delay",p,p+" 单程延迟改为 "+a+" 拍");
          break;
        case "link":
          check(3,valid && typeof a==="boolean" && c.online!==a);
          c.online = a;
          if (a) {
            this.send("pull",p,c.state[0]);
            for (const cmd of c.outbox.values()) this.send("cmd",p,cmd);
          }
          this.mark("link",p,p+(a?" 重连 · 重发 "+c.outbox.size+" 条未确认指令":" 断线"));
          break;
        case "retry":
          check(2,valid && c.online && c.outbox.size);
          this.send("cmd",p,c.outbox.values().next().value);
          this.mark("retry",p,p+" 重发最早一条待确认指令");
          break;
        case "step":
          check(2,Number.isInteger(p) && p>0 && p<=10000);
          this.advance(p);
          break;
        case "drain":
          check(1,true);
          this.advance(null);
          break;
        default: throw Error("未知操作");
      }
      this.actions.push(freeze([...action]));
      return this.current;
    }
    export() { return {format:"x-camp/1",actions:[...this.actions]}; }
  }
  function replay(doc) {
    if (!doc || doc.format!=="x-camp/1" || !Array.isArray(doc.actions) ||
        doc.actions.length>3000) throw Error("需要 x-camp/1 录像，最多 3000 次操作");
    const room = new Room();
    for (const action of doc.actions) {
      room.act(action);
      if (room.queue.length>2000 || room.frames.length>20000) throw Error("录像过大");
    }
    return room;
  }
  function demo() {
    return replay({format:"x-camp/1",actions:[
      ["delay","A",4],["delay","B",1],
      ["build","A","B2","雾帆"],["build","B","B2","炭窑"],["drain"],
      ["build","A","A1","灯桩"],["link","A",false],["drain"],
      ["link","A",true],["drain"],["link","B",false],
      ["build","A","D1","雾帆"],["build","B","D1","灯桩"],
      ["build","A","A3","绳桥"],["build","A","C3","灯桩"],["build","A","C1","雾帆"],
      ["drain"],["link","B",true],["drain"]
    ]});
  }
  return {spec,kinds,labels,Host,Replica,Room,balance,compare,replay,demo};
});
