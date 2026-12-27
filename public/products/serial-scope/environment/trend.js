(function(root){
  'use strict'
  const E=typeof module==='object'?require('./core.js'):root.EnvironmentBuffer
  const left=100,right=917
  function trend(history,slot=history.length-1){
    if(!history[slot])throw Error('无效游标')
    const count=history.length,dx=(right-left)/count
    const x=i=>left+dx*(i+.5)
    const out=['<svg xmlns="http://www.w3.org/2000/svg" width="952" height="478" viewBox="0 0 952 478" role="img" aria-label="环境传感四轨时间序列">']
    const add=s=>out.push(s)
    const rect=(a,b,w,h,c)=>add('<rect x="'+a+'" y="'+b+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>')
    const label=(a,b,s,color='#536578',size=13,anchor='start')=>add('<text font-family="Microsoft YaHei, sans-serif" x="'+a+'" y="'+b+'" font-size="'+size+'" fill="'+color+'" text-anchor="'+anchor+'">'+s+'</text>')
    const line=(a,b,c,d,color,dash='none')=>add('<path d="M'+a+' '+b+'L'+c+' '+d+'" stroke="'+color+'" stroke-dasharray="'+dash+'"/>')
    rect(0,0,952,478,'#ffffff')
    label(18,24,'样本序号', '#354b5b')
    const every=Math.max(1,Math.ceil(count/12))
    for(let i=0;i<count;i+=every){
      label(x(i),24,i,undefined,12,'middle')
      line(x(i),32,x(i),425,'#e1e8ed')
    }
    for(const [k,s] of E.sensors.entries()){
      const y=39+k*99
      const series=history.map(f=>f.readings[k])
      const nums=series.map(p=>p.value).filter(v=>v!==null)
      const lo=nums.length?Math.min(...nums):0,hi=nums.length?Math.max(...nums):1
      const level=v=>y+73-(hi===lo?32:64*(v-lo)/(hi-lo))
      label(18,y+37,s.name,s.color,15)
      label(18,y+58,s.unit)
      label(left-8,y+12,hi,undefined,11,'end')
      label(left-8,y+77,lo,undefined,11,'end')
      line(left,y+84,right,y+84,'#dce5eb')
      let previous=null
      series.forEach((p,i)=>{
        if(p.missing||p.stuck){
          const color=p.stuck?'#fff0bc':p.stale?'#ffd7cd':'#e7edf2'
          rect(x(i)-dx/2,y+1,dx,82,color)
        }
        if(p.value===null){previous=null;return}
        const py=level(p.value)
        if(previous!==null&&!history[i].reset)line(x(i-1),previous,x(i),py,s.color)
        previous=py
        add('<circle cx="'+x(i)+'" cy="'+py+'" r="'+(i===slot?4.5:2.1)+'" fill="'+s.color+'"><title>#'+i+' · '+p.value+' '+s.unit+'</title></circle>')
      })
    }
    for(const f of history){
      if(f.reset)line(x(f.i),32,x(f.i),425,'#bd3338','5 3')
      else if(f.transitions.includes('wrap'))line(x(f.i),32,x(f.i),425,'#627c9b','2 5')
    }
    line(x(slot),29,x(slot),427,'#102d45')
    rect(x(slot)-3,27,6,6,'#102d45')
    for(const [a,c,s] of [[21,'#e7edf2','缺测'],[117,'#ffd7cd','已过期'],[225,'#fff0bc','疑似卡死']]){
      rect(a,449,15,13,c);label(a+22,461,s)
    }
    line(359,456,386,456,'#bd3338','5 3');label(394,461,'复位')
    line(475,456,502,456,'#627c9b','2 5');label(509,461,'时钟回绕')
    label(right,461,'游标 #'+slot+'  /  '+(count-1),'#173b51',14,'end')
    add('</svg>')
    return out.join('\n')+'\n'
  }
  const api={trend,left,right}
  if(typeof module==='object'&&module.exports)module.exports=api
  else root.EnvironmentTrend=api
})(globalThis)
