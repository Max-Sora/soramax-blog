'use strict'
globalThis.Lab=(()=>{
 const D=globalThis.refs, max=1048576
 const headers={rf:'MHz,RL_in_dB,RL_out_dB',buck:'Vin_V,load_A,L_uH,Ceff_uF,ESR_mOhm,ripple_mVpp'}
 const units={rf:['MHz','dB','dB'],buck:['V','A','uH','uF','mOhm','mVpp']}
 const demos={
 rf:headers.rf+'\n1700,10.8,14.2\n1750,14.1,15.8\n1800,16.7,18.1\n1850,22.8,21.9\n1900,31.4,26.6\n1950,24.5,29.9\n2000,19.1,24.3',
 buck:headers.buck+'\n10.8,0.1,12,28,2,3.5\n12,0.1,10,20,4,6.6\n12,0.5,10,20,4,9.8\n13.2,0.5,8,20,8,16.4\n13.2,1,8,20,8,19.3\n13.2,1,10,20,4,8.1'}
 const size=s=>new TextEncoder().encode(s).length
 function check(ok,why){if(!ok)throw Error(why)}
 function number(v){
   check(typeof v==='string' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim()) && Number.isFinite(+v)&&(+v!==0||!/[1-9]/.test(v.split(/[eE]/)[0])),'请填写有限十进制数，缺测请移除该行')
   return +v
 }
 // Engineering inputs use the same canonical decimal as CSV and EE JSON.
 // Keep exact rationals until the final presentation step. DCM uses a+b*sqrt(q).
 const zero=[0n,1n],one=[1n,1n]
 function decimal(x){
   const [s,e='0']=String(x).split('e')
   const exp=Number(e)-(s.split('.')[1]?.length||0), digits=BigInt(s.replace('.',''))
   return exp<0?[digits,10n**BigInt(-exp)]:[digits*10n**BigInt(exp),1n]
 }
 const add=([a,b],[c,d])=>[a*d+b*c,b*d]
 const neg=([n,d])=>[-n,d]
 const sub=(x,y)=>add(x,neg(y))
 const mul=([a,b],[c,d])=>[a*c,b*d]
 const div=([a,b],[c,d])=>[a*d,b*c] // all divisors positive
 function approx([n,d]){
   const x=Number(n),y=Number(d)
   if(Number.isFinite(x)&&Number.isFinite(y))return x/y
   if(!n)return 0
   const a=String(n<0n?-n:n), b=String(d)
   const head=s=>Number(s[0]+'.'+s.slice(1,18))
   return sign(n)*Number((head(a)/head(b))+'e'+(a.length-b.length))
 }
 const sign=n=>n===0n?0:n>0n?1:-1
 function radicalSign([a,b],[c,d],[p,q]){
   if(!c||!p)return sign(a)
   if(!a||sign(a)===sign(c))return sign(c)
   // Opposite signs: compare magnitudes without evaluating the square root.
   return sign(a)*sign(a*a*d*d*q-c*c*b*b*p)
 }
 const bits=new DataView(new ArrayBuffer(8))
 function encode(x){bits.setFloat64(0,x);return bits.getBigUint64(0)}
 function decode(u){bits.setBigUint64(0,u);return bits.getFloat64(0)}
 // Smallest canonical nonnegative decimal Number >= |a+b sqrt(q)|.
 // Thus a strict comparison with ANY representable limit is exact, even if
 // the nearest float would mask a true excess. No limit or epsilon is adjusted.
 function outward(a,b=zero,q=one){
   const direction=radicalSign(a,b,q)
   if(!direction)return 0
   if(direction<0){a=neg(a);b=neg(b)}
   const below=u=>radicalSign(sub(a,decimal(decode(u))),b,q)>0
   const guess=approx(a)+approx(b)*Math.sqrt(approx(q))
   if(Number.isFinite(guess)&&guess>0){
     let u=encode(guess)
     for(let i=0;i<6;i++){
       if(below(u))u++
       else if(u>0n&&below(u-1n))return direction*decode(u)
       else u--
     }
   }
   // Severe cancellation or a subnormal: binary search positive IEEE encodings.
   let lo=0n,hi=encode(Number.MAX_VALUE)
   while(hi-lo>1n){
     const mid=(lo+hi)>>1n
     if(below(mid))lo=mid;else hi=mid
   }
   return direction*decode(hi)
 }
 function buck([v,i,l,c,r],khz=500,tol=0){
   check([v,i,l,c,r,khz,tol].every(Number.isFinite)&&v>5&&v<=60&&i>=.000001&&i<=100&&l>=.001&&l<=1e5&&c>=.001&&c<=1e6&&r>=0&&r<=1e4&&tol>=-90&&tol<=100,'降压参数超出计算范围')
   check(khz>=1&&khz<=5000,'频率超出范围')
   const [V,I,L,C,R,F,t]=[v,i,l,c,r,khz,tol].map(decimal)
   const actual=mul(L,add(one,div(t,decimal(100))))
   const delta=div(mul(decimal(5000),sub(V,decimal(5))),mul(V,mul(actual,F)))
   const edge=div(delta,decimal(2))
   const cmp=sign(sub(I,edge)[0])
   const mode=cmp<0?'DCM':cmp>0?'CCM':'BCM'
   const cf=mul(C,F),resist=mul(R,delta)
   let a,b=zero,q=one,cap
   if(cmp<0){
     q=div(I,edge)
     const scale=div(mul(I,decimal(1000000)),cf)
     // scale*(1 - sqrt(q)/2)^2 + ESR*delta*sqrt(q)
     a=mul(scale,add(one,div(q,decimal(4))))
     b=sub(resist,scale)
     cap=approx(scale)*(1-Math.sqrt(approx(q))/2)**2
   }else{
     const charge=div(mul(delta,decimal(125000)),cf)
     cap=approx(charge)
     a=add(charge,resist)
   }
   const swing=approx(delta)*Math.sqrt(approx(q))
   const result={mode,boundary:approx(edge),delta:swing,cap,esr:swing*r,value:outward(a,b,q)}
   // Subtract before converting to Number, including for archived snapshots.
   Object.defineProperty(result,'actualL',{value:Number(String(actual[0])+'e-'+(String(actual[1]).length-1))})
   Object.defineProperty(result,'difference',{value:reading=>outward(sub(decimal(reading),a),neg(b),q)})
   return result
 }
 // Read-only legacy verification. These values never drive new comparisons.
 function legacyBuck([v,i,l,c,r],khz=500){
   check(v>5&&v<=60&&i>=.000001&&i<=100&&l>=.001&&l<=1e5&&c>=.001&&c<=1e6&&r>=0&&r<=1e4,'降压参数超出计算范围')
   check(Number.isFinite(khz)&&khz>=1&&khz<=5000,'频率超出范围')
   const f=khz*1000
   let delta=5*(1-5/v)/(l*1e-6*f), boundary=delta/2, q=delta/(8*f)
   const mode=i>boundary?'CCM':i===boundary?'BCM':'DCM'
   if(i<boundary){
     const k=Math.sqrt(i/boundary)
     delta*=k
     q=i*(1-k/2)**2/f
   }
   return {mode,boundary,delta,cap:1000*q/(c*1e-6),esr:delta*r,value:1000*q/(c*1e-6)+delta*r}
 }
 function analyze(mode,csv,corner=0,limit=1,model=null,config=null){
   check(!model||mode==='rf','只有射频可以使用 S2P')
   const study=Study.compute(mode,config,model)
   const basis=mode==='rf'&&study?study:model||D,khz=config?.freq?.[0]??500
   check(['rf','buck'].includes(mode)&&Number.isInteger(corner)&&corner>=0&&corner<(mode==='rf'?17:1),'组合无效')
   check(Number.isFinite(limit)&&limit>=0&&limit<=1e6,'阈值应在 0 至 10⁶ 之间')
   check(size(csv)<=65536,'CSV 超过 64 KiB')
   const lines=csv.trim().split(/\r?\n/)
   check(lines.shift()===headers[mode],'表头与单位必须为 '+headers[mode])
   const rf=mode==='rf'
   check((lines.length>0||model||config)&&lines.length<=(rf?37:300),'需要 1–'+(rf?37:300)+' 行数据')
   const seen=new Set()
   const samples=lines.map((s,index)=>{
     try{
       const row=s.split(',').map(number)
       check(row.length===units[mode].length,'列数错误')
       const key=row.slice(0,rf?1:5).join(',')
       check(!seen.has(key),'工况重复')
       seen.add(key)
       if(rf){
         check(basis.grid.includes(row[0]),'频率不在离散网格内，不支持插值或外推')
         check(row.slice(1).every(x=>Math.abs(x)<=300),'回损超出 ±300 dB')
       }else{
         buck(row)
         check(row[5]>=0&&row[5]<=1e6,'纹波应在 0 至 10⁶ mVpp 之间')
       }
       return row
     }catch(e){throw Error('第 '+(index+2)+' 行 · '+e.message)}
   })
   const points=samples.flatMap((row,i)=>{
     const result=rf?null:buck(row,khz)
     const model=rf?basis.rf[corner][basis.grid.indexOf(row[0])]:[result.value]
     return model.map((ref,k)=>{
       const read=row[rf?k+1:5], error=rf?read-ref:result.difference(read)
       return {i,k,ref,read,error,bad:Math.abs(error)>limit,
         label:rf?row[0]+' MHz · '+(k?'OUT':'IN'):'#'+(i+1)+' · '+result.mode}
     })
   })
   const ranked=[...points].sort((a,b)=>Math.abs(b.error)-Math.abs(a.error))
   return {mode,corner,limit,model,config,study,samples,points,ranked,unit:rf?'dB':'mVpp',csv:[headers[mode],...samples.map(r=>r.join(','))].join('\n'),
     rms:points.length?Math.sqrt(points.reduce((s,r)=>s+r.error**2,0)/points.length):null,bad:points.filter(r=>r.bad).length}
 }
 function band(corner,k,model){
   const basis=model||D
   return basis.grid.flatMap((f,j)=>f>=1700&&f<=2000?[{f,v:basis.rf[corner][j][k]}]:[]).sort((a,b)=>a.v-b.v)[0]
 }
 function detail(a){
   const suffix=a.config?(a.mode==='buck'?['kHz']:['Cin_pF','Lin_nH','Lout_nH','R_ohm']):[]
   const extra=a.config?(a.mode==='buck'?[a.config.freq[0]]:a.study.parts):[]
   return ['row,port,model_'+a.unit+',reading_'+a.unit+',difference_'+a.unit+',limit_'+a.unit+',flag,'+headers[a.mode]+(suffix.length?','+suffix.join(','):''),
     ...a.ranked.map(p=>[p.i+1,a.mode==='buck'?'OUT':p.k?'OUT':'IN',p.ref,p.read,p.error,a.limit,+p.bad,...a.samples[p.i],...extra].join(','))].join('\r\n')
 }
 const prefix='circuit.'
 function pack(a,synthetic){
   const records=[]
   function put(id,kind,value,unit){
     records.push({id:prefix+a.mode+'.'+id,kind,value,unit,source:synthetic?'synthetic':'user-input'})
   }
   put('case','corner',a.corner,'1')
   put('limit','threshold',a.limit,a.unit)
   put('count','samples',a.samples.length,'1')
   if(a.config){
     for(const [key,,unit] of Study.fields[a.mode]){
       const arr=a.config[key]
       put('plan.'+key+'.n','count',arr.length,'1')
       arr.forEach((v,i)=>put('plan.'+key+'.'+i,key,v,unit))
     }
     const rf=a.mode==='rf'
     put('plan.rows','count',a.study.rows.length,'1')
     put('plan.worst','computed',rf?a.study.worst.floor:a.study.high,a.unit)
     put('plan.excess','count',a.study.excess,'1')
     if(rf)put('plan.loss','computed',a.study.il,'dB')
     else put('plan.miss','count',a.study.miss,'1')
   }
   if(a.model){
     const source=Touchstone.serialize(a.model.rows)===Touchstone.serialize(Touchstone.parse(Touchstone.example))?'synthetic':'user-input'
     function sparam(id,kind,value,unit){
       records.push({id:prefix+'rf.s2p.'+id,kind,value,unit,source})
     }
     sparam('count','frequency-count',a.model.rows.length,'1')
     a.model.rows.forEach((row,i)=>row.forEach((v,j)=>sparam(i+'.'+j,Touchstone.keys[j],v,j===0?'MHz':j%2?'1':'deg')))
   }
   a.samples.forEach((r,i)=>r.forEach((v,k)=>put(i+'.'+k,headers[a.mode].split(',')[k],v,units[a.mode][k])))
   for(const p of a.points){
     put(p.i+'.model'+p.k,'model',p.ref,a.unit)
     put(p.i+'.error'+p.k,'difference',p.error,a.unit)
   }
   return records
 }
 function legacyRecords(a,synthetic){
   const khz=a.config?.freq?.[0]??500
   const points=a.points.map(p=>{
     const ref=legacyBuck(a.samples[p.i],khz).value
     return {...p,ref,error:p.read-ref}
   })
   let study=a.study
   if(study){
     let high=0,excess=0,miss=0
     for(const r of study.rows){
       const L=a.config[r.tag==='A'?'la':'lb'][0]*(1+r.t/100)
       const v=legacyBuck([r.v,r.i,L,r.C,r.r],r.f).value
       high=Math.max(high,v)
       if(v>a.config.ceiling[0])excess++
       if(r.snap&&Math.abs(r.snap[6]-v)>a.config.gap[0])miss++
     }
     study={...study,high,excess,miss}
   }
   return pack({...a,study,points},synthetic)
 }
 function validate(doc){
   check(doc?.schema==='ee-project/1' && Array.isArray(doc.records)&&doc.records.length<=5000&&size(JSON.stringify(doc))<=max,'工程格式、大小或记录数无效')
   function clean(s){return typeof s==='string'&&s.trim()&&!/[\x00-\x1f\\]|:\/|^\/|(?:^|\/)\.\.(?:\/|$)|@/.test(s)}
   check(clean(doc.projectId)&&Object.keys(doc).length===3,'需要匿名工程代号及标准字段')
   const ids=new Set()
   for(const r of doc.records){
     check(r&&Object.keys(r).length===5&&[r.id,r.kind,r.unit,r.source].every(clean)&&Number.isFinite(r.value),'记录缺少单位、存在路径或格式错误')
     check(!ids.has(r.id),'记录 ID 冲突')
     ids.add(r.id)
   }
   return doc
 }
 function unpack(text,previous){
   check(size(text)<=max,'工程超过 1 MiB')
   const doc=validate(JSON.parse(text))
   check(!previous||previous.projectId===doc.projectId,'不能混合工程，请先新建')
   const ours=id=>/^circuit\.(rf|buck)\./.test(id)
   const groups={}, other=doc.records.filter(r=>!ours(r.id))
   const known=new Map(previous?.records.map(r=>[r.id,r])||[])
   const equal=(x,y)=>y&&['id','source','kind','value','unit'].every(k=>x[k]===y[k])
   const complete=new Map(doc.records.map(r=>[r.id,r]))
   for(const [id,r] of known){
     if(complete.has(id))check(equal(r,complete.get(id)),'同名记录冲突')
     else if(!ours(id))other.push(r)
   }
   for(const mode of ['rf','buck']){
     const ns=prefix+mode+'.'
     const rows=doc.records.filter(r=>r.id.startsWith(ns))
     if(!rows.length)continue
     const get=id=>complete.get(ns+id)?.value
     const n=get('count')
     let model=null
     if(mode==='rf'&&rows.some(r=>r.id.startsWith(ns+'s2p.'))){
       const count=get('s2p.count')
       check(Number.isInteger(count)&&count>=1&&count<=37,'工程 S2P 频点数无效')
       const series=Array.from({length:count},(_,i)=>Touchstone.keys.map((_,j)=>get('s2p.'+i+'.'+j)))
       model=Touchstone.solve(Touchstone.serialize(series))
     }
     let config=null
     if(rows.some(r=>r.id.startsWith(ns+'plan.'))){
       config={}
       for(const [key] of Study.fields[mode]){
         const n=get('plan.'+key+'.n')
         check(Number.isInteger(n)&&n>0&&n<=8,'参数数量异常')
         config[key]=Array.from({length:n},(_,i)=>get('plan.'+key+'.'+i))
       }
     }
     check(Number.isInteger(n)&&(n>0||n===0&&(model||config))&&n<=300&&Number.isInteger(get('case'))&&Number.isFinite(get('limit')),'扫描参数不完整')
     const csv=[headers[mode],...Array.from({length:n},(_,i)=>units[mode].map((_,k)=>get(i+'.'+k)).join(','))].join('\n')
     const a=analyze(mode,csv,get('case'),get('limit'),model,config)
     const synthetic=rows[0].source==='synthetic'
     const expected=pack(a,synthetic)
     function matches(r){
       const prior=complete.get(r.id)
       if(mode==='rf'&&(model||config)&&prior&&['model','difference','computed'].includes(r.kind)&&Math.abs(prior.value-r.value)<=1e-10)
         return equal({...r,value:prior.value},prior)
       return equal(r,prior)
     }
     check(expected.length===rows.length&&(expected.every(matches)||
       (mode==='buck'&&legacyRecords(a,synthetic).every(matches))),'工程记录与复算结果不符')
     groups[mode]={a,synthetic}
   }

   const base={schema:doc.schema,projectId:doc.projectId,records:other}
   validate({...base,records:[...other,...doc.records.filter(r=>ours(r.id))]})
   return {base,groups}
 }
 function project(base,groups){
   return JSON.stringify(validate({...base,records:[...base.records,...Object.values(groups).flatMap(g=>pack(g.a,g.synthetic))]}))
 }
 return {number,buck,analyze,band,detail,demos,project,unpack,headers}
})()
