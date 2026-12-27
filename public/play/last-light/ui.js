'use strict'
const $=id=>document.getElementById(id)
let g,s,path,historyRows,power,fix,warning
const modal=$('modal')
const coords=[[25,34],[44,15],[69,23],[57,43]]
const labels=['冷量','联络','检修','照明']
const costText={part:'消耗 1 个备件',cold:'消耗 1 点冷量',light:'消耗 1 点照明',cell:'消耗 40 Wh'}
const sum=()=>power.reduce((n,x)=>n+x,0)
let session
function start(seed,mode,source=null){
  session=source||Portable.original(Grid.create(seed,mode))
  g=session.game
  path=[]
  historyRows=[]
  s=Portable.start(g)
  $('mode').textContent=g.rules.name
  $('seed').textContent=g.custom?'分享':'#'+seed
  if(modal.open)modal.close()
  reset()
  document.dispatchEvent(new Event('grid-start'))
}
function reset(){
  power=[0,0,0,0]
  fix=false
  warning=false
  render()
  window.scrollTo(0,0)
}
function bars(el,n,fn){
  el.innerHTML=Array.from({length:n},(_,i)=>'<span class="'+fn(i)+'"></span>').join('')
}
const rows=Grid.names.map((name,i)=>{
  const tag=document.createElement('button')
  tag.className='marker'
  tag.textContent=i+1
  tag.style.cssText='--c:'+Art.colors[i]+';left:'+coords[i][0]+'%;top:'+coords[i][1]+'%'
  tag.setAttribute('aria-label',name+'切换档位')
  tag.onclick=()=>cycle(i)
  $('tags').append(tag)
  const row=document.createElement('div')
  row.className='device'
  row.style.setProperty('--c',Art.colors[i])
  row.innerHTML='<canvas width="24" height="24"></canvas><div class="detail"><strong>'+name+'</strong><small></small><div class="ticks"></div><p></p></div><button aria-label="调低'+name+'">−</button><output aria-label="'+name+'档位"></output><button aria-label="调高'+name+'">+</button>'
  Art.icon(row.firstChild,i)
  const [less,more]=row.querySelectorAll('button')
  less.onclick=()=>change(i,-1)
  more.onclick=()=>change(i,1)
  $('devices').append(row)
  return {tag,row,less,more}
})
const extra=()=>Number(fix&&g.hours[s.t]?.cost==='cell')
const free=()=>Math.min(g.rules.limit-sum(),s.energy-sum()-extra())
function change(i,n){
  if(s.end||power[i]+n<0||power[i]+n>2||n>free())return
  power[i]+=n
  warning=false
  render()
}
function cycle(i){change(i,power[i]===2||!free()?-power[i]:1)}
function choose(b){
  if(s.end||b&&$('fix').disabled)return
  fix=b
  warning=false
  render()
}
function render(){
  const q=g.rules,h=g.hours[Math.min(7,s.t)],ended=!!s.end
  const {next,net,cost,hit}=ended?{next:s,net:power,cost:0,hit:false}:Grid.step(g,s,{power,fix})
  const max=[6,q.radio,q.bench,5]
  Art.scene($('room'),net,s.t)
  $('time').textContent=Grid.time(s.t)
  $('hour').textContent=ended?'值班结束':'第 '+(s.t+1)+' / 8 小时'
  document.querySelector('.timeline').innerHTML=Array.from({length:8},(_,i)=>'<span style="background:'+(i<s.t?'#70daba':i===s.t?'#ffd36a':'#404d68')+'"></span>').join('')
  $('request').textContent=ended?s.end:h.request
  $('need').innerHTML=ended?'已完成 '+s.t+' 小时值班':Grid.names[h.ask]+'有效档位 ≥ '+h.need+'　'+(hit?'<b>✓ 可响应</b>':'本时未满足')
  $('favors').textContent=s.favors+' / '+q.favors
  $('fault').textContent=h.text[0]
  $('story').textContent=h.text[1]
  $('parts').innerHTML='备件 <b>× '+s.parts+'</b>'
  $('skip').innerHTML='<kbd>Q</kbd><strong>暂不修理</strong><small>本时'+Grid.names[h.fault]+'有效档位 −1</small>'
  $('fix').innerHTML='<kbd>E</kbd><strong>'+h.text[2]+'</strong><small>'+costText[h.cost]+'，恢复正常</small>'
  $('skip').setAttribute('aria-pressed',!fix)
  $('fix').setAttribute('aria-pressed',fix)
  $('fix').disabled=ended||h.cost==='part'&&!s.parts||h.cost==='cell'&&sum()>=s.energy
  $('skip').disabled=ended
  $('energy').textContent=s.energy*40
  $('remaining').textContent=next.energy*40+' Wh'
  $('cost').textContent=cost*40+' Wh'
  bars($('meter'),Portable.start(g).energy,i=>i<next.energy?'full':i<s.energy?'using':'')
  $('limit').textContent='本时 '+sum()+' / '+q.limit+' 档'
  rows.forEach(({row,tag,less,more},i)=>{
    tag.disabled=ended
    tag.classList.toggle('on',power[i]>0)
    row.classList.toggle('lit',power[i]>0)
    row.querySelector('output').textContent=power[i]
    row.querySelector('small').textContent=s.values[i]+' / '+max[i]
    const msg=row.querySelector('p')
    const broken=!ended&&!fix&&h.fault===i
    msg.classList.toggle('danger',broken||next.values[i]<=0&&(i===0||i===3))
    msg.textContent=labels[i]+' → '+Math.max(0,next.values[i])+(broken?' · 故障':i>0&&i<3&&next.values[i]>=max[i]?' · 达标':'')
    bars(row.querySelector('.ticks'),max[i],j=>j<s.values[i]?'live':'')
    less.disabled=ended||!power[i]
    more.disabled=ended||power[i]===2||free()<=0
  })
  const danger=!ended&&next.end&&!Grid.wins.includes(next.end)
  let tip='冷量和照明须高于 0，联络与检修须在天亮前达标'
  if(ended)tip=s.end
  else if(danger)tip='⚠ '+next.end+'，'+(warning?'再次提交将结束本局':'请检查分配')
  else if(next.favors+8-next.t<q.favors)tip='⚠ 按当前分配提交将无法补足街坊请求'
  else if(warning)tip='本时未配电，再次提交将跳过一小时'
  else if(!free())tip='已达配电上限，可调低其他设备档位'
  else if(power[h.fault]&&!fix)tip=Grid.names[h.fault]+'损失 1 档，可选择修理或重新分配'
  $('notice').classList.toggle('danger',Boolean(danger||warning||!ended&&next.favors+8-next.t<q.favors))
  $('notice').textContent=tip
  $('next').innerHTML='<span>▶</span> '+(ended?'查看结局':warning?'确认提交':s.t===7?'迎接清晨':'进入下一小时')+' <kbd>Enter</kbd>'
}
function commit(){
  if(s.end)return result()
  const a={power:[...power],fix}
  const {next,cost,net,hit}=Grid.step(g,s,a)
  if(!warning&&(!sum()||next.end&&!Grid.wins.includes(next.end))){
    warning=true
    return render()
  }
  const h=g.hours[s.t]
  historyRows.unshift('<article><b>'+Grid.time(s.t)+'</b>　'+h.text[0]+' · '+(fix?h.text[2]:'未修理')+'　−'+cost*40+' Wh<br>配电 '+power.join(' / ')+'　有效 '+net.join(' / ')+'<br>'+h.request+' · '+(hit?'已响应':'错过')+'　剩余 '+next.energy*40+' Wh</article>')
  path.push(a)
  s=next
  reset()
  if(s.end)result()
}
function show(title,body){
  $('title').textContent=title
  $('content').innerHTML=body
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function result(){
  const q=g.rules,won=Grid.wins.includes(s.end)
  const notes={
    '冰柜失温':'冷量耗尽，街坊寄放的货物没能保住。',
    '黑暗降临':'最后一盏灯熄灭了。为了安全，店铺提前打烊。',
    '未竟的委托':'天亮了，还有委托没完成。试着把请求与维修任务安排在同一小时。',
    '海岸之声':'多出的三次联络让渔船收到了航标位置。清晨，海湾里传来汽笛声。',
    '金牌匠人':'你额外修好了三件设备，开门时，门口已经排起长队。',
    '整条街的灯':'八次呼叫，八次回应。恢复供电时，街坊带着热腾腾的早饭来了。',
    '守到天明':'海边第一班车驶过，店里的灯又亮了。你守住了这间小店。'
  }
  show((won?'值班成功':'值班失败')+' · '+s.end,'<p>'+notes[s.end]+'</p><p>'+Grid.time(s.t)+'　'+(g.custom?'分享关卡':q.name+' #'+g.seed)+'　剩余 '+s.energy*40+' Wh</p><p>'+labels.map((v,i)=>v+' '+Math.max(s.values[i],0)+'/'+[6,q.radio,q.bench,5][i]).join('　')+'<br>已响应 '+s.favors+' / '+q.favors+'</p><button class="primary" id="again">同一关卡再来</button><button id="log">回顾日志与导出</button><button id="new">更换关卡</button>')
  $('again').onclick=()=>start(g.seed,g.mode,session)
  $('log').onclick=log
  $('new').onclick=config
}
function log(){
  const plan=g.hours.slice(s.t).map((h,i)=>'<article><b>'+Grid.time(s.t+i)+'</b>　'+Grid.names[h.ask]+' ≥ '+h.need+'　冷量 −'+h.cold+'　照明 −'+h.light+'<br>'+h.text[0]+' · '+costText[h.cost]+' 可修复</article>').join('')
  show('排班与日志 · '+(g.custom?'分享关卡':'#'+g.seed),(plan?'<p>按有效档位响应请求。以下为每小时的需求、自然损耗和故障预报。</p>'+plan:'')+
    '<p><b>配电记录</b>　冰柜 / 电台 / 检测台 / 灯光</p>'+(historyRows.join('')||'<p>还没有提交配电。</p>')+'<button id="export">导出本局 JSON</button>')
  $('export').onclick=()=>{
    const blob=new Blob([JSON.stringify(Portable.record(session,path,s),null,2)],{type:'application/json'})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download=g.custom?'x-grid-run.json':'grid-'+g.mode+'-'+g.seed+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
}
function config(){
  show('设置新一局','<form id="settings"><label>难度<select id="difficulty">'+Object.entries(Grid.modes).map(([key,m])=>'<option value="'+key+'">'+m.name+' · 联络 '+m.radio+' / 检修 '+m.bench+' / 响应 '+m.favors+'</option>').join('')+'</select></label><label>种子<input required id="number" type="number" min="0" max="999999" value="'+g.seed+'"><button type="button" class="dice" id="roll">随机</button></label><p>同一种子和难度可复现事件。开始后将重置本局进度。</p><button class="primary">开始值班</button></form>')
  $('difficulty').value=g.mode
  $('roll').onclick=()=>$('number').value=Math.floor(Math.random()*1000000)
  $('settings').onsubmit=e=>{
    e.preventDefault()
    start($('number').valueAsNumber,$('difficulty').value)
  }
}
function manual(){
  const q=g.rules
  show('值班手册','<p><b>22:00 – 06:00</b>　停电八小时。初始电量 '+Portable.start(g).energy*40+' Wh，每档每小时消耗 40 Wh。设备可选 0、1、2 档，本时合计至多 '+q.limit+' 档。下一小时重新配电。</p>'+
  '<p><b>守住底线</b>　冰柜和灯光每有效档补 2 点，结算时再扣除当时损耗（1 或 2 点），上限分别为 6 和 5。任一归零就停业。箭头后是结算预览。</p>'+
  '<p><b>完成委托</b>　电台和检测台每有效档累计 1 点。天亮时联络至少 '+q.radio+'、检修至少 '+q.bench+'，另须满足 '+q.favors+' 次街坊请求。请求只看当时的有效档位，满足自动响应。</p>'+
  '<p><b>逐时故障</b>　暂不修理会损失该设备第一档，最低为零。修理花费备件、电量或储备。故障和修理只影响当前小时。</p>'+
  '<p><b>隐藏结局</b>　全勤响应，或在达标后额外完成 3 点联络或检修。额外工作优先于全勤结局。</p>'+
  '<p>点「排班与日志」可预览整夜事件。点场景编号或按 1–4 循环调档。Q 暂不修理，E 修理。Enter 提交，Esc 关闭弹窗。点顶部难度可更换种子。未导出的进度会在刷新时丢失。</p><button class="primary" id="ok">继续值班</button>')
  $('ok').onclick=()=>modal.close()
}
$('close').onclick=()=>modal.close()
$('manual').onclick=manual
$('config').onclick=config
$('restart').onclick=()=>{
  show('重新开始','<p>清空本局进度，用相同关卡重新值班？</p><button class="primary" id="confirm">确认重开</button>')
  $('confirm').onclick=()=>start(g.seed,g.mode,session)
}
$('history').onclick=log
$('next').onclick=commit
$('fix').onclick=()=>choose(true)
$('skip').onclick=()=>choose(false)
document.addEventListener('keydown',e=>{
  if(e.repeat&&e.key==='Enter'){e.preventDefault();return}
  if(modal.open||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return
  const key=e.key.toLowerCase()
  if('1234'.includes(key)&&key.length===1){cycle(+key-1);$('next').focus({preventScroll:true})}
  else if(key==='q'||key==='e'){choose(key==='e');$('next').focus({preventScroll:true})}
  else if(key==='?')manual()
  else if(key==='enter'&&(!e.target.closest('button')||e.target.id==='next'||!e.target.matches(':focus-visible')))commit()
  else return
  e.preventDefault()
})
start(2048,'normal')
