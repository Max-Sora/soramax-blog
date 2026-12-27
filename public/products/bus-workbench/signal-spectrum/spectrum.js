(function(root){
  'use strict';
  const tau=2*Math.PI;
  const windows=['hann','hamming','blackman','rect'];
  const wrap=deg=>((deg+180)%360+360)%360-180;
  function check(data) {
    const {t,a,b}=data;
    const n=t.length;
    if(n<32||n>65536||a.length!==n||b.length!==n)throw Error('需要同步的 32 至 65536 个双通道样点');
    const dt=(t[n-1]-t[0])/(n-1);
    if(!Number.isFinite(dt)||dt<1e-12||dt>1e6)throw Error('采样间隔超出范围或时间未递增');
    let jitter=0,gridErrorSamples=0;
    for(let i=0;i<n;i++){
      if(![t[i],a[i],b[i]].every(Number.isFinite)||Math.max(Math.abs(a[i]),Math.abs(b[i]))>1e12)
        throw Error('第 '+(i+1)+' 个样点非有限或超出范围');
      if(i){
        const d=t[i]-t[i-1];
        if(!(d>0))throw Error('时间必须严格递增');
        jitter=Math.max(jitter,Math.abs(d/dt-1));
        gridErrorSamples=Math.max(gridErrorSamples,Math.abs((t[i]-t[0])/dt-i));
      }
    }
    if(jitter>0.001)throw Error('非均匀采样，最大间隔偏差超过 0.1%，请检查时间单位、缺点或重复点');
    if(gridErrorSamples>0.1)throw Error('非均匀采样，累计时间偏差超过 0.1 个样点');
    return {n,dt,fs:1/dt,jitter,gridErrorSamples};
  }
  // Port of the local scope/ringing bit-reversal and radix-2 butterflies.
  // Forward DFT: exp(-j*2*pi*k*n/N), no normalization.
  function fft(samples){
    const n=samples.length;
    if(n<2||n>65536||(n&(n-1)))throw Error('FFT 长度须为 2 到 65536 之间的 2 次幂');
    const re=Float64Array.from(samples),im=new Float64Array(n);
    let j=0;
    for(let i=1;i<n;i++){
      let bit=n>>1;
      while(j&bit){j^=bit;bit>>=1;}
      j^=bit;
      if(i<j)[re[i],re[j]]=[re[j],re[i]];
    }
    for(let half=1;half<n;half*=2){
      for(let k=0;k<half;k++){
        const c=Math.cos(Math.PI*k/half),s=-Math.sin(Math.PI*k/half);
        for(let i=k;i<n;i+=2*half){
          const p=i+half;
          const x=c*re[p]-s*im[p],y=c*im[p]+s*re[p];
          re[p]=re[i]-x; im[p]=im[i]-y;
          re[i]+=x;im[i]+=y;
        }
      }
    }
    return {re,im};
  }
  function weights(n,name){
    if(!windows.includes(name))throw Error('未知窗函数');
    return Float64Array.from({length:n},(_,i)=>{
      const x=tau*i/n;
      if(name==='rect')return 1;
      if(name==='blackman')return 0.42-0.5*Math.cos(x)+0.08*Math.cos(2*x);
      if(name==='hamming')return 0.54-0.46*Math.cos(x);
      return 0.5-0.5*Math.cos(x);
    });
  }
  function stats(samples,start=0,end=samples.length){
    let avg=0,energy=0,absMax=0;
    for(let i=start;i<end;i++){
      const diff=samples[i]-avg;
      avg+=diff/(i-start+1);
      energy+=diff*(samples[i]-avg);
      absMax=Math.max(absMax,Math.abs(samples[i]));
    }
    return {samples,start,end,avg,energy,absMax};
  }
  // Profile out the intercept, cosine and sine coefficients at a trial frequency.
  function fit(st,hz,fs){
    const {samples,start,end,avg,energy}=st,n=end-start;
    let c=0,s=0,cc=0,ss=0,cs=0,cy=0,sy=0;
    const w=tau*hz/fs;
    for(let i=start;i<end;i++){
      const a=Math.cos(w*i),b=Math.sin(w*i),y=samples[i]-avg;
      c+=a;s+=b;cc+=a*a;ss+=b*b;cs+=a*b;cy+=a*y;sy+=b*y;
    }
    cc-=c*c/n;ss-=s*s/n;cs-=s*c/n;
    const det=cc*ss-cs*cs;
    if(det<1e-12*n*n||!(energy>0))return null;
    const u=(cy*ss-sy*cs)/det,v=(sy*cc-cy*cs)/det;
    const score=(u*cy+v*sy)/energy;
    return {score,amplitude:Math.hypot(u,v),phase:Math.atan2(-v,u)*360/tau,dc:avg-(u*c+v*s)/n};
  }
  function refine(st,bin,df,fs){
    let lo=Math.max(df*0.01,(bin-1)*df),hi=Math.min((bin+1)*df,fs/2-df*1e-5);
    const g=(Math.sqrt(5)-1)/2;
    const score=f=>fit(st,f,fs)?.score??-Infinity;
    let a=hi-g*(hi-lo),b=lo+g*(hi-lo),sa=score(a),sb=score(b);
    for(let i=0;i<38;i++){
      if(sa<sb){lo=a;a=b;sa=sb;b=lo+g*(hi-lo);sb=score(b);}
      else{hi=b;b=a;sb=sa;a=hi-g*(hi-lo);sa=score(a);}
    }
    return (lo+hi)/2;
  }
  function channel(samples,w,nfft,fs){
    const st=stats(samples),df=fs/nfft,work=new Float64Array(nfft);
    let total=0;
    for(let i=0;i<samples.length;i++){work[i]=(samples[i]-st.avg)*w[i];total+=w[i];}
    const {re,im}=fft(work);
    const spectrum=Float64Array.from({length:nfft/2+1},(_,k)=>
      Math.hypot(re[k],im[k])*(k===0||k===nfft/2?1:2)/total);
    const base={meanV:st.avg,peakBin:null,coarseHz:null,frequencyHz:null,amplitudeV:null,r2:null};
    const reasons=[];
    if(Math.sqrt(st.energy/samples.length)<=Math.max(1e-12,st.absMax*1e-12))
      return {summary:{...base,reasons:['FLAT']},spectrum,st};
    let k=1;
    for(let i=2;i<spectrum.length;i++)if(spectrum[i]>spectrum[k])k=i;
    const hz=refine(st,k,df,fs),model=fit(st,hz,fs);
    if(hz*samples.length/fs<3)reasons.push('TOO_SHORT');
    if(hz>=0.45*fs || k===nfft/2)reasons.push('NYQUIST');
    if(!model||model.score<0.85)reasons.push('WEAK_FIT');
    const summary={...base,peakBin:k,coarseHz:k*df,frequencyHz:hz,
      amplitudeV:model?.amplitude??null,r2:model?Math.min(1,Math.max(0,model.score)):null,reasons};
    return {summary,spectrum,st};
  }
  function trigger(data,{source='A',edge='rise',level=0,hysteresis=0}={}){
    if(!['A','B'].includes(source)||!['rise','fall'].includes(edge)||
        !Number.isFinite(level)||!Number.isFinite(hysteresis)||hysteresis<0)throw Error('触发参数无效');
    const sign=edge==='rise'?1:-1,y=source==='A'?data.a:data.b;
    let armed=false;
    const events=[];
    for(let i=1;i<y.length;i++){
      const p=sign*(y[i-1]-level),q=sign*(y[i]-level);
      if(p<=-hysteresis)armed=true;
      if(armed && ((p<0&&q>=0)||(i===1&&p===0&&q>0))){
        const frac=-p/(q-p);
        events.push({index:i-1+frac,timeS:data.t[i-1]+frac*(data.t[i]-data.t[i-1])});
        armed=false;
      }
    }
    return {source,edge,level,hysteresis,events};
  }
  function analyze(data,options={}){
    const {n,dt,fs,jitter,gridErrorSamples}=check(data);
    const window=options.window??'hann',nfft=2**Math.ceil(Math.log2(n)),df=fs/nfft;
    const w=weights(n,window);
    const A=channel(data.a,w,nfft,fs),B=channel(data.b,w,nfft,fs);
    const reasons=[];
    for(const [name,ch] of [['A',A],['B',B]]) for(const code of ch.summary.reasons) reasons.push(name+'_'+code);
    const fa=A.summary.frequencyHz,fb=B.summary.frequencyHz;
    let phase=null,driftDeg=null;
    if(fa!=null&&fb!=null && Math.abs(fa-fb)>0.05*fs/n)reasons.push('FREQUENCY_MISMATCH');
    if(!reasons.length){
      const hz=(fa+fb)/2;
      function delta(a,b){
        const ma=fit(a,hz,fs),mb=fit(b,hz,fs);
        if(!ma||!mb||ma.score<0.75||mb.score<0.75)return null;
        return wrap(mb.phase-ma.phase);
      }
      const mid=Math.floor(n/2);
      const full=delta(A.st,B.st);
      const first=delta(stats(data.a,0,mid),stats(data.b,0,mid));
      const last=delta(stats(data.a,mid),stats(data.b,mid));
      if(first!=null&&last!=null)driftDeg=Math.abs(wrap(last-first));
      if(full==null||driftDeg==null||driftDeg>Math.min(10,360*hz/fs))reasons.push('PHASE_UNSTABLE');
      else {
        const deg=Math.abs(full)<1e-8?0:Math.abs(Math.abs(full)-180)<1e-7?-180:full;
        const delayS=-deg/(360*hz);
        phase={referenceHz:hz,deltaDeg:deg,delayS,delaySamples:delayS*fs};
      }
    }
    const tr=trigger(data,options.trigger);
    const summary={n,fs,dt,nfft,binHz:df,recordBinHz:fs/n,jitter,gridErrorSamples,window,
      a:A.summary,b:B.summary,phase,driftDeg,reasons,confidence:phase?'ok':'insufficient',
      trigger:{source:tr.source,edge:tr.edge,level:tr.level,hysteresis:tr.hysteresis,count:tr.events.length,
        first:tr.events[0]??null,found:tr.events.length>0}};
    return {summary,spectrum:{a:A.spectrum,b:B.spectrum},events:tr.events};
  }
  const api={analyze,fft,trigger,check,weights,windows,wrap};
  if(typeof module==='undefined')root.SignalSpectrum=api;
  else module.exports=api;
})(globalThis);
