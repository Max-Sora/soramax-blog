'use strict';
globalThis.Bench=(()=>{
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function ok(pass,msg='格式有误，请检查字段、范围与版本。'){if(!pass)throw Error(msg)}
function list(a,n){ok(Array.isArray(a)&&a.length<=n);return a}
const value=(v,min=1,max=10000000)=>Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;
const labels={
 model:['ThinkPad T480','Studio S','Tower M','Mini PC'],
 cpu:['Intel Core i5-8250U','Core i7','Ryzen 5','Ryzen 7'],
 gpu:['Intel UHD Graphics 620','RTX 3060','Radeon','Integrated'],
 disk:['Samsung SSD 970 EVO Plus','Demo SATA','NVMe','SATA SSD','HDD']
};
const tag=(k,v)=>labels[k].includes(v)?v:(typeof v==='string'&&v.trim()?'••••':null);
const keys=['A-','-A','B-','-B','AB','BA'];
const describe=k=>k?[...k].map((x,i)=>x==='-'?'':x+'@'+(i+1)).filter(Boolean).join(' + '):'';
function run(row){
 ok(object(row)&&['slot1','slot2','result'].every(k=>typeof row[k]==='string'),'内存记录缺少字段。');
 const slot1=row.slot1.trim().toUpperCase(),slot2=row.slot2.trim().toUpperCase(),result=row.result.trim().toLowerCase();
 ok([slot1,slot2].every(s=>['','A','B'].includes(s))&&slot1!==slot2&&['pass','fail'].includes(result),'内存条号或结果不合法。');
 return {slot1,slot2,result}
}
function matrix(rows){
 const counts=Object.fromEntries(keys.map(k=>[k,{pass:0,fail:0}]));
 for(const {slot1,slot2,result} of rows.map(run))counts[(slot1||'-')+(slot2||'-')][result]++;
 const states=Object.fromEntries(keys.map(k=>{const c=counts[k];return [k,c.pass?(c.fail?'conflict':'pass'):c.fail?'fail':'missing']}));
 const single=keys.slice(0,4),pairs=keys.slice(4),known=single.filter(k=>['pass','fail'].includes(states[k]));
 const possible=Object.entries(patterns).filter(([,p])=>known.every(k=>p.includes(k)===(states[k]==='fail')));
 let title='证据不足 / Insufficient evidence',why='单条交叉记录不全';
 if(Object.values(states).includes('conflict'))why='同一组合既有通过也有失败，请核对记录';
 else if(known.length===4){
   if(!possible.length)why='失败分布无法唯一定位';
   else if(possible[0][1].length){
     if(pairs.some(k=>states[k]==='pass'))why='双条通过与单条失败模式矛盾';
     else {title=possible[0][0];why='两次失败集中在同一条或同一槽'}
   }else if(pairs.some(k=>states[k]==='fail')){title='组合异常 / Pair anomaly';why='四种单条通过，双条有失败'}
   else if(pairs.every(k=>states[k]==='pass')){title='未观察到异常 / No anomaly observed';why='六种组合均通过'}
   else why='双条排列记录不全';
 }
 let next=null,best=-1,reason='六种组合均已记录';
 for(const k of single.filter(k=>states[k]==='missing')){
   const n=possible.filter(([,p])=>p.includes(k)).length;
   const peers=known.filter(x=>k.indexOf('-')===x.indexOf('-')||k.replace('-','')===x.replace('-',''));
   const rating=100*Math.min(n,possible.length-n)+10*peers.filter(x=>states[x]==='fail').length+peers.length;
   if(rating>best){
     best=rating;next=k;reason=peers.length?'对照 '+peers.map(describe).join('、'):'补充单条基线';
     if(possible.length)reason+='，通过后剩 '+(possible.length-n)+' 种假设，失败后剩 '+n+' 种';
   }
 }
 if(!next){next=pairs.find(k=>states[k]==='missing')||null;if(next)reason='比较双条排列与单条表现'}
 return {counts,states,title,why,next,reason}
}
// Imported measurements use six decimal places. Quote cents and BOM integer rules stay strict.
const measure=(x,min=0.000001,max=10000000)=>Number.isFinite(x)&&x>=min&&x<=max&&Number(x.toFixed(6))===x?x:null;
const clean=x=>Number(x.toFixed(7));
function scores(s){
 ok(object(s));return {r23_multi:measure(s.r23_multi),time_spy:measure(s.time_spy)}
}
function stamp(s){
 if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(s))return null;
 const d=new Date(s.slice(0,10)+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s.slice(0,10)||Number(s.slice(11,13))>23)return null;
 return Number.isFinite(Date.parse(s))?Date.parse(s):null
}
function round(r){
 ok(object(r)&&object(r.pc),'每轮需要 pc 对象。');
 const p=r.pc,h=p.hardware??{};
 ok(object(h)&&(object(p.hardware)||Array.isArray(p.disks)||object(p.benchmarks)),'找不到硬件、磁盘或跑分字段。');
 const hardware={model:tag('model',h.model),cpu:tag('cpu',h.cpu),gpu:tag('gpu',h.gpu),ram_gb:measure(h.ram_gb,0.000001,4096)};
 const disks=list(p.disks??[],16).map(d=>{
   ok(object(d));return {model:tag('disk',d.model),capacity_gb:measure(d.capacity_gb),health_percent:measure(d.health_percent,0,100),power_on_hours:measure(d.power_on_hours,0)}
 });
 const pc={hardware,disks,benchmarks:scores(p.benchmarks??{})};
 const tests=list(r.ram===undefined?[]:r.ram?.tests,100).map(run);
 const result={at:stamp(r.at),pc,ram:{tests},repeats:list(r.repeats??[],30).map(scores)};
 if(p.bom!==undefined||p.options!==undefined){
   const {bom,options}=PC07.analyze({bom:p.bom,options:p.options});
   Object.assign(pc,{bom,options})
 }
 return result
}
function device(d,index=0){
 Precision.device(d,index);
 ok(object(d));
 ok(!Object.hasOwn(d,'schema'),'设备对象不可嵌套其他版本记录。');
 const input=d.inspections===undefined?[{pc:d.bom&&!d.hardware?{...d,hardware:{}}:d}]:list(d.inspections,12);
 ok(input.length,'至少需要一轮记录。');
 const ids=new Set(input.flatMap(x=>[x?.device,x?.pc?.device]).filter(x=>x!=null));
 ok(ids.size<=1,'设备归属不一致，请分开导入。');
 const inspections=input.map((r,i)=>{
   if(!d.inspections||i!==input.length-1||(!d.bom&&!d.options))return round(r);
   ok(object(r?.pc),'交接包末轮缺少 pc。');
   ok(!(d.bom&&r.pc.bom||d.options&&r.pc.options),'物料表来源重复。请将补充规格合并到末轮后重试。');
   return round({...r,pc:{...r.pc,bom:d.bom??r.pc.bom,options:d.options??r.pc.options}})
 });
 // Preserve chronology, never export source dates. Re-import is idempotent.
 const origin=inspections.find(x=>x.at!==null)?.at;
 for(const x of inspections)if(x.at!==null){
   const offset=x.at-origin;
   ok(Math.abs(offset)<100*365*86400000,'日期跨度超出范围。');
   x.at=new Date(Date.UTC(2000,0,1)+offset).toISOString()
 }
 const sanitized={inspections,display:d.display===true};
 redact(d,[sanitized]);return sanitized
}
function redact(input,devices){
 // Apply one set across rounds. Never persist the set or arbitrary free text.
 const hide=new Set(),stack=[input];
 while(stack.length){
   const v=stack.pop();
   if(!v||typeof v!=='object')continue;
   for(const [name,x] of Object.entries(v)){
     const k=name.toLowerCase().replace(/[^a-z0-9一-龥]/g,'');
     if(/(serialnumber|serialno|serial|username|owner|user|login|序列号|用户名)$|^sn$/.test(k)){
       const todo=[x];
       while(todo.length){
         const t=todo.pop();
         if(t&&typeof t==='object')todo.push(...Object.values(t));
         else if(['string','number'].includes(typeof t)&&String(t).trim())hide.add(String(t).trim().toLowerCase())
       }
     }
     if(x&&typeof x==='object')stack.push(x);
   }
 }
 if(!hide.size)return;
 ok(hide.size<=500,'隐私标识过多，请先精简样本。');
 const blocked=new Set(Object.values(labels).flat().filter(s=>[...hide].some(x=>s.toLowerCase().includes(x))));
 for(const d of devices)for(const r of d.inspections){
   const spec=[r.pc.bom??{},...Object.values(r.pc.options??{})].flatMap(x=>Array.isArray(x)?x:Object.values(x));
   for(const obj of [r.pc.hardware,...r.pc.disks,r.pc.benchmarks,...r.repeats,...spec]){
     for(const [k,v] of Object.entries(obj)){
       if(spec.includes(obj)&&typeof v==='string'&&hide.has(v.toLowerCase()))obj[k]=null;
       if(blocked.has(v))obj[k]='••••';
       if(typeof v==='number'&&hide.has(String(v)))obj[k]=null
     }
   }
 }
}
function batch(data){
 for(const x of data)if(Precision.local(x))throw Error(Precision.localOnly);
 const devices=list(data.flatMap(d=>{
   ok(object(d)&&(!Object.hasOwn(d,'schema')||d.schema==='inspection-batch/1'),'不支持该文件版本。');
   if(d.schema==='inspection-batch/1'||d.devices!==undefined)return list(d.devices,40);
   return [d]
 }),40).map(device);
 ok(devices.length,'批次不能为空。');
 redact(data,devices);
 const result={schema:'inspection-batch/1',devices};
 ok(new TextEncoder().encode(JSON.stringify(result)).length<=1048576,'脱敏批次超过 1 MiB。');
 return result
}
const total=ds=>ds.length&&ds.every(d=>d.capacity_gb)?clean(ds.reduce((v,d)=>v+d.capacity_gb,0)):null;
function stats(r,k){
 const a=[r.pc.benchmarks,...r.repeats].map(s=>s[k]).filter(Boolean).sort((x,y)=>x-y);
 const n=a.length;
 return {n,median:n?clean((a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2):null}
}
function compare(a,b){
 const clock=!!(a?.at&&b.at&&Date.parse(a.at)<Date.parse(b.at));
 const scores=['r23_multi','time_spy'].map(k=>{
   const left=a?stats(a,k):{n:0,median:null},right=stats(b,k);
   return {k,left,right,delta:clock&&Math.min(left.n,right.n)>=3?clean(right.median-left.median):null}
 });
 const ds=a?.pc.disks||[],es=b.pc.disks;
 const disks=[...new Set([...ds,...es].map(d=>d.model))].map(model=>{
   const before=ds.filter(d=>d.model===model),after=es.filter(d=>d.model===model);
   const note=!model||model==='••••'?'型号未知':Math.max(before.length,after.length)>1?'同型号，不能逐盘配对':!before.length||!after.length?'单侧记录':null;
   return {model,before,after,note}
 });
 return {clock,scores,disks}
}
const catalog={display:['显示异常','p1','显示组件'],storage:['磁盘需核查','p2','存储组件'],memory:['内存异常','p3','内存组件'],power:['供电需核查','p4','电源组件']};
function findings(d){
 const r=d.inspections.at(-1),out=[];
 if(d.display)out.push('display');
 if(r.pc.disks.some(x=>x.health_percent!==null&&x.health_percent<80))out.push('storage');
 if(Object.values(matrix(r.ram.tests).states).includes('fail'))out.push('memory');
 if(r.pc.bom&&PC07.analyze(r.pc).baseline.checks.some(x=>x.parts.includes('psu')&&x.state==='fail'))out.push('power');
 return out
}
const maxPartsCents=9_999_900;
const partsCents=rows=>rows.reduce((sum,p)=>sum+p.quantity*p.unitCents,0);
const dollars=cents=>'$'+Math.floor(cents/100).toLocaleString('en-US')+'.'+String(cents%100).padStart(2,'0');
function quote(x){
 ok(object(x)&&x.schema==='repair-intake/1'&&x.caseId==='demo'&&x.currency==='USD','仅支持 demo 与 USD 合成交接单。');
 const f=list(x.findings,4),parts=list(x.parts,4);
 ok(f.every(k=>typeof k==='string'&&Object.hasOwn(catalog,k)),'发现项未知。只接受显示、存储、内存和供电，不会改写为其他故障。');
 ok(parts.every(p=>p&&Object.values(catalog).some(c=>c[1]===p.sku)),'配件未知或属于库存预览格式。请导入保留 p1 至 p4 的原维修单。');
 ok(f.length&&f.length===parts.length&&new Set(f).size===f.length&&f.every(k=>typeof k==='string'&&Object.hasOwn(catalog,k)),'请选择对应的维修项。');
 const rows=f.map(k=>{
   const sku=catalog[k][1],p=parts.find(t=>t?.sku===sku);
   ok(p,'发现项和配件不对应，不能省略或重复配件。');
   ok(p.quantity!=null&&p.unitCents!=null,'数量或单价未知，请补齐；不会按零计价。');
   ok(p&&value(p.quantity,1,99)&&value(p.unitCents,0,1000000)!==null,'检查配件、数量（1–99）和单价（0–1000000 美分）。');
   return {sku,quantity:p.quantity,unitCents:p.unitCents}
 });
 // Validate the complete list in integer cents, never an imported subtotal.
 const amount=partsCents(rows);
 if(amount>maxPartsCents){
   throw Error('配件合计 '+dollars(amount)+'，超过上限 '+dollars(maxPartsCents)+'，请减少至少 '+dollars(amount-maxPartsCents)+'。数量和单价未改动。');
 }
 return {schema:'repair-intake/1',caseId:'demo',findings:[...f],parts:rows,currency:'USD'}
}
return {batch,device,measure,clean,matrix,compare,total,stats,keys,describe,catalog,findings,quote,maxPartsCents,partsCents,dollars,labels,ok}
})();
