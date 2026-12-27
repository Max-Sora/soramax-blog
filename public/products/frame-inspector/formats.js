"use strict";
const snapshots=["capacity_gb","health_percent","power_on_hours"];
const messages={bad:"行无效，已隔离",missing:"缺测",conflict:"同刻读数冲突",sequence:"采集序号冲突",clock:"时钟回退",coverage:"单点观察",ignored:"上游已排除",metric:"传感器失效",noTime:"时间或时区无效"};
const nativeKinds={...kinds,unclean_boot:"异常启动",hardware_notice:"硬件事件",capacity_gb:"容量 GB",health_percent:"健康度 %",power_on_hours:"通电 h"};
// Shared measurement domain with the decimal-capable batch receiver.
// Check precision without rounding the input, especially near 80 percent.
function validReading(kind,n){
 const minimum=kind==="capacity_gb"?0.000001:0;
 const maximum=kind==="health_percent"?100:10000000;
 return Number.isFinite(n)&&n>=minimum&&n<=maximum&&Number(n.toFixed(6))===n;
}
const token=/^(D[0-9]{2}|HOST|SYS)$/;
const allowedSource=s=>["anonymous","synthetic"].includes(s);
const safeLine=x=>Number.isSafeInteger(x)&&x>0&&x<=2100000;
const provider=(p,id)=>{
 p=p.toLowerCase();
 if(["stornvme","storahci","iastorac","iastorvd"].includes(p)&&id==="129")return "controller_reset";
 return ({"lab.sample:0":"sample","disk:153":"io_retry","disk:51":"io_warning","disk:157":"surprise_removal","microsoft-windows-kernel-power:41":"unclean_boot","microsoft-windows-whea-logger:17":"hardware_notice"})[p+":"+id];
};
function csvRecords(text){
 const rows=[];let start=1,line=1,quoted=false,closed=false,field="",cells=[];
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}
   else{field+=c;if(c==="\n")line++}
  }else if(c===","||c==="\n"){
   cells.push(field);field="";closed=false;
   ensure(cells.length<=80,"列数太多");
   if(c==="\n"){rows.push({start,end:line,cells});cells=[];start=++line}
  }else if(c==='"'&&!field&&!closed)quoted=true;
  else {ensure(!closed&&c!=='"',"CSV 引号错误，无法确定行边界");field+=c}
 }
 ensure(!quoted&&rows.length>1&&rows.length<=20001,"需要 1–20000 行完整 CSV");
 return rows;
}
function projection(){
 const records=[],issues=[];
 function issue(dev,line,code){issues.push({dev:typeof dev==="string"&&token.test(dev)?dev:"HOST",line,code})}
 function push(dev,seq,at,kind,v,w,line,flag=""){
  if(typeof dev!=="string"||!token.test(dev)){issue("HOST",line,"bad");return}
  const t=typeof at==="string"?utc(at):NaN;
  if(!Number.isSafeInteger(t)){issue(dev,line,"noTime");return}
  const sys=Object.hasOwn(fields,kind)||kind==="frame_us",disk=kind==="sample"||snapshots.includes(kind);
  if(typeof kind!=="string"||!sys&&!Object.hasOwn(nativeKinds,kind)||sys!==(dev==="SYS")||
    disk&&dev==="HOST"||!Number.isSafeInteger(seq)||seq<0||seq>999999999){issue(dev,line,"bad");return}
  let val=null;
  const missing=v==null||v==="";
  if(sys||disk){
   const cap=kind==="frame_us"?60000000:kind==="sample"?4294967295:kind.endsWith("_pct")||kind==="health_percent"?100:10000000;
   if(!missing){
    const n=typeof v==="number"?v:typeof v==="string"&&/^\d{1,10}(\.\d{1,6})?$/.test(v)?Number(v):NaN;
    if(!Number.isFinite(n)||n<0||n>cap||((kind==="sample"||kind==="frame_us")&&!Number.isSafeInteger(n))||
       (kind==="frame_us"&&n===0)||(snapshots.includes(kind)&&!validReading(kind,n))){flag="bad"}else val=n;
   }
   if(val===null&&!flag)flag="missing";
  }else if(!missing)flag="bad";
  if(![undefined,null,"","0","1",false,true,0,1].includes(w)||(+w===1&&kind!=="sample"))flag="bad";
  if(flag&&flag!=="conflict"&&flag!=="bad"&&flag!=="missing")flag="bad";
  records.push({dev,seq,t,kind,val,wrap:+w===1?1:0,line,flag});
 }
 return {records,issues,push,issue};
}
function fromTable(csv){
 ensure(new TextEncoder().encode(csv).length<=limit,"CSV 超过 2 MiB");
 const rows=csvRecords(csv),cols=rows.shift().cells;
 ensure(cols.length===new Set(cols).size,"表头重复");
 const has=(...a)=>a.every(x=>cols.includes(x));
 const format=cols.join()===header?"trace1":has("Source","TimeCreated","ProviderName","Id","DeviceKey","Seq","UnsafeShutdowns","Wrap")?"windows":
  has("at","device","kind","count","quality","basis","from","lines")?"timeline":null;
 ensure(format,"无法识别表头，请使用脱敏示例");
 const tab=rows.map(({cells,start,end})=>({line:start,end,bad:cells.length!==cols.length,f:Object.fromEntries(cols.map((k,i)=>[k,cells[i]??""]))}));
 if(format==="timeline")return fromTimeline(tab.map(({f,line,bad})=>({...f,_line:line,_bad:bad})),{},'anonymous',true);
 const out=projection(),keys=[...new Set(tab.map(x=>x.f.DeviceKey).filter(k=>/^SIM-[A-Z0-9]{1,8}$/.test(k)))].sort();
 ensure(keys.length<=99,"设备超过 99 组");
 let source;
 const aliases=[...new Set(tab.map(r=>r.f.Alias?.toUpperCase()).filter(x=>x&&/^(?:[A-Z]:|VOL-[0-9]{1,3})$/.test(x)))].sort();
 for(const {line,end,bad,f} of tab){
  const windows=format==="windows",src=windows?f.Source:f.source;
  const k=windows?provider(f.ProviderName,f.Id):f.kind;
  const seq=windows?f.Seq:f.seq;
  const host=["hardware_notice","unclean_boot"].includes(k);
  const dev=!windows?f.device:host||!f.DeviceKey?"HOST":keys.includes(f.DeviceKey)?"D"+String(keys.indexOf(f.DeviceKey)+1).padStart(2,"0"):"?";
  if(allowedSource(src)){ensure(!source||source===src,"来源混杂，请拆分");source=src}
  if(bad||!allowedSource(src)||(!windows&&f.schema!=="trace1")||!/^\d{1,9}$/.test(seq)){
    out.issue(dev,line,"bad");continue;
  }
  if(windows&&has("Capture","Clock"))ensure(f.Capture==="CAP-01"&&f.Clock==="REF-UTC","声明的采集批次或时基不一致");
  if(windows){
   const before=out.records.length;
   out.push(dev,+seq,f.TimeCreated,k,f.UnsafeShutdowns,f.Wrap,line);
   const id=aliases.indexOf(f.Alias?.toUpperCase());
   if(out.records.length>before)traceMeta(out.records.at(-1),k==="sample"&&id>=0?"V"+String(id+1).padStart(2,"0"):null,[[line,end]]);
  }
  else{
   // Keep per-row quarantine for malformed trace data. Numeric tokens use the shared contract.
   let v=f.value;
   if(snapshots.includes(k)&&v!==""){
    try{v=Precision.edit(k,v)}catch{v="invalid"}
   }
   out.push(dev,+seq,f.utc,k,v,f.wrap,line);
  }
 }
 return {...out,source,format};
}
function fromTimeline(rows,win,source,flat=false){
 ensure(Array.isArray(rows)&&rows.length<=20000&&allowedSource(source),"时间线格式错误");
 const out=projection(),badClock=new Set(),hints=[];
 rows.forEach((r,i)=>{
  if(r?.kind==="clock_regression")badClock.add(r.device);
  if(!["sampling_gap","counter_interval"].includes(r?.kind))return;
  const dev=r.device,from=utc(r.from),to=utc(r.at);
  if(r._bad||typeof dev!=="string"||!token.test(dev)||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to){
   out.issue(dev,flat?r._line:i+1,"bad");return;
  }
  const basis=r.kind==="sampling_gap"?"gap":r.basis==="explicit_single_wrap"?"wrap":
    r.basis==="observed_difference"?"difference":"uncertain";
  hints.push({dev,from,to,basis});
 });
 rows.forEach((row,i)=>{
  const r=row||{},line=flat?r._line:i+1,dev=r.device??"HOST";
  if(r._bad){out.issue(dev,line,"bad");return}
  if(["counter_interval","sampling_gap","clock_regression","alias_change"].includes(r.kind))return;
  if(!Object.hasOwn(nativeKinds,r.kind)){out.issue(dev,line,"bad");return}
  const flag=r.quality==="conflicting_samples"?"conflict":r.quality&&r.quality!=="observed"?"missing":"";
  const before=out.records.length;
  out.push(dev,i+1,r.at,r.kind,r.kind==="sample"?(flag?null:r.count??r.unsafe_shutdowns):null,
     false,line,flag);
  if(out.records.length>before)traceMeta(out.records.at(-1),r.kind==="sample"?r.alias:null,r.lines);
 });
 for(const dev of badClock)out.issue(dev,1,"clock");
 return {...out,source,format:flat?"timeline":"trace.v1",hints,gap:win?.gap_seconds,modulus:win?.counter_modulus};
}
function fromJson(x){
 ensure(x&&allowedSource(x.source),"缺少合成或匿名来源");
 if(x.schema==="trace.v1"||(!x.schema&&Array.isArray(x.timeline))){
  const out=fromTimeline(x.schema?x.timeline:x.timeline.map(r=>({...r,device:r?.device??'D01'})),x.window??x,x.source);
  for(const range of (Array.isArray(x.excluded_lines)?x.excluded_lines:[]).slice(0,20000))
   if(safeLine(range?.[0]))out.issue("HOST",range[0],"ignored");
  return out;
 }
 ensure(!x.schema&&Array.isArray(x.events)&&x.events.length<=20000,"不支持此 JSON 版本");
 const out=projection(),order=[];
 x.events.forEach((e,i)=>{
  const at=e?.at;
  if(e&&typeof e==="object")order.push({e,i,t:typeof at==="string"?utc(at):NaN});
  else out.issue("HOST",i+1,"bad");
 });
 // The legacy JSON has no trustworthy order: normalize UTC before assigning a derived ordinal.
 order.sort((a,b)=>(a.t||0)-(b.t||0)).forEach(({e,i},j)=>{
  const w=e.wrap??false;
  out.push(e.device??"D01",Object.hasOwn(e,"seq")?e.seq:j+1,e.at,e.kind,e.unsafe_shutdowns,w,i+1,
    typeof w!=="boolean"?"bad":"");
 });
 return {...out,source:x.source,format:"events",gap:x.gap_seconds,modulus:x.counter_modulus};
}
function restoreProjection(p){
 ensure(p&&Array.isArray(p.records)&&Array.isArray(p.issues)&&p.records.length<=20000&&p.issues.length<=40000
  &&allowedSource(p.source)&&["trace1","windows","events","timeline","trace.v1","batch"].includes(p.format),"复读投影无效");
 const out=projection();
 for(const r of p.records){
  ensure(r&&safeLine(r.line)&&Number.isSafeInteger(r.t)&&typeof r.dev==="string"&&token.test(r.dev)&&
    typeof r.kind==="string"&&["","bad","conflict","missing"].includes(r.flag),"投影行无效");
  const before=out.records.length;
  out.push(r.dev,r.seq,stamp(r.t),r.kind,r.val,r.wrap,r.line,r.flag);
  if(out.records.length>before)traceMeta(out.records.at(-1),r.alias,r.refs);
 }
 for(const r of p.issues){
  ensure(typeof r?.dev==="string"&&token.test(r.dev)&&safeLine(r.line)&&typeof r.code==="string"&&Object.hasOwn(messages,r.code),"隔离记录无效");
  out.issue(r.dev,r.line,r.code);
 }
 const hints=[];
 if(p.hints!==undefined){
  ensure(Array.isArray(p.hints)&&p.hints.length<=20000,"区间依据无效");
  for(const h of p.hints){
   ensure(typeof h?.dev==="string"&&token.test(h.dev)&&Number.isSafeInteger(h.from)&&Number.isSafeInteger(h.to)&&
    h.from<h.to&&["gap","wrap","difference","uncertain"].includes(h.basis),"区间依据不完整");
   hints.push({dev:h.dev,from:h.from,to:h.to,basis:h.basis});
  }
 }
 return {...out,hints,format:p.format,source:p.source};
}
