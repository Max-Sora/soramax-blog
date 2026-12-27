'use strict'
const $=id=>document.getElementById(id)
const el=(tag,text,cls='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
const btn=(text,fn,cls)=>{const n=el('button',text,cls);n.onclick=fn;return n}
const labels={ALL:'全部',FAIL:'冲突',UNKNOWN:'缺证',PASS:'通过'}
function download(data,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
function panel(){
 const pcb=location.hash==='#pcb'||location.hash==='#guide'&&$('netPanel').hidden
 $('netPanel').hidden=pcb;$('pcbPanel').hidden=!pcb
 $('pcbTab').classList.toggle('on',pcb);$('netTab').classList.toggle('on',!pcb)
}
window.addEventListener('hashchange',panel);panel()
$('digest').textContent=LAB.digest
$('profile').textContent=JSON.stringify(LAB.profile,null,2)
const source=$('source')
let report,filter,selected,stats
function go(line){
 const rows=source.value.split('\n'),pos=rows.slice(0,line-1).reduce((n,s)=>n+s.length+1,0)
 source.focus();source.setSelectionRange(pos,pos+rows[line-1].length)
 source.scrollTop=Math.max(0,(line-3)*22)
 source.scrollIntoView({block:'center'})
}
function draw(){
 const visible=report.rules.filter(r=>filter==='ALL'||r.status===filter)
 const first=visible.find(r=>r.id===selected)||visible[0]
 selected=first?.id
 $('verdict').textContent=report.node_count+' 个端点 · '+report.net_count+' 个网络'
 $('filters').replaceChildren(...Object.entries(labels).map(([k,value])=>{
  const n=btn(value+'  '+(k==='ALL'?report.rules.length:report.counts[k]),()=>{filter=k;selected=null;draw()},k)
  n.setAttribute('aria-pressed',String(k===filter));return n
 }))
 const top=$('focus')
 top.hidden=!first
 if(first){
  top.replaceChildren(el('small',first.id+'  /  '+labels[first.status],first.status),el('h3',first.expected))
  const pairs=el('div','','pairs')
  for(const {pin,net,source:s} of first.evidence){
   const row=el('div','')
   row.append(el('code',pin),el('i',''),el('strong',net),s.startsWith('L')?btn(s,()=>go(+s.slice(1))):el('small',s))
   pairs.append(row)
  }
  for(const pin of first.missing)pairs.append(el('p',pin+'　缺少网络记录','UNKNOWN'))
  top.append(pairs)
 }
 const list=$('rules')
 list.replaceChildren(el('small',visible.length?'规则与判定　/　选择查看证据':'当前筛选没有匹配规则'))
 for(const r of visible){
  const item=btn('',()=>{selected=r.id;draw();top.scrollIntoView({block:'nearest'})},'rule')
  item.setAttribute('aria-pressed',String(r===first))
  item.append(el('span',labels[r.status],r.status),el('span',r.expected),el('b','›'))
  list.append(item)
 }
}
function dirty(msg){
 report=null;$('export').disabled=true
 $('filters').replaceChildren();$('focus').hidden=true;$('verdict').textContent='等待核对'
 $('rules').textContent=msg;$('state').textContent=msg
}
function lines(){
 $('nums').textContent=Array.from({length:Math.min(20000,source.value.split('\n').length)},(_,i)=>i+1).join('\n')
 $('nums').scrollTop=source.scrollTop
}
function compute(){
 lines()
 try{
  report=reviewNet(source.value)
  selected=null;filter=report.status==='PASS'?'ALL':report.status
  $('state').textContent='已按示例映射核对 · '+report.format
  $('export').disabled=false;draw()
 }catch(e){dirty('无法核对 · '+e.message)}
}
function preset(){
 source.value=LAB.examples[$('preset').value];source.scrollTop=0;compute()
}
source.oninput=()=>{$('preset').value='edit';lines();dirty('网表已改动，请重新核对。')}
source.onscroll=()=>$('nums').scrollTop=source.scrollTop
$('preset').onchange=preset;$('run').onclick=compute;$('export').onclick=()=>download(report,'review')
preset()
function showStats(data){
 const parsed=inspectStats(data)
 const {inventory:i,crosscheck:c,diagnostics:d}=parsed
 stats=parsed
 $('issue').textContent=''
 $('statsTitle').textContent=(parsed.basis==='synthetic'?'合成示例':'KiCad '+parsed.kicad)+' · 板况未知'
 const area=$('stats')
 const part=(title,values)=>{
  const box=el('div','','panel')
  box.append(el('h3',title))
  for(const [label,v] of values){
   const row=el('div','','stat')
   row.append(el('span',label),el('strong',v));box.append(row)
  }
  area.append(box)
 }
 area.replaceChildren()
 part('焊盘与网络',[['封装 · 正面 / 背面',c.front+' / '+c.back],['物理焊盘',i.pads],['端点 / 已用网络',i.endpoints+' / '+i.used_nets],['同网合并',i.merged_same_net_pads],['未分配 / 已分配无脚号',i.unassigned_pads+' / '+i.unnumbered_assigned_pads],['矩形中心线',c.rectangle_mm?c.rectangle_mm.join(' × ')+' mm':'未核实']])
 part('导入诊断',[['导入警告',d.import_warnings],['跳层提示',d.skipped_layer_messages],['字体提示 / 其他',d.fontconfig_messages+' / '+d.other_messages]])
 area.append(el('p','已复核汇总计数及端点分布。跳层按提示行计数。汇总不能还原网表，也无法证明导入完整、布线导通或设备可用。'))
}
$('resetStats').onclick=()=>showStats(LAB.stats)
$('statsExport').onclick=()=>download(stats,'inventory')
showStats(LAB.stats)
function input(button,id,load,fail){
 const field=$(id)
 $(button).onclick=()=>field.click()
 field.onchange=async()=>{
  const file=field.files[0];field.value=''
  if(!file)return
  try{
   requireData(file.size<=262144,'输入上限为 256 KiB')
   load(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
  }catch(e){fail(e.message)}
 }
}
input('pick','file',text=>{source.value=text;source.scrollTop=0;$('preset').value='edit';compute()},
 msg=>$('state').textContent='文件未应用，仍为此前输入 · '+msg)
input('loadStats','statsFile',text=>showStats(JSON.parse(text)),msg=>$('issue').textContent='拒绝导入，保留上次摘要 · '+msg)
