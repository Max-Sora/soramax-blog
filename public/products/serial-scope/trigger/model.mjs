// Independent of files, the DOM and process execution.
const signals = ['EN','VOUT','PGOOD']
function check(ok, message) { if (!ok) throw new Error(message) }
function integer(x, min, max, field) {
  check(Number.isSafeInteger(x) && x>=min && x<=max, '参数越界或非整数 '+field)
}
function keys(obj, fields, path) {
  check(obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).length===fields.length && fields.every(k=>Object.hasOwn(obj,k)), '字段不匹配 '+path)
}

export function validate(c, base) {
  keys(c,'periodUs frames startDelayUs counterModUs clockBoundUs capacity preFrames postFrames triggerRail direction dropFrames cost fifo blockSize mode poll rails dip'.split(' '),'config')
  const ids=base.rails.map(r=>r.id)
  keys(c.rails,ids,'rails')
  check(ids.includes(c.triggerRail) && ['rise','fall'].includes(c.direction),'触发源或方向无效')
  check(['irq','poll'].includes(c.mode),'模式无效')
  integer(c.frames,2,10000,'frames')
  integer(c.periodUs,1,1e6,'periodUs')
  integer(c.startDelayUs,0,1e8,'startDelayUs')
  check((c.frames-1)*c.periodUs<=1e8,'超出时序模型 100000 ms 上限')
  integer(c.counterModUs,c.periodUs*16,2**48,'counterModUs')
  integer(c.clockBoundUs,0,c.periodUs,'clockBoundUs')
  for(const k of ['cost','fifo','poll','blockSize','capacity'])integer(c[k],1,10000,k)
  integer(c.preFrames,0,c.capacity,'preFrames')
  integer(c.postFrames,0,10000,'postFrames')
  check(Array.isArray(c.dropFrames) && new Set(c.dropFrames).size===c.dropFrames.length,'dropFrames 必须是无重复数组')
  for(const n of c.dropFrames)integer(n,0,c.frames-1,'dropFrames')
  for(const id of ids){
    const r=c.rails[id]
    keys(r,['nominalMv','thresholdMv','hysteresisMv','rampUs'],id)
    integer(r.nominalMv,1,5000,'nominalMv')
    integer(r.thresholdMv,1,5000,'thresholdMv')
    integer(r.hysteresisMv,0,r.thresholdMv-1,'hysteresisMv')
    integer(r.rampUs,1,1e6,'rampUs')
  }
  if(c.dip!==null){
    keys(c.dip,['rail','startUs','durationUs','mv'],'dip')
    check(ids.includes(c.dip.rail),'跌落电源轨无效')
    integer(c.dip.startUs,0,1e8,'dip.startUs')
    integer(c.dip.durationUs,1,1e8,'dip.durationUs')
    integer(c.dip.mv,0,c.rails[c.dip.rail].nominalMv,'dip.mv')
  }
}

// Threshold equality counts as a rise. Zero hysteresis holds high at equality.
export function schmitt(previous, mv, {thresholdMv:hi,hysteresisMv:h}) {
  if(mv>=hi)return 1
  if(mv<=hi-h)return 0
  return previous
}

export function synthesize(config, power) {
  const base=power.validate(power.example())
  validate(config,base)
  const {frames,periodUs,startDelayUs,dip}=config
  const scans=Array.from({length:frames},(_,i)=>{
    const us=i*periodUs, local=us-startDelayUs
    return base.rails.flatMap(({id,waves})=>{
      const {nominalMv,rampUs}=config.rails[id]
      // The reference VOUT rise is the 90% crossing of the undisturbed ramp.
      const start=waves.VOUT[1][0]*1000-.9*rampUs
      const fraction=Math.min(1,Math.max(0,(local-start)/rampUs))
      const en=power.valueAt(waves.EN,local/1000)
      let mv=en ? Math.round(nominalMv*fraction) : 0
      if(dip?.rail===id && us>=dip.startUs && us<dip.startUs+dip.durationUs)mv=Math.min(mv,dip.mv)
      return [en,mv,power.valueAt(waves.PGOOD,local/1000)]
    })
  })
  return {base,scans}
}

