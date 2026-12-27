// Mirrors environment-buffer/bridge.py and keeps availability distinct from capture.
(function(root){
'use strict'
const S=root.Signal||require('../engine.js'),A=root.SimAudit||require('../audit.js')
const E=root.EnvironmentBuffer||require('./core.js'),minute=60000000
const pick=(o,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,o[k]]))
function generate({drop=[6,7,8,9,51,52,69,70,71],fifo=2,cost=1}={}){
 S.check(Array.isArray(drop)&&drop.length===new Set(drop).size&&drop.every(i=>Number.isInteger(i)&&i>=0&&i<72),'缺测槽须为 0–71 的不重复整数')
 const chunks=[],anchors=[]
 function payload(i){
  const temp=216+Math.round(12*Math.sin(i/9)+i/8)
  const rh=i>=14&&i<=17?'-':527+Math.round(42*Math.cos(i/8))
  const lux=i>=41&&i<=49?420:300+Math.round(180*Math.sin(i/14)+i*2)
  const noise=i>=58&&i<=68?384:355+i*19%53+([20,33,56].includes(i)?160:0)
  return '#'+i+':'+[temp,rh,lux,noise].join(',')+'\n'
 }
 for(let i=0;i<72;i++){
  if(i>=23&&i<26)continue
  const packet=(i===26?[23,24,25,26]:[i]).filter(j=>!drop.includes(j)).map(payload).join('')
  if(!packet)continue
  if(i%5===0||[36,37,68].includes(i))anchors.push({chunk:chunks.length,ref_us:i*minute})
  chunks.push({uart:'A',t_us:((i<37?i+8:i-36)%20)*minute,hex:S.hex(packet)})
 }
 return {kind:'simulation',capture:{chunks},clock:{anchors,modulus_us:{A:20*minute},bound_us:1000},
  settings:{rate:'1/15',fifo,size:1,cost}}
}
function convert(p,plan){
 const done=new Map(p.trace.filter(t=>['read_ok','overwrite','fifo_full'].includes(t.op)).map(t=>[t.event_id,t.at_us]))
 const changes=p.uart.chunks.filter(c=>c.transition).map(c=>pick(c,'id t_us play_us segment transition'))
 const events=p.uart.events.map(e=>{
  S.check(e.uart==='A'&&e.kind==='frame'&&/^#\d+:(?:-|[-]?\d+)(?:,(?:-|[-]?\d+)){3}$/.test(e.text),'只支持 A 路四通道环境帧')
  const row=pick(e,'id sample segment play_us interval_us t_us outcome')
  row.available_us=done.get(e.id)
  if(e.outcome==='processed')row.values=e.text.split(':')[1].split(',').map(v=>v==='-'?null:Number(v))
  return row
 })
 return {version:1,kind:'simulation',epoch:'2027-01-01T08:00:00Z',period_us:minute,slots:72,
  deadline_us:45000000,stale_minutes:2,stuck_samples:6,...plan,
  pipeline:{schema:1,summary:p.summary,missing_ranges:p.missing_ranges,changes,events}}
}
function verify(r){
 const result=E.replay(r)
 const p=r.pipeline,seen=new Set(),counts={processed:0,overwrite:0,fifo_full:0}
 for(const e of p.events){
  S.check(Number.isSafeInteger(e.id)&&e.id>=0&&!seen.has(e.id)&&Number.isSafeInteger(e.t_us),'事件编号重复或时钟缺失')
  seen.add(e.id);counts[e.outcome]++
 }
 S.check(p.changes.every((c,i)=>Number.isSafeInteger(c.id)&&Number.isSafeInteger(c.t_us)&&c.t_us>=0&&
   (i===0?c.transition==='start'&&c.segment===0:c.id>p.changes[i-1].id&&c.play_us>=p.changes[i-1].play_us&&
    c.segment===p.changes[i-1].segment+Number(['reset','gap','break'].includes(c.transition)))),'时钟变更顺序或段号无效')
 S.check(!p.events.length||p.changes.length,'缺少时钟变更记录')
 let ci=0
 for(const [i,e] of p.events.entries()){
  while(p.changes[ci+1]&&p.changes[ci+1].play_us<e.play_us)ci++
  S.check(e.id===i&&e.t_us>=0&&(!i||e.play_us>=p.events[i-1].play_us)&&
   e.segment>=p.changes[ci].segment&&e.segment<=p.changes.at(-1).segment,'事件顺序或时钟段无效')
 }
 const bySample=new Map(p.events.map(e=>[e.sample,e]))
 const last=Math.max(-1,...bySample.keys()),ranges=[]
 for(let i=0;i<=last;i++)if(!bySample.has(i)){
  const first=i
  while(!bySample.has(i+1))i++
  ranges.push({uart:'A',first,last:i,count:i-first+1,reason:'unknown',header_event:null,
   previous_id:bySample.get(first-1)?.id??null,next_id:bySample.get(i+1).id})
 }
 A.same(p.missing_ranges,ranges,'missing_ranges')
 A.same(p.summary,{...counts,truncated:0,uart_error:0,valid_frames:p.events.length,unknown_samples:last+1-p.events.length,
  wraps:p.changes.filter(c=>c.transition==='wrap').length},'summary')
 E.paper(r,result.history.at(-1))
 return {...result,last,bySample}
}
function alerts(r,result){return {version:1,alerts:result.alerts,summary:r.pipeline.summary,changes:r.pipeline.changes}}
function explain(r,result,i){
 const f=result.history[i],e=result.bySample.get(i)
 const gap=r.pipeline.missing_ranges.find(g=>g.first<=i&&g.last>=i)
 const why=!e?(gap?'内部缺号':'计划尾部未到'):e.available_us>f.now?'截止后才可见':
  e.segment!==f.segment?'旧段已隔离':({processed:'已读完',fifo_full:'入口拒收',overwrite:'生产覆盖'})[e.outcome]
 return {slot:i,decision_us:f.now,reason:why,event:e??null,gap:gap??null,observed:f.outcome,segment:f.segment,
  heldFrom:f.readings.map(r=>r.lastSample),alarms:result.alerts.filter(a=>a.slot===i)}
}
const api={generate,convert,verify,alerts,explain}
if(typeof module==='object')module.exports=api
else root.EnvBridge=api
})(globalThis)
