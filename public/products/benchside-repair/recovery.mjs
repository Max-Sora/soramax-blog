import {pack,reopen,seal} from './accounts.mjs'
import {backup,readBackup} from './ledger.mjs'
import {reconcile} from './compare.mjs'
import {slip} from './slip.mjs'
import {strict} from './strict.mjs'

const bytes=x=>new TextEncoder().encode(x).length
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const prefix=(a,b)=>a.length<=b.length&&a.every((x,i)=>equal(x,b[i]))
const requireOk=(ok,msg)=>{if(!ok)throw Error(msg)}
export function replayAt(book,seq){
  requireOk(Number.isSafeInteger(seq)&&seq>0&&seq<=book.events.length,'事件序号无效')
  return readBackup(backup({events:book.events.slice(0,seq)}))
}
export function continuation(w,data,next){
  const {w:b,data:d}=next
  const valid=prefix(w.book.events,b.book.events)&&prefix(data.history,d.history)&&prefix(data.cash,d.cash)
    &&w.links.every(({origin,tests,actual},i)=>{
      const t=b.links[i]
      return t&&equal(origin,t.origin)&&prefix(tests,t.tests)&&(!actual||equal(actual,t.actual))
    })
  requireOk(valid,'旧版、分叉或缺少原有明细。当前记录未更改。')
  const count=b.book.events.length-w.book.events.length
  requireOk(count||!equal(data,d)||!equal(w.links,b.links),'重复断点，未导入')
  return count
}
const head='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>维修结算 / Repair settlement</title><style>body{font:15px/1.5 system-ui;max-width:700px;margin:2em auto;padding:0 14px;color:#193639}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccd;padding:6px;text-align:left}td:last-child{text-align:right;font-variant-numeric:tabular-nums}h1{font-size:1.6em}h2{font-size:1.2em}tr{break-inside:avoid}@media print{body{font-size:11px;margin:auto}}</style>'
function paper(w,text){
  const id=w.selected, actual=w.links[id-101].actual
  requireOk(actual,'须有完整的结算证据')
  const report=reconcile(backup(w.book),id,actual)
  requireOk(report.ok,'明细无法复算')
  return head+slip(report.result)+'<p>内含全部匿名工单与收支。请在工作台点「续接文件」重开。<br>Includes the entire synthetic journal. Use Resume file to reopen.</p><script id="checkpoint" type="application/json">'+text.replaceAll('<','\\u003c')+'</script></html>'
}
export async function checkpoint(w,data,lang,printable=false){
  requireOk(w.book.events.length,'请先建单')
  const body={format:'benchside-resume/1',journal:JSON.parse(await pack(w,data,lang))}
  const text=JSON.stringify(body)
  const content=printable?paper(w,text):text
  const checked=await resume(content)
  return {content,key:checked.key,revision:checked.revision}
}
export async function resume(content){
  requireOk(bytes(content)<=2097152,'断点超过 2 MiB')
  const embedded=content.match(/<script id="checkpoint" type="application\/json">([^<]+)<\/script>/)
  const raw=embedded?embedded[1]:content
  const {format,journal}=strict(raw,2097152)
  requireOk(format==='benchside-resume/1'&&JSON.stringify({format,journal})===raw,'断点格式不正确')
  const result=await reopen(JSON.stringify(journal))
  const w=result.w
  requireOk(w.book.events.length&&(!embedded||paper(w,raw)===content),'结算页面与重算不符')
  // Presentation language and selection are not business revisions.
  const key='resume-'+await seal(w.book.events[0])
  const revision=await seal([journal.work.ledger,journal.work.links,journal.history,journal.cash])
  return {...result,key,revision}
}
