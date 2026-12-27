import {checkpoint,resume,continuation} from './recovery.mjs'
import {archive,restore,workspace} from './workflow.mjs'
import {importBackup} from './ledger.mjs'
import {seal} from './accounts.mjs'
import {strict} from './strict.mjs'

export const byteLimit=2000000
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const conflict='本机版本冲突。请先导出工作簿，再打开最新本机记录。'
export function checkVersion(stored,expected){
  if((stored?.stamp??null)!==expected)throw Error(conflict)
}
export async function localRecord(w,data,lang,auto,prior){
  const point=await checkpoint(w,data,lang)
  const next=await resume(point.content)
  if(prior&&prior.key===point.key&&prior.revision!==point.revision)
    continuation(prior.w,prior.data,next)
  const body={generation:(prior?.generation??0)+1,auto,content:point.content}
  const record={...body,stamp:await seal(body)}
  return {record,verified:{...next,...record}}
}
export async function verifyLocal(record){
  if(record===undefined)return null
  const {generation,auto,content,stamp}=record
  if(!Number.isSafeInteger(generation)||generation<1||typeof auto!=='boolean'||
     typeof content!=='string'||stamp!==await seal({generation,auto,content}))
    throw Error('本机副本校验失败。请使用已导出的断点。')
  return {...record,...await resume(content)}
}

// A bare ledger carries events only. Retain attached records from the verified prefix.
export function extendLedger(w,text){
  const parsed=strict(text,byteLimit)
  const book=importBackup(w.book,JSON.stringify(parsed))
  const file=archive(workspace(book))
  for(const [i,t] of w.links.entries())file.links[i]=t
  if(w.book.events.length)file.selected=book.events.at(-1).id
  return restore(file)
}

export function checkWorkbook(w,data,candidate){
  if(!w.book.orders.length||!candidate.book.orders.length)return
  const left=w.book.events[0],right=candidate.book.events[0]
  if(left.at!==right.at)return
  const old=archive(w),next=archive(candidate)
  if(equal(old.ledger,next.ledger)&&equal(old.links,next.links))throw Error('重复工作簿，未导入')
  // Require a consistent branch even when restoring a complete workbook.
  if(!equal(left,right))throw Error('收机记录不一致，未覆盖')
  const links=w.links.map((link,i)=>({...link,origin:link.origin??candidate.links[i]?.origin}))
  continuation({...w,links},data,{w:candidate,data})
}
