// Shared by the offline viewer and the dependency-free Node replay.
globalThis.LabEngine = (() => {
  'use strict';
  const loads = [0.1, 0.5, 1], inputs = [10.8, 12, 13.2];
  const deviations = [-20, 0, 20], resistances = [2, 4, 8];
  const groups = ['A-1', 'B-1', 'B-2', 'C-1'];
  const band = [1700, 1750, 1800, 1850, 1900, 1950, 2000];
  const frequencies = [400, 420, 433, 440, 460, 480, ...Array.from({length:31}, (_, i) => 500 + 50*i)];
  const mean = xs => xs.reduce((a,b) => a+b,0) / xs.length;
  const sum = xs => xs.reduce((a,b) => a+b,0);
  const signed = (n,d=2) => (n > 0 ? '+' : '') + n.toFixed(d);
  function check(condition, message) {
    if (!condition) throw new Error(message);
  }
  function near(x,y,epsilon=1e-8) {
    check(Number.isFinite(x) && Math.abs(x-y) < epsilon, 'Inconsistent numeric result');
  }
  // Check the output by reconstructing capacitor and ESR contributions.
  function ripple(r) {
    const f = r.hz, step = 5*(1-5/r.vin)/(r.l*1e-6*f);
    const boundary = step/2, k = Math.min(1, Math.sqrt(r.load/boundary));
    const current = step*k;
    const q = k < 1 ? r.load*(1-k/2)**2/f : step/(8*f);
    const cap = 1000*q/(r.c*1e-6), esr = current*r.esr;
    return {mode:r.load < boundary ? 'DCM' : r.load === boundary ? 'BCM' : 'CCM',
      boundary, current, cap, esr, total:cap+esr};
  }
  function power(rows) {
    check(rows.length === 162, 'Expected 162 power corners');
    const keys = new Set();
    let peak = 0, worst = [], discontinuous = 0;
    for (const r of rows) {
      check(['A','B'].includes(r.variant) && inputs.includes(r.vin) && loads.includes(r.load)
        && deviations.includes(r.tol) && resistances.includes(r.esr) && r.hz===500000, 'Unexpected power grid');
      near(r.l,(r.variant==='A'?15:10)*(1+r.tol/100));
      near(r.c,r.variant==='A'?28:20);
      keys.add([r.variant,r.vin,r.load,r.tol,r.esr].join('/'));
      const m = ripple(r);
      check(m.mode===r.mode,'Incorrect conduction regime');
      near(r.boundary,m.boundary); near(r.current,m.current); near(r.bound,m.total);
      if (m.mode==='DCM') discontinuous++;
      if (m.total > peak + 1e-9) { peak=m.total; worst=[]; }
      if (Math.abs(m.total-peak)<1e-9) worst.push(r);
    }
    check(keys.size===162,'Duplicate power corner');
    return {peak,worst,discontinuous};
  }
  function agreement(rows) {
    check(rows.length>1, 'At least two pairs required');
    const d = rows.map(r => +((r.adc-r.dmm)*1000).toFixed(9));
    const bias = mean(d), half = 1.96*Math.sqrt(sum(d.map(v=>(v-bias)**2))/(d.length-1));
    const center = xs => {const m = mean(xs);return xs.map(x=>x-m);};
    const x=center(rows.map(r=>r.dmm)), y=center(rows.map(r=>r.adc));
    const dot=(a,b)=>sum(a.map((v,i)=>v*b[i]));
    const scale = Math.sqrt(dot(x,x)*dot(y,y));
    return {bias, low:bias-half, high:bias+half, r:scale ? dot(x,y)/scale : null,
      flag: Math.abs(bias)>5, d};
  }
  function bias(data) {
    check(data.pairs.length===60, 'Expected 60 pairs');
    const results = {};
    for (const id of groups) {
      const rows=data.pairs.filter(r=>r.group===id);
      check(rows.length===15,'Missing group');
      for (const [i,r] of rows.entries()) {
        check(r.load===loads[Math.floor(i/5)] && r.sample===1+i%5,'Unexpected sample order');
        check([r.dmm,r.adc].every(v=>Number.isFinite(v)&&v>=4&&v<=6),'Unexpected voltage');
        near((r.adc-r.dmm)*1000,r.delta);
      }
      results[id]={...agreement(rows),byLoad:loads.map(l=>agreement(rows.filter(r=>r.load===l)))};
    }
    const cal=data.calibration;
    check(cal.length===3 && cal.every((r,i)=>r.role===(i===2?'holdout':'fit') &&
      r.ref===[4.8,5.2,5][i] && Number.isFinite(r.raw)), 'Unexpected calibration partition');
    const [a,b,h]=cal;
    const gain=(b.raw-a.raw)/(b.ref-a.ref), offset=a.raw-gain*a.ref;
    check(gain>0,'Invalid gain');
    const before=(h.raw-h.ref)*1000, after=((h.raw-offset)/gain-h.ref)*1000;
    return {results,gain,offset,before,after};
  }
  function minimum(rows,field) {
    return rows.reduce((a,b)=>a[field]<=b[field]?a:b);
  }
  function rf(cases) {
    check(cases.length===17,'Expected nominal and 16 endpoints');
    const keys=new Set();
    const summary=cases.map(({offsets,points},i)=>{
      check(offsets.length===4 && offsets.every(v=>i===0?v===0:v===-5||v===5),'Bad RF offsets');
      keys.add(offsets.join(','));
      check(points.length===37 && points.every((p,j)=>p.mhz===frequencies[j] &&
        [p.input,p.output].every(v=>Number.isFinite(v)&&v>0&&v<100)), 'Invalid RF grid');
      const samples=points.filter(p=>band.includes(p.mhz));
      return {input:minimum(samples,'input'),output:minimum(samples,'output')};
    });
    check(keys.size===17,'Duplicate RF corner');
    const below = port => summary.slice(1).filter(s=>s[port][port]<10).length;
    return {summary, missedIn:below('input'), missedOut:below('output')};
  }
  function replay(data,key) {
    if(key==='corners'){
      const a=power(data.corners);
      return `162 corners checked · ${a.discontinuous} DCM · ${a.worst.length} tied peaks at ${a.peak.toFixed(6)} mVpp`;
    }
    if(key==='bias12'){
      const b=bias(data.bias12), a=b.results['A-1'];
      return `60 pairs checked · A-1 r = ${a.r.toFixed(6)} · bias ${signed(a.bias,4)} mV · independent holdout ${signed(b.after,4)} mV`;
    }
    check(key==='tolerance','Unknown experiment');
    const c=rf(data.tolerance);
    return `629 samples checked · 1700–2000 MHz · below 10 dB at any band sample: input ${c.missedIn}/16, output ${c.missedOut}/16`;
  }
  return {loads,inputs,deviations,resistances,groups,band,frequencies,check,near,signed,
    ripple,power,agreement,bias,rf,replay};
})();
