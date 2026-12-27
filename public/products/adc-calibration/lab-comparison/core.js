// No DOM, storage or network. The adapter accepts the sibling lab's public API.
globalThis.createLabComparison = function createLabComparison(api) {
  'use strict';
  const ids=['corners','bias12','tolerance'];
  const spec={
    ripple:{name:'Ripple bound',unit:'mVpp',limit:0.25,source:'corners'},
    bias:{name:'ADC − DMM',unit:'mV',limit:1,source:'bias12'},
    input:{name:'Input RL',unit:'dB',limit:0.5,source:'tolerance'},
    output:{name:'Output RL',unit:'dB',limit:0.5,source:'tolerance'}
  };
  const schema='lab-diff/1', maxBytes=2*1024*1024;
  const check=(ok,msg)=>{if(!ok) throw new Error(msg);};
  const finite=n=>typeof n==='number' && Number.isFinite(n);
  const object=x=>x!==null && typeof x==='object' && !Array.isArray(x);
  const exact=(x,keys)=>object(x) && Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
  const close=(x,y)=>Math.abs(x-y)<=1e-10;
  const clean=n=>Number(n.toFixed(10));
  const format=n=>n===null?'—':String(n!==0&&Math.abs(n)<1e-6?n:+n.toFixed(6));
  function normalize(metric,value,unit){
    check(Object.hasOwn(spec,metric) && finite(value) && typeof unit==='string','Invalid metric or number.');
    let n;
    if(metric==='ripple' || metric==='bias'){
      const suffix=metric==='ripple'?'Vpp':'V';
      const scales={['m'+suffix]:1,[suffix]:1000,['u'+suffix]:0.001,['µ'+suffix]:0.001,['μ'+suffix]:0.001};
      check(Object.hasOwn(scales,unit),'Expected a compatible voltage unit.');
      n=value*scales[unit];
      if(metric==='ripple') check(n>=0,'Negative ripple bound.');
    } else {
      check(unit==='dB' || unit==='magnitude','Expected dB or magnitude.');
      if(unit==='magnitude') check(value>0 && value<=1,'Reflection magnitude must be in (0, 1].');
      n=unit==='magnitude'?-20*Math.log10(value):value;
    }
    check(finite(n) && Math.abs(n)<=1e6,'Value outside the supported range.');
    return clean(n);
  }
  function projection(data,sources,revision=1){
    const rows=[];
    const add=(metric,key,value)=>rows.push({metric,key,value,unit:spec[metric].unit});
    for(const r of data.corners) add('ripple',[r.variant,r.vin,r.load,r.tol,r.esr].join('/'),r.bound);
    for(const r of data.bias12.pairs){
      check(finite(r.adc)&&finite(r.dmm)&&finite(r.delta)&&close((r.adc-r.dmm)*1000,r.delta),'Inconsistent paired voltage.');
      add('bias',[r.group,r.load,r.sample].join('/'),r.delta);
    }
    for(const c of data.tolerance){
      for(const p of c.points){
        const key=c.offsets.join('/')+'/'+p.mhz;
        add('input',key,p.input); add('output',key,p.output);
      }
    }
    const hashes=Object.fromEntries(ids.map(id=>[id,sources[id].sha256]));
    return {schema,revision,evidence:'derived',sources:hashes,rows};
  }
  // Reuse the authoritative grid and checks, including DCM, the fit partition and RF bands.
  const datasets={}, sources={};
  for(const id of ids){
    datasets[id]=api.read(id);
    api.analyze(id,datasets[id]);
    sources[id]=api.source(id);
  }
  const reference=projection(datasets,sources);
  const grid=new Map();
  for(const {metric,key} of reference.rows){
    const id=metric+':'+key, fields=key.split('/');
    const isRF=metric==='input'||metric==='output';
    const screened=!isRF || (+fields[4]>=1700 && +fields[4]<=2000);
    const group=!screened?null:metric==='ripple'?id:metric+':'+fields.slice(0,-1).join('/');
    grid.set(id,{id,metric,key,group});
  }
  check(grid.size===1480,'Unexpected sibling experiment grid.');
  function index(snapshot){
    check(exact(snapshot,['schema','revision','evidence','sources','rows'])&&snapshot.schema===schema,'Expected lab-diff/1 JSON.');
    check(Number.isSafeInteger(snapshot.revision)&&snapshot.revision>=0,'Revision must be a non-negative integer.');
    check(['simulation','derived'].includes(snapshot.evidence),'Expected derived or simulation evidence.');
    check(exact(snapshot.sources,ids)&&ids.every(k=>typeof snapshot.sources[k]==='string'&&/^[0-9a-f]{64}$/.test(snapshot.sources[k])),'Three SHA-256 source identifiers required.');
    check(Array.isArray(snapshot.rows)&&snapshot.rows.length<=5000,'Expected an array of up to 5,000 rows.');
    const map=new Map();
    for(const [i,r] of snapshot.rows.entries()){
      const hint='Row '+(i+1)+'. ';
      check(exact(r,['metric','key','value','unit'])&&typeof r.metric==='string'&&typeof r.key==='string',hint+'Invalid record.');
      const id=r.metric+':'+r.key;
      check(grid.has(id)&&grid.get(id).metric===r.metric,hint+'Coordinate outside the reference grid.');
      let normalized;
      try{normalized=normalize(r.metric,r.value,r.unit);}catch(err){throw new Error(hint+err.message);}
      if(!map.has(id)) map.set(id,[]);
      map.get(id).push({row:i+1,value:r.value,unit:r.unit,normalized});
    }
    return map;
  }
  function decode(text){
    check(typeof text==='string'&&new TextEncoder().encode(text).length<=maxBytes,'Expected a local file up to 2 MiB.');
    let s=text.replace(/^\uFEFF/,'').trim();
    // Accept the exact sibling assignment as inert JSON. Never run imported scripts.
    const wrapped=s.match(/^globalThis\.LabSnapshot\s*=\s*([\s\S]+);$/);
    let snap;
    try{snap=JSON.parse(wrapped?wrapped[1]:s);}catch{throw new Error('Invalid JSON or unsupported lab snapshot.');}
    return snap;
  }
  function project(snap){
    if(exact(snap,['manifest','data'])){
      try {
        check(snap.manifest.schema===1,'Unknown source schema.');
        snap=projection(snap.data,snap.manifest.sources,0);
      }catch{throw new Error('Incomplete lab schema or inconsistent ADC pair.');}
    }
    index(snap);
    return snap;
  }
  const parse=text=>project(decode(text));
  const baseline=()=>structuredClone(reference);
  function regression(){
    const s=baseline();
    s.revision=2;
    s.evidence='simulation';
    const pick=(metric,key)=>s.rows.find(r=>r.metric===metric&&r.key===key);
    pick('ripple','B/13.2/1/-20/8').value+=0.65;
    const converted=pick('ripple','A/12/1/0/4');
    converted.value/=1000; converted.unit='Vpp';
    for(let i=1;i<=5;i++){
      const r=pick('bias','B-2/0.5/'+i);
      r.value=(r.value+6)/1000; r.unit='V';
    }
    pick('input','-5/5/-5/-5/1700').value=9.8;
    pick('input','-5/-5/-5/-5/1700').value=10.2;
    const ratio=pick('output','0/0/0/0/1900');
    ratio.value=10**(-ratio.value/20); ratio.unit='magnitude';
    const missing=pick('output','0/0/0/0/1800');
    s.rows=s.rows.filter(r=>r!==missing);
    s.rows.push({...pick('bias','C-1/1/4')});
    return s;
  }
  const defaults=()=>Object.fromEntries(Object.entries(spec).map(([k,v])=>[k,v.limit]));
  function thresholds(limits,overrides){
    check(object(limits)&&object(overrides),'Invalid threshold options.');
    for(const [key,v] of Object.entries(limits)) check(Object.hasOwn(spec,key)&&finite(v)&&v>=0&&v<=1e6,'Invalid metric threshold.');
    for(const [key,v] of Object.entries(overrides)) check(grid.has(key)&&finite(v)&&v>=0&&v<=1e6,'Invalid point threshold.');
    return {...defaults(),...limits};
  }
  function verdict(metric,points,side){
    const values=points.map(p=>p[side].length===1?p[side][0].normalized:null);
    if(values.includes(null)) return {state:'unknown',value:null,drivers:[]};
    const bias=metric==='bias';
    const value=clean(bias?values.reduce((s,v)=>s+v,0)/values.length:Math.min(...values));
    const pass=bias?Math.abs(value)<=5:metric==='ripple'?value<=16:value>=10;
    return {state:pass?'pass':'fail',value,drivers:points.filter((p,i)=>bias||values[i]===value).map(p=>p.id)};
  }
  const meta=s=>({revision:s.revision,evidence:s.evidence,sources:{...s.sources},records:s.rows.length});
  function compare(a,b,{limits={},overrides={}}={}){
    const applied=thresholds(limits,overrides);
    const left=index(a), right=index(b), groups=new Map(), points=[];
    const counts={expected:grid.size,matched:0,missingA:0,missingB:0,duplicateA:0,duplicateB:0,
      unresolved:0,exceeded:0,regressions:0,recoveries:0,unknown:0};
    for(const point of grid.values()){
      const {id,metric,group}=point;
      const A=left.get(id)||[],B=right.get(id)||[];
      const issues=[];
      for(const [k,rows] of [['A',A],['B',B]]){
        const issue=!rows.length?'missing'+k:rows.length>1?'duplicate'+k:null;
        if(issue){issues.push(issue);counts[issue]++;}
      }
      const limit=Object.hasOwn(overrides,id)?overrides[id]:applied[metric];
      const delta=issues.length?null:clean(B[0].normalized-A[0].normalized);
      const exceeded=delta!==null && Math.abs(delta)>limit+1e-10;
      counts[issues.length?'unresolved':'matched']++;
      if(exceeded) counts.exceeded++;
      const p={...point,A,B,issues,delta,limit,exceeded,unit:spec[metric].unit,change:'outside'};
      points.push(p);
      if(group){
        if(!groups.has(group)) groups.set(group,[]);
        groups.get(group).push(p);
      }
    }
    const conclusions=[];
    for(const [id,rows] of groups){
      const metric=rows[0].metric;
      const A=verdict(metric,rows,'A'),B=verdict(metric,rows,'B');
      const change=[A.state,B.state].includes('unknown')?'unknown':A.state===B.state?'stable':B.state==='fail'?'regressions':'recoveries';
      if(Object.hasOwn(counts,change)) counts[change]++;
      for(const p of rows) p.change=change;
      conclusions.push({id,metric,A,B,change,points:rows.map(p=>p.id)});
    }
    const changedSources=ids.filter(id=>a.sources[id]!==b.sources[id]);
    return {schema:'lab-review/1',localSources:structuredClone(sources),A:meta(a),B:meta(b),changedSources,limits:applied,overrides:{...overrides},
      screens:{ripple:'≤ 16 mVpp per corner (illustrative)',bias:'|mean| ≤ 5 mV per group and load',input:'minimum ≥ 10 dB at 1700–2000 MHz',output:'minimum ≥ 10 dB at 1700–2000 MHz'},
      counts,points,conclusions};
  }

  const serialize=s=>JSON.stringify(s)+'\n';
  async function digest(bytes){
    if(!globalThis.crypto?.subtle) return null;
    const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  }
  async function inspect(input){
    const bytes=typeof input==='string'?new TextEncoder().encode(input):input;
    check(bytes instanceof Uint8Array && bytes.length<=maxBytes,'Use a UTF-8 snapshot up to 2 MiB.');
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    const raw=decode(text), snapshot=project(raw);
    let excerpt='not supplied';
    if(raw.manifest?.excerptSha256){
      const actual=await digest(new TextEncoder().encode(JSON.stringify(raw.data)));
      excerpt=actual===null?'unavailable':actual===raw.manifest.excerptSha256?'matches':'mismatch';
    }
    const known=text===serialize(reference)?'bundled baseline':text===serialize(regression())?'bundled simulation':'external';
    const sha256=await digest(bytes);
    const differs=ids.filter(id=>snapshot.sources[id]!==reference.sources[id]);
    return {snapshot,trace:{sha256,known,differs,excerpt}};
  }
  async function audit(left,right,options){
    const [a,b]=await Promise.all([inspect(left),inspect(right)]);
    const report=compare(a.snapshot,b.snapshot,options);
    report.A.trace=a.trace;
    report.B.trace=b.trace;
    return report;
  }
  function csv(report){
    const lines=[['id','unit','A','B','B_minus_A','absolute_limit','exceeded','issues','screen','change','A_rows','B_rows','A_file_sha256','B_file_sha256']];
    for(const p of report.points){
      const val=side=>p[side].length===1?p[side][0].normalized:'';
      const refs=side=>p[side].map(r=>'#'+r.row).join('|');
      lines.push([p.id,p.unit,val('A'),val('B'),p.delta,p.limit,p.delta===null?'':p.exceeded,p.issues.join('|'),p.group,p.change,
        refs('A'),refs('B'),report.A.trace?.sha256,report.B.trace?.sha256]);
    }
    return lines.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  function summary(report){
    const c=report.counts;
    const lines=['Lab comparison · A → B',...['A','B'].map(k=>{
      const s=report[k];
      return k+' · r'+s.revision+' · '+s.evidence+' · SHA-256 '+(s.trace?.sha256||'unavailable');
    }),`${c.matched}/${c.expected} uniquely paired · ${c.exceeded} over drift limits · ${c.unresolved} unresolved keys`,
    `${c.regressions} pass → fail · ${c.recoveries} fail → pass · ${c.unknown} incomplete screens`];
    for(const side of ['A','B']){
      const t=report[side].trace;
      if(t?.differs.length) lines.push(side+' · declared hashes differ from this lab for '+t.differs.join(', '));
      if(t?.excerpt && t.excerpt!=='not supplied') lines.push(side+' · embedded excerpt digest '+t.excerpt);
    }
    for(const g of report.conclusions.filter(g=>g.change!=='stable')){
      lines.push(`${g.id} | ${g.A.state} ${format(g.A.value)} → ${g.B.state} ${format(g.B.value)} ${spec[g.metric].unit}`);
    }
    for(const p of report.points.filter(p=>p.issues.length)) lines.push(p.id+' | '+p.issues.join(', '));
    return lines.join('\n')+'\n';
  }
  return {spec,maxBytes,defaults,baseline,regression,normalize,parse,serialize,inspect,compare,audit,csv,summary,format};
};
