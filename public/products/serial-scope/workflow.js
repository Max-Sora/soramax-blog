(()=>{
'use strict'
const $=id=>document.getElementById(id)
const S=Signal,C=CaptureViewer,P=Engineering
let data=CaptureSamples,project=null,bench
function download(name,obj){
 const blob=new Blob([JSON.stringify(obj)],{type:'application/json'})
 if(blob.size>16*1048576)throw Error('结果超过 16 MiB')
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name+'.json';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function safe(fn){
 return async e=>{
  e?.preventDefault()
  try{$('failure').hidden=true;await fn(e)}
  catch(err){$('failure').hidden=false;$('failure').textContent='操作未应用 · '+err.message;$('failure').scrollIntoView({block:'nearest'})}
 }
}
const settings=()=>Object.fromEntries(['rate','mode','fifo','cost','poll','size'].map(k=>[k,['mode','rate'].includes(k)?$(k).value.trim():$(k).valueAsNumber]))
function prepare(d){
 if(d.ids){
  for(const report of [d.primary,d.baseline])KitEvidence.extract(C.normalize(report,true),d.trigger)
  return {...d,table:null}
 }
 for(const report of [d.primary,d.baseline,d.replay])KitEvidence.extract(C.normalize(report),d.trigger)
 const table=ClockLinks.build(d.replay,d.clock)
 S.check(new Blob([JSON.stringify(d.source)]).size<=1048576,'便携输入超过 1 MiB')
 return {...d,table,ids:null}
}
function apply(src,next=project){
 commit(prepare(S.analyze(src)),next)
}
function commit(d,next=project){
 const projected=!!d.ids
 $('clockPanel').hidden=projected||$('clockPanel').hidden
 $('showClock').textContent=$('clockPanel').hidden?'展开诊断图':'收起诊断图'
 for(const k of ['syncLoad','syncSave','clockSave','clockSvg','showClock','sourceCsv','editBtn','bound','saveSource','frames','pipe','raw','eeSave','eeOpen'])$(k).disabled=projected
 $('preset').querySelector('[value=replay]').disabled=projected
 if(projected)$('editor').hidden=true
 $('csvMode').textContent=projected?'固定回放 · 区间未知，仅重算排队与 DMA':'完整采集 · 可重新校时'
 $('originCsv').value=''
 $('originCsv').placeholder='本次 '+d.primary.origin_us
 $('compute').textContent=projected?'重算 DMA →':'重算采集 →'
 project=next
 Object.assign(data,d)
 drawClock()
 for(const [k,v] of Object.entries(data.primary.settings))$(k).value=v
 $('bound').value=projected?'':d.clock.config.bound_us
 $('bound').placeholder=projected?'未知':''
 $('fitInfo').textContent=projected?'管线投影 · 起点 '+d.primary.origin_us+' µs':d.clock.models.map(m=>m.uart+'/'+m.segment+'  '+(m.ppm===null?m.status:m.ppm.toFixed(2)+' ppm')).join('　')
 $('fitDetails').textContent=JSON.stringify({models:d.clock.models,missing_ranges:d.primary.missing_ranges,unbounded_clock:d.primary.unbounded_clock},null,2)
 $('payload').value=projected?'':JSON.stringify(d.source,null,2)
 $('eeClose').hidden=!project;$('eeId').textContent=project?project.projectId:''
 $('feedback').textContent='已计算 '+d.clock.chunks.length+' 块'
 $('preset').value='primary';$('preset').onchange()
}
function load(button,input,fn){
 $(button).onclick=()=>$(input).click()
 $(input).onchange=safe(async()=>{
  const f=$(input).files[0];$(input).value=''
  if(!f)return
  S.check(f.size<=1048576,'文件超过 1 MiB')
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()))
  fn(value)
 })
}
const X=DmaExchange
function saveText(name,type,value){
 const blob=new Blob([value],{type:type+';charset=utf-8'})
 S.check(blob.size<=16*1048576,'文件过大，请缩小时间范围')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
$('loadCsv').onclick=()=>$('csvFile').click()
$('csvFile').onchange=safe(async()=>{
 const f=$('csvFile').files[0];$('csvFile').value=''
 if(!f)return
 S.check(f.size<=X.limit,'CSV 超过 4 MiB')
 const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
 const d=prepare(X.decode(text,settings(),$('originCsv').value.trim()))
 commit(d)
 $('feedback').textContent=d.ids?'逐行复算一致 · '+d.primary.trace.length+' 条':'已重算采集 CSV'
})
$('sourceCsv').onclick=safe(()=>saveText('capture.csv','text/csv',X.inputCSV(data.source)))
$('traceCsv').onclick=safe(()=>saveText('pipeline.csv','text/csv',X.traceCSV(data.primary,data.ids)))
$('svg').onclick=safe(()=>saveText('timeline.svg','image/svg+xml',window.timelineSvg()))
$('setup').onsubmit=safe(()=>data.ids?commit(prepare(X.recompute(data.clock,data.ids,settings()))):apply({...data.source,settings:settings(),clock:{...data.source.clock,bound_us:$('bound').valueAsNumber}}))
$('resetSource').onclick=safe(()=>apply(Fixtures[$('fixture').value]))
$('editBtn').onclick=()=>{$('editor').hidden=!$('editor').hidden}
$('detailsBtn').onclick=()=>{$('fitDetails').hidden=!$('fitDetails').hidden}
$('parse').onclick=safe(()=>apply(JSON.parse($('payload').value)))
load('importSource','sourceFile',x=>{
 if(x?.schema==='dual-buffer/1'){
  const results=S.bench(x.settings,x.blocks)
  S.check(JSON.stringify(results)===JSON.stringify(x.results),'对照数据不一致')
  $('blocks').value=x.blocks
  for(const k of ['size','poll','cost'])$(k).value=x.settings[k]
  $('bench').closest('details').open=true;$('bench').click()
 }else apply(x)
})
load('eeOpen','eeFile',x=>apply(P.apply(x,project?.projectId,data.source),x))
$('eeClose').onclick=()=>{project=null;$('eeId').textContent='';$('eeClose').hidden=true}
$('eeSave').onclick=safe(()=>download('capture.ee',P.merge(project,data,S.rateOf(data.primary.settings.rate))))
for(const [id,k] of [['saveSource','source'],['pipe','primary'],['raw','replay'],['frames','table']]){
 $(id).onclick=safe(()=>download('capture.'+k,data[k]))
}
load('checkSummary','summaryFile',x=>{
 S.check(JSON.stringify(x)===JSON.stringify(currentSummary()),'摘要和当前查看结果不同')
 $('feedback').textContent='摘要一致'
})
function compare(){
 const {size,poll,cost}=settings(),blocks=$('blocks').valueAsNumber
 const cfg={size,poll,cost},results=S.bench(cfg,blocks)
 bench={schema:'dual-buffer/1',settings:cfg,blocks,results}
 $('compareText').textContent=results.map(r=>r.mode+' · 成功 '+r.reads.filter(z=>z.ok).length+' · 覆盖 '+r.losses.length+' · 结束拍 '+r.reads.at(-1).end+'\n'+r.losses.map(l=>'拍 '+l.tick+'　#'+l.incoming+' 覆盖 #'+l.sample).join('\n')).join('\n\n')
}
$('bench').onclick=safe(compare)
$('saveBench').onclick=safe(()=>{compare();download('dma',bench)})
function describeBlock(){
 const c=data.clock.chunks[+$('block').value]
 $('blockInfo').textContent='设备 '+c.t_us+' → 展开 '+c.unwrapped_us+' → 校准 '+c.calibrated_us+' → 回放 '+c.play_us+' µs · 区间 '+(c.interval_us?.join('–')??'未知')+' · 残差 '+(c.residual_us??'未知')+' µs · '+(c.anchor??'无锚点')
}
function drawClock(){
 const fig=$('clockFigure')
 fig.replaceChildren()
 if($('clockPanel').hidden)return
 const rows=data.clock.chunks
 $('block').replaceChildren(...rows.map(c=>new Option(c.uart+' / 段 '+c.segment+' / #'+c.id,c.id)))
 $('outlier').disabled=!rows.some(c=>c.anchor==='rejected')
 fig.innerHTML=clockPlot(data.clock)
 describeBlock()
}
function chooseBlock(id){
 $('block').value=id;describeBlock()
 const dot=$('clockFigure').querySelector('[data-block="'+id+'"]')
 dot?.scrollIntoView({block:'nearest',inline:'nearest'})
}
$('block').onchange=()=>chooseBlock($('block').value)
$('clockFigure').onclick=e=>{if(e.target.dataset.block)chooseBlock(e.target.dataset.block)}
$('outlier').onclick=()=>{
 const bad=data.clock.chunks.filter(c=>c.anchor==='rejected')
 chooseBlock((bad.find(c=>c.id>+$('block').value)||bad[0]).id)
}
$('showClock').onclick=()=>{
 $('clockPanel').hidden=!$('clockPanel').hidden
 $('showClock').textContent=$('clockPanel').hidden?'展开诊断图':'收起诊断图';drawClock()
}
load('syncLoad','syncFile',clock=>apply({...data.source,clock,settings:settings()}))
$('syncSave').onclick=safe(()=>download('sync',data.clock.config))
$('clockLoad').onclick=()=>$('clockFile').click()
$('clockFile').onchange=safe(async()=>{
 const f=$('clockFile').files[0];$('clockFile').value=''
 if(!f)return
 const d=prepare(SimAudit.readClock(await SimAudit.file(f),settings()))
 $('clockPanel').hidden=false;commit(d)
 $('feedback').textContent='校时报告复算一致'
})
$('clockSave').onclick=safe(()=>download('clock',{...data.clock,source:'simulation'}))
$('clockSvg').onclick=safe(()=>saveText('clock.svg','image/svg+xml',clockPlot(data.clock)))
apply(Fixtures.kit)
compare()
})()
