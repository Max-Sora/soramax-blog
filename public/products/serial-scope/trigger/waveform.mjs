// One standalone diagnostic figure. All dynamic identifiers come from the fixed model.
export function waveform(d){
  const {config:c,buffer,trigger}=d
  const rails=Object.keys(c.rails)
  const W=1240,H=267+rails.length*194
  const first=buffer[0]?.scheduledUs??0
  const last=buffer.at(-1)?.scheduledUs??first
  const span=Math.max(1,last-first)
  const L=210,R=1190
  const x=t=>L+(t-first)/span*(R-L)
  const bound=t=>Math.max(L,Math.min(R,x(t)))
  const out=['<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'">',
    '<title>低压启动 · 采样与预触发诊断</title>']
  const add=s=>out.push(s)
  const rect=(a,b,w,h,color,r=0)=>add('<rect x="'+a+'" y="'+b+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+color+'"/>')
  const line=(a,b,u,v,color,dash='')=>add('<path d="M'+a+' '+b+'L'+u+' '+v+'" stroke="'+color+'" stroke-dasharray="'+(dash||'none')+'"/>')
  const text=(a,b,value,size=14,color='#284354',anchor='start',bold=400)=>{
    const safe=String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    add('<text x="'+a+'" y="'+b+'" font-family="Microsoft YaHei, sans-serif" font-size="'+size+'" font-weight="'+bold+'" fill="'+color+'" text-anchor="'+anchor+'">'+safe+'</text>')
  }
  const colors=['#087e79','#7f55b9','#2969ae']
  rect(0,0,W,H,'#f2f6f8')
  rect(24,20,1192,113,'#142f41',13)
  text(48,57,'低压启动波形   /   多通道预触发',24,'white','start',700)
  text(1188,54,'三轨采集     ·     主机仿真',15,'#9ce3da','end')
  text(48,88,trigger?'触发 '+trigger.rail+'   #'+trigger.observed+'   ·   观测 '+trigger.observedUs+' µs   ·   可能区间 '+
       (trigger.possibleUs?'['+trigger.possibleUs.join(', ')+'] µs':'未知'):'未触发，显示最近的历史槽',16,'#ebf3f5')
  text(48,114,'采样周期 '+c.periodUs+' µs     /     历史环回绕 '+d.ring.wraps+' 次     /     时钟回绕 '+d.clockWraps.length+' 次     /     窗内丢帧 '+d.retainedLosses.length+' 帧',14,'#b6cbd6')
  text(44,164,'绝对采样时间 / ms',13)
  for(let i=0;i<=10;i++){
    const t=first+(last-first)*i/10
    text(x(t),164,Number((t/1000).toFixed(4)),12,'#4e6876','middle')
  }
  const top=180
  for(const [i,id] of rails.entries()){
    const rail=c.rails[id],y=top+i*194,color=colors[i%colors.length]
    rect(25,y-5,1190,183,'white',10)
    text(43,y+25,id,17,color,'start',700)
    text(43,y+52,'上阈值 '+rail.thresholdMv+' mV',13)
    text(43,y+74,'下阈值 '+(rail.thresholdMv-rail.hysteresisMv)+' mV',13)
    for(let j=0;j<=10;j++)line(L+(R-L)*j/10,y+5,L+(R-L)*j/10,y+169,'#dae6ea')
    if(trigger?.possibleUs){
      const [a,b]=trigger.possibleUs.map(bound)
      rect(a,y+5,Math.max(1,b-a),165,'#ffefbb')
    }
    for(const p of buffer){
      if(p.lost){
        const a=bound(p.scheduledUs-c.periodUs/2),b=bound(p.scheduledUs+c.periodUs/2)
        rect(a,y+5,Math.max(1,b-a),165,'#ffdad2')
      }else if(p.clock==='wrap')line(bound(p.t),y+5,bound(p.t),y+170,'#849ba9','2 4')
    }
    const mvY=mv=>y+86-71*mv/Math.max(rail.nominalMv,rail.thresholdMv)
    for(const value of [rail.thresholdMv,rail.thresholdMv-rail.hysteresisMv])
      line(L,mvY(value),R,mvY(value),'#a98448','5 4')
    function path(key,getY,stroke){
      let cmds='',connected=false
      for(const p of buffer){
        if(p.lost){connected=false;continue}
        const value=getY(p.values[id][key])
        const cx=bound(p.t)
        if(!connected){
          cmds+='M'+cx+' '+value
          add('<circle cx="'+cx+'" cy="'+value+'" r="1.6" fill="'+stroke+'"/>')
        }else cmds+='H'+cx+'V'+value
        connected=true
      }
      if(cmds)add('<path d="'+cmds+'" fill="none" stroke="'+stroke+'" stroke-width="2" stroke-linejoin="round"/>')
    }
    path('mv',mvY,color)
    for(const [j,key] of ['EN','VOUT','PGOOD'].entries()){
      const bottom=y+112+26*j
      text(L-22,bottom-2,key,12,'#546d7b','end')
      line(L,bottom,R,bottom,'#dbe5ec')
      path(key,v=>bottom-13*v,key==='VOUT'?color:'#466174')
    }
    if(trigger)line(x(trigger.observedUs),y+4,x(trigger.observedUs),y+170,'#bf7109','6 3')
  }
  const yy=H-52
  rect(46,yy-13,17,14,'#ffdad2');text(72,yy,'丢帧，断线处不插值',13)
  rect(276,yy-13,17,14,'#ffefbb');text(302,yy,'触发时间区间',13)
  line(460,yy-6,500,yy-6,'#849ba9','2 4');text(510,yy,'设备计数回绕',13)
  line(663,yy-6,703,yy-6,'#a98448','5 4');text(713,yy,'滞回上下阈值',13)
  text(46,H-20,d.blocked?'未导出情景 · '+d.blocked:
    '情景零点 '+d.originUs+' µs   /   '+d.analysis.status+'   /   边沿取首次有效观测，缺口内可能存在未见跃迁。',14)
  add('</svg>')
  return out.join('\n')+'\n'
}
