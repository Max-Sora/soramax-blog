import {calculate, example, issues} from './estimate.mjs'
import {advance, pricing} from './status.mjs'

export const titles = {create:'收机建单',diagnose:'开始诊断',review:'提交待批',revise:'修改报价',
  restore:'恢复报价',approve:'同意资料迁移',decline:'拒绝追加',withdraw:'撤回同意',complete:'完工',collect:'取机'}
export const statusNames = {received:'已收机',diagnosis:'诊断中',approval:'待批准',repairing:'维修中',completed:'待取机',collected:'已取机'}
export const empty = () => ({events:[],orders:[]})
export const limit = 2000000
const json = JSON.stringify
function ensure(ok, why='记录格式不正确') {
  if (!ok) throw Error(why)
}
function fields(data, keys) {
  ensure(data && typeof data === 'object' && !Array.isArray(data))
  ensure(Object.keys(data).length === keys.length && keys.every(key=>Object.hasOwn(data,key)))
}

export function sampleInput(known=true) {
  const s = example(known)
  return {issue:s.issue,visit:s.visit,miles:+s.miles,parts:s.parts,partLow:known ? +s.partLow : null,
    partHigh:known ? +s.partHigh : null,hoursLow:+s.hoursLow,hoursHigh:+s.hoursHigh,hourly:+s.hourly}
}

function quoteFrom(data) {
  const keys = Object.keys(sampleInput())
  fields(data,keys)
  const input = Object.fromEntries(keys.map(k=>[k,data[k]]))
  ensure(typeof input.issue === 'string' && Object.hasOwn(issues,input.issue))
  for (const k of ['miles','hoursLow','hoursHigh','hourly']) ensure(Number.isFinite(input[k]),'请输入有效数字')
  ensure(input.visit === 'onsite' || input.miles === 0)
  for (const k of ['partLow','partHigh']) {
    ensure(input.parts === 'known' ? Number.isFinite(input[k]) : input[k] === null,'请填写配件价格范围')
  }
  const quote = calculate({...example(),...input})
  return {input, quote}
}

export function actions(order) {
  switch (order.stage) {
    case 'received': return ['diagnose']
    case 'diagnosis': return ['review']
    case 'approval': return order.quote.total === null ? [] : ['approve','decline']
    case 'repairing': return order.decision === 'approve' ? ['withdraw','complete'] : ['complete']
    case 'completed': return ['collect']
    default: return []
  }
}
export const editable = order => !['completed','collected'].includes(order.stage)
export const findOrders = (book,stage='',query='') => book.orders.filter(o=>
  (!stage || stage === o.stage) && ('IRV-'+o.id+' '+issues[o.input.issue].slice(0,2).join(' ')).toLowerCase().includes(query.trim().toLowerCase()))

// All transitions, including imported ones, use the same rules. Only inputs are persisted.
function applyEvent(book, raw) {
  fields(raw,['seq','id','action','data','at'])
  const {seq,id,action,at} = raw
  let {data} = raw
  ensure(seq === book.events.length+1 && seq <= 5000,'序号重复、缺失或记录超过上限')
  ensure(Number.isSafeInteger(id) && id >= 101 && id <= 1100,'工单编号无效')
  ensure(Number.isSafeInteger(at) && at >= 0 && at <= 8640000000000000)
  ensure(typeof action === 'string' && Object.hasOwn(titles,action))
  const prev = book.orders[id-101]
  let order
  if (action === 'create') {
    ensure(!prev && id === book.orders.length+101,'工单重复或编号不连续')
    order = {id,stage:'received',decision:null,versions:[],history:[],...quoteFrom(data)}
    data = order.input
  } else {
    ensure(prev,'工单不存在')
    order = {...prev}
    if (action === 'restore' || action === 'revise') {
      ensure(editable(prev),'完工后不可改价')
      if (action === 'restore') ensure(Number.isInteger(data) && data>=1 && data<=prev.versions.length,'报价版本不存在')
      const revised = quoteFrom(action === 'restore' ? prev.versions[data-1].input : data)
      ensure(json(revised.input) !== json(prev.input),'基础报价没有变化')
      if (action === 'revise') data = revised.input
      Object.assign(order,revised,{decision:null})
      if (prev.stage === 'repairing') order.stage = 'approval'
    } else {
      ensure(data === null && actions(prev).includes(action),'重复操作或当前状态不允许此操作')
      if (action === 'withdraw') Object.assign(order,{decision:null,stage:'approval'})
      else order = advance(order,action)
    }
  }
  const event = {seq,id,action,data,at}
  const price = pricing(order)
  const changed = !prev || prev.quote !== order.quote || prev.decision !== order.decision
  if (changed) order.versions.push({seq,input:order.input,quote:order.quote,decision:order.decision,price})
  order.history.push({event,stage:order.stage,version:order.versions.length,price})
  book.orders[id-101] = order
  book.events.push(event)
  return book
}

