import {need,number,agreement,settings,hydrate,simulate,groups} from './bench-core.mjs'
import {checkProject} from './bench-ee.mjs'
import {bench} from './example.mjs'

export const header='role,time_s,reference_V,adc_V'
export const demo=header+`
fit,0,4.8,4.806
fit,10,5.2,5.2072
holdout,25,4.95,4.9593
fit,40,4.85,4.8608
holdout,50,5,5.0118
fit,60,5.15,5.1632
holdout,75,5.05,5.0651
fit,90,4.8,4.8168
fit,100,5.2,5.218`
const keys=(o,fields)=>o&&Object.keys(o).sort().join(' ')===[...fields].sort().join(' ')
const bytes=s=>new TextEncoder().encode(s).length
export function csv(rows){return [header,...rows.map(r=>[r.role,r.time,r.dmm,r.adc].join(','))].join('\n')}
export function parse(text){
  need(bytes(text)<=1048576,'Maximum file size is 1 MiB.')
  const [h,...lines]=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/)
  need(h===header,'Expected '+header)
  return lines.map((s,i)=>{
    const row=s.split(',').map(x=>x.trim())
    need(row.length===4,'Check column count on line '+(i+2))
    try{return {role:row[0],time:number(row[1]),dmm:number(row[2]),adc:number(row[3])}}
    catch{throw Error('Expected decimal numbers on line '+(i+2))}
  })
}
function metrics(rows){
  const {bias,diffs}=agreement(rows)
  return {bias,rmse:Math.sqrt(diffs.reduce((a,x)=>a+x*x,0)/rows.length),peak:Math.max(...diffs.map(Math.abs))}
}
export function fit(rows){
  need(Array.isArray(rows)&&rows.length<=1000,'Use at most 1,000 rows.')
  let last=-1
  for(const [i,r] of rows.entries()){
    need(keys(r,['role','time','dmm','adc'])&&['fit','holdout'].includes(r.role),'Use fit or holdout on row '+(i+1))
    need([r.time,r.adc,r.dmm].every(Number.isFinite)&&r.time>=0&&r.time<=1e9&&r.time>last,'Seconds must increase strictly from a nonnegative time. Check row '+(i+1))
    need(Math.max(Math.abs(r.adc),Math.abs(r.dmm))<=10,'Input exceeds ±10 V on row '+(i+1))
    last=r.time
  }
  const train=rows.filter(r=>r.role==='fit'),test=rows.filter(r=>r.role==='holdout')
  need(train.length>=3&&test.length>=2,'Mark at least 3 fit and 2 holdout rows.')
  const ranges={}, labels={time:'time (s)',dmm:'reference (V)',adc:'ADC (V)'}
  for(const k of Object.keys(labels)){
    const a=train.map(r=>r[k])
    const low=Math.min(...a),high=Math.max(...a)
    ranges[k]=[low,high]
    const outside=test.find(r=>r[k]<low||r[k]>high)
    need(!outside,'No extrapolation. Holdout '+labels[k]+' outside ['+low+', '+high+'] at '+outside?.time+' s.')
  }
  const sum=f=>train.reduce((a,r)=>a+f(r),0), error=r=>+((r.adc-r.dmm)*1000).toFixed(9)
  const origin=sum(r=>r.time)/train.length,offset=sum(error)/train.length
  const variance=sum(r=>(r.time-origin)**2)
  need(variance>1e-16,'Insufficient time span.')
  const slope=sum(r=>(r.time-origin)*(error(r)-offset))/variance
  const results=test.map(r=>{
    const predicted=offset+slope*(r.time-origin)
    const corrected=r.adc-predicted/1000
    need(Number.isFinite(corrected)&&Math.abs(corrected)<=10,'Correction exceeds ±10 V.')
    return {...r,predicted,corrected,before:error(r),after:error({...r,adc:corrected})}
  })
  const before=metrics(test),after=metrics(results.map(r=>({...r,adc:r.corrected})))
  const diff=before.rmse-after.rmse
  return {ranges,origin,offset,slope,before,after,verdict:Math.abs(diff)<1e-9?'Unchanged':diff>0?'Lower RMSE':'Higher RMSE',results}
}
export function fromBench(s=bench){
  const check=simulate(s)
  need(!check.missing.length,'Incomplete pairs. Resume the acquisition in the paired bench first.')
  return s.pairs.slice(s.group*15,s.group*15+15).map((p,i)=>({role:i>=5&&i<10?'holdout':'fit',time:p.time,dmm:p.dmm,adc:p.adc}))
}
export function report(rows){
  return {schema:'adc-drift/1',units:'s,V,mV,mV/s',model:'linear time offset',rows,result:fit(rows)}
}
const equal=(a,b)=>typeof a==='number'?typeof b==='number'&&Math.abs(a-b)<=1e-11*Math.max(1,Math.abs(a)):
 a===b||!!(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&keys(a,Object.keys(b))&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k])))
