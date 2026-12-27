// Browser computation subset: stock / synthetic single-ticket workflow. No storage or network.
import { calculate, example } from './estimate.mjs'

export const catalog = { SSD:'固态硬盘', RAM:'内存条', FAN:'散热风扇', BAT:'电池' }
export const phases = ['初修','返修']
export const verbs = {create:'新建', receive:'入库', add:'增需', cut:'减需', reserve:'预留',
  release:'释放', issue:'领用', back:'退件', price:'改价', rework:'登记返修'}

function check(ok, message) {
  if (!ok) throw Error(message)
}
function qty(n) {
  check(Number.isInteger(n) && n > 0 && n <= 999, '件数须为 1 至 999 的整数')
  return n
}
export function units(value, max = 99999) {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value))
  check(m && ['string','number'].includes(typeof value), '请输入非负数，最多两位小数')
  const n = Number(m[1])*100 + Number((m[2] || '').padEnd(2,'0'))
  check(n <= max*100, '数值上限为 ' + max)
  return n
}
// Stored cost inputs are integer cents, hundredths of an hour, or basis points.
export const defaults = {
  hours:125, wage:3200, trip:800, risk:1000, redoHours:75, replacement:1200,
  actualHours:50, shipping:1800, buy:12500, goal:5000, low:22000, mid:28000, high:34000
}
export function validate(quote, costs) {
  calculate(quote)
  for (const key of Object.keys(defaults)) {
    const max = ['hours','risk','redoHours','actualHours'].includes(key) ? 10000 : 9999900
    check(Number.isInteger(costs[key]) && costs[key] >= 0 && costs[key] <= max, '成本或情景参数超出范围')
  }
  check(costs.low <= costs.mid && costs.mid <= costs.high, '成交价应满足保守 ≤ 基准 ≤ 乐观')
}

export function balance(s, b) {
  let reserved = 0, issued = 0
  for (const o of s.orders) for (const line of o.lines) {
    const a = line.alloc[b.id]
    if (a) { reserved += a.reserved; issued += a.issued }
  }
  const onHand = b.qty - issued
  return {reserved,issued,onHand,free:onHand-reserved}
}
function allocated(line, kind) {
  return Object.values(line.alloc).reduce((n,a)=> n+a[kind],0)
}
export function position(s, line) {
  const reserved = allocated(line,'reserved'), issued = allocated(line,'issued')
  const open = line.qty - reserved - issued
  const free = s.batches.filter(b=>b.sku===line.sku).reduce((n,b)=>n+balance(s,b).free,0)
  return {reserved,issued,open,free,short:Math.max(0,open-free)}
}
export function overview(s, sku) {
  const sum = {onHand:0,reserved:0,free:0,issued:0}
  for (const b of s.batches.filter(b=>b.sku===sku)) {
    const row = balance(s,b)
    for (const k in sum) sum[k] += row[k]
  }
  const demand = s.orders.flatMap(o=>o.lines).filter(l=>l.sku===sku).reduce((n,l)=>n+l.qty,0)
  return {...sum,short:Math.max(0,demand-sum.onHand-sum.issued)}
}

export function empty() {
  return {batches:[],orders:[],log:[]}
}

