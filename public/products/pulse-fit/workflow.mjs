import {rank,planFor} from './ranking.mjs'
import {search} from './core.mjs'
import {choose,inspect,moved} from './replay.mjs'
import {analyze} from './analysis.mjs'
import {encode} from './share.mjs'
import {createKit,course} from './kit.mjs'
import {compareReplays} from './diff.mjs'
export {choose,inspect,moved,course,createKit,encode}
export const example={
  format:'pulse-samples/1',method:'median',hold:4,margin:0,
  samples:[[-1,2],[2,1],[0,3],[1,2],[-1,0],[3,1],[2,0],[-1,1],[2,3],[0,3],[1,0],[1,1],
    [-1,1],[1,4],[-4,-2],[0,1]],
  space:{axes:[[[130,10,0],[115,8,1],[95,6,2],[65,4,3]],[[52,5,0],[45,4,1],[25,3,2]]],
    target:0,objective:'linear',window:[100,200],actions:[[[101,1,4],[140,0,2]],[[150,0,1],[199,-1,3]]],tvBps:500}
}
const check=(ok,m)=>{if(!ok)throw Error(m)}
const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length
const absAvg=a=>avg(a.map(Math.abs))
function exact(o,keys){
  check(o&&typeof o==='object'&&Object.keys(o).sort().join(',')===keys.split(' ').sort().join(','),'参数字段缺失或多余')
}
export function parseRows(text){
  return text.trim().split(/\r?\n/).map((line,i)=>line.split(/[,，\t]/).map(cell=>{
    check(/^[+-]?\d+$/.test(cell.trim()),'第 '+(i+1)+' 行需要以逗号分隔的整数毫秒')
    return Number(cell.trim())
  }))
}
export function fit(input){
  if(input.format==='pulse-samples/2'){
    exact(input,'format method hold margin samples space mode')
    check(['shared','independent'].includes(input.mode),'未知抖动模式')
  }else{
    exact(input,'format method hold margin samples space')
    check(input.format==='pulse-samples/1','不支持的样本版本')
  }
  const {samples,hold,margin,method,space}=input
  exact(space,'axes target objective window actions tvBps')
  check(Array.isArray(space.actions)&&space.actions.length>=1&&space.actions.length<=6,'需要 1–6 个步骤')
  check(Array.isArray(samples)&&samples.length>=4&&samples.length<=120,'需要 4–120 行样本')
  check(integer(hold,1,samples.length-3),'至少留出一行，训练集至少三行')
  check(integer(margin,0,100)&&['median','mean','zero'].includes(method),'检查拟合方式或额外余量')
  for(const [i,row] of samples.entries())check(Array.isArray(row)&&row.length===space.actions.length&&
    row.every(v=>integer(v,-1000,1000)),'第 '+(i+1)+' 行应有 '+space.actions.length+' 个 −1000 至 1000 的整数')
  const n=samples.length-hold,train=samples.slice(0,n).flat().sort((a,b)=>a-b)
  const mid=(train.length-1)/2
  const delay=Math.round(method==='zero'?0:method==='mean'?avg(train):(train[Math.floor(mid)]+train[Math.ceil(mid)])/2)
  const residual=train.map(t=>t-delay)
  const jitter=Math.max(...residual.map(Math.abs))+margin
  return {n,delay,jitter,mae:absAvg(residual),rawMAE:absAvg(train)}
}

