// Classic script for local files and CommonJS for the local CLI.
(function(root){
'use strict'
const node=typeof module!=='undefined'
const Grid=node?require('../engine.js'):root.Grid
const original=node?require('../search.js'):root.searchGrid
const format='x-plan/1'
const fields={energy:[0,72],parts:[0,8],limit:[0,8],radio:[0,16],bench:[0,16],favors:[0,8]}
const hourly={ask:[0,3],need:[1,2],fault:[0,3],cold:[1,2],light:[1,2]}
const axes=['energy','parts','limit']
const costs=['part','cell','cold','light']
const hints=new Map()
function check(ok,msg){if(!ok)throw Error(msg)}
function shape(obj,keys,name){
  check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join('|')===keys.slice().sort().join('|')&&keys.every(k=>Object.hasOwn(obj,k)),name+' 字段不完整或有多余字段')
}
function number(n,[lo,hi],name){
  check(Number.isInteger(n)&&n>=lo&&n<=hi,name+' 须为 '+lo+'–'+hi+' 的整数')
  return n
}
function values(obj,spec,name){
  return Object.fromEntries(Object.entries(spec).map(([k,range])=>[k,number(obj[k],range,name+' '+k)]))
}
function normalize(x){
  shape(x,['name','rules','hours'],'关卡')
  check(typeof x.name==='string'&&x.name.trim()&&x.name.length<=48&&!/[\u0000-\u001f]/.test(x.name),'名称须为 1–48 个可显示字符')
  shape(x.rules,Object.keys(fields),'目标与资源')
  const rules=values(x.rules,fields,'目标与资源')
  check(Array.isArray(x.hours)&&x.hours.length===8,'关卡须有 8 小时')
  const hours=Array.from(x.hours,(h,i)=>{
    const name=Grid.time(i)
    shape(h,[...Object.keys(hourly),'cost'],name)
    check(costs.includes(h.cost),name+' 修理代价无效')
    return {...values(h,hourly,name),cost:h.cost}
  })
  return {name:x.name.trim(),rules,hours}
}
function fromSeed(seed=2048,mode='normal'){
  // Legacy search has fixed initial energy and packed keys for the original
  // rules. Only run it on original deals, outside timed custom-level work.
  const g=Grid.create(seed,mode)
  const {name,...rules}=g.rules
  const l=normalize({name:name+' · #'+seed,rules:{energy:25,...rules},
    hours:g.hours.map(({ask,need,fault,cold,light,cost})=>({ask,need,fault,cold,light,cost}))})
  const route=original(g)
  replay(l,route)
  if(hints.size>=16)hints.delete(hints.keys().next().value)
  hints.set(JSON.stringify(l),route)
  return l
}
function sample(kind){
  if(kind==='seed')return fromSeed()
  check(['unique','none','multiple'].includes(kind),'未知样例')
  const rules={energy:kind==='none'?15:16,parts:kind==='none'?7:8,limit:2,radio:4,bench:4,favors:8}
  const hours=[0,3,1,2,0,3,1,2].map((ask,i)=>({ask,need:i===0&&kind!=='unique'?1:2,fault:ask,cost:'part',cold:1,light:1}))
  return normalize({name:{unique:'独线值班',none:'少一块电池',multiple:'两种开局'}[kind],rules,hours})
}
function initial(l){return {...Grid.start(l),energy:l.rules.energy}}
function replay(level,path){
  const l=normalize(level)
  check(Array.isArray(path)&&path.length===8,'胜路必须有八步')
  let s=initial(l)
  const frames=[]
  for(const a of path){
    shape(a,['power','fix'],'动作')
    const transition=Grid.step(l,s,a)
    frames.push({before:s,action:a,...transition})
    s=transition.next
  }
  check(Grid.wins.includes(s.end),'路径未通关')
  return frames
}
const actions=[]
for(let k=0;k<81;k++)for(const fix of [false,true]){
  const power=Object.freeze([1,3,9,27].map(d=>Math.floor(k/d)%3))
  actions.push(Object.freeze({power,fix}))
}
function signature(a){return a.power.join('')+Number(a.fix)}
const stop=Symbol('budget')
function budget(ms,nodes){
  number(ms,[0,60000],'毫秒预算')
  number(nodes,[0,100000000],'节点预算')
  const start=performance.now(),end=start+ms
  const stats={nodes:0,steps:0,prunes:0,cacheHits:0,searches:0}
  function tick(){
    if(performance.now()>=end||stats.nodes>=nodes)throw stop
  }
  return {stats,tick,elapsed:()=>Math.round((performance.now()-start)*100)/100}
}
// Every winning path must meet the outstanding effective-output quotas.
// If responding in every remaining hour is mandatory, include those per-device
// quotas too. Ignore caps, losses and repair costs here: the bound stays safe.
function bound(l,s,tail){
  const left=8-s.t, q=l.rules, want=q.favors-s.favors
  if(want>left)return true
  const [c,r,b,f]=s.values, rem=tail[s.t]
  const need=[Math.ceil((rem.cold+1-c)/2),q.radio-r,q.bench-b,Math.ceil((rem.light+1-f)/2)]
  let min=0
  for(let i=0;i<4;i++){
    const n=Math.max(need[i],want===left?rem.asks[i]:0)
    if(n>2*left)return true
    min+=n
  }
  return min>Math.min(s.energy,q.limit*left)
}
function enumerate(l,budget,maxPaths){
  const {stats,tick}=budget
  const paths=[],stack=[],dead=new Set()
  stats.searches++
  try{
    tick()
    const q=l.rules,hint=maxPaths===2?hints.get(JSON.stringify(l)):null
    // The seed witness is already replayed. Look for an alternative without
    // preferring the same prefix. Include prefix equality in the dead key.
    if(hint)paths.push(hint.map(a=>({fix:a.fix,power:a.power.slice()})))
    const tail=l.hours.map((_,i)=>l.hours.slice(i).reduce((x,h)=>{
      x.cold+=h.cold;x.light+=h.light;x.asks[h.ask]+=h.need
      return x
    },{cold:0,light:0,asks:[0,0,0,0]}))
    const choices=l.hours.map((h,i)=>{
      const result=[]
      for(const a of actions){
        const raw=a.power.reduce((x,y)=>x+y,0)
        if(raw>q.limit)continue
        const hit=a.power[h.ask]-Number(!a.fix&&h.ask===h.fault)>=h.need
        const cost=raw+Number(a.fix&&h.cost==='cell')
        const part=Number(a.fix&&h.cost==='part')
        const priority=20*hit-3*cost-Number(a.fix)+2*(a.power[1]+a.power[2])
        result.push({a,hit,cost,part,priority})
      }
      return result.sort((x,y)=>y.priority-x.priority)
    })
    function visit(s,same){
      tick()
      stats.nodes++
      if(s.end){
        if(!same&&Grid.wins.includes(s.end))paths.push(stack.map(a=>({power:a.power.slice(),fix:a.fix})))
        return
      }
      if(bound(l,s,tail)){stats.prunes++;return}
      // Cache only states with no winning suffix. Distinct prefixes may
      // otherwise converge to the same winning state and must both count.
      const key=[s.t,s.energy,s.parts,...s.values,s.favors,+same].join(',')
      if(dead.has(key)){stats.cacheHits++;return}
      const before=paths.length
      for(const m of choices[s.t]){
        if(m.cost>s.energy||m.part>s.parts||s.favors+Number(m.hit)+7-s.t<q.favors)continue
        stats.steps++
        const {next}=Grid.step(l,s,m.a)
        stack.push(m.a)
        visit(next,same&&signature(hint[s.t])===signature(m.a))
        stack.pop()
        if(paths.length>=maxPaths)return
      }
      if(paths.length===before)dead.add(key)
    }
    visit(initial(l),Boolean(hint))
    tick()
    return {paths,complete:true}
  }catch(e){
    if(e!==stop)throw e
    return {paths,complete:false}
  }
}
function adjust(level,key,delta){
  const l=normalize(level)
  check(axes.includes(key),'未知资源')
  l.rules[key]+=number(delta,[0,fields[key][1]],key)
  return normalize(l)
}
function minimum(l,key,b){
  // Linear scan gives a certified infeasible prefix even on interruption.
  const cap=fields[key][1]-l.rules[key]
  for(let delta=1;delta<=cap;delta++){
    const candidate=adjust(l,key,delta)
    const probe=enumerate(candidate,b,1)
    if(probe.paths.length){
      replay(candidate,probe.paths[0])
      return {key,status:'minimum',delta,path:probe.paths[0]}
    }
    if(!probe.complete)return {key,status:'unknown',through:delta-1}
  }
  return {key,status:'impossible',through:cap}
}
function analyze(level,{ms=1500,nodes=100000000}={}){
  const l=normalize(level), b=budget(ms,nodes)
  const {paths,complete}=enumerate(l,b,2)
  for(const path of paths)replay(l,path)
  const status=paths.length===2?'multiple':!complete?'unknown':paths.length?'unique':'none'
  const relax=status==='none'?axes.map(key=>minimum(l,key,b)):[]
  return {status,paths,relax,stats:{...b.stats,elapsedMs:b.elapsed(),interrupted:status==='unknown'||relax.some(x=>x.status==='unknown')}}
}
function pack(level,result){
  const doc={format,level:normalize(level)}
  if(result){
    const {status,paths,relax}=result
    doc.proof={status,paths,relax}
  }
  return JSON.stringify(doc,null,2)
}
function unpack(text){
  check(typeof text==='string'&&text.length<131072,'文件过大或类型无效')
  const doc=JSON.parse(text.replace(/^\uFEFF/,''))
  const has=Object.hasOwn(doc??{},'proof')
  shape(doc,has?['format','level','proof']:['format','level'],'文件')
  check(doc.format===format,'版本不匹配')
  const level=normalize(doc.level)
  if(!has)return {level}
  const p=doc.proof
  shape(p,['status','paths','relax'],'证明')
  const count={multiple:2,unique:1,none:0,unknown:-1}
  check(typeof p.status==='string'&&Object.hasOwn(count,p.status)&&Array.isArray(p.paths)&&
    (p.status==='unknown'?p.paths.length<=1:p.paths.length===count[p.status]),'证明条数错误')
  for(const path of p.paths)replay(level,path)
  if(p.paths.length===2)check(p.paths[0].some((a,i)=>signature(a)!==signature(p.paths[1][i])),'两条路径重复')
  check(Array.isArray(p.relax)&&p.relax.length===(p.status==='none'?3:0),'松弛项数错误')
  p.relax.forEach((r,i)=>{
    const key=axes[i], cap=fields[key][1]-level.rules[key]
    check(r?.key===key,'资源顺序错误')
    if(r.status==='minimum'){
      shape(r,['key','status','delta','path'],'松弛证明')
      number(r.delta,[1,cap],key)
      replay(adjust(level,key,r.delta),r.path)
    }else{
      shape(r,['key','status','through'],'松弛证明')
      check(r.status==='unknown'||r.status==='impossible'&&r.through===cap,'松弛声明无效')
      number(r.through,[0,cap],key)
    }
  })
  return {level,proof:p}
}
// Never trust a stored negative/uniqueness/minimum claim. Replay is necessary
// but not sufficient. Recompute it with a fresh budget.
function verify(text,options){
  const {level,proof}=unpack(text)
  const result=analyze(level,options)
  let verification=proof?'verified':'fresh'
  if(proof){
    if(result.status==='unknown')verification='pending'
    else if(proof.status!=='unknown')check(proof.status===result.status,'原声明与复算结果不符')
    else verification='fresh'
    for(const [i,old] of proof.relax.entries()){
      const now=result.relax[i]
      if(!now||now.status==='unknown'){verification='pending';continue}
      if(old.status==='unknown'){
        check(now.status!=='minimum'||now.delta>old.through,'松弛下界错误')
        if(verification!=='pending')verification='fresh'
      }else check(old.status===now.status&&old.delta===now.delta,'最小松弛声明与复算不符')
    }
  }
  // Keep the submitted witnesses for playback once their claims are verified.
  if(verification==='verified'){
    result.paths=proof.paths
    result.relax=proof.relax
  }
  return {level,result,verification}
}
const api={format,fields,hourly,costs,axes,fromSeed,sample,normalize,analyze,adjust,replay,pack,unpack,verify}
if(node)module.exports=api
else root.Studio=api
})(globalThis)
