import {readProject,project} from './drift.mjs'

const own=r=>r.id.startsWith('adcdrift.')
const index=p=>new Map((p?.records??[]).map(r=>[r.id,r]))
const assert=(v,message)=>{if(!v)throw Error(message)}
const sameType=(a,b)=>['kind','unit','source'].every(k=>a[k]===b[k])
function freeze(o){
  if(o&&typeof o==='object'){
    for(const v of Object.values(o))freeze(v)
    Object.freeze(o)
  }
  return o
}

// A proposal is isolated from the caller's records. No changes are applied by
// constructing it. Confirmation must refer to this exact immutable change list.
function proposal(base,candidate,{refresh=false,omitted=0,updated=false}={}){
  readProject(candidate,base?.projectId)
  const before=index(base),after=index(candidate),changes=[]
  for(const [id,a] of before){
    const b=after.get(id)
    if(!b){
      assert(own(a),'Cannot remove records outside ADC inputs.')
      changes.push({id,before:a,after:null})
    }else{
      assert(sameType(a,b),'Record type, unit or source changed for '+id+'. No records merged.')
      if(a.value!==b.value)changes.push({id,before:a,after:b})
    }
  }
  for(const [id,b] of after)if(!before.has(id))changes.push({id,before:null,after:b})
  const review=freeze(structuredClone({
    projectId:candidate.projectId,changes,omitted,updated,refresh,
    added:changes.filter(c=>!c.before).length,
    removed:changes.filter(c=>!c.after).length,
    changed:changes.filter(c=>c.before&&c.after).length,
    requiresConfirmation:changes.some(c=>c.before!==null)
  }))
  const saved=JSON.stringify(base),next=JSON.stringify(candidate)
  let applied=false
  function accept(active,confirmed){
    assert(!applied&&saved===JSON.stringify(active),'Stale review. Reopen the file.')
    assert(!review.requiresConfirmation||confirmed===review,'Conflict. Entire batch rejected. Review changes first.')
    const file=JSON.parse(next)
    const data=readProject(file,active?.projectId)
    applied=true
    return {file,data}
  }
  return Object.freeze({review,accept})
}

export function prepareImport(base,incoming){
  if(base)readProject(base)
  // Each supplied module must be independently valid before any union.
  readProject(incoming,base?.projectId)
  const out=index(base),sent=index(incoming)
  const replacingADC=incoming.records.some(own)
  let omitted=0
  for(const [id,r] of out){
    if(sent.has(id)){
      assert(sameType(r,sent.get(id)),'Record type, unit or source changed for '+id+'. No records merged.')
    }else if(replacingADC&&own(r)){
      // Only a complete shorter ADC series can retire obsolete ADC row IDs.
      out.delete(id)
    }else omitted++
  }
  for(const r of incoming.records)out.set(r.id,r)
  let merged={...incoming,records:[...out.values()]}
  const j=readProject(merged,base?.projectId)
  const refresh=replacingADC||incoming.records.some(r=>r.id.startsWith('paired.'))&&j.bound
  // Linked rows are projections of the selected run. Include any recomputed
  // differences in the same review, never silently change them at download.
  if(j.updated&&refresh){
    merged=project(merged,j.rows,true)
    const original=index(base), resolved=index(merged)
    for(const r of incoming.records){
      if(own(r)&&original.has(r.id)&&original.get(r.id).value!==r.value)
        assert(resolved.get(r.id)?.value===r.value,'Incoming ADC changes contradict the linked bench.')
    }
  }
  return proposal(base,merged,{refresh,omitted,updated:j.updated&&refresh})
}

export function prepareExport(base,rows,bound=false){
  if(base)readProject(base)
  return proposal(base,project(base,rows,bound))
}
