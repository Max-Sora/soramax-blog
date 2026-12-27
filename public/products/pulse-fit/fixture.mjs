import {driveSpace,readDrives} from './pool.mjs'
import {sizeOf} from './core.mjs'

// The engine validates each sampled item and adds its main and sub stats.
// Synthetic base ATK = 1000. Crit is expressed in tenths of a percentage point.
export function fixture({seed=20261225,width=10,k=20,target=240,objective='peak'}={}){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Number.isInteger(width)||width<1||width>16)
    throw Error('seed 应为 uint32，width 为 1–16')
  let state=seed
  const draw=()=>state=(Math.imul(1664525,state)+1013904223)>>>0
  const sources=[]
  const axes=Array.from({length:6},(_,i)=>{
    const space=driveSpace({slot:i+1,levels:[15]})
    const choices=new Set()
    if(space.count<BigInt(width)) throw Error('候选不足')
    while(choices.size<width) choices.add(Number(BigInt(draw())%space.count))
    sources.push({size:String(space.count),indices:[...choices]})
    return [...choices].map(index=>{
      const pieces=Array(6).fill(null)
      pieces[i]=space.at(BigInt(index))
      const {stats:s}=readDrives({disc:'custom',pieces},'')
      return [(s['攻击力']??0)+10*(s['攻击力%']??0),Math.round(10*(s['暴击率']??0)),s['异常精通']??0]
    })
  })
  const problem={axes,k,target,objective}
  sizeOf(problem)
  return {seed,width,sources,problem}
}
