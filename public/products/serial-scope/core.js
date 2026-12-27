/* File-friendly local API. Pure projection of replay and pipeline results. */
(function (root) {
  'use strict'
  const ports = ['A', 'B']
  const clockOps = ['wrap','reset','gap','jitter','break']
  const rxOps = ['enqueue','truncated','uart_error','fifo_full']
  const dmaOps = ['write','overwrite','read_start','read_ok','read_stale']
  const lossOps = ['truncated','uart_error','fifo_full','overwrite']
  const outcomes = ['processed','overwrite','fifo_full','truncated','uart_error']
  const labels = Object.freeze({
    wrap:'计数回绕', reset:'时钟重启', gap:'时钟断点', jitter:'时钟回退', break:'显式分段',
    unknown:'无证据缺号', enqueue:'进入队列', truncated:'传输截断', uart_error:'串口坏帧',
    fifo_full:'队列拒收', write:'写入 DMA', overwrite:'生产覆盖', read_start:'开始读取',
    read_ok:'处理完成', read_stale:'失效读结束', received:'有效帧', processed:'处理完成'
  })
  function check(ok, path) {
    if (!ok) throw new Error('缺失、无效或不一致的字段 · '+path)
  }
  function object(v, fields, path) {
    check(v && typeof v==='object' && !Array.isArray(v),path)
    for (const k of fields.split(' ')) check(Object.hasOwn(v,k),path+'.'+k)
  }
  function list(v, path) { check(Array.isArray(v),path); return v }
  function int(v, path, min = Number.MIN_SAFE_INTEGER) {
    check(Number.isSafeInteger(v) && v >= min,path); return v
  }
  function ref(v, array, path) {
    int(v,path,0); check(v<array.length,path); return array[v]
  }
  function interval(v, path) {
    if (v===null) return
    check(Array.isArray(v) && v.length===2,path)
    int(v[0],path); int(v[1],path,v[0])
  }
  const hex = v => typeof v==='string' && /^(?:[\da-f]{2})+$/i.test(v)
  function validateUART(u, pipeline, projected) {
    object(u,'offset_us chunks events stats','uart')
    object(u.stats,'A B','stats')
    check(u.offset_us && typeof u.offset_us==='object' && !Array.isArray(u.offset_us),'offset_us')
    for(const [port,value] of Object.entries(u.offset_us)){
      check(ports.includes(port),'offset_us');int(value,'offset_us')
    }
    const chunks = list(u.chunks,'chunks')
    chunks.forEach((c,i)=>{
      const p='chunks['+i+']'
      object(c,'id uart t_us sync_us hex note clamped_us',p)
      const marker=projected && pipeline && c.hex==='' && clockOps.includes(c.transition)
      check(c.id===i && ports.includes(c.uart) && (hex(c.hex)||marker) && typeof c.note==='string',p)
      int(c.t_us,p+'.t_us',0); int(c.sync_us,p+'.sync_us'); int(c.clamped_us,p+'.clamped_us',0)
      if (pipeline) {
        object(c,'play_us calibrated_us interval_us transition segment unwrapped_us extrapolated play_delay_us',p)
        check([null,'start',...clockOps].includes(c.transition),p+'.transition')
        int(c.segment,p+'.segment',0);int(c.unwrapped_us,p+'.unwrapped_us',0)
        int(c.play_us,p+'.play_us'); int(c.calibrated_us,p+'.calibrated_us')
        interval(c.interval_us,p+'.interval_us')
      }
    })
    let previous = -Infinity
    list(u.events,'events').forEach((e,i)=>{
      const p='events['+i+']'
      object(e,'uart kind sync_us raw_hex sources notes byte',p)
      check(ports.includes(e.uart) && hex(e.raw_hex),p)
      int(e.sync_us,p+'.sync_us'); int(e.byte,p+'.byte',0)
      list(e.notes,p+'.notes')
      const src=list(e.sources,p+'.sources')
      check(src.length,p+'.sources')
      const bytes=src.map(s=>{
        object(s,'chunk start stop',p+'.sources')
        const c=ref(s.chunk,chunks,p+'.chunk')
        int(s.start,p+'.start',0); int(s.stop,p+'.stop',s.start+1)
        check(c.uart===e.uart && s.stop*2<=c.hex.length,p+'.source')
        return c.hex.slice(s.start*2,s.stop*2)
      }).join('')
      check(bytes.toLowerCase()===e.raw_hex.toLowerCase(),p+'.raw_hex')
      const c=chunks[src.at(-1).chunk]
      check(c.sync_us===e.sync_us,p+'.sync_us')
      if(e.kind==='frame') {
        int(e.sample,p+'.sample',0); check(typeof e.text==='string',p+'.text')
      } else {
        check(e.kind==='error' && list(e.issues,p+'.issues').length,p+'.kind')
      }
      if (pipeline) {
        object(e,'id t_us calibrated_us interval_us play_us outcome cross_segment segment unwrapped_us',p)
        check(typeof e.cross_segment==='boolean' && e.segment===c.segment && e.unwrapped_us===c.unwrapped_us,p+'.segment')
        check(e.id===i && outcomes.includes(e.outcome),p+'.id/outcome')
        check(e.t_us===c.t_us && e.play_us===c.play_us && e.calibrated_us===c.calibrated_us,p+'.clock')
        interval(e.interval_us,p+'.interval_us')
        check(JSON.stringify(e.interval_us)===JSON.stringify(c.interval_us),p+'.interval_us')
        if(e.kind==='error') check(e.outcome===(e.issues.includes('truncated')?'truncated':'uart_error'),p+'.outcome')
        else {
          check(['processed','overwrite','fifo_full'].includes(e.outcome),p+'.outcome')
          int(e.queue_before,p+'.queue_before',0);int(e.eligible_tick,p+'.eligible_tick',1)
          if(e.outcome==='processed'||e.read) {
            object(e.read,'sample start end ok',p+'.read')
            check(e.read.sample===e.dma_id && e.read.ok===(e.outcome==='processed'),p+'.read')
          }
          if(e.outcome!=='fifo_full') {
            int(e.dma_id,p+'.dma_id',0); int(e.write_tick,p+'.write_tick',1)
            check(typeof e.slot==='string' && /^[AB]\[\d+\]$/.test(e.slot),p+'.slot')
          }
          if(e.outcome==='overwrite') {
            object(e.loss,'tick sample incoming',p+'.loss')
            const incoming=ref(e.incoming_id,u.events,p+'.incoming_id')
            check(e.loss.sample===e.dma_id && incoming.dma_id===e.loss.incoming &&
              incoming.write_tick===e.loss.tick && incoming.slot===e.slot,p+'.loss')
          }
        }
      }
      const at=pipeline?e.play_us:e.sync_us
      check(at>=previous,p+'.order'); previous=at
    })
    for(const port of ports) {
      const s=u.stats[port]
      object(s,'unique frames errors lost missing','stats.'+port)
      for(const k of ['unique','frames','errors','lost']) int(s[k],'stats.'+port+'.'+k,0)
      check(list(s.missing,'missing').every(a=>Array.isArray(a) && a.length===2),'missing')
      for(const [a,b] of s.missing){int(a,'missing',0);int(b,'missing',a)}
      check(s.frames===u.events.filter(e=>e.uart===port && e.kind==='frame').length &&
        s.errors===u.events.filter(e=>e.uart===port && e.kind==='error').length,'stats.'+port)
    }
  }

  function validatePipeline(r) {
    object(r,'schema settings origin_us summary missing_ranges unbounded_clock uart dma sensitivity trace','pipeline')
    check(r.schema===1,'schema')
    int(r.origin_us,'origin_us')
    object(r.settings,'rate size cost poll mode fifo','settings')
    for (const k of ['size','cost','poll','fifo']) int(r.settings[k],'settings.'+k,1)
    check(['irq','poll'].includes(r.settings.mode),'settings.mode')
    check((typeof r.settings.rate==='string' && r.settings.rate.trim()) ||
      (Number.isSafeInteger(r.settings.rate) && r.settings.rate>0),'settings.rate')
    object(r.uart,'models config','uart')
    object(r.uart.config,'anchors breaks modulus_us max_gap_us jitter_us bound_us max_ppm','config')
    for(const m of list(r.uart.models,'models'))object(m,'uart segment first last status ppm ppm_range accepted rejected unresolved','models')
    object(r.dma,'engine reads losses mode','dma')
    check(['original','sparse','empty'].includes(r.dma.engine) && r.dma.mode===r.settings.mode,'dma.engine')
    if(r.dma.engine!=='empty')object(r.dma.config,'size blocks cost poll','dma.config')
    for(const read of list(r.dma.reads,'dma.reads'))object(read,'sample start end ok','dma.reads')
    for(const loss of list(r.dma.losses,'dma.losses'))object(loss,'tick sample incoming','dma.losses')
    for(const part of list(r.unbounded_clock,'unbounded_clock'))object(part,'uart first_chunk last_chunk status','unbounded_clock')
    for(const gap of list(r.missing_ranges,'missing_ranges'))object(gap,'uart first last count reason header_event previous_id next_id','missing_ranges')
    const {events,chunks}=r.uart
    const changed=new Set()
    if(r.sensitivity!==null) {
      object(r.sensitivity,'early late','sensitivity')
      for(const side of ['early','late']) {
        const s=r.sensitivity[side]
        object(s,'changed_ids counts','sensitivity.'+side)
        for(const id of list(s.changed_ids,'changed_ids')) {
          check(ref(id,events,'changed_ids').kind==='frame','changed_ids');changed.add(id)
        }
      }
    }
    const counts = Object.fromEntries(outcomes.map(k=>[k,0]))
    for(const e of events) counts[e.outcome]++
    let previous=r.origin_us, wraps=0, unknown=0
    const ops=events.map(()=>[])
    list(r.trace,'trace').forEach((t,i)=>{
      const p='trace['+i+']'
      object(t,'at_us op uart tick',p)
      int(t.at_us,p+'.at_us',previous); previous=t.at_us
      check(ports.includes(t.uart),p+'.uart')
      if(t.op==='unknown') {
        int(t.first,p+'.first',0); int(t.last,p+'.last',t.first)
        check(ref(t.next_id,events,p+'.next_id').uart===t.uart,p+'.next_id')
        unknown+=t.last-t.first+1
      } else if(clockOps.includes(t.op)) {
        const c=ref(t.chunk,chunks,p+'.chunk')
        check(c.transition===t.op && c.uart===t.uart && c.play_us===t.at_us,p+'.clock')
        if(t.op==='wrap') wraps++
      } else {
        check([...rxOps,...dmaOps].includes(t.op),p+'.op')
        object(t,'event_id sample chunk dma_id slot outcome t_us calibrated_us play_us',p)
        const e=ref(t.event_id,events,p+'.event_id')
        check(t.uart===e.uart && t.outcome===e.outcome && t.chunk===e.sources.at(-1).chunk &&
          t.sample===(e.sample??null) && t.dma_id===(e.dma_id??null) && t.slot===(e.slot??null) &&
          t.play_us===e.play_us && t.t_us===e.t_us && t.calibrated_us===e.calibrated_us,p+'.event')
        if(rxOps.includes(t.op)) {
          check(t.at_us===e.play_us && t.raw_hex===e.raw_hex && t.queue_before===(e.queue_before??null),p+'.arrival')
        } else int(t.tick,p+'.tick',1)
        if(t.op==='overwrite')check(t.incoming_id===e.incoming_id && t.tick===e.loss?.tick,p+'.incoming_id')
        if(t.op==='write')check(t.tick===e.write_tick,p+'.tick')
        ops[t.event_id].push(t.op)
      }
    })
    events.forEach((e,i)=>{
      const expected=e.outcome==='processed'?['enqueue','write','read_start','read_ok']:
        e.outcome==='overwrite'?['enqueue','write',...(e.read?['read_start','read_stale']:[]),'overwrite']:[e.outcome]
      check(expected.sort().join()===ops[i].sort().join(),'trace ↔ events['+i+']')
    })
    counts.valid_frames=counts.processed+counts.overwrite+counts.fifo_full
    counts.wraps=wraps;counts.unknown_samples=unknown
    object(r.summary,Object.keys(counts).join(' '),'summary')
    for(const k of Object.keys(counts))check(r.summary[k]===counts[k],'summary.'+k)
    check(r.dma.losses.length===counts.overwrite,'dma.losses')
    return changed
  }
  function track(op,port) {
    if(clockOps.includes(op) || op==='unknown')return 'clock'
    if(op==='fifo_full')return 'fifo'
    if(['write','overwrite'].includes(op))return 'dma'
    if(op.startsWith('read_'))return 'cpu'
    return port
  }
  function normalize(input,projected=false) {
    const r=typeof input==='string'?JSON.parse(input.replace(/^\uFEFF/,'')):input
    check(r && typeof r==='object','JSON')
    const pipeline='schema' in r || 'trace' in r || 'uart' in r
    const u=pipeline?r.uart:r
    validateUART(u,pipeline,projected===true)
    const changed=pipeline?validatePipeline(r):new Set()
    const origin=pipeline?r.origin_us:u.events[0]?.sync_us??0
    const trace=pipeline?r.trace:u.events.map((e,id)=>({
      at_us:e.sync_us,uart:e.uart,event_id:id,chunk:e.sources.at(-1).chunk,
      op:e.kind==='frame'?'received':e.issues.includes('truncated')?'truncated':'uart_error'
    }))
    const points=trace.map((row,index)=>{
      const {op,uart:port,event_id:id}=row
      const e=u.events[id], c=u.chunks[row.chunk]
      const rx=rxOps.includes(op) || op==='received'
      const time=int(row.at_us-origin,'relative_us',0)
      const band=pipeline && (rx || clockOps.includes(op)) && c?.interval_us?
        c.interval_us.map(t=>int(t-origin,'interval_us')):null
      const affected=changed.has(id)
      const reason=op==='unknown'?'缺少丢失时刻':!pipeline?'无校准区间':
        !c?.interval_us?'缺少参考时钟':affected?'端点试算结果变化':
        e?.cross_segment?'跨越时钟段':c.play_us!==c.calibrated_us?'回放时间已钳制':
        c.extrapolated?'区间外推':r.sensitivity===null?'全局时序未验证':null
      return {index,time,op,port,id,track:track(op,port),sample:e?.sample??null,
        band,reason,affected,loss:lossOps.includes(op),event:e,chunk:c,row}
    })
    const count=op=>points.reduce((n,p)=>n+(p.op===op),0)
    const metrics={frames:u.stats.A.frames+u.stats.B.frames,truncated:count('truncated'),uart_error:count('uart_error'),
      overwrite:pipeline?count('overwrite'):null,fifo_full:pipeline?count('fifo_full'):null,
      processed:pipeline?count('read_ok'):null,missing:u.stats.A.lost+u.stats.B.lost,
      affected:pipeline && r.sensitivity!==null?changed.size:null}
    return {pipeline,origin,points,metrics,settings:pipeline?r.settings:null,
      duration:points.at(-1)?.time??0, events:u.events,stats:u.stats}
  }

  function select(run,{port='all',kind='all',start=-Infinity,end=Infinity}={}) {
    return run.points.filter(p=>p.time>=start && p.time<=end && (port==='all'||p.port===port) &&
      (kind==='all'||(kind==='loss' && p.loss)||(kind==='uncertain' && p.reason)||
       (kind==='clock' && p.track==='clock')||p.op===kind))
  }
  function firstLoss(run,port='all') {
    return run.points.find(p=>p.loss && (port==='all'||p.port===port))??null
  }
  function windowAt(total,width,center) {
    total=Math.max(1,total)
    width=Math.max(1,Math.min(total,Math.round(width)))
    const start=Math.max(0,Math.min(total-width,Math.round(center-width/2)))
    return {start,end:start+width}
  }
  function counterpart(other,p) {
    if(!p || p.sample===null)return null
    const matches=other.points.filter(q=>q.port===p.port && q.sample===p.sample &&
      (rxOps.includes(q.op)||q.op==='received'))
    return matches.length===1?matches[0]:null
  }
  function compare(a,b) {
    const diff={}
    for(const k of Object.keys(a.metrics)) {
      const x=a.metrics[k],y=b.metrics[k]
      diff[k]=x===null||y===null?null:y-x
    }
    return diff
  }
  // 只导出封闭枚举、相对时间和汇总数字，禁止透传输入对象。
  function report(a,b=null) {
    function describe(run) {
      const first=firstLoss(run)
      const causes=lossOps.map(code=>{
        const hits=run.points.filter(p=>p.op===code)
        if(!hits.length)return null
        return {code,count:hits.length,first_delta_us:hits[0].time,uncertain:hits.filter(p=>p.reason).length}
      }).filter(Boolean)
      return {format:run.pipeline?'pipeline-v1':'uart-replay',metrics:run.metrics,
        first:first?{code:first.op,delta_us:first.time,uncertain:!!first.reason}:null,causes,
        unknown_samples:run.pipeline?run.points.reduce((n,p)=>n+(p.op==='unknown'?p.row.last-p.row.first+1:0),0):null}
    }
    return {schema:'capture-summary-1',scope:'full-run',basis:'offline-replay',primary:describe(a),
      secondary:b?describe(b):null,delta:b?compare(a,b):null,
      caveat:'时间相对各自起点。坏帧与缺号可能重叠。DMA 为模型结果，空值表示无证据。'}
  }
  const api={normalize,select,firstLoss,windowAt,counterpart,compare,report,labels}
  if(typeof module==='object' && module.exports)module.exports=api
  else root.CaptureViewer=api
})(globalThis)
