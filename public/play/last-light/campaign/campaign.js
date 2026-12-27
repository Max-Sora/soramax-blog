// Event-sourced three-night campaign. All hourly settlement belongs to Grid.
(function(root){
'use strict'
const node=typeof module!=='undefined'
const Grid=node?require('../engine.js'):root.Grid
const Studio=node?require('../level-studio/studio.js'):root.Studio
const price=5, shipment=2, threshold=8, format='x-gridplay/1'
const nights=[
  {name:'冻港鱼市',brief:'预冷冰柜，留出备件。今晚可错过两次请求。',radio:5,bench:7,favors:6,
    // request, effective power, fault, repair currency, cold loss, light loss
    rows:[[0,2,1,'part',2,1],[2,1,2,'part',2,1],[1,2,3,'cold',1,1],[3,1,0,'light',1,2],
          [0,1,0,'part',1,1],[2,2,1,'cell',1,1],[3,2,3,'part',1,2],[1,1,2,'part',1,1]]},
  {name:'风眼电波',brief:'海上急讯密集。只可漏接一次，注意电台的累计损耗。',radio:7,bench:5,favors:7,
    rows:[[1,2,1,'part',1,1],[3,2,0,'cold',1,2],[2,2,3,'part',2,1],[1,2,2,'light',1,1],
          [0,1,0,'part',1,1],[1,1,1,'cell',1,2],[2,1,2,'part',1,1],[1,2,3,'part',2,1]]},
  {name:'黎明抢修',brief:'八次请求一次也不能错过。预留两枚备件给两次同机故障。',radio:6,bench:9,favors:8,
    rows:[[1,2,1,'part',1,1],[2,2,0,'cold',1,2],[0,2,3,'part',2,1],[2,2,1,'part',1,1],
          [3,2,0,'cell',1,2],[1,2,2,'part',2,1],[2,2,2,'part',1,1],[2,1,3,'light',1,1]]}
]
const requests=[
  ['鱼贩寄存鲜货','码头核对船期','修复电子秤','鱼市夜间引路','补冻碎冰','冷库电表排障','照亮卸货区','报送明早潮讯'],
  ['向外海发警报','照亮避风点','修理备用电源','中继渔船位置','保冷补给品','应答港口呼叫','校准测风仪','引导末班船'],
  ['接收抢修指令','排查跳闸点','保住最后一批鲜货','接回配电表','照亮抢修现场','确认供电分区','修复主控板','送电前复检']
]
function check(ok,msg){if(!ok)throw Error(msg)}
function shape(o,keys){
  check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)),'记录字段不符')
}
function level(n,wear,parts){
  const d=nights[n]
  const worn=wear.map(v=>v>=threshold)
  const hours=d.rows.map(([ask,need,fault,cost,cold,light])=>({ask,need,fault,cost,cold,light}))
  for(const [i,key] of [[0,'cold'],[3,'light']]){
    if(worn[i])for(const h of hours.filter(x=>x[key]===1).slice(0,2))h[key]=2
  }
  return Studio.normalize({name:d.name,rules:{energy:25,parts,limit:4,radio:d.radio+2*worn[1],
    bench:d.bench+2*worn[2],favors:d.favors},hours})
}
function enter(n,wear,parts,cash,ledger){
  const game=level(n,wear,parts)
  return {night:n,phase:'play',game,shift:Grid.start(game),wear,opening:wear.slice(),cash,ledger}
}
function initial(){return enter(0,[7,3,2,3],4,0,[])}
function service(s,a){
  shape(a,['service','buy'])
  check(s.phase==='shop','现在不能整修')
  check(Number.isInteger(a.service)&&a.service>=-1&&a.service<=3&&typeof a.buy==='boolean','整修选项无效')
  const wear=s.wear.slice()
  const cost=(a.service===-1?0:price)+(a.buy?shipment:0)
  check(cost<=s.cash,'营业款不足')
  if(a.service!==-1)wear[a.service]=0
  const parts=s.shift.parts+(a.buy?2:0)
  return enter(s.night+1,wear,parts,s.cash-cost,s.ledger)
}
function action(s,a){
  if(s.phase==='shop')return service(s,a)
  check(s.phase==='play','挑战已结束')
  shape(a,['power','fix'])
  const {next}=Grid.step(s.game,s.shift,a)
  const wear=s.wear.map((v,i)=>v+a.power[i])
  const updated={...s,wear,shift:next}
  if(!next.end)return updated
  if(!Grid.wins.includes(next.end))return {...updated,phase:'lost'}
  const income=next.favors+Math.floor(next.energy/2)
  const item={income,end:next.end,favors:next.favors,energy:next.energy,parts:next.parts}
  return {...updated,phase:s.night===2?'won':'shop',cash:s.cash+income,ledger:[...s.ledger,item]}
}
function trace(events){
  check(Array.isArray(events)&&events.length<=26,'最多 24 小时和两次白班')
  const frames=[initial()]
  for(const a of events)frames.push(action(frames.at(-1),a))
  return frames
}
function blank(){return {power:[0,0,0,0],fix:false}}
function checkpoint(s){
  return {night:s.night,phase:s.phase,shift:s.shift,wear:s.wear,cash:s.cash,ledger:s.ledger}
}
function draftOK(s,draft){
  if(s.phase==='play')action(s,draft)
  else check(draft===null,'结算阶段不能预配电')
}
function save(events,draft){
  const s=trace(events).at(-1)
  if(draft===undefined)draft=s.phase==='play'?blank():null
  draftOK(s,draft)
  return JSON.stringify({format,events,draft,checkpoint:checkpoint(s)},null,2)
}
function same(a,b){
  if(a===b)return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
}
function restore(text){
  check(typeof text==='string'&&text.length<=65536,'进度文件过大')
  const data=JSON.parse(text.replace(/^\uFEFF/,''))
  shape(data,['format','events','draft','checkpoint'])
  check(data.format===format,'未知版本')
  const frames=trace(data.events),state=frames.at(-1)
  check(same(checkpoint(state),data.checkpoint),'进度与逐步结算不符')
  draftOK(state,data.draft)
  return {state,events:data.events,draft:data.draft,frames}
}
// Optimistic floor, ignoring wastage, per-hour constraints and repair costs.
function floor(game,shift=Grid.start(game)){
  const [c,r,b,l]=shift.values
  const left=game.hours.slice(shift.t)
  const needed=(k,v)=>Math.max(0,Math.ceil((left.reduce((n,h)=>n+h[k],1)-v)/2))
  return needed('cold',c)+needed('light',l)+Math.max(0,game.rules.radio-r)+Math.max(0,game.rules.bench-b)
}
function solve(s,options={ms:1200}){
  check(s.phase==='play'&&s.shift.t===0,'只在每晚开局验算')
  const r=Studio.analyze(s.game,options)
  return {status:r.status,paths:r.paths,minimum:floor(s.game),nodes:r.stats.nodes}
}
// One-night witnesses are supplied by the original Studio solver. The two
// maintenance policies are explicit, with no claim of globally optimal profit.
const policies=Object.freeze(['steady','reserve','greedy'])
const defaultPolicy=policies[0]
function demonstrate(policy=defaultPolicy){
  check(policies.includes(policy),'未知策略')
  const greedy=policy==='greedy'
  const events=[],checks=[]
  let s=initial()
  for(let n=0;n<3;n++){
    // The reserve policy asks Studio for a route with two fewer available
    // parts on night one. Play those same actions against the real inventory.
    const budget=policy==='reserve'&&n===0?s.shift.parts-2:s.shift.parts
    const limited=level(n,s.opening,budget)
    const r=Studio.analyze(limited,{ms:4000})
    check(r.status!=='unknown','验算未完成，请稍后重试')
    checks.push({night:n+1,opening:s.opening,parts:s.shift.parts,rules:s.game.rules,
      solverParts:budget,status:r.status,minimumWh:floor(s.game)*40})
    let path=r.paths[0]
    if(!path){
      check(greedy&&n===2&&r.status==='none','参考路线缺失')
      // Use the same final eight actions to make the deficit visible.
      path=demonstrate().events.slice(-8)
    }
    for(const a of path){
      s=action(s,a)
      events.push(a)
    }
    if(n<2){
      const service=greedy?s.wear.indexOf(Math.max(...s.wear)):[1,2][n]
      const a={service,buy:policy!=='reserve'||n!==0}
      s=action(s,a)
      events.push(a)
    }
  }
  check(s.phase===(greedy?'lost':'won'),'路线复核失败')
  return {events,checks,final:checkpoint(s)}
}
const api={policies,defaultPolicy,demonstrate,price,shipment,threshold,format,nights,requests,initial,action,trace,blank,checkpoint,save,restore,level,service,solve,floor}
if(node)module.exports=api
else root.Campaign=api
})(globalThis)
