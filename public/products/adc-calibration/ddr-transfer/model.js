'use strict'
globalThis.DDRLab=(()=>{
 const D=DDRWork,gate=createDDRTransfer(D,k=>structuredClone(DDRFixtures.snapshots[k]))
 const check=(ok,msg)=>{if(!ok)throw Error(msg)}
 const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
 const same=(x,y)=>stable(x)===stable(y)
 const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(data)))),b=>b.toString(16).padStart(2,'0')).join('')
 function example(){
   const A={schema:D.schema,revision:41,settings:{...D.defaults},offsets:{},routes:D.nets.map((net,i)=>({
    net,front_mm:20+i/2,back_mm:+(22-i/2+[0,.04,.11,-.07,.02,-.05,.03,.06,-.1,.01,.05][i]).toFixed(3),vias:2
   }))}
   const B=structuredClone(A)
   B.revision=42;B.routes[3].back_mm=23.25;B.offsets.DQ3=73;B.settings.pair_offset_ps=12
   return {A,B}
 }
 function route(input){
   D.validate(input)
   return {...structuredClone(input),routes:D.nets.map(n=>({...input.routes.find(r=>r.net===n)}))}
 }
 function analyze(input){
   const s=route(input),r=D.analyze(s)
   const {bits,pair_skew_ps,route_spread_ps,sigma_ps,guard_ps,byte,dq_only}=r
   return {route:s,result:{bits,pair_skew_ps,route_spread_ps,sigma_ps,guard_ps,byte,dq_only},
    drivers:D.drivers(r),via:r.worst.via}
 }
 async function pair(input){
   const {route:s,result}=analyze(input)
   const profile={rate_MTps:800,ui_ps:1250,settings:s.settings,offsets:s.offsets}
   const identity={board:'SYNTHETIC-01',channel:'LOW-BYTE',layout:'editable',revision:s.revision,
    geometry_sha256:await digest(s.routes),budget_sha256:await digest(s)}
   const budget={schema:'ddr-synthetic-budget/1',identity,profile,routes:s.routes}
   const window={schema:'ddr-synthetic-window/1',identity,profile,result}
   return structuredClone({budget,window})
 }
 async function verify(b,w){
   const [x,y]=structuredClone([b,w])
   if(x?.schema==='ddr-budget/1')return gate.verify(x,y)
   check(x?.schema==='ddr-synthetic-budget/1'&&y?.schema==='ddr-synthetic-window/1','BUDGET_SCHEMA')
   check(same(x.identity,y.identity),'MIXED_REVISION')
   check(same(x.profile,y.profile),'MIXED_PROFILE')
   const s=route({schema:D.schema,revision:x.identity?.revision,settings:x.profile?.settings,offsets:x.profile?.offsets,routes:x.routes})
   const expected=await pair(s)
   check(same(expected.budget,x),'ROUTE_SET')
   check(same(expected.window,y),'REPLAY')
   const {result,drivers,via}=analyze(s)
   return {schema:'ddr-synthetic-review/1',identity:x.identity,profile:x.profile,route:s,window:result,
     drivers,via,checks:{paths:11,bits:9,strobeWitnesses:18},evidence:'Synthetic calculation only. No measured eye.'}
 }
 function compare(input){
   const A=route(input.A),B=route(input.B)
   const diff=D.compare(A,B)
   // Workbench marks length/via changes. Retain layer-only moves in the export too.
   for(const p of diff.paths)p.changed=!!(p.front_mm||p.back_mm||p.vias)
   diff.changed=diff.paths.filter(p=>p.changed).map(p=>p.net)
   return diff
 }
 async function project(input){
   const diff=compare(input)
   return {schema:'ddr-transfer-study/1',board:'SYNTHETIC-01',channel:'LOW-BYTE',rate_MTps:800,
    diff,sha256:await digest(diff)}
 }
 async function reopen(obj){
   check(obj?.schema==='ddr-transfer-study/1','Expected a comparison JSON.')
   const expected=await project(obj.diff?.inputs||{})
   check(same(expected,obj),'Saved inputs or results differ from replay.')
   return expected.diff.inputs
 }
 async function review(obj){
   const v=structuredClone(obj)
   const x={schema:'ddr-synthetic-budget/1',identity:v?.identity,profile:v?.profile,routes:v?.route?.routes}
   const y={schema:'ddr-synthetic-window/1',identity:v?.identity,profile:v?.profile,result:v?.window}
   if(v?.schema==='ddr-verified/1'){x.schema='ddr-budget/1';y.schema='ddr-window/1'}
   const expected=await verify(x,y)
   check(same(v,expected),'Review differs from replay.')
   return expected.route
 }
 return {example,route,analyze,pair,verify,compare,project,reopen,review,parse:gate.parse,limit:gate.limit}
})()
