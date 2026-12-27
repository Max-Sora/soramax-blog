'use strict'
;(()=>{
 const $=id=>document.getElementById(id)
 function note(s,bad=false){$('message').textContent=s;$('message').className=bad?'bad':''}
 try{
   const api=Bench.create(BENCH_DATA), defaults=api.defaults
   const presets=[['无故障',{burst:0}],['掉线不重试',{retries:0}],['重试与 12 mV',{}],
     ['漏掉异常点',{start:28,retries:0}],['连续超时',{burst:5,retries:2}]]
   const label={CLEAR:'未超线',MISSING:'缺测阻断',BLOCKED:'整批缺测阻断',REVIEW:'偏移复核'}
   const groups=['A 初测','B 初测','B 复测','C 初测']
   const volt=n=>n===null?'缺测':n.toFixed(4)
   const signed=(n,d=2)=>n===null?'—':(n>0?'+':'')+n.toFixed(d)
   const corr=r=>r===null?'—':r.toFixed(5)
   const kpi=(a,b)=>'<div><span>'+a+'</span><strong>'+b+'</strong></div>'
   function button(title,fn,active){
     const el=document.createElement('button')
     el.textContent=title;el.onclick=fn
     if(active!==undefined)el.setAttribute('aria-pressed',String(active))
     return el
   }
   let cfg={...defaults},slot=3,run
   function select(n){
     slot=n
     draw()
   }
   function apply(settings,n){
     cfg={...settings}
     for(const key of Object.keys(cfg))$(key).value=cfg[key]
     select(n)
   }
   function scroll(id){$(id).scrollIntoView({block:'start'})}
   function jump(filter='sample'){
     $('logsource').value='live';$('filter').value=filter;ledger()
     scroll('ledger');$('logtitle').focus({preventScroll:true})
   }
   function ledger(){
     const source=$('logsource').value
     const rec=source==='live'?run:api.original[Number(source)]
     const p=rec.pairs[slot-1], filter=$('filter').value
     const list=filter==='sample'?api.locate(rec,slot):rec.events.filter(e=>filter==='all'||e.status==='TIMEOUT')
     $('loghint').textContent=(source==='live'?'当前参数':'原始归档 · 150 ms 时限')+'　/　'+p.run_id+' 样本 '+p.sample_id+'　/　共 '+list.length+' 条事件。点击请求号回到对应样本。'
     const table=$('log')
     table.replaceChildren()
     for(const e of list){
       const target=rec.pairs.find(x=>x.reads.includes(e.read_no))
       const tr=table.insertRow()
       if(target.slot===slot)tr.className='active'
       tr.insertCell().append(button('#'+e.read_no,()=>{select(target.slot);scroll('timing')}))
       for(const v of [e.run_id,e.sample_id,e.attempt,e.try_no,e.command,e.delay_ms,e.timeout_ms,e.status,volt(e.vout_V)]){
         const td=tr.insertCell()
         td.textContent=v
         if(v==='TIMEOUT')td.className='MISSING'
       }
     }
     table.closest('.scroll').scrollTop=0
   }
   function plan(){
     $('plan').replaceChildren()
     api.groups.forEach(g=>{
       const row=document.createElement('div')
       row.className='row';row.innerHTML='<b>'+g+'</b><div class="slots"></div>'
       for(const p of run.pairs.filter(x=>x.group===g)){
         const gap=p.dmm_V===null
         const el=button(gap?'×':p.slot,()=>select(p.slot),slot===p.slot)
         el.className=gap?'gap':p.reads.length>1?'recovered':''
         el.title=p.run_id+' / '+p.sample_id+' · DMM '+volt(p.dmm_V)
         el.setAttribute('aria-label',el.title)
         row.lastChild.append(el)
       }
       $('plan').append(row)
     })
     $('plan').insertAdjacentHTML('beforeend','<p>数字为计划序号。绿色为首次成功，橙色为重试恢复，× 为缺测，紫色为当前样本。每行依次为 0.1、0.5、1.0 A 三档。</p>')
   }
   function comparison(p){
     const records=[['无故障',api.run({...cfg,burst:0},slot)],['不重试',api.run({...cfg,retries:0},slot)],['当前设置',run]]
     $('focus').textContent=p.run_id+' · 样本 '+p.sample_id+'　/　'+p.load_A.toFixed(1)+' A　/　原始采样时标 '+p.time_s+' s　/　偏移阈值 ±'+cfg.limit+' mV'
     $('compare').replaceChildren()
     for(const [title,r] of records){
       const q=r.pairs[slot-1],stat=r.loads[p.run_id],tr=$('compare').insertRow()
       if(r===run)tr.className='active'
       for(const val of [title,r.totals.elapsed_ms,r.totals.complete+'/60',volt(q.dmm_V),volt(q.adc_V),
         signed(q.delta_mV),signed(stat.bias_mV)+' ('+stat.n+'/5)',label[stat.state]]){
         tr.insertCell().textContent=val
       }
       tr.lastChild.className=stat.state
     }
     const base=records[0][1].loads[p.run_id], stat=run.loads[p.run_id]
     const t=run.totals
     $('decision').textContent=t.state==='CLEAR'?'整批偏移未超线':label[t.state]
     $('decision').className='state '+t.state
     let s=stat.n<5?'本档只剩 '+stat.n+' 对。'+(stat.n&&base.state==='REVIEW'&&Math.abs(stat.bias_mV)<=cfg.limit?'删除缺测会掩盖原有超限。':'')+'不能用剩余均差放行。':
       '本档已收齐，'+(stat.state==='REVIEW'?'绝对均差超过阈值，需要复核。':'绝对均差未超过阈值。')
     $('conclusion').textContent=s+' 全批共 '+t.rows+' 条读数，'+t.missing+' 个缺口，完整负载档中 '+t.reviews+' 档超过偏移阈值。'
   }
   function draw(){
     note('')
     run=api.run(cfg,slot)
     const p=run.pairs[slot-1], t=run.totals, g=run.groups[p.group]
     for(const [i,[,patch]] of presets.entries())$('presets').children[i].setAttribute('aria-pressed',String(Bench.same(cfg,{...defaults,...patch})))
     for(const k of ['delay','timeout','limit'])$(k+'V').textContent=cfg[k]+(k==='limit'?' mV':' ms')
     $('minus').disabled=cfg.retries===0;$('plus').disabled=cfg.retries===10
     const original=api.original.findIndex(d=>['retries','start','burst','delay','timeout'].every(k=>d.settings[k]===cfg[k]))
     $('source').textContent=original<0?'参数回放':'原始 retry'+original+' 事件'
     $('timing').innerHTML=kpi('模拟耗时 / ms',t.elapsed_ms)+kpi('超时 / 请求',t.timeouts+' / '+t.attempts)+kpi('缺测 / 计划',t.missing+' / 60')
     $('latency').innerHTML=Plots.latency(run)
     $('sample').textContent=p.run_id+'　/　样本 '+p.sample_id+'　·　'+p.load_A.toFixed(1)+' A'
     $('trace').replaceChildren()
     for(const e of api.locate(run,slot)){
       const row=document.createElement('div')
       row.className='event'
       row.append(button('#'+e.read_no,()=>jump()))
       row.insertAdjacentHTML('beforeend','<span>第 '+e.try_no+' 次</span><span>'+e.delay_ms+' ms</span><b class="'+(e.status==='TIMEOUT'?'timeout':'')+'">'+e.status+'</b><span>'+ (e.vout_V===null?'缺测':volt(e.vout_V)+' V')+'</span>')
       $('trace').append(row)
     }
     $('clock').textContent='该样本累计等待 '+api.locate(run,slot).reduce((n,e)=>n+e.cost_ms,0)+' ms。超时按时限计时，图中显示模拟响应延迟。'
     $('group').value=p.group
     $('agreement').innerHTML=kpi('有效配对',g.n+' / 15')+kpi('相关系数 r',corr(g.r))+kpi('均差 / mV',signed(g.bias_mV))
     $('diff').innerHTML=Plots.diff(run)
     $('explain').textContent=(g.n<15?'× 为缺测符号，无数值。现有统计只供观察，缺测不能放行。':
       p.group==='A-1'?'相关系数为 1，仍有固定 +12 mV 偏移。去均值会消掉常量，配对相减会保留它。':
       '点为 ADC − DMM，紫线为各档均差。初测与复测分开，整组相关性不作判据。')+
       (g.low_mV===null?'':' 一致性界限 ['+signed(g.low_mV)+', '+signed(g.high_mV)+'] mV。')
     $('offsets').replaceChildren()
     for(const key of api.loads.filter(k=>k.startsWith(p.group+'-'))){
       const a=run.loads[key], q=run.pairs.find(x=>x.run_id===key)
       const b=button('',()=>select(q.slot),key===p.run_id)
       b.innerHTML=q.load_A.toFixed(1)+' A　'+a.n+'/5<strong>'+signed(a.bias_mV)+' mV</strong><span class="'+a.state+'">'+label[a.state]+'</span>'
       $('offsets').append(b)
     }
     comparison(p);plan();ledger()
   }
   for(const [name,patch] of presets)$('presets').append(button(name,()=>apply({...defaults,...patch},patch.start||3)))
   for(const k of Object.keys(cfg)){
     const el=$(k)
     el.addEventListener(el.type==='range'?'input':'change',()=>{
       const next={...cfg,[k]:el.valueAsNumber}
       try{Bench.settings(next)}catch(e){el.value=cfg[k];note(e.message+'，已保留原值。',true);return}
       apply(next,k==='start'?next.start:slot)
     })
   }
   $('minus').onclick=()=>apply({...cfg,retries:cfg.retries-1},slot)
   $('plus').onclick=()=>apply({...cfg,retries:cfg.retries+1},slot)
   api.groups.forEach((k,i)=>$('group').add(new Option(groups[i]+' · '+k,k)))
   $('group').onchange=e=>select(api.groups.indexOf(e.target.value)*15+(slot-1)%15+1)
   for(const k of ['diff','latency'])$(k).onclick=e=>{
     const hit=e.target.closest('[data-slot]')
     if(hit)select(+hit.dataset.slot)
   }
   $('filter').onchange=$('logsource').onchange=ledger
   $('jump').onclick=()=>jump()
   $('back').onclick=()=>scroll('presets')
   $('file').onchange=async e=>{
     const f=e.target.files[0]
     if(!f)return
     e.target.value=''
     try{
       if(f.size>250000)throw Error('文件过大')
       const doc=api.verify(await f.text())
       apply(doc.settings,doc.selected)
       note('复算一致 · '+doc.events.length+' 条事件 · '+api.archive)
     }catch(err){note('无法复算，保留原设置。'+(err instanceof SyntaxError?'JSON 格式无效':err.message),true)}
   }
   for(const key of ['json','pairs','events'])$(key).onclick=()=>{
     const json=key==='json'
     const data=json?JSON.stringify(run,null,2):api.csv(run,key)
     const url=URL.createObjectURL(new Blob([data],{type:json?'application/json':'text/csv;charset=utf-8'}))
     const a=document.createElement('a')
     a.href=url;a.download='bench_s'+slot+'_r'+cfg.retries+(json?'.json':'_'+key+'.csv')
     document.body.append(a);a.click();a.remove()
     setTimeout(()=>URL.revokeObjectURL(url),30000)
   }
   $('id').textContent='scpi_replay × bias12　·　归档 '+api.archive+'　·　模拟时序，不含仪器实测。'
   apply(defaults,3)
   $('ui').hidden=false
 }catch(err){note('停止回放 · '+err.message,true)}
})()
