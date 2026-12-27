'use strict'
const $=id=>document.getElementById(id)
const C=Campaign
let state=C.initial(),events=[],power=[0,0,0,0],fix=false,warning=false,g,s
let tape=null,timer=null
const wearEffects=['冷量损耗 +2','联络目标 +2','检修目标 +2','照明损耗 +2']
const modal=$('modal')
const coords=[[25,34],[44,15],[69,23],[57,43]]
const labels=['冷量','联络','检修','照明']
const costText={part:'消耗 1 个备件',cold:'消耗 1 点冷量',light:'消耗 1 点照明',cell:'消耗 40 Wh'}
const sum=()=>power.reduce((n,x)=>n+x,0)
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
  row.innerHTML='<canvas width="24" height="24"></canvas><div class="detail"><strong>'+name+'</strong><small></small><div class="ticks"></div><p></p><span class="wear"></span></div><button aria-label="调低'+name+'">−</button><output aria-label="'+name+'档位"></output><button aria-label="调高'+name+'">+</button>'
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
  if(tape||s.end||power[i]+n<0||power[i]+n>2||n>free())return
  power[i]+=n
  warning=false
  render()
}
function cycle(i){change(i,power[i]===2||!free()?-power[i]:1)}
function choose(b){
  if(tape||s.end||b&&$('fix').disabled)return
  fix=b
  warning=false
  render()
}
function render(){
  const view=tape?tape.frames[tape.at]:state
  g=view.game
  s=view.shift
  const q=g.rules,h=g.hours[Math.min(7,s.t)],ended=!!s.end
  const {next,net,cost,hit}=ended?{next:s,net:power,cost:0,hit:false}:Grid.step(g,s,{power,fix})
  const max=[6,q.radio,q.bench,5]
  banner(view)
  Art.scene($('room'),net,s.t)
  $('time').textContent=Grid.time(s.t)
  $('hour').textContent=ended?'值班结束':'第 '+(s.t+1)+' / 8 小时'
  document.querySelector('.timeline').innerHTML=Array.from({length:8},(_,i)=>'<span style="background:'+(i<s.t?'#70daba':i===s.t?'#ffd36a':'#404d68')+'"></span>').join('')
  $('request').textContent=ended?s.end:C.requests[view.night][Math.min(s.t,7)]
  $('need').innerHTML=ended?'已完成 '+s.t+' 小时值班':Grid.names[h.ask]+'有效档位 ≥ '+h.need+'　'+(hit?'<b>✓ 可响应</b>':'本时未满足')
  $('favors').textContent=s.favors+' / '+q.favors
  $('fault').textContent=Grid.names[h.fault]+'故障'
  $('story').textContent='本时冷量 −'+h.cold+'，照明 −'+h.light
  $('parts').innerHTML='备件 <b>× '+s.parts+'</b>'
  $('skip').innerHTML='<kbd>Q</kbd><strong>暂不修理</strong><small>本时'+Grid.names[h.fault]+'有效档位 −1</small>'
  $('fix').innerHTML='<kbd>E</kbd><strong>临时修复</strong><small>'+costText[h.cost]+'，恢复正常</small>'
  $('skip').setAttribute('aria-pressed',!fix)
  $('fix').setAttribute('aria-pressed',fix)
  $('fix').disabled=ended||h.cost==='part'&&!s.parts||h.cost==='cell'&&sum()>=s.energy
  $('skip').disabled=ended
  $('energy').textContent=s.energy*40
  $('remaining').textContent=next.energy*40+' Wh'
  $('cost').textContent=cost*40+' Wh'
  bars($('meter'),25,i=>i<next.energy?'full':i<s.energy?'using':'')
  $('limit').textContent='本时 '+sum()+' / '+q.limit+' 档'
  rows.forEach(({row,tag,less,more},i)=>{
    tag.disabled=!!tape||ended
    tag.classList.toggle('on',power[i]>0)
    const wear=view.wear[i]+power[i]
    const w=row.querySelector('.wear')
    w.classList.toggle('high',wear>=C.threshold)
    w.textContent='损耗 '+view.wear[i]+(power[i]?'→'+wear:'')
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
  else if(next.favors+8-next.t<q.favors)tip='⚠ 这样分配将无法补足街坊请求'
  else if(warning)tip='本时未配电，再次提交将跳过一小时'
  else if(!free())tip='已达配电上限，可调低其他设备档位'
  else if(power[h.fault]&&!fix)tip=Grid.names[h.fault]+'损失 1 档，可选择修理或重新分配'
  if(!ended&&!danger&&!warning&&C.floor(g,next)>next.energy)tip='⚠ 这样分配后至少缺 '+(C.floor(g,next)-next.energy)*40+' Wh'
  if(warning&&!danger)tip='再次提交将跳过一小时'
  if(tape)tip='正在查看回放 · 不改变实际进度'
  $('notice').classList.toggle('danger',!tape&&Boolean(tip.startsWith("⚠")||danger||warning||!ended&&next.favors+8-next.t<q.favors))
  $('notice').textContent=tip
  $('next').innerHTML='<span>▶</span> '+(ended?(view.phase==='shop'?'白班整修':'查看结局'):warning?'确认提交':s.t===7?'迎接清晨':'进入下一小时')+' <kbd>Enter</kbd>'
}
function banner(v){
  const i=v.night
  document.body.dataset.night=i+1
  $('nights').innerHTML=C.nights.map((d,j)=>'<span class="'+(i===j?'active':j<i?'done':'')+'"><b>'+(j<i?'✓':'0'+(j+1))+'</b>'+d.name+'</span>').join('')
  $('cash').textContent=v.cash
  const worn=Grid.names.filter((_,j)=>v.opening[j]>=C.threshold)
  $('brief').textContent=C.nights[i].brief+(worn.length?'　带损开工 · '+worn.join('、'):'')
}
function show(title,body){
  $('title').textContent=title
  $('content').innerHTML=body
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function apply(a){
  state=C.action(state,a)
  events.push(a)
  modal.close()
  reset()
  if(state.phase!=='play')settle()
}
function commit(){
  if(tape)return
  if(state.phase!=='play')return settle()
  const a={power:[...power],fix}
  const preview=C.action(state,a)
  if(!warning&&(!sum()||preview.phase==='lost')){
    warning=true
    render()
    return
  }
  apply(a)
}
function ledger(v){
  return v.ledger.map((x,i)=>'<article>'+C.nights[i].name+' · '+x.end+'<br>响应 '+x.favors+' 次　余电 '+x.energy*40+' Wh　入账 <b>'+x.income+' 元</b></article>').join('')
}
function books(){
  show('维修店账本 · '+state.cash+' 元','<p>实际分配每档增加 1 点损耗。开工时达到 8 的设备整晚受罚，当晚新增损耗从下一个夜班起生效。</p>'+
    Grid.names.map((name,i)=>'<article>'+name+'　开工 '+state.opening[i]+' → 当前 <b>'+state.wear[i]+'</b><br>'+wearEffects[i]+'　'+(state.opening[i]>=8?'本晚已生效':'本晚无惩罚')+'</article>').join('')+
    '<p>每晚结束按响应数和节电额结算。整修 5 元，进货 2 元。三晚通关后比较剩余营业款。</p>'+ledger(state))
}
function shop(){
  const i=state.night,earned=state.ledger.at(-1)
  show('第 '+(i+1)+' 夜过关 · 白班整修',
    '<p>'+earned.end+'　响应 '+earned.favors+' 次，余电 '+earned.energy*40+' Wh<br>本晚收入 <b>'+earned.income+' 元</b>　现有 <b>'+state.cash+' 元</b> · 备件 '+s.parts+' 个</p>'+
    '<p>白班只有一个工位。5 元清零一台设备的损耗，未修设备保留损耗。下晚开工时 ≥ 8 会受罚。</p>'+
    '<div class="workbench">'+Grid.names.map((name,j)=>
      '<button data-machine="'+j+'" style="--c:'+Art.colors[j]+'">'+name+' · 损耗 '+state.wear[j]+'<small>'+(state.wear[j]>=8?wearEffects[j]:'未达惩罚线')+'</small></button>').join('')+'</div>'+
    '<button id="saveMoney">不整修 · 保留营业款</button>'+
    '<label id="stock"><input type="checkbox" id="buy">花 2 元补充两个备件</label>'+
    '<div class="estimate" id="estimate"></div><button id="probe">验算下晚可行性</button>'+
    '<button class="primary" id="advance">进入第 '+(i+2)+' 夜</button>')
  let service=-1
  const decision=()=>({service,buy:$('buy').checked})
  function forecast(){
    for(const el of document.querySelectorAll('[data-machine]'))el.setAttribute('aria-pressed',service===+el.dataset.machine)
    $('saveMoney').setAttribute('aria-pressed',service===-1)
    $('probe').textContent='验算下晚可行性'
    const expense=(service<0?0:5)+($('buy').checked?2:0)
    $('advance').disabled=$('probe').disabled=expense>state.cash
    if(expense>state.cash){
      $('estimate').textContent='营业款不足，还差 '+(expense-state.cash)+' 元。'
      return
    }
    const v=C.service(state,decision())
    const q=v.game.rules,min=C.floor(v.game)*40
    $('estimate').innerHTML='<b>'+v.game.name+'</b>　剩 '+v.cash+' 元 · 备件 '+q.parts+' 个<br>联络 '+q.radio+'　检修 '+q.bench+'　响应 '+q.favors+'<br>最低用电估算 <span class="'+(min>1000?'danger':'')+'">'+min+' Wh</span> / 1000 Wh'
  }
  for(const el of document.querySelectorAll('[data-machine]'))el.onclick=()=>{service=+el.dataset.machine;forecast()}
  $('saveMoney').onclick=()=>{service=-1;forecast()}
  $('buy').onchange=forecast
  $('probe').onclick=()=>{
    const r=C.solve(C.service(state,decision()))
    $('probe').textContent=({none:'已证下晚无解 · 请换方案',unique:'下晚有唯一胜路',multiple:'下晚有多条胜路',unknown:'搜索超时 · 未定'})[r.status]
  }
  $('advance').onclick=()=>apply(decision())
  forecast()
}
function settle(){
  if(state.phase==='shop')return shop()
  const won=state.phase==='won',q=g.rules
  show(won?'三夜通关 · 东港复明':'停业 · '+s.end,
    (won?'<p>清晨六点，沿海路灯一盏盏亮起。三晚共响应 '+state.ledger.reduce((n,x)=>n+x.favors,0)+' 次，结余 <b>'+state.cash+' 元</b>。</p>':
      '<p>第 '+(state.night+1)+' 夜 · '+Grid.time(s.t)+'<br>冷量 '+s.values[0]+'　照明 '+s.values[3]+'<br>联络 '+s.values[1]+'/'+q.radio+'　检修 '+s.values[2]+'/'+q.bench+'　响应 '+s.favors+'/'+q.favors+'</p>')+
    ledger(state)+'<button id="review">回放本次挑战</button><button id="saveFinal">导出进度</button><button id="retry" class="primary">'+(won?'再开三夜':'重新规划')+'</button>')
  $('review').onclick=()=>openTape('mine')
  $('saveFinal').onclick=download
  $('retry').onclick=restart
}
function restart(){
  show('重新规划','<p>选择回到的时刻。此后的操作将从当前记录中移除，建议先导出进度。</p>'+
    '<button id="retryNight">本夜 22:00</button>'+(state.night?'<button id="retryDay">上次白班 · 重新选择整修</button>':'')+
    '<button id="newRun" class="primary">从第一夜开始</button>')
  const rewind=n=>{
    events=events.slice(0,n)
    state=C.trace(events).at(-1)
    modal.close()
    reset()
    if(state.phase==='shop')shop()
  }
  $('retryNight').onclick=()=>rewind(state.night*9)
  if(state.night)$('retryDay').onclick=()=>rewind(state.night*9-1)
  $('newRun').onclick=()=>rewind(0)
}
function historyPanel(){
  const future=g.hours.slice(s.t).map((h,i)=>'<article><b>'+Grid.time(s.t+i)+'</b>　'+Grid.names[h.ask]+' ≥ '+h.need+'　冷量 −'+h.cold+'　照明 −'+h.light+'<br>'+Grid.names[h.fault]+'故障 · '+costText[h.cost]+'</article>').join('')
  const past=events.map((a,i)=>a.power?'<article>第 '+(1+Math.floor(i/9))+' 夜 '+Grid.time(i%9)+'　'+a.power.join(' / ')+'　'+(a.fix?'修复':'不修')+'</article>':'<article>白班 · '+decisionText(a)+'</article>').reverse().join('')
  show('排班与日志',future+'<p>其余夜班的基础目标，未计损耗惩罚</p>'+C.nights.map((n,i)=>i<=state.night?'':'<article>'+n.name+' · 联络 '+n.radio+' · 检修 '+n.bench+' · 响应 '+n.favors+'</article>').join('')+'<p>已提交记录 · 冰柜 / 电台 / 检测台 / 灯光</p>'+past)
}
function manual(){
  show('三夜守店 · 经营手册',
  '<p><b>三晚各有一度电</b>　每晚 22:00 到 06:00。每小时每台可选 0–2 档，合计最多 4 档，每档 40 Wh。下一晚补满电池，冷量重置为 4、照明为 3，任务重新计数。</p>'+
  '<p><b>生存与委托</b>　冰柜与灯光每有效档补 2 点，扣除损耗后上限分别为 6 和 5，任何一项降到 0 即停业。电台和检测台每有效档累计 1 点。当晚联络、检修和响应均需达标。请求按本时有效档位计算。</p>'+
  '<p><b>故障和损耗</b>　不修则故障设备本时损失首档，临时修复消耗指定资源。分配的原始档数计入损耗。夜班开始损耗 ≥ 8 时，冰柜或灯光会多损失 2 点，电台或检测台会多要求 2 点工作量。点击营业款看账本。</p>'+
  '<p><b>白班决策</b>　每次响应赚 1 元，每剩 80 Wh 另赚 1 元。钱、损耗、备件跨夜保留。白班花 5 元可整修一台设备，另可花 2 元进货两个备件。最后比较通关结余。</p>'+
  '<p>按 1–4 循环调档，Q 不修，E 临时修复，Enter 提交。排班与日志可看预报，回放里有通关及贪心路线。刷新前请导出进度。</p>')
}
function download(){
  const text=C.save(events,state.phase==='play'?{power,fix}:null)
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  link.download='eastport-night-'+(state.night+1)+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),4000)
}
function files(){
  show('本地进度','<p>第 '+(state.night+1)+' 夜 · '+Grid.time(s.t)+'　已提交 '+events.length+' 步</p><p>保留营业款、备件、损耗和未提交的配电。白班只记录已确认的选择。刷新前请导出。</p><button id="export" class="primary">导出 JSON</button><button id="import">恢复本地进度</button>')
  $('export').onclick=download
  $('import').onclick=()=>$('load').click()
}
$('load').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
    if(file.size>65536)throw Error()
    const saved=C.restore(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
    if(tape)return
    show('进度已复核','<p>即将恢复第 '+(saved.state.night+1)+' 夜 · '+Grid.time(saved.state.shift.t)+'，营业款 '+saved.state.cash+' 元。当前进度会被替换。</p><button class="primary" id="restore">确认恢复</button>')
    $('restore').onclick=()=>{
      state=saved.state
      events=saved.events
      modal.close()
      reset()
      if(saved.draft){power=saved.draft.power;fix=saved.draft.fix;render()}
      else settle()
    }
  }catch{show('未能恢复','<p>请选择 64 KiB 以内的三夜守店进度文件。格式或逐步结算不符，原进度已保留。</p>')}
}
function decisionText(a){
  return (a.service<0?'不整修':'整修'+Grid.names[a.service])+(a.buy?' · 进货 2 个备件':' · 不进货')
}
function pause(){
  clearInterval(timer)
  timer=null
  $('auto').textContent='播放'
}
function openTape(source){
  pause()
  modal.close()
  const draft=tape?tape.draft:{power,fix,warning}
  let moves
  try{moves=source==='mine'?events:C.demonstrate(source).events}
  catch(error){
    if(tape)$('source').value=tape.source
    show('回放未能载入','<p id="replayError"></p>')
    $('replayError').textContent=error.message
    return
  }
  tape={draft,moves,source,frames:C.trace(moves),at:0}
  $('source').value=source
  $('scrub').max=moves.length
  $('player').hidden=false
  for(const el of document.querySelectorAll('main,header,#books'))el.inert=true
  seek(0)
  window.scrollTo(0,0)
}
function seek(i){
  const n=tape.moves.length
  tape.at=Math.max(0,Math.min(n,i))
  const a=tape.moves[tape.at],v=tape.frames[tape.at]
  power=a?.power||[0,0,0,0]
  fix=a?.fix||false
  warning=false
  let note=a?a.power?Grid.time(v.shift.t)+' 待执行 · '+a.power.join(' / ')+' · '+(a.fix?'修复':'不修'):'白班待执行 · '+decisionText(a):
    v.phase==='won'?'三夜通关 · 结余 '+v.cash+' 元':v.phase==='lost'?'停业 · '+v.shift.end:'已到当前进度'
  if(tape.source==='greedy'&&tape.at>=18)note+='　第三夜至少 '+C.floor(v.game)*40+' Wh，缺 '+(C.floor(v.game)-25)*40+' Wh'
  $('caption').textContent='已执行 '+tape.at+' / '+n+' 步　'+note
  $('scrub').value=tape.at
  $('back').disabled=tape.at===0
  $('forward').disabled=tape.at===n
  $('auto').disabled=!n
  if(tape.at===n)pause()
  render()
}
function leave(){
  pause()
  ;({power,fix,warning}=tape.draft)
  tape=null
  $('player').hidden=true
  for(const el of document.querySelectorAll('main,header,#books'))el.inert=false
  render()
}
$('back').onclick=()=>{pause();seek(tape.at-1)}
$('forward').onclick=()=>{pause();seek(tape.at+1)}
$('scrub').oninput=e=>{pause();seek(+e.target.value)}
$('source').onchange=e=>openTape(e.target.value)
$('return').onclick=leave
$('auto').onclick=()=>{
  if(timer)return pause()
  if(tape.at===tape.moves.length)seek(0)
  $('auto').textContent='暂停'
  timer=setInterval(()=>seek(tape.at+1),950)
}
$('tapes').onclick=()=>openTape(events.length?'mine':C.defaultPolicy)
$('close').onclick=()=>modal.close()
$('manual').onclick=manual
$('books').onclick=books
$('files').onclick=files
$('restart').onclick=restart
$('history').onclick=historyPanel
$('next').onclick=commit
$('fix').onclick=()=>choose(true)
$('skip').onclick=()=>choose(false)
document.addEventListener('keydown',e=>{
  if(modal.open||e.ctrlKey||e.altKey||e.metaKey)return
  if(tape){if(e.key==='Escape')leave();return}
  const key=e.key.toLowerCase()
  if(e.repeat){if(key==='enter')e.preventDefault();return}
  if(/^[1-4]$/.test(key)){cycle(+key-1);$('next').focus({preventScroll:true})}
  else if(key==='q'||key==='e'){choose(key==='e');$('next').focus({preventScroll:true})}
  else if(key==='?')manual()
  else if(key==='enter'&&(!e.target.closest('button')||e.target.id==='next'))commit()
  else return
  e.preventDefault()
})
render()
