import {createKit,maxBytes} from './kit.mjs'
import {encode} from './share.mjs'
import {replayAt} from './model.mjs'

export const model='window-lab/ms-1'
export const reportFormat='replay-diff/1'
export const reportLimit=4*1024*1024
const expect=(ok,message)=>{if(!ok)throw Error(message)}
const uint=x=>Number.isSafeInteger(x)&&x>=0
function fields(x,must,optional=[]){
  expect(x&&typeof x==='object'&&!Array.isArray(x)&&must.every(k=>Object.hasOwn(x,k))&&
    Object.keys(x).every(k=>must.includes(k)||optional.includes(k)),'字段不完整或未知，要求 '+must.join(', '))
}

function scale(value,mul,div=1){
  expect(['string','number'].includes(typeof value)&&String(value).length<=30&&
    /^\d+(\.\d+)?$/.test(String(value)),'数值须为非负十进制')
  const [a,b='']=String(value).split('.')
  const n=BigInt(a+b)*BigInt(mul),d=BigInt(div)*10n**BigInt(b.length)
  expect(n%d===0n&&uint(Number(n/d)),'单位转换后必须是安全整数')
  return Number(n/d)
}
function adapt(data,meta){
  fields(data,['format','model','timeUnit','rateUnit','window','actions'])
  expect(data.model===model,'模型不兼容，禁止跨模型比较')
  const {timeUnit,rateUnit,actions,window}=data
  expect(['s','ms','us'].includes(timeUnit)&&['x','%','bp'].includes(rateUnit),'未知时间或倍率单位')
  const ms=x=>scale(x,timeUnit==='s'?1000:1,timeUnit==='us'?1000:1)
  expect(Array.isArray(window)&&window.length===2&&Array.isArray(actions)&&actions.length<=256,'窗口或动作无效')
  const plan={start:ms(window[0]),end:ms(window[1]),actions:actions.map(action=>{
    fields(action,['id','start','hits'])
    const {id,hits}=action
    expect(uint(id)&&Array.isArray(hits),'动作编号或逐击表无效')
    const keys=new Set()
    const text=hits.map((h,i)=>{
      fields(h,['offset','base','rate'],['trigger','key'])
      expect(uint(h.base)&&(h.trigger===undefined||typeof h.trigger==='boolean'),'基数或触发标记无效')
      if(h.key!==undefined){
        expect(uint(h.key)&&!keys.has(h.key),'事件键重复或无效')
        keys.add(h.key)
      }
      const rate=scale(h.rate,rateUnit==='x'?10000:rateUnit==='%'?100:1)
      const value=BigInt(h.base)*BigInt(rate)
      expect(value%10000n===0n&&uint(Number(value/10000n)),'倍率结算必须是整数分')
      meta.set(id+'/'+i,{base:h.base,bp:rate,key:h.key??null})
      return ms(h.offset)+':'+String(value/10000n)+(h.trigger?'*':'')
    })
    expect(!keys.size||keys.size===hits.length,'同一动作须统一填写事件键')
    return {id,name:'S'+id,start:ms(action.start),hits:text.join(' ')||'-'}
  })}
  return encode({team:['01','02','03'],plan})
}

function parse(source){
  expect(typeof source==='string'&&new TextEncoder().encode(source).length<=maxBytes,'每份回放最多 96 KiB')
  let text=source.replace(/^\uFEFF/,'')
  const meta=new Map()
  if(text.trimStart().startsWith('{')){
    const raw=JSON.parse(text)
    if(raw.format==='numeric-replay/1')text=adapt(raw,meta)
    else expect(raw.format==='window-kit/1','未知回放格式或模型')
  }
  const {next:{result,document}}=createKit().preview(text)
  const groups=new Map()
  let sum=0
  for(const a of document.plan.actions){
    groups.set(a.id,{start:a.start,tokens:a.hits.trim().split(/[\s,，]+/),items:[]})
  }
  for(const h of result.hits){
    sum+=h.damage
    expect(uint(sum),'原始分值累计超限')
    const g=groups.get(h.id)
    g.items.push({n:h.number,at:h.at,start:g.start,offset:h.at-g.start,trigger:g.tokens[h.number-1].endsWith('*'),
      points:h.damage,status:h.status,credit:h.credit,...(meta.get(h.key)??{key:null,bp:null,base:null})})
  }
  return {groups,result}
}


