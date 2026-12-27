'use strict'
const $=id=>document.getElementById(id)
const num=x=>x.toLocaleString('en-US'), fmt=i=>String(i).padStart(2,'0')
const current={low:'0.4',high:'2.0',rated:'1.2'}
const keys=['delta','rms','cell','single','total']
let chosen=new Set(),focusId=13,uniform=false,xy,params,exportRows
const canvas=$('field'),ctx=canvas.getContext('2d')
const colors=['222469','375dca','0eafc0','57d89e','f5dd55','ff833b','c5294b'].map(h=>h.match(/../g).map(c=>parseInt(c,16)))
function draw(){
 const row=DATA[focusId],all=row.top.flat(),lo=Math.min(...all),hi=Math.max(...all)
 $('low').textContent=lo.toFixed(2)+' °C';$('high').textContent=hi.toFixed(2)+' °C'
 ctx.fillStyle='#122833';ctx.fillRect(0,0,960,640)
 row.top.forEach((line,y)=>line.forEach((v,x)=>{
  const r=6*(v-lo)/(hi-lo||1),i=Math.min(5,Math.floor(r)),f=r-i
  const rgb=colors[i].map((a,c)=>Math.round(a*(1-f)+colors[i+1][c]*f))
  ctx.fillStyle='rgb('+rgb.join(',')+')';ctx.fillRect(x*40,y*40,39,39)
 }))
 const [x,y]=xy
 for(const [w,c] of [[10,'#10252e'],[5,'white']]){
  ctx.lineWidth=w;ctx.strokeStyle=c;ctx.beginPath();ctx.arc(40*x+20,40*y+20,14,0,2*Math.PI);ctx.stroke()
 }
 $('readout').textContent='('+ (x+.5)+', '+(y+.5)+') mm · '+row.top[y][x].toFixed(3)+' °C'
}
function show(i){
 focusId=(i+36)%36
 const d=DATA[focusId],p=d.params
 $('focus').value=focusId
 $('peak').textContent=d.peak.toFixed(2)+' °C'
 $('power').textContent=(d.power*1000).toFixed(1)+' mW'
 $('amps').textContent=current[p.mode]+' A'
 $('parameters').textContent='换热 '+p.h_W_m2K+' W/(m²·K)　镀厚 '+p.plating_um+' µm　附加 '+p.extra_mW+' mW'
 xy=[Math.floor(d.x),Math.floor(d.y)]
 document.querySelectorAll('[data-id]').forEach(el=>el.classList.toggle('focus',+el.dataset.id===focusId))
 draw()
}
canvas.onclick=e=>{
 const r=canvas.getBoundingClientRect()
 xy=[Math.min(23,Math.max(0,Math.floor((e.clientX-r.left)*24/r.width))),Math.min(15,Math.max(0,Math.floor((e.clientY-r.top)*16/r.height)))]
 draw()
}
canvas.onkeydown=e=>{
 const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
 if(move){e.preventDefault();xy=xy.map((x,i)=>Math.max(0,Math.min(i?15:23,x+move[i])));draw()}
}
function select(){
 $('count').textContent=chosen.size
 document.querySelectorAll('[data-id]').forEach(b=>b.setAttribute('aria-pressed',chosen.has(+b.dataset.id)))
 $('same').setAttribute('aria-pressed',uniform)
 $('mixed').setAttribute('aria-pressed',!uniform)
 const ids=[...chosen].sort((a,b)=>a-b)
 const [delta,rms,cell,single,total]=keys.map(k=>$(k).valueAsNumber)
 const valid=chosen.size>0&&keys.every(k=>$(k).validity.valid)
 $('table').disabled=$('request').disabled=!valid
 $('list').replaceChildren()
 const box=$('decision')
 box.className='bad'
 if(!valid){
  box.textContent=chosen.size?'请输入有效上限。节点数需为正整数，温差不得小于零。':'请先选择至少一个工况。'
  return
 }
 params={schema:'grid-budget/1',case_ids:ids,policy:uniform?'common':'per_case',limits:{peak_delta_K:delta,rms_K:rms,max_cell_K:cell,nodes_per_solve:single,total_nodes:total},overrides:{}}
 function failures(g){
  return ['peak_delta_K','rms_K','max_cell_K','nodes'].filter((k,j)=>g[k]>[delta,rms,cell,single][j])
 }
 const domains=ids.map(i=>DATA[i].grids.filter(g=>failures(g).length===0))
 const missing=ids.filter((i,n)=>domains[n].length===0)
 const common=[1,.5].find(dx=>domains.every(set=>set.some(g=>g.dx===dx)))
 const plan=domains.map(set=>uniform?set.find(g=>g.dx===common):set[0])
 const sum=plan.reduce((n,g)=>n+(g?.nodes||0),0)
 const reason=missing.length?'无可用网格的工况　'+missing.map(fmt).join('、'):uniform&&!common?'各工况可用网格没有交集':sum>total?'最低需 '+num(sum)+' 个节点，超出 '+num(sum-total)+' 个':''
 const coarse=plan.filter(g=>g?.dx===1).length
 if(reason){box.innerHTML='<strong>没有可行方案</strong>'+reason}
 else{
  box.className=''
  box.innerHTML='<strong>'+num(sum)+' 个节点</strong>1 mm × '+coarse+'　0.5 mm × '+(ids.length-coarse)+'　余量 '+num(total-sum)
 }
 exportRows=[['case_id','current_A','h_W_m2K','plating_um','extra_mW','dx_mm','nodes','peak_C','peak_delta_K','rms_K','max_cell_K','rejected_by','selected','feasible']]
 ids.forEach((i,n)=>{
  const d=DATA[i],p=d.params,row=document.createElement('div')
  row.className='entry'
  const btn=document.createElement('button')
  btn.className='link';btn.textContent='查看 '+fmt(i)+' ↑'
  btn.onclick=()=>{show(i);document.querySelector('.monitor').scrollIntoView({block:'start'})}
  row.append(btn)
  for(const g of d.grids){
   const reasons=failures(g),part=document.createElement('div')
   part.className=reasons.length?'reject':''
   part.innerHTML='<b>'+g.dx+' mm</b>　'+(reasons.length?'超限':'可选')+'<small>峰差 '+g.peak_delta_K.toFixed(3)+' K · RMS '+g.rms_K.toFixed(3)+' K</small><small>最大单格差 '+g.max_cell_K.toFixed(3)+' K</small>'
   row.append(part)
   exportRows.push([i,current[p.mode],p.h_W_m2K,p.plating_um,p.extra_mW,g.dx,g.nodes,g.peak,g.peak_delta_K,g.rms_K,g.max_cell_K,reasons.join('|'),+(!reason&&plan[n]===g),+!reason])
  }
  const choice=document.createElement('div')
  choice.innerHTML=reason?'<small>整批未选定</small>':'<b>'+num(plan[n].nodes)+' 节点</b><small>选用 '+plan[n].dx+' mm</small>'
  row.append(choice);$('list').append(row)
 })
}
function download(text,name,type){
 const url=URL.createObjectURL(new Blob([text],{type})),link=document.createElement('a')
 link.href=url;link.download=name;document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url)
}
function reset(){
 chosen=new Set([0,5,13,18,24,31]);uniform=false
 keys.forEach((k,i)=>{$(k).value=[.18,.1,1,6200,24000][i]})
 show(13);select()
}
DATA.forEach(d=>{
 const i=d.id
 $('focus').add(new Option('工况 '+fmt(i),i))
 if(i%12===0){
  const div=document.createElement('div');div.className='group'
  div.innerHTML='<span>'+current[d.params.mode]+' A</span>';$('group').append(div)
 }
 const b=document.createElement('button')
 b.dataset.id=i;b.textContent=fmt(i);b.setAttribute('aria-label','预算工况 '+fmt(i))
 b.onclick=()=>{chosen.has(i)?chosen.delete(i):chosen.add(i);show(i);select()}
 $('group').lastChild.append(b)
})
$('focus').onchange=e=>show(+e.target.value)
$('prev').onclick=()=>show(focusId-1)
$('next').onclick=()=>show(focusId+1)
$('hot').onclick=()=>show(focusId)
$('same').onclick=()=>{uniform=true;select()}
$('mixed').onclick=()=>{uniform=false;select()}
$('clear').onclick=()=>{chosen.clear();select()}
$('all').onclick=()=>{chosen=new Set(DATA.map(d=>d.id));select()}
$('reset').onclick=reset
keys.forEach(k=>$(k).oninput=select)
$('table').onclick=()=>download(exportRows.map(r=>r.join(',')).join('\r\n')+'\r\n','grids.csv','text/csv')
$('request').onclick=()=>download(JSON.stringify(params,null,2)+'\n','selected.json','application/json')
reset()

document.querySelector('a[href$=".sha256"]').onclick=e=>{
 e.preventDefault()
 const sum=document.querySelector('.hash').textContent.match(/[a-f0-9]{64}/)[0]
 download(sum+'  thermal-queue.zip\n','thermal-queue.zip.sha256','text/plain')
}
