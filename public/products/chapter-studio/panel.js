'use strict'
;(()=>{
 const {Session,source,rowKey}=Pulse
 let s,busy=false,preview=null
 const current=()=>s.result.report.rows.find(r=>rowKey(r)===s.focus)
 const fmt=x=>x==null?'—':Number(x.toFixed(3)).toString()
 const pct=x=>x>0&&x<.0001?'<0.01%':(100*x).toFixed(2)+'%'
 const range=a=>a?'['+a.map(fmt).join(', ')+']':'—'
 const label={match:'配对',timing:'偏时',extra:'多标',missing:'缺标'}
 const note=(msg,bad=false)=>{$('pnotice').textContent=msg;$('pnotice').classList.toggle('bad',bad)}
 function task(fn){
  return async()=>{
   if(busy)return
   busy=true
   try{note('');await fn()}catch(e){note(e instanceof SyntaxError?'JSON 格式错误':e.message,true)}
   finally{busy=false}
  }
 }
 function bind(id,fn){$(id).onclick=task(fn)}
 function frame(){
  const i=s.axis.interval(s.frame)
  $('pseek').max=s.axis.duration-1
  $('pseek').value=Math.round(i.low)
  const canvas=$('plot'),ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  const x=t=>Math.max(0,Math.min(canvas.width-3,t*canvas.width/s.axis.duration))
  for(const r of s.result.report.rows){
   if(r.engine){ctx.fillStyle=r.review?'#ff8553':'#ffdb66';ctx.fillRect(x(r.engine.pred),10,5,32)}
   if(r.mark){ctx.fillStyle=r.review?'#ff8553':'#5cdec7';ctx.fillRect(x(r.mark.low),60,Math.max(4,x(r.mark.high)-x(r.mark.low)),30)}
  }
  ctx.fillStyle='#fff';ctx.fillRect(x((i.low+i.high)/2),0,3,102)
  if(preview)preview.currentTime=(i.low+i.high)/2000
  $('attach').textContent=preview?'重连原片':s.clip?'重连已绑定片段':'静音预览'
  $('pframe').value=i.frame
  $('pbounds').textContent='F'+s.frame+'　['+fmt(i.low)+', '+fmt(i.high)+') ms'
 }
 function readFrame(){
  const text=$('pframe').value
  if(!/^\d+$/.test(text))throw Error('请输入非负整数帧号')
  s.seek(+text);frame()
 }
 function focus(){
  const r=current(),h=r.engine,v=r.mark,p=s.result.posterior.find(x=>x.id===h?.id)
  const old=s.original.report.rows.find(x=>rowKey(x)===s.focus)
  $('pfocus').textContent=(h?h.id+' · '+h.label:'多余标记')+'　'+(v?v.id+' / F'+v.frame:'待补标')
  $('pdetail').textContent=[
   h?'校时　'+fmt(h.at)+' → '+fmt(h.pred)+' ms':'没有对应事件',
   '残差　'+fmt(old?.delta_ms)+' → '+fmt(r.delta_ms)+' ms',
   '残差范围 95%　'+range(r.interval95_ms),
   '路径支持　'+pct(r.path_support)+(p?'　配对 '+pct(p.paired):''),
   '条件后验 95%　'+range(p?.conditional95_ms)+' ms',
   r.reasons.join(' · ')||'无需复核'
  ].join('\n')
  $('pmove').disabled=$('premove').disabled=!v
  frame()
  for(const el of $('plist').children)el.setAttribute('aria-pressed',el.dataset.key===s.focus)
  const b=$('plist').querySelector('[aria-pressed=true]')
  $('plist').scrollTop=b.offsetTop-$('plist').firstChild.offsetTop-50
 }
 function paint(){
  const {rows,counts,first_difference}=s.result.report
  $('psource').textContent=s.source.engine.sample+'　·　'+s.identity.slice(0,12)+'　·　'+s.axis.duration+' ms　·　合成'
  $('pcounts').textContent=Object.keys(label).map(k=>label[k]+' '+counts[k]).join('  /  ')+(first_difference?' · 首差 #'+first_difference.step:'')
  $('plist').replaceChildren()
  for(const r of rows){
   const b=node('button','')
   b.dataset.key=rowKey(r)
   b.append(node('strong',r.engine?.id??r.mark.id),node('time',r.mark?'F'+r.mark.frame:'—'),node('span',label[r.status]+(r.delta_ms!=null?' '+fmt(r.delta_ms):'')))
   if(r.review)b.className='flag'
   b.onclick=task(()=>{s.locate(r);focus()})
   $('plist').append(b)
  }
  $('nextDiff').disabled=$('lastDiff').disabled=!first_difference
  $('pissue').disabled=!rows.some(r=>r.review)
  $('pundo').disabled=!s.position;$('predo').disabled=s.position===s.ops.length
  $('pstep').max=s.ops.length;$('pstep').value=s.position;$('pstep').disabled=!s.ops.length
  const op=s.ops[s.position-1]
  $('plog').textContent=s.position+' / '+s.ops.length+'　'+(op?({add:'新增',move:'移动',remove:'撤下',clock:'校时'})[op.kind]+(op.id?' '+op.id+' F'+op.frame:''):'初始')
  $('pa').value=s.state.anchors.map(a=>[a.engine_ms,a.video_ms,a.sigma_ms].join(' ')).join('\n')
  $('pj').value=s.state.jitter_ms
  focus()
 }
 function clearPreview(){
  if(preview){preview.pause();URL.revokeObjectURL(preview.src);preview=null}
  $('pmedia').replaceChildren();$('pmedia').hidden=true
 }
 function install(session){
  clearPreview();$('raw').open=false
  $('engineFile').value=$('annoFile').value=''
  s=session;$('pform').open=$('pcal').open=false
  paint();note('已打开合成时间轴。送入前，章节台仍保留原工程。')
 }
 function demo(){
  const src=source('九次闪光','A 210 预热\nB 610 启动\nC 1010 开场\nD 1410 提示\nE 1810 转场\nF 2210 停顿\nG 2610 回看\nH 3010 复核\nI 3410 收尾',[{first:0,start_ms:0,count:190,fps:50}])
  return Session.start(src,{marks:[10,30,50,70,110,130,150,170].map((frame,i)=>({frame,id:'V'+(i+1)})),
   anchors:[0,3700].map(t=>({engine_ms:t,video_ms:t,sigma_ms:1})),jitter_ms:16})
 }
 window.addEventListener('chapter-source-changed',()=>{clearPreview();s=null})
 on('pulse',async()=>{
  if(!s)s=await demo()
  $('panel').showModal();paint();note('合成标注仅在本页保留，切换工程前请保存断点。')
 })
 bind('pclose',()=>$('panel').close())
 bind('pnew',async()=>install(await Session.start(source($('pid').value,$('phits').value,JSON.parse($('paxis').value)))))
 bind('popen',()=>$('pfile').click())
 $('pfile').onchange=task(async()=>{
  const f=$('pfile').files[0];$('pfile').value=''
  if(!f)return
  if(f.size>T.limit)throw Error('文件超过 1 MiB')
  install(await Exchange.open(new TextDecoder('utf8',{fatal:true}).decode(await f.arrayBuffer())))
 })
 $('engineFile').onchange=()=>{$('annoFile').value=''}
 async function jsonFile(id){
  const f=$(id).files[0]
  if(!f||f.size>T.limit)throw Error('请选择两份 1 MiB 内的 JSON')
  return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(await f.arrayBuffer()))
 }
 bind('readRaw',async()=>{
  const [e,v]=await Promise.all([jsonFile('engineFile'),jsonFile('annoFile')])
  install(await Exchange.raw(e,v,{sample:$('sampleId').value,by:$('by').value,label:$('tag').value}))
 })
 bind('attach',()=>$('media').click())
 $('media').onchange=task(async()=>{
  const f=$('media').files[0];$('media').value=''
  if(!f)return
  if(!/\.(webm|mp4)$/i.test(f.name)||!f.size||f.size>64*T.limit)throw Error('需要 64 MiB 内静音预览片段')
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('')
  if(s.clip&&hash!==s.clip)throw Error('视频身份不同，旧标记不可用于其他片段')
  const v=document.createElement('video')
  v.muted=true;v.playsInline=true;v.disableRemotePlayback=true
  const url=URL.createObjectURL(f)
  try{
   await new Promise((ok,no)=>{
    const timer=setTimeout(()=>no(Error('解码超时')),10000)
    v.onloadeddata=()=>{clearTimeout(timer);ok()}
    v.onerror=()=>{clearTimeout(timer);no(Error('不能解码'))}
    v.src=url
   })
   if(!Number.isFinite(v.duration)||!v.videoWidth||Math.abs(v.duration*1000-s.axis.duration)>1)throw Error('片长与逐击时钟不一致')
  }catch(e){URL.revokeObjectURL(url);throw e}
  clearPreview();s.clip=hash;preview=v;$('pmedia').replaceChildren(v);$('pmedia').hidden=false;frame();note('已绑定片段 '+hash.slice(0,12)+' · 按所给帧表定位')
 })
 $('pseek').oninput=task(()=>{
  const f=s.axis.frameAt(+$('pseek').value)
  if(f===null){frame();throw Error('游标位于帧缺口')}
  s.seek(f);frame()
 })
 for(const [id,d] of [['pback',-1],['pfwd',1]])bind(id,()=>{
  readFrame();for(let i=0;i<10;i++)s.step(d);frame()
 })
 for(const [id,d] of [['lastDiff',-1],['nextDiff',1]])bind(id,()=>{
  const a=s.result.report.rows,i=current().step-1
  for(let k=1;k<=a.length;k++){
   const r=a[(i+k*d+a.length)%a.length]
   if(r.status!=='match'){s.locate(r);focus();break}
  }
 })
 bind('takeAnchor',()=>{
  readFrame()
  const h=current().engine
  if(!h)throw Error('请先选有原始时间的事件')
  const {low,high}=s.axis.interval(s.frame)
  $('pcal').open=true
  $('pa').value=[$('pa').value.trim(),[h.at,(low+high)/2,1].join(' ')].filter(Boolean).join('\n')
  note('已填入草稿。仅以独立校准事件作为锚点，按原时刻排序后应用。')
 })
 bind('pissue',()=>{
  const rows=s.result.report.rows,i=current().step
  s.locate([...rows.slice(i),...rows.slice(0,i)].find(r=>r.review));focus()
 })
 for(const [id,d] of [['pprev',-1],['pnext',1]])bind(id,()=>{readFrame();s.step(d);frame()})
 $('pframe').onchange=task(readFrame)
 for(const k of ['move','remove','add'])bind('p'+k,()=>{
  if(k!=='remove')readFrame()
  if(k==='add')s.add(s.frame)
  else{
   const m=current().mark
   s.edit({kind:k,id:m.id,frame:k==='move'?s.frame:m.frame})
  }
  paint();note('逐击重算完成，已有章点未改。')
 })
 bind('pclock',()=>{
  const text=$('pa').value.trim()
  const anchors=text?text.split(/\r?\n/).map(line=>{
   const a=line.trim().split(/\s+/)
   if(a.length!==3)throw Error('每行须有三个数')
   return {engine_ms:+a[0],video_ms:+a[1],sigma_ms:+a[2]}
  }):[]
  s.edit({kind:'clock',anchors,jitter_ms:+$('pj').value})
  $('pcal').open=false;paint();note('已校时，斜率 '+(s.result.report.slopes.map(fmt).join(' / ')||'1'))
 })
 function visit(n){s.go(n);paint()}
 bind('pundo',()=>visit(s.position-1));bind('predo',()=>visit(s.position+1))
 $('pstep').oninput=task(()=>visit(+$('pstep').value))
 bind('psend',()=>{
  const next=s.chapters()
  use(next,'合成快照 '+s.identity.slice(0,8)+' · 第 '+s.position+' 步',true)
  $('panel').close()
  message('已送入独立章节快照。缺标用预测时间，多标不生成字幕。逐击断点需另存。')
 })
 bind('psave',async()=>download('pulse.json',T.serialize(await Exchange.checkpoint(s)),'application/json'))
 bind('pnative',()=>download('annotation.json',T.serialize(s.native()),'application/json'))
 bind('preport',async()=>download('report.json',T.serialize(await Exchange.packed(s)),'application/json'))
})()
