"use strict";
// PC02 admission and interval rules. PC03 uses a looser clock threshold.
function gpuAnalysis(d,raw){
 const keys=["temp_c","core_mhz","power_w","util_pct"],step=250000,streams={},gpu={};
 const bucket=Array.from({length:Math.ceil(d.duration_us/step)},()=>({}));
 const time=t=>{const n=typeof t==="string"?utc(t)-d.epoch:NaN;ensure(Number.isSafeInteger(n)&&Math.abs(n)<=172800000000,"GPU 时间需要时区且在两天内");return n};
 for(const [i,k] of keys.entries()){
  const s=raw?.[k];
  ensure(s&&Number.isSafeInteger(s.period_us)&&Array.isArray(s.anchors)&&s.anchors.length<=500&&Array.isArray(s.samples)&&s.samples.length<=5000,"GPU 通道结构错误");
  const anchors=s.anchors.map(row=>{ensure(Array.isArray(row)&&row.length===2,"GPU 锚点错误");return row.map(time)});
  const {c,project}=clockFit(anchors);
  if(c.status==="aligned"){
   if(s.period_us!==step)c.status="unsupported_period";
   else if(Math.abs(c.drift_ppm)>500)c.status="excess_drift";
   else if(c.max_residual_us>10000)c.status="excess_residual";
   else if(anchors.some((a,j)=>j&&a[1]-anchors[j-1][1]>12e6))c.status="sparse_anchors";
  }
  const points=[],samples=[];
  for(const row of s.samples){
   ensure(Array.isArray(row)&&row.length===2,"GPU 采样错误");
   const t=time(row[0]),value=row[1],prev=points.at(-1);
   ensure(value===null||Number.isFinite(value),"GPU 需要数值或空值");
   samples.push([stamp(d.epoch+t),value]);
   if(c.status!=="aligned")continue;
   if(value<0||value>[130,5000,500,100][i]){c.status="invalid_metric";continue}
   if(prev&&prev.raw_us===t&&prev.value===value)continue;
   if(prev&&prev.raw_us>=t){c.status=prev.raw_us===t?"conflict":"clock_regression";continue}
   points.push({raw_us:t,aligned_us:project(t),value});
  }
  if(c.status!=="aligned")points.length=0;
  streams[k]={clock:c,period_us:step,points};
  gpu[k]={period_us:s.period_us,anchors:anchors.map(row=>row.map(t=>stamp(d.epoch+t))),samples};
  for(const p of points)if(p.aligned_us!==null&&p.aligned_us>=0&&p.aligned_us<d.duration_us)
    (bucket[Math.floor(p.aligned_us/step)][k]??=[]).push(p);
 }
 const bins=bucket.map((b,i)=>{
  const start=i*step,end=Math.min(start+step,d.duration_us),issues=end-start<step?["partial_bin"]:[],v={},times=[];
  for(const k of keys){
   const a=b[k],status=streams[k].clock.status;
   const issue=status!=="aligned"?status:!a||a.length===1&&a[0].value===null?"missing":a.length!==1?"ambiguous":Math.abs(a[0].aligned_us-start-step/2)>20000?"off_center":null;
   if(issue)issues.push(k+"/"+issue);else{times.push(a[0].aligned_us);v[k]=a[0].value}
  }
  if(times.length===4&&Math.max(...times)-Math.min(...times)>25000)issues.push("excess_spread");
  return {start,end,issues,v};
 });
 const base=bins.slice(16,32).filter(({v,issues})=>!issues.length&&v.util_pct>=85&&v.temp_c>0&&v.temp_c<75&&v.power_w>0&&v.power_w<85&&v.core_mhz>0).map(b=>b.v.core_mhz).sort((a,b)=>a-b);
 const n=base.length;
 let mhz=n>=8?+((base[(n-1)>>1]+base[n>>1])/2).toFixed(4):null;
 if(mhz&&base[n-1]-base[0]>mhz*.1)mhz=null;
 function classify({issues,v}){
  if(issues.length)return ["unknown",issues.join(", ")];
  if(v.util_pct<=10)return ["idle","利用率 ≤ 10%"];
  if(v.util_pct<85)return ["low_load","利用率不足 85%"];
  if(!v.core_mhz||!v.temp_c||!v.power_w)return ["unknown","高负载与零读数冲突"];
  if(!mhz)return ["unknown","参考频率不稳定或不足"];
  if(v.core_mhz>mhz*.8)return ["steady","高于参考的 80%"];
  const signs=[v.temp_c>=85?"高温":"",v.power_w>=95?"高功耗":""].filter(Boolean);
  return signs.length?["possible_limit",signs.join("、")]:["unknown","低频但热、电证据不足"];
 }
 const intervals=[];
 for(const b of bins){
  const [state,reason]=classify(b),p=intervals.at(-1);
  if(p&&p.state===state&&p.reason===reason){p.end_us=b.end;p.bins++}
  else intervals.push({state,reason,start_us:b.start,end_us:b.end,bins:1});
 }
 let j=0;
 for(const z of intervals){
  if(z.state==="possible_limit"&&z.bins<3){z.state="unknown";z.reason="不足 750 ms"}
  const times=[];
  while(j<d.frames.length&&d.frames[j].us<=z.end_us)times.push(d.frames[j++].ms);
  times.sort((a,b)=>a-b);
  z.frame_count=times.length;z.p99_ms=times[Math.ceil(times.length*.99)-1]??null;
  if(!times.length){z.state="unknown";z.reason="无呈现帧"}
  z.label=({unknown:"证据不足",idle:"空闲",steady:"高负载稳定",possible_limit:"可能受限",low_load:"负载不足"})[z.state];
 }
 return {gpu,streams,intervals,reference:{mhz,samples:n}};
}
function jointRun(x){
 ensure(x?.schema==="trace-run/1"&&x.source==="synthetic","仅接受合成联合轨迹");
 const {capture,modulus,threshold,link}=x;
 ensure(capture?.frame_us?.length===1900,"联合轨迹须有 1900 帧");
 ensure(Number.isInteger(modulus)&&modulus>=2&&modulus<=4294967296&&Number.isInteger(threshold)&&threshold>0&&threshold<=3600&&Number.isInteger(link)&&link>=0&&link<=3600,"请核对回绕模数、缺口秒数和配对半窗");
 const d=clockCapture(capture);
 ensure(d.duration_us<=120e6&&d.devices.length===1&&!d.blocked.length,"联合轨迹只接受 120 秒内单盘且时序明确的输入");
 const paired=pairedReport(x.paired);
 const baseline=paired.input.runs.filter(r=>r.batch==="R01"&&r.repeat===1&&r.side==="A");
 ensure(baseline.length===1&&paired.scopes.route.pairs.some(r=>r.batch==="R01"&&r.repeat===1)&&baseline[0].sections.flatMap(r=>r.us).join()===capture.frame_us.join(),"R01 第一次 A 运行无效或与轨迹帧序列不一致");
 const phase=scan(x.scan),fit=gpuAnalysis(d,x.gpu);
 const o={...defaults(d),modulus,gap:threshold,traceWindow:link};
 const r=calculate(d,o);
 const model={...d,streams:{...d.streams,...fit.streams},intervals:fit.intervals};
 const select=x.selection??{a:o.a,b:[2500000,4500000],cursor:r.clock_review.center_us,mode:"aligned"};
 const selection={a:select.a,b:select.b,cursor:select.cursor,mode:select.mode};
 ensure([selection.a,selection.b].every(z=>Array.isArray(z)&&z.length===2),"双窗格式错误");
 const q=compare(model,selection);
 const focus=q.a.worst;
 const clock=clockReview(d,focus);
 const input={schema:x.schema,source:"synthetic",capture:d.capture,gpu:fit.gpu,scan:phase.options,modulus,threshold,link,paired:paired.input,selection};
 const result={root_cause:"unknown",clock,reference:fit.reference,intervals:fit.intervals,gpuClocks:Object.fromEntries(Object.entries(fit.streams).map(([k,t])=>[k,t.clock])),trace:r.trace,phase,windows:q,budget:paired.scopes};
 return {input,result};
}
