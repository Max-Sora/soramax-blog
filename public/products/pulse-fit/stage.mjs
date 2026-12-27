import {createKit,maxBytes} from './kit.mjs'
import {compareOnClock} from './diff.mjs'

export const PAD=4096
export const clockName=n=>n===0?'原生 0 ms':'站内 4096 ms'
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)}

function clock(choice,next,ref,current){
  if(choice==='native')return 0
  if(choice==='site')return PAD
  ensure(choice==='auto','请选择时间原点')
  const start=next.result.start
  if(next.code===current.code)return current.zero
  if(start<PAD||start===ref.result.start-PAD)return 0
  if(start===ref.result.start)return PAD
  throw Error('旧格式未记录时间原点。请指定原生或站内，再预览')
}

// Stable slot, action ID and within-action index. Do not collapse simultaneous hits.
function view(s){
  const {zero,result:r,document:{plan,team}}=s
  const starts=new Map(),actions=new Map(),hits=new Map()
  plan.actions.forEach((a,i)=>{
    const tokens=a.hits.trim().split(/[\s,，]+/)
    starts.set(a.id,{at:a.start,tokens})
    actions.set(a.id,'第 '+(i+1)+' 步 · '+a.name+' · 起手 '+(a.start-zero)+' ms · '+a.hits)
  })
  for(const h of r.hits){
    const {at,tokens}=starts.get(h.id)
    const trigger=tokens[h.number-1].endsWith('*')
    hits.set(h.id+'/'+h.number,h.name+' · '+(h.at-zero)+' ms (+'+(h.at-at)+') · '+h.damage+(trigger?' ★':'')+' · '+h.status+' · 计 '+h.credit)
  }
  return {team,window:'['+(r.start-zero)+', '+(r.end-zero)+') ms',actions,hits,points:r.total,count:r.count}
}
function changes(a,b){
  return [...new Set([...a.keys(),...b.keys()])].filter(id=>a.get(id)!==b.get(id))
    .map(id=>({id,before:a.get(id)??'—',after:b.get(id)??'—'}))
}
export function describe(old,next){
  const a=view(old),b=view(next)
  const members=b.team.flatMap((x,i)=>a.team[i]===x?[]:[{id:i+1,before:a.team[i],after:x}])
  return {members,window:[a.window,b.window],actions:changes(a.actions,b.actions),hits:changes(a.hits,b.hits),
    zero:[old.zero,next.zero],points:[a.points,b.points],count:[a.count,b.count],delta:b.points-a.points}
}
export function createStage(a,b){
  const ref=createKit(a).snapshot(), kit=createKit(b)
  let zero=PAD,previous=null,pending=null
  const current=()=>({...kit.snapshot(),zero})
  const compare=s=>compareOnClock(ref.code,s.code,PAD-s.zero)
  const invalidate=()=>{pending=null;kit.invalidate()}
  function preview(text,choice='auto'){
    invalidate()
    try{
      ensure(typeof text==='string'&&new TextEncoder().encode(text).length<=maxBytes,'输入须为文本且不超过 96 KiB')
      const source=text.trim()
      const obj=source.startsWith('{')?JSON.parse(source):null
      const staged=obj&&Object.hasOwn(obj,'team')?kit.edit(obj):kit.preview(source)
      const old=current()
      const candidate={...staged.next,zero:clock(choice,staged.next,ref,old)}
      const diff=describe(old,candidate)
      const replay=compare(candidate) // Reject unsupported totals before applying.
      const version=obj?(obj.format||'动作表'):staged.next.version
      pending={ticket:staged.ticket,zero:candidate.zero,choice,text}
      return {ticket:staged.ticket,diff,version,replay}
    }catch(e){invalidate();throw e}
  }
  function apply(ticket,text,choice){
    const p=pending
    if(!p||p.ticket!==ticket||p.text!==text||p.choice!==choice){
      invalidate();throw Error('预览已失效，请重新校验')
    }
    kit.apply(ticket)
    previous=zero;zero=p.zero;pending=null
  }
  function undo(){
    invalidate()
    kit.undo();zero=previous;previous=null
  }
  return {snapshot:current,preview,invalidate,apply,undo,canUndo:kit.canUndo,
    exportCourse:kit.exportCourse,replay:()=>compare(current())}
}
