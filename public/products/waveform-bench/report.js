"use strict";
// SI fields match the local measurement tools. Replays carry only the inputs and view.
function stepRow(s,i){
 const x=s.data.steps[i],p=s.mode==="kit"?s.data.pair[i].filter(q=>q[0]>=s.opts.trigger-s.opts.quiet/2):s.original[i];
 const c=E.capture(p,s.opts.gap),r={n:c.points.length,missing:c.missing,gaps:c.gaps.size,trigger_s:x.trigger??s.opts.trigger,baseline_V:x.base,tail_n:x.tailN,status:x.status,
 tail_mean_V:x.tailMean,drift_V:x.tailDrift,noise_sigma_V:x.sigma,final_V:x.final,ci95_low_V:x.final==null?null:x.final-x.tail95,ci95_high_V:x.final==null?null:x.final+x.tail95,
 t10_s:x.t10,t90_s:x.t90,rise_s:x.rise,peak_observed_pct:x.peak,overshoot_pct:x.overshoot,settling_s:x.settle};
 if(s.mode==="step")Object.assign(r,{rc_tau_s:x.tau,rmse_V:x.rmse,max_abs_error_V:x.worst,rc_final_V:x.target,error_final_V:x.finalError,rc_rise_s:x.rcRise,error_rise_s:x.riseError,rc_settling_s:x.rcSettle,error_settling_s:x.settleError,rc_overshoot_pct:x.theory?0:null,error_overshoot_pct:x.overshootError});
 return r
}
function segment(s,i){
 return range(s.data.pair[i],s.window||[s.opts.trigger,s.opts.trigger+s.opts.duration])
}
function ringRow(s,i){
 const x=s.data.rings[i],p=segment(s,i),q=p.filter(r=>r[0]!==null),ci=(a,b)=>[a-b,a+b];
 return {n:p.length,status:x.status,warnings:x.underSampled?["under_four_samples_per_cycle"]:[],
 frequency_hz:x.freq,alpha_per_s:x.alpha,log_decrement:x.decrement,Q:x.Q,
 ci95:x.freq?{frequency_hz:ci(x.freq,x.hz95),alpha_per_s:ci(x.alpha,x.alpha95),log_decrement:ci(x.decrement,x.delta95),Q:x.q95}:null,
 rmse_V:x.rmse,r2_detrended:x.r2,sample_rate_hz:x.fs,duration_s:q.length>1?q.at(-1)[0]-q[0][0]:null,spectral_peak_hz:x.seed,offset_V:x.offset,
 drift_V_per_s:x.drift,amplitude_V:x.amplitude,phase_rad:x.phase,interval_jitter_pct:x.jitter,longest_interval_s:x.longest}
}
function clockRow(s,k){
 const a=s.original[0].filter(r=>r[0]<s.opts.trigger-s.opts.quiet-s.opts.limit),t=a[0][0];
 const rows=k?s.data.check:s.data.rows,n=rows.length,avg=f=>rows.reduce((v,r)=>v+f(...r),0)/n;
 const mx=avg(x=>x),my=avg((x,y)=>y),xx=avg(x=>(x-mx)**2)*n,b=avg((x,y)=>(x-mx)*(y-my))*n/xx,z=my-b*mx;
 const rms=Math.sqrt(avg((x,y)=>(y-z-b*x)**2)),se=rms*Math.sqrt(n/(n-2));
 return {status:"ok",reference_s:t,end_s:a.at(-1)[0],max_lag_s:s.opts.limit,step_a_s:E.sampling(a).h,step_b_s:E.sampling((k?s.data.pair:s.original)[1].slice(0,a.length)).h,delay_s:z,drift_ppm:b*1e6,inliers:n,trend_rmse_s:rms,delay_se_s:se*Math.sqrt(1/n+mx*mx/xx),drift_se_ppm:1e6*se/Math.sqrt(xx),
 windows:s.data.audit[k].map(w=>({center_s:t+w.elapsed,status:w.status,lag_s:w.lag,correlation:w.peak,competitor:w.rival,residual_s:w.residual}))}
}
function reportOf(s,replay){
 const d=s.data,o=s.opts,r={schema:1,source:"Local numeric input · origin unverified",analysis:s.mode,replay};
 if(s.mode==="kit"){
  Object.assign(r,{status:"ok",samples:s.original[0].length,median_step_s:d.grids[0].h,trigger_s:o.trigger,quiet_s:o.quiet,ring_duration_s:o.duration,deskew:clockRow(s,0),recheck:clockRow(s,1),residual_rms_s:d.rms,channels:{}});
  for(let i=0;i<2;i++)r.channels[labels[i]]={step:stepRow(s,i),ring:ringRow(s,i)}
 }else if(s.mode==="ring"){
  const c=E.compare(d.rings);
  r.crosscheck=!replay.sameSource?{status:"not_requested"}:c.freq==null?{status:c.status}:{status:c.status,valid_count:d.rings.filter(x=>x.freq).length,frequency_hz_relative_span:c.freq,alpha_per_s_relative_span:c.alpha,Q_relative_span:c.Q};
  r.alias_note="A single rate cannot exclude folding.";
  r.captures=d.rings.map((x,i)=>{
   const p=segment(s,i).filter(q=>q[0]!==null);
   return {file:labels[i]+".csv",start_s:p[0]?.[0],end_s:p.at(-1)?.[0],...ringRow(s,i)}
  })
 }else r.captures=d.steps.map((_,i)=>({id:i+1,file:labels[i]+".csv",source:r.source,...stepRow(s,i)}));
 return JSON.parse(JSON.stringify(r,(_,v)=>v===undefined?null:v))
}
function readReport(text){
 let body=text.trim();
 if(body.startsWith("<")){
  const match=body.match(/<script type="application\/json" id="bench-data">([^<]+)<\/script>/);
  need(match,"Use a bench HTML report or the original report.json with its dual CSV.");
  body=match[1]
 }
 const r=JSON.parse(body);
 if(r?.schema!==1)return r;
 if(r.replay){
  need(r.replay.schema==="waveform-replay/3"&&r.analysis===r.replay.mode&&["kit","step","ring"].includes(r.analysis),"Invalid report input.");
  return r.replay
 }
 need(r.status==="ok"&&r.channels?.A&&r.channels?.B&&r.deskew&&r.recheck,"Expected a successful original joint report.");
 const o={trigger:r.trigger_s,quiet:r.quiet_s,duration:r.ring_duration_s,limit:r.deskew.max_lag_s,windows:r.deskew.windows?.length,gap:0};
 const mismatch="Import the matching original dual CSV before reopening this Python report.";
 need(state.original.length===2&&state.original[0].length===r.samples&&o.windows===12,mismatch);
 const s=session(state.original,"kit",o);
 const check=(a,b,eps)=>need(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=eps,mismatch);
 check(s.data.delay,r.deskew.delay_s,1e-8);check(s.data.ppm,r.deskew.drift_ppm,.2);
 check(s.data.rms,r.residual_rms_s,1e-8);check(s.data.grids[0].h,r.median_step_s,1e-13);
 for(let i=0;i<2;i++){
  const x=r.channels[labels[i]];
  need(x.step?.status==="ok"&&x.ring?.status==="ok",mismatch);
  check(x.step.final_V,s.data.steps[i].final,1e-6);check(x.step.rise_s,s.data.steps[i].rise,1e-8);
  check(x.ring.frequency_hz,s.data.rings[i].freq,.01);check(x.ring.Q,s.data.rings[i].Q,.001)
 }
 return {schema:"waveform-replay/3",mode:"kit",pair:s.original,opts:o,params:null,window:null,sameSource:false,residual:false,view:s.view,cursors:s.cursors}
}
function modelSamples(s){
 const d=s.data;
 if(s.mode==="step")return csv("id,time_s,voltage_V,rc_V,error_V,gap_before",d.pair.flatMap((p,i)=>{
  const c=d.grids[i];let k=0;
  return p.flatMap(([t,v],j)=>{
   if(v==null)return [];
   const ref=d.steps[i].theory?.[j][1];
   return [[i+1,t,v,ref,ref==null?null:v-ref,Number(c.gaps.has(k++))]]
  })
 }));
 const kit=s.mode==="kit";
 return csv((kit?"channel":"capture_id")+",time_s,input_V,fit_V,residual_V",d.rings.flatMap((r,i)=>segment(s,i).map(([t,v],j)=>[kit?labels[i]:i+1,t,v,r.fitted[j]?.[1],r.residual[j]?.[1]])))
}
function detailsCSV(r){
 let list=r.captures;
 if(r.analysis==="kit")list=["A","B"].map(channel=>{
  const {step:x,ring:y}=r.channels[channel];
  return {channel,delay_s:r.deskew.delay_s,drift_ppm:r.deskew.drift_ppm,residual_rms_s:r.residual_rms_s,baseline_V:x.baseline_V,final_V:x.final_V,rise_s:x.rise_s,overshoot_pct:x.overshoot_pct,settling_s:x.settling_s,frequency_hz:y.frequency_hz,alpha_per_s:y.alpha_per_s,log_decrement:y.log_decrement,Q:y.Q,rmse_V:y.rmse_V}
 });
 const keys=Object.keys(list[0]).filter(k=>k!=="ci95");
 return csv(keys.join(","),list.map(x=>keys.map(k=>Array.isArray(x[k])?x[k].join("|"):x[k])))
}
// Charts are generated from numeric arrays only. Report input is never executed.
function panel(p,fit,gap){
 const points=p.filter(q=>q[0]!==null);
 if(points.length<2)return '<svg viewBox="0 0 420 80"><text x="12" y="35" fill="#d5e8ef">Insufficient samples</text></svg>';
 const t0=points[0][0],span=points.at(-1)[0]-t0;
 function lane(lists,top,height,title){
  const ys=lists.flat().map(q=>q[1]).filter(Number.isFinite);
  if(!ys.length)return "";
  const lo=Math.min(...ys),hi=Math.max(...ys);
  let svg='<text x="8" y="'+(top+1)+'">'+title+' · '+fmt(lo,4)+' to '+fmt(hi,4)+' V</text>';
  for(let j=0;j<3;j++)svg+='<path d="M10 '+(top+10+height*j/2)+'h400" stroke="#32505b"/>';
  lists.forEach((list,i)=>{
   let cmd="",prev=null;
   for(const [t,v] of list){
    if(v==null){prev=null;continue}
    cmd+=(prev==null||gap&&t-prev>gap?"M":"L")+(10+400*(t-t0)/span).toFixed(2)+" "+(top+10+height*(hi===lo?.5:(hi-v)/(hi-lo))).toFixed(2);
    prev=t
   }
   svg+='<path d="'+cmd+'" stroke="'+(i?"#ffb369":"#5ceacb")+'" '+(i?'stroke-dasharray="5 3"':'')+' stroke-width="1.5" fill="none"/>'
  });return svg
 }
 const err=fit?.length?p.map(([t,v],i)=>[t,v==null?null:v-fit[i][1]]):null;
 return '<svg viewBox="0 0 420 248" fill="#d5e8ef" font-size="14" role="img" aria-label="Samples and model comparison">'+lane([p,...(err?[fit]:[])],18,96,err?"Input / model":"Input")+(err?lane([err],150,54,"Input − model"):'<text x="10" y="176">No model available</text>')+'<text x="10" y="237">'+time(t0)+'</text><text x="410" y="237" text-anchor="end">'+time(t0+span)+'</text></svg>'
}
function comparisons(s){
 if(!["step","kit","ring"].includes(s.mode))return "";
 const d=s.data;
 return '<div class="comparisons">'+d.pair.map((p,i)=>{
  const r=d.rings?.[i],x=d.steps?.[i];
  if(!r&&!x?.theory&&s.mode!=="step")return "";
  const label=r?r.status==="ok"?"Decay fit":r.status.replaceAll("_"," "):x?.theory?"RC reference":"Measured step";
  return "<div><strong>"+labels[i]+" · "+label+"</strong>"+panel(r?segment(s,i):p,r?.fitted||x?.theory,s.opts.gap)+"</div>"
 }).join("")+"</div>"
}
function htmlReport(r){
 const body=$("results").innerHTML;
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Waveform bench · Analysis</title><style>html{background:#fff;color-scheme:light}body{max-width:1120px;margin:auto;padding:16px;color:#15333b;font:15px/1.5 system-ui}.warn{color:#953219}table{border-collapse:collapse;width:100%;table-layout:fixed;font-variant-numeric:tabular-nums}td,th{padding:6px;border-bottom:1px solid #c2d4d8;text-align:right;overflow-wrap:anywhere}th:first-child{width:28%;text-align:left}.comparisons{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:12px;margin:18px 0}.comparisons svg{background:#0a2028;border-radius:8px;display:block;width:100%}figure{margin:10px auto;max-width:680px}figure svg{width:100%}@media(prefers-color-scheme:dark){html{background:#0f191f;color-scheme:dark}body{color:#e8f4f6}.warn{color:#ffb687}td,th{border-color:#43626b}}@media(max-width:580px){body{font-size:12px;padding:9px}td,th{padding:4px}}</style><main><b>WAVEFORM BENCH / OFFLINE REPORT</b><p>Relative time · local observations, origin unverified. Reopen under Import to recalculate. Solid green shows observations. Dashed amber shows the model. Blank values are withheld.</p>'+body+'</main><script type="application/json" id="bench-data">'+JSON.stringify(r).replaceAll("<","\\u003c")+'</script></html>'
}
document.addEventListener("DOMContentLoaded",()=>{
 const report=()=>reportOf(state,replayData());
 on("comparisonSVG",()=>{
  const charts=[...document.querySelectorAll(".comparisons>div")].filter(d=>d.querySelector("svg"));
  const content=charts.map((d,i)=>'<g transform="translate(0 '+i*290+')"><text x="12" y="23" fill="#e2eff1" font-size="15">'+d.querySelector("strong").textContent+'</text><svg y="30" width="420" height="248" viewBox="0 0 420 248" fill="#d5e8ef" font-size="14">'+d.querySelector("svg").innerHTML+'</svg></g>').join("");
  download("comparison.svg",'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 '+290*charts.length+'"><rect width="100%" height="100%" fill="#0a2028"/>'+content+'</svg>',"image/svg+xml")
 });
 on("reportJSON",()=>download("report.json",JSON.stringify(report()),"application/json"));
 on("reportHTML",()=>download("report.html",htmlReport(report()),"text/html"));
 on("modelCsv",()=>download(state.mode==="kit"?"ring_fit.csv":state.mode==="ring"?"residuals.csv":"samples.csv",modelSamples(state)));
 on("detailCsv",()=>download("metrics.csv",detailsCSV(report())))
});
