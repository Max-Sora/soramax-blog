// Local domain API. No DOM, timers or filesystem access.
(function(root){
'use strict';
const node=typeof module!=='undefined'&&module.exports;
const G=node?require('../game.js'):root.Landing;
const E=node?require('../engine.js'):root.GameEngine;
const R=node?require('../replay/core.js'):root.FitReplay;
const fmt='landing-pair-v1';
const fields=['pitch','yaw','offsetMs'];
const header='split,t_s,x_m,y_m,z_m,pred_x_m,pred_y_m,pred_z_m,err_mm';
function check(ok,msg){if(!ok)throw Error(msg);}
function equal(expected,actual,path='record'){
  if(expected===actual)return;
  if(typeof expected==='number'&&Number.isFinite(actual)&&Math.abs(expected-actual)<=1e-8)return;
  if(expected&&actual&&typeof expected==='object'&&typeof actual==='object'&&
     Array.isArray(expected)===Array.isArray(actual)&&Object.keys(expected).length===Object.keys(actual).length){
    for(const k of Object.keys(expected))equal(expected[k],actual[k],path+'.'+k);
    return;
  }
  throw Error('数据与原模型复算不一致 · '+path);
}
function read(raw){
  check(raw?.source==='synthetic'&&raw.version===1&&raw.model===root.ServeBank.model,'仅支持一拍入魂 v1 合成训练记录');
  const c=raw.result?.command;
  check(c===null||fields.every(k=>Number.isFinite(c?.[k])),'缺少挥拍输入');
  const record=G.play(raw.seed,c);
  equal(G.pack(record),raw);
  return record;
}
function same(a,b){
  check(a.seed===b.seed&&Number.isInteger(a.seed),'种子不同，不能作为同球对照');
  check(a.source==='synthetic'&&b.source===a.source&&a.model===b.model&&a.result.feed===b.result.feed,'来源或发球模型不同');
  equal(a.serve,b.serve,'serve');equal(a.target,b.target,'target');
  for(const rec of [a,b]){
    if('incomingPath' in rec||'columns' in rec)read(rec);
    else equal(G.play(rec.seed,rec.result.command),rec);
  }
}
function unpack(raw){
  if(raw?.format!==fmt)return {a:read(raw),b:null};
  check(raw.source==='synthetic','对照包来源无效');
  const a=read(raw.original),b=read(raw.variant);
  same(a,b);
  check(raw.seed===a.seed,'对照包种子不一致');
  return {a,b};
}
function pack(a,b){
  same(a,b);
  const original=G.pack(a),variant=G.pack(b);
  read(original);read(variant);
  return {format:fmt,source:'synthetic',seed:a.seed,original,variant};
}
function command(a){
  const s=G.setup(a.seed);
  return {...(a.result.command??{pitch:s.pitch,yaw:0,offsetMs:0})};
}
function landing(record){
  const p=record.result.landing;
  if(!p)return null;
  const [dx,dy]=record.target.map((v,i)=>p[i]-v);
  return {dx,dy,error:Math.hypot(dx,dy)};
}
// Preference: retain timing, then lowest squared angle change, then smallest radial error.
function* search(a,locks={}){
  read(G.pack(a));
  check(locks&&typeof locks==='object'&&!Array.isArray(locks)&&Object.keys(locks).every(
    k=>fields.includes(k)&&typeof locks[k]==='boolean'),'锁定项不合法');
  const c=command(a);
  if(!a.result.command&&locks.offsetMs)return {found:false,attempts:0,reason:'未挥拍且时机锁定，无法产生触球'};
  const range=(name,min,max)=>locks[name]?[c[name]]:[...new Set([c[name],...Array.from({length:max-min+1},(_,i)=>min+i)])];
  const grid=[];
  for(const pitch of range('pitch',-45,20))for(const yaw of range('yaw',-25,25)){
    grid.push({pitch,yaw,cost:(pitch-c.pitch)**2+(yaw-c.yaw)**2});
  }
  grid.sort((a,b)=>a.cost-b.cost);
  let attempts=0;
  for(const offsetMs of new Set(locks.offsetMs?[c.offsetMs]:[c.offsetMs,0])){
    let best=null,limit=Infinity;
    for(const {pitch,yaw,cost} of grid){
      if(cost>limit)break;
      if(attempts&&attempts%64===0)yield attempts;
      const candidate=G.play(a.seed,{pitch,yaw,offsetMs});
      attempts++;
      if(candidate.score.points===100&&(!best||candidate.score.error<best.score.error)){
        best=candidate;limit=cost;
      }
    }
    if(best)return {found:true,attempts,record:best,retimed:!a.result.command||offsetMs!==c.offsetMs};
  }
  return {found:false,attempts,reason:'当前锁定与搜索网格内不可达 7 cm 靶心区'};
}
function suggest(a,locks={}){
  const it=search(a,locks);
  let step;
  do{step=it.next();}while(!step.done);
  return step.value;
}
// Compare the overlapping OUTBOUND phase only, on the same serve clock.
function compare(a,b){
  same(a,b);
  const pa=a.result.path,pb=b.result.path,frames=[];
  if(pa.length&&pb.length){
    const start=Math.max(pa[0][0],pb[0][0]),end=Math.min(pa.at(-1)[0],pb.at(-1)[0]);
    if(end>start){
      const n=Math.ceil((end-start)/.002);
      for(let i=0;i<=n;i++){
        const t=i===n?end:start+(end-start)*i/n;
        const delta=R.diff(E.pos(E.sample(pb,t)),E.pos(E.sample(pa,t))).map(x=>1000*x);
        frames.push({t,delta,mm:R.norm(delta)});
      }
    }
  }
  const la=landing(a),lb=landing(b);
  return {la,lb,gain:la&&lb?la.error-lb.error:null,frames,
    rms:frames.length?Math.sqrt(frames.reduce((v,f)=>v+f.mm*f.mm,0)/frames.length):null};
}
function differences(a,b){
  const {frames}=compare(a,b);
  check(frames.length,'两球没有共同的出球时段');
  return ['seed,t_s,B_minus_A_x_mm,B_minus_A_y_mm,B_minus_A_z_mm,distance_mm',
    ...frames.map(f=>[a.seed,f.t,...f.delta,f.mm].join(','))].join('\r\n')+'\r\n';
}
// 旋转反演 accepts one free flight toward -Y. For the return, rotate 180° around Z.
function inverseInput(raw,leg='in'){
  check(leg==='in'||leg==='out','无效飞行段');
  const rec=read(raw),out=leg==='out';
  const path=out?raw.result.path:raw.incomingPath;
  if(out)check(rec.result.contact&&path.length>=11&&path[0][5]>.2,'无可拟合的正向回球段');
  const end=out?path.length-1:root.ServeBank.feeds[rec.result.feed].arcs[0].length-1;
  const toXYZ=r=>out?[0-r[1],0-r[2],r[3]]:r.slice(1,4);
  const rows=path.slice(1,end).map(r=>[r[0]-path[0][0],...toXYZ(r)]);
  check(rows.length>=9&&rows.every(r=>r[3]>.02),'自由飞行样本不足');
  return {config:{source:'synthetic',launch_m:toXYZ(path[0]),train_count:Math.floor(.7*rows.length),sigma_mm:.1},observations:rows};
}
function fit(input,output){
  const {config,observations}=input;
  const {report,predicted_m,error_mm}=output;
  check(config.source==='synthetic'&&report.source===config.source&&report.training.n===config.train_count&&
    report.validation.n===observations.length-config.train_count&&observations.length===predicted_m.length&&
    error_mm.length===observations.length,'拟合来源或分段冲突');
  const csv=[header,...observations.map((v,i)=>[i<config.train_count?'train':'validation',...v,...predicted_m[i],error_mm[i]].join(','))].join('\r\n')+'\r\n';
  const run=R.csv(csv,config.source);
  equal(run.train.rmse,report.training.rmse_mm);equal(run.validation.rmse,report.validation.rmse_mm);
  return {csv,run,estimate:report.estimate,warnings:report.diagnostics.warnings};
}
function lookup(record,bank){
  const entry=bank[record.result.feed];
  equal(entry.input,inverseInput(G.pack(record)));
  return fit(entry.input,entry.output);
}
const api={read,same,unpack,pack,command,landing,suggest,search,compare,differences,inverseInput,fit,lookup};
if(node)module.exports=api;else root.Review=api;
})(globalThis);
