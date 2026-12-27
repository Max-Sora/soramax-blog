(() => {
  'use strict'
  const {relation,readTable}=globalThis.ClockLinks
  const $=id=>document.getElementById(id)
  const make=(tag,text,cls='')=>{
    const n=document.createElement(tag)
    n.textContent=text
    n.className=cls
    return n
  }
  const label={ok:'正常',error:'坏帧',late:'迟到',duplicate:'重复',isolated:'跨段隔离',
    reset:'重启',start:'首块',break:'断点',gap:'长间隔',jitter:'微退',wrap:'回绕',
    accepted:'同步',rejected:'剔除同步点',unresolved:'未决同步点',
    offset_only:'单点偏移',weak_span:'跨度不足',two_point:'两点估计',fitted:'拟合',
    no_anchors:'无同步点',ambiguous:'多解',no_majority:'无多数'}
  const verdict={isolated:'跨段拼接，暂停判序',unknown:'缺少区间，先后未知',
    overlap:'区间重叠，无法确定先后',before:'① 早于 ②',after:'② 早于 ①'}
  const sample=r=>r.sample===null?'—':'#'+r.sample
  const span=r=>r.interval_us?'['+r.interval_us.join(', ')+']':'未知'
  let table
  function plot(rows){
    const svg=$('plot')
    svg.replaceChildren()
    function paint(tag,attrs,text=''){
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
      for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v)
      el.textContent=text
      svg.append(el)
    }
    const times=rows.flatMap(r=>r.interval_us||[])
    const low=Math.min(...times), high=Math.max(...times)
    const x=t=>high===low?310:100+405*((t-low)/(high-low))
    rows.forEach((r,i)=>{
      const y=40+i*58, color=i?'#345cab':'#00786e'
      paint('text',{x:4,y:y+4,fill:color},(i?'② ':'① ')+r.id)
      paint('text',{x:100,y:y-14,fill:'#4d657a'},span(r)+(r.cross_segment?'　跨段隔离':''))
      paint('line',{x1:100,x2:505,y1:y,y2:y,stroke:'#e3ebf0','stroke-width':3})
      if(!r.interval_us || r.cross_segment)return
      const [a,b]=r.interval_us
      paint('line',{x1:x(a),x2:x(b),y1:y,y2:y,stroke:color,'stroke-width':8})
      for(const t of [a,b])paint('circle',{cx:x(t),cy:y,r:5,fill:color})
    })
  }
  function compare(){
    const a=table.rows[Number($('left').value)],b=table.rows[Number($('right').value)]
    $('result').textContent=!a||!b?'无可比事件':a===b?'同一条记录':verdict[relation(a,b)]
    $('details').textContent=a&&b?[a,b].map(r=>r.session+' '+sample(r)+' · '+label[r.original]+' → '+label[r.local]+
      (r.prior?'（同段首帧 '+r.prior+'）':'')).join('　/　'):''
    plot(a&&b?[a,b]:[])
  }
  function draw(){
    compare()
    const body=$('rows')
    body.replaceChildren()
    table.rows.forEach((r,i)=>{
      if($('port').value!=='all' && $('port').value!==r.uart)return
      const visible={all:true,withdrawn:r.withdrawn,changed:r.local!==r.original,
        flag:['duplicate','late'].includes(r.local),unknown:!r.interval_us,isolated:r.cross_segment}
      if(!visible[$('filter').value])return
      const tr=make('tr','',r.withdrawn?'changed':'')
      const buttons=make('td','')
      for(const side of ['left','right']){
        const icon=side==='left'?'①':'②'
        const b=make('button',icon,$(side).value===String(i)?'active':'')
        b.title='设为比较帧 '+icon+' '+r.id
        b.onclick=()=>{$(side).value=String(i);draw()}
        buttons.append(b)
      }
      const c=table.chunks[r.end]
      const evidence=[label[c.transition],label[c.model],label[c.anchor]||
        (c.interval_us?(c.extrapolated?'外推':'内插'):''),r.play_us!==r.calibrated_us?'钳制':''].filter(Boolean)
      tr.append(buttons,make('td',r.id),make('td',r.segment+' / '+sample(r)),
        make('td',r.sources.map(s=>s.chunk).join(' → ')),
        make('td',label[r.original],r.original==='ok'?'':'warn'),
        make('td',label[r.local],r.local!=='ok'?'warn':r.withdrawn?'good':''),
        make('td',r.t_us),make('td',r.play_us),make('td',r.interval_us?r.calibrated_us:'—'),
        make('td',span(r)),make('td',evidence.join(' · ')))
      body.append(tr)
    })
    $('count').textContent=body.children.length+' / '+table.rows.length
  }
  function load(data,name){
    table=readTable(data)
    $('alert').hidden=true
    $('case').value=name
    $('port').value=$('filter').value='all'
    const s=table.summary
    $('stats').replaceChildren()
    for(const [title,n] of [['全路标记',s.original_flags],['段内标记',s.local_flags],
      ['撤下标记',s.withdrawn],['跨段隔离',s.isolated],['区间未知',s.unknown],['回绕 / 重启',s.wraps+' / '+s.resets]]){
      const item=make('div',title)
      item.append(make('b',n))
      $('stats').append(item)
    }
    for (const side of ['left','right']){
      const menu=$(side)
      menu.replaceChildren()
      table.rows.forEach((r,i)=>{
        const option=make('option',r.id+' · '+sample(r))
        option.value=String(i)
        menu.append(option)
      })
      menu.value=side==='left'?'0':String(Math.min(1,table.rows.length-1))
    }
    draw()
  }
  for(const id of ['left','right','port','filter'])$(id).onchange=draw
  $('case').onchange=()=>load(ClockExamples[$('case').value],$('case').value)
  $('open').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const file=$('file').files[0]
    if(!file)return
    $('file').value=''
    try{load((file.size>1048576?(()=>{throw Error('文件超过 1 MiB')})():await file.text()),'local')}
    catch{$('alert').hidden=false;$('alert').textContent='帧表校验失败，已保留当前记录。请选择 .table.json。'}
  }
  $('save').onclick=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(table,null,2)],{type:'application/json'}))
    const a=make('a','')
    a.download='clock-links.table.json'
    a.href=url
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  load(ClockExamples.restart,'restart')
})()
