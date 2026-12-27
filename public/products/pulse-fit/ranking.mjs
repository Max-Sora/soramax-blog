import {search,sizeOf,indices} from './core.mjs'
import {analyze,limit} from './analysis.mjs'
import {encode} from './share.mjs'
import {evaluate} from './model.mjs'

const integer=(x,lo,hi)=>Number.isSafeInteger(x)&&lo<=x&&x<=hi
function requireThat(ok,message){ if(!ok) throw Error(message) }
function fields(x,keys){
  requireThat(x && typeof x==='object' && !Array.isArray(x) &&
    Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k)),
    '字段应为 '+keys.join(', '))
}
function validate(input){
  fields(input,['axes','target','objective','window','actions','timing','tvBps'])
  const {axes,target,objective,window,actions,timing,tvBps}=input
  fields(timing,['delay','jitter','mode'])
  const {delay,jitter,mode}=timing
  requireThat(integer(delay,-limit,limit)&&integer(jitter,0,limit-Math.abs(delay))&&
    ['shared','independent'].includes(mode),'无效的延迟、抖动或模式')
  requireThat(integer(tvBps,0,10000),'总变差上限须在 0–10000 基点')
  requireThat(Array.isArray(window)&&window.length===2&&integer(window[0],0,999999)&&
    integer(window[1],window[0]+1,1000000),'无效窗口')
  requireThat(Array.isArray(actions)&&integer(actions.length,1,6),'需要 1–6 步')
  let count=0
  for(const step of actions){
    requireThat(Array.isArray(step)&&step.length>0&&(count+=step.length)<=32,'每步至少一击，合计至多 32 击')
    for(const h of step){
      requireThat(Array.isArray(h)&&h.length===3&&integer(h[0],0,1000000)&&
        integer(h[1],-100,100)&&integer(h[2],1,100),'逐击参数错误')
    }
  }
  const problem={axes,target,objective,k:1}
  problem.k=sizeOf(problem)
  requireThat(problem.k<=256,'单次至多 256 组合')
  return problem
}

export function planFor(input,row){
  requireThat(row.score>=0,'存在负分，不能作为命中权重，请调整合成参数')
  const [start,end]=input.window
  const actions=input.actions.map((step,i)=>{
    const events=step.map(([base,slope,weight])=>{
      const at=base+slope*row.stats[2]
      requireThat(at>=0,'存在负的合成命中时刻')
      return {at,points:weight*row.score}
    }).sort((a,b)=>a.at-b.at)
    return {id:i+1,name:'S'+(i+1),start:0,hits:events.map(h=>h.at+':'+h.points).join(' ')}
  })
  return {start,end,actions}
}

function replay(plan,offsets){
  const pad=Math.max(0,...offsets.map(x=>-x))
  const actions=plan.actions.map((a,i)=>({...a,start:pad+offsets[i]}))
  return evaluate({start:plan.start+pad,end:plan.end+pad,actions}).total
}

function validateOffsets(input,offsets){
  const {mode,delay,jitter}=input.timing
  requireThat(Array.isArray(offsets)&&offsets.length===input.actions.length&&
    Array.from(offsets).every(d=>integer(d,delay-jitter,delay+jitter))&&
    (mode==='independent'||new Set(offsets).size===1),'偏移向量不属于当前抖动空间')
}
export function replayAt(input,index,offsets){
  const problem=validate(input)
  requireThat(integer(index,0,problem.k-1),'候选编号越界')
  validateOffsets(input,offsets)
  const row=search(problem,{prune:false,from:index,to:index+1}).top[0]
  return replay(planFor(input,row),offsets)
}


