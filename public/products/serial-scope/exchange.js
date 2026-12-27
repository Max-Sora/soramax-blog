// Offline interchange. A trace is a projection, never a substitute for original chunks.
(function(root){
'use strict'
const S=root.Signal||require('./engine.js'),check=S.check
const trace='at_us,op,uart,sample,event_id,chunk,t_us,unwrapped_us,calibrated_us,play_us,queue_before,tick,dma_id,slot,incoming_id,outcome,first,last,next_id,raw_hex'.split(',')
const source='format,uart,t_us,hex,note_json,config_json'.split(',')
const simple=['uart','t_us','hex']
const limit=4194304
function bounded(s){
 check(typeof s==='string'&&s.length<=limit&&new TextEncoder().encode(s).length<=limit,'CSV 超过 4 MiB')
 return s
}
function rows(text){
 const s=bounded(text).replace(/^\uFEFF/,'')
 const out=[]
 let row=[],v='',quoted=false,closed=false
 function end(){
  check(row.length<20,'CSV 列数超过 20')
  row.push(v);v='';closed=false
 }
 function record(){
  end()
  check(out.length<=16384,'CSV 记录超过 16384')
  if(out.length)check(row.length===out[0].length,'CSV 第 '+(out.length+1)+' 条列数不符')
  out.push(row);row=[]
 }
 for(let i=0;i<s.length;i++){
  const c=s[i]
  if(quoted){
   if(c!=='"')v+=c
   else if(s[i+1]==='"'){v+='"';i++}
   else{quoted=false;closed=true}
  }else if(c===',')end()
  else if(c==='\n'||c==='\r'){
   if(c==='\r')check(s[++i]==='\n','需要 LF 或 CRLF')
   record()
  }else if(c==='"'&&!v&&!closed)quoted=true
  else{check(!closed&&c!=='"','CSV 引号位置错误');v+=c}
  check(v.length<=131072,'CSV 字段过长')
 }
 check(!quoted,'CSV 引号未闭合')
 if(row.length||v||closed)record()
 check(out.length>=2,'CSV 缺少记录')
 return out
}
const cell=v=>String(v??'')
function write(data){
 return bounded(data.map(r=>r.map(x=>{
  const s=cell(x)
  check(s.length<=131072,'CSV 字段过长')
  return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s
 }).join(',')+'\r\n').join(''))
}
function inputCSV(src){
 const {capture:{chunks,offset_us},clock,settings,trigger}=src
 const config=JSON.stringify({offset_us,clock,settings,trigger})
 return write([source,...chunks.map((c,i)=>['uart-dma/1',c.uart,c.t_us,c.hex,JSON.stringify(c.note),i?'':config])])
}
function project(report,ids){
 return report.trace.map(r=>trace.map(k=>k==='chunk'&&ids&&r.chunk!=null?ids[r.chunk]:r[k]))
}
const traceCSV=(report,ids)=>write([trace,...project(report,ids)])
function number(s,min=-Number.MAX_SAFE_INTEGER,max=Number.MAX_SAFE_INTEGER){
 check(/^(0|-?[1-9]\d{0,15})$/.test(s)&&Number.isSafeInteger(+s)&&+s>=min&&+s<=max,'CSV 整数越界或格式错误')
 return +s
}
function decode(text,settings,origin=''){
 const [head,...data]=rows(text)
 const same=h=>h.length===head.length&&h.every((s,i)=>head[i]===s)
 if(same(trace))return fromTrace(data,settings,origin)
 const full=same(source)
 check(full||same(simple)||same([...simple,'note']),'CSV 表头须为管线 20 列、采集 6 列或 uart,t_us,hex[,note]')
 check(data.length<=2048,'采集最多 2048 块')
 let config={settings}
 const chunks=data.map((r,i)=>{
  if(full){
   check(r.shift()==='uart-dma/1'&&(i?r[4]==='':!!r[4]),'采集版本或配置行错误')
   if(!i){
    config=JSON.parse(r[4])
    check(config&&config.settings&&Object.keys(config).every(k=>['settings','trigger','offset_us','clock'].includes(k)),'配置字段错误')
   }
  }
  const [uart,time,hex,note]=r
  const c={uart,t_us:number(time,0,1e12),hex}
  if(note!==undefined&&(!full||note))c.note=full?JSON.parse(note):note
  return c
 })
 const {offset_us,...rest}=config
 return S.analyze({kind:'simulation',capture:{chunks,...(offset_us===undefined?{}:{offset_us})},...rest})
}
function recompute(clock,ids,settings){
 const primary=S.diagnose(clock,settings)
 const baseline=S.diagnose(clock,{...primary.settings,cost:1,fifo:Math.max(6,primary.settings.fifo)})
 return {clock,ids,primary,baseline,source:null,replay:null,trigger:{op:'first_loss',port:'all',before:3,after:4}}
}
function fromTrace(data,settings,origin){
 const blocks=new Map()
 let bytes=0,count=0
 for(const cells of data){
  const r=Object.fromEntries(trace.map((k,i)=>[k,cells[i]]))
  const rx=['enqueue','fifo_full','truncated','uart_error'].includes(r.op)
  if(!rx&&!['wrap','reset','break','jitter','gap'].includes(r.op))continue
  const id=number(r.chunk,0,2047)
  const b=blocks.get(id)??{id,uart:r.uart,t_us:number(r.t_us,0,1e12),hex:'',play_us:number(r.play_us),calibrated_us:number(r.calibrated_us)}
  check(b.uart===r.uart&&b.t_us===+r.t_us&&b.play_us===+r.play_us&&b.calibrated_us===+r.calibrated_us&&b.play_us>=b.calibrated_us,'同一块时钟矛盾')
  if(rx){
   bytes+=r.raw_hex.length/2
   check(++count<=2048&&bytes<=65536,'事件或载荷超过上限')
   check(/^(?:[0-9a-f]{2})+$/.test(r.raw_hex),'到达事件缺少有效 raw_hex')
   b.hex+=r.raw_hex
  }else{
   check(!b.transition,'重复时钟标记')
   b.transition=r.op;b.unwrapped_us=number(r.unwrapped_us,0)
  }
  blocks.set(id,b)
 }
 const list=[...blocks.values()].sort((a,b)=>a.id-b.id)
 check(count,'CSV 缺少到达事件')
 // A clock transition may belong to a fragment with no terminating byte.
 // Such blocks carry no bytes here. Never duplicate the later arrival.
 const markers=new Set()
 list.forEach((b,i)=>{if(!b.hex&&b.transition)markers.add(i)})
 const replay=S.replay({chunks:list.map(({uart,t_us,hex})=>({uart,t_us,hex}))},markers)
 const clock=S.calibrate(replay)
 // Keep only timing actually observed. No invented anchors or uncertainty bounds.
 const prior={}
 for(const c of clock.chunks){
  const b=list[c.id],p=prior[c.uart]
  check(!p||b.play_us>=p.play_us,'同路回放时间倒退')
  c.endChunk=b.id
  c.transition=b.transition??(p?null:'start')
  c.segment=(p?.segment??0)+Number(!!p&&['reset','gap','break'].includes(c.transition))
  c.unwrapped_us=b.unwrapped_us??b.t_us
  c.calibrated_us=b.calibrated_us;c.play_us=b.play_us;c.play_delay_us=c.play_us-c.calibrated_us
  prior[c.uart]=c
 }
 clock.models=[]
 for(const e of clock.events){
  const c=clock.chunks[e.sources.at(-1).chunk]
  for(const k of ['segment','unwrapped_us','calibrated_us','play_us'])e[k]=c[k]
  e.cross_segment=false
 }
 clock.events.sort((a,b)=>a.play_us-b.play_us||a.sources.at(-1).chunk-b.sources.at(-1).chunk||a.byte-b.byte)
 if(origin!=='')clock.traceOrigin=number(origin)
 const d=recompute(clock,list.map(b=>b.id),settings)
 const expected=project(d.primary,d.ids)
 const hint='，请核对 Hz、FIFO、槽数、读耗时、调度和起点，或改用采集 CSV'
 for(let i=0;i<Math.max(data.length,expected.length);i++){
  check(data[i]&&expected[i],'管线 CSV 行数与重算不符'+hint)
  const j=expected[i].findIndex((v,k)=>cell(v)!==data[i][k])
  check(j<0,'管线 CSV 第 '+(i+2)+' 行 '+trace[j]+' 与重算不符'+hint)
 }
 return d
}
const api={decode,inputCSV,traceCSV,recompute,limit}
if(typeof module==='object')module.exports=api
else root.DmaExchange=api
})(globalThis)
