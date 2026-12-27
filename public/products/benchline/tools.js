'use strict';
globalThis.Tools=(()=>{
 const E=Evidence,b=Bench
 const words={fail:'失败 / Fail',pass:'通过 / Pass',missing:'未测 / Not tested',conflict:'冲突 / Conflict'}
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const alias=(j,n)=>'R'+(j+1)+' · #'+n
 const list=(ns,j)=>ns.map(n=>alias(j,n)).join('、')
 async function readFile(f){
   b.ok(f.size<=4*E.limit&&/\.(json|csv)$/i.test(f.name),'仅支持 1 MiB 以内的 JSON 或 CSV。')
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
   const x=/\.csv$/i.test(f.name)?E.csv(text):parsed(text,4*E.limit)
   b.ok(f.size<=E.limit||x?.schema==='inspection-private/1','普通文件不超过 1 MiB，只有本机档案可放宽至 4 MiB。')
   return E.decode(x)
 }
 function download(data,name,type){
   const blob=new Blob([data],{type:type+';charset=utf-8'})
   if(type!=='text/html')b.ok(blob.size<=E.limit,'证据超过 1 MiB，请分批导出。')
   const a=document.createElement('a')
   a.href=URL.createObjectURL(blob);a.download=name;a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 function changes(a,r){
   const x=E.trace(r),previous=a?E.trace(a):null
   const changed=a?E.diff(a,r).matrix:[]
   const tests=changed.map(t=>b.describe(t.key)+' · '+words[t.from]+' → '+words[t.to]).join('<br>')
   return '<h3>复测变化 / Retests</h3><p>'+(tests||(previous?'六组状态无变化 / No state changes':'初检 / Baseline'))+'</p>'+
    '<p>当前内存记录 '+x.rows.length+' 次，冲突 '+x.conflicts.length+' 组。</p>'+
    '<p>R23 · '+[r.pc.benchmarks,...r.repeats].map(t=>show(t.r23_multi)).join(' / ')+' pts<br>Time Spy · '+[r.pc.benchmarks,...r.repeats].map(t=>show(t.time_spy)).join(' / ')+' pts</p>'
 }
 function conflict(m,j){
   return m.conflicts.map(c=>'<p class="warn"><b>'+b.describe(c.key)+'</b>　通过 / Pass '+list(c.pass,j)+'　失败 / Fail '+list(c.fail,j)+'</p>').join('')
 }
 function history(r,j){
   const m=E.trace(r)
   return '<h3>证据与复测历史</h3>'+conflict(m,j)+
    '<div class="actions"><select id="focusRun" aria-label="按组合定位记录">'+options(['所有组合',...b.keys.map(b.describe)],0)+'</select><small>按录入顺序编号，CSV 不含表头</small></div>'+
    '<div id="logRows"></div><h3>跨轮追踪 / History</h3>'+
    table(['轮次','记录数','冲突组合','结论'],rounds().map((x,k)=>{
      const t=E.trace(x);return ['<button data-round="'+k+'">R'+(k+1)+'</button>',t.rows.length,t.conflicts.map(y=>b.describe(y.key)).join('、')||'—',t.rows.length?t.title:'未测']
    }))
 }
 function timeline(){
   const m=E.trace(active()),key=b.keys[$('focusRun').selectedIndex-1]
   const rows=m.rows.filter(x=>!key||x.key===key)
   $('logRows').innerHTML=rows.length?table(['记录','组合','本次结果','累计状态'],rows.map(x=>[alias(pos,x.row),b.describe(x.key),words[x.result],words[x.state]])):'<p>此组合未测。</p>'
 }
 function summary(r,view,n){
   const s=r.imported
   const msg=s.ramConflict?'<p class="warn">内存证据冲突 · hardware.ram_gb = '+s.ramGb+' GB，bom.ram.gb = '+active().pc.bom.ram.gb+' GB。原配置容量按未知处理。</p>':''
   return msg+'<p>内存 '+show(s.ramGb,' GB')+' · 磁盘 '+show(s.diskCount)+' 块 · 总容量 '+show(s.totalGb,' GB')+'。BOM 仅保存规格，冲突复核请使用完整兼容报告。</p><p class="note">'+(n?'方案 '+n:'原配置')+'　冲突 '+view.counts.fail+'　未知 '+view.counts.unknown+'　通过 '+view.counts.pass+'</p><p>选择节点可筛选参与的规则。连线显示共同规则中的最严重状态。</p>'
 }
 function sources(d){
   const r=d.inspections.at(-1),m=E.trace(r),lines=[]
   if(d.display)lines.push('显示 · 人工标记')
   r.pc.disks.forEach((x,i)=>{if(x.health_percent!==null&&x.health_percent<80)lines.push('磁盘 '+(i+1)+' · '+x.health_percent+'%')})
   for(const row of m.rows)if(row.result==='fail'&&row.state==='fail')lines.push('内存 '+b.describe(row.key)+' · #'+row.row)
   for(const c of PC07.analyze(r.pc).baseline.checks)if(c.parts.includes('psu')&&c.state==='fail')lines.push(c.id+' · '+c.title)
   return '<details><summary>末轮问题来源 · R'+d.inspections.length+'</summary><p>'+(lines.join('<br>')||'无自动标记')+'</p>'+conflict(m,d.inspections.length-1)+'<p>冲突仅提示复核。导入报价的勾选项需手工与本轮核对。</p></details>'
 }
 function html(pkg){
   const pages=pkg.device.inspections.map((r,j)=>{
     const {pc}=r,h=pc.hardware,t=pkg.rounds[j],m=t.matrix,d=t.comparison
     const hw=[['整机 / Model',h.model],['处理器 / CPU',h.cpu],['显卡 / GPU',h.gpu],['内存 / RAM',show(h.ram_gb,' GB')]]
     const pairs=d?table(['硬件 / Field','之前 / Before','当前 / Now','变化 / State'],d.hardware.map((x,k)=>[hw[k][0],show(x.before),show(x.after),x.state])):''
     const diskRows=(pc.disks.length?pc.disks:[{}]).map(x=>[show(x.model),show(x.capacity_gb,' GB'),show(x.health_percent,'%'),show(x.power_on_hours,' h')])
     const inventory=ds=>ds.map(z=>[show(z.capacity_gb),show(z.health_percent),show(z.power_on_hours)].join(' / ')).join('<br>')||'—'
     const disks=d?table(['型号 / Model','前 GB / % / h','后 GB / % / h','核对 / Check'],d.disks.map(x=>{
       const u=x.before[0],v=x.after[0]
       return [show(x.model),inventory(x.before),inventory(x.after),x.note||[delta(u.capacity_gb,v.capacity_gb,' GB'),delta(u.health_percent,v.health_percent,' pp'),delta(u.power_on_hours,v.power_on_hours,' h'),v.power_on_hours!=null&&v.power_on_hours<u.power_on_hours?'计时回退 / Rollback':''].join('<br>')]
     })):''
     const scores=['r23_multi','time_spy'].map((k,n)=>{
       const s=b.stats(r,k),diff=d?.scores[n]
       return [n?'Time Spy':'R23 Multi',[pc.benchmarks,...r.repeats].map(x=>show(x[k])).join(' / '),show(s.median,' pts')+' · n='+s.n,diff?.delta!=null?diff.delta+' pts · '+(100*diff.delta/diff.left.median).toFixed(2)+'%':'不可比 / N/A']
     })
     const check=PC07.analyze(pc)
     return '<article><h2>R'+(j+1)+' · 验机交接 / Inspection</h2><p>相对 UTC / Relative UTC　'+show(r.at)+'</p>'+
       (d&&!d.clock?'<p class="warn">时钟异常 / Check timestamps</p>':'')+
       (pairs||table(['项目 / Item','读数 / Reading'],hw.map(([k,v])=>[k,show(v)])))+
       '<h3>磁盘 / Disks · '+show(b.total(pc.disks),' GB')+(j?' · Δ '+delta(b.total(pkg.device.inspections[j-1].pc.disks),b.total(pc.disks),' GB'):'')+'</h3>'+table(['型号 / Model','容量 / Size','健康 / Health','通电 / Hours'],diskRows)+disks+
       '<h3>跑分 / Benchmarks</h3>'+table(['项目 / Item','样本 / pts','中位数 / Median','变化 / Delta'],scores)+
       '<h3>内存 / RAM · '+m.title+'</h3><p>'+m.why+' · 下一组 / Next '+(b.describe(m.next)||'—')+' · '+m.reason+'</p>'+
       (d?'<p>'+d.matrix.map(x=>b.describe(x.key)+' '+x.from+' → '+x.to).join(' · ')+'</p>':'')+
       table(['组合 / Run','状态 / State','通过行 / Pass','失败行 / Fail'],b.keys.map(k=>[b.describe(k),words[m.states[k]],...['pass','fail'].map(res=>list(m.rows.filter(y=>y.key===k&&y.result===res).map(x=>x.row),j)||'—')]))+
       (pc.bom?'<h3>装机 / Compatibility</h3>'+(check.imported.ramConflict?'<p class="warn">内存冲突 / RAM mismatch · '+check.imported.ramGb+' GB vs '+pc.bom.ram.gb+' GB</p>':'')+table(['规则 / Rule','状态 / State','来源 / Source'],check.baseline.checks.map(c=>[c.id+' '+c.title,c.state,c.evidence.map(e=>esc(e.path)+' = '+show(e.value)).join('<br>')])):'')+
       '<p>匿名证据 / SHA-256 · '+Object.entries(t.refs).map(([k,v])=>k+' '+v.slice(0,16)).join(' · ')+'</p></article>'
   })
   return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;"><title>匿名验机 / Inspection</title><style>body{font:14px/1.5 system-ui;max-width:900px;margin:auto;padding:16px;color:#152844;overflow-wrap:anywhere}th,td{padding:6px;text-align:left;border-bottom:1px solid #ced9e7}th{background:#eff4fc}table{width:100%;table-layout:fixed;border-collapse:collapse}.warn{color:#913d00}article+article{break-before:page}tr{break-inside:avoid}@media print{body{font-size:9pt}td,th{padding:3px}}</style><h1>Benchline · 匿名验机 / Inspection</h1><p>仅合成记录 / Synthetic only · 未测 / Not tested · •••• 已遮挡 / Redacted</p><p>复跑请导入配套证据 JSON / Reopen the evidence JSON. SHA-256 '+pkg.bundle+'</p><p>相邻两侧各至少 3 个有效分数且时间递增才比较。Requires ordered times and 3 samples per side.</p>'+pages.join('')+'</html>'
 }
 async function appendFile(event){
   const f=event.target.files[0];event.target.value=''
   if(!f)return
   const current=state,target=i,slot=pos
   try{
     const data=await readFile(f)
     b.ok(data.kind==='ram','仅追加内存 tests JSON 或 CSV。')
     const tests=b.device(data.input).inspections[0].ram.tests
     b.ok(tests.length&&active().ram.tests.length+tests.length<=100,'记录为空或累计超过 100 条。')
     const valid=()=>b.ok(current===state&&target===i&&slot===pos,'目标已变化，请重选。')
     valid()
     modal('追加到 '+id(i)+' · R'+(pos+1),'<p>将保留原 '+active().ram.tests.length+' 行并追加 '+tests.length+' 行。请确认 A/B 条号与测试条件相同。</p>',()=>{
       valid();const d=structuredClone(device());d.inspections[pos].ram.tests.push(...tests);commit(d)
     })
   }catch(e){notice('未追加。'+e.message,true)}
 }
 function attach(){
   const actions=$('actions')
   actions.replaceChildren()
   function action(key,label,fn){
     const el=document.createElement('button');el.id=key;el.textContent=label
     el.onclick=async()=>{try{await fn()}catch(e){notice(e.message,true)}}
     actions.append(el)
   }
   if(tab===3)return
   if(tab===0){
     action('snapshot','本轮 JSON',()=>save(active().pc,'pc.json'))
     if(rounds().length>1)action('legacy','多轮输入',()=>save(device(),'review.json'))
     action('review','证据 JSON',async()=>download(JSON.stringify(await E.evidence(device())),'evidence.json','application/json'))
     action('refs','来源指纹',async()=>{
       const x=await E.evidence(device())
       modal('匿名证据 · SHA-256','<p>仅对脱敏记录计算。前 16 位供核对，不能证明实物身份。</p><p>'+x.bundle+'</p>'+table(['轮次','验机','内存','重复跑分'],x.rounds.map(t=>['R'+t.round,...Object.values(t.refs).map(v=>v.slice(0,16))])))
     })
   }else if(tab===1){
     const file=document.createElement('input');file.type='file';file.hidden=true;file.accept='.json,.csv';file.id='more';file.onchange=appendFile;actions.append(file)
     action('addTests','追加 JSON / CSV',()=>file.click())
     action('runs','内存 JSON',()=>save(active().ram,'ram.json'))
     action('csv','内存 CSV',()=>download(E.toCSV(active().ram),'ram.csv','text/csv'))
     $('focusRun').onchange=timeline;timeline()
     for(const el of document.querySelectorAll('[data-round]'))el.onclick=()=>{pos=+el.dataset.round;render()}
   }else{
     action('bom','导出 BOM',()=>{
       const x=active().pc,r=PC07.analyze(x)
       save({bom:x.bom??r.bom,options:r.options},'bom.json')
     })
     action('audit','完整兼容报告 JSON',()=>save(E.compatibility(active().pc),'compatibility.json'))
   }
   action('sheetFile','全轮 HTML',async()=>download(html(await E.evidence(device())),'inspection.html','text/html'))
 }
 return {attach,readFile,changes,summary,history,sources,html}
})();
