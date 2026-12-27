'use strict';
globalThis.ChapterTime=(()=>{
 const limit=1048576,max=86400000
 const rates={'24':24,'25':25,'30':30,'50':50,'60':60,'23.976':24000/1001,'29.97':30000/1001}
 const sample={duration:30000,rate:'25',pause:1200,anchors:'',frames:'0 68 147 148 213 362 363 427 545 546 610 681',
 text:'0 1980 光线从哪里来\n2700 4320 先看影子的方向\n6000 7920 调整主光\n8520 10300 让光落在左侧\n11320 12900 留一点暗部\n14600 16200 加入反光板\n17080 18920 对比前后的层次\n21900 23500 最后的检查\n24400 26300 留意边缘的高光\n27240 29500 保存这次设置'}
 function need(x,msg){if(!x)throw Error(msg)}
 function size(s){need(typeof s==='string'&&new TextEncoder().encode(s).length<=limit,'文本或文件超过 1 MiB')}
 function uint(s,label,top=max){
  need((typeof s==='number'||typeof s==='string')&&/^\d+$/.test(String(s))&&Number(s)<=top,label+' 需为 0 至 '+top+' 的整数')
  return Number(s)
 }
 function clean(s){
  need(typeof s==='string'&&s.trim()&&s.length<=1200&&!/-->|[<>\u0000-\u0008\u000b-\u001f\u2028\u2029]|&(?:#\d+|#x[\da-f]+|[a-z]+);/i.test(s),'请输入有效纯文本，去掉标签、控制字符和转义实体')
  return s.trim()
 }
 const ms=n=>Math.round(n*1000)
 const stamp=n=>Retime.stamp(n/1000).replace(',','.')
 function parse(raw){
  size(raw)
  let s=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim()
  need(s,'请输入带起止时间的文字')
  const vtt=/^WEBVTT(?:\n|$)/.test(s)
  if(vtt){need(/^WEBVTT\n[ \t]*\n/.test(s),'请使用无附加元数据的 WebVTT');s=s.replace(/^WEBVTT\n\s*/,'')}
  let rows
  if(vtt||s.includes('-->')){
   const blocks=s.split(/\n[ \t]*\n+/)
   need(blocks.length<=600,'最多 600 条')
   rows=blocks.map((block,i)=>{
    const lines=block.split('\n')
    if(/^\d+$/.test(lines[0]))lines.shift()
    const m=/^((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})[ \t]+-->[ \t]+((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})$/.exec(lines[0])
    need(m&&lines.length>1&&(!vtt||!m[0].includes(',')),'第 '+(i+1)+' 条时间轴无效，仅支持简单字幕')
    const full=t=>t.length===9?'00:'+t:t
    const c=Retime.parse(full(m[1])+' --> '+full(m[2])+'\n'+clean(lines.slice(1).join('\n')))[0]
    return {start:ms(c.start),end:ms(c.end),text:c.content}
   })
  }else{
   const lines=s.split('\n').filter(x=>x.trim())
   need(lines.length<=600,'最多 600 条')
   rows=lines.map((line,i)=>{
    const m=/^(\d+)\s+(\d+)\s+(.+)$/.exec(line.trim())
    need(m,'第 '+(i+1)+' 行应为 起始毫秒 结束毫秒 正文')
    return {start:uint(m[1],'起点'),end:uint(m[2],'终点'),text:clean(m[3])}
   })
  }
  rows.forEach(({start,end},i)=>need(start>=0&&end<=max&&start<end&&(!i||rows[i-1].start<=start),'第 '+(i+1)+' 条时间越界、倒序或时长为零'))
  return rows
 }
 function vtt(rows){
  const text='WEBVTT\n\n'+rows.map(r=>stamp(r.start)+' --> '+stamp(r.end)+'\n'+r.text).join('\n\n')+'\n'
  const back=parse(text)
  need(back.length===rows.length&&back.every((r,i)=>['start','end','text'].every(k=>r[k]===rows[i][k])),'导出回读不一致')
  return text
 }
 // Monotone edit path using frame bounds. At equal cost pair before deletion/insertion.
 function align(cues,marks){
  const n=cues.length,m=marks.length,step=new Uint8Array((n+1)*(m+1))
  let prev=Array.from({length:m+1},(_,j)=>j*4)
  for(let i=1;i<=n;i++){
   const next=[i*4]
   for(let j=1;j<=m;j++){
    const t=cues[i-1].start,v=marks[j-1],outside=Math.max(0,v.low-t,t-v.high)
    const pair=prev[j-1]+.5*(outside/28)**2,drop=prev[j]+4,extra=next[j-1]+4
    next[j]=Math.min(pair,drop,extra)
    step[i*(m+1)+j]=next[j]===pair?0:next[j]===drop?1:2
   }
   prev=next
  }
  let i=n,j=m,rows=[]
  while(i||j){
   const k=!i?2:!j?1:step[i*(m+1)+j]
   const cue=k===2?null:--i,mark=k===1?null:marks[--j]
   rows.push({cue,frame:mark?.frame??null,delta:k===0?Math.round(((mark.low+mark.high)/2-cues[cue].start)*100)/100:null})
  }
  return rows.reverse()
 }
 function propose(cues,marks,pause,duration,repeat,snap){
  const point=(t,i,reason,ids=[])=>({start:t,title:i<0?'开场':Array.from(cues[i].text.replace(/\s+/g,' ')).slice(0,48).join('').trim(),cues:i<0?[]:[i+1],marks:ids,reasons:[reason]})
  const all=[point(0,cues[0].start<pause?0:-1,'时间轴起点')],gaps=[],groups=[]
  let covered=0
  cues.forEach((c,i)=>{
   if(c.start-covered>=pause)gaps.push(point(c.start,i,'字幕空档 '+(c.start-covered)+' ms'))
   covered=Math.max(covered,c.end)
  })
  for(const m of marks){
   if(!groups.length||m.low-groups.at(-1).t>repeat+1e-7)groups.push({t:m.low,frames:[]})
   groups.at(-1).frames.push(m.frame)
  }
  const times=gaps.map(g=>g.start)
  gaps.forEach((p,i)=>{
   const t=p.start,lo=times[i-1]??0,hi=times[i+1]??duration
   const g=groups.filter(g=>!g.used&&Math.abs(g.t-t)<=snap&&lo<Math.round(g.t)&&Math.round(g.t)<hi&&
    (!i||g.t>(lo+t)/2)&&(i===gaps.length-1||g.t<=(t+hi)/2)).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0]
   if(g){
    g.used=true;p.start=Math.round(g.t);p.marks=g.frames.slice()
    p.reasons.push('吸附 '+(p.start-t)+' ms')
    if(new Set(g.frames).size>1)p.reasons.push('相邻帧标记')
   }
   all.push(p)
  })
  for(const g of groups)if(!g.used&&new Set(g.frames).size>1){
   const t=Math.round(g.t)
   let i=cues.findLastIndex(c=>c.start<=t)
   if(i<0||cues[i].end<=t)i++
   const p=point(t,i<cues.length?i:-1,'相邻帧标记',g.frames)
   if(i===cues.length)p.title='标记 '+g.frames[0]
   all.push(p)
  }
  const out=[]
  for(const p of all.sort((a,b)=>a.start-b.start)){
   const prev=out.at(-1)
   if(prev&&p.start-prev.start<=repeat){
    if(prev.start&&p.reasons[0].startsWith('字幕'))Object.assign(prev,{start:p.start,title:p.title})
    for(const k of ['cues','marks','reasons'])prev[k]=[...new Set([...prev[k],...p[k]])]
   }else out.push(p)
  }
  return out
 }
 // Source frame intervals are half-open. Preserve gaps instead of inventing frames.
 function clock(segments,duration,rate){
  const fps=rates[rate]
  if(segments===null){
   const low=f=>f*1000/fps
   const frameAt=t=>Math.min(Math.ceil((duration-.5)*fps/1000)-1,Math.max(0,Math.ceil((t+.5)*fps/1000)-1))
   return {segments:null,low,frameAt,interval:f=>{
    need(Math.round(low(f))<duration,'帧号越界')
    return {frame:f,low:low(f),high:Math.min(duration,low(f+1))}
   },at:t=>Math.floor(t*fps/1000),step:(t,d)=>{
    const f=frameAt(t),k=d<0&&Math.round(low(f))<t?f:f+d
    return k<0||Math.round(low(k))>=duration?t:Math.round(low(k))
   }}
  }
  need(Array.isArray(segments)&&segments.length>0&&segments.length<=1000,'需要 1 至 1000 个时钟段')
  const spans=[],all=[],byFrame=new Map()
  let end=0,last=-1
  for(const seg of segments){
   const first=seg?.first
   need(Number.isSafeInteger(first)&&first>last&&first<=max,'帧号必须递增且不能重叠')
   const pts=seg.pts_ms
   const count=pts!==undefined?pts?.length-1:seg.count
   need(Number.isSafeInteger(count)&&count>0&&first+count-1<=max&&all.length+count<=150000,'总帧数须在 1 至 150000 之间')
   if(pts!==undefined){
    need(Array.isArray(pts)&&!['fps','count','start_ms'].some(k=>k in seg),'PTS 需为边界数组，不能混用帧率字段')
    spans.push({first,pts_ms:pts.slice()})
   }else{
    need(Number.isFinite(seg.start_ms)&&Number.isFinite(seg.fps)&&seg.fps>0&&seg.fps<=1000,'分段帧率无效')
    spans.push({first,count,start_ms:seg.start_ms,fps:seg.fps})
   }
   const boundary=i=>pts?pts[i]:seg.start_ms+i*1000/seg.fps
   for(let i=0;i<count;i++){
    const low=boundary(i),high=boundary(i+1),frame=first+i
    need(Number.isFinite(low)&&Number.isFinite(high)&&low>=0&&low>=end-1e-7&&high<=max&&Math.round(low)<Math.round(high),'帧边界须递增、互不重叠，取整后每帧至少 1 ms')
    const row={frame,low,high}
    all.push(row);byFrame.set(frame,row);end=high;last=frame
   }
  }
  need(duration===null||duration===Math.round(end),'片长与帧表末端不一致')
  function upper(t,round){
   let a=0,b=all.length
   while(a<b){const k=(a+b)>>1,v=all[k].low;if((round?Math.round(v):v)<=t)a=k+1;else b=k}
   return a
  }
  function frameAt(t,round=true){
   const r=all[upper(t,round)-1]
   return r&&t<(round?Math.round(r.high):r.high)?r.frame:null
  }
  function interval(f){
   need(byFrame.has(f),'帧 '+f+' 不存在或落在缺口')
   return byFrame.get(f)
  }
  return {segments:spans,duration:Math.round(end),frameAt,interval,at:t=>frameAt(t,false),low:f=>interval(f).low,
   step(t,d){
    let i=upper(t,true)
    if(d<0){i--;if(i>=0&&Math.round(all[i].low)===t)i--}
    return all[i]?Math.round(all[i].low):t
   }}
 }
 function numberList(s){return s.trim()?s.trim().split(/[,\s，]+/).map(t=>uint(t,'时间或帧号')):[]}
 function sync(raw,anchors,duration){
  const lines=anchors.trim().split(/\n+/)
  if(!anchors.trim())return raw
  let pairs=lines.map(numberList)
  if(lines.length===1&&pairs[0].length===4){
   const [a,b,c,d]=pairs[0];pairs=[[a,c],[b,d]]
  }
  need(pairs.length>=2&&pairs.length<=64&&pairs.every(([x,y,...rest],i)=>y!==undefined&&!rest.length&&y<=duration&&
   (!i||x>pairs[i-1][0]&&y>pairs[i-1][1])),'需要 2 至 64 对严格递增的锚点，目标不能越过片尾')
  if(pairs.length===2)return Retime.transform(raw,pairs[0][0],pairs[1][0],pairs[0][1],pairs[1][1])
  function map(t){
   const i=Math.max(0,Math.min(pairs.length-2,pairs.findLastIndex(p=>p[0]<=t)))
   const [x,y]=pairs[i],[u,v]=pairs[i+1]
   const target=y+(t-x)/(u-x)*(v-y)
   need(target>=0&&target<=duration,'分段校时后越界，请检查首尾锚点')
   return target
  }
  return raw.map(c=>({...c,start:map(c.start),end:map(c.end)}))
 }
 function markers(raw,input){
  size(raw)
  const s=raw.replace(/^\uFEFF/,'').trim()
  let obj={}
  if(s.startsWith('{')){
   const json=JSON.parse(s)
   need(json&&typeof json==='object'&&!('video' in json)&&!('media_sha256' in json)&&!('engine' in json&&json.schema!=='EF01/1')&&!String(json.evidence??'').startsWith('pulse-source/'),'需通过逐击入口核验原始来源')
   obj=json
   if(json.schema==='EF01/1')obj={segments:json.segments,marks:json.rows.filter(r=>r.mark).map(r=>r.mark)}
   need(obj&&typeof obj==='object'&&(!json.schema||['frame-marks/1','EF01/1'].includes(json.schema)),'不支持的标记文件版本')
   need(['segments','marks','timestamps_ms','frames','pts_ms','cue_anchors'].some(k=>k in obj),'标记文件缺少帧号或时间信息')
  }else{
   const [header,...rows]=s.split(/\r?\n/)
   need(['frame','time_ms','pts_ms','source_ms,target_ms'].includes(header),'首行需为 frame、time_ms、pts_ms 或 source_ms,target_ms')
   need(rows.length>0,'文件为空')
   const decimal=v=>{need(/^\d+(\.\d+)?$/.test(v.trim()),'需要非负毫秒数');return Number(v)}
   if(header==='source_ms,target_ms')obj.cue_anchors=rows.map(line=>line.split(',').map(decimal))
   else obj[header==='frame'?'frames':header==='time_ms'?'timestamps_ms':'pts_ms']=rows.map(decimal)
  }
  need(!('pts_ms' in obj&&'segments' in obj),'请只提供一种帧表')
  const spans='pts_ms' in obj?[{first:0,pts_ms:obj.pts_ms}]:'segments' in obj?obj.segments:input.segments??null
  if('segments' in obj)need(Array.isArray(obj.segments),'分段表格式错误')
  const c=clock(spans,spans===null?uint(input.duration,'片长'):null,input.rate)
  const duration=c.duration??uint(input.duration,'片长')
  const keys=['frames','marks','timestamps_ms'].filter(k=>k in obj)
  need(keys.length<=1,'帧号与时间标记请分开提供')
  let frames=input.frames,anchors=('segments' in obj||'pts_ms' in obj)?'':input.anchors
  if(keys.length){
   const list=obj[keys[0]]
   need(Array.isArray(list)&&list.length<=600,'最多 600 条标记')
   frames=list.map((v,i)=>{
    if(keys[0]==='timestamps_ms'){
     need(Number.isFinite(v)&&v>=0&&v<duration&&(!i||v>=list[i-1]),'标记时间越界或倒序')
     v=c.at(v);need(v!==null,'时间标记位于帧表缺口')
    }else if(keys[0]==='marks')v=v?.frame
    need(Number.isSafeInteger(v)&&v>=0,'帧号必须为非负整数')
    return v
   }).join(' ')
  }else if('segments' in obj||'pts_ms' in obj)frames=''
  if('cue_anchors' in obj){
   need(Array.isArray(obj.cue_anchors)&&obj.cue_anchors.length>=2&&obj.cue_anchors.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isSafeInteger)),'每个字幕锚点需要两个整数毫秒值')
   anchors=obj.cue_anchors.map(p=>p.join(' ')).join('\n')
   sync([],anchors,duration)
  }
  const ids=numberList(frames)
  ids.forEach((f,i)=>{need(!i||ids[i-1]<=f,'标记帧号倒序');c.interval(f)})
  return {duration,segments:c.segments,frames,anchors}
 }
 function build(input){
  const duration=uint(input.duration,'片长'),pause=uint(input.pause,'停顿')
  need(duration>0&&pause>0,'片长和停顿必须大于零')
  const rate=input.rate;need(typeof rate==='string'&&Object.hasOwn(rates,rate),'不支持的帧率')
  const {text,anchors,frames}=input
  size(anchors);size(frames)
  const raw=parse(text)
  const calibrated=sync(raw,anchors,duration)
  const cues=calibrated.map((c,i)=>{
   const start=Math.round(c.start),end=Math.round(c.end)
   need(c.end<=duration+1e-7&&start>=0&&start<end,'第 '+(i+1)+' 条超出片长或取整后时长为零')
   return {start,end,text:c.text}
  })
  const ids=numberList(frames)
  need(ids.length<=600,'最多 600 个帧标记')
  const axis=clock(input.segments??null,duration,rate)
  const marks=ids.map((frame,i)=>{
   need(!i||frame>=ids[i-1],'第 '+(i+1)+' 个帧号倒序')
   return axis.interval(frame)
  })
  const repeat=uint(input.repeat??350,'重复窗口'),snap=uint(input.snap??450,'吸附窗口')
  const initial=propose(cues,marks,pause,duration,repeat,snap)
  validatePoints(initial,duration)
  const editor=new ChapterEditor.Editor(initial,duration,cues.map(c=>({start:c.start/1000,end:c.end/1000,content:c.text})))
  const matches=align(cues,marks)
  const settings={text,frames,anchors,rate,duration,pause,repeat,snap,segments:axis.segments}
  const lab={editor,cues,marks,matches,initial,settings,low:axis.low,frameAt:axis.frameAt,step:axis.step}
  lab.ids=marks.map((m,i)=>'V'+(i+1))
  for(const p of initial)p.marks=marks.flatMap((m,i)=>p.marks.includes(m.frame)?[lab.ids[i]]:[])
  return lab
 }
 function srt(lab){
  const result=ChapterEditor.chapterText(lab.editor.points,lab.settings.duration)
  need(JSON.stringify(parse(result))===JSON.stringify(chapterRows(lab)),'SRT 回读失败')
  return result
 }
 function chapterRows(lab){
  return lab.editor.chapters.map(c=>({start:ms(c.start),end:ms(c.end),text:c.content}))
 }
 function validatePoints(points,duration){
  need(Array.isArray(points)&&points.length>0&&points.length<=600,'需要 1 至 600 章')
  for(const p of points){
   need(p&&Number.isSafeInteger(p.start)&&p.start<duration&&p.start>=0,'章节点越界')
   need(clean(p.title)===p.title&&!p.title.includes('\n'),'标题需为单行纯文本')
  }
 }
 function edit(lab,i,t,title,add=false){
  const pos=uint(t,'起点')
  need(!add||lab.editor.points.length<600,'最多 600 章')
  return lab.editor.edit(i,pos,clean(title),add)
 }
 function replace(lab,text){
  const rows=parse(text),duration=lab.settings.duration
  need(rows[0].start===0&&rows.at(-1).end===duration&&rows.every((c,i)=>!i||c.start===rows[i-1].end),'章节必须连续覆盖当前片长')
  const points=rows.map(c=>({start:c.start,title:c.text,reasons:['章节回读'],marks:[],cues:[]}))
  validatePoints(points,duration)
  lab.editor.change(points)
 }
 const desktopSchema='X-'+'TOOLS05/1'
 const schema='chapter-studio/3'
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 function exact(obj,names,label){
  need(obj&&typeof obj==='object'&&!Array.isArray(obj)&&equal(Object.keys(obj).sort(),names.split(' ').sort()),label+' 字段缺失或不支持')
 }
 function numeric(x,label){need(Number.isSafeInteger(x)&&x>=0&&x<=max,label+' 需要非负整数')}
 function evidence(points,lab){
  validatePoints(points,lab.settings.duration)
  const valid=new Set(lab.ids)
  let last=-1
  for(const p of points){
   exact(p,'start title marks cues reasons','章点')
   need((last<0?p.start===0:p.start>last),'首章必须从零开始，章节严格递增')
   last=p.start
   for(const [name,test] of [
    ['marks',v=>valid.has(v)],
    ['cues',v=>Number.isSafeInteger(v)&&v>0&&v<=lab.cues.length],
    ['reasons',v=>typeof v==='string'&&v.trim()&&v.length<=1200&&!/[\u0000-\u001f]/.test(v)]
   ])need(Array.isArray(p[name])&&p[name].length<=1200&&p[name].every(test),'第 '+(points.indexOf(p)+1)+' 章的 '+name+' 引用或格式无效')
  }
  return points
 }
 function checkSegments(segments){
  need(Array.isArray(segments)&&segments.length,'缺少时钟段')
  for(const seg of segments)exact(seg,seg?.pts_ms!==undefined?'first pts_ms':'first count start_ms fps','时钟段')
 }
 function readDesktop(d){
  exact(d,'schema annotations cues settings subtitle_anchors points','桌面工程')
  need(d.schema===desktopSchema,'桌面工程版本不匹配')
  const {annotations:a,cues,settings,subtitle_anchors:anchors}=d
  exact(a,'source segments marks','帧标注')
  exact(settings,'pause repeat snap','阈值')
  for(const k of ['pause','repeat','snap'])numeric(settings[k],k)
  checkSegments(a.segments)
  const duration=clock(a.segments,null,'25').duration
  need(['simulated','annotated','unknown'].includes(a.source),'来源标签不合法')
  need(Array.isArray(a.marks)&&a.marks.length<=600,'标记列表无效')
  const ids=a.marks.map(m=>{
   exact(m,'frame id','标记')
   numeric(m.frame,'帧号')
   need(typeof m.id==='string'&&m.id.trim()===m.id&&m.id.length>0&&m.id.length<=128&&!/[\x00-\x1f]/.test(m.id),'标记 ID 无效')
   return m.id
  })
  need(new Set(ids).size===ids.length,'标记 ID 重复')
  if(anchors!==null){
   need(Array.isArray(anchors)&&anchors.length===4&&anchors.every(v=>Number.isFinite(v)&&v>=0&&v<=max)&&anchors[0]<anchors[1]&&anchors[2]<anchors[3],'桌面校时锚点无效')
  }
  need(Array.isArray(cues)&&cues.length&&cues.length<=600,'桌面字幕数量无效')
  for(const c of cues){
   exact(c,'start end text','字幕')
   numeric(c.start,'字幕起点');numeric(c.end,'字幕终点')
   need(c.start<c.end&&c.end<=duration&&clean(c.text)===c.text,'桌面字幕越界或正文无效')
  }
  // The desktop format stores calibrated cues. Its anchors are provenance only.
  const lab=build({text:vtt(cues),rate:'25',duration,segments:a.segments,anchors:'',frames:a.marks.map(m=>m.frame).join(' '),...settings})
  const byId=new Map(lab.ids.map((id,i)=>[id,ids[i]]))
  for(const p of lab.initial)p.marks=p.marks.map(id=>byId.get(id))
  lab.ids=ids;lab.source=a.source;lab.desktopAnchors=anchors
  lab.editor=new ChapterEditor.Editor(evidence(d.points,lab),duration,lab.editor.subs)
  return lab
 }
 function desktopData(lab){
  const {duration,segments,rate,pause,repeat,snap}=lab.settings
  let parts=segments
  if(!parts){
   const count=lab.frameAt(duration-1)+1,fps=rates[rate]
   need(count<=150000,'桌面时钟超过 15 万帧，请缩短时间轴')
   if(Math.round(lab.low(count))===duration)parts=[{first:0,count,start_ms:0,fps}]
   else{
    parts=count>1?[{first:0,count:count-1,start_ms:0,fps}]:[]
    parts.push({first:count-1,pts_ms:[lab.low(count-1),duration]})
   }
  }
  const marks=lab.marks.map(({frame},i)=>({frame,id:lab.ids[i]}))
  return {schema:desktopSchema,annotations:{segments:parts,source:lab.source??'annotated',marks},cues:lab.cues,
   settings:{pause,repeat,snap},subtitle_anchors:lab.desktopAnchors??null,points:evidence(lab.editor.points,lab)}
 }
 function serialize(data){
  let result=JSON.stringify(data,null,2)
  if(new TextEncoder().encode(result).length>limit)result=JSON.stringify(data)
  size(result);return result
 }
 function desktop(lab){
  const d=desktopData(lab)
  need(equal(desktopData(readDesktop(d)),d),'桌面工程重建后存在差异')
  return serialize(d)
 }
 function project(lab,view={selected:0,time:0}){
  const e=lab.editor
  return serialize({schema,settings:lab.settings,points:e.points,history:{back:e.back,forward:e.forward},
   view,desktop:lab.source?{source:lab.source,ids:lab.ids,anchors:lab.desktopAnchors}:null})
 }
 function restore(text){
  size(text);const data=JSON.parse(text)
  if(data?.schema===desktopSchema)return readDesktop(data)
  need([schema,'chapter-studio/2','chapter-studio/1'].includes(data?.schema)&&data.settings,'工程版本不匹配')
  if(data.schema!=='chapter-studio/1')need(data.settings.segments===null||Array.isArray(data.settings.segments),'工程缺少时钟字段')
  else need(data.settings.segments==null,'旧工程不能包含分段时钟')
  if(data.settings.segments)checkSegments(data.settings.segments)
  let lab=build(data.settings)
  if(data.schema===schema){
   for(const field of ['duration','pause','snap','repeat'])numeric(data.settings[field],field)
   if(data.desktop!==null){
    exact(data.desktop,'source ids anchors','桌面来源')
    const meta=data.desktop
    need(Array.isArray(meta.ids)&&meta.ids.length===lab.marks.length&&!data.settings.anchors&&lab.settings.segments,'桌面标记或时钟不一致')
    const d=desktopData(lab)
    d.annotations.source=meta.source
    d.annotations.marks.forEach((m,i)=>m.id=meta.ids[i])
    d.subtitle_anchors=meta.anchors;d.points=data.points
    lab=readDesktop(d)
   }
   const h=data.history,v=data.view
   exact(h,'back forward','历史记录');exact(v,'selected time','游标')
   need(Array.isArray(h.back)&&Array.isArray(h.forward)&&h.back.length+h.forward.length<=80,'历史超出 80 步')
   evidence(data.points,lab)
   for(const state of [...h.back,...h.forward])evidence(state,lab)
   numeric(v.selected,'章节');numeric(v.time,'时间')
   need(v.selected<data.points.length&&v.time<lab.settings.duration,'游标越界')
   lab.editor=new ChapterEditor.Editor(data.points,lab.settings.duration,lab.editor.subs)
   lab.editor.back=h.back;lab.editor.forward=h.forward;lab.view=v
   return lab
  }
  validatePoints(data.points,lab.settings.duration)
  const original=new Map(lab.initial.map(p=>[p.start,p]))
  lab.editor=new ChapterEditor.Editor(data.points.map(({start,title})=>({...original.get(start)||{marks:[],cues:[],reasons:['工程修订']},start,title})),lab.settings.duration,lab.editor.subs)
  return lab
 }
 function markOnly(input){
  const base=build({...input,text:'0 1 标记',anchors:''})
  need(base.marks.length,'请先提供标记')
  const unique=new Map([[0,'开场']])
  for(const m of base.marks)unique.set(Math.round(m.low),'标记 F'+m.frame)
  const times=[...unique.keys()]
  need(times.length<=600,'标记生成超过 600 章')
  const rows=times.map((start,i)=>({start,end:times[i+1]??base.settings.duration,text:unique.get(start)}))
  const lab=build({...input,text:vtt(rows),anchors:''})
  const points=rows.map((r,i)=>({start:r.start,title:r.text,cues:[i+1],reasons:['标记占位'],marks:lab.marks.flatMap((m,j)=>Math.round(m.low)===r.start?[lab.ids[j]]:[])}))
  lab.editor=new ChapterEditor.Editor(points,lab.settings.duration,lab.editor.subs)
  return lab
 }
 function gotoStep(lab,step){
  const e=lab.editor
  need(Number.isInteger(step)&&step>=0&&step<=e.back.length+e.forward.length,'历史位置越界')
  while(e.back.length!==step)e.undo(step>e.back.length)
 }
 function txt(lab){return lab.editor.points.map(p=>stamp(p.start)+'  '+p.title+'\n').join('')}
 return {clock,checkSegments,serialize,limit,sample,markers,srt,build,parse,edit,replace,project,restore,vtt,chapterRows,stamp,rates,desktop,txt,markOnly,gotoStep}
})()
