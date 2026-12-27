(function(root){
  'use strict';
  const B=typeof module==='undefined'?root.Bus:require('./bus.js');
  const presets={
    standard:{low:4700,high:4000,period:10000,setup:250,hold:0,startHold:4000,restart:4700,stop:4000,idle:4700},
    fast:{low:1300,high:600,period:2500,setup:100,hold:0,startHold:600,restart:600,stop:600,idle:1300}
  };
  const names={low:'SCL 低',high:'SCL 高',period:'时钟周期',setup:'数据建立',hold:'数据保持',startHold:'起始保持',restart:'重复起始建立',stop:'停止建立',idle:'总线空闲'};
  const device={addresses:'',direction:'both',maxData:0,maxLow:0,registerMin:0,registerMax:255};
  function limits(rules){
    if(!rules||Object.keys(rules).sort().join()!==[...Object.keys(names),...Object.keys(device)].sort().join())throw Error('器件规则字段不完整');
    for(const k of [...Object.keys(names),'maxData','maxLow','registerMin','registerMax']){
      const max=k.startsWith('register')?255:k==='maxData'?65535:1e9;
      if(!Number.isInteger(rules[k])||rules[k]<0||rules[k]>max)throw Error((names[k]||k)+' 需要 0 至 '+max+' 的整数');
    }
    if(rules.registerMin>rules.registerMax||!['both','R','W'].includes(rules.direction))throw Error('寄存器区间或方向不正确');
    if(typeof rules.addresses!=='string'||rules.addresses.length>256)throw Error('地址清单无效');
    const ids=rules.addresses.trim()?rules.addresses.trim().split(/[,，\s]+/):[];
    for(const id of ids)if(!/^(?:0x)?[0-9a-f]{1,3}$/i.test(id)||parseInt(id,16)>1023)throw Error('地址应为 000 至 3FF 的十六进制数');
    return ids.map(id=>parseInt(id,16));
  }
  function analyze(csv,config,rules){
    const allowed=limits(rules);
    const raw=B.parseCSV(csv),r=B.analyze(raw,config);
    const lines=csv.split(/\r\n?|\n/).flatMap((line,i)=>i&&line.trim()?[i+1]:[]);
    const stats=Object.fromEntries(Object.keys(names).map(k=>[k,{count:0,min:null,max:null,violations:0}]));
    const faults=[];
    function line(t){
      let i=0,j=raw.length;
      while(i+1<j){const m=(i+j)>>1;if(raw[m].t<=t)i=m;else j=m;}
      return lines[i];
    }
    for(const e of r.issues){
      e.category='protocol';
      e.line=line(e.code==='SCL_TIMEOUT'?e.t-r.config.timeout:e.t);
    }
    function flag(s,t,code,message,actual,limit,from=t,category='device'){
      const x={segment:s.id,t,code,message,actual,limit,from,line:line(t),fromLine:line(from),severity:'error',category};
      faults.push(x);s.issues.push(x);
    }
    function measure(s,k,from,to){
      if(from==null||to==null)return;
      const n=to-from,st=stats[k],bound=rules[k];
      st.count++;st.min=st.min==null?n:Math.min(n,st.min);st.max=st.max==null?n:Math.max(n,st.max);
      if(n<bound){
        st.violations++;
        flag(s,to,'MIN_'+k.toUpperCase(),names[k]+' '+n+' ns 小于 '+bound+' ns',n,bound,from,'timing');
      }
      if(k==='low'&&rules.maxLow&&n>rules.maxLow)
        flag(s,from+rules.maxLow,'DEVICE_LOW','低电平 '+n+' ns 超过器件上限 '+rules.maxLow+' ns',n,rules.maxLow,from);
    }
    const edge=new Map();
    let fall=null,rise=null,change=null,held=null;
    for(let i=1;i<r.rows.length;i++){
      const a=r.rows[i-1],b=r.rows[i];
      if(a.scl&&!b.scl){fall=b.t;held=null;}
      if(a.sda!==b.sda){change=b.t;if(!b.scl&&held==null)held=b.t;}
      if(!a.scl&&b.scl){
        rise=b.t;
        edge.set(rise,{fall,change,held});
      }
    }
    const after=(t,end,test)=>{
      let lo=0,hi=r.rows.length;
      while(lo<hi){const m=(lo+hi)>>1;if(r.rows[m].t<=t)lo=m+1;else hi=m;}
      for(let i=lo;i<r.rows.length&&r.rows[i].t<=end;i++)if(test(r.rows[i],r.rows[i-1]))return r.rows[i].t;
      return null;
    };
    let lastStop=null;
    for(const s of r.segments){
      if(s.startKind==='S'&&lastStop!=null)measure(s,'idle',lastStop,s.start);
      measure(s,'startHold',s.start,after(s.start,s.end,(b,a)=>a.scl&&!b.scl));
      const addr=s.bytes[0];
      if(addr&&s.address!=null){
        if(allowed.length&&!allowed.includes(s.address))flag(s,addr.start,'DEVICE_ADDRESS','地址 '+B.address(s)+' 不在清单内',s.address,allowed);
        if(rules.direction!=='both'&&s.direction!==rules.direction)flag(s,addr.bits[7].t,'DEVICE_DIRECTION','不允许方向 '+s.direction,s.direction,rules.direction);
      }
      const payload=s.bytes.filter(b=>b.kind==='DATA');
      if(rules.maxData&&payload.length>rules.maxData)
        flag(s,payload[rules.maxData].start,'DEVICE_LENGTH','本段数据超过 '+rules.maxData+' 字节',payload.length,rules.maxData);
      const reg=payload[0];
      if(s.direction==='W'&&reg&&(reg.value<rules.registerMin||reg.value>rules.registerMax))
        flag(s,reg.start,'DEVICE_REGISTER','首写寄存器 '+B.hex(reg.value)+' 越界',reg.value,[rules.registerMin,rules.registerMax]);
      let previous=null;
      const bits=s.bytes.flatMap(b=>b.bits).concat(s.partial);
      for(const bit of bits){
        const e=edge.get(bit.t);
        if(!e)continue;
        measure(s,'low',e.fall,bit.t);
        measure(s,'high',bit.t,after(bit.t,s.end,(b,a)=>a.scl&&!b.scl));
        measure(s,'period',previous,bit.t);
        measure(s,'setup',e.change,bit.t);
        if(e.held!=null)measure(s,'hold',e.fall,e.held);
        previous=bit.t;
      }
      if(s.endKind!=='EOF'){
        const up=after(previous??s.start,s.end,(b,a)=>!a.scl&&b.scl);
        if(up!=null&&up<=s.end){
          measure(s,'low',edge.get(up).fall,up);
          measure(s,s.endKind==='P'?'stop':'restart',up,s.end);
        }
        if(s.endKind==='P')lastStop=s.end;
      }else if(rules.maxLow&&r.rows.at(-1).scl===0&&fall!=null&&s.end-fall>rules.maxLow){
        flag(s,fall+rules.maxLow,'DEVICE_LOW','采集结束时低电平仍超过器件上限',s.end-fall,rules.maxLow,fall);
      }
      s.issues.sort((a,b)=>a.t-b.t);
    }
    r.issues=r.issues.concat(faults).sort((a,b)=>a.t-b.t);
    r.firstError=r.issues.find(e=>e.severity==='error')??null;
    return Object.assign(r,{rules:{...rules},stats});
  }
  function pack(r){
    return {schema:'bus-capture/1',unit:'ns',samples:r.raw.map(p=>[p.t,p.scl,p.sda]),config:r.config,rules:r.rules,
      metrics:r.stats,decoded:B.report(r)};
  }
  function unpack(o){
    if(o?.schema!=='bus-capture/1'||o.unit!=='ns'||!Array.isArray(o.samples)||o.samples.length>250000||
      !o.config||Object.keys(o.config).sort().join()!=='glitch,stretch,timeout')throw Error('检查记录格式或单位不正确');
    const csv='time_ns,SCL,SDA\n'+o.samples.map(a=>{
      if(!Array.isArray(a)||a.length!==3||!Number.isSafeInteger(a[0])||![0,1].includes(a[1])||![0,1].includes(a[2]))throw Error('记录中存在无效样点');
      return a.join(',');
    }).join('\n');
    return {csv,r:analyze(csv,o.config,o.rules)};
  }
  const api={presets,device,names,analyze,pack,unpack};
  if(typeof module==='undefined')root.BusTiming=api;else module.exports=api;
})(globalThis);
