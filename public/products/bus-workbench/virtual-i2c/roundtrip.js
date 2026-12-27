(function(root){
  'use strict';
  const browser=typeof module==='undefined';
  const B=browser?root.Bus:require('../bus.js');
  const C=browser?root.CaptureImport:require('../capture-import/capture.js');
  const W=browser?root.Wave:require('../wave.js');
  function encode(state){
    if(!state.done)throw Error('请先完成本次事务');
    const csv=C.csv(state);
    // Same scalar dump format as capture-import/demo.js. Retain even unchanged time markers.
    const vcd=['$comment Synthetic virtual I2C $end','$timescale 1 ns $end','$scope module lab $end',
      '$var wire 1 ! SCL $end','$var wire 1 " SDA $end','$upscope $end','$enddefinitions $end'];
    state.rows.forEach(({t,scl,sda},i,rows)=>{
      vcd.push('#'+t);
      if(!i)vcd.push('$dumpvars');
      if(scl!==rows[i-1]?.scl)vcd.push(scl+'!');
      if(sda!==rows[i-1]?.sda)vcd.push(sda+'"');
      if(!i)vcd.push('$end');
    });
    return {csv,vcd:vcd.join('\n')+'\n'};
  }
  const order=['S','Sr','STRETCH','BIT','ADDR','DATA','ACK','NACK','ERROR','P','EOF'];
  function sorted(list){
    return list.slice().sort((a,b)=>a.t-b.t || order.indexOf(a.kind)-order.indexOf(b.kind));
  }
  function events(result){
    const out=[];
    for(const s of result.segments){
      const segment=s.id;
      out.push({t:s.start,segment,kind:s.startKind});
      const bitEvent=(b,i,byte)=>out.push({t:b.t,segment,kind:'BIT',byte,bit:7-i,value:b.value});
      s.bytes.forEach((b,byte)=>{
        b.bits.slice(0,8).forEach((v,i)=>bitEvent(v,i,byte));
        const info={t:b.ackTime,segment,kind:b.kind,byte,value:b.value};
        if(b.kind==='ADDR')Object.assign(info,{address:s.address,direction:s.direction});
        out.push(info,{t:b.ackTime,segment,kind:b.ack?'ACK':'NACK',byte});
      });
      s.partial.forEach((v,i)=>bitEvent(v,i,s.bytes.length));
      if(s.endKind!=='Sr')out.push({t:s.end,segment,kind:s.endKind});
    }
    for(const {t,segment,end,width,open} of result.stretches)out.push({t,segment,kind:'STRETCH',end,width,open});
    for(const {t,segment,code} of result.issues)out.push({t,segment,kind:'ERROR',code});
    return sorted(out);
  }
  function equal(a,b){
    if(!a||!b)return a===b;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length && keys.every(k=>a[k]===b[k]);
  }
  function rowDiff(ref,rows){
    for(let i=0;i<Math.max(rows.length,ref.length);i++){
      const a=ref[i],b=rows[i];
      if(!a||!b||a.t!==b.t||a.scl!==b.scl||a.sda!==b.sda)
        return {index:i,expected:a??null,actual:b??null};
    }
    return null;
  }
  function lineFor(e,rows,decoder){
    if(!rows.length)return null;
    if(e.kind==='ERROR'){
      const fault=decoder.issues.find(x=>x.t===e.t&&x.code===e.code);
      if(fault?.source)return fault.source.line;
    }
    const row=rows[W.search(rows,e.t)];
    if(e.kind==='EOF')return row.timeLine;
    if(['S','Sr','P'].includes(e.kind))return row.sdaLine;
    return row.sclLine;
  }
  async function audit(state,files=encode(state),chunkSize=65536){
    if(!state.done)throw Error('未完成的实验不能回读');
    const expected=sorted(state.expected);
    const paths={},captures={};
    const compare=(name,decoded)=>{
      const actual=events(decoded);
      const first=decoded.firstError;
      const wanted=expected.find(e=>e.kind==='ERROR');
      const firstOK=wanted?!!first&&wanted.code===first.code&&wanted.t===first.t&&wanted.segment===first.segment:first===null;
      const differences=[];
      for(let i=0;i<Math.max(expected.length,actual.length);i++){
        if(!equal(expected[i],actual[i]))differences.push({index:i,expected:expected[i]??null,actual:actual[i]??null});
      }
      paths[name]={ok:firstOK&&!differences.length,count:actual.length,firstOK,differences};
    };
    compare('direct',B.analyze(state.rows));
    const fromCSV=B.parseCSV(files.csv);
    compare('parentCSV',B.analyze(fromCSV));
    const parentRowDiff=rowDiff(state.rows,fromCSV);
    const checks=expected.map((event,index)=>({index,event}));
    for(const format of ['csv','vcd']){
      const cap=await C.parse(files[format],{format,chunkSize});
      const pair=C.decode(cap);
      compare(format+'Raw',pair.raw);
      compare(format+'Filtered',pair.filtered);
      captures[format]={points:cap.rows.length,lines:cap.lineCount,rowDiff:rowDiff(state.rows,cap.rows),
        firstError:pair.filtered.firstError};
      for(const check of checks)check[format+'Line']=lineFor(check.event,cap.rows,pair.filtered);
    }
    for(const c of checks){
      c.failed=Object.keys(paths).filter(k=>paths[k].differences.some(d=>d.index===c.index));
    }
    const ok=!parentRowDiff && Object.values(paths).every(p=>p.ok) &&
      Object.values(captures).every(c=>!c.rowDiff);
    return {ok,config:state.config,unit:'ns',outcome:state.outcome,reads:state.reads,writes:state.writes,
      parentRowDiff,captures,paths,checks};
  }
  const api={encode,events,audit};
  if(browser)root.BusRoundTrip=api;
  else module.exports=api;
})(globalThis);
