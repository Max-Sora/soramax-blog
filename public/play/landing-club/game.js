// Round rules and replay format. No DOM, timers, network or random input.
(function(E,B){
'use strict';
const targets=[[.34,.86],[-.31,1.02],[.22,.58],[-.38,.62],[0,.94],[.4,1.06],
  [-.25,1.08],[.36,.69],[0,.81],[.43,.98],[-.41,.8],[.14,1.04]];
const names=['上旋','下旋','侧上旋'];
function setup(seed){
  if(!Number.isInteger(seed)||seed<0||seed>999999)throw Error('种子应为 0 到 999999 的整数');
  const id=seed%3,f=B.feeds[id];
  const zone=(seed+Math.floor(seed/12)*5)%targets.length;
  return {seed,id,feed:f,name:names[id],target:targets[zone].slice(),pitch:id===1?0:-20,
    yaw:0,trigger:f.at-B.duration/2};
}
function judge(s,result){
  if(result.status!=='LANDED_OPPONENT')return {points:0,error:null};
  const distance=Math.hypot(...s.target.map((x,i)=>x-result.landing[i]));
  return {points:distance<=.07?100:distance<=.145?70:distance<=.23?40:10,error:distance};
}
function play(seed,command){
  const s=setup(seed);
  const result=command===null
    ?{feed:s.id,command:null,status:'NO_SWING',contact:null,path:[],landing:null,clearance:null}
    :E.solve(s.id,command);
  return {version:1,source:'synthetic',model:B.model,seed,target:s.target,
    serve:B.feeds[s.id].incoming,result,score:judge(s,result)};
}
function ball(s,result,t){
  if(result?.contact&&t>=result.contact.t)return E.sample(result.path,t);
  return E.incoming(s.feed,t);
}
function stop(s,result){
  return result.contact?result.path.at(-1)[0]:Math.min(s.feed.arcs[1].at(-1)[0],s.feed.at+.16);
}
function pack(record){
  const s=setup(record.seed);
  const end=record.result.contact?.t??stop(s,record.result);
  const incomingPath=s.feed.arcs.flat().filter(r=>r[0]<end);
  incomingPath.push(E.incoming(s.feed,end));
  return {...record,columns:['t_s','x_m','y_m','z_m','vx_mps','vy_mps','vz_mps','wx_rad_s','wy_rad_s','wz_rad_s'],incomingPath};
}
function restore(data){
  if(data?.source!=='synthetic'||data?.version!==1||data?.model!==B.model)throw Error('不支持的回放格式');
  const fresh=play(data.seed,data.result?.command);
  if(data.result.status!==fresh.result.status||data.result.feed!==fresh.result.feed)throw Error('记录与当前模型不一致');
  return fresh;
}
const api={setup,play,ball,stop,pack,restore,judge};
if(typeof module!=='undefined')module.exports=api;else globalThis.Landing=api;
})(typeof module!=='undefined'?require('./engine.js'):GameEngine,ServeBank);
