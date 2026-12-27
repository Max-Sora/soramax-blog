// Classic script for file:// and Node. Only a selected point or trace is recomputed.
globalThis.RF=(()=>{
 const fields=['Cin_pF','Lin_nH','Lout_nH','R_ohm']
 const metrics=['RL_in_dB','RL_out_dB','IL50_dB','GT_dB']
 const nominal='0/0/0/0'
 function requireOK(ok,reason){if(!ok) throw Error(reason)}
 const one=[1,0], zero=[0,0]
 const add=([a,b],[c,d])=>[a+c,b+d]
 const sub=([a,b],[c,d])=>[a-c,b-d]
 const mul=([a,b],[c,d])=>[a*c-b*d,a*d+b*c]
 function div([a,b],[c,d]){
   const k=c*c+d*d
   requireOK(k>0 && Number.isFinite(k),'复数除法异常')
   return [(a*c+b*d)/k,(b*c-a*d)/k]
 }
 const rl=z=>-20*Math.log10(Math.hypot(...z))
 const impedance=g=>mul([50,0],div(add(one,g),sub(one,g)))
 // Same normalized ABCD orientation and S11,S12,S21,S22 order as tolerance/main.py.
 function network(z,y,r){
   const b=add(z,[r/50,0]), d=add(one,mul(b,y))
   const den=add(add(one,b),add(y,d))
   const through=div([2,0],den)
   return [div(sub(add(one,b),add(y,d)),den),through,through,div(sub(add(b,d),add(one,y)),den)]
 }
 function join([a,b,c,d],[e,f,g,h]){
   const den=sub(one,mul(d,e))
   return [add(a,div(mul(mul(b,e),c),den)),div(mul(b,f),den),div(mul(c,g),den),add(h,div(mul(mul(g,d),f),den))]
 }
 function same(a,b,eps=0){
   if(typeof b==='number')return Number.isFinite(a)&&Math.abs(a-b)<=eps
   if(!b||typeof b!=='object')return a===b
   return a!==null && typeof a==='object' && Array.isArray(a)===Array.isArray(b) &&
     Object.keys(a).length===Object.keys(b).length && Object.keys(b).every(k=>Object.hasOwn(a,k)&&same(a[k],b[k],eps))
 }
 function table(text){
   const lines=text.trim().split(/\r?\n/), names=lines.shift().split(',')
   requireOK(names.length===new Set(names).size,'重复表头')
   return lines.map(line=>{
     const cells=line.split(',')
     requireOK(cells.length===names.length,'列数不符')
     return Object.fromEntries(names.map((k,i)=>{
       const s=cells[i]
       if(s==='')return [k,null]
       if(k==='id'||k.endsWith('_corner'))return [k,s]
       if(k==='pareto'){
         requireOK(['True','False'].includes(s),'前沿标记错误')
         return [k,s==='True']
       }
       requireOK(s.trim()!==''&&Number.isFinite(Number(s)),'非有限数值')
       return [k,Number(s)]
     }))
   })
 }
 function create(d){
   const {band,corners,summary:s,archive}=d
   requireOK(s.candidates===3185 && s.threshold_dB===10 && s.frontier.length===28 &&
     same(band,[1700,1750,1800,1850,1900,1950,2000]) && corners.length===17 &&
     new Set(corners).size===17 && corners[0]===nominal &&
     corners.slice(1).every(k=>/^-?5(\/-?5){3}$/.test(k)),'工况网格异常')
   for(const f of band)requireOK(d.device[f]?.length===4 && d.device[f].every(z=>z.length===2&&z.every(Number.isFinite)),'器件频点缺失')
   const catalog=table(d.csv['catalog.csv']), pareto=table(d.csv['pareto.csv'])
   const rows=new Map([s.reference,...catalog].map(r=>[r.id,r]))
   requireOK(rows.size===3186 && catalog.length===3185 && same(pareto,s.frontier) &&
     same(table(d.csv['curves.csv']),s.curves),'扫描档案不一致')
   const combos=new Map()
   for(const [i,r] of catalog.entries()){
     const parts=fields.map(k=>r[k])
     requireOK(r.id==='E'+String(i+1).padStart(4,'0') && parts.every(x=>x>0) &&
       r.worst_RL_dB===Math.min(r.RL_in_dB,r.RL_out_dB) && r.IL50_dB>=0 &&
       metrics.every(k=>Number.isFinite(r[k]) && corners.includes(r[k+'_corner']) && band.includes(r[k+'_MHz'])),'缺失或异常记录 '+r.id)
     combos.set(parts.join('/'),r.id)
   }
   requireOK(combos.size===catalog.length && catalog.filter(r=>r.pareto).length===28,'元件组合重复或前沿缺失')
   for(const r of [...pareto,s.choice,s.max_match,s.guarded])requireOK(same(r,rows.get(r.id)),'前沿与目录不一致')
   function row(id){
     requireOK(rows.has(id),'未知元件组合')
     return rows.get(id)
   }
   function point(id,MHz,corner){
     const r=row(id)
     requireOK(band.includes(MHz)&&corners.includes(corner),'频率或偏差未归档')
     const nominal=fields.map(k=>r[k]), offsets=corner.split('/').map(Number)
     const actual=nominal.map((v,i)=>v*(1+offsets[i]/100))
     const [ci,li,lo,R]=actual, w=2*Math.PI*1.9e9, h=MHz/1900
     const a=-1/(w*ci*1e-12*50), b=-50/(w*li*1e-9), c=w*lo*1e-9/50
     const left=network([Math.abs(a)/120,a/h],[Math.abs(b)/45,b/h],R)
     const right=network([c/45,c*h],zero,R)
     const [S11,,S21,S22]=join(join(left,d.device[MHz]),right)
     const result={archive,id,MHz,corner,nominal,actual,S11,S22,S21,left21:left[2],right21:right[2],
       Zin:impedance(S11),Zout:impedance(S22),RL_in_dB:rl(S11),RL_out_dB:rl(S22),
       IL50_dB:rl(left[2])+rl(right[2]),GT_dB:-rl(S21)}
     requireOK(metrics.every(k=>Number.isFinite(result[k])),'复算异常')
     return result
   }
   function worst(id,k){
     requireOK(metrics.includes(k),'未知指标')
     const r=row(id), p=point(id,r[k+'_MHz'],r[k+'_corner'])
     requireOK(Math.abs(p[k]-r[k])<=1e-9,'最坏角与复算不符')
     return p
   }
   function trace(p){return band.map(f=>point(p.id,f,p.corner))}
   function receive(text){
     requireOK(typeof text==='string'&&text.length>0&&text.length<=1500000,'空文件或尺寸超限')
     text=text.replace(/^\uFEFF/,'').trim().replace(/\r\n/g,'\n')
     if(text.startsWith('{')){
       const doc=JSON.parse(text)
       if(Object.hasOwn(doc,'archive')){
         const p=point(doc.id,doc.MHz,doc.corner)
         requireOK(same(doc,p,1e-9),'选点记录或版本与复算不符')
         return {source:'选点 JSON',p}
       }
       requireOK(same(doc,s),'summary.json 与本次归档不一致')
       return {source:'summary.json',p:worst(doc.guarded.id,'RL_in_dB')}
     }
     // The three original CSVs are fixed-format archives, never executable input.
     const type=Object.keys(d.csv).find(k=>d.csv[k]===text)
     requireOK(type,'CSV 缺行、被修改或不属于此归档')
     const r=table(text)[0]
     return {source:type,p:point(r.id,r.MHz||1900,nominal)}
   }
   function csv(p){
     const columns=['archive','id','MHz','corner',...fields,'Cin_actual_pF','Lin_actual_nH','Lout_actual_nH','R_actual_ohm',
       'S11_re','S11_im','S22_re','S22_im','Zin_R_ohm','Zin_X_ohm','Zout_R_ohm','Zout_X_ohm',...metrics,'selected']
     return [columns.join(','),...trace(p).map(q=>[archive,q.id,q.MHz,q.corner,...q.nominal,...q.actual,...q.S11,...q.S22,...q.Zin,...q.Zout,
       ...metrics.map(k=>q[k]),+(q.MHz===p.MHz)].join(','))].join('\r\n')+'\r\n'
   }
   return {catalog,pareto,combos,row,point,worst,trace,receive,csv,band,corners,archive}
 }
 return {create,rl,impedance,nominal,metrics,fields,same}
})()
