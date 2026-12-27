import {sizeOf,indices,prefixBound} from './core.mjs'
import {fixture} from './fixture.mjs'
import {merge} from './checks.mjs'
export const format='pulse-fit/search-2'
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function requireTrue(condition,message){if(!condition)throw Error(message)}
export function valid(p,repeats=1){
 requireTrue(p&&Object.keys(p).sort().join()==='axes,k,objective,target','需要且仅接受 axes、k、objective、target')
 requireTrue(Number.isInteger(repeats)&&repeats>=1&&repeats<=9,'重复次数应为 1–9')
 return sizeOf(p)
}
export function generate(config){
 const {problem,...sampling}=fixture(config)
 return {problem,sampling}
}
export function decode(raw){
 requireTrue(raw.length<=2**21,'文件超过 2 MiB')
 const data=JSON.parse(raw),p=data?.problem??data,r=data?.repeats??1
 const n=valid(p,r)
 const report=data.format===format||data.format==='stat-search/1'
 const legacy=!data.format&&data.all?.row&&data.bounded?.row&&data.parallel?.top
 requireTrue(report||legacy||data===p||Object.keys(data).every(k=>['problem','repeats'].includes(k)),'无法识别的记录格式')
 let sampling=null
 if(report&&data.sampling&&Object.keys(data.sampling).length){
   const s=data.sampling
   requireTrue(Number.isInteger(s.seed)&&Number.isInteger(s.width),'缺少采样参数')
   const regenerated=generate({...p,seed:s.seed,width:s.width})
   requireTrue(eq(regenerated.problem.axes,p.axes)&&eq(regenerated.sampling.sources,s.sources),'种子、样本或来源下标不一致')
   sampling=regenerated.sampling
 }
 if(report||legacy)requireTrue(n===data.size,'组合数不一致')
 return {problem:p,sampling,repeats:r,record:report||legacy?data:null}
}
export function verify(old,now){
 if(!old)return
 const expected=now.top,legacy=expected.map(({choices,...x})=>x)
 if(!old.format||old.format===format){
  for(const rows of [old.all.row.top,old.bounded.row.top,old.parallel.top])
    requireTrue(eq(rows,legacy),'旧记录排名与复算不符')
  if(!old.format)return
  for(const key of ['evaluated','pruned'])requireTrue(old.all.row[key]===now.all.row[key]&&old.bounded.row[key]===now.bounded.row[key]&&old.parallel[key]===now.parallel[key],'旧接口计数不一致')
 }
 requireTrue(eq(old.top,expected)&&old.tiedAdjacentRows===now.tiedAdjacentRows,'排名或同分顺序与复算不符')
 requireTrue(old.variants?.length===4,'四路记录不完整')
 for(const [i,v] of now.variants.entries()){
  const x=old.variants[i]
  requireTrue(x.threads===v.threads&&x.prune===v.prune&&x.maxScoreError===0&&x.exactRows===expected.length,'模式或精度不一致')
  for(const key of ['evaluated','pruned','checks','cuts','fallback','bound'])
    requireTrue(x.stats[key]===v.stats[key],'剪枝统计与复算不符')
  if(v.threads===2){
    requireTrue(x.stats.blocks?.length===2,'缺少分块')
    v.stats.blocks.forEach((b,j)=>{
     for(const k of ['from','to','evaluated','pruned','checks','cuts'])
       requireTrue(x.stats.blocks[j][k]===b[k],'分块统计与复算不符')
    })
  }
  if(old.format===format)requireTrue(eq(v.stats,x.stats),'上界证据不一致')
 }
}
export function checked(p,row){
 const {top,...stats}=row
 const n=sizeOf(p)
 requireTrue(stats.from>=0&&stats.to<=n&&stats.to>=stats.from&&stats.evaluated+stats.pruned===stats.to-stats.from,'分块覆盖异常')
 if(stats.cuts){
   const w=stats.witness
   requireTrue(w&&w.upper===prefixBound(p,w.prefix)&&w.upper<w.threshold&&w.from>=stats.from&&w.to<=stats.to&&w.from<w.to,'剪枝证据不成立')
 }
 return stats
}
const median=values=>{const a=values.toSorted((a,b)=>a-b);return (a[(a.length-1)>>1]+a[a.length>>1])/2}
export async function runFour({problem:p,repeats,sampling},signal,progress){
 const n=valid(p,repeats),mid=Math.floor(n/2),workers=[]
 const variants=[1,2].flatMap(threads=>[false,true].map(prune=>({threads,prune,runs:[]})))
 const kill=()=>workers.forEach(w=>w.terminate())
 let top
 try{
  for(let i=0;i<2;i++)workers.push(new Worker(new URL('./block.mjs',import.meta.url),{type:'module'}))
  function task(i,range){
   return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const w=workers[i],abort=()=>reject(Error('已取消'))
    signal.addEventListener('abort',abort,{once:true})
    const cleanup=()=>signal.removeEventListener('abort',abort)
    w.onerror=()=>{cleanup();reject(Error('工作线程加载失败'))}
    w.onmessage=({data})=>{cleanup();data.error?reject(Error(data.error)):resolve(data)}
    w.postMessage({problem:p,range})
   })
  }
  for(let run=0;run<repeats;run++){
   let all,bounded
   for(const v of variants){
    const {prune,threads}=v
    progress('第 '+(run+1)+' / '+repeats+' 轮 · '+threads+' 线程'+(prune?'请求剪枝':'穷举'))
    const start=performance.now()
    const replies=await (threads===1?Promise.all([task(0,{prune})]):Promise.all([task(0,{prune,from:0,to:mid}),task(1,{prune,from:mid,to:n})]))
    const wall=performance.now()-start
    const rows=replies.map(x=>x.row)
    let stats,rank
    if(threads===1){
      const row=rows[0]
      if(!prune)all=row
      else bounded=row
      stats=checked(p,row);rank=row.top
    }else{
      const m=merge(p,all,bounded,rows)
      const blocks=rows.map(x=>checked(p,x))
      stats={from:0,to:n,blocks,evaluated:m.evaluated,pruned:m.pruned,cuts:blocks[0].cuts+blocks[1].cuts,checks:blocks[0].checks+blocks[1].checks,bound:blocks[0].bound,fallback:blocks[0].fallback}
      rank=m.top
    }
    top??=rank
    requireTrue(eq(rank,top)&&top.length===Math.min(n,p.k),'前 K 名与穷举不一致')
    requireTrue((prune&&p.objective!=='cycle')||stats.evaluated===n,'无证明时必须穷举')
    if(v.stats)requireTrue(eq(v.stats,stats),'重复计算统计不一致')
    Object.assign(v,{stats,exactRows:rank.length,maxScoreError:0})
    v.runs.push({elapsedMs:wall,workerMs:replies.map(x=>x.ms)})
   }
  }
  for(const v of variants)v.medianMs=median(v.runs.map(r=>r.elapsedMs))
  const compat=v=>({row:{...v.stats,top},ms:v.medianMs})
  const all=compat(variants[0]),bounded=compat(variants[1])
  const parallel={...variants[3].stats,top,ms:variants[3].medianMs,workerMs:variants[3].runs.at(-1).workerMs}
  return {all,bounded,parallel,format,problem:p,repeats,sampling,size:n,variants,tiedAdjacentRows:top.slice(1).filter((x,i)=>x.score===top[i].score).length,top:top.map(x=>({...x,choices:indices(p.axes,x.index)}))}
 }finally{kill()}
}