export function change(book,id,action,data=null,at=Date.now()) {
  const orders = book.orders.slice()
  const old = orders[id-101]
  if (old) orders[id-101] = {...old,versions:old.versions.slice(),history:old.history.slice()}
  return applyEvent({orders,events:book.events.slice()},{seq:book.events.length+1,id,action,data,at})
}

export function seed() {
  let book = empty()
  function add(id,action,data=null) {
    book = change(book,id,action,data,Date.UTC(2026,11,15,17,book.events.length*5))
  }
  for (const [id,issue,steps] of [
    [101,'slow',['diagnose','review']],[102,'boot',['diagnose','review']],
    [103,'heat',['diagnose']],[104,'network',[]],
    [105,'slow',['diagnose','review','approve','complete']]
  ]) {
    const input = sampleInput(id!==102)
    input.issue = issue
    input.hoursLow = issues[issue][3]
    input.hoursHigh = issues[issue][4]
    add(id,'create',input)
    for (const step of steps) add(id,step)
  }
  return book
}

// Accidental corruption check only. Replay also validates every field and transition.
function checksum(events) {
  let hash = 2166136261
  for (const ch of json(events)) hash = Math.imul(hash ^ ch.charCodeAt(0),16777619)
  return (hash>>>0).toString(16).padStart(8,'0')
}
export function backup(book) {
  return json({format:'benchside-ledger/1',events:book.events,check:checksum(book.events)})
}
export function readBackup(text) {
  ensure(typeof text === 'string' && text.length <= limit,'备份过大或无法读取')
  let data
  try {data = JSON.parse(text)} catch {throw Error('JSON 已损坏')}
  fields(data,['format','events','check'])
  ensure(data.format === 'benchside-ledger/1' && Array.isArray(data.events) && data.events.length <= 5000,'不支持的备份版本或记录数')
  const book = data.events.reduce(applyEvent,empty())
  ensure(checksum(book.events) === data.check,'备份校验失败')
  return book
}

export function importBackup(current,text,pristine=false) {
  const candidate = readBackup(text)
  ensure(candidate.events.length>0,'备份为空')
  const same = current.events.every((event,i)=>json(event) === json(candidate.events[i]))
  ensure(!(same && current.events.length === candidate.events.length),'重复备份，未导入')
  ensure(pristine || same,'备份较旧或历史分叉。为保护当前台账已拒绝覆盖')
  return candidate
}
// Stable, JSON-friendly projection. All amounts are integer USD cents.
export function snapshot(book,id) {
  const order = book.orders.find(o=>o.id===id)
  ensure(order,'工单不存在')
  const p = pricing(order)
  return {id,stage:order.stage,decision:order.decision,version:order.versions.length,
    subtotalCents:[...order.quote.subtotal],totalCents:p.total ? [...p.total] : null,
    addedCents:p.added,actions:actions(order)}
}
