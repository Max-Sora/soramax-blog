;(function(engine,data){
  'use strict'
  const $=id=>document.getElementById(id)
  const node=(tag,text,cls)=>{
    const el=document.createElement(tag)
    if(text!==undefined)el.textContent=text
    if(cls)el.className=cls
    return el
  }
  const hints={
    public:'两份虚构清单独立比较。试把构建号改成 47.4.10，观察排序变化。',
    custom:'填入包要求和目标环境。原包大小仅用于判断暂存下限。',
    ready:'模拟升级预算恰好足额。试把可用空间减少 1 B。',
    blocked:'配置和依赖分别检查。试改为独立实例，观察仍未解决的依赖。'
  }
  const keys=['platform','launcher','formats','java','bits','mc','loader','build','config']
  const spec={sf:'format',sj:'java',sm:'mc',sb:'archiveBytes',sl:'loader',sv:'build'}
  const marks={pass:'✓',unknown:'?',blocked:'×'}
  const texts={pass:'符合',unknown:'待核实',blocked:'阻断'}
  const modes={}
  let current,mode,revision=0,blobURL
  const opened=new Set(['加载器'])
  for(const [key,options] of Object.entries(engine.choices)){
    for(const [id,name] of Object.entries(options)){
      if(key==='mode'){
        const b=modes[id]=node('button',name)
        b.id='mode-'+id
        b.onclick=()=>{if(mode!==id)example(id)}
        $('modes').append(b)
      }else{
        $(key).add(new Option(name,id))
        if(key==='loader'&&id!=='unknown')$('sl').add(new Option(name,id))
      }
    }
  }
  function badge(status,label=texts[status]){
    const b=node('span',undefined,'badge '+status)
    b.append(node('b',marks[status]),label)
    return b
  }
  function draw(plan){
    const rows=plan.results
    const winner=rows[0]
    const dual=rows.length===2
    const summary=dual?(rows.every(r=>r.status==='blocked')?'两份清单都有阻断项':
      rows.every(r=>r.status==='unknown')?'两份清单都需要补充信息':'优先核实「'+winner.pack.name+'」'):
      winner.status==='pass'?'七项均符合模拟条件':winner.status==='unknown'?'还需核实 '+winner.counts.unknown+' 项':'先处理 '+winner.counts.blocked+' 项阻断'
    $('quick').textContent=$('summary').textContent=summary
    $('tally').textContent=dual?'先按阻断数，再按待核实数':'7 项检查'
    const chart=node('div',undefined,dual?'grid dual':'grid')
    const head=node('div',undefined,'cells headrow')
    head.append(node('span','检查项','col'))
    for(const {pack:p,counts:c,status,checks} of rows){
      const col=node('div',undefined,'package')
      col.append(node('h3',p.name+(p.version?' '+p.version:'')),badge(status,engine.verdicts[status]),
        node('small','.'+p.format+' · Java '+p.java),node('small','游戏 '+p.mc),node('small',p.loader))
      if(p.memoryGiB)col.append(node('small','建议内存 '+p.memoryGiB+' GiB'))
      col.append(node('strong',c.pass+' / 7 符合'))
      const bar=node('div',undefined,'meter')
      bar.setAttribute('aria-hidden','true')
      for(const item of checks)bar.append(node('i',undefined,item.status))
      col.append(bar)
      head.append(col)
    }
    chart.append(head)
    const order=winner.checks.map((_,j)=>j)
    const rank=j=>Math.max(...rows.map(r=>['pass','unknown','blocked'].indexOf(r.checks[j].status)))
    order.sort((a,b)=>rank(b)-rank(a))
    for(const j of order){
      const title=winner.checks[j].criterion
      const item=node('details'),summary=node('summary',undefined,'cells')
      item.open=opened.has(title)
      summary.append(node('span',title,'col'))
      for(const r of rows)summary.append(badge(r.checks[j].status))
      item.append(summary)
      const group=node('div',undefined,'detail')
      for(const r of rows){
        const c=r.checks[j],line=node('div')
        if(dual)line.append(node('strong',r.pack.name))
        line.append(node('p',c.evidence))
        if(c.next)line.append(node('p','→ '+c.next,'next'))
        line.append(node('small','依据 · '+c.source))
        group.append(line)
      }
      item.append(group)
      item.ontoggle=()=>{if(item.isConnected)item.open?opened.add(title):opened.delete(title)}
      chart.append(item)
    }
    $('results').replaceChildren(chart)
  }
  function input(){
    const v=Object.fromEntries(keys.map(k=>[k,$(k).value.trim()]))
    const java=t=>{
      if(!/^[1-9]\d?$/.test(t))throw new Error('Java 主版本须为 1 到 99 的整数。')
      return Number(t)
    }
    v.mode=mode
    v.freeBytes=engine.capacity($('space').value,$('unit').value)
    v.java=v.java?java(v.java):null
    v.bits=Number(v.bits)||null
    if(mode==='custom'){
      v.spec=Object.fromEntries(Object.entries(spec).map(([id,k])=>[k,$(id).value.trim()]))
      v.spec.java=java(v.spec.java)
      v.spec.archiveBytes=engine.capacity(v.spec.archiveBytes,'B')
    }
    return v
  }
  function render(){
    revision++
    $('notice').textContent=''
    $('save').disabled=true
    current=null
    $('formats').disabled=$('platform').value==='unknown'||['unknown','official'].includes($('launcher').value)
    $('build').disabled=$('loader').value==='unknown'
    try{
      const plan=engine.preview(data,input())
      draw(plan)
      current=plan
      $('save').disabled=false
    }catch(e){
      $('notice').textContent=e.message
      $('quick').textContent=$('summary').textContent='请修正输入后再预演'
      $('tally').textContent='暂停计算'
      $('results').replaceChildren()
    }
  }
  function set(v){
    mode=v.mode
    for(const [id,b] of Object.entries(modes))b.setAttribute('aria-pressed',String(id===mode))
    $('context').textContent=hints[mode]
    $('spec').hidden=mode!=='custom'
    if(v.spec)for(const [id,k] of Object.entries(spec))$(id).value=v.spec[k]
    for(const k of keys)$(k).value=v[k]??''
    $('space').value=v.freeBytes??''
    $('unit').value=v.freeBytes===null?'GiB':'B'
    if(v.freeBytes===1073741824){$('unit').value='GiB';$('space').value='1'}
    render()
  }
  function example(id){
    opened.clear()
    opened.add(({public:'加载器',ready:'可用空间',blocked:'模组依赖',custom:'可用空间'})[id])
    set(engine.example(id))
  }
  $('inputs').onsubmit=e=>e.preventDefault()
  $('inputs').oninput=e=>{
    if(['platform','launcher'].includes(e.target.id))$('formats').value='unknown'
    if(e.target.id==='loader')$('build').value=''
    render()
  }
  $('reset').onclick=()=>set({...engine.defaults,mode})
  $('example').onclick=()=>example(mode)
  $('save').onclick=()=>{
    if(!current)return
    if(blobURL)URL.revokeObjectURL(blobURL)
    const a=node('a')
    blobURL=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)+'\n'],{type:'application/json'}))
    a.href=blobURL
    a.download='import-preview-'+mode+'.json'
    a.click()
    $('notice').textContent='已生成计划，包含当前版本选项和所填容量。'
  }
  $('read').onclick=()=>$('file').click()
  $('file').onchange=async e=>{
    const f=e.target.files[0]
    e.target.value=''
    if(!f)return
    const token=++revision
    try{
      if(f.size>65536)throw new Error()
      const plan=engine.restore(data,await f.text())
      if(token!==revision)return
      set(plan.input)
      $('notice').textContent='计划已回读，全部结果与重新计算一致。'
    }catch{
      if(token===revision)$('notice').textContent='回读失败，原条件未变。请选择本页导出的完整计划，最大 64 KiB。'
    }
  }
  example('public')
})(globalThis.ImportPreview,globalThis.ImportPreviewData)
