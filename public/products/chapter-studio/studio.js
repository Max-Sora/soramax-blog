'use strict';
const $=id=>document.getElementById(id),T=ChapterTime
let lab,selected=0,time=0,detail=false,playId,origin,exported
const message=(text,bad=false)=>{const n=$('status');n.textContent=text;n.classList.toggle('bad',bad)}
let video=null,videoJob=0,historyTimer=null
function stopReplay(){
 clearInterval(historyTimer);historyTimer=null;$('replay').textContent='回放修订'
}
function stop(){video?.pause();cancelAnimationFrame(playId);playId=null;$('play').textContent='播放'}
function guard(fn){
 return async e=>{
  try{if(e?.target!==$('play'))stop();if(e?.target!==$('replay'))stopReplay();await fn(e)}
  catch(error){
   const msg=error instanceof SyntaxError?'工程 JSON 格式无效':error.message
   if($('importer').open)$('warn').textContent=msg
   else if($('exporter').open)$('exportStatus').textContent=msg
   else message(msg,true)
  }
 }
}
const on=(id,fn)=>$(id).onclick=guard(fn)
function node(tag,txt){const x=document.createElement(tag);x.textContent=txt;return x}
function setTime(t,fromVideo=false){
 time=Math.max(0,Math.min(lab.settings.duration-1,Math.round(t)))
 if(video&&!fromVideo)video.currentTime=time/1000
 $('clock').textContent=T.stamp(time)
 $('scrub').value=time
 $('line').style.left=time/lab.settings.duration*100+'%'
 const f=lab.frameAt(time)
 $('frame').textContent=(f===null?'帧缺口':'F '+f)+'  /  '+(lab.settings.segments?'PTS':lab.settings.rate+' fps')
 $('preview').textContent=lab.cues.filter(c=>c.start<=time&&time<c.end).map(c=>c.text).join(' · ')||'字幕空档'
}
function step(by){setTime(lab.step(time,by))}
function draw(){
 const d=lab.settings.duration,points=lab.editor.points
 $('scrub').max=d-1
 for(const name of ['chapters','ticks','subs','marks'])$(name).replaceChildren()
 const ticks=matchMedia('(max-width:640px)').matches?3:6
 for(let i=0;i<=ticks;i++){
  const v=T.stamp(Math.round(d*i/ticks))
  $('ticks').append(node('span',d<60000?Number(v.slice(6))+'s':d<3600000?v.slice(3,8):v.slice(0,8)))
 }
 function bar(id,t,end,txt='',active=false){
  const b=node('b',txt)
  b.style.left=t/d*100+'%'
  if(end!=null)b.style.width=(end-t)/d*100+'%'
  if(active)b.className='active'
  $(id).append(b)
 }
 points.forEach((p,i)=>bar('chapters',p.start,points[i+1]?.start??d,matchMedia('(max-width:640px)').matches?String(i+1):(i+1)+'　'+p.title,i===selected))
 for(const c of lab.cues)bar('subs',c.start,c.end)
 for(const m of lab.marks)bar('marks',m.low)
}
function listing(){
 const points=lab.editor.points,el=$('rows')
 el.replaceChildren()
 $('chapTab').textContent='章节 '+points.length
 $('checkTab').textContent='对齐明细'
 $('chapTab').setAttribute('aria-pressed',!detail)
 $('checkTab').setAttribute('aria-pressed',detail)
 const data=detail?lab.matches:points
 data.forEach((r,i)=>{
  const b=node('button',''),c=detail?lab.cues[r.cue]:null
  const title=detail?(c?.text??'多余标记')+(r.frame!=null?' · F'+r.frame:''):r.title
  const stat=!detail?T.stamp(r.start):r.delta==null?(c?'缺标':'多标'):(r.delta>0?'+':'')+r.delta+' ms'
  b.append(node('i',String(i+1).padStart(2,'0')),node('span',title),node('time',stat))
  b.title=title+'  '+stat
  if(!detail)b.setAttribute('aria-pressed',selected===i)
  else if(r.delta==null)b.className='flag'
  b.onclick=guard(()=>{
   if(!detail){show(i);el.children[i].focus({preventScroll:true});message('已选第 '+(i+1)+' 章，可逐帧定位后取游标时间。')}
   else{
    setTime(r.frame!=null?lab.low(r.frame):c.start)
    message(title+' · '+stat+'。可在导入与对齐中调整标记。')
   }
  })
  el.append(b)
 })
}
function show(i,seek=true){
 selected=i
 const e=lab.editor,p=e.points[i]
 $('name').value=p.title;$('start').value=p.start
 $('origin').textContent=origin+' · '+(lab.settings.duration/1000)+' s'
 $('selected').textContent='修订第 '+(i+1)+' 章'
 $('why').textContent=p.reasons.join(' · ')+(p.marks.length?' · 标记 '+p.marks.join(' / '):'')+(p.cues.length?' · 字幕 '+p.cues.join(' / '):'')
 const count=e.back.length+e.forward.length
 $('historyLabel').textContent='历史 '+e.back.length+' / '+count
 $('history').max=count;$('history').value=e.back.length
 $('history').disabled=$('replay').disabled=!count
 $('merge').disabled=!i
 $('undo').disabled=!e.back.length;$('redo').disabled=!e.forward.length
 const m=lab.matches
 $('metrics').textContent=lab.cues.length+' 条字幕  /  '+m.filter(r=>r.delta!=null).length+' 配对  /  '+m.filter(r=>r.frame===null).length+' 缺标  /  '+m.filter(r=>r.cue===null).length+' 多标'
 draw();listing();reviewLines();setTime(seek?p.start:time)
 if(!detail)$('rows').scrollTop=Math.max(0,$('rows').children[i].offsetTop-$('rows').children[0].offsetTop-$('rows').clientHeight/2)
}
function use(next,label,fromPulse=false){
 if(!fromPulse)window.dispatchEvent(new Event("chapter-source-changed"))
 detachVideo()
 $('findCue').value=next.reviewView?.query??''
 $('review').open=next.reviewView?.open??false
 lab=next;origin=label;detail=false
 time=lab.view?.time??0
 detail=!!lab.reviewView?.detail;show(lab.view?.selected??0,false)
 if($('importer').open)$('importer').close()
 message('已载入 '+lab.editor.points.length+' 章。'+(lab.source?'桌面字幕保留已校时间。':'选择章节，调整标题或起点。')+(lab.media?' 重连时须选择原视频。':'')+(lab.trialLink?' 通过保存工程回传实验室。':''))
}
const fields=['text','duration','rate','pause','frames','anchors']
let binding=null,revision=0
let segments=null
function draft(){return {...Object.fromEntries(fields.map(k=>[k,$(k).value])),segments,repeat:$('repeat').value,snap:$('snap').value}}
function fill(settings){
 revision++;binding=null
 segments=settings.segments??null
 $('repeat').value=settings.repeat??350;$('snap').value=settings.snap??450
 for(const k of fields)$(k).value=settings[k]
 $('warn').textContent=''
 $('rate').disabled=!!segments
 $('duration').readOnly=!!segments
 $('fixed').disabled=!segments
 const count=segments?.reduce((n,s)=>n+(s.count??s.pts_ms.length-1),0)
 $('axisInfo').textContent=segments?'分段时钟 · '+segments.length+' 段 · '+count+' 帧 · '+settings.duration+' ms':'固定帧率 · 帧号从 0 开始'
}
function clearSource(){
 revision++;binding=null
 segments=null
 $('anchors').value=$('frames').value=''
 $('rate').disabled=$('duration').readOnly=false
 $('fixed').disabled=true
 $('axisInfo').textContent='数据已变，旧标记、分段与校时已清空'
}
for(const id of ['text','duration','rate'])$(id).oninput=clearSource
$('frames').oninput=()=>{binding=null;revision++;$('axisInfo').textContent='手改帧号，原标记身份已解除'}
$('importer').onclose=()=>revision++
on('fixed',clearSource)
on('loadMarks',()=>$('markFile').click())
$('markFile').onchange=guard(async()=>{
 const f=$('markFile').files[0];$('markFile').value=''
 if(!f)return
 if(f.size>T.limit)throw Error('文件超过 1 MiB')
 const job=++revision
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
 const old=binding
 const next=await Exchange.markers(raw,draft())
 if(job!==revision)return
 const keep=raw.trim().startsWith('source_ms,target_ms')?old:next.binding
 fill({...draft(),...next})
 binding=keep
 $('axisInfo').textContent+=' · 文件已读入 · '+(binding?.identity?'逐击来源已核验 '+binding.identity.slice(0,12):'独立帧数据，未核验事件身份')
})
for(const rate of Object.keys(T.rates).sort((a,b)=>a-b))$('rate').add(new Option(rate,rate))
on('input',()=>{fill(lab.settings);if(lab.source)binding={ids:lab.ids,source:lab.source};$('hint').textContent='时间已经对齐时留空。生成后替换当前工程。打开 JSON 工程会直接恢复已保存的章节。';$('importer').showModal()})
on('demo',()=>{fill(T.sample);$('hint').textContent='自制布光教学示例已填入。点击下方按钮生成章节。'})
on('only',()=>use(Exchange.bind(T.markOnly(draft()),binding),'标记占位'))
on('build',()=>use(Exchange.bind(T.build(draft()),binding),'当前工程'))
on('browse',()=>$('file').click())
on('reimport',()=>$('vttFile').click())
for(const id of ['file','vttFile'])$(id).onchange=guard(async()=>{
 const f=$(id).files[0];$(id).value=''
 if(!f)return
 if(f.size>T.limit)throw Error('文件超过 1 MiB')
 const job=++revision
 const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
 if(job!==revision)return
 if(id==='vttFile'){
  if(!(/^WEBVTT\s/.test(text)||(/\.srt$/i.test(f.name)&&text.includes('-->'))))throw Error('请选择章节 WebVTT 或 SRT')
  T.replace(lab,text);detail=false;show(0);message('已回读章节，保留原始字幕。可撤销。')
 }else if(/\.json$/i.test(f.name)){
  const loaded=await readBundle(text)
  if(job===revision)use(loaded,'已恢复工程')
 }
 else{
  const rows=T.parse(text)
  fill({text,duration:Math.max(...rows.map(r=>r.end)),rate:lab.settings.rate,pause:1200,frames:'',anchors:''})
  $('hint').textContent='已读取 '+rows.length+' 条。暂用最后结束时间作片长，请核对目标片长和帧率。'
 }
})
on('help',()=>$('guide').showModal())
for(const x of document.querySelectorAll('.close'))x.onclick=()=>x.closest('dialog').close()
on('prev',()=>step(-1));on('next',()=>step(1))
$('scrub').oninput=guard(()=>setTime(+$('scrub').value))
on('play',async()=>{
 if(playId){stop();return}
 if(time===lab.settings.duration-1)setTime(0)
 if(video){
  const active=video
  await active.play()
  if(active!==video||active.paused)return
  const videoTick=()=>{
   setTime(active.currentTime*1000,true)
   if(active.ended||active.paused){stop();return}
   playId=requestAnimationFrame(videoTick)
  }
  $('play').textContent='暂停';videoTick();return
 }
 const start=performance.now()-time
 const tick=now=>{setTime(now-start);if(time>=lab.settings.duration-1)stop();else playId=requestAnimationFrame(tick)}
 $('play').textContent='暂停';playId=requestAnimationFrame(tick)
})
on('checkTab',()=>{detail=true;listing();message('此处按字幕起点与帧中心核对。事件校时和后验区间请打开逐击校对。')})
on('chapTab',()=>{detail=false;listing();message('选择章节后可调整起点和标题。')})
on('take',()=>{$('start').value=time;message('已取游标时间，点击应用修改或新增章节。')})
function changed(i,msg){detail=false;show(i);message(msg+' · 已重新检查章节边界。')}
for(const id of ['apply','add'])on(id,()=>changed(T.edit(lab,selected,$('start').value,$('name').value,id==='add'),id==='add'?'已新增':'已修改'))
on('merge',()=>changed(lab.editor.merge(selected),'已合并'))
on('reset',()=>{lab.editor.change(lab.initial);changed(0,'已还原建议')})
for(const id of ['undo','redo'])on(id,()=>{
 if(lab.editor.undo(id==='redo'))changed(Math.min(selected,lab.editor.points.length-1),id==='undo'?'已撤销':'已重做')
})
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||e.target.matches('input,textarea,select'))return
 const id=e.ctrlKey||e.metaKey?({z:'undo',y:'redo'})[e.key]:({ArrowLeft:'prev',ArrowRight:'next'})[e.key]
 if(id){e.preventDefault();$(id).click()}
})
function download(file,text,type){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}))
 a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
