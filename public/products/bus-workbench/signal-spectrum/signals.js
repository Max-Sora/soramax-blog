(function(root){
  'use strict';
  const S=typeof module==='undefined'?root.SignalSpectrum:require('./spectrum.js');
  const scales={s:1,ms:1e-3,us:1e-6,ns:1e-9,ps:1e-12,'秒':1,'毫秒':1e-3,'微秒':1e-6,'纳秒':1e-9};
  function unit(text,header=false) {
    const raw=text.trim();
    const wrapped=raw.match(/^\(\s*([^\s()[\]]+)\s*\)$/u)??raw.match(/^\[\s*([^\s()[\]]+)\s*\]$/u);
    const token=(wrapped?.[1]??(header?raw.replace(/^[_/]\s*/,''):raw)).replace(/[µμ]/g,'u');
    if(!Object.hasOwn(scales,token))throw Error('时间单位无效 · '+text);
    return scales[token];
  }
  function voltageLabel(label){
    // Only a bare channel identifier (implicit V) or one explicit V annotation.
    // Never strip a trailing V and let an unrecognised prefix become part of the name.
    const match=label.match(/^([\p{L}\p{N}.-]+)(?:\s*(?:\[\s*V\s*\]|\(\s*V\s*\)|[/_]\s*V)|\s+V)?$/u);
    if(!match || /(?:[fpnuµμmkKMG]V|毫伏|微伏|千伏)$/iu.test(match[1]))
      throw Error('通道须统一换算为 V，无法识别或不支持的列名及单位 · '+label);
  }
  function fields(text,sep,line){
    const cells=[];
    let quoted=false,closed=false,value='';
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){
        if(c!=='"')value+=c;
        else if(text[i+1]==='"'){value+='"';i++;}
        else {quoted=false;closed=true;}
      }else if(c===sep){cells.push(value.trim());value='';closed=false;}
      else if(c==='"'&&!value.trim()&&!closed)quoted=true;
      else if(c==='"'||(closed&&c.trim()))throw Error('第 '+line+' 行引号错误');
      else value+=c;
    }
    if(quoted)throw Error('第 '+line+' 行引号未闭合');
    return cells.concat(value.trim());
  }
  const numeric=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  function parseCSV(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    const sep=lines[0].replace(/"(?:[^"]|"")*"/g,'').match(/[,;\t]/)?.[0];
    if(!sep)throw Error('请提供带表头的双通道 CSV');
    const head=fields(lines[0],sep,1);
    const time=head.map(h=>h.match(/^(?:timestamp|time|horizontal|x|t|时间)(?=$|[\s_(/\[])(.*)$/i));
    const it=time.findIndex(Boolean);
    if(it<0||time.filter(Boolean).length!==1||head.some(h=>!h)||new Set(head).size!==head.length)
      throw Error('需要唯一时间列和不重复的通道名');
    const cols=head.flatMap((h,i)=>i===it||/^(index|sample|#|序号)$/i.test(h)?[]:[i]);
    if(cols.length!==2)throw Error('请选择恰好两个同步电压列，按文件从左到右为 A、B');
    const labels=cols.map(i=>head[i]);
    labels.forEach(voltageLabel);
    let scale=time[it][1].trim()?unit(time[it][1],true):null;
    const t=[],a=[],b=[];
    for(let i=1;i<lines.length;i++){
      if(!lines[i].trim())continue;
      const f=fields(lines[i],sep,i+1);
      const fail=why=>{throw Error('第 '+(i+1)+' 行 · '+why);};
      if(f.length!==head.length)fail('列数错误');
      if(i===1&&!numeric.test(f[it])){
        const rowScale=unit(f[it]);
        if(scale && scale!==rowScale)fail('时间单位冲突');
        if(cols.some(c=>f[c] && f[c]!=='V'))fail('电压单位须为 V');
        scale=rowScale;continue;
      }
      if(!scale)fail('必须提供时间单位，例如 Time (s)');
      const values=[it,...cols].map(c=>f[c]);
      if(!values.every(x=>numeric.test(x)&&Number.isFinite(+x)))fail('需要三个有限数值');
      const stamp=+values[0]*scale;
      if(t.length&&stamp<=t.at(-1))fail('时间必须严格递增');
      t.push(stamp);a.push(+values[1]);b.push(+values[2]);
      if(t.length>65536)fail('超过 65536 点');
    }
    const data={t,a,b,labels};
    S.check(data);
    return data;
  }
  function synth({n=1024,fs=48000,hz=1234.5,hzB=hz,phase=-60,ampA=1.2,ampB=0.8,
      dcA=0.12,dcB=-0.08,noise=0,startS=0,seed=404}={}){
    if(!Number.isInteger(n)||n<32||n>65536||![fs,hz,hzB,phase,ampA,ampB,dcA,dcB,noise,startS].every(Number.isFinite)||
       fs<=0||Math.min(hz,hzB)<=0||Math.max(hz,hzB)>=fs/2||Math.min(ampA,ampB,noise)<0)
      throw Error('请检查样点数、幅值与频率。两路频率必须在 0 与采样率一半之间。');
    const random=()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return noise*(2*seed/4294967296-1);
    };
    const t=[],a=[],b=[];
    for(let i=0;i<n;i++){
      t.push(startS+i/fs);
      a.push(dcA+ampA*Math.sin(2*Math.PI*(hz*i/fs+0.037))+random());
      b.push(dcB+ampB*Math.sin(2*Math.PI*(hzB*i/fs+0.037+phase/360))+random());
    }
    return {t,a,b,labels:['CH1 (V)','CH2 (V)']};
  }
  function samplesCSV(data){
    return 'Time (s),CH1 (V),CH2 (V)\n'+Array.from(data.t,(t,i)=>[t,data.a[i],data.b[i]].join(',')).join('\n')+'\n';
  }
  function spectrumCSV(result){
    const {a,b}=result.spectrum;
    return 'bin,frequency_Hz,A_peak_V,B_peak_V\n'+Array.from(a,(amp,i)=>[i,i*result.summary.binHz,amp,b[i]].join(',')).join('\n')+'\n';
  }
  function triggersCSV(result){
    return 'event,sample_index,time_s\n'+result.events.map((e,i)=>[i+1,e.index,e.timeS].join(',')+'\n').join('');
  }
  const api={parseCSV,synth,samplesCSV,spectrumCSV,triggersCSV};
  if(typeof module==='undefined')root.SignalIO=api;
  else module.exports=api;
})(globalThis);
