/* Read only normalized points. Never infer absent samples or DMA completion times. */
(function(root){
  'use strict'
  const C=root.CaptureViewer
  function extract(run,spec={},manual=null){
    const {op='first_loss',port='all',before=3,after=4}=spec
    if(!['first_loss','overwrite','fifo_full','truncated','uart_error','unknown','wrap','reset'].includes(op)||
        !['all','A','B'].includes(port)||![before,after].every(n=>Number.isInteger(n)&&n>=0&&n<=100))
      throw Error('无效触发条件或窗口长度')
    const hit=manual??(op==='first_loss'?C.firstLoss(run,port):C.select(run,{port,kind:op})[0])
    const result={op:manual?'manual':op,port:manual?manual.port:port,before,after,
      trigger:null,actualBefore:0,actualAfter:0,rows:[]}
    if(!hit)return result
    if(run.points[hit.index]!==hit)throw Error('触发点不属于当前记录')
    const start=Math.max(0,hit.index-before)
    const end=Math.min(run.points.length,hit.index+1+after)
    result.trigger=hit.index
    result.actualBefore=hit.index-start
    result.actualAfter=end-hit.index-1
    for(const p of run.points.slice(start,end)){
      const e=p.event
      result.rows.push({
        index:p.index,offset:p.index-hit.index,delta_us:p.time-hit.time,at_us:p.row.at_us,
        op:p.op,uart:p.port,event:p.id??null,sample:p.sample,
        source_chunks:e?e.sources.map(s=>s.chunk):p.chunk?[p.chunk.id]:[],
        raw_us:p.chunk?.t_us??null,calibrated_us:run.pipeline?p.chunk?.calibrated_us??null:null,
        rx_interval_us:run.pipeline?p.chunk?.interval_us??null:null,
        reason:p.reason,slot:p.row.slot??null,incoming:p.row.incoming_id??null,
        gap:p.op==='unknown'?[p.row.first,p.row.last]:null
      })
    }
    return result
  }

  function analyze(data){
    const run=C.normalize(data.primary)
    const raw=C.normalize(data.replay)
    const baseline=C.normalize(data.baseline)
    return {evidence:extract(run,data.trigger),summary:C.report(run),
      comparison:C.report(run,baseline),rawMetrics:raw.metrics}
  }

  const anchor=new WeakMap()
  function panel(run,chosen,go){
    const $=id=>document.getElementById(id)
    const el=(tag,content)=>{const n=document.createElement(tag);n.textContent=content;return n}
    const view=extract(run,root.CaptureSamples.trigger,anchor.get(run))
    const trigger=view.trigger===null?null:run.points[view.trigger]
    $('mark').disabled=!chosen
    $('mark').onclick=()=>{anchor.set(run,chosen);panel(run,chosen,go)}
    $('restore').onclick=()=>{anchor.delete(run);panel(run,chosen,go)}
    $('focus').disabled=!trigger
    $('focus').onclick=()=>go(trigger)
    $('contextTitle').textContent=trigger?
      '触发 T'+trigger.index+' · '+C.labels[trigger.op]+'  /  前 '+view.actualBefore+' · 后 '+view.actualAfter:
      '没有匹配的触发证据，可手动标记当前事件'
    const body=$('contextRows');body.replaceChildren()
    for(const r of view.rows){
      const tr=el('tr','')
      if(!r.offset)tr.className='hit'
      const jump=el('button','T'+r.index)
      jump.onclick=()=>go(run.points[r.index])
      const cell=el('td','');cell.append(jump);tr.append(cell)
      const ref=r.event===null?'':(' E'+r.event)
      const interval=r.rx_interval_us?'['+r.rx_interval_us.join(', ')+']':'未知'
      const more=r.incoming!=null?'覆盖者 E'+r.incoming:r.gap?'缺号 '+r.gap.join('–'):r.slot||''
      for(const value of [(r.delta_us>0?'+':'')+r.delta_us,
        r.uart+ref+(r.sample===null?'':' #'+r.sample),C.labels[r.op],r.raw_us??'—',
        r.calibrated_us??'—',interval,[more,r.reason].filter(Boolean).join(' · ')||'—']){
        tr.append(el('td',value))
      }
      body.append(tr)
    }
  }
  const api={extract,analyze,panel}
  root.KitEvidence=api
})(globalThis)