on('download',()=>{
 exported={srt:T.srt(lab),chapters:T.vtt(T.chapterRows(lab)),captions:T.vtt(lab.cues)}
 $('out').textContent=exported.chapters;$('exportStatus').textContent='';$('exporter').showModal()
})
on('vtt',()=>download('chapters.vtt',exported.chapters,'text/vtt'))
on('captions',()=>download('captions.vtt',exported.captions,'text/vtt'))
on('save',()=>{
 const text=T.serialize(currentProject());T.restore(text)
 download('chapters.json',text,'application/json');message('已生成工程文件，包含当前输入与修订。')
})
use(T.build(T.sample),'自制示例')


on('srt',()=>download('chapters.srt',exported.srt,'application/x-subrip'))

function release(v){
 if(!v)return
 v.pause();const url=v.src;v.removeAttribute('src');v.load();URL.revokeObjectURL(url)
}
function detachVideo(){
 videoJob++;stop();release(video);video=null
 $('screen').replaceChildren();$('screen').hidden=$('detach').hidden=true
}
on('detach',()=>{detachVideo();message('已移除视频，工程和游标保留。')})
on('videoPick',()=>$('videoFile').click())
$('videoFile').onchange=guard(async()=>{
 const f=$('videoFile').files[0];$('videoFile').value=''
 if(!f)return
 const job=++videoJob
 if(!/\.(webm|mp4)$/i.test(f.name)||!f.size||f.size>2147483648)throw Error('请选择不超过 2 GiB 的本地 WebM 或 MP4 文件')
 const v=document.createElement('video')
 v.muted=true;v.playsInline=true;v.preload='auto';v.disableRemotePlayback=true
 try{
  await new Promise((resolve,reject)=>{
   const done=err=>{clearTimeout(timer);v.onloadeddata=v.onerror=null;err?reject(Error(err)):resolve()}
   const timer=setTimeout(()=>done('视频加载超时'),15000)
   v.onerror=()=>done('无法解码该本地视频')
   v.onloadeddata=()=>done()
   v.src=URL.createObjectURL(f)
  })
  if(job!==videoJob){release(v);return}
  if(!v.videoWidth||!Number.isFinite(v.duration)||Math.abs(v.duration*1000-lab.settings.duration)>1)throw Error('视频片长与工程不符，原工程未改变')
  if(lab.media&&await mediaHash(f)!==lab.media)throw Error('视频与核对包的摘要不符，请选择原文件')
  if(job!==videoJob){release(v);return}
  detachVideo()
  v.local=f;video=v;$('screen').replaceChildren(v);$('screen').hidden=$('detach').hidden=false
  v.onerror=()=>{if(video===v){detachVideo();message('解码中断，已解除关联。',true)}}
  setTime(time);message('本地静音预览已关联。选章节、定位帧或播放。')
 }catch(e){release(v);if(job===videoJob)throw e}
})
function visit(n){
 const before=lab.editor.points
 T.gotoStep(lab,n)
 const index=lab.editor.points.findIndex((p,i)=>JSON.stringify(p)!==JSON.stringify(before[i]))
 detail=false;show(Math.max(0,index))
 const after=lab.editor.points
 const info=before.length!==after.length?before.length+' → '+after.length+' 章':
  index<0?'章点未变':before[index].title+' '+T.stamp(before[index].start)+' → '+after[index].title+' '+T.stamp(after[index].start)
 message('第 '+n+' 步 · '+info)
}
$('history').oninput=guard(()=>visit(+$('history').value))
on('replay',()=>{
 if(historyTimer){stopReplay();return}
 visit(0)
 $('replay').textContent='暂停回放'
 historyTimer=setInterval(()=>{
  if(lab.editor.forward.length)visit(lab.editor.back.length+1)
  if(!lab.editor.forward.length)stopReplay()
 },850)
})
on('native',()=>download('project.json',T.desktop(lab),'application/json'))
on('txt',()=>download('chapters.txt',T.txt(lab),'text/plain'))
window.addEventListener('pagehide',()=>{stopReplay();detachVideo()})

