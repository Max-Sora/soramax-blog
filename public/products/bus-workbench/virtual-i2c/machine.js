(function(root){
  'use strict';
  const Bus=typeof module==='undefined'?root.Bus:require('../bus.js');
  const presets={
    read:{},
    verify:{mode:'verify',extraNs:0},
    address:{target:0x51,extraNs:0},
    data:{mode:'write',nackAt:3,extraNs:0},
    timeout:{extraNs:47000,stretchAt:18},
    resume:{extraNs:47000,stretchAt:18,onTimeout:'resume'}
  };
  const defaults={mode:'read',target:0x50,slave:0x50,register:0x12,payload:[0x34,0x56],
    seed:[0x39,0xc4],count:2,nackAt:0,khz:100,stretchAt:18,extraNs:13000,onTimeout:'abort'};
  function integer(n,min,max,key){
    if(!Number.isInteger(n)||n<min||n>max)throw Error(key+' 须为 '+min+' 至 '+max+' 的整数');
    return n;
  }
  function normalize(options={}){
    const c={...defaults,...options};
    if(!['read','write','verify'].includes(c.mode)||![100,400].includes(c.khz)||
       !['abort','resume'].includes(c.onTimeout))throw Error('模式、时钟速率或超时策略无效');
    for(const key of Object.keys(c))if(!Object.hasOwn(defaults,key))throw Error('未知设置 '+key);
    for(const k of ['target','slave'])integer(c[k],8,119,'7 位地址');
    integer(c.register,0,255,'寄存器');
    integer(c.count,1,16,'读取长度');
    integer(c.nackAt,0,17,'拒绝写字节序号');
    integer(c.extraNs,0,1000000,'额外延展 ns');
    integer(c.stretchAt,9,342,'延展时钟序号');
    for(const k of ['payload','seed']){
      if(!Array.isArray(c[k])||c[k].length>16)throw Error('数据长度不能超过 16 字节');
      c[k]=Array.from(c[k],v=>integer(v,0,255,k));
    }
    if(c.mode!=='read'&&!c.payload.length)throw Error('写入模式至少填一个字节');
    return c;
  }

  // Each driver either pulls low (0) or releases (1). No driver asserts a high voltage.
  function create(options){
    const c=normalize(options),half=500000/c.khz;
    const memory=new Uint8Array(256);
    c.seed.forEach((v,i)=>memory[(c.register+i)&255]=v);
    const state={config:c,rows:[],steps:[],expected:[],writes:[],reads:[],pointer:null,
      clock:0,stretched:false,timedOut:false,done:false,outcome:'running'};
    let time=0,segment=0,byte=0,active=false;
    let master={scl:1,sda:1},slave={scl:1,sda:1};
    function drive(dt,mc,md,sc=1,sd=1){
      time+=dt;
      master={scl:mc,sda:md};
      slave={scl:sc,sda:sd};
      const row={t:time,scl:mc&sc,sda:md&sd};
      state.rows.push(row);
      return row;
    }
    drive(0,1,1);
    function snapshot(kind,detail={}){
      return {kind,t:time,segment,clock:state.clock,master,slave,...state.rows.at(-1),...detail};
    }
    function fact(kind,detail={},t=time){state.expected.push({t,segment,kind,...detail});}
    function fault(code,t=time){fact('ERROR',{code},t);}
    function* start(){
      if(segment){
        drive(half/5,0,1);
        drive(4*half/5,1,1);
      }
      drive(segment?4*half/5:8*half/5,1,0);
      segment++;byte=0;active=false;
      const kind=segment===1?'S':'Sr';
      fact(kind);
      yield snapshot(kind,{owner:'master'});
      drive(4*half/5,0,0);
    }
    function* stop(){
      drive(half/5,0,0);
      drive(4*half/5,1,0);
      drive(4*half/5,1,1);
      fact('P');
      const action=snapshot('P',{owner:'master'});
      drive(9*half/5,1,1);
      state.done=true;
      yield action;
    }
    function* pulse(value,owner,bit){
      const low=time;
      const md=owner==='master'?value:1,sd=owner==='slave'?value:1;
      state.clock++;
      const wait=active && state.clock===c.stretchAt?c.extraNs:0;
      const width=half+wait,late=width>Bus.defaults.timeout;
      const abort=late&&c.onTimeout==='abort';
      const duration=abort?Bus.defaults.timeout+1:width;
      drive(half/5,0,md,wait?0:1,sd);
      if(width>Bus.defaults.stretch)
        fact('STRETCH',{end:low+duration,width:duration,open:abort},low);
      if(wait){
        state.stretched=true;
        drive(4*half/5,1,md,0,sd);
        yield snapshot('WAIT',{byte,bit,owner:'slave',low,extraNs:wait});
      }
      if(late){
        state.timedOut=true;
        const deadline=low+Bus.defaults.timeout;
        fault('SCL_TIMEOUT',deadline);
        drive(deadline-time,1,md,0,sd);
        yield snapshot('TIMEOUT',{byte,bit,owner:'slave',low});
        if(abort){
          drive(1,1,md,0,sd);
          if(bit===-1)fault('MISSING_ACK');
          else if(bit<7)fault('PARTIAL_BYTE');
          else if(byte===0)fault('NO_ADDRESS');
          fault('MISSING_STOP');
          fact('EOF');
          state.outcome='timeout';state.done=true;
          yield snapshot('EOF',{owner:'slave'});
          return null;
        }
      }
      const row=drive(low+width-time,1,md,1,sd);
      if(bit>=0)fact('BIT',{byte,bit,value:row.sda});
      return row.sda;
    }
    function* transfer(value,owner,kind,accept){
      let received=0;
      for(let bit=7;bit>=0;bit--){
        const v=yield* pulse((value>>bit)&1,owner,bit);
        if(v===null)return null;
        received=(received<<1)|v;
        yield snapshot('BIT',{byte,bit,owner,value:v,received,field:kind});
        drive(half,0,master.sda,1,slave.sda);
      }
      // The receiver makes its ACK decision from the eight sampled bits.
      const acceptByte=accept(received);
      if(kind==='ADDR')active=acceptByte;
      const responder=owner==='master'?'slave':'master';
      const level=yield* pulse(acceptByte?0:1,responder,-1);
      if(level===null)return null;
      const ack=level===0;
      if(kind==='ADDR')fact(kind,{byte,value:received,address:received>>1,direction:received&1?'R':'W'});
      else fact(kind,{byte,value:received});
      fact(ack?'ACK':'NACK',{byte});
      let code=null;
      if(!ack&&owner==='master'){
        code=kind==='ADDR'?'ADDRESS_NACK':'DATA_NACK';
        fault(code);state.outcome=code;
      }
      const action=snapshot(ack?'ACK':'NACK',{owner:responder,byte,value:level,received,field:kind,code});
      byte++;
      return {ack,action,received};
    }
    function* finishByte(result){
      yield result.action;
      drive(half,0,master.sda,1,slave.sda);
    }
    function* address(read){
      yield* start();
      const r=yield* transfer((c.target<<1)|Number(read),'master','ADDR',
        v=>(v>>1)===c.slave);
      if(!r)return false;
      yield* finishByte(r);
      return r.ack;
    }
    function* writeBlock(values){
      if(!(yield* address(false)))return false;
      for(let i=0;i<values.length;i++){
        const r=yield* transfer(values[i],'master','DATA',()=>i+1!==c.nackAt);
        if(!r)return false;
        if(r.ack){
          if(i===0)state.pointer=r.received;
          else{
            memory[state.pointer]=r.received;
            state.writes.push({register:state.pointer,value:r.received,t:time});
            state.pointer=(state.pointer+1)&255;
          }
        }
        yield* finishByte(r);
        if(!r.ack)return false;
      }
      return true;
    }
    function* transaction(){
      const first=c.mode==='read'?[c.register]:[c.register,...c.payload];
      let ok=yield* writeBlock(first);
      if(ok&&c.mode==='verify')ok=yield* writeBlock([c.register]);
      if(ok&&c.mode!=='write'&&(yield* address(true))){
        for(let i=0;i<c.count;i++){
          const r=yield* transfer(memory[state.pointer],'slave','DATA',()=>i+1<c.count);
          if(!r)return;
          state.reads.push({register:state.pointer,value:r.received,t:time});
          state.pointer=(state.pointer+1)&255;
          yield* finishByte(r);
        }
      }
      if(state.done)return;
      if(state.outcome==='running')state.outcome=state.timedOut?'recovered':'ok';
      yield* stop();
    }
    const iter=transaction();
    function next(){
      if(state.done)return null;
      const step=iter.next();
      if(step.done)throw Error('内部事务意外结束');
      state.steps.push(step.value);
      return step.value;
    }
    function run(){while(!state.done)next();return state;}
    return {state,next,run};
  }
  function simulate(options={}){return create(options).run();}
  const api={create,simulate,presets,defaults,normalize};
  if(typeof module==='undefined')root.VirtualBus=api;
  else module.exports=api;
})(globalThis);
