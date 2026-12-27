'use strict';
const M=VirtualBus,R=BusRoundTrip,B=Bus,W=Wave,$=id=>document.getElementById(id);
const us=t=>W.time(t)+' µs';
const hex=n=>B.hex(n).slice(2);
const bytes=list=>list.map(hex).join(' ');
let machine,state,decoded,view,step,files,report,timer=null,ticket=0,dirty=false;
const wave=$('wave');
const btn=(text,fn,style='')=>{
  const el=document.createElement('button');el.textContent=text;el.className=style;el.onclick=fn;return el;
};
function message(text=''){
  $('alert').hidden=!text;$('alert').textContent=text;
}
function parseConfig(){
  const value=id=>$(id).value.trim();
  function byte(v){
    if(!/^(0x)?[a-f0-9]{1,2}$/i.test(v))throw Error('十六进制字节格式无效 · '+v);
    return parseInt(v,16);
  }
  const list=id=>value(id)?value(id).split(/[ ,，\t]+/).map(byte):[];
  for(const k of ['count','nackAt','stretchAt','extra'])if(!value(k))throw Error('时序和计数字段不能为空');
  const ns=Number(value('extra'))*1000;
  if(Math.abs(ns-Math.round(ns))>1e-6)throw Error('延展精度为 1 ns');
  return {mode:value('mode'),target:byte(value('target')),slave:byte(value('slave')),register:byte(value('register')),
    payload:list('payload'),seed:list('seed'),count:Number(value('count')),khz:Number(value('khz')),
    nackAt:Number(value('nackAt')),stretchAt:Number(value('stretchAt')),extraNs:Math.round(ns),onTimeout:value('onTimeout')};
}
function load(){
  const c=M.normalize(M.presets[$('preset').value]);
  for(const k of ['mode','khz','count','nackAt','stretchAt','onTimeout'])$(k).value=c[k];
  for(const k of ['target','slave','register'])$(k).value=hex(c[k]);
  for(const k of ['payload','seed'])$(k).value=bytes(c[k]);
  $('extra').value=c.extraNs/1000;
  return finish(true);
}
function pause(){
  if(timer!==null)clearInterval(timer);
  timer=null;
  $('play').textContent='▶ 连续发送';
}
function reset(){
  pause();
  try{
    const m=M.create(parseConfig());
    ticket++;dirty=false;
    machine=m;state=m.state;
    decoded=view=files=report=step=null;
    message();
    $('checks').textContent='完成事务后自动生成 CSV 和 VCD，回读并逐项比对。';
    $('eventsTable').replaceChildren();
    setVerdict('等待完成');
    draw();
    return true;
  }catch(e){message('参数无效，未应用。'+e.message);return false;}
}
function advance(){
  if((dirty||state?.done||!state)&&!reset())return;
  step=machine.next();
  if(state.done)return complete();
  draw(true);
}
function finish(fresh=false){
  pause();
  if((fresh||dirty||!state||state.done)&&!reset())return;
  machine.run();
  return complete();
}
function complete(){
  pause();
  files=R.encode(state);
  decoded=B.analyze(state.rows);
  const first=decoded.firstError;
  step=state.steps.find(e=>e.t===first?.t)||state.steps.find(e=>e.kind==='WAIT')||state.steps.find(e=>e.kind==='ACK')||state.steps.at(-1);
  draw(false);
  return audit();
}
function setVerdict(text,bad=false){
  $('verdict').className=bad?'status bad':'status';
  $('verdict').textContent=text;
  for(const k of ['csv','vcd','compare','restore'])$(k).disabled=!files;
  $('json').disabled=!report;
}
const what={S:'起始',Sr:'重复起始',P:'停止',WAIT:'从机延展',TIMEOUT:'时钟超时',EOF:'采集中止',BIT:'采样数据位',ACK:'应答',NACK:'未应答'};
function drivers(){
  const e=step??{kind:'idle',t:0,scl:1,sda:1,master:{scl:1,sda:1},slave:{scl:1,sda:1}};
  $('what').textContent=(what[e.kind]||'总线空闲')+(e.clock?' · #'+e.clock:'');
  $('at').textContent=us(e.t);
  const level=v=>v?'释放':'拉低';
  $('levels').innerHTML=[['主机',e.master],['从机',e.slave],['总线',e]].map(([k,p])=>
    '<tr><td>'+k+'</td>'+['scl','sda'].map(ch=>'<td class="'+(p[ch]?'':'low')+'">'+(p===e?p[ch]:level(p[ch]))+'</td>').join('')+'</tr>').join('');
  const bits=Array(9).fill('·');
  let active=-1;
  if(e.byte!=null){
    for(const s of state.steps){
      if(s.t>e.t)break;
      if(s.segment!==e.segment||s.byte!==e.byte)continue;
      if(s.kind==='BIT')bits[7-s.bit]=s.value;
      if(s.kind==='ACK'||s.kind==='NACK')bits[8]=s.value?'N':'A';
    }
    active=e.kind==='BIT'?7-e.bit:e.kind==='ACK'||e.kind==='NACK'?8:-1;
  }
  $('bits').innerHTML=bits.map((x,i)=>'<span class="'+(i===active?'active':'')+'">'+x+'</span>').join('');
  const owner=e.owner==='master'?'主机':'从机';
  const hints={
    idle:'双方释放线路。点击「发送下一位」开始本次事务。',
    S:'SCL 为高，主机将 SDA 拉低，开启事务。',
    Sr:'主机不发 STOP，重新寻址。寄存器指针保持不变。',
    P:'SCL 为高，主机释放 SDA，结束事务。',
    BIT:owner+' 发送'+(e.field==='ADDR'?'地址字节':'数据字节')+'的 bit '+e.bit+'，接收端在 SCL 上升沿采到 '+e.value+'。',
    ACK:owner+' 拉低第 9 位，确认收到 '+(e.received!=null?B.hex(e.received):'')+'。',
    NACK:e.code==='ADDRESS_NACK'?'目标与从机地址不匹配。第 9 位无人拉低，主机随后停止。':
      e.code==='DATA_NACK'?'从机拒绝这个写字节，未提交该字节，先前已应答的写入保留。':'主机释放第 9 位，正常结束最后一个读字节。',
    WAIT:'主机已释放 SCL，从机继续拉低。计划额外保持 '+(e.extraNs?us(e.extraNs):'')+'。',
    TIMEOUT:'SCL 从 '+(e.low!=null?us(e.low):'')+' 持续为低。超过 35 µs 后按配置中止或等待释放。',
    EOF:'从机仍拉低时钟，采集在超时阈值后 1 ns 截止。没有伪造应答或 STOP。'
  };
  $('why').textContent=hints[e.kind];
}
function controls(){
  $('progress').textContent=state.steps.length+' 步 · '+state.clock+' 个时钟请求';
  $('status').className=decoded?.firstError?'status bad':'status';
  $('status').textContent=decoded?.firstError?decoded.firstError.code+' @ '+us(decoded.firstError.t):
    state.done?'事务完成 · 无协议错误':state.steps.length?'发送中':'已复位';
  $('first').disabled=!decoded?.firstError;
  for(const k of ['zoomOut','zoomIn','fit','pan'])$(k).disabled=!decoded;
  $('step').textContent=state.done?'重新逐位发送':'发送下一位';
}
function paint(){
  if(!decoded||!view){
    wave.innerHTML='<p class="idle">SCL = 1　　SDA = 1　　等待 START</p>';
    for(const id of ['left','right','cursor','scale'])$(id).textContent='';
    return;
  }
  wave.innerHTML=W.render(decoded,view,Math.max(630,wave.clientWidth),{selected:step?.segment,cursor:step?.t});
  $('scale').textContent='窗宽 '+us(view.span);
  $('left').textContent=us(view.start);$('right').textContent=us(view.end);
  $('cursor').textContent='当前步骤 '+us(step.t)+' · SCL '+step.scl+'　SDA '+step.sda;
  const range=state.rows.at(-1).t-view.span;
  $('pan').disabled=$('zoomOut').disabled=!range;
  $('zoomIn').disabled=view.span<=1000;
  $('pan').value=range?10000*view.start/range:0;
}
function setView(center,width){
  view=W.view(decoded,center,Math.max(1000,width));paint();
}
function focus(e){
  if(!e)return;
  step=e;
  drivers();
  const width=Math.max(1200000/state.config.khz*10,(e.t-(e.low??e.t))*3);
  setView(e.t,width);
}
function jump(t){
  const target=state.steps.find(s=>s.t===t)??state.steps.find(s=>s.kind==='WAIT'&&s.low===t);
  if(target)focus(target);
}
function draw(live=false){
  if(state.rows.length>=2){
    decoded=B.analyze(state.rows);
    if(live){
      // EOF is provisional while the next bit has not been emitted.
      decoded.issues=decoded.issues.filter(e=>!['NO_ADDRESS','MISSING_ACK','PARTIAL_BYTE','MISSING_STOP'].includes(e.code));
      decoded.firstError=decoded.issues.find(e=>e.severity==='error')??null;
      for(const s of decoded.segments)if(s.endKind==='EOF')s.endKind='…';
    }
    const end=state.rows.at(-1).t;
    view=W.view(decoded,end,live?15000000/state.config.khz:end);
  }
  controls();drivers();paint();
  $('io').textContent='指针 '+(state.pointer==null?'—':B.hex(state.pointer))+'　写入 '+(bytes(state.writes.map(x=>x.value))||'—')+'　读出 '+(bytes(state.reads.map(x=>x.value))||'—');
  const list=$('bytes');list.replaceChildren();
  const notes=$('diagnostics');notes.replaceChildren();
  if(!decoded){list.textContent='等待首个字节';return;}
  for(const s of decoded.segments){
    list.append(btn(s.startKind,()=>jump(s.start)));
    for(const b of s.bytes){
      const address=b.kind==='ADDR',label=address?B.address(s)+' '+s.direction:B.hex(b.value);
      list.append(btn(label+(b.ack?' ACK':' NACK'),()=>jump(b.ackTime),
        !b.ack&&(address||s.direction==='W')?'nack':s.direction==='R'?'read':''));
    }
    if(s.endKind==='P')list.append(btn('P',()=>jump(s.end)));
  }
  for(const e of decoded.stretches)notes.append(btn('SCL 低 '+us(e.width)+(e.open?' · 尚未释放':''),()=>jump(e.t),'warning'));
  for(const e of decoded.issues)notes.append(btn(e.message+' · '+us(e.t),()=>jump(e.t),'bad'));
  if(state.done&&state.config.extraNs&&!state.stretched)notes.append('未到达可延展的指定时钟。');
}
function label(e){
  if(e.kind==='BIT')return '字节 '+e.byte+' · bit '+e.bit+' = '+e.value;
  if(e.kind==='ADDR')return '地址 '+B.hex(e.address)+' '+e.direction+' · '+B.hex(e.value);
  if(e.kind==='DATA')return '数据 '+B.hex(e.value);
  if(e.kind==='ERROR')return e.code;
  if(e.kind==='STRETCH')return '低电平 '+us(e.width)+(e.open?' 未释放':'');
  return e.kind+' · '+what[e.kind];
}
async function audit(custom=null,name=''){
  const token=++ticket;
  report=null;setVerdict('回读中');
  $('eventsTable').replaceChildren();$('checks').textContent='';
  try{
    const inputs={...files};
    if(custom){
      if(!/\.(csv|vcd)$/i.test(custom.name)||custom.size>262144)throw Error('仅接受本实验合成的 CSV/VCD，最大 256 KiB');
      inputs[custom.name.toLowerCase().endsWith('.csv')?'csv':'vcd']=await custom.text();
      if(token!==ticket)return;
    }
    const r=await R.audit(state,inputs);
    if(token!==ticket)return;
    report=r;
    setVerdict(r.ok?'逐事件一致':'发现差异',!r.ok);
    const failures=Object.entries(r.paths).filter(([,p])=>!p.ok).map(([key])=>key);
    const row=r.parentRowDiff||r.captures.csv.rowDiff||r.captures.vcd.rowDiff;
    $('checks').textContent=(custom?'替换核对 '+name+'，另一格式沿用本次合成。':'本次合成自动核对。')+
      r.checks.length+' 个协议事件 · '+r.captures.csv.points+' 个 CSV 样点 · '+r.captures.vcd.points+' 个 VCD 时刻。'+
      (row?'样点 #'+row.index+' 开始不符。':'逐点一致。')+
      (failures.length?'差异路径 '+failures.join('、')+'。详见 JSON。':'父解码器直读和 CSV 直读，另两种格式均核对原始及去毛刺结果。')+
      ' 回读一致也可以包含预期故障。';
    $('eventsTable').innerHTML=r.checks.map(c=>{
      const result=(...keys)=>keys.some(k=>c.failed.includes(k))?'<td class="bad">不同</td>':'<td class="ok">一致</td>';
      const e=c.event;
      return '<tr data-check="'+c.index+'"><td><button>#'+(c.index+1)+'</button></td><td>'+W.time(e.t)+'</td><td>'+e.segment+
        '</td><td class="'+(e.kind==='ERROR'?'error':'')+'">'+label(e)+'</td>'+result('direct','parentCSV')+
        '<td>'+c.csvLine+'</td>'+result('csvRaw','csvFiltered')+'<td>'+c.vcdLine+'</td>'+result('vcdRaw','vcdFiltered')+'</tr>';
    }).join('');
  }catch(err){if(token===ticket){setVerdict('回读失败',true);$('checks').textContent=err.message;}}
}
function save(name,text,type){
  const a=document.createElement('a');
  a.download=name;a.href=URL.createObjectURL(new Blob([text],{type}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1200);
}
$('config').oninput=()=>{pause();dirty=true;message('参数已更改。下次发送会从头开始，当前显示和导出仍为上次记录。');};
$('config').onsubmit=e=>{e.preventDefault();finish(true);};
$('load').onclick=$('preset').onchange=load;
$('reset').onclick=reset;
$('step').onclick=()=>{pause();return advance();};
$('finish').onclick=()=>finish();
$('play').onclick=()=>{
  if(timer!==null){pause();return;}
  if((dirty||state.done)&&!reset())return;
  $('play').textContent='暂停';timer=setInterval(advance,230);
};
$('first').onclick=()=>jump(decoded.firstError.t);
$('fit').onclick=()=>setView(0,state.rows.at(-1).t);
$('zoomIn').onclick=()=>setView(step.t,view.span/2);
$('zoomOut').onclick=()=>setView(step.t,view.span*2);
$('pan').oninput=e=>setView(view.span/2+(state.rows.at(-1).t-view.span)*Number(e.target.value)/10000,view.span);
wave.onclick=e=>{
  if(!decoded)return;
  const box=wave.querySelector('svg').getBoundingClientRect();
  const fraction=(e.clientX-box.left-W.margin)/(box.width-W.margin-W.right);
  const t=view.start+fraction*view.span;
  focus(state.steps.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b));
};
$('eventsTable').onclick=e=>{
  const tr=e.target.closest('[data-check]');
  if(!tr||!report)return;
  const item=report.checks[Number(tr.dataset.check)];
  jump(item.event.t);
  for(const el of $('eventsTable').querySelectorAll('tr'))el.className=el===tr?'active':'';
};
$('csv').onclick=()=>save('virtual.csv',files.csv,'text/csv');
$('vcd').onclick=()=>save('virtual.vcd',files.vcd,'text/plain');
$('json').onclick=()=>save('verification.json',JSON.stringify(report,null,2)+'\n','application/json');
$('restore').onclick=()=>audit();
$('compare').onclick=()=>$('file').click();
$('file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)return audit(file,file.name);};
window.onresize=paint;
load();
