import {openLocal,saveLocal} from './local.mjs'
import {draft,showLayers} from './forms.mjs'
import {parse} from './screen.mjs'
let original,local=null
import archive,{seal} from './archive.mjs'
import {authenticate,defaults,screen,csv,save,restore,LIMIT,UNIT} from './screen.mjs'
const root=document.querySelector('#review'),$=s=>root.querySelector('#rv-'+s)
const f=(n,d=4)=>n.toFixed(d),sci=n=>n.toExponential(2),dt=v=>v?'1/'+1/v+' s':'未达标',pitch=v=>v?v+' mm':'未达标'
const title=id=>id==='L'?'本机板 · '+local.body.panel.k+' 点':id.startsWith('C')?'C 板 · '+id[1]+' 点':id+' 板 · '+(id==='A'?4:6)+' 点'
const options=items=>items.map(([id,text])=>`<option value="${id}">${text}</option>`).join('')
const table=(labels,rows)=>`<div class="rv-scroll" tabindex="0"><table><thead><tr>${labels.split('|').map(v=>'<th>'+v+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
const download=(name,str)=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([str],{type:'application/json'}));a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
root.innerHTML=`<div class="line"><div><h1>四层板结果复核</h1>
<div class="muted">匿名合成实验 · 本机求解，网页按已验数据重算筛选与漏峰。</div></div>
<div class="tools"><button id="rv-open">导入结果或筛选</button><input type="file" hidden accept=".json" id="rv-file">
<button id="rv-pack">下载结果包 ↓</button><button class="primary" id="rv-save">下载筛选 ↓</button></div></div>
<p role="alert" hidden id="rv-error"></p><div role="status" id="rv-notice">正在校验证据…</div>
<div id="rv-body" hidden>
<details id="rv-draft"></details>
<button id="rv-builtin" hidden>返回内置四组</button>
<div class="rv-line"><label>当前数据<select id="rv-board"></select></label>
<label>评估布局<select id="rv-method"><option value="exact">精确搜索</option><option value="greedy">贪心</option><option value="prefix">编号前缀</option></select></label>
<label>禁用后重选<select id="rv-omit"></select></label>
<label>峰升差 %<input type="number" min="0" max="100" step="any" id="rv-pct"></label>
<label>源区 / RMS K<input type="number" min="0" max="100" step="any" id="rv-field"></label>
<label>时间差 K<input type="number" min="0" max="100" step="any" id="rv-time"></label>
<label>漏峰上限 K<input type="number" min="0" max="100" step="any" id="rv-target"></label>
<button id="rv-reset">恢复原判据</button></div>
<div id="rv-anchor"></div><div id="rv-trial" aria-live="polite"></div>
<div id="rv-layers" hidden></div><div class="rv-switch"><button id="rv-failures" aria-pressed="true">热点与失效</button><button id="rv-numerics" aria-pressed="false">收敛与守恒</button><button id="rv-compare" aria-pressed="false">跨板对比</button></div>
<div id="rv-loss"><div class="rv-grid"><div>
<div class="line"><h2>顶层稳态场 <span>0.25 mm</span></h2><select id="rv-frame" aria-label="留出工况"></select></div>
<div id="rv-image"></div><div id="rv-scale"></div>
<div class="rv-key">◎ 场峰值　● 选定测点　<span>× 失去的最高读数点</span></div>
<output id="rv-read"></output></div>
<div><h2>留出工况 <span>漏峰 / 单点失效，K</span></h2>
<div id="rv-bars"></div><p id="rv-detail"></p><div id="rv-reading"></div>
<button id="rv-send">将全部帧送至测点重建 →</button>
<small>保留 mm 坐标。重建页使用固定画布，板外不解释为温度真值。</small></div></div>
<h2>失效与候选池下限</h2><div id="rv-table"></div>
<p id="rv-cover"></p><h2>同一测点跨工况持续失效</h2><div id="rv-fixed"></div><p id="rv-proof"></p><h2>冻结精确布局的网格差异 <span>与当前禁用试算分开</span></h2><div id="rv-hmesh"></div></div>
<div id="rv-mesh" hidden></div><div id="rv-all" hidden></div>
<details><summary>判据、文件与范围</summary>
<p>先选样例，调节容差会立即重算。换板恢复该板原值。原结论固定指冻结的精确布局；禁用点后只用训练场重新枚举，留出用于评分。反复试算不构成新的独立验证。内置四种布局预算分别来自三块小板，只有 C 板两种预算共享同一热场。</p>
<p>失去一个最高读数点后用次高读数，平局仍可保留同值。漏峰严格大于阈值才计超限。格心温度以 10⁻⁷ °C 为整数刻度，热图每格独立，没有实物精度含义。全格心覆盖仅针对已知稳态场。</p>
<p>可下载并导入 thermal-bundle/1 或 thermal-screen/1（UTF-8 JSON，最多 2 MiB）。内置四份封存结果按原版本校验。另接受 thermal-local/1 本机合成板和 thermal-local-screen/1 自含筛选。筛选文件包含参数和复算摘要，回读时核对原包和所有派生值。原工作台的网格、优化与盲测页仍为参考板。网页不解四层方程，不做制造或安全放行。</p></details></div>`
draft($('draft'),download)
const fail=msg=>{$('error').textContent=msg;$('error').hidden=false}
const fields=['pct','field','time','target']
let models,m,cfg,r
const inputs=['open','pack','save']
function enabled(v){for(const id of inputs)$(id).disabled=!v}
enabled(false)
function chart(){
  const {p}=m,i=cfg.frame,row=m.rows[i],a=r.current.cases[i],w=p.mm[0]*4,h=p.mm[1]*4
  const canvas=document.createElement('canvas')
  canvas.width=w*22;canvas.height=h*22
  const ctx=canvas.getContext('2d'),lo=Math.min(...row.field),hi=row.peak
  const palette=[[21,43,79],[29,101,133],[27,166,157],[252,211,97],[246,108,49],[165,27,53]]
  row.field.forEach((v,j)=>{
    const t=(v-lo)/(hi-lo||1)*5,k=Math.min(4,Math.floor(t)),c=palette[k].map((x,n)=>Math.round(x+(palette[k+1][n]-x)*(t-k)))
    ctx.fillStyle='rgb('+c.join(',')+')';ctx.fillRect(j%w*22,Math.floor(j/w)*22,22,22)
  })
  const xy=j=>[(j%w+.5)*22,(Math.floor(j/w)+.5)*22]
  function dot(j,peak,lost){
    const [x,y]=xy(j)
    ctx.beginPath();ctx.arc(x,y,peak?16:10,0,Math.PI*2)
    ctx.strokeStyle='#082333';ctx.lineWidth=10;ctx.stroke()
    ctx.strokeStyle='white';ctx.lineWidth=5;ctx.stroke()
    if(!peak){ctx.fillStyle=lost?'#b22a22':'#102f39';ctx.fill()}
    if(lost){ctx.beginPath();ctx.moveTo(x-7,y-7);ctx.lineTo(x+7,y+7);ctx.moveTo(x-7,y+7);ctx.lineTo(x+7,y-7);ctx.lineWidth=3;ctx.stroke()}
  }
  const peak=row.field.indexOf(hi)
  dot(peak,true,false)
  const sites=r.current.selected.map(id=>p.pool.find(s=>s.id===id))
  for(const s of sites)dot(s.cell,false,s.id===a.failed)
  canvas.setAttribute('aria-label',row.id+' 顶面仿真场，峰值 '+f(hi/UNIT)+' 摄氏度')
  $('image').replaceChildren(canvas)
  $('scale').innerHTML=`${f(lo/UNIT,2)}<b></b>${f(hi/UNIT,2)} °C`
  function show(j){
    const [x,y]=xy(j)
    $('read').textContent=(j===peak?'峰值 ':'格心 ')+f(row.field[j]/UNIT,5)+' °C · ('+f(x/88,3)+', '+f(y/88,3)+') mm'
  }
  show(peak)
  canvas.onpointermove=canvas.onpointerdown=e=>{
    const box=canvas.getBoundingClientRect(),x=Math.floor((e.clientX-box.left)*w/box.width),y=Math.floor((e.clientY-box.top)*h/box.height)
    if(x>=0&&x<w&&y>=0&&y<h)show(y*w+x)
  }
  const scale=Math.max(.1,r.current.outage.worst,cfg.limits[3])
  $('bars').innerHTML=r.current.cases.map((v,j)=>`<button data-frame="${j}" aria-pressed="${i===j}"><strong>${v.id}</strong><span class="rv-track"><i style="width:${100*v.loss/scale}%"></i><b style="width:${100*v.gap/scale}%"></b><em style="left:${100*cfg.limits[3]/scale}%"></em></span><span>${f(v.gap,3)} / ${f(v.loss,3)}</span></button>`).join('')
  $('detail').textContent=`深色为正常漏峰，浅色延伸至单点失效，竖线为 ${cfg.limits[3]} K。${a.id} 峰温 ${f(a.peak,5)} °C，最高读数 ${f(a.high,5)} °C。失去 ${a.failed} 后漏峰 ${f(a.loss,5)} K。`
  $('reading').innerHTML=sites.map(s=>`<span>${s.id}　${f(row.field[s.cell]/UNIT,4)} °C</span>`).join('')
  $('frame').value=i
}
const total=id=>models.find(x=>x.p.id===id).rows.length
function render(){
  const {p,baseline}=m,{current:v,physics:t}=r
  $('anchor').textContent=`原结论 · ${title(p.id)}　空间 ${pitch(baseline.pitch)}　时间 ${dt(baseline.dt)}　冻结留出 ${baseline.above}/${p.cases.length} 超 ${p.original[3]} K，最坏 ${f(baseline.worst,5)} K · ${baseline.above?"未达标":"未超限"}`
  $('trial').textContent=`试算　空间 ${pitch(r.trial.pitch)}　时间 ${dt(r.trial.dt)}　训练最坏 ${f(v.train)} K　留出 ${v.normal.above}/${p.cases.length} 超限　失效 ${v.outage.above}/${p.cases.length} 超限　${r.combinations?r.combinations+' 组枚举 · ':''}${v.selected.join(' ')}`
  chart()
  $('table').innerHTML=table('工况|峰温 °C|漏峰 K|移除|失效 K|全候选 K|合格格心',v.cases.map((a,i)=>[a.id,f(a.peak),f(a.gap,7)+(a.above?' 超':''),a.failed,f(a.loss,7)+(a.lostAbove?' 超':''),f(a.all,5),r.coverage.counts[i]]))
  $('cover').textContent=`留出中位 ${f(v.normal.median,5)} K，最坏 ${f(v.normal.worst,5)} K。单点失效中位 ${f(v.outage.median,5)} K，最坏 ${f(v.outage.worst,5)} K。全候选列使用原池全部 ${p.pool.length} 点。若事后允许选全板格心，覆盖这些留出场至少需 ${r.coverage.cells} 点。`
  $('fixed').innerHTML=table('失效点|中位 K|最坏 K|最坏工况|超限数',v.fixed.map(x=>[x.id,f(x.median,5),f(x.worst,5),x.worstCase,x.above+'/'+p.cases.length]))
  const need=x=>x===null?'无可行覆盖':'至少 '+x+' 点'
  $('proof').textContent='训练池精确搜索（当前可用点） · 目标 '+cfg.limits[3]+' K 对应 '+need(r.training.targetMin)+'。最优最坏值 '+f(r.training.optimum,7)+' K 对应 '+need(r.training.exactMin)+'，再收紧一个刻度则'+need(r.training.tighterMin)+'。只约束训练场。'
  $('hmesh').innerHTML=table('工况|0.5 mm 漏峰 K|0.25 mm 漏峰 K|绝对差 K',r.holdMesh.map(a=>[a.id,f(a.gap050,5),f(a.gap025,5),f(a.delta,5)]))
  const o=p.boundary
  $('mesh').innerHTML=`<h2>${p.mm.join(' × ')} mm · 四层脉冲高载稳态</h2><p>环境 ${o.ambient} °C，顶 / 底 / 边换热 ${o.h_top} / ${o.h_bottom} / ${o.h_edge} W/(m²·K)，基材 ${o.fr4_k} W/(m·K)，孔壁 ${o.plating_um} μm。原判据为 ${p.original[0]}%、${p.original[1]} K、${p.original[2]} K。</p>`+
    table('mm|节点|峰升 K|输入 mW|顶 mW|底 mW|边 mW|收支差 W|局部最大 W',t.grid.map(x=>[x.pitch,x.nodes,f(x.peak),...[x.input,x.top,x.bottom,x.edge].map(v=>f(1000*v,3)),sci(x.residual),sci(x.local)]))+
    '<h2>空间差异 <span>单格最大差仅展示</span></h2>'+table('节距 mm|峰升差 %|源区 K|RMS K|单格最大 K',t.space.map(x=>[[1,.5][x.a]+' → '+[1,.5,.25][x.b],...[x.percent,x.pad,x.rms,x.point].map(a=>f(a,5))]))+
    '<h2>时间差异 <span>峰升、U1、顶面均温三通道</span></h2>'+table('步长 s|同刻 K|整段 K|峰升 K|U1 K|均温 K|最大差时刻 s',t.time.map(x=>['1/'+(64<<x.a)+' → 1/'+(64<<x.b),...[x.same,x.whole,...x.channels].map(a=>f(a,5)),x.at]))+
    '<p>整段比较将粗轨迹插值到细时间轴。候选档与所有更细档及更细档相互间均须满足阈值。最细档无更细对照。两项筛选独立，脉冲误差不代表边缘热源。</p><h2>瞬态能量收支 <span>2 s 满载，再 2 s 低载</span></h2>'+
    table('步长|步数|输入 J|散热 J|储热 J|最大步差 J|最大累计差 J',t.energy.map(x=>[dt(x.dt),4/x.dt,f(x.input,6),f(x.out,6),f(x.stored,6),sci(x.stepError),sci(x.totalError)]))+
    '<p>稳态比较输入与顶、底、边散热总和。每步用步末散热积分，减去储热变化。单元方程残差来自本机，网页不重新组装矩阵。</p>'
  $('all').innerHTML='<h2>冻结精确布局 · 原判据</h2>'+table('样例|空间|时间|原阈值 K|留出超限|最坏 K|失效最坏 K',r.comparisons.map(x=>[title(x.id),pitch(x.original.pitch),dt(x.original.dt),x.limits[3],x.original.above+'/'+total(x.id),f(x.original.worst,5),f(x.originalOutage.worst,5)]))+
    '<h2>统一试算 · 仅更换判据</h2>'+table('样例|空间|时间|留出超限|中位 K|失效超限',r.comparisons.map(x=>[title(x.id),pitch(x.trial.pitch),dt(x.trial.dt),x.normal.above+'/'+total(x.id),f(x.normal.median),x.outage.above+'/'+total(x.id)]))+
    '<p>此页始终对比原精确布局，不使用左上方禁用点或替代布局。C 板可单独比较点数效果。A、B 的尺寸、边界和候选同时变化。</p>'
}
function apply(next,notice=''){
  const result=screen(models,next)
  cfg=next;r=result;m=models.find(x=>x.p.id===cfg.panel)
  $('board').value=cfg.panel;$('method').value=cfg.method
  $('omit').innerHTML=options([['','不禁用'],...m.p.pool.map(v=>[v.id,v.id])])
  $('omit').value=cfg.omit;$('omit').disabled=cfg.method!=='exact'
  $('frame').innerHTML=options(m.rows.map((r,i)=>[i,r.id]))
  fields.forEach((id,i)=>{if($(id).valueAsNumber!==cfg.limits[i])$(id).value=cfg.limits[i]})
  $('error').hidden=true;$('notice').textContent=notice;$('save').disabled=false;$('send').disabled=false
  render()
}
function update(){
  const method=$('method').value
  try{apply({...cfg,method,omit:method==='exact'?$('omit').value:'',limits:fields.map(id=>$(id).valueAsNumber)})}
  catch(e){fail(e.message+'。显示上次有效结果，请修正或恢复。');$('save').disabled=true;$('send').disabled=true}
}
try{
  original=await authenticate(archive,seal)
  models=original
  function activate(source,next){
    const pool=source?source.models:original
    screen(pool,next)
    models=pool;local=source
    $('board').innerHTML=options(models.map(x=>[x.p.id,title(x.p.id)]))
    $('builtin').hidden=!local
    $('compare').hidden=!!local
    showLayers($('layers'),local)
    apply(next,'已核对证据并重算 · '+title(next.panel))
    $('failures').click()
  }
  $('builtin').onclick=()=>activate(null,defaults(original[0]))
  $('board').innerHTML=options(models.map(x=>[x.p.id,title(x.p.id)]))
  apply(defaults(models[0]))
  enabled(true);$('body').hidden=false
  $('board').onchange=()=>apply(defaults(models.find(x=>x.p.id===$('board').value)))
  $('reset').onclick=()=>apply(defaults(m))
  fields.forEach(id=>$(id).oninput=update)
  $('method').onchange=$('omit').onchange=update
  $('frame').onchange=()=>{cfg={...cfg,frame:+$('frame').value};chart()}
  $('bars').onclick=e=>{const b=e.target.closest('button');if(b){$('frame').value=b.dataset.frame;$('frame').onchange();$('bars').children[cfg.frame].focus({preventScroll:true})}}
  $('send').onclick=()=>{document.querySelector('sensor-map').loadCSV(csv(m,r));location.hash='sensor'}
  const tabs={failures:'loss',numerics:'mesh',compare:'all'}
  for(const id in tabs)$(id).onclick=()=>{for(const key in tabs){$(key).setAttribute('aria-pressed',key===id);$(tabs[key]).hidden=key!==id}}
  $('pack').onclick=()=>local?download('thermal-local.json',JSON.stringify(local.doc)):download('thermal-bundle.json',JSON.stringify(archive))
  $('save').onclick=()=>local?download('thermal-local-screen.json',saveLocal(local.doc,models,cfg)):download('thermal-screen.json',save(models,cfg,seal))
  $('open').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const file=$('file').files[0];$('file').value=''
    if(!file)return
    $('open').disabled=true
    try{
      if(file.size>LIMIT)throw Error('文件超过 2 MiB')
      const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
      const source=await openLocal(parse(text))
      activate(source,source?source.config:restore(text,archive,original,seal))
    }catch(e){$('notice').textContent='';fail(e.message+'。保留上次有效结果。')}
    finally{$('open').disabled=false}
  }
}catch(e){$('notice').textContent='';fail('复核不可用。'+e.message)}
