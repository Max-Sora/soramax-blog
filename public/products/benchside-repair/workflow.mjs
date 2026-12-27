import {example,calculate,issues} from './estimate.mjs'
import {sampleInput,backup,change,readBackup,empty} from './ledger.mjs'
import {reconcile,demoLedger} from './compare.mjs'
import {parseJSON,handover,formOf,quoteInput,loadCase} from './case.mjs'

export const demo={schema:'repair-intake/1',caseId:'demo',findings:['display'],parts:[{sku:'p1',quantity:1,unitCents:100}],currency:'USD'}
const guard=(x,msg='字段、版本或类型不符合规范')=>{if(!x)throw Error(msg)}
const shape=(x,keys)=>guard(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===keys.split(' ').sort().join('|')&&keys.split(' ').every(k=>Object.hasOwn(x,k)))
export const partLimitCents=9999900
export function chooseIssue(fields,issue){
  guard(issue===''||typeof issue==='string'&&Object.hasOwn(issues,issue),'无效的症状类别')
  const rates=issues[issue]
  return {...fields,issue,fee:rates?String(rates[2]):'',
    hoursLow:rates?String(rates[3]):'',hoursHigh:rates?String(rates[4]):''}
}
const codes=['display','storage','memory','power','slow','boot','heat','network']
export function intake(x){
  shape(x,'schema caseId findings parts currency')
  guard(x.schema==='repair-intake/1'&&x.currency==='USD'&&typeof x.caseId==='string'&&/^demo(?:-[0-9]{1,6})?$/.test(x.caseId),'请使用匿名案件代码和 USD')
  guard(Array.isArray(x.findings)&&x.findings.length<=64&&x.findings.every(k=>codes.includes(k)),'发现项应为简短匿名代码')
  guard(Array.isArray(x.parts)&&x.parts.length<=128)
  let cents=0
  for(const part of x.parts){
    shape(part,'sku quantity unitCents')
    guard(['p1','p2','p3','p4','SSD','RAM','FAN','BAT'].includes(part.sku)&&Number.isSafeInteger(part.quantity)&&part.quantity>0&&part.quantity<=9999&&Number.isSafeInteger(part.unitCents)&&part.unitCents>=0,'检查配件代码、整件数量和整数美分')
    guard(part.unitCents<=Math.floor((partLimitCents-cents)/part.quantity),
      '交接配件合计超过 $99,999.00（9,999,900 美分），未导入。请核对数量和单价。')
    cents+=part.quantity*part.unitCents
  }
  // Findings describe observations. Only a manual symptom selection sets the fee and hours.
  const input={...sampleInput(false),issue:'',hoursLow:null,hoursHigh:null}
  if(x.parts.length)Object.assign(input,{parts:'known',partLow:cents/100,partHigh:cents/100})
  return {input,cents:x.parts.length?cents:null}
}
export function fieldsFor(input){
  const def=example()
  return {...formOf(input),fee:def.fees[input.issue]??'',dispatch:def.dispatch,perMile:def.perMile}
}
export function estimate(f){
  shape(f,Object.keys(fieldsFor(sampleInput())).join(' '))
  guard(Object.values(f).every(x=>typeof x==='string'&&x.length<=32&&/^[a-z0-9.]*$/.test(x)))
  guard(Object.hasOwn(issues,f.issue),'请先明确选择症状，再生成估单。')
  const {fee,dispatch,perMile,...basic}=f
  const input=quoteInput(basic)
  const q=calculate({...input,dispatch,perMile,fees:{[input.issue]:fee}})
  const standard=q.base===issues[q.issue][2]*100&&(!q.onsite||q.dispatch===1500&&q.perMile===200)
  return {input,q,standard}
}
export const quoteFile=f=>({tool:'repair-quote',inputs:f,result:{quote:estimate(f).q}})
const blank=()=>({origin:null,actual:null,tests:[]})
export function workspace(book=empty()){
  return {book,links:book.orders.map(blank),selected:book.orders[0]?.id??null}
}
// Eligibility belongs to an in-memory creation event. Never deserialize it.
const localOrders=new WeakSet()
export const evidenceMessage='结算状态未知。请导入含该单结算明细的完整工作簿。裸台账、单独结算单或收支流水不能证明是否已结算。 / Settlement unknown. Open the complete workbook with settlement details.'
export function missingEvidence(w,id=w.selected){
  const i=id-101
  return !w.links[i]?.actual && !localOrders.has(w.book.orders[i]?.history[0].event)
}
export function sample(){
  const w=workspace(readBackup(demoLedger()))
  for(const o of w.book.orders)localOrders.add(o.history[0].event)
  return w
}
const originKey=x=>JSON.stringify([x.caseId,x.findings.slice().sort(),x.parts.map(p=>[p.sku,p.quantity,p.unitCents]).sort()])
export function create(w,f,origin=null){
  const {input,standard}=estimate(f)
  guard(standard,'原台账固定检测费及交通单价。请导出自定义估单或点恢复标准费率后建单。')
  if(origin){
    intake(origin)
    guard(!w.links.some(t=>t.origin&&originKey(t.origin)===originKey(origin)),'相同交接记录已建单，请切换到原工单。')
  }
  const id=w.book.orders.length+101
  const book=change(w.book,id,'create',input)
  localOrders.add(book.orders.at(-1).history[0].event)
  return {book,links:[...w.links,{...blank(),origin}],selected:id}
}
export function transact(w,action,data=null){
  return {...w,book:change(w.book,w.selected,action,data)}
}
export function confirmBill(w,actual,html=null){
  guard(!missingEvidence(w),evidenceMessage)
  const report=reconcile(backup(w.book),w.selected,actual,html)
  guard(report.ok,'结算未通过 '+report.blocks.join(', '))
  const link=w.links[w.selected-101]
  if(link.actual){
    guard(Object.keys(actual).every(k=>actual[k]===link.actual[k]),'已确认过其他金额，禁止覆盖')
    return w
  }
  return replaceLink(w,{...link,actual:Object.freeze({...actual})})
}
function replaceLink(w,item){
  const links=w.links.slice()
  links[w.selected-101]=item
  return {...w,links}
}
export function recordTest(w,e){
  const i=w.selected-101,link=w.links[i]
  guard(['repairing','completed','collected'].includes(w.book.orders[i].stage),'请先完成报价决策')
  const tests=link.tests
  guard(tests.length<20&&(!tests.length||e.minutes>tests.at(-1).minutes),'复测最多 20 轮，累计分钟须递增')
  handover(e)
  return replaceLink(w,{...link,tests:[...tests,e]})
}
export function archive(w){
  return {format:'repair-workshop/1',ledger:JSON.parse(backup(w.book)),links:w.links,selected:w.selected}
}
export function restore(x){
  shape(x,'format ledger links selected')
  const w=workspace(readBackup(JSON.stringify(x.ledger)))
  guard(x.format==='repair-workshop/1'&&Array.isArray(x.links)&&w.links.length===x.links.length&&Number.isInteger(x.selected)&&w.book.orders[x.selected-101])
  const seen=new Set()
  for(const [i,t] of x.links.entries()){
    shape(t,'origin tests actual')
    w.selected=i+101
    if(t.origin!==null){
      intake(t.origin)
      guard(!seen.has(originKey(t.origin)),'交接编号重复')
      seen.add(originKey(t.origin))
      w.links[i].origin=t.origin
    }
    guard(Array.isArray(t.tests))
    for(const e of t.tests)w.links[i]=recordTest(w,e).links[i]
    if(t.actual!==null){
      // Reconstruct existing evidence only. A missing entry never grants authority.
      const check=reconcile(backup(w.book),w.selected,t.actual)
      guard(check.ok,'工作簿结算未通过 '+check.blocks.join(', '))
      w.links[i].actual=Object.freeze({...t.actual})
    }
  }
  return {...w,selected:x.selected}
}
export function readFileData(text){
  guard(new TextEncoder().encode(text).length<=262144,'文件超过 256 KiB')
  const x=parseJSON(text)
  if(x.schema==='repair-intake/1')return {f:fieldsFor(intake(x).input),origin:x}
  if(x.tool==='repair-quote'){
    shape(x,'tool inputs result')
    shape(x.result,'quote')
    guard(JSON.stringify(estimate(x.inputs).q)===JSON.stringify(x.result.quote),'估单与重算金额不一致')
    return {f:x.inputs,origin:null}
  }
  if(x.format==='repair-workshop/1')return {w:restore(x)}
  if(x.format==='benchside-ledger/1'){
    const w=workspace(readBackup(text))
    guard(w.selected,'空台账')
    return {w}
  }
  if(x.format==='soramax.repair/1'){
    const {state}=loadCase(text)
    return {f:fieldsFor(state.order.input),origin:null}
  }
  throw Error('不支持的格式。请检查交接、估单或台账版本。')
}
