import {example,calculate,issues,englishFile} from './estimate.mjs'
import {readBackup,seed,change,sampleInput,backup} from './ledger.mjs'
import {pricing} from './status.mjs'

export function hundredths(value) {
  if (typeof value!=='string' || !/^\d{1,10}(\.\d{1,2})?$/.test(value)) throw Error('请输入非负数字，最多两位小数')
  const [whole,fraction=''] = value.split('.')
  return Number(whole)*100 + Number(fraction.padEnd(2,'0'))
}
const dollars = value => (value/100).toFixed(2)
const splitRange = value => {
  const [a,b=a] = value.split(' – ')
  return [a,b]
}

// Recognise only the offline BIZ01 export. Never insert uploaded markup into a document.
export function readEstimate(text) {
  try {
    if(typeof text!=='string'||text.length>50000) throw Error()
    const html=text.trim().replaceAll('\r\n','\n')
    const rows=Array.from(html.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g),m=>m.slice(1))
    const [diagnostic,travel,labor,parts]=rows
    const usd = raw => dollars(hundredths(raw.replace(/^\$/,'').replaceAll(',','')))
    const input=example()
    input.issue=Object.keys(issues).find(id=>issues[id][1]===diagnostic[1])
    input.fees[input.issue]=usd(diagnostic[2])
    if (travel[1]==='Drop-off') input.visit='dropoff'
    else {
      const [,dispatch,miles,rate]=travel[1].match(/^(\$[\d,.]+) \+ ([\d.]+) mi × (\$[\d,.]+)\/mi$/)
      Object.assign(input,{dispatch:usd(dispatch),miles,perMile:usd(rate)})
    }
    const [,hours,hourly]=labor[1].match(/^([\d. –]+) h × (\$[\d,.]+)\/h$/)
    const [hoursLow,hoursHigh]=splitRange(hours)
    Object.assign(input,{hoursLow,hoursHigh,hourly:usd(hourly)})
    if (parts[1]==='No parts required') input.parts='none'
    else if (parts[2]!=='TBD') {
      const [partLow,partHigh]=splitRange(parts[2]).map(usd)
      Object.assign(input,{parts:'known',partLow,partHigh})
    }
    const q=calculate(input)
    if(englishFile(q).replaceAll('\r\n','\n')!==html) throw Error()
    return q
  } catch { throw Error('估单格式或金额不符，请使用原估价站导出的英文 HTML') }
}

export function demoLedger() {
  let b=seed()
  for(const [id,action,data=null] of [
    [101,'approve'],[101,'revise',{...sampleInput(),partLow:65,partHigh:95}],
    [101,'approve'],[101,'complete'],[103,'review'],[103,'decline'],[103,'complete']
  ]) b=change(b,id,action,data,Date.UTC(2026,11,16,12,b.events.length))
  return backup(b)
}

export const reasons={
  unknown:'配件报价未定，不能结算。',consent:'当前版本没有有效同意记录。',stage:'尚未完工或取机。',
  stale:'报价版本已变化，请重新核对。',hours:'实际工时超出报价区间。',parts:'配件费超出报价区间。',
  extra:'追加费用与授权不符。',range:'申报总额超出当前授权范围。',mismatch:'申报总额与逐项重算不符。',
  source:'导入估单与本单所有基础报价均不匹配。'
}
const between = (n,pair) => pair && n>=pair[0] && n<=pair[1]
const subtract = (a,b) => a && b ? a.map((n,i)=>n-b[i]) : null
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b)

export function inspect(text,id,estimateText=null) {
  const order=readBackup(text).orders.find(o=>o.id===id)
  if(!order) throw Error('未找到工单')
  const external=estimateText===null ? null : readEstimate(estimateText)
  const eventsBySeq=new Map(order.history.map(h=>[h.event.seq,h.event.action]))
  const versions=order.versions.map((v,i)=>({
    version:i+1,seq:v.seq,action:eventsBySeq.get(v.seq),
    base:v.quote.total,extra:v.price.added,total:v.price.total,
    matches:!!external && same(v.quote,external)
  }))
  const last=versions.at(-1)
  const consent=order.decision==='approve' && last.action==='approve' ? last.seq : null
  const blocks=[]
  if(!order.quote.total) blocks.push('unknown')
  if(!consent) blocks.push('consent')
  if(!['completed','collected'].includes(order.stage)) blocks.push('stage')
  if(external && !versions.some(v=>v.matches)) blocks.push('source')
  return {order,versions,external,consent,blocks}
}

export function proposal(text,id) {
  const {order}=inspect(text,id)
  const q=order.quote,p=pricing(order)
  if(!q.parts) return null
  const mid = pair=>Math.floor((pair[0]+pair[1])/2)
  const hours100=mid(q.hours),partsCents=mid(q.parts)
  const totalCents=q.base+q.travel+Math.round(hours100*q.hourly/100)+partsCents+p.added
  return {version:order.versions.length,hours100,partsCents,extraCents:p.added,totalCents}
}

// Rebuild from the original journal on every check. Supplied totals are claims only.
export function reconcile(text,id,actual,estimateText=null) {
  const {order,versions,external,consent,blocks}=inspect(text,id,estimateText)
  const keys=['version','hours100','partsCents','extraCents','totalCents']
  if(!actual || Object.keys(actual).length!==keys.length ||
    !keys.every(k=>Object.hasOwn(actual,k)&&Number.isSafeInteger(actual[k])&&actual[k]>=0&&actual[k]<=9999999999)
    || actual.hours100>10000) throw Error('结算输入必须是有效的非负整数，工时最多 100 小时')
  const {version,hours100,partsCents,extraCents,totalCents}=actual
  const q=order.quote, latest=versions.at(-1)
  if(version!==latest.version) blocks.push('stale')
  if(!between(hours100,q.hours)) blocks.push('hours')
  if(q.parts&&!between(partsCents,q.parts)) blocks.push('parts')
  if(extraCents!==latest.extra) blocks.push('extra')
  const labor=Math.round(q.hourly*hours100/100)
  const travel=q.dispatch+Math.round(q.miles*q.perMile/100)
  const sum=q.base+travel+labor+partsCents+latest.extra
  if(latest.total&&!between(totalCents,latest.total)) blocks.push('range')
  if(totalCents!==sum) blocks.push('mismatch')
  const initial=versions[0].base
  const result={id,version:latest.version,consentSeq:consent,initial,base:latest.base,allowed:latest.total,
    baseChange:subtract(latest.base,initial),changes:differences(order.versions[0].quote,q),hours100,hourly:q.hourly,
    lines:{diagnostic:q.base,travel,labor,parts:partsCents,extra:latest.extra},
    calculated:sum,claimed:totalCents,
    fromLimits:latest.total?.map(n=>sum-n)??null}
  if(!q.parts) {
    result.lines.parts=null
    result.calculated=null
  }
  return {ok:blocks.length===0,blocks,result,versions,reference:external?.total??null}
}

export async function submit() {
  throw Error('裸台账不能确认结算，请导入含结算明细的完整工作簿。')
}
// Signed changes in both endpoints, in cents. An unknown comparison stays unknown.
export function differences(a,b) {
  const fixed = n=>[n,n]
  return {
    diagnostic:subtract(fixed(b.base),fixed(a.base)),
    travel:subtract(fixed(b.travel),fixed(a.travel)),
    labor:subtract(b.labor,a.labor),
    parts:subtract(b.parts,a.parts)
  }
}