function align(a,b){
  if(a.length&&b.length&&a[0].key!==null&&b[0].key!==null){
    const x=new Map(a.map(h=>[h.key,h])),y=new Map(b.map(h=>[h.key,h]))
    return [...new Set([...x.keys(),...y.keys()])].map(k=>[x.get(k)??null,y.get(k)??null,'key'])
  }
  const width=b.length+1,size=(a.length+1)*width
  const costs=new Uint32Array(size),ways=new Uint8Array(size)
  const gap=12
  ways[0]=1
  function mismatch(x,y){
    const delta=Math.abs(x.at-y.at)
    const moved=delta?Math.min(8,2+Math.floor(Math.log2(delta))):0
    return moved+(x.points===y.points?0:8)+(x.trigger===y.trigger?0:3)+(x.offset===y.offset?0:2)
  }
  function scores(i,j){
    const k=i*width+j
    return [i&&j?costs[k-width-1]+mismatch(a[i-1],b[j-1]):Infinity,
      i?costs[k-width]+gap:Infinity,j?costs[k-1]+gap:Infinity]
  }
  for(let i=0;i<=a.length;i++)for(let j=0;j<=b.length;j++){
    if(!i&&!j)continue
    const k=i*width+j,[match,drop,insert]=scores(i,j)
    const best=costs[k]=Math.min(match,drop,insert)
    ways[k]=Math.min(2,(match===best?ways[k-width-1]:0)+(drop===best?ways[k-width]:0)+(insert===best?ways[k-1]:0))
  }
  const pairs=[],method=ways[size-1]>1?'ambiguous':'sequence'
  for(let i=a.length,j=b.length;i||j;){
    const [match,drop]=scores(i,j),best=costs[i*width+j]
    if(match===best)pairs.push([a[--i],b[--j],method])
    else if(drop===best)pairs.push([a[--i],null,method])
    else pairs.push([null,b[--j],method])
  }
  return pairs.reverse()
}

const blank=()=>({presence:0,window:0,time:0,trigger:0,base:0,rate:0,joint:0,points:0})
function explain(id,left,right,method,endPlan){
  const delta=(right?.credit??0)-(left?.credit??0)
  const at=Math.min(left?.at??Infinity,right?.at??Infinity)
  const effects=blank(),tags=[]
  if(!left||!right){
    tags.push(!left?'新增':'缺击')
    effects.presence=delta
  }else{
    const known=left.base!==null&&right.base!==null
    const base=known&&left.base!==right.base,rate=known&&left.bp!==right.bp
    if(left.at!==right.at)tags.push('时间')
    if(left.start!==right.start)tags.push('起手')
    if(left.offset!==right.offset)tags.push('偏移')
    if(rate)tags.push('倍率')
    if(base)tags.push('基数')
    if(!known&&left.points!==right.points)tags.push('分值')
    if(left.trigger!==right.trigger)tags.push('标记')
    if(left.status!==right.status)tags.push('判定')
    const counted=(t,trigger)=>t>=endPlan.start&&t<endPlan.end&&!(trigger&&t===endPlan.start)
    const windowCredit=counted(left.at,left.trigger)?left.points:0
    const timeCredit=counted(right.at,left.trigger)?left.points:0
    const triggerCredit=right.status==='窗内'?left.points:0
    effects.window=windowCredit-left.credit
    effects.time=timeCredit-windowCredit
    effects.trigger=triggerCredit-timeCredit
    effects[rate&&base?'joint':rate?'rate':base?'base':'points']=right.credit-triggerCredit
  }
  return {id,at,left,right,method,tags,effects,delta}
}

