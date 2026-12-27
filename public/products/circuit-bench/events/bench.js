// Pure browser adapter. Units: V, mV and simulated ms. Never opens a transport.
globalThis.Bench=(()=>{
 const ranges={retries:[0,10],start:[1,60],burst:[0,60],delay:[1,500],timeout:[1,500],limit:[0,50]}
 const round=x=>Math.round(x*1e9)/1e9
 const mean=values=>values.reduce((s,x)=>s+x,0)/values.length
 function check(ok,reason){if(!ok)throw Error(reason)}
 // Inspect member tokens before JSON.parse can collapse duplicate names.
 // JSON strings followed by a colon are keys. Braces inside strings are skipped.
 // Each object owns its Set, including separate objects in the same array.
 function parseEvidence(text){
   const scopes=[]
   for(let i=0;i<text.length;i++){
     const ch=text[i]
     if(ch==='{')scopes.push(new Set())
     else if(ch==='}')scopes.pop()
     else if(ch==='"'){
       const start=i
       while(++i<text.length&&text[i]!=='"'){
         if(text[i]==='\\')i++
       }
       let j=i+1
       while(j<text.length&&' \t\r\n'.includes(text[j]))j++
       if(text[j]!==':'||!scopes.length)continue
       const key=JSON.parse(text.slice(start,i+1))
       const scope=scopes.at(-1)
       check(!scope.has(key),'JSON 对象含重复字段，请删除重复项后重试。')
       scope.add(key)
     }
   }
   // Native parsing remains the authority for the complete JSON grammar.
   return JSON.parse(text)
 }
 function settings(cfg){
   check(cfg&&Object.keys(cfg).length===6,'参数字段缺失或多余')
   for(const [k,[lo,hi]] of Object.entries(ranges)){
     const x=cfg[k]
     check(Number.isFinite(x)&&Number.isInteger(x*(k==='limit'?10:1))&&x>=lo&&x<=hi,'无效参数 '+k)
   }
 }
 function agreement(pairs,expected,limit){
   const pts=pairs.filter(p=>p.dmm_V!==null)
   const n=pts.length
   const delta=pts.map(p=>p.delta_mV)
   const bias_mV=n?round(mean(delta)):null
   let low_mV=null, high_mV=null, r=null
   if(n>=2){
     const avg=mean(delta)
     const half=1.96*Math.sqrt(delta.reduce((s,v)=>s+(v-avg)**2,0)/(n-1))
     low_mV=avg-half;high_mV=avg+half
     const x=pts.map(p=>p.dmm_V), y=pts.map(p=>p.adc_V)
     if(Math.min(...x)<Math.max(...x)&&Math.min(...y)<Math.max(...y)){
       const a=mean(x),b=mean(y)
       let xy=0,xx=0,yy=0
       for(let i=0;i<n;i++){
         const dx=x[i]-a,dy=y[i]-b
         xy+=dx*dy;xx+=dx*dx;yy+=dy*dy
       }
       r=Math.min(1,Math.max(-1,xy/Math.sqrt(xx*yy)))
     }
   }
   const state=n<expected?'MISSING':Math.abs(bias_mV)>limit?'REVIEW':'CLEAR'
   return {n,r,bias_mV,low_mV,high_mV,state}
 }
 function same(x,y){
   if(typeof y==='number')return Number.isFinite(x)&&Math.abs(x-y)<=1e-9
   if(!y||typeof y!=='object')return x===y
   return x!==null&&typeof x==='object'&&Array.isArray(x)===Array.isArray(y)&&
     Object.keys(x).length===Object.keys(y).length&&Object.keys(y).every(k=>Object.hasOwn(x,k)&&same(x[k],y[k]))
 }
 function create(data){
   const {archive,original}=data
   const plan=original[1].pairs
   const groups=['A-1','B-1','B-2','C-1']
   const loads=groups.flatMap(g=>[1,2,3].map(i=>g+'-'+i))
   check(plan.length===60,'配对计划不完整')
   plan.forEach((p,i)=>{
     check(p.slot===i+1 && p.sample_id===i%5+1 && p.run_id===loads[Math.floor(i/5)] &&
       p.group===groups[Math.floor(i/15)] && p.load_A===[.1,.5,1][Math.floor(i/5)%3] &&
       [p.adc_V,p.reference_V,p.dmm_V].every(v=>Number.isFinite(v)&&Math.abs(v)<=10) &&
       p.dmm_V===p.reference_V && Number.isFinite(p.time_s) && p.time_s>=30,'样本键或电压异常')
   })
   function run(cfg,selected=cfg.start){
     settings(cfg)
     check(Number.isInteger(selected)&&selected>=1&&selected<=60,'超出样本范围')
     const {start,burst,delay,timeout,retries,limit}=cfg
     const events=[]
     let elapsed_ms=0
     const pairs=plan.map(p=>{
       const reads=[]
       let dmm_V=null
       for(let i=1;i<=retries+1;i++){
         const read_no=events.length+1
         const delay_ms=read_no>=start&&read_no<start+burst?delay:1
         const cost_ms=Math.min(delay_ms,timeout)
         elapsed_ms+=cost_ms
         const ok=delay_ms<=timeout
         if(ok)dmm_V=p.reference_V
         reads.push(read_no)
         events.push({read_no,run_id:p.run_id,sample_id:p.sample_id,method:'DMM',
           attempt:Number(p.group.slice(-1)),try_no:i,command:'MEAS:VOLT:DC?',timeout_ms:timeout,
           status:ok?'OK':'TIMEOUT',vout_V:dmm_V,delay_ms,cost_ms,end_ms:elapsed_ms})
         if(ok)break
       }
       return {...p,reads,dmm_V,delta_mV:dmm_V===null?null:round(1000*(p.adc_V-dmm_V))}
     })
     const stats=(keys,field,n)=>Object.fromEntries(keys.map(k=>[k,agreement(pairs.filter(p=>p[field]===k),n,limit)]))
     const perLoad=stats(loads,'run_id',5)
     const missing=pairs.filter(p=>p.dmm_V===null).length
     const reviews=Object.values(perLoad).filter(s=>s.state==='REVIEW').length
     return {archive,settings:{...cfg},selected,events,pairs,groups:stats(groups,'group',15),loads:perLoad,
       totals:{rows:120-missing,complete:60-missing,missing,attempts:events.length,
         timeouts:events.filter(e=>e.status==='TIMEOUT').length,elapsed_ms,reviews,
         state:missing?'BLOCKED':reviews?'REVIEW':'CLEAR'}}
   }
   function verify(text){
     check(typeof text==='string'&&text.length<=250000,'证据文件过大')
     const doc=parseEvidence(text)
     const recomputed=run(doc.settings,doc.selected)
     check(same(doc,recomputed),'来源、事件或统计结果与复算不符')
     return recomputed
   }
   function locate(record,slot){
     const p=record.pairs[slot-1]
     check(p?.slot===slot,'样本不存在')
     return p.reads.map(n=>{
       const e=record.events[n-1]
       check(e?.read_no===n&&e.run_id===p.run_id&&e.sample_id===p.sample_id,'事件与样本不匹配')
       return e
     })
   }
   function csv(record,type){
     check(['events','pairs'].includes(type),'未知表格类型')
     const rows=record[type]
     const cols=Object.keys(rows[0])
     const meta=['archive','retries','start','burst','delay','timeout','limit','selected']
     return [[...meta,...cols].join(','),...rows.map(r=>[
       archive,...meta.slice(1,-1).map(k=>record.settings[k]),record.selected,
       ...cols.map(k=>Array.isArray(r[k])?r[k].join('|'):r[k]??'')
     ].join(','))].join('\r\n')+'\r\n'
   }
   for(const doc of original)check(same(run(doc.settings,doc.selected),doc),'原 SCPI 归档与统计结果不一致')
   return {run,verify,locate,csv,archive,groups,loads,original,defaults:{...original[1].settings}}
 }
 return {create,agreement,settings,same}
})()
