"use strict";
const $=id=>document.getElementById(id), E=engine, {need,num}=E;
const modes={kit:"Joint analysis",ring:"Ring fit",step:"Step response",delay:"Clock correction",view:"Overlay",rc:"Probe simulation"};
const names={kit:"Calibrated step",mixed:"Mixed units",pulse:"Pulse pair",rc:"Probe load",ring:"Free ringing",delay:"Clock drift"};
const defaults=[3.3,100,1,20,1,80], settings={trigger:0,quiet:.002,limit:.00042,duration:.003,windows:12,gap:0};
const labels='ABCD';
let state,project=null,residual=false;
const fmt=(x,n=6)=>Number.isFinite(x)?String(+x.toPrecision(n)):"—";
const time=t=>Math.abs(t)>=1?fmt(t,5)+" s":Math.abs(t)>=.001?fmt(t*1000,5)+" ms":fmt(t*1e6,5)+" µs";
const limits=p=>{const lists=p.filter(v=>v.length);return [Math.min(...lists.map(v=>v.find(q=>q[0]!==null)[0])),Math.max(...lists.map(v=>v.findLast(q=>q[0]!==null)[0]))]};
const range=(p,w)=>p.filter(v=>v[0]===null||v[0]>=w[0]&&v[0]<=w[1]);
const vpp=p=>{if(!p.length)return null;const y=p.map(v=>v[1]).filter(Number.isFinite);return Math.max(...y)-Math.min(...y)};
function notice(t="",error=false){$("notice").className=error?"error":"";$("notice").textContent=t}
function guard(fn){return async e=>{try{notice();await fn(e)}catch(err){notice(err.message+" Previous traces retained.",true)}}}
function on(id,fn){$(id).onclick=guard(fn)}
function tab(id){
 for(let b of document.querySelectorAll("[data-pane]")){
  let hit=b.dataset.pane===id;$(b.dataset.pane).hidden=!hit;b.setAttribute("aria-pressed",String(hit))
 }
 notice()
}
for(let b of document.querySelectorAll("[data-pane]"))b.onclick=()=>tab(b.dataset.pane);
$("fields").innerHTML=["Input · V","Source · kΩ","Load · MΩ","Load · pF","Probe · MΩ","Probe · pF"].map((k,i)=>'<label>'+k+'<input required type="number" step="any" id="p'+i+'" value="'+defaults[i]+'"></label>').join("");
function tips(){
 let op=$("op").value;$("trigger").disabled=op==="step"&&$("autoTime").checked;
 for(let x of document.querySelectorAll("[data-ops]"))x.hidden=!x.dataset.ops.split(" ").includes(op);
 $("tip").textContent=({kit:"Use a dual capture with shared calibration, quiet baseline and a ringing step. This corrects B before measuring.",step:"Measure 10–90% crossing time, overshoot and last entry into a ±2% band per record.",ring:"Mark a common decay interval with the cursors. Use at least 32 samples.",delay:"Use the full pair of non-repeating captures. This corrects the original B timestamps.",view:"Restore the original seconds and volts without clock correction."})[op]
}
$("op").onchange=tips;
$("same").onchange=()=>results();
function config(){
 const val=(id,k)=>$(id).disabled||$(id).parentElement.hidden?state.opts[id]:num($(id).value)*k;
 return {windows:val("windows",1),gap:state.opts.gap,trigger:val("trigger",.001),quiet:val("quiet",.001),limit:val("limit",1e-6),duration:val("duration",.001)}}
