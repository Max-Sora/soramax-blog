import ref from './reference.mjs'
import {parse,compare,options,decide,optimize,sensorCSV,limit,metrics} from './engine.mjs'
import {project,dump,calculate,restore,save} from './io.mjs'
const $=id=>document.getElementById(id),field=document.querySelector('thermal-playback'),blind=document.querySelector('thermal-blind-study')
const base=options({...ref,air:2,spread:.7,extra:0})
const n=(v,d=3)=>v.toFixed(d)
const table=(header,rows)=>'<table><thead><tr>'+header.split('|').map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const max=r=>Math.max(...r)
let s,ee=null,design,layout,action
function fail(e){
  $('alert').textContent=e.message+'。已保留上次有效结果。'
  $('alert').hidden=false;$('alert').scrollIntoView({block:'nearest'})
}
function on(id,fn){
  $(id).onclick=()=>{try{$('alert').hidden=true;fn()}catch(e){fail(e)}}
}
function route(){
  const key=location.hash.slice(1)
  const active=[...document.querySelectorAll('main>section')].some(el=>el.id===key)?key:'fit'
  for(const el of document.querySelectorAll('main>section'))el.hidden=el.id!==active
  for(const a of document.querySelectorAll('nav a'))a.classList.toggle('active',a.hash==='#'+active)
  if(active!=='field'&&field.data)field.stop()
  $('alert').hidden=true;scrollTo(0,0)
  if(active==='fit'&&s)chart()
}
window.addEventListener('hashchange',route)
function download(name,data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:name.endsWith('.csv')?'text/csv;charset=utf-8':'application/json'}))
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function open(accept,fn){action=fn;$('file').accept=accept;$('file').value='';$('file').click()}
$('file').onchange=async()=>{
  const f=$('file').files[0],apply=action
  if(!f)return
  try{
    if(f.size>1048576)throw Error('文件超过 1 MiB')
    apply(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()))
  }catch(e){fail(e)}
}
function chart(){
  if($('fit').hidden)return
  const el=$('plot'),w=el.clientWidth,h=el.clientHeight
  const {rows,end,plans}=s,key=$('channel').value,i=+$('cursor').value
  const t=rows.at(-1).t,x=j=>48+(w-62)*rows[j].t/t
  const series=key==='e'?[['预测 − 输入','warm',rows.map((v,j)=>plans[0].out[j].h-v.h)]]:
    [['输入','ink',rows.map(v=>v[key])],['基线预测','warm',plans[0].out.map(v=>v[key])],['组合方案','teal',plans[3].out.map(v=>v[key])]]
  const all=series.flatMap(v=>v[2]),pad=Math.max(.003,(max(all)-Math.min(...all))*.07)
  const low=Math.min(...all)-pad,high=max(all)+pad,y=v=>24+(h-55)*(high-v)/(high-low)
  const split=x(end-1)
  $('legend').innerHTML=series.map(([label,c])=>'<span><b style="color:var(--'+c+')">━━</b>'+label+'</span>').join('')
  let a=`<rect x="${split}" y="22" width="${Math.max(0,w-14-split)}" height="${h-52}" fill="var(--wash)"/>`
  const text=(x,y,t,anchor='middle')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="11" fill="var(--muted)">${t}</text>`
  a+=text(48,15,'训练','start')+text(w-14,15,'阴影 · 留出','end')
  for(let j=0;j<=4;j++){
    const v=low+(high-low)*j/4
    a+=`<path d="M48 ${y(v)}H${w-14}" stroke="var(--edge)"/>`+text(42,y(v)+4,n(v,high-low<2?3:1),'end')
    a+=text(48+(w-62)*j/4,h-7,+(j*t/4).toPrecision(4)+(j===4?' s':''),j===4?'end':'middle')
  }
  a+=`<path d="M${x(i)} 22V${h-30}" stroke="var(--muted)" stroke-dasharray="3 3"/>`
  for(const [name,c,values] of series){
    a+=`<polyline points="${values.map((v,j)=>x(j)+','+y(v)).join(' ')}" stroke="var(--${c})" stroke-width="${c==='ink'?3:2}" fill="none" stroke-dasharray="${c==='warm'?'6 4':'none'}"/><circle cx="${x(i)}" cy="${y(values[i])}" r="4" fill="var(--${c})"/>`
  }
  el.innerHTML=a
  $('readout').textContent=rows[i].t+' s　'+n(rows[i].p,4)+' W　'+series.map(([k,c,v])=>k+' '+n(v[i])).join('　')+(key==='e'?' K':' °C')
}
$('cursor').oninput=$('channel').onchange=chart
$('plot').onpointerdown=e=>{
  const r=$('plot').getBoundingClientRect(),t=(e.clientX-r.left-48)/(r.width-62)*s.rows.at(-1).t
  $('cursor').value=s.rows.reduce((j,v,i)=>Math.abs(v.t-t)<Math.abs(s.rows[j].t-t)?i:j,0);chart()
}
window.addEventListener('resize',chart)
function render(next,replace=true){
  s=next
  const {o,model:m,errors,plans,rows,end}=s
  if(replace){
    $('raw').value=s.csv;$('origin').value=s.source
    for(const [k,v] of Object.entries(o))$(k).value=v
    $('cursor').max=rows.length-1;$('cursor').value=end-1
  }
  $('source').textContent=$('origin').querySelector('option[value="'+s.source+'"]').textContent+'　·　'+rows.length+' 个时刻　·　'+(rows.length-end)+' 个留出点'
  $('drop').textContent=n(plans[0].peak-plans[3].peak)
  $('coeff').innerHTML=['局部热阻 '+n(m.R)+' K/W','局部热容 '+n(m.C,5)+' J/K','等效换热 '+n(m.h)+' W/(m²·K)',m.boundary?'⚠ 参数触及搜索边界':'留出 RMSE '+n(errors[2].rmse)+' K'].map(t=>'<span>'+t+'</span>').join('')
  $('errors').innerHTML=table('通道|RMSE|MAE|偏差|最大绝对',errors.map(r=>[r.split+(r.key==='h'?' · 局部':' · 板面'),...[r.rmse,r.mae,r.bias,r.max].map(v=>n(v))]))
  $('plans').innerHTML=table('方案|峰值|末温|稳态|降幅 K',plans.map(r=>[r.name,...[r.peak,r.end,r.steady,plans[0].peak-r.peak].map(v=>n(v))]))
  const overrides=ee?.records.filter(r=>r.kind.startsWith('thermal.')&&Object.hasOwn(o,r.kind.slice(8))&&o[r.kind.slice(8)]!==r.value)||[]
  $('ee').textContent=(ee?'工程已绑定 · '+ee.records.length+' 条记录':'未绑定 · 导出使用独立示例工程编号')+
    '。导出保留原始输入，回读优先采用六项实际计算参数。'+overrides.map(r=>r.kind+' 原值 '+r.value+'，实际 '+o[r.kind.slice(8)]+'。').join(' ')
  $('changed').textContent=overrides.length?'当前方案覆盖了工程输入。'+overrides.map(r=>r.kind+' '+r.value+' → '+o[r.kind.slice(8)]).join('，'):''
  $('changed').hidden=!overrides.length
  chart()
}
const read=keys=>Object.fromEntries(keys.map(k=>[k,$(k).valueAsNumber]))
function applied(){return options({...s.o,...read(['air','spread','extra'])})}
function setStudy(next){render(next);$('editor').open=false}
on('input',()=>{$('editor').open=true;$('open').focus()})
on('reset',()=>{ee=null;setStudy(calculate(ref.demo,base,'synthetic'))})
on('run',()=>setStudy(calculate($('raw').value,read(Object.keys(base)),$('origin').value)))
on('adjust',()=>{const o=applied();render({...s,o,...compare(s,s.model,o)},false)})
on('open',()=>open('.csv,.json',text=>{
  if(text.trim().startsWith('{'))setStudy(restore(text))
  else{parse(text);$('raw').value=text;$('origin').value='user';$('raw').focus()}
}))
on('export',()=>download('study.json',save(s)))
on('csv',()=>download('curve.csv',s.csv))
on('report',()=>download('predictions.csv',['time_s,split,hot_C,baseline_C,air_C,spread_C,combined_C,board_C,board_prediction_C,hot_error_K,board_error_K',
  ...s.rows.map((r,i)=>[r.t,i<s.end?'train':'test',r.h,...s.plans.map(p=>p.out[i].h),r.b,s.plans[0].out[i].b,s.plans[0].out[i].h-r.h,s.plans[0].out[i].b-r.b].join(','))].join('\n')))
on('importEE',()=>open('.json',text=>{
  const {p,o}=project(text,ee,s.o),next=calculate(s.csv,o,s.source)
  ee=p;render(next)
}))
on('exportEE',()=>download('project.json',dump(ee||{schema:'ee-project/1',projectId:'thermal-demo',records:[]},s)))
on('unbind',()=>{ee=null;render(s,false)})
import {issue} from './mesh-proof.mjs'
function mesh(){
  const m=ref.mesh,t=+$('dt').value,a=decide(m,+$('pct').value,+$('tol').value,t)
  if(a.invalid){
    $('resolution').textContent=(issue(m)||'参考证据缺失或不一致')+'。已停止网格和时间步推荐。'
    $('grids').replaceChildren()
    return
  }
  const fine=m.refined.slice(0,-1).find(r=>r.curve_max_K<=t)
  $('resolution').textContent='空间推荐 '+(a.grid||'未收敛')+'　独立检查 '+(a.stable?'满足':'未满足')+'　时间初筛 '+(a.dt?a.dt+' s':'未通过')+'　L2 整段复核 '+(fine?fine.dt_s+' s':'未通过')
  const f=v=>v==null?'参考':n(v)
  $('grids').innerHTML=table('网格|节点|峰升 K|距最细 %|焊盘 K|区域 K|耗时 s',[...m.uniform,...m.local].map(r=>[r.name,r.nodes,n(r.peak_K),f(r.to_finest?.peak_diff_pct),f(r.to_finest?.pad_diff_K),f(r.to_finest?.roi_rms_K),n(r.elapsed_s,2)]))+
    '<h2>时间步与能量残差</h2>'+table('步长 s|同刻差 K|全曲线 K|累计残差 J',m.refined.map(r=>[r.dt_s,f(r.to_finest_K),f(r.curve_max_K),r.max_cumulative_J.toExponential(2)]))+
    '<p>制造解观测阶 '+n(m.diagnostics.measured_order)+' · 稳态最大相对残差 '+m.diagnostics.max_steady_rel.toExponential(2)+' · 耗时为原算例的单核记录。</p>'
}
on('meshRun',mesh);on('roi',()=>{field.show('roi');location.hash='field'})
function menu(){
  const d=ref.sets[$('budget').value]
  $('omit').innerHTML='<option value="-1">全部可用</option>'+d.sites.map((r,i)=>'<option value="'+i+'">'+r.id+'</option>').join('')
  search()
}
function search(){
  const k=+$('budget').value,d=ref.sets[k],a=optimize(d.rows,k,+$('omit').value)
  design={...d,plans:[...d.original.slice(0,2),a.answer]}
  $('score').innerHTML='<h2>枚举 '+a.count.toLocaleString()+' 种组合</h2>'+table('策略|训练最坏|留出最坏|超限数|压力例',design.plans.map((ids,j)=>{
    const gap=d.rows.map(r=>(r.peak-max(ids.map(i=>r.values[i])))/1e7)
    return [['原规则','原贪心','重新优化'][j],n(max(gap.slice(0,11))),n(max(gap.slice(11,19))),gap.slice(11,19).filter(v=>v>3).length+' / 8',n(gap[19])]
  }))
  showLayout()
}
function showLayout(){
  const ids=design.plans[+$('which').value]
  const sites=ids.map(i=>{const r=design.sites[i];return {id:r.id,xy:[r.x_mm,r.y_mm]}})
  layout=sensorCSV(sites,design.rows.map(r=>ids.map(i=>r.values[i])))
  $('positions').innerHTML=table('点位|x mm|y mm',sites.map(p=>[p.id,...p.xy]))
}
function send(csv){document.querySelector('sensor-map').loadCSV(csv);location.hash='sensor'}
$('budget').onchange=menu;$('omit').onchange=search;$('which').onchange=showLayout
on('search',search);on('transfer',()=>send(layout));on('layoutCSV',()=>download('layout.csv',layout))
const blindCSV=()=>sensorCSV(blind.current.sites,blind.current.rows.map(r=>r.readings_ticks))
blind.addEventListener('layoutcsv',()=>download('blind.csv',blindCSV()))
on('blindTransfer',()=>send(blindCSV()))
on('replaySave',()=>{
  const {tab,axis,track,field:f,layer,t,i}=field
  const space=tab==='time'?(field.local?'roi':'board'):tab
  download('replay.json',JSON.stringify({schema:'thermal-replay/1',tab,axis,track,field:f,layer,t,i,space}))
})
on('replayLoad',()=>open('.json',text=>{
  const {schema,tab,axis,track,field:f,layer,t,i,space=tab==='roi'?'roi':'board'}=JSON.parse(limit(text))
  const int=(v,b)=>Number.isInteger(v)&&v>=0&&v<b
  if(schema!=='thermal-replay/1'||!['board','roi','time'].includes(tab)||!['x','y'].includes(axis)||!['dwell','pulse'].includes(track)||!int(t,field.data[track].length)||!int(layer,4)||!int(f,5)||!['board','roi'].includes(space)||(tab!=='time'&&tab!==space)||!int(i,space==='roi'?19200:35872))throw Error('无效回放')
  Object.assign(field,{axis,track,field:f,layer,t})
  field.show(space);field.pin(i)
  if(tab==='time')field.show('time')
}))
route()
const example=calculate(ref.demo,base,'synthetic'),test=parse(ref.check).rows
const drop=max(example.rows.map(r=>r.h))-max(test.map(r=>r.h))
$('benchmark').textContent='独立边界复算 · 仅内置示例。h 从 8 加倍到 16 W/(m²·K)，四层网格局部峰温下降 '+n(drop)+' K，双节点预测下降 '+n(example.plans[0].peak-example.plans[1].peak)+' K。新边界整段局部 RMSE 为 '+n(metrics(test,example.plans[1].out,1,test.length,'h').rmse)+' K。网格各用自己的低负载稳态，双节点沿用基线初温。'
render(example);mesh();menu()
