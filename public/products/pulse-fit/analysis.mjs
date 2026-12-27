import {decode} from './share.mjs'

export const limit = 60000
export const format = 'window-sensitivity/1'
const width = s => s.hi - s.lo + 1
function ratio(n,d) {
  if (!n) return 0
  const shift = 54+d.toString(2).length-n.toString(2).length
  return Number((n<<BigInt(shift))/d)*2**(-shift)
}


function sweep(hits) {
  const events = new Map()
  function event(at, sign, h) {
    if (at < -limit || at > limit) return
    const e = events.get(at) ?? {count:0, damage:0}
    e.count += sign
    e.damage += sign*h.damage
    events.set(at,e)
  }
  events.set(-limit, {count:0,damage:0})
  for (const h of hits) {
    if (h.enter >= h.exit || h.exit <= -limit) continue
    event(Math.max(-limit,h.enter),1,h)
    event(h.exit,-1,h)
  }
  const keys = [...events.keys()].sort((a,b)=>a-b)
  let count=0, damage=0
  return keys.map((lo,i)=>{
    const change=events.get(lo)
    count+=change.count
    damage+=change.damage
    return {lo,hi:(keys[i+1] ?? limit+1)-1,count,damage}
  })
}

function summarize(segments,delay,jitter) {
  const center=segments.find(s=>s.lo<=delay && delay<=s.hi)
  const original=segments.find(s=>s.lo<=0 && 0<=s.hi)
  const margin={early:delay-center.lo, late:center.hi-delay}
  const robust=width(center)>=2*jitter+1 ? {lo:center.lo+jitter,hi:center.hi-jitter} : null
  const bins = new Map()
  let min=Infinity,max=0
  for (const s of segments) {
    const n=Math.min(s.hi,delay+jitter)-Math.max(s.lo,delay-jitter)+1
    if(n<=0) continue
    bins.set(s.count,(bins.get(s.count)??0n)+BigInt(n))
    min=Math.min(min,s.damage)
    max=Math.max(max,s.damage)
  }
  const unchanged=Math.max(0,Math.min(original.hi,delay+jitter)-Math.max(original.lo,delay-jitter)+1)
  return {center,original,margin,robust,bins,min,max,unchanged:BigInt(unchanged)}
}

function combine(previous,bins) {
  const out=new Map()
  for(const [x,a] of previous) for (const [y,b] of bins)
    out.set(x+y,(out.get(x+y)??0n)+a*b)
  return out
}

export function analyze(code,{delay=160,jitter=300,mode='independent'}={}) {
  if(!Number.isInteger(delay)||!Number.isInteger(jitter)||jitter<0||
     Math.abs(delay)+jitter>limit) throw Error('请使用整数毫秒，抖动非负，偏移范围不得超出 ±60000 ms')
  if(!['shared','independent'].includes(mode)) throw Error('无效的抖动模式')
  const {document:{team,plan},result,version}=decode(code)
  const parameters={format,code:code.trim(),delay,jitter,mode}
  const rows=new Map(plan.actions.map(a=>[a.id,{
    id:a.id,name:a.name,stars:a.hits.trim().split(/[\s,，]+/).map(t=>t.endsWith('*')),hits:[]
  }]))
  const n=2*jitter+1
  let sum=0
  const hits=result.hits.map(h=>{
    sum+=h.damage
    if(!Number.isSafeInteger(sum)) throw Error('全部逐击伤害之和超出安全整数范围')
    const row=rows.get(h.id)
    const enter=plan.start-h.at+Number(row.stars[h.number-1])
    const exit=plan.end-h.at
    const inside=Math.max(0,Math.min(delay+jitter,exit-1)-Math.max(delay-jitter,enter)+1)
    const hit={key:h.key,at:h.at,damage:h.damage,enter,exit,inside,
      probability:inside/n,baseline:h.status==='窗内'}
    row.hits.push(hit)
    return hit
  })
  const segments=sweep(hits)
  const shared=summarize(segments,delay,jitter)
  let bins=new Map([[0,1n]]), ways=1n, unchanged=1n, min=0,max=0
  let expectedNumerator=0n
  const steps=[]
  for(const {id,name,hits:group} of rows.values()){
    const s=summarize(sweep(group),delay,jitter)
    if(mode==='independent'){
      bins=combine(bins,s.bins)
      ways*=BigInt(n)
      unchanged*=s.unchanged
      min+=s.min
      max+=s.max
    }
    let loss=0n,gain=0n
    for(const h of group){
      const weighted=BigInt(h.damage)*BigInt(h.inside)
      expectedNumerator+=weighted
      if(h.baseline) loss+=BigInt(h.damage)*BigInt(n)-weighted
      else gain+=weighted
    }
    steps.push({id,name,loss:Number(loss)/n,gain:Number(gain)/n,
      change:1-Number(s.unchanged)/n,margin:s.margin,center:s.center,robust:s.robust,
      hits:group.map(h=>h.key)})
  }
  if(mode==='shared') {
    bins=shared.bins
    ways=BigInt(n)
    unchanged=shared.unchanged
    min=shared.min
    max=shared.max
  }
  steps.sort((a,b)=>b.loss-a.loss || b.change-a.change || b.gain-a.gain || a.id-b.id)
  const distribution=[...bins].sort(([a],[b])=>a-b)
    .map(([count,w])=>({count,ways:String(w),probability:ratio(w,ways)}))
  return {parameters,version,team,window:[plan.start,plan.end],
    baseline:{count:result.count,damage:result.total},ways:String(ways),
    unchangedWays:String(unchanged),unchanged:ratio(unchanged,ways),
    expected:Number(expectedNumerator)/n,min,max,distribution,steps,hits,
    center:shared.center,margin:shared.margin,robust:shared.robust,segments}
}

export function reproduce(text){
  if(typeof text!=='string'||text.length>34000) throw Error('复验参数过长或无效')
  const p=JSON.parse(text)
  if(p?.format!==format || Object.keys(p).sort().join(',')!=='code,delay,format,jitter,mode')
    throw Error('复验参数版本或字段不符')
  return analyze(p.code,p)
}
