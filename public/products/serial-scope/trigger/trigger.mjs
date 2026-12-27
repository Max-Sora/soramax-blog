import {compute,receive} from './acquire.mjs'
const $=id=>document.getElementById(id),power=globalThis.PowerSequence
let config,report,source,scenario
for(const k of Object.keys(triggerDefaults.rails))$('rail').add(new Option(k,k))
function select(){
 const r=config.rails[$('rail').value]
 $('threshold').value=r.thresholdMv;$('hyst').value=r.hysteresisMv
}
$('rail').onchange=select
let current
const lostNames={injected:'主动省略',fifo_full:'入口拒收',overwrite:'旧槽覆盖'}
function inspect(){
 const id=Number($('probe').value)
 const p=report.buffer.find(t=>t.id===id)
 const event=current.pipeline.uart.events[p?.eventId]
 const gap=report.coverage.gaps.find(g=>id>=g.first&&id<=g.last)
 if(!p){$('frameInfo').textContent='没有保留帧';return}
 const chart=$('wave').firstElementChild
 chart.querySelector('[data-probe]')?.remove()
 const x=210+980*(id-report.buffer[0].id)/Math.max(1,report.buffer.length-1)
 const mark=document.createElementNS('http://www.w3.org/2000/svg','path')
 mark.dataset.probe=id
 mark.setAttribute('d','M'+x+' 179V743')
 mark.setAttribute('stroke','#122739')
 mark.setAttribute('stroke-width','2')
 chart.append(mark)
 const host=$('wave'),left=x/1240*chart.clientWidth
 if(left<host.scrollLeft||left>host.scrollLeft+host.clientWidth)host.scrollLeft=left-host.clientWidth/2
 const detail=['#'+id,'计划 '+p.scheduledUs+' µs',p.lost?lostNames[p.lost]:'处理完成']
 if(event){
  detail.push('事件 E'+event.id,'块 '+event.sources.at(-1).chunk,'设备 '+p.counter+' → 回放 '+p.t+' µs','区间 '+(p.band?.join('–')??'未知')+' µs')
  if(p.dmaId!=null)detail.push('DMA #'+p.dmaId+' '+event.slot)
  if(p.incomingId!=null)detail.push('覆盖者 E'+p.incomingId)
  if(p.values)detail.push(...Object.entries(p.values).map(([k,v])=>k+' '+v.mv+' mV'))
 }
 if(gap)detail.push('缺口 #'+gap.first+'–'+gap.last+' · 可能区间 '+gap.possibleUs.map(v=>v??'未知').join('–')+' µs，未补点')
 const edges=report.edges?.filter(e=>e.observed===id)??[]
 for(const e of edges)detail.push(e.rail+' '+e.signal+' → '+e.v+' · 相对 '+e.atMs+' ms · 区间 '+(e.relativeMs?.join('–')??'未知')+' ms')
 $('frameInfo').textContent=detail.join('　·　')
}
function render(c){commit(compute(c,Signal,power))}
function commit(next){
 current=next
 const {config:c,source:input,report:d,svg}=next
 config=c;source=input;report=d;scenario=next.scenario
 $('rail').value=c.triggerRail;select()
 $('pre').value=c.preFrames;$('cost').value=c.cost;$('drop').value=c.dropFrames.join(',')
 $('failure').hidden=true
 $('result').textContent=(d.trigger?'触发 #'+d.trigger.observed+' · '+(d.trigger.possibleUs?.join('–')??'未知')+' µs':'未触发')+'　有效 '+d.coverage.validCount+'/'+d.coverage.recordCount+'　'+(d.blocked||d.analysis.status)
 $('save').disabled=!scenario;$('wave').innerHTML=svg
 const g=d.coverage.gaps
 $('gapInfo').textContent='全程 '+['injected','fifo_full','overwrite'].map(k=>lostNames[k]+' '+d.losses.filter(p=>p.lost===k).length).join(' · ')+'　历史淘汰 '+d.ring.evictions+'（不计丢帧）　窗内 '+g.length+' 段缺口'+(g.length?'，即使时序合规也不能排除隐藏跃迁。':'')+'　前缺 '+(d.preShort??'—')+' / 后缺 '+(d.postShort??'—')
 const slider=$('probe')
 slider.disabled=!d.buffer.length;slider.min=d.buffer[0]?.id??0;slider.max=d.buffer.at(-1)?.id??0
 slider.value=d.trigger?.observed??slider.min
 const options=g.map(x=>new Option('缺口 #'+x.first+'–'+x.last,x.first))
 for(const e of d.edges??[])options.push(new Option('#'+e.observed+' '+e.rail+' '+e.signal,e.observed))
 $('gapList').replaceChildren(new Option('跳至缺口或边沿',''),...options)
 $('gapList').disabled=!options.length
 $('status').textContent=''
 inspect()
}
function fail(e){$('failure').hidden=false;$('failure').textContent='保留原结果 · '+e.message}
$('setup').onsubmit=e=>{
 e.preventDefault()
 try{
  const c=structuredClone(config)
  c.triggerRail=$('rail').value
  Object.assign(c.rails[c.triggerRail],{thresholdMv:$('threshold').valueAsNumber,hysteresisMv:$('hyst').valueAsNumber})
  c.cost=$('cost').valueAsNumber;c.preFrames=$('pre').valueAsNumber
  c.dropFrames=$('drop').value.trim()?$('drop').value.split(',').map(v=>v.trim()?Number(v):NaN):[]
  render(c)
 }catch(e){fail(e)}
}
$('reset').onclick=()=>render(triggerDefaults)
$('load').onclick=()=>$('file').click()
$('file').onchange=async()=>{
 const file=$('file').files[0];$('file').value=''
 if(!file)return
 try{
  const obj=await SimAudit.file(file)
  const next=receive(obj,current,Signal,power,SimAudit)
  const compared=next===current
  if(!compared)commit(next)
  $('failure').hidden=true
  $('status').textContent=compared?'与当前运行一致 · 未更换采集':obj.config?'诊断复算一致':'配置已重算'
 }catch(e){fail(e)}
}
$('probe').oninput=inspect
$('gapList').onchange=()=>{if($('gapList').value){$('probe').value=$('gapList').value;inspect()}}
$('wave').onclick=e=>{
 const box=$('wave').firstChild.getBoundingClientRect()
 const f=((e.clientX-box.left)*1240/box.width-210)/980
 if(f>=0&&f<=1){$('probe').value=Math.round(+ $('probe').min+f*($('probe').max-$('probe').min));inspect()}
}
$('waveSvg').onclick=()=>SimAudit.save('trigger.svg',current.svg,'image/svg+xml')
$('pipeline').onclick=()=>SimAudit.save('trigger.pipeline.json',current.pipeline)
for(const key of ['config','capture','save','report'])$(key).onclick=()=>{
 const obj={config,capture:source,save:scenario,report}[key]
 if(key==='save')power.analyze(power.validate(obj))
 const a=document.createElement('a');a.download='trigger.'+key+'.json'
 a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
render(triggerDefaults)
