import {board} from './slab.mjs'
import {optimize} from './engine.mjs'
import {prepare,defaults,screen,equal,UNIT,physical,decide} from './screen.mjs'

function need(v,msg='请检查输入格式与单位'){if(!v)throw Error(msg)}
function keys(o,k){
  need(o&&typeof o==='object'&&!Array.isArray(o)&&equal(Object.keys(o).sort(),k.split(' ').sort()),'字段不完整或含额外字段')
}
function array(a,n,m=n){need(Array.isArray(a)&&a.length>=n&&a.length<=m,'数组长度应为 '+(n===m?n:n+'–'+m))}
function number(x,a,b,item){
  need(Number.isFinite(x)&&x>=a&&x<=b,item+' 须在 '+a+'–'+b+' 之间')
  return x
}
function rect(r,size){
  for(let i=0;i<2;i++){
    const d=number(r[2+i],.2,size[i],'矩形边长 mm')
    number(r[i],d/2,size[i]-d/2,'矩形中心 mm')
  }
}
function powers(w){array(w,3);return w.reduce((sum,z)=>sum+number(z,0,.15,'热源 W'),0)}
function loads(rows,size,hold){
  array(rows,hold?1:4,12)
  const ids=new Set()
  for(const r of rows){
    keys(r,'id W spot')
    need(typeof r.id==='string'&&(hold?/^H\d\d$/:/^T\d\d$/).test(r.id)&&!ids.has(r.id),'工况编号重复或分组错误')
    ids.add(r.id)
    let w=powers(r.W)
    if(r.spot!==null){
      array(r.spot,5);rect(r.spot,size);w+=number(r.spot[4],.001,.15,'附加热源 W')
    }
    number(w,.005,.15,'工况总功率 W')
  }
}
export function validate(p,h){
  keys(p,'schema synthetic size_mm copper holes boundary heaters pulse_W sites budget target_K tolerance train')
  keys(h,'schema synthetic holdout')
  need(p.schema==='thermal-lab/2'&&h.schema==='thermal-hold/2'&&p.synthetic===true&&h.synthetic===true,'仅支持合成板与合成留出 JSON')
  const size=p.size_mm
  array(size,2);need(size.every(Number.isInteger),'板长与宽应为整数 mm')
  number(size[0],10,20,'宽 mm');number(size[1],8,14,'高 mm')
  array(p.copper,4)
  for(const r of p.copper){
    array(r,6);rect(r,size);number(r[4],0,1,'区外铜率');number(r[5],0,1,'区内铜率')
  }
  array(p.holes,0,16)
  p.holes.forEach((r,i)=>{
    array(r,4)
    const [x,y,d,w]=r
    number(d,.1,.6,'孔径 mm');number(w,d+.1,1.5,'连接区边长 mm');rect([x,y,w,w],size)
    need(p.holes.slice(0,i).every(([a,b,,t])=>Math.max(Math.abs(a-x),Math.abs(b-y))>=(w+t)/2),'过孔连接区重叠')
  })
  const o=p.boundary
  keys(o,'ambient h_top h_bottom h_edge fr4_k plating_um')
  number(o.ambient,-20,65,'环境 °C');number(o.fr4_k,.15,.8,'基材导热率');number(o.plating_um,0,50,'孔壁 μm')
  for(const z of [o.h_top,o.h_bottom,o.h_edge])number(z,0,80,'换热系数')
  need(o.h_top+o.h_bottom>=10,'顶底换热之和至少为 10 W/(m²·K)')
  array(p.heaters,3)
  for(const r of p.heaters){array(r,4);rect(r,size)}
  const P=number(powers(p.pulse_W),.01,.15,'脉冲高载总功率 W')
  need(p.pulse_W[0]>=P*.01,'U1 须占总功率至少 1%')
  need([4,6].includes(p.budget),'测点预算只能为 4 或 6')
  array(p.sites,p.budget+1,16)
  const ids=new Set(),pts=new Set()
  for(const r of p.sites){
    array(r,3)
    const [id,x,y]=r
    need(typeof id==='string'&&/^S\d\d$/.test(id)&&!ids.has(id),'测点编号无效或重复')
    ids.add(id)
    need([x,y].every((v,i)=>Number.isFinite(v)&&v>=0&&v<size[i]&&v*8%2===1),'测点必须落在板内 0.25 mm 格心')
    const xy=x+','+y
    need(!pts.has(xy),'测点坐标重复');pts.add(xy)
  }
  number(p.target_K,0,100,'漏峰上限 K')
  need(Math.round(p.target_K*UNIT)/UNIT===p.target_K,'漏峰上限最多七位小数')
  keys(p.tolerance,'peak_pct field_K time_K')
  for(const t of Object.values(p.tolerance))number(t,0,100,'筛选容差')
  loads(p.train,size,false);loads(h.holdout,size,true)
}
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v
async function digest(v){
  const bytes=new TextEncoder().encode(JSON.stringify(canonical(v)))
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(z=>z.toString(16).padStart(2,'0')).join('')
}
function layouts(train,pool,k){
  const prefix=Array.from({length:k},(_,i)=>i),greedy=[]
  const remaining=pool.map((_,i)=>i)
  let best=train.map(()=>Infinity)
  for(let s=0;s<k;s++){
    const picks=remaining.map(i=>{
      const v=train.map((r,j)=>Math.min(best[j],r.peak-r.values[i]))
      return {i,v,w:Math.max(...v),sum:v.reduce((a,b)=>a+b,0)}
    }).sort((a,b)=>a.w-b.w||a.sum-b.sum||a.i-b.i)
    const pick=picks[0]
    greedy.push(pick.i);best=pick.v;remaining.splice(remaining.indexOf(pick.i),1)
  }
  return {prefix,greedy,exact:optimize(train,k).answer}
}
function probeSensitivity(p){
  const o=p.boundary
  const variants=[['基准',p],['无孔壁',{...p,boundary:{...o,plating_um:0}}],
    ['增强换热',{...p,boundary:{...o,h_top:Math.min(80,o.h_top*1.5),h_bottom:Math.min(80,o.h_bottom*1.5)}}]]
  if(powers(p.pulse_W)<=.144999)variants.push(['U1 +5 mW',{...p,pulse_W:p.pulse_W.map((v,i)=>v+(i?0:.005))}])
  return variants.map(([label,v])=>({label,peak:board(v,2).steady({W:v.pulse_W}).level.peak_K}))
}
// Independent limiting case: uniformly heated face, insulated edges and no vias.
export function analytical(input){
  const [w,h]=input.size_mm
  const {fr4_k:k}=input.boundary
  const rect=[w/2,h/2,w,h]
  const p={...input,holes:[],heaters:[rect,rect,rect],
    boundary:{...input.boundary,h_top:20,h_bottom:10,h_edge:0}}
  const q=.04/(w*h*1e-6),top=q/(20+1/(.00144/k+.1)),down=q-20*top
  const expected=[0,.00018,.00126,.00144].map(d=>top-down*d/k)
  const b=board(p,1),v=b.steady({W:[.04,0,0]}).v
  let error=0
  v.forEach((z,i)=>{error=Math.max(error,Math.abs(z-expected[Math.floor(i/b.n)]))})
  need(Number.isFinite(error)&&error<1e-7,'均匀热源解析极限核验未通过')
  return {expected,error}
}
export async function compute(input,hold,progress=()=>{}){
  validate(input,hold)
  const holdHash=await digest(hold)
  const {size_mm:mm,boundary,budget:k,target_K,tolerance:t}=input
  const original=[t.peak_pct,t.field_K,t.time_K,target_K]
  const pool=input.sites.slice().sort(([a],[b])=>a<b?-1:1).map(([id,x_mm,y_mm])=>
    ({id,x_mm,y_mm,cell:Math.floor(4*y_mm)*4*mm[0]+Math.floor(4*x_mm)}))
  const levels=[],seen=new Set(),paths=[],elapsed={space:[],time:[]},limitCase=analytical(input)
  let mid,fine,base
  for(const s of [1,2,4]){
    progress('稳态网格 '+1/s+' mm')
    const started=performance.now(),b=board(input,s),v=b.steady({W:input.pulse_W})
    elapsed.space.push(performance.now()-started)
    levels.push(v.level)
    if(s===2)mid=b
    if(s===4){fine=b;base=v}
  }
  const inner_K=[1,2,3].map(i=>Array.from(base.v.subarray(i*fine.n,(i+1)*fine.n)))
  function field(r){
    const a=fine.steady(r).level.field.map(z=>Math.round((z+boundary.ambient)*UNIT))
    const signature=a.join(',')
    need(!seen.has(signature),'训练或留出出现重复温度场，未应用本次计算')
    seen.add(signature)
    return a
  }
  progress('训练与布点')
  const train=input.train.map(r=>{
    const a=field(r)
    return {family:'train',peak:Math.max(...a),values:pool.map(s=>a[s.cell])}
  })
  const selected=layouts(train,pool,k)
  const lock=await digest({input,holdHash,selected,train})
  const ids=selected.exact
  progress('已冻结布局 · 留出复算')
  const cases=hold.holdout.map(r=>{
    const coarse=mid.steady(r).level.field
    const pick=ids.map(j=>coarse[Math.floor(pool[j].y_mm*2)*mm[0]*2+Math.floor(pool[j].x_mm*2)])
    return {id:r.id,field:field(r),gap050:Math.max(...coarse)-Math.max(...pick)}
  })
  const sensitivity=probeSensitivity(input)
  for(const d of [64,128,256]){
    progress('瞬态步长 1/'+d+' s')
    const started=performance.now()
    paths.push(fine.transient(base,1/d))
    elapsed.time.push(performance.now()-started)
  }
  const p={id:'L',layers:4,mm,boundary,k,original,levels,paths,train,layouts:selected,pool,cases}
  const gaps=cases.map(r=>Math.max(...r.field)-Math.max(...ids.map(j=>r.field[pool[j].cell])))
  p.baseline={...decide(physical(p),original),above:gaps.filter(v=>v>Math.round(target_K*UNIT)).length,worst:Math.max(...gaps)/UNIT}
  const m=prepare(p),config=defaults(m)
  const current=screen([m],config)
  const ranking=pool.map(({id},j)=>({id,worst:optimize(train,k,j).best/UNIT})).sort((a,b)=>b.worst-a.worst||a.id.localeCompare(b.id))
  need(current.training.optimum===current.current.train,'最优值与布局不匹配')
  return {browser:true,elapsed,limitCase,models:[m],config,body:{panel:p,inner_K,lock},input,hold,sensitivity,ranking}
}
export function snapshot(source,config,tab){
  return {schema:'thermal-run/1',synthetic:true,input:source.input,hold:source.hold,lock:source.body.lock,
    config,tab,result:screen(source.models,config),limitCase:source.limitCase,sensitivity:source.sensitivity,ranking:source.ranking}
}
export function verifySnapshot(source,doc){
  need(['failures','numerics'].includes(doc.tab)&&doc.lock===source.body.lock,'筛选与输入版本不一致')
  need(equal(doc,snapshot(source,doc.config,doc.tab)),'重算与文件记录不一致')
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=async({data})=>{
    try{
      const source=await compute(data.input,data.hold,message=>postMessage({message}))
      if(data.restore)verifySnapshot(source,data.restore)
      postMessage({source})
    }catch(err){postMessage({error:err.message})}
  }
}