// One private draft per command. A public revision is the number of committed entries.
export function apply(state, command) {
  const {rev,type,order,sku,n} = command
  check(rev === state.log.length,'操作已处理或页面已过期，请核对流水')
  check(Object.hasOwn(verbs,type),'不支持的操作')
  const s = structuredClone(state)
  const e = {type,rev,parts:[]}
  if (type === 'create') {
    e.order = 'IRV-' + (101+s.orders.length)
    s.orders.push({id:e.order,quote:example(command.known !== false), costs:{...defaults}, lines:[],phase:0})
  } else if (type === 'receive') {
    check(Object.hasOwn(catalog,sku),'请选择零件')
    const unit = command.unit
    check(Number.isInteger(unit) && unit >= 0 && unit <= 9999900, '批次单价无效')
    const id = 'B'+String(s.batches.length+1).padStart(3,'0')
    s.batches.push({id,sku,qty:qty(n),unit})
    Object.assign(e,{sku,n,parts:[{id,n,unit}]})
  } else {
    const o = s.orders.find(x=>x.id===order)
    check(o,'未找到工单')
    e.order = order
    if (type === 'price') {
      const {quote,costs} = structuredClone(command)
      validate(quote,costs)
      check(quote.parts !== 'none' || !o.lines.some(l=>!l.phase), '仍有初修用件，请先退件、释放并减去需求')
      check(!o.phase || o.lines.some(l=>!l.phase) || quote.parts==='none','纯人工初修已锁定，请保持无需配件')
      Object.assign(o,{quote,costs})
    } else if (type === 'rework') {
      check(!o.phase,'已登记返修')
      check(o.lines.every(l=>position(s,l).issued===l.qty) &&
        (o.lines.length || o.quote.parts==='none'),'请先领齐初修零件，或将报价设为无需配件')
      o.phase = 1
    } else {
      check(Object.hasOwn(catalog,sku),'请选择零件')
      Object.assign(e,{sku,n:qty(n)})
      let l = o.lines.find(x=>x.sku===sku && x.phase===o.phase)
      if (type === 'add') {
        check(o.phase || o.quote.parts!=='none','初修报价为无需配件，请先调整报价')
        if (!l) {
          l = {sku,phase:o.phase,qty:0,alloc:{}}
          o.lines.push(l)
        }
        l.qty = qty(l.qty+n)
      } else {
        check(l,'当前阶段没有此用件需求')
        const p = position(s,l)
        if (type === 'cut') {
          check(n<=p.open,'只能减去尚未预留的需求')
          l.qty -= n
          if (!l.qty) o.lines = o.lines.filter(x=>x!==l)
        } else {
          check(type!=='reserve' || n<=p.open,'超过未预留需求')
          let left = n
          const batches = s.batches.filter(b=>b.sku===sku)
          // Reverse the newest allocation first for releases and returns.
          if (type==='release' || type==='back') batches.reverse()
          for (const b of batches) {
            const a = l.alloc[b.id] ?? {reserved:0,issued:0}
            const available = type==='reserve' ? balance(s,b).free : type==='back' ? a.issued : a.reserved
            const take = Math.min(available,left)
            if (!take) continue
            if (type==='reserve') a.reserved += take
            if (type==='release') a.reserved -= take
            if (type==='issue') { a.reserved -= take; a.issued += take }
            if (type==='back') a.issued -= take
            l.alloc[b.id] = a
            e.parts.push({id:b.id,n:take,unit:b.unit})
            left -= take
            if (!left) break
          }
          check(!left, type==='reserve'?'可用库存不足':type==='back'?'超过本单已领件数':'本单预留不足')
        }
      }
    }
    e.phase = o.phase
  }
  s.log.push(e)
  return s
}

const round = (a,b,scale=100)=>Math.floor((a*b+scale/2)/scale)
export function report(s,o) {
  const q = calculate(o.quote), c = o.costs
  let issuedCost=0, reservedCost=0, short=0, pending=0
  const lines = o.lines.map(l=>{
    const p = position(s,l)
    let cost=0, need=p.open
    const detail=[]
    for (const b of s.batches.filter(b=>b.sku===l.sku)) {
      const {issued=0,reserved=0} = l.alloc[b.id] || {}
      const planned = Math.min(need,balance(s,b).free)
      need -= planned
      if (!(issued+reserved+planned)) continue
      detail.push({id:b.id,unit:b.unit,issued,reserved,planned})
      issuedCost += issued*b.unit
      reservedCost += reserved*b.unit
      cost += (issued+reserved+planned)*b.unit
    }
    short += need
    pending += l.qty-p.issued
    return {...p,sku:l.sku,phase:l.phase,qty:l.qty,cost:need?null:cost,detail}
  })
  const missing = !q.noParts && !lines.some(l=>!l.phase)
  const parts = short || missing ? null : lines.reduce((v,l)=>v+l.cost,0)
  const labor = round(c.hours,c.wage)
  const exposure = round(c.redoHours,c.wage)+c.replacement
  const reserve = o.phase ? 0 : round(exposure,c.risk,10000)
  const extra = o.phase ? round(c.actualHours,c.wage) : 0
  const cost = parts===null ? null : parts+labor+c.trip+reserve+extra
  const margin = cost===null || !q.total ? null : q.total.map(t=>t-cost)
  const scenarios = ['low','mid','high'].map(key=>{
    const sale = c[key]
    if (cost===null) return {sale,limit:null,profit:null,gap:null,loss:null}
    const net = sale-c.shipping-cost
    const profit = net-c.buy
    return {sale,limit:net-c.goal,profit,gap:Math.max(0,c.goal-profit),loss:Math.max(0,-profit)}
  })
  return {q,lines,issuedCost,reservedCost,short,missing,pending,parts,labor,exposure,reserve,extra,cost,margin,scenarios}
}
