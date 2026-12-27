'use strict';
const $ = id => document.getElementById(id);
const us = t => Wave.time(t) + ' µs';
const btn = (label, fn, cls='') => {
  const el = document.createElement('button');
  el.className = cls;
  el.textContent = label;
  el.onclick = fn;
  return el;
};
let r, v, selected, cursor, source, events, drag, request = 0;
let page = 0;
const wave = $('wave');
const fullSpan = () => r.raw.at(-1).t - r.raw[0].t;
const fraction = e => Math.min(1,Math.max(0,(e.clientX-wave.getBoundingClientRect().left-Wave.margin) /
    (wave.clientWidth-Wave.margin-Wave.right)));

function paint() {
  const raw = $('raw').checked;
  wave.innerHTML = Wave.render(r,v,Math.max(160,wave.clientWidth),{raw,selected,cursor});
  $('scale').textContent = us(v.span) + ' 窗宽';
  $('left').textContent = us(v.start);
  $('right').textContent = us(v.end);
  const range = fullSpan()-v.span;
  $('pan').disabled = !range;
  $('pan').value = range ? 10000*(v.start-r.raw[0].t)/range : 0;
  $('out').disabled = !range;
  $('in').disabled = v.span===1;
  const rows = raw ? r.raw : r.rows;
  let note = '滚轮缩放 · 拖动平移 · 单击测时';
  if (cursor!=null && cursor>=v.start && cursor<=v.end) {
    const row = rows[Wave.search(rows,cursor)];
    note = 'T ' + us(cursor) + '   SCL ' + row.scl + '  SDA ' + row.sda;
  }
  $('point').textContent = note;
}
function setView(center, span) {
  v = Wave.view(r,center,span);
  paint();
}
function fit() {
  cursor = null;
  setView(r.raw[0].t + fullSpan()/2,fullSpan());
}
function zoom(factor, f = .5) {
  const width = Math.min(fullSpan(), Math.max(1,v.span*factor));
  setView(v.start+v.span*f+(.5-f)*width,width);
}
function focusEvent(e) {
  $("finding").textContent=describe(e);
  select(e.segment,false);
  cursor = e.t;
  const s = r.segments[selected-1];
  const period = s?.bytes.length ? (s.bytes[0].ackTime-s.bytes[0].start)/8 : (s ? (s.end-s.start)/8 : fullSpan()/20);
  const span = e.kind==='glitch' ? (e.end-e.t)*16 :
    e.kind==='stretch' ? (e.end-e.t)*3 : Math.max(100, period*12);
  if (e.kind==='glitch') $('raw').checked = true;
  setView(e.kind==='stretch' ? (e.t+e.end)/2 : e.t,span);
}
function select(id, focus=true) {
  selected = id;
  if (id) page = Math.floor((id-1)/100);
  table();
  const s = r.segments[id-1];
  $('json').disabled = $('csv').disabled = !s;
  $('selected').textContent = s ? '段 #'+id+'　'+Bus.address(s)+' '+(s.direction||'') : '未选中分段';
  const bytes = $('bytes');
  bytes.replaceChildren();
  if (!s) return;
  let shown=0;
  function more() {
    for (const b of s.bytes.slice(shown,shown+100)) {
      const chip = btn('',()=>{
        cursor = b.ackTime;
        setView((b.start+b.ackTime)/2, (b.ackTime-b.start)*1.5);
      });
      chip.textContent = (b.kind==='DATA'?'':b.kind+' ')+Bus.hex(b.value)+' ';
      const ack = document.createElement('b');
      ack.textContent = b.ack ? 'ACK' : 'NACK';
      if (!b.ack) ack.className = 'nack';
      chip.append(ack);
      chip.title = b.bits.map(bit=>bit.value).join('') + ' · ' + us(b.ackTime);
      bytes.append(chip);
      shown++;
    }
    if (shown<s.bytes.length) {
      const next = btn('更多字节',()=>{next.remove();more();});
      bytes.append(next);
    } else if (s.partial.length) bytes.append('残位 '+s.partial.map(b=>b.value).join(''));
  }
  more();
  if (focus) {
    cursor = null;
    setView((s.start+s.end)/2, Math.max(100,s.end-s.start)*1.14);
  }
}
function table() {
  const body = $('body');
  body.replaceChildren();
  if (!r.segments.length) {
    body.innerHTML = '<tr><td colspan="7" class="empty">未找到 START，检查通道、阈值与采集范围。</td></tr>';
    return;
  }
  const flip = (delta,label) => {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 7;
    cell.append(btn(label,()=>{page+=delta;table();body.parentElement.parentElement.scrollTop=0;}));
  };
  if (page) flip(-1,'↑ 上一页');
  for (const s of r.segments.slice(page*100,page*100+100)) {
    const row = body.insertRow();
    if (selected===s.id) row.className='active';
    const choose = () => select(s.id);
    row.onclick = choose;
    const cell = row.insertCell();
    cell.append(btn('#'+s.id,ev=>{ev.stopPropagation();choose();}),' / '+s.transaction);
    row.insertCell().textContent=Wave.time(s.start);
    row.insertCell().textContent=s.startKind+' → '+s.endKind;
    row.insertCell().textContent=Bus.address(s);
    row.insertCell().innerHTML='<span class="dir">'+(s.direction||'—')+'</span>';
    const data=s.bytes.filter(b=>b.kind==='DATA');
    row.insertCell().textContent=(data.slice(0,5).map(b=>Bus.hex(b.value).slice(2)).join(' ')||'—')+
      (data.length>5?' … +'+(data.length-5):'');
    const bad=s.issues.some(e=>e.severity==='error');
    row.insertCell().innerHTML='<span class="status '+(bad?'bad':s.issues.length?'warning':'')+'">'+
      (bad?'错误':s.issues.length?'提示':'正常')+'</span>';
  }
  if ((page+1)*100<r.segments.length) flip(1,'↓ 下一页');
  const current = body.querySelector('.active');
  if (current) {
    const scroller = body.parentElement.parentElement;
    const y = current.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (y<38 || y+current.offsetHeight>scroller.clientHeight)
      scroller.scrollTop += y-scroller.clientHeight/2;
  }
}
function eventList() {
  const list = $('events');
  list.replaceChildren();
  const errors = r.issues.filter(e=>e.severity==='error').length;
  $('count').textContent = errors+' 错误 · '+(r.issues.length-errors)+' 提示 · '+r.stretches.length+' 延展 · '+r.glitches.length+' 毛刺';
  events = [...r.issues, ...r.stretches.map(e=>({...e,kind:'stretch',severity:'warning',
    message:'SCL 低电平 '+us(e.width)+(e.open?'（尚未释放）':''),code:'STRETCH'})),
    ...r.glitches.map(e=>({...e,kind:'glitch',severity:'info',message:e.channel+' 毛刺 '+(e.end-e.t)+' ns',code:'FILTERED'}))];
  events.sort((a,b)=>Number(b.severity==='error')-Number(a.severity==='error') || a.t-b.t);
  if (!events.length) list.innerHTML='<p class="empty">未发现异常或过滤事件</p>';
  let n=0;
  function more() {
    for (const e of events.slice(n,n+100)) {
      const item=btn('',()=>focusEvent(e),'event '+e.severity);
      item.innerHTML='<b>'+e.message+'</b><code>'+us(e.t)+'</code><small>'+e.code+(e.line?' · 采集行 '+e.line:'')+(e.segment?'　段 #'+e.segment:'')+'</small>';
      list.append(item);
      n++;
    }
    if (n<events.length) {
      const next=btn('更多事件',()=>{next.remove();more();},'more');
      list.append(next);
    }
  }
  more();
  list.scrollTop=0;
}
function fail(err) {
  $('alert').hidden=false;
  $('alert').textContent='未更新结果，仍显示上次成功解码。'+err.message;
  $('sample').value=source?.demo||'';
}
function load(next) {
  try {
    const options={glitch:Number($('glitch').value), stretch:Number($('stretch').value)*1000, timeout:Number($('timeout').value)*1000};
    for (const k of ['stretch','timeout']) if (Math.abs(Math.round(options[k])-options[k])<1e-6) options[k]=Math.round(options[k]);
    const result=BusTiming.analyze(next.text,options,ruleValues());
    r=result;
    source=next;
    // A restored sample bundle does not contain the original CSV bytes.
    $('source').hidden=!source.bytes&&!source.demo;
    $('alert').hidden=true;
    $('sample').value=source.demo||'';
    $('filename').textContent = source.name;
    $('type').textContent = source.demo ? '仿真' : '文件导入 · 来源未核验';
    $('meta').textContent = r.raw.length+' 样点 · '+us(fullSpan())+' · 已应用 '+r.config.glitch+' ns / '+r.config.stretch/1000+' / '+r.config.timeout/1000+' µs';
    $('stats').textContent = r.transactionCount+' 笔事务 · '+r.segments.length+' 段';
    $('first').disabled=!r.firstError;
    $('raw').checked=false;
    page=0;
    select(r.segments[0]?.id,false);
    eventList();
    fit();displayChecks();
  } catch(err) { fail(err); }
}
function demo(name) {
  request++;
  load({text:Samples.csv(name),name:Samples.names[name],demo:name});
}
async function read(file) {
  if (!file) return;
  const token=++request;
  try {
    if (file.size>16*1024*1024) throw Error('文件超过 16 MiB');
    const bytes=await file.arrayBuffer();
    if(token!==request)return;
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    load({text,bytes,name:file.name});
  } catch(err) { if (token===request) fail(err); }
}
function download(name,text) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:name.endsWith('.json')?'application/json':'text/csv;charset=utf-8'}));
  a.download='xbus-'+name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$('sample').append(new Option('选择仿真样例',''));
