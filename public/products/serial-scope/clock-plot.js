// Browser counterpart to clock-calibration/graph.py. Only recomputed numeric data.
(function(root){
const flags={jitter:'回退',reset:'重启',break:'断点',gap:'间隔',wrap:'回绕'}
const titles={no_anchors:'无同步点',ambiguous:'多解',no_majority:'无多数',weak_span:'跨度不足',offset_only:'仅偏移',two_point:'两点拟合',fitted:'稳健拟合'}
function plot(r){
 const h=90+r.models.length*242
 const out=['<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="'+h+'" viewBox="0 0 1080 '+h+'" font-family="sans-serif" font-size="13" fill="#25435a"><title>双路时钟校准诊断</title><rect width="100%" height="100%" fill="#eff4f7"/>']
 const add=s=>out.push(s)
 function text(x,y,s,color='#25435a',size=13,align='start'){add('<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" fill="'+color+'" font-size="'+size+'">'+s+'</text>')}
 const line=(x,y,X,Y,c)=>add('<path d="M'+x+' '+y+'L'+X+' '+Y+'" stroke="'+c+'"/>')
 text(22,32,'UART    /    分段校时与同步残差','#163855',21)
 text(22,60,'横轴按块号等距排列    ·    浅蓝为可行区间    ·    绿色采纳 / 红色剔除    ·    橙线为时钟事件    ·    残差超界贴边显示    ·    点选查看原值')
 for(const [k,m] of r.models.entries()){
  const y=78+k*242,mid=y+139
  const rows=r.chunks.filter(c=>c.uart===m.uart&&c.segment===m.segment)
  const base=rows[0].calibrated_us-rows[0].unwrapped_us
  const span=Math.max(1,...rows.flatMap(c=>(c.interval_us??[c.calibrated_us]).map(t=>Math.abs(t-c.unwrapped_us-base))))
  const lim=Math.max(1,2*r.config.bound_us)
  add('<rect x="14" y="'+y+'" width="1052" height="230" rx="8" fill="white"/>')
  text(32,y+27,'UART '+m.uart+'  /  段 '+m.segment+'   '+titles[m.status],'#075e61',16)
  text(316,y+27,m.ppm===null?'漂移未确定':m.ppm+' ppm  ['+m.ppm_range.join(', ')+']')
  text(1045,y+27,'采纳 '+m.accepted.length+'　剔除 '+m.rejected.length+'　未决 '+m.unresolved.length,'#25435a',13,'end')
  text(32,y+51,'修正量相对首块 / µs     首块偏移 '+base+' µs')
  text(608,y+51,'同步残差 / µs     参考 − 拟合     界限 ±'+r.config.bound_us)
  for(const [left,right,scale,res] of [[120,550,span,false],[661,1038,lim,true]]){
   const X=i=>left+(right-left)*(rows.length===1?.5:i/(rows.length-1))
   const Y=v=>mid-54*Math.max(-1,Math.min(1,v/scale))
   for(const a of [-1,0,1]){
    line(left,Y(a*scale),right,Y(a*scale),a?'#dfe9ef':'#9cb5c7')
    text(left-6,Y(a*scale)+4,a*scale,'#63778a',11,'end')
   }
   const origin=c=>res?c.calibrated_us:c.unwrapped_us+base
   if(m.accepted.length){
    const edge=j=>rows.map((c,i)=>X(i)+','+Y(c.interval_us[j]-origin(c)))
    add('<polygon points="'+edge(0).concat(edge(1).reverse()).join(' ')+'" fill="#b6defb" fill-opacity=".75"/>')
    if(res)for(const a of [-1,1])line(left,Y(a*r.config.bound_us),right,Y(a*r.config.bound_us),'#5ca99a')
   }else if(res)text(850,mid-10,'无可靠参考，区间未知','#806234',13,'middle')
   if(!res)add('<polyline fill="none" stroke="#1967a3" stroke-width="2" points="'+rows.map((c,i)=>X(i)+','+Y(c.calibrated_us-origin(c))).join(' ')+'"/>')
   let prev=-100
   rows.forEach((c,i)=>{
    const x=X(i)
    if(i===0||i===rows.length-1||x-prev>48&&x<right-48){text(x,y+214,c.id,'#516674',12,'middle');prev=x}
    if(!res&&flags[c.transition]){
     line(x,mid-54,x,mid+54,'#e59125')
     text(x,y+76,flags[c.transition],'#925407',11,'middle')
    }
    if(res&&c.residual_us==null)return
    const v=res?c.residual_us:c.calibrated_us-origin(c)
    const color=res?(c.anchor==='rejected'?'#c33838':'#008267'):'#1967a3'
    add('<circle data-block="'+c.id+'" cx="'+x+'" cy="'+Y(v)+'" r="'+(res?5:3.5)+'" fill="'+color+'"><title>块 '+c.id+' · '+v+' µs · 设备 '+c.t_us+' · 回放 '+c.play_us+'</title></circle>')
   })
  }
 }
 return out.join('')+'</svg>'
}
if(typeof module==='object')module.exports=plot
else root.clockPlot=plot
})(globalThis)
