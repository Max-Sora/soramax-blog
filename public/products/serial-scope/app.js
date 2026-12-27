(() => {
  'use strict'
  const C=globalThis.CaptureViewer, samples=globalThis.CaptureSamples
  const $=id=>document.getElementById(id)
  const titles={frames:'有效帧',processed:'处理完成',overwrite:'生产覆盖',fifo_full:'入口拒收',
    truncated:'传输截断',uart_error:'其他坏帧',missing:'缺号总数',affected:'时序敏感帧'}
  const lanes={A:'UART A',B:'UART B',fifo:'FIFO',dma:'DMA',cpu:'CPU',clock:'时钟 / 缺号'}
  const format=n=>n.toLocaleString('en-US')
  const num=n=>n===null?'—':format(n)
  const name=k=>k===0?'主运行':'对照'
  const label=p=>p.op==='unknown'?'缺号 '+p.row.first+'–'+p.row.last:C.labels[p.op]
  const frame=p=>p.port+(p.sample===null?'':' #'+p.sample)
  const node=(tag,text,cls)=>{
    const el=document.createElement(tag)
    if(text!==undefined)el.textContent=text
    if(cls)el.className=cls
    return el
  }
  let runs=[],chosen=null,active=0,view,extent,timer=null
  const filtered=(k,visible=true)=>C.select(runs[k],{port:$('port').value,kind:$('kind').value,...(visible?view:{})})
  const width=()=>view.end-view.start
  function message(text='') {
    $('message').hidden=!text
    $('message').textContent=text
  }
  function stop(){
    clearInterval(timer);timer=null;$('play').textContent='▶ 播放'
  }
  function reset(){
    stop();message()
    extent=Math.max(1,...runs.map(r=>r.duration))
    view={start:0,end:extent}
    $('port').value=$('kind').value='all'
    active=0;chosen=C.firstLoss(runs[0])||runs[0].points[0]||null
    $('toggle').textContent=runs.length===2?'关闭对照':'＋ 同流对照'
    $('toggle').disabled=runs.length===1 && $('preset').value==='local'
    drawMetrics();render()
  }
  function drawMetrics(){
    const r=runs[0]
    const missing=r.points.filter(p=>p.op==='unknown').reduce((n,p)=>n+p.row.last-p.row.first+1,0)
    $('gapCount').textContent='序号缺口 '+r.metrics.missing+' 个'
    for(const [id,key,title,count] of [
      ['fifoHit','fifo_full','FIFO 溢出拒收',r.metrics.fifo_full],
      ['overwriteHit','overwrite','DMA 覆盖',r.metrics.overwrite],
      ['unknownHit','unknown','无证据缺号',r.pipeline?missing:null]
    ]){
      const el=$(id)
      el.disabled=!count
      el.textContent=title+' '+num(count)+(count?' ↗':'')
      el.onclick=()=>{
        stop();$('port').value='all';$('kind').value=key
        pick(0,r.points.find(p=>p.op===key),true)
      }
    }
    const diff=runs.length===2?C.compare(...runs):null
    $('metrics').replaceChildren()
    for(const [k,title] of Object.entries(titles)){
      const value=runs[0].metrics[k]
      const el=node('div',title,'metric'+(value>0&&['overwrite','truncated','fifo_full','uart_error'].includes(k)?' bad':''))
      el.append(node('b',num(value)))
      if(diff)el.append(node('small','对照 '+num(runs[1].metrics[k])+'  Δ '+(diff[k]>0?'+':'')+num(diff[k])))
      $('metrics').append(el)
    }
  }
  function pick(k,p,focus=false){
    if(!p)return
    active=k;chosen=p;message()
    if(focus||p.time<view.start||p.time>view.end)
      view=C.windowAt(extent,focus?Math.min(width(),Math.max(3,extent/5)):width(),p.time)
    render()
  }
  function zoom(factor,ratio=.5){
    stop()
    const w=Math.max(1,Math.min(extent,width()*factor))
    view=C.windowAt(extent,w,view.start+ratio*width()+(.5-ratio)*w)
    render()
  }
  function drawPlot(k){
    const run=runs[k], settings=run.settings
    const head=node('div',undefined,'plothead'+(active===k?' active':''))
    head.append(node('strong',name(k)+'  /  '+(run.pipeline?'UART → DMA':'UART 回放')))
    head.append(document.createTextNode(settings?
      settings.rate+' Hz　FIFO '+settings.fifo+'　2 × '+settings.size+' 槽　读 '+settings.cost+' 拍　'+settings.mode.toUpperCase()+
      (run.metrics.affected===null?'　无完整时钟参考':''):'无校准区间 · 无 DMA 记录'))
    $('plots').append(head)
    const W=Math.max(300,$('plots').clientWidth),L=W<550?74:108,R=W-22
    const tracks=run.pipeline?Object.keys(lanes):['A','B']
    const step=runs.length===2?29:36, H=tracks.length*step+44
    const x=t=>L+(t-view.start)/width()*(R-L)
    const y=track=>45+tracks.indexOf(track)*step
    const pieces=['<svg class="plot" role="img" aria-label="'+name(k)+'多轨时间轴" viewBox="0 0 '+W+' '+H+'">']
    const line=(a,b,c,d,color,w=1)=>pieces.push('<line x1="'+a+'" y1="'+b+'" x2="'+c+'" y2="'+d+'" stroke="'+color+'" stroke-width="'+w+'"/>')
    for(const track of tracks){
      const cy=y(track)
      pieces.push('<text x="14" y="'+(cy+4)+'">'+lanes[track]+'</text>')
      line(L,cy,R,cy,'#294455')
    }
    const divisions=Math.max(1,Math.min(width(),Math.floor((R-L)/110)))
    for(let i=0;i<=divisions;i++){
      const t=Math.round(view.start+width()*i/divisions),cx=x(t)
      line(cx,26,cx,H-6,'#284353')
      pieces.push('<text x="'+cx+'" y="18" text-anchor="'+(i===0?'start':i===divisions?'end':'middle')+'">'+format(t)+'</text>')
    }
    if(chosen && chosen.time>=view.start && chosen.time<=view.end)
      line(x(chosen.time),24,x(chosen.time),H-6,'#d7eeef')
    const marks=filtered(k)
    for(const p of marks) {
      if(p.band) {
        const a=Math.max(L,x(p.band[0])),b=Math.min(R,x(p.band[1]))
        if(b>=a)line(a,y(p.track),Math.max(a+1,b),y(p.track),'#56979c',15)
      }
    }
    for(const p of marks) {
      const cx=x(p.time),cy=y(p.track)
      const fill=p.loss?'#ff8178':p.track==='clock'?'#ffcc75':
        ['dma','cpu'].includes(p.track)?'#8dbfff':'#51d7c4'
      const title='<title>'+frame(p)+' · '+label(p)+' · '+p.time+' µs'+(p.reason?' · '+p.reason:'')+'</title>'
      if(p.op==='enqueue' || p.op==='fifo_full'){
        const h=(step-9)*(p.op==='fifo_full'?1:(p.row.queue_before+1)/settings.fifo)
        const by=y('fifo')+step/2-4
        pieces.push('<rect data-i="'+p.index+'" x="'+(cx-2)+'" y="'+(by-h)+'" width="4" height="'+h+'" fill="'+fill+'">'+title+'</rect>')
      }
      if(p.reason)pieces.push('<circle cx="'+cx+'" cy="'+cy+'" r="7" fill="none" stroke="#ffcc75"/>')
      if(p===chosen && k===active)pieces.push('<circle cx="'+cx+'" cy="'+cy+'" r="10" fill="none" stroke="white" stroke-width="2"/>')
      const data=' data-i="'+p.index+'" fill="'+fill+'"'
      if(p.loss)pieces.push('<path'+data+' d="M'+cx+' '+(cy-6)+'l6 6-6 6-6-6Z">'+title+'</path>')
      else if(p.track==='dma'||p.track==='cpu')pieces.push('<rect'+data+' x="'+(cx-3)+'" y="'+(cy-3)+'" width="6" height="6">'+title+'</rect>')
      else pieces.push('<circle'+data+' cx="'+cx+'" cy="'+cy+'" r="4">'+title+'</circle>')
    }
    pieces.push('</svg>')
    // All SVG text above comes from fixed labels or validated integer fields.
    const host=node('div');host.innerHTML=pieces.join('');$('plots').append(host)
    const svg=host.firstElementChild
    const ratio=ev=>Math.max(0,Math.min(1,(ev.clientX-svg.getBoundingClientRect().left-L)/(R-L)))
    svg.addEventListener('wheel',ev=>{ev.preventDefault();zoom(ev.deltaY>0?1.6:.625,ratio(ev))},{passive:false})
    svg.onpointerdown=ev=>{
      if(ev.button!==0)return
      stop()
      const id=ev.target.closest('[data-i]')?.dataset.i,down=ev.clientX
      svg.setPointerCapture(ev.pointerId)
      svg.onpointerup=e=>{
        svg.onpointerup=null
        const dx=down-e.clientX
        if(Math.abs(dx)>5){
          view=C.windowAt(extent,width(),view.start+width()*(.5+dx/(R-L)));render()
        } else if(id!==undefined)pick(k,run.points[+id])
        else if(marks.length) {
          const t=view.start+ratio(e)*width()
          pick(k,marks.reduce((best,p)=>Math.abs(p.time-t)<Math.abs(best.time-t)?p:best))
        }
      }
    }
  }
  function drawList(){
    const rows=runs.flatMap((r,k)=>filtered(k).map(p=>({k,p}))).sort((a,b)=>a.p.time-b.p.time)
    const index=rows.findIndex(r=>r.p===chosen && r.k===active)
    const offset=Math.max(0,Math.min(index-200,rows.length-500))
    $('total').textContent=rows.length+' 条'+(rows.length>500?' · 仅列附近 500 条':'')
    const list=$('list');list.replaceChildren()
    if(!rows.length)list.append(node('div','当前窗口无匹配项，请更换筛选或点击全览。','empty'))
    let target
    for(const {k,p} of rows.slice(offset,offset+500)){
      const selected=chosen===p && active===k
      const row=node('button',undefined,'row'+(selected?' selected':'')+(p.loss?' loss':''))
      row.append(node('span',k?'对照':'主'),node('time',format(p.time)+' µs'),node('span',frame(p)),
        node('span',label(p)),node('em',p.reason?'?':''))
      row.onclick=()=>{stop();pick(k,p)}
      if(selected)target=row
      list.append(row)
    }
    list.scrollTop=target?Math.max(0,target.offsetTop-list.offsetTop-105):0
  }
  function drawDetail(){
    const box=$('inspect'),p=chosen
    box.replaceChildren()
    $('band').disabled=!p?.event?.interval_us || !runs[active].pipeline
    if(!p){box.append(node('p','请选择一个事件。'));return}
    const e=p.event
    box.append(node('b',name(active)+'  /  '+frame(p)+'　'+label(p)),node('p','相对 '+format(p.time)+' µs　'+
      (p.id===undefined?'时钟或缺号标记':'E'+p.id)+'　'+(p.time<view.start||p.time>view.end?'当前窗口外':'')))
    if(p.reason)box.append(node('span',p.reason,'warn'))
    if(p.op==='unknown')box.append(node('p','仅在后继记录处定位，缺失原因与时刻未知。'))
    if(p.chunk)box.append(node('p',(p.chunk.endChunk===undefined?'采集块 '+p.row.chunk:'管线块 '+p.chunk.endChunk)+'　设备 '+p.chunk.t_us+' → 回放 '+(p.chunk.play_us??p.chunk.sync_us)+' µs'))
    if(e){
      if(e.interval_us)box.append(node('p','接收校准区间 ['+e.interval_us.join(', ')+'] µs　宽度 '+(e.interval_us[1]-e.interval_us[0])+' µs'))
      if(e.dma_id!==undefined)box.append(node('p','DMA #'+e.dma_id+'　槽 '+e.slot+'　写入拍 '+e.write_tick))
      if(e.outcome==='fifo_full')box.append(node('p','入队前占用 '+e.queue_before+' / '+runs[active].settings.fifo+'，该帧未进入 DMA。'))
      if(e.kind==='error')box.append(node('code','坏帧原文（仅本地） '+e.raw_hex.slice(0,96)+(e.raw_hex.length>96?'…':'')))
      const chain=node('div',undefined,'chain')
      const link=(q,text)=>{
        const b=node('button',text,q===p?'sel':'')
        b.onclick=()=>{stop();$('port').value=$('kind').value='all';pick(active,q)}
        chain.append(b)
      }
      for(const q of runs[active].points)if(q.id===p.id)link(q,label(q)+' +'+q.time)
      if(e.outcome==='overwrite'){
        const q=runs[active].points.find(t=>t.id===e.incoming_id && t.op==='write')
        if(q)link(q,'覆盖者 E'+q.id+' ↗')
      }
      box.append(chain)
      if(runs.length===2 && p.sample!==null){
        const other=1-active
        const peer=C.counterpart(runs[other],p)
        if(peer && C.counterpart(runs[active],p)){
          const b=node('button',name(other)+'同号帧 · '+(runs[other].pipeline?C.labels[peer.event.outcome]:'有效帧')+' ↗')
          b.onclick=()=>{stop();$('kind').value='all';pick(other,peer)}
          box.append(b)
        }else box.append(node('p','另一运行没有同号帧，或同号帧不唯一。'))
      }
    }
  }
  function render(){
    $('plots').replaceChildren()
    runs.forEach((r,k)=>drawPlot(k))
    $('pan').disabled=width()===extent
    $('pan').value=width()===extent?0:Math.round(1000*view.start/(extent-width()))
    $('time').textContent=format(view.start)+' µs'
    $('width').textContent='跨度 '+format(width())+' µs'
    drawList();drawDetail()
    KitEvidence.panel(runs[active],chosen,p=>{
      stop();$('port').value=$('kind').value='all';pick(active,p,true)
    })
  }
  function step(dir){
    const all=filtered(active,false)
    let i=all.indexOf(chosen)
    if(i===-1)i=dir>0?-1:all.length
    if(!all[i+dir]){stop();return}
    pick(active,all[i+dir])
  }
  $('first').onclick=()=>{
    stop()
    const p=C.firstLoss(runs[active],$('port').value)
    if(!p){message('当前运行与通道没有直接丢帧证据。');return}
    $('kind').value='all';pick(active,p,true)
  }
  $('next').onclick=()=>{stop();step(1)}
  $('prev').onclick=()=>{stop();step(-1)}
  $('play').onclick=()=>{
    if(timer){stop();return}
    const all=filtered(active,false)
    if(!all.length){message('当前运行没有可播放的匹配事件。');return}
    if(!all.includes(chosen)||chosen===all.at(-1))pick(active,all[0])
    $('play').textContent='Ⅱ 暂停';timer=setInterval(()=>step(1),600)
  }
  $('fit').onclick=()=>{stop();view={start:0,end:extent};render()}
  $('out').onclick=()=>zoom(2)
  $('in').onclick=()=>zoom(.5,chosen?Math.min(1,Math.max(0,(chosen.time-view.start)/width())):.5)
  $('pan').oninput=()=>{stop();view=C.windowAt(extent,width(),width()/2+(extent-width())*$('pan').value/1000);render()}
  $('band').onclick=()=>{
    stop()
    const [a,b]=chosen.event.interval_us
    view=C.windowAt(extent,Math.max(12,(b-a)*5),(a+b)/2-runs[active].origin)
    const arrival=runs[active].points.find(q=>q.id===chosen.id)
    $('kind').value='all';chosen=arrival;render()
  }
  $('port').onchange=$('kind').onchange=()=>{
    stop();message()
    const items=filtered(active)
    if(!items.includes(chosen))chosen=items[0]??null
    render()
  }
  $('preset').onchange=()=>{runs=[C.normalize(samples[$('preset').value],!!samples.ids)];reset()}
  $('toggle').onclick=()=>{
    if(runs.length===2)runs.pop()
    else runs.push(C.normalize($('preset').value==='primary'?samples.baseline:samples.primary,!!samples.ids))
    reset()
  }
  async function load(input,slot){
    const file=input.files[0]
    if(!file)return
    input.value='';stop()
    try{
      if(file.size>16777216)throw Error('报告超过 16 MiB')
      const run=C.normalize(await file.text())
      if(slot===0){runs=[run];$('preset').value='local'}
      else runs[1]=run
      reset()
    }catch(err){message('导入失败，保留原运行。'+(err instanceof SyntaxError?'JSON 语法错误':err.message))}
  }
  $('open').onclick=()=>$('file').click()
  $('other').onclick=()=>$('file2').click()
  $('file').onchange=()=>load($('file'),0)
  $('file2').onchange=()=>load($('file2'),1)
  $('export').onclick=()=>{
    const blob=new Blob([JSON.stringify(C.report(...runs),null,2)],{type:'application/json'})
    const url=URL.createObjectURL(blob)
    const a=node('a');a.href=url;a.download='capture-summary.json';a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  window.addEventListener('resize',render)
  globalThis.timelineSvg=()=>{
    stop()
    const charts=[...$('plots').querySelectorAll('svg.plot')]
    const ns='http://www.w3.org/2000/svg'
    const doc=document.implementation.createDocument(ns,'svg'),svg=doc.documentElement
    const width=Math.max(680,...charts.map(c=>c.viewBox.baseVal.width))
    function element(tag,attrs,text){
      const el=doc.createElementNS(ns,tag)
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
      if(text!==undefined)el.textContent=text
      svg.appendChild(el)
      return el
    }
    function label(y,text){element('text',{x:14,y},text)}
    element('rect',{width:'100%',height:'100%',fill:'#102636'})
    label(23,'UART / DMA   ·   '+view.start+' – '+view.end+' µs   ·   '+$('port').selectedOptions[0].text+'   /   '+$('kind').selectedOptions[0].text)
    label(45,'相对起点   |   菱形 故障证据    黄圈 不确定    粗线 校准区间    竖线 选中点')
    let y=57
    for(const [k,chart] of charts.entries()){
      const r=runs[k],m=r.metrics
      label(y+16,name(k)+'   ·   可见 '+filtered(k).length+' 条    全程拒收 '+num(m.fifo_full)+'    覆盖 '+num(m.overwrite)+'    序号缺口 '+num(m.missing))
      y+=23
      const plot=doc.importNode(chart,true)
      plot.setAttribute('y',y)
      plot.setAttribute('width',chart.viewBox.baseVal.width)
      plot.setAttribute('height',chart.viewBox.baseVal.height)
      svg.appendChild(plot)
      y+=chart.viewBox.baseVal.height+10
    }
    svg.setAttribute('viewBox','0 0 '+width+' '+y)
    svg.setAttribute('width',width);svg.setAttribute('height',y)
    svg.setAttribute('fill','#e1eef6');svg.setAttribute('font-family','sans-serif');svg.setAttribute('font-size',12)
    return new XMLSerializer().serializeToString(doc)
  }
  globalThis.currentSummary=()=>C.report(...runs)
  runs=[C.normalize(samples.primary)];reset()
})()
