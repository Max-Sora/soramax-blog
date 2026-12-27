(() => {
  'use strict'
  const E=globalThis.EnvironmentBuffer,T=globalThis.EnvironmentTrend,demo=globalThis.EnvDemo
  const $=id=>document.getElementById(id)
  const titles={missing:'缺测',stale:'过期',reset:'复位',stuck:'疑似卡死'}
  const source={deadline:'截至判定时刻未收到',processed:'DMA 已读完',fifo_full:'入口拒收',overwrite:'生产覆盖'}
  const B=EnvBridge,A=SimAudit
  let result,capture,pipeline,bitmap
  let input,history,alerts,images,index,request,svg,timer
  function el(tag,text,cls=''){
    const n=document.createElement(tag)
    n.textContent=text;n.className=cls
    return n
  }
  function stop(){clearInterval(timer);timer=null;$('play').textContent='▶ 播放'}
  function error(text=''){$('error').hidden=!text;$('error').textContent=text}
  function matching(){return alerts.filter(a=>$('filter').value==='all'||a.kind===$('filter').value)}
  function list(){
    const events=matching(),target=$('alerts')
    target.replaceChildren()
    $('logTitle').textContent='报警起点 · '+events.length
    if(!events.length)target.append(el('small','当前没有此类报警'))
    let selected
    for(const a of events){
      const name=a.channels.length===4?'全通道':a.channels.map(k=>E.sensors.find(s=>s.key===k).name).join('、')
      const row=el('button','',index===a.slot?'selected':'')
      row.append(el('span','#'+a.slot),el('em',titles[a.kind]),el('span',name||'设备时钟'))
      row.onclick=()=>{stop();show(a.slot)}
      if(index===a.slot)selected=row
      target.append(row)
    }
    if(selected)target.scrollTop=Math.max(0,selected.offsetTop-target.offsetTop-50)
  }
  function show(i){
    index=Math.min(history.length-1,Math.max(0,i))
    const f=history[index]
    request=E.paper(input,f)
    $('seek').value=index
    $('time').textContent='#'+index+' · '+request.now.slice(11,19)+' UTC'
    $('badge').className='push'+(f.alarm?' bad':'')
    $('badge').textContent=f.reset?'设备复位':f.alarm?'存在报警':'状态正常'
    $('cards').replaceChildren()
    for(const [k,r] of f.readings.entries()){
      const s=E.sensors[k],card=el('article','')
      const flags=['missing','stale','stuck'].filter(key=>r[key]).map(key=>titles[key])
      const top=el('div','','row')
      top.append(el('b',s.name),el('span',flags.join(' · ')||'正常','push tag'+(flags.length?' bad':'')))
      const value=r.held===null?'—':(r.missing?'~':'')+r.held
      const note=r.lastSample===null?'暂无有效值':'上次 #'+r.lastSample+' · '+(r.ageUs/1e6)+' s 前'
      card.append(top,el('strong',value,r.missing?'muted':''),el('small',s.unit),el('p',note))
      $('cards').append(card)
    }
    svg=T.trend(history,index)
    $('chart').innerHTML=svg
    const info=[source[f.outcome],'时钟段 '+f.segment]
    if(f.transitions.includes('wrap'))info.push('计数回绕，连续采样')
    if(f.reset)info.push('复位，清空旧值与连续计数')
    if(f.interval)info.push('校时区间 '+f.interval.join('–')+' µs')
    const late=f.delivered.filter(e=>e.sample<f.i)
    if(late.length)info.push('本拍补达 '+late.map(e=>'#'+e.sample+' '+source[e.outcome]).join('，'))
    info.push('过期 > '+input.stale_minutes+' min','连续 '+input.stuck_samples+' 次相同提示卡死')
    $('evidence').textContent=info.join('　·　')
    const trace=B.explain(input,result,index),e=trace.event
    $('detail').textContent='截止 '+trace.decision_us+' µs · '+trace.reason+(e?' · E'+e.id+' 设备 '+e.t_us+' → 回放 '+e.play_us+' → 可见 '+e.available_us+' µs · 最终 '+source[e.outcome]+' · 时钟段 '+e.segment:trace.gap?' #'+trace.gap.first+'–'+trace.gap.last:'')+' · 该行含事后信息，报警只按截止时刻判定'
    bitmap=images?.[index]??monoPaper(request)
    $('renderNote').textContent=images?'原示例一位图':'本地一位图 · 浏览器字体，字形可能不同'
    $('image').src='data:image/png;base64,'+bitmap
    $('plain').hidden=true
    list()
  }
  function load(recording,bitmaps=null,slot=0,analysis=null){
    const checked=B.verify(recording)
    Signal.check(Number.isSafeInteger(slot)&&slot>=0&&slot<recording.slots,'游标无效')
    result=checked
    capture=analysis?.source;pipeline=analysis?.primary
    if(analysis){
      $('depth').value=pipeline.settings.fifo
      $('readCost').value=pipeline.settings.cost
      $('omitted').value=Array.from({length:72},(_,i)=>i).filter(i=>!checked.bySample.has(i)).join(',')
    }
    $('send').disabled=$('pipe').disabled=!analysis
    $('receipt').textContent=analysis?'已从采集复算，可导出原数据':'仅回放记录，不推断原字节'
    stop();error()
    input=recording;images=bitmaps;history=result.history;alerts=result.alerts
    $('filter').value='all';$('seek').max=history.length-1
    $('meta').textContent='离线仿真 · '+history.length+' 个时间槽 · 每 '+input.period_us/1e6+
      ' s 一次 · '+alerts.length+' 个报警起点'
    show(slot)
  }
  function download(blob,name){
    const link=document.createElement('a'),url=URL.createObjectURL(blob)
    link.href=url;link.download='environment-'+index+'.'+name;link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  $('play').onclick=()=>{
    if(timer){stop();return}
    if(index===history.length-1)show(0)
    $('play').textContent='Ⅱ 暂停'
    timer=setInterval(()=>{show(index+1);if(index===history.length-1)stop()},Number($('speed').value))
  }
  $('speed').onchange=()=>{if(timer){stop();$('play').click()}}
  $('prev').onclick=()=>{stop();show(index-1)}
  $('next').onclick=()=>{stop();show(index+1)}
  $('seek').oninput=()=>{stop();show(Number($('seek').value))}
  $('filter').onchange=list
  $('jump').onclick=()=>{
    stop()
    const a=matching()
    if(a.length)show((a.find(e=>e.slot>index)||a[0]).slot)
  }
  $('chart').onclick=ev=>{
    stop()
    const rect=$('chart').firstElementChild.getBoundingClientRect()
    const x=(ev.clientX-rect.left)*952/rect.width
    show(Math.floor(history.length*(x-T.left)/(T.right-T.left)))
  }
  $('record').onclick=()=>download(new Blob([JSON.stringify(input)],{type:'application/json'}),'environment.json')
  $('open').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const file=$('file').files[0];$('file').value=''
    if(!file)return
    stop()
    try{
      const parsed=await A.file(file)
      if(parsed?.format==='environment-replay/1'){
        const d=parsed.source?Signal.analyze(parsed.source):null
        if(d)A.same(parsed.input,B.convert(d.primary),'input')
        const checked=B.verify(parsed.input)
        A.same(parsed.audit,B.explain(parsed.input,checked,parsed.slot),'audit')
        A.same(parsed.alarms,B.alerts(parsed.input,checked),'alarms')
        load(parsed.input,null,parsed.slot,d)
      }else if(parsed?.alerts||parsed?.schedule){
        A.same(parsed,parsed.alerts?B.alerts(input,result):request)
        error();$('receipt').textContent='与当前回放一致'
      }else if(parsed?.schema===1||parsed?.capture){
        const d=parsed.capture?Signal.analyze(parsed):A.readPipeline(parsed)
        load(B.convert(d.primary),null,0,d)
      }else{
        const same=JSON.stringify(parsed)===JSON.stringify(demo.recording)
        load(parsed,same?demo.images:null)
      }
    }catch(e){error('导入失败，请检查仿真记录结构。'+(e instanceof SyntaxError?'JSON 语法错误':e.message))}
  }
  function reset(){
    const d=Signal.analyze(B.generate())
    A.same(demo.recording,B.convert(d.primary))
    load(demo.recording,demo.images,demo.slot,d)
    $('omitted').value='6,7,8,9,51,52,69,70,71';$('depth').value=2;$('readCost').value=1
  }
  $('demo').onclick=reset
  $('synth').onclick=()=>{
    try{
      const drop=$('omitted').value.trim()?$('omitted').value.split(',').map(v=>/^\d+$/.test(v.trim())?+v:NaN):[]
      const d=Signal.analyze(B.generate({drop,fifo:$('depth').valueAsNumber,cost:$('readCost').valueAsNumber}))
      load(B.convert(d.primary),null,0,d)
    }catch(e){error('保留上次结果 · '+e.message)}
  }
  for(const k of ['session','alarmFile','pipe','send'])$(k).onclick=()=>{
    try{
      const alarms=B.alerts(input,result)
      const session={format:'environment-replay/1',source:capture??null,input,alarms,slot:index,audit:B.explain(input,result,index)}
      A.save('environment.'+k+'.json',({session,alarmFile:alarms,pipe:pipeline,send:capture})[k])
    }catch(e){error(e.message)}
  }
  $('json').onclick=()=>download(new Blob([JSON.stringify(request,null,2)],{type:'application/json'}),'epaper.json')
  $('svg').onclick=()=>download(new Blob([svg],{type:'image/svg+xml'}),'svg')
  $('png').onclick=()=>{
    download(new Blob([Uint8Array.from(atob(bitmap),v=>v.charCodeAt(0))],{type:'image/png'}),'png')
  }
  reset()
})()
