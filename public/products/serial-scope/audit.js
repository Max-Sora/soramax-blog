// Cross-check derived records against a fresh computation before committing UI state.
(function(root){
'use strict'
const S=root.Signal||require('./engine.js')
function same(actual,expected,path='report',field=''){
 if(actual===expected)return
 if(typeof actual==='number'&&typeof expected==='number'&&Number.isFinite(actual)&&Number.isFinite(expected)){
  const tolerance=field==='intercept_us'?Math.abs(expected)*3*Number.EPSILON:field==='ppm'||field==='residual_us'?1.0001e-6:0
  if(Math.abs(actual-expected)<=tolerance)return
 }
 const error='复算结果不符 · '+path
 S.check(actual&&expected&&typeof actual==='object'&&typeof expected==='object'&&Array.isArray(actual)===Array.isArray(expected),error)
 const keys=Object.keys(expected)
 S.check(keys.length===Object.keys(actual).length,error+' 字段数')
 for(const k of keys){
  S.check(Object.hasOwn(actual,k),error+' 缺少 '+k)
  same(actual[k],expected[k],path+'.'+k,k)
 }
}
function capture(r){
 S.check(Array.isArray(r?.chunks)&&r.chunks.length<=2048,'需要采集块')
 return {offset_us:r.offset_us??{},chunks:r.chunks.map(({uart,t_us,hex,note})=>({uart,t_us,hex,note}))}
}
function readClock(report,settings){
 const {source,...given}=report
 const input={kind:'simulation',capture:capture(report),clock:report.config,settings}
 const result=S.analyze(input)
 same(given,result.clock,'clock')
 return result
}
function readPipeline(report){
 const {source,comparison,...given}=report
 const input={kind:'simulation',capture:capture(report.uart),clock:report.uart.config,settings:report.settings}
 const result=S.analyze(input)
 same(given,result.primary,'pipeline')
 return result
}
function save(name,content,mime='application/json'){
 const b=new Blob([typeof content==='string'?content:JSON.stringify(content)],{type:mime})
 S.check(b.size<=16777216,'输出超过 16 MiB')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(b);a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
async function file(f){
 S.check(f.size<=16777216,'报告上限 16 MiB')
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()))
}
const api={same,readClock,readPipeline,file,save}
if(typeof module==='object')module.exports=api
else root.SimAudit=api
})(globalThis)
