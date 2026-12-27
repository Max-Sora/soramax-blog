"use strict";
const $=id=>document.getElementById(id);
const put=(id,str)=>$(id).textContent=str;
const fmt=(x,n=3)=>x==null?"—":String(Number(x.toFixed(n)));
const sec=t=>fmt(t/1e6,6);
const options=["fps","warmup","gap","window","modulus"];
let state,pick="a",cursor=0,timer=null,drag=null;
const svg=$("plot");
const table=(cols,rows)=>`<table><thead><tr>${cols.map(k=>`<th>${k}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
function stop(){clearInterval(timer);timer=null;put("loop","循环 A")}
function message(e){put("notice",e?.message||"");put("success","")}
function commit(next){
 stop();state=next;message();render();
}
function update(p){
 try{
 const {d,o}=state,newOpts={...o,...p};
 const r=calculate(d,newOpts);commit({d,o:newOpts,r,zoom:state.zoom});
 }catch(e){message(e)}
}
function openInput(text){
 try{if(workImport(text))return;const next=session(text);switchWork("single");commit(next);$("csv").value=next.d.csv;$("source").open=false}
 catch(e){message(e)}
}
const ticket=()=>state.d.duration_us;
let layout=null;
const visible=()=>state.zoom?state.o.a:[0,ticket()];
const x=t=>layout.left+(t-layout.lo)*layout.scale;
const when=e=>{
 const b=svg.getBoundingClientRect();
 if(!layout||b.width<=0||svg.clientWidth!==layout.w||svg.clientHeight!==layout.h)return null;
 const {w,lo,hi,left,scale}=layout;
 return Math.max(lo,Math.min(hi,Math.round(lo+((e.clientX-b.left)*w/b.width-left)/scale)));
};
function chart(){
 const {d,o,r}=state,w=svg.clientWidth,h=svg.clientHeight;
 const [lo,hi]=visible(),left=59;
 put("extent",(state.zoom?"A 窗":"全程")+" · "+sec(lo)+"–"+sec(hi)+" s");
 put("zoom",state.zoom?"恢复全程":"放大 A 窗");
 $("zoom").setAttribute("aria-pressed",String(state.zoom));
 if(w<120||h<180||hi<=lo){
  layout=null;drag=null;svg.replaceChildren();svg.removeAttribute("viewBox");return;
 }
 if(layout&&(layout.w!==w||layout.h!==h))drag=null;
 layout={w,h,lo,hi,left,scale:(w-left-13)/(hi-lo)};
 const clip=t=>x(Math.max(lo,Math.min(hi,t)));
 const shown=t=>t>=lo&&t<=hi;
 const top=h-151,max=Math.max(40,Math.min(200,Math.max(...d.frames.map(f=>f.ms),0)),r.budget_ms);
 svg.setAttribute("viewBox",`0 0 ${w} ${h}`);
 let s="";
 for(const [k,color] of [["a","var(--warn)"],["b","var(--accent)"]]){
  const [l,b]=o[k];if(l>=hi||b<=lo)continue;s+=`<rect x="${clip(l)}" y="3" height="${h-26}" width="${Math.max(0,clip(b)-clip(l))}" fill="${color}" fill-opacity=".10" stroke="${color}" stroke-width="${pick===k?2:1}"/>`;
 }
 const ticks=w<620?4:8;
 for(let i=0;i<=ticks;i++){
  const t=lo+i*(hi-lo)/ticks;
  s+=`<path d="M${x(t)} 0V${h-20}" stroke="var(--sub)" opacity=".18"/><text x="${x(t)}" y="${h-5}" text-anchor="${i===ticks?"end":"middle"}">${fmt(t/1e6,hi-lo<100000?4:hi-lo<1000000?3:2)}s</text>`;
 }
 const fy=ms=>top-(top-17)*Math.min(max,ms)/max;
 s+=`<text x="5" y="20">${fmt(max,0)} ms</text><text x="5" y="${top-4}">帧时间</text>`;
 s+=`<path d="${d.frames.filter(f=>shown(f.us)).map(f=>`M${fmt(x(f.us),2)} ${top}V${fmt(fy(f.ms),2)}`).join("")}" stroke="var(--graph)" stroke-width="1.25"/><path d="M59 ${fy(r.budget_ms)}H${w-13}" stroke="var(--warn)" stroke-dasharray="5 4"/>`;
 if(!d.frames.length)s+='<text x="68" y="45">无帧记录，仅核对存储事件</text>';
 for(const [key,label,base,cap,color] of [["disk_busy_pct","磁盘 %",top+44,100,"var(--accent)"],["core_mhz","MHz",top+88,2000,"var(--graph)"]]){
  const tr=d.streams[key];let line="",prev=null;
  if(tr)for(const p of tr.points){if(p.aligned_us==null||p.value==null||!shown(p.aligned_us))continue;
    line+=(prev==null||p.aligned_us-prev>tr.period_us*1.5?"M":"L")+fmt(x(p.aligned_us),2)+" "+fmt(base-36*Math.min(1,p.value/cap),2);
    prev=p.aligned_us;
  }
  s+=`<path d="M59 ${base}H${w-13}" stroke="var(--sub)" opacity=".3"/><text x="5" y="${base-12}">${label}</text>`+(line?`<path d="${line}" fill="none" stroke="${color}" stroke-width="1.7"/>`:`<text x="68" y="${base-12}">无读数</text>`);
 }
 for(const span of r.spans)if(span.to>lo&&span.from<hi)s+=`<rect x="${clip(span.from)}" y="${top+95}" width="${Math.max(0,clip(span.to)-clip(span.from))}" height="10" fill="${span.gap?"var(--warn)":span.delta===null||span.gap===null?"var(--sub)":"var(--accent)"}" opacity=".5"/>`;
 s+=`<text x="5" y="${top+112}">SSD</text>`;
 for(const e of d.events)if(shown(e.us)&&(!e.device||e.device===o.device))s+=`<circle cx="${x(e.us)}" cy="${top+118}" r="${e.kind==="sample"?2.5:4}" fill="${!e.device?"var(--sub)":e.kind==="sample"?"var(--accent)":"var(--warn)"}"/>`;
 svg.innerHTML=s+`<path id="needle" stroke="var(--ink)" stroke-width="1.6" d="${shown(cursor)?`M${x(cursor)} 0V${h-20}`:""}"/>`;
}
function move(us){
 cursor=Math.max(0,Math.min(ticket(),Math.round(us)));
 $("cursor").value=cursor;
 if(layout)$("needle")?.setAttribute("d",cursor>=layout.lo&&cursor<=layout.hi?`M${x(cursor)} 0V${layout.h-20}`:"");
 const view=inspect(state.d,cursor),f=view.frame;
 const line=[`${sec(cursor)} s`,f&&cursor>f.us-f.ms*1000?`#${f.id} · ${fmt(f.ms)} ms`:"无覆盖帧"];
 for(const k of ["disk_busy_pct","read_latency_ms","core_mhz","util_pct"]){
  if(state.d.streams[k])line.push(fields[k]+" "+fmt(view.readings[k]?.value));
 }
 put("reading",line.join("　"));
}
function render(){
 const {d,o,r}=state,a=r.a,b=r.b,g=r.total;
 cursor=a.worst?.us??o.a[0];
 $("cursor").max=ticket();
 renderQuality(d,o,r);renderClock(d,r);renderTrace(d,o,r);
 put("origin",`${d.source==="synthetic"?"合成样例":"自有匿名输入"} · ${r.epoch} 起 · ${sec(ticket())} s · ${o.device} · 已去重 ${d.duplicates} 行`);
 $("device").innerHTML=(d.devices.length?d.devices:["HOST"]).map(v=>`<option>${v}</option>`).join("");
 $("device").value=o.device;
 for(const k of options)$(k).value=o[k]??"";
 for(const k of ["a","b"])for(let i=0;i<2;i++)$(k+i).value=sec(o[k][i]);
 for(const k of ["A","B"])$("pick"+k).setAttribute("aria-pressed",String(k.toLowerCase()===pick));
 put("decision",`全程 P99 · ${r.frameDecision}`);
 $("decision").parentElement.classList.toggle("bad",r.frameDecision!=="满足预算");
 put("headline",`目标 ${o.fps} FPS　预算 ${fmt(r.budget_ms)} ms　P99 ${fmt(g.p99)} ms　${g.over} / ${g.n} 帧超预算　预热 ${o.warmup} ${o.warmUnit==="frames"?"帧":"秒"}`);
 const ranking=d.frames.filter(f=>f.us>r.warmup.cut_us).sort((a,b)=>b.ms-a.ms).slice(0,16);
 $("peak").innerHTML="<option value=''>定位慢帧</option>"+ranking.map(f=>`<option value="${f.id}">#${f.id} · ${fmt(f.ms)} ms</option>`).join("");
 $("peak").value=ranking.includes(a.worst)?String(a.worst.id):"";
 chart();move(cursor);
 put("legend",`横轴为相对秒数，虚线为目标预算，频率图上限 2000 MHz。橙带为上游或当前阈值标出的缺口，灰带表示增量或阈值未知，橙点为设备事件，灰点为 HOST。选择 A / B 后拖动时间轴刷选。`);
 put("delta",r.p99_delta_ms==null?"双窗不可比，检查重叠或缺测":`P99 差值 A − B　${fmt(r.p99_delta_ms)} ms`);
 const items=[["n","有效帧"],["p95","P95 ms"],["p99","P99 ms"],["over","超预算帧"],["over_ms","超预算帧总时长 ms"],["longest_ms","最长连续超预算 ms"],["stalls","卡顿帧"],["stall_ms","卡顿总时长 ms"]];
 $("metrics").innerHTML=table(["正式段","全程",`A · ${sec(o.a[0])}–${sec(o.a[1])} s`,`B · ${sec(o.b[0])}–${sec(o.b[1])} s`],items.map(([k,l])=>[l,...[g,a,b].map(v=>v.n||k==="n"?fmt(v[k]):"—")]));

 $("finding").innerHTML=(a.worst?`A 窗最慢帧 #${a.worst.id} · ${fmt(a.worst.ms)} ms · ${sec(a.worst.us)} s`:"A 窗没有可评估的帧")+
 (r.candidates.length?r.candidates.map((v,i)=>`<div><strong>${v}</strong>　${r.retest[i]}</div>`).join(""):"<p>没有满足联合筛查条件的线索，请补齐同一时基的帧和传感器读数。</p>")+
 (r.reading?.state?`<p>GPU 区间 · ${r.reading.state.label}，${r.reading.state.reason}</p>`:"");
 put("warning",r.warnings.join(" · "));
 put("linkage",r.ssd_window?("目标帧所在 SSD 计数区间 "+sec(r.ssd_window.from)+"–"+sec(r.ssd_window.to)+" s，增量 "+(r.ssd_window.delta===null?"未知":fmt(r.ssd_window.delta))+"，"+r.ssd_window.reason+"。只能确定端点变化，不能将变化定位到这一帧。"):"目标帧缺少同设备的两侧采样，无法核对计数变化。");
 $("readings").innerHTML=table(["指标","读数","距目标 ms"],Object.entries(fields).map(([k,name])=>{
  const v=r.reading?.readings[k];return [name,fmt(v?.value),v?fmt(v.lag/1000):"—"];
 }));
 const events=d.events.filter(e=>!e.device||e.device===o.device);
 const shown=[...events].sort((x,y)=>Math.abs(x.us-cursor)-Math.abs(y.us-cursor)).slice(0,100);
 $("events").innerHTML=`<p>目标帧 ±${o.window} ms 内 ${r.near.length} 条非采样事件，以下按距目标时间排序，最多 100 条。</p>`+shown.map(e=>`<button data-us="${e.us}">${sec(e.us)} s　${e.device||"HOST"} · ${nativeKinds[e.kind]} ${e.quality?messages[e.quality]:(e.kind==="sample"||snapshots.includes(e.kind))?e.value:""}<small>${a.worst?"相差 "+fmt((e.us-a.worst.us)/1000)+" ms　":""}L${e.lines.join(" / L")}</small></button>`).join("");
 put("coverage",`模数 ${o.modulus??"未知"} · ${r.spans.length} 个采样区间 · ${r.spans.filter(e=>e.gap).length} 个缺口 · 未知不记作零`);
 $("spans").innerHTML=r.spans.length?table(["起止 s","秒","增量","复位数","证据","行号"],r.spans.map(z=>[`${sec(z.from)}–${sec(z.to)}`,fmt(z.seconds),(z.delta===null?"未知":fmt(z.delta))+(z.wrap?" ↻":""),z.resets.length,z.reason,z.lines.map(l=>l.join("/")).join("→")])):"<p>所选设备不足两次计数采样，无法判断增量。</p>";
 const pending=[o.modulus===null?"计数模数":null,o.gap===null?"缺口阈值":null].filter(Boolean);
 put("certainty",r.spans.length&&pending.length?"待核实 · "+pending.join("、")+"。请按原记录填写后重新计算。"+(o.modulus===null?"回绕增量未知。":"")+(o.gap===null?"时间关联未知。":""):"");
 $("sensitivity").innerHTML=o.gap===null?"请先填写原缺口阈值。上游标记的缺口始终保留。":[...new Set([Math.max(1,Math.floor(o.gap/2)),o.gap,Math.min(o.gap*2,3600)])].map(n=>{
 const count=r.spans.filter(z=>z.seconds>n||d.evidence.get(o.device+"|"+(d.epoch+z.to))?.some(h=>h.basis==="gap")).length;
 return `<button data-gap="${n}" aria-pressed="${o.gap===n}">${n} s · ${count} 缺口</button>`}).join("")+
 `<p>点击阈值重算。更长的容忍时间不会恢复实际缺失的样本。设备事件窗口 ±${o.window} ms 内，${r.near.filter(e=>e.device).length} 条属于 ${o.device}。</p>`;
}
$("options").onsubmit=e=>{e.preventDefault();update({...Object.fromEntries(options.map(k=>[k,$(k).value===""?null:Number($(k).value)])),warmUnit:$("warmUnit").value,device:$("device").value})};
$("bounds").onsubmit=e=>{
 e.preventDefault();
 const pair=k=>[0,1].map(i=>/^\d+(\.\d{1,6})?$/.test($(k+i).value)?Math.round(Number($(k+i).value)*1e6):NaN);
 update({a:pair("a"),b:pair("b")});
};
$("peak").onchange=e=>{if(e.target.value)update({a:around(state.d,state.d.frames[+e.target.value-1].us)})};
$("events").onclick=e=>{const b=e.target.closest("[data-us]");if(b){stop();move(+b.dataset.us);svg.scrollIntoView({block:"center"})}};
$("sensitivity").onclick=e=>{const b=e.target.closest("[data-gap]");if(b)update({gap:+b.dataset.gap})};
$("cursor").oninput=e=>{stop();move(+e.target.value)};
$("focus").onclick=()=>{stop();move(state.r.a.worst?.us??state.o.a[0])};
$("loop").onclick=()=>{
 if(timer){stop();return}
 const [l,h]=state.o.a;move(l);let t=performance.now();put("loop","暂停");
 timer=setInterval(()=>move(l+((performance.now()-t)*1000)%(h-l)),60);
};
for(const k of ["A","B"])$("pick"+k).onclick=()=>{stop();pick=k.toLowerCase();render()};
// Keep brush touches on the chart instead of starting a browser fling.
svg.addEventListener("touchstart",e=>{if(e.touches.length===1&&e.cancelable)e.preventDefault()},{passive:false});
svg.onpointerdown=e=>{stop();drag=when(e);if(drag!=null)svg.setPointerCapture(e.pointerId)};
svg.onpointermove=e=>{if(drag!=null){const t=when(e);if(t==null){drag=null;return}move(t);$(pick+0).value=sec(Math.min(drag,t));$(pick+1).value=sec(Math.max(drag,t))}};
svg.onpointercancel=()=>{drag=null;render()};
svg.onpointerup=e=>{
 if(drag==null)return;
 const l=drag,t=when(e);drag=null;if(t==null)return;
 const span=state.o[pick];update({[pick]:Math.abs(x(l)-x(t))<4?around(state.d,t,span[1]-span[0]):[Math.min(l,t),Math.max(l,t)]});
};
$("reset").onclick=()=>{pick="a";openInput(demo.csv)};
$("import").onclick=()=>$("file").click();
$("file").onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{ensure(f.size<=8388608,"文件超过 8 MiB");openInput(new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer()))}
 catch(err){message(err)}finally{e.target.value=""}
};
$("apply").onclick=()=>{if($("csv").value===state.d.csv){update({});$("source").open=false}else openInput($("csv").value)};
$("cancel").onclick=()=>{$("csv").value=state.d.csv;message()};
$("print").onclick=()=>{stop();window.print()};
$("save").onclick=()=>{
 try{
 if(mode==="joint")return saveJoint();if(mode==="review")return dual.save();
 if(mode==="phase")return downloadWork("phase-review.json",labRun);
 if(mode==="pair")return downloadWork("paired-review.json",{...paired,scope:$("scope").value});
 const a=document.createElement("a");a.download="inspection.json";
 a.href=URL.createObjectURL(new Blob([serialize(state)],{type:"application/json"}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}catch(e){message(e)}
};
$("fold").onclick=()=>{
 const panel=$("viewport");panel.hidden=!panel.hidden;
 $("fold").setAttribute("aria-expanded",String(!panel.hidden));
 put("fold",panel.hidden?"展开图表":"折叠图表");chart();
};
$("zoom").onclick=()=>{stop();drag=null;state.zoom=!state.zoom;chart();move(state.zoom?state.o.a[0]:cursor)};
window.addEventListener("resize",()=>{if(state)chart()});
new ResizeObserver(()=>{if(state)chart()}).observe(svg);
function renderQuality(d,o,r){
 const c=r.disk_checks;
 put("transferStatus",c.count+" 块盘 · 末轮总容量 "+(c.total==null?"未知":c.total+" GB")+" · "+(c.review?"存在健康度低于 80% 的盘，建议复测":c.missing||!c.count?"健康度证据不足":"已知健康度均不低于 80%"));
 const rounds=snapshotRounds(d),rows=[];
 const start=Math.max(0,rounds.length-12);
 for(let i=rounds.length-1;i>=start;i--){
  snapshotDisks(d,rounds[i]).forEach((v,j)=>{
   const health=v.health_percent;
   rows.push(["R"+(i+1),d.devices[j],v.capacity_gb??"未知",health??"未知",v.power_on_hours??"未知",
    health==null?"未知":health<80?"建议复测":"≥80%"]);
  });
 }
 $("diskReadings").innerHTML=rows.length?
  "<h3>逐轮读数 · 最近 "+(rounds.length-start)+" 轮</h3>"+table(["轮次","盘位","容量 GB","健康度 %","通电 h","健康度提示"],rows):"";
 put("sourceAudit",d.format+" · "+d.projection.records.length+" 条标准化观测");
 $("devices").innerHTML=r.quality.length?table(["盘位","采样","冲突","缺测","未知区间","状态"],r.quality.map(q=>[q.device,q.samples,q.conflicts,q.missing,q.unknown,q.blocked?"关联暂停":!q.intervals?"不足两点":q.unknown?"需复核":"可核对"])):"<p>没有独立设备记录。</p>";
 put("issueCount","隔离与不确定性 · "+d.issues.length+" 条");
 $("issues").open=!!d.issues.length;
 $("issueRows").innerHTML=d.issues.length?table(["分组","输入行 / 项","原因"],d.issues.map(i=>[i.dev,i.line,messages[i.code]])):"<p>未发现输入冲突。缺口另按采样间隔计算。</p>";
}
$("loadBatch").onclick=()=>openInput(transferDemo);
$("batchSave").onclick=()=>{
 try{
  const data=batchFile(state.d,state.o), link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));link.download="inspection-batch.json";
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1200);
  message();put("success","已生成单机匿名批次。仅交接最后一次应用的输入，不包含原文件与 UTC 日期。");
 }catch(e){message(e)}
};
$("clockTrack").innerHTML=clockKeys.map(k=>'<option value="'+k+'">'+fields[k]+'</option>').join("");
const lagText=v=>v==null?"未知":(v>0?"+":"")+fmt(v/1000);
function renderClock(d,r){
 const review=r.clock_review;
 $("clockTools").hidden=!review;
 for(const id of ["csv","apply","cancel"])$(id).hidden=!!review;
 if(!review)return;
 const k=$("clockTrack").value,tr=d.streams[k],c=tr.clock;
 const rows=d.capture.streams[k].anchors;
 $("anchors").value=rows.map(p=>p.join(", ")).join("\n");
 $("fitStatus").classList.toggle("bad",c.status!=="aligned");
 put("fitStatus",clockReasons[c.status]+" · "+rows.length+" 个锚点 · "+tr.unaligned+" 条未映射 · "+tr.gaps.length+" 段采样缺口。"+(c.status!=="aligned"?"已停用该路联合判断。":""));
 $("fitReport").innerHTML=table(["首偏移 ms","末偏移 ms","漂移 ppm","最大残差 ms"],[[lagText(c.first_offset_us),lagText(c.last_offset_us),fmt(c.drift_ppm),lagText(c.max_residual_us)]]);
 $("residuals").innerHTML=c.checks.length?table(["参考时间 s","校正减参考 ms"],c.checks.map(p=>[sec(p.reference_us),lagText(p.residual_us)])):"无可用中间锚点";
 const m=review.metrics[k],plot=$("overlay");
 plot.replaceChildren();
 if(!m){put("comparison","A 窗没有目标帧");put("fitHint","请调整 A 窗。");return}
 const pair=f=>[f(m.raw),f(m.aligned)];
 $("comparison").innerHTML=table(["目标帧 #"+review.frame,"原始 · 橙","校正 · 青"],[
  [fields[k]+" 峰值",...pair(v=>fmt(v.peak,6))],["峰值时差 ms",...pair(v=>lagText(v.peak_lag_us))],
  ["最近读数",...pair(v=>fmt(v.nearest,6))],["最近时差 ms",...pair(v=>lagText(v.nearest_lag_us))],
  ["有效格 / 40",...pair(v=>v.paired_bins)],["Pearson r",...pair(v=>fmt(v.r,4))]]);
 const pts=["raw","aligned"].map(mode=>values(tr,mode).filter(([t])=>t>=0&&t<=d.duration_us&&Math.abs(t-review.center_us)<=5e6));
 const max=Math.max(1,...pts.flat().map(p=>p[1]));
 let content='<path d="M300 5V121M12 121H588" stroke="var(--sub)" stroke-dasharray="4 4"/>';
 for(const [i,series] of pts.entries()){
  let prev=null,path="";
  for(const [t,y] of series){
   path+=(prev==null||t<=prev||t-prev>tr.period_us*1.5?"M":"L")+fmt(300+288*(t-review.center_us)/5e6,2)+" "+fmt(120-y*110/max,2)+" ";
   prev=t;
  }
  if(path)content+='<path d="'+path+'" stroke="'+(i?"var(--accent)":"var(--warn)")+'" fill="none" stroke-width="2.6" '+(i?'':'stroke-dasharray="6 4"')+'/>';
 }
 plot.innerHTML=content+'<g font-size="18" fill="var(--ink)"><text x="10" y="141">−5 s</text><text x="296" y="141">0</text><text x="540" y="141">+5 s</text></g>';
 put("fitHint","纵轴 0–"+fmt(max,6)+" · 正时差表示晚于目标帧。"+(review.left_clipped||review.right_clipped?"观察窗在采集边界截断。":"")+"前后 5 秒内 "+review.frame_count+" 帧，"+review.events.length+" 个参考事件。仅校正读数参与联合筛查。");
}
$("clockTrack").onchange=$("undoFit").onclick=()=>renderClock(state.d,state.r);
$("clockEdit").onclick=()=>{
 const e=$("clockEditor");e.hidden=!e.hidden;
 $("clockEdit").setAttribute("aria-expanded",String(!e.hidden));
 put("clockEdit",e.hidden?"编辑锚点":"收起编辑");
};
$("fit").onclick=()=>{
 try{
  const capture=JSON.parse(JSON.stringify(state.d.capture));
  capture.streams[$("clockTrack").value].anchors=$("anchors").value.split(/\r?\n/).filter(s=>s.trim()).map(s=>s.split(",").map(x=>x.trim()));
  const d=clockCapture(capture),o=state.o;
  commit({d,o,r:calculate(d,o),zoom:state.zoom});
 }catch(e){message(e)}
};