// A common translation preserves both negative offsets and the half-open window.
export function documentAt(report,index,offsets){
  const row=report.rows[index],plan=planFor(report.input,{stats:row.stats,score:row.unit})
  const pad=4096
  check(offsets.length===plan.actions.length&&offsets.every(t=>integer(t,-4096,4096)),'偏移越界')
  return {team:['01','02','03'],plan:{start:plan.start+pad,end:plan.end+pad,
    actions:plan.actions.map((a,i)=>({...a,start:pad+offsets[i]}))}}
}
export function compute(raw){
  const input=structuredClone(raw),training=fit(input)
  const {delay,jitter}=training
  const report=rank({...input.space,timing:{delay,jitter,mode:input.mode??'independent'}})
  const nominal=report.nominal[0],best=report.robust[0]
  const {axes,objective,target}=input.space
  const problem={axes,objective,target,k:Math.min(5,report.combinations)}
  const brute=search(problem,{prune:false}),bounded=search(problem)
  check(JSON.stringify(brute.top)===JSON.stringify(bounded.top),'剪枝复算失败')
  const zero=input.space.actions.map(()=>0)
  const stability=analyze(encode(documentAt(report,best,zero)),report.input.timing)
  check(stability.min===report.rows[best].worst&&stability.expected===report.rows[best].mean,'时序复核失败')
  const prediction=documentAt(report,best,zero.map(()=>delay))
  const predicted=course(prediction).expected.points
  return {input,training,report,nominal,best,stability,prediction,predicted,
    benchmark:{top:brute.top,all:brute.evaluated,evaluated:bounded.evaluated,skipped:bounded.pruned}}
}

// Freeze an explicit prediction without changing either ranking or the observed holdout.
export function selectStrategy(run,{a,b,offsets}){
  const state={report:run.report,a,b,offsets}
  const {current}=inspect(state)
  const prediction=documentAt(run.report,b,offsets)
  const predicted=course(prediction).expected.points
  check(predicted===current.right,'预测与逐击复核不一致')
  return {...run,strategy:{a,b,offsets:offsets.slice()},prediction,predicted}
}
export function review(run){
  const {training:{n,delay,jitter},input,report,predicted}=run
  const best=run.strategy?.b??run.best,reference=run.strategy?.a??run.nominal
  const test=input.samples.slice(n),rows=test.map((offsets,i)=>{
    const observed=documentAt(report,best,offsets)
    const score=course(observed).expected.points
    const nominalScore=course(documentAt(report,reference,offsets)).expected.points
    const errors=offsets.map((x,j)=>x-(run.strategy?.offsets[j]??delay))
    const inside=offsets.every(x=>Math.abs(x-delay)<=jitter)&&(input.mode!=='shared'||new Set(offsets).size===1)
    return {row:i+n+1,offsets,errors,inside,predicted,score,nominalScore,error:score-predicted}
  })
  const errors=rows.flatMap(row=>row.errors)
  return {selected:best,reference,rows,maeMs:absAvg(errors),rawMAE:absAvg(test.flat()),
    rmseMs:Math.sqrt(avg(errors.map(v=>v*v))),biasMs:avg(errors),inside:rows.filter(r=>r.inside).length,
    maePoints:absAvg(rows.map(r=>r.error)),meanGain:avg(rows.map(r=>r.score-r.nominalScore))}
}
export function trace(run,i){
  const offsets=run.input.samples[run.training.n+i]
  check(!!offsets,'缺少留出样本')
  const actual=documentAt(run.report,run.strategy?.b??run.best,offsets)
  return compareReplays(encode(run.prediction),encode(actual))
}
export function serialize(run){
  const result=review(run)
  if(run.strategy||run.input.format==='pulse-samples/2'){
    return JSON.stringify({format:'pulse-review/2',input:run.input,training:run.training,
      strategy:run.strategy??null,ranking:run.report.robust,front:run.report.front,result},null,2)
  }
  return JSON.stringify({format:'pulse-review/1',input:run.input,training:run.training,
    ranking:run.report.robust,front:run.report.front,result},null,2)
}
export function restore(text){
  check(typeof text==='string'&&new TextEncoder().encode(text).length<=131072,'文件上限 128 KiB')
  const raw=JSON.parse(text.replace(/^\uFEFF/,''))
  if(['pulse-samples/1','pulse-samples/2'].includes(raw?.format))return {run:compute(raw),revealed:false}
  check(['pulse-review/1','pulse-review/2'].includes(raw?.format),'请选择样本或误差报告')
  let run=compute(raw.input)
  if(raw.format==='pulse-review/2'&&raw.strategy)run=selectStrategy(run,raw.strategy)
  check(JSON.stringify(raw)===JSON.stringify(JSON.parse(serialize(run))),'报告与重新计算的结果不符')
  return {run,revealed:true}
}
