'use strict'
;(()=>{
 const $=id=>document.getElementById(id)
 function notify(text,error=false){
   $('message').textContent=text
   $('message').className=error?'error':''
 }
 try{
   const api=RF.create(RF_ARCHIVE)
   const parts=['ci','li','lo','res'], titles=['输入 RL','输出 RL','IL50','GT']
   const special={focus:'原始设计',E1184:'低插损',E1118:'μ 筛后低插损',E1755:'最高回损'}
   const fixed=(x,d=3)=>x.toFixed(d)
   const sign=x=>(x>0?'+':'')+fixed(x)
   const impedance=([r,x])=>fixed(r,2)+(x<0?' − j':' + j')+fixed(Math.abs(x),2)+' Ω'
   const offsets=k=>k===RF.nominal?'标称  0 / 0 / 0 / 0':k.split('/').map(x=>+x>0?'+'+x:x).join(' / ')
   function btn(text,fn,active){
     const b=document.createElement('button')
     b.textContent=text;b.onclick=fn
     b.setAttribute('aria-pressed',String(active))
     return b
   }
   function shortcut(id){
     const r=api.row(id)
     return api.worst(id,r.RL_in_dB<=r.RL_out_dB?'RL_in_dB':'RL_out_dB')
   }
   let p,zoom=false
   const pinned=[...new Set([...Object.keys(special),...api.pareto.map(r=>r.id)])]
   const menu=document.createDocumentFragment()
   for(const id of [...pinned,...api.catalog.map(r=>r.id).filter(id=>!pinned.includes(id))]){
     menu.append(new Option(id+(special[id]?' · '+special[id]:api.row(id).pareto?' · 前沿':''),id))
   }
   $('design').append(menu)
   for(const key of api.corners)$('corner').add(new Option(offsets(key),key))
   $('corner').onchange=e=>show(api.point(p.id,p.MHz,e.target.value))
   $('design').onchange=e=>show(api.point(e.target.value,p.MHz,p.corner))
   function components(){
     for(const [i,key] of parts.entries()){
       const vals=[...new Set(api.catalog.map(r=>r[RF.fields[i]]))]
       if(!vals.includes(p.nominal[i]))vals.unshift(p.nominal[i])
       $(key).replaceChildren(...vals.map(x=>new Option(x.toFixed(1),x)))
       $(key).value=p.nominal[i]
       $(key).onchange=()=>{
         const values=parts.map(k=>Number($(k).value))
         const id=api.combos.get(values.join('/'))
         if(!id){components();notify('原设计含非 E24 数值。请先选择一个 E 编号，再调整单个元件。',true);return}
         show(api.point(id,p.MHz,p.corner))
       }
     }
   }
   function draw(){
     $('smith').innerHTML=Charts.smith(api,p,zoom)
     $('zoom').textContent=zoom?'完整圆图':'放大轨迹'
   }
   function compare(){
     const r=api.row(p.id)
     $('pareto').innerHTML=Charts.scatter(api,p.id)
     $('compare').replaceChildren()
     for(const id of new Set([...Object.keys(special),p.id])){
       const q=api.row(id), tr=$('compare').insertRow()
       if(p.id===id)tr.className='current'
       tr.insertCell().append(btn(id+' · '+(special[id]||'当前'),()=>show(shortcut(id)),p.id===id))
       for(const n of [q.worst_RL_dB,q.IL50_dB,q.min_mu])tr.insertCell().textContent=n==null?'—':fixed(n,n===q.min_mu?6:3)
     }
     const ref=api.row('focus')
     $('trade').textContent=(r.pareto?'位于前沿':p.id==='focus'?'原始对照':'前沿外方案')+'。相对 focus，最小 RL '+sign(r.worst_RL_dB-ref.worst_RL_dB)+' dB，最大 IL50 '+sign(r.IL50_dB-ref.IL50_dB)+' dB。'
   }
   function show(next){
     const changed=next.id!==p?.id
     p=next
     notify('')
     const r=api.row(p.id)
     $('design').value=p.id;$('corner').value=p.corner
     if(changed){components();compare()}
     draw()
     $('freq').replaceChildren(...api.band.map(f=>btn(f,()=>show(api.point(p.id,f,p.corner)),f===p.MHz)))
     $('selection').textContent=p.id+'  /  '+p.MHz+' MHz'
     const ok=Math.min(p.RL_in_dB,p.RL_out_dB)>=10
     $('ok').textContent=ok?'本点 RL ≥ 10 dB':'本点 RL < 10 dB'
     $('ok').className=ok?'':'bad'
     const [a,b,c,d]=p.actual.map(x=>fixed(x))
     $('parts').textContent='偏差后　Cin '+a+' pF　Lin '+b+' nH　Lout '+c+' nH　R '+d+' Ω'
     const sub=['Zin  '+impedance(p.Zin),'Zout  '+impedance(p.Zout),'两段无源网络 · 含失配','有源级 · 50 Ω 端接']
     $('metrics').innerHTML=RF.metrics.map((k,i)=>`<div class="metric"><p>${titles[i]}</p><div class="value"><strong>${fixed(p[k])}</strong> dB</div><p>${sub[i]}</p></div>`).join('')
     $('worst').replaceChildren(...RF.metrics.map((k,i)=>{
       const q=api.worst(p.id,k)
       const active=p.MHz===q.MHz&&p.corner===q.corner
       const el=btn('',()=>show(q),active)
       el.innerHTML=`<span class="reading">${titles[i]} ${i===2?'↑':'↓'} <span>${fixed(r[k])} dB</span></span><small>${q.MHz} MHz · ${q.corner}%</small>`
       return el
     }))
     $('risk').className=r.min_mu>1.01?'safe':''
     const mu=r.min_mu==null?'μ 未筛查':'μ min '+fixed(r.min_mu,6)+' @ '+r.min_mu_MHz+' MHz'
     const note=r.min_mu==null?'原归档无 μ 结果，不能据此判断稳定性。':r.min_mu<=1?'存在 μ ≤ 1 的采样点。带内匹配不能保证稳定性。':r.min_mu<1.01?'μ 高于 1，但余量很小。离散筛查不能替代稳定性签核。':'采样点通过 μ 筛查，未做连续频率稳定性签核。'
     $('risk').innerHTML=`<div class="riskhead"><b>${mu}</b><span>回损未达标 ${r.fail_points} / 119</span></div><p>${note}</p>`
   }
   $('nominal').onclick=()=>show(api.point(p.id,p.MHz,RF.nominal))
   $('smith').onclick=e=>{
     const hit=e.target.closest('[data-f]')
     if(hit)show(api.point(p.id,Number(hit.dataset.f),p.corner))
   }
   $('pareto').onclick=e=>{
     const hit=e.target.closest('[data-id]')
     if(hit)show(shortcut(hit.dataset.id))
   }
   $('zoom').onclick=()=>{zoom=!zoom;draw()}
   $('file').onchange=async e=>{
     const f=e.target.files[0]
     if(!f)return
     e.target.value=''
     try{
       if(f.size>1500000)throw Error('文件超过 1.5 MB')
       const result=api.receive(await f.text())
       show(result.p)
       notify('导入已核对 · '+result.source+' · '+api.archive)
     }catch(error){notify('导入失败，保留当前数据。'+(error instanceof SyntaxError?'JSON 格式无效':error.message),true)}
   }
   for(const ext of ['json','csv','svg'])$(ext).onclick=()=>{
     const text=ext==='json'?JSON.stringify(p,null,2):ext==='csv'?api.csv(p):Charts.smith(api,p,zoom)
     const type={json:'application/json',csv:'text/csv',svg:'image/svg+xml'}[ext]
     const url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}))
     const anchor=document.createElement('a')
     anchor.download=p.id+'_'+p.MHz+'MHz_C'+api.corners.indexOf(p.corner)+'.'+ext
     anchor.href=url;document.body.append(anchor);anchor.click();anchor.remove()
     setTimeout(()=>URL.revokeObjectURL(url),30000)
   }
   $('origin').textContent='matching-frontier · BFU520 · 归档 '+api.archive+'。采用既有 28 点 Pareto 前沿及筛查结论，仅复算所选组合的复数参数。'
   show(shortcut('E1118'))
   $('ui').hidden=false
 }catch(err){notify('停止回放 · '+err.message,true)}
})()
