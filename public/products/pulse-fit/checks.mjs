import {compare,sizeOf} from './core.mjs'
import {snapshot,restore} from './replay.mjs'
export function compatible(text,report){
  const state=restore(text)
  // Bind by the full solver input, not by candidate count.
  const expected=report.input
  if(Object.keys(expected).some(k=>JSON.stringify(state.report.input[k])!==JSON.stringify(expected[k])))
    throw Error('快照的候选空间或时序与当前拟合不同，请先恢复对应样本')
  return {...snapshot(state),report}
}
export function merge(problem,all,bounded,blocks){
  const n=sizeOf(problem),mid=Math.floor(n/2)
  if(blocks.length!==2)throw Error('需要两块')
  for(const [i,r] of [all,bounded,...blocks].entries()){
    const from=i===3?mid:0,to=i===2?mid:n
    if(r.from!==from||r.to!==to||r.evaluated+r.pruned!==to-from)throw Error('区间缺失或重叠')
  }
  const top=blocks.flatMap(x=>x.top).sort(compare).slice(0,problem.k)
  if(all.evaluated!==n||all.top.length!==Math.min(n,problem.k)||
     [bounded.top,top].some(v=>JSON.stringify(v)!==JSON.stringify(all.top)))throw Error('排名与穷举不一致')
  return {top,blocks:blocks.map(({top,...r})=>r),evaluated:blocks[0].evaluated+blocks[1].evaluated,
    pruned:blocks[0].pruned+blocks[1].pruned}
}
export async function benchmark(problem,signal,progress){
  const size=sizeOf(problem),mid=Math.floor(size/2)
  const workers=[]
  try{
    for(let i=0;i<2;i++)workers.push(new Worker(new URL('./block.mjs',import.meta.url),{type:'module'}))
    function task(i,range){
      return new Promise((resolve,reject)=>{
        const w=workers[i]
        if(signal.aborted)return reject(Error('已取消'))
        signal.addEventListener('abort',()=>reject(Error('已取消')),{once:true})
        w.onerror=()=>reject(Error('工作线程加载失败'))
        w.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
        w.postMessage({problem,range})
      })
    }
    progress('双线程分块计算中')
    const start=performance.now()
    const blocks=await Promise.all([task(0,{from:0,to:mid}),task(1,{from:mid,to:size})])
    const wall=performance.now()-start
    progress('单线程穷举复核中')
    const all=await task(0,{prune:false})
    progress('单线程剪枝复核中')
    const bounded=await task(0,{prune:true})
    const parallel=merge(problem,all.row,bounded.row,blocks.map(b=>b.row))
    return {problem,size,all,bounded,parallel:{...parallel,ms:wall,workerMs:blocks.map(x=>x.ms)}}
  }finally{workers.forEach(w=>w.terminate())}
}
