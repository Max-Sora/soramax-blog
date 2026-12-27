'use strict';
const $=id=>document.getElementById(id);
const C=CaptureImport;
let activeSource,source, pair, result, view, cursor, selected, version=0, locationVersion=0;
const wave=$('wave');
const us=t=>Wave.time(t)+' µs';
function invalidate(message) {
  version++; locationVersion++;
  if(!pair) $('result').hidden=true;
  $('alert').hidden=true;
  $('state').textContent=message;
}
function fail(err) {
  $('alert').textContent=err.message;
  $('alert').hidden=false;
  $('state').textContent='导入未完成，保留上次成功结果。';
}
async function openSource(input,name,demo=false) {
  invalidate('读取表头…');
  const token=version;
  source=input;
  $('decode').disabled=true;
  $('type').textContent=demo?'仿真':'本地文件';
  $('filename').textContent=name;
  $('meta').textContent='';
  $('scl').replaceChildren();
  $('sda').replaceChildren();
  try {
    if (input.size>64*1024*1024) throw Error('文件超过 64 MiB');
    const meta=await C.inspect(source);
    if (token!==version) return;
    $('meta').textContent=meta.format.toUpperCase()+' · '+meta.channels.length+' 个候选通道 · '+(meta.unit||'无表头时基');
    $('unit').disabled=Boolean(meta.unit);
    $('unit').value='';
    for (const key of ['scl','sda']) {
      const el=$(key);
      el.append(new Option('请选择',''));
      for(const channel of meta.channels) el.append(new Option(channel,channel));
      const matches=meta.channels.filter(n=>n.split('.').at(-1).toLowerCase()===(demo?(key==='scl'?'d1':'d0'):key));
      el.value=matches.length===1?matches[0]:'';
    }
    $('decode').disabled=false;
    $('state').textContent='指定 SCL 和 SDA。缺省时基只用于未标单位的 CSV 数值。';
    if (demo) await decode();
  } catch(err){if(token===version) fail(err);}
}
async function decode() {
  invalidate('按块读取并解码…');
  const token=version;
  try {
    const capture=await C.parse(source,{scl:$('scl').value,sda:$('sda').value,unit:$('unit').value});
    if (token!==version) return;
    pair=C.decode(capture,Number($('glitch').value));activeSource=source;
    $('exportInfo').textContent='诊断包含已解码通道名与原始行数。SCL = '+capture.scl+'，SDA = '+capture.sda+'，共 '+capture.lineCount+' 行。仅使用脱敏信号名。';
    $('state').textContent=capture.lineCount+' 行 · '+capture.rows.length+' 个时间点 · SCL = '+capture.scl+'　SDA = '+capture.sda+'　·　已过滤 '+pair.filtered.glitches.length+' 个短脉冲';
    const summary=r=>r.segments.length+' 段 · '+r.issues.filter(e=>e.severity==='error').length+' 错误 · '+
      (r.firstError?'首错 '+us(r.firstError.t):'未发现错误');
    $('rawCount').textContent=summary(pair.raw);
    $('filteredCount').textContent=summary(pair.filtered);
    $('result').hidden=false;
    switchMode($('enabled').checked);
  } catch(err){if(token===version) fail(err);}
}
function switchMode(on) {
  $('enabled').checked=on;
  $('original').setAttribute('aria-pressed',String(!on));
  $('clean').setAttribute('aria-pressed',String(on));
  result=on?pair.filtered:pair.raw;
  $('title').textContent=on?'去毛刺 · '+result.config.glitch+' ns':'未过滤';
  $('first').disabled=!result.firstError;
  $('stats').textContent=result.transactionCount+' 笔事务 · '+result.issues.length+' 条诊断';
  const list=$('events');
  list.replaceChildren();
  list.scrollTop=0;
  let start=0;
  const ordered=[...result.issues].sort((a,b)=>Number(b.severity==='error')-Number(a.severity==='error'));
  function more() {
    for(const e of ordered.slice(start,start+100)){
      const item=document.createElement('button');
      item.className='event '+e.severity;
      item.innerHTML='<b>'+e.message+'</b><code>'+us(e.t)+'</code><small>'+e.code+'　原始行 '+e.source.line+'</small>';
      item.onclick=()=>jump(e);
      item.event=e;
      list.append(item);
      start++;
    }
    if(start<ordered.length){
      const next=document.createElement('button');
      next.className='more';next.textContent='更多诊断';
      next.onclick=()=>{next.remove();more();};
      list.append(next);
    }
  }
  more();
  if(!ordered.length) list.textContent='没有诊断，点击波形查看原始行。';
  fit();
  const e=result.firstError||ordered[0];
  if(e) jump(e,false);
  else showLine(result.raw[0].timeLine,'首个时间点');
}
async function showLine(target,reason) {
  const token=++locationVersion;
  const box=$('context');
  box.replaceChildren();
  $('line').textContent='第 '+target+' 行';
  $('reason').textContent=reason;
  try {
    const excerpt=await C.excerpt(activeSource,target);
    if(token!==locationVersion) return;
    for(const row of excerpt) {
      const el=document.createElement('div');
      el.textContent=String(row.line).padStart(6)+' │ '+row.text;
      if(row.line===target) el.className='hit';
      box.append(el);
    }
  } catch(err){if(token===locationVersion) box.textContent=err.message;}
}
function jump(e,zoom=true) {
  cursor=e.t;
  selected=e.segment;
  const src=e.source;
  for(const el of $('events').children) el.setAttribute('aria-pressed',String(el.event===e));
  const segment=result.segments[selected-1];
  const b=segment?.bytes[0];
  if(zoom) view=Wave.view(result,e.t,Math.max(src.offsetNs*3,b?(b.ackTime-b.start)*1.5:view.span/4,20));
  draw();
  showLine(src.line,'时间行 '+src.timeLine+' · SCL 行 '+src.sclLine+' · SDA 行 '+src.sdaLine+
    (src.offsetNs?'。从低电平起点再经过 '+us(src.offsetNs)+' 到达超时阈值。':''));
}
function span(){return result.raw.at(-1).t-result.raw[0].t;}
function draw(){
  const width=Math.max(wave.clientWidth,180);
  wave.innerHTML=Wave.render(result,view,width,{cursor,selected});
  $('left').textContent=us(view.start);
  $('right').textContent=us(view.end);
  $('scale').textContent='窗宽 '+us(view.span);
  $('point').textContent=cursor==null?'全览':'定位 '+us(cursor);
  const range=span()-view.span;
  $('pan').disabled=$('out').disabled=!range;
  $('pan').value=range?(view.start-result.raw[0].t)*10000/range:0;
  $('in').disabled=view.span===1;
}
function fit(){
  cursor=selected=null;
  view=Wave.view(result,result.raw[0].t+span()/2,span());
  draw();
}
function zoom(factor,f=.5){
  const width=Math.max(1,Math.min(span(),view.span*factor));
  view=Wave.view(result,view.start+view.span*f+(.5-f)*width,width);
  draw();
}
function fraction(e) {
  return Math.max(0,Math.min(1,(e.clientX-wave.getBoundingClientRect().left-Wave.margin)/(wave.clientWidth-Wave.margin-Wave.right)));
}
function save(file,text){
  const a=document.createElement('a');
  a.download=file;
  a.href=URL.createObjectURL(new Blob([text],{type:file.endsWith('.csv')?'text/csv':'application/json'}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{const file=e.target.files[0];if(file) openSource(file,file.name);e.target.value='';};
$('csvDemo').onclick=()=>openSource(DemoCapture('csv'),'mixed.csv',true);
$('vcdDemo').onclick=()=>openSource(DemoCapture('vcd'),'mixed.vcd',true);
$('mapping').onsubmit=e=>{e.preventDefault();decode();};
for(const key of ['scl','sda','unit','glitch']) $(key).onchange=()=>invalidate('设置已更改，仍显示上次结果，请重新解码。');
$('enabled').onchange=e=>switchMode(e.target.checked);
$('original').onclick=()=>switchMode(false);
$('clean').onclick=()=>switchMode(true);
$('first').onclick=()=>jump(result.firstError);
$('fit').onclick=fit;
$('in').onclick=()=>zoom(.5);
$('out').onclick=()=>zoom(2);
$('pan').oninput=e=>{
  view=Wave.view(result,result.raw[0].t+(span()-view.span)*Number(e.target.value)/10000+view.span/2,view.span);
  draw();
};
wave.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.5:2/3,fraction(e));},{passive:false});
wave.onclick=e=>{
  cursor=Math.round(view.start+fraction(e)*view.span);
  selected=null;
  const row=result.raw[Wave.search(result.raw,cursor)];
  for(const el of $('events').children) el.setAttribute('aria-pressed','false');
  showLine(row.timeLine,'最近原始样点 '+us(row.t)+' · SCL '+row.scl+' · SDA '+row.sda);
  draw();
};
$('rawCSV').onclick=()=>save('raw.csv',C.csv(pair.raw));
$('cleanCSV').onclick=()=>save('filtered.csv',C.csv(pair.filtered));
$('bytes').onclick=()=>save('bytes.csv',Bus.byteCSV(result));
$('both').onclick=()=>save('comparison.json',JSON.stringify(C.report(pair),null,2));
window.onresize=()=>{if(result) draw();};
$('csvDemo').click();
