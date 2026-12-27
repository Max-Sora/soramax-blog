import {setupTools} from './tools.mjs'
import {snapshot,restore as readPair,solve} from './replay.mjs'
import {crossover} from './crossover.mjs'
import {selectStrategy,example,parseRows,compute,review,serialize,restore,choose,inspect,moved,documentAt} from './workflow.mjs'
import {createStage,PAD,clockName} from './stage.mjs'

const $=id=>document.getElementById(id)
const put=(id,t)=>$(id).textContent=t
const num=v=>v.toLocaleString('zh-CN',{maximumFractionDigits:2})
const sign=v=>(v>0?'+':'')+num(v)
const buttons=[...document.querySelectorAll('[data-tab]')]
const set=(id,v)=>$(id).value=v
const val=id=>$(id).value
const err=e=>e instanceof SyntaxError?'JSON 格式错误，请检查括号和逗号。':e.message
let run,unlocked,match,tab,kit,ticket,diff,origin='rank',request=0,lessonToken=0
let pairToken=0,activeReport
const tools=setupTools({$,put,num,sign,table,save,err,kit:()=>kit.snapshot(),course:()=>kit.exportCourse()})
let viewed=new Set()
const holdKey=()=>JSON.stringify(run.input.samples.slice(run.training.n))
function metric(id,...entries){
  $(id).replaceChildren(...entries.map(([k,v])=>{
    const d=document.createElement('div'),s=document.createElement('span'),b=document.createElement('b')
    s.textContent=k;b.textContent=v;d.append(s,b);return d
  }))
}
function table(id,head,rows){
  const t=document.createElement('table'),wrap=document.createElement('div')
  wrap.className='scroll';wrap.tabIndex=0
  const h=t.createTHead().insertRow()
  for(const k of head){const th=document.createElement('th');th.textContent=k;h.append(th)}
  const body=t.createTBody()
  for(const values of rows){
    const r=body.insertRow()
    for(const value of values)r.insertCell().append(value)
  }
  wrap.append(t);$(id).replaceChildren(wrap)
}
function button(title,fn){
  const b=document.createElement('button');b.textContent=title;b.onclick=fn;return b
}
function save(name,body,type='application/json'){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(body instanceof Blob?body:new Blob([body],{type}))
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function plot(){
  const {n,delay,jitter}=run.training
  const data=run.input.samples,w=Math.max(275,$('plot').clientWidth),left=39,right=w-14
  const x=i=>left+(right-left)*(i+.5)/data.length
  const cut=x(n-.5),min=delay-jitter-1,max=delay+jitter+1
  const y=v=>227-190*(v-min)/(max-min)
  const parts=[`<svg class="chart" viewBox="0 0 ${w} 264" role="img" aria-label="训练样本偏移与拟合范围，留出行隐藏">
    <rect class="band" x="${left}" y="${y(max-1)}" width="${cut-left}" height="${y(min+1)-y(max-1)}"/>
    <rect class="hold" x="${cut}" y="28" width="${right-cut}" height="205"/>
    <text x="${left}" y="17">偏移 ms</text><text class="orange" text-anchor="end" x="${right}" y="17">留出 ${data.length-n} 行</text>`]
  const levels=[...new Set([min,delay-jitter,delay,delay+jitter,max])]
  let last=-Infinity
  for(const v of levels.reverse()){
    if(y(v)-last<15 && v!==delay)continue
    last=y(v)
    parts.push(`<path class="${v===delay?'mean':'line'}" d="M${left} ${y(v)} H${cut}" stroke-dasharray="4 4"/><text text-anchor="end" x="34" y="${y(v)+4}">${v}</text>`)
  }
  for(let i=0;i<n;i++){
    const row=data[i],cx=x(i)
    parts.push(`<path class="line" stroke-width="2" d="M${cx} ${y(Math.min(...row))}V${y(Math.max(...row))}"/>`)
    row.forEach((v,j)=>{
      const px=cx+(j-(row.length-1)/2)*Math.min(9,(right-left)/data.length/row.length)
      const shape=j%2?`<rect class="orange" x="${px-3.5}" y="${y(v)-3.5}" width="7" height="7" rx="1"/>`:
        `<circle class="ink" cx="${px}" cy="${y(v)}" r="4"/>`
      parts.push(`<g><title>第 ${i+1} 行 · 步骤 ${j+1} · ${v} ms</title>${shape}</g>`)
    })
  }
  for(let i=0;i<data.length;i+=Math.ceil(data.length/(w/35)))parts.push(`<text x="${x(i)}" y="252" text-anchor="middle">${i+1}</text>`)
  $('plot').innerHTML=parts.join('')+'</svg>'
  $('legend').innerHTML='<span class="ok">● 奇数步</span><span class="bad">■ 偶数步</span><span>虚线为中心 · 横轴为试验行号</span>'
}
function go(id){
  tab=id
  for(const b of buttons){
    const active=b.dataset.tab===id
    b.setAttribute('aria-pressed',String(active));$(b.dataset.tab).hidden=!active
  }
  if(id==='fit')plot()
  if(id==='lab')drawTime()
  window.scrollTo(0,0)
}
buttons.forEach(b=>b.onclick=()=>go(b.dataset.tab))
function commit(next,reveal=false){
  request++
  run=next;unlocked=false
  const {training:t,input:i,report:r,nominal,best}=run
  put('status','')
  set('mode',r.input.timing.mode)
  const kind=r.input.timing.mode==='shared'?'全程同步':'各步独立'
  put('timingLabel',kind)
  tools.reset(i.space)
  put('pairMsg','')
  for(const k of ['method','hold','margin'])set(k,i[k])
  put('size',t.n+' 行训练 · '+i.hold+' 行留出')
  metric('metrics',['拟合延迟',sign(t.delay)+' ms'],['抖动半宽','±'+t.jitter+' ms'],['原始 MAE',num(t.rawMAE)+' ms'],['拟合 MAE',num(t.mae)+' ms'])
  put('fitNote','仅用前 '+t.n+' 行，共 '+t.n*i.space.actions.length+' 个偏移。按'+kind+'、整数均匀抖动估算，范围 ['+(t.delay-t.jitter)+', '+(t.delay+t.jitter)+'] ms。')
  put('decision',r.combinations+' 个组合中，名义首位 #'+nominal+'，保底首位 #'+best+'。预计保底 '+num(r.rows[best].worst)+' 分。')
  resumeFit()
  const s=run.stability,q=run.benchmark
  put('probs',s.distribution.map(b=>b.count+' 击 '+num(100*b.probability)+'%').join('　'))
  table('sensitive',['步骤','命中变化概率','期望损失','期望新增','可提前 / 推迟 ms'],
    s.steps.map(v=>[v.id,num(v.change*100)+'%',num(v.loss),num(v.gain),v.margin.early+' / '+v.margin.late]))
  put('bench','静态单位分穷举 '+q.all+' 次，安全剪枝跳过 '+q.skipped+' 项，实算 '+q.evaluated+' 次。前 '+q.top.length+' 名与穷举逐项一致。稳健排名重新分析全部组合。')
  table('top',['组合','各维合计','单位分'],q.top.map(v=>['#'+v.index,v.stats.join(' / '),v.score]))
  describeStrategy()
  $('review').hidden=true;$('reveal').hidden=false
  const picked=run.strategy?.b??best
  lab(run.prediction,documentAt(r,picked,r.rows[picked].worstOffsets),'锁定预测与对应最差情形','rank',false)
  if(reveal){revealRows();describeStrategy()}
  go(reveal?'blind':'fit')
}
function describeStrategy(){
  const {strategy:s,training:t,best,predicted,input}=run
  $('selectB').disabled=unlocked||activeReport!==run.report
  put('frozen',s?'已选 B #'+s.b+'，对照 A #'+s.a+'，预测偏移 '+s.offsets.join(' / ')+' ms。':'默认按保底首位 #'+best+' 和拟合中心预测。')
  put('blindNote',$('frozen').textContent+' 每行预测 '+num(predicted)+' 分。末尾 '+input.hold+' 行未参与拟合。'+(viewed.has(holdKey())?'这批留出值已查看，复测仅作探索。':'揭示后不能更改已锁定的策略。'))
}
function resumeFit(){
  activate({report:run.report,...(run.strategy??{a:run.nominal,b:run.best})})
}
function activate({report:r,a,b,offsets}){
  const linked=JSON.stringify(r.input)===JSON.stringify(run.report.input)
  activeReport=linked?run.report:r
  put('modeTable','');put('modeSummary','')
  const {mode,jitter,delay}=r.input.timing
  set('reMode',mode);set('reDelay',delay);set('reWidth',jitter)
  $('sweep').max=Math.min(60000-Math.abs(delay),Math.max(12,jitter))
  set('sweep',jitter)
  put('timingLabel',(linked?'拟合 · ':'独立回放 · ')+(mode==='shared'?'全程同步':'各步独立')+' '+delay+' ± '+jitter+' ms')
  $('leaderDetails').hidden=$('staticDetails').hidden=!linked
  for(const [id,order] of [['a',r.nominal],['b',r.robust]]){
    $(id).replaceChildren(...order.map((v,j)=>new Option((j+1)+' · #'+v+(r.front.includes(v)?' ◆':''),v)))
  }
  setMatch(a,b,offsets)
  board()
  describeStrategy()
}
function board(){
  const r=activeReport
  put('rankNote',r.combinations+' 组 · 每组 '+r.scenariosPerCombination+' 种偏移 · ◆ 前沿 '+r.front.length+' 组 · 总变差上限 '+r.input.tvBps/100+'%')
  table('board',['保底序','方案','槽位选项','名义分','保底分','期望分','均值界'],r.robust.filter(i=>!$('front').checked||r.front.includes(i)).map(i=>{
    const v=r.rows[i]
    return [r.robust.indexOf(i)+1,'#'+i+(r.front.includes(i)?' ◆':''),v.choices.join(' / '),num(v.nominal),num(v.worst),num(v.mean),v.meanRange.map(num).join(' – ')]
  }))
}
function setMatch(a,b,offsets){
  pairToken++
  set('a',a);set('b',b)
  match=choose(activeReport,a,b)
  if(offsets)match.offsets=[...offsets]
  const v=inspect(match)
  $('lanes').replaceChildren(...v.lanes.map((_,i)=>{
    const d=document.createElement('div')
    d.className='lane'
    d.innerHTML=`<label>${activeReport.input.timing.mode==='shared'?'全程同步':'步骤 '+(i+1)}　<span></span><input type="range" min="${v.lo}" max="${v.hi}" aria-label="步骤 ${i+1} 偏移"></label><p></p>`
    d.querySelector('input').oninput=e=>{match=moved(match,i,e.target.valueAsNumber);drawMatch()}
    return d
  }))
  drawMatch()
}
function drawMatch(){
  pairToken++
  put('pairMsg','')
  const v=inspect(match)
  $('compare').disabled=match.offsets.some(n=>Math.abs(n)>4096)
  $('compare').title=$('compare').disabled?'当前偏移超出课程可转换范围 ±4096 ms':''
  metric('pairScore',['A 得分',num(v.current.left)],['B 得分',num(v.current.right)],['此刻 A − B',sign(v.current.gap)],['最差 A − B',sign(v.worst.gap)])
  v.lanes.forEach((lane,i)=>{
    const d=$('lanes').children[i]
    d.querySelector('input').value=lane.offset;d.querySelector('span').textContent=sign(lane.offset)+' ms'
    d.querySelector('p').textContent='固定其余步骤　'+lane.cells.map(c=>'['+c.start+', '+c.end+'] '+sign(c.gap)+' 分').join('　')
  })
  table('crossings',['组','步骤.击','命中 ms','进入 / 离开 ms','积分'],v.tracks.flatMap((hits,i)=>hits.map(h=>[i?'B':'A',(h.step+1)+'.'+(h.hit+1),h.at,h.enter+' / '+h.exit,h.inside?h.points:0])))
  table('thresholds',['偏移轨','区间 ms','A − B','低于名义分','分界事件'],v.lanes.flatMap((lane,i)=>lane.cells.map(c=>[i+1,c.start+' … '+c.end,c.gap,[c.lostA?'A':'',c.lostB?'B':''].join(' ')||'—',c.changes.join(' ')||'—'])))
  put('worst','A 相对 B 最差的首组区间（ms）　'+v.windows.map(pair=>'['+pair.join(', ')+']').join(' × '))
}
function revealRows(){
  unlocked=true;viewed.add(holdKey());$('selectB').disabled=true
  const r=review(run)
  $('review').hidden=false;$('reveal').hidden=true
  metric('errors',['偏移 MAE',num(r.maeMs)+' ms'],['偏移 RMSE',num(r.rmseMs)+' ms'],['积分 MAE',num(r.maePoints)],['整行覆盖',r.inside+' / '+r.rows.length])
  put('gain','偏移平均偏差 '+sign(r.biasMs)+' ms。相对参考方案 #'+r.reference+'，选定方案每行平均 '+sign(r.meanGain)+' 分。未校准的偏移 MAE 为 '+num(r.rawMAE)+' ms。')
  table('report',['留出行','误差分','复盘','观测偏移 ms','残差 ms','覆盖','预测','观测分','对照方案分'],r.rows.map((x,i)=>[
    x.row,sign(x.error),button('对照 '+x.row,()=>lab(run.prediction,documentAt(run.report,r.selected,x.offsets),'第 '+x.row+' 行 · 预测与观测','blind')),
    x.offsets.join(' / '),x.errors.join(' / '),x.inside?'是':'超出',num(x.predicted),num(x.score),num(x.nominalScore)]))
}
function lab(a,b,title,back,open=true){
  kit=createStage(a,b);origin=back
  put('labTitle',title)
  put('labNote','A 为基准，B 为对照。复盘分差统一按 B − A。时刻以原试验为零点，逐击和时间轴已对齐各自的原点。')
  refreshLab()
  if(open)go('lab')
}
function invalidate(){
  lessonToken++;ticket=null;kit.invalidate();$('confirm').disabled=true;put('delta','')
}
function refreshLab(){
  invalidate()
  set('clock','auto')
  put('currentClock','当前 B · '+clockName(kit.snapshot().zero))
  diff=kit.replay()
  const first=diff.rows[diff.first]
  metric('labMetrics',['A 积分',num(diff.left.total)],['B 积分',num(diff.right.total)],['最终 B − A',sign(diff.delta)],['首次变化',first?(first.at-PAD)+' ms':'无'])
  put('why','分差归因　'+Object.entries(diff.effects).filter(([,v])=>v!==0).map(([k,v])=>({time:'时刻',presence:'增缺',window:'窗口',points:'分值',trigger:'触发标记'}[k]||k)+' '+sign(v)).join('　')+(diff.delta===0?'　最终同分':'')+'。无事件键时按步骤和顺序推断。')
  table('events',['步骤','A / B 时刻 ms','积分差','变化','A / B 计入','对齐'],diff.rows.map((r,i)=>[button('#'+r.id+' · '+(r.left??r.right).n,()=>seek(diff.timeline.findIndex(t=>t.ms===r.at))),[r.left,r.right].map(h=>h?h.at-PAD:'—').join(' / '),sign(r.delta),r.tags.join('、')||'一致',[r.left?.credit??'—',r.right?.credit??'—'].join(' / '),r.method==='ambiguous'?'不唯一':'顺序']))
  $('seek').max=Math.max(0,diff.timeline.length-1)
  $('undo').disabled=!kit.canUndo()
  set('body','')
  seek(diff.firstGap===null?0:diff.timeline.findIndex(t=>t.ms===diff.firstGap))
}
function seek(i){
  set('seek',i)
  const t=diff.timeline[i]
  $('prev').disabled=i<=0;$('next').disabled=i>=diff.timeline.length-1
  put('frame',t?(t.ms-PAD)+' ms　A '+num(t.left)+' / B '+num(t.right)+'　分差 '+sign(t.gap)+'　待到齐 '+t.pendingPairs+' 对':'无事件')
  drawTime()
}
function drawTime(){
  if(tab!=='lab'||!diff)return
  const t=diff.timeline
  if(!t.length){put('timeline','');return}
  const w=Math.max(260,$('timeline').clientWidth),peak=Math.max(1,...t.map(v=>Math.abs(v.gap)))
  const x=i=>14+i*(w-28)/Math.max(1,t.length-1),y=v=>70-52*v/peak
  const i=Number(val('seek'))
  $('timeline').innerHTML=`<svg class="chart" viewBox="0 0 ${w} 140" aria-label="按事件次序的累计分差"><path class="line" d="M10 70H${w-10}"/><path class="mean" stroke-width="3" fill="none" d="M14 70 ${t.map((v,j)=>'H'+x(j)+'V'+y(v.gap)).join(' ')}"/><circle class="orange" cx="${x(i)}" cy="${y(t[i].gap)}" r="6"/></svg>`
}
$('fitForm').onsubmit=e=>{
  e.preventDefault()
  try{commit(compute({...run.input,format:'pulse-samples/2',mode:val('mode'),hold:+val('hold'),margin:+val('margin'),method:val('method')}))}
  catch(error){put('status',err(error)+'，仍保留上次结果。')}
}
$('fitForm').oninput=()=>put('status','参数未应用，结果仍为上次拟合。')
$('demo').onclick=()=>commit(compute(example))
$('crossDemo').onclick=()=>{commit(compute(crossover));go('rank');$('compareModes').click()}
$('compareModes').onclick=()=>{
  const rank=mode=>activeReport.input.timing.mode===mode?activeReport:
    solve({...activeReport.input,timing:{...activeReport.input.timing,mode}}).report
  const a=rank('independent'),b=rank('shared')
  put('modeSummary','同一组候选和时序范围，独立抖动首位 #'+a.robust[0]+'，同步首位 #'+b.robust[0]+'。同步时所有步骤必须同移，不能分别取最差偏移。')
  table('modeTable',['方案','独立保底','同步保底','独立最差偏移 ms','同步最差偏移 ms'],
    a.rows.map((r,i)=>['#'+i,num(r.worst),num(b.rows[i].worst),r.worstOffsets.join(' / '),b.rows[i].worstOffsets.join(' / ')]))
}
$('custom').onclick=()=>{
  viewed.add(holdKey())
  set('rows',run.input.samples.map(r=>r.join(', ')).join('\n'));set('split',run.input.hold)
  set('space',JSON.stringify(run.input.space,null,2));put('editError','');$('edit').showModal()
}
$('apply').onclick=()=>{
  try{
    const next=compute({...run.input,samples:parseRows(val('rows')),hold:+val('split'),space:JSON.parse(val('space'))})
    viewed.add(JSON.stringify(next.input.samples.slice(next.training.n)));commit(next);$('edit').close()
  }catch(e){put('editError',err(e))}
}
$('cancel').onclick=()=>$('edit').close()
$('saveInput').onclick=()=>{viewed.add(holdKey());save('samples.json',JSON.stringify(run.input,null,2))}
$('saveReview').onclick=()=>{if(unlocked)save('review.json',serialize(run))}
$('load').onchange=async()=>{
  const f=$('load').files[0];if(!f)return
  set('load','');const token=++request
  try{
    checkSize(f,131072)
    const data=restore(await f.text())
    if(token===request)commit(data.run,data.revealed)
  }catch(e){if(token===request)put('status',err(e)+'，实验未替换。')}
}
function checkSize(f,n){if(f.size>n)throw Error('文件过大')}
$('front').onchange=board
for(const key of ['a','b'])$(key).onchange=()=>setMatch(+val('a'),+val('b'))
$('leaders').onclick=()=>setMatch(activeReport.nominal[0],activeReport.robust[0])
$('regret').onclick=()=>setMatch(activeReport.nominal[0],activeReport.worstRegret.challenger)
$('center').onclick=()=>{match.offsets.fill(activeReport.input.timing.delay);drawMatch()}
$('bad').onclick=()=>{match.offsets=inspect(match).worst.offsets;drawMatch()}
$('compare').onclick=()=>lab(documentAt(activeReport,match.a,match.offsets),documentAt(activeReport,match.b,match.offsets),'方案 #'+match.a+' 与 #'+match.b,'rank')
$('goRank').onclick=()=>go('rank')
$('goBlind').onclick=()=>{if(!unlocked)describeStrategy();go('blind')}
$('selectB').onclick=()=>{
  if(unlocked||activeReport!==run.report)return
  run=selectStrategy(run,match)
  describeStrategy()
  put('pairMsg','已锁定当前方案。继续试演不会更改预测，揭示前可重新选择。')
}
$('savePair').onclick=()=>save('frontier.json',JSON.stringify(snapshot(match)))
$('saveRank').onclick=()=>save('ranking.json',JSON.stringify(activeReport))
$('loadPair').onchange=async()=>{
  const f=$('loadPair').files[0];if(!f)return
  const id=++pairToken;set('loadPair','')
  try{
    checkSize(f,524288)
    const text=await f.text()
    if(id!==pairToken)return
    activate(readPair(text))
    put('pairMsg','已复算并恢复试演。盲测策略未变。')
  }catch(e){if(id===pairToken)put('pairMsg',err(e)+'，试演未改变。')}
}
$('resume').onclick=resumeFit
$('retime').onclick=()=>{
  try{
    const timing={mode:val('reMode'),delay:$('reDelay').valueAsNumber,jitter:$('reWidth').valueAsNumber}
    activate(solve({...activeReport.input,timing}))
    put('pairMsg','已重排试演，留出策略未改动。')
  }catch(e){put('pairMsg',err(e)+'，仍保留原回放。')}
}
$('sweep').oninput=()=>set('reWidth',val('sweep'))
$('sweep').onchange=()=>$('retime').click()
$('backFit').onclick=()=>go('fit')
$('return').onclick=()=>go(origin)
$('reveal').onclick=()=>{if(!unlocked){describeStrategy();revealRows()}}
$('first').onclick=()=>seek(diff.first<0?0:diff.timeline.findIndex(t=>t.ms===diff.rows[diff.first].at))
$('prev').onclick=()=>seek(+val('seek')-1)
$('next').onclick=()=>seek(+val('seek')+1)
$('seek').oninput=()=>seek(+val('seek'))
$('body').oninput=invalidate
$('clock').onchange=invalidate
$('editB').onclick=()=>{invalidate();set('body',JSON.stringify(kit.snapshot().document,null,2))}
$('encode').onclick=()=>{invalidate();set('body',kit.snapshot().code);$('body').select()}
$('course').onclick=()=>save('course.json',JSON.stringify(kit.exportCourse(),null,2))
$('lesson').onchange=async()=>{
  const f=$('lesson').files[0];if(!f)return
  set('lesson','');set('clock','auto');invalidate();const token=lessonToken
  try{checkSize(f,98304);const s=await f.text();if(token===lessonToken){set('body',s);preview()}}
  catch(e){if(token===lessonToken)put('delta',err(e))}
}
function renderChanges(v){
  const root=$('delta'),d=v.diff
  const node=(tag,value,cl='')=>{
    const el=document.createElement(tag)
    el.className=cl;el.textContent=value;return el
  }
  root.append(node('h3','待确认 B · '+v.version+(v.version==='ZZR1'?' → ZZR2':'')),
    node('p','队员 '+d.members.length+' 位变化 · '+d.actions.length+' 步变化 · '+d.hits.length+' 击变化'),
    node('p','原点　'+d.zero.map(clockName).join(' → ')),
    node('p','窗口　'+d.window.join(' → ')),
    node('p','计入 '+d.count.join(' → ')+' 击　积分 '+d.points.map(num).join(' → ')+'（'+sign(d.delta)+'）'))
  if(val('clock')==='auto')root.append(node('small','请核对导入原点。若课程从较晚时刻开始，可指定原点重新预览。'))
  const rows=node('div','','changes')
  for(const [label,items] of [['队位',d.members],['动作 #',d.actions],['逐击 #',d.hits]]){
    for(const r of items){
      const row=node('div','','change')
      row.append(node('b',label+' '+r.id),node('span','原　'+r.before),node('span','新　'+r.after,'after'))
      rows.append(row)
    }
  }
  if(rows.children.length){
    rows.tabIndex=0
    root.append(rows,node('small','按动作编号与击次核对当前 B 和待导入 B。★ 为触发标记，— 为缺失。'))
  }
}
function failure(e){
  invalidate()
  put('delta',err(e)+'，已确认回放未变。')
}
function preview(){
  invalidate()
  try{
    const v=kit.preview(val('body'),val('clock'))
    renderChanges(v)
    ticket=v.ticket;$('confirm').disabled=false
  }catch(e){failure(e)}
}
$('preview').onclick=preview
$('confirm').onclick=()=>{
  try{kit.apply(ticket,val('body'),val('clock'))}
  catch(e){failure(e);return}
  refreshLab();put('labTitle','基准与自定义回放')
}
$('undo').onclick=()=>{kit.undo();refreshLab()}
commit(compute(example))
new ResizeObserver(()=>{if(tab==='fit')plot();else if(tab==='lab')drawTime()}).observe(document.body)

function openStat(){go('rank');$('statPanel').open=true;$('statPanel').scrollIntoView()}
$('openSearch').onclick=openStat
if(location.hash==='#statPanel')openStat()
window.addEventListener('hashchange',()=>{if(location.hash==='#statPanel')openStat()})
