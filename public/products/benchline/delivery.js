'use strict';
globalThis.Delivery=(()=>{
 const T=Transfer,b=Bench
 let locked=false,files=[],base=''
 const clear=()=>{locked=false;files=[];base=''}
 const install=staged=>{locked=!!staged.localWorking;files=staged.sources;base=staged.baseline||''}
 const message=()=>locked?Precision.localOnly:files.length?'已保留本机材料。公开交接只含脱敏观测，原始材料请另存本机档案。':'只保留白名单字段，未附带本机材料。'
 function download(x,name){
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob([JSON.stringify(x)],{type:'application/json'}))
   link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 }
 function summary(item){
   const x=item.source
   if(item.type==='asset'){
     const unknown=x.devices.filter(d=>d.price==null).length
     return '模拟筛选 · '+x.devices.length+' 台 · '+unknown+' 台价格未知 · 含 SIM 门槛与权重'
   }
   const ev=item.type==='owner'?x.events:[x]
   let points=0,missing=0,untested=0
   for(const e of ev){
     if(e.target_w==null)missing++
     for(const r of e.inspections){
       if(!r.thermal.length)missing++
       for(const t of r.thermal){
         if(!t.runs.length)missing++
         for(const series of t.runs){
           if(!series.length)missing++
           for(const p of series){
             points++
             if(['s','ambient_c','cpu_c','rpm','power_w'].some(k=>p[k]==null))missing++
           }
         }
       }
       if(r.checks)for(const k of ['cpu','gpu','board','drive','chassis','psu'])
         if(!['pass','fail'].includes(r.checks.results?.[k]))untested++
     }
   }
   return ({owner:'换件 · '+ev.length+' 段事件',thermal:'热测',service:'售后'})[item.type]+' · '+points+' 个采样点 · '+missing+' 处热测缺项 · '+untested+' 项部件未测'
 }
 async function localSave(index){
   const selected=files,working=state
   try{
     const x=index===null?await T.archive(selected,state):selected[index].source
     b.ok(files===selected&&state===working,'材料已切换，请重选。')
     modal('另存本机专用文件','<p class="warn">此文件含模拟内部证据和引用，明文保存。仅用于离线复核，不可作为公开交接。</p><p>'+
       (index===null?'包含导入时的本机材料和当前匿名工作副本。不含报价。':'仅导出原始结构的白名单字段，不会把页面编辑写回原证据。')+'</p><label><input type="checkbox" id="confirmPrivate">仅在本机保留此合成材料</label>',()=>{
         b.ok($('confirmPrivate').checked,'请确认本机保存范围。')
         b.ok(files===selected&&state===working,'材料已切换，请重选。')
         download(x,index===null?'LOCAL-private.json':'LOCAL-'+selected[index].type+'.json')
         notice('已另存本机专用文件，请勿外传。')
       })
     $('apply').textContent='确认本机另存'
   }catch(e){notice(e.message,true)}
 }
 function attach(){
   const box=$('transferBar')
   box.innerHTML='<div class="row"><div><b>匿名交接</b><p>供 08 回读，不含本机材料。发给 10 组请用页首「磁盘批次」，仅传读数和轮次顺序。</p></div><button id="publicOut">导出公开交接</button></div>'+
     (files.length?'<details id="localBox"><summary>本机材料 · '+files.length+' 份　仅本机另存</summary><p>材料按输入文件独立保存，不用设备序号合并。正式判定须回到原工具复算。'+
      (Evidence.canonical(state)!==base?'页面已更改，工作副本与导入时的原证据分开保存。':'本机材料不随公开文件导出。')+'</p>'+
      files.map((x,k)=>'<div class="row"><span>'+summary(x)+'</span><button data-private="'+k+'">原工具输入 '+(k+1)+'</button></div>').join('')+
      '<button id="privateOut">另存本机档案</button></details>':'')
   $('privateLock').hidden=!locked
   $('privateLock').textContent=locked?Precision.localOnly:''
   for(const id of ['save','to10','publicOut']) $(id).disabled=locked
   $('publicOut').onclick=async()=>{
     if(locked)return notice(Precision.localOnly,true)
     try{const selected=state,x=await T.publish(state);b.ok(selected===state,'数据已变更，请重试。');download(x,'inspection-transfer.json');notice('已导出匿名交接，可独立回读。')}
     catch(e){notice(e.message,true)}
   }
   if(files.length){
     $('privateOut').onclick=()=>localSave(null)
     for(const el of box.querySelectorAll('[data-private]'))el.onclick=()=>localSave(+el.dataset.private)
   }
   if(tab===3)stockPanel()
 }
 function invalidate(){
   if(!$('stockBox'))return
   $('stockBox').remove();stockPanel()
 }
 function stockPanel(){
   const box=document.createElement('details');box.id='stockBox'
   $('panel').append(box)
   const title=document.createElement('summary')
   box.append(title)
   let q
   try{q=T.stock(draft())}catch(e){
     title.textContent='库存预览不可用'
     const problem=document.createElement('p');problem.className='warn';problem.textContent=e.message;box.append(problem)
     box.open=true;return
   }
   title.textContent='库存交接 · '+q.parts.length+' 行 · '+b.dollars(b.partsCents(q.parts))
   box.insertAdjacentHTML('beforeend','<p>只支持显示与内存。组合单须使用支持双项的库存预览版本，旧版仅接收显示单。保留全部发现项、数量和美分单价，不会领料或建单。</p>'+
     table(['原代码','目标品类','数量','美分 / 件'],q.parts.map(p=>[p.sku,p.sku==='p1'?'LCD · 显示':'RAM · 内存',p.quantity,p.unitCents]))+
     '<button id="stockOut">导出库存预览 JSON</button><p id="stockError" role="alert"></p>')
   $('stockOut').onclick=()=>{
    try{
     download(T.stock(draft()),'stock-preview.json');$('stockError').textContent='已导出完整交接，库存端只读预览。维修工时仍需人工选择症状。'
    }catch(e){$('stockError').textContent=e.message}
   }
 }
 return {attach,invalidate,install,message,clear,locked:()=>locked}
})();
