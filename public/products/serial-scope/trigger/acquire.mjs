import {synthesize,evaluate} from './model.mjs'
import {waveform} from './waveform.mjs'
export function compute(c,Signal,power){
 if(c.frames>1500)throw Error('浏览器限 1500 帧')
 const {scans}=synthesize(c,power)
 const chunks=[],anchors=[],p=c.periodUs,m=c.counterModUs
 for(const [i,row] of scans.entries()){
  if(c.dropFrames.includes(i))continue
  const t=i*p
  chunks.push({uart:'A',t_us:(m-10*p+t)%m,hex:Signal.hex('#'+i+':'+row.join(',')+'\n')})
  if(chunks.length===1||i%Math.max(1,Math.floor(scans.length/8))===0)anchors.push({chunk:chunks.length-1,ref_us:t})
 }
 if(!chunks.length)throw Error('采样全部丢失')
 if(anchors.at(-1).chunk!==chunks.length-1)anchors.push({chunk:chunks.length-1,ref_us:(scans.length-1-Array.from([...scans].reverse()).findIndex((_,i)=>!c.dropFrames.includes(scans.length-1-i)))*p})
 const input={kind:'simulation',capture:{chunks},clock:{modulus_us:{A:m},anchors,bound_us:c.clockBoundUs},settings:{rate:'1000000/'+p,cost:c.cost,fifo:c.fifo,size:c.blockSize,mode:c.mode,poll:c.poll}}
 const pipeline=Signal.analyze(input).primary
 const result=evaluate(pipeline,c,power)
 const d=result.diagnostics,svg=waveform(d)
 return {config:c,source:input,pipeline,report:d,scenario:result.scenario,svg}
}
// A v1 scenario alone has no slot or uncertainty data. Compare, never invert it.
export function receive(obj,current,engine,power,audit){
 if(obj?.kind==='simulation'&&Array.isArray(obj.rails)){
  if(!current?.scenario)throw Error('当前没有可比情景')
  audit.same(power.validate(obj),current.scenario,'scenario')
  return current
 }
 if(obj?.schema===1&&obj.uart){
  const d=audit.readPipeline(obj)
  audit.same(d.primary,current.pipeline,'current pipeline')
  return current
 }
 const report=obj?.config!==undefined
 const result=compute(report?obj.config:obj,engine,power)
 if(report)audit.same(obj,result.report,'trigger')
 return result
}