class Ring {
  constructor(capacity){
    this.slots=Array(capacity)
    this.count=0
  }
  push(point){
    this.slots[this.count%this.slots.length]=point
    this.count++
  }
  latest(n){
    const size=Math.min(n,this.count,this.slots.length)
    return Array.from({length:size},(_,j)=>this.slots[(this.count-size+j)%this.slots.length])
  }
  stats(){
    return {writes:this.count,wraps:Math.floor(this.count/this.slots.length),
      evictions:Math.max(0,this.count-this.slots.length)}
  }
}

// Use only payloads surviving the actual DMA pipeline. No lookups in the generator.
export function fromPipeline(report,config,base) {
  validate(config,base)
  check(report?.schema===1 && Array.isArray(report.uart?.events) &&
        Array.isArray(report.uart.chunks) && report.dma?.engine,'缺少 pipeline v1 报告')
  const byFrame=new Map(),drop=new Set(config.dropFrames)
  const sensitive=new Set(['early','late'].flatMap(k=>report.sensitivity?.[k]?.changed_ids??[]))
  for(const e of report.uart.events){
    integer(e.sample,0,config.frames-1,'sample')
    check(!drop.has(e.sample) && !byFrame.has(e.sample) && e.uart==='A' && e.kind==='frame','帧身份不一致')
    check(['processed','fifo_full','overwrite'].includes(e.outcome),'未知管线结论')
    byFrame.set(e.sample,e)
  }
  const ids=base.rails.map(r=>r.id)
  const levels=Object.fromEntries(ids.map(id=>[id,0]))
  let lastTime=-1
  return Array.from({length:config.frames},(_,id)=>{
    const e=byFrame.get(id)
    const common={id,scheduledUs:id*config.periodUs}
    if(drop.has(id))return {...common,lost:'injected'}
    check(e,'管线缺少帧 '+id)
    const chunk=report.uart.chunks[e.sources.at(-1).chunk]
    const t=e.play_us, band=e.interval_us
    check(chunk && Number.isSafeInteger(t) && t>lastTime,'采集时间不可用或非递增')
    check(band===null || (Array.isArray(band) && band.length===2 &&
      band.every(Number.isSafeInteger) && band[0]<=band[1]),'时钟区间无效')
    lastTime=t
    const meta={...common,t,band,clock:chunk.transition,counter:chunk.t_us,eventId:e.id,
      sensitive:sensitive.has(e.id),dmaId:e.dma_id??null}
    if(e.outcome!=='processed')return {...meta,lost:e.outcome,incomingId:e.incoming_id??null}
    check(typeof e.text==='string' && e.text.startsWith('#'+id+':'),'采样负载编号不符')
    const payload=e.text.split(':').slice(1).join(':').split(',')
    check(payload.length===ids.length*3 && payload.every(x=>/^\d+$/.test(x)),'采样载荷字段错误')
    const values={}
    ids.forEach((rail,j)=>{
      const [EN,mv,PGOOD]=payload.slice(3*j,3*j+3).map(Number)
      integer(EN,0,1,'EN');integer(PGOOD,0,1,'PGOOD');integer(mv,0,config.rails[rail].nominalMv,'mV')
      levels[rail]=schmitt(levels[rail],mv,config.rails[rail])
      values[rail]={EN,mv,VOUT:levels[rail],PGOOD}
    })
    return {...meta,lost:null,values}
  })
}

function edgeInfo(left,right){
  return {before:left.id,observed:right.id,observedUs:right.t,
    possibleUs:left.band && right.band ? [left.band[0],right.band[1]] : null,
    skipped:right.id-left.id-1,sensitive:left.sensitive||right.sensitive}
}

