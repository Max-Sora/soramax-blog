(function(root){
  'use strict';
  const W=1160,H=580,L=87,R=W-30,D=R-L;
  const colors=['#51e3ca','#ffb364'];
  const fmt=x=>Number(x.toPrecision(6)).toString();
  const explanations={
    FLAT:'信号近似平直',TOO_SHORT:'观测少于 3 个周期',NYQUIST:'接近奈奎斯特频率，存在混叠风险',
    WEAK_FIT:'单频拟合不足，可能有强噪声或多频成分',FREQUENCY_MISMATCH:'两路主频不一致',
    PHASE_UNSTABLE:'前后半段相位不稳定或局部拟合过弱'
  };
  function reason(code) {
    const match=code.match(/^([AB])_(.+)$/);
    return match?match[1]+' 路'+explanations[match[2]]:explanations[code];
  }
  function direction(phase) {
    if(!phase)return '置信不足，未报告相位差';
    const d=phase.deltaDeg;
    if(d===0)return '两路同相';
    if(Math.abs(d)===180)return '两路反相 · 方向不唯一';
    return 'B '+(d>0?'超前':'滞后')+' A '+fmt(Math.abs(phase.delayS*1e6))+' µs';
  }
  function bounds(result,settings={}){
    const {summary:s,events}=result;
    const hit=events[settings.event??0];
    const tone=s.a.frequencyHz||s.b.frequencyHz||s.fs/16;
    const width=settings.fullTime?s.n-1:Math.min(s.n-1,Math.max(24,Math.round(4*s.fs/tone)));
    const start=Math.max(0,Math.min(s.n-1-width,Math.floor((hit?.index??width/4)-width/4)));
    const binEnd=settings.fullSpectrum?s.nfft/2:Math.min(s.nfft/2,Math.max(16,2*(s.a.peakBin??0)+5,2*(s.b.peakBin??0)+5));
    return {start,end:start+width,binEnd,hit};
  }
  function nearest(result,opts,x,y) {
    if(x<L||x>R)return null;
    const {start,end,binEnd}=bounds(result,opts);
    const f=(x-L)/D;
    if(y>=57&&y<=236)return {kind:'time',i:Math.round(start+f*(end-start))};
    if(y>=332&&y<=511)return {kind:'bin',i:Math.round(f*binEnd)};
    return null;
  }
  function readout(data,result,cursor){
    const {i,kind}=cursor;
    if(kind==='time')return '样点 '+i+'  ·  '+fmt(data.t[i]*1e6)+' µs  ·  A '+fmt(data.a[i])+' V  /  B '+fmt(data.b[i])+' V';
    return '频点 '+i+'  ·  '+fmt(i*result.summary.binHz)+' Hz  ·  A '+fmt(result.spectrum.a[i])+' V  /  B '+fmt(result.spectrum.b[i])+' V';
  }
  // Preserve the extreme samples in each display pixel and their original order.
  function trace(values,first,last,x,y) {
    const parts=[];
    const stride=Math.max(1,Math.ceil((last-first+1)/D));
    function add(i){parts.push((parts.length?'L':'M')+x(i).toFixed(2)+' '+y(values[i]).toFixed(2));}
    for(let i=first;i<=last;i+=stride){
      let lo=i,hi=i;
      const until=Math.min(last+1,i+stride);
      for(let j=i+1;j<until;j++){
        if(values[j]<values[lo])lo=j;
        if(values[j]>values[hi])hi=j;
      }
      add(Math.min(lo,hi));
      if(lo!==hi)add(Math.max(lo,hi));
    }
    return parts.join('');
  }
  function svg(data,result,opts={}){
    const s=result.summary;
    const {start,end,binEnd,hit}=bounds(result,opts);
    const out=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" fill="#b6cce0" font-family="Segoe UI,Microsoft YaHei,sans-serif" font-size="14">
    <rect width="100%" height="100%" fill="#102132"/>`];
    function text(x,y,label,color='#b6cce0',anchor='start'){
      out.push(`<text x="${x}" y="${y}" fill="${color}" text-anchor="${anchor}">${label}</text>`);
    }
    function line(x1,y1,x2,y2,color,dashed=false) {
      out.push(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color}" ${dashed?'stroke-dasharray="5 4"':''}/>`);
    }
    function panel(top,first,last,values,lo,hi,label,kind){
      const x=i=>L+(i-first)/(last-first)*D;
      const y=v=>top+179*(hi-v)/(hi-lo);
      for(let i=0;i<=4;i++){
        const v=lo+(hi-lo)*i/4;
        line(L,y(v),R,y(v),'#2d455c');
        text(L-10,y(v)+5,fmt(v),'#9bb4ca','end');
      }
      for(let i=0;i<=8;i++){
        const idx=first+(last-first)*i/8;
        line(x(idx),top,x(idx),top+179,'#233b51');
        text(x(idx),top+22+179,label(idx),'#9bb4ca',i===8?'end':i===0?'start':'middle');
      }
      if(kind==='time' && hit && hit.index>=start && hit.index<=end){
        line(x(hit.index),top,x(hit.index),top+179,'#f5eea0',true);
        const v=s.trigger.level;
        if(v>=lo&&v<=hi){
          line(L,y(v),R,y(v),'#a49b60',true);
          out.push(`<circle cx="${x(hit.index)}" cy="${y(v)}" r="4.5" fill="#fff0a0"/>`);
        }
      }
      values.forEach((v,k)=>{
        const path=trace(v,first,last,x,y);
        out.push(`<path d="${path}" stroke="${colors[k]}" stroke-width="1.85" stroke-linejoin="round" fill="none" ${k?'stroke-dasharray="7 2"':''}/>`);
      });
      if(kind==='bin')for(const [k,ch] of [s.a,s.b].entries()){
        if(ch.frequencyHz==null)continue;
        const position=x(ch.frequencyHz/s.binHz);
        if(position<=R)line(position,top,position,top+179,colors[k],true);
      }
      const c=opts.cursor;
      if(c?.kind===kind && c.i>=first && c.i<=last)line(x(c.i),top,x(c.i),top+179,'#ffffff',true);
    }
    const tr=hit?'触发 '+s.trigger.source+' · '+fmt(hit.timeS*1e6)+' µs':'未触发 · 使用记录起点';
    text(18,29,'时域  /  V','#f2f8ff');
    text(155,29,tr,hit?'#f5dc89':'#ff9384');
    text(570,29,'A ━━━　'+(s.a.frequencyHz?fmt(s.a.frequencyHz)+' Hz':'无峰'),colors[0]);
    text(770,29,'B ┄┄┄　'+(s.b.frequencyHz?fmt(s.b.frequencyHz)+' Hz':'无峰'),colors[1]);
    text(R,29,'相对时间 / µs','#b6cce0','end');
    let low=Infinity,high=-Infinity;
    for(let i=start;i<=end;i++){low=Math.min(low,data.a[i],data.b[i]);high=Math.max(high,data.a[i],data.b[i]);}
    const pad=Math.max((high-low)*.1,Math.abs(high)*1e-10,1e-12);
    panel(57,start,end,[data.a,data.b],low-pad,high+pad,i=>fmt((i-(hit?.index??0))*s.dt*1e6),'time');
    line(18,276,R,276,'#375068');
    text(18,306,'单边谱  /  '+(opts.log?'dB re 1 Vpk':'Vpk'),'#f2f8ff');
    text(220,306,s.window.toUpperCase()+'　·　N = '+s.n+'　·　FFT '+s.nfft+'　·　Δf '+fmt(s.binHz)+' Hz');
    text(R,306,'频率 / Hz','#b6cce0','end');
    let peak=0;
    const amps=[result.spectrum.a,result.spectrum.b];
    for(const channel of amps)for(const v of channel)peak=Math.max(peak,v);
    const db=v=>20*Math.log10(Math.max(v,1e-15));
    const ceiling=peak>1e-15?db(peak)+5:5,floor=ceiling-110;
    const spectra=opts.log?amps.map(v=>Float64Array.from(v,z=>Math.max(floor,db(z)))):amps;
    panel(332,0,binEnd,spectra,opts.log?floor:0,opts.log?ceiling:peak?peak*1.1:1,i=>fmt(i*s.binHz),'bin');
    text(18,567,s.phase?'B − A　'+fmt(s.phase.deltaDeg)+'°　·　'+direction(s.phase):direction(null)+'　·　'+s.reasons.map(reason).join('，').slice(0,58),s.phase?'#81e6c8':'#ffac93');
    text(R,567,'虚拟采样　·　'+fmt(s.fs)+' Sa/s','#97b2c8','end');
    out.push('</svg>');
    return out.join('');
  }
  const api={svg,bounds,nearest,readout,direction,reason,fmt,W,H};
  if(typeof module==='undefined')root.SignalPlot=api;
  else module.exports=api;
})(globalThis);
