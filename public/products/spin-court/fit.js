// Fit only sampled positions. Do not read velocities or spin from a game record.
(function(root){
'use strict';
const node=typeof module!=='undefined';
const E=node?require('./engine.js'):root.GameEngine;
const G=node?require('./game.js'):root.Landing;
const Q=node?require('./review/review.js'):root.Review;
const R=node?require('./replay/core.js'):root.FitReplay;
const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
function linear(a,b){
  const m=a.map((row,i)=>[...row,b[i]]);
  for(let j=0;j<6;j++){
    let pivot=j;
    for(let k=j+1;k<6;k++)if(Math.abs(m[k][j])>Math.abs(m[pivot][j]))pivot=k;
    [m[j],m[pivot]]=[m[pivot],m[j]];
    const d=m[j][j];
    if(Math.abs(d)<1e-19)return null;
    m[j]=m[j].map(x=>x/d);
    for(let k=0;k<6;k++)if(k!==j)m[k]=m[k].map((x,i)=>x-m[k][j]*m[j][i]);
  }
  return m.map(r=>r[6]);
}
function fit({config:c,observations:rows}){
  const n=c.train_count;
  if(Object.keys(c).sort().join()!=='launch_m,sigma_mm,source,train_count'||
     !Array.isArray(c.launch_m)||c.launch_m.length!==3||
     !c.launch_m.every(v=>Number.isFinite(v)&&Math.abs(v)<10)||c.launch_m[2]<.02||
     !Number.isFinite(c.sigma_mm)||c.sigma_mm<=0||c.sigma_mm>100)throw Error('发射点或误差权重无效');
  if(c.source!=='synthetic'||!Array.isArray(rows)||rows.length>1000||!Number.isInteger(n)||n<6||rows.length-n<3||
    rows.some((r,i)=>!Array.isArray(r)||r.length!==4||!r.every(v=>Number.isFinite(v)&&Math.abs(v)<10)||r[3]<.02||r[0]<=(rows[i-1]?.[0]||0)||r[0]>2))throw Error('无效的合成自由飞行段');
  function forward(x,count){
    let r=[0,...c.launch_m,...x.slice(0,3),...x.slice(3).map(v=>2*Math.PI*v)];
    return rows.slice(0,count).map(([t])=>{
      while(t-r[0]>.005)r=E.step(r,.005);
      r=E.step(r,t-r[0]);
      return r.slice(1,4);
    });
  }
  const residual=x=>forward(x,n).flatMap((p,i)=>R.diff(p,rows[i].slice(1)));
  const initial=R.diff(rows[1].slice(1),c.launch_m).map(v=>v/rows[1][0]);
  let x=[...initial,0,0,0],e=residual(x),mu=.000001,info;
  for(let k=0;k<26;k++){
    const j=x.map((v,i)=>{
      const dx=i<3?.000001:.0001,y=x.slice();y[i]+=dx;
      return residual(y).map((q,l)=>(q-e[l])/dx);
    });
    info=j.map(a=>j.map(b=>dot(a,b)));
    const delta=linear(info.map((row,i)=>row.map((v,l)=>v+(i===l?mu*Math.max(1e-14,v):0))),j.map(a=>-dot(a,e)));
    if(!delta)break;
    const y=x.map((v,i)=>E.clamp(v+delta[i],i<3?-35:-160,i<3?35:160)),next=residual(y);
    if(dot(next,next)<dot(e,e)){
      x=y;e=next;mu*=.25;
      if(Math.hypot(...delta)<1e-7)break;
    }else mu*=8;
  }
  const pred=forward(x,rows.length);
  const csv=['split,t_s,x_m,y_m,z_m,pred_x_m,pred_y_m,pred_z_m,err_mm',...rows.map((r,i)=>
    [i<n?'train':'validation',...r,...pred[i],1000*R.norm(R.diff(pred[i],r.slice(1)))].join(','))].join('\r\n')+'\r\n';
  const run=R.csv(csv,'synthetic');
  const sd=[3,4,5].map(i=>{
    const col=linear(info,x.map((_,k)=>+(i===k)));
    return col&&col[i]>0?Math.sqrt(col[i])*c.sigma_mm/1000:Infinity;
  });
  const weak=Math.max(...sd)>5||x.slice(3).some(v=>Math.abs(v)>=159.99);
  Object.assign(run,{vel:x.slice(0,3),spin:x.slice(3),known:{},warnings:weak?['旋转分量弱约束或触及边界']:[]});
  return {run,csv,x,sd,weak};
}
function estimate(record,leg){
  const input=Q.inverseInput(G.pack(record),leg);
  const data=fit(input);
  const world=data.x.map((v,i)=>leg==='out'&&i%3!==2?-v:v);
  return {...data,input,world};
}
// Compact, synthetic-only transfer between static pages. Rebuild both records.
function fragment(a,b,leg='in'){
  Q.same(a,b);
  const cmd=r=>r.result.command&&['pitch','yaw','offsetMs'].map(k=>r.result.command[k]);
  return '#ball='+encodeURIComponent(JSON.stringify([1,a.seed,cmd(a),cmd(b),leg]));
}
function decode(hash){
  if(!hash.startsWith('#ball=')||hash.length>520)throw Error('链接格式有误');
  const raw=JSON.parse(decodeURIComponent(hash.slice(6)));
  if(!Array.isArray(raw)||raw.length!==5||raw[0]!==1||!['in','out'].includes(raw[4]))throw Error('版本或飞行段有误');
  const play=c=>{
    if(c!==null&&(!Array.isArray(c)||c.length!==3||!c.every(Number.isFinite)))throw Error('控制参数有误');
    return G.play(raw[1],c&&{pitch:c[0],yaw:c[1],offsetMs:c[2]});
  };
  return {a:play(raw[2]),b:play(raw[3]),leg:raw[4]};
}
function flightFile(data){
  if(!Object.hasOwn(data,'config'))return R.stereo(data);
  if(Object.keys(data).sort().join()!=='config,observations')throw Error('飞行输入不能混入其他数据');
  return fit(data).run;
}
function restoreCSV(text,source){
  if(!text.startsWith('source,run,split,'))return R.csv(text,source);
  const [header,...lines]=text.trim().split(/\r?\n/);
  const expected='source,run,split,t_s,x_m,y_m,z_m,pred_x_m,pred_y_m,pred_z_m,dx_mm,dy_mm,dz_mm,err_mm,angle_deg,center_angle_deg,rms_px,nominal_sd_mm,clock_offset_ms,obs_truth_mm,pred_truth_mm';
  if(![expected,expected+',A_err_mm,B_err_mm,B_minus_A_mm'].includes(header))throw Error('误差表表头无效');
  const rows=lines.map(line=>{
    const r=line.split(',');
    if(r.length!==header.split(',').length||r[0]!=='synthetic'||!['A','B'].includes(r[1])||
       [0,1,2].some(i=>!r[10+i]||!Number.isFinite(+r[10+i])||Math.abs(1000*(r[7+i]-r[4+i])-r[10+i])>1e-5))
      throw Error('误差表来源或坐标矛盾');
    return [...r.slice(2,10),r[13]].join(',');
  });
  return R.csv(['split,t_s,x_m,y_m,z_m,pred_x_m,pred_y_m,pred_z_m,err_mm',...rows].join('\n'),'synthetic');
}
const api={fit,estimate,decode,fragment,flightFile,restoreCSV};
if(node)module.exports=api;else root.Club=api;
})(globalThis);
