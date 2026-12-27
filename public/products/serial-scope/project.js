(function(root){
 const fields={rate:['sampling-rate','Hz'],size:['block-size','samples'],poll:['poll-period','ticks'],cost:['read-cost','ticks'],fifo:['fifo-depth','frames'],bound:['clock-error','us'],processed:['processed','frames'],overwrite:['overwrite','frames'],fifo_full:['rejected','frames'],truncated:['truncated','frames']}
 const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length
 const check=(v,m)=>{if(!v)throw Error(m)}
 const clean=x=>typeof x==='string'&&x.trim()&&!/[/\\:\u0000-\u001f]|@|(?:serial|device[_-]?id|hardware[_-]?id|username)[=_-]/i.test(x)
 const own=k=>'uart-lab.'+k
 function validate(p,id){
  check(p?.schema==='ee-project/1'&&clean(p.projectId)&&Array.isArray(p.records)&&p.records.length<=5000&&bytes(p)<=1048576,'EE 工程格式或容量无效')
  check(Object.keys(p).length===3,'工程仅允许 schema、projectId、records')
  check(!id||p.projectId===id,'工程不一致，请先关闭当前工程')
  const seen=new Set()
  for(const r of p.records){
   check(r&&Object.keys(r).length===5&&[r.id,r.kind,r.source].every(clean)&&typeof r.unit==='string'&&r.unit.trim()&&!r.unit.startsWith('/')&&!r.unit.includes('..')&&!/[:\\\u0000-\u001f]/.test(r.unit)&&Number.isFinite(r.value),'记录字段、数值或单位不合法')
   check(!seen.has(r.id),'记录 ID 重复');seen.add(r.id)
   if(r.id.startsWith('uart-lab.')){
    const f=Object.hasOwn(fields,r.id.slice(9))&&fields[r.id.slice(9)]
    check(f&&f[0]===r.kind&&f[1]===r.unit&&r.source==='uart-lab','保留 ID 冲突或单位不符')
   }
  }
  return p
 }
 function apply(p,id,source){
  const out=structuredClone(source)
  out.clock??={}
  for(const r of validate(p,id).records){
   if(!r.id.startsWith('uart-lab.'))continue
   const key=r.id.slice(9)
   if(key==='bound')out.clock.bound_us=r.value
   if(['rate','size','cost','poll','fifo'].includes(key))out.settings[key]=key==='rate'?String(r.value):r.value
  }
  return out
 }
 function merge(p,data,hz){
  const base=p?validate(p):{schema:'ee-project/1',projectId:'demo',records:[]}
  const records=base.records.filter(r=>!r.id.startsWith('uart-lab.'))
  const values={...data.primary.settings,...data.primary.summary,bound:data.clock.config.bound_us,rate:hz}
  for(const [key,[kind,unit]] of Object.entries(fields))records.push({id:own(key),kind,unit,value:values[key],source:'uart-lab'})
  return validate({...base,records})
 }
 const api={validate,apply,merge}
 if(typeof module==='object')module.exports=api;else root.Engineering=api
})(globalThis)
