import {checkpoint,resume,continuation,replayAt} from './recovery.mjs'
import {money,amount,items,issues,englishFile,paper} from './estimate.mjs'
import {backup,actions,statusNames,titles,findOrders,sampleInput,editable} from './ledger.mjs'
import {pricing,stages} from './status.mjs'
import {reconcile,proposal,inspect,reasons,readEstimate} from './compare.mjs'
import {billForm,actualFrom,handover,evidenceOf} from './case.mjs'
import {slip,versionTable,changes} from './slip.mjs'
import * as flow from './workflow.mjs'
import {emptyBooks,verifyReceipt} from './accounts.mjs'
import {showBooks,breakdown} from './books.mjs'
import {byteLimit,localRecord,extendLedger,checkWorkbook} from './local-book.mjs'
import {protect,readLocal} from './registry.mjs'
let busy=false
const warning=()=>flow.missingEvidence(w)?'<p class="error" role="alert">'+flow.evidenceMessage+'</p>':''
let books=emptyBooks()
const hasData=()=>!!(w.book.orders.length||books.history.length||books.cash.length)
const $=id=>document.getElementById(id)
const labels=['估价','工单','结算','售后','排班','历史收支']
let w=flow.workspace(),tab=0,f=flow.fieldsFor(sampleInput()),origin=null,editing=false,english=0,html=null
const order=()=>w.book.orders[w.selected-101],meta=()=>w.links[w.selected-101]
const moneyRange=p=>p?amount(p):'待定 / TBD'
const btn=(id,label,primary=false)=>`<button id="${id}" class="${primary?'primary':''}">${label}</button>`
const row=(...a)=>'<div class="row">'+a.join('')+'</div>'
const line=(a,b)=>`<div class="line"><span>${a}</span><b>${b}</b></div>`
const input=(k,l,v='')=>`<label>${l}<input autocomplete="off" id="${k}" inputmode="decimal" value="${v}"></label>`
const select=(k,l,obj,v)=>`<label>${l}<select id="${k}">${Object.entries(obj).map(([key,name])=>`<option value="${key}" ${key===v?'selected':''}>${name}</option>`).join('')}</select></label>`
const grid=(a,b)=>$('panel').innerHTML=`<div class="grid"><article>${a}</article><article>${b}</article></div>`
function msg(s='',error=false){$('notice').textContent=s;$('notice').className=error?'error':''}
function fail(e){msg(e.messages?.[0]||e.message,true);$('notice').scrollIntoView({block:'nearest'})}
function on(id,fn,key='onclick'){if($(id))$(id)[key]=async event=>{
  if(busy)return
  busy=true
  try{msg();await fn(event)}catch(e){fail(e)}finally{busy=false;localState()}
}}
function download(name,data,cap=262144){
  const blob=new Blob([typeof data==='string'?data:JSON.stringify(data)],{type:name.endsWith('.html')?'text/html':name.endsWith('.csv')?'text/csv':'application/json'})
  if(blob.size>cap)throw Error('文件超出上限 / File too large')
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function print(content){$('print').innerHTML=content;window.print()}
function draw(next=tab){
  $('print').replaceChildren()
  tab=next
  $('tabs').innerHTML=labels.map((l,i)=>btn('t'+i,l)).join('')
  $('t'+tab).setAttribute('aria-current','true')
  labels.forEach((_,i)=>on('t'+i,()=>draw(i)))
  if(!order()&&[1,2,3].includes(tab)){
    grid('<h2>先建立一张工单</h2>'+row(btn('start','返回估价',true),btn('demoBill','结算样例')),'<h2>导入已有记录</h2><p>选择匿名工作簿或原台账。结算样例包含改价、二次授权及待定订单。</p>')
    on('start',()=>draw(0));on('demoBill',loadDemo);return
  }
  ;[quote,ticket,billing,service,routes,journal][tab]()
}
function journal(){
  showBooks({$,on,btn,row,w,data:books,lang:english,msg,
    save:(file,content)=>download(file,content,file.endsWith('.html')?2097152:1048576),
    apply:async(next,replace)=>{
      if(replace){
        w=await protect(next.w,'import',w);pointer=null;editing=false;html=null;origin=null;f=flow.fieldsFor(order()?.input??sampleInput())
      }
      books=next.data;english=next.lang;draw(5)
    },
    openTicket:id=>{w.selected=id;editing=false;origin=null;html=null;f=flow.fieldsFor(order().input);draw(2)}
  })
}
async function loadDemo(){
  if(hasData()&&!confirm('替换全部工单和收支？请先导出双语存档。'))return
  w=await protect(flow.sample(),'demo');pointer=null;books=emptyBooks();editing=false;html=null;origin=null;f=flow.fieldsFor(order().input);draw(2)
}
function newQuote(data,src=null){
  f=data;origin=src;editing=false;draw(0)
}
function quote(){
  const issueOptions=Object.fromEntries(Object.entries(issues).map(([k,v])=>[k,v[english]]))
  const l=(cn,en)=>english?en:cn
  const choices=(origin||!f.issue)?{'':l('请选择症状','Choose a symptom'),...issueOptions}:issueOptions
  const fields=[
    select('issue',l('故障类型 · 必选','Symptom · required'),choices,f.issue),
    select('visit',l('服务方式','Visit'),{onsite:l('上门','On-site'),dropoff:l('送修','Drop-off')},f.visit),
    input('hoursLow',l('最少工时','Min hours'),f.hoursLow),input('hoursHigh',l('最多工时','Max hours'),f.hoursHigh),
    input('hourly',l('时薪 · USD','USD / hour'),f.hourly),input('miles',l('单程英里','Miles'),f.miles),
    select('parts',l('配件','Parts'),{known:l('已知范围','Known'),unknown:l('待定','Pending'),none:l('无需配件','None')},f.parts),
    input('fee',l('检测费','Diagnostics'),f.fee),input('partLow',l('配件下限','Min parts'),f.partLow),input('partHigh',l('配件上限','Max parts'),f.partHigh),
    input('dispatch',l('上门起步费','Dispatch'),f.dispatch),input('perMile',l('每英里','USD / mile'),f.perMile)]
  grid(`<h2>${editing?'修改 IRV-'+w.selected:l('接收验机与估价','New estimate')}</h2>`+
    row(btn('intake','验机样例'),btn('known','标准估单'),btn('pending','配件待定'),btn('lang',english?'中文':'English'))+
    (origin?`<div class="tint">${origin.caseId} · ${origin.findings.join(' / ')||'无发现项'}<br>${origin.parts.map(p=>p.sku+' × '+p.quantity+' @ '+money(p.unitCents)).join('，')||'未提供配件'}<br>${l('请根据实际症状选择类别。若没有匹配项，请暂停报价。','Select a matching symptom. If none fits, stop here.')} ${btn('handoff','导出交接')}</div>`:'')+
    '<p class="note">'+l('交接配件合计上限 $99,999.00，空清单按待定处理。','Intake parts limit $99,999.00. An empty list means pending.')+'</p>'+
    '<div class="form">'+fields.join('')+'</div>'+btn('defaults',l('恢复标准费率','Standard rates')),
    '<small>BENCHSIDE　 /　 ESTIMATE</small><div id="summary" aria-live="polite"></div>'+row(btn('create',editing?'保存新版本':l('建单并查看进度 →','Open repair timeline →'),true))+
    row(btn('json','估单 JSON'),btn('english','英文 HTML'),btn('printQuote','打印估单'))+
    '<p class="note">建单须使用标准检测费及交通单价。自定义费用可单独导出。所有金额均为演示值。</p>'+row(btn('demoBill','载入结算样例')))
  $('issue').required=true
  function preview(){
    $('print').replaceChildren()
    const pending=!f.issue
    for(const k of ['fee','hoursLow','hoursHigh','defaults'])$(k).disabled=pending
    for(const k of ['json','english','printQuote','create'])$(k).disabled=true
    $('issue').classList.toggle('needs-choice',pending)
    for(const k of ['partLow','partHigh'])$(k).disabled=f.parts!=='known'
    for(const k of ['miles','dispatch','perMile'])$(k).disabled=f.visit!=='onsite'
    if(pending){
      $('summary').innerHTML='<h3>'+l('等待选择症状','Symptom required')+'</h3><p>'+l('仅列出交接配件。选择症状后再计算检测费、建议工时和总额。','Only intake parts are shown. Select a symptom to calculate diagnostics, hours and total.')+'</p>'
      if(origin){
        const {cents}=flow.intake(origin)
        $('summary').innerHTML+=line(l('交接配件参考价','Intake parts reference'),cents===null?l('待定','TBD'):money(cents))
      }
      return
    }
    try{
      const {q,standard}=flow.estimate(f)
      for(const k of ['json','english','printQuote'])$(k).disabled=false
      $('create').disabled=!standard
      $('summary').innerHTML=`<div class="metric">${q.total?l('估价范围','Estimated total'):l('已知小计 · 总价待定','Subtotal · final TBD')}<strong>${amount(q.total??q.subtotal)}</strong></div>`+
        items(q,english).map(([name,detail,sum])=>line(name+'<em>'+detail+'</em>',sum)).join('')+
        (standard?'':'<p class="error">自定义费率仅供导出估单。</p>')
    }catch(e){$('summary').textContent=e.messages?.[0]||e.message}
  }
  for(const k of Object.keys(f))on(k,()=>{
    f[k]=$(k).value
    if(k==='issue'){
      f=flow.chooseIssue(f,f.issue)
      for(const name of ['fee','hoursLow','hoursHigh'])$(name).value=f[name]
    }
    preview()
  },'oninput')
  $('issue').onchange=()=>{if(f.issue!==$('issue').value)$('issue').oninput()}
  on('defaults',()=>{Object.assign(f,{fee:String(issues[f.issue][2]),dispatch:'15',perMile:'2'});quote()})
  on('known',()=>newQuote(flow.fieldsFor(sampleInput())))
  on('pending',()=>newQuote(flow.fieldsFor(sampleInput(false))))
  on('intake',()=>newQuote(flow.fieldsFor(flow.intake(flow.demo).input),flow.demo))
  on('handoff',()=>download('intake.json',origin))
  on('demoBill',loadDemo)
  on('lang',()=>{english=1-english;quote()})
  on('create',()=>{
    if(editing){
      const {input,standard}=flow.estimate(f)
      if(!standard)throw Error('修改报价须恢复标准检测及交通费率')
      w=flow.transact(w,'revise',input)
    }else w=flow.create(w,f,origin)
    html=null;editing=false;origin=null;draw(1)
  })
  on('json',()=>download('quote.json',flow.quoteFile(f)))
  on('english',()=>download('estimate.html',englishFile(flow.estimate(f).q)))
  on('printQuote',()=>print(paper(flow.estimate(f).q)))
  preview()
}
function ticket(){
  const o=order(),p=pricing(o)
  const enStage=['Received','Diagnose','Review','Repair','Ready','Pickup']
  const enAction={diagnose:'Diagnose',review:'Review estimate',approve:'Approve transfer',withdraw:'Withdraw approval',decline:'Decline extra',complete:'Complete repair',collect:'Collect'}
  const steps='<div id="steps">'+stages.map((s,i)=>`<span class="${i<=stages.indexOf(o.stage)?'done':''}">${english?enStage[i]:statusNames[s]}</span>`).join('')+'</div>'
  const t=inspect(backup(w.book),o.id)
  grid(`<small>IRV-${o.id}　/　V${o.versions.length}　·　${meta().origin?.caseId??'模拟单'}</small><h2>${issues[o.input.issue][english]} · ${english?enStage[stages.indexOf(o.stage)]:statusNames[o.stage]}</h2>`+warning()+steps+
    `<div class="metric">${o.decision==='approve'?(english?'Added ':'含追加 ')+money(p.added):o.decision==='decline'?(english?'Extra declined':'已拒绝追加'):(english?'Estimate':'当前报价')}<strong>${moneyRange(p.total)}</strong></div>`+
    (o.stage==='approval'?p.total?line(english?'Approve +0.5 h':'同意迁移 +0.5 h',amount(p.approved))+line(english?'Decline':'拒绝追加',amount(p.declined)):'<p class="error">配件待定，修改报价后才能选择。</p>':'')+
    row(...actions(o).map((a,i)=>btn(a,english?enAction[a]:titles[a],i===0)),editable(o)?btn('edit','修改报价'):'',btn('bill','核对结算'),btn('after','售后复测'),btn('language',english?'中文':'English'),btn('restart','从收机重试 · 新单'))+
    '<h3>版本与授权</h3><div class="scroll">'+versionTable(t)+'</div>'+changes(t,0)+
    (editable(o)&&o.versions.length>1?row(select('ver','恢复基础报价',Object.fromEntries(o.versions.map((v,i)=>[i+1,'V'+(i+1)+' · '+moneyRange(v.quote.total)])),1),btn('restore','恢复为新版本')):'')+
    '<h3>工单记录</h3>'+o.history.map(h=>line('#'+h.event.seq+' '+titles[h.event.action],moneyRange(h.price.total))).join(''),
    '<h2>工单台账 · '+w.book.orders.length+'</h2><div class="form">'+select('filter','筛选状态',{'':'全部',...statusNames},'')+'<label>编号或故障<input id="search"></label></div><div id="list"></div>'+row(btn('new','新增工单'),btn('ledger','仅导出台账 · 不含结算'),btn('toBooks','历史收支 / 存档'))+historyPanel())
  on('replay',inspectPast)
  $('eventSeq').oninput=()=>$('snapshot').replaceChildren()
  function list(){
    const entries=findOrders(w.book,$('filter').value,$('search').value)
    $('list').innerHTML=entries.map(x=>line(btn('o'+x.id,'IRV-'+x.id,x.id===o.id)+'<small>'+issues[x.input.issue][english]+' · V'+x.versions.length+'</small>',statusNames[x.stage])).join('')||'无匹配工单'
    for(const x of entries)on('o'+x.id,()=>{w.selected=x.id;if(editing){editing=false;origin=null;f=flow.fieldsFor(order().input)}html=null;ticket()})
  }
  on('language',()=>{english=1-english;ticket()})
  on('restart',()=>{w=flow.create(w,flow.fieldsFor(o.versions[0].input));html=null;if(editing){editing=false;origin=null;f=flow.fieldsFor(order().input)}ticket();msg('已按首版估价另建工单，原记录保留。')})
  on('filter',list,'onchange');on('search',list,'oninput');list()
  on('edit',()=>{f=flow.fieldsFor(o.input);editing=true;origin=meta().origin;draw(0)})
  on('restore',()=>{w=flow.transact(w,'restore',Number($('ver').value));ticket()})
  on('bill',()=>draw(2));on('after',()=>draw(3))
  on('ledger',()=>download('ledger.json',backup(w.book),byteLimit))
  on('toBooks',()=>draw(5))
  on('new',()=>newQuote(flow.fieldsFor(sampleInput())))
  for(const a of actions(o))on(a,()=>{w=flow.transact(w,a);ticket()})
}
function billing(){
  const o=order(),text=backup(w.book),t=inspect(text,o.id,html),v=meta().actual??proposal(text,o.id)
  const keys={hours:'实际工时 h',parts:'配件费 USD',extra:'追加费 USD',total:'申报总额 USD'}
  grid('<h2>IRV-'+o.id+' · 结算核对</h2>'+warning()+'<div class="scroll">'+versionTable(t)+'</div>'+changes(t,html?-1:0)+(html?row(btn('clear','移除参考估单')):'')+
    (v?'<div class="form">'+Object.entries(keys).map(([k,label])=>input(k,label,billForm(v)[k])).join('')+'</div>'+row(btn('mid','取区间中点'),btn('confirm','确认模拟结算',true)):'<p>配件待定，请先改价。</p>')+row(btn('back','返回工单'),btn('toBooks','历史收支 / 存档')),
    '<div id="check"></div>')
  on('clear',()=>{html=null;billing()})
  on('back',()=>draw(1));on('toBooks',()=>draw(5))
  if(!v){$('check').textContent='暂无可核对金额。请回工单补齐配件报价。';return}
  function actual(){return actualFrom(Object.fromEntries(Object.keys(keys).map(k=>[k,$(k).value])),v.version)}
  function review(){
    $('check').replaceChildren()
    $('confirm').disabled=true
    const claim=actual(),report=reconcile(text,o.id,claim,html)
    $('confirm').disabled=flow.missingEvidence(w)||!report.ok||!!meta().actual
    $('check').innerHTML='<h2>重算 '+(report.result.calculated===null?'待定':money(report.result.calculated))+'</h2>'+
      (report.ok?flow.missingEvidence(w)?'<p>仅供核对 / Review only</p>':'<p class="tint">'+(meta().actual?'已确认 · 金额锁定':'逐项核对通过')+'</p>'+slip(report.result):'<p class="error">'+report.blocks.map(k=>reasons[k]).join(' ')+'</p>')+
      breakdown(o,report,claim)+(meta().actual?row(btn('receipt','结算 JSON'),btn('printSlip','双语打印'),btn('settlement','双语结算 HTML · 含全簿')):'')
    on('receipt',()=>download('receipt.json',{format:'benchside-settlement/1',...report.result}))
    on('settlement',()=>savePoint(true))
    on('printSlip',()=>print(slip(report.result)))
  }
  for(const k of Object.keys(keys)){on(k,review,'oninput');$(k).disabled=!!meta().actual}
  on('mid',billing)
  on('confirm',async()=>{w=await protect(flow.confirmBill(w,actual(),html),'confirm',null,null,localGuard());billing()})
  review()
}
function service(){
  const t=meta(),minutes=(t.tests.at(-1)?.minutes??0)+60
  grid('<h2>IRV-'+order().id+' · 售后复测</h2><p>维修中、完工或取机后可登记。输入逗号分隔的正整数，不读取设备。</p>'+
    input('minutes','距首次测试的累计分钟',minutes)+
    '<div class="form">'+input('a','R23 多核 · 前','101,102,105')+input('b','R23 多核 · 后','110,112,111')+input('c','Time Spy · 前','')+input('d','Time Spy · 后','')+'</div>'+row(btn('record','登记对照',true),btn('again','按本单另开估单')),
    '<h2>交接记录</h2>'+(t.origin?line(t.origin.caseId,t.origin.findings.join(' / ')):'<p>无验机来源</p>')+
    t.tests.map(e=>'<h3>+'+e.minutes+' min</h3>'+handover(e).filter(x=>x.counts.some(Boolean)).map(x=>line(x.id+' · '+x.medians.map(m=>m??'缺测').join(' → '),x.delta===null?'样本不足':'Δ '+x.delta)).join('')).join('')+
    '<p class="note">比较中位数变化，不能据此推断维修因果。工作簿包含全部原始分数。</p>')
  on('record',()=>{w=flow.recordTest(w,evidenceOf(Object.fromEntries(['minutes','a','b','c','d'].map(k=>[k,$(k).value]))));service()})
  on('again',()=>newQuote(flow.fieldsFor(order().input)))
}
function routes(){
  grid('<h2>安排上门与店内维修</h2><p>子页为独立演示。跳转前请导出工作簿。先导出台账，依次在子页以文件传递上门方案、资源班表和单日方案。</p>'+row(btn('send','导出当前台账'))+
   [['route','上门路线','时间窗、路线矩阵、取消重排'],['bench','工位与设备','联合预约、封锁与候补'],['day','单日核对','台账 + 上门方案 + 班表'],['proof','最优性对照','比较路线与确认冲突'],['dispatch','派工与回写','选择、验证并导出排班样例']].map(([path,name,desc])=>line(`<a href="./${path}/" data-no-swup>${name} ↗</a>`,desc)).join(''),
   '<h2>为什么有的工单排不进？</h2><p>同一人不能同时在途和占用店内时段。先排除取消单，再核对工位和资源。路线矩阵需手填，空值代表禁行。</p><p>单日精确比较最多 12 张有效工单，超限请使用派工页的启发式方案。未排入并不证明无解。</p>')
  on('send',()=>{if(!order())throw Error('请先建单');download('ledger.json',backup(w.book),byteLimit)})
}
let pointer=null
async function savePoint(printable){
  const item=await checkpoint(w,books,english,printable)
  await protect(w,'confirm',null,{...item,previous:pointer},localGuard())
  pointer=item.revision
  download(printable?'settlement.html':'resume.json',item.content,2097152)
  msg('已生成全簿断点 · '+w.book.events.length+' 项事件。请保留最新文件。')
}
on('checkpoint',()=>savePoint(false))
on('resume',async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  if(file.size>2097152)throw Error('断点超过 2 MiB')
  const next=await resume(new TextDecoder('utf8',{fatal:true}).decode(await file.arrayBuffer()))
  const count=continuation(w,books,next)
  w=await protect(next.w,'import',w,{...next,previous:pointer})
  pointer=next.revision
  books=next.data;english=next.lang;editing=false;html=null;origin=null;f=flow.fieldsFor(order().input)
  draw(w.links[w.selected-101].actual?2:1)
  msg('已核验并续接 '+count+' 项事件 · 全簿 '+w.book.events.length+' 项。历史文件不授予首次结算权限。')
},'onchange')
function historyPanel(){
  const n=w.book.events.length
  return '<h3>事件回看 · 全簿 '+n+' 项</h3>'+row(input('eventSeq','截至事件 #',n),btn('replay','回放至此'))+'<div id="snapshot" role="status"></div><p class="note">只读快照，不撤销后续操作。保存断点可在刷新后续接全簿。</p>'
}
function inspectPast(){
  $('snapshot').replaceChildren()
  if(!/^[1-9]\d{0,3}$/.test($('eventSeq').value))throw Error('请输入有效的正整数事件序号')
  const past=replayAt(w.book,Number($('eventSeq').value))
  const event=past.events.at(-1)
  const target=past.orders[event.id-101]
  $('snapshot').innerHTML='<strong>#'+event.seq+' · IRV-'+event.id+' · '+titles[event.action]+'</strong>'+
    line(statusNames[target.stage]+' · V'+target.versions.length,moneyRange(pricing(target).total))+
    line('当时工单数',past.orders.length)+line('事件时间 UTC',new Date(event.at).toISOString())
}
on('save',()=>{if(!order())throw Error('请先建单，独立估单请用估单 JSON');download('workshop.json',flow.archive(w))})
on('file',async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  if(file.size>byteLimit)throw Error('文件超过 2 MB')
  let text
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
  catch{throw Error('文件无法读取，请使用 UTF-8')}
  if(!/\.html$/i.test(file.name)){
    let kind
    try{kind=JSON.parse(text)?.format}catch{throw Error('JSON 格式错误，当前记录未更改')}
    if(kind==='benchside-ledger/1'){
      const next=extendLedger(w,text)
      const count=next.book.events.length-w.book.events.length
      w=await protect(next,'import',w)
      editing=false;html=null;origin=null;f=flow.fieldsFor(order().input);draw(1)
      msg('已追加 '+count+' 项事件，保留原有收支。历史台账不授予结算权限。')
      return
    }
  }
  if(file.size>262144)throw Error('文件超过 256 KiB')
  if(/\.html$/i.test(file.name)){
    if(!order())throw Error('请先选择核对工单')
    readEstimate(text);html=text;draw(2);return
  }
  if(JSON.parse(text).format==='benchside-settlement/1'){
    const verified=verifyReceipt(w,text)
    if(!w.links[verified.id-101].actual&&!confirm('已逐项核对。是否在本工作簿锁定 IRV-'+verified.id+' 的结算？'))return
    w=await protect(flow.confirmBill({...w,selected:verified.id},verified.actual),'confirm',null,null,localGuard())
    html=null;editing=false;origin=null;f=flow.fieldsFor(order().input);draw(2)
    msg('结算与版本及授权一致。重复导入不会重复确认。');return
  }
  const x=flow.readFileData(text)
  if(x.w){
    checkWorkbook(w,books,x.w)
    if(hasData()&&!confirm('替换全部工单和收支？如需保留，请先导出双语档案。'))return
    w=await protect(x.w,'import',w);pointer=null;books=emptyBooks();editing=false;origin=null;html=null;f=flow.fieldsFor(order().input);draw(1)
    msg('已逐条回放并重算。'+(flow.missingEvidence(w)?'缺少结算证据，仅供核对。':'结算明细已锁定。'))
  }else{
    newQuote(x.f,x.origin)
    msg(x.origin?'已载入匿名交接。请选择症状，验机发现不会自动决定报价。':'已载入参考报价，请核对后建单。不会转移旧授权。')
  }
},'onchange')
let saved=null,baseline=null,storageReady=false
const identity=()=>[w.book,w.links,w.selected,books,english]
const sameView=()=>baseline&&identity().every((x,i)=>x===baseline[i])
const localGuard=()=>saved?{expected:saved.stamp}:null
function localState(){
  $('saveLocal').disabled=!storageReady||!order()
  $('openLocal').disabled=!storageReady||!saved
  $('autoOpen').disabled=!storageReady
  const pending=hasData()&&(!sameView()||$('autoOpen').checked!==saved?.auto)
  const info=!storageReady?'存储不可用':saved?
    '第 '+saved.generation+' 版 · '+saved.w.book.orders.length+' 单 / '+saved.w.book.events.length+' 项事件':'尚无副本'
  $('localStatus').textContent=info+(pending?' · 当前未保存':sameView()?' · 已保存':'')
}
async function openStored(next){
  const copy=await resume(next.content)
  await protect(copy.w,'import',w,null,{expected:next.stamp})
  saved=next
  w=copy.w;books=copy.data;english=copy.lang;pointer=copy.revision
  editing=false;origin=null;html=null;f=flow.fieldsFor(order().input)
  $('autoOpen').checked=next.auto
  baseline=identity()
  draw(1)
  msg('已恢复本机第 '+next.generation+' 版 · 选中 IRV-'+w.selected+'。历史记录不授予首次结算权限。')
}
on('openLocal',async()=>{
  const next=await readLocal()
  if(!next)throw Error('未找到本机副本')
  if(hasData()&&!sameView()&&!confirm('载入本机副本将替换当前未保存内容。请先导出工作簿和收支。继续吗？'))return
  await openStored(next)
})
on('saveLocal',async()=>{
  const {verified,record}=await localRecord(w,books,english,$('autoOpen').checked,saved)
  if(saved&&saved.key!==verified.key&&!confirm('当前台账与本机副本不同。保存会替换本机副本，请先另存原档。继续吗？'))return
  await protect(w,'confirm',null,{key:verified.key,revision:verified.revision,previous:pointer},
    {expected:saved?.stamp??null,record})
  saved=verified;pointer=verified.revision;baseline=identity()
  msg('已保存到本机。'+(saved.auto?'刷新后恢复本版。':'刷新后请点“打开本机”。')+' 继续修改后请再次保存。')
})
$('autoOpen').onchange=localState
async function startDesk(){
  busy=true
  try{
    saved=await readLocal()
    storageReady=true
    $('autoOpen').checked=!!saved?.auto
    if(saved?.auto)await openStored(saved)
    else draw()
  }catch(e){
    draw()
    fail(e)
  }finally{busy=false;localState()}
}
startDesk()
