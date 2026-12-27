globalThis.Plots=(()=>{
 const x0=49,x1=587,y0=27,y1=172
 const svg=title=>`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="212" viewBox="0 0 600 212" role="img" aria-label="${title}"><title>${title}</title><g font-family="Consolas,Microsoft YaHei,monospace" font-size="13">`
 const text=(x,y,s,c,a='middle')=>`<text x="${x}" y="${y}" text-anchor="${a}" fill="${c}">${s}</text>`
 const path=(d,c,w=1,dash='none')=>`<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-dasharray="${dash}" fill="none"/>`
 const rect=(x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="2"/>`
 const rule=(x,y,x2,y2,c,w,d)=>path('M'+x+' '+y+'L'+x2+' '+y2,c,w,d)
 function latency(run){
   const {events,pairs,settings,selected}=run
   const n=events.length,step=(x1-x0)/n
   const top=Math.max(10,settings.timeout,...events.map(e=>e.delay_ms))
   const x=i=>x0+(i-.5)*step, y=v=>y1-v/top*(y1-y0)
   const muted='#abc1de'
   let s=svg('虚拟响应延迟与时限')
   s+=text(x0,16,'延迟 / ms',muted,'start')+text(x1,16,'时限 '+settings.timeout+' ms','#d9c5ff','end')
   for(let i=0;i<=4;i++){
     const v=top*i/4
     s+=rule(x0,y(v),x1,y(v),'#344662')+text(x0-8,y(v)+4,+v.toFixed(1),muted,'end')
   }
   const active=pairs[selected-1].reads
   s+=rect(x(active[0])-step/2,y0,active.length*step,y1-y0,'#405375')
   for(const p of pairs)for(const k of p.reads){
     const e=events[k-1],c=e.status==='TIMEOUT'?'#ffa469':e.try_no>1?'#54e7c5':'#83b7ff'
     s+='<g data-slot="'+p.slot+'" data-read="'+k+'"><title>#'+k+' · '+p.run_id+' / '+p.sample_id+' · '+e.delay_ms+' ms · '+e.status+'</title>'
     s+=rect(x(k)-step/2,y0,step,y1-y0,'transparent')
     s+=rule(x(k),y1,x(k),y(e.delay_ms),c,step*.55)
     s+=`<circle cx="${x(k)}" cy="${y(e.delay_ms)}" r="${Math.min(3,step*.34)}" fill="${c}"/></g>`
   }
   s+=rule(x0,y(settings.timeout),x1,y(settings.timeout),'#dac3ff',1.7,'6 4')
   for(const k of [1,...Array.from({length:4},(_,i)=>Math.round(n*(i+1)/4))])s+=text(x(k),193,'#'+k,muted)
   return s+'</g></svg>'
 }
 function diff(run){
   const {pairs,settings,selected}=run,group=pairs[selected-1].group
   const pts=pairs.filter(p=>p.group===group), lim=settings.limit
   const values=pts.filter(p=>p.delta_mV!==null).map(p=>p.delta_mV)
   const min=Math.min(-lim,-2,...values),max=Math.max(lim,2,...values)
   const pad=(max-min)*.09
   const y=n=>y0+(max+pad-n)/(max-min+2*pad)*(y1-y0)
   const step=(x1-x0)/15, x=i=>x0+step*(i+.5)
   const muted='#52617a'
   let s=svg('逐对 ADC 减 DMM 差值')
   s+=text(x0,16,'差值 / mV',muted,'start')+text(x1,16,'逐档均差阈值 ±'+lim+' mV','#006b62','end')
   s+=rect(x0,y(lim),x1-x0,y(-lim)-y(lim),'#e1f5ee')
   s+=rect(x(pts.findIndex(p=>p.slot===selected))-step*.45,y0,.9*step,y1-y0,'#e6e1fe')
   for(const v of new Set([min,0,max])){
     s+=rule(x0,y(v),x1,y(v),v===0?'#8695a9':'#dbe2ec')
     if(!v||Math.abs(y(v)-y(0))>12)s+=text(x0-6,y(v)+4,+v.toFixed(1),muted,'end')
   }
   for(const v of [-lim,lim])s+=rule(x0,y(v),x1,y(v),'#198773',1.2,'5 4')
   for(let l=0;l<3;l++){
     const p=pts[l*5], mean=run.loads[p.run_id].bias_mV
     if(l)s+=rule(x0+l*5*step,y0,x0+l*5*step,y1,'#bbc6d8',1,'3 4')
     if(mean!==null)s+=rule(x(l*5)-9,y(mean),x(l*5+4)+9,y(mean),'#8c7ad1',2)
     s+=text(x(l*5+2),196,p.load_A.toFixed(1)+' A',muted)
   }
   pts.forEach((p,i)=>{
     const xx=x(i), v=p.delta_mV
     s+='<g data-slot="'+p.slot+'"><title>'+p.run_id+' / '+p.sample_id+' · '+(v===null?'缺测':v+' mV')+'</title>'
     s+=rect(xx-step/2,y0,step,y1-y0,'transparent')
     if(v!==null){
       s+=`<circle cx="${xx}" cy="${y(v)}" r="${p.slot===selected?7:4.6}" fill="#583ebf" stroke="white" stroke-width="1.5"/>`
     }else{
       s+=path('M'+(xx-5)+' 92l10 10m-10 0l10 -10','#b32b42',2.5)
     }
     s+='</g>'
   })
   return s+'</g></svg>'
 }
 return {latency,diff}
})()
