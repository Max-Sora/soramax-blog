"use strict";
const engine=(()=>{
const {abs,exp,cos,sin,sqrt,PI,min,max}=Math, TAU=2*PI;
function need(ok,msg){if(!ok)throw Error(msg)}
const sum=a=>a.reduce((s,x)=>s+x,0), mean=a=>sum(a)/a.length;
function median(a){const b=a.slice().sort((x,y)=>x-y);return (b[(b.length-1)>>1]+b[b.length>>1])/2}
function num(s){need(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(s).trim())&&Number.isFinite(+s),"Expected a finite number. Check empty fields and units.");return +s}
const times={s:1,ms:.001,us:1e-6,ns:1e-9,ps:1e-12}, volts={V:1,mV:.001,uV:1e-6,nV:1e-9};
const norm=s=>s.replace(/[μµ]/g,'u').trim();
function unit(raw,dict){
 let s=norm(raw);if(/^(\[.*\]|\(.*\))$/.test(s))s=s.slice(1,-1).trim();
 need(Object.hasOwn(dict,s),'Unknown or incompatible unit: '+s);return s
}
function fields(line,delim){
 const out=[];let quoted=false,str="";
 for(let i=0;i<line.length;i++){let c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){i++;str+='"'}else quoted=!quoted}
 else if(!quoted&&c===delim){out.push(str.trim());str=""}else str+=c}
 need(!quoted,"Unclosed CSV quote.");out.push(str.trim());return out
}
function validate(p,allow=false,missingTime=false){
 need(Array.isArray(p)&&p.length>=2&&p.length<=25000,"Use 2–25,000 samples per channel.");
 let prev=-Infinity;
 for(let row of p){if(missingTime&&Array.isArray(row)&&row.length===2&&row[0]===null&&row[1]===null)continue;need(Array.isArray(row)&&row.length===2&&Number.isFinite(row[0])&&(Number.isFinite(row[1])||allow===true&&row[1]===null)&&abs(row[0])<=1e9&&abs(row[1])<=1e9,"Invalid sample or value outside ±10⁹ SI units.");need(row[0]>prev,"Time must increase strictly.");prev=row[0]}
 const dated=p.filter(r=>r[0]!==null);need(dated.length>=2&&dated.at(-1)[0]-dated[0][0]>=1e-15,"Time span too small.");need(p.filter(r=>r[1]!==null).length>=2,"Need two valid samples.");return p
}
function parse(text, fallbackT="",fallbackV="",allow=false,missingTime=false){
 let lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());
 need(lines.length>=3,"CSV needs headers and at least two samples.");
 let delim=[',',';','\t'].sort((a,b)=>lines[0].split(b).length-lines[0].split(a).length)[0];
 let h=fields(lines.shift(),delim),ti=-1,tu='',vu=[],idx=[];
 need([2,3,4,5].includes(h.length)&&new Set(h).size===h.length&&h.every(Boolean),"Use one time and one to four distinct channel columns.");
 h.forEach((label,i)=>{
  let match=label.match(/^(time(?:stamp)?|horizontal|x|t|时间)(?=$|[\s_/(\[])(.*)$/i);
  if(match){need(ti<0,"Multiple time columns.");ti=i;let s=match[2].replace(/^\s*[_/]\s*/,'').trim();if(s)tu=unit(s,times)}
  else {idx.push(i);let a=label.match(/^([\p{L}\d.-]+)(?:[\s_/:]*([\[(].+[\])])|[\s_/:]+(\S+))?$/u);
   need(a,"Use simple channel labels with [V] or [mV].");let s=a[2]||a[3]||(/^[a-zA-Zμµ]?[vV]$/.test(label)?label:'');vu.push(s?unit(s,volts):'')}
 });
 need(ti>=0,"Time column missing.");
 let rows=lines.map(line=>{const f=fields(line,delim);need(f.length===h.length,"CSV column count changed.");return f});
 let r=rows[0];const absent=t=>missingTime&&/^(?:|na|n\/a|nan|null|--)$/i.test(t);
 if((!absent(r[ti])&&r[ti]&&!Number.isFinite(Number(r[ti])))||(!r[ti]&&idx.some(i=>Object.hasOwn(volts,norm(r[i]))))){
  if(r[ti]){let u=unit(r[ti],times);need(!tu||tu===u,"Conflicting time units.");tu=u}
  idx.forEach((i,j)=>{if(r[i]){let u=unit(r[i],volts);need(!vu[j]||vu[j]===u,"Conflicting voltage units.");vu[j]=u}});
  rows.shift()
 }
 if(!tu&&fallbackT)tu=unit(fallbackT,times);
 need(tu,"Missing time unit. Confirm an unlabelled time scale.");
 return idx.map((i,j)=>{const v=vu[j]||(fallbackV&&unit(fallbackV,volts));need(v,"Missing voltage unit. Confirm an unlabelled voltage scale.");
 return validate(rows.map(f=>absent(f[ti])?[null,null]:[num(f[ti])*times[tu],allow&&/^(?:|na|n\/a|nan|null|--)$/i.test(f[i])?null:num(f[i])*volts[v]]),allow,missingTime)})
}
function interp(p,t,gap=0){
 if(!p.length)return null;
 if(p.hasUndated){
  let last=null;
  for(const row of p){
   if(row[0]===null){last=null;continue}
   if(row[0]===t)return row[1];
   if(row[0]>t)return last?interp([last,row],t,gap):null;
   last=row
  }
  return null
 }
 if(t<p[0][0]||t>p.at(-1)[0])return null;
 let lo=0,hi=p.length-1;while(hi-lo>1){let k=(hi+lo)>>1;if(p[k][0]<=t)lo=k;else hi=k}
 const [x,y]=p[lo],[u,v]=p[hi];if(t===x)return y;if(t===u)return v;if(y===null||v===null||gap&&u-x>gap)return null;return y+(v-y)*(t-x)/(u-x)
}
function spacing(p){return median(p.slice(1).map((q,i)=>q[0]-p[i][0]))}
function sampling(p){
 need(p.length>=2,"Too few timestamps.");
 const dt=p.slice(1).map(([t],i)=>t-p[i][0]),h=median(dt);
 need(Number.isFinite(1/h)&&h>0,"Invalid time spacing.");
 const shortest=min(...dt),longest=max(...dt),jitter=100*sqrt(mean(dt.map(d=>(d/h-1)**2)));
 return {fs:1/h,h,shortest,longest,jitter,irregular:shortest<.55*h||longest>1.5*h}
}
function capture(p,gap=0){
 const points=[],gaps=new Set();let pending=false;
 for(const row of p){
  if(row[1]===null){pending=true;continue}
  if(pending||gap&&points.length&&row[0]-points.at(-1)[0]>gap)gaps.add(points.length);
  points.push(row);pending=false
 }
 return {points,gaps,missing:p.length-points.length,trailing:pending}
}
function complete(p,gap=0){
 const c=capture(p,gap);
 need(!c.missing&&!c.gaps.size,"Missing voltage or time gap. Select a continuous record.");
 return p
}
function checkGrid(p){
 complete(p);
 let h=spacing(p);need(p.slice(1).every(([t],i)=>t-p[i][0]>=.55*h&&t-p[i][0]<=1.5*h),"Sampling gap or excessive jitter. Inspect the source CSV.");return h
}
// Equivalent resistance and sample grid from the original probe model.
function probe([vin,rs,rl,cl,rp,cp]){
 need([vin,rs,rl].every(x=>x>0&&x<=1e9)&&rp>0&&(rp<=1e9||rp===Infinity)&&[cl,cp].every(x=>x>=0&&x<=1e9),"Use positive V and R, and non-negative C.");
 let models=[false,true].map(on=>{let req=1/(1/(rs*1e3)+1/(rl*1e6)+(on?1/(rp*1e6):0));
 return {final:vin*req/(rs*1e3),tau:req*(cl+(on?cp:0))*1e-12}});
 need(models.every(m=>Number.isFinite(m.final)&&m.final>0&&Number.isFinite(m.tau)&&m.tau>=0),"Values outside model range.");
 let ts=new Set([0]);for(let m of models)for(let i=1;i<=400;i++)ts.add(m.tau*(i/50));
 if(ts.size===1)ts.add(1e-6);
 if(!models[0].tau){ts.add(-max(...ts)/10);ts.add(-min(...[...ts].filter(x=>x>0)))}
 const grid=[...ts].sort((a,b)=>a-b);
 return {models,pair:models.map(m=>validate(grid.map(t=>[t,t<0?0:m.tau?-m.final*Math.expm1(-t/m.tau):m.final])))}
}
function step(input,t0,gap=0,baseline=null){
 const {points:p,gaps,trailing}=capture(input,gap);
 if(p.length<2||p[0][0]>t0||t0>=p.at(-1)[0])return {status:"trigger_outside"};
 const pre=p.filter(r=>r[0]<t0).map(r=>r[1]),base=baseline??(pre.length?median(pre):p[0][1]),end=p.at(-1)[0],dur=end-t0;
 const tail=p.filter(r=>r[0]>=end-.2*dur),n=tail.length;
 if(trailing||n<6||tail.at(-1)[0]-tail[0][0]<.15*dur)return {status:"insufficient_tail",base,tailN:n};
 const final=mean(tail.map(r=>r[1])),tm=mean(tail.map(r=>r[0]));
 const slope=sum(tail.map(([t,y])=>(t-tm)*(y-final)))/sum(tail.map(([t])=>(t-tm)**2));
 const sigma=sqrt(sum(tail.map(([t,y])=>(y-final-slope*(t-tm))**2))/(n-2)),drift=abs(slope*(tail.at(-1)[0]-tail[0][0])),amp=final-base;
 const stats={base,tailMean:final,tailDrift:slope*(tail.at(-1)[0]-tail[0][0]),tailN:n,sigma};
 if([...gaps].some(i=>i>p.length-n))return {...stats,status:"tail_gap"};
 if(gaps.has(0)&&!pre.length&&t0===p[0][0])return {...stats,status:"missing_start"};
 if(abs(amp)<=max(6*sigma,1e-15))return {...stats,status:"no_clear_step"};
 if(drift>.005*abs(amp))return {...stats,status:"unsettled_drift"};
 const q=p.map(([t,v])=>[t-t0,(v-base)/amp]);
 function crossing(i,z){let [x,y]=q[i-1],[u,v]=q[i];return x+(u-x)*(z-y)/(v-y)}
 function first(z){
  for(let i=0;i<q.length;i++){
   if(q[i][0]<0)continue;
   if(gaps.has(i))return null;
   if(q[i][1]>=z)return i&&q[i-1][1]<z&&crossing(i,z)>=0?crossing(i,z):null
  }
  return null
 }
 const t10=first(.1),t90=first(.9),rise=t10===null||t90===null?null:t90-t10;
 const active=[...gaps].filter(i=>q[i][0]>=0),peak=max(...q.filter(r=>r[0]>=0).map(r=>r[1]))-1;
 const last=q.findLastIndex(([t,y])=>t>=0&&(y<.98||y>1.02));
 let settle=null;
 if(last>=0&&p.length-last>=6&&!active.some(i=>i>last)){
  const t=crossing(last+1,q[last][1]<.98?.98:1.02);if(t<=.9*dur)settle=t
 }
 const k=[[120,1.981],[60,2.001],[30,2.043],[20,2.087],[10,2.229],[5,2.571],[4,2.777]].find(([df])=>n-2>=df)[1];
 const status=[gaps.size&&"gaps",rise===null&&"rise_unknown",settle===null&&"settling_unconfirmed"].filter(Boolean).join("|")||"ok";
 return {...stats,peak:100*max(0,peak),status,base,final,t10,t90,rise,settle,tail95:k*sigma/sqrt(n),overshoot:active.length?null:peak>(drift+3*sigma)/abs(amp)?100*peak:0,sigma}
}
// Local Pearson peaks, affine drift and independent re-windowing.
function estimate(a,b,limit,count){
 complete(a);complete(b);
 let ha=spacing(a),hb=spacing(b),h=max(ha,hb),rad=max(3,Math.ceil(limit/h));
 need(limit>0&&rad<=2000,"Search range must be positive and within 2000 sample intervals.");
 let d=limit/rad,L=max(a[0][0],b[0][0]+limit),R=min(a.at(-1)[0],b.at(-1)[0]-limit);
 const holes=(p,h)=>p.slice(1).flatMap(([t],i)=>t-p[i][0]>4*h?[[p[i][0],t]]:[]);
 const ga=holes(a,ha),gb=holes(b,hb),audit=[];
 let width=(R-L)/count,n=min(1024,Math.floor(width/d)),rows=[];
 need(width>=max(32*h,2*limit),"Calibration segment too short.");
 for(let k=0;k<count;k++){
  let center=L+(k+.5)*width,start=center-(n-1)*d/2;
  const record={elapsed:center-a[0][0],status:"gap"};
  audit.push(record);
  const end=start+(n-1)*d;
  if(ga.some(([x,y])=>x<end&&y>start)||gb.some(([x,y])=>x<end+limit&&y>start-limit))continue;
  let tt=Array.from({length:n},(_,i)=>start+i*d),x=tt.map(t=>interp(a,t)),avg=mean(x);
  x=x.map(v=>v-avg);let xx=sum(x.map(v=>v*v));
  if(!xx){record.status="flat";continue}
  let grid=Array.from({length:n+2*rad},(_,j)=>interp(b,start+(j-rad)*d));
  function corr(y,off=0){
   let sy=0,sq=0,xy=0;
   const base=y[off];
   for(let j=0;j<n;j++){let z=y[j+off]-base;sy+=z;sq+=z*z;xy+=z*x[j]}
   return xy/sqrt(xx*(sq-sy*sy/n))||-1
  }
  let c=Array.from({length:2*rad+1},(_,i)=>corr(grid,i)),m=max(...c),i=c.indexOf(m);
  const rivals=c.filter((y,j)=>abs(j-i)>1&&y>=(c[j-1]??-1)&&y>=(c[j+1]??-1));
  record.peak=m;record.rival=rivals.length?max(...rivals):null;
  record.status=m<.75?"weak":!i||i===2*rad?"boundary":rivals.length&&m-record.rival<.055?"ambiguous":m-max(c[0],c.at(-1))<.02?"broad_peak":"ok";
  if(record.status!=="ok")continue;
  let l=(i-rad-1)*d,r=l+2*d;
  const score=z=>corr(tt.map(t=>interp(b,t+z)));
  const phi=(sqrt(5)-1)/2;
  let u=r-phi*(r-l),v=l+phi*(r-l),fu=score(u),fv=score(v);
  for(let j=0;j<16;j++){
   if(fu<fv){l=u;u=v;fu=fv;v=l+phi*(r-l);fv=score(v)}
   else{r=v;v=u;fv=fu;u=r-phi*(r-l);fu=score(u)}
  }
  record.lag=fu>=fv?u:v;record.peak=max(fu,fv);rows.push([record.elapsed,record.lag])
 }
 const valid=()=>need(rows.length>=max(5,Math.ceil(count*.6))&&rows.at(-1)[0]-rows[0][0]>=.55*(R-L),"Weak or periodic calibration. Use shared non-repeating data.");
 valid();let slopes=rows.flatMap(([x,y],i)=>rows.slice(0,i).map(([t,v])=>(y-v)/(x-t))),seed=median(slopes);
 let offsets=rows.map(([x,y])=>y-seed*x),mid=median(offsets),cut=max(.04*h,6.672*median(offsets.map(o=>abs(o-mid))));
 rows=rows.filter((_,i)=>abs(offsets[i]-mid)<=cut);valid();
 let mx=mean(rows.map(r=>r[0])),my=mean(rows.map(r=>r[1]));
 let rate=sum(rows.map(([x,y])=>(x-mx)*(y-my)))/sum(rows.map(([x])=>(x-mx)**2)),delay=my-rate*mx;
 let errs=rows.map(([x,y])=>abs(y-delay-rate*x));
 need(abs(delay)<limit&&abs(delay+rate*(a.at(-1)[0]-a[0][0]))<limit&&rate>-1&&max(...errs)<.4*h&&sqrt(mean(errs.map(x=>x*x)))<.15*h,"Unstable delay or search boundary.");
 for(const r of audit)if(r.status==="ok"){
  if(!rows.some(([x])=>x===r.elapsed))r.status="outlier";
  r.residual=r.lag-delay-rate*r.elapsed
 }
 return {delay,rate,rows,h,audit}
}
function align(pair,end,limit,count=12){
 need(pair.length===2,"Clock correction requires two channels.");
 need(Number.isInteger(count)&&count>=5&&count<=100,"Choose 5–100 whole windows.");
 const verify=count===5?6:count-1;
 let [a,b]=pair.map(p=>p.filter(r=>r[0]<end));
 need(min(a.length,b.length)>128,"Not enough calibration samples.");
 let fit=estimate(a,b,limit,count),t0=a[0][0];
 let fixed=validate(pair[1].map(([t,v])=>[t0+(t-t0-fit.delay)/(1+fit.rate),v]));
 let check=estimate(a,fixed.slice(0,b.length),limit,verify),rms=sqrt(mean(check.rows.map(r=>r[1]**2)));
 need(rms<=.2*fit.h,"Residual delay too large.");
 return {pair:[pair[0],fixed],delay:fit.delay,ppm:fit.rate*1e6,rms,count,verify,audit:[fit.audit,check.audit],rows:fit.rows,check:check.rows}
}
// Single-mode variable projection on original timestamps. FFT only seeds the search.
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
function solve(cols,rhs){
 let m=cols.map((c,i)=>[...cols.map(d=>dot(c,d)),rhs[i]]);
 for(let i=0;i<m.length;i++){
  let j=i;for(let k=i+1;k<m.length;k++)if(abs(m[k][i])>abs(m[j][i]))j=k;
  [m[i],m[j]]=[m[j],m[i]];let z=m[i][i];need(abs(z)>1e-13,"Singular ring fit.");
  m[i]=m[i].map(x=>x/z);
  for(let k=0;k<m.length;k++)if(k!==i)m[k]=m[k].map((v,l)=>v-m[k][i]*m[i][l])
 }
 return m.map(r=>r.at(-1))
}
function fftPeak(y){
 let n=1;while(n<4*y.length)n*=2;
 let a=new Float64Array(n),b=new Float64Array(n);a.set(y);
 for(let i=1,j=0;i<n;i++){let k=n>>1;while(j&k){j^=k;k>>=1}j^=k;if(i<j)[a[i],a[j]]=[a[j],a[i]]}
 for(let h=1;h<n;h*=2)for(let j=0;j<h;j++){
  let c=cos(-PI*j/h),s=sin(-PI*j/h);
  for(let i=j;i<n;i+=2*h){let x=c*a[i+h]-s*b[i+h],z=s*a[i+h]+c*b[i+h];a[i+h]=a[i]-x;b[i+h]=b[i]-z;a[i]+=x;b[i]+=z}
 }
 let m=0,k=0;for(let i=1;i<=n/2;i++){let v=a[i]**2+b[i]**2;if(v>m){m=v;k=i}}
 return k*(y.length-1)/n
}
function ring(p,diag={}){
 const n=p.length;need(n>=32,"Select at least 32 ring samples.");
 complete(p);
 const grid=sampling(p),h=grid.h,span=p.at(-1)[0]-p[0][0],u=p.map(r=>(r[0]-p[0][0])/span),avg=mean(p.map(r=>r[1])),scale=max(...p.map(r=>abs(r[1]-avg)));
 need(scale>0,"No oscillation.");const y=p.map(r=>(r[1]-avg)/scale),one=u.map(()=>1);
 let trend=solve([one,u],[sum(y),dot(y,u)]),raw=y.map((v,i)=>v-trend[0]-trend[1]*u[i]),energy=dot(raw,raw);
 need(energy>n*1e-20,"No oscillation.");
 // Spectrum on a uniform grid, least squares on the measured times.
 const samples=u.map((x,i)=>[x,raw[i]]);
 let f=fftPeak(u.map((_,i)=>interp(samples,i/(n-1))));diag.seed=f/span;need(f>=2,"Too few cycles.");need(f*h/span<.4,"Alias risk.");
 function trial(f,d){
  const c=u.map(t=>exp(-d*t)*cos(TAU*f*t)),s=u.map(t=>exp(-d*t)*sin(TAU*f*t)),cols=[one,u,c,s];
  const [a,b,x,z]=solve(cols,cols.map(col=>dot(col,y)));
  const res=y.map((v,i)=>v-a-b*u[i]-x*c[i]-z*s[i]);
  cols.push(u.map((t,i)=>TAU*t*(z*c[i]-x*s[i])),u.map((t,i)=>-t*(x*c[i]+z*s[i])));
  return {f,d,res,cols,a,b,x,z,sse:dot(res,res)}
 }
 let r=[0,3,12,40].map(d=>trial(f,d)).sort((a,b)=>a.sse-b.sse)[0];
 for(let j=0;j<26;j++){
  let delta=solve(r.cols,r.cols.map(c=>dot(c,r.res))),improved=false;
  for(let k=1;k<=2048;k*=2){
   let a=max(.1,r.f+delta[4]/k),b=max(0,r.d+delta[5]/k);
   if(abs(a-r.f)+abs(b-r.d)<1e-9)break;
   let q=trial(a,b);if(q.sse<r.sse){r=q;improved=true;break}
  }
  if(!improved)break
 }
 const d=r.d;f=r.f;const freq=f/span,alpha=d/span,decrement=d/f,Q=Math.hypot(.5,PI/decrement);
 function margin(x,z){let g=[0,0,0,0,x,z];return 1.96*sqrt(max(0,r.sse/(n-6)*dot(g,solve(r.cols,g))))}
 let hf=margin(1,0),hd=margin(0,1),hl=margin(-decrement/f,1/f);
 diag.r2=1-r.sse/energy;
 need((f+hf)*h/span<.4&&grid.longest*(f+hf)/span<.5,"Alias risk from sample rate or longest interval.");
 need(f>=max(3,d),"Too few cycles.");
 need(r.sse<=.45*energy&&hf<=.1*f,"Poor fit.");
 need(d>max(.01,hd)&&decrement>hl,"Decay unresolved.");
 return {...grid,status:"ok",seed:diag.seed,offset:avg+scale*r.a,drift:scale*r.b/span,amplitude:scale*Math.hypot(r.x,r.z),phase:Math.atan2(-r.z,r.x),delta95:hl,underSampled:freq*h>.25,r2:1-r.sse/energy,freq,alpha,decrement,Q,rmse:scale*sqrt(r.sse/n),hz95:hf/span,alpha95:hd/span,
  q95:[Math.hypot(.5,PI/(decrement+hl)),Math.hypot(.5,PI/(decrement-hl))],
  residual:p.map(([t],i)=>[t,r.res[i]*scale]),fitted:p.map(([t,v],i)=>[t,v-r.res[i]*scale])}
}
function kit(pair,opt){
 const {trigger:t,quiet:q,duration:d,limit:l}=opt;
 need(pair.length===2,"Kit needs exactly two channels.");let [a,b]=pair,h=checkGrid(a);checkGrid(b);
 need(a.length===b.length&&a.every((r,i)=>b[i][0]===r[0]),"Kit needs shared timestamps.");
 need(q>=max(2*l,40*h)&&d>=32*h&&t+d<=a.at(-1)[0]&&t-q-l-a[0][0]>=d+q+l,"Check preamble, quiet time and fit window.");
 let fit=align(pair,t-q-l,l,opt.windows);
 need(abs(fit.delay+fit.ppm*1e-6*(a.at(-1)[0]-a[0][0]))<l,"Extrapolated delay exceeds bound.");
 let steps=[],rings=[];
 for(let p of fit.pair){
  let block=p.filter(r=>r[0]>=t-q/2),pre=block.filter(r=>r[0]<t).map(r=>r[1]);
  let e=step(block,t);need(e.status==='ok'&&block.at(-1)[0]>=t+d-h&&pre.length>=10&&max(...pre)-min(...pre)<=.08*abs(e.final-e.base)&&e.rise>=2*h,"Baseline not quiet or edge undersampled.");
  steps.push({...e,trigger:t});rings.push(ring(p.filter(r=>r[0]>=t&&r[0]<=t+d)))
 }
 need(!rings.some(r=>r.underSampled),"Kit requires four samples per cycle.");
 return {...fit,steps,rings}
}
function compare(rings){
 rings=rings.filter(x=>x.freq!=null);
 if(rings.length<2)return {status:"insufficient_valid_captures"};
 const rates=rings.map(r=>r.fs);
 if(rates.length<2||max(...rates)/min(...rates)<1.05)return {status:"rates_too_similar"};
 const out={status:"consistent"};
 for(const key of ["freq","alpha","Q"]){
  const x=rings.map(r=>r[key]);
  const tolerance=max(key==="freq"?.01:.05,...rings.map(r=>1.5*(key==="Q"?r.q95[1]-r.q95[0]:2*r[key==="freq"?"hz95":"alpha95"])/r[key]));
  out[key]=(max(...x)-min(...x))/median(x);
  if(out[key]>tolerance)out.status="possible_alias_or_source_change"
 }
 return out
}
function diagnose(p,gap=0){
 const info={},timed=p.filter(r=>r[0]!=null);
 try{return ring(complete(p,gap),info)}
 catch(err){
  const reason=[[/Alias/,"alias_risk"],[/32 ring/,"too_short"],[/No oscillation/,"no_oscillation"],[/cycles/,"too_few_cycles"],[/Poor fit/,"poor_fit"],[/Decay/,"decay_unresolved"],[/Missing/,"gap"],[/Singular/,"ill_conditioned"]].find(([re])=>re.test(err.message));
  if(!reason)throw err;
  return {...(timed.length>=2?sampling(timed):{}),...info,status:reason[1],message:err.message,fitted:[],residual:[]}
 }
}
function reference(p,x,t0,ref){
 if(!ref)return x;
 const [target,tau]=ref;
 need(target!==x.base,"RC final must differ from the baseline.");
 if(x.base==null)return x;
 const theory=p.map(([t,v])=>v==null?[t,null]:[t,x.base+(target-x.base)*(-Math.expm1(-max(0,t-t0)/tau))]);
 const errors=theory.map(([,v],i)=>v==null?null:p[i][1]-v).filter(Number.isFinite);
 const out={...x,theory,target,tau,rmse:sqrt(mean(errors.map(y=>y*y))),worst:max(...errors.map(abs)),rcRise:Math.log(9)*tau,rcSettle:Math.log(50)*tau};
 for(const [k,r] of [["final",target],["rise",out.rcRise],["settle",out.rcSettle],["overshoot",0]])out[k+"Error"]=x[k]==null?null:x[k]-r;
 return out
}
function ee(p){
 const str=s=>typeof s==="string"&&s.trim()===s&&s.length>0&&!/[\/\\@\x00-\x1f]/.test(s);
 const keys=(o,list)=>o&&typeof o==="object"&&Object.keys(o).sort().join()===list;
 need(keys(p,"projectId,records,schema")&&p.schema==="ee-project/1"&&str(p.projectId)&&Array.isArray(p.records)&&p.records.length<=5000,"Invalid project or record count.");
 const ids=new Set();
 for(let r of p.records){
  need(keys(r,"id,kind,source,unit,value")&&[r.id,r.kind,r.source].every(str)&&typeof r.unit==="string"&&r.unit.trim()&&Number.isFinite(r.value)&&!ids.has(r.id),"Invalid EE record, duplicate ID or missing unit.");ids.add(r.id)
 }
 need(new Blob([JSON.stringify(p)]).size<=1048576,"Project exceeds 1 MiB.");return p
}
return {reference,diagnose,capture,complete,sampling,compare,num,need,parse,validate,interp,probe,step,align,ring,kit,ee}
})();
if(typeof module!=="undefined")module.exports=engine;
