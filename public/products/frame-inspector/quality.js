"use strict";
function assemble(p,csv){
 const {source,format,records}=p,issues=p.issues.slice();
 ensure(records.length&&records.length<=20000&&allowedSource(source),"没有可定位的观测，请检查时间、时区或格式");
 const memo=new Map(),orders=new Map(),devices=new Set(),byTime=new Map();
 const note=(r,code)=>issues.push({dev:r.dev,line:r.line,code});
 const locked=new Set();
 for(const q of issues)if(["clock","bad","noTime","sequence"].includes(q.code))locked.add(q.dev);
 for(const r of records){
  if(r.dev.startsWith("D"))devices.add(r.dev);
  const lane=format==="trace1"?"global":r.dev;
  if(!orders.has(lane))orders.set(lane,[]);
  orders.get(lane).push(r);
  const identity=[lane,r.seq].join(":"),prev=memo.get(identity);
  if(prev&&["dev","t","kind","val","wrap","alias"].some(k=>prev[k]!==r[k])){
    for(const v of [r,prev]){note(v,"sequence");locked.add(v.dev)}
  }else memo.set(identity,r);
  const key=[r.t,r.dev,r.kind].join("|");
  if(!byTime.has(key))byTime.set(key,[]);
  byTime.get(key).push(r);
 }
 for(const stream of orders.values()){
  let high=null;
  for(const r of stream.sort((a,b)=>a.seq-b.seq)){
   if(high&&r.t<high.t){
    for(const dev of new Set([high.dev,r.dev])){locked.add(dev);note({...r,dev},"clock")}
   }else high=r;
  }
 }
 for(const row of issues)if(row.dev.startsWith("D"))devices.add(row.dev);
 let duplicate=0;
 const rows=[];
 for(const group of byTime.values()){
  const h=group[0],uniq=new Set(group.map(r=>[r.val,r.wrap,r.flag].join(":")));
  duplicate+=group.length-uniq.size;
  const quality=uniq.size===1?h.flag:"conflict";
  if(quality){
   for(const r of group)note(r,quality);
   if(h.dev==="SYS")locked.add(h.dev);
  }
  const aliases=[...new Set(group.map(r=>r.alias).filter(Boolean))];
  if(aliases.length>1)for(const r of group)note(r,"aliasConflict");
  rows.push({aliases,refs:lineSet(...group.map(r=>r.refs??[[r.line,r.line]])),device:h.dev,kind:h.kind,t:h.t,value:quality?null:h.val,wrap:h.wrap,quality,
    lines:group.map(g=>g.line)});
 }
 rows.sort((a,b)=>a.t-b.t);
 const valid=rows.find(r=>r.kind==="frame_us"&&r.value!=null);
 const epoch=Math.min(rows[0].t,valid?valid.t-valid.value:Infinity);
 const span=rows.at(-1).t-epoch;
 ensure(span<=86400000000,"跨越 24 小时，请按一次采集拆分");
 const duration_us=Math.max(50000,span);
 if(span<50000)note(records[0],"coverage");
 const builtin=csv===demo.csv;
 const frames=[],events=[],streams={},interruptions=[];
 for(const r of rows){
  const us=r.t-epoch;
  if(r.device!=="SYS"){events.push({...r,us,device:r.device==="HOST"?null:r.device});continue}
  if(r.value===null)continue;
  if(r.kind==="frame_us"){
   const prev=frames.at(-1);
   if(prev&&Math.abs(us-prev.us-r.value)>1000)interruptions.push(us);
   frames.push({id:frames.length+1,us,ms:r.value/1000});
  }else{
   const stream=streams[r.kind]??={clock:{status:locked.has("SYS")?"rejected":"aligned"},points:[]};
   stream.points.push({aligned_us:us,value:r.value});
  }
 }
 if(locked.has("SYS"))interruptions.push(0);
 for(const [k,tr] of Object.entries(streams)){
  const gaps=tr.points.slice(1).map((x,i)=>x.aligned_us-tr.points[i].aligned_us).sort((a,b)=>a-b);
  tr.period_us=builtin?demo.clocks[k].period:Math.min(500000,gaps[Math.floor(gaps.length/2)]||50000);
 }
 const projection={source,format,records,issues:p.issues,hints:p.hints??[]};
 // Bind annotations to both UTC endpoints on the same disk. Never take a cached delta.
 const evidence=new Map();
 for(const h of projection.hints){
  const key=h.dev+"|"+h.to;
  if(!evidence.has(key))evidence.set(key,[]);
  evidence.get(key).push(h);
 }
 const normalized=[header,...records.map((r,i)=>["trace1",source,r.dev,r.seq,stamp(r.t),r.kind,r.val??"",r.wrap||""].join(","))].join("\n")+"\n";
 return {source,format,csv:builtin?csv:normalized,builtin,fixedFixture:csv===transferDemo,epoch,duration_us,frames,streams,events,
  devices:[...devices].sort(),interruptions,intervals:builtin?demo.intervals:[],duplicates:duplicate,
  projection,evidence,issues,blocked:[...locked],suggested:{gap:p.gap,modulus:p.modulus}};
}
function parseCSV(input){
 ensure(typeof input==="string","需要 CSV 文本");
 const csv=input.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\n$/,"")+"\n";
 return assemble(fromTable(csv),csv);
}
function session(text){
 ensure(typeof text==="string"&&new TextEncoder().encode(text).length<=8388608,"文件超过 8 MiB");
 let d,o,zoom=false;
 if(text.trimStart().startsWith("{")){
  const x=Precision.parse(text,8388608);
  if(x.schema==="clock-review/1"){
   d=clockCapture(x.capture);o=x.options;zoom=x.view==="a";
   ensure(o&&x.result,"校时报告不完整");
  }else if(!x.schema&&Array.isArray(x.frame_us)){
   d=clockCapture(x);
  }else if(x.schema==="inspection/1"||x.schema==="inspection/2"){
   ensure(x.options&&x.result,"报告结构不完整");
   d=x.schema==="inspection/1"?parseCSV(x.csv):assemble(restoreProjection(x.input));
   if(x.range!=null)d=traceRange(d.projection,x.range);
   o=x.options;zoom=x.view==="a";
   // Cached v2 parameters could be auto-guesses. Keep other user settings.
   if(!d.builtin&&x.counterPolicy!=="explicit/1")o={...o,gap:null,modulus:null};
  }else d=assemble(x.schema==="inspection-batch/1"?receiveBatch(x):fromJson(x));
 }else d=parseCSV(text);
 if(!o)o=defaults(d);
 return {d,o,zoom,r:calculate(d,o)};
}
function serialize({d,o,r,zoom}){
 const doc=d.capture?{schema:"clock-review/1",capture:d.capture,options:o,result:r}:d.builtin?{schema:"inspection/1",csv:d.csv,options:o,result:r}:
      {schema:"inspection/2",counterPolicy:"explicit/1",input:d.full??d.projection,...(d.range?{range:d.range}:{}),options:o,result:r};
 if(zoom)doc.view="a";
 const content=JSON.stringify(doc);
 ensure(new TextEncoder().encode(content).length<=8388608,"报告超出 8 MiB，请分段导入");
 return content;
}
function pairIntervals(d,opt){
 const rows=d.events.filter(e=>e.device===opt.device),samples=rows.filter(r=>r.kind==="sample");
 const resets=rows.filter(r=>r.kind==="controller_reset"),spans=[];
 let j=0;
 for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i],seconds=(b.us-a.us)/1e6;
  const hints=d.evidence.get(opt.device+"|"+b.t)??[];
  const upstreamGap=hints.some(h=>h.basis==="gap");
  const gap=upstreamGap?true:opt.gap==null?null:seconds>opt.gap;
  const wrap=!!b.wrap||hints.some(h=>h.basis==="wrap");
  const ambiguous=hints.some(h=>h.from!==a.t||h.basis==="uncertain"||(wrap&&h.basis==="difference"));
  let reason=d.blocked.includes(opt.device)?"顺序或行异常":a.quality||b.quality?messages[a.quality||b.quality]:
    ambiguous?"区间依据不明确":wrap&&opt.modulus==null?"回绕模数未知":
    opt.modulus!=null&&(a.value>=opt.modulus||b.value>=opt.modulus)?"计数超出模数":null;
  let delta=reason?null:b.value-a.value+(wrap?opt.modulus:0);
  if(delta<0){delta=null;reason="下降原因未知"}
  const related=[];
  while(j<resets.length&&resets[j].us<=b.us){
    if(resets[j].us>a.us)related.push(resets[j].us);
    j++;
  }
  const association=gap!==false||delta==null?"unknown":delta===0?"no_observed_increase":related.length?"same_interval_only":"unknown";
  spans.push({from:a.us,to:b.us,seconds,delta,gap,wrap,association,resets:related,
    lines:[a.lines,b.lines],reason:reason||(upstreamGap?"上游标记缺口":gap===null?"缺口阈值未知":gap?"采样缺口":delta===0?"未见增长":related.length?"同区间共现":"无对应复位")});
 }
 return spans;
}
function qualitySummary(d,o){
 return d.devices.map(dev=>{
  const obs=d.events.filter(e=>e.device===dev),spans=pairIntervals(d,{...o,device:dev});
  const problems=d.issues.filter(e=>e.dev===dev);
  return {device:dev,samples:obs.filter(e=>e.kind==="sample").length,
   conflicts:problems.filter(e=>["conflict","sequence"].includes(e.code)).length,
   missing:problems.filter(e=>e.code==="missing").length,unknown:spans.filter(e=>e.association==="unknown").length,
   blocked:d.blocked.includes(dev),intervals:spans.length,coincidences:spans.filter(e=>e.association==="same_interval_only").length};
 });
}