let mode="single",labRun=null,paired=null;
const workLabels={joint:"联合复算",review:"帧时间与多源事件回放",single:"帧时间与 SSD 联合验机",phase:"采样相位扫描",pair:"帧预算配对基准"};
function switchWork(next){
 if(next!=="review")dual.leave();
 stop();mode=next;
 for(const k of Object.keys(workLabels)){
  $(k+"Lab").hidden=k!==mode;$(k+"Tab").setAttribute("aria-pressed",String(k===mode));
 }
 document.querySelector("h1").textContent=workLabels[mode];$("origin").hidden=mode!=="single";
 $("save").disabled=mode==="pair"&&!paired||mode==="joint"&&!joint;
 message();
 if(next==="single"&&state)chart();
}
function downloadWork(name,x,type="application/json"){
 const body=typeof x==="string"?x:JSON.stringify(x);
 ensure(new TextEncoder().encode(body).length<=8388608,"文件超过 8 MiB");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([body],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function workImport(t){
 const raw=t.replace(/^\uFEFF/,"");
 if(raw.startsWith(HEADER.split(",")[0]+",revision,")){
  dual.csvSelect(raw);return true;
 }
 if(!raw.trimStart().startsWith("{"))return false;
 const x=Precision.parse(raw,8388608);
 if(x.schema==="window-replay/1"){dual.load(raw);return true}
 if(jointImport(x))return true; if(x.schema==="phase-review/1"){
  ensure(x.source==="synthetic","相位实验仅支持合成数据");renderScan(scan(x.options));return true;
 }
 if(x.schema==="paired-review/1"||(!x.schema&&x.runs)){
  const p=pairedReport(x.schema?x.input:x);
  const scope=x.schema?x.scope:"route";
  ensure(typeof scope==="string"&&Object.hasOwn(p.scopes,scope),"比较范围无效");
  paired=p;$("scope").value=scope;renderPair();switchWork("pair");return true;
 }
 return false;
}
function attempt(fn){try{message();fn()}catch(e){message(e)}}
function renderPair(){
 const v=paired.scopes[$("scope").value];
 $("pairData").hidden=false;
 put("verdict",($("scope").value==="warmup"?"预热段 · ":"")+v.status);
 put("pairCounts",v.batches.length+" 个有效批次 · "+v.pairs.length+" 对运行 · "+v.excluded.length+" 个排除键");
 $("pairStats").innerHTML=table(["指标","A","B","差值","95% 区间"],Object.entries(v.summary).map(([k,x])=>[statsNames[k],fmt(x.A,6),fmt(x.B,6),fmt(x.delta,6),x.ci95?.join(" 至 ")??"不足"]));
 $("batchRows").innerHTML=table(["批次","对数","Δ P95 ms","Δ P99 ms","Δ 卡顿 ms"],v.batches.map(b=>[b.batch,b.pairs,b.delta.p95_ms,b.delta.p99_ms,b.delta.stall_ms]));
 $("excludedPairs").innerHTML=v.excluded.length?table(["批次","重复","排除原因"],v.excluded.map(p=>[p.batch,p.repeat,p.reasons.join(" · ")])):"无";
}
$("scope").onchange=renderPair;
function renderScan(report){
 labRun=report;
 const o=report.options,n=o.period;
 for(const k in o)$(k==="gap"?"scanGap":k).value=o[k];
 const v=report.runs.find(x=>x.width===o.width);
 const rate=a=>a.length+"/"+n+" ("+fmt(a.length*100/n,1)+"%)";
 put("rates","正例检出 "+rate(v.detected)+" · 负例误配 "+rate(v.false_matches));
 put("blockedPhase",o.gap<n?"采样周期超过缺口阈值，全部区间阻断。":"每秒一个独立相位 · W = "+o.width+" s");
 const bar=(a,k)=>'<meter aria-label="'+k+'" min="0" max="'+n+'" value="'+a.length+'"></meter> '+rate(a);
 $("matrix").innerHTML=table(["半窗 s","检出","误配"],report.runs.map(r=>['<button data-w="'+r.width+'" aria-pressed="'+(r.width===o.width)+'">'+r.width+'</button>',bar(r.detected,"正例"),bar(r.false_matches,"负例")]));
 $("phaseIndex").innerHTML=report.truth.map((r,i)=>'<option value="'+i+'">相位 '+r.phase+' s · '+(i%2?"负":"正")+'例</option>').join("");
 showTruth();switchWork("phase");
}
function showTruth(){
 const r=labRun.truth[+$("phaseIndex").value];
 put("caseDesc","增长 "+r.change+" s · 复位 "+r.reset+" s · "+(r.blocked?"缺口阻断":r.paired?(r.control==="detected"?"命中":"误配"):"未匹配"));
}
$("phaseIndex").onchange=showTruth;
$("matrix").onclick=e=>{if(e.target.dataset.w)renderScan(scan({...labRun.options,width:+e.target.dataset.w}))};
$("phaseForm").onsubmit=e=>{e.preventDefault();attempt(()=>renderScan(scan({period:+$("period").value,gap:+$("scanGap").value,width:+$("width").value,positive:+$("positive").value,negative:+$("negative").value})))};
const truthInput=()=>phaseReplay(labRun,+$("phaseIndex").value);
$("caseFile").onclick=()=>downloadWork("events.json",truthInput());
$("inspectCase").onclick=()=>{openInput(JSON.stringify(truthInput()));update({traceWindow:labRun.options.width})};
$("phaseTab").onclick=()=>renderScan(labRun??scan({period:30,gap:60,width:15,positive:12,negative:45}));
$("singleTab").onclick=()=>switchWork("single");$("pairTab").onclick=()=>switchWork("pair");
const referenceText=refs=>refs.map(([a,b])=>"L"+a+(a===b?"":"–L"+b)).join(" · ");
const flags={gap:"缺口或阈值未知",unknown:"未知",multiple:"多次增长",outlier:"离群增长",ambiguous:"候选歧义",clipped_window:"搜索窗被裁剪"};
function renderTrace(d,o,r){
 $("warmUnit").value=o.warmUnit??"seconds";
 const w=r.warmup;
 put("warmNote","按"+(w.unit==="frames"?"帧序":"呈现时间")+"剔除 "+w.excluded+" 帧，切点 "+sec(w.cut_us)+" s。按秒时切点上的帧归预热。单次卡顿按 ≥ 1/30 秒计。");
 $("warmStats").innerHTML=table(["口径","帧数","P95 ms","P99 ms","卡顿 ms"],[["含预热",w.original],["仅预热",w.pre],["正式段",r.total]].map(([k,v])=>[k,v.n,...[v.p95,v.p99,v.stall_ms].map(n=>v.n?fmt(n):"—")]));
 const review=r.trace,base=d.full??d.projection;
 const canCrop=!d.capture&&["events","windows","timeline","trace.v1"].includes(base.format);
 $("traceLab").hidden=!review.observations.length&&!canCrop;
 $("crop").hidden=!canCrop;
 if(canCrop){
  const times=base.records.map(r=>r.t);
  $("beginUTC").value=stamp(d.range?.[0]??Math.min(...times));
  $("endUTC").value=stamp(d.range?.[1]??Math.max(...times));
 }
 $("traceWindow").value=review.window_seconds;
 put("cropped","唯一时间候选 "+review.intervals.filter(z=>z.matched!==null).length+" 段 · 窗外来源 "+(referenceText(review.excluded)||"无")+"。本地复读保留裁剪前的投影。");
 const rows=review.intervals.map(z=>[sec(z.from)+"–"+sec(z.to),(z.before??"?")+" → "+(z.after??"?")+(z.wrap?" ↻":""),z.delta??"未知",z.candidates.map(sec).join(" / ")||"—",z.matched!==null?"唯一 "+sec(z.matched)+" s":z.flags.map(k=>flags[k]).join(" · ")||"未知",referenceText(z.refs)]);
 $("strictRows").innerHTML=rows.length?table(["区间 s","计数","增量","候选 s","配对","来源"],rows):"观察点不足";
 put("aliasChanges",review.changes.map(z=>sec(z.us)+" s · "+z.old+" → "+z.new+" · "+referenceText(z.refs)).join(" ｜ ")||"未观察到别名变化");
 $("originRows").innerHTML=table(["定位 s","类型","别名","输入行或项","来源"],review.observations.map(p=>['<button data-at="'+p.us+'">'+sec(p.us)+'</button>',p.kind==="sample"?"采样":"复位",p.aliases.join(" / ")||"—",p.lines.join(", "),referenceText(p.refs)]));
}
$("originRows").onclick=e=>{if(e.target.dataset.at){stop();move(+e.target.dataset.at);svg.scrollIntoView({block:"center"})}};
function filterTrace(clear){
 const {d,o}=state,base=d.full??d.projection;
 const next=clear?assemble(restoreProjection(base)):traceRange(base,[utc($("beginUTC").value),utc($("endUTC").value)]);
 const opt={...defaults(next),gap:o.gap,modulus:o.modulus,traceWindow:+$("traceWindow").value,window:o.window,fps:o.fps};
 if(next.devices.includes(o.device))opt.device=o.device;
 const r=calculate(next,opt);commit({d:next,o:opt,r});$("csv").value=next.csv;
}
$("limits").onsubmit=e=>{
 e.preventDefault();attempt(()=>{
  if($("crop").hidden)update({traceWindow:+$("traceWindow").value});else filterTrace(false);
 });
};
$("allTime").onclick=()=>attempt(()=>filterTrace(true));

// Normalize each source using the same readers as the single and joint views.
function makeDual(){
 const sampleCSV=[
 "Source,TimeCreated,ProviderName,Id,DeviceKey,Alias,Seq,UnsafeShutdowns,Wrap,Capture,Clock",
 "synthetic,2032-06-01T00:00:05Z,Lab.Sample,0,SIM-T,V:,1,4,,CAP-01,REF-UTC",
 "synthetic,2032-06-01T08:00:11.975+08:00,stornvme,129,SIM-T,V:,2,,,CAP-01,REF-UTC",
 "synthetic,2032-06-01T00:00:11.975Z,stornvme,129,SIM-T,V:,2,,,CAP-01,REF-UTC",
 "synthetic,2032-06-01T00:00:13Z,Lab.Sample,0,SIM-T,W:,3,5,,CAP-01,REF-UTC"
 ].join("\n")+"\n";
 const base={kind:"builtin",rev:reviewRevision};
 const storeKey="frame-inspector.dual.v1";
 const initialState=restoreCSV(reviewData,seedSelection);
 const plot=$("rplot");
 let ctx={data:reviewData,source:base,title:"原版合成",notes:"",initial:initialState};
 let s=initialState,pane="a",scope="*",zoomed=false,playing=0,brush=null,view,revisionTicket=0,cacheTimer;
 const cleanText=t=>t.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").trimEnd()+"\n";
 function eventRows(d,origin,source){
  const span=new Map();
  for(const e of d.events)if(e.kind==="sample"&&!e.quality){
   const b=span.get(e.device)??[e.t,e.t];b[1]=e.t;span.set(e.device,b);
  }
  return d.events.map(e=>{
   const b=span.get(e.device);
   return {device:e.device,source,us:e.t-origin,kind:e.kind,lines:e.refs,
    ...(e.kind==="controller_reset"?{bounded:!!b&&e.t>b[0]&&e.t<=b[1]}:{})};
  });
 }
 function projectionCSV(text){
  const csv=cleanText(text);
  ensure(new TextEncoder().encode(csv).length<=2097152,"CSV 超过 2 MiB");
  const rows=csvRecords(csv),head=rows[0]?.cells??[];
  if(head.join()===header){
   const p=fromTable(csv);
   ensure(!p.records.some(r=>r.kind==="frame_us"&&(r.flag||r.val===null)),"帧时长缺失或无效");
   return {kind:"frames",input:p};
  }
  const a=head.indexOf("Capture"),b=head.indexOf("Clock");
  const manual=a<0&&b<0&&$("rconfirm").checked;
  $("rconfirm").checked=false;
  ensure(manual||a>=0&&b>=0&&rows.slice(1).every(r=>r.cells[a]==="CAP-01"&&r.cells[b]==="REF-UTC"),"事件表每行需要 CAP-01 和 REF-UTC，其他时基请使用单次回放");
  const param=id=>{
   const v=$(id).value.trim();
   ensure(!v||/^\d+$/.test(v),"事件参数须为正整数或留空");return v?Number(v):null;
  };
  return {kind:"events",input:fromTable(csv),manual,gap:param("rgap"),modulus:param("rmod"),capture:"CAP-01",clock:"REF-UTC",rev:reviewRevision};
 }
 function singleSource(d){
  if(d.capture)return {kind:"clock",input:d.capture};
  ensure(d.format==="trace1"&&d.frames.length,"没有可带入的帧，请用带帧的单次记录");
  return {kind:"frames",input:d.projection};
 }
 function parseInput(text){
  const raw=cleanText(text);
  if(!raw.trimStart().startsWith("{"))return {source:projectionCSV(raw)};
  const x=Precision.parse(raw,8388608);
  if(x.schema==="window-replay/1"){
   ensure(typeof x.selection==="string"&&x.selection.length<1024&&typeof x.scope==="string"&&["a","b"].includes(x.pane)&&typeof x.zoom==="boolean","复读设置缺失");
   return {source:x.source,restore:x};
  }
  if(x.schema==="trace-report/1"||x.schema==="trace-run/1")return {source:{kind:"joint",input:x.schema==="trace-run/1"?x:x.input}};
  return {source:singleSource(session(raw).d)};
 }
 async function prepare(src){
  ensure(src&&typeof src.kind==="string","轨迹格式错误");
  const {kind,input}=src;
  let data,source,title,notes="",start;
  if(kind==="builtin"){
   ensure(src.rev===reviewRevision,"内置数据版次不一致");
   return {source:base,data:reviewData,title:"原版合成",notes,initial:initialState};
  }
  if(kind==="events"||kind==="frames"){
   const p=restoreProjection(input);
   ensure(p.format===(kind==="events"?"windows":"trace1"),"输入类型不一致");
   const d=assemble(p);
   ensure(!d.blocked.length&&!d.issues.some(v=>!["coverage","missing","aliasConflict"].includes(v.code)),"观测的时间、顺序、计数或格式冲突，先用单次回放核对");
   source={kind,input:d.projection};
   if(kind==="events"){
    ensure(src.rev===reviewRevision&&src.capture==="CAP-01"&&src.clock==="REF-UTC"&&p.records.every(v=>v.dev!=="SYS"),"事件表时基或版本不一致");
    const {gap,modulus,manual}=src;
    ensure(typeof manual==="boolean"&&(gap===null||Number.isInteger(gap)&&gap>=1&&gap<=3600)&&(modulus===null||Number.isInteger(modulus)&&modulus>=2&&modulus<=4294967296),"模数范围 2–4294967296，缺口 1–3600 秒");
    Object.assign(source,{manual,gap,modulus,rev:reviewRevision,capture:"CAP-01",clock:"REF-UTC"});
    const events=eventRows(d,utc(reviewData.epoch),"CSV");
    const active=events.filter(e=>e.us>=0&&e.us<=reviewData.duration_us);
    ensure(active.length,"所有事件均在参考观察窗之外");
    const count=active.length;
    const t0=utc(reviewData.epoch),offset=d.epoch-t0;
    for(const device of d.devices){
     const o={device,gap,modulus,traceWindow:0};
     const trace=traceReview(d,o,pairIntervals(d,o));
     for(const z of trace.changes)if(z.us+offset>=0&&z.us+offset<=reviewData.duration_us)
      active.push({us:z.us+offset,device,kind:"alias_change",source:"CSV",lines:z.refs,old:z.old,new:z.new});
     for(const z of trace.intervals)if(z.to+offset>=0&&z.to+offset<=reviewData.duration_us)
      active.push({us:z.to+offset,device,kind:"counter_interval",source:"CSV",lines:z.refs,delta:z.delta,association:z.association});
    }
    data={...reviewData,events:reviewData.events.filter(e=>e.source!=="CSV").concat(active).sort((a,b)=>a.us-b.us)};
    title="合成参考帧 + 自定义 CSV";
    notes=(manual?"手动确认时基":"文件声明时基")+" · 模数 "+(modulus??"未知")+" · 缺口 "+(gap??"未知")+" s · 已替换 CSV 层，窗内 "+count+" 条，窗外 "+(events.length-count)+" 条，合并重复 "+d.duplicates+" 条。原始物理行随记录保留。";
    start=initialState;
   }else{
    ensure(d.frames.length&&d.frames[0].us>=d.frames[0].ms*1000-.5&&!d.interruptions.length,"需要连续帧，缺帧或异常时基请先在单次回放核对");
    const streams={};
    for(const [k,t] of Object.entries(d.streams))streams[k]={...t,points:t.points.map(p=>({...p,raw_us:p.aligned_us}))};
    data={...d,epoch:stamp(d.epoch),streams,events:eventRows(d,d.epoch,"CSV")};
    title="独立帧轨迹";notes="按输入参考时钟显示，无原始偏移或 GPU 分类。";
   }
  }else if(kind==="clock"||kind==="joint"){
   const bound=kind==="joint"?jointRun(input).input:null;
   const d=clockCapture(bound?bound.capture:input);
   const g=bound?gpuAnalysis(d,bound.gpu):null;
   source={kind,input:bound??d.capture};
   data={...d,epoch:stamp(d.epoch),streams:{...d.streams,...g?.streams},intervals:g?.intervals??[],events:eventRows(d,d.epoch,"FRAME")};
   title=bound?"联合轨迹":"四路校时轨迹";
   start=bound?.selection;
   notes="根据输入锚点重新拟合。"+(g?"GPU 区段已重算。":"无 GPU 分类。")+"事件隔离或窗外 "+d.issues.length+" 条。";
  }else throw Error("不支持的轨迹类型");
  ensure(data.frames.length&&data.duration_us>=50000,"轨迹必须包含帧且至少 50 ms");
  if(!start){
   const center=data.frames.reduce((a,b)=>a.ms>=b.ms?a:b).us;
   const width=Math.min(2000000,Math.max(50000,Math.floor(data.duration_us/4)));
   const a=around(data,center,width);
   start={a,b:around(data,center<data.duration_us/2?data.duration_us:0,width),cursor:center,mode:"aligned"};
  }
  ensure(globalThis.crypto?.subtle,"此浏览器环境无法生成数据版本，请用本地文件或安全页面打开");
  const bytes=new TextEncoder().encode(JSON.stringify(source));
  ensure(bytes.length<=8387000,"标准化轨迹过大，请缩短至 8 MiB 内");
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  data.revision=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  return {data,source,title,notes,initial:validate(data,start)};
 }
 const listScopes=data=>["*",...new Set(data.events.map(e=>e.source+"/"+(e.device??"HOST")))];
 const doc=()=>({schema:"window-replay/1",source:ctx.source,selection:saveCSV(ctx.data,s),pane,scope,zoom:zoomed});
 function error(e){
  pause();const msg=String(e?.message||"读取失败");
  put("rerror",msg);put("rboundError",msg);message(e);
 }
 function clear(){put("rerror","");put("rboundError","");message()}
 function safe(fn){try{fn()}catch(e){error(e)}}
 function persist(){
  clearTimeout(cacheTimer);
  if(!$("rremember").checked)return;
  try{
   sessionStorage.setItem(storeKey,JSON.stringify(doc()));
   put("rstorage","已暂存本页已应用的轨迹和选区。关闭标签页后失效。");
  }catch{
   forget();put("rstorage","无法暂存，请导出完整复读文件。");
  }
 }
 function forget(){
  clearTimeout(cacheTimer);$("rremember").checked=false;
  try{sessionStorage.removeItem(storeKey);put("rstorage","已清除本页暂存。")}catch{put("rstorage","浏览器不允许访问本页暂存。")}
 }
 function pause(){cancelAnimationFrame(playing);playing=0;put("rplay","循环播放 A")}
 function change(next,p=pane,filter=scope,zoom=zoomed,context=ctx){
  const report=compare(context.data,next);
  ensure(listScopes(context.data).includes(filter),"事件来源已失效");
  pause();brush=null;revisionTicket++;ctx=context;s=next;pane=p;scope=filter;zoomed=zoom;
  switchWork("review");clear();render(report);persist();
 }
 function csvSelect(raw){
  if(raw.split(/\r?\n/)[1]?.split(",")[1]===reviewRevision&&ctx.source.kind!=="builtin"&&mode!=="review"){
   const orig={source:base,data:reviewData,title:"原版合成",notes:"",initial:initialState};
   change(restoreCSV(reviewData,raw),"a","*",false,orig);
  }else change(restoreCSV(ctx.data,raw));
 }
 async function loadSource(loader,remember=false){
  pause();const ticket=++revisionTicket;
  try{
   const obj=await loader();
   if(ticket!==revisionTicket)return;
   if(typeof obj==="string"&&obj.replace(/^\uFEFF/,"").startsWith("schema,revision,")){csvSelect(obj);return}
   const {source,restore:r}=typeof obj==="string"?parseInput(obj):obj;
   const context=await prepare(source);
   if(ticket!==revisionTicket)return;
   const selection=r?restoreCSV(context.data,r.selection):context.initial;
   if(remember)$("rremember").checked=true;
   change(selection,r?.pane??"a",r?.scope??"*",r?.zoom??false,context);
   $("rtext").value="";$("rimport").open=false;
  }catch(e){if(ticket===revisionTicket){if(remember)forget();error(e)}}
 }

 function advance(s,elapsedUs) {
    const [a,b]=s.a;
    return {...s,cursor:a+((s.cursor-a+Math.round(elapsedUs))%(b-a))};
}

function draw(preview=s){
  const w=plot.clientWidth,h=plot.clientHeight;
  if(mode!=="review"||w<150||h<220)return;
  const d=ctx.data,[lo,hi]=zoomed?s[pane]:[0,d.duration_us],left=56,right=w-14;
  const scale=(right-left)/(hi-lo),x=t=>left+(Math.min(hi,Math.max(lo,t))-lo)*scale;
  const bottom=h-176;
  view={w,lo,hi,left,scale,x};
  plot.setAttribute("viewBox","0 0 "+w+" "+h);
  let html="";
  for(const k of ["b","a"]){
   const [l,r]=preview[k],color=k==="a"?"var(--warn)":"var(--accent)";
   if(l>=hi||r<=lo)continue;
   html+='<rect x="'+x(l)+'" width="'+(x(r)-x(l))+'" y="4" height="'+(h-28)+'" fill="'+color+'" fill-opacity=".1" stroke="'+color+'" stroke-width="'+(pane===k?2:1)+'"/>';
  }
  const grid=w<600?3:6;
  for(let i=0;i<=grid;i++){
   const t=lo+(hi-lo)*i/grid,xx=x(t);
   html+='<path d="M'+xx+' 4V'+(h-24)+'" stroke="var(--edge)" stroke-dasharray="2 3"/><text y="'+(h-6)+'" x="'+xx+'" text-anchor="'+(i===grid?'end':i?'middle':'start')+'">'+fmt(t/1e6,hi-lo<1e6?4:2)+'s</text>';
  }
  const frames=d.frames.filter(f=>inside(f.us,[lo,hi]));
  const max=Math.max(50,...frames.map(f=>Math.ceil(f.ms/10)*10));
  const y=v=>bottom-v*(bottom-16)/max;
  for(const v of [max,SPIKE]){
   html+='<text x="4" y="'+(y(v)+4)+'">'+fmt(v,1)+'</text><path d="M'+left+' '+y(v)+'H'+right+'" stroke="var(--sub)" stroke-dasharray="4 4"/>';
  }
  html+='<text x="4" y="'+bottom+'">ms</text>';
  for(const spikes of [false,true]){
   const path=frames.filter(f=>(f.ms>=SPIKE)===spikes).map(f=>"M"+x(f.us).toFixed(2)+" "+bottom+"V"+y(f.ms).toFixed(2)).join("");
   if(path)html+='<path stroke="'+(spikes?'var(--warn)':'var(--graph)')+'" stroke-width="'+(spikes?2:1)+'" d="'+path+'"/>';
  }
  for(const [k,label,color,cap,baseY] of [["core_mhz","MHz","var(--violet)",2000,bottom+40],["disk_busy_pct","磁盘 %","var(--accent)",100,bottom+80]]){
   const tr=d.streams[k],a=tr?values(tr,s.mode).filter(([t])=>t>=lo&&t<=hi):[];
   let path="",last=null;
   const high=Math.max(cap,...a.map(v=>v[1]));
   for(const [t,v] of a){
    path+=(last===null||t-last>tr.period_us*1.5?"M":"L")+x(t).toFixed(2)+" "+(baseY-32*v/high).toFixed(2);
    last=t;
   }
   html+='<text x="4" y="'+(baseY-10)+'">'+label+'</text><path d="M'+left+' '+baseY+'H'+right+'" stroke="var(--edge)"/>';
   html+=a.length?'<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2"><title>0–'+high+'</title></path>':'<text x="66" y="'+(baseY-10)+'">无有效采样</text>';
  }
  html+='<text x="4" y="'+(bottom+98)+'">GPU</text>';
  if(s.mode==="aligned"&&d.intervals.length){
   for(const z of d.intervals)if(z.start_us<hi&&z.end_us>lo){
    const color=({possible_limit:"var(--warn)",steady:"var(--accent)",unknown:"var(--sub)",idle:"var(--edge)",low_load:"var(--graph)"})[z.state];
    html+='<rect x="'+x(z.start_us)+'" y="'+(bottom+88)+'" width="'+(x(z.end_us)-x(z.start_us))+'" height="11" fill="'+color+'"><title>'+z.label+'</title></rect>';
   }
  }else html+='<text x="66" y="'+(bottom+98)+'">'+(s.mode==="raw"?"原始时钟下暂停判断":"无分段证据")+'</text>';
  ["FRAME","FIELD","CSV"].forEach((source,i)=>{
   const yy=bottom+113+i*16;
   html+='<text x="4" y="'+(yy+4)+'">'+source+'</text>';
   const points=new Set();
   for(const e of d.events)if(e.source===source&&shown(e)&&e.us>=lo&&e.us<=hi)points.add(Math.round(x(e.us)));
   for(const n of points)html+='<circle cx="'+n+'" cy="'+yy+'" r="3.5" fill="'+["var(--graph)","var(--violet)","var(--accent)"][i]+'"/>';
  });
  plot.innerHTML=html+'<path id="rneedle" stroke="var(--ink)" stroke-width="1.5"/>';
  needle();
 }
 function needle(){
  if(!view||!$("rneedle"))return;
  const {lo,hi,x}=view;
  $("rneedle").setAttribute("d",s.cursor<lo||s.cursor>hi?"":"M"+x(s.cursor)+" 3V"+(plot.clientHeight-24));
 }
 function pointer(e){
  const r=plot.getBoundingClientRect();
  return Math.round(Math.max(view.lo,Math.min(view.hi,view.lo+((e.clientX-r.left)*view.w/r.width-view.left)/view.scale)));
 }
 plot.onpointerdown=e=>{
  if(!view||!e.isPrimary||e.button!==0)return;
  pause();plot.setPointerCapture(e.pointerId);brush={start:pointer(e),id:e.pointerId};
 };
 function dragTo(e,done){
  if(!brush||brush.id!==e.pointerId)return;
  const {start}=brush,end=pointer(e);
  if(done)brush=null;
  const range=Math.abs(start-end)*view.scale<5?around(ctx.data,end,s[pane][1]-s[pane][0]):[Math.min(start,end),Math.max(start,end)];
  if(!done){draw({...s,[pane]:range});return}
  try{focus(pane,range)}catch(err){draw();error(err)}
 }
 plot.onpointermove=e=>dragTo(e,false);
 plot.onpointerup=e=>dragTo(e,true);
 plot.onpointercancel=()=>{brush=null;draw()};
 new ResizeObserver(()=>{brush=null;draw()}).observe(plot);
 function focus(k,range){
  const a=summarize(ctx.data,range,s.mode);
  change({...s,[k]:range,cursor:k==="a"?a.worst?.us??range[0]:s.cursor},k);
 }
 function swap(cursor){
  change({...s,a:s.b,b:s.a,cursor:cursor??summarize(ctx.data,s.b,s.mode).worst?.us??s.b[0]},"a");
 }
 function readCursor(){
  const t=inspect(ctx.data,s.cursor,s.mode);
  $("rcursor").value=s.cursor;needle();
  const a=[sec(s.cursor)+" s",t.frame?"#"+t.frame.id+" · "+fmt(t.frame.ms)+" ms":"无呈现帧",s.mode==="raw"?"暂停 GPU 判断":t.state?.label??"无分段"];
  for(const k in t.readings)a.push(fields[k]+" "+fmt(t.readings[k]?.value));
  put("rread",a.join("　"));
 }
 function play(){
  if(playing){pause();persist();return}
  put("rplay","暂停播放");
  let last=performance.now();
  function tick(now){
   if(mode!=="review"){pause();return}
   if(now-last>=33){s=advance(s,(now-last)*1000);last=now;readCursor()}
   playing=requestAnimationFrame(tick);
  }
  playing=requestAnimationFrame(tick);
 }
function shown(e){return scope==="*"||scope===e.source+"/"+(e.device??"HOST")}
 function render(report=compare(ctx.data,s)){
  const d=ctx.data,{a,b}=report;
  if(ctx.source.kind==="events"){
   $("rgap").value=ctx.source.gap??"";
   $("rmod").value=ctx.source.modulus??"";
  }
  put("rsource",ctx.title+" · "+d.frames.length+" 帧 · "+sec(d.duration_us)+" s · "+d.epoch+" · "+d.revision.slice(0,10)+"　"+ctx.notes);
  for(const k of ["a","b"]){
   s[k].forEach((t,i)=>$("r"+k+i).value=sec(t));
   $("rpick"+k.toUpperCase()).setAttribute("aria-pressed",String(pane===k));
  }
  $("rmode").value=s.mode;
  $("rcursor").min=s.a[0];$("rcursor").max=s.a[1];
  put("rzoom",zoomed?"显示全程":"放大选窗");
  const peaks=d.frames.filter(f=>f.ms>=SPIKE).sort((x,y)=>y.ms-x.ms);
  $("rpeak").replaceChildren(new Option(peaks.length?"定位尖峰帧":"未观察到尖峰",""));
  for(const f of peaks)$("rpeak").append(new Option("#"+f.id+" · "+fmt(f.ms)+" ms · "+sec(f.us)+" s",f.id));
  $("rpeak").disabled=!peaks.length;
  $("rscope").replaceChildren(...listScopes(d).map(k=>new Option(k==="*"?"全部来源":k,k)));
  $("rscope").value=scope;
  put("rdelta","P99 · A − B　"+fmt(report.p99Delta)+" ms");
  const flags=report.flags.slice();
  if(!d.intervals.length)flags.push("未提供 GPU 区段");
  if(ctx.source.kind==="frames")flags.push("单表未验证跨源校时");
  if(scope!=="*")flags.push("来源筛选只影响标记和事件列表");
  put("revidence",report.evidence==="暂停跨源判断"||ctx.source.kind==="frames"?"暂停跨源判断":flags.length?"证据有限":report.evidence);
  put("rflags",flags.join(" · ")||"仅观察到时间共现，无法确认根因。");
  const w=report.worstState;
  put("rwhere",w?"A 窗最慢帧位于 "+sec(w.start_us)+"–"+sec(w.end_us)+" s · "+w.label+" · "+w.reason:"当前选区没有可用的联合分段证据。");
  const stats=[];
  const row=(name,f)=>stats.push([name,f(a),f(b)]);
  row("帧 / 尖峰",v=>v.n+" / "+v.spikes.length);
  row("尖峰占比",v=>v.n?fmt(v.spikeRate*100,2)+"%":"—");
  row("最慢帧 · ms",v=>v.worst?"#"+v.worst.id+" · "+fmt(v.worst.ms):"—");
  row("P99 · ms",v=>fmt(v.p99));
  row("磁盘峰值时差 ms",v=>v.worst&&v.metrics.disk_busy_pct?.peak_us!=null?fmt((v.metrics.disk_busy_pct.peak_us-v.worst.us)/1000):"—");
  for(const [k,label] of [["possible_limit","可能受限 s"],["unknown","证据不足 s"]])row(label,v=>s.mode==="raw"||!d.intervals.length?"—":fmt((v.gpu[k]||0)/1e6));
  for(const k in fields){
   const peak=clockKeys.includes(k);
   row(fields[k]+(peak?" 峰值":" 均值"),v=>{
    const m=v.metrics[k];
    return !m?.count?"缺测":fmt(peak?m.peak:m.mean)+(m.missing?" †":"");
   });
  }
  $("rscores").innerHTML=table(["指标","A 尖峰窗","B 基线窗"],stats);
  $("rclocks").innerHTML=table(["通道","首偏移 ms","漂移 ppm","残差 ms","对时"],Object.entries(d.streams).map(([k,{clock:c}])=>[
   fields[k],c.first_offset_us==null?"—":fmt(c.first_offset_us/1000),fmt(c.drift_ppm),c.max_residual_us==null?"—":fmt(c.max_residual_us/1000),
   ctx.source.kind==="frames"?"输入声明":c.status==="aligned"?"可用":"拒绝"
  ]));
  const list=[];
  for(const [k,v] of [["a",a],["b",b]])for(const e of v.events.filter(shown)){
   const lag=v.worst?" · "+lagText(e.us-v.worst.us)+" ms":"";
   const kind=nativeKinds[e.kind]??({alias_change:"别名变化",counter_interval:"计数区间",sampling_gap:"采样缺口"})[e.kind]??e.kind;
   const details=[e.old&&e.new?e.old+" → "+e.new:"",e.bounded===false?"两侧采样不足":"",e.delta!=null?"Δ "+e.delta:"",e.association==="temporal_candidate"?"仅时间候选":""].filter(Boolean).join(" · ");
   list.push('<button data-pane="'+k+'" data-time="'+e.us+'"><b class="'+k+'c">'+k.toUpperCase()+" · "+sec(e.us)+' s</b>　'+kind+'　'+e.source+" / "+(e.device??"HOST")+'<small>'+referenceText(e.lines)+lag+'　'+details+'</small></button>');
  }
  $("revents").innerHTML=list.join("")||"<p>窗口内没有该来源的记录，不能由此排除事件。</p>";
  draw();readCursor();
 }
 function reset(){change(ctx.initial,"a","*",false)}
 function save(){pause();downloadWork("selection.csv",saveCSV(ctx.data,s),"text/csv")}
 $("reviewTab").onclick=()=>change(s);
 $("rdefault").onclick=reset;
 $("reviewBounds").onsubmit=e=>{
  e.preventDefault();safe(()=>{
   const range=k=>[0,1].map(i=>{
    const text=$("r"+k+i).value.trim();
    ensure(/^\d+(\.\d{1,6})?$/.test(text),"请输入非负秒数，最多六位小数");
    return Math.round(Number(text)*1e6);
   });
   const a=range("a"),b=range("b");
   change({a,b,cursor:Math.min(a[1],Math.max(a[0],s.cursor)),mode:$("rmode").value});
  });
 };
 $("rpickA").onclick=()=>change(s,"a");
 $("rpickB").onclick=()=>change(s,"b");
 $("rscope").onchange=e=>change(s,pane,e.target.value);
 $("rswap").onclick=()=>swap();
 $("rzoom").onclick=()=>change(s,pane,scope,!zoomed);
 $("rpeak").onchange=e=>{
  const f=ctx.data.frames.find(v=>v.id===+e.target.value);
  if(f)focus("a",around(ctx.data,f.us));
 };
 $("rworst").onclick=()=>focus("a",s.a);
 $("rplay").onclick=play;
 $("rcursor").oninput=e=>{
  pause();s={...s,cursor:+e.target.value};readCursor();
  clearTimeout(cacheTimer);cacheTimer=setTimeout(persist,250);
 };
 $("revents").onclick=e=>{
  const btn=e.target.closest("[data-pane]");if(!btn)return;
  const t=+btn.dataset.time;
  if(btn.dataset.pane==="b")swap(t);else change({...s,cursor:t},"a");
 };
 $("selectionSave").onclick=()=>safe(save);
 $("rexport").onclick=()=>safe(()=>{pause();downloadWork("window-replay.json",doc())});
 $("rremember").onchange=e=>e.target.checked?persist():forget();
 $("rforget").onclick=forget;
 $("rload").onclick=()=>$("rfile").click();
 $("rfile").onchange=e=>{
  const f=e.target.files[0];if(!f)return;e.target.value="";
  loadSource(async()=>{
   ensure(f.size<=8388608,"文件超过 8 MiB");
   return new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer());
  });
 };
 for(const [id,name] of [["rexample","example.csv"],["rclock","clock.json"],["rjoint","joint.json"]]){
  $(id).onclick=()=>document.querySelector('a[download][href="./'+name+'"]').click();
 }
 $("rtemplate").onclick=()=>downloadWork("events.csv",sampleCSV,"text/csv");
 $("rfill").onclick=()=>$("rtext").value=sampleCSV;
 $("rpaste").onclick=()=>loadSource(()=>$("rtext").value);
 $("rbuiltin").onclick=()=>loadSource(()=>({source:base}));
 $("rfromSingle").onclick=()=>loadSource(()=>({source:singleSource(state.d)}));
 $("rfromJoint").onclick=()=>loadSource(()=>{
  ensure(joint,"请先在联合复算页载入一条联合轨迹");
  return {source:{kind:"joint",input:joint.input}};
 });
 function leave(){if(mode==="review")persist();pause();brush=null;revisionTicket++}
 window.addEventListener("pagehide",()=>{if(mode==="review"){pause();persist()}});
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&mode==="review"){pause();persist()}});
 function restore(){
  try{
   const raw=sessionStorage.getItem(storeKey);
   if(raw)loadSource(()=>{
    const p=parseInput(raw);ensure(p.restore,"暂存格式错误");return p;
   },true);
  }catch{put("rstorage","暂存不可用，请使用完整复读文件。")}
 }
 return {leave,restore,save:()=>ctx.source.kind==="builtin"?save():$("rexport").click(),csvSelect,load:raw=>loadSource(()=>raw)};
}

