import {rank,replayAt} from './ranking.mjs'

export const format='frontier-replay/1'
export const maxBytes=512*1024

function same(expected,actual){
  if(expected===actual)return true
  if(!expected||!actual||typeof expected!=='object'||typeof actual!=='object'||
    Array.isArray(expected)!==Array.isArray(actual))return false
  const keys=Object.keys(expected)
  return keys.length===Object.keys(actual).length &&
    keys.every(k=>Object.hasOwn(actual,k)&&same(expected[k],actual[k]))
}

export function solve(input){
  const report=rank(input)
  const {index:a,challenger:b,offsets}=report.headToHead
  return {report,a,b,offsets:[...offsets]}
}

function score({report:{input},a,b},offsets){
  const left=replayAt(input,a,offsets),right=replayAt(input,b,offsets)
  return {left,right,gap:left-right}
}


function events(state){
  const {report:{input,rows},a,b,offsets}=state
  const [start,end]=input.window
  return [a,b].map(index=>input.actions.flatMap((step,i)=>step.map(([base,slope,weight],j)=>{
    const nominal=base+slope*rows[index].stats[2]
    const at=nominal+offsets[i]
    return {step:i,hit:j,nominal,at,enter:start-nominal,exit:end-nominal,
      points:weight*rows[index].unit,inside:start<=at&&at<end}
  })))
}
export function moved(state,lane,ms){
  const shared=state.report.input.timing.mode==='shared'
  if(!Number.isInteger(lane)||lane<0||lane>=(shared?1:state.offsets.length))throw Error('无效步骤')
  return {...state,offsets:state.offsets.map((v,i)=>shared||i===lane?ms:v)}
}

export function inspect(state){
  const {report:{input,rows},a,b,offsets}=state
  const {mode,jitter,delay}=input.timing
  const lo=delay-jitter,hi=delay+jitter
  const current=score(state,offsets)
  const tracks=events(state)
  for(const [i,items] of tracks.entries()){
    const total=items.reduce((v,h)=>v+(h.inside?h.points:0),0)
    if(total!==[current.left,current.right][i])throw Error('逐点与求解器不一致')
  }
  const lanes=Array.from({length:mode==='shared'?1:offsets.length},(_,i)=>{
    const changes=new Map([[lo,[]]])
    for(const [side,items] of tracks.entries())for(const h of items){
      if(mode!=='shared'&&h.step!==i)continue
      for(const [at,kind] of [[h.enter,'入'],[h.exit,'出']]){
        if(at<lo||at>hi)continue
        if(!changes.has(at))changes.set(at,[])
        changes.get(at).push((side?'B':'A')+(h.step+1)+'.'+(h.hit+1)+kind)
      }
    }
    const starts=[...changes.keys()].sort((x,y)=>x-y)
    const cells=starts.map((start,j)=>{
      const end=(starts[j+1]??(hi+1))-1
      const scores=score(state,moved(state,i,start).offsets)
      return {start,end,...scores,changes:changes.get(start),
        lostA:scores.left<rows[a].nominal,lostB:scores.right<rows[b].nominal,
        active:start<=offsets[i]&&offsets[i]<=end}
    })
    const worst=cells.reduce((x,y)=>y.gap<x.gap?y:x)
    return {cells,worst,offset:offsets[i]}
  })


  const vector=offsets.map((_,i)=>lanes[mode==='shared'?0:i].worst.start)
  const worst={offsets:vector,...score(state,vector)}
  const windows=lanes.map(l=>[l.worst.start,l.worst.end])
  return {lo,hi,current,tracks,lanes,worst,windows}
}

export function choose(report,a,b){
  const state={report,a,b,offsets:report.input.actions.map(()=>report.input.timing.delay)}
  return {...state,offsets:inspect(state).worst.offsets}
}
export function snapshot(state){
  const {report,a,b,offsets}=state
  const {current,worst,windows}=inspect(state)
  return {format,report,a,b,offsets:[...offsets],current,worst,windows}
}

export function restore(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)throw Error('JSON 超过 512 KiB')
  const raw=JSON.parse(text.replace(/^\uFEFF/,''))
  const archived=raw?.format===format
  const source=archived?raw.report:raw
  if(!archived&&raw?.format===undefined)return solve(raw)
  if(source?.format!=='robust-ranking/1')throw Error('不支持的版本')
  const state=solve(source.input)
  if(!same(state.report,source))throw Error('原始报告与求解器复算不一致')
  if(!archived)return state
  const selected={report:state.report,a:raw.a,b:raw.b,offsets:raw.offsets}
  if(!same(snapshot(selected),raw))throw Error('回放分数、偏移或分界未通过复验')
  return selected
}