function stepControls(pair,params){
 $("autoTime").checked=!!params?.auto;
 $("trigger").disabled=$("op").value==="step"&&$("autoTime").checked;
 $("references").innerHTML=pair.map((_,i)=>'<div class="refline"><b>'+labels[i]+'</b>'+["Baseline V","Final V","τ · µs"].map((name,j)=>'<label>'+name+'<input type="number" step="any" id="ref'+i+j+'" placeholder="'+(j?"—":"auto")+'"></label>').join("")+'</div>').join("");
 params?.records.forEach((row,i)=>row.forEach((x,j)=>{if(x!==null)$("ref"+i+j).value=x}))
}
$("autoTime").onchange=tips;
function stepOptions(){
 return {auto:$("autoTime").checked,records:state.original.map((_,i)=>[0,1,2].map(j=>{
  const input=$("ref"+i+j);need(!input.validity.badInput,"Invalid step reference.");return input.value===""?null:num(input.value)
 }))}
}
function session(pair,mode="view",opts=settings,params=null,window=null){
 need(Array.isArray(pair)&&pair.length>=1&&pair.length<=4&&Object.hasOwn(modes,mode),"Invalid trace pair or mode.");
 pair.forEach(p=>{E.validate(p,true,true);p.hasUndated=p.some(r=>r[0]===null)});need(opts&&Object.keys(settings).every(k=>Number.isFinite(opts[k])),"Invalid time settings.");
 need(Number.isInteger(opts.windows)&&opts.windows>=5&&opts.windows<=100&&opts.gap>=0,"Choose 5–100 whole windows and a non-negative gap.");
 if(["kit","delay"].includes(mode))pair.forEach(p=>E.complete(p,opts.gap));
 let data={pair},full=limits(pair);
 if(mode==="kit")data=E.kit(pair,opts);
 if(mode==="delay")data=E.align(pair,Infinity,opts.limit,opts.windows);
 if(mode==="step"){
  if(params===null)params={auto:false,records:pair.map(()=>[null,null,null])};
  need(typeof params.auto==="boolean"&&Array.isArray(params.records)&&params.records.length===pair.length&&Object.keys(params).length===2,"Invalid step options.");
  data.steps=pair.map((p,i)=>{
   const row=params.records[i];
   need(Array.isArray(row)&&row.length===3&&row.every(v=>v===null||Number.isFinite(v)&&Math.abs(v)<=1e9),"Invalid reference.");
   const [base,target,us]=row;
   need(target===null&&us===null||target!==null&&us>0&&us*1e-6>0,"Enter an RC final and a positive time constant for "+labels[i]+".");
   const pts=E.capture(p).points,start=pts[0][0],end=pts.at(-1)[0],t=params.auto?(start<0&&end>0?0:start):opts.trigger;
   return E.reference(p,{...E.step(p,t,opts.gap,base),trigger:t},t,target===null?null:[target,us*1e-6])
  })
 }
 if(mode==="ring"){
  window=window||full;need(bounds(window,full),"Invalid ring interval.");
  data.rings=pair.map(p=>E.diagnose(range(p,window),opts.gap))
 }
 if(mode==="rc"){
  need(pair.length===2,"Invalid model pair.");need(Array.isArray(params)&&params.length===7&&params.slice(0,6).every(Number.isFinite)&&typeof params[6]==="boolean","Invalid model.");
  const values=params.slice(0,6);if(params[6])values[4]=Infinity;
  data=E.probe(values);pair=data.pair;
  data.steps=pair.map(p=>({...E.step(p,0),trigger:0}))
 }
 data.grids=data.pair.map((p,i)=>({...E.sampling(p.filter(r=>r[0]!==null)),...E.capture(p,opts.gap)}));
 full=limits(data.pair);
 let view=mode==="kit"?[opts.trigger-opts.quiet*.15,opts.trigger+opts.duration*.55]:full;
 let cursors=mode==="kit"?[opts.trigger,opts.trigger+.182e-3]:[view[0]+(view[1]-view[0])*.2,view[0]+(view[1]-view[0])*.6];
 if(!bounds(cursors,view))cursors=view.slice();
 return {original:pair,mode,opts,params,window,data,full,view,cursors}
}
function bounds(w,full){return Array.isArray(w)&&w.length===2&&w.every(Number.isFinite)&&w[0]>=full[0]&&w[1]<=full[1]&&w[0]<w[1]}
function commit(s,source){
 state=s;residual=false;$("failureJSON").hidden=true;
 $("source").textContent=source+" · "+s.original.map(p=>p.length).join(" / ")+" samples";
 $("op").value=s.mode==="rc"?"step":s.mode;tips();
 for(let [k,v] of Object.entries(s.opts))$(k).value=fmt(v*(k==="windows"?1:k==="limit"||k==="gap"?1e6:1000),13);
 stepControls(s.original,s.mode==="step"?s.params:null);
 if(s.mode==="rc"){defaults.forEach((_,i)=>$("p"+i).value=s.params[i]);$("open").checked=s.params[6]}
 $("sampleChannel").innerHTML=s.original.map((_,i)=>"<option>"+labels[i]+"</option>").join("");
 $("undated").checked=s.original.some(p=>p.hasUndated);
 $("gaps").checked=s.original.some(p=>p.some(r=>r[1]===null));
 [...labels].forEach((ch,i)=>{
  $("csv"+ch).hidden=i>=s.original.length;
  $(ch.toLowerCase()+"Legend").hidden=i>=s.original.length
 });
 $("dual").disabled=s.original.length!==2||!shared(s.original);
 $("residual").disabled=!s.data.rings?.some(r=>r.freq);
 $("fitCsv").disabled=!s.data.rings;
 for(const id of ["reportHTML","reportJSON","detailCsv","modelCsv","comparisonSVG"])$(id).hidden=!["step","kit","ring"].includes(s.mode);
 $("comparisonSVG").hidden=!(s.data.rings||s.mode==="step");
 $("reportHint").textContent=["step","kit","ring"].includes(s.mode)?"Reopen either report under Import. Model samples include input, prediction and error.":"Run a step, ring or joint measurement to export its report.";
 $("residual").textContent="Residuals";
 $("lagSvg").disabled=$("clockCsv").disabled=!s.data.rows;
 sampleRead(0);render();results()
}
function shared([a,b]){return a.length===b.length&&a.every((r,i)=>r[0]===b[i][0])}
function example(key){
 let s;
 if(key==="rc")s=session(E.probe(defaults).pair,"rc",settings,[...defaults,false]);
 else if(key==="mixed"){
  let a="Time [ms],A [mV]\n-2,0\n-1,0\n0,3300\n1,3300\n2,0\n3,0";
  s=session([E.parse(a)[0],E.parse(examples.pulse[1])[0]])
 }else{
  let pair=examples[key].flatMap(text=>E.parse(text,"","V"));
  s=session(pair,key==="pulse"?"view":key)
 }
 $("same").checked=key==="ring";commit(s,"Synthetic / "+names[key]);tab(key==="rc"?"probe":s.mode==="view"?"input":"measure")
}
on("load",()=>example($("case").value));
$("model").onsubmit=guard(e=>{
 e.preventDefault();let v=defaults.map((_,i)=>num($("p"+i).value));
 let args=[...v,$("open").checked],values=v.slice();if(args[6])values[4]=Infinity;
 commit(session(E.probe(values).pair,"rc",settings,args),"Synthetic / Probe load");notice("Both traces recalculated.")
});
on("run",()=>{
 const mode=$("op").value;
 let s;
 try{s=session(state.original,mode,config(),mode==="step"?stepOptions():null,mode==="ring"?ordered():null)}
 catch(e){
  if(mode==="kit"){
   const rejection={schema:1,source:"Local numeric input",status:"rejected",stage:"joint",reason:e.message};
   $("failureJSON").hidden=false;
   on("failureJSON",()=>download("rejected.json",JSON.stringify(rejection),"application/json"));
   $("reportHint").textContent="Latest joint attempt rejected. Other exports describe the previous displayed result.";
  }
  throw e
 }
 if(mode==="ring"){s.view=state.view;s.cursors=state.cursors}
 commit(s,"Recalculated / "+modes[mode]);
 const issues=s.data.rings?.map((r,i)=>r.message?labels[i]+" · "+r.message:"").filter(Boolean);
 if(issues?.length)notice(issues.join(" ")+" Rejected records have no fit.",true);else notice("Calculation complete. Results updated.")
});
async function readFile(f,max){
 need(f&&f.size<=max,"Select a file within the size limit.");
 return new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer())
}
on("import",async()=>{
 let files=[$("fileA").files[0],...$("fileB").files].filter(Boolean);
 need($("fileA").files.length,"Choose a CSV first.");
 need(files.length<=4,"Use up to four CSV files.");let texts=await Promise.all(files.map(f=>readFile(f,2097152)));
 let pair=texts.flatMap(t=>E.parse(t,$("time").value,$("volt").value,$("gaps").checked,$("undated").checked));
 need(pair.length<=4,"Use up to four records.");
 const imported=session(pair,"view",{...settings,gap:num($("gap").value)*1e-6});$("same").checked=false;commit(imported,"Imported CSV");tab("measure");notice("Traces ready. Choose a measurement.")
});
function sampleRead(i){
 const j=$("sampleChannel").selectedIndex,points=state.original[j],end=points.length-1;
 i=Math.min(end,Math.max(0,Math.round(i)||0));
 for(let name of ["sampleIndex","sampleSlider"]){$(name).max=end;$(name).value=i}
 let [t,v]=points[i],aligned=state.data.pair[j][i][0];
 $("sampleText").textContent="#"+i+" / "+end+"  ·  "+fmt(t,10)+" s  ·  "+fmt(v,10)+" V"+(t===aligned?"":"  ·  corrected "+fmt(aligned,10)+" s")
}
$("sampleSlider").oninput=e=>sampleRead(+e.target.value);
$("sampleIndex").onchange=e=>sampleRead(+e.target.value);
$("sampleChannel").onchange=()=>sampleRead(+$("sampleIndex").value);
function ordered(){return state.cursors.slice().sort((a,b)=>a-b)}
function rows(){
 let d=state.data,m=[];
 const add=(name,unit,...xs)=>m.push([name,unit,...xs]);
 for(let [k,n,u] of [["fs","Sample rate","Hz"],["h","Median interval","s"],["longest","Longest interval","s"],["jitter","Interval jitter","%"]])
  add(n,u,...(d.rings||d.grids).map(x=>x[k]));
 add("Missing volts","1",...d.pair.map(p=>p.filter(([t,v])=>t!==null&&v===null).length));
 if(d.pair.some(p=>p.hasUndated))add("Lost times","1",...d.pair.map(p=>p.filter(([t])=>t===null).length));
 add("Breaks","1",...d.grids.map(x=>x.gaps.size));
 add("Peak to peak","V",...d.pair.map(vpp));
 if(d.models){
  add("DC final","V",...d.models.map(x=>x.final));
  add("Time constant","s",...d.models.map(x=>x.tau))
 }
 if(d.steps)for(let [k,n,u] of [["base","Baseline","V"],["trigger","Trigger","s"],["t10","10% crossing","s"],["t90","90% crossing","s"],["final","Final","V"],["rise","Rise 10–90%","s"],["overshoot","Overshoot","%"],["settle","Settling","s"],["sigma","Tail scatter","V"],["tail95","Tail 95% ±","V"]])add(n,u,...d.steps.map(x=>x[k]));
 if(d.steps?.some(x=>x.theory))for(const [k,n,u] of [["target","RC final","V"],["tau","RC τ","s"],["rcRise","RC rise","s"],["rcSettle","RC settling","s"],["finalError","Final error","V"],["riseError","Rise error","s"],["settleError","Settling error","s"],["overshootError","Overshoot error","%"],["rmse","RC RMS","V"],["worst","Max RC error","V"]])add(n,u,...d.steps.map(x=>x[k]));
 if(d.models&&d.steps)for(let [k,n,f,u] of [["final","Final error",1,"V"],["rise","Rise error",Math.log(9),"s"],["settle","Settling error",Math.log(50),"s"]])add(n,u,...d.steps.map((x,i)=>x[k]==null?null:x[k]-f*(k==="final"?d.models[i].final:d.models[i].tau)));
 if(d.rings?.some(r=>r.freq))for(let [k,n,u] of [["freq","Ring frequency","Hz"],["hz95","Frequency 95% ±","Hz"],["alpha","Decay rate","1/s"],["alpha95","Decay 95% ±","1/s"],["r2","Detrended R²","1"],["decrement","Log decrement","1"],["delta95","Decrement 95% ±","1"],["drift","Baseline drift","V/s"],["amplitude","Initial amplitude","V"],["phase","Initial phase","rad"],["offset","Initial offset","V"],["Q","Quality factor","1"],["rmse","Fit RMS","V"]])add(n,u,...d.rings.map(x=>x[k]));
 if(d.rings?.some(r=>r.freq))for(let i=0;i<2;i++)add(i?"Q 95% upper":"Q 95% lower","1",...d.rings.map(x=>x.q95?.[i]));
 if(state.mode==="ring"&&$("same").checked){
  const c=E.compare(d.rings);
  if(c.freq!=null)for(let [k,n] of [["freq","Frequency"],["alpha","Decay"],["Q","Q"]])add(n+" spread","%",...d.rings.map(r=>r.freq?100*c[k]:null))
 }
 if(d.delay!=null)for(let [k,n,u] of [["delay","Initial B lag","s"],["ppm","Clock drift","ppm"],["rms","Lag RMS","s"]])add(n,u,null,d[k]);
 return m
}
function lagChart(d){
 if(!d.audit)return "";
 const xmax=Math.max(...d.audit.flat().map(r=>r.elapsed)),ym=Math.max(...[...d.rows,...d.check].map(r=>Math.abs(r[1])),1e-12);
 const x=t=>10+460*t/xmax,y=v=>52-43*v/ym;
 return '<figure><figcaption>Lag vs elapsed time · ±'+time(ym)+' · 0 to '+time(xmax)+'</figcaption><svg viewBox="0 0 480 104" role="img" aria-label="Estimated clock trend and independently checked delay"><path d="M10 52H470" stroke="currentColor" opacity=".4"/><path d="M10 '+y(d.delay)+'L470 '+y(d.delay+xmax*d.ppm*1e-6)+'" stroke="#d88238"/>'+[d.rows,d.check].map((p,i)=>p.map(([t,v])=>'<circle cx="'+x(t)+'" cy="'+y(v)+'" r="3" fill="'+(i?"#11a18d":"#db853b")+'"/>').join("")).join("")+'</svg><figcaption>Orange · measured lag and trend &nbsp; Green · corrected</figcaption></figure>'
}
function results(){
 let d=state.data;
 const display=(v,u)=>v==null?"—":u==="s"?time(v):fmt(v)+(u==="1"?"":" "+u);
 let msg=d.rings?"Fit intervals assume independent noise. Check for aliasing with a different sample rate.":"";
 if(state.mode==="ring"){
  msg+=" Fit "+state.window.map(x=>time(x)).join(" – ")+".";
  if($("same").checked){
   const c=E.compare(d.rings);
   msg+=c.freq==null?" Rates too similar or fewer than two captures.":" Spread · f "+fmt(100*c.freq,4)+"% / α "+fmt(100*c.alpha,4)+"% / Q "+fmt(100*c.Q,4)+"%. "+(c.status==="consistent"?"Consistent at these rates.":"Mismatch: possible aliasing or source change.")
  }
 }
 if(d.delay!=null)msg+=" "+d.rows.length+"/"+d.count+" calibration windows · "+d.check.length+"/"+d.verify+" verification windows.";
 if(d.audit)msg+=" Excluded windows (calibration / verification): "+d.audit.map(pass=>{const counts=new Map();for(const row of pass)if(row.status!=="ok")counts.set(row.status,(counts.get(row.status)||0)+1);return [...counts].map(([reason,n])=>reason.replaceAll("_"," ")+" "+n).join(", ")||"none"}).join(" / ")+".";
 if(d.models)msg+=" DC change "+display(d.models[1].final-d.models[0].final,"V")+" · τ change "+time(d.models[1].tau-d.models[0].tau);
 const quality=d.grids.map((g,i)=>{
  const r=d.rings?.[i],status=d.steps?.[i].status||r?.status,flags=[];
  if(status&&status!=="ok")flags.push(status.replaceAll("_"," ").replaceAll("|"," / "));
  if(g.missing)flags.push(g.missing+" missing");
  if(g.gaps.size&&!status)flags.push(g.gaps.size+" breaks");
  if((r||g).irregular)flags.push("irregular intervals");
  if(r?.underSampled)flags.push("under 4 samples per cycle");
  return '<span class="'+(flags.length?"warn":"")+'">'+labels[i]+" · "+(flags.join(", ")||"OK")+"</span>"
 }).join(" &nbsp; ");
 const perTable=matchMedia("(max-width:800px)").matches?2:4;
 let tables="";
 for(let i=0;i<d.pair.length;i+=perTable){
  const cells=xs=>xs.slice(i,i+perTable);
  tables+="<table><tr><th>Measurement</th>"+cells([...labels.slice(0,d.pair.length)]).map(k=>"<th>"+k+"</th>").join("")+"</tr>"+rows().map(([n,u,...xs])=>"<tr><th>"+n+"</th>"+cells(xs).map(x=>"<td>"+display(x,u)+"</td>").join("")+"</tr>").join("")+"</table>"
 }
 $("results").innerHTML="<h2>"+modes[state.mode]+"</h2><small>"+(d.delay!=null?"B clock corrected":"Original time axes")+(d.rings?" · timing diagnostics in fit window":"")+"</small><div class='quality'>"+quality+"</div><p>"+msg+"</p>"+lagChart(d)+comparisons(state)+tables
}
matchMedia("(max-width:800px)").onchange=()=>{if(state)results()};
function traces(){return residual?state.data.rings.map(x=>x.residual):state.data.pair}
const plot=$("plot"),left=56;
let drawWidth,drag=null;
function render(){
 let [lo,hi]=state.view,W=plot.clientWidth||600,H=plot.clientHeight||280,w=W-left-15,h=H-55;
 drawWidth=w;plot.setAttribute("viewBox","0 0 "+W+" "+H);
 let pair=traces(),visible=pair.map(p=>{
   let v=range(p,state.view);
   for(let t of [lo,hi]){let y=E.interp(p,t,state.opts.gap);if(y!==null)t===lo?v.unshift([t,y]):v.push([t,y])}
   return v
 });
 let vals=visible.flatMap(p=>p.map(r=>r[1])).filter(Number.isFinite),min=vals.length?Math.min(...vals):0,max=vals.length?Math.max(...vals):1,margin=(max-min||1)*.08;
 min-=margin;max+=margin;
 const X=t=>left+w*(t-lo)/(hi-lo),Y=v=>h+22-h*(v-min)/(max-min);
 const label=(x,y,s,color="#b8ced2",anchor="middle")=>'<text x="'+x+'" y="'+y+'" font-size="11" font-family="monospace" fill="'+color+'" text-anchor="'+anchor+'">'+s+'</text>';
 let svg='<rect width="100%" height="100%" fill="#0a2028"/>';
 const divs=W<500?3:8;
 for(let k=0;k<=divs;k++){
   let x=left+w*k/divs;
   svg+='<path d="M'+x+' 22v'+h+'" stroke="#29505a"/>'+label(x,h+42,time(lo+(hi-lo)*k/divs),"#bad5da",k===divs?"end":k===0?"start":"middle")
 }
 const milli=Math.max(Math.abs(min),Math.abs(max))<.2;
 for(let j=0;j<=6;j++){
   let y=22+h*j/6;
   svg+='<path d="M'+left+' '+y+'h'+w+'" stroke="#29505a"/>'+label(left-8,y+4,fmt((max-(max-min)*j/6)*(milli?1000:1),3),"#bad5da","end")
 }
 svg+=label(left-8,11,milli?"mV":"V","#cbe4e7","end");
 visible.forEach((p,i)=>{
  const color=["#5ceacb","#ffb369","#cda6ff","#81cfff"][i];
  const {points,gaps}=E.capture(p,state.opts.gap);
  // Mark dropped observations even if another trace overlays the break.
  for(const [t,v] of p)if(v===null&&t!==null)svg+='<path d="M'+X(t)+' '+(22+i*4)+'v4" stroke="'+color+'" stroke-width="3"/>';
  for(const j of gaps)if(j)svg+='<path d="M'+X(points[j-1][0])+' '+(24+i*4)+'H'+X(points[j][0])+'" stroke="'+color+'" stroke-width="3"/>';
  if(points.length){
   let path=points.map(([x,y],j)=>(!j||gaps.has(j)?"M":"L")+X(x).toFixed(2)+" "+Y(y).toFixed(2)).join("");
   svg+='<path d="'+path+'" stroke="'+color+'" stroke-width="'+(i?2:3)+'" fill="none" stroke-dasharray="'+["none","8 5","2 3","10 3 2 3"][i]+'"/>';
   points.forEach(([x,y],j)=>{if((!j||gaps.has(j))&&(j===points.length-1||gaps.has(j+1)))svg+='<circle cx="'+X(x)+'" cy="'+Y(y)+'" r="2" fill="'+color+'"/>'})
  }
  $(labels[i].toLowerCase()+"Legend").textContent=labels[i]+"   "+fmt(vpp(pair[i]),5)+" Vpp"
 });
 if(state.data.rings?.[0].freq&&!residual&&state.mode==="ring"){
  let fit=range(state.data.rings[0].fitted,state.view);
  svg+='<polyline points="'+fit.map(([x,y])=>X(x)+","+Y(y)).join(" ")+'" stroke="#fff" fill="none" stroke-width="1"/>'
 }
 $("viewInfo").textContent=residual?"Fit residuals":state.mode==="ring"&&state.data.rings[0].freq?"White · A fit":"Span "+time(hi-lo);
 plot.innerHTML=svg+'<g id="markers"/>';markers()
}
function markers(){
 let [a,b]=state.cursors,[lo,hi]=state.view,dt=Math.abs(b-a);
 let pair=traces(),s="";
 for(let i=0;i<2;i++){
  let t=state.cursors[i],f=(t-lo)/(hi-lo),x=left+drawWidth*f;
  $("c"+(i+1)).value=Math.round(10000*f);$("o"+(i+1)).textContent=time(t);
  s+='<path d="M'+x+' 17V'+(plot.clientHeight-33)+'" stroke="#eef3ec" stroke-dasharray="4 4"/><text x="'+x+'" y="13" font-size="13" font-weight="bold" fill="white" text-anchor="middle">'+(i?"Ⅱ":"Ⅰ")+'</text>'
 }
 $("markers").innerHTML=s;
 const read=(p,t)=>{let v=E.interp(p,t,state.opts.gap);return v===null?"—":fmt(v,5)};
 $("inspect").innerHTML=[["Δt",time(dt)],["1 / Δt",dt?fmt(1/dt,5)+" Hz":"—"],...pair.map((p,i)=>[labels[i]+" · Ⅰ / Ⅱ (V)",read(p,a)+" / "+read(p,b)])].map(([k,v])=>"<div>"+k+"<strong>"+v+"</strong></div>").join("")
}
function move(i,f){let [lo,hi]=state.view;state.cursors[i]=Math.min(hi,Math.max(lo,lo+f*(hi-lo)));markers()}
for(let i=0;i<2;i++)$("c"+(i+1)).oninput=e=>move(i,e.target.value/10000);
function locationAt(e){return (e.clientX-plot.getBoundingClientRect().left-left)/drawWidth}
plot.onpointerdown=e=>{
 let f=locationAt(e),[a,b]=state.cursors,[l,h]=state.view;
 drag=Math.abs(l+f*(h-l)-a)<Math.abs(l+f*(h-l)-b)?0:1;
 plot.setPointerCapture(e.pointerId);move(drag,f)
};
plot.onpointermove=e=>{if(drag!==null)move(drag,locationAt(e))};plot.onlostpointercapture=()=>drag=null;
on("fit",()=>{state.view=limits(traces());render()});
on("zoom",()=>{let w=ordered();need(w[1]-w[0]>1e-15&&traces().some(p=>range(p,w).length>=2),"Select at least two samples.");state.view=w;render()});
on("residual",()=>{residual=!residual;$("residual").textContent=residual?"Show input":"Residuals";state.view=limits(traces());state.cursors=state.view.slice();render()});
new ResizeObserver(()=>{if(state)render()}).observe(plot);
function download(name,text,type="text/csv"){
 let a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
const csv=(header,rows)=>header+"\n"+rows.map(r=>r.join(",")).join("\n")+"\n";
on("svg",()=>{let copy=plot.cloneNode(true);copy.setAttribute("xmlns","http://www.w3.org/2000/svg");download("waveform.svg",copy.outerHTML,"image/svg+xml")});
[...labels].forEach((k,i)=>on("csv"+k,()=>download("channel-"+k+".csv",csv("Time [s],"+k+" [V]",state.data.pair[i]))));
on("dual",()=>{let [a,b]=state.original;need(shared([a,b]),"Use individual CSVs for separate clocks.");download("dual.csv",csv("Time [s],CH1 [V],CH2 [V]",a.map(([t,v],i)=>[t,v,b[i][1]])))});
on("metrics",()=>download("measurements.csv",csv("metric,unit,"+[...labels.slice(0,state.original.length)].join(","),rows())));
on("lagSvg",()=>{
 const copy=$("results").querySelector("figure svg").cloneNode(true);
 copy.setAttribute("xmlns","http://www.w3.org/2000/svg");copy.setAttribute("viewBox","0 -24 480 154");
 const captions=$("results").querySelectorAll("figcaption");
 captions.forEach((c,i)=>{
  const text=document.createElementNS(copy.namespaceURI,"text");
  text.setAttribute("y",i?122:-7);text.setAttribute("x",10);text.setAttribute("font-size",13);
  text.textContent=c.textContent.replaceAll("\u00a0"," ");copy.appendChild(text)
 });
 download("lag.svg",new XMLSerializer().serializeToString(copy),"image/svg+xml")
});
on("clockCsv",()=>download("lag.csv",csv("pass,elapsed_s,lag_s,status,peak,rival,residual_s",state.data.audit.flatMap((pass,i)=>pass.map(r=>[i?"check":"rows",r.elapsed,r.lag,r.status,r.peak,r.rival,r.residual])))));
on("fitCsv",()=>download("residuals.csv",csv("channel,time_s,fit_V,residual_V",state.data.rings.flatMap((r,i)=>r.fitted.map(([t,v],j)=>[labels[i],t,v,r.residual[j][1]])))));
on("points",()=>download("samples.csv",csv("channel,time_s,value_V,gap_before",state.data.pair.flatMap((p,i)=>{
 let valid=0;return p.map(([t,v])=>[labels[i],t,v,v===null?"":Number(state.data.grids[i].gaps.has(valid++))])
}))));
function replayData(){
 let {original,mode,opts,window,params}=state;
 return {schema:"waveform-replay/3",residual,pair:original,mode,opts,window,params,sameSource:$("same").checked,view:state.view,cursors:state.cursors}
}
on("session",()=>download("waveform.json",JSON.stringify(replayData()),"application/json"));
$("restore").onchange=guard(async e=>{
 const f=e.target.files[0];e.target.value="";const body=await readFile(f,33554432);
 const x=readReport(body);
 need(f.size<=8388608||new Blob([JSON.stringify(x)]).size<=8388608,"Replay exceeds 8 MiB.");
 const legacy=x?.schema==="waveform-replay/1";
 const modern=x?.schema==="waveform-replay/3";
 need(legacy||modern||x?.schema==="waveform-replay/2","Invalid replay schema.");
 need(typeof x.mode==="string"&&Object.hasOwn(modes,x.mode)&&x.opts&&Object.keys(x.opts).sort().join()===(legacy?"duration,limit,quiet,trigger":"duration,gap,limit,quiet,trigger,windows")&&typeof x.sameSource==="boolean"&&(legacy||typeof x.residual==="boolean")&&(x.mode==="rc"||modern&&x.mode==="step"||x.params===null)&&(x.mode==="ring"||x.window===null),"Invalid replay parameters.");
 if(!modern)need(x.pair.every(p=>p.every(r=>r[0]!==null)),"Undated rows require version 3.");
 if(legacy){need(Array.isArray(x.pair)&&x.pair.length===2,"Invalid legacy pair.");x.pair.forEach(p=>E.validate(p))}
 need(x.mode!=="ring"||Array.isArray(x.window),"Missing fit interval.");
 let s=session(x.pair,x.mode,legacy?{...x.opts,gap:0,windows:12}:x.opts,x.params,x.window);
 need(legacy||!x.residual||s.data.rings?.some(r=>r.freq),"Invalid residual view.");
 need(bounds(x.view,s.full)&&Array.isArray(x.cursors)&&x.cursors.length===2&&x.cursors.every(t=>Number.isFinite(t)&&t>=x.view[0]&&t<=x.view[1]),"Invalid cursor positions.");
 s.view=x.view;s.cursors=x.cursors;$("same").checked=x.sameSource===true;commit(s,"Recalculated replay");if(!legacy&&x.residual){residual=true;$("residual").textContent="Show input";render()}notice("Replay loaded and measured.")
});
function projectInfo(){$("projectInfo").textContent=project?"Connected · "+project.projectId+" · "+project.records.length+" records":"New project · waveform-demo"}
$("project").onchange=guard(async e=>{
 let f=e.target.files[0];e.target.value="";
 const input=E.ee(JSON.parse(await readFile(f,1048576)));
 need(!project||project.projectId===input.projectId,"Project mismatch. Disconnect before switching.");
 if(project){
  const originals=new Map(project.records.map(r=>[r.id,r]));
  for(let r of input.records){const old=originals.get(r.id);need(!old||Object.keys(old).every(k=>r[k]===old[k]),"Conflicting record ID.");originals.set(r.id,r)}
  input.records=[...originals.values()]
 }
 project=E.ee(input);projectInfo();notice("Project validated.")
});
on("detach",()=>{project=null;projectInfo()});
on("saveProject",()=>{
 let p=project||{schema:"ee-project/1",projectId:"waveform-demo",records:[]};
 let records=new Map(p.records.map(r=>[r.id,r]));
 for(let [name,unit,...xs] of rows())for(let [i,value] of xs.entries()){
  if(value==null)continue;
  const ch="abcd"[i],kind=name.toLowerCase().replace(/[^a-z0-9]+/g,"-"),id="waveform."+ch+"."+kind;
  const ratio=unit==="%"||unit==="ppm";
  const r={id,kind,unit:ratio?"1":unit,value:ratio?value/(unit==="%"?100:1e6):value,source:"waveform-bench"},old=records.get(id);
  need(!old||Object.keys(r).every(k=>old[k]===r[k]),"Conflicting record ID. Disconnect or use a new project.");
  records.set(id,r)
 }
 const output=E.ee({...p,records:[...records.values()]});
 download("ee-project.json",JSON.stringify(output),"application/json")
});
projectInfo();example("kit");


function openPanel(){
 const pane=location.hash.slice(1);
 if(["input","probe","measure","export"].includes(pane))tab(pane);
}
openPanel();
window.addEventListener("hashchange",openPanel);
if(location.hash==="#from-scope"){
 const key="soramax.dual.scope.once";
 try{
  const raw=sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  need(raw&&raw.length<1200000,"Capture missing or expired.");
  const {a,b}=JSON.parse(raw);
  const traces=[a,b].map(csv=>{
   need(typeof csv==="string"&&csv.length<=524288,"Invalid scope trace.");
   const parsed=E.parse(csv,"s","V");
   need(parsed.length===1,"Expected one channel.");
   return parsed[0];
  });
  need(traces[0].length===traces[1].length&&traces[0].every(([t],i)=>t===traces[1][i][0]),"Unequal time bases.");
  commit(session(traces,"view"),"Dual-channel scope");
  tab("measure");
  notice("Scope capture imported. Times in seconds, amplitudes in volts.");
 }catch{
  tab("input");notice("No valid scope transfer. Showing synthetic example instead.");
 }
 history.replaceState(null,"",location.pathname);
}
