'use strict';
globalThis.Evidence=(()=>{
 const b=Bench,ok=b.ok
 const limit=1048576
 function csv(text){
   // RFC-style quoted commas, doubled quotes, embedded newlines and BOM.
   const rows=[];let row=[],field='',quoted=false,closed=false
   const endField=()=>{row.push(field);field='';closed=false}
   text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
   for(let i=0;i<=text.length;i++){
     const c=text[i]??'\n'
     if(quoted){
       if(c!=='"')field+=c
       else if(text[i+1]==='"'){field+='"';i++}
       else{quoted=false;closed=true}
       continue
     }
     if(c===',')endField()
     else if(c==='\n'){
       if(row.length||field||closed){endField();rows.push(row);row=[]}
       ok(rows.length<=101,'每轮最多 100 条测试。')
     }else if(c==='"'&&!field&&!closed)quoted=true
     else{ok(!closed&&c!=='"','CSV 引号格式不正确。');field+=c}
   }
   const h=rows.shift()||[],keys=['slot1','slot2','result']
   ok(!quoted&&new Set(h).size===h.length&&keys.every(k=>h.includes(k)),'CSV 缺少槽位或结果列、表头重复或引号未闭合。')
   const tests=rows.map((r,i)=>{
     ok(r.length===h.length,'CSV 数据行 '+(i+1)+' 列数不符。')
     const item=Object.fromEntries(keys.map(k=>[k,r[h.indexOf(k)]]))
     try{b.matrix([item])}catch{throw Error('CSV 数据行 '+(i+1)+' 的槽位或结果不合法。')}
     return item
   })
   return {tests}
 }
 function toCSV(ram){
   const tests=b.device({inspections:[{pc:{hardware:{}},ram}]}).inspections[0].ram.tests
   return ['slot1,slot2,result',...tests.map(t=>[t.slot1,t.slot2,t.result].join(','))].join('\r\n')+'\r\n'
 }
 function trace(r){
   const m=b.matrix(r.ram.tests)
   const rows=r.ram.tests.map(({slot1,slot2,result},i)=>{
     const key=(slot1||'-')+(slot2||'-')
     return {row:i+1,key,result,state:m.states[key]}
   })
   const conflicts=b.keys.filter(k=>m.states[k]==='conflict').map(key=>({
     key,pass:rows.filter(x=>x.key===key&&x.result==='pass').map(x=>x.row),
     fail:rows.filter(x=>x.key===key&&x.result==='fail').map(x=>x.row)
   }))
   return {...m,rows,conflicts}
 }
 function diff(a,r){
   const before=trace(a),after=trace(r)
   const matrix=b.keys.filter(k=>before.states[k]!==after.states[k]).map(key=>({key,from:before.states[key],to:after.states[key]}))
   const hardware=Object.keys(a.pc.hardware).map(k=>{
     const x=a.pc.hardware[k],y=r.pc.hardware[k]
     const state=[x,y].some(v=>v==null||v==='••••')?'unknown':x===y?'same':'changed'
     return {key:k,before:x,after:y,state}
   })
   return {...b.compare(a,r),hardware,matrix}
 }
 function canonical(v){
   if(Array.isArray(v))return '['+v.map(canonical).join(',')+']'
   if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'
   return JSON.stringify(v)
 }
 async function fingerprint(v){
   ok(globalThis.crypto?.subtle,'请在支持本机 SHA-256 的浏览器打开此页面。')
   const bytes=new TextEncoder().encode(canonical(v))
   return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
 }
 async function evidence(input){
   const device=b.device(input)
   const rounds=await Promise.all(device.inspections.map(async (r,i)=>({
     round:i+1,refs:{pc:await fingerprint(r.pc),ram:await fingerprint(r.ram),repeats:await fingerprint(r.repeats)},
     matrix:trace(r),comparison:i?diff(device.inspections[i-1],r):null
   })))
   return {schema:'inspection-evidence/1',bundle:await fingerprint(device),device,rounds}
 }
 function compatibility(pc){
   const result=PC07.analyze(pc)
   const input={hardware:{ram_gb:pc.hardware.ram_gb},disks:pc.disks.map(d=>({capacity_gb:d.capacity_gb}))}
   if(pc.bom){input.bom=pc.bom;input.options=pc.options}
   return {schema:'compatibility/1',...input,result}
 }
 function equal(x,y){
   ok(canonical(x)===canonical(y),'报告内容与重新计算的结果不一致，已拒绝载入。')
 }
 async function decode(x){
   if(x?.schema==='inspection-evidence/1'){
     const verified=await evidence(x.device)
     equal(x,verified)
     return {input:verified.device,tab:0,kind:'evidence'}
   }
   if(x?.schema==='compatibility/1'){
     const {schema,result,...input}=x
     const pc=b.device(input).inspections[0].pc
     const out=compatibility(pc)
     equal(x,out)
     return {input:pc,tab:2,kind:'compat'}
   }
   if(x?.schema===1&&x.bom&&x.options&&x.baseline){
     const input={bom:x.bom,options:x.options}
     ok(x.imported?.source==='BOM','旧版验机衍生报告未保留原始规格，请改用原始匿名记录。')
     equal(x,PC07.analyze(input))
     return {input,tab:2,kind:'compat'}
   }
   if(x&&Object.hasOwn(x,'tests')&&!Object.hasOwn(x,'schema')){
     ok(!['hardware','inspections','disks','bom','devices','benchmarks'].some(k=>Object.hasOwn(x,k)),'请将内存测试放入对应轮次 ram.tests。')
     return {input:{inspections:[{pc:{hardware:{}},ram:{tests:x.tests}}]},tab:1,kind:'ram'}
   }
   return {input:x,tab:x?.bom&&!x.inspections?2:0,kind:x?.bom?'bom':'record'}
 }
 return {limit,csv,toCSV,trace,diff,canonical,fingerprint,evidence,compatibility,decode}
})();
