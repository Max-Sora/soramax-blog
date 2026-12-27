'use strict'
;(()=>{
const $=id=>document.getElementById(id), D=refs,L=Lab
const show=(id,s)=>$(id).textContent=s, fmt=v=>v.toFixed(3),sign=v=>(v>0?'+':'')+fmt(v)
const label=i=>i===0?'标称':D.cases[i].map(n=>n>0?'+'+n:String(n)).join(' / ')
const empty=()=>({schema:'ee-project/1',projectId:'lab-'+crypto.randomUUID().slice(0,8),records:[]})
let mode='rf',base=empty(),groups={},dirty=false
function msg(s,error=false){
 if(error)Planner.note(s,true)
 for(const id of ['status','feedback','modelStatus']){show(id,s);$(id).classList.toggle('alert',error)}
}
D.cases.forEach((_,i)=>$('corner').add(new Option(label(i),i)))
function graph(a,pick){
 const narrow=innerWidth<650, w=narrow?340:670, h=narrow?220:202
 const paths=[]
 const vals=a.points.flatMap(p=>[p.ref,p.read])
 const top=Math.max(...vals), bottom=Math.min(...vals),pad=(top-bottom)*.12||1
 const y=v=>h-30-(h-48)*(v-bottom+pad)/(top-bottom+2*pad)
 const xy=p=>a.mode==='rf'?a.samples[p.i][0]:p.i+1
 const xs=a.points.map(xy),min=Math.min(...xs),max=Math.max(...xs)
 const x=p=>min===max?w/2:52+(w-80)*(xy(p)-min)/(max-min)
 const text=(x,y,v,anchor='end')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" fill="#bed3dd">'+v+'</text>'
 for(let i=0;i<4;i++){
   const v=bottom-pad+(top-bottom+2*pad)*i/3
   paths.push('<path stroke="#33515d" d="M48 '+y(v)+'H'+(w-15)+'"/>',text(43,y(v)+4,Number(v.toPrecision(3))))
 }
 const ticks=[...new Set(xs)].sort((a,b)=>a-b)
 ticks.forEach((v,i)=>{if(i%Math.ceil(ticks.length/(narrow?5:9))===0)paths.push(text(x(a.points.find(p=>xy(p)===v)),h-9,v,'middle'))})
 const cx=x(pick)
 paths.push('<path stroke="#879eab" stroke-dasharray="3 4" d="M'+cx+' 12V'+(h-26)+'"/>')
 for(const k of [0,1]){
   const pts=a.points.filter(p=>p.k===k).sort((a,b)=>xy(a)-xy(b))
   if(!pts.length)continue
   paths.push('<polyline points="'+pts.map(p=>x(p)+','+y(p.ref)).join(' ')+'" stroke="#72e5cd" stroke-width="2" '+(k?'stroke-dasharray="5 4"':'')+' fill="none"/>')
   for(const p of pts){
     const xx=x(p),yy=y(p.read)
     paths.push('<path stroke="#8cabb9" d="M'+xx+' '+y(p.ref)+'V'+yy+'"/><circle cx="'+xx+'" cy="'+y(p.ref)+'" r="2.5" fill="#72e5cd"/>',
      '<g transform="translate('+xx+' '+yy+')"><title>'+p.label+' · '+fmt(p.read)+'</title>'+
      (p===pick?'<circle r="9" stroke="white" fill="none"/>':'')+
      (p.bad?'<path fill="#ffad76" d="M0 -6L6 0L0 6L-6 0Z"/>':'<circle r="3.7" fill="white"/>')+'</g>')
   }
 }
 $('plot').innerHTML='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="读数与模型曲线，逐点值见下表" font-family="Consolas,monospace" font-size="12">'+paths.join('')+'</svg>'
}
function signedDeviation(a,p){
 const x=Math.abs(p.error)
 return a.mode==='buck'&&x!==a.limit&&fmt(x)===fmt(a.limit)?(p.error>0?'+':'')+p.error:sign(p.error)
}
function locate(a,p){
 graph(a,p)
 if(a.mode==='rf'&&(a.study||a.model))for(const tr of $('modelRows').rows)tr.toggleAttribute('data-active',Number(tr.cells[0].textContent)===a.samples[p.i][0])
 const r=a.samples[p.i],b=a.mode==='buck'?L.buck(r,a.config?.freq?.[0]??500):null
 const why=b?r.slice(0,5).join(' / ')+'（V、A、µH、µF、mΩ） · 临界 '+fmt(b.boundary)+' A · 电容 '+fmt(b.cap)+' + ESR '+fmt(b.esr)+' mVpp':
  '偏差取读数减模型，负值表示匹配变差。'
 show('point',p.label+'　'+signedDeviation(a,p)+' '+a.unit+'　'+why)
 for(const t of $('table').rows)t.toggleAttribute('data-active',t.rowIndex===a.ranked.indexOf(p)+1)
}
let port=0
function heatmap(a){
 const b=a.study||a.model||D,band=D.grid.filter(f=>f>=1700&&f<=2000)
 $('inPort').setAttribute('aria-pressed',String(port===0))
 $('outPort').setAttribute('aria-pressed',String(port===1))
 const headings=['组合 %',...band].map(v=>'<th scope="col">'+v+'</th>').join('')
 const rows=D.cases.map((c,i)=>{
   const cells=band.map(f=>{
     const j=b.grid.indexOf(f)
     if(j<0)return '<td>—</td>'
     const v=b.rf[i][j][port]
     return '<td class="tone'+(v<10?0:v<15?1:v<25?2:3)+'" title="'+v+' dB">'+v.toFixed(2)+'</td>'
   }).join('')
   return '<tr'+(a.corner===i?' data-active':'')+'><td>'+label(i)+'</td>'+cells+'</tr>'
 }).join('')
 $('matrix').innerHTML='<thead><tr>'+headings+'</tr></thead><tbody>'+rows+'</tbody>'
}
for(const [i,id] of ['inPort','outPort'].entries())$(id).onclick=()=>{port=i;heatmap(groups.rf.a)}
function reference(a){
 const rf=mode==='rf',m=rf?(a.study||a.model):null
 $('heat').hidden=!rf
 if(rf)heatmap(a)
 const coverage=(m||D).grid.filter(f=>f>=1700&&f<=2000).length
 show('mapTitle',rf?(coverage===7?'1.70–2.00 GHz · 带内最差回损':'1.70–2.00 GHz · 仅已提供点 '+coverage+'/7'):'原参数 · 500 kHz · 162 组角点')
 const cases=rf?D.cases.map((_,i)=>[label(i),...[0,1].map(k=>{const p=L.band(i,k,m);return p?fmt(p.v)+' @ '+p.f:'—'})]):
  D.buck.map(([tag,...row])=>{const b=L.buck(row);return [tag,...row,b.mode,b.value]}).sort((x,y)=>y.at(-1)-x.at(-1))
 const head=rf?['组合 %','IN · dB @ MHz','OUT · dB @ MHz']:['方案','V','A','µH','µF','mΩ','模式','mVpp']
 $('map').innerHTML='<thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+cases.map((r,i)=>'<tr'+(rf&&i===a.corner?' data-active':'')+'>'+r.map((v,j)=>'<td>'+(!rf&&j===7?fmt(v):v)+'</td>').join('')+'</tr>').join('')+'</tbody>'
 if(rf){
   const worst=[0,1].map(k=>D.cases.map((_,i)=>({...L.band(i,k,m),i})).sort((a,b)=>a.v-b.v)[0])
   show('explain',!coverage?'没有带内频点，不计算带内结果。':worst.map((r,k)=>(k?'输出':'输入')+'最低 '+fmt(r.v)+' dB @ '+r.f+' MHz（'+label(r.i)+'）').join('。'))
   show('method',m?'focus 拓扑 · 50 Ω · 标称与 16 个偏差组合。仅比较文件已有的带内频点，未插值或外推。回损越小越差，不能推断稳定性或失效率。':'BFU520 · 50 Ω，串联电容、并联电感、输出串联电感及两侧阻尼。直接读取原模型的 17 × 37 个计算点，表中仅比较带内 7 点。回损越小越差，角点数量不能推算失效率。匹配结果不能证明稳定性。')
 }else{
   show('explain','按纹波从高到低排序。最坏 '+fmt(cases[0].at(-1))+' mVpp。输入区的自定义工况单独计算。')
   show('method','ΔI = 5(1−5/Vin)/(Lf)，临界为 ΔI/2。CCM 或 BCM 取 Q = ΔI/(8f)。DCM 取 k = √(I/临界)，Q = I(1−k/2)²/f，电流摆幅缩至 kΔI。电容项 Q/C 与 ESR 项峰值相加，未计寄生尖峰、跳脉冲或反馈动态。原直流低角风险仍需单独复核。')
 }
}
function render(){
 const rf=mode==='rf',{a,synthetic}=groups[mode]
 dirty=false
 for(const id of ['rf','buck'])$(id).setAttribute('aria-pressed',String(id===mode))
 $('caseLabel').hidden=!rf
 $('corner').value=a.corner;$('limit').value=a.limit;$('raw').value=a.csv
 Planner.render(a)
 const m=a.model,selected=rf?(a.study||m):null,has=a.points.length>0
 $('network').hidden=!rf
 $('trace').hidden=!selected
 $('archive').disabled=!selected
 $('saveCsv').disabled=$('report').disabled=!has
 $('modelRows').replaceChildren()
 if(rf){
   const basis=selected||D,seen=basis.grid.filter(f=>f>=1700&&f<=2000).length
   show('basis',m?(isExample(m)?'匿名合成 · S2P':'导入模型 · S2P'):'BFU520 · 归档')
   show('coverage',(a.study?'已应用自定义网络 · ':'')+basis.grid.length+' 个频点 · 带内 '+seen+'/7 · '+(seen===7?'带内网格完整':'频点不全，仅比较已有点')+' · 50 Ω / MHz / MA')
   show('grid','允许的离散频点（MHz）为 '+D.grid.join('、')+'。')
   show('exportS',m?'导出当前 .s2p':'下载样例 .s2p')
   show('demo',m?'恢复归档样例':'载入合成样例')
   if(selected)selected.grid.forEach((f,j)=>{
     const tr=$('modelRows').insertRow()
     for(const v of [f,...selected.rf[a.corner][j].map(fmt)])tr.insertCell().textContent=v
   })
 }else show('demo','载入合成样例')
 show('source',!has?'尚无读数':synthetic?'合成样例':'自填读数')
 show('intro',rf?(m?'S2P · 50 Ω':'BFU520 · 50 Ω')+'　用 MHz 对齐输入与输出回波损耗。实线为 IN，虚线为 OUT，仅比较离散点。':'5 V / '+(a.config?.freq?.[0]??500)+' kHz　按行号比较纹波峰峰值与理想上界。低于上界的读数也可能触发偏差提示。')
 show('threshold','绝对偏差阈值 · '+a.unit)
 show('format',rf?'回损 RL = −20 log₁₀|Γ|，若输入为 S11、S22 的 dB 幅值须先反号。每频点一行，两端口必填，范围 ±300 dB。可用 MHz 为 '+(selected||D).grid.join('、')+'。':'按输入 V (5,60]、负载 A [0.000001,100]、L µH [0.001,100000]、有效 C µF [0.001,1000000]、ESR mΩ [0,10000]、读数 mVpp [0,1000000] 填写。最多 300 行，计算范围不代表设计额定值。')
 show('count',a.points.length+' 点 · '+a.unit)
 show('peak',has?fmt(Math.abs(a.ranked[0].error))+' '+a.unit:'—')
 show('rms',has?fmt(a.rms):'—');show('bad',has?a.bad+' / '+a.points.length:'—')
 $('plot').parentNode.hidden=!has
 $('table').replaceChildren()
 for(const p of a.ranked){
   const tr=$('table').insertRow(),btn=document.createElement('button')
   btn.textContent=p.label;btn.onclick=()=>locate(a,p)
   tr.insertCell().append(btn)
   for(const v of [fmt(p.ref),fmt(p.read),signedDeviation(a,p)+(p.bad?' ◆':'')])tr.insertCell().textContent=v
   if(p.bad)tr.lastChild.className='flag'
   if(!rf)tr.title=p.read+' − '+p.ref+' ≈ '+p.error+' mVpp'
 }
 $('table').parentNode.scrollTop=0
 if(has)locate(a,a.ranked[0])
 else show('point','尚未输入读数。请在 CSV 表头下填写匹配后读数，或导入测量 CSV。')
 reference(a)
 show('project',base.projectId+' · '+Object.keys(groups).map(k=>k==='rf'?'射频':'降压').join(' + ')+' · 另保留 '+base.records.length+' 条其他记录。仅导出本地文件。')
}
function run(action){
 return async()=>{try{await action()}catch(e){msg((e instanceof SyntaxError?'JSON 语法无效':e.message)+'。已保留有效结果。',true)}}
}
function useDemo(k){
 mode=k;groups[mode]={a:L.analyze(mode,L.demos[mode]),synthetic:true}
 render();msg('已载入合成读数，未连接设备。')
}
for(const k of ['rf','buck'])$(k).onclick=()=>{
 if(mode===k)return
 if(dirty||Planner.edited){msg('请先重新对照或载入样例，再切换模型。',true);return}
 if(!groups[k])useDemo(k);else{mode=k;render();msg('已恢复上次结果。')}
}
$('demo').onclick=()=>useDemo(mode)
for(const id of ['raw','corner','limit'])$(id).oninput=()=>{dirty=true;msg('参数已修改，请重新对照。下方保留上次结果。')}
const T=Touchstone
const exampleText=T.serialize(T.parse(T.example))
const exampleReadings=L.headers.rf+'\n1700,2.7,17.1\n1750,3.4,17.3\n1800,4.2,16.1\n1850,5.1,14.5\n1900,4.8,13.1\n1950,8.3,11.5\n2000,10.1,10.3'
function isExample(m){return T.serialize(m.rows)===exampleText}
function install(model,demo=false){
 if(mode!=='rf'||dirty||Planner.edited)throw Error('请先应用现有改动')
 const prior=groups.rf
 const keep=!prior.synthetic&&prior.a.samples.length
 const csv=demo?exampleReadings:keep?prior.a.csv:model?L.headers.rf:L.demos.rf
 const a=L.analyze('rf',csv,prior.a.corner,prior.a.limit,model)
 groups.rf={a,synthetic:demo||!keep}
 render()
 msg(demo?'已载入匿名合成器件及合成读数。':model?'已按 17 种组合计算匹配。':'已恢复归档模型。')
}
$('exampleS').onclick=run(()=>install(T.solve(T.example),true))
$('archive').onclick=run(()=>install(null))
function apply(text,external=false){
 if(Planner.edited)throw Error('请先应用或撤销设计参数')
 const prior=groups[mode]
 const a=L.analyze(mode,text,+$('corner').value,L.number($('limit').value),prior.a.model,prior.a.config)
 if(external&&!a.samples.length)throw Error('读数 CSV 不能为空')
 groups[mode]={a,synthetic:!external&&prior.synthetic&&a.csv===prior.a.csv}
 render();msg('已计算 · 严格大于阈值时标记 ◆')
}
$('apply').onclick=run(()=>apply($('raw').value))
$('new').onclick=()=>{base=empty();groups={};useDemo(mode)}
function load(button,id,max,callback){
 $(button).onclick=()=>$(id).click()
 $(id).onchange=run(async()=>{
   const f=$(id).files[0];$(id).value=''
   if(!f)return
   if(f.size>max)throw Error('文件过大')
   if(id==='sfile'&&!/\.s2p$/i.test(f.name))throw Error('请选择 .s2p 文件')
   callback(new TextDecoder('utf8',{fatal:true}).decode(await f.arrayBuffer()))
 })
}
load('pickS','sfile',65536,s=>install(T.solve(s)))
load('openCsv','csv',65536,s=>apply(s,true))
load('open','file',1048576,s=>{
 const doc=L.unpack(s,base.records.length||Object.values(groups).some(g=>g.a.config||!g.synthetic||g.a.model&&!isExample(g.a.model))||base.bound?{schema:base.schema,projectId:base.projectId,records:base.records}:null)
 const next={...doc.groups}
 for(const [k,g] of Object.entries(groups)){
   if(!g.a.config&&g.synthetic&&(!g.a.model||isExample(g.a.model)))continue
   if(next[k]&&JSON.stringify(next[k].a)!==JSON.stringify(g.a))throw Error('已有同名扫描，请先导出并新建')
   next[k]??=g
 }
 if(!Object.keys(next).length)next[mode]=groups[mode]
 L.project(doc.base,next)
 base=doc.base;groups=next
 Object.defineProperty(base,'bound',{value:true})
 mode=Object.keys(doc.groups)[0]||mode
 render();$('design').open=!!groups[mode].a.config;msg('已回读并复算 · '+base.projectId)
})
function save(id,name,fn){
 $(id).onclick=run(()=>{
   if(dirty||Planner.edited)throw Error('请先应用参数或重新对照')
   const a=document.createElement('a'),blob=new Blob([fn(groups[mode].a)],{type:name.endsWith('json')?'application/json':name.endsWith('s2p')?'text/plain;charset=utf-8':'text/csv;charset=utf-8'})
   a.href=URL.createObjectURL(blob);a.download=mode+'-'+name;a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);msg('已生成 '+a.download)
 })
}
save('exportS','device.s2p',a=>a.model?T.serialize(a.model.rows):T.example)
save('sweep','sweep.csv',a=>T.sweep(a.study||a.model||D))
function commitPlan(clear){
 const prev=groups[mode],config=Planner.read()
 const text=clear?L.headers[mode]:$('raw').value
 const a=L.analyze(mode,text,+$('corner').value,L.number($('limit').value),prev.a.model,config)
 const next={a,synthetic:clear||(prev.synthetic&&prev.a.csv===a.csv)}
 L.project(base,{...groups,[mode]:next})
 groups[mode]=next
 render();msg('设计已应用 · 已重新计算读数偏差。')
}
$('runPlan').onclick=run(()=>commitPlan(false))
$('blankPlan').onclick=run(()=>commitPlan(true))
$('planOpen').onclick=()=>$('open').click()
$('planSave').onclick=()=>$('save').click()
$('findParts').onclick=run(()=>{
 if(dirty)throw Error('请先重新对照')
 Planner.search((name,contents)=>{
   const link=document.createElement('a')
   link.download=name;link.href=URL.createObjectURL(new Blob([contents],{type:name.endsWith('.json')?'application/json':'text/csv;charset=utf-8'}))
   link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 })
})
save('planCSV','scan.csv',a=>Study.csv(a))
save('save','project.json',()=>L.project(base,groups))
save('saveCsv','readings.csv',a=>a.csv)
save('report','errors.csv',L.detail)
useDemo('rf')
})()
