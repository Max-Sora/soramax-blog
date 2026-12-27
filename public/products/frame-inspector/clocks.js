"use strict";
// Port of frame-time/analysis_pc03.py. Presentation times form the reference axis.
const clockKeys=["disk_busy_pct","read_latency_ms","background_cpu_pct","vram_pct"];
const clockReasons={aligned:"可校正",insufficient_anchors:"至少需要三个锚点",clock_regression:"时钟回退或重复锚点",conflict:"同刻读数冲突",excess_residual:"中间锚点误差超过 25 ms"};
function clockFit(pairs){
 const c={status:"insufficient_anchors",anchor_count:pairs.length,first_offset_us:null,last_offset_us:null,drift_ppm:null,max_residual_us:null,checks:[]};
 if(!pairs.length)return {c};
 const [x,y]=pairs[0],[u,v]=pairs.at(-1);
 c.first_offset_us=x-y;c.last_offset_us=u-v;
 if(pairs.some(([s,t],i)=>i&&(s<=pairs[i-1][0]||t<=pairs[i-1][1]))){
  c.status="clock_regression";return {c};
 }
 if(pairs.length<3)return {c};
 // Positive rational interpolation, nearest microsecond, ties to even.
 function project(t){
  if(t<x||t>u)return null;
  const a=BigInt(t-x)*BigInt(v-y),b=BigInt(u-x),q=a/b,r=2n*(a%b);
  return y+Number(q+(r>b||r===b&&q%2n?1n:0n));
 }
 c.checks=pairs.slice(1,-1).map(([s,t])=>({reference_us:t,residual_us:project(s)-t}));
 c.max_residual_us=Math.max(...c.checks.map(p=>Math.abs(p.residual_us)));
 c.status=c.max_residual_us<=25000?"aligned":"excess_residual";
 c.drift_ppm=+(((u-x)/(v-y)-1)*1e6).toFixed(3);
 return {c,project};
}
function clockCapture(x){
 ensure(x?.source==="synthetic"&&Array.isArray(x.frame_us)&&x.frame_us.length&&x.frame_us.length<=20000&&
  x.streams&&Object.keys(x.streams).length===4&&clockKeys.every(k=>Object.hasOwn(x.streams,k)),"校时需要合成帧和四路传感器");
 const epoch=utc(x.epoch);
 ensure(typeof x.epoch==="string"&&Number.isSafeInteger(epoch),"参考起点需要有效时区");
 const at=t=>{
  const n=typeof t==="string"?utc(t):NaN;
  ensure(Number.isSafeInteger(n)&&Math.abs(n-epoch)<=172800000000,"时间缺时区或超出参考起点两日");return n;
 };
 const ref=x.reference?restoreProjection(x.reference):x.event_csv?fromTable(x.event_csv.trimEnd()+"\n"):{...projection(),format:"windows",source:"synthetic"};
 ensure(ref.source==="synthetic"&&ref.format==="windows"&&ref.records.every(r=>r.dev!=="SYS"),"事件使用合成参考时钟表");
 const p=projection();let elapsed=0;
 x.frame_us.forEach((us,i)=>{
  ensure(Number.isSafeInteger(us)&&us>0&&us<=60000000,"帧时长须为正整数微秒");
  elapsed+=us;ensure(elapsed<=86400000000,"单次观察不能超过一天");
  p.push("SYS",i+1,stamp(epoch+elapsed),"frame_us",us,0,i+1);
 });
 ensure(elapsed>=50000,"观察窗不足 50 ms");
 for(const r of ref.records){
  if(r.t<epoch||r.t>epoch+elapsed)ref.issue(r.dev,r.line,"ignored");
  else p.records.push(r);
 }
 p.issues.push(...ref.issues);
 const d=assemble({...p,format:"windows",source:"synthetic"});
 const capture={source:"synthetic",epoch:stamp(epoch),frame_us:x.frame_us,streams:{},
  reference:{source:"synthetic",format:"windows",records:p.records.filter(r=>r.dev!=="SYS"),issues:ref.issues}};
 let count=0;
 for(const k of clockKeys){
  const s=x.streams[k],period_us=s?.period_us;
  ensure(Number.isSafeInteger(period_us)&&period_us>0&&period_us<=86400000000&&Array.isArray(s.anchors)&&
   s.anchors.length<=500&&Array.isArray(s.samples)&&(count+=s.samples.length)<=20000,"采样周期、锚点或观测条数不合法");
  const anchors=s.anchors.map(row=>{
   ensure(Array.isArray(row)&&row.length===2,"每个锚点需要原始与参考时间");
   return row.map(t=>at(t)-epoch);
  });
  const {c,project}=clockFit(anchors),points=[],samples=[];
  let duplicates=0;
  for(const pair of s.samples){
   ensure(Array.isArray(pair)&&pair.length===2,"传感器采样须为时间与读数对");
   const raw_us=at(pair[0])-epoch,value=pair[1],prev=points.at(-1);
   ensure(value===null||Number.isFinite(value)&&value>=0&&value<=(k.endsWith("_pct")?100:1e7),"传感器读数越界");
   samples.push([stamp(epoch+raw_us),value]);
   if(prev&&raw_us===prev.raw_us&&value===prev.value){duplicates++;continue}
   if(prev&&raw_us<=prev.raw_us)c.status=raw_us===prev.raw_us?"conflict":"clock_regression";
   points.push({raw_us,value});
  }
  for(const pt of points)pt.aligned_us=c.status==="aligned"?project(pt.raw_us):null;
  const gaps=[],usable=points.filter(q=>q.aligned_us!==null&&q.value!==null);
  for(let i=1;i<usable.length;i++)if(usable[i].aligned_us-usable[i-1].aligned_us>period_us*1.5)
   gaps.push([usable[i-1].aligned_us,usable[i].aligned_us]);
  d.streams[k]={clock:c,points,period_us,duplicates,unaligned:points.filter(q=>q.aligned_us===null).length,gaps};
  capture.streams[k]={period_us,anchors:anchors.map(a=>a.map(t=>stamp(epoch+t))),samples};
 }
 d.format="clock";d.capture=capture;d.csv="";
 return d;
}
function clockReview(d,frame){
 const tracks={},metrics={},center=frame?.us;
 const start=center-5000000,end=center+5000000;
 const selected=frame?d.frames.filter(f=>f.us>=start&&f.us<=end):[];
 const bin=t=>Math.min(39,Math.floor((t-start)/250000));
 const bins=Array(40).fill(null);
 for(const f of selected)bins[bin(f.us)]=Math.max(bins[bin(f.us)]??0,f.ms);
 for(const [key,tr] of Object.entries(d.streams)){
  const {clock,duplicates,unaligned,gaps}=tr;
  tracks[key]={clock,duplicates,unaligned,gaps};
  if(!frame)continue;
  metrics[key]={};
  for(const mode of ["raw","aligned"]){
   const a=values(tr,mode).filter(([u])=>u>=Math.max(0,start)&&u<=Math.min(d.duration_us,end));
   const sums=Array(40).fill(0),ns=Array(40).fill(0);
   let peak=null,near=null;
   for(const p of a){
    const j=bin(p[0]);sums[j]+=p[1];ns[j]++;
    if(!peak||peak[1]<p[1])peak=p;
    if(Math.abs(p[0]-center)<=tr.period_us&&(!near||Math.abs(p[0]-center)<Math.abs(near[0]-center)))near=p;
   }
   const pairs=bins.flatMap((x,i)=>x!=null&&ns[i]?[[x,sums[i]/ns[i]]]:[]);
   let r=null;
   if(pairs.length>=5&&[0,1].every(j=>new Set(pairs.map(p=>p[j])).size>1)){
    const mean=j=>pairs.reduce((n,p)=>n+p[j],0)/pairs.length;
    const x=mean(0),y=mean(1),sum=(i,j)=>pairs.reduce((n,p)=>n+(p[0]-x)**i*(p[1]-y)**j,0);
    r=+(sum(1,1)/Math.sqrt(sum(2,0)*sum(0,2))).toFixed(4);
   }
   metrics[key][mode]={n:a.length,paired_bins:pairs.length,r,peak:peak?.[1]??null,peak_lag_us:peak?peak[0]-center:null,
     nearest:near?.[1]??null,nearest_lag_us:near?near[0]-center:null};
  }
 }
 return {tracks,frame:frame?.id??null,center_us:center??null,frame_count:selected.length,
  left_clipped:!!frame&&start<0,right_clipped:!!frame&&end>d.duration_us,metrics,
  events:frame?d.events.filter(e=>e.us>=start&&e.us<=end).map(e=>({kind:e.kind,device:e.device,lag_us:e.us-center})):[]};
}
