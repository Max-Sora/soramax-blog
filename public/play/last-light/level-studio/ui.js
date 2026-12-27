'use strict'
const $=id=>document.getElementById(id)
const S=Studio
const colors=Art.colors
const price={part:'1 备件',cell:'40 Wh',cold:'1 冷量',light:'1 照明'}
const titles={energy:'电量 Wh',parts:'备件',limit:'每时上限',radio:'联络目标',bench:'检修目标',favors:'响应目标'}
const statuses={multiple:['多条胜路','已找到两条不同的获胜路径，金色底标出差异。','var(--mint)'],
unique:['唯一胜路','已排除其他配电与修理组合。','var(--gold)'],
none:['已证无解','当前配置没有胜路。以下逐项增加资源，其他条件保持不变。','var(--red)'],
unknown:['预算耗尽 · 未定','尚不能确定胜路数量。提高限时后可重试。','var(--gold)']}
let result=null,level,frames=[],pos=0,timer,activePath,dirty=false
const dialog=$('dialog')
const keys=['ask','need','fault','cost','cold','light']
const column=['请求设备','需求档位','故障设备','修理代价','冷量损耗','照明损耗']
for(const [k,[lo,hi]] of Object.entries(S.fields)){
  const unit=k==='energy'?40:1
  $('rules').insertAdjacentHTML('beforeend','<label>'+titles[k]+'<input required type="number" id="'+k+'" min="'+lo*unit+'" max="'+hi*unit+'" step="'+unit+'"></label>')
}
for(let i=0;i<8;i++){
  const tr=$('hours').insertRow()
  tr.insertCell().textContent=Grid.time(i)
  keys.forEach((k,j)=>{
    const el=document.createElement('select')
    el.id=k+i
    el.setAttribute('aria-label',Grid.time(i)+' '+column[j])
    const options=k==='cost'?price:k==='ask'||k==='fault'?Grid.names:{1:1,2:2}
    for(const [value,label] of Object.entries(options))el.add(new Option(label,value))
    tr.insertCell().append(el)
  })
}
function paint(){
  for(let i=0;i<8;i++)for(const k of ['ask','fault'])$(k+i).style.color=colors[$(k+i).value]
}
function load(l,r=null){
  level=S.normalize(l)
  $('name').value=level.name
  for(const [k,v] of Object.entries(level.rules))$(k).value=k==='energy'?40*v:v
  level.hours.forEach((h,i)=>keys.forEach(k=>$(k+i).value=h[k]))
  paint()
  present(r)
  dirty=false
}
function read(){
  const rules=Object.fromEntries(Object.keys(titles).map(k=>[k,$(k).valueAsNumber/(k==='energy'?40:1)]))
  const hours=Array.from({length:8},(_,i)=>Object.fromEntries(keys.map(k=>[k,k==='cost'?$(k+i).value:+$(k+i).value])))
  return S.normalize({name:$('name').value,rules,hours})
}
function options(){
  if(!$('budget').checkValidity()||!$('budget').value)throw Error('请输入 0–10000 毫秒的整数限时')
  return {ms:$('budget').valueAsNumber}
}
function notify(msg=''){$('message').textContent=msg}
function guard(fn){
  try{notify();fn()}catch(err){notify(err.message)}
}
function run(){
  guard(()=>{
    const l=read(),o=options()
    present(null)
    level=l
    present(S.analyze(l,o))
  })
}
function stop(){
  clearInterval(timer)
  timer=null
  $('play').textContent='▷ 连播'
}
function invalidate(){
  notify()
  dirty=true
  paint()
  present(null)
}
$('name').oninput=invalidate
document.querySelector('.editor').oninput=invalidate
document.querySelector('.editor').onchange=invalidate
function button(parent,text,fn,cls=''){
  const b=document.createElement('button')
  b.textContent=text
  b.onclick=fn
  b.className=cls
  parent.append(b)
  return b
}
function amount(key,n){return '+'+(key==='energy'?n*40+' Wh':n+(key==='parts'?' 个':' 档'))}
function present(r){
  stop()
  result=r
  $('proof').hidden=true
  $('stats').textContent=''
  $('tabs').replaceChildren()
  $('relax').replaceChildren()
  for(const row of $('hours').rows)row.classList.remove('selected')
  const [heading,info,color]=r?statuses[r.status]:['待验算','点击「验算关卡」检查当前八小时的排班。','var(--muted)']
  $('result').style.setProperty('--signal',color)
  $('result').innerHTML='<strong>'+heading+'</strong><p>'+info+'</p>'
  if(!r)return
  $('stats').textContent=r.stats.nodes.toLocaleString()+' 节点 · '+r.stats.elapsedMs+' ms'
  if(r.relax.length){
    $('relax').innerHTML='<p>最小单项增量 · 点击预览可回放修正后的关卡</p>'
    for(const x of r.relax){
      const article=document.createElement('article')
      $('relax').append(article)
      article.textContent=x.key==='energy'?'电量':titles[x.key]
      const b=document.createElement('b')
      b.textContent=x.status==='unknown'?'超时未定':x.status==='impossible'?'单独增加无效':amount(x.key,x.delta)
      article.append(b)
      if(x.path){
        const changed=S.adjust(level,x.key,x.delta)
        button(article,'预览',()=>{
          for(const el of $('relax').querySelectorAll('article'))el.classList.toggle('active',article===el)
          view(changed,x.path,null,amount(x.key,x.delta))
        })
        button(article,'应用',()=>{load(changed);dirty=true;run()})
      }
    }
    $('relax').querySelector('button')?.click()
  }
  r.paths.forEach((path,i)=>button($('tabs'),'路线 '+(i?'B':'A'),()=>{
    Array.from($('tabs').children).forEach((b,n)=>b.classList.toggle('active',i===n))
    view(level,path,r.paths[1-i],null)
  }))
  $('tabs').firstChild?.click()
}
$('legend').innerHTML='<span>时刻</span>'+Grid.names.map((n,i)=>'<span style="color:'+colors[i]+'"><canvas width="24" height="24"></canvas>'+n+'</span>').join('')+'<span>修理</span><span>响应</span>'
$('legend').querySelectorAll('canvas').forEach((el,i)=>Art.icon(el,i))
function view(l,path,other,label){
  stop()
  frames=S.replay(l,path)
  activePath={level:l,label}
  $('proof').hidden=false
  $('paths').replaceChildren()
  frames.forEach(({action:a,hit},i)=>{
    const b=button($('paths'),'',()=>{stop();goto(i)},'move')
    b.innerHTML='<span>'+Grid.time(i)+'</span>'+a.power.map((v,k)=>
      '<b class="'+(other&&v!==other[i].power[k]?'different':'')+'" style="color:'+(v?colors[k]:'#7083a2')+'">'+v+'</b>').join('')+
      '<i class="'+(other&&a.fix!==other[i].fix?'different':'')+'">'+(a.fix?'修':'—')+'</i><span style="color:'+(hit?'var(--mint)':'var(--red)')+'">'+(hit?'✓':'×')+'</span>'
  })
  goto(0)
}
function goto(n){
  pos=n
  Array.from($('paths').children).forEach((el,i)=>{
    el.classList.toggle('active',i===pos)
    $('hours').rows[i].classList.toggle('selected',i===pos)
  })
  $('prev').disabled=n===0
  $('next').disabled=n===7
  $('step').textContent=(activePath.label?'预览 '+activePath.label+' · ':'')+(n+1)+' / 8'
  const {next:s,before,hit,net,action,cost}=frames[n],h=activePath.level.hours[n]
  $('frame').innerHTML='<strong>'+Grid.time(n)+' → '+Grid.time(n+1)+'</strong>　'+Grid.names[h.fault]+(action.fix?'修理 −'+price[h.cost]:'未修')+'<p>有效档 '+net.join(' / ')+'　'+Grid.names[h.ask]+' ≥ '+h.need+(hit?' ✓':' ×')+'</p>'+
    '<p>电量 <b>'+before.energy*40+' → '+s.energy*40+' Wh</b>　−'+cost*40+' Wh　备件 '+s.parts+'</p>'+
    '<p>冷量 '+s.values[0]+'　照明 '+s.values[3]+'　联络 '+s.values[1]+'　检修 '+s.values[2]+'　响应 '+s.favors+'</p>'+
    (s.end?'<strong>通关 · '+s.end+'</strong>':'')
  if(n===7)stop()
}
$('play').onclick=()=>{
  if(timer)return stop()
  if(pos===7)goto(0)
  $('play').textContent='Ⅱ 暂停'
  timer=setInterval(()=>goto(pos+1),1100)
}
$('next').onclick=()=>{stop();goto(pos+1)}
$('prev').onclick=()=>{stop();goto(pos-1)}
$('run').onclick=run
function show(title,body){
  stop()
  $('title').textContent=title
  $('content').innerHTML=body
  dialog.showModal()
}
$('close').onclick=()=>dialog.close()
function replace(l,r=null){
  if(dirty&&!confirm('载入将替换当前未导出的修改，继续吗？'))return false
  load(l,r)
  if(!r)run()
  return true
}
$('sample').onchange=e=>{
  const k=e.target.value
  e.target.value=''
  if(k)guard(()=>replace(S.sample(k)))
}
$('seed').onclick=()=>{
  show('从原版种子创建','<form id="create"><label>种子 <input type="number" id="number" value="2048" min="0" max="999999" required></label><label>难度 <select id="mode"><option value="calm">缓和</option><option value="normal" selected>标准</option><option value="storm">暴雨</option></select></label><p>沿用原版种子生成器。修改只影响工作台内的副本。</p><button class="primary">载入并验算</button></form>')
  $('create').onsubmit=e=>{
    e.preventDefault()
    guard(()=>{
      const l=S.fromSeed($('number').valueAsNumber,$('mode').value)
      dialog.close()
      replace(l)
    })
  }
}
$('help').onclick=()=>show('关卡设计说明','<p>设置整夜资源和完成目标，再编辑每小时的请求、故障与损耗。初始冷量 4、照明 3，每有效档补 2 点，扣损耗后上限 6 和 5。两项都必须一直大于 0。电台与检测台每有效档累计 1 点。</p><p>每个设备每小时可分配 0–2 档。修理只影响当时，40 Wh 修理费额外扣电。八小时内任何一处配电或修理选择不同，就算不同路径。找到两条即停止计数。</p><p>无解时逐项比较最小电量、备件与档位增量。点预览只回放修正路线，应用才会修改左侧数值。基础关卡已可赢时无需增加资源。</p><p>预算覆盖本次判定与增量搜索。限时为 0 可测试未定状态。导出含当前关卡和已有证明，导入时会重新验算。手动更改后须重新验算。点「进入游戏」会在新标签页打开当前关卡，游戏也能导入导出的 JSON。</p>')
$('export').onclick=()=>guard(()=>{
  const json=S.pack(read(),result)
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
  link.download='x-plan.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),3000)
})
$('import').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
    if(file.size>131072)throw Error('文件不能超过 128 KiB')
    const {level:l,result:r,verification:v}=S.verify(await file.text(),options())
    if(replace(l,r))notify(v==='pending'?'预算不足，未完整复核原声明。':v==='verified'?'导入的证明已通过复核。':'已载入关卡并重新验算。')
  }catch(err){notify('导入失败 · '+err.message)}
}
$('launch').onclick=()=>guard(()=>{
  const json=S.pack(read(),result)
  const target='/games/last-light/single/#plan='+encodeURIComponent(JSON.stringify(JSON.parse(json)))
  window.open(target,'_blank','noopener')
})
load(S.fromSeed())
run()
