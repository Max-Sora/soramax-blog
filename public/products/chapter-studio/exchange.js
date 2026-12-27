'use strict'
globalThis.Exchange=(()=>{
 const {Session,digest}=Pulse,T=ChapterTime
 const need=(ok,msg)=>{if(!ok)throw Error(msg)}
 const own=(v,k)=>Object.hasOwn(v,k)
 function cleanVideo(v){
  need(v&&v.source==='simulated'&&!v.schema&&!v.engine&&!v.video&&!String(v.evidence??'').startsWith('pulse-source/'),'需要独立合成标注，已绑定快照请从逐击文件打开')
  need(Array.isArray(v.marks),'缺标记表')
  const reserved=new Set(v.marks.map(m=>m.id))
  const marks=v.marks.map((m,i)=>{
   if(own(m,'id'))return m
   let id='V'+(i+1)
   while(reserved.has(id))id+='_'
   return {...m,id}
  })
  return {marks,anchors:v.anchors??[],jitter_ms:v.jitter_ms??28}
 }
 // Normalize explicitly selected synthetic input. Never reuse an open session's annotations.
 async function raw(data,video,{sample='',by='',label=''}={}){
  const pool=Array.isArray(data)?data:data.replays??[data]
  const selected=pool.filter(x=>!sample||(x.sample??x.id)===sample)
  need(selected.length===1,'请唯一指定样本')
  const x=selected[0],local=[]
  need(!x.schema&&!x.video&&!x.engine,'请选择独立原始事件文件')
  const put=(actionId,h)=>{
   if((by&&h.by!==by)||(label&&h.label!==label))return
   local.push({actionId,hits:[h]})
  }
  if(x.hits){
   need(!label,'回放没有标签字段')
   x.hits.forEach((r,i)=>{
    need(Array.isArray(r)&&r.length===4,'回放需要四列')
    const [at,who,value,flag]=r
    put('R'+(i+1),{hitId:'R'+(i+1),by:who,label:'回放',at,value,replay_flag:!!flag})
   })
  }else{
   const actions=x.local??x.events??x.actions
   need(Array.isArray(actions),'需要 local、actions、events 或 hits')
   actions.forEach((act,i)=>{
    const actionId=act.actionId??act.id??'A'+(i+1)
    need(Array.isArray(act.hits),'缺少逐击明细')
    act.hits.forEach((hit,j)=>{
     if(Array.isArray(hit))need(hit.length===5,'原始逐击数组须为五列')
     const h=Array.isArray(hit)?{by:hit[0],label:hit[1],at:hit[2],value:hit[3],mult:hit[4]}:hit
     const out={hitId:String(h.hitId??actionId+':'+(j+1)),at:h.at,value:h.value,by:h.by,label:h.label??'未分类'}
     for(const k of ['estimated','mult'])if(h[k]!=null)out[k]=h[k]
     put(String(actionId),out)
    })
   })
  }
  need(local.length,'筛选后无逐击记录')
  return Session.start({schema:'pulse-source/1',engine:{sample:x.sample??x.id??'自造事件',local},segments:video.segments},cleanVideo(video))
 }
 const packed=async s=>({schema:'pulse-report/2',identity:s.identity,position:s.position,checkpoint:await checkpoint(s),...s.result})
 async function checkpoint(s){
  const data=JSON.parse(await s.save())
  if(!s.clip)return data
  return {schema:'pulse-linked/1',clip:s.clip,data,seal:await digest([s.clip,data])}
 }
 async function open(text){
  need(new TextEncoder().encode(text).length<=T.limit,'文件超过 1 MiB')
  const obj=JSON.parse(text)
  if(obj?.schema==='pulse-linked/1'){
   need(obj.data?.schema==='pulse-review/1'&&/^[a-f0-9]{64}$/.test(obj.clip)&&await digest([obj.clip,obj.data])===obj.seal,'视频身份或断点不符')
   const s=await Session.open(JSON.stringify(obj.data));s.clip=obj.clip;return s
  }
  if(obj?.schema==='pulse-report/2'){
   need(['pulse-linked/1','pulse-review/1'].includes(obj.checkpoint?.schema),'报告缺少断点')
   const s=await open(JSON.stringify(obj.checkpoint))
   need(await digest(await packed(s))===await digest(obj),'逐击报告与重算结果不符')
   return s
  }
  if(obj?.schema==='pulse-report/1')throw Error('旧报告无原始断点，请用逐击断点重开')
  return Session.open(text)
 }
 async function markers(text,input){
  const doc=text.trim().startsWith('{')?JSON.parse(text):null
  if(doc&&(doc.video||['X-ALIGN/1','pulse-linked/1','pulse-source/1','pulse-review/1','pulse-report/1','pulse-report/2'].includes(doc.schema))){
   const s=await open(text),v=s.video
   return {...T.markers(JSON.stringify({segments:v.segments,marks:v.marks}),input),
    binding:{ids:v.marks.map(m=>m.id),source:'simulated',identity:s.identity}}
  }
  const geo=T.markers(text,input)
  if(doc?.schema==='EF01/1'||doc?.marks){
   const marks=doc.rows?.filter(r=>r.mark).map(r=>r.mark)??doc.marks
   if(marks?.length&&marks.every(m=>typeof m.id==='string')&&geo.segments){
    need(new Set(marks.map(m=>m.id)).size===marks.length,'标记 ID 重复')
    geo.binding={ids:marks.map(m=>m.id),source:doc.video_source??doc.source??'unknown'}
   }
  }
  return geo
 }
 function bind(lab,link){
  if(!link)return lab
  const d=JSON.parse(T.desktop(lab))
  need(link.ids.length===d.annotations.marks.length,'标记数量已改变')
  const keys=new Map()
  d.annotations.source=link.source
  d.annotations.marks.forEach((m,i)=>{keys.set(m.id,link.ids[i]);m.id=link.ids[i]})
  for(const p of d.points)p.marks=p.marks.map(id=>keys.get(id))
  return T.restore(T.serialize(d))
 }
 function bilingual(lab){
  const srt=Retime.srt(lab.cues.map(c=>({start:c.start/1000,end:c.end/1000,content:c.text})))
  need(JSON.stringify(T.parse(srt))===JSON.stringify(lab.cues),'双语字幕回读有差异')
  return {srt,...ChapterEditor.inspect(T.srt(lab),srt,lab.settings.duration)}
 }
 return {checkpoint,raw,markers,open,packed,bind,bilingual}
})()
