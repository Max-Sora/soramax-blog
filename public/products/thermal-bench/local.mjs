// Imported data are never granted the status of a bundled reference.
import {parse,prepare,defaults,screen,equal,UNIT,LIMIT} from './screen.mjs'
function check(v,msg='本机包字段或数值无效'){if(!v)throw Error(msg)}
function keys(obj,names){
  check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&equal(Object.keys(obj).sort(),names.split(' ').sort()))
}
const num=(v,a,b)=>check(Number.isFinite(v)&&v>=a&&v<=b)
const count=(v,a,b=a)=>{check(Number.isInteger(v));num(v,a,b)}
function list(v,a,b=a){check(Array.isArray(v));count(v.length,a,b)}
function near(a,b,t=1e-9){check(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<t,'四层场与热量证据矛盾')}
const ticks=v=>count(v,-1e9,1e12)
function layerCheck(p,inner){
  const [w,h]=p.mm,n=w*h*16,o=p.boundary
  keys(o,'ambient h_top h_bottom h_edge fr4_k plating_um')
  num(o.ambient,-20,65);num(o.fr4_k,.15,.8);num(o.plating_um,0,50)
  for(const h of [o.h_top,o.h_bottom,o.h_edge])num(h,0,80)
  check(o.h_top+o.h_bottom>=10)
  list(p.levels,3);list(inner,3)
  for(const [i,r] of p.levels.entries()){
    keys(r,'pitch_mm nodes peak_K input_W top_W bottom_W edge_W local_W pad_means_K field')
    list(r.field,w*h*4**i);list(r.pad_means_K,3)
    for(const a of [r.field,r.pad_means_K])for(const z of a)num(z,0,1e5)
    num(r.input_W,.00999999,.15000001)
    for(const x of [r.top_W,r.bottom_W,r.edge_W])num(x,0,.151)
    near(r.input_W,p.levels[0].input_W)
    near(r.top_W,r.field.reduce((s,x)=>s+x,0)*o.h_top*1e-6/4**i)
  }
  const fine=p.levels[2],all=[fine.field,...inner]
  let side=0
  all.forEach((a,i)=>{
    list(a,n)
    const face=[.125,.665,.665,.125][i]*1e-3*.00025
    for(const [j,z] of a.entries()){
      num(z,0,1e5)
      if(j%(4*w)===0||j%(4*w)===4*w-1)side+=z*face
      if(j<4*w||j>=n-4*w)side+=z*face
    }
  })
  near(fine.edge_W,side*o.h_edge)
  near(fine.bottom_W,all[3].reduce((s,x)=>s+x,0)*o.h_bottom*.00025**2)
  list(p.paths,3)
  for(const [j,path] of p.paths.entries()){
    list(path,1+256*2**j)
    for(const [i,row] of path.entries()){
      list(row,7);for(const x of row)num(x,-1e5,1e5)
      check(row[0]>=row[1]-1e-9&&row[0]>=row[2]-1e-9&&row[2]>=0)
      if(!i){near(row[0],fine.peak_K*.1);near(row[3],fine.input_W*.1);check(row.slice(4).every(v=>v===0))}
    }
  }
}
function layoutCheck(p){
  const [w,h]=p.mm,n=w*h*16
  check([4,6].includes(p.k));list(p.pool,p.k+1,16)
  const cells=new Set()
  for(const [i,s] of p.pool.entries()){
    keys(s,'id x_mm y_mm cell')
    check(typeof s.id==='string'&&/^S[0-9]{2}$/.test(s.id)&&(!i||s.id>p.pool[i-1].id))
    count(s.cell,0,n-1);check(!cells.has(s.cell));cells.add(s.cell)
    check(s.x_mm===(s.cell%(4*w)+.5)/4&&s.y_mm===(Math.floor(s.cell/(4*w))+.5)/4)
  }
  list(p.train,4,12)
  for(const t of p.train){
    keys(t,'family peak values');check(t.family==='train');ticks(t.peak);list(t.values,p.pool.length)
    for(const v of t.values){ticks(v);check(v<=t.peak)}
  }
  keys(p.layouts,'exact greedy prefix')
  for(const a of Object.values(p.layouts)){
    list(a,p.k);check(new Set(a).size===p.k)
    for(const x of a)count(x,0,p.pool.length-1)
  }
  check(p.layouts.prefix.every((v,i)=>v===i))
  let best=p.train.map(()=>Infinity),ix=[]
  for(const pick of p.layouts.greedy){
    const candidates=p.pool.map((_,i)=>i).filter(i=>!ix.includes(i)).map(i=>{
      const v=p.train.map((r,j)=>Math.min(best[j],r.peak-r.values[i]))
      return {v,i,w:Math.max(...v),s:v.reduce((x,y)=>x+y,0)}
    }).sort((a,b)=>a.w-b.w||a.s-b.s||a.i-b.i)
    check(candidates[0].i===pick,'贪心布局矛盾')
    best=candidates[0].v;ix.push(pick)
  }
  list(p.cases,1,12)
  const ids=new Set(),fields=new Set()
  for(const r of p.cases){
    keys(r,'id field gap050')
    check(typeof r.id==='string'&&/^H[0-9]{2}$/.test(r.id)&&!ids.has(r.id));ids.add(r.id)
    list(r.field,n);for(const z of r.field)ticks(z)
    num(r.gap050,0,1e5)
    fields.add(r.field.join(','))
  }
  check(fields.size===p.cases.length)
}
export async function localResult(doc){
  keys(doc,'schema synthetic reference sha256 payload')
  check(doc.schema==='thermal-local/1'&&doc.synthetic===true&&typeof doc.payload==='string')
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(doc.payload))
  check(doc.sha256===[...new Uint8Array(hash)].map(z=>z.toString(16).padStart(2,'0')).join(''),'本机包摘要不一致')
  const body=parse(doc.payload)
  keys(body,'panel inner_K lock trainingError_K energy_J')
  check(typeof body.lock==='string'&&/^[0-9a-f]{64}$/.test(body.lock))
  num(body.trainingError_K,0,5.5e-8);num(body.energy_J,0,1e-9)
  const p=body.panel
  keys(p,'id layers mm boundary k original levels paths train layouts pool cases baseline')
  check(p.id==='L'&&p.layers===4)
  list(p.mm,2);count(p.mm[0],10,20);count(p.mm[1],8,14)
  list(p.original,4);for(const x of p.original)num(x,0,100)
  check(Math.round(p.original[3]*UNIT)/UNIT===p.original[3])
  layerCheck(p,body.inner_K);layoutCheck(p)
  const model=prepare(p)
  const config=defaults(model)
  const r=screen([model],config)
  const ref=doc.reference
  keys(ref,'trainCount frames time thresholds')
  check(ref.trainCount===p.train.length&&equal(ref.thresholds,p.original),'原始协议不符')
  list(ref.time,3)
  ref.time.forEach((v,i)=>near(v,r.physics.time[i].whole,1e-11))
  check(equal(ref.frames,r.current.cases.map(({id,gap,loss,failed})=>({id,gap,loss,failed}))),'留出工况清单或逐项评分不符')
  return {models:[model],config,body,doc}
}
export function saveLocal(doc,models,config){
  const str=JSON.stringify({schema:'thermal-local-screen/1',synthetic:true,source:doc,config,result:screen(models,config)})
  check(new TextEncoder().encode(str).length<=LIMIT,'筛选文件过大')
  return str
}
export async function openLocal(obj){
  if(obj?.schema==='thermal-local/1')return localResult(obj)
  if(obj?.schema!=='thermal-local-screen/1')return null
  const next=await localResult(obj.source)
  check(equal(obj,JSON.parse(saveLocal(next.doc,next.models,obj.config))),'筛选与本机证据复算不一致')
  return {...next,config:obj.config}
}