for(const id of ['dual','clip'])on(id,()=>{
 const {srt,excerpts}=Exchange.bilingual(lab)
 const value=id==='dual'?srt:excerpts[selected]
 if(!value)throw Error('本章无字幕')
 const cues=T.parse(value)
 $('exportStatus').textContent='回读 '+cues.length+' 条'+(cues.some(c=>c.end-c.start<50)?' · 存在不足 50 ms 的交集，请复核':'')
 download(id==='dual'?'bilingual.srt':'excerpt.srt',value,'application/x-subrip')
})

function reviewLines(count=40){
 const query=$('findCue').value.toLowerCase().trim(),box=$('reviewList')
 box.replaceChildren()
 const rows=lab.cues.filter(c=>c.text.toLowerCase().includes(query))
 $('reviewCount').textContent=rows.length+' 条匹配 · 按字幕起点定位，跨章字幕在双语节选中按边界切分'
 for(const c of rows.slice(0,count)){
  const index=lab.editor.points.findLastIndex(p=>p.start<=c.start)
  const end=lab.editor.points[index+1]?.start??Infinity
  const b=node('button','')
  b.append(node('time',T.stamp(c.start)+' → '+T.stamp(c.end)+'  · 第 '+(index+1)+' 章'+(end<c.end?' · 跨章':'')),node('span',c.text))
  b.onclick=guard(()=>{detail=false;show(index);setTime(c.start);message('已定位到 '+T.stamp(c.start))})
  box.append(b)
 }
 $('moreLines').hidden=rows.length<=count
 $('moreLines').onclick=()=>reviewLines(count+40)
}
$('findCue').oninput=()=>reviewLines()
async function mediaHash(file){
 if(file.size>64*1024**2)throw Error('核对包视频限 64 MiB，可移除预览或另存普通工程')
 const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}
