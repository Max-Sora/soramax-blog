(function(G,E,B){
'use strict';
const $=id=>document.getElementById(id);
const txt=(id,x)=>$(id).textContent=x;
const signed=x=>(x>0?'+':'')+x;
const knobs=['yaw','pitch'];
const controls=[...document.querySelectorAll('.keys button,.keys input')];
let s,angles,record,last,phase,t,start,scores=[],raf,toast,pausedAt;
let training;
function notice(message){
  clearTimeout(toast);txt('notice',message);
  toast=setTimeout(()=>txt('notice',''),3200);
}
function layoutScore(){
  const list=record?[...scores,record.score.points]:scores;
  txt('round','0'+(scores.length+1)+' / 05');
  txt('total',String(list.reduce((a,b)=>a+b,0)).padStart(3,'0'));
  $('dots').replaceChildren(...Array.from({length:5},(_,i)=>{
    const mark=document.createElement('i');
    mark.className=i<list.length?(list[i]>=40?'scored':'missed'):i===scores.length?'current':'';
    return mark;
  }));
}
function showAngles(){
  for(const k of knobs){
    $(k).value=angles[k];
    txt(k+'Val',signed(angles[k])+'°');
  }
}
function draw(){
  Court.draw(s,angles,record,t,phase);
  const delta=record&&phase!=='replay'&&phase!=='pause'?(record.result.command?.offsetMs??140):(t-s.trigger)*1000;
  Court.meter(delta,!!record);
  txt('time',Math.round(t*1000)+' ms');
  if(record)$('seek').value=t/G.stop(s,record.result)*1000;
}
function state(p,msg,hint){
  phase=p;
  txt('phase',({ready:'准备',serve:'来球中',strike:'已挥拍',done:'本球结束',replay:'0.1× 慢放',pause:'已暂停'})[p]);
  txt('message',msg);txt('hint',hint);
  txt('action',({ready:'开始来球',serve:'挥拍！',strike:'观察落点',done:scores.length===4?'再练一组':'下一球',replay:'退出慢放',pause:'退出慢放'})[p]);
  $('action').classList.toggle('hit',p==='serve');
  $('action').disabled=p==='strike';
  const locked=!['ready','serve'].includes(p);
  controls.forEach(el=>el.disabled=locked);
  const have=['done','replay','pause'].includes(p);
  for(const id of ['save','seek','slow','study'])$(id).disabled=!have;
  txt('slow',p==='replay'?'Ⅱ 暂停':p==='pause'?'▷ 继续':'▷ 慢放');
  txt('cue',p==='ready'?'指针进入绿区时挥拍':p==='serve'?'现在瞄准 · 进入绿区挥拍':p==='strike'?'挥拍时机已锁定':p==='done'?'重试可保留本球来球和上次拍型':'拖动进度条逐帧查看');
  draw();
}
function prepare(seed,keep=false){
  cancelAnimationFrame(raf);
  s=G.setup(seed);
  if(!keep)training=null;
  txt('coach','');
  angles=keep?angles:{yaw:s.yaw,pitch:s.pitch};
  t=0;record=null;pausedAt=null;
  txt('seedBtn','球种 #'+seed);
  txt('spin',s.name+' · '+Math.hypot(...s.feed.incoming.spin_rps).toFixed(1)+' rps');
  $('seek').value=0;
  for(const id of ['offset','dist','rpm'])txt(id,'—');
  layoutScore();showAngles();
  const side=s.target[0]>.08?'右':s.target[0]<-.08?'左':'中';
  state('ready','瞄准橙色靶心','目标在'+side+'路。左右调方向，上开下压。按开始后，等指针到中央再按一次挥拍。');
}
function adjust(k,value){
  if(!['ready','serve'].includes(phase))return;
  angles[k]=E.clamp(value,+$(k).min,+$(k).max);
  showAngles();draw();
}
function finish(save=true){
  cancelAnimationFrame(raf);
  const {result:r,score}=record,ms=r.command?.offsetMs;
  t=G.stop(s,r);layoutScore();
  txt('offset',r.command?signed(Math.round(ms))+' ms':'—');
  txt('dist',score.error==null?'—':Math.round(score.error*100)+' cm');
  txt('rpm',r.contact?Math.hypot(...r.contact.spinRps).toFixed(1)+' rps':'—');
  const titles={NO_SWING:'未挥拍',MISS_RACKET:ms<0?'挥早了':'挥晚了',OUTBOUND_LONG:'回球过长',LANDED_OWN_HALF:'落在己方',
    INSUFFICIENT_FORWARD_REBOUND:'回球未向前',OUTBOUND_NET_HIT:'回球触网',LANDED_OUTSIDE_TABLE:'落点出界'};
  const msg=score.points===100?'正中靶心！':score.points>=40?'命中目标！':score.points?'有效回球':titles[r.status]||'未能回球';
  let hint;
  if(!r.command)hint='开球后再次按空格，或在绿区轻触球场挥拍。';
  else if(!r.contact)hint='没有碰到球，等指针到绿区中央再挥拍。';
  else if(r.contact.rim)hint='擦到拍边，试试让指针更靠近绿区中央。';
  else if(score.points===100)hint='距离靶心不超过 7 cm。下一球试试不同旋转。';
  else if(r.landing){
    const [dx,dy]=s.target.map((v,i)=>v-r.landing[i]);
    hint=[Math.abs(dx)>.05?(dx>0?'向右':'向左')+'调方向':'',Math.abs(dy)>.05?(dy>0?'稍微开拍':'稍微压拍'):''].filter(Boolean).join('，')+'，再试一次。';
  }else hint=r.status==='OUTBOUND_LONG'?'下次稍微压拍，缩短回球。':'下次稍微开拍，提高过网高度。';
  if(training&&training.seed===s.seed){
    txt('coach','本次 '+score.points+' 分 · 修正参考 '+training.score.points+' 分。点拟合可对照。');
  }
  state('done',msg,scores.length===4?'五球总分 '+$('total').textContent+' / 500。'+hint:hint);
}
function timeNow(){return (performance.now()-start)/1000;}
function strike(){
  t=Math.min(s.trigger+.14,timeNow()*.22);
  const late=t>=s.trigger+.14;
  record=G.play(s.seed,late?null:{...angles,offsetMs:Math.round((t-s.trigger)*1e6)/1000});
  state('strike',late?'错过时机':'挥拍完成',late?'本球未挥拍。':'观察第一落点。白色轨迹为来球，绿色轨迹为回球。');
}
function loop(){
  if(pausedAt!==null)return;
  if(phase==='serve'||phase==='strike'){
    t=timeNow()*.22;
    if(phase==='serve'&&t>=s.trigger+.14)strike();
  }else if(phase==='replay')t=timeNow()*.1;
  else return;
  if(record&&t>=G.stop(s,record.result))return finish(phase==='strike');
  draw();raf=requestAnimationFrame(loop);
}
function action(){
  if(phase==='ready'){
    start=performance.now();
    state('serve','看准时机','指针进入绿区时，按空格或轻触球台挥拍。');
    loop();
  }else if(phase==='serve')strike();
  else if(phase==='done'){
    scores=scores.length===4?[]:[...scores,record.score.points];
    prepare((s.seed+1)%1000000);
  }else if(phase==='pause'||phase==='replay')finish(false);
}
function slow(){
  if($('slow').disabled)return;
  cancelAnimationFrame(raf);
  if(phase==='replay')return state('pause','定格观察','用进度条查看球拍、触球和落点。');
  if(phase==='done'||t>=G.stop(s,record.result))t=0;
  start=performance.now()-t*10000;
  state('replay','慢动作回放','播放上一次计算结果。暂停后可拖动时间。');loop();
}
function load(data){
  const restored=Review.read(data);training=null;
  scores=[];prepare(restored.seed);
  record=restored;
  if(record.result.command)angles={yaw:record.result.command.yaw,pitch:record.result.command.pitch};
  showAngles();finish();slow();
}
$('seek').oninput=()=>{
  cancelAnimationFrame(raf);t=G.stop(s,record.result)*$('seek').value/1000;
  state('pause','定格观察','拖动进度条查看球拍和球的位置。');
};
for(const k of knobs)$(k).oninput=()=>adjust(k,+$(k).value);
for(const button of document.querySelectorAll('[data-change]')){
  const [k,step]=button.dataset.change.split(',');
  button.onclick=()=>adjust(k,angles[k]+Number(step));
}
$('action').onclick=action;
$('court').onpointerdown=e=>{if(e.isPrimary&&e.button===0&&['ready','serve'].includes(phase))action();};
$('retry').onclick=()=>prepare(s.seed,true);
$('slow').onclick=slow;
$('seedBtn').onclick=()=>{
  if(!['ready','done'].includes(phase))return notice('请先结束当前回合');
  $('seed').value=s.seed;$('choose').showModal();
};
$('cancel').onclick=()=>$('choose').close();
$('chooseForm').onsubmit=e=>{e.preventDefault();scores=[];prepare(+$('seed').value);$('choose').close();};
$('save').onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(G.pack(record))],{type:'application/json'}));
  link.download='landing-'+s.seed+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1200);
};
$('open').onclick=()=>{if(['ready','done'].includes(phase))$('file').click();else notice('请先结束当前回合');};
$('file').onchange=async()=>{
  const file=$('file').files[0];if(!file)return;
  try{
    if(file.size>2**20)throw Error('回放文件过大');
    load(JSON.parse(await file.text()));
  }catch{notice('载入失败，请选择本练习导出的有效 JSON');}
  $('file').value='';
};
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||$('choose').open)return;
  const map={ArrowUp:['pitch',1],ArrowDown:['pitch',-1],ArrowLeft:['yaw',-1],ArrowRight:['yaw',1]};
  if(map[e.code]){
    e.preventDefault();const [k,d]=map[e.code];adjust(k,angles[k]+d);
  }else if(['Space','KeyR','KeyS'].includes(e.code)){
    e.preventDefault();if(e.repeat)return;
    if(e.code==='Space')action();else if(e.code==='KeyR')prepare(s.seed,true);else slow();
  }
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&['serve','strike','replay'].includes(phase)){cancelAnimationFrame(raf);pausedAt=performance.now();}
  else if(!document.hidden&&pausedAt!==null){start+=performance.now()-pausedAt;pausedAt=null;loop();}
});
$('study').onclick=()=>{
  if(record) location.href='./review/index.html'+Club.fragment(record,training||record);
};
prepare(2448);
if(location.hash)try{
  const {b}=Club.decode(location.hash);
  if(!b.result.command)throw Error();
  prepare(b.seed);training=b;
  const {yaw,pitch,offsetMs}=b.result.command;
  angles={yaw,pitch};showAngles();draw();
  txt('coach','已带入 B 拍型 · 参考时机 '+signed(offsetMs.toFixed(2))+' ms，仍需亲自挥拍。');
}catch{notice('无效回传，已保留默认球。');}
const resize=new ResizeObserver(draw);
resize.observe($('court'));resize.observe($('meter'));
})(Landing,GameEngine,ServeBank);
