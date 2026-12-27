'use strict'
globalThis.Trial=(()=>{
 const T=ChapterTime,{Session,digest}=Pulse
 function check(ok,msg){if(!ok)throw Error(msg)}
 const presets=['missing','extra','gap','drift','mixed','blank']
 function example(mode,pts){
  check(presets.includes(mode),'未知练习')
  const gap=mode==='mixed'||mode==='gap',drift=mode==='mixed'||mode==='drift'
  const spans=gap?[[0,50,50],[51,69,50],[120,180,100]]:[[0,120,50],[120,180,100]]
  const segments=spans.map(([first,count,fps])=>{
   const start_ms=first===120?2400:first*20
   if(!pts)return {first,count,start_ms,fps}
   return {first,pts_ms:Array.from({length:count+1},(_,n)=>start_ms+n*1000/fps+
    (n&&n<count?[1.25,-.5,.75,-1.5][(first+n)%4]:0))}
  })
  const frames=[10,30,50,70,90,120,160,200,240]
  const num=i=>String(i+1).padStart(2,'0')
  const local=[212,609,1014,1407,1810,2407,2801,3206,3603].map((ms,i)=>({
   actionId:'A'+num(i),hits:[{hitId:'E'+num(i),at:(ms-40)/1.012,by:'P',label:'pulse',value:1}]
  }))
  const marks=frames.flatMap((frame,i)=>mode==='blank'||gap&&i===2||i===4&&['mixed','missing'].includes(mode)?[]:[{frame,id:'V'+num(i)}])
  if(mode==='mixed'||mode==='extra')marks.push({frame:60,id:'X'})
  marks.sort((a,b)=>a.frame-b.frame)
  const anchors=[{engine_ms:0,video_ms:40,sigma_ms:1},{engine_ms:4000,video_ms:drift?4040:4088,sigma_ms:1}]
  return {source:{schema:'pulse-source/1',engine:{sample:'PULSE-'+mode,local},segments},
   initial:{marks,anchors,jitter_ms:16},truth:frames.map(f=>f===50&&gap?null:f)}
 }
 function custom(text,clock){
  const segments=JSON.parse(clock),truth=[]
  const lines=text.trim().split(/\r?\n/).map((line,i)=>{
   const m=/^(\S+)\s+(\d+(?:\.\d+)?)\s+(-|\d+)\s+(.+)$/.exec(line.trim())
   check(m,'第 '+(i+1)+' 行应为 ID、毫秒、参考帧和说明')
   truth.push(m[3]==='-'?null:Number(m[3]))
   return [m[1],m[2],m[4]].join(' ')
  })
  return {source:Pulse.source('手写脉冲',lines.join('\n'),segments),truth}
 }
 async function attach(s,truth,books=[]){
  const hits=s.source.engine.local.flatMap(a=>a.hits)
  check(Array.isArray(truth)&&hits.length===truth.length,'参考表长度不符')
  const map=new Map()
  hits.forEach((h,i)=>{
   if(truth[i]!==null)s.axis.interval(truth[i])
   map.set(h.hitId,truth[i])
  })
  const identity=await digest([s.source,s.initial,truth])
  return {s,truth,map,books,identity}
 }
 async function create({source,initial,truth}){
  const s=await Session.start(source,initial)
  if(!initial)for(const row of s.result.report.rows)check(row.engine.pred<s.axis.duration,'事件超出合成片长')
  return attach(s,truth)
 }
 function active(lab){
  return lab.link&&lab.link.key===JSON.stringify(lab.s.ops.slice(0,lab.s.position))?lab.link.project:null
 }
 async function project(lab){
  const s=lab.s,doc=JSON.parse(T.project(s.chapters()))
  doc.trialLink=await digest([lab.identity,s.ops.slice(0,s.position),doc.settings,doc.desktop])
  return doc
 }
 async function returned(lab,doc){
  const expected=await project(lab)
  check(doc?.schema===expected.schema&&doc.trialLink===expected.trialLink,'实验身份或修订分支不匹配')
  const lab2=T.restore(T.serialize(doc))
  const clean=JSON.parse(T.project(lab2,lab2.view))
  check(await digest([clean.settings,clean.desktop])===await digest([expected.settings,expected.desktop]),'章节来源、帧表或标记已变')
  const link={key:JSON.stringify(lab.s.ops.slice(0,lab.s.position)),project:{...clean,trialLink:doc.trialLink}}
  return {...lab,link}
 }
 async function save(lab){
  const {s,books,truth,identity}=lab
  const body={schema:'pulse-book/1',identity,truth,books,chapter:active(lab),current:JSON.parse(await s.save())}
  return T.serialize({...body,seal:await digest(body)})
 }
 async function mark(lab,label){
  label=label.trim()
  check(label&&label.length<=40&&!lab.books.some(b=>b.label===label),'请填写不重复的书签名，最多 40 字符')
  check(lab.books.length<8,'每份实验最多 8 个书签')
  const books=[...lab.books,{label,chapter:active(lab),data:JSON.parse(await lab.s.save())}]
  await save({...lab,books})
  return {...lab,books}
 }
 async function recall(lab,index){
  const s=await Session.open(T.serialize(lab.books[index].data))
  const restored=await attach(s,lab.truth,lab.books)
  check(restored.identity===lab.identity,'书签与本实验不符')
  return lab.books[index].chapter?returned(restored,lab.books[index].chapter):restored
 }
 async function open(text){
  check(new TextEncoder().encode(text).length<=T.limit,'文件上限 1 MiB')
  const doc=JSON.parse(text)
  if(doc?.schema!=='pulse-book/1'){
   const s=await Exchange.open(text)
   check(!s.clip,'关联视频的断点请在章节台逐击校对中打开')
   return attach(s,s.source.engine.local.flatMap(a=>a.hits.map(()=>null)))
  }
  const {seal,...body}=doc
  check(seal===await digest(body),'实验册摘要不符')
  check(body.current?.schema==='pulse-review/1'&&Array.isArray(body.books)&&body.books.length<=8,'实验册结构不符')
  const lab=await attach(await Session.open(T.serialize(body.current)),body.truth,body.books)
  check(lab.identity===body.identity,'实验身份不符')
  const names=new Set()
  for(const [i,b] of lab.books.entries()){
   check(b.data?.schema==='pulse-review/1'&&typeof b.label==='string'&&b.label.trim()&&b.label.length<=40&&!names.has(b.label),'无效书签')
   names.add(b.label)
   await recall(lab,i)
  }
  return body.chapter?returned(lab,body.chapter):lab
 }
 return {active,returned,project,example,custom,create,mark,save,open,recall}
})()
