'use strict'
;(()=>{
 const $=id=>document.getElementById(id),T=ChapterTime
 let trial,s,frames,playing,busy=false
 const msg=(t,bad=false)=>{$('status').textContent=t;$('status').className=bad?'bad':''}
 function stop(){cancelAnimationFrame(playing);playing=null;$('play').textContent='回放'}
 const run=fn=>async()=>{
  if(busy)return
  busy=true
  try{stop();await fn()}
  catch(e){msg(e instanceof SyntaxError?'JSON 格式有误，请检查括号和引号':e.message,true)}
  finally{busy=false}
 }
 const on=(id,fn)=>$(id).onclick=run(fn)
 const rows=()=>s.result.report.rows
 const focus=()=>rows().find(r=>Pulse.rowKey(r)===s.focus)
 const num=x=>x==null?'—':x.toFixed(1)
 const pct=x=>(x*100).toFixed(1)+'%'
 function paint(){
  const {low,high}=s.axis.interval(s.frame)
  $('frame').textContent='F '+s.frame
  $('number').value=s.frame
  $('seek').value=frames.indexOf(s.frame)
  $('ms').textContent=num(low)+' – '+num(high)+' ms'
  const list=Array.from(trial.map).filter(([,f])=>f===s.frame).map(([id])=>id)
  $('signal').textContent=list.length?'◆ '+list.join(' / '):'·'
  const c=$('scope'),g=c.getContext('2d'),x=t=>t/s.axis.duration*c.width
  g.clearRect(0,0,c.width,c.height)
  function rect(color,at,y,w,h){g.fillStyle=color;g.fillRect(at,y,w,h)}
  for(let i=0;i<20;i++)rect('#193038',c.width*i/20,0,2,320)
  for(const y of [120,270])rect('#44636e',0,y,1500,2)
  for(const f of trial.map.values())if(f!==null)rect('#7ef3dc',x(s.axis.low(f)),36,9,84)
  for(const m of s.state.marks)rect('#ffb566',x(s.axis.low(m.frame)),186,9,84)
  rect('#ffffff44',x(low),0,x(high-low),320);rect('#fff',x(low),0,3,320)
 }
 function render(){
  const old=s.original.report.rows,box=$('rows'),current=focus()
  const flags={missing:'缺标',extra:'多标',timing:'偏差',match:'配对'}
  box.replaceChildren()
  for(const r of rows()){
   const key=Pulse.rowKey(r),prior=old.find(x=>Pulse.rowKey(x)===key),f=trial.map.get(r.engine?.id)
   const el=document.createElement('button')
   el.className='entry'+(r.review?' warn':'')
   el.dataset.key=key;el.setAttribute('aria-pressed',r===current)
   for(const v of [r.engine?r.engine.id+' / '+(f==null?'—':'F'+f):'多标',r.mark?'F'+r.mark.frame:flags[r.status],num(prior?.delta_ms)+' → '+num(r.delta_ms)]){
    const span=document.createElement('span');span.textContent=v;el.append(span)
   }
   el.onclick=run(()=>{s.locate(r);render();msg(key.slice(2)+' · '+(r.reasons.join(' / ')||'已定位'))})
   box.append(el)
   if(r===current)box.scrollTop=Math.max(0,el.offsetTop-box.firstChild.offsetTop-box.clientHeight/2)
  }
  const stats=s.result.report.counts
  $('counts').textContent=Object.entries(flags).map(([k,v])=>v+' '+stats[k]).join('  ·  ')
  const p=s.result.posterior.find(r=>r.id===current.engine?.id)
  $('inspect').textContent=[s.focus.slice(2)+' · '+(current.mark?.id??'未标')+' · '+(current.reasons.join(' / ')||'已配对'),
   '预测 '+num(current.engine?.pred)+' ms　残差 '+num(current.delta_ms)+' ms',
   '路径支持 '+pct(current.path_support)+(p?'　配对概率 '+pct(p.paired):''),
   '条件 95% 区间 '+(p?.conditional95_ms?p.conditional95_ms.map(num).join(' 至 ')+' ms':'—')].join('\n')
  $('move').disabled=$('remove').disabled=!current.mark
  $('undo').disabled=!s.position;$('redo').disabled=s.position===s.ops.length
  $('step').textContent='修订 '+s.position+' / '+s.ops.length
  $('history').max=s.ops.length;$('history').value=s.position
  $('anchors').value=s.state.anchors.map(a=>[a.engine_ms,a.video_ms,a.sigma_ms].join(' ')).join('\n')
  $('jitter').value=s.state.jitter_ms
  $('received').replaceChildren()
  const linked=Trial.active(trial)
  $('resume').disabled=!linked
  if(linked)for(const p of linked.points){
   const b=document.createElement('button')
   b.textContent=T.stamp(p.start)+' '+p.title
   b.onclick=run(()=>{
    const times=r=>Math.abs((r.mark?.low??r.engine.pred)-p.start)
    const row=rows().filter(r=>r.engine).sort((a,b)=>times(a)-times(b))[0]
    s.locate(row);render();msg('章节附近事件 '+row.engine.id+' · F'+s.frame)
   })
   $('received').append(b)
  }
  paint()
 }
 function bind(lab,text){
  trial=lab;s=lab.s
  frames=s.source.segments.flatMap(a=>Array.from({length:a.count??a.pts_ms.length-1},(_,i)=>i+a.first))
  $('seek').max=frames.length-1
  $('identity').textContent=s.source.engine.sample+' · '+frames.length+' 帧 · '+s.axis.duration+' ms · 实验摘要 '+lab.identity.slice(0,16)
  $('books').replaceChildren(...trial.books.map((b,i)=>new Option(b.label,String(i))))
  $('books').selectedIndex=trial.books.length-1
  $('forget').disabled=$('recall').disabled=!trial.books.length
  $('label').value=''
  render();msg(text)
 }
 const load=async()=>bind(await Trial.create(Trial.example($('case').value,$('axis').value==='pts')),'已载入合成脉冲。选择对账行可定位，帧号按 0 起算。')
 on('load',load)
 on('create',async()=>{bind(await Trial.create(Trial.custom($('events').value,$('segments').value)),'已创建新实验');$('custom').open=false})
 on('read',()=>$('file').click())
 $('file').onchange=run(async()=>{
  const file=$('file').files[0];$('file').value=''
  if(!file)return
  if(file.size>T.limit)throw Error('文件上限 1 MiB')
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
  bind(await Trial.open(text),'已回读，标记及历史复算完成')
 })
 function download(name,text){
  const a=document.createElement('a'),u=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  a.href=u;a.download=name+'.json';a.click();URL.revokeObjectURL(u)
  msg('已导出 '+a.download)
 }
 on('save',async()=>download('experiment',await Trial.save(trial)))
 on('report',async()=>download('report',T.serialize(await Exchange.packed(s))))
 on('snapshot',async()=>download('checkpoint',await s.save()))
 on('chapters',async()=>{const t=T.serialize(await Trial.project(trial));T.restore(t);download('chapters',t)})
 on('receive',()=>$('returnFile').click())
 $('returnFile').onchange=run(async()=>{
  const file=$('returnFile').files[0];$('returnFile').value=''
  if(!file)return
  if(file.size>T.limit)throw Error('文件上限 1 MiB')
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
  const value=await Trial.returned(trial,doc)
  await Trial.save(value)
  bind(value,'回传校验通过，已关联 '+doc.points.length+' 章')
 })
 on('resume',()=>download('revised',T.serialize(Trial.active(trial))))
 on('bookmark',async()=>bind(await Trial.mark(trial,$('label').value),'书签已记录，保存实验册后可跨页恢复'))
 on('recall',async()=>bind(await Trial.recall(trial,+$('books').value),'已恢复书签与分支'))
 on('forget',()=>bind({...trial,books:trial.books.filter((b,i)=>i!==+$('books').value)},'已移除书签'))
 function seek(f){s.seek(f);paint()}
 $('seek').oninput=run(()=>seek(frames[+$('seek').value]))
 on('jump',()=>seek($('number').valueAsNumber))
 for(const [id,d] of [['next',1],['prev',-1]])on(id,()=>{s.step(d);paint()})
 $('play').onclick=()=>{
  if(busy||!s)return
  if(playing){stop();return}
  if(s.frame===frames.at(-1))seek(frames[0])
  const t=performance.now()-s.axis.low(s.frame)
  $('play').textContent='暂停'
  function tick(now){
   const ms=now-t
   if(ms>=s.axis.duration){seek(frames.at(-1));stop();return}
   const f=s.axis.at(ms)
   if(f!==null)seek(f)
   else $('signal').textContent='帧缺口'
   playing=requestAnimationFrame(tick)
  }
  playing=requestAnimationFrame(tick)
 }
 function change(fn){fn();render();msg('已重新对账 · '+$('counts').textContent)}
 on('add',()=>change(()=>s.add(s.frame)))
 for(const kind of ['move','remove'])on(kind,()=>change(()=>{
  const m=focus().mark;s.edit({kind,id:m.id,frame:kind==='move'?s.frame:m.frame})
 }))
 on('correct',()=>change(()=>{
  const text=$('anchors').value.trim()
  const anchors=text?text.split(/\r?\n/).map(line=>{
   const a=line.trim().split(/\s+/).map(Number)
   if(a.length!==3||!a.every(Number.isFinite))throw Error('每行须有三个数值')
   return {engine_ms:a[0],video_ms:a[1],sigma_ms:a[2]}
  }):[]
  s.edit({kind:'clock',anchors,jitter_ms:$('jitter').valueAsNumber})
 }))
 on('undo',()=>change(()=>s.go(s.position-1)))
 on('redo',()=>change(()=>s.go(s.position+1)))
 $('history').oninput=run(()=>change(()=>s.go(+$('history').value)))
 on('issue',()=>{
  const a=rows(),i=a.indexOf(focus())
  const r=[...a.slice(i+1),...a.slice(0,i+1)].find(x=>x.review)
  if(!r)return msg('当前没有待复核项')
  s.locate(r);render();msg(s.focus.slice(2)+' · '+r.reasons.join(' / '))
 })
 addEventListener('pagehide',stop)
 run(load)()
})()
