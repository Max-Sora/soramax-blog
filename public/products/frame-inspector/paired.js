"use strict";
const routePlan={warmup:[1,100],entry:[101,600],market:[701,600],exit:[1301,600]};
const statsNames={p95_ms:"P95 ms",p99_ms:"P99 ms",stall_ms:"卡顿 ms",longest_ms:"最长卡顿 ms",episodes:"卡顿次数"};
// Same MT19937 integer seed and randrange rejection rule as the reference bootstrap.
function batchSampler(n){
 const a=new Uint32Array(624);
 a[0]=19650218;
 const mix=x=>x^(x>>>30);
 for(let i=1;i<624;i++)a[i]=Math.imul(mix(a[i-1]),1812433253)+i;
 let i=1;
 for(let j=0;j<1247;j++){
  a[i]=(a[i]^Math.imul(mix(a[i-1]),j<624?1664525:1566083941))+(j<624?4217:-i);
  if(++i===624){a[0]=a[623];i=1}
 }
 a[0]=0x80000000;
 let pos=0;
 function next(){
  if(!pos)for(let k=0;k<624;k++){
   const v=(a[k]&0x80000000)|(a[(k+1)%624]&0x7fffffff);
   a[k]=a[(k+397)%624]^(v>>>1)^((v&1)?0x9908b0df:0);
  }
  let y=a[pos];pos=(pos+1)%624;
  y^=y>>>11;y^=(y<<7)&0x9d2c5680;y^=(y<<15)&0xefc60000;y^=y>>>18;
  return y>>>Math.clz32(n);
 }
 return ()=>{let v;do{v=next()}while(v>=n);return v};
}
function routeStats(parts){
 let episodes=0,total=0,longest=0;
 for(const part of parts){
  let streak=0;
  for(const us of part){
   if(us*30>=1e6){if(!streak)episodes++;total+=us;streak+=us;longest=Math.max(longest,streak)}
   else streak=0;
  }
 }
 const a=parts.flat().sort((x,y)=>x-y);
 const at=p=>a[Math.ceil(a.length*p/100)-1]/1000;
 return {p95_ms:at(95),p99_ms:at(99),stall_ms:total/1000,longest_ms:longest/1000,episodes};
}
function groupStats(pairs){
 const m=new Map(),mean=a=>a.reduce((x,y)=>x+y,0)/a.length,round=x=>+x.toFixed(6);
 for(const r of pairs){if(!m.has(r.batch))m.set(r.batch,[]);m.get(r.batch).push(r)}
 const n=m.size,summary={},batches=[];
 if(!n)return {summary,batches};
 const pick=batchSampler(n);
 const draws=n<6?[]:Array.from({length:2000},()=>Array.from({length:n},pick));
 for(const [batch,rows] of m){
  const r={batch,pairs:rows.length,A:{},B:{},delta:{}};
  for(const k in statsNames){
   for(const arm of ["A","B"])r[arm][k]=mean(rows.map(x=>x[arm][k]));
   r.delta[k]=round(r.B[k]-r.A[k]);
  }
  batches.push(r);
 }
 for(const k in statsNames){
  const diff=batches.map(r=>r.delta[k]);
  const sims=draws.map(row=>mean(row.map(i=>diff[i]))).sort((a,b)=>a-b);
  summary[k]={A:round(mean(batches.map(r=>r.A[k]))),B:round(mean(batches.map(r=>r.B[k]))),
   delta:round(mean(diff)),ci95:n<6?null:[round(sims[49]),round(sims[1949])],
   improved:diff.filter(x=>x<0).length,worse:diff.filter(x=>x>0).length};
 }
 return {summary,batches};
}
function preparePairs(x){
 ensure(x?.source==="synthetic"&&x.route==="ring-v1"&&Array.isArray(x.runs)&&x.runs.length>0&&x.runs.length<=160,"只接受合成 ring-v1 路线的 1–160 次运行");
 const token=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,24}$/.test(v);
 const runs=x.runs.map(r=>{
  ensure(r&&token(r.batch)&&Number.isSafeInteger(r.repeat)&&r.repeat>=1&&["A","B"].includes(r.side)&&Array.isArray(r.sections)&&r.sections.length<=8,"批次、重复编号或运行结构不合法");
  const sections=r.sections.map(z=>{
   ensure(z&&Array.isArray(z.us)&&z.us.length<=2000&&z.us.every(v=>v===null||Number.isSafeInteger(v)),"分段微秒数组无效");
   return {id:Object.hasOwn(routePlan,z.id)&&typeof z.id==="string"?z.id:"invalid",warmup:typeof z.warmup==="boolean"?z.warmup:null,
    first:Number.isSafeInteger(z.first)?z.first:null,lost:Number.isSafeInteger(z.lost)?z.lost:null,us:z.us};
  });
  return {batch:r.batch,repeat:r.repeat,side:r.side,route:r.route==="ring-v1"?r.route:"invalid",clock:r.clock==="sim-duration-us"?r.clock:"invalid",sections};
 });
 return {source:"synthetic",route:"ring-v1",runs};
}
function pairedReport(x){
 const input=preparePairs(x),groups=new Map(),scopes={};
 for(const r of input.runs){
  const id=r.batch+":"+r.repeat;
  if(!groups.has(id))groups.set(id,{batch:r.batch,repeat:r.repeat,A:[],B:[]});
  groups.get(id)[r.side].push(r);
 }
 const sorted=[...groups.values()].sort((x,y)=>x.batch<y.batch?-1:x.batch>y.batch?1:x.repeat-y.repeat);
 for(const scope of ["route","entry","market","exit","warmup"]){
  const parts=scope==="route"?["entry","market","exit"]:[scope];
  const pairs=[],excluded=[];
  for(const g of sorted){
   const {batch,repeat}=g,notes=[],p={batch,repeat};
   for(const arm of ["A","B"]){
    const rows=g[arm],bad=s=>notes.push(arm+" "+s);
    if(rows.length!==1){bad(rows.length?"重复运行":"缺少配对运行");continue}
    const r=rows[0],ids=r.sections.map(s=>s.id);
    if(r.route!==input.route)bad("路线不一致");
    if(r.clock!=="sim-duration-us")bad("计时时基或单位不一致");
    if(ids.join()!==Object.keys(routePlan).filter(k=>ids.includes(k)).join())bad("区段错序、重复或未定义");
    if(r.sections.some(s=>s.warmup!==(s.id==="warmup")))bad("预热边界不可信");
    const m=Object.fromEntries(r.sections.map(s=>[s.id,s]));
    for(const key of new Set(["warmup",...parts])){
     const s=m[key],[start,n]=routePlan[key];
     if(!s)bad(key+" 缺少区段");
     else if(s.first!==start)bad(key+" 路线标记偏移");
     else if(s.us.length!==n)bad(key+" 帧数不符");
     else if(s.lost!==0||s.us.includes(null))bad(key+" 丢帧或采样缺失");
     else if(s.us.some(v=>v<=0||v>60000000))bad(key+" 帧时长无效");
    }
    if(!notes.length)p[arm]=routeStats(parts.map(k=>m[k].us));
   }
   if(notes.length)excluded.push({batch,repeat,reasons:notes});else pairs.push(p);
  }
  const {summary,batches}=groupStats(pairs),n=batches.length,v=summary.p99_ms;
  const status=n<6?"不可比较":excluded.length?"样本不完整":
   v.ci95[1]<0&&v.improved/n>=.8?(summary.p95_ms.delta>0||summary.stall_ms.delta>0?"指标分歧":"一致改善"):
   v.ci95[0]>0&&v.worse/n>=.8?"一致退化":!v.improved&&!v.worse?"未观察到差异":"方向不确定";
  scopes[scope]={pairs,excluded,batches,summary,status};
 }
 const labels=["entry","market","exit"].map(k=>scopes[k].status);
 if(labels.includes("一致改善")&&labels.includes("一致退化"))scopes.route.status="区段分歧";
 return {schema:"paired-review/1",input,scopes};
}
