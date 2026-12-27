(() => {
  'use strict'
  const D=globalThis.Debounce,$=id=>document.getElementById(id)
  const ms=t=>t==null?'—':String(t/1000)
  const labels={false:'误触',duplicate:'重复触发',hit:'命中',miss:'漏触',open:'未结束'}
  const fault=e=>!['hit','open'].includes(e.kind)
  let data,results,rows,events,windowUs,position,from,span,timer,selected
  function show(message=''){
    $('alert').hidden=!message
    $('alert').textContent=message
  }
  function safe(fn){
    try{fn();show()}catch(e){show(e.message)}
  }
  function stop(){
    clearInterval(timer);timer=null;$('play').textContent='▶ 回放'
  }
  function run(t){
    const next=D.compare(data,t)
    windowUs=t;results=next;$('window').value=t
    events=results.flatMap(r=>r.events.map(e=>({...e,method:r.method}))).sort((a,b)=>a.t-b.t)
    selected=null
    $('cards').innerHTML=results.map(r=>{
      const s=r.stats
      const metrics=[['命中',s.hits],['误触',s.falseCount],['漏触',s.missed],['均值 ms',ms(s.meanUs)]]
      return '<article><div><b>'+D.names[r.method]+'</b><small>'+(r.limit?r.limit+' 次积分':'窗口 '+ms(t)+' ms')+
        ' · P95 '+ms(s.p95Us)+' ms</small></div><div class="values">'+metrics.map(([name,n],i)=>
        '<span>'+name+'<strong class="'+((i===1||i===2)&&n?'bad':'')+'">'+n+'</strong></span>').join('')+'</div></article>'
    }).join('')
  }
  function scan(step){
    rows=D.scan(data,Array.from({length:12},(_,i)=>(i+1)*step))
    drawGrid()
  }
  function drawGrid(){
    let body='<table><thead><tr><th>窗口 µs</th><th>定时复核</th><th>饱和积分</th><th>四态消抖</th></tr></thead><tbody>'
    rows.forEach((r,i)=>{
      if(i%3===0)body+='<tr><th>'+r.windowUs+'</th>'
      const color=r.falseCount?'bad':r.missed?'warn':''
      body+='<td><button data-index="'+i+'" class="'+color+(r.windowUs===windowUs?' current':'')+'">'+
        r.falseCount+' / '+r.missed+' / '+ms(r.meanUs)+'</button></td>'
      if(i%3===2)body+='</tr>'
    })
    $('grid').innerHTML=body+'</tbody></table>'
  }
  function pick(e,focus=false){
    selected=e;position=e.t
    if(focus)span=Math.min(data.end-data.start,Math.max(windowUs*7,data.period*20))
    if(focus || position<from || position>from+span)center(position)
    draw()
  }
  function center(t){
    from=Math.max(data.start,Math.min(data.end-span,Math.round(t-span/2)))
  }
  function drawEvents(){
    const box=$('events'),filter=$('filter').value
    box.replaceChildren()
    let chosen
    for(const e of events){
      if(filter==='bad'&&!fault(e) || filter==='hit'&&e.kind!=='hit')continue
      const row=document.createElement('button')
      row.className=(fault(e)?'bad ':'')+(e===selected?'picked':'')
      row.innerHTML='<span>+'+ms(e.t-data.start)+' ms</span><span>'+D.names[e.method]+'</span><span>'+labels[e.kind]+
        '</span><span>'+(e.press?'#'+e.press+' ':'')+(e.latency===null?'':ms(e.latency)+' ms')+'</span>'
      row.onclick=()=>{stop();pick(e,true)}
      box.append(row)
      if(e===selected)chosen=row
    }
    if(!box.children.length)box.textContent='当前没有匹配事件'
    if(chosen)box.scrollTop=Math.max(0,chosen.offsetTop-box.offsetTop-55)
    const p=selected?.press?data.presses[selected.press-1]:null
    $('details').textContent=selected?D.names[selected.method]+' · '+labels[selected.kind]+'　'+
      (p?'真值 #'+selected.press+'　'+ms(p.start-data.start)+' 至 '+(p.end===null?'未结束':ms(p.end-data.start)+' ms'):'真值窗口外')+
      (selected.latency===null?'':'　时延 '+ms(selected.latency)+' ms'):'点击事件联动波形或拖动时间游标'
  }
  function draw(){
    const W=Math.max(300,$('chart').clientWidth),L=W<600?82:115,R=W-22
    const x=t=>L+(t-from)/span*(R-L)
    const tracks=[['接点真值',data.truth,'#89deb6'],['采样电平',data.raw,'#d0e2ec'],
      ...results.map((r,i)=>[D.names[r.method],r.edges,['#f9c077','#55d9d4','#b7acff'][i]])]
    const svg=['<svg viewBox="0 0 '+W+' 292" role="img" aria-label="真值、采样和三路数字波形">']
    const divisions=Math.min(span,Math.max(2,Math.floor((R-L)/96)))
    for(let i=0;i<=divisions;i++){
      const t=from+Math.round(span*i/divisions),k=x(t)
      svg.push('<path d="M'+k+' 28V284" stroke="#2c4859"/><text x="'+k+'" y="18" text-anchor="'+(i===0?'start':i===divisions?'end':'middle')+'">'+ms(t-data.start)+'</text>')
    }
    for(const m of data.markers){
      if(m.t<from || m.t>from+span)continue
      svg.push('<path d="M'+x(m.t)+' 28V281" stroke="#849aae" stroke-dasharray="3 4"><title>'+m.port+' '+m.type+' · '+m.tick+' µs</title></path>')
    }
    tracks.forEach(([name,series,color],i)=>{
      const y=72+51*i
      const v=D.levelAt(series,position)
      svg.push('<text x="12" y="'+(y-10)+'">'+name+'</text><text x="'+(L-15)+'" y="'+(y-10)+'">'+v+'</text>')
      let value=D.levelAt(series,from)
      let path='M'+L+' '+(y-25*value)
      for(const p of series){
        if(p.t<=from || p.v===value)continue
        if(p.t>from+span)break
        value=p.v
        path+='H'+x(p.t)+'V'+(y-25*value)
      }
      svg.push('<path d="'+path+'H'+R+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round"/>')
      if(i<2)return
      const method=results[i-2].method
      for(const e of events){
        if(e.method!==method || e.t<from || e.t>from+span)continue
        const k=x(e.t),cy=y-32
        const marker=e.kind==='hit'?'<circle r="4" fill="#70e6b6"/>':e.kind==='miss'?'<path d="M-5 -5L5 5M-5 5L5 -5" stroke="#ffbf68" stroke-width="3"/>':
          e.kind==='open'?'<circle r="4" stroke="white" fill="none"/>':'<path d="M0 -6L6 0 0 6 -6 0Z" fill="#ff8b78"/>'
        svg.push('<g transform="translate('+k+' '+cy+')">'+marker+'<title>'+labels[e.kind]+' '+ms(e.t-data.start)+' ms</title></g>')
      }
    })
    svg.push('<path d="M'+x(position)+' 28V282" stroke="#fff" opacity=".75"/></svg>')
    $('chart').innerHTML=svg.join('')
    $('cursor').textContent='游标 +'+ms(position-data.start)+' ms'
    $('span').textContent='跨度 '+ms(span)+' ms'
    $('seek').value=Math.round((position-data.start)*10000/(data.end-data.start))
    $('chart').onclick=ev=>{
      stop()
      const frac=(ev.clientX-$('chart').getBoundingClientRect().left-L)/(R-L)
      const t=from+Math.round(span*Math.max(0,Math.min(1,frac)))
      const lane=Math.round(((ev.clientY-$('chart').getBoundingClientRect().top)-40)/51)-2
      const close=events.find(e=>e.method===results[lane]?.method && Math.abs(e.t-t)* (R-L)/span<=7)
      if(close)pick(close)
      else{position=t;selected=null;draw()}
    }
    drawEvents()
  }
  let lastCSV
  function load(csv){
    const next=D.parseCSV(csv)
    stop();data=next;lastCSV=csv
    $('meta').textContent=data.raw.length+' 个采样 · '+data.presses.length+' 次真值按下 · '+data.markers.filter(m=>m.type==='wrap').length+
      ' 次回绕 · 采样中位间隔 '+data.period+' µs'
    $('window').value=5000;$('step').value=1000;$('filter').value='all'
    from=data.start;span=Math.min(120000,data.end-data.start)
    run(5000);scan(1000)
    const first=events.find(fault)||events[0]
    if(first)pick(first)
    else{position=data.start;draw()}
  }
  function zoom(factor){
    stop()
    span=Math.min(data.end-data.start,Math.max(1,Math.round(span*factor)))
    center(position);draw()
  }
  $('grid').onclick=ev=>{
    const i=ev.target.closest('[data-index]')?.dataset.index
    if(i===undefined)return
    stop();const row=rows[+i];run(row.windowUs);drawGrid()
    const group=events.filter(e=>e.method===row.method)
    const e=group.find(fault)||group[0]
    $('filter').value='all'
    if(e)pick(e,true);else draw()
  }
  $('apply').onclick=()=>safe(()=>{stop();run(Number($('window').value));drawGrid();draw()})
  $('scan').onclick=()=>safe(()=>scan(Number($('step').value)))
  $('filter').onchange=drawEvents
  $('seek').oninput=()=>{
    stop();selected=null;position=data.start+Math.round((data.end-data.start)*Number($('seek').value)/10000)
    if(position<from || position>from+span)center(position)
    draw()
  }
  $('play').onclick=()=>{
    if(timer){stop();return}
    if(!events.length){show('没有可回放的事件');return}
    $('filter').value='all';$('play').textContent='Ⅱ 暂停'
    let i=0
    pick(events[0])
    timer=setInterval(()=>{i++;if(i===events.length)stop();else pick(events[i])},750)
  }
  $('fault').onclick=()=>{
    stop()
    const faults=events.filter(fault)
    if(!faults.length){show('当前窗口没有误触或漏触');return}
    $('filter').value='bad'
    pick(faults[(faults.indexOf(selected)+1)%faults.length],true)
  }
  $('plus').onclick=()=>zoom(.5);$('minus').onclick=()=>zoom(2);$('fit').onclick=()=>zoom(Infinity)
  $('chart').addEventListener('wheel',ev=>{ev.preventDefault();zoom(ev.deltaY>0?1.5:2/3)},{passive:false})
  $('load').onclick=()=>$('upload').click()
  $('upload').onchange=async ev=>{
    const file=ev.target.files[0];ev.target.value=''
    if(!file)return
    try{const csv=(file.size>1048576?(()=>{throw Error('文件超过 1 MiB')})():await file.text());safe(()=>load(csv))}catch{show('无法读取 CSV')}
  }
  $('reset').onclick=()=>safe(()=>load(globalThis.DebounceSample))
  $('save').onclick=()=>{
    const url=URL.createObjectURL(new Blob([D.exportCSV(results,rows)],{type:'text/csv;charset=utf-8'}))
    const a=document.createElement('a');a.href=url;a.download='debounce-results.csv';a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  window.addEventListener('resize',draw)
  $('inputCSV').onclick=()=>{
    const url=URL.createObjectURL(new Blob([lastCSV||globalThis.DebounceSample],{type:'text/csv'}))
    const a=document.createElement('a');a.href=url;a.download='edges.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  load(globalThis.DebounceSample)
})()
