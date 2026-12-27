(function() {
  'use strict';
  const $=id=>document.getElementById(id), R=FitReplay;
  const fmt=(x,n=3)=>Number.isFinite(x)?x.toFixed(n):'—';
  const signed=x=>(x>0?'+':'')+fmt(x);
  const tms=f=>f.t*1000;
  const presets={iso:[-.57,.48],top:[0,Math.PI/2],side:[0,0]};
  let runs,side,index,view,playing=false,timer,positions,timeAt,paired=false;
  const current=()=>runs[side], second=()=>runs[side==='A'?'B':'A'];
  const compared=()=>paired?second():null;
  function camera(key='iso'){
    const [az,el]=presets[key];
    view={az,el,zoom:1,focus:false,key};
    cameraButtons();
  }
  function cameraButtons(){
    for(const e of document.querySelectorAll('[data-view]'))e.setAttribute('aria-pressed',e.dataset.view===view.key);
    $('focus').textContent=view.focus?'全景':'局部';
  }
  function initialize(){
    const {stereo,control,truth}=ReplayExample;
    runs={A:{...R.stereo(stereo,undefined,truth),name:'六分量拟合',demo:true},
      B:{...R.stereo(stereo,control,truth),name:'已知 ωy',demo:true}};
    camera();
    select('A',.32);
  }
  function select(key,ts){
    pause();
    side=key;
    paired=R.paired(runs.A,runs.B);
    const run=current(),other=compared();
    index=R.nearest(run,ts);
    document.body.classList.toggle('control',key==='B');
    const synthetic=run.source==='synthetic';
    $('source').textContent=synthetic?'合成数据':'实测输入 · 用户标注';
    $('source').classList.toggle('measured',!synthetic);
    for(const id of ['a','b']){
      const set=runs[id.toUpperCase()];
      $(id).querySelector('span').textContent=set.name;
      $(id).title=set.name+' · '+(set.source==='synthetic'?'仿真':'实测');
      $(id).setAttribute('aria-pressed',id.toUpperCase()===side);
    }
    $('obsName').textContent=run.cameras?'重建点':'观测点';
    $('clock').textContent=run.cameras?'相机 B − A  '+signed(run.clock)+' ms':'无相机数据';
    $('rays').disabled=!run.cameras;
    $('truth').disabled=!run.frames[0].exact;
    for(const id of ['rays','truth']) if($(id).disabled)$(id).checked=false;
    document.querySelector('.chartkey').classList.toggle('single',!other);
    document.querySelectorAll('.chartkey b').forEach(b=>b.classList.toggle('chosen',b.textContent===side));
    $('seek').min=tms(run.frames[0]);$('seek').max=tms(run.frames.at(-1));
    $('count').textContent=other?'同源逐帧对照':'仅显示当前组';
    const list=document.querySelector('#metrics tbody');
    list.replaceChildren();
    for(const k of ['A','B']){
      const d=runs[k], row=list.insertRow();
      if(k===side)row.className='active';
      const values=other||k===side?[fmt(d.train.rmse),fmt(d.validation.rmse),fmt(d.validation.max)]:['—','—','—'];
      for(const v of [k,...values]) row.insertCell().textContent=v;
    }
    $('note').textContent=!other?'来源、采样或划分不同，已停用成对比较。':
      'B − A 留出 RMSE  '+signed(runs.B.validation.rmse-runs.A.validation.rmse)+' mm。';
    if(run.demo) $('note').textContent+=side==='A'?'旋转弱可辨识。':'B 固定仿真真值 ωy = 15 rps。';
    else if(run.warnings?.length)$('note').textContent+='拟合有诊断警告，详见参数。';
    const label=run.demo?'双机合成示例 · '+(key==='B'?'已知 ωy':'六分量拟合'):run.origin;
    $('bridge').hidden=false;
    $('leg').textContent=$('origin').textContent='当前 '+key+' · '+label+' · '+run.frames.length+' 帧';
    render();
  }
  function redraw(){
    const flags={factor:Number($('factor').value)};
    for(const id of ['observed','model','rays','truth']) flags[id]=$(id).checked&&!$(id).disabled;
    positions=ReplayDraw.scene(current(),index,view,flags,side);
  }
  function render(){
    const run=current(),f=run.frames[index],hold=index>=run.n;
    $('stage').textContent=hold?'留出段':'训练段';
    $('stage').classList.toggle('hold',hold);
    $('frame').textContent=(index+1)+' / '+run.frames.length;
    $('stampTime').textContent=fmt(tms(f),2)+' ms';
    $('error').textContent=fmt(f.mm);
    $('frameDiff').textContent=compared()?'本帧 B − A  '+signed(runs.B.frames[index].mm-runs.A.frames[index].mm)+' mm':'未配对';
    $('angle').textContent=run.cameras?fmt(f.angle,2)+'°':'—';
    $('px').textContent=run.cameras?fmt(f.px)+' px':'—';
    $('time').textContent=fmt(tms(f),1)+' / '+fmt(tms(run.frames.at(-1)),1)+' ms';
    $('seek').value=tms(f);
    $('seek').setAttribute('aria-valuetext',$('stampTime').textContent);
    $('prev').disabled=index===0;
    $('next').disabled=index===run.frames.length-1;
    $('xyz').replaceChildren();
    for(let i=0;i<3;i++){
      const row=$('xyz').insertRow();
      for(const v of ['XYZ'[i],fmt(f.obs[i],5),fmt(f.pred[i],5),signed(f.delta[i])]) row.insertCell().textContent=v;
    }
    redraw();
    timeAt=ReplayDraw.plot(run,compared(),index,side);
  }
  function pause(){
    clearTimeout(timer);playing=false;
    $('play').textContent='▶';$('play').setAttribute('aria-label','播放');
  }
  function play(){
    if(playing)return pause();
    const run=current();
    if(index===run.frames.length-1)index=0;
    $('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停');
    playing=true;
    const t0=performance.now(), offset=run.frames[index].t;
    const speed=Number($('rate').value);
    function tick(){
      const elapsed=offset+(performance.now()-t0)*speed/1000;
      while(index+1<run.frames.length&&run.frames[index+1].t<=elapsed)index++;
      render();
      if(index===run.frames.length-1)return pause();
      const due=t0+(run.frames[index+1].t-offset)*1000/speed;
      timer=setTimeout(tick,Math.max(33,due-performance.now()));
    }
    tick();
  }
  function seek(j){
    pause();index=Math.min(current().frames.length-1,Math.max(0,j));render();
  }
  $('a').onclick=()=>select('A',current().frames[index].t);
  $('b').onclick=()=>select('B',current().frames[index].t);
  $('play').onclick=play;
  $('rate').onchange=()=>{if(playing){pause();play();}};
  $('seek').oninput=()=>seek(R.nearest(current(),Number($('seek').value)/1000));
  $('seek').onkeydown=e=>{
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();
      seek(index+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1));
    }
  };
  $('prev').onclick=()=>seek(index-1);$('next').onclick=()=>seek(index+1);
  $('validation').onclick=()=>seek(current().n);
  $('demo').onclick=initialize;
  document.onkeydown=e=>{
    if(document.querySelector('dialog[open]')||e.target.matches('select,input,button'))return;
    if(e.key==='ArrowLeft')seek(index-1);
    else if(e.key==='ArrowRight')seek(index+1);
    else if(e.code==='Space')play();else return;
    e.preventDefault();
  };
  for(const el of document.querySelectorAll('.layers input,.layers select'))el.onchange=redraw;
  for(const el of document.querySelectorAll('[data-view]'))el.onclick=()=>{camera(el.dataset.view);redraw();};
  $('home').onclick=()=>{camera();redraw();};
  $('focus').onclick=()=>{view.focus=!view.focus;view.zoom=view.focus?6:1;cameraButtons();redraw();};
  function zoom(factor){view.zoom=Math.min(14,Math.max(.55,view.zoom*factor));redraw();}
  $('in').onclick=()=>zoom(1.25);$('out').onclick=()=>zoom(.8);
  $('scene').onwheel=e=>{e.preventDefault();zoom(e.deltaY>0?.9:1.1);};
  function drag(canvas,chart){
    let active=null;
    function update(e){
      if(e.pointerId!==active?.id)return;
      const dx=e.clientX-active.x,dy=e.clientY-active.y;
      if(chart){
        const ts=timeAt(e.clientX-canvas.getBoundingClientRect().left);
        seek(R.nearest(current(),ts));
      }else if(Math.hypot(dx,dy)>3){
        active.rotated=true;
        view.az=active.az-dx*.008;view.el=Math.min(Math.PI/2,Math.max(0,active.el+dy*.008));
        view.key='';cameraButtons();redraw();
      }
    }
    canvas.onpointerdown=e=>{
      if(e.button||active)return;
      canvas.setPointerCapture(e.pointerId);
      active={x:e.clientX,y:e.clientY,az:view.az,el:view.el,id:e.pointerId};
      update(e);
    };
    canvas.onpointermove=update;
    canvas.onpointerup=e=>{
      if(active?.id!==e.pointerId)return;
      update(e);
      if(!chart&&!active.rotated){
        const rect=canvas.getBoundingClientRect();
        let min=16, found=-1;
        positions.forEach(([x,y],i)=>{
          const d=Math.hypot(x+rect.left-e.clientX,y+rect.top-e.clientY);
          if(d<min){min=d;found=i;}
        });
        if(found>=0)seek(found);
      }
      active=null;
    };
    canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(active?.id===e.pointerId)active=null;};
  }
  drag($('scene'),false);drag($('plot'),true);
  $('load').onclick=()=>{pause();$('upload').reset();$('slot').value=side;$('failure').textContent='';$('loader').showModal();};
  for(const btn of document.querySelectorAll('[data-close]'))btn.onclick=()=>btn.closest('dialog').close();
  $('upload').onsubmit=async e=>{
    e.preventDefault();
    const file=$('file').files[0],slot=$('slot').value,source=$('kind').value;
    try{
      if(!file||file.size>8*1024*1024)throw Error('文件大小上限 8 MiB');
      const text=(await file.text()).trim();
      const next=/\.csv$/i.test(file.name)?Club.restoreCSV(text,source):Club.flightFile(JSON.parse(text));
      if(next.source!=='synthetic')throw Error('仅接受合成示例');
      const kind=/\.csv$/i.test(file.name)?(text.startsWith('source,run,split,')?'误差 CSV':'预测 CSV'):
        next.cameras?'双机重建':'自定义位置';
      runs[slot]={...next,name:'导入 '+slot,origin:'本地导入 · '+kind};
      $('loader').close();
      camera();
      select(slot,next.frames[next.n].t);
    }catch(err){$('failure').textContent='未载入 · '+err.message;}
  };
  $('save').onclick=()=>{
    const link=document.createElement('a');
    const blob=new Blob([R.exportCSV(current(),side,second())],{type:'text/csv;charset=utf-8'});
    link.href=URL.createObjectURL(blob);
    link.download='residuals-'+side+'-'+current().source+'.csv';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  $('explain').onclick=()=>{
    pause();
    const r=current(), f=r.frames[index], lines=['组 '+side+' · '+r.name];
    if(r.vel){
      const a=R.angles(r.vel);
      lines.push('初速 XYZ  '+r.vel.map(x=>fmt(x)).join(' / ')+' m/s',
        '方位角 '+fmt(a.yaw)+'°   仰角 '+fmt(a.elevation)+'°',
        '旋转 XYZ  '+r.spin.map(x=>fmt(x)).join(' / ')+' rps',
        '固定分量  '+(Object.entries(r.known).map(([k,v])=>k+' = '+v).join(' · ')||'无'),
        '拟合警告  '+(r.warnings.join(', ')||'无'),
        '原始视差角 '+fmt(f.angle,6)+'°',
        '相机中心与重建点复算 '+fmt(f.rayAngle,6)+'°',
        '名义单轴分辨率 '+fmt(f.sd)+' mm');
    }else lines.push('CSV 无相机与初始状态，无法核验角度。');
    if(f.exact) lines.push('观测对真值 '+fmt(1000*R.norm(R.diff(f.obs,f.exact)))+' mm',
      '拟合对真值 '+fmt(1000*R.norm(R.diff(f.pred,f.exact)))+' mm');
    $('params').textContent=lines.join('\n');
    $('details').showModal();
  };
  initialize();
  if(location.hash){
    $('bridge').hidden=false;
    try{
      const {a,b,leg}=Club.decode(location.hash);
      const flight=Club.estimate(leg==='in'?a:b,leg);
      const name=leg==='in'?'本球来球':'B 回球';
      runs.A={...flight.run,name,origin:'#'+a.seed+' · '+name+(leg==='out'?' · 已绕 Z 转 180°':'')};
      runs.B={...runs.B,name:'双机示例'};
      $('back').hidden=false;
      $('back').textContent='← 历史纠偏 #'+a.seed;
      $('back').onclick=()=>location.href='../review/index.html'+Club.fragment(a,b,leg);
      select('A',flight.run.frames[flight.run.n].t);
    }catch(e){
      $('back').hidden=false;
      $('back').textContent='链接无效 · 返回纠偏';
      $('back').onclick=()=>location.href='../review/index.html';
    }
  }
  const resize=new ResizeObserver(render);
  resize.observe($('scene'));resize.observe($('plot'));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
})();
