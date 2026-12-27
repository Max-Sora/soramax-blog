'use strict';
globalThis.Transfer=(()=>{
 const b=Bench,E=Evidence,ok=b.ok,hash=E.fingerprint,canon=E.canonical
 const PRIVATE='inspection-private/1',PUBLIC='inspection-transfer/1'
 const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
 const has=(x,k)=>obj(x)&&Object.hasOwn(x,k)
 const size=x=>new TextEncoder().encode(JSON.stringify(x)).length
 const num=x=>Number.isFinite(x)?x:null
 const fields=s=>Object.fromEntries(s.split(' ').map(k=>[k,true]))
 const take=(v,spec)=>{
   if(spec===true){
     ok(v===null||['string','number','boolean'].includes(typeof v),'本机档案字段类型异常。')
     if(typeof v==='string')ok(v.length<=128&&!/[<>@\u0000-\u001f]/.test(v),'本机数据含不支持的文本，请仅提供合成短标记。')
     if(typeof v==='number')ok(Number.isFinite(v),'本机数值须为有限数字。')
     return v
   }
   if(Array.isArray(spec)){
     ok(Array.isArray(v)&&v.length<=4096,'序列必须是有效数组。')
     return v.map(x=>take(x,spec[0]))
   }
   ok(obj(v),'私有记录缺少必要对象。')
   return Object.fromEntries(Object.keys(spec).filter(k=>has(v,k)).map(k=>[k,take(v[k],spec[k])]))
 }
 const linkage=fields('device config_ref round pc_ref')
 const score=fields('r23_multi time_spy')
 const tests=[fields('slot1 slot2 result config_ref')]
 const pc={device:true,hardware:fields('model cpu gpu ram_gb'),disks:[fields('model capacity_gb health_percent power_on_hours')],benchmarks:score}
 const roles=fields('board cpu gpu drive psu chassis')
 const partSpec={board:fields('socket memory maxRamGb slot port lanes reserveW'),cpu:fields('socket memory watts'),
   ram:fields('memory gb'),gpu:fields('slot lengthMm lanes watts cable8 cable16'),chassis:fields('clearanceMm'),
   drive:fields('port lanes'),psu:fields('watts cable8 cable16')}
 const pool=Object.fromEntries(Object.entries(partSpec).map(([k,v])=>[k,[v]]))
 const record={at:true,pc,ram:{tests,modules:fields('A B'),config_ref:true},repeats:[score]}
 const slot=fields('part gb generation')
 const snapshot={...record,...fields('sensor stage device config'),
  thermal:[{...linkage,batch:true,workload:true,runs:[[fields('s ambient_c cpu_c power_w rpm')]]}],
  parts:roles,slots:{1:slot,2:slot},checks:{config_ref:true,results:roles},
  compatibility:{...linkage,bom:partSpec,options:pool},
  inventory:{...linkage,complete:[true],software:[fields('id version path')],drivers:[fields('id version target path')],files:[fields('tag size path')]}}
 const pair={synthetic:true,target_w:true,workload:true,inspections:[snapshot]}
 const policy={units:true,limits:fields('price ram_gb storage_gb health r23'),weights:{price:[true],r23:[true],health:[true]},
   devices:[{price:true,display:true,inspections:[record]}]}
 function kind(x){
   if(has(x,'events'))return 'owner'
   if(['units','weights','limits'].some(k=>has(x,k))||x?.devices?.some?.(d=>has(d,'price')))return 'asset'
   if(Array.isArray(x?.inspections)&&x.inspections.some(r=>has(r,'thermal')||has(r,'inventory')||has(r,'checks')))
     return x.inspections.some(r=>has(r,'inventory')||has(r,'checks'))?'service':'thermal'
   return null
 }
 function checkPolicy(x){
   ok(x.units==='SIM','采购价格只支持 SIM 模拟单位，不会换算成美元。')
   ok(Object.keys(policy.limits).every(k=>Number.isInteger(x.limits?.[k])&&x.limits[k]>0&&x.limits[k]<=1e9)&&x.limits.health<=100,'价格策略缺少有效门槛。')
   const rows=['price','r23','health'].map(k=>x.weights?.[k])
   ok(rows.every(t=>t?.length===3&&t.every(Number.isInteger)&&t[0]>=0&&t[0]<=t[1]&&t[1]<=t[2]&&t[2]<=100)&&rows.reduce((s,t)=>s+t[1],0)===100,'权重需为有序百分数三元组，基准合计 100%。')
   ok(x.devices?.length>0&&x.devices.length<=40,'SIM 资产数量需为 1–40 台。')
   for(const d of x.devices)ok(d.price==null||num(d.price)>0,'模拟价格须为正数，未知请留空或使用 null。')
 }
 const boundKey=r=>({device:r.device,config:r.config,at:r.at,pc:r.pc,slots:r.slots,parts:r.parts,bom:r.compatibility?.bom})
 // Source IDs are checked only for the supported canonical synthetic records, never reissued.
 const ref=async x=>(await hash(x)).slice(0,16)
 function boundary(r){
   const v=structuredClone(r);delete v.stage
   for(const x of [v.inventory,v.compatibility,...v.thermal])delete x.round
   return canon(v)
 }
 async function checkPair(event,type){
   ok(event.synthetic===true&&event.inspections?.length===2,'需要合成标记和两轮记录。')
   const [a,z]=event.inspections
   const unit=a.device||a.pc?.device
   ok(typeof unit==='string'&&/^LAB-[A-Z0-9]{1,12}$/.test(unit),'需要模拟设备代号，不能推断归属。')
   ok(a.sensor&&a.sensor===z.sensor,'传感器缺失或不同，不能拼接温度序列。')
   ok(event.workload&&typeof event.workload==='string','未提供模拟负载名称。')
   ok(event.target_w==null||num(event.target_w)>0,'目标功率须为正数或 null。')
   for(const [index,r] of event.inspections.entries()){
     ok(r.pc?.device===unit&&(!has(r,'device')||r.device===unit),'前后设备归属矛盾，已拒绝合并。')
     ok(Array.isArray(r.thermal),'缺少测温序列，请提供原始输入。')
     const fp=await ref(r.pc),binding=type!=='thermal'
     const blocks=[...r.thermal]
     let config
     if(binding){
       ok(r.stage===['before','after'][index]&&r.inventory&&r.compatibility?.bom,'缺少阶段、清单或装机规格。')
       blocks.push(r.compatibility,r.inventory)
       for(const key of ['software','files','drivers'])for(const row of r.inventory[key]||[]){
          if(row.path!=null)ok(typeof row.path==='string'&&/^(?:[A-Za-z]:[\\/])?(?:SYNTHETIC[_-][A-Z]+|DEMO|SIM)[\\/][\w. \\/-]+$/i.test(row.path)&&!row.path.includes('..'),'清单路径只允许合成目录，禁止导入个人路径。')
       }
       if(type==='owner'||r.config){
         ok(r.slots?.[1]&&r.slots?.[2]&&r.parts&&r.checks&&r.ram?.tests&&r.config,'换件记录缺少部件、插槽或测试引用。')
         config=await ref(boundKey(r))
         ok([r.checks,r.ram,...r.ram.tests].every(t=>t.config_ref===config)&&r.ram.modules?.A===r.slots[1].part&&r.ram.modules?.B===r.slots[2].part,'换件配置或内存测试引用过期，不能沿用旧记录。')
       }
     }
     for(const x of blocks){
       ok((!binding&&!x.pc_ref||x.pc_ref===fp)&&(!binding&&!x.device||x.device===unit)&&(!binding&&!x.round||x.round==='R0'+(index+1))&&(!config||x.config_ref===config),'验机、阶段或换件引用不匹配。请检查原始合成记录。')
     }
     for(const t of r.thermal){
       ok(t.workload===event.workload&&Array.isArray(t.runs)&&t.batch,'负载不一致或批次缺失。')
       for(const run of t.runs)for(const item of run)
        for(const k of ['s','ambient_c','cpu_c','power_w','rpm'])ok(item[k]==null||num(item[k])!==null,'温度序列须为数字或 null。')
     }
   }
   return unit
 }
 function describeResult(x){
   if(x.schema!==1||x.bom)return
   const name=x.sensitivity?'采购筛选':x.phases?'散热':x.coverage?'重装清单':x.compatibility?'售后':x.summary?'保修':x.unassigned?'换件':'本机'
   throw Error(name+'结果是摘要，不能反推输入。请提供原始合成记录，清单与保修材料须在本机工具复核。')
 }
 async function project(raw){
   ok(obj(raw),'请选择 JSON 对象。')
   describeResult(raw)
   const type=kind(raw)
   ok(type&&!has(raw,'schema'),'原档案类型或版本未知。')
   const source=take(raw,type==='asset'?policy:type==='owner'?{synthetic:true,events:[pair]}:pair)
   let devices=[]
   if(type==='asset'){
     checkPolicy(source)
     devices=source.devices
   }else{
     ok(source.synthetic===true,'仅接收合成记录。')
     const events=type==='owner'?source.events:[source], chains=new Map()
     ok(events?.length&&events.length<=40,'事件列表为空或过长。')
     for(const e of events){
       const unit=await checkPair(e,type)
       const [a,z]=e.inspections
       if(!chains.has(unit))chains.set(unit,[a])
       else ok(boundary(chains.get(unit).at(-1))===boundary(a),'换件事件不连续，无法认领前一轮配置。')
       chains.get(unit).push(z)
     }
     devices=Array.from(chains.values(),inspections=>({inspections}))
   }
   // Keep arbitrary input metadata only during the inherited cross-field masking pass.
   const clean=b.batch([{devices,maskingContext:raw}])
   const replay=b.batch([{devices}])
   ok(canon(clean)===canon(replay),'存在与隐私标记重合的观测值，请先脱敏。')
   return {type,source,devices:clean.devices}
 }
 function signals(batch){
   return batch.devices.map(d=>{
     const r=d.inspections.at(-1),m=Object.values(b.matrix(r.ram.tests).states)
     return {roundCount:d.inspections.length,findings:b.findings(d),
       memory:m.includes('conflict')?'conflict':m.includes('fail')?'fail':m.includes('missing')?'unknown':'pass',
       diskHealth:!r.pc.disks.length||r.pc.disks.some(x=>x.health_percent===null)?'unknown':'recorded',
       benchmark:b.stats(r,'r23_multi').n<3?'unknown':'sampled'}
   })
 }
 async function publish(batch){
   const clean=b.batch([batch]),data={schema:PUBLIC,batch:clean,signals:signals(clean)}
   const out={...data,checksum:await hash(data)}
   ok(size(out)<=E.limit,'公开文件超过 1 MiB，请分批导出。')
   return out
 }
 async function archive(sources,working){
   const value={schema:PRIVATE,synthetic:true,sources,working:b.batch([working])}
   const envelope={...value,checksum:await hash(value)}
   ok(size(envelope)<=4*E.limit,'本机档案超出 4 MiB，请分批处理。')
   return envelope
 }
 async function prepare(data){
   const x=data[0]
   if(data.some(d=>d?.schema===PRIVATE||d?.schema===PUBLIC)){
     ok(data.length===1,'档案或公开交接必须单独打开，不可按序号合并。')
     if(x.schema===PUBLIC){
       const clean=await publish(x.batch)
       ok(canon(x)===canon(clean),'公开交接含额外字段或校验不符，不载入。')
       return {batch:clean.batch,sources:[]}
     }
     ok(Array.isArray(x.sources)&&x.sources.length>0&&x.sources.length<=40,'本机档案缺少独立原始记录。')
     const restored=await prepare(x.sources.map(s=>s.source))
     const clean=await archive(restored.sources,x.working)
     ok(canon(x)===canon(clean),'本机档案已变化或存在额外字段。请使用原始导出。')
     return {sources:restored.sources,baseline:restored.baseline,localWorking:clean.working}
   }
   data.forEach(d=>{if(obj(d))describeResult(d)})
   if(!data.some(kind))return {batch:b.batch(data),sources:[]}
   ok(data.length<=40&&data.every(kind),'本机原始材料不能与普通观测混合导入。')
   const sources=[],devices=[]
   for(const raw of data){
     const p=await project(raw)
     sources.push({type:p.type,source:p.source})
     devices.push(...p.devices)
   }
   const batch=b.batch([{devices,maskingContext:data}])
   ok(canon(batch.devices)===canon(devices),'文件间有隐私标记重合，请分开整理。')
   await archive(sources,batch)
   return {batch,sources,baseline:canon(batch)}
 }
 function stock(input){
   const q=b.quote(input)
   const unknown=q.parts.filter(p=>!['p1','p3'].includes(p.sku))
   ok(!unknown.length,'库存端只支持显示 p1 和内存 p3，无法映射 '+unknown.map(p=>p.sku).join('、')+'。整单暂停，不删行。可保留完整维修报价。')
   return q
 }
 return {prepare,publish,archive,signals,stock,PRIVATE,PUBLIC}
})();
