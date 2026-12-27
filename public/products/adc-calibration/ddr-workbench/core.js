'use strict';
// Analytical replay of the two published experiments. No file or DOM dependencies.
globalThis.DDRWork = (() => {
  const cases=['baseline','lane','dq_long'];
  const data=[...Array.from({length:8},(_,i)=>'DQ'+i),'DM'];
  const strobes=['DQS_P','DQS_N'], nets=[...data,...strobes];
  const modes=['planar','via','proxy'];
  const defaults={setup_ps:80,hold_ps:80,dq_offset_ps:0,dqs_offset_ps:0,pair_offset_ps:0,
    dq_sigma_ps:18,dqs_sigma_ps:12,rho:0.6,k:3};
  const ui=1250, phase=ui/2, copper=5.592968, barrel=6.836, viaLength=1.511;
  const schema='ddr-route/1', maxBytes=131072;
  function check(ok,message){if(!ok)throw new Error(message);}
  function exact(obj,keys){
    return obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
      Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
  }
  const valid=n=>Number.isFinite(n)&&Math.abs(n)<=1e6;
  const unique=xs=>[...new Set(xs)];
  const clean=x=>Math.abs(x)<=1e-12?0:x;
  function validate(s){
    check(exact(s,['schema','revision','settings','offsets','routes'])&&s.schema===schema,'Expected a ddr-route/1 projection.');
    check(Number.isSafeInteger(s.revision)&&s.revision>=0,'Revision must be a nonnegative integer.');
    const t=s.settings;
    check(exact(t,Object.keys(defaults))&&Object.values(t).every(valid),'Incomplete or invalid settings.');
    check(t.rho>=-1&&t.rho<=1&&t.k>0&&t.k<=8&&Math.min(t.setup_ps,t.hold_ps,t.dq_sigma_ps,t.dqs_sigma_ps)>=0,'Budget out of range.');
    check(s.offsets&&typeof s.offsets==='object'&&!Array.isArray(s.offsets)&&
      Object.entries(s.offsets).every(([k,v])=>data.includes(k)&&valid(v)),'Unknown bit or invalid offset.');
    check(Array.isArray(s.routes)&&s.routes.length===nets.length,'Expected 11 paths.');
    const seen=new Set();
    for(const r of s.routes){
      check(exact(r,['net','front_mm','back_mm','vias'])&&nets.includes(r.net)&&!seen.has(r.net),'Missing, extra or duplicate net.');
      check([r.front_mm,r.back_mm].every(x=>valid(x)&&x>=0)&&r.front_mm+r.back_mm>0&&
        Number.isInteger(r.vias)&&r.vias>=0&&r.vias<=100,'Invalid geometry.');
      seen.add(r.net);
    }
    return s;
  }
  function parse(text){
    check(typeof text==='string'&&new TextEncoder().encode(text).length<=maxBytes,'Use UTF-8 JSON up to 128 KiB.');
    let s;
    try{s=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw new Error('Invalid JSON.');}
    return validate(s);
  }
  function rules(routes,net,mode){
    const field={planar:'planar_mm',via:'total_mm',proxy:'flight_ps'}[mode];
    const isS=strobes.includes(net),x=routes[net][field];
    const unit=mode==='proxy'?'ps':'mm',scale=mode==='proxy'?copper:1;
    const tests=[];
    const add=(rule,peer,actual,limit)=>tests.push({rule,peer,actual,limit,margin:clean(limit-actual),unit});
    for(const [peers,key,limit] of [[isS?strobes:data,isS?'dqs_pair_mil':'dq_group_mil',isS?5:25],[isS?data:strobes,'dq_dqs_mil',25]]){
      const skew=n=>Math.abs(x-routes[n][field]);
      const other=peers.filter(n=>n!==net).reduce((a,b)=>skew(a)>=skew(b)?a:b);
      add(key,other,skew(other),limit*0.0254*scale);
    }
    if(mode!=='proxy')add('DQLM0','absolute',x,54.6);
    const tight=tests.sort((a,b)=>a.margin-b.margin||(a.rule<b.rule?-1:1))[0];
    return {...tight,status:tight.margin<0?'FAIL':'PASS'};
  }
  function windowOf(bits){
    const left_ps=Math.max(...bits.map(b=>b.left_ps)),right_ps=Math.min(...bits.map(b=>b.right_ps));
    const signed_ps=right_ps-left_ps;
    return {left_ps,right_ps,signed_ps,width_ps:Math.max(0,signed_ps),
      center_ps:signed_ps>0?(left_ps+right_ps)/2:null,
      fixed_margin_ps:Math.min(phase-left_ps,right_ps-phase),
      opening:bits.filter(b=>left_ps-b.left_ps<0.001).map(b=>b.net),
      closing:bits.filter(b=>b.right_ps-right_ps<0.001).map(b=>b.net),
      status:signed_ps>0?'OPEN':'CLOSED'};
  }
  function analyze(s){
    validate(s);
    const routes={};
    for(const net of nets){
      const r=s.routes.find(r=>r.net===net);
      const via_mm=r.vias*viaLength,planar_mm=r.front_mm+r.back_mm;
      const flight_ps=r.front_mm*copper+r.back_mm*copper+via_mm*barrel;
      routes[net]={...r,via_mm,planar_mm,total_mm:planar_mm+via_mm,flight_ps,flight_UI:flight_ps/ui};
    }
    const worst={};
    for(const mode of modes){
      for(const n of nets)routes[n][mode]=rules(routes,n,mode);
      const net=nets.reduce((a,b)=>routes[a][mode].margin<=routes[b][mode].margin?a:b);
      worst[mode]={net,...routes[net][mode]};
    }
    const t=s.settings;
    const P=routes.DQS_P.flight_ps+t.dqs_offset_ps+t.pair_offset_ps/2;
    const N=routes.DQS_N.flight_ps+t.dqs_offset_ps-t.pair_offset_ps/2;
    const sigma_ps=Math.sqrt((t.dq_sigma_ps-t.dqs_sigma_ps)**2+2*t.dq_sigma_ps*t.dqs_sigma_ps*(1-t.rho));
    const guard_ps=t.k*sigma_ps;
    const bits=data.map(net=>{
      const flight_ps=routes[net].flight_ps,D=flight_ps+t.dq_offset_ps+(s.offsets[net]??0);
      const left_ps=D-Math.min(P,N)+t.setup_ps+guard_ps;
      const right_ps=ui+D-Math.max(P,N)-t.hold_ps-guard_ps;
      const setup_margin_ps=phase-left_ps,hold_margin_ps=right_ps-phase;
      return {net,flight_ps,relative_ps:D-(P+N)/2,dq_minus_p_ps:D-P,dq_minus_n_ps:D-N,
        left_ps,right_ps,setup_margin_ps,hold_margin_ps,margin_ps:Math.min(setup_margin_ps,hold_margin_ps),
        limiting:setup_margin_ps<=hold_margin_ps?'setup':'hold'};
    }).sort((a,b)=>a.margin_ps-b.margin_ps||(a.net<b.net?-1:1));
    let last=-Infinity,rank=0;
    for(const [i,b] of bits.entries()){
      if(b.margin_ps-last>=0.001){last=b.margin_ps;rank=i+1;}
      b.rank=rank;
    }
    const flights=nets.map(n=>routes[n].flight_ps);
    return {routes,worst,ui_ps:ui,sigma_ps,guard_ps,P,N,pair_skew_ps:Math.abs(P-N),
      route_spread_ps:Math.max(...flights)-Math.min(...flights),bits,
      byte:windowOf(bits),dq_only:windowOf(bits.filter(b=>b.net!=='DM'))};
  }
  function drivers(r,scope='byte'){
    check(['byte','dq_only'].includes(scope),'Invalid timing scope.');
    const w=r[scope], early=r.P<=r.N?'DQS_P':'DQS_N',late=r.P>=r.N?'DQS_P':'DQS_N';
    const leg=n=>r.P===r.N?strobes.slice():[n];
    return {setup:{bits:w.opening.slice(),strobe:leg(early),margin_ps:phase-w.left_ps},
      hold:{bits:w.closing.slice(),strobe:leg(late),margin_ps:w.right_ps-phase}};
  }
  function sweep(s,span=8,scope='byte'){
    validate(s);
    check(valid(span)&&span>=0&&span<=1000,'Pair sweep must be between 0 and 1000 ps.');
    const rows=[];
    for(const rho of unique([-1,0,0.6,1,s.settings.rho])){
      for(const shift of unique([-span,0,span])){
        const pair_offset_ps=s.settings.pair_offset_ps+shift;
        const r=analyze({...s,settings:{...s.settings,rho,pair_offset_ps}});
        rows.push({rho,pair_offset_ps,guard_ps:r.guard_ps,...r[scope],drivers:drivers(r,scope)});
      }
    }
    const min=k=>Math.min(...rows.map(r=>r[k]));
    return {span,scope,rows,worstFixed:rows.filter(r=>r.fixed_margin_ps-min('fixed_margin_ps')<0.001),
      worstWindow:rows.filter(r=>r.signed_ps-min('signed_ps')<0.001)};
  }
  function compare(a,b){
    const A=analyze(a),B=analyze(b);
    const delta=(x,y,keys)=>Object.fromEntries(keys.map(k=>[k,clean(y[k]-x[k])]));
    const paths=nets.map(net=>{
      const x=A.routes[net],y=B.routes[net],u=A.bits.find(v=>v.net===net),v=B.bits.find(v=>v.net===net);
      const diff=delta(x,y,['front_mm','back_mm','vias','via_mm','planar_mm','total_mm','flight_ps']);
      const changed=Math.abs(diff.total_mm)>1e-6||diff.vias!==0;
      const checks=Object.fromEntries(modes.map(m=>[m,{A:x[m],B:y[m],margin:clean(y[m].margin-x[m].margin),
        flip:x[m].status!==y[m].status}]));
      return {net,changed,...diff,checks,timing:u?delta(u,v,['dq_minus_p_ps','dq_minus_n_ps','left_ps','right_ps','setup_margin_ps','hold_margin_ps','margin_ps']):null};
    });
    const windows={};
    for(const k of ['byte','dq_only']){
      windows[k]={A:A[k],B:B[k],delta:delta(A[k],B[k],['left_ps','right_ps','width_ps','signed_ps','fixed_margin_ps']),
        driversA:drivers(A,k),driversB:drivers(B,k)};
    }
    return {schema:'ddr-diff/1',evidence:'Board estimate and assumed jitter only. No measured eye or sign-off.',
      inputs:{A:structuredClone(a),B:structuredClone(b)},settingsDelta:delta(a.settings,b.settings,Object.keys(defaults)),
      offsetsDelta:Object.fromEntries(data.map(n=>[n,(b.offsets[n]??0)-(a.offsets[n]??0)])),
      paths,windows,changed:paths.filter(r=>r.changed).map(r=>r.net),
      worstA:A.worst,worstB:B.worst,pairSkewDelta_ps:clean(B.pair_skew_ps-A.pair_skew_ps)};
  }
  function csv(diff){
    const rows=[['net','route_changed','delta_total_mm','delta_vias','delta_flight_ps',
      ...modes.flatMap(m=>[m+'_A',m+'_B',m+'_peer_B','delta_'+m+'_margin_'+(m==='proxy'?'ps':'mm')]),
      'delta_minus_P_ps','delta_minus_N_ps','delta_left_ps','delta_right_ps','delta_fixed_margin_ps']];
    for(const p of diff.paths)rows.push([p.net,p.changed,p.total_mm,p.vias,p.flight_ps,
      ...modes.flatMap(m=>[p.checks[m].A.status,p.checks[m].B.status,p.checks[m].B.peer,p.checks[m].margin]),
      ...['dq_minus_p_ps','dq_minus_n_ps','left_ps','right_ps','margin_ps'].map(k=>p.timing?.[k]??'')]);
    return rows.map(row=>row.join(',')).join('\r\n')+'\r\n';
  }
  return {cases,data,strobes,nets,modes,defaults,ui,phase,schema,maxBytes,check,validate,parse,analyze,drivers,compare,sweep,csv,windowOf};
})();
