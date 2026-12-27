(function(E) {
  'use strict'
  const $=id=>document.getElementById(id)
  const modes=['base','revision'], names=['原方案','修正版']
  const labels=['货币增幅','余额基尼','价格偏离','缺货率','未成交率']
  const fields=[['grant','铸币基数',200],['upkeep','维护费',200],['fee','交易费 %',40],
    ['support','补贴比例 %',100],...E.goods.map((v,i)=>['yield'+i,v+'产量 %',600])]
  function input(id,caption,hi,lo=0) {
    return '<input type="number" required min="'+lo+'" max="'+hi+'" id="'+id+'" aria-label="'+caption+'">'
  }
  $('population').innerHTML=E.groups.map((g,i)=>'<label>'+g+'人数'+input('count'+i,g+'人数',16,1)+'</label>').join('')
  $('params').innerHTML=fields.map(([k,name,max])=>'<tr><td>'+name+'</td>'+
    modes.map((m,i)=>'<td>'+input(m+k,names[i]+name,max)+'</td>').join('')+'</tr>').join('')
  for(const id of ['day','jump']) $(id).innerHTML=Array.from({length:7},(_,i)=>
    '<option value="'+i+'">第 '+(i+1)+' 日</option>').join('')
  $('day').value='6'
  const value=id=>Number($(id).value)
  function params() {
    const obj={seed:value('seed'),counts:E.groups.map((_,i)=>value('count'+i))}
    for(const m of modes) obj[m]={...Object.fromEntries(fields.slice(0,4).map(([k])=>[k,value(m+k)])),
      yield:E.goods.map((_,i)=>value(m+'yield'+i))}
    return obj
  }
  function fill(p) {
    $('seed').value=p.seed
    p.counts.forEach((n,i)=>$('count'+i).value=n)
    for(const m of modes) for(const [k] of fields) $(m+k).value=k.startsWith('yield')?p[m].yield[k.slice(-1)]:p[m][k]
  }
  let report, timer=null, revision=0
  const fmt=(v,n=1)=>v==null?'—':v.toFixed(n)
  const metric=(v,k)=>v==null?'—':k==='gini'?fmt(v,3):fmt(v)+'%'
  const tag=i=>'<b class="'+(i?'b':'a')+'">'+names[i]+'</b>'
  const table=(head,rows)=>'<table><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
  const runs=()=>modes.map(m=>report.runs[m])
  function chart() {
    const k=$('chartType').value
    const ys=runs().map(r=>r.days.map(d=>k==='money'?d.money.total:k==='gini'?d.money.gini:d.markets[+k].price))
    const target=k==='money'?report.runs.base.summary.initial:k==='gini'?null:E.anchors[+k]
    const max=Math.max(1,target,...ys.flat().filter(v=>v!==null))*1.1
    const x=i=>76+i*99, y=v=>191-v/max*161
    const text=(u,v,t)=>'<text x="'+u+'" y="'+v+'" fill="currentColor" font-size="13" text-anchor="middle">'+t+'</text>'
    let str='<svg viewBox="0 0 716 228" role="img" aria-label="七日对照折线图">'
    for(let i=0;i<=4;i++) {
      const v=max*i/4
      str+='<path d="M62 '+y(v)+' H690" stroke="#dce4de"/>'+text(31,y(v)+4,fmt(v,k==='gini'?2:0))
    }
    if(target!=null) str+='<path d="M62 '+y(target)+' H690" stroke="#87948c" stroke-dasharray="6 5"/>'
    ys[0].forEach((_,i)=>str+=text(x(i),217,'D'+(i+1)))
    ys.forEach((series,s)=>{
      const c=s?'#007362':'#6446ab'
      series.forEach((v,i)=>{
        if(v==null) return
        const a=x(i), b=y(v)
        if(i && series[i-1]!=null) str+='<path d="M'+x(i-1)+' '+y(series[i-1])+' L'+a+' '+b+'" stroke="'+c+'" stroke-width="2.5" fill="none"/>'
        const title='<title>'+names[s]+' D'+(i+1)+' · '+fmt(v,k==='gini'?3:1)+'</title>'
        str+=s?'<path fill="'+c+'" d="M'+a+' '+(b-5)+'l5 5 -5 5 -5 -5z">'+title+'</path>':
          '<circle fill="'+c+'" cx="'+a+'" cy="'+b+'" r="4">'+title+'</circle>'
      })
    })
    $('chart').innerHTML=str+'</svg>'
    $('chartNote').textContent=(target===null?'数值越高，分布越集中。':'虚线为'+(k==='money'?'期初总额 ':'锚价 ')+target+' 点。')+
      ' 无观测则留空。价格偏离按有成交的物品日计算，原方案和修正版各有 '+runs().map(r=>r.summary.observed).join(' / ')+' 个观测，最多 21 个。'
  }
  function closeTable() {
    $('markets').innerHTML=table(['方案','物品','供给','需求','成交','均价','缺货','其他未成交'],
      runs().flatMap((r,i)=>r.days[value('day')].markets.map(m=>[tag(i),E.goods[m.g],m.supply,m.demand,m.sold,fmt(m.price),m.shortage,m.unmatched])))
  }
  function render(data) {
    stop()
    revision++
    report=data
    $('save').disabled=false
    const seed=data.params.seed
    $('title').textContent='七日对照 · 种子 '+seed
    $('metrics').innerHTML=table(['方案',...labels],runs().map((r,i)=>[tag(i),...E.metrics.map(k=>metric(r.summary[k],k))]))
    $('seeds').textContent='种子 '+seed+' 至 '+(seed+data.trials-1)+'，双方共用逐日随机条件。'
    $('bands').innerHTML=table(['指标','原方案均值（区间）','修正版均值（区间）','改善 / 持平 / 变差'],
      E.metrics.map((k,i)=>{
        const b=data.bands[k]
        return [labels[i],...modes.map(m=>metric(b[m].average,k)+'（'+metric(b[m].p10,k)+' – '+metric(b[m].p90,k)+'）'),
          b.better+' / '+b.tied+' / '+b.worse]
      }))
    $('money').innerHTML=table(['方案','期初','铸币','含补贴','维护回收','交易回收','期末','成交额'],
      runs().map((r,i)=>{const s=r.summary;return [tag(i),s.initial,s.minted,s.support,s.upkeep,s.fees,s.final,s.turnover]}))
    $('distribution').innerHTML=table(['期末余额','P10','中位数','P90',...E.groups.map(g=>g+'人均 / 份额')],
      runs().map((r,i)=>{const w=r.days[6].money;return [tag(i),w.p10,w.median,w.p90,...w.byGroup.map(g=>fmt(g.average)+' / '+metric(g.share))]}))
    chart()
    closeTable()
    seek(0)
  }

  const current=()=>custom?book.run:report.runs[$('mode').value]
  const person=id=>'#'+String(id+1).padStart(2,'0')
  function seek(n) {
    const run=current(), len=run.events.length
    const pos=Math.max(0,Math.min(n,len))
    const s=E.replay(run,custom?book.counts:report.params.counts,pos)
    $('cursor').max=len
    $('cursor').value=pos
    $('counter').textContent=pos+' / '+len
    const e=run.events[pos-1]
    $('jump').value=(e?.day??1)-1
    let desc='开市前 · 每人 '+E.start+' 点，无库存'
    if(e) {
      desc='第 '+e.day+' 日　'
      if(e.type==='open') desc+=person(e.id)+' 获得 '+e.mint+' 点'+(custom?'':'（含补贴 '+e.support+'）')+'，扣维护费 '+e.upkeep+'，产出 '+e.units+' 件'+E.goods[s.roles[e.id]]
      if(e.type==='trade') desc+=person(e.buyer)+' 向 '+person(e.seller)+' 买入 1 件'+E.goods[e.g]+'，支付 '+e.price+' 点，卖家实收 '+(e.price-e.fee)+'，回收 '+e.fee+(custom?'':'。买限价 '+e.bid+'，卖价 '+e.ask)
      if(e.type==='close') desc+=E.goods[e.g]+' 收盘 · 成交 '+e.sold+' / 需求 '+e.demand+'，缺货 '+e.shortage+'，其他未成交 '+e.unmatched
    }
    $('event').textContent=desc
    $('ledger').textContent='流通 '+s.total+' 点　累计铸币 +'+s.minted+'　维护 −'+s.upkeep+'　交易费 −'+s.fees+'　成交额 '+s.turnover
    $('actors').innerHTML=table(['角色','类型','钱包','库存品','件数'],s.wallets.map((v,i)=>[person(i),E.groups[s.roles[i]],v,E.goods[s.roles[i]],s.stock[i]]))
    if(pos===len) stop()
  }
  function stop() {
    if(timer!==null) clearInterval(timer)
    timer=null
    $('play').textContent='播放'
  }
  $('mode').onchange=()=>{stop();seek(0)}
  $('jump').onchange=()=>{stop();const i=value('jump');if(custom){const d=book.out.days[i];seek(d.before+(d.after>d.before?1:0));if(d.after===d.before){$('jump').value=i;$('event').textContent='第 '+(i+1)+' 日没有记录，余额和库存结转。'}}else seek(1+current().events.findIndex(e=>e.day===i+1))}
  $('cursor').oninput=()=>{stop();seek(value('cursor'))}
  $('prev').onclick=()=>{stop();seek(value('cursor')-1)}
  $('next').onclick=()=>{stop();seek(value('cursor')+1)}
  $('play').onclick=()=>{
    if(timer!==null) return stop()
    if(value('cursor')===current().events.length) seek(0)
    $('play').textContent='暂停'
    timer=setInterval(()=>seek(value('cursor')+1),220)
  }
  $('chartType').onchange=chart
  $('day').onchange=closeTable
const L=globalThis.MarketLedger
  let book=L.verify(L.sample), custom=false, simDirty=false, bookDirty=false
  function notice(text,bad=false) {
    $('feedback').textContent=text
    $('feedback').className=bad?'warning':''
  }
  function refreshButtons() {
    $('save').disabled=custom?bookDirty:simDirty
    $('save').textContent=custom?'导出账本 JSON':'导出回放 JSON'
    $('exportText').disabled=bookDirty
    $('copyRun').disabled=simDirty
    $('mode').hidden=custom
    $('simTab').setAttribute('aria-pressed',String(!custom))
    $('bookTab').setAttribute('aria-pressed',String(custom))
    $('book').hidden=!custom
    $('simulation').hidden=custom
    $('playerTitle').textContent=custom?'自定义流水回放':'仿真回放'
  }
  function showBook() {
    $('records').value=book.out.records
    $('proof').textContent='7 天守恒 · '+book.run.events.length+' 笔记录 · '+book.out.days.filter(d=>d.stated).length+' 天有申报 · 期末 '+book.out.summary.final+' 点'
    $('daily').innerHTML=table(['日','期初','铸币','维护','交易费','期末','点差'],
      book.out.days.map(d=>[d.day,d.initial,d.issued,d.charges,d.tax,d.total,d.cashGap]))
    $('inventory').innerHTML=table(['日',...E.goods,'成交件','件差','申报'],
      book.out.days.map(d=>[d.day,...d.end,d.units,d.itemGap,d.stated?'相符':'未填']))
  }
  function tab(flag) {
    revision++
    stop()
    custom=flag
    refreshButtons()
    seek(0)
    notice((custom?bookDirty:simDirty)?'存在未应用的修改。结果与回放仍为上次成功的记录。':'')
  }
  function applyBook(data) {
    book=data
    bookDirty=false
    showBook()
    tab(true)
    notice('七日点数和库存守恒复验通过。')
  }
  $('simTab').onclick=()=>tab(false)
  $('bookTab').onclick=()=>tab(true)
  $('records').oninput=()=>{
    revision++
    stop()
    bookDirty=true
    refreshButtons()
    notice('草稿已修改，请复验。表格与回放仍为上次通过的记录。')
    $('proof').textContent='草稿待复验 · 以下保留上次通过的日账'
  }
  $('verify').onclick=()=>{
    try {applyBook(L.verify($('records').value))}
    catch(err) {
      $('proof').textContent=err.message+' 已保留上次通过的结果。'
      notice($('proof').textContent,true)
    }
  }
  $('demoBook').onclick=()=>applyBook(L.verify(L.sample))
  $('copyRun').onclick=()=>{
    const data=L.fromRun(report.runs[$('copyMode').value],report.params.counts)
    applyBook(data)
    $('bookTab').focus()
  }
  $('toPlayer').onclick=()=>$('player').scrollIntoView()
  $('controls').oninput=()=>{
    revision++
    stop()
    simDirty=true
    refreshButtons()
    $('notice').textContent='参数已改，当前仍显示上次结果。请重新运行。'
  }
  function applySim(data) {
    fill(data.params)
    render(data)
    simDirty=false
    tab(false)
    $('notice').textContent='原方案与修正版各 7 天的点数和库存均已复验。'
  }
  $('controls').onsubmit=e=>{
    e.preventDefault()
    try {applySim(E.compare(params()))}
    catch {$('notice').textContent='请检查各参数范围和整数格式。'}
  }
  $('reset').onclick=()=>applySim(E.compare())
  function download(text,name,type) {
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([text],{type}))
    a.download=name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }
  $('save').onclick=()=>download(JSON.stringify(custom?book.out:report),custom?'market-ledger.json':'economy-'+report.params.seed+'.json','application/json')
  $('exportText').onclick=()=>download(book.out.records+'\n','market-ledger.txt','text/plain;charset=utf-8')
  $('load').onclick=()=>$('file').click()
  $('file').onchange=async e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(!file) return
    const token=++revision
    try {
      if(file.size>1048576) throw Error()
      const text=await file.text()
      if(token!==revision) return
      if(/^人数[,，]/.test(text.trim())) applyBook(L.verify(text))
      else {
        const obj=JSON.parse(text)
        if(obj?.schema===L.schema) applyBook(L.restore(obj))
        else {
          applySim(E.restore(text))
          notice('回放已重算，事件、日账和多种子统计一致。')
        }
      }
    } catch {
      if(token===revision) notice('回读失败，当前数据已保留。请核对格式、大小、流水与日终汇总。',true)
    }
  }
  showBook()
  applySim(E.compare())
})(globalThis.EconomySandbox)
