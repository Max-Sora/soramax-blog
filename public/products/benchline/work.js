'use strict';
const $=id=>document.getElementById(id), B=Bench;
let state=B.batch([demo]),i=0,tab=0,pos=1,origin='合成示例',quotes=new Map(),busy=false;
const device=()=>state.devices[i], rounds=()=>device().inspections, active=()=>rounds()[pos], id=j=>'D'+String(j+1).padStart(2,'0');
const fields=['验机对账','内存复测','装机兼容','维修报价'];
const show=(x,unit='')=>x==null?'未测':x+unit;
const delta=(x,y,u='')=>x==null||y==null?'不可比':x===y?'一致':'<b class="'+(y>x?'good':'warn')+'">'+(y>x?'+':'')+B.clean(y-x)+u+'</b>';
const table=(headers,rows)=>'<table><thead><tr>'+headers.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const options=(a,index)=>a.map((v,j)=>'<option value="'+j+'" '+(j===index?'selected':'')+'>'+v+'</option>').join('');
const icon='<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="2" y="4" width="24" height="16" rx="2"/><path d="M9 24h10m-5-4v4M6 13h4l2-5 4 9 2-5h4"/></svg>';
function notice(msg='',error=false){$('notice').className=error?'error':'';$('notice').textContent=msg}
function save(obj,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function select(j){i=j;pos=rounds().length-1;tab=0;notice();render()}
function render(){
 const names=state.devices.map((d,j)=>id(j)+'　'+show(d.inspections.at(-1).pc.hardware.model));
 $('count').textContent=names.length;$('source').textContent=origin;
 $('picker').innerHTML=options(names,i);
 $('devices').innerHTML=names.map((name,j)=>{
 const d=state.devices[j];return '<button class="item '+(j===i?'selected':'')+'" data-device="'+j+'">'+icon+'<span>'+name+'<small>'+d.inspections.length+' 轮记录　·　'+(B.findings(d).length+' 项待核对')+'</small></span></button>'}).join('');
 const x=active(),h=x.pc.hardware,n=rounds().length;
 $('device').innerHTML='<div class="row"><div><h2>'+names[i]+'　<span class="badge">'+(pos===n-1?'末轮':'历史')+' / R'+(pos+1)+'</span></h2><p>'+show(h.cpu)+'　·　'+show(h.gpu)+'　·　'+show(h.ram_gb,' GB')+'</p></div><div class="actions"><button id="edit">编辑本轮</button><button id="raw">记录 JSON</button></div></div>';
 $('tabs').innerHTML=fields.map((v,k)=>'<button aria-pressed="'+(tab===k)+'" data-tab="'+k+'">'+v+'</button>').join('');
 $('panel').innerHTML=(tab===3?'':'<div class="row"><select id="pair" aria-label="对账轮次">'+options(rounds().map((_,k)=>k?'R'+k+' → R'+(k+1)+'　前后对照':'R1　初检记录'),pos)+'</select><div class="actions"><button id="append">＋ 追加复测</button><button id="print">'+(tab===0?'打印全单':'打印报告')+'</button></div></div>')+[report,memory,compat,estimate][tab]();
 if(tab!==3){$('pair').onchange=e=>{pos=+e.target.value;render()};$('print').onclick=()=>{if(tab===0)printAll();else print()};$('append').onclick=()=>edit(true)}
 $('edit').onclick=()=>edit(false);$('raw').onclick=()=>jsonEdit(false);
 if(tab===2&&$('filter')){$('part').onchange=rules;$('filter').onchange=rules;$('plans').onchange=rules;rules()}
 if(tab===3){$('panel').oninput=changeQuote;sum()}
 else $('panel').oninput=null;
 Tools.attach();Delivery.attach();
}
function printAll(){
 const sheet=$('sheet');
 const keep=pos;
 try{
   sheet.innerHTML=rounds().map((r,j)=>{
     pos=j;
     const m=B.matrix(r.ram.tests);
     const sample=k=>[r.pc.benchmarks,...r.repeats].map(t=>show(t[k])).join(' / ');
     const matrix=table(['组合 / Run','通过 / Pass','失败 / Fail','状态 / State'],B.keys.map(k=>[B.describe(k),m.counts[k].pass,m.counts[k].fail,m.states[k]]));
     return '<article><h2>'+id(i)+'　R'+(j+1)+' · 验机交接 / Inspection record</h2><p>按轮次核对 / In input order · Relative UTC · 未测 = Not tested · •••• = Redacted</p>'+report()+'<h3>原始分值 / Readings (pts)</h3><p>R23　'+sample('r23_multi')+'<br>Time Spy　'+sample('time_spy')+'</p><h3>内存证据 / RAM · '+m.title+'</h3>'+matrix+'<p>匿名模拟记录，未独立验机。Synthetic data only. No independent inspection.</p></article>'
   }).join('');
 }finally{pos=keep}
 document.body.classList.add('fullprint');
 try{print()}finally{document.body.classList.remove('fullprint');sheet.replaceChildren()}
}
function report(){
 const a=rounds()[pos-1],b=active(),c=B.compare(a,b),h=a?.pc.hardware,k=b.pc.hardware;
 const headings=['项目 / Item',a?'R'+pos:'基线','R'+(pos+1),'变化 / Δ'];
 const old=B.total(a?.pc.disks||[]),now=B.total(b.pc.disks);
 const rows=[['整机 / Model','model'],['处理器 / CPU','cpu'],['显卡 / GPU','gpu']].map(([name,f])=>[name,show(h?.[f]),show(k[f]),!h?.[f]||!k[f]||[h[f],k[f]].includes('••••')?'不可比':h[f]===k[f]?'一致':'变更']);
 rows.push(['内存 / RAM',show(h?.ram_gb,' GB'),show(k.ram_gb,' GB'),delta(h?.ram_gb,k.ram_gb,' GB')],['磁盘总量 / Total',show(old,' GB'),show(now,' GB'),delta(old,now,' GB')]);
 const reading=r=>show(r.median,' pts')+'<small>n = '+r.n+'</small>';
 for(const s of c.scores)rows.push([s.k==='r23_multi'?'R23 多核':'Time Spy',reading(s.left),reading(s.right),s.delta===null?(!a?'缺基线':!c.clock?'时钟异常':'样本不足'):delta(s.left.median,s.right.median,' pts')+'<small>'+(100*s.delta/s.left.median).toFixed(2)+'%</small>']);
 const diag=x=>!x?.ram.tests.length?'未测':B.matrix(x.ram.tests).title.split(' / ')[0];
 rows.push(['内存矩阵 / Matrix',diag(a),diag(b),'<button data-tab="1">查看</button>']);
 const disk=ds=>ds.map(d=>show(d.capacity_gb,' GB')+'<small>'+show(d.health_percent,'%')+' · '+show(d.power_on_hours,' h')+'</small>').join('')||'无记录';
 const dr=c.disks.map(d=>{
 const x=d.before[0],y=d.after[0];
 return [show(d.model),disk(d.before),disk(d.after),d.note?(d.note+(d.note.startsWith('同型号')?'<br>'+delta(B.total(d.before),B.total(d.after),' GB'):'')):[delta(x.capacity_gb,y.capacity_gb,' GB'),delta(x.health_percent,y.health_percent,' pp'),delta(x.power_on_hours,y.power_on_hours,' h')+(y.power_on_hours!=null&&y.power_on_hours<x.power_on_hours?' 计时回退':'')].join('<br>')]
 });
 const msg=!a?'没有上一轮，仅展示当前读数。':!c.clock?'时钟缺失或倒序，不能推断性能变化。':now&&old&&now<old?'磁盘总量减少 '+B.clean(old-now)+' GB，请核对交接清单。':'跑分取中位数，每侧至少 3 次。变化不能证明维修效果。';
 return '<div class="note">'+(device().display&&pos===rounds().length-1?'人工标记：显示异常。':'')+' 相对时间 '+(b.at||'未测')+' · 日期已平移</div>'+table(headings,rows)+'<div class="note">'+msg+'</div><h3>磁盘明细 / Disks</h3>'+(dr.length?table(['型号',headings[1],headings[2],'逐项变化'],dr):'<p>磁盘未测</p>')+'<p>容量 GB · 健康度 %（差值 pp）· 通电 h。型号相同不保证是同一块盘。</p>'+Tools.changes(a,b)+bottom()
}
function bottom(){return '<div class="row bottom"><small>仅记录已提供的证据，未实测硬件。</small><button class="primary" data-tab="3">核对末轮报价 →</button></div>'}
function memory(){
 const m=B.matrix(active().ram.tests),labels={missing:'未测',fail:'失败',pass:'通过',conflict:'冲突'};
 return '<h3>'+m.title+'</h3><p>'+m.why+'</p><div class="note">'+(m.next?'建议 '+B.describe(m.next)+' · ':'')+m.reason+'</div>'+table(['条号 @ 槽号','状态','通过 / 失败','追加记录'],B.keys.map(k=>[B.describe(k),labels[m.states[k]],m.counts[k].pass+' / '+m.counts[k].fail,'<button data-run="'+k+'" data-result="pass">通过</button> <button data-run="'+k+'" data-result="fail">失败</button>']))+'<p>冲突保留所有读数，不按多数覆盖。选择下方定位原始行。</p>'+Tools.history(active(),pos)+bottom()
}
function compat(){
 const r=PC07.analyze(active().pc);
 const opts=r.solution.plans.map((p,n)=>'方案 '+(n+1)+' · '+(Object.entries(p).map(([k,v])=>PC07.roles[k]+v).join('、')||'维持原配置'));
 return '<h3>装机约束 / Compatibility</h3><p>当前冲突 '+r.baseline.counts.fail+' 项，未知 '+r.baseline.counts.unknown+' 项。'+(r.solution.minimum===null?'没有可证实的替换方案。':'最少替换 '+r.solution.minimum+' 件，共 '+r.solution.count+' 种方案。')+'</p><div class="actions bottom"><select id="plans" aria-label="替换方案">'+options(['原配置',...opts],0)+'</select><select id="part" aria-label="部件筛选">'+options(['全部部件',...Object.values(PC07.roles)],0)+'</select><select id="filter" aria-label="规则筛选">'+options(['全部规则','冲突','未知','通过'],0)+'</select></div><div id="graphView"></div><svg id="graph" viewBox="0 0 590 310" aria-label="交互式装机约束图"></svg><div id="rules"></div><p>预览不改变配置。可在记录 JSON 中编辑 pc.bom 和 pc.options，最多展示 50 个最优方案。</p>'+bottom()
}
function rules(){
 const r=PC07.analyze(active().pc),n=+$('plans').value;
 const view=n?PC07.preview(r,n-1):r.baseline;
 drawParts(view);
 $('graphView').innerHTML=Tools.summary(r,view,n);
 const list=PC07.filter(view,['all','fail','unknown','pass'][+$('filter').value],['all',...Object.keys(PC07.roles)][+$('part').value]);
 $('rules').innerHTML=list.length?table(['约束','状态','公式','按公式取值'],list.map(c=>[c.id+' · '+c.title,{pass:'通过',fail:'冲突',unknown:'未知'}[c.state],c.formula.replaceAll('<','&lt;'),c.evidence.map(e=>e.path+' = '+show(e.value)).join(' / ')])):'<p>没有匹配的规则。</p>'
}
function draft(){
 if(!quotes.has(i)){
 const f=B.findings(device());
 quotes.set(i,{schema:'repair-intake/1',caseId:'demo',currency:'USD',findings:f,parts:f.map(k=>({sku:B.catalog[k][1],quantity:1,unitCents:100}))})
 }
 return quotes.get(i)
}
function estimate(){
 const q=draft(),f=B.findings(device());
 return '<div class="row"><h2>维修报价 / Estimate</h2><button id="printQuote">打印报价</button></div>'+Tools.sources(device())+'<p>仅依据末轮 R'+rounds().length+'。'+(f.length?'待核对：'+f.map(k=>B.catalog[k][0]).join('、'):'没有自动标记项。')+'</p><div class="note">请人工确认勾选项。每项初始单价为模拟值 100 美分，不含工时及税费。配件合计最多 USD '+B.dollars(B.maxPartsCents)+'（含上限）。</div>'+table(['确认问题','模拟配件','数量','美分 / 件'],Object.entries(B.catalog).map(([k,[label,sku,name]])=>{
 const p=q.parts.find(x=>x.sku===sku);
 return ['<label><input type="checkbox" id="'+k+'" '+(p?'checked':'')+'>'+label+'</label>',name+'<small>'+sku+'</small>',...['quantity','unitCents'].map((x,n)=>'<input type="number" aria-label="'+name+(n?'美分':'数量')+'" min="'+(n?0:1)+'" max="'+(n?1000000:99)+'" id="'+k+x+'" value="'+(p?p[x]:n?100:1)+'">')]
 }))+'<div class="row bottom"><span class="price" aria-live="polite" id="sum"></span><button id="send" class="primary">导出报价 JSON</button></div><p class="warn" id="quoteError" role="alert"></p><p>只交接问题代码、模拟配件、数量及单价。caseId 固定为 demo，不含设备编号。导入报价时仅替换所选设备的报价草稿，需人工核对归属。</p>'
}
function changeQuote(event){if(event.target.closest('#stockBox'))return;
 notice();
 const q=draft();q.findings=Object.keys(B.catalog).filter(k=>$(k).checked);
 q.parts=q.findings.map(k=>({sku:B.catalog[k][1],quantity:$(k+'quantity').valueAsNumber,unitCents:$(k+'unitCents').valueAsNumber}));
 sum()
}
function sum(){
 try{
 const q=B.quote(draft());
 $('sum').textContent='USD '+B.dollars(B.partsCents(q.parts));
 $('quoteError').textContent='';
 }catch(e){
   $('sum').textContent='暂不能交接';
   $('quoteError').textContent=e.message;
 }
 Delivery.invalidate();
 $('send').disabled=$('printQuote').disabled=!!$('quoteError').textContent;
 $('send').onclick=()=>{try{save(B.quote(draft()),'repair-intake.json');notice('已导出匿名报价。')}catch(e){notice(e.message,true)}};
 $('printQuote').onclick=()=>{try{B.quote(draft());print()}catch(e){notice(e.message,true)}}
}
function modal(title,content,fn){$('apply').textContent='应用并重算';
 $('title').textContent=title;$('content').innerHTML=content;$('problem').textContent='';
 $('apply').hidden=!fn;
 $('apply').onclick=()=>{try{fn();$('dialog').close()}catch(e){$('problem').textContent=e.message}};
 $('dialog').showModal()
}
function commit(d,add=false,p=pos){
 const a=state.devices.slice();const j=add?a.length:i;a[j]=d;
 state=B.batch(a);i=j;pos=p;quotes.delete(i);origin='已编辑';render();notice('已重新计算。当前设备的报价按末轮重置，请重新确认。')
}
const parsed=Precision.parse;
$('limits').textContent=Object.keys(Precision.rules).map(Precision.range).join('　·　');
function jsonEdit(add){
 modal(add?'新增匿名设备':'编辑设备记录','<p>可编辑整台设备的 inspections，或粘贴单机硬件对象。仅限合成数据。时间已平移到相对基准。未知型号将被遮挡。</p><textarea aria-label="记录 JSON" id="json" spellcheck="false"></textarea>',()=>{
 const raw=parsed($('json').value);B.ok(!raw?.devices,'请从顶部导入整批设备。');const d=B.device(raw);commit(d,add,d.inspections.length-1)
 });
 $('json').value=JSON.stringify(add?{hardware:{ram_gb:16},disks:[],benchmarks:{}}:device(),null,2)
}
function edit(append){
 const d=structuredClone(device()),r=append?{pc:{hardware:{},benchmarks:{},disks:[]},ram:{tests:[]},repeats:[]}:d.inspections[pos];
 const {hardware:h,benchmarks:s,disks}=r.pc,drive=disks[0]||{};
 const rows=[['ram_gb','内存 GB',h],['capacity_gb','首盘容量 GB',drive],['health_percent','首盘健康度 %',drive],['power_on_hours','首盘通电 h',drive],['r23_multi','R23 多核 pts',s],['time_spy','Time Spy pts',s]];
 modal(append?'追加一轮独立记录':'编辑 R'+(pos+1)+' 读数','<p>读数最多六位小数，留空表示未测。复测不会沿用旧读数。多盘、跑分重复值和物料表可在记录 JSON 中修改。</p><label>相对时间 UTC<input type="datetime-local" step="any" id="time" value="'+(r.at||'').replace('Z','')+'"></label><div class="fields">'+rows.map(([k,label,obj])=>'<label>'+label+'<small>含端点 '+Precision.rules[k].min+'–'+Precision.rules[k].max+'</small><input id="f'+k+'" type="text" inputmode="decimal" value="'+(obj[k]??'')+'"></label>').join('')+'</div><label><input id="display" type="checkbox" '+(!append&&d.display?'checked':'')+'>设备末轮有显示异常（人工标记）</label>',()=>{
 for(const [k,,o] of rows)o[k]=Precision.edit(k,$('f'+k).value);
 if(!disks.length&&Object.values(drive).some(v=>v!=null))disks.push(drive);
 r.at=$('time').value?$('time').value+'Z':null;d.display=$('display').checked;
 if(append&&!d.inspections.includes(r))d.inspections.push(r);
 commit(d,false,append?d.inspections.length-1:pos)
 })
}
$('close').onclick=()=>$('dialog').close();
$('help').onclick=()=>modal('操作与原理','<h3>1　批量导入</h3><div class="actions"><a href="./batch.json" download id="batchExample">下载匿名批次 ↓</a><a href="./repair-intake.json" download id="quoteExample">下载报价样例 ↓</a></div><p>可导入匿名单机、多轮交接、物料表、内存 tests JSON 或带表头 CSV。顶部导入替换批次，内存页的追加只影响所选轮次。多轮输入供原对账工具复跑，证据 JSON 校验内容后重算，独立 HTML 只供阅读。含 SIM 策略、测温序列或换件事件的原输入在本机单独保留。公开交接不含这些字段。本机档案为明文，只用于同机复跑。组合报价可完整交给维修端，库存预览仅接受显示、内存及二者组合，其他配件整单拒收，不删项。仅用合成数据，合计最多 1 MiB（本机档案单文件 4 MiB）、40 台设备，每台 1–12 轮，每轮最多 16 块盘、30 次重复跑分及 100 条内存记录。可多选单机、含 inspections 的对账包或 inspection-batch/1。批次按输入顺序替换，独立文件不自动并机。先导出批次和报价，刷新后数据不保留。</p><h3>2　核对证据</h3><p>时间须含时区，归一为相对 UTC。按录入顺序比较相邻轮次。容量为 GB，分数为 pts，读数最多六位小数，装机规则仅接受整数。时间异常或每侧少于 3 个有效分数不作性能比较。磁盘按型号分组，不以顺序配对。未知文本遮挡为 ••••，匿名批次缺项或 null 记未测，越界、类型错误或超过六位小数则整批拒收。范围见页首。本机档案打开后禁止导出批次与公开交接。</p><h3>3　复测与报价</h3><p>双条双槽先补最能区分单条故障模式的组合。装机规则用 W、mm、GB 与通道数，未知不算通过。显示异常由人工标记，健康度低于 80%、内存失败、供电冲突仅提示核查。先确认再导出 repair-intake/1。数量 1–99，USD 单价 0–1000000 整数美分。已勾选配件按数量乘单价逐项相加，合计不超过 '+B.maxPartsCents.toLocaleString('en-US')+' 美分。超限时不能导出或打印报价，导入被拒绝时保留当前草稿。</p><p>报价独立导入，编辑设备会重置对应草稿。未检测设备、未提交任何工单。打印时关闭浏览器页眉页脚。</p>');
$('picker').onchange=e=>select(+e.target.value);
$('add').onclick=()=>jsonEdit(true);
$('reset').onclick=()=>{Delivery.clear();state=B.batch([demo]);quotes.clear();origin='合成示例';select(0);notice('已载入三台合成设备。')};
function exportBatch(diskOnly){
 if(Delivery.locked())return notice(Precision.localOnly,true);
 try{
   const batch=B.batch([state]);
   const result=diskOnly?Precision.disksFor10(JSON.stringify(batch)):batch;
   save(result,diskOnly?'inspection-disks.json':'inspection-batch.json');
   notice(diskOnly?'已导出单机磁盘批次，仅含三项读数与轮次顺序。':'已导出匿名批次，报价需单独导出。')
 }catch(e){notice(e.message,true)}
}
$('save').onclick=()=>exportBatch(false);
$('to10').onclick=()=>exportBatch(true);
$('load').onclick=()=>$('files').click();
$('files').onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value='';if(!files.length||busy)return;
 busy=true;const target=i,original=state;
 try{
 B.ok(files.length<=40&&files.every(f=>/\.(csv|json)$/i.test(f.name))&&files.reduce((a,f)=>a+f.size,0)<=(files.length===1?4194304:1048576),'仅支持最多 40 个 JSON 或 CSV 文件，合计不超过 1 MiB，本机档案单文件不超过 4 MiB。');
 const records=await Promise.all(files.map(async(f,n)=>{
   try{return await Tools.readFile(f)}catch(error){
     if(files.length===1||error instanceof TypeError)throw error;
     throw Error('第 '+(n+1)+' 个文件 · '+error.message)
   }
 }));
 const input=records.map(r=>r.input);
 B.ok(state===original&&i===target,'选择已变更，请重试。');
 if(input.length===1&&input[0]?.schema==='repair-intake/1'){
 const q=B.quote(input[0]);quotes.set(i,q);tab=3;pos=rounds().length-1;render();notice('已回读报价并重算。无身份信息，请核对当前设备。')
 }else{
 const staged=await Transfer.prepare(input);
 B.ok(original===state&&i===target,'目标已变更，请重试。');
 const next=staged.localWorking??staged.batch;Delivery.install(staged);state=next;origin=Delivery.locked()?'本机复核':'匿名导入';quotes.clear();select(0);if(records[0].tab){tab=records[0].tab;render()}notice('已重新核算 '+state.devices.length+' 台设备。'+Delivery.message())
 }
 }catch(e){notice('导入失败，原数据已保留。'+(e instanceof TypeError?'请检查 UTF-8 编码。':e.message),true)}
 finally{busy=false}
};
document.addEventListener('click',e=>{
 const button=e.target.closest('button');if(!button)return;
 const {device:j,tab:k,run,result}=button.dataset;
 if(j!==undefined)select(+j);
 if(k!==undefined){tab=+k;if(tab===3)pos=rounds().length-1;notice();render();$('tabs').children[tab].focus()}
 if(run){
 const d=structuredClone(device());d.inspections[pos].ram.tests.push({slot1:run[0].replace('-',''),slot2:run[1].replace('-',''),result});
 try{commit(d)}catch{notice('记录数量已达上限。',true)}
 }
});
render();
