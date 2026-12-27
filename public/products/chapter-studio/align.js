'use strict'
// Monotone pair / delete / insert model. All times in milliseconds.
globalThis.PulseAlign=(()=>{
 const {sqrt,exp,log,min,max,abs}=Math
 function sum(a,b,c){
  const t=max(a,b,c)
  return t+log(exp(a-t)+exp(b-t)+exp(c-t))
 }
 function solve(hits,marks,jitter){
  const n=hits.length,m=marks.length,w=m+1,size=(n+1)*w
  if(size>500000)throw Error('对账矩阵超过 50 万格')
  const f=new Float64Array(size),b=new Float64Array(size),best=new Float64Array(size)
  const cost=new Float64Array(size),path=new Uint8Array(size)
  const gap=4,inf=Infinity
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
   const k=i*w+j
   if(!k)continue
   const h=hits[i-1],v=marks[j-1]
   const ok=h&&v&&['label','by'].every(x=>!v[x]||!h[x]||h[x]===v[x])
   cost[k]=ok ? .5*max(0,v.low-h.pred,h.pred-v.high)**2/(jitter**2+h.sync_sd**2+v.sigma**2):inf
   const x=i&&j?best[k-w-1]+cost[k]:inf,y=i?best[k-w]+gap:inf,z=j?best[k-1]+gap:inf
   best[k]=min(x,y,z)
   path[k]=best[k]===x?0:best[k]===y?1:2
   f[k]=sum(i&&j?f[k-w-1]-cost[k]:-inf,i?f[k-w]-gap:-inf,j?f[k-1]-gap:-inf)
  }
  for(let i=n;i>=0;i--)for(let j=m;j>=0;j--){
   const k=i*w+j
   if(k<size-1)b[k]=sum(i<n?b[k+w]-gap:-inf,j<m?b[k+1]-gap:-inf,i<n&&j<m?b[k+w+1]-cost[k+w+1]:-inf)
  }
  // Sum over all paired edges of one event. Equal tails conditional on a pair.
  function posterior(i){
   const weights=[]
   let mass=0
   for(let j=1;j<=m;j++){
    const k=i*w+j
    mass+=exp(min(0,f[k-w-1]-cost[k]+b[k]-f[size-1]))
    weights.push(mass)
   }
   const q=p=>marks[weights.findIndex(v=>v>=mass*p)].center-hits[i-1].pred
   return {paired:min(1,mass),conditional95_ms:mass>1e-14?[q(.025),q(.975)]:null}
  }
  const out=[]
  for(let i=n,j=m;i||j;){
   const k=i*w+j,kind=path[k],a=i-(kind!==2),d=j-(kind!==1)
   const prob=exp(min(0,f[a*w+d]-(kind?gap:cost[k])+b[k]-f[size-1]))
   out.push([a<i?hits[a]:null,d<j?marks[d]:null,prob,a<i?posterior(i):null])
   i=a;j=d
  }
  return out.reverse()
 }
 function align(engine,video,axis){
  const {anchors,segments,jitter_ms:jitter}=video
  const hits=[]
  for(const act of engine.local)for(const h of act.hits){
   hits.push({id:h.hitId,action:act.actionId,at:h.at,by:h.by,label:h.label,value:h.value,
    mult:h.mult??null,...('replay_flag' in h?{replay_flag:h.replay_flag}:{}),estimated:h.estimated??null,source_index:hits.length})
  }
  const slopes=anchors.slice(1).map((v,i)=>(v.video_ms-anchors[i].video_ms)/(v.engine_ms-anchors[i].engine_ms))
  hits.sort((a,b)=>a.at-b.at).forEach((h,i)=>{
   h.index=i+1
   if(anchors.length<2){
    const a=anchors[0]
    h.pred=a?h.at+a.video_ms-a.engine_ms:h.at
    h.sync_sd=a?.sigma_ms??0;h.caution=a?'仅偏移':'未校时'
   }else{
    const k=max(0,min(anchors.length-2,anchors.findLastIndex(a=>a.engine_ms<=h.at)))
    const a=anchors[k],b=anchors[k+1],t=(h.at-a.engine_ms)/(b.engine_ms-a.engine_ms)
    h.pred=a.video_ms+t*(b.video_ms-a.video_ms)
    h.sync_sd=sqrt(((1-t)*a.sigma_ms)**2+(t*b.sigma_ms)**2)
    h.caution=h.at<anchors[0].engine_ms||h.at>anchors.at(-1).engine_ms?'锚点外推':null
   }
   if(!Number.isFinite(h.pred)||abs(h.pred)>=1e12||!Number.isFinite(h.sync_sd))throw Error('校时越界')
  })
  const marks=video.marks.map(({frame,id,sigma_ms,...tags})=>{
   const {low,high}=axis.interval(frame)
   return {id,frame,low,high,center:(low+high)/2,segment:segments.findLastIndex(s=>s.first<=frame)+1,sigma:sigma_ms??0,...tags}
  })
  const counts={match:0,missing:0,extra:0,timing:0},posterior=[]
  const rows=solve(hits,marks,jitter).map(([h,v,prob,p],i)=>{
   if(h)posterior.push({id:h.id,...p})
   let status=!v?'missing':!h?'extra':'match',delta=null,ci=null
   if(h&&v){
    delta=v.center-h.pred
    const margin=(v.high-v.low)/2+1.96*sqrt(h.sync_sd**2+v.sigma**2+jitter**2)
    ci=[delta-margin,delta+margin]
    if(abs(delta)>margin)status='timing'
   }
   counts[status]++
   const flags=[]
   if(status!=='match')flags.push(({missing:'缺标注',extra:'多标注',timing:'时间偏差'})[status])
   if(h?.caution)flags.push(h.caution)
   if(h?.estimated)flags.push('引擎估时')
   if(h?.replay_flag)flags.push('回放原标志位')
   if(v&&marks.some(m=>m!==v&&m.frame===v.frame)||h&&hits.some(x=>x!==h&&x.at===h.at))flags.push('同帧或同刻')
   if(prob<.9)flags.push('映射不唯一')
   if(v&&(v.high-v.low>100||v.sigma>jitter))flags.push('标注范围宽')
   return {step:i+1,status,engine:h,mark:v,delta_ms:delta,interval95_ms:ci,path_support:prob,review:!!flags.length,reasons:flags}
  })
  return {report:{schema:'EF01/1',engine:{sample:engine.sample,format:'interop.local',by:null,label:null},
   video_source:'simulated',evidence:video.evidence??'',jitter_ms:jitter,anchors,segments,slopes,gap_cost:4,counts,
   first_difference:rows.find(r=>r.status!=='match')??null,review_steps:rows.filter(r=>r.review).map(r=>r.step),rows},posterior}
 }
 return {align,solve}
})()
