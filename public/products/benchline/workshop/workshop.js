'use strict'
const $=id=>document.getElementById(id)
const catalog={
 screen:['批量筛选','比较设备是否满足硬条件，再查看 Pareto 前沿及权重变化会让哪台设备领先。缺证据时保留待核状态。','合成价格为 SIM 单位。修改 limits 中的最高价格、最低内存或健康度，权重基准之和须为 100。','把价格上限降到 700 SIM，检查原候选中哪些被排除。',['设备数','符合条件','待核证据','前沿设备数']],
 history:['换件核验','逐台核对配置、插槽、部件和内存复测，区分扩容、换件与证据矛盾。','同一设备使用连续的匿名代号。修改配置时须按包内说明同步更新关联引用。','移除最后一次内存复测，查看哪些设备需要暂缓。',['设备数','符合核验条件','暂缓','未归属事件']],
 thermal:['散热对照','按相同负载和功耗比较温升，分开冷启动与稳态，查看差值区间和逐批留一误差。','目标功耗 target_w 单位为 W，温度为 °C，时间为秒，转速为 rpm。','将目标功耗设为 200 W，检查超出功耗覆盖范围时的处理。',['稳态判断','有效批次','排除批次','温度差中位数']],
 inventory:['重装对账','比较软件、驱动和文件元数据，定位升级、缺失、位置变化或重复，生成待核清单。','只用合成位置码 LOC 与数字。保持清单和对应验机轮次一致，文件大小单位为字节。','改变后测设备代号，检查证据归属不一致时的限制。',['是否可比','比对项目','版本升级','未列出']],
 service:['售后复核','复核装机兼容性、同功耗温差和重装差异。缺基线、设备不一致或引用失配时阻断比较。','保留维护前后两轮和对应的配置、清单、测温序列。报告按检查项展示证据。','将后测绑定到另一台合成设备，检查是否阻断。',['复核状态','阻断原因数','维护前冲突','维护后冲突']],
 warranty:['保修材料','只提取类别、必要日期和指定检测摘要，生成可核对的报告、清单和匿名材料包。','用合成购置日和检测日。包内示例选择内存与磁盘摘要，也可单独使用售后分析结果。','移除购置日期，核对材料是否仍为草稿。',['材料状态','摘要项','待补项','日期齐全']]
}
let current,mode,version=0,columns=[null,null],pending=[0,0]
const ensure=ok=>{if(!ok)throw Error()}
const count=n=>{ensure(Number.isSafeInteger(n)&&n>=0);return n}
const arr=a=>{ensure(Array.isArray(a));return a}
const label=(key,map)=>{ensure(typeof key==='string'&&Object.hasOwn(map,key));return map[key]}
function summarize(k,d){
 ensure(d.schema===1&&(k==='screen'?d.units==='SIM':d.synthetic===true))
 if(k==='screen'){
   const all=arr(d.devices)
   ensure(all.every((x,i)=>['eligible','failed','pending'].includes(x.status)&&x.alias==='C'+String(i+1).padStart(2,'0')))
   const good=all.filter(x=>x.status==='eligible'),valid=new Set(good.map(x=>x.alias))
   ensure(arr(d.front).every(x=>valid.has(x))&&new Set(d.front).size===d.front.length)
   return [all.length,good.length,all.filter(x=>x.status==='pending').length,d.front.length]
 }
 if(k==='history'){
   const list=arr(d.devices),eligible=list.filter(x=>x.decision==='eligible').length
   ensure(list.every(x=>['eligible','hold'].includes(x.decision))&&eligible===d.eligible_count)
   return [list.length,eligible,list.length-eligible,arr(d.unassigned).length]
 }
 if(k==='thermal'){
   const v=d.phases.steady
   ensure(v.median_c===null||Number.isFinite(v.median_c))
   return [label(v.state,{lower:'较低',higher:'较高',uncertain:'不确定',insufficient:'样本不足',incomparable:'不可比'}),count(v.n),count(v.excluded),v.median_c===null?'未测':Number(v.median_c.toFixed(4))+' °C']
 }
 if(k==='inventory'){
   ensure(typeof d.scope.comparable==='boolean'&&(arr(d.scope.issues).length===0)===d.scope.comparable)
   const rows=arr(d.rows),n=key=>rows.filter(x=>arr(x.flags).includes(key)).length
   return [d.scope.comparable?'可比':'待核',rows.length,...['upgrade','missing'].map(key=>d.scope.comparable?n(key):'暂停')]
 }
 if(k==='service'){
   const status=label(d.status,{compared:'已对照',blocked:'已阻断',partial:'证据不全'})
   const blocked=arr(d.blockers).length
   ensure((blocked>0)===(d.status==='blocked'))
   return [status,blocked,...[0,1].map(i=>blocked?'暂停':count(d.compatibility[i].baseline.counts.fail))]
 }
 ensure(d.summary&&typeof d.summary==='object'&&!Array.isArray(d.summary))
 const issues=arr(d.issues).length
 ensure((issues>0)===(d.status==='draft'))
 return [label(d.status,{complete:'材料完整',draft:'草稿'}),Object.keys(d.summary).length,issues,d.dates.purchase&&d.dates.inspection?'是':'否']
}
function render(){
 const changed=columns.every(Boolean)
 $('results').replaceChildren(...catalog[current][4].map((title,i)=>{
   const tr=document.createElement('tr')
   const th=document.createElement('th');th.scope='row';th.textContent=title;tr.append(th)
   columns.forEach((col,n)=>{
     const cell=tr.insertCell()
     cell.textContent=col?String(col[i]):'—'
     if(n&&changed&&col[i]!==columns[0][i])cell.className='changed'
   })
   return tr
 }))
 $('state').textContent=changed?'有 '+columns[0].filter((v,i)=>columns[1][i]!==v).length+' 项摘要变化':'已载入 '+columns.filter(Boolean).length+' / 2 份结果'
}
function reset(){
 version++;columns=[null,null];$('error').textContent=''
 for(const id of ['first','second'])$(id).value=''
 render()
}
function selectMode(k){
 mode=k
 for(const id of ['base','contrast','custom'])$(id).setAttribute('aria-pressed',String(id===mode))
 $('setting').textContent=k==='base'?'在终端运行包内样例。':k==='contrast'?catalog[current][3]:'将同名样例复制到 run.py 所在目录，另存为 trial.json 后编辑。仅限自造输入，保留 synthetic 为 true。'
 const folder=current+'-'+k
 $('command').textContent='python -I -B run.py '+current+(k==='base'?'':k==='contrast'?' --case contrast':' --input trial.json --out '+folder)
 $('output').textContent='结果在 '+folder+' 目录中。已有目录会被保留，再次运行请更换输出目录名。'
 $('extra').textContent=current==='warranty'?'核验材料包可运行 python -I -B run.py verify --input '+folder+'/warranty.zip':''
}
function activate(key){
 current=key
 const [name,desc,usage]=catalog[key]
 $('name').textContent=name
 $('purpose').textContent=desc
 $('runtime').textContent='Python 3.11+'+(['history','service'].includes(key)?' · Node.js 18+':' · 标准库')
 $('sample').textContent='样例在 samples 目录的 '+key+'.json 中。'+usage
 document.querySelectorAll('#tools button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.key===key)))
 selectMode('base');reset()
}
Object.entries(catalog).forEach(([key,item],i)=>{
 const b=document.createElement('button');b.dataset.key=key
 const index=document.createElement('b');index.textContent='0'+(i+1)
 b.append(index,item[0]);b.onclick=()=>{if(location.hash!=='#'+key)location.hash=key}
 $('tools').append(b)
})
function pick(){const key=location.hash.slice(1);activate(Object.hasOwn(catalog,key)?key:'screen')}
window.addEventListener('hashchange',pick);pick()
for(const key of ['base','contrast','custom'])$(key).onclick=()=>selectMode(key)
$('select').onclick=()=>{
 const r=document.createRange();r.selectNodeContents($('command'));const s=window.getSelection()
 s.removeAllRanges();s.addRange(r)
}
$('clear').onclick=reset
;['first','second'].forEach((id,i)=>$(id).onchange=async e=>{
 const file=e.target.files[0],v=version,t=++pending[i];e.target.value=''
 if(!file)return
 try{
   ensure(file.size<=4194304)
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
   if(v!==version||t!==pending[i])return
   columns[i]=summarize(current,JSON.parse(text));$('error').textContent='';render()
 }catch{if(v===version&&t===pending[i])$('error').textContent='未替换已有结果。请选择当前任务生成的 result.json，最大 4 MiB。'}
})
const matches=async bytes=>{
 if(bytes.byteLength!==76234)return false
 const digest=await crypto.subtle.digest('SHA-256',bytes)
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')===$('sha').textContent
}
let serial=0
$('zip').onchange=async e=>{
 const f=e.target.files[0],t=++serial;e.target.value=''
 if(!f)return
 let ok=false
 try{ok=f.size===76234&&await matches(await f.arrayBuffer())}catch{}
 if(t!==serial)return
 $('check').classList.toggle('bad',!ok)
 $('check').textContent=ok?'SHA-256 一致，可解压。':'未通过校验。请核对文件和浏览器的 SHA-256 支持。'
}
$('download').onclick=async e=>{
 if(location.protocol==='file:'||!crypto.subtle)return
 e.preventDefault()
 try{
   const response=await fetch($('download').href,{redirect:'error',credentials:'omit',mode:'same-origin'})
   ensure(response.ok)
   const bytes=await response.arrayBuffer();ensure(await matches(bytes))
   const link=document.createElement('a');link.download='benchline.zip'
   link.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));link.click()
   URL.revokeObjectURL(link.href)
   $('message').className='';$('message').textContent='下载件校验通过。解压后在 benchline 目录打开终端。'
 }catch{$('message').className='bad';$('message').textContent='无法读取或校验下载件，已停止下载。'}
}
