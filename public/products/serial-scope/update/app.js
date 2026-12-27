(() => {
  'use strict'
  const M=globalThis.ABUpdate,T=globalThis.ABTrace,example=globalThis.ABDemo
  const $=id=>document.getElementById(id)
  const modeName={normal:'稳定',pending:'候选待试启',attempted:'已消耗试启机会'}
  const bank=i=>'R'+i
  const builtIn=T.decode(example).actions
  let guide=builtIn,steps=[],states=[M.initial()],cursor=0,timer=null
  const current=()=>states[cursor]
  const node=(tag,text,cls='')=>{
    const x=document.createElement(tag);x.textContent=text;x.className=cls;return x
  }
  function stop(){
    clearInterval(timer);timer=null;$('auto').textContent='▶ 播放剧本'
  }
  function explain(s){
    const {target,active,mode}=M.info(s)
    const where='槽 '+target+' 的 P'+s.index
    const messages={
      idle:'槽 '+active+' 已确认。开始下一轮只会撤销槽 '+target+' 的完整标记。',
      erase:'下一步清空'+where+'。原确认槽保持不变。',
      write:'下一步将'+where+' 标成半写入。此时可演练页内掉电。',
      finish:where+' 只写入一半，尚不能启动。可继续写入或立即断电。',
      verify:'比对全部虚拟页。可注入一页错误，观察候选被拒绝。',
      seal:'全部页面一致。下一步设置完整标记，仍未登记试启。',
      publish:'候选内容完整。下一步在非当前记录中写入试启草稿。',
      publishCommit:'候选记录尚未提交。此刻掉电仍会回到原确认槽。',
      restart:'候选登记完成。下一步重启，准备唯一一次试启。',
      boot:'只读已提交记录。当前启动决策为“'+modeName[mode]+'”。',
      arm:'启动候选前先登记试启机会已使用。',
      armCommit:'提交试启次数之后再运行候选。若提交后断电，将直接回滚。',
      launch:'唯一试启机会已经消耗，下一步才会执行候选的虚拟自检。',
      trial:'手动选择自检通过、失败，或立即断电模拟首次启动中断。',
      confirm:'自检通过。下一步写入确认草稿，提交前原确认槽仍受保护。',
      confirmCommit:'确认草稿已写入。现在断电会回滚。继续一步后新槽才成为确认槽。',
      rollback:'试启失败或未完成确认。下一步登记回滚，候选不会再次试启。',
      rollbackCommit:'回滚草稿已写入。此刻断电，恢复后会重做回滚。',
      off:'运行上下文已丢弃。上电后从两份启动记录重新选择路径。'
    }
    return messages[s.phase]
  }
  function rebootPlan(m){
    return m.mode==='normal'?'启动已确认槽 '+m.active:
      m.mode==='pending'?'先提交试启标记，再试启槽 '+m.target:'回滚到槽 '+m.active+'，不再次试启'
  }
  function renderSlots(s,m){
    $('slots').replaceChildren()
    for(const k of ['A','B']){
      const slot=s.slots[k],confirmed=m.active===k
      const card=node('article','',confirmed?'active':'')
      const head=node('div','','flex')
      head.append(node('span','槽 '+k,'slotname'),node('span',confirmed?'已确认':m.mode==='normal'?'备用':'候选','tag'))
      if(m.running===k)head.append(node('span','● 运行中','running push'))
      const pages=node('div','','pages')
      slot.pages.forEach((v,i)=>{
        const kind=v>0?'full':v===-1?'part':v===-2?'bad':''
        const focus=!confirmed && s.index===i && ['erase','write','finish'].includes(s.phase)
        const page=node('div','','cell '+kind+(focus?' focus':''))
        page.append(node('small','P'+i),node('strong',v>0?'V'+v:v===-1?'半页':v===-2?'坏页':'空'))
        pages.append(page)
      })
      const status=M.usable(slot)?'V'+slot.seal+' · 内容完整':'无完整标记'
      card.append(head,pages,node('p',status+(confirmed?' · 保留为恢复点':' · 未确认')))
      $('slots').append(card)
    }
    $('journal').replaceChildren()
    s.records.forEach((r,i)=>{
      const row=node('div','','record'+(i===m.bank?' selected':''))
      row.append(node('b',bank(i)),node('small',r?'代 '+r.seq:'—'),
        node('span',r?'主槽 '+r.active+' · '+modeName[r.mode]:'空记录'),
        node('span',i===m.bank?'当前':!r?'空闲':r.valid?'旧记录':'未提交','tag'))
      $('journal').append(row)
    })
    $('plan').textContent='此刻重新上电 → '+rebootPlan(m)
  }
  function seek(i){stop();cursor=i;draw()}
  function log(){
    $('traceTitle').textContent='第 '+cursor+' 步 / '+steps.length
    $('log').replaceChildren()
    let selected
    states.forEach((s,i)=>{
      const a=steps[i-1],m=M.info(s)
      const button=node('button','',(cursor===i?'selected ':'')+(['cut','fail','fault'].includes(a)?'warn':''))
      const text=i===0?'初始状态':(a==='next'?'':M.labels[a]+' → ')+M.phases[s.phase]
      button.append(node('small','#'+i),node('span',text),node('small','确认 '+m.active))
      button.onclick=()=>seek(i)
      if(cursor===i)selected=button
      $('log').append(button)
    })
    $('log').scrollTop=Math.max(0,selected.offsetTop-125)
  }
  function nextScript(){
    return steps.slice(0,cursor).every((a,i)=>guide[i]===a)?guide[cursor]:null
  }
  function draw(){
    const s=current(),m=M.info(s),allowed=M.actions(s),planned=nextScript()
    $('power').textContent=s.phase==='off'?'○ 已断电':'● 模拟供电'
    $('power').className=s.phase==='off'?'off':''
    $('safe').textContent='已确认槽 '+m.active+' 可用 · 完整槽 '+m.available.length+' / 2'
    $('position').textContent=planned?'剧本 '+cursor+' / '+guide.length:planned===null?'手动分支':'剧本已完成'
    $('phase').textContent=M.phases[s.phase]
    $('hint').textContent=explain(s)
    for(const a of ['next','pass','fail','fault'])$(a).disabled=!allowed.includes(a)
    $('fault').hidden=s.phase!=='verify'
    $('pass').hidden=$('fail').hidden=s.phase!=='trial'
    $('next').textContent=s.phase==='idle'?'开始更新':s.phase==='restart'?'重启':s.phase==='boot'?'读取启动记录':'执行下一步'
    $('cut').textContent=s.phase==='off'?'恢复供电':'立即断电'
    $('cut').className='push'+(s.phase==='off'?' on':'')
    $('previous').disabled=cursor===0
    $('auto').disabled=$('guided').disabled=!planned
    $('guided').textContent=planned?'剧本单步 · '+M.labels[planned]:'剧本单步'
    renderSlots(s,m);log()
  }
  function advance(action){
    const state=M.step(current(),action)
    steps=steps.slice(0,cursor);states=states.slice(0,cursor+1)
    steps.push(action);states.push(state);cursor++
    if(!nextScript())stop()
    draw()
  }
  function reset(){
    stop();cursor=0;steps=[];states=[M.initial()]
    $('notice').hidden=true;draw()
  }
  for(const a of ['next','pass','fail','fault'])$(a).onclick=()=>{stop();advance(a)}
  $('cut').onclick=()=>{stop();advance(current().phase==='off'?'on':'cut')}
  $('previous').onclick=()=>seek(Math.max(0,cursor-1))
  $('guided').onclick=()=>{stop();advance(nextScript())}
  $('auto').onclick=()=>{
    if(timer){stop();return}
    $('auto').textContent='Ⅱ 暂停'
    timer=setInterval(()=>advance(nextScript()),520)
  }
  $('reset').onclick=reset
  $('preset').onchange=()=>{
    guide=$('preset').value==='interrupted'?builtIn:M.scenario($('preset').value)
    reset()
  }
  $('open').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const f=$('file').files[0];$('file').value=''
    if(!f)return
    stop()
    try{
      const replay=JSON.parse(((f.size>1048576?(()=>{throw Error('文件超过 1 MiB')})():await f.text())).replace(/^\uFEFF/,''))
      guide=T.decode(replay.events?replay:Signal.replay(replay)).actions
      $('preset').value='custom'
      reset()
    }catch{
      $('notice').hidden=false
      $('notice').textContent='导入失败。请选择本实验导出的轨迹或完整回放。'
    }
  }
  $('save').onclick=()=>{
    const data=T.capture(steps.slice(0,cursor))
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    const link=node('a','');link.href=url;link.download='ab.capture.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  const r=example.summary
  for(const [label,n] of [['可达状态',r.states],['断电转移',r.edges.cut],['断电后持久状态',r.byPhase.off],['最少完整槽',r.minComplete],['不变量违反',r.violations]]){
    const entry=node('div','')
    entry.append(node('strong',n.toLocaleString('en-US')),node('small',label))
    $('audit').append(entry)
  }
  for(const [k,n] of Object.entries(r.cuts))$('cuts').append(node('span',M.phases[k]+' · '+n))
  reset()
})()
