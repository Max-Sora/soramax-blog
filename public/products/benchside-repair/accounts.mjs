import {issues,money,amount} from './estimate.mjs'
import {archive,restore,workspace,missingEvidence,evidenceMessage} from './workflow.mjs'
import {backup} from './ledger.mjs'
import {pricing} from './status.mjs'
import {reconcile} from './compare.mjs'
import {strict} from './strict.mjs'

const json=JSON.stringify
const requireValid=(ok,message)=>{if(!ok)throw Error(message)}
const enc=new TextEncoder()
export const headers={
 history:'ticket,day,issue,lowCents,highCents,settledCents',
 cash:'entry,ticket,day,type,cents'
}
export const emptyBooks=()=>({history:[],cash:[]})
const validDay=s=>/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const number=s=>/^(0|[1-9]\d{0,9})$/.test(s)
export function toCSV(data,key){
 const cols=headers[key].split(',')
 return [headers[key],...data[key].map(r=>cols.map(c=>r[c]??'').join(','))].join('\r\n')+'\r\n'
}
function parseRows(raw,kind){
 requireValid(typeof raw==='string'&&enc.encode(raw).length<=262144,'CSV 超过 256 KiB')
 const lines=raw.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n')
 requireValid(lines.shift()===headers[kind]&&lines.length>0,'请使用 CSV 模板的原表头和匿名代码 / Invalid CSV header')
 return lines.map((line,i)=>{
  const bad='第 '+(i+2)+' 行不符合模板 / Invalid row '+(i+2)
  const a=line.split(',')
  if(kind==='history'){
   const [ticket,day,issue,low,high,settled]=a
   requireValid(a.length===6&&/^H-[1-9]\d{0,5}$/.test(ticket)&&validDay(day)&&Object.hasOwn(issues,issue)&&
    number(low)&&number(high)&&+low<=+high&&(settled===''||number(settled)),bad)
   return {ticket,day,issue,lowCents:+low,highCents:+high,settledCents:settled===''?null:+settled}
  }
  const [entry,ticket,day,type,cents]=a
  requireValid(a.length===5&&/^E-[1-9]\d{0,7}$/.test(entry)&&/^(H|IRV)-[1-9]\d{0,5}$/.test(ticket)&&
   validDay(day)&&['income','refund','expense'].includes(type)&&number(cents)&&+cents>0,bad)
  return {entry,ticket,day,type,cents:+cents}
 })
}
// Validate the whole batch before replacing any state. Reusing a row ID is never an update.
export function append(w,prior,files){
 const data={history:[...prior.history],cash:[...prior.cash]}
 for(const file of files){
  const kind=Object.keys(headers).find(k=>file.replace(/^\uFEFF/,'').split(/\r?\n/,1)[0]===headers[k])
  requireValid(kind,'表头有误，请下载模板 / Unexpected header')
  data[kind].push(...parseRows(file,kind))
 }
 requireValid(data.history.length<=500&&data.cash.length<=2000,'最多 500 张历史单、2000 条收支')
 const ids=new Set(w.book.orders.map(o=>'IRV-'+o.id))
 for(const row of data.history){
  requireValid(!ids.has(row.ticket),'重复历史单 / Duplicate '+row.ticket)
  ids.add(row.ticket)
 }
 const entries=new Set()
 for(const row of data.cash){
  requireValid(ids.has(row.ticket),'无对应工单 / Unknown ticket '+row.ticket)
  requireValid(!entries.has(row.entry),'重复收支编号 / Duplicate '+row.entry)
  entries.add(row.entry)
 }
 return data
}
const delta=(n,p)=>n===null||!p?null:[n-p[0],n-p[1]]
export const band=(n,p)=>n===null||!p?null:n<p[0]?n-p[0]:n>p[1]?n-p[1]:0
export function rows(w,data){
 const all=data.history.map(r=>({ticket:r.ticket,day:r.day,issue:r.issue,initial:[r.lowCents,r.highCents],allowed:[r.lowCents,r.highCents],settled:r.settledCents}))
 for(const o of w.book.orders){
  const a=w.links[o.id-101].actual
  all.push({ticket:'IRV-'+o.id,day:new Date(o.history[0].event.at).toISOString().slice(0,10),issue:o.input.issue,
    initial:o.versions[0].quote.total,allowed:pricing(o).total,settled:a?.totalCents??null})
 }
 const map=new Map(all.map(r=>[r.ticket,Object.assign(r,{income:0,refund:0,expense:0,count:0})]))
 for(const e of data.cash){const r=map.get(e.ticket);r[e.type]+=e.cents;r.count++}
 return all.map(r=>{
   const paid=r.income-r.refund
   return {...r,paid,net:paid-r.expense,versusFirst:delta(r.settled,r.initial),versusLast:delta(r.settled,r.allowed),
    outside:band(r.settled,r.allowed),gap:r.settled===null?null:paid-r.settled}
 })
}
export function auditLines(order,report){
 const q=order.quote,start=order.versions[0].quote,p=pricing(order),r=report.result
 const pair=n=>[n,n]
 return [
 ['检测 / Diagnosis',pair(start.base),pair(q.base),r.lines.diagnostic],
 ['交通 / Travel',pair(start.travel),pair(q.travel),r.lines.travel],
 ['人工 / Labor',start.labor,q.labor,r.lines.labor],
 ['配件 / Parts',start.parts,q.parts,r.lines.parts],
 ['追加 / Transfer',[0,0],pair(p.added),report.claimedExtra??r.lines.extra],
 ['申报 / Claim',start.total,p.total,r.claimed]
 ].map(([name,first,last,value])=>({name,first,last,value,delta:delta(value,last),outside:band(value,last)}))
}
export function verifyReceipt(w,text){
 const raw=strict(text,262144)
 requireValid(raw?.format==='benchside-settlement/1'&&Number.isInteger(raw.id),'需要匿名结算 JSON')
 requireValid(!missingEvidence(w,raw.id),evidenceMessage)
 const actual={version:raw.version,hours100:raw.hours100,partsCents:raw.lines?.parts,extraCents:raw.lines?.extra,totalCents:raw.claimed}
 const report=reconcile(backup(w.book),raw.id,actual)
 requireValid(report.ok&&json(raw)===json({format:raw.format,...report.result}),'结算与当前版本、授权或明细不符')
 const saved=w.links[raw.id-101].actual
 requireValid(!saved||Object.keys(actual).every(k=>actual[k]===saved[k]),'已确认其他金额，禁止覆盖')
 return {id:raw.id,actual}
}
export const fmt=n=>n===null?'待定 / TBD':money(n)
export const range=p=>p?amount(p):'待定 / TBD'
export const diff=p=>p?p.map(n=>(n>0?'+':'')+money(n)).join(' / '):'—'
export const columns=['工单 / Ticket','日期 / Day','症状 / Issue','初价 / First','现价 / Current','结算 / Settled','偏离区间 / Outside','实收净额 / Paid','收款差 / Gap','支出 / Expense','净额 / Net']
export function cells(r){
 return [r.ticket,r.day,issues[r.issue].slice(0,2).join(' / '),range(r.initial),range(r.allowed),fmt(r.settled),fmt(r.outside),fmt(r.paid),fmt(r.gap),fmt(r.expense),fmt(r.net)]
}
export async function seal(payload){
 const digest=await crypto.subtle.digest('SHA-256',enc.encode(json(payload)))
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function pack(w,data,lang){
 const body={format:'repair-archive/1',currency:'USD',lang,work:w.book.orders.length?archive(w):null,
   history:toCSV(data,'history'),cash:toCSV(data,'cash')}
 const text=json({...body,check:await seal(body)})
 requireValid(enc.encode(text).length<=1048576,'档案超过 1 MiB')
 return text
}
export function paperArchive(w,data,text){
 const table=(cols,lines)=>'<table><tr>'+cols.map(k=>'<th>'+k+'</th>').join('')+'</tr>'+
  lines.map(arr=>'<tr>'+arr.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</table>'
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src '+
  "'none'; style-src 'unsafe-inline'"+'"><title>维修档案 / Repair archive</title><style>body{font:15px system-ui;color:#143533;margin:3%}section{overflow:auto}table{border-collapse:collapse}th,td{padding:8px;text-align:left;border-bottom:1px solid #ccd}th{background:#e9f4ef}@media print{body{font-size:10px}section{overflow:visible}tr{break-inside:avoid}}</style><h1>维修档案 / Repair archive</h1><p>USD · 匿名模拟，非付款凭证 / Simulation only. Reopen in Benchside.</p><section>'+
  table(columns,rows(w,data).map(cells))+'</section><h2>收支流水 / Cash journal</h2><section>'+
  table(['编号 / ID','工单 / Ticket','日期 / Day','类别 / Type','金额 / Amount'],data.cash.map(e=>[e.entry,e.ticket,e.day,({income:'收入',expense:'支出',refund:'退款'})[e.type]+' / '+e.type,money(e.cents)]))+
  '</section><script type="application/json" id="archive">'+text.replaceAll('<','\\u003c')+'</script></html>'
}
export async function reopen(raw){
 requireValid(enc.encode(raw).length<=2097152,'文件超过 2 MiB')
 const embedded=raw.match(/<script type="application\/json" id="archive">([^<]+)<\/script>/)
 const text=embedded?embedded[1]:raw
 const input=strict(text,1048576)
 requireValid(input?.format==='repair-archive/1'&&[0,1].includes(input.lang),'档案格式有误 / Invalid archive')
 const w=input.work===null?workspace():restore(input.work)
 const files=[]
 for(const k of ['history','cash'])if(input[k]!==headers[k]+'\r\n')files.push(input[k])
 const data=append(w,emptyBooks(),files)
 const packed=await pack(w,data,input.lang)
 requireValid(packed===text&&(!embedded||paperArchive(w,data,packed)===raw),'档案内容与重算不一致 / Archive mismatch')
 return {w,data,lang:input.lang}
}
