'use strict';
const $=id=>document.getElementById(id);
const C=CanLab,V=CanView,escapeText=V.esc;
let result,slot,step=1,clock=0,playing=null,same,offline;
function row(m) {
  const tr=document.createElement('tr');
  function input(key,value,type='text',optional=false) {
    return '<td><input aria-label="'+key+'" data-key="'+key+'" type="'+type+'" value="'+escapeText(value??'')+'" '+
      (optional?'':'required')+(type==='number'?' min="0" step="1"':'')+'></td>';
  }
  tr.innerHTML=input('name',m.name)+input('id',C.hex(m.id,m.extended?8:3))+
    '<td><select aria-label="帧格式" data-key="extended"><option value="0">标准</option><option value="1" '+(m.extended?'selected':'')+'>扩展</option></select></td>'+
    '<td><input aria-label="远程帧" data-key="remote" type="checkbox" '+(m.remote?'checked':'')+'></td>'+
    input('dlc',m.dlc??0,'number')+input('fill',C.hex(m.fill??0,2).slice(2))+
    input('periodUs',m.periodUs??0,'number')+input('phaseUs',m.phaseUs??0,'number')+
    input('timeoutUs',m.timeoutUs??0,'number')+input('from',m.mute?.[0],'number',true)+input('to',m.mute?.[1],'number',true)+
    '<td><button type="button">移除</button></td>';
  tr.querySelector('button').onclick=()=>{tr.remove();dirty();};
  $('inputs').append(tr);
}
function readRow(tr) {
  const el=k=>tr.querySelector('[data-key="'+k+'"]');
  const val=k=>el(k).value.trim();
  const hex=k=>{
    if(!/^(?:0x)?[0-9a-f]+$/i.test(val(k))) throw Error('ID 和填充字节应为十六进制');
    return parseInt(val(k),16);
  };
  if(!!val('from')!==!!val('to')) throw Error('静默起止时间需要同时填写或同时留空');
  return {name:val('name'),id:hex('id'),extended:val('extended')==='1',remote:el('remote').checked,
    dlc:Number(val('dlc')),fill:hex('fill'),periodUs:Number(val('periodUs')),phaseUs:Number(val('phaseUs')),
    timeoutUs:Number(val('timeoutUs')),mute:val('from')?[Number(val('from')),Number(val('to'))]:null};
}
function notice(message) {
  $('alert').hidden=false;
  $('alert').textContent=message;
}
function dirty(){notice('设置已更改。运行仿真前，图表和导出仍使用上次结果。');}
function preset(){
  const cfg=CanScenarios[$('preset').value];
  $('inputs').replaceChildren();
  cfg.nodes.forEach(row);
  $('duration').value=cfg.windowUs;
  $('rate').value=cfg.kbps;
  run(cfg);
}
function run(config) {
  const r=C.simulate(config);
  stop();
  result=r;
  $('alert').hidden=true;
  same=r.timeline.find(s=>s.losses.some(l=>r.frames[l.node].base===r.frames[s.winner].base));
  offline=r.events.find(e=>e.state==='offline');
  $('time').max=r.config.windowUs;
  $('time').value=clock=offline?.t??r.config.windowUs;
  $('timeout').disabled=!offline;
  $('worst').disabled=r.worst==null;
  $('equal').disabled=!same;
  $('scale').textContent=r.config.kbps+' kbit/s · 释放窗口 '+r.config.windowUs+' µs';
  const worst=r.timeline[r.worst];
  const metrics=[['完成发送 · 含排空',r.timeline.length+' 帧'],['窗内占用 · 含帧间隔',(100*r.occupiedUs/r.config.windowUs).toFixed(1)+'%'],
    ['最长等待',worst?worst.waitUs+' µs':'—'],['心跳超时',r.events.filter(e=>e.state==='offline').length+' 次']];
  $('metrics').innerHTML=metrics.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('');
  $('round').replaceChildren();
  for (const s of r.timeline) $('round').append(new Option('#'+(s.index+1)+'　'+s.start+' µs　'+r.config.nodes[s.winner].name,s.index));
  $('round').disabled=!r.timeline.length;
  choose(same?.index??0);
  updateNodes();
}
function draw(){
  $('chart').innerHTML=V.timeline(result,slot?.index,clock);
  $('at').textContent=clock+' µs';
}
function updateNodes(){
  const r=result;
  $('nodes').innerHTML=r.config.nodes.map((m,k)=>{
    const st=r.stats[k], state=C.stateAt(r,k,clock);
    const history=st.events.map(e=>e.t+' '+V.states[e.state]).join(' → ');
    const worst=st.worst==null?'—':'<button data-index="'+st.worst+'">'+r.timeline[st.worst].waitUs+'</button>';
    return '<tr class="'+(state==='offline'?'grey':'')+'">'+['N'+(k+1)+' '+escapeText(m.name),(m.extended?'扩展 ':'标准 ')+C.label(m),
      m.periodUs||'单次',st.sent+' / '+st.skipped,st.losses,st.sent?(st.waitSumUs/st.sent).toFixed(1):'—',worst,V.states[state],history||'—']
      .map(x=>'<td>'+x+'</td>').join('')+'</tr>';
  }).join('');
  const events=r.events.filter(e=>e.t<=clock),last=events.at(-1),next=r.events[events.length];
  const describe=e=>r.config.nodes[e.node].name+' '+e.t+' µs '+V.states[e.state];
  $('heartbeat').textContent=(last?describe(last):'尚无心跳事件')+(next?'　→　'+describe(next):'');
}
function setClock(t){
  clock=t;
  $('time').value=t;
  draw();
  updateNodes();
}
function stop(){
  if(playing!==null) clearInterval(playing);
  playing=null;
  $('play').textContent='▶ 重播';
}
function choose(index){
  stop();
  slot=result.timeline[index];
  if(slot) $('round').value=slot.index;
  step=slot?.decision||1;
  draw();
  showBits();
  $('blocking').replaceChildren();
  if(!slot) { $('wait').textContent='调整相位或静默区间后重新运行。';return; }
  const f=result.frames[slot.winner];
  $('wait').textContent=V.breakdown(result,slot)+'。线上 '+f.bits+' 位（含 '+f.stuffBits+' 个填充位），帧间隔 3 位，下一轮最早 '+slot.free+' µs。';
  if(slot.waitUs) {
    const prior=result.timeline.slice(0,slot.index).filter(s=>s.free>slot.release);
    $('blocking').append('等待期间占用总线的帧');
    for(const s of prior.slice(0,16)) {
      const b=document.createElement('button');
      b.textContent='#'+(s.index+1)+' N'+(s.winner+1)+' · '+(s.free-Math.max(s.start,slot.release))+' µs';
      b.onclick=()=>choose(s.index);
      $('blocking').append(b);
    }
    if(prior.length>16) $('blocking').append('另有 '+(prior.length-16)+' 帧，详见时间线 CSV');
  }
}
function showBits(){
  const n=slot?.decision||1;
  $('back').disabled=step<=1;
  $('last').disabled=$('next').disabled=step>=n;
  $('play').disabled=n<=1;
  $('stats').textContent=slot?.decision?step+' / '+n+' 位':'';
  $('why').textContent=slot?V.explanation(result,slot,step):'窗口内没有就绪帧。';
  $('matrix').innerHTML=slot?.decision?V.matrix(result,slot,step):'';
  const cell=$('matrix').querySelector('.now');
  if(cell){
    const area=$('bits');
    area.scrollLeft=step===1?0:Math.max(0,cell.offsetLeft-area.clientWidth*.6);
  }
}
function go(n){stop();step=n;showBits();}
function save(name,data,type){
  const a=document.createElement('a');
  a.download=name;
  a.href=URL.createObjectURL(new Blob([data],{type}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$('config').oninput=dirty;
$('config').onsubmit=e=>{
  e.preventDefault();
  try{
    run({kbps:Number($('rate').value),windowUs:Number($('duration').value),nodes:Array.from($('inputs').children,readRow)});
    $('editor').open=false;
  }catch(err){notice(err.message+'。图表和导出仍使用上次结果。');}
};
$('add').onclick=()=>{
  const i=$('inputs').children.length;
  if(i>=12) return notice('最多 12 个虚拟节点。');
  row({name:'节点 '+(i+1),id:0x400+i,periodUs:2000,dlc:2});
  dirty();
};
$('preset').onchange=$('reset').onclick=preset;
$('time').oninput=e=>setClock(Number(e.target.value));
$('timeout').onclick=()=>setClock(offline.t);
$('worst').onclick=()=>choose(result.worst);
$('equal').onclick=()=>choose(same.index);
$('round').onchange=e=>choose(Number(e.target.value));
$('chart').onclick=e=>{const g=e.target.closest('[data-round]');if(g)choose(Number(g.dataset.round));};
$('nodes').onclick=e=>{if(e.target.dataset.index!=null) choose(Number(e.target.dataset.index));};
$('matrix').onclick=e=>{const c=e.target.closest('[data-bit]');if(c)go(Number(c.dataset.bit));};
$('back').onclick=()=>go(step-1);
$('next').onclick=()=>go(step+1);
$('last').onclick=()=>go(slot.decision);
$('play').onclick=()=>{
  if(playing!==null){stop();return;}
  if(step>=slot.decision) step=1;
  showBits();
  $('play').textContent='暂停';
  playing=setInterval(()=>{step++;showBits();if(step>=slot.decision)stop();},480);
};
$('saveCSV').onclick=()=>save('can-timeline.csv',C.csv(result),'text/csv;charset=utf-8');
$('saveSVG').onclick=()=>save('can-timeline.svg',V.timeline(result,slot?.index,clock),'image/svg+xml');
$('saveJSON').onclick=()=>save('can-result.json',JSON.stringify({schema:'can-lab/1',...result},null,2),'application/json');
preset();
