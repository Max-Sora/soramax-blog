'use strict'
// Gate after the RL / IL50 frontier, with the full available device grid.
globalThis.RFScreen=(()=>{
 const S=Study
 const focus=[2.9,2.7,5.1,4]
 const requireOK=(ok,msg)=>{if(!ok)throw Error(msg)}
 const pass=mu=>Number.isFinite(mu)&&mu>1
 const status=mu=>mu==null?'undefined':pass(mu)?'pass':'mu<=1'
 function scan(data,v,emit,trace=false){
   const base=S.params(v.parts),failed=new Set(),curve=[]
   let min=null,missing=null,flags=0,unknown=0
   for(let k=0;k<refs.cases.length;k++)for(let i=0;i<data.length;i++){
     const [f,d]=data[i]
     let mu=null
     try{mu=S.metrics(d,f,k,base,true).mu}
     catch(error){
       if(!/奇异|复数除法异常/.test(error.message))throw error
     }
     if(mu===null){unknown++;missing??={f,k,mu}}
     else if(!min||mu<min.mu)min={f,k,mu}
     if(!pass(mu)){
       failed.add(k);flags++
       if(emit)emit([v.id,...v.parts,f,...refs.cases[k],mu,status(mu)])
     }
     if(trace&&(k===0||curve[i].mu!==null&&(mu===null||mu<curve[i].mu)))curve[i]={f,k,mu}
   }
   return {min,witness:missing||min,failed:failed.size,flags,unknown,ok:flags===0,curve}
 }
 function analyze(c,m){
   const data=S.device(m),grid=data.map(([f])=>f)
   requireOK(grid.length>0&&grid.every((f,i)=>refs.grid.includes(f)&&(!i||f>grid[i-1])),'无效频率网格')
   const r=S.search(c,m)
   const ref={id:'focus',parts:focus}
   const front=new Set(r.front)
   const checked=[ref,...r.catalog.filter(v=>!v.bad||front.has(v))]
   let flags=0,unknown=0
   for(const v of checked){
     v.guard=scan(data,v)
     flags+=v.guard.flags
     unknown+=v.guard.unknown
   }
   const eligible=checked.slice(1).filter(v=>!v.bad&&v.guard.ok)
   eligible.sort((a,b)=>a.il-b.il||b.rl-a.rl||a.id.localeCompare(b.id))
   const guarded=eligible[0]||null
   return {...r,c,m,grid,ref,checked,flags,unknown,eligible,guarded,
      complete:grid.length===refs.grid.length,band:grid.filter(f=>f>=c.low[0]&&f<=c.high[0])}
 }
 function inspect(r,id){
   const v=id==='focus'?r.ref:r.catalog.find(v=>v.id===id)
   requireOK(v,'找不到候选编号')
   const g=scan(S.device(r.m),v,null,true)
   const w=g.witness
   return {v,g,w,scope:v.guard?'screen':'extra'}
 }
 function proof(r,id){
   const {v,g,scope}=inspect(r,id)
   return ['rf-mu/1',r.m?.rows||null,r.grid,Study.fields.rf.map(([key])=>r.c[key][0]),
     id,v.parts,scope,g.flags,g.failed,g.unknown,g.curve.map(p=>[p.f,...refs.cases[p.k],p.mu])]
 }
 function restore(r,text){
   requireOK(typeof text==='string'&&new TextEncoder().encode(text).length<=65536,'见证文件超过 64 KiB')
   const a=JSON.parse(text)
   requireOK(Array.isArray(a)&&a[0]==='rf-mu/1'&&typeof a[4]==='string','需要 rf-mu/1 见证')
   const b=proof(r,a[4])
   // Only derived mu values permit a cross-engine floating point difference.
   requireOK(a.length===b.length&&JSON.stringify(a.slice(0,-1))===JSON.stringify(b.slice(0,-1)),'模型、设计或计数不符，请先恢复对应工程并搜索')
   const rows=a.at(-1)
   requireOK(Array.isArray(rows)&&rows.length===b.at(-1).length&&b.at(-1).every((row,i)=>{
     const x=rows[i],mu=row[5]
     return Array.isArray(x)&&x.length===6&&row.slice(0,5).every((n,j)=>n===x[j])&&
      (mu===x[5]||Number.isFinite(mu)&&Number.isFinite(x[5])&&pass(mu)===pass(x[5])&&Math.abs(x[5]-mu)<=1e-12)
   }),'逐频见证与复算不符')
   return a[4]
 }
 function summary(r){
   const head='id,Cin_pF,Lin_nH,Lout_nH,R_ohm,scope,RL_pass,mu_pass,min_mu,MHz,Cin_pct,Lin_pct,Lout_pct,R_pct,flagged_corners,flags,undefined,eligible'
   return [head,...[r.ref,...r.catalog].map(v=>{
     const g=v.guard,w=g?.min
     return [v.id,...v.parts,v===r.ref?'reference':g?'screen':'unexamined',v===r.ref?'':+!v.bad,g?+g.ok:'',
       w?.mu,w?.f,...(w?refs.cases[w.k]:['','','','']),g?.failed,g?.flags,g?.unknown,v!==r.ref&&g?+(!v.bad&&g.ok):''].join(',')
   })].join('\r\n')
 }
 function flags(r){
   const chunks=['id,Cin_pF,Lin_nH,Lout_nH,R_ohm,MHz,Cin_pct,Lin_pct,Lout_pct,R_pct,mu,reason\r\n']
   const data=S.device(r.m)
   let pending='',count=0
   for(const v of r.checked)if(v.guard.flags)scan(data,v,row=>{
     pending+=row.join(',')+'\r\n';count++
     if(pending.length>262144){chunks.push(new Blob([pending]));pending=''}
   })
   requireOK(count===r.flags,'失败计数与复算不符')
   return new Blob([...chunks,pending],{type:'text/csv;charset=utf-8'})
 }
 return {analyze,inspect,proof,restore,summary,flags,pass,scan}
})()