export function verify(p){
  need(p?.schema==='adc-drift/1'&&equal(report(p.rows),p),'Report mismatch. Recalculate from the CSV.')
  return p.rows
}
function check(p,locked){
  checkProject(p)
  need(!locked||locked===p.projectId,'Different project. Choose New project first.')
  const token=v=>!/[\\/]|\.\./.test(v)
  need(keys(p,['schema','projectId','records'])&&token(p.projectId),'Use a short anonymous project ID.')
  for(const r of p.records){
    need(keys(r,['id','unit','source','kind','value'])&&[r.id,r.kind,r.source].every(token)&&!/[\\:]|\.\./.test(r.unit),'Use anonymous IDs and units only.')
  }
}
function decode(p,prefix,spec){
  need(!p.records.some(r=>r.source===prefix&&!r.id.startsWith(prefix+'.')),'Namespace conflict in '+prefix)
  const records=p.records.filter(r=>r.id.startsWith(prefix+'.'))
  if(!records.length)return null
  need(records.length===Object.keys(spec).length,'Incomplete '+prefix+' records.')
  const vals=Object.create(null)
  for(const r of records){
    const k=r.id.slice(prefix.length+1)
    need(Object.hasOwn(spec,k)&&r.kind===k&&r.source===prefix&&r.unit===spec[k][1],'ID or unit conflict in '+prefix)
    vals[k]=r.value
  }
  return vals
}
function fields(rows,bound){
  const a={count:[rows.length,'1'],linked:[+bound,'1']}
  rows.forEach((r,i)=>{
    for(const k of ['time','dmm','adc','role'])a[k+'.'+i]=k==='role'?[+(r.role==='holdout'),'1']:[r[k],k==='time'?'s':'V']
  })
  return a
}
export function readProject(p,locked){
  check(p,locked)
  const b=decode(p,'paired',settings(bench))
  const state=b&&hydrate(bench,b)
  need(!p.records.some(r=>r.source==='adcdrift'&&!r.id.startsWith('adcdrift.')),'Namespace conflict.')
  const count=p.records.find(r=>r.id==='adcdrift.count')?.value
  let rows=null,bound=!!state,updated=false
  if(p.records.some(r=>r.id.startsWith('adcdrift.'))){
    need(Number.isInteger(count)&&count>=5&&count<=1000,'Invalid drift row count.')
    const v=decode(p,'adcdrift',fields(Array.from({length:count},()=>({})),false))
    need([0,1].includes(v.linked),'Invalid link.')
    bound=!!v.linked
    rows=Array.from({length:count},(_,i)=>{
      const role=v['role.'+i]
      need([0,1].includes(role),'Invalid role.')
      return {role:role?'holdout':'fit',time:v['time.'+i],dmm:v['dmm.'+i],adc:v['adc.'+i]}
    })
    fit(rows)
  }
  if(bound){
    need(state,'Linked pairs missing.')
    const fresh=fromBench(state)
    updated=!!rows&&csv(fresh)!==csv(rows)
    rows=fresh
  }
  if(rows)fit(rows)
  return {state,rows,bound,updated}
}
export function project(base,rows,bound=false){
  fit(rows)
  const p=base??{schema:'ee-project/1',projectId:'bench-demo',records:[]}
  const original=readProject(p)
  if(bound)need(original.state&&csv(fromBench(original.state))===csv(rows),'Link mismatch.')
  const records=p.records.filter(r=>!r.id.startsWith('adcdrift.'))
  for(const [kind,[value,unit]] of Object.entries(fields(rows,bound)))records.push({id:'adcdrift.'+kind,source:'adcdrift',kind,unit,value})
  const out=structuredClone({...p,records})
  check(out)
  return out
}
export {groups,bench}
