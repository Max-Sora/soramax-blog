import {prepareImport,prepareExport} from './merge.mjs'
import {parse,csv,fit,demo,fromBench,report,verify,readProject,project,bench,groups} from './drift.mjs'
import {saveText} from './bench-ee.mjs'
const el=k=>document.getElementById(k),text=(k,v)=>el(k).textContent=v
const say=(s,bad=false)=>{text('status',s);el('status').classList.toggle('bad',bad)}
let base=null,bound=false,current=null,revision=0,pairedState=null
const fmt=(x,n=4)=>x!==0&&Math.abs(x)<0.5*10**-n?x.toExponential(2):String(+x.toFixed(n))
function graph(rows,r){
  const w=el('plot').clientWidth<500?350:660,h=245,p=55,q=w-15
  const [a,b]=r.ranges.time
  const err=s=>(s.adc-s.dmm)*1000, line=t=>r.offset+r.slope*(t-r.origin)
  const peak=Math.max(0.01,...rows.map(s=>Math.abs(err(s))),...r.results.map(s=>Math.abs(s.after)),Math.abs(line(a)),Math.abs(line(b)))*1.12
  const x=t=>p+(t-a)/(b-a)*(q-p),y=v=>119-88*v/peak
  let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Time versus error before and after correction"><text x="0" y="14">Error · mV</text>`
  for(const i of [-1,-.5,0,.5,1]){
    const v=peak*i
    svg+=`<path d="M${p} ${y(v)}H${q}" class="${i===0?'zero':'grid'}"/><text x="${p-7}" y="${y(v)+4}" text-anchor="end">${fmt(v,2)}</text>`
  }
  for(const f of [0,.5,1]){
    const t=a+(b-a)*f
    svg+=`<text x="${x(t)}" y="232" text-anchor="${f===1?'end':'middle'}">${fmt(t,3)} s</text>`
  }
  svg+=`<path class="trend" d="M${x(a)} ${y(line(a))}L${x(b)} ${y(line(b))}"/>`
  for(const s of rows)svg+=`<circle cx="${x(s.time)}" cy="${y(err(s))}" r="4" class="${s.role}"><title>${s.time} s · ${fmt(err(s))} mV</title></circle>`
  for(const s of r.results)svg+=`<path class="adjust" transform="translate(${x(s.time)} ${y(s.after)})" d="M0 -5L5 0L0 5L-5 0Z"><title>${s.time} s · ${fmt(s.after)} mV</title></path>`
  el('plot').innerHTML=svg+'</svg>'
}
function projectLabel(){
  text('project',base?'EE project · '+base.projectId+' · '+base.records.length+' records loaded':'Standalone · no project attached')
}
function commit(rows,source,link=false,p=base,state=pairedState){
  const r=fit(rows)
  closeReview()
  revision++
  base=p;pairedState=state;bound=link;current={rows,r}
  el('rows').value=csv(rows)
  text('origin',source);projectLabel()
  el('result').hidden=el('review').hidden=false
  el('waiting').hidden=true
  text('verdict',r.verdict)
  el('verdict').classList.toggle('bad',r.after.rmse>r.before.rmse)
  text('slope',fmt(r.slope,6));text('before',fmt(r.before.rmse));text('after',fmt(r.after.rmse))
  graph(rows,r)
  text('finding',`At ${fmt(r.origin)} s the fitted offset is ${fmt(r.offset)} mV. ${rows.length-r.results.length} training pairs · ${r.results.length} held-out checks.${r.after.rmse>r.before.rmse?' The correction increased error. Keep the raw readings and check for load-dependent bias.':''}`)
  text('domain',`Training limits · ${r.ranges.time.join('–')} s · reference ${r.ranges.dmm.join('–')} V · ADC ${r.ranges.adc.join('–')} V`)
  text('summary',`Bias ${fmt(r.before.bias)} → ${fmt(r.after.bias)} mV  /  peak |error| ${fmt(r.before.peak)} → ${fmt(r.after.peak)} mV`)
  el('values').innerHTML=r.results.map(s=>'<tr>'+[s.time,s.dmm,s.adc,s.before,s.predicted,s.corrected,s.after].map(n=>'<td>'+fmt(n,6)+'</td>').join('')+'</tr>').join('')
  say('Verified within training limits. Compare errors on the held-out rows below.')
}
function dirty(){
  closeReview()
  revision++;current=null;bound=false
  el('result').hidden=el('review').hidden=true
  el('waiting').hidden=false
  text('origin','Independent draft');text('verdict','Pending');say('Edited samples. Recalculate before exporting.')
}
el('rows').oninput=dirty
el('group').replaceChildren(...groups.map((g,i)=>new Option('Run '+g,i)))
function action(id,fn){el(id).onclick=()=>{try{fn()}catch(e){say(e.message,true)}}}
action('run',()=>{
  try{
    commit(parse(el('rows').value),current?el('origin').textContent:'Independent input',bound)
    if(innerWidth<850)el('verdict').scrollIntoView({block:'center'})
  }catch(e){el('status').scrollIntoView({block:'center'});throw e}
})
action('demo',()=>commit(parse(demo),'Synthetic drift · illustrative'))
action('paired',()=>{
  const group=+el('group').value
  commit(fromBench({...bench,group}),'Synthetic run '+groups[group]+' · middle load held out')
})
action('new',()=>{
  closeReview()
  base=pairedState=null;bound=false;revision++;projectLabel()
  if(current)text('origin','Independent copy · previous project detached')
  say('Project detached. Current readings retained as a standalone series.')
})
action('csv',()=>saveText('samples.csv',csv(current.rows),'text/csv'))
action('report',()=>saveText('drift.json',JSON.stringify(report(current.rows))))
let pending=null
function closeReview(){
  pending=null
  el('conflict').hidden=true
  el('ack').checked=false
  el('apply').disabled=true
  el('diff').replaceChildren()
}
function reviewPlan(plan,active,kind,done){
  closeReview()
  const d=plan.review
  const apply=confirmation=>done(plan.accept(active,confirmation),d)
  if(!d.requiresConfirmation)return apply()
  pending={revision,apply,d}
  say('Conflict. Entire batch rejected. Current project unchanged.',true)
  text('conflictTitle',kind==='export'?'Review changes before export':'Review incoming changes')
  text('counts',d.projectId+' · '+d.changed+' changed · '+d.added+' new · '+d.removed+' removed · '+d.omitted+' omitted and retained')
  text('explain',d.updated?'The linked run changed. The proposed column includes recalculated ADC inputs.':'No changes have been applied. Review every affected ID. Omitted records from other tools stay in the project.')
  const fragment=document.createDocumentFragment()
  for(const {id,before,after} of d.changes){
    const row=document.createElement('tr')
    const display=r=>r?String(r.value)+' '+r.unit:'—'
    for(const v of [id,display(before),display(after)]){
      const cell=document.createElement('td')
      cell.textContent=v
      row.appendChild(cell)
    }
    fragment.appendChild(row)
  }
  el('diff').appendChild(fragment)
  el('diff').parentElement.parentElement.scrollTop=0
  text('apply',kind==='export'?'Apply and download':'Apply reviewed changes')
  el('conflict').hidden=false
  el('cancel').focus({preventScroll:true})
  el('conflict').scrollIntoView({block:'nearest'})
}
el('ack').onchange=()=>{el('apply').disabled=!pending||!el('ack').checked}
action('cancel',()=>{
  closeReview()
  say('Batch discarded. Current project unchanged.')
})
action('apply',()=>{
  const task=pending
  if(!task||task.revision!==revision||!el('ack').checked)throw Error('Review expired. Reopen the file.')
  closeReview()
  task.apply(task.d)
})
action('save',()=>{
  if(!current)return
  const plan=prepareExport(base,current.rows,bound)
  reviewPlan(plan,base,'export',({file})=>{
    saveText('ee-project.json',JSON.stringify(file))
    base=file;revision++;projectLabel()
    say('Project exported. Other modules’ records preserved.')
  })
})
function mergeInput(p){
  const active=base
  const plan=prepareImport(active,p)
  if(plan.review.refresh&&!current)throw Error('Run or reset the draft before importing another series.')
  if(plan.review.refresh&&base&&current){
    const previous=readProject(base)
    if(previous.rows&&(csv(previous.rows)!==csv(current.rows)||previous.bound!==bound))
      throw Error('Save or detach your edited ADC series before replacing it.')
  }
  reviewPlan(plan,active,'import',({file,data:j},d)=>{
    if(d.refresh&&j.rows){
      commit(j.rows,j.bound?'Linked bench · '+groups[j.state.group]:'EE project · independent series',j.bound,file,j.state)
    }else{
      base=file;pairedState=j.state;revision++;projectLabel()
    }
    const title=d.requiresConfirmation?'Reviewed changes applied.':d.updated?'Bench changed. Linked run recomputed.':'EE project loaded.'
    say(title+' '+file.records.length+' records · '+d.added+' added · '+d.omitted+' omitted records retained.')
  })
}

action('print',()=>window.print())
el('file').onchange=async e=>{
  const f=e.target.files[0]
  if(!f)return
  e.target.value=''
  closeReview()
  const token=++revision
  try{
    if(f.size>1048576)throw Error('File exceeds 1 MiB.')
    const s=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
    if(token!==revision)return
    if(/\.csv$/i.test(f.name))return commit(parse(s),'Imported CSV · unverified source')
    let p
    try{p=JSON.parse(s)}catch{throw Error('Expected UTF-8 JSON or a .csv table.')}
    if(p?.schema==='adc-drift/1'){
      commit(verify(p),'Recomputed report · independent series')
      say('Report verified by recalculation.')
      return
    }
    mergeInput(p)
  }catch(err){if(token===revision)say('File rejected. Previous state retained. '+err.message,true)}
}
window.addEventListener('resize',()=>{if(current)graph(current.rows,current.r)})
el('demo').click()
