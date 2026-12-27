'use strict'
;(()=>{
 const $=id=>document.getElementById(id)
 try {
  const d=globalThis.DC, M=globalThis.Mirror, P=globalThis.Plot
  const curves=M.validate(d.curves)
  const {voltage:V,signed,ranges}=P
  const state={proc:'fs',temp:85,mode:'out',tol:5,full:false}
  const positions={out:615,supply:1470}
  const tabs=[]
  let a,index
  function button(text,run) {
    const b=document.createElement('button')
    b.textContent=text
    b.onclick=run
    return b
  }
  function options(field,list,names) {
    list.forEach((v,i)=>{
      const b=button(names?names[i]:String(v).toUpperCase(),()=>{state[field]=v;refresh()})
      $(field).append(b)
      tabs.push(()=>b.setAttribute('aria-pressed',String(state[field]===v)))
    })
  }
  options('proc',M.processes)
  options('temp',M.temps)
  options('mode',M.modes,['钳位 OUT','带载 VDD'])
  function showRange(r){return ranges(r)+(r.length?' V':'')}
  function move(mv) {
    index=M.nearest(a,mv)
    const [v,u,out,ref]=a.series[index], ok=a.mask[index]
    positions[a.mode]=v
    $('cursor').value=v
    $('cursor').setAttribute('aria-valuetext',V(v)+' V')
    $('pos').textContent=V(v)+' V'
    $('verdict').textContent=ok?'合格':'超限'
    $('err').className=$('verdict').className=ok?'':'bad'
    $('current').textContent=u.toFixed(4)
    $('err').textContent=signed(u-100,4)+' %'
    const pairs=[['实际 OUT',out.toFixed(6)+' V'],['参考节点 REF',ref.toFixed(6)+' V'],
      ['相对 TT 27 °C',signed(u-a.baseline[index][1],4)+' µA'],['容差余量',signed(a.tol-Math.abs(u-100),4)+' %']]
    $('readings').innerHTML=pairs.map(([k,val])=>'<dt>'+k+'</dt><dd>'+val+'</dd>').join('')
    if(v<400) state.full=true
    $('scale').textContent=state.full?'聚焦工作区':'显示全量程'
    const chart=$('chart')
    const offset=chart.scrollLeft
    chart.innerHTML=P.svg(a,index,d.id,state.full)
    chart.scrollLeft=offset
  }
  function matrix() {
    $('grid').innerHTML='<thead><tr><th>°C</th>'+M.processes.map(p=>'<th>'+p.toUpperCase()+'</th>').join('')+'</tr></thead>'
    const body=$('grid').createTBody()
    M.temps.forEach(t=>{
      const tr=body.insertRow()
      const th=document.createElement('th')
      th.textContent=t;tr.append(th)
      M.processes.forEach(p=>{
        const key=p+'_'+t+'_'+a.mode
        const r=M.analyze(curves,key,a.tol).ranges
        const b=button(ranges(r),()=>{state.temp=t;state.proc=p;refresh()})
        b.setAttribute('aria-pressed',String(a.key===key))
        b.setAttribute('aria-label',p+' '+t+' °C '+showRange(r))
        tr.insertCell().append(b)
      })
    })
  }
  function refresh() {
    const {mode,proc,temp,tol}=state
    a=M.analyze(curves,proc+'_'+temp+'_'+mode,tol)
    tabs.forEach(f=>f())
    $('tol').value=tol
    $('tolVal').textContent='±'+tol.toFixed(1)+'%'
    $('cursor').min=M.start(mode)
    $('cursor').max=1800
    $('axis').textContent=mode==='out'?'OUT 偏置':'VDD 偏置'
    $('hint').textContent=(mode==='out'?'独立电压源钳位 OUT，无 VDD 扫描。':'9 kΩ 上拉、5 fF 负载，OUT 随负载线变化。')+' 拖动游标或使用方向键，每步 5 mV。'
    $('scale').hidden=mode!=='out'
    $('range').textContent=showRange(a.ranges)
    $('shared').textContent=showRange(a.shared)
    $('missing').textContent=a.empty.length?'完整扫描中有 '+a.empty.length+' 组无合格点':'15 / 15 组均有合格点'
    $('hits').replaceChildren()
    for(const h of a.hits) {
      const b=button(signed(h.level-100,1)+'% → '+(h.mv/1000).toFixed(5)+' V',()=>move(h.mv))
      b.title='网格端点 '+h.bracket.map(V).join(' / ')+' V'
      $('hits').append(b)
    }
    if(!a.hits.length) $('hits').textContent='扫描内未穿越阈值'
    matrix()
    move(positions[mode])
    $('id').textContent=d.id
    const original=d.original[a.key]
    const info=[
      a.key+' · '+a.series.length+' 点 · SHA-256 '+d.sources[a.key].sha256,
      original?'原工程对照 '+original.tag+' · 最大电流差 '+original.maxDelta+' µA · SHA-256 '+d.sources[original.tag].sha256:
        '此扫描只有 compliance 的 ngspice 向量，原工程未提供对应的独立直流扫描。',
      '归档提取时已复核 30 条扫描、6,780 点、7 条原始对照和 60 项区间记录。±1% 与 ±5% 的 '+d.checkedHits+' 个交点均已独立反算。',
      '±5% 共同范围为 OUT 0.615–1.800 V、VDD 1.470–1.800 V。±1% 时共同 OUT 0.975–1.140 V，带载有 7 组无解。',
      '合格以 5 mV 网格为准。交点只在相邻记录间估算，末端 1.800 V 是扫描上界。未记录其他参考电流。'
    ]
    $('audit').replaceChildren(...info.map(s=>{const p=document.createElement('p');p.textContent=s;return p}))
  }
  $('chart').addEventListener('pointerdown',e=>{
    const chart=$('chart')
    if(e.pointerType==='mouse') chart.setPointerCapture(e.pointerId)
    seek(e)
  })
  function seek(e){
    const rect=$('chart').firstElementChild.getBoundingClientRect()
    const px=(e.clientX-rect.left)*P.W/rect.width
    const i=P.geometry(a,state.full).pick(px)
    if(index!==i) move(a.series[i][0])
  }
  $('chart').onpointermove=e=>{if(e.buttons===1 && e.pointerType==='mouse') seek(e)}
  $('cursor').oninput=e=>{
    move(+e.target.value)
    const chart=$('chart')
    if(chart.scrollWidth>chart.clientWidth) {
      chart.scrollLeft=P.geometry(a,state.full).x(+e.target.value)*chart.scrollWidth/P.W-chart.clientWidth/2
    }
  }
  $('scale').onclick=()=>{
    state.full=!state.full
    move(state.full?positions.out:Math.max(400,positions.out))
  }
  function limit(t){state.tol=t;refresh()}
  $('tol').oninput=e=>limit(+e.target.value)
  $('tight').onclick=()=>limit(1)
  $('default').onclick=()=>limit(5)
  function save(ext) {
    const csv=ext==='csv'
    const body=csv?M.csv(a,index,d.id):P.svg(a,index,d.id,state.full)
    const url=URL.createObjectURL(new Blob([body],{type:csv?'text/csv;charset=utf-8':'image/svg+xml;charset=utf-8'}))
    const link=document.createElement('a')
    link.download=a.key+'_'+a.tol+'pct_'+a.series[index][0]+'mV.'+ext
    link.href=url;document.body.append(link);link.click();link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  refresh()
  for(const ext of ['svg','csv']) {
    $(ext).disabled=false;$(ext).onclick=()=>save(ext)
  }
  $('pointsFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    try{
      if(f.size>1048576)throw Error()
      const lines=new TextDecoder('utf8',{fatal:true}).decode(await f.arrayBuffer()).trim().split(/\r?\n/)
      if(lines.shift()!=='process,temp_C,sweep,VDD_V,OUT_V,REF_V,Iout_uA,error_pct,limit_pct,pass'||lines.length!==6780)throw Error()
      let t
      const seen=new Set()
      for(const s of lines){
        const fields=s.split(',')
        if(fields.length!==10)throw Error()
        const [p,tmp,k,v,vo,ref,u,err,limit,ok]=fields
        const key=p+'_'+tmp+'_'+k
        if(!M.keys.includes(key)||(k==='out')!==(v==='')||fields.slice(4).some(x=>!x.trim()||!Number.isFinite(+x)))throw Error()
        const mv=Math.round(1000*Number(k==='out'?vo:v))
        const id=key+':'+mv
        const row=curves[key][(mv-M.start(k))/5]
        t??=+limit
        if(!row||seen.has(id)||t!==+limit||t<0||t>10||!Number.isInteger(t*10)||
          (k==='supply'&&+v!==mv/1000)||+u!==row[1]||+vo!==row[2]||+ref!==row[3]||
          +err!==+u-100||ok!==String(+M.pass(+u,t)))throw Error()
        seen.add(id)
      }
      limit(t)
      $('notice').textContent='已核验 6780 点 · 一致 · ±'+t+'%'
    }catch{$('notice').textContent='仿真点缺失、重复或不一致，保留当前设置'}
  }
  $('reload').onchange=async e=>{
    const file=e.target.files[0]
    if(!file)return
    e.target.value=''
    try{
      if(file.size>131072)throw Error()
      const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
      const rows=text.trim().split(/\r?\n/).slice(1).map(line=>line.split(','))
      const [cursor]=rows.filter(r=>r[15]==='1')
      const tol=Number(cursor[11])
      if(!(tol>=0 && tol<=10 && Number.isInteger(tol*10)))throw Error()
      const trace=M.analyze(curves,cursor[1],tol)
      const i=rows.indexOf(cursor)
      if(M.csv(trace,i,d.id).trim().replaceAll('\r','')!==text.trim().replaceAll('\r',''))throw Error()
      Object.assign(state,{proc:trace.proc,temp:trace.temp,mode:trace.mode,tol})
      positions[trace.mode]=trace.series[i][0]
      refresh()
      $('notice').textContent='已复算并恢复游标'
    }catch{$('notice').textContent='曲线不匹配，保留当前设置'}
  }

  $('status').hidden=true
  $('ui').hidden=false
 } catch(error) {
  $('status').textContent='停止回放 · 归档缺失或异常。'+error.message
 }
})()