function witness(input,a,b){
  const {delay,jitter,mode}=input.timing
  const lo=delay-jitter, hi=delay+jitter
  const buckets=Array.from({length:mode==='shared'?1:input.actions.length},()=>new Map([[lo,0]]))
  for(const [candidate,sign] of [[a,1],[b,-1]]){
    if(!candidate) continue
    for(const h of candidate.analysis.hits){
      const bucket=buckets[mode==='shared'?0:Number(h.key.split('/')[0])-1]
      const enter=Math.max(lo,h.enter)
      if(enter>=h.exit||enter>hi) continue
      const v=sign*h.damage
      bucket.set(enter,(bucket.get(enter)??0)+v)
      if(h.exit<=hi) bucket.set(h.exit,(bucket.get(h.exit)??0)-v)
    }
  }
  let minimum=0
  const chosen=buckets.map(bucket=>{
    let at=lo,best=Infinity,now=0
    for(const [d,change] of [...bucket].sort(([x],[y])=>x-y)){
      now+=change
      if(now<best){best=now;at=d}
    }
    minimum+=best
    return at
  })
  const offsets=input.actions.map((_,i)=>chosen[mode==='shared'?0:i])
  validateOffsets(input,offsets)
  const score=replay(a.plan,offsets)
  const other=b?replay(b.plan,offsets):0
  requireThat(score-other===minimum,'断点反例与练习器回放不符')
  if(!b){
    requireThat(score===a.analysis.min,'极小值与时序分析不符')
    return offsets
  }
  return {index:a.index,challenger:b.index,offsets,score,other,regret:other-score}
}


function summary(input,entry){
  const {index,stats,score,analysis:r}=entry
  const n=2*input.timing.jitter+1
  const numerator=r.hits.reduce((v,h)=>v+h.inside*h.damage,0)
  requireThat(Number.isSafeInteger(numerator),'期望分子超限')
  const mean=numerator/n
  requireThat(mean===r.expected,'期望与时序分析不符')
  const bound=(r.max-r.min)*input.tvBps
  const den=BigInt(n)*10000n
  const mid=BigInt(numerator)*10000n
  const radius=BigInt(bound)*BigInt(n)
  const lower=mid-radius, upper=mid+radius

  const meanRange=[lower<=BigInt(r.min)*den?r.min:Number(lower/den),
    upper>=BigInt(r.max)*den?r.max:Number((upper+den-1n)/den)]
  return {index,choices:indices(input.axes,index),stats,unit:score,nominal:r.baseline.damage,
    worst:r.min,best:r.max,meanNumerator:numerator,mean,worstOffsets:witness(input,entry),
    tvErrorNumerator:bound,meanRange}
}
const byNominal=(a,b)=>b.nominal-a.nominal||b.worst-a.worst||b.meanNumerator-a.meanNumerator||a.index-b.index
const byRobust=(a,b)=>b.worst-a.worst||b.meanNumerator-a.meanNumerator||b.nominal-a.nominal||a.index-b.index
const metrics=['nominal','worst','meanNumerator']
const dominates=(a,b)=>metrics.every(k=>a[k]>=b[k])&&metrics.some(k=>a[k]>b[k])

export function createRanker(capacity=256){
  requireThat(integer(capacity,0,256),'缓存容量须在 0–256')
  const cache=new Map()
  return function rank(input){
    const problem=validate(input)
    const all=search(problem,{prune:false})
    requireThat(all.evaluated===problem.k && all.top.length===problem.k,'组合枚举不完整')
    let hits=0
    const entries=all.top.map(row=>{
      const plan=planFor(input,row)
      const code=encode({team:['01','02','03'],plan})
      const {mode,delay,jitter}=input.timing
      const key=JSON.stringify([code,mode,delay,jitter])
      let analysis=cache.get(key)
      if(analysis){hits++;cache.delete(key)}
      else analysis=analyze(code,input.timing)
      if(capacity){
        cache.set(key,analysis)
        if(cache.size>capacity) cache.delete(cache.keys().next().value)
      }
      return {...row,plan,analysis}
    }).sort((a,b)=>a.index-b.index)
    const rows=entries.map(e=>summary(input,e))
    const nominal=[...rows].sort(byNominal).map(r=>r.index)
    const robust=[...rows].sort(byRobust).map(r=>r.index)
    const front=nominal.filter(i=>!rows.some(other=>dominates(other,rows[i])))
    const leader=entries[nominal[0]]
    const comparisons=entries.map(other=>witness(input,leader,other))
    const worstRegret=comparisons.reduce((a,b)=>b.regret>a.regret?b:a)
    const report={format:'robust-ranking/1',input:structuredClone(input),combinations:problem.k,
      scenariosPerCombination:leader.analysis.ways,meanDenominator:2*input.timing.jitter+1,
      tvErrorDenominator:10000,nominal,robust,front,rows,
      headToHead:comparisons[robust[0]],worstRegret}
    return {report,cache:{hits,misses:problem.k-hits,size:cache.size}}
  }
}
export const rank=input=>createRanker()(input).report
