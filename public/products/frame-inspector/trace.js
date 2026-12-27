"use strict";
function traceMeta(row,alias,refs){
 if(!row)return;
 if(typeof alias==="string"&&/^V\d{2,4}$/.test(alias))row.alias=alias;
 if(typeof refs==="string"){
  if(!/^L\d+(?:-L\d+)?(?:\|L\d+(?:-L\d+)?)*$/.test(refs))return;
  refs=refs.split("|").map(p=>{const [a,b=a]=p.split("-").map(v=>Number(v.slice(1)));return [a,b]});
 }
 if(Array.isArray(refs)&&refs.length&&refs.every(x=>Array.isArray(x)&&x.length===2&&safeLine(x[0])&&safeLine(x[1])&&x[0]<=x[1]))row.refs=refs.map(([a,b])=>[a,b]);
}
function lineSet(...groups){
 const unique=new Map();
 for(const group of groups)for(const range of group)unique.set(range.join("-"),range);
 return [...unique.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
}
function traceRange(base,range){
 ensure(["windows","timeline","trace.v1","events"].includes(base.format),"仅事件表支持观察窗裁剪");
 ensure(Array.isArray(range)&&range.length===2&&range.every(Number.isSafeInteger)&&range[0]<range[1],"观察窗须为带时区的递增时间");
 const selected=[],excluded=[];
 for(const r of base.records){
  if(r.t>=range[0]&&r.t<=range[1])selected.push(r);else excluded.push(...(r.refs??[[r.line,r.line]]));
 }
 ensure(selected.length,"观察窗没有有效观测");
 const d=assemble({...base,records:selected});
 d.full=base;d.range=range;d.excluded=lineSet(excluded);
 return d;
}
// Replay uses (start,end]. Strict matches only use uninterrupted runs of 0 or 1 increments.
function linkWindows(rows,width,strict=true){
 const result=rows.map(s=>({flags:s.gap!==false?["gap"]:s.delta===null?["unknown"]:s.delta>4?["outlier"]:s.delta>1?["multiple"]:[],candidates:[],matched:null}));
 let cost=0;
 for(let i=0;i<rows.length;){
  if(result[i].flags.length){i++;continue}
  const start=i,reset=[],uses=new Map();
  while(i<rows.length&&!result[i].flags.length){reset.push(...rows[i].resets);i++}
  let l=0,r=0;
  for(let j=start;j<i;j++){
   const s=rows[j],v=result[j];if(s.delta!==1)continue;
   while(l<reset.length&&reset[l]<=s.from-width)l++;
   while(r<reset.length&&reset[r]<=s.to+width)r++;
   cost+=r-l;ensure(cost<=60000,"候选过多，请缩小配对半窗或裁剪观测");
   v.candidates=reset.slice(l,r);
   for(const t of v.candidates)uses.set(t,(uses.get(t)||0)+1);
   if(strict&&(s.from-width<rows[start].from||s.to+width>rows[i-1].to))v.flags.push("clipped_window");
  }
  for(let j=start;j<i;j++){
   const v=result[j],c=v.candidates;
   if(c.length===1&&uses.get(c[0])===1){if(!v.flags.length)v.matched=c[0]}
   else if(c.length)v.flags.push("ambiguous");
  }
 }
 return result;
}
function traceReview(d,o,spans){
 const points=d.events.filter(e=>e.device===o.device),samples=points.filter(e=>e.kind==="sample"),changes=[];
 let last;
 for(const p of samples){
  if(p.aliases.length>1){last=null;continue}
  if(!p.aliases.length)continue;
  if(last&&last.aliases[0]!==p.aliases[0])changes.push({us:p.us,old:last.aliases[0],new:p.aliases[0],refs:lineSet(last.refs,p.refs)});
  last=p;
 }
 const strict=linkWindows(spans,(o.traceWindow??0)*1000000);
 const map=new Map(points.filter(p=>p.kind==="controller_reset").map(p=>[p.us,p.refs]));
 const intervals=spans.map((s,i)=>{
  const v=strict[i];
  const refs=lineSet(samples[i].refs,samples[i+1].refs,...[...s.resets,...v.candidates].map(t=>map.get(t)??[]));
  return {...v,from:s.from,to:s.to,before:samples[i].value,after:samples[i+1].value,wrap:s.wrap,delta:s.delta,refs,
   association:v.matched===null?"unknown":"temporal_candidate"};
 });
 return {changes,intervals,window_seconds:o.traceWindow??0,excluded:d.excluded??[],range:d.range??null,
  observations:points.filter(p=>p.kind==="sample"||p.kind==="controller_reset").map(({kind,us,aliases,refs,lines})=>({kind,us,aliases,refs,lines}))};
}
function scanConfig(x){
 const c={};
 for(const [key,min,max] of [["period",1,120],["gap",1,3600],["width",0,120],["positive",0,120],["negative",0,120]]){
  const n=x?.[key];ensure(Number.isInteger(n)&&n>=min&&n<=max,key+" 参数越界");c[key]=n;
 }
 return c;
}
function phaseCase(c,phase,lead){
 const step=c.period,change=240+phase,reset=change-lead;
 const events=[];
 for(let i=-Math.ceil(120/step);i<=Math.ceil(120/step)+1;i++){
  const t=240+i*step;
  events.push({device:"D01",kind:"sample",t,us:t,value:Number(t>=change)});
 }
 events.push({device:"D01",kind:"controller_reset",t:reset,us:reset});
 // Seconds are integer here; the shared interval engine uses microseconds.
 const d={events:events.map(v=>({...v,us:v.us*1e6})),blocked:[],evidence:new Map()};
 return {phase,change,reset,spans:pairIntervals(d,{device:"D01",gap:c.gap,modulus:256})};
}
function scan(raw){
 const options=scanConfig(raw),{period,positive,negative,width}=options;
 const widths=[...new Set([0,5,15,30,60,120,width])].sort((a,b)=>a-b);
 const runs=widths.map(w=>({width:w,detected:[],false_matches:[]}));
 const truth=[];
 for(let phase=1;phase<=period;phase++){
  for(const [lead,k] of [[positive,"detected"],[negative,"false_matches"]]){
   const {change,reset,spans}=phaseCase(options,phase,lead);
   for(const r of runs){
    const paired=linkWindows(spans,r.width*1e6,false).some(v=>v.matched!==null);
    if(paired)r[k].push(phase);
    if(r.width===width)truth.push({phase,control:k,change,reset,paired,blocked:period>options.gap});
   }
  }
 }
 return {schema:"phase-review/1",source:"synthetic",options,runs,truth};
}
function phaseReplay(scanResult,index){
 const {options,truth}=scanResult,row=truth[index],lead=row.change-row.reset;
 const {spans}=phaseCase(options,row.phase,lead);
 const at=x=>stamp(Date.UTC(2032,5,1)*1000+x*1e6);
 const events=[spans[0].from,...spans.map(v=>v.to)].map(us=>({kind:"sample",at:at(us/1e6),unsafe_shutdowns:Number(us/1e6>=row.change)}));
 events.push({kind:"controller_reset",at:at(row.reset)});
 return {source:"synthetic",counter_modulus:256,gap_seconds:options.gap,events};
}
