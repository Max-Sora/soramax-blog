'use strict'
;(()=>{
 const D=DDRWork,L=DDRLab,$=id=>document.getElementById(id)
 let versions=L.example(),side='B',net='DQ3',diff,epoch=0,busy=false
 const labels={setup_ps:'Setup · ps',hold_ps:'Hold · ps',dq_offset_ps:'Data offset · ps',dqs_offset_ps:'Strobe offset · ps',pair_offset_ps:'P − N offset · ps',dq_sigma_ps:'Data σ · ps',dqs_sigma_ps:'Strobe σ · ps',rho:'Correlation ρ',k:'Guard factor k'}
 const fmt=x=>Math.abs(x)<.0005?'0.000':x.toFixed(3)
 const signed=x=>(x>=.0005?'+':'')+fmt(x)
 const tell=(s,err=false)=>{$('notice').textContent=s;$('notice').className=err?'error':''}
 function mode(edit){
   $('editor').hidden=!edit;$('verifier').hidden=edit
   $('editTab').setAttribute('aria-pressed',edit);$('verifyTab').setAttribute('aria-pressed',!edit)
 }
 $('editTab').onclick=()=>mode(true)
 $('verifyTab').onclick=()=>mode(false)
 const sides=['A','B']
 function fields(){
   const s=versions[side]
   $('rev').value=s.revision
   for(const k of sides)$('sel'+k).setAttribute('aria-pressed',k===side)
   const input=(id,label,v,extra='')=>`<input id="${id}" aria-label="${side} ${label}" type="number" required step="any" value="${v}" ${extra}>`
   $('rows').innerHTML=s.routes.map(r=>`<tr id="row-${r.net}"><td><button data-net="${r.net}">${r.net}</button></td>
    ${['front_mm','back_mm','vias'].map(k=>'<td>'+input(r.net+'-'+k,r.net+' '+k,r[k],k==='vias'?'min="0" max="100"':'min="0"')+'</td>').join('')}
    <td>${D.data.includes(r.net)?input(r.net+'-trim',r.net+' trim',s.offsets[r.net]??0):'—'}</td></tr>`).join('')
   $('params').innerHTML=Object.keys(labels).map(k=>`<label>${labels[k]}${input(k,labels[k],s.settings[k])}</label>`).join('')
   for(const b of $('rows').querySelectorAll('button'))b.onclick=()=>{net=b.dataset.net;render();if(innerWidth<=840)$('eye').scrollIntoView({block:'center'})}
 }
 function read(){
   const get=id=>{const el=$(id);if(!el.value.trim()||!el.validity.valid)throw Error('Check '+id+' in '+side+'.');return el.valueAsNumber}
   const next=structuredClone(versions[side])
   next.revision=get('rev')
   for(const r of next.routes){
     for(const k of ['front_mm','back_mm','vias'])r[k]=get(r.net+'-'+k)
     if(D.data.includes(r.net)){
       const trim=get(r.net+'-trim')
       if(trim||Object.hasOwn(next.offsets,r.net))next.offsets[r.net]=trim
     }
   }
   for(const k of Object.keys(labels))next.settings[k]=get(k)
   versions[side]=L.route(next)
 }
 function plot(res,scope){
   const compact=innerWidth<600,W=compact?390:610,x0=54,x1=W-14
   const x=t=>x0+Math.max(0,Math.min(t,1250))/1250*(x1-x0)
   let art=''
   const text=(u,v,s,anchor='start')=>`<text x="${u}" y="${v}" text-anchor="${anchor}">${s}</text>`
   const line=(t,u,v,color,weight=1)=>`<path d="M${x(t)} ${u}V${v}" stroke="${color}" stroke-width="${weight}"/>`
   for(const p of [0,312.5,625,937.5,1250]){
     art+=line(p,8,334,'#335368')+text(x(p),354,p===625?'625 ps':p,p===0?'start':p===1250?'end':'middle')
   }
   const band=(y,w,c,h)=>{
     const l=x(w.left_ps),r=x(w.right_ps)
     return r>l?`<rect x="${l}" y="${y-h/2}" width="${r-l}" height="${h}" rx="2" fill="${c}"/>`:
      text((x0+x1)/2,y+5,w.status==='CLOSED'?'CLOSED':'OFF SCALE','middle')
   }
   for(const [i,k] of sides.entries()){
     const w=res[k][scope],color=i?'#63dfc4':'#93bfff',y=i?66:21
     art+=text(2,y+4,k)+band(y,w,color,11)+text((x0+x1)/2,y+23,fmt(w.left_ps)+'  →  '+fmt(w.right_ps)+' ps','middle')
   }
   art+=text(2,121,'Version '+side+'   /   valid sampling intervals')
   D.data.forEach((n,i)=>{
     const u=res[side].bits.find(b=>b.net===n),y=144+22*i
     const selected=n===net
     art+=text(2,y+4,n)
     if(n==='DM'&&scope==='dq_only'){art+=text(x0,y+4,'excluded');return}
     art+=band(y,u,selected?'#ffbf70':side==='A'?'#80a6d6':'#4cb5a8',selected?12:6)
   })
   art+=line(625,6,75,'#fff',2)+line(625,130,334,'#fff',2)
   const w=res[side][scope]
   if(w.width_ps>0)art+=line(w.left_ps,130,334,'#f7c27e')+line(w.right_ps,130,334,'#f7c27e')
   $('eye').innerHTML=`<svg role="img" aria-label="Timing intervals for A and B and individual bits of ${side}. White line at 625 ps." viewBox="0 0 ${W} 364">${art}</svg><div class="caption"><span>A · r${versions.A.revision} · ${res.A[scope].status}</span><b>B · r${versions.B.revision} · ${res.B[scope].status}</b></div><p>White · sample at 625 ps. Amber · shared edges. Plot clipped to one UI.</p>`
 }
 function table(res,scope){
   const rule=$('rule').value,unit=rule==='proxy'?'ps':'mm'
   const row=(title,get,alarm=false)=>{
     const a=get(res.A),b=get(res.B)
     return `<tr><td>${title}</td><td>${fmt(a)}</td><td class="${alarm&&b<0?'badnum':''}">${fmt(b)}</td><td>${signed(b-a)}</td></tr>`
   }
   const rr=res[side],w=rr[scope],p=rr.routes[net],off=diff.offsetsDelta[net]
   const drivers=D.drivers(rr,scope)
   const edits=Object.keys(labels).filter(k=>diff.settingsDelta[k]).map(k=>labels[k]+' '+signed(diff.settingsDelta[k]))
   const trims=D.data.filter(k=>diff.offsetsDelta[k]).map(k=>k+' '+signed(diff.offsetsDelta[k])+' ps')
   const t=rr.bits.find(u=>u.net===net)
   $('delta').innerHTML=`<table><thead><tr><th>Metric</th><th>A</th><th>B</th><th>Δ</th></tr></thead><tbody>${
     row('Width · ps',r=>r[scope].width_ps)+row('At 625 · ps',r=>r[scope].fixed_margin_ps,true)+row('DQS skew · ps',r=>r.pair_skew_ps)+
     row('Guard · ps',r=>r.guard_ps)+row('Worst · '+unit,r=>r.worst[rule].margin,true)+row(net+' · ps',r=>r.routes[net].flight_ps)
   }</tbody></table><p class="trace">${side} · ${w.status} · ${w.fixed_margin_ps<0||!w.width_ps?'Sample misses':'Sample inside'} · Signed width ${fmt(w.signed_ps)} ps<br>
   Setup ${drivers.setup.bits.join(', ')} vs ${drivers.setup.strobe.join('/')} · Hold ${drivers.hold.bits.join(', ')} vs ${drivers.hold.strobe.join('/')}</p>
   <p>${net} · ${fmt(p.total_mm)} mm with vias · ${p[rule].status} vs ${p[rule].peer} (${signed(p[rule].margin)} ${unit})<br>
   ${t?'Setup '+fmt(t.setup_margin_ps)+' ps · Hold '+fmt(t.hold_margin_ps)+' ps':'Adjusted arrival '+fmt(net==='DQS_P'?rr.P:rr.N)+' ps'}</p>
   <p>Geometry changes · ${diff.changed.join(', ')||'None'}<br>Trim changes · ${trims.join(', ')||'None'}<br>Settings · ${edits.join(', ')||'Unchanged'}</p>`
 }
 function controls(){
   for(const id of ['save','route','csv','outBudget','outWindow','clone','swap','selA','selB'])$(id).disabled=!diff||busy
 }
 function render(msg){
   ++epoch;busy=false;diff=null
   try{
     read();diff=L.compare(versions)
     const res={A:D.analyze(versions.A),B:D.analyze(versions.B)}
     for(const n of D.nets)$('row-'+n).classList.toggle('active',net===n)
     const scope=$('group').value
     plot(res,scope);table(res,scope)
     tell(msg||'Editing '+side+' · Synthetic estimate · Width change '+signed(diff.windows[scope].delta.width_ps)+' ps · B margin '+fmt(res.B[scope].fixed_margin_ps)+' ps')
   }catch(e){
     diff=null;$('eye').replaceChildren();$('delta').replaceChildren();tell(e.message+' Correct the input or reload the example.',true)
   }
   controls()
 }
 function reset(msg){fields();render(msg)}
 for(const k of sides)$('sel'+k).onclick=()=>{side=k;reset()}
 $('clone').onclick=()=>{if(!confirm('Replace B with a copy of A?'))return;versions.B=structuredClone(versions.A);side='B';reset()}
 $('swap').onclick=()=>{versions={A:versions.B,B:versions.A};reset()}
 $('sample').onclick=()=>{versions=L.example();side='B';net='DQ3';reset('Example loaded · A and B are synthetic.')}
 $('editor').oninput=e=>{if(e.target.type==='number'){const n=e.target.id.split('-')[0];if(D.nets.includes(n))net=n;render()}}
 $('rule').onchange=$('group').onchange=()=>render()
 globalThis.DDRLoadSide=(k,route)=>{
   if(!confirm('Replace '+k+' with this checked route as an editable synthetic copy?'))return
   versions[k]=L.route(route);side=k;mode(true);reset('Checked route copied into synthetic '+side+'.');$('editTab').focus()
 }
 function bind(button,file,whole){
   $(button).onclick=()=>$(file).click()
   $(file).onchange=async e=>{
     const f=e.target.files[0];e.target.value='';if(!f)return
     const token=++epoch;busy=true;controls()
     try{
       if(f.size>L.limit)throw Error('Use JSON up to 128 KiB.')
       const v=L.parse(await f.text())
       const valid=whole?await L.reopen(v):v.schema===D.schema?L.route(v):await L.review(v)
       if(token!==epoch)return
       if(whole)versions=valid;else versions[side]=valid
       reset(whole?'Reopened · both versions recalculated.':'Imported '+side+' · all 11 paths recalculated.')
     }catch(e){if(token===epoch){busy=false;controls();tell('Rejected · '+e.message+' Previous inputs retained.',true)}}
   }
 }
 bind('open','read',true);bind('loadSide','sideFile',false)
 for(const id of ['save','csv','route','outBudget','outWindow'])$(id).onclick=async()=>{
   if(!diff||busy)return
   const token=++epoch;busy=true;controls()
   try{
     const payload=id==='save'?await L.project(versions):id==='csv'?D.csv(diff):id==='route'?versions[side]:(await L.pair(versions[side]))[id==='outBudget'?'budget':'window']
     if(token!==epoch)return
     const csv=id==='csv',data=csv?payload:JSON.stringify(payload,null,2)+'\n'
     const a=document.createElement('a')
     a.download=({save:'comparison',csv:'paths',route:'route-'+side,outBudget:'budget-'+side,outWindow:'window-'+side})[id]+(csv?'.csv':'.json')
     a.href=URL.createObjectURL(new Blob([data],{type:csv?'text/csv':'application/json'}));a.click()
     setTimeout(()=>URL.revokeObjectURL(a.href),1000)
   }catch(e){if(token===epoch)tell(e.message,true)}
   finally{if(token===epoch){busy=false;controls()}}
 }
 reset()
})()
