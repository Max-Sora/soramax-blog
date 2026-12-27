globalThis.Plot=(()=>{
  const {nearest}=globalThis.Mirror
  const W=900,H=446,L=78,R=867,T=76,B=350
  const voltage=mv=>(mv/1000).toFixed(3)
  const signed=(n,d=3)=>(n>0?'+':'')+n.toFixed(d)
  const ranges=rs=>rs.map(([l,h])=>l===h?voltage(l):voltage(l)+'–'+voltage(h)).join(' / ')||'无解'
  function geometry(a,full) {
    const min=a.mode==='supply'?1350:full?0:400
    const max=1800, hi=full&&min===0?20:Math.max(8,Math.ceil((a.tol+1)/2)*2)
    const lo=full&&min===0?-100:-hi
    const x=mv=>L+(mv-min)/(max-min)*(R-L)
    const y=e=>T+(hi-e)/(hi-lo)*(B-T)
    function pick(px) {
      return nearest(a,min+(max-min)*Math.max(0,Math.min(1,(px-L)/(R-L))))
    }
    return {min,max,hi,lo,x,y,pick}
  }
  function svg(a,index,id,full=false) {
    const [mv,u]=a.series[index], err=u-100
    const {min,max,hi,lo,x,y}=geometry(a,full)
    const bias=a.mode==='out'?'OUT':'VDD'
    const ink='#122f39', dim='#506776',teal='#007966',blue='#6178c8',orange='#b24e1e'
    const color=a.mask[index]?teal:orange
    const parts=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="电流镜偏差与合规区间">
    <title>SKY130A · ${a.key} · ±${a.tol}% · DC simulation</title>
    <rect width="100%" height="100%" fill="white"/>
    <defs><clipPath id="frame"><rect x="${L}" y="${T}" width="${R-L}" height="${B-T}"/></clipPath></defs>
    <g font-family="Segoe UI,Microsoft YaHei,sans-serif" font-size="14" fill="${dim}">`]
    const add=s=>parts.push(s)
    const line=(x1,y1,x2,y2,c,w=1,d='none')=>add(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w}" stroke-dasharray="${d}"/>`)
    const label=(x,y,s,c=dim,anchor='start',w=400,size=14)=>add(`<text x="${x}" y="${y}" fill="${c}" font-size="${size}" font-weight="${w}" text-anchor="${anchor}">${s}</text>`)
    const dot=(x,y,r,c,fill='white')=>add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${c}" stroke-width="2.3"/>`)
    label(24,30,'相对误差  /  %',ink,'start',650,16)
    line(210,25,240,25,teal,3)
    label(248,30,a.proc.toUpperCase()+'  '+a.temp+' °C',teal,'start',650)
    line(369,25,399,25,blue,2.5,'6 4')
    label(406,30,'TT  27 °C',blue)
    add('<rect x="518" y="17" width="21" height="15" rx="2" fill="#d8f2e9"/>')
    label(546,30,'±'+a.tol+'% 容差带')
    dot(706,24,4,orange)
    label(718,30,'阈值交点 · 插值')
    add(`<rect x="${L}" y="${y(a.tol)}" width="${R-L}" height="${y(-a.tol)-y(a.tol)}" fill="#e2f6ef"/>`)
    for(let i=0;i<=6;i++){
      const val=lo+(hi-lo)*i/6
      line(L,y(val),R,y(val),Math.abs(val)<.01?'#95b2b1':'#d7e4e5')
      label(L-12,y(val)+5,signed(val,Number.isInteger(val)?0:1),dim,'end')
    }
    const step=min===1350?75:min===400?200:300
    for(let v=min;v<=max;v+=step){
      line(x(v),T,x(v),B,'#d8e6e7',1,'3 4')
      label(x(v),B+22,voltage(v),dim,'middle')
    }
    for(const s of [a.tol,-a.tol]) line(L,y(s),R,y(s),'#6baf99',1.35,'5 4')
    add('<g clip-path="url(#frame)">')
    function trace(rows,c,w,dash) {
      const pts=rows.map(([v,i])=>x(v).toFixed(2)+','+y(i-100).toFixed(2)).join(' ')
      add(`<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linejoin="round"/>`)
    }
    trace(a.baseline,blue,2.4,'7 5')
    trace(a.series,teal,3.2,'none')
    add('</g>')
    for(const h of a.hits) if(h.mv>=min) dot(x(h.mv),y(h.level-100),4.3,orange)
    const cx=x(mv), cy=Math.min(B,Math.max(T,y(err)))
    line(cx,T-6,cx,B,ink,1.5,'4 3')
    if(err<lo) add(`<path d="M${cx-6} ${B-8}h12l-6 9z" fill="${color}"/>`)
    else dot(cx,cy,5.6,'white',color)
    const bx=Math.max(L+77,Math.min(R-77,cx))
    add(`<rect x="${bx-77}" y="44" width="154" height="25" rx="5" fill="${ink}"/>`)
    label(bx,62,voltage(mv)+' V  ·  '+signed(err,2)+'%','white','middle',600)
    label(L-12,398,'共同',dim,'end',600)
    line(L,393,R,393,'#e7eef0',7)
    for(const [l,h] of a.shared) line(x(l),393,Math.max(x(l)+2,x(h)),393,teal,7)
    label(L,429,'SKY130A    /    DC SIM    ·    100 µA    ·    '+id,dim,'start',500,13)
    label(R,429,bias+'  /  V      '+(a.shared.length?'共同区间  '+ranges(a.shared)+' V':'无共同合格点'),ink,'end',600)
    return parts.join('')+'</g></svg>'
  }
  return {voltage,signed,ranges,geometry,svg,W}
})()
