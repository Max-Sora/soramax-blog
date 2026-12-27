'use strict'
globalThis.Study=(()=>{
 const T=Touchstone, A=anchors, B=RF_ARCHIVE
 const abs=z=>Math.hypot(z[0],z[1])
 const fail=(v,s)=>{if(!v)throw Error(s)}
 const fields={
  buck:[
   ['vin','输入','V',A.vin,5.001,60,8],['load','负载','A',A.loads,.000001,100,8],
   ['freq','开关频率','kHz',[500],1,5000,8],['tol','电感偏差','%',[-20,0,20],-90,100,8],
   ['esr','电容 ESR','mOhm',[2,4,8],0,1e4,8],
   ['la','A 电感','uH',[A.variants.A[0]],.01,1e4],['ca','A 有效电容','uF',[A.variants.A[1]],.01,1e5],
   ['lb','B 电感','uH',[A.variants.B[0]],.01,1e4],['cb','B 有效电容','uF',[A.variants.B[1]],.01,1e5],
   ['ceiling','纹波上限','mVpp',[50],0,1e6],['gap','快照差限','mVpp',[2],0,1e6]
  ],
  rf:[
   ['ci','串联 C','pF',[2.9],2.4,3.6],['li','输入 L','nH',[2.7],2.2,3.9],
   ['lo','输出 L','nH',[5.1],3.6,6.2],['r','每侧 R','ohm',[4],2.2,6.8],
   ['low','起点','MHz',[1700],400,2000],['high','终点','MHz',[2000],400,2000],
   ['floor','回损下限','dB',[10],-300,300]
  ]
 }
 function defaults(mode,m){
   const c=Object.fromEntries(fields[mode].map(([k,,,d])=>[k,[...d]]))
   if(mode==='rf'&&m){c.low=[m.grid[0]];c.high=[m.grid.at(-1)]}
   return c
 }
 function valid(mode,c){
   for(const [k,name,,d,lo,hi,n=1] of fields[mode]){
     const v=c[k]
     fail(Array.isArray(v)&&v.length&&v.length<=n&&new Set(v).size===v.length&&v.every(x=>Number.isFinite(x)&&x>=lo&&x<=hi),name+' 需要 '+lo+' 至 '+hi+' 的不重复数值，最多 '+n+' 个')
   }
 }
 function power(c){
   valid('buck',c)
   fail(2*c.freq.length*c.vin.length*c.load.length*c.tol.length*c.esr.length<=4096,'降压组合超过 4096 组')
   const rows=[],compared=[]
   for(const [tag,L,C] of [['A',c.la[0],c.ca[0]],['B',c.lb[0],c.cb[0]]])
   for(const f of c.freq)for(const v of c.vin)for(const i of c.load)for(const t of c.tol)for(const r of c.esr){
     const b=Lab.buck([v,i,L,C,r],f,t), l=b.actualL
     const snap=f===500&&r===4&&t===0&&L===A.variants[tag][0]&&C===A.variants[tag][1]?
       A.snap.find(s=>s[0]===tag&&s[1]===v&&s[2]===i):null
     const diff=snap?b.difference(snap[6]):null
     const row={tag,f,v,i,t,l,C,r,...b,snap,diff,over:b.value>c.ceiling[0],outside:snap?Math.abs(diff)>c.gap[0]:null}
     rows.push(row);if(snap)compared.push(row)
   }
   rows.sort((a,b)=>b.value-a.value)
   const high=rows[0].value
   return {rows,compared,high,ties:rows.filter(r=>r.value===high).length,
     excess:rows.filter(r=>r.over).length,miss:compared.filter(r=>r.outside).length}
 }
 const params=([ci,li,lo,r])=>{
   const w=2*Math.PI*1.9e9
   return [-1/(w*ci*1e-12*50),-50/(w*li*1e-9),w*lo*1e-9/50,r]
 }
 function device(m){
   return m?m.grid.map((f,j)=>[f,T.matrix(m.rows[j])]):screenGrid
 }
 function metrics(d,f,k,p,full){
   const [[a,b,c,g],left,right]=T.cascade(d,f,refs.cases[k],p)
   const ri=T.rl(a),ro=T.rl(g),il=T.rl(left[2])+T.rl(right[2])
   fail(Number.isFinite(ri+ro+il)&&il>=-1e-10,'匹配结果奇异，无法进行有限回损比较')
   if(!full)return [ri,ro,il]
   const bc=T.mul(b,c),det=T.sub(T.mul(a,g),bc)
   const denominator=abs(T.sub(g,T.mul(det,[a[0],-a[1]])))+abs(bc)
   const mu=denominator?(1-abs(a)**2)/denominator:null
   const gt=-T.rl(c)
   return {ri,ro,il,gt:Number.isFinite(gt)?gt:null,mu:Number.isFinite(mu)?mu:null}
 }
 function windowOf(c,m){
   valid('rf',c)
   const data=device(m),lo=c.low[0],hi=c.high[0]
   fail(lo<=hi&&[lo,hi].every(x=>data.some(d=>d[0]===x)),'起点与终点须按升序选自现有频点，不插值')
   return data.filter(([f])=>f>=lo&&f<=hi)
 }
 function radio(c,m){
   const data=windowOf(c,m),parts=[c.ci[0],c.li[0],c.lo[0],c.r[0]],p=params(parts)
   const rows=[],grid=data.map(x=>x[0]),rf=refs.cases.map((_,k)=>data.map(([f,d])=>{
     const r=metrics(d,f,k,p,true),floor=Math.min(r.ri,r.ro)
     rows.push({f,k,...r,floor,bad:floor<c.floor[0]})
     return [r.ri,r.ro]
   }))
   const worst=rows.reduce((a,b)=>a.floor<=b.floor?a:b)
   const il=Math.max(...rows.map(r=>r.il))
   return {rows,grid,rf,parts,worst,il,excess:rows.filter(r=>r.bad).length}
 }
 function search(c,m,emit){
   const data=windowOf(c,m),catalog=[]
   let count=0,failures=0
   for(const ci of A.values[0])for(const li of A.values[1])for(const lo of A.values[2])for(const r of A.values[3]){
     const parts=[ci,li,lo,r],p=params(parts),id='E'+String(++count).padStart(4,'0')
     let rl=Infinity,il=-Infinity,bad=0
     for(let k=0;k<17;k++)for(const [f,d] of data){
       const [x,y,z]=metrics(d,f,k,p,false)
       rl=Math.min(rl,x,y);il=Math.max(il,z)
       if(Math.min(x,y)<c.floor[0]){bad++;failures++;if(emit)emit([id,...parts,f,...refs.cases[k],x,y,z])}
     }
     catalog.push({id,parts,rl,il,bad})
   }
   const sorted=[...catalog].sort((a,b)=>b.rl-a.rl||a.il-b.il),front=[]
   let best
   for(const v of sorted)if(!best||v.il<best.il||(v.il===best.il&&v.rl===best.rl)){
     front.push(v);best=v
   }
   const choice=front.filter(v=>!v.bad).sort((a,b)=>a.il-b.il||b.rl-a.rl)[0]||null
   return {front,catalog,choice,failures,passing:catalog.filter(r=>!r.bad).length}
 }
 function compute(mode,c,m){
   return !c?null:mode==='rf'?radio(c,m):power(c)
 }
 function csv(a){
   const s=a.study
   if(a.mode==='rf')return ['Cin_pF,Lin_nH,Lout_nH,R_ohm,MHz,Cin_pct,Lin_pct,Lout_pct,R_pct,RL_in_dB,RL_out_dB,IL50_dB,GT_dB,mu,floor_dB,fail',
    ...s.rows.map(r=>[...s.parts,r.f,...refs.cases[r.k],r.ri,r.ro,r.il,r.gt,r.mu,a.config.floor[0],+r.bad].join(','))].join('\r\n')
   return ['variant,kHz,Vin_V,load_A,tol_pct,L_uH,Ceff_uF,ESR_mOhm,mode,boundary_A,delta_A,cap_mVpp,esr_mVpp,bound_mVpp,limit_mVpp,above,archive_mVpp,archive_minus_bound_mVpp,gap_limit_mVpp,gap_above',
    ...s.rows.map(r=>[r.tag,r.f,r.v,r.i,r.t,r.l,r.C,r.r,r.mode,r.boundary,r.delta,r.cap,r.esr,r.value,a.config.ceiling[0],+r.over,r.snap?.[6],r.diff,a.config.gap[0],r.outside===null?'':+r.outside].join(','))].join('\r\n')
 }
 return {fields,defaults,power,radio,search,compute,csv,device,metrics,params}
})()
