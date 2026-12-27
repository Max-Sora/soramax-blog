import {seal} from './accounts.mjs'
import {missingEvidence} from './workflow.mjs'

import {checkVersion,verifyLocal} from './local-book.mjs'

// The optional user-saved journal has its own key, separate from settlement fingerprints.
const localKey='local-book/1'
export async function readLocal(){
  let db,record
  try{
    db=await connect()
    record=await new Promise((ok,fail)=>{
      const tx=db.transaction('tickets','readonly')
      const get=tx.objectStore('tickets').get(localKey)
      tx.oncomplete=()=>ok(get.result)
      tx.onabort=()=>fail(Error(unavailable))
    })
  }catch{throw Error(unavailable)}
  finally{db?.close()}
  return verifyLocal(record)
}
const unavailable='无法校验本机结算记录，已停止操作。请使用支持本地存储的同一浏览器及原地址。'
const conflict='本机已见该工单的其他结算，禁止覆盖。请导入原完整工作簿。'
const known='本机已有该样例的历史，无法重置结算。请导入原完整工作簿。'
const identity=o=>[o.id,o.history[0].event.at]
export async function fingerprints(w,mode){
  return Promise.all(w.book.orders.flatMap((o,i)=>{
    const a=w.links[i].actual
    if(!a && mode==='confirm')return []
    const data=a?[a.version,a.hours100,a.partsCents,a.extraCents,a.totalCents,
      o.history.map(h=>h.event).filter(e=>e.action!=='collect')]:null
    return [Promise.all([seal(identity(o)),data?seal(data):null])]
  }))
}
function connect(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('soramax.products.benchside-repair.v1',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('tickets')
    request.onerror=request.onblocked=()=>reject(Error(unavailable))
    request.onsuccess=()=>resolve(request.result)
  })
}
export async function protect(w,mode='import',current=null,head=null,slot=null){
  if(current){
    for(const o of current.book.orders){
      const next=w.book.orders[o.id-101]
      if(current.links[o.id-101].actual && next && identity(o)[1]===identity(next)[1] && missingEvidence(w,o.id))
        throw Error('当前工单已有结算，不能用缺失明细的文件替换。请导入完整工作簿。')
    }
  }
  if(!w.book.orders.length)return w
  let db,why=unavailable
  try{
    const pairs=await fingerprints(w,mode)
    db=await connect()
    await new Promise((resolve,reject)=>{
      // All requests share one serialized read/write transaction, including imports.
      const tx=db.transaction('tickets','readwrite')
      const store=tx.objectStore('tickets')
      tx.oncomplete=resolve
      tx.onabort=()=>reject(Error(why))
      if(slot){
        const get=store.get(localKey)
        get.onsuccess=()=>{
          try{
            checkVersion(get.result,slot.expected)
            if(slot.record)store.put(slot.record,localKey)
          }catch(e){why=e.message;tx.abort()}
        }
      }
      if(head){
        const get=store.get(head.key)
        get.onsuccess=()=>{
          if(why!==unavailable)return
          if(get.result && get.result!==head.revision && get.result!==head.previous){
            why='断点版本冲突，请重开最新断点。当前记录未更改。'
            tx.abort()
          }else store.put(head.revision,head.key)
        }
      }
      for(const [key,value] of pairs){
        const get=store.get(key)
        get.onsuccess=()=>{
          if(why!==unavailable)return
          const old=get.result
          if(mode==='demo'){
            if(old!==undefined){why=known;tx.abort()}
          }else if(value){
            if((old==='?' && mode==='confirm') || (old && old!=='?' && old!==value)){
              why=old==='?'?known:conflict
              tx.abort()
            }else if(old!==value)store.put(value,key)
          }else if(old===undefined)store.add('?',key)
        }
      }
    })
    return w
  }catch{throw Error(why)}
  finally{db?.close()}
}