$('sample').options[0].disabled=true;
for (const [key,label] of Object.entries(Samples.names)) $('sample').append(new Option(label,key));
$('sample').onchange=e=>demo(e.target.value);
$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{read(e.target.files[0]);e.target.value='';};
document.ondragover=e=>e.preventDefault();
document.ondrop=e=>{e.preventDefault();read(e.dataTransfer.files[0]);};
$('settings').onsubmit=e=>{e.preventDefault();request++;load(source);};
$('first').onclick=()=>focusEvent(r.firstError);
$('raw').onchange=paint;
$('fit').onclick=fit;
$('out').onclick=()=>zoom(2);
$('in').onclick=()=>zoom(.5);
$('pan').oninput=e=>setView(r.raw[0].t+v.span/2+Number(e.target.value)/10000*(fullSpan()-v.span),v.span);
$('all').onclick=()=>download('report.json',JSON.stringify(Bus.report(r),null,2));
$('json').onclick=()=>download('segment-'+selected+'.json',JSON.stringify(Bus.report(r,selected),null,2));
$('csv').onclick=()=>download('segment-'+selected+'.csv',Bus.byteCSV(r,selected));
$('source').onclick=()=>{
  if(source.bytes||source.demo)download('raw.csv',source.bytes??source.text);
};
$('normalized').onclick=()=>download('normalized.csv','time_ns,SCL,SDA\n'+r.raw.map(p=>[p.t,p.scl,p.sda].join(',')).join('\n'));
wave.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.4:1/1.4,fraction(e));},{passive:false});
wave.onkeydown=e=>{
  if (e.key==='Home') fit();
  else if (['+','=','-'].includes(e.key)) zoom(e.key==='-'?2:.5);
  else if (['ArrowLeft','ArrowRight'].includes(e.key)) setView(v.start+v.span*(e.key==='ArrowLeft' ? 0.3 : 0.7),v.span);
  else return;
  e.preventDefault();
};
wave.onpointerdown=e=>{
  wave.setPointerCapture(e.pointerId);
  drag={x:e.clientX,center:v.start+v.span/2};
};
wave.onpointermove=e=>{
  if (drag) setView(drag.center-(e.clientX-drag.x)*v.span/(wave.clientWidth-Wave.margin-Wave.right),v.span);
};
wave.onpointerup=e=>{
  if (drag && Math.abs(e.clientX-drag.x)<3) {
    cursor=Math.round(v.start+fraction(e)*v.span);
    paint();
  }
  drag=null;
};
wave.onlostpointercapture=()=>{drag=null;};
window.onresize=()=>{if(r) paint();};
