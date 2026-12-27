import {optimize,sensorCSV} from './engine.mjs'
export const LIMIT=2097152, UNIT=1e7
const pairs=[[0,1],[0,2],[1,2]],steps=[1/64,1/128,1/256]
const max=a=>Math.max(...a), abs=Math.abs
function check(ok,msg='数值或证据不完整，已停止筛选'){if(!ok)throw Error(msg)}
function equal(x,y){
  if(x===y)return true
  if(!x||!y||typeof x!=='object'||typeof y!=='object'||Array.isArray(x)!==Array.isArray(y))return false
  return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]))
}
export async function authenticate(data,seal){
  const bytes=new TextEncoder().encode(JSON.stringify(data))
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  check([...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('')===seal,'内置证据摘要不符')
  check(data.synthetic===true&&data.schema==='thermal-bundle/1')
  return data.panels.map(prepare)
}
function physical(p){
  const [w,h]=p.mm
  const grid=p.levels.map((r,i)=>{
    const n=2**i,field=r.field
    check(r.nodes===4*w*h*n*n&&r.pitch_mm===1/n&&field.length*4===r.nodes&&max(field)===r.peak_K)
    const residual=r.input_W-(r.top_W+r.bottom_W+r.edge_W)
    check(abs(residual)<1e-9&&Number.isFinite(r.local_W)&&r.local_W>=0&&r.local_W<1e-10,'稳态热量收支异常')
    return {pitch:r.pitch_mm,nodes:r.nodes,peak:max(field),input:r.input_W,top:r.top_W,bottom:r.bottom_W,edge:r.edge_W,residual,local:r.local_W}
  })
  const space=pairs.map(([a,b])=>{
    const x=p.levels[a],y=p.levels[b],width=w*2**b,ratio=2**(b-a)
    let sum=0,point=0
    y.field.forEach((v,i)=>{
      const index=Math.floor(i/width/ratio)*(width/ratio)+Math.floor(i%width/ratio)
      const d=abs(x.field[index]-v)
      point=Math.max(point,d);sum+=d*d
    })
    return {a,b,percent:100*abs(grid[a].peak-grid[b].peak)/grid[b].peak,
      pad:max(x.pad_means_K.map((v,i)=>abs(v-y.pad_means_K[i]))),rms:Math.sqrt(sum/y.field.length),point}
  })
  const energy=p.paths.map((rows,j)=>{
    const dt=steps[j]
    check(rows.length===1+4/dt)
    let input=0,out=0,stored=0,stepError=0,totalError=0
    rows.forEach((r,i)=>{
      check(r.length===7&&r.every(Number.isFinite))
      if(!i)return
      const [,,,pin,pout,increment,change]=r
      check(abs(pin-grid[2].input*(i*dt<=2?1:.1))<1e-12,'脉冲输入不一致')
      input+=pin*dt;out+=pout*dt;stored+=increment
      stepError=Math.max(stepError,abs((pin-pout)*dt-increment))
      totalError=Math.max(totalError,abs(input-out-change))
      check(abs(stored-change)<1e-9&&stepError<1e-9&&totalError<1e-9,'瞬态能量收支异常')
    })
    return {dt,input,out,stored,stepError,totalError}
  })
  const time=pairs.map(([a,b])=>{
    const coarse=p.paths[a],fine=p.paths[b],ratio=2**(b-a)
    const channels=[0,0,0]
    let same=0,at=0,whole=0
    fine.forEach((r,i)=>{
      const j=Math.floor(i/ratio),t=(i%ratio)/ratio
      for(let c=0;c<3;c++){
        const x=coarse[j][c],v=t?x+(coarse[j+1][c]-x)*t:x,d=abs(v-r[c])
        if(!t)same=Math.max(same,d)
        if(d>whole){whole=d;at=i*steps[b]}
        channels[c]=Math.max(channels[c],d)
      }
    })
    return {a,b,same,whole,at,channels}
  })
  return {grid,space,energy,time}
}
function decide(physics,limits){
  const [pct,k,t]=limits
  const choose=(flags,options)=>flags.every(Boolean)?options[0]:flags[2]?options[1]:null
  return {pitch:choose(physics.space.map(s=>s.percent<=pct&&s.pad<=k&&s.rms<=k),[1,.5]),
          dt:choose(physics.time.map(r=>r.whole<=t),steps)}
}
function minimumCover(masks,n){
  const dp=Array(1<<n).fill(Infinity);dp[0]=0
  for(let k=0;k<dp.length;k++)for(const v of masks)dp[k|v]=Math.min(dp[k|v],dp[k]+1)
  return Number.isFinite(dp.at(-1))?dp.at(-1):null
}
function trainingCover(p,skip,limit){
  const masks=p.pool.map((s,j)=>j===skip?0:p.train.reduce((bits,r,i)=>bits|((r.peak-r.values[j]<=limit?1:0)<<i),0))
  return minimumCover(masks,p.train.length)
}
function coverage(cases,threshold){
  // Fewest grid cells hitting every known holdout, never fed into fitting.
  const masks=new Set(),counts=cases.map(()=>0)
  for(let j=0;j<cases[0].field.length;j++){
    let bits=0
    cases.forEach((r,i)=>{if(r.peak-r.field[j]<=threshold){bits|=1<<i;counts[i]++}})
    if(bits)masks.add(bits)
  }
  return {cells:minimumCover(masks,cases.length),counts}
}
function stats(ticks,limit){
  const a=[...ticks].sort((x,y)=>x-y),n=a.length
  return {worst:max(a)/UNIT,median:(a[(n-1)>>1]+a[n>>1])/(2*UNIT),above:a.filter(v=>v>limit).length}
}
function score(m,indices,limit){
  const {p,rows}=m
  const selected=indices.map(j=>p.pool[j].id)
  const gaps=[],outages=[]
  const cases=rows.map(r=>{
    const readings=indices.map(j=>r.values[j]),sorted=readings.toSorted((a,b)=>b-a)
    const gap=r.peak-sorted[0],loss=r.peak-sorted[1]
    gaps.push(gap);outages.push(loss)
    return {id:r.id,peak:r.peak/UNIT,high:sorted[0]/UNIT,gap:gap/UNIT,loss:loss/UNIT,
      failed:selected[readings.indexOf(sorted[0])],all:(r.peak-max(r.values))/UNIT,above:gap>limit,lostAbove:loss>limit}
  })
  const train=max(p.train.map(r=>r.peak-max(indices.map(j=>r.values[j]))))/UNIT
  const fixed=indices.map((id,i)=>{
    const missing=indices.filter(j=>j!==id)
    const gaps=rows.map(r=>r.peak-max(missing.map(j=>r.values[j])))
    return {id:selected[i],...stats(gaps,limit),worstCase:rows[gaps.indexOf(max(gaps))].id}
  })
  return {selected,train,cases,fixed,normal:stats(gaps,limit),outage:stats(outages,limit)}
}
function prepare(p){
  const physics=physical(p),opt=optimize(p.train,p.k)
  check(equal(opt.answer,p.layouts.exact),'训练最优布局不一致')
  const rows=p.cases.map(r=>{
    check(r.field.length===p.mm[0]*p.mm[1]*16&&r.field.every(Number.isSafeInteger))
    return {...r,peak:max(r.field),values:p.pool.map(s=>r.field[s.cell])}
  })
  const m={p,physics,rows,opt}
  const orig=score(m,opt.answer,Math.round(p.original[3]*UNIT))
  const baseline={...decide(physics,p.original),above:orig.normal.above,worst:orig.normal.worst}
  check(equal(p.baseline,baseline),'原筛选记录矛盾')
  return {...m,baseline,orig}
}
export function defaults(m){
  return {panel:m.p.id,limits:[...m.p.original],method:'exact',omit:'',frame:m.orig.cases.findIndex(r=>r.gap===m.orig.normal.worst)}
}
export function screen(models,cfg){
  check(cfg&&equal(Object.keys(cfg).sort(),['frame','limits','method','omit','panel']),'筛选字段不匹配')
  const m=models.find(m=>m.p.id===cfg.panel)
  check(m&&Number.isInteger(cfg.frame)&&cfg.frame>=0&&cfg.frame<m.rows.length,'板或工况编号无效')
  const {p,physics}=m,{limits,omit,method}=cfg
  check(Array.isArray(limits)&&limits.length===4&&limits.every(v=>Number.isFinite(v)&&v>=0&&v<=100)&&
    Math.round(limits[3]*UNIT)/UNIT===limits[3],'容差范围 0–100，漏峰阈值最多七位小数')
  const j=p.pool.findIndex(s=>s.id===omit)
  check(['exact','greedy','prefix'].includes(method)&&(omit===''||(j>=0&&method==='exact')),'布局或禁用点无效')
  const opt=omit?optimize(p.train,p.k,j):m.opt
  const pool=method==='exact'?opt.answer:p.layouts[method]
  const target=Math.round(limits[3]*UNIT)
  const current=score(m,pool,target)
  const training={targetMin:trainingCover(p,j,target),exactMin:trainingCover(p,j,opt.best),
    tighterMin:trainingCover(p,j,opt.best-1),optimum:opt.best/UNIT}
  check(training.exactMin!==null&&training.exactMin<=p.k&&(training.tighterMin===null||training.tighterMin>p.k),'覆盖证书矛盾')
  const comparisons=models.map(v=>({id:v.p.id,original:v.baseline,limits:v.p.original,originalOutage:v.orig.outage,
    trial:decide(v.physics,limits),normal:stats(v.orig.cases.map(r=>Math.round(r.gap*UNIT)),target),
    outage:stats(v.orig.cases.map(r=>Math.round(r.loss*UNIT)),target)}))
  return {original:m.baseline,originalLimits:p.original,originalLayout:m.orig,physics,trial:decide(physics,limits),
    training,current,combinations:method==='exact'?opt.count:null,coverage:coverage(m.rows,target),comparisons,
    holdMesh:m.rows.map((r,i)=>({id:r.id,gap050:r.gap050,gap025:m.orig.cases[i].gap,delta:abs(r.gap050-m.orig.cases[i].gap)}))}
}
export function csv(m,result){
  const sites=result.current.selected.map(id=>m.p.pool.find(s=>s.id===id))
  return sensorCSV(sites.map(s=>({id:s.id,xy:[s.x_mm,s.y_mm]})),m.rows.map(r=>sites.map(s=>r.field[s.cell])))
}
export function save(models,config,seal){
  return JSON.stringify({schema:'thermal-screen/1',synthetic:true,seal,config,result:screen(models,config)})
}
function parse(text){
  check(typeof text==='string'&&new TextEncoder().encode(text).length<=LIMIT,'文件超过 2 MiB')
  // After JSON syntax validation, every string followed by a colon is an object key.
  let data
  try{data=JSON.parse(text)}catch{throw Error('JSON 格式错误')}
  const stack=[]
  for(const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)){
    if(token==='{'||token==='['){check(stack.length<32,'文件层次过深');stack.push(new Set())}
    else if(token==='}'||token===']')stack.pop()
    else if(token.endsWith(':')){
      const key=JSON.parse(token.slice(0,-1)),keys=stack.at(-1)
      check(!keys.has(key),'JSON 键重复');keys.add(key)
    }
  }
  return data
}
export function restore(text,archive,models,seal){
  const doc=parse(text)
  if(doc?.schema==='thermal-bundle/1'){
    check(equal(doc,archive),'匿名结果包不匹配，缺失或已改动')
    return defaults(models[0])
  }
  check(doc?.schema==='thermal-screen/1'&&doc.synthetic===true&&doc.seal===seal,'需要同版本的合成结果包或筛选文件')
  check(equal(doc,JSON.parse(save(models,doc.config,seal))),'文件与重新计算的结果不符')
  return doc.config
}

export {prepare,parse,equal}

export {physical,decide}