export function capture(points,config){
  const ring=new Ring(config.capacity)
  const {triggerRail,direction,preFrames,postFrames}=config
  const target=direction==='rise'?1:0
  let previous=null,trigger=null,buffer=[]
  for(const point of points){
    if(trigger){
      if(point.id>trigger.observed+postFrames)break
      buffer.push(point)
      continue
    }
    if(!point.lost){
      const state=point.values[triggerRail].VOUT
      if(previous && previous.values[triggerRail].VOUT!==state && state===target){
        trigger={rail:triggerRail,direction,...edgeInfo(previous,point)}
        buffer=ring.latest(preFrames)
        buffer.push(point)
      }
      previous=point
    }
    if(!trigger)ring.push(point)
  }
  if(!trigger)buffer=ring.latest(preFrames)
  return {trigger,ring:ring.stats(),buffer,
    preShort:trigger?Math.max(0,preFrames-trigger.observed):null,
    postShort:trigger?Math.max(0,trigger.observed+postFrames+1-points.length):null}
}

function project(captured,base,power){
  const {trigger,buffer}=captured
  if(!trigger)return {blocked:'未观察到指定触发边沿'}
  const valid=buffer.filter(f=>!f.lost)
  if(valid.length<2)return {blocked:'有效采样不足'}
  const first=valid[0],last=valid.at(-1)
  const edges=[]
  const rails=[]
  for(const rail of base.rails){
    const waves={}
    for(const signal of signals){
      if(first.values[rail.id][signal]!==0)
        return {blocked:'首个有效帧并非全低，请增加预触发长度或容量'}
      const wave=[[0,0]]
      for(let i=1;i<valid.length;i++){
        const left=valid[i-1],right=valid[i],v=right.values[rail.id][signal]
        if(left.values[rail.id][signal]===v)continue
        const info=edgeInfo(left,right)
        const atMs=(right.t-first.t)/1000
        const relativeMs=info.possibleUs && first.band?
          [Math.max(0,(info.possibleUs[0]-first.band[1])/1000),(info.possibleUs[1]-first.band[0])/1000]:null
        edges.push({rail:rail.id,signal,v,atMs,relativeMs,...info})
        wave.push([atMs,v])
      }
      if(wave.length>200)return {blocked:'单信号超过 200 点，不截断导出'}
      waves[signal]=wave
    }
    rails.push({id:rail.id,windows:rail.windows,waves})
  }
  const scenario=power.validate({version:1,kind:'simulation',duration:(last.t-first.t)/1000,
    rails,dependencies:base.dependencies})
  edges.sort((a,b)=>a.atMs-b.atMs)
  return {blocked:null,scenario,originUs:first.t,edges,analysis:power.analyze(scenario)}
}

function coverage({buffer,trigger,preShort,postShort}){
  const gaps=[]
  for(let i=0;i<buffer.length;i++){
    if(!buffer[i].lost)continue
    const start=i
    while(buffer[i+1]?.lost)i++
    const left=buffer[start-1], right=buffer[i+1]
    gaps.push({first:buffer[start].id,last:buffer[i].id,
      count:i-start+1,possibleUs:[left?.band?.[0]??null,right?.band?.[1]??null],
      hiddenTransitionsPossible:true})
  }
  const flags=[]
  if(!trigger)flags.push('no_trigger')
  if(preShort)flags.push('short_history')
  if(postShort)flags.push('short_tail')
  if(gaps.length)flags.push('unobserved_intervals')
  if(buffer.some(p=>!p.lost && !p.band))flags.push('unbounded_clock')
  if(buffer.some(p=>p.sensitive))flags.push('dma_order_sensitive')
  return {gaps,flags,recordCount:buffer.length,validCount:buffer.filter(p=>!p.lost).length}
}

export function evaluate(report,config,power){
  const base=power.validate(power.example())
  const points=fromPipeline(report,config,base)
  const captured=capture(points,config)
  const projected=project(captured,base,power)
  const {scenario,...projection}=projected
  const lost=points.filter(p=>p.lost)
  const diagnostics={version:1,kind:'simulation',config,source:{engine:report.dma.engine,
    summary:report.summary,clockModels:report.uart.models},losses:lost,
    clockWraps:points.filter(p=>p.clock==='wrap').map(p=>p.id),
    retainedLosses:captured.buffer.filter(p=>p.lost).map(p=>p.id),
    coverage:coverage(captured),...captured,...projection}
  return {scenario:scenario??null,diagnostics}
}