const dual=makeDual();
let joint=null;
const jointLabels={...fields};
function showJoint(doc){
 const {input:x,result:r}=doc,{clock,reference,windows:q}=r,s=x.selection;
 const fmtMs=n=>n==null?"—":fmt(n/1000,3);
 const fill={ja:sec(s.a[0]),jaz:sec(s.a[1]),jb:sec(s.b[0]),jbz:sec(s.b[1]),jm:s.mode,jl:x.link,jp:x.scan.period,jw:x.scan.width};
 for(const [key,v] of Object.entries(fill))$(key).value=v;
 const v=r.budget.route;
 put("jtitle","正式段 "+v.status+" · "+v.batches.length+" 批 / "+v.pairs.length+" 对");
 put("jverdict","双窗 P99 · A − B "+fmt(q.p99Delta)+" ms · "+q.evidence+"　"+q.flags.join(" · "));
 put("jfocus",clock.frame?"第 "+clock.frame+" 帧 · "+fmt(q.a.worst.ms)+" ms · "+sec(clock.center_us)+" s · "+clock.frame_count+" 帧"+(clock.left_clipped||clock.right_clipped?" · 校时窗被裁剪":""):"A 窗没有呈现帧");
 $("jclock").innerHTML=table(["通道","原始 ms","校正 ms","残差 ms","拟合"],clockKeys.map(k=>{
   const m=clock.metrics[k],t=clock.tracks[k].clock;
   return [jointLabels[k],fmtMs(m?.raw.peak_lag_us),fmtMs(m?.aligned.peak_lag_us),fmtMs(t.max_residual_us),clockReasons[t.status]??t.status];
 }));
 put("jref","校正后独立分段 · 参考 "+fmt(reference.mhz,4)+" MHz · "+reference.samples+" 格 · "+r.intervals.length+" 段");
 $("jgpu").innerHTML=table(["起点 s","终点 s","状态","依据","P99 ms"],r.intervals.map((t,i)=>[
  '<button data-seg="'+i+'">'+sec(t.start_us)+'</button>',sec(t.end_us),t.label,t.reason,fmt(t.p99_ms)]));
 put("jscope","模数 "+x.modulus+" · 缺口阈值 "+x.threshold+" s · 采样别名变化 "+r.trace.changes.length+" 次");
 $("jtrace").innerHTML=table(["结束 s","计数","增量","候选 s","来源"],r.trace.intervals.map(t=>[sec(t.to),(t.before??"?")+" → "+(t.after??"?")+(t.wrap?" ↻":""),t.delta??"未知",t.matched!==null?sec(t.matched):t.flags.map(k=>flags[k]).join(" · ")||"—",referenceText(t.refs)]));
 const u=r.phase.runs.find(z=>z.width===x.scan.width);
 put("jphase","独立真值实验 · 正例检出 "+u.detected.length+"/"+x.scan.period+" · 负例误配 "+u.false_matches.length+"/"+x.scan.period+" · 提前 "+x.scan.positive+" / "+x.scan.negative+" s · 缺口阈值 "+x.scan.gap+" s");
 put("jbatch",v.status+" · 排除 "+v.excluded.length+" 个配对键");
 $("jbudget").innerHTML=table(["范围","Δ P95 ms","Δ P99 ms","95% 区间 ms","Δ 卡顿 ms"],Object.entries(r.budget).map(([k,b])=>{
  const t=b.summary;
  return [({route:"正式全程",entry:"入口",market:"街区",exit:"出口",warmup:"预热"})[k],fmt(t.p95_ms?.delta,6),fmt(t.p99_ms?.delta,6),t.p99_ms?.ci95?.join(" 至 ")??"不足",fmt(t.stall_ms?.delta,6)];
 }));
 $("janchors").value=x.capture.streams.disk_busy_pct.anchors.map(p=>p.join(", ")).join("\n");
 joint=doc;$("jointData").hidden=false;switchWork("joint");
}
function jointImport(x){
 if(x.schema==="trace-report/1"||x.schema==="trace-run/1"){
  showJoint(jointRun(x.schema==="trace-report/1"?x.input:x));return true;
 }
 return false;
}
$("jrefit").onclick=()=>attempt(()=>{
 const x=structuredClone(joint.input);
 x.capture.streams.disk_busy_pct.anchors=$("janchors").value.split(/\r?\n/).filter(s=>s.trim()).map(s=>s.split(",").map(v=>v.trim()));
 showJoint(jointRun(x));
});
$("jundo").onclick=()=>showJoint(joint);
function saveJoint(){downloadWork("joint-report.json",{schema:"trace-report/1",...joint})}
$("jointTab").onclick=()=>switchWork("joint");
$("jointForm").onsubmit=e=>{
 e.preventDefault();attempt(()=>{
 const x=joint.input,range=k=>[k,k+"z"].map(id=>Math.round(+$("j"+id).value*1e6)),a=range("a");
 showJoint(jointRun({...x,link:+$("jl").value,scan:{...x.scan,period:+$("jp").value,width:+$("jw").value},
  selection:{a,b:range("b"),mode:$("jm").value,cursor:a[0]}}));
 });
};
$("jgpu").onclick=e=>{
 const t=joint.result.intervals[e.target.closest("[data-seg]")?.dataset.seg];
 if(t)attempt(()=>showJoint(jointRun({...joint.input,selection:{...joint.input.selection,a:[t.start_us,t.end_us],cursor:t.start_us}})));
};
$("jexport").onclick=()=>attempt(saveJoint);
$("jdetail").onclick=()=>attempt(()=>{
 const x=joint.input,d=clockCapture(x.capture),o={...defaults(d),a:x.selection.a,b:x.selection.b,modulus:x.modulus,gap:x.threshold,traceWindow:x.link};
 const r=calculate(d,o);switchWork("single");commit({d,o,r});$("csv").value="";
});
$("jphaseOpen").onclick=()=>renderScan(joint.result.phase);
$("jpairOpen").onclick=()=>{paired=pairedReport(joint.input.paired);$("scope").value="route";renderPair();switchWork("pair")};

messages.aliasConflict="同刻别名冲突";
openInput(demo.csv);

dual.restore();
