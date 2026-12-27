'use strict'
;(()=>{
 const $=id=>document.getElementById(id)
 const text=(id,v)=>$(id).textContent=v
 const F=Fans, labels={normal:'正常',stall:'堵转',loss:'丢脉冲',reject:'拒判',unknown:'未知'}
 const reasons={sensor:'振动采集不可靠',drive:'驱动未确认',isolated:'邻机串扰',single:'未排除复合故障',unsupported_sampling:'超出 2 脉冲/转的模型条件',flat_sensor:'振动为平直信号',invalid_vibration:'振动缺样或越界',invalid_tach:'脉冲无效',weak_tone:'弱周期信号',impulsive_noise:'冲击噪声',unclear_spectrum:'频谱不清晰',unsupported_tone:'缺乏五阶佐证',quiet_with_pulses:'低振动与脉冲矛盾',ambiguous_ratio:'频率比落入拒判区',inconsistent_rate:'脉冲频率矛盾',outside_support:'超出训练支持范围',split_vote:'邻居票数不足',sensor_vote_conflict:'信号与投票冲突',ambiguous_silence:'脉冲不足'}
 const explain=r=>reasons[r]||r
 let r,dirty=false
 function notice(s,err=false){for(const id of ['notice','outNotice']){text(id,s);$(id).classList.toggle('error',err)}}
 function guard(fn){return async()=>{try{await fn()}catch(e){notice((e instanceof SyntaxError?'JSON 语法错误':e.message)+'，保留当前结果。',true)}}}
 const cfgKeys=Object.keys(F.defaults).filter(k=>k!=='slot')
 function set(c){
   for(const k of cfgKeys){
     const el=$(k)
     if(el.type==='checkbox')el.checked=c[k];else el.value=c[k]
   }
 }
 function read(){
   const c={slot:r.config.slot}
   for(const k of cfgKeys){
     const el=$(k)
     c[k]=el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:el.value
   }
   return c
 }
 function plot(control){
   const small=innerWidth<690,w=small?350:720,h=control?173:138,x0=43,dx=w-x0-15
   const x=i=>x0+dx*i/(control?100:500)
   const y=t=>h-25-(h-43)*t
   const svg=['<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+(control?'十秒模拟转速、测速和驱动':'半秒振动与收到的脉冲，缺测断开')+'" font-size="11" fill="#cedee3">']
   function path(d,color,attr=''){svg.push('<path d="'+d+'" stroke="'+color+'" fill="none" '+attr+'/>')}
   function label(cx,cy,value){svg.push('<text x="'+cx+'" y="'+cy+'" text-anchor="middle">'+value+'</text>')}
   function trace(arr,color,attr='stroke-width="1.6"'){
     let d='',gap=true
     arr.forEach((v,i)=>{if(v===null){gap=true;return}d+=(gap?'M':'L')+x(i+1).toFixed(2)+' '+y(v).toFixed(2);gap=false})
     path(d,color,attr)
   }
   const m=r.selected.ms
   if(control){
     svg.push('<rect x="'+x(30)+'" y="10" width="'+dx*.2+'" height="'+(h-35)+'" fill="#21495a"/><rect x="'+x(m/100)+'" y="10" width="'+dx*.05+'" height="'+(h-35)+'" fill="#36677b"/>')
     const gates=r.channel.gates
     for(let i=0;i<=4;i++){path('M'+x0+' '+y(i/4)+'H'+(w-15),'#436070');label(20,y(i/4)+3,i*1250)}
     for(let i=0;i<=10;i+=2)label(x(i*10),h-7,i+'s')
     trace(gates.map(g=>g.pwm/255),'#ffb775')
     trace(gates.map(g=>g.tach/5000),'#78ebcd')
     trace(gates.map(g=>g.rpm/5000),'#ffffff','stroke-width="1.5" stroke-dasharray="4 3"')
     label(19,11,'rpm')
   }else{
     const {vibration:v,observed:o}=r.selected.input
     const max=Math.max(.02,...v.map(n=>Math.abs(n)))*1.05
     ;[-1,0,1].forEach(i=>{path('M'+x0+' '+y(.5+i*.47)+'H'+(w-15),'#436070');label(20,y(.5+i*.47)+4,(i*max).toFixed(2))})
     trace(v.map(n=>n===null?null:.5+n/max*.47),'#78ebcd','stroke-width="1.1"')
     o.forEach((n,i)=>{if(n)path('M'+x(i+1)+' 4v9','#ffb775','stroke-width="1.6"')})
     v.forEach((n,i)=>{if(n===null)path('M'+x(i+1)+' 14V'+(h-22),'#ff7259','stroke-width="2"')})
     for(let i=0;i<=500;i+=100)label(x(i),h-7,(m+i)/1000+'s')
   }
   return svg.join('')+'</svg>'
 }
 function render(next){
   r=next;dirty=false;set(r.config)
   const {channel:g,selected:w,config:c}=r
   const d=w.result
   text('channel',c.view+' 通道 · 目标 '+g.target+' rpm')
   text('verdict',d.decision==='unknown'?'未知 · 拒判':'有条件判为'+labels[d.decision])
   $('verdict').parentElement.parentElement.classList.toggle('unknown',d.decision==='unknown')
   text('episode','整段 · '+labels[r.episode])
   text('explain','原融合 '+labels[d.raw.label]+'（'+explain(d.raw.reason)+'） · '+(d.reasons.length?d.reasons.map(explain).join('，'):'驱动有效、传感可用、无串扰且单一工况'))
   text('alarm',g.alarm===null?'未告警':g.alarm/1000+' s 告警 · '+(g.clear===null?'未解除':g.clear/1000+' s 解除'))
   text('interval',w.ms/1000+'–'+(w.ms+500)/1000+' s · 500 点')
   text('count','青色为振动（au），橙线为脉冲。收到 '+w.pulses+' 个脉冲，等于 5 个控制窗之和。缺样 '+w.input.vibration.filter(x=>x===null).length+' 点。')
   text('metrics','PWM 按 0–255 归一化。模拟转速释放后超调 '+g.peak+'%，恢复 '+(g.recovery===null?'未达到':g.recovery/1000+' s')+'。')
   $('controlPlot').innerHTML=plot(true);$('signalPlot').innerHTML=plot(false)
   $('tabs').replaceChildren();$('rows').replaceChildren()
   r.windows.forEach(({ms,pulses,result:v},i)=>{
     const span=(ms/1000).toFixed(1)+'–'+((ms+500)/1000).toFixed(1)
     const btn=document.createElement('button')
     btn.textContent=span+' s';btn.id='w'+i;btn.setAttribute('aria-pressed',String(c.slot===i))
     btn.onclick=guard(()=>{if(dirty)throw Error('请先运行已编辑参数');render(F.run({...c,slot:i}));$('w'+i).focus({preventScroll:true})})
     $('tabs').append(btn)
     const tr=$('rows').insertRow();tr.classList.toggle('active',i===c.slot)
     for(const val of [span,pulses,v.raw.features?.[1]||'—',v.raw.features?.[0]??'—',labels[v.onlyT.label],labels[v.onlyV.label],labels[v.raw.label],explain(v.raw.reason),labels[v.decision]]){
       const cell=tr.insertCell();cell.textContent=val;if(['未知','拒判'].includes(val))cell.className='reject'
     }
   })
   const a=F.acoustics(r)
   text('why',a.why||'可生成 '+a.config.target_hz+' Hz · '+a.config.truth+' · 连续 3 个种子的 synthetic-acoustics/1 场景。')
   $('acoustic').disabled=$('solo').disabled=!a.config
   $('sensor').disabled=c.ppr!==2||w.input.vibration.includes(null)
   notice('仅合成数据 · 使用当前已计算结果。')
 }
 const presets={normal:{event:'baseline'},loss:{},stall:{event:'stall'},mixed:{environment:'noiseOnly',single:false}}
 for(const [id,patch] of Object.entries(presets))$(id).onclick=()=>render(F.run({...F.defaults,...patch}))
 $('controls').oninput=()=>{dirty=true;notice('设置待应用，图表仍为上次结果。')}
 $('controls').onsubmit=e=>{e.preventDefault();guard(()=>render(F.run(read())))()}
 function save(id,file,make){
   $(id).onclick=guard(()=>{
     if(dirty)throw Error('请先运行已编辑参数')
     const data=make(),csv=file.endsWith('.csv')
     const blob=new Blob([csv?data:JSON.stringify(data)],{type:csv?'text/csv;charset=utf-8':'application/json'})
     const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file;a.click()
     setTimeout(()=>URL.revokeObjectURL(a.href),30000);notice('已导出 '+file)
   })
 }
 save('save','fan-replay.json',()=>F.snapshot(r))
 save('sensor','sensor-window.json',()=>r.selected.input)
 save('control','control.csv',()=>F.csv(r,'control'))
 save('samples','samples.csv',()=>F.csv(r,'samples'))
 save('acoustic','acoustic-neighbor.json',()=>F.acoustics(r).config)
 save('solo','acoustic-alone.json',()=>F.acoustics(r,0).config)
 $('open').onclick=()=>$('file').click()
 $('file').onchange=guard(async()=>{
   const f=$('file').files[0];$('file').value=''
   if(!f)return
   if(f.size>65536)throw Error('文件超过 64 KiB')
   const next=F.restore(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()))
   render(next);notice('已回读并复算，完整信号与判决一致。')
 })
 const check=(v,msg)=>{if(!v)throw Error(msg)}
 function parseEvidence(text){
   const scopes=[]
   for(let i=0;i<text.length;i++){
     const ch=text[i]
     if(ch==='{')scopes.push(new Set())
     else if(ch==='}')scopes.pop()
     else if(ch==='"'){
       const start=i
       while(++i<text.length&&text[i]!=='"'){
         if(text[i]==='\\')i++
       }
       let j=i+1
       while(j<text.length&&' \t\r\n'.includes(text[j]))j++
       if(text[j]!==':'||!scopes.length)continue
       const key=JSON.parse(text.slice(start,i+1))
       const scope=scopes.at(-1)
       check(!scope.has(key),'JSON 对象含重复字段，请删除重复项后重试。')
       scope.add(key)
     }
   }
   // Native parsing remains the authority for the complete JSON grammar.
   return JSON.parse(text)
 }
  let sensorInput=null
  const gates={drive:'validDrive',sensor:'validSensor',isolated:'validIsolated',single:'validSingle'}
  const confirmed=()=>Object.fromEntries(Object.entries(gates).map(([k,id])=>[k,$(id).checked]))
  function classify(){
    if(!sensorInput)return
    const d=Classify.diagnose(sensorInput,{fs:1000,ppr:2,...confirmed()})
    const el=$('winResult')
    el.hidden=false;el.classList.toggle('unknown',d.decision==='unknown')
    el.textContent='条件判决 '+labels[d.decision]+' · 原融合 '+labels[d.raw.label]+' ('+explain(d.raw.reason)+') · 仅振动 '+labels[d.onlyV.label]+' · 仅测速 '+labels[d.onlyT.label]+(d.reasons.length?' · '+d.reasons.map(explain).join('，'):'')
  }
  for(const id of Object.values(gates))$(id).oninput=classify
  $('winOpen').onclick=()=>$('winFile').click()
  $('winFile').onchange=async()=>{
    const f=$('winFile').files[0];$('winFile').value=''
    if(!f)return
    try{
      if(f.size>65536)throw Error()
      const doc=parseEvidence(new TextDecoder('utf8',{fatal:true}).decode(await f.arrayBuffer()))
      const packet=doc.kind==='classify'
      if(packet&&(Object.keys(doc).length!==6||Object.keys(gates).some(k=>typeof doc[k]!=='boolean')))throw Error()
      const win=packet?doc.window:doc
      if(Object.keys(win).length!==2||![win.observed,win.vibration].every(a=>Array.isArray(a)&&a.length===500)||
        !win.observed.every(n=>n===0||n===1)||!win.vibration.every(n=>Number.isFinite(n)&&Math.abs(n)<=2))throw Error()
      sensorInput=win
      for(const [k,id] of Object.entries(gates))$(id).checked=packet&&doc[k]
      classify();$('winSave').disabled=false;text('winMsg','已复算 500 点 · 请核对条件声明')
    }catch{text('winMsg','拒收无效窗口，保留上次结果。')}
  }
  save('winSave','classify.json',()=>({kind:'classify',window:sensorInput,...confirmed()}))

 render(F.run(F.defaults))
})()
