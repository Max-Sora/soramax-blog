// Pure replay API. Classic script works offline under file://, also usable in Node.
(function(root) {
  'use strict';
  const table = {halfWidth:.7625,halfLength:1.37,net:.1525,radius:.02};
  function check(ok,msg) { if (!ok) throw new Error(msg); }
  const finite = Number.isFinite;
  const vec = (v,n=3) => Array.isArray(v) && v.length===n && v.every(finite);
  const close = (x,y,eps=1e-6) => finite(x) && Math.abs(x-y)<=eps;
  const diff = (a,b) => a.map((v,i)=>v-b[i]);
  const norm = v => Math.hypot(...v);
  const deg = r => r*180/Math.PI;
  function angles(v) {
    const h=Math.hypot(v[0],v[1]);
    return {yaw:h>1e-12?deg(Math.atan2(v[0],-v[1])):null,
      elevation:norm(v)>1e-12?deg(Math.atan2(v[2],h)):null};
  }
  function parallax(p,cameras) {
    if(!cameras) return null;
    const [a,b]=cameras.map(c=>diff(c,p));
    const den=norm(a)*norm(b);
    return den ? deg(Math.acos(Math.min(1,Math.abs(a.reduce((s,x,i)=>s+x*b[i],0)/den)))) : null;
  }
  function stats(frames) {
    const sorted=frames.map(f=>f.mm).sort((a,b)=>a-b);
    const k=(sorted.length-1)*.95, j=Math.floor(k);
    return {n:frames.length,rmse:Math.sqrt(sorted.reduce((s,v)=>s+v*v,0)/frames.length),
      max:sorted.at(-1),p95:sorted[j]+(k-j)*(sorted[Math.ceil(k)]-sorted[j])};
  }
  function finalize(source,frames,n,meta={}) {
    check(['measured','synthetic'].includes(source),'必须标明数据来源');
    check(Number.isInteger(n)&&n>=6&&frames.length-n>=3&&frames.length<=5000,'至少需要 6 个训练帧和 3 个留出帧，最多 5000 帧');
    frames.forEach((f,i)=>{
      check(finite(f.t)&&f.t>(frames[i-1]?.t??0)&&f.t<=2,'采样时间必须严格递增，单位为秒，范围 (0, 2]');
      check(vec(f.obs)&&vec(f.pred)&&[...f.obs,...f.pred].every(x=>Math.abs(x)<100),'坐标必须为有限的三维米制数值');
      f.split=i<n?'train':'validation';
      f.delta=diff(f.pred,f.obs).map(x=>1000*x);
      f.mm=norm(f.delta);
      check(close(f.reported,f.mm,1e-4),'误差与坐标不符，请核对单位和帧顺序');
      f.rayAngle=parallax(f.obs,meta.cameras);
    });
    const train=stats(frames.slice(0,n)), validation=stats(frames.slice(n));
    const step=frames.slice(1).map((f,i)=>f.t-frames[i].t).sort((a,b)=>a-b);
    const gap=meta.gap??step[Math.floor(step.length/2)]*3.5;
    check(finite(gap)&&gap>0,'无效的缺帧阈值');
    frames.forEach((f,i)=>f.breakBefore=i>0&&(i===n||f.t-frames[i-1].t>gap+1e-10));
    return {...meta,source,frames,n,train,validation,gap};
  }

  function stereo(raw,inverse=raw?.inverse,reference=null) {
    const cfg=raw?.inverse_input?.config, data=raw?.inverse_input?.observations;
    const report=inverse?.report;
    check(cfg&&report&&Array.isArray(data)&&data.length<=5000&&data.length>=9,
      '请载入 双机重建 result.json，独立 旋转反演 请使用 predictions.csv');
    check(cfg.source===report.source && cfg.source===raw.inverse?.report?.source &&
      (raw.source===undefined||raw.source===cfg.source),'重建与拟合来源冲突');
    if(Object.hasOwn(raw,'synthetic_scores')) {
      check(cfg.source==='synthetic'&&raw.synthetic_scores?.source==='synthetic',
        '仿真评分与数据来源冲突，禁止作为实测导出');
    }
    const gapMs=raw.limits?.gap_ms;
    check(finite(gapMs)&&gapMs>0,'无效的缺帧阈值 gap_ms，必须是正数');
    const warnings=report.diagnostics?.warnings??[], known=report.known??{};
    check(Array.isArray(warnings)&&warnings.every(w=>typeof w==='string')&&
      typeof known==='object'&&!Array.isArray(known)&&Object.entries(known).every(
        ([k,v])=>/^[vw][xyz]$/.test(k)&&finite(v)&&v===report.estimate?.[k]),'拟合诊断或固定参数不合法');
    const len=data.length, n=cfg.train_count;
    check([inverse.predicted_m,inverse.error_mm,raw.residuals].every(a=>Array.isArray(a)&&a.length===len),'重建、拟合、视差数组长度不一致');
    check(raw.residual_columns?.join(',')==='t_s,angle_deg,rms_px,nominal_sd_mm','视差列或单位不符');
    const cameras=[raw.calibration?.A?.center_m,raw.calibration?.B?.center_m];
    check(cameras.every(v=>vec(v))&&finite(raw.clock?.offset_ms),'缺少相机中心或时差');
    const vel=['vx','vy','vz'].map(k=>report.estimate?.[k]);
    const spin=['wx','wy','wz'].map(k=>report.estimate?.[k]);
    check(vec(vel)&&vec(spin),'无效的拟合初始状态');
    check(!reference||cfg.source==='synthetic','实测记录不能叠加仿真真值');
    const truth=reference && new Map(reference.map(row=>[row[0],row.slice(1)]));
    const frames=data.map((row,i)=>{
      const r=raw.residuals[i];
      check(vec(row,4)&&vec(r,4)&&close(r[0],row[0],1e-9)&&r[1]>=0&&r[1]<=90&&r[2]>=0&&r[3]>=0,'像素诊断与球心时刻未对齐，或单位错误');
      const exact=truth?.get(row[0]);
      if(truth) check(vec(exact),'缺少对应时刻的仿真真值');
      return {t:row[0],obs:row.slice(1),pred:inverse.predicted_m[i],reported:inverse.error_mm[i],
        angle:r[1],px:r[2],sd:r[3],exact};
    });
    const result=finalize(cfg.source,frames,n,{cameras,clock:raw.clock.offset_ms,vel,spin,
      warnings,gap:gapMs/1000,known});
    check(report.training?.n===n&&report.validation?.n===len-n&&close(report.train_end_s,frames[n-1].t,1e-9)
      &&close(report.training.rmse_mm,result.train.rmse)&&close(report.validation.rmse_mm,result.validation.rmse),
      '训练/留出划分或 RMSE 与原报告不一致');
    return result;
  }

  const header='split,t_s,x_m,y_m,z_m,pred_x_m,pred_y_m,pred_z_m,err_mm';
  function csv(text,source) {
    const lines=text.trim().split(/\r?\n/);
    check(lines.shift()===header,'请使用 旋转反演 导出的 predictions.csv');
    let n=0;
    const frames=lines.map((row,i)=>{
      const [split,...cells]=row.split(',');
      check(split==='validation'||(split==='train'&&n===i),'留出段必须连续且位于末尾');
      if(split==='train') n++;
      check(cells.length===8&&cells.every(x=>x.trim()!==''&&finite(Number(x))),'CSV 数值缺失或无效');
      const values=cells.map(Number);
      return {t:values[0],obs:values.slice(1,4),pred:values.slice(4,7),reported:values[7]};
    });
    return finalize(source,frames,n);
  }
  function paired(a,b) {
    return a.source===b.source&&a.n===b.n&&a.frames.length===b.frames.length&&
      a.frames.every((f,i)=>close(f.t,b.frames[i].t,1e-9)&&norm(diff(f.obs,b.frames[i].obs))<1e-8);
  }
  function nearest(run,t) {
    const f=run.frames;
    let l=0,h=f.length-1;
    while(l<h) {
      const m=(l+h)>>1;
      if(t<=(f[m].t+f[m+1].t)/2) h=m; else l=m+1;
    }
    return l;
  }
  function exportCSV(run,side,other) {
    check(['A','B'].includes(side),'无效组名');
    const both=other&&paired(run,other);
    const columns=['source','run','split','t_s','x_m','y_m','z_m','pred_x_m','pred_y_m','pred_z_m',
      'dx_mm','dy_mm','dz_mm','err_mm','angle_deg','center_angle_deg','rms_px','nominal_sd_mm','clock_offset_ms',
      'obs_truth_mm','pred_truth_mm'];
    if(both) columns.push('A_err_mm','B_err_mm','B_minus_A_mm');
    return [columns.join(','),...run.frames.map((f,i)=>{
      const row=[run.source,side,f.split,f.t,...f.obs,...f.pred,...f.delta,f.mm,f.angle,f.rayAngle,f.px,f.sd,run.clock,
        f.exact?1000*norm(diff(f.obs,f.exact)):null,f.exact?1000*norm(diff(f.pred,f.exact)):null];
      if(both) {
        const [a,b]=side==='A'?[f.mm,other.frames[i].mm]:[other.frames[i].mm,f.mm];
        row.push(a,b,b-a);
      }
      return row.join(',');
    })].join('\r\n')+'\r\n';
  }
  // Right-handed metric space. Screen Y points down. No perspective scaling.
  function rotate([x,y,z],az,el) {
    const d=x*Math.cos(az)+y*Math.sin(az);
    return [y*Math.cos(az)-x*Math.sin(az), d*Math.sin(el)-z*Math.cos(el),
      d*Math.cos(el)+z*Math.sin(el)];
  }
  const api={angles,parallax,stereo,csv,paired,nearest,exportCSV,rotate,table,norm,diff};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.FitReplay=api;
})(globalThis);
