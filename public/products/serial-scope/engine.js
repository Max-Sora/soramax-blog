// Browser adapter of the UART, segment fit, transport and sparse DMA models.
(function(root){
'use strict'
function check(b,m){if(!b)throw Error(m)}
function keys(obj,list){
 check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>list.split(' ').includes(k)),'对象或字段不支持：'+list)
}
function int(n,min=0,max=1e12){check(Number.isSafeInteger(n)&&n>=min&&n<=max,'需要 '+min+' 至 '+max+' 的整数');return n}
function hex(s){return [...s].map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('')}
function replay(cap,markers=new Set()){
 keys(cap,'chunks offset_us')
 const offset_us=cap.offset_us??{},prev={},events=[],stats={}
 keys(offset_us,'A B');Object.values(offset_us).forEach(n=>int(n,-1e10,1e10))
 check(Array.isArray(cap.chunks)&&cap.chunks.length&&cap.chunks.length<=2048,'需要 1–2048 个采集块')
 let bytes=0
 const chunks=cap.chunks.map((x,id)=>{
  keys(x,'uart t_us hex note')
  const {uart,t_us,hex,note=''}=x
  int(t_us)
  check(['A','B'].includes(uart)&&typeof note==='string'&&note.length<=160&&typeof hex==='string'&&(/^(?:[\da-f]{2})+$/i.test(hex)||hex===''&&markers.has(id)),'块 '+id+' 路号、注释或十六进制无效')
  bytes+=hex.length/2;check(bytes<=65536,'载荷上限 64 KiB')
  const p=prev[uart],t=t_us+(offset_us[uart]||0),sync_us=Math.max(p?.sync_us??t,t)
  const c={id,uart,t_us,sync_us,hex,note,clamped_us:sync_us-t}
  if(p&&t_us<p.t_us)c.rollback={previous_id:p.id,us:p.t_us-t_us}
  return prev[uart]=c
 })
 for(const uart of ['A','B']){
  let raw='',sources=[],byte=0,highest=-1,frames=0,errors=0
  const seen=new Set()
  function emit(){
   if(!raw)return
   check(events.length<2048,'事件数超过 2048')
   const e={uart,sync_us:chunks[sources.at(-1).chunk].sync_us,byte,raw_hex:hex(raw),sources,notes:sources.map(s=>chunks[s.chunk].note).filter(Boolean)}
   const m=/^#(0|[1-9]\d{0,9}):[ -~]+\n$/.exec(raw)
   if(m){
    const sample=+m[1];Object.assign(e,{kind:'frame',sample,text:raw.slice(0,-1)})
    if(seen.has(sample))e.sequence='duplicate';else if(sample<highest)e.sequence='late'
    highest=Math.max(highest,sample);seen.add(sample);frames++
   }else{
    errors++;e.kind='error';e.issues=[]
    const bad=Array.from(raw,(c,i)=>c!=='\n'&&(c<' '||c>'~')?byte+i:null).filter(i=>i!==null)
    if(bad.length){e.illegal_at=bad;e.issues.push('illegal_byte')}
    if(raw[0]!=='#')e.issues.push('noise')
    else if(!raw.endsWith('\n'))e.issues.push('truncated')
    else if(!bad.length)e.issues.push('bad_format')
   }
   events.push(e);byte+=raw.length;raw='';sources=[]
  }
  for(const c of chunks.filter(c=>c.uart===uart))for(let i=0;i<c.hex.length/2;i++){
   const ch=String.fromCharCode(parseInt(c.hex.slice(i*2,i*2+2),16))
   if(ch==='#')emit()
   if(sources.at(-1)?.chunk!==c.id)sources.push({chunk:c.id,start:i,stop:i})
   sources.at(-1).stop++;raw+=ch;if(ch==='\n')emit()
  }
  emit()
  let next=0;const missing=[]
  for(const n of [...seen].sort((x,y)=>x-y)){if(n>next)missing.push([next,n-1]);next=n+1}
  stats[uart]={unique:seen.size,frames,errors,lost:highest+1-seen.size,missing}
 }
 events.sort((a,b)=>a.sync_us-b.sync_us||tie(a,b))
 return {offset_us,chunks,events,stats}
}
const tie=(a,b)=>a.sources.at(-1).chunk-b.sources.at(-1).chunk||a.sources.at(-1).stop-b.sources.at(-1).stop
// Same slope bounds and consensus as clock-calibration/fit.py.
// Rational pairs never leave the computation. All denominators are positive.
const cmp=([a,b],[c,d])=>a*d<b*c?-1:a*d>b*c?1:0
const small=(a,b)=>a<b?a:b,large=(a,b)=>a>b?a:b
const lower=(a,b)=>cmp(a,b)<=0?a:b,upper=(a,b)=>cmp(a,b)>=0?a:b
const floorQ=([a,b])=>a<0n?(a-b+1n)/b:a/b
const ceilQ=([a,b])=>-floorQ([-a,b])
function bounds(dx,dy,w,l,h){
 if(dx===0n)return dy>=-w&&dy<=w?[l,h]:null
 if(dx<0n){dx=-dx;dy=-dy}
 const left=upper(l,[dy-w,dx]),right=lower(h,[dy+w,dx])
 return cmp(left,right)<=0?[left,right]:null
}
function fit(g,c){
 const pts=g.filter(i=>i.ref_us!=null),b=BigInt(c.bound_us)
 const L=[1000000n,BigInt(1e6+c.max_ppm)],H=[1000000n,BigInt(1e6-c.max_ppm)]
 const m={uart:g[0].uart,segment:g[0].segment,first:g[0].id,last:g.at(-1).id,status:'no_anchors',ppm:null,ppm_range:null,accepted:[],rejected:[],unresolved:pts.map(p=>p.id)}
 if(!pts.length)return m
 const x=p=>BigInt(p.unwrapped_us),y=p=>BigInt(p.ref_us)
 let best=[],tie=false
 for(const p of pts){
  const edges=[]
  for(const q of pts){
   const band=bounds(x(q)-x(p),y(q)-y(p)-b,b,L,H)
   if(band)edges.push([band[0],0,q],[band[1],1,q])
  }
  const active=new Set()
  for(const [,end,q] of edges.sort((a,b)=>cmp(a[0],b[0])||a[1]-b[1])){
   if(end){active.delete(q);continue}
   active.add(q)
   if(active.size>best.length){best=[...active];tie=false}
   else if(active.size===best.length&&!best.every(i=>active.has(i)))tie=true
  }
  if(best.length===pts.length)break
 }
 if(tie||2*best.length<=pts.length){m.status=tie?'ambiguous':'no_majority';return m}
 m.unresolved=[]
 for(const p of pts){p.anchor=best.includes(p)?'accepted':'rejected';m[p.anchor].push(p.id)}
 let lo=L,hi=H
 for(const p of best)for(const q of best)if(x(q)>x(p)){
  const band=bounds(x(q)-x(p),y(q)-y(p),2n*b,lo,hi)
  check(band,'同步点无可行区间')
  ;[lo,hi]=band
 }
 const n=BigInt(best.length),sum=f=>best.reduce((v,p)=>v+f(p),0n)
 const sx=sum(x),sy=sum(y)
 const variance=n*sum(p=>x(p)**2n)-sx*sx,cov=n*sum(p=>x(p)*y(p))-sx*sy
 const strong=cmp(lo,L)!==0||cmp(hi,H)!==0||!c.max_ppm
 const [a,d]=upper(lo,lower(hi,variance&&strong?[cov,variance]:[1n,1n]))
 const offsets=best.map(p=>y(p)*d-a*x(p))
 const base=small((offsets.reduce(small)+b*d)*n,large((offsets.reduce(large)-b*d)*n,sy*d-a*sx))
 const den=d*n
 m.intercept_us=Number(base)/Number(den)
 const times=best.map(x),first=times.reduce(small),last=times.reduce(large)
 const distinct=new Set(times).size
 m.status=!variance?'offset_only':!strong?'weak_span':distinct===2?'two_point':'fitted'
 // ppm is display metadata. Do not feed rounded ppm back into time calculations.
 const ppm=([v,w])=>[1000000000000n*(w-v),v]
 m.ppm=variance&&strong?micro(...ppm([a,d]))/1e6:null
 m.ppm_range=[Number(floorQ(ppm(hi)))/1e6,Number(ceilQ(ppm(lo)))/1e6]
 for(const p of g){
  const t=x(p)
  const estimate=base+t*a*n
  p.calibrated_us=micro(estimate,den)
  if(p.ref_us!=null){
   const diff=y(p)*den-estimate
   p.residual_us=Number((Number(diff)/Number(den)).toFixed(6))
  }
  function project(q,delta,[v,w]){return [(y(q)+delta)*w+(t-x(q))*v,w]}
  const left=best.map(q=>project(q,-b,t>=x(q)?lo:hi)).reduce(upper)
  const right=best.map(q=>project(q,b,t>=x(q)?hi:lo)).reduce(lower)
  p.interval_us=[Number(floorQ(left)),Number(ceilQ(right))]
  p.extrapolated=t<first||t>last
 }
 return m
}
function calibrate(replayed,options={}){
 keys(options,'anchors breaks modulus_us bound_us jitter_us max_ppm max_gap_us')
 const r=structuredClone(replayed),c=r.config={anchors:[],breaks:[],modulus_us:{},bound_us:3,jitter_us:2,max_ppm:5000,max_gap_us:null,...options}
 int(c.max_ppm,0,999999);int(c.jitter_us);int(c.bound_us,0,1e7)
 if(c.max_gap_us!==null)int(c.max_gap_us,1)
 keys(c.modulus_us,'A B');Object.values(c.modulus_us).forEach(n=>int(n,2))
 check(Array.isArray(c.anchors)&&c.anchors.length<=128&&Array.isArray(c.breaks)&&c.breaks.length<=2048,'最多 128 个同步点和 2048 个断点')
 for(const i of c.breaks)int(i,0,r.chunks.length-1)
 for(const a of c.anchors){
  keys(a,'chunk ref_us')
  const row=r.chunks[int(a.chunk,0,r.chunks.length-1)]
  check(row.anchor===undefined,'同步点重复');row.ref_us=int(a.ref_us);row.anchor='unresolved'
 }
 r.models=[]
 for(const uart of ['A','B']){
  const groups=[],mod=c.modulus_us[uart]
  let prior,turns=0,last=-Infinity
  for(const p of r.chunks.filter(z=>z.uart===uart)){
   const t=p.t_us
   check(!mod||t<mod,'原始时钟超出计数模数')
   let reason=null
   if(!prior)reason='start'
   else if(c.breaks.includes(p.id))reason='break'
   else if(t<prior.t_us){
    if(mod&&4*prior.t_us>=3*mod&&4*t<=mod){reason='wrap';turns+=mod}
    else reason=prior.t_us-t>c.jitter_us?'reset':'jitter'
   }
   if(c.max_gap_us&&(!reason||reason==='wrap')&&t+turns-prior.unwrapped_us>c.max_gap_us)reason='gap'
   if(['reset','start','break','gap'].includes(reason)){groups.push([]);turns=0}
   Object.assign(p,{transition:reason,segment:groups.length-1,unwrapped_us:t+turns,calibrated_us:t+turns+(r.offset_us[uart]||0),interval_us:null,extrapolated:null})
   groups.at(-1).push(p);prior=p
  }
  for(const g of groups){
   r.models.push(fit(g,c))
   for(const p of g){last=Math.max(last,p.calibrated_us);p.play_us=last;p.play_delay_us=last-p.calibrated_us}
  }
 }
 for(const e of r.events){
  const p=r.chunks[e.sources.at(-1).chunk]
  for(const k of ['segment','t_us','unwrapped_us','calibrated_us','interval_us','play_us'])e[k]=p[k]
  e.cross_segment=e.sources.some(s=>r.chunks[s.chunk].segment!==p.segment)
 }
 r.events.sort((a,b)=>a.play_us-b.play_us||tie(a,b))
 return r
}
function rateOf(rate){
 const [n,d]=ratio(rate)
 return Number(n)/Number(d)
}
function ratio(rate){
 check(typeof rate==='string'||typeof rate==='number','频率必须是数或分数字符串')
 const str=String(rate)
 check(/^\d{1,9}(?:\/\d{1,9}|\.\d{1,18})?$/.test(str),'频率应为正数或分数')
 const [num,den]=str.split('/')
 const n=BigInt(num.replace('.','')), d=den?BigInt(den):10n**BigInt(num.split('.')[1]?.length??0)
 check(d>0n&&1000n*n>=d&&n<=1000000n*d,'采样频率应为 0.001–1000000 Hz')
 return [n,d]
}
// Compare exact integer numerators. Only the exported microsecond is rounded.
function micro(a,n){
 const x=a<0n?-a:a,q=x/n,r=2n*(x%n)
 const v=Number(q+(r>n||r===n&&q%2n?1n:0n))
 check(Number.isSafeInteger(v),'时间超过安全整数范围')
 return a<0n&&v?-v:v
}
function dma(events,s){
 const {size,cost,poll,mode}=s
 const ready=[],reads=[],losses=[]
 let active=null,start,wake=Infinity,published=0,i=0
 while(i<events.length||ready.length||active!==null){
  const w=events[i]?.write_tick??Infinity,end=active===null?Infinity:start+cost,t=Math.min(w,end,wake)
  let same=-1
  if(t===end){
   const ok=ready[0]===active
   if(ok)ready.shift()
   const read={sample:active,start,end,ok}
   reads.push(read);events[active].read=read
   if(ok)events[active].outcome='processed'
   same=Math.floor(active/size);active=null
  }
  if(t===w){
   const old=i-2*size
   if(ready[0]===old){
    ready.shift()
    const loss={tick:t,sample:old,incoming:i};losses.push(loss)
    Object.assign(events[old],{loss,outcome:'overwrite',incoming_id:events[i].id})
   }
   events[i].slot='AB'[Math.floor(i/size)%2]+'['+(i%size)+']'
   i++
   if(i%size===0||i===events.length)while(published<i)ready.push(published++)
  }
  wake=Infinity
  if(active===null&&ready.length){
   if(mode==='irq'||t%poll===0||Math.floor(ready[0]/size)===same){active=ready[0];start=t}
   else wake=t+poll-t%poll
  }
 }
 return {mode,engine:!i?'empty':events.at(-1).write_tick===i&&i%size===0?'original':'sparse',config:{size,cost,poll,blocks:Math.ceil(i/size)},reads,losses}
}
function bench(s,blocks){
 const n=int(s.size,1,128)*int(blocks,1,256)
 int(s.poll,1,10000);int(s.cost,1,10000);check(n<=4096,'最多 4096 个样本')
 return ['irq','poll'].map(mode=>dma(Array.from({length:n},(_,i)=>({id:i,write_tick:i+1})),{...s,mode}))
}
function diagnose(clock,settings){
 const uart=structuredClone(clock)
 const {events,chunks,stats}=uart
 keys(settings,'fifo size poll cost mode rate')
 const s={rate:'30000/1001',cost:2,size:3,poll:4,fifo:2,mode:'irq',...settings}
 for(const k of ['cost','poll','fifo','size'])int(s[k],1,10000)
 check(['irq','poll'].includes(s.mode),'无效调度模式')
 const [n,d]=ratio(s.rate), period=1000000n*d
 if(typeof s.rate==='number'&&!Number.isInteger(s.rate))s.rate=String(s.rate)
 const firstTime=Math.min(...chunks.map(c=>c.play_us))
 const origin=int(clock.traceOrigin??firstTime,-Number.MAX_SAFE_INTEGER,firstTime)
 for(const c of chunks){
  for(const t of [c.play_us,c.calibrated_us,...(c.interval_us||[])])
   check(Number.isSafeInteger(t)&&Number.isSafeInteger(t-origin),'校时时间超界，请缩短记录')
 }
 const missing_ranges=[],trace=[]
 events.forEach((e,id)=>{
  e.id=id
  if(e.kind==='error'){
   e.outcome=e.issues.includes('truncated')?'truncated':'uart_error'
   const head=/^#(0|[1-9]\d{0,9}):/.exec(e.raw_hex.slice(0,24).match(/../g).map(h=>String.fromCharCode(parseInt(h,16))).join(''))
   if(head)e.header_hint=+head[1]
  }
 })
 for(const port of ['A','B']){
  const lane=events.filter(e=>e.uart===port)
  const good=new Map(lane.filter(e=>e.kind==='frame').map(e=>[e.sample,e.id]))
  const hints=lane.filter(e=>e.header_hint!=null).sort((a,b)=>a.header_hint-b.header_hint)
  for(const [start,last] of stats[port].missing){
   let first=start
   const previous_id=good.get(start-1)??null,next_id=good.get(last+1)
   function gap(end,h){missing_ranges.push({uart:port,first,last:end,count:end-first+1,reason:h?.outcome??'unknown',header_event:h?.id??null,previous_id,next_id});first=end+1}
   for(const h of hints){
    const n=h.header_hint
    if(n<first||n>last||h.id>=next_id||h.id<=(previous_id??-1)||hints.filter(i=>i.header_hint===n).length!==1)continue
    if(first<n)gap(n-1);gap(n,h)
   }
   if(first<=last)gap(last)
  }
 }
 function schedule(rows){
  const pending=[],admitted=[]
  for(const e of rows){
   const delta=BigInt(e.play_us-origin)*n
   const t=delta<=0n?1:1+Number((delta+period-1n)/period)
   check(t<Number.MAX_SAFE_INTEGER-50000000,'采样拍超出安全范围')
   while(pending[0]<t)pending.shift()
   e.queue_before=pending.length;e.eligible_tick=t
   if(pending.length>=s.fifo){e.outcome='fifo_full';continue}
   e.write_tick=pending.length?pending.at(-1)+1:t
   pending.push(e.write_tick);e.dma_id=admitted.length;admitted.push(e)
  }
  return dma(admitted,s)
 }
 const frames=events.filter(e=>e.kind==='frame'),result=schedule(frames)
 const sensitivity=chunks.some(c=>!c.interval_us)?null:{}
 if(sensitivity)for(const [j,side] of ['early','late'].entries()){
  const prev={},times=chunks.map(c=>prev[c.uart]=Math.max(prev[c.uart]??-Infinity,c.interval_us[j]))
  const rows=frames.map(e=>({id:e.id,play_us:times[e.sources.at(-1).chunk],sources:e.sources})).sort((a,b)=>a.play_us-b.play_us||tie(a,b))
  schedule(rows)
  const counts={},changed_ids=[]
  for(const e of rows){counts[e.outcome]=(counts[e.outcome]||0)+1;if(e.outcome!==events[e.id].outcome)changed_ids.push(e.id)}
  sensitivity[side]={counts,changed_ids}
 }
 const summary={processed:0,overwrite:0,fifo_full:0,truncated:0,uart_error:0,valid_frames:frames.length,unknown_samples:0,wraps:0}
 function add(at,priority,op,fields){
  if(typeof at==='number')at=BigInt(at)*n
  const at_us=micro(at,n)
  check(Number.isSafeInteger(at_us-origin),'时间跨度超界')
  trace.push({at,priority,op,at_us,tick:null,...fields})
 }
 for(const c of chunks)if(c.transition&&c.transition!=='start'){
  if(c.transition==='wrap')summary.wraps++
  add(c.play_us,1,c.transition,{uart:c.uart,chunk:c.id,t_us:c.t_us,unwrapped_us:c.unwrapped_us,calibrated_us:c.calibrated_us,play_us:c.play_us})
 }
 for(const e of events){
  summary[e.outcome]++
  const row={event_id:e.id,uart:e.uart,sample:e.sample??null,chunk:e.sources.at(-1).chunk,dma_id:e.dma_id??null,slot:e.slot??null,outcome:e.outcome,t_us:e.t_us,calibrated_us:e.calibrated_us,play_us:e.play_us}
  add(e.play_us,2,e.dma_id==null?e.outcome:'enqueue',{...row,queue_before:e.queue_before??null,raw_hex:e.raw_hex})
  const step=(tick,p,op,extra)=>add(BigInt(origin)*n+BigInt(tick-1)*period,p,op,{...row,tick,...extra})
  if(e.write_tick)step(e.write_tick,3,'write')
  if(e.loss)step(e.loss.tick,4,'overwrite',{incoming_id:e.incoming_id})
  if(e.read){step(e.read.start,5,'read_start');step(e.read.end,0,e.read.ok?'read_ok':'read_stale')}
 }
 for(const g of missing_ranges)if(g.reason==='unknown'){
  summary.unknown_samples+=g.count
  add(events[g.next_id].play_us,2,'unknown',{uart:g.uart,first:g.first,last:g.last,next_id:g.next_id})
 }
 trace.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:a.priority-b.priority)
 for(const t of trace){delete t.at;delete t.priority}
 return {schema:1,settings:s,origin_us:origin,summary,missing_ranges,uart,dma:result,sensitivity,trace,
  unbounded_clock:uart.models.filter(m=>!m.accepted.length).map(m=>({uart:m.uart,first_chunk:m.first,last_chunk:m.last,status:m.status}))}
}
function analyze(input){
 if(input.chunks)input={kind:'simulation',capture:input}
 keys(input,'kind capture settings trigger clock')
 check(input.kind==='simulation','仅接受匿名仿真输入')
 if(input.trigger!==undefined)keys(input.trigger,'op port before after')
 if(input.settings!==undefined)keys(input.settings,'fifo size poll cost mode rate')
 const raw=replay(input.capture),clock=calibrate(raw,input.clock)
 const primary=diagnose(clock,input.settings??{})
 const baseline=diagnose(clock,{...primary.settings,cost:1,fifo:Math.max(6,primary.settings.fifo)})
 const trigger={op:'first_loss',port:'all',before:3,after:4,...input.trigger}
 keys(trigger,'op port before after')
 return {primary,baseline,replay:raw,clock,trigger,source:{...input,settings:primary.settings,trigger}}
}
const api={analyze,diagnose,bench,hex,replay,calibrate,check,rateOf}
if(typeof module==='object')module.exports=api
else root.Signal=api
})(globalThis)
