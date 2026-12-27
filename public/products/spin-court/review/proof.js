// An explicit local attachment, never a browser-side V2 solution.
(function(root){
'use strict';
function key(r){
  const c=r.result.command;
  return JSON.stringify([r.source,r.model,r.seed,r.result.feed,r.target,
    c&&[c.pitch,c.yaw,c.offsetMs],r.result.contact?.t??null,r.score.points]);
}
const events=new Map([
  ['landed_own_half','落己方'],['outbound_net_hit','触网'],
  ['landed_outside_table','台外落点'],['outbound_long','越过端线'],
  ['outbound_reversed','反向出界'],['outbound_timeout','飞行超时'],
  ['insufficient_forward_rebound','未向前反弹'],['volley_before_bounce','落台前击球'],
  ['landed_opponent','落对侧但回球无效']
]);
const finite=Number.isFinite;
const mm=x=>x===null?'不可用':(1000*x).toFixed(2)+' mm';
function requireField(ok){
  if(!ok)throw Error('复算证据缺失或矛盾');
}
// returns.assess emits explicit nulls for events the integration did not reach.
// A missing JSON key, a partial coordinate pair, or a missing value on a
// claimed success must never be treated as an unobserved event.
function measurements(c,r,event){
  const {landing:l,distance_m:d,clearance_m:h,min_net_gap_m:gap}=c;
  const noLanding=l===null;
  const noPlane=h===null;
  const own=event==='landed_own_half',net=event==='outbound_net_hit';
  const stalled=['outbound_timeout','insufficient_forward_rebound'].includes(event);
  requireField(finite(gap)||(gap===null&&stalled&&noPlane&&noLanding));
  requireField(finite(h)||noPlane);
  if(noLanding){
    requireField(d===null&&(net||stalled||event==='outbound_long'||event==='outbound_reversed'));
  }else{
    requireField(finite(l?.x_m)&&finite(l.y_m)&&finite(d)&&d>=0);
    requireField(Math.abs(Math.hypot(l.x_m-r.target[0],l.y_m-r.target[1])-d)<=1e-9);
    const onBoard=Math.abs(l.x_m)<=.7625&&Math.abs(l.y_m)<=1.37;
    if(own)requireField(onBoard&&l.y_m<0);
    if(c.on_table||event==='landed_opponent')requireField(onBoard&&l.y_m>0);
    if(event==='landed_outside_table')requireField(!onBoard||l.y_m===0);
    requireField(!net&&!['outbound_long','outbound_reversed','outbound_timeout'].includes(event));
  }
  if(noPlane){
    requireField(own||stalled||event==='outbound_reversed'||
      (event==='landed_outside_table'&&l.y_m<=0));
  }else{
    requireField(!own);
    if(net)requireField(h<=0&&gap<=1e-7);
  }
  requireField(c.reasons.includes('net_graze')===(!noPlane&&gap<=1e-7));
  requireField(!noPlane||!c.reasons.includes('around_net'));
  requireField(c.in_target===(c.on_table&&!noLanding&&d<=.07));
  requireField(c.arc_ok===(!noPlane&&Math.abs(h-.010)<=.002));
  const geometry=c.geometry.clear?'拍头与台网已分离':c.geometry.obstacle==='table'?'拍台不能排除相交':'拍网不能排除相交';
  return '净空'+(noPlane?'不可用（未过网）':' '+mm(h)+(c.arc_ok?'（窗口内）':'（偏离）'))+
    ' · 最小网隙 '+mm(gap)+' · '+geometry+' · '+(noLanding?'无有效落点 · 距靶不可用':'距靶 '+mm(d));
}
function describe(row,r){
  if(row?.key!==key(r))throw Error('报告与本次发球或挥拍参数不一致');
  const c=row.check,g=c?.geometry;
  if(c===null&&!r.result.contact)return '无接触 · 净空未知 · 拍台未知';
  requireField(r.result.contact&&c?.verified===true&&c.touch===true&&
    c.requested_contact_t_s===r.result.contact.t&&finite(c.actual_contact_t_s)&&
    g?.method==='swept_support_bounds'&&g.handle_checked===false&&typeof g.clear==='boolean'&&
    typeof c.on_table==='boolean'&&Array.isArray(c.reasons)&&c.reasons.every(x=>typeof x==='string'&&x));
  const reasons=new Set(c.reasons);
  const flags=new Set(['not_closing','blade_table','blade_net','early_or_late_contact','alignment',
    'around_net','net_graze','outside_target','clearance','first_'+c.surface]);
  requireField(typeof c.surface==='string'&&c.surface.length>0&&
    c.reasons.every(x=>events.has(x)||flags.has(x))&&
    reasons.has('early_or_late_contact')===(Math.abs(c.actual_contact_t_s-c.requested_contact_t_s)>.001)&&
    reasons.has('first_'+c.surface)===(c.surface!=='front'));
  const failures=c.reasons.filter(x=>events.has(x));
  const event=failures[0];
  requireField(reasons.size===c.reasons.length&&failures.length===(c.on_table?0:1));
  requireField(c.accepted===(reasons.size===0)&&reasons.has('clearance')===!c.arc_ok&&
    reasons.has('outside_target')===!c.in_target);
  const blade=c.reasons.filter(x=>x.startsWith('blade_'));
  requireField(g.clear?g.obstacle===null&&!blade.length:
    ['table','net'].includes(g.obstacle)&&blade.length===1&&blade[0]==='blade_'+g.obstacle);
  const metrics=measurements(c,r,event);
  if(c.accepted)requireField(g.clear&&c.in_target&&c.arc_ok&&c.min_net_gap_m>1e-7&&
    c.surface==='front'&&Math.abs(c.actual_contact_t_s-c.requested_contact_t_s)<=.001);
  const outcome=c.accepted?'报告未列失败项 · 待本机核验':'未达标'+(event?' · '+events.get(event):'');
  return outcome+' · '+metrics;
}
function read(data,records){
  if(data?.format!=='spin-court-v2/1'||data.source!=='synthetic'||data.law!=='slip_v2'||
     !Array.isArray(data.rows)||data.rows.length!==records.length)throw Error('请选择当前对照包的合成 V2 报告');
  return records.map((r,i)=>describe(data.rows[i],r));
}
const api={key,read};
if(typeof module!=='undefined')module.exports=api;
else root.FixedProof=api;
})(globalThis);
