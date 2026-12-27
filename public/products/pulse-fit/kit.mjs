import {replayAt} from './model.mjs'
import {session,encode,decode} from './share.mjs'

export const format='window-kit/1'
export const maxBytes=96*1024
export const initial={
  team:['01','02','03'],
  plan:{start:1000,end:3000,actions:[
    {id:1,name:'准备',start:0,hits:'-'},
    {id:2,name:'脉冲',start:500,hits:'350:8 500:24* 500:12 1000:18'},
    {id:3,name:'回声',start:1200,hits:'600:25 1400:30 1800:40'},
    {id:4,name:'尾波',start:2600,hits:'390:15 600:50'}
  ]}
}
export const exercise=structuredClone(initial)
exercise.plan.end=3150
exercise.plan.actions[3].start=2500


function verify({document:{plan},result},expected){
  let points=0n,count=0,hits=0
  for(const a of plan.actions){
    if(a.hits.trim()==='-')continue
    for(const token of a.hits.trim().split(/[\s,，]+/)){
      const [offset,value]=token.split(/[:：]/)
      const at=a.start+Number(offset)
      hits++
      if(at>=plan.end||at<plan.start||at===plan.start&&value.endsWith('*'))continue
      points+=BigInt(value.replace('*',''))
      count++
    }
  }
  const final=replayAt(result,result.duration)
  if(Number(points)!==result.total||result.total!==final.total||count!==result.count||
      final.count!==count||hits!==result.hits.length)throw Error('逐点积分与回放不一致')
  if(expected!==undefined && (!expected||Object.keys(expected).length!==3||
    expected.hits!==hits||expected.count!==count||expected.points!==Number(points)))
    throw Error('课程声明与复算的命中数或积分不一致')
  return {hits,count,points:Number(points)}
}

export function course(document){
  const checked=decode(encode(document))
  return {format,document:checked.document,expected:verify(checked)}
}

export function createKit(start=initial){
  const engine=session(start)
  let committed=engine.snapshot()
  verify(committed)
  function update(){
    committed=engine.snapshot()
    return structuredClone(committed)
  }
  function preview(text){
    engine.invalidate()
    if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)
      throw Error('输入须为文本且不超过 96 KiB')
    const source=text.replace(/^\uFEFF/,'')
    let data=source,expected
    if(source.trimStart().startsWith('{')){
      const obj=JSON.parse(source)
      if(obj.format!==format||Object.keys(obj).length!==3||!Object.hasOwn(obj,'expected')||
         !obj.document||typeof obj.document!=='object')throw Error('课程字段或版本错误')
      data=obj.document
      expected=obj.expected
    }
    const staged=engine.preview(data)
    try{verify(staged.next,expected)}
    catch(e){engine.invalidate();throw e}
    return staged
  }
  return {
    preview,
    edit(document){
      engine.invalidate()
      return preview(JSON.stringify(course(document)))
    },
    invalidate:engine.invalidate,
    apply(ticket){engine.apply(ticket);return update()},
    undo(){engine.undo();return update()},
    canUndo:engine.canUndo,
    snapshot:engine.snapshot,
    exportCourse:()=>course(committed.document),
    frame(ms){
      if(!Number.isSafeInteger(ms)||ms<0||ms>committed.result.duration)throw Error('回放时刻越界')
      return replayAt(committed.result,ms)
    }
  }
}
