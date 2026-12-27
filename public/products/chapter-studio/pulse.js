'use strict'
globalThis.Pulse=(()=>{
 const T=ChapterTime
 function need(value,msg){if(!value)throw Error(msg)}
 function fields(obj,keys,optional=''){
  need(obj&&typeof obj==='object'&&!Array.isArray(obj)&&keys.split(' ').every(k=>Object.hasOwn(obj,k))&&
   Object.keys(obj).every(k=>(keys+' '+optional).split(' ').includes(k)&&k!==''),'字段不符 · '+keys)
 }
 function name(v){need(typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=96&&!/[<>&\x00-\x1f\u2028\u2029]/.test(v),'名称或 ID 无效')}
 function number(n){need(Number.isFinite(n)&&n>=0&&n<=86400000,'时间或不确定度无效')}
 function unique(ids){need(new Set(ids).size===ids.length,'ID 重复')}
 function list(a,min=0,max=600){need(Array.isArray(a)&&a.length>=min&&a.length<=max,'列表长度须在 '+min+' 至 '+max+' 之间')}
 async function digest(data){
  need(globalThis.crypto?.subtle,'请在本机文件或安全上下文打开')
  const text=JSON.stringify(data,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
   Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('')
 }
 function check(source){
  fields(source,'schema engine segments')
  need(source.schema==='pulse-source/1','请选择合成事件源或逐击断点')
  const {engine,segments}=source
  fields(engine,'sample local');name(engine.sample);list(engine.local,1)
  const ids=[]
  for(const a of engine.local){
   fields(a,'actionId hits');name(a.actionId);list(a.hits,1)
   for(const h of a.hits){
    fields(h,'hitId by label at value','estimated mult replay_flag')
    if(h.mult!==undefined)number(h.mult)
    if(h.replay_flag!==undefined)need(typeof h.replay_flag==='boolean','回放标记无效')
    name(h.hitId);name(h.by);name(h.label);number(h.at);number(h.value)
    need(h.estimated===undefined||typeof h.estimated==='boolean','估时标记无效')
    ids.push(h.hitId)
   }
  }
  list(ids,1);unique(ids)
  T.checkSegments(segments)
  return T.clock(segments,null,'25')
 }
 function validate(state,axis){
  fields(state,'marks anchors jitter_ms')
  const {marks,anchors,jitter_ms}=state
  list(marks);list(anchors,0,64);number(jitter_ms);need(jitter_ms>=.01,'抖动至少 0.01 ms')
  unique(marks.map(m=>m.id))
  marks.forEach((m,i)=>{
   fields(m,'id frame','by label sigma_ms');name(m.id);axis.interval(m.frame)
   if(m.by!==undefined)name(m.by)
   if(m.label!==undefined)name(m.label)
   if(m.sigma_ms!==undefined)number(m.sigma_ms)
   need(!i||marks[i-1].frame<=m.frame,'标记倒序')
  })
  anchors.forEach((a,i)=>{
   fields(a,'engine_ms video_ms sigma_ms')
   number(a.engine_ms);number(a.video_ms);number(a.sigma_ms)
   need(a.video_ms<=axis.duration&&(!i||a.engine_ms>anchors[i-1].engine_ms&&a.video_ms>anchors[i-1].video_ms),'锚点须严格递增，目标不超片尾')
  })
  return state
 }
 function apply(state,op,axis){
  if(op.kind==='clock'){
   fields(op,'kind anchors jitter_ms')
   return validate({...state,anchors:op.anchors,jitter_ms:op.jitter_ms},axis)
  }
  fields(op,'kind id frame')
  const marks=state.marks.slice(),i=marks.findIndex(m=>m.id===op.id)
  axis.interval(op.frame)
  if(op.kind==='add'){
   need(i<0,'标记已存在')
   marks.push({id:op.id,frame:op.frame})
  }else{
   need(i>=0,'找不到标记')
   if(op.kind==='remove'){
    need(op.frame===marks[i].frame,'移除帧不符')
    marks.splice(i,1)
   }else{
    need(op.kind==='move','操作不支持')
    marks[i]={...marks[i],frame:op.frame}
   }
  }
  marks.sort((a,b)=>a.frame-b.frame)
  return validate({...state,marks},axis)
 }
 const rowKey=r=>r.engine?'e/'+r.engine.id:'m/'+r.mark.id
 class Session{
  constructor(source,initial,identity,axis){
   // Keep the fingerprint's input immutable for the lifetime of this session.
   function lock(x){
    if(x&&typeof x==='object'){
     for(const v of Object.values(x))lock(v)
     Object.freeze(x)
    }
    return x
   }
   this.source=lock(source);this.initial=lock(validate(initial,axis));this.identity=identity;this.axis=axis
   this.ops=[];this.frame=source.segments[0].first
   this.go(0);this.original=this.result
  }
  static async start(src,seed={marks:[],anchors:[],jitter_ms:16}){
   const source=structuredClone(src),axis=check(source)
   return new Session(source,structuredClone(seed),await digest(source),axis)
  }
  go(position,ops=this.ops){
   list(ops,0,100)
   need(Number.isInteger(position)&&position>=0&&position<=ops.length,'回放步数无效')
   const state=ops.slice(0,position).reduce((s,op)=>apply(s,op,this.axis),this.initial)
   const video={source:'simulated',evidence:'pulse-source/1 '+this.identity,segments:this.source.segments,...state}
   const result=PulseAlign.align(this.source.engine,video,this.axis)
   const row=result.report.rows.find(r=>rowKey(r)===this.focus)??result.report.first_difference??result.report.rows[0]
   Object.assign(this,{result,state,video,position,ops})
   this.locate(row)
  }
  locate(r){
   this.focus=rowKey(r)
   let frame=r.mark?.frame
   if(frame===undefined){
    const t=r.engine.pred
    frame=this.axis.at(t)
    if(frame===null){
     let best=Infinity
     for(const s of this.source.segments){
      for(const f of [s.first,s.first+(s.count??s.pts_ms.length-1)-1]){
       const v=this.axis.interval(f),d=Math.max(0,v.low-t,t-v.high)
       if(d<best){best=d;frame=f}
      }
     }
    }
   }
   this.seek(frame)
  }
  seek(f){this.axis.interval(f);this.frame=f}
  step(d){this.seek(this.axis.frameAt(this.axis.step(Math.round(this.axis.low(this.frame)),d)))}
  edit(op){
   const ops=[...this.ops.slice(0,this.position),structuredClone(op)]
   this.go(ops.length,ops)
   if(['add','move'].includes(op.kind))this.locate(this.result.report.rows.find(r=>r.mark?.id===op.id))
  }
  add(frame){
   let n=1
   while(this.state.marks.some(m=>m.id==='M'+n))n++
   this.edit({kind:'add',frame,id:'M'+n})
  }
  native(){
   return {schema:'X-ALIGN/1',engine:this.source.engine,video:this.video,frame:this.frame,media_sha256:null}
  }
  async save(){
   const {source,identity,initial,ops,position,frame,focus}=this
   need(identity===await digest(source),'事件或帧表身份已变，请新建')
   const obj={schema:'pulse-review/1',source,identity,initial,ops,position,frame,focus}
   return T.serialize({...obj,seal:await digest(obj)})
  }
  static async open(text){
   need(new TextEncoder().encode(text).length<=T.limit,'超过 1 MiB')
   const doc=JSON.parse(text)
   if(doc?.schema==='pulse-source/1')return Session.start(doc)
   if(doc?.schema==='X-ALIGN/1'){
    fields(doc,'schema engine video frame media_sha256')
    fields(doc.video,'source evidence segments anchors marks jitter_ms')
    const {segments,marks,anchors,jitter_ms,evidence}=doc.video
    need(doc.video.source==='simulated'&&doc.media_sha256===null,'只接受合成标注快照')
    const src={schema:'pulse-source/1',engine:doc.engine,segments}
    need(evidence==='pulse-source/1 '+await digest(src),'快照缺少匹配的数据身份，请新建')
    const s=await Session.start(src,{marks,anchors,jitter_ms})
    s.seek(doc.frame)
    return s
   }
   fields(doc,'schema source identity initial ops position frame focus seal')
   const {seal,...body}=doc
   need(body.schema==='pulse-review/1'&&body.identity===await digest(body.source),'数据身份不符，请重新标注')
   need(seal===await digest(body),'断点校验不符')
   const s=await Session.start(body.source,body.initial)
   list(body.ops,0,100)
   s.go(body.ops.length,body.ops)
   s.focus=body.focus;s.go(body.position)
   need(s.focus===body.focus,'定位事件不存在')
   s.seek(body.frame)
   return s
  }
  chapters(){
   // Project only a fresh revision. Unpaired hits keep their predicted time and a visible label.
   const {duration,segments}=this.axis
   const items=this.result.report.rows.filter(r=>r.engine).map(r=>{
    const start=Math.round(r.mark?.low??r.engine.pred)
    need(start>=0&&start<duration,'事件 '+r.engine.id+' 超出片长，请校时')
    return {start,text:r.engine.id+' '+r.engine.label+(r.mark?'':'（预测）'),marks:r.mark?[r.mark.id]:[]}
   }).sort((a,b)=>a.start-b.start)
   const groups=[]
   for(const r of items){
    if(groups.at(-1)?.start===r.start){
     groups.at(-1).text+=' / '+r.text;groups.at(-1).marks.push(...r.marks)
    }else groups.push(r)
   }
   const cues=groups.map(({start,text},i)=>({start,end:Math.min(start+160,groups[i+1]?.start??duration),text}))
   const marks=this.state.marks
   const lab=T.build({segments,duration,rate:'25',text:T.vtt(cues),pause:180,repeat:80,snap:60,frames:marks.map(m=>m.frame).join(' '),anchors:''})
   const d=JSON.parse(T.desktop(lab))
   d.annotations.source='simulated';d.annotations.marks=marks.map(({id,frame})=>({id,frame}))
   d.points=groups.map((r,i)=>({start:i?r.start:0,title:Array.from(r.text).slice(0,96).join('').trim(),marks:r.marks,cues:[i+1],reasons:[r.marks.length?'合成标记':'预测时间']}))
   return T.restore(T.serialize(d))
  }
 }
 function source(id,lines,segments){
  const local=lines.trim().split(/\r?\n/).map((line,i)=>{
   const match=/^(\S+)\s+(\d+(?:\.\d+)?)\s+(.+)$/.exec(line.trim())
   need(match,'第 '+(i+1)+' 行应为 事件ID 毫秒 标题')
   return {actionId:'A'+(i+1),hits:[{hitId:match[1],by:'P',label:match[3],at:+match[2],value:1}]}
  })
  return {schema:'pulse-source/1',engine:{sample:id,local},segments}
 }
 return {Session,source,rowKey,digest}
})()