function outputs(value,dual){
 const result={chapters:T.srt(value),timeline:T.vtt(T.chapterRows(value)),captions:T.vtt(value.cues)}
 if(dual){
  const {srt,excerpts}=Exchange.bilingual(value)
  Object.assign(result,{bilingual:srt,excerpts})
 }
 return result
}
function currentProject(){
 const project=JSON.parse(T.project(lab,{selected,time}))
 if(lab.trialLink)project.trialLink=lab.trialLink
 return project
}
function restoreProject(project){
 const restored=T.restore(T.serialize(project))
 if(project?.trialLink!==undefined){
  if(typeof project.trialLink!=='string'||!/^[a-f0-9]{64}$/.test(project.trialLink))throw Error('实验关联摘要无效')
  restored.trialLink=project.trialLink
 }
 return restored
}
async function readBundle(text){
 const data=JSON.parse(text)
 if(data?.schema!=='chapter-bundle/1')return restoreProject(data)
 const {seal,...body}=data,{project,outputs:files,media,review,dual}=body
 if(await Pulse.digest(body)!==seal)throw Error('核对包摘要不符，未替换工程')
 if(typeof dual!=='boolean'||!(media===null||typeof media==='string'&&/^[0-9a-f]{64}$/.test(media))||
 typeof review?.query!=='string'||review.query.length>120||typeof review.detail!=='boolean'||typeof review.open!=='boolean')throw Error('核对包字段不完整')
 const value=restoreProject(project)
 if(await Pulse.digest(outputs(value,dual))!==await Pulse.digest(files))throw Error('字幕与工程复算不一致')
 return Object.assign(value,{media,reviewView:review})
}
for(const id of ['bundle','dualBundle'])on(id,async()=>{
 const dual=id==='dualBundle',file=video?.local
 const body={schema:'chapter-bundle/1',dual,project:currentProject(),outputs:outputs(lab,dual),
 review:{open:$('review').open,query:$('findCue').value,detail},media:file?await mediaHash(file):lab.media??null}
 const text=T.serialize({...body,seal:await Pulse.digest(body)})
 await readBundle(text)
 download(dual?'bilingual-bundle.json':'chapter-bundle.json',text,'application/json')
 $('exportStatus').textContent='已复算 '+body.project.points.length+' 章'+(dual?' · 双语节选 '+body.outputs.excerpts.filter(Boolean).length+' 份':'')
})
