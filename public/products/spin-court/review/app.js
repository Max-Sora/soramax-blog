(function(Q,G,R,V){
'use strict';
const $=id=>document.getElementById(id),set=(id,text)=>$(id).textContent=text;
const fmt=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const sign=x=>(x>0?'+':'')+fmt(x);
const cm=x=>fmt(100*x,2);
let a,b,d,t,end,view,frame,playing=false,fit,slot,version=0;
const fields=[['pitch','拍面开合',-45,20,1],['yaw','左右方向',-25,25,1],['offsetMs','挥拍时机',-400,400,.001]];
const status={LANDED_OPPONENT:'有效回球',MISS_RACKET:'漏球',NO_SWING:'未挥拍',OUTBOUND_NET_HIT:'触网',
  OUTBOUND_LONG:'出界过长',LANDED_OWN_HALF:'己方落台',LANDED_OUTSIDE_TABLE:'侧边出界',
  INSUFFICIENT_FORWARD_REBOUND:'未向前反弹',OUTBOUND_REVERSED:'反向出界',OUTBOUND_TIMEOUT:'飞行超时'};
function warn(e){
  set('warning',e?.message||'');
  if(e)$('warning').scrollIntoView({block:'nearest'});
}
function camera(mode){
  view=mode==='top'?{az:-Math.PI/2,el:Math.PI/2}:{az:-.65,el:.54};
  for(const k of ['iso','top'])$(k).setAttribute('aria-pressed',String(k===mode));
  if(d)draw();
}
function draw(){
  $('seek').value=Math.round(1000*t/end);set('time',Math.round(t*1000)+' ms');
  V.court(a,b,t,view);V.chart(d,t,end);
  const f=d.frames;
  const has=f.length&&t>=f[0].t&&t<=f.at(-1).t;
  set('gap',has?fmt(f[R.nearest(d,t)].mm)+' mm':'—');
  const phase=r=>t>=G.stop(G.setup(r.seed),r.result)-1e-9?'结束':t>=r.result.contact?.t?'回球':'来球';
  set('now','A '+phase(a)+'   /   B '+phase(b));
}
function pause(){cancelAnimationFrame(frame);playing=false;set('play','▶ 慢放');}
function seek(sec){pause();t=Math.max(0,Math.min(end,sec));draw();}
$('play').onclick=()=>{
  if(playing)return pause();
  if(t>=end-.0001)t=0;
  playing=true;set('play','Ⅱ 暂停');
  const start=performance.now()-t*4000;
  function tick(){
    t=Math.min(end,(performance.now()-start)/4000);draw();
    if(t===end)return pause();
    frame=requestAnimationFrame(tick);
  }
  tick();
};
document.onvisibilitychange=()=>{if(document.hidden)pause();};
$('seek').oninput=()=>seek(+$('seek').value*end/1000);
for(const id of ['top','iso'])$(id).onclick=()=>camera(id);
for(const id of ['chart','court']){
  const el=$(id);let drag;
  // Consume the gesture here so a fast release cannot swallow the next tap.
  el.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault();},{passive:false});
  el.onpointerdown=e=>{
    if(e.button||drag)return;
    el.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,id:e.pointerId,...view};
    if(id==='chart')el.onpointermove(e);
  };
  el.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return;
    if(id==='chart')seek(end*(e.clientX-el.getBoundingClientRect().left-4)/(el.clientWidth-8));
    else{
      view.az=drag.az-(e.clientX-drag.x)*.008;
      view.el=Math.max(.18,Math.min(Math.PI/2,drag.el+(e.clientY-drag.y)*.008));
      for(const k of ['top','iso'])$(k).setAttribute('aria-pressed','false');
      draw();
    }
  };
  el.onlostpointercapture=el.onpointercancel=el.onpointerup=e=>{if(e.pointerId===drag?.id)drag=null;};
}
let segment='in',fitTimer;
function refit(){
  clearTimeout(fitTimer);
  fit=null;
  for(const k of ['csv','raw','inspect'])$(k).disabled=true;
  set('fit','正在用球心序列拟合…');
  for(const k of ['in','out'])$(k+'Fit').setAttribute('aria-pressed',String(segment===k));
  fitTimer=setTimeout(()=>{
    try{
      fit=Club.estimate(segment==='in'?a:b,segment);
      const display=v=>v.map(x=>fmt(x,3)).join(' / ');
      set('fit','初速 XYZ '+display(fit.world.slice(0,3))+' m/s · 旋转 XYZ '+display(fit.world.slice(3))+
        ' rps · 旋转标准差 '+display(fit.sd)+' rps · 训练 '+fit.run.n+' 帧，留出 '+fit.run.validation.n+
        ' 帧，留出 RMSE '+fit.run.validation.rmse.toExponential(2)+' mm。'+(fit.weak?'警告　旋转约束弱，勿仅凭低残差判断。':'仅限合成球。'));
      for(const k of ['csv','raw','inspect'])$(k).disabled=false;
    }catch(e){set('fit',e.message+'，可改选来球。');}
  },100);
}
$('inFit').onclick=()=>{segment='in';refit();};
$('outFit').onclick=()=>{segment='out';refit();};
$('inspect').onclick=()=>location.href='../replay/index.html'+Club.fragment(a,b,segment);
$('train').onclick=()=>location.href='../index.html'+Club.fragment(a,b);
$('raw').onclick=()=>save('flight-'+a.seed+'.json',fit.input);
function clearProof(info='保存对照包，用本机工具复算后载入。网页只展示报告，无法验证文件来源。'){
  for(const id of ['A','B'])set('proof'+id,id+' · 未核验 · 净空未知 · 拍台未知');
  set('proofInfo',info);
}
$('readProof').onclick=()=>$('proofFile').click();
$('proofFile').onchange=async()=>{
  const file=$('proofFile').files[0],stamp=version;
  $('proofFile').value='';
  if(!file)return;
  clearProof();
  try{
    if(file.size>65536)throw Error('报告过大');
    const data=JSON.parse(await file.text());
    if(stamp!==version)return;
    const result=FixedProof.read(data,[a,b]);
    for(const [i,id] of ['A','B'].entries())set('proof'+id,id+' · '+result[i]);
    set('proofInfo','外部报告 · 已匹配本次 A/B 参数。文件来源未经认证。修改参数后需重新复算。');
  }catch(e){if(stamp===version)clearProof('未载入 · '+(e instanceof SyntaxError?'无效 JSON':e.message));}
};
function update(message,atEnd=true){
  clearProof();
  refit();$('train').disabled=!b.result.command;
  pause();version++;$('solve').disabled=false;warn();
  d=Q.compare(a,b);
  const s=G.setup(a.seed);
  end=Math.max(G.stop(s,a.result),G.stop(s,b.result));
  t=atEnd?end:Math.min(t,end);
  set('seed','#'+a.seed+' · '+s.name);
  set('advice',message);
  set('gain',d.gain===null?'未落台的回球没有靶心距离。':Math.abs(d.gain)<.00001?'两球距靶心相同':(d.gain>0?'B 更接近靶心 ':'B 远离靶心 ')+cm(Math.abs(d.gain))+' cm');
  set('rms',d.frames.length?'共同段 RMS '+fmt(d.rms)+' mm':'无共同回球段');
  $('delta').disabled=!d.frames.length;
  $('stats').replaceChildren();
  for(const [rec,key,loc] of [[a,'a',d.la],[b,'b',d.lb]]){
    const r=rec.result,c=r.command;
    set(key+'Err',loc?cm(loc.error):'—');
    set(key+'Status',(status[r.status]||r.status)+' · '+rec.score.points+' 分');
    const row=$('stats').insertRow();row.className=key==='a'?'orange':'mint';
    for(const v of [key.toUpperCase(),c?c.pitch+'°':'—',c?c.yaw+'°':'—',fmt(c?.offsetMs,3),
      loc?sign(loc.dx*100):'—',loc?sign(loc.dy*100):'—',r.contact?fmt(R.norm(r.contact.spinRps)):'—',rec.score.points])row.insertCell().textContent=v;
  }
  const h=b.result.clearance;
  set('netCheck','训练只按落台与靶距计分。B 训练模型净空 '+(h==null?'未知':fmt(h*1000,2)+' mm')+'。');
  const cmd=Q.command(b);
  for(const [id] of fields){
    $(id).value=cmd[id];
    set(id+'Value',id==='offsetMs'?fmt(cmd[id],3)+' ms':cmd[id]+'°');
  }
  draw();
}
async function propose(){
  const stamp=++version;
  const locks=Object.fromEntries(fields.map(([k])=>[k,$(k+'Lock').checked]));
  const baseline=b;
  const it=Q.search(baseline,locks);
  $('solve').disabled=true;
  let step;
  try{
    do{
      step=it.next();
      if(!step.done){
        set('advice','正在复算 · 已试 '+step.value+' 组');
        await new Promise(ok=>setTimeout(ok,0));
      }
      if(stamp!==version)return;
    }while(!step.done);
  }catch(e){warn(e);return;}
  finally{if(stamp===version)$('solve').disabled=false;}
  const result=step.value;
  if(!result.found)return update(result.reason+'。保留 B，试过 '+result.attempts+' 组。');
  b=result.record;
  const orig=a.result.command,c=b.result.command;
  let msg=orig?'相对 A，开合 '+sign(c.pitch-orig.pitch)+'°，方向 '+sign(c.yaw-orig.yaw)+'°，时机 '+sign(c.offsetMs-orig.offsetMs)+' ms。':'为未挥拍记录添加一次准点挥拍。';
  if(result.retimed)msg+='已改用准点时机。';
  update(msg+'复算 '+result.attempts+' 组。');
}
function load(raw){
  const data=Q.unpack(raw);
  a=data.a;b=data.b||a;segment='in';
  for(const [k] of fields){$(k+'Lock').checked=false;$(k).disabled=false;}
  update(data.b?'已恢复对照包。锁定要保留的 B 参数，再寻找修正。':'正在计算修正…');
  if(!data.b)propose();
}
for(const [id,label,min,max,step] of fields){
  const box=document.createElement('div');box.className='slider';
  box.innerHTML='<b>'+label+'</b><output id="'+id+'Value"></output><label><input type="checkbox" id="'+id+'Lock">锁定</label>'+
    '<input type="range" min="'+min+'" max="'+max+'" step="'+step+'" id="'+id+'" aria-label="'+label+'">';
  $('fields').append(box);
  $(id+'Lock').onchange=()=>{
    if($('solve').disabled){version++;$('solve').disabled=false;set('advice','已取消搜索，请按新约束重新求解。');}
    $(id).disabled=$(id+'Lock').checked;
  };
  $(id).oninput=()=>{
    if(!b.result.command&&$('offsetMsLock').checked){$(id).value=Q.command(b)[id];set('advice','当前锁定为未挥拍，请先解锁时机。');return;}
    const cmd=Q.command(b);cmd[id]=+$(id).value;
    b=G.play(a.seed,cmd);update('B 已用原游戏引擎重新计算。锁定参数后可再次求解。');
  };
}
$('solve').onclick=propose;
$('reset').onclick=()=>{
  b=a;for(const [id] of fields){$(id+'Lock').checked=false;$(id).disabled=false;}
  update('B 已还原为原球，锁定已清除。');
};
$('demo').onclick=()=>load(ReviewExample);
for(const id of ['A','B'])$('load'+id).onclick=()=>{slot=id;$('file').click();};
$('file').onchange=async()=>{
  const f=$('file').files[0];if(!f)return;
  const selected=slot,stamp=version;$('file').value='';
  try{
    if(f.size>2**20)throw Error('文件上限 1 MiB');
    const raw=JSON.parse(await f.text());
    if(stamp!==version)throw Error('参数已改变，请重新选择文件');
    if(selected==='A')load(raw);
    else{
      const next=Q.read(raw);Q.same(a,next);b=next;
      update('已核验同种子、同发球和模型，B 为导入的真实游戏记录。');
    }
  }catch(e){warn(e instanceof SyntaxError?Error('无法解析 JSON'):e);}
};
function save(name,data){
  const json=name.endsWith('.json'),a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([json?JSON.stringify(data):data],{type:json?'application/json':'text/csv;charset=utf-8'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
$('saveA').onclick=()=>save('A-'+a.seed+'.json',G.pack(a));
$('saveB').onclick=()=>save('B-'+b.seed+'.json',G.pack(b));
$('pair').onclick=()=>save('review-'+a.seed+'.json',Q.pack(a,b));
$('delta').onclick=()=>save('distance-'+a.seed+'.csv',Q.differences(a,b));
$('csv').onclick=()=>save(segment+'-'+a.seed+'.csv',fit.csv);
camera('iso');
if(location.hash)try{
  const data=Club.decode(location.hash);
  load(Q.pack(data.a,data.b));segment=data.leg;
  if(JSON.stringify(data.a.result.command)===JSON.stringify(data.b.result.command))propose();
  else refit();
}catch(e){load(ReviewExample);warn(Error('本球链接无效，已打开示例'));}
else load(ReviewExample);
const resize=new ResizeObserver(draw);resize.observe($('court'));resize.observe($('chart'));
})(Review,Landing,FitReplay,ReviewView);
