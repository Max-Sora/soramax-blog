globalThis.Charts=(()=>{
 const cyan='#56e6cd', coral='#ffac73'
 const start=(w,h,title)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${title}"><title>${title}</title><g font-family="Consolas, monospace" font-size="13">`
 const label=(x,y,t,c,align='middle',size=13)=>`<text x="${x}" y="${y}" fill="${c}" text-anchor="${align}" font-size="${size}">${t}</text>`
 const circle=(x,y,r,stroke,fill='none',width=1,more='')=>`<circle cx="${x}" cy="${y}" r="${r}" stroke="${stroke}" fill="${fill}" stroke-width="${width}" ${more}/>`
 const path=(d,c,w=1,extra='')=>`<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" ${extra}/>`
 const line=(x,y,u,v,c)=>path('M'+x+' '+y+'L'+u+' '+v,c)
 function smith(api,p,zoom){
   const trace=api.trace(p)
   const extent=Math.max(...trace.flatMap(q=>[Math.hypot(...q.S11),Math.hypot(...q.S22)]))
   const scale=zoom?Math.max(1,Math.min(2.75,.94/extent)):1
   const r=210*scale,X=v=>300+v*r,Y=v=>246-v*r
   const result=[start(600,510,p.id+' · '+p.MHz+' MHz · 50 Ω Smith'),
     '<rect width="600" height="510" fill="#0d2234"/>',
     '<defs><clipPath id="disk"><circle cx="300" cy="246" r="210"/></clipPath></defs>',
     label(18,23,'50 Ω', '#c5d9e5','start',16),
     label(582,23,p.id+' / '+p.MHz+' MHz','#e3f4fa','end',15),
     '<g clip-path="url(#disk)">']
   const add=x=>result.push(x)
   for(const v of [.1,.2,.3,.5,.7,1,1.5,2,3,5,10]){
     const color=[.2,.5,1,2,5].includes(v)?'#3a566a':'#243f52'
     add(circle(X(v/(1+v)),246,r/(1+v),color))
     for(const sign of [-1,1]) add(circle(X(1),Y(sign/v),r/v,color))
   }
   add(line(90,246,510,246,'#628195'))
   add(circle(300,246,r/Math.sqrt(10),'#a9b8e8','none',1.6,'stroke-dasharray="5 5"'))
   for(const v of [.2,.5,1,2,5])add(label(X((v-1)/(v+1)),241,v,'#a3bdcc'))
   add('</g>')
   add(circle(300,246,210,'#66859b','none',1.3))
   if(scale===1) for(const x of [.2,.5,1,2,5]){
     for(const sign of [1,-1]){
       const real=(x*x-1)/(1+x*x), imag=2*sign*x/(1+x*x)
       add(label(300+real*232,250-imag*229,(sign===1?'+':'−')+x+'j','#a3bdcc'))
     }
   }
   for(const [key,c] of [['S11',cyan],['S22',coral]]){
     const pos=q=>[X(q[key][0]),Y(q[key][1])]
     add(path('M'+trace.map(q=>pos(q).join(' ')).join('L'),c,2.6))
     for(const q of trace){
       const [x,y]=pos(q), active=q.MHz===p.MHz
       add(`<g data-f="${q.MHz}" style="cursor:pointer"><title>${key} · ${q.MHz} MHz · ${RF.rl(q[key]).toFixed(3)} dB</title>`)
       if(active)add(circle(x,y,10,c,'none',1.5))
       add(circle(x,y,active?5.4:3.6,c,active?c:'#0d2234',2))
       add(circle(x,y,7,'none','transparent'))
       add('</g>')
     }
   }
   add(label(20,458,scale.toFixed(2)+'×','#cedee8','start'))
   add(label(580,458,'±'+p.corner.split('/').map(Math.abs)[0]+'%','#cedee8','end'))
   add(label(20,490,'S11  IN',cyan,'start',15))
   add(label(124,490,'S22  OUT',coral,'start',15))
   add(label(303,490,'10 dB  - - -','#b3c5f0'))
   add(label(580,490,p.corner+'  %','#c6d7df','end'))
   return result.join('')+'</g></svg>'
 }
 function scatter(api,id){
   const r=api.row(id), selected=[api.row('focus'),api.row('E1118'),r]
   const rows=[...new Set([...api.pareto,...selected])]
   const lo=Math.min(8,Math.floor(r.worst_RL_dB)), hi=Math.max(5,Math.ceil(r.IL50_dB*2)/2)
   const x=n=>55+552*(n-lo)/(14-lo), y=n=>192-164*(n-2)/(hi-2)
   const pos=r=>[x(r.worst_RL_dB),y(r.IL50_dB)]
   const s=[start(640,244,'Pareto · RL and IL50'),
     label(16,16,'IL50 / dB','#58707e','start'),label(620,236,'min RL / dB  →','#58707e','end')]
   for(let i=0;i<=4;i++){
     const v=2+(hi-2)*i/4
     s.push(line(55,y(v),607,y(v),'#dee7eb'),label(45,y(v)+4,v.toFixed(2),'#58707e','end',12))
   }
   for(let i=0;i<=6;i++){
     const v=lo+(14-lo)*i/6
     s.push(label(x(v),213,v.toFixed(1),'#58707e'))
   }
   s.push(path('M'+x(10)+' 27V192','#bd7d36',1.4,'stroke-dasharray="4 4"'))
   s.push(path('M'+api.pareto.map(r=>pos(r).join(' ')).join('L'),'#7293cd',1.8))
   for(const row of rows){
     const [a,b]=pos(row), active=row.id===id
     const color=active?'#e65b23':row.pareto?'#3864ba':'#128175'
     s.push(`<g style="cursor:pointer" data-id="${row.id}"><title>${row.id} · RL ${row.worst_RL_dB.toFixed(3)} dB · IL ${row.IL50_dB.toFixed(3)} dB</title>`)
     s.push(circle(a,b,active?6:4,'white',color,1))
     if(active)s.push(circle(a,b,9,color,'none',1.5))
     if(active||row.id==='focus'||row.id==='E1118')s.push(label(a+(a>515?-12:12),b-7,row.id,color,a>515?'end':'start',14))
     s.push('</g>')
   }
   return s.join('')+'</g></svg>'
 }
 return {smith,scatter}
})()