export function compareReplays(leftText,rightText){
  return compareParsed(parse(leftText),parse(rightText))
}

// Inputs have already passed the original course and checksum validation.
// Translate parsed copies only, leaving raw exports and relative offsets intact.
export function compareOnClock(leftText,rightText,shift){
  expect(uint(shift),'时间原点无效')
  const b=parse(rightText)
  const add=t=>{
    expect(uint(t+shift),'时基换算超过安全整数范围')
    return t+shift
  }
  for(const key of ['start','end','duration'])b.result[key]=add(b.result[key])
  for(const h of b.result.hits)h.at=add(h.at)
  for(const g of b.groups.values()){
    g.start=add(g.start)
    for(const h of g.items){h.at=add(h.at);h.start=add(h.start)}
  }
  return compareParsed(parse(leftText),b)
}

function compareParsed(a,b){
  const rows=[]
  const ids=[...new Set([...a.groups.keys(),...b.groups.keys()])].sort((x,y)=>x-y)
  for(const id of ids){
    const pairs=align(a.groups.get(id)?.items??[],b.groups.get(id)?.items??[])
    for(const pair of pairs)rows.push(explain(id,...pair,b.result))
  }
  rows.sort((x,y)=>x.at-y.at||x.id-y.id)
  const effects=blank()
  for(const r of rows)for(const k of Object.keys(effects))effects[k]+=r.effects[k]
  const delta=b.result.total-a.result.total
  expect(Object.values(effects).reduce((n,v)=>n+BigInt(v),0n)===BigInt(delta),'积分归因不守恒')
  const times=[...new Set([...a.result.hits,...b.result.hits].map(h=>h.at))].sort((x,y)=>x-y)
  let prevA=0,prevB=0
  const timeline=times.map(ms=>{
    const left=replayAt(a.result,ms).total,right=replayAt(b.result,ms).total
    let pendingGap=0,pendingPairs=0
    for(const row of rows){
      const {left:x,right:y}=row
      if(!x||!y||(x.at<=ms)===(y.at<=ms))continue
      pendingPairs++
      pendingGap+=x.at<=ms?-x.credit:y.credit
    }
    const point={ms,left,right,gap:right-left,gainA:left-prevA,gainB:right-prevB,pendingGap,pendingPairs}
    prevA=left;prevB=right
    return point
  })
  const summary=r=>({window:[r.start,r.end],count:r.count,total:r.total,hits:r.hits.length})
  const first=rows.findIndex(r=>r.tags.length)
  const firstSignal=rows.findIndex(r=>r.tags.includes('倍率')||r.tags.includes('时间'))
  const firstTime=rows.findIndex(r=>r.tags.includes('时间'))
  const firstRate=rows.findIndex(r=>r.tags.includes('倍率'))
  const firstGap=timeline.find(t=>t.gap!==0)?.ms??null
  return {model,left:summary(a.result),right:summary(b.result),delta,effects,first,firstSignal,firstTime,firstRate,firstGap,rows,timeline}
}

export function archive(a,b){
  return JSON.stringify({format:reportFormat,inputs:[a,b],report:compareReplays(a,b)})
}
export function readArchive(text){
  expect(typeof text==='string'&&new TextEncoder().encode(text).length<=reportLimit,'归档超过 4 MiB')
  const file=JSON.parse(text.replace(/^\uFEFF/,''))
  fields(file,['format','inputs','report'])
  expect(file.format===reportFormat&&Array.isArray(file.inputs)&&file.inputs.length===2,'未知归档版本或输入缺失')
  const report=compareReplays(...file.inputs)
  expect(JSON.stringify(report)===JSON.stringify(file.report),'归档与原始输入复算不一致')
  return {inputs:file.inputs,report}
}
