'use strict';
// The registry binds each logical revision to an ordered, anonymous geometry projection.
globalThis.createDDRTransfer = function createDDRTransfer(D, load) {
  const releases={
    baseline:'d3cea6a1c3dc6cea634cd8d19cd22543e190ad3b833e401868f774dc28f688fa',
    lane:'b6661a060c7e6c4a537b04ff2b2b86c2959416b0bca7cd674019cb97ec8c3e01',
    dq_long:'0e9a5cfb96d05ca021a390026bdf34f33c9f4560b94bc58f57521ff0532b35d3'
  };
  const budgetHash='8cf02c9bb696c66e43df041d2fe32e58484c1c957946b6044e30f8a87e254466';
  const limit=131072;
  const require=(test,code)=>{if(!test)throw new Error(code);};
  const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const exact=(x,keys)=>object(x)&&keys.length===Object.keys(x).length&&keys.every(k=>Object.hasOwn(x,k));
  const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-8;
  function same(x,y,numeric=false){
    if(typeof x==='number')return numeric?near(x,y):x===y;
    if(Array.isArray(x))return Array.isArray(y)&&x.length===y.length&&x.every((v,i)=>same(v,y[i],numeric));
    if(object(x))return exact(y,Object.keys(x))&&Object.keys(x).every(k=>same(x[k],y[k],numeric));
    return x===y;
  }
  function parse(text){
    require(typeof text==='string'&&new TextEncoder().encode(text).length<=limit,'SIZE');
    try{
      const raw=text.replace(/^\uFEFF/,'');
      const obj=JSON.parse(raw);
      // Match entire JSON string tokens so colons inside values never count.
      const keyCount=(raw.match(/"(?:[^"\\]|\\.)*"\s*:/g)||[]).length;
      function count(v){
        if(Array.isArray(v))return v.reduce((n,x)=>n+count(x),0);
        if(object(v))return Object.values(v).reduce((n,x)=>n+1+count(x),0);
        return 0;
      }
      require(count(obj)===keyCount,'DUPLICATE_KEY');
      return obj;
    }catch(err){throw new Error(err.message==='DUPLICATE_KEY'?'DUPLICATE_KEY':'JSON');}
  }
  async function digest(x){
    require(globalThis.crypto?.subtle,'WEB_CRYPTO');
    const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)));
    return Array.from(new Uint8Array(raw),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function identity(layout){
    require(typeof layout==='string'&&Object.hasOwn(releases,layout),'LAYOUT');
    return {board:'DDR3L-FAMILY-A',channel:'LOW-BYTE',layout,revision:D.cases.indexOf(layout),
      geometry_sha256:releases[layout],budget_sha256:budgetHash};
  }
  const keys=['board','channel','layout','revision','geometry_sha256','budget_sha256'];
  function checkIdentity(obj){
    require(exact(obj,keys),'IDENTITY');
    const expected=identity(obj.layout);
    for(const k of keys)require(expected[k]===obj[k],k.toUpperCase());
  }
  function recipe(p){
    require(exact(p,['rate_MTps','ui_ps','settings','offsets','samples','seed']),'RUN_SCHEMA');
    require(p.rate_MTps===800&&p.ui_ps===1250,'UNITS');
    require(Number.isSafeInteger(p.samples)&&p.samples>=1000&&p.samples<=500000&&
      Number.isSafeInteger(p.seed)&&Math.abs(p.seed)<=1e9,'RUN_METADATA');
    require(exact(p.settings,Object.keys(D.defaults))&&object(p.offsets),'SETTINGS');
  }
  function timingView(r){
    const {bits,pair_skew_ps,route_spread_ps,sigma_ps,guard_ps,byte,dq_only}=r;
    return {bits,pair_skew_ps,route_spread_ps,sigma_ps,guard_ps,byte,dq_only};
  }
  async function verify(budget,timing){
    // Snapshot the caller's objects before awaiting Web Crypto.
    const [b,t]=structuredClone([budget,timing]);
    require(exact(b,['schema','identity','profile','routes'])&&b.schema==='ddr-budget/1','BUDGET_SCHEMA');
    require(exact(t,['schema','identity','profile','result'])&&t.schema==='ddr-window/1','WINDOW_SCHEMA');
    checkIdentity(b.identity);checkIdentity(t.identity);
    require(same(b.identity,t.identity),'MIXED_REVISION');
    recipe(b.profile);recipe(t.profile);
    require(same(b.profile,t.profile),'MIXED_PROFILE');
    const {layout,revision,geometry_sha256}=b.identity;
    const reference=load(layout);
    require(reference.revision===revision&&same(reference.routes,b.routes),'ROUTE_SET');
    const fingerprint=await digest([revision,b.routes.map(r=>[r.net,r.front_mm,r.back_mm,r.vias])]);
    require(fingerprint===geometry_sha256,'GEOMETRY_SHA256');
    const route={schema:'ddr-route/1',revision,settings:b.profile.settings,offsets:b.profile.offsets,routes:b.routes};
    let result;
    try{result=D.analyze(route);}catch{throw new Error('ROUTE_OR_SETTINGS');}
    require(Array.isArray(t.result?.bits)&&t.result.bits.length===9,'BIT_COUNT');
    // Reconstruct both strobe arrivals independently from every DQ and DM witness.
    const seen=new Set();
    for(const bit of t.result.bits){
      require(object(bit)&&D.data.includes(bit.net)&&!seen.has(bit.net),'BIT_MAP');
      seen.add(bit.net);
      const d=result.routes[bit.net].flight_ps;
      require(near(d,bit.flight_ps),'BIT_FLIGHT');
      const shifted=d+route.settings.dq_offset_ps+(route.offsets[bit.net]??0);
      require(Number.isFinite(bit.dq_minus_p_ps)&&near(shifted-bit.dq_minus_p_ps,result.P),'STROBE_P');
      require(Number.isFinite(bit.dq_minus_n_ps)&&near(shifted-bit.dq_minus_n_ps,result.N),'STROBE_N');
    }
    const expected=timingView(result);
    require(same(expected,t.result,true),'REPLAY');
    for(const scope of ['byte','dq_only']){
      const w=expected[scope],other=t.result[scope];
      require(Math.sign(w.signed_ps)===Math.sign(other.signed_ps)&&Math.sign(w.fixed_margin_ps)===Math.sign(other.fixed_margin_ps),'VERDICT');
    }
    return {schema:'ddr-verified/1',identity:identity(layout),profile:b.profile,route,checks:{paths:11,bits:9,strobeWitnesses:18},
      via:result.worst.via,window:expected,drivers:D.drivers(result),evidence:'Analytical board delay with assumed jitter. No measured eye or sign-off.'};
  }
  return {identity,verify,parse,limit};
};
