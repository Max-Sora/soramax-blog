'use strict';
const $=id=>document.getElementById(id);
const S=SignalSpectrum,IO=SignalIO,Plot=SignalPlot;
const fmt=v=>v==null?'—':Plot.fmt(v);
const initial={fs:48000,n:1024,hz:1234.5,hzB:1234.5,phase:-60,ampB:0.8,noise:0};
const examples={normal:{},lead:{phase:48,n:1500},mismatch:{hzB:1432},weak:{noise:1.8},flat:{ampB:0}};
let record,result,origin,event=0,cursor=null,revision=0;
function fail(error){
  $('alert').textContent=(result?'仍显示上次成功分析。':'')+error.message;
  $('alert').hidden=false;
}
function settings(){
  return {event,cursor,log:$('log').checked,fullTime:$('fullTime').checked,fullSpectrum:$('fullSpectrum').checked};
}
function render(){
  const count=result.events.length;
  $('prev').disabled=event<=0;
  $('next').disabled=event+1>=count;
  $('trigger').textContent=count?'触发 '+(event+1)+' / '+count:'未触发';
  $('plot').innerHTML=Plot.svg(record,result,settings());
  $('cursor').textContent=cursor?Plot.readout(record,result,cursor):'点图读取最近样点或频点';
  $('clear').disabled=!cursor;
}
function update(data=record,source=origin){
  try{
    if(!$('level').value||!$('hyst').value)throw Error('请输入触发电平和回差');
    const r=S.analyze(data,{window:$('window').value,trigger:{source:$('channel').value,
      edge:$('edge').value,level:Number($('level').value),hysteresis:Number($('hyst').value)}});
    result=r;record=data;origin=source;event=0;cursor=null;
    $('alert').hidden=true;
    const s=r.summary,p=s.phase;
    $('type').textContent=source.demo?'仿真':'本地 CSV · 来源未核验';
    $('filename').textContent=source.label;
    $('meta').textContent=s.n+' 点 · '+fmt(s.fs)+' Sa/s · 样点间隔 '+fmt(s.dt*1e6)+' µs · A = '+data.labels[0]+'　B = '+data.labels[1];
    const metrics=[...['a','b'].map(k=>{
      const ch=s[k];
      return [k.toUpperCase()+' 路主峰'+(ch.reasons.length?' · 仅供检查':''),ch.frequencyHz?fmt(ch.frequencyHz)+' Hz':'—',
        ch.peakBin==null?'无有效主峰':'FFT #'+ch.peakBin+' · '+fmt(ch.coarseHz)+' Hz',!!ch.reasons.length];
    }),['相位差 B − A',p?fmt(p.deltaDeg)+'°':'—',Plot.direction(p),!p],
      ['B 相对 A 的时延',p?fmt(p.delaySamples)+' 点':'—',p?'主值 '+fmt(p.delayS*1e6)+' µs':'未报告时延',!p]];
    $('metrics').innerHTML=metrics.map(([name,value,note,bad])=>'<div><small>'+name+'</small><b class="'+(bad?'uncertain':'')+'">'+value+'</b><small>'+note+'</small></div>').join('');
    const warnings=[];
    if(!p)warnings.push('相位置信不足。'+s.reasons.map(Plot.reason).join('，')+'。');
    if(!s.trigger.found)warnings.push('没有符合条件的触发沿，波形从首点显示。请检查通道、电平与回差。');
    $('warning').hidden=!warnings.length;
    $('warning').textContent=warnings.join(' ');
    $('rows').innerHTML=['a','b'].map(k=>{
      const ch=s[k];
      const cells=[k.toUpperCase(),fmt(ch.meanV),ch.peakBin??'—',fmt(ch.coarseHz),fmt(ch.frequencyHz),fmt(ch.amplitudeV),fmt(ch.r2),
        ch.reasons.length?ch.reasons.map(code=>Plot.reason(k.toUpperCase()+'_'+code)).join('，'):'单路通过'];
      return '<tr>'+cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
    }).join('');
    $('stats').textContent='记录分辨率 '+fmt(s.recordBinHz)+' Hz · FFT 格距 '+fmt(s.binHz)+' Hz';
    $('quality').textContent='前后半段相位差变化 '+(s.driftDeg==null?'未评估':fmt(s.driftDeg)+'°')+
      '。频谱已减均值并按窗增益校正，虚线标记细化主峰。单频拟合无法排除采样前发生的混叠。';
    render();
  }catch(e){fail(e);}
}
function loadExample(){
  revision++;
  const config={...initial,...examples[$('preset').value]};
  for(const key of Object.keys(config))$(key).value=config[key];
  update(IO.synth(config),{demo:true,label:'正弦 '+config.hz+' / '+config.hzB+' Hz · 初相差 '+config.phase+'°'});
}
$('preset').onchange=loadExample;
$('synth').onsubmit=e=>{
  e.preventDefault();revision++;
  try{
    const cfg=Object.fromEntries(Object.keys(initial).map(k=>[k,Number($(k).value)]));
    update(IO.synth(cfg),{demo:true,label:'自定义数值 · 初相差 '+cfg.phase+'°'});
    if($('alert').hidden)$('preset').value='';
    $('generator').open=!$('alert').hidden;
  }catch(err){fail(err);}
};
$('open').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  const token=++revision;
  try{
    if(!/\.csv$/i.test(file.name)||file.type?.startsWith('audio/')||file.size>16*1024*1024)throw Error('只接受 16 MiB 以内的数值 CSV');
    const data=IO.parseCSV(await file.text());
    if(token===revision){
      update(data,{demo:false,label:file.name});
      if($('alert').hidden)$('preset').value='';
    }
  }catch(err){if(token===revision)fail(err);}
};
$('update').onclick=()=>update();
for(const id of ['channel','edge','level','hyst','window'])$(id).onchange=()=>update();
for(const id of ['log','fullTime','fullSpectrum'])$(id).onchange=()=>{cursor=null;render();};
$('prev').onclick=()=>{event--;cursor=null;render();};
$('next').onclick=()=>{event++;cursor=null;render();};
$('clear').onclick=()=>{cursor=null;render();};
$('plot').onclick=e=>{
  const rect=$('plot').querySelector('svg').getBoundingClientRect();
  cursor=Plot.nearest(result,settings(),(e.clientX-rect.left)*Plot.W/rect.width,(e.clientY-rect.top)*Plot.H/rect.height);
  render();
};
function save(name,text,type='text/csv;charset=utf-8'){
  const a=document.createElement('a');
  a.download=name;
  a.href=URL.createObjectURL(new Blob([text],{type}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$('samples').onclick=()=>save('samples.csv',IO.samplesCSV(record));
$('spectrum').onclick=()=>save('spectrum.csv',IO.spectrumCSV(result));
$('events').onclick=()=>save('triggers.csv',IO.triggersCSV(result));
$('json').onclick=()=>save('report.json',JSON.stringify(result.summary,null,2)+'\n','application/json');
$('svg').onclick=()=>save('scope.svg',Plot.svg(record,result,settings()),'image/svg+xml');
loadExample();
