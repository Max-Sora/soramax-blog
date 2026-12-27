'use strict'
const $=id=>document.getElementById(id)
const show=(id,value)=>{$(id).textContent=value}
const bytes=n=>n.toLocaleString('en-US')+' B'
const scales={B:1n,MB:1000000n,MiB:1048576n}
let current
function units(s,scale,label){
  if(!/^\d+(?:\.\d+)?$/.test(s))throw Error(label+'请填写非负数字。')
  const [whole,frac='']=s.split('.')
  const n=BigInt(whole+frac)*scale,d=10n**BigInt(frac.length)
  if(n%d)throw Error(label+'换算后必须为整数。')
  return n/d
}
function estimate(target,ms,a){
  if(target<1n||target>9007199254740991n)throw Error('文件上限须为 1 至 9,007,199,254,740,991 字节。')
  if(ms<1n||ms>86400000n)throw Error('片长应在 0.001 至 86,400 秒之间。')
  if(a!==0n&&(a<32n||a>320n))throw Error('音频码率请填 0 或 32 至 320 的整数。')
  const audio=(a*ms+7n)/8n,reserve=2048n+ms+(target+49n)/50n
  const available=target-reserve-audio,raw=available*8n/ms,rate=raw>200000n?200000n:raw
  if(rate<48n){
    const need=2048n+ms+audio+6n*ms
    throw Error('预算不足。当前参数至少需要 '+bytes((need*50n+48n)/49n)+'。')
  }
  return {target_bytes:Number(target),duration_ms:Number(ms),audio_kbps:Number(a),audio_bytes:Number(audio),
    reserve_bytes:Number(reserve),video_kbps:Number(rate),estimated_bytes:Number(reserve+audio+(rate*ms+7n)/8n)}
}
function invalidate(){
  current=null
  $('export').disabled=true
  show('problem','')
  show('total','请重新计算预算')
  show('commands','请先计算预算。')
  for(const id of ['rate','video','sound','reserve'])show(id,'—')
  document.querySelectorAll('.bar b').forEach(e=>e.style.width='0')
  show('sizeNote',({B:'1 MB = 1,000,000 B',MB:'1 MB = 1,000,000 B',MiB:'1 MiB = 1,048,576 B'})[$('units').value])
}
function calculate(){
  invalidate()
  try{
    const plan=estimate(units($('cap').value.trim(),scales[$('units').value],'文件上限（字节）'),
      units($('seconds').value.trim(),1000n,'片长（毫秒）'),units($('audio').value.trim(),1n,'音频码率'))
    show('rate',plan.video_kbps.toLocaleString('en-US'))
    show('total','预计 '+bytes(plan.estimated_bytes)+' / '+bytes(plan.target_bytes))
    const parts=[plan.estimated_bytes-plan.audio_bytes-plan.reserve_bytes,plan.audio_bytes,plan.reserve_bytes]
    document.querySelectorAll('.bar b').forEach((b,i)=>{
      b.style.width=100*parts[i]/plan.target_bytes+'%'
      show(['video','sound','reserve'][i],bytes(parts[i]))
    })
    const opts=' --bytes '+plan.target_bytes+' --audio-kbps '+plan.audio_kbps
    show('commands',['plan input.mp4','compress input.mp4 output.mp4','check input.mp4 output.mp4']
        .map(cmd=>'python -B run.py '+cmd+opts).join('\n'))
    current=plan
    $('export').disabled=false
  }catch(err){show('problem',err.message)}
}
$('budget').addEventListener('input',invalidate)
$('budget').onsubmit=event=>{event.preventDefault();calculate()}
$('reset').onclick=()=>{$('budget').reset();calculate()}
$('export').onclick=()=>{
  if(!current)return
  const link=document.createElement('a')
  link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({ok:true,plan:current},null,2))
  link.download='sizebudget-plan.json'
  link.click()
}
calculate()
