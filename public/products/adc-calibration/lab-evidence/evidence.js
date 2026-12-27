'use strict';
// Both the offline page and api.mjs bind this factory to the original lab.
globalThis.createEvidence=function createEvidence(lab,book,{now=Date.now}={}){

  const experiments=['corners','bias12','tolerance'];
  const modes=['pitch','deep','followup'], languages=['en','zh'];
  // Reviewed alongside the scripts. Refresh only after a human narrative review.
  const pins={
    data:'2e1dda760e3584035ef143251e8d6ecc8413e061e09a8d02ba4689d907903d57',
    sources:'2691897a8759061afdcfbb1011012f2d4bca7cf9239ff4315f562782bd2a427c',
    results:'a8c4d7ffe607cfd2c80dff756a6fba916436c08179720d306108279d1a023400'
  };
  const ttl=15*60*1000;
  let ticket=0, live=null;
  function fail(reason){throw new Error(reason);}
  function invalidate(){live=null;ticket++;}
  async function hash(text){
    if(!globalThis.crypto?.subtle) fail('DIGEST_UNAVAILABLE');
    const buffer=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buffer),n=>n.toString(16).padStart(2,'0')).join('');
  }
  function read(){
    const data=Object.fromEntries(experiments.map(k=>[k,lab.read(k)]));
    const sources=experiments.map(k=>lab.source(k));
    const results=experiments.map(k=>lab.analyze(k,data[k]));
    return {data,sources,results};
  }
  function pack(s){
    return [JSON.stringify(s.data),JSON.stringify(s.sources),
      JSON.stringify(s.results,(_,v)=>typeof v==='number'?+v.toFixed(9):v)];
  }
  function current(){
    if(!live)return false;
    try{
      const t=now();
      if(Number.isFinite(t)&&t>=live.last&&t<live.until&&pack(read()).every((x,i)=>x===live.lock[i])){
        live.last=t;return true;
      }
    }catch{}
    invalidate();return false;
  }
  function requireFresh(){
    if(!current())fail('STALE_INPUT');
    return live;
  }
  async function verify(){
    invalidate();
    const token=ticket;
    const material=read(), lock=pack(material);
    const signatures=await Promise.all(lock.map(hash));
    if(token!==ticket)fail('SUPERSEDED');
    if(!signatures.every((v,i)=>v===Object.values(pins)[i]))fail('UNREVIEWED_INPUT');
    const checked=now();
    live={...material,lock,checked,last:checked,until:checked+ttl};
    requireFresh();
    return {checked,until:live.until,excerptSha256:pins.data};
  }
  function claimSet(id,lang,state){
    const tr=(en,zh)=>lang==='zh'?zh:en;
    const rows=state.data[id], result=state.results[experiments.indexOf(id)];
    const claims={};
    function put(key,label,value,unit,digits,formula,inputs,plus=false){
      if(!Number.isFinite(value))fail('INVALID_CLAIM');
      const text=(plus&&value>0?'+':'')+value.toFixed(digits)+(unit?' '+unit:'');
      claims[key]={label,text,value,unit,formula,inputs};
    }
    if(id==='corners'){
      const r=result.worst.find(r=>r.load===1), m=lab.ripple(r);
      const at=`corners[${rows.indexOf(r)}]`;
      const grid=tr('All combinations in corners','corners 的全部组合');
      const list=rows.filter(x=>x.mode==='DCM');
      const axes=['variant','vin','load','tol','esr'].map(k=>new Set(rows.map(r=>r[k])).size);
      put('count',tr('Grid size','角点总数'),rows.length,'',0,axes.join(' × ')+' = count(corners)',grid);
      put('dcm',tr('Discontinuous cases','断续导通角点'),result.discontinuous,'',0,'count(load < boundary)',`corners[*] · ${list.length} DCM`);
      put('vin',tr('Input voltage','输入电压'),r.vin,'V',1,'vin',at);
      put('l',tr('Inductance','电感'),r.l,'µH',0,`${r.l/(1+r.tol/100)} × (1 + ${r.tol}/100) µH`,at);
      put('esr',tr('Series resistance','串联电阻'),r.esr,'mΩ',0,'esr',at);
      put('c',tr('Effective capacitance','有效电容'),r.c,'µF',0,'c',at);
      put('freq',tr('Switching frequency','开关频率'),r.hz/1000,'kHz',0,`${r.hz} Hz ÷ 1000`,at);
      put('current',tr('Inductor current swing','电感电流峰峰值'),m.current,'App',4,
        `5 × (1 − 5/${r.vin}) ÷ (${r.l}e−6 × ${r.hz})`,at+' · CCM · Vout = 5 V');
      const terms=`ΔI = ${m.current.toFixed(9)} App · f = ${r.hz} Hz · C = ${r.c} µF · ESR = ${r.esr} mΩ`;
      put('capTerm',tr('Capacitor contribution','电容项'),m.cap,'mV',4,'1000 × ΔI ÷ (8 × f × C[F])',at+' · '+terms);
      put('esrTerm',tr('ESR contribution','电阻项'),m.esr,'mV',4,'ΔI × ESR[mΩ]',at+' · '+terms);
      put('peak',tr('Largest ripple bound','最大纹波上界'),result.peak,'mVpp',4,
        `max(ripple(row).total) = ${m.cap.toFixed(8)} + ${m.esr.toFixed(8)} mV`,
        'corners[*] → '+result.worst.map(x=>`corners[${rows.indexOf(x)}] · ${x.load} A`).join(' / '));
      for(const [i,x] of result.worst.entries())put('load'+i,tr('Tied load','并列负载'),x.load,'A',i?0:1,
        'load at max(ripple(row).total)',`corners[${rows.indexOf(x)}]`);
    }else if(id==='bias12'){
      const pairs=rows.pairs.filter(x=>x.group==='A-1'), a=result.results['A-1'];
      const src='bias12.pairs · group = A-1';
      const [u,v,h]=rows.calibration,cal='bias12.calibration · fit';
      put('count',tr('Synthetic pairs','合成读数对数'),rows.pairs.length,'',0,'count(pairs)','bias12.pairs[*]');
      put('pairs',tr('First run','首次读数'),pairs.length,'',0,'count(group = A-1)',src);
      put('r',tr('Pearson correlation','皮尔逊相关系数'),a.r,'',0,'Σ(x−x̄)(y−ȳ) ÷ √[Σ(x−x̄)² × Σ(y−ȳ)²]',src+' · x = DMM, y = ADC');
      put('delta',tr('First pair','首对电压差'),a.d[0],'mV',1,
        `1000 × (${pairs[0].adc} − ${pairs[0].dmm})`,'bias12.pairs[0] · V',true);
      put('bias',tr('Mean paired bias','平均配对偏差'),a.bias,'mV',0,'mean(1000 × (ADC − DMM))',src+' · '+a.d.join(', ')+' mV',true);
      put('limit',tr('Load review rule','负载排查阈值'),5,'mV',0,'flag ⇔ |mean(Δ)| > 5 mV','agreement(rows).flag');
      put('flags',tr('Flagged loads','超限负载数'),a.byLoad.filter(p=>p.flag).length,'',0,
        'count(|mean(Δ)| > 5 mV)',src+' · '+a.byLoad.map(p=>p.bias+' mV').join(' / '));
      put('gain',tr('Calibration gain','校准斜率'),result.gain,'',3,
        `(${v.raw} − ${u.raw}) ÷ (${v.ref} − ${u.ref})`,cal);
      put('offset',tr('Calibration intercept','校准截距'),result.offset,'V',3,
        `${u.raw} − ${result.gain.toFixed(3)} × ${u.ref}`,cal);
      const hold='bias12.calibration[2] · holdout';
      put('ref',tr('Held-out reference','留出参考电压'),h.ref,'V',0,'ref',hold);
      put('before',tr('Before calibration','校正前偏差'),result.before,'mV',4,`1000 × (${h.raw} − ${h.ref})`,hold,true);
      put('after',tr('After calibration','校正后偏差'),result.after,'mV',4,
        `1000 × ((${h.raw} − ${result.offset.toFixed(3)}) ÷ ${result.gain.toFixed(3)} − ${h.ref})`,hold+' + '+cal,true);
    }else{
      const nominal=result.summary[0].input;
      const i=rows.findIndex(c=>c.offsets.every(x=>x===-5));
      const low=result.summary[i].input;
      const band=rows[0].points.filter(p=>p.mhz>=1700&&p.mhz<=2000).map(p=>p.mhz);
      const src='tolerance[*].points · MHz = '+band.join(', ');
      put('endpoints',tr('Endpoint combinations','端点组合数'),rows.length-1,'',0,'2⁴ = count(cases) − nominal','tolerance[1…] · Cin, Lin, Lout, R');
      put('samples',tr('In-band samples','带内样本数'),band.length,'',0,'count(1700 ≤ MHz ≤ 2000)',src);
      put('shift',tr('Component shift','元件偏移'),Math.abs(rows[i].offsets[0]),'%',0,'abs(offsets)',`tolerance[${i}] · ${rows[i].offsets.join('/')} %`);
      put('floor',tr('Return-loss screen','回波损耗筛选线'),10,'dB',0,'flag ⇔ min(RL) < 10 dB','rf(cases) · missedIn / missedOut');
      for(const port of ['input','output']){
        const mins=result.summary.slice(1).map(r=>r[port][port]);
        put(port,port==='input'?tr('Input misses','输入端未达标'):tr('Output misses','输出端未达标'),
          port==='input'?result.missedIn:result.missedOut,'',0,'count(min('+port+') < 10 dB) · '+tr('exclude nominal','排除标称'),
          src+' · '+mins.map(n=>n.toFixed(4)).join(' / ')+' dB');
      }
      for(const [name,index,point] of [['nominal',0,nominal],['low',i,low]]){
        const vals=rows[index].points.filter(p=>band.includes(p.mhz)).map(p=>p.input.toFixed(5));
        put(name,index?tr('All-low minimum','全负偏移最小值'):tr('Nominal minimum','标称最小值'),point.input,'dB',4,
          'min('+vals.join(', ')+')',`tolerance[${index}].points · ${band.join('/')} MHz`);
      }
      put('edge',tr('Worst input frequency','最差输入频点'),low.mhz,'MHz',0,'argmin(input)',`tolerance[${i}].points · ${band.join('/')} MHz`);
    }
    return claims;
  }

  function view(id,lang='en',mode='pitch'){
    if(!experiments.includes(id)||!languages.includes(lang)||!modes.includes(mode))fail('BAD_SELECTION');
    const state=requireFresh(), facts=claimSet(id,lang,state);
    const page=book[id][lang], used=new Set();
    const sections=page[mode].map(([heading,template])=>{
      const parts=template.split(/(\{[A-Za-z0-9]+\})/g).filter(Boolean).map(s=>{
        if(!s.startsWith('{')){
          if(/[0-9{}]/.test(s))fail('UNTRACED_NUMBER');
          return {text:s};
        }
        const key=s.slice(1,-1);
        if(!Object.hasOwn(facts,key))fail('MISSING_EVIDENCE');
        used.add(key);
        return {key,text:facts[key].text};
      });
      if(/[0-9{}]/.test(heading))fail('UNTRACED_NUMBER');
      return {heading,parts};
    });
    const claims=Object.fromEntries([...used].map(k=>[k,facts[k]]));
    return {id,lang,mode,title:page.title,evidence:page.evidence,sections,claims,
      sourceSha256:state.sources[experiments.indexOf(id)].sha256,excerptSha256:pins.data,
      checked:state.checked,until:state.until};
  }
  function script(v){
    const body=v.sections.map(s=>(v.mode==='pitch'?'':s.heading+'\n')+s.parts.map(p=>p.text).join('')).join('\n\n');
    return [v.title,v.evidence,body].join('\n\n');
  }
  function copy(...args){return script(view(...args));}
  function report(...args){
    const v=view(...args);
    const {id,lang,mode,evidence,claims,sourceSha256,excerptSha256,checked,until}=v;
    return {schema:'lab-evidence/1',id,lang,mode,evidence,sourceSha256,excerptSha256,
      checked,until,script:script(v),claims};
  }
  // Recreate the full allow-listed report. Submitted prose never becomes a template.
  function validate(reportInput){
    const state=requireFresh();
    if(!reportInput||!Number.isSafeInteger(reportInput.checked)||reportInput.checked>state.last||
        reportInput.until!==reportInput.checked+ttl||reportInput.until<=state.last)fail('EXPIRED_REPORT');
    const expected=report(reportInput.id,reportInput.lang,reportInput.mode);
    expected.checked=reportInput.checked;
    expected.until=reportInput.until;
    if(JSON.stringify(reportInput)!==JSON.stringify(expected))fail('REPORT_MISMATCH');
    return true;
  }
  return Object.freeze({verify,current,invalidate,view,copy,report,validate,ttl});
};
