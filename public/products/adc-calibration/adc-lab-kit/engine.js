'use strict';
globalThis.ADCKit=(()=>{
  const limit=2097152;
  const check=(ok,msg)=>{if(!ok)throw new Error(msg);};
  const number=x=>Number.isFinite(x)&&Math.abs(x)<=1e12;
  const exact=(r,names)=>r&&typeof r==='object'&&Object.keys(r).length===names.length&&names.every(k=>Object.hasOwn(r,k));
  const rnd=(x,p=6)=>+x.toFixed(p);
  const fold=(hz,fs)=>{const m=hz%fs;return Math.min(m,fs-m);};
  function validate(r){
    check(exact(r,['schema','evidence','bits','fs_hz','tone_hz','codes'])&&r.schema==='adc-codes/1'&&r.evidence==='synthetic','Expected synthetic adc-codes/1');
    const {bits,fs_hz:fs,tone_hz:t,codes}=r;
    check(Number.isInteger(bits)&&bits>=2&&bits<=24,'Expected 2–24 bits');
    check(number(fs)&&fs>=1&&fs<=1e9&&number(t)&&t>0&&t<=1000*fs,'Invalid frequency');
    check(Array.isArray(codes)&&codes.length>=128&&codes.length<=16384&&!(codes.length&(codes.length-1)),'Use 128–16384 samples in a power of two');
    check(codes.every(c=>Number.isInteger(c)&&c>=0&&c<2**bits),'Unsigned integer codes only');
    return r;
  }
  function amplitudes(x,coherent){
    const n=x.length,im=new Float64Array(n);
    let scale=0;
    for(let i=0;i<n;i++){
      const w=coherent?1:0.5-0.5*Math.cos(2*Math.PI*i/n);
      scale+=w;x[i]*=w;
    }
    for(let i=1,j=0;i<n;i++){
      let m=n>>1;
      while(j&m){j^=m;m>>=1;}
      j^=m;
      if(i<j)[x[i],x[j]]=[x[j],x[i]];
    }
    for(let m=2;m<=n;m*=2){
      for(let k=0;k<m/2;k++){
        const a=2*Math.PI*k/m,c=Math.cos(a),s=-Math.sin(a);
        for(let i=k;i<n;i+=m){
          const j=i+m/2,u=x[j]*c-im[j]*s,v=x[j]*s+im[j]*c;
          x[j]=x[i]-u;im[j]=im[i]-v;x[i]+=u;im[i]+=v;
        }
      }
    }
    return x.slice(0,n/2+1).map((v,i)=>Math.hypot(v,im[i])/scale*(i===0||i===n/2?1:2));
  }
  const ratio=(p,q)=>p>1e-18&&q>1e-18?rnd(10*Math.log10(p/q)):null;
  const sum=a=>a.reduce((s,v)=>s+v,0);
  function analyze(record){
    const {codes,bits,fs_hz:fs,tone_hz:t}=validate(record);
    const n=codes.length,half=2**(bits-1),mean=sum(codes)/n,bin_hz=fs/n;
    const folded_hz=fold(t,fs),cycles=folded_hz/bin_hz,k=Math.round(cycles),coherent=Math.abs(cycles-k)<=1e-8;
    const amp=amplitudes(codes.map(v=>(v-mean)/half),coherent);
    const p=amp.map((a,i)=>a*a/(i===0||i===n/2?1:2));
    let peak=1;
    for(let i=2;i<p.length;i++)if(p[i]>p[peak])peak=i;
    const rails=codes.filter(c=>c===0||c===2*half-1).length;
    const harmonics_hz=[2,3,4,5].map(h=>fold(t*h,fs));
    const bins=harmonics_hz.map(h=>Math.round(h/bin_hz));
    const warnings=[];
    if(t>fs/2)warnings.push('alias');
    if(rails)warnings.push('rail_contact');
    if(!coherent)warnings.push('off_grid');
    if(k===0||k===n/2)warnings.push('dc_or_nyquist');
    if(p[peak]<=1e-18)warnings.push('no_ac');
    else if(coherent&&p[k]<p[peak]*(1-1e-10))warnings.push('tone_mismatch');
    const metrics={snr_db:null,sinad_db:null,thd_dbc:null,sfdr_dbc:null,enob_bits:null};
    if(!warnings.some(w=>['off_grid','dc_or_nyquist','no_ac','tone_mismatch'].includes(w))){
      const signal=p[k],rest=p.filter((_,i)=>i&&i!==k);
      metrics.sinad_db=ratio(signal,sum(rest));
      metrics.sfdr_dbc=ratio(signal,Math.max(...rest));
      if(metrics.sinad_db!==null&&!rails)metrics.enob_bits=rnd((metrics.sinad_db-1.76)/6.02);
      if(new Set([0,k,n/2,...bins]).size!==7)warnings.push('harmonic_collision');
      else{
        metrics.thd_dbc=ratio(sum(bins.map(i=>p[i])),signal);
        metrics.snr_db=ratio(signal,sum(p.filter((_,i)=>![0,k,...bins].includes(i))));
      }
    }
    return {n,bin_hz,folded_hz,cycles,peak_bin:p[peak]>1e-18?peak:null,dc_codes:mean-half,rails,
      window:coherent?'rectangular':'periodic_hann',harmonics_hz,warnings,metrics,
      dbfs:amp.map(a=>rnd(20*Math.log10(Math.max(a,1e-9)),5))};
  }
  const report=record=>({schema:'adc-report/1',record:structuredClone(record),analysis:analyze(record)});
  function equal(x,y){
    if(number(x)&&number(y))return Math.abs(x-y)<=0.00002;
    if(Array.isArray(x))return Array.isArray(y)&&x.length===y.length&&x.every((v,i)=>equal(v,y[i]));
    if(x&&typeof x==='object')return exact(y,Object.keys(x))&&Object.keys(x).every(k=>equal(x[k],y[k]));
    return x===y;
  }
  function parse(text){
    check(typeof text==='string'&&new TextEncoder().encode(text).length<=limit,'Use UTF-8 files under 2 MiB');
    const s=text.trim();
    if(s.startsWith('{')){
      let obj;
      try{obj=JSON.parse(s);}catch{throw new Error('Invalid JSON');}
      if(obj.schema==='adc-report/1'){
        check(equal(report(obj.record),obj),'Report failed recalculation');
        return obj.record;
      }
      return validate(obj);
    }
    const [head,...rows]=s.split(/\r?\n/);
    check(head==='bits,fs_hz,tone_hz,code'&&rows.length>=128&&rows.length<=16384,'Expected bits,fs_hz,tone_hz,code CSV');
    const meta=rows[0].split(',').slice(0,3);
    check(/^\d+$/.test(meta[0])&&meta.every(x=>/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(x)),'Invalid CSV metadata');
    const codes=rows.map(r=>{
      const fields=r.split(',');
      check(fields.length===4&&meta.every((x,i)=>fields[i]===x)&&/^\d+$/.test(fields[3]),'CSV metadata changed or invalid code');
      return +fields[3];
    });
    return validate({schema:'adc-codes/1',evidence:'synthetic',bits:+meta[0],fs_hz:+meta[1],tone_hz:+meta[2],codes});
  }
  function codeCSV(record){
    const {bits,fs_hz,tone_hz,codes}=validate(record);
    return 'bits,fs_hz,tone_hz,code\n'+codes.map(c=>[bits,fs_hz,tone_hz,c].join(',')).join('\n')+'\n';
  }
  function spectrumCSV(record){
    const a=analyze(record);
    return 'bin,hz,peak_dbfs\n'+a.dbfs.map((v,i)=>[i,i*a.bin_hz,v].join(',')).join('\n')+'\n';
  }
  return {validate,parse,analyze,report,codeCSV,spectrumCSV,fold,limit};
})();
