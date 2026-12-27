// Pure projections for both classic browser scripts and Node.
(function (root) {
  'use strict'
  const schema = 'clock-links/1'
  const integer = Number.isSafeInteger
  const natural = x => integer(x) && x >= 0
  const port = x => x === 'A' || x === 'B'
  const cut = new Set(['start','reset','break','gap'])
  const unknown = new Set(['no_anchors','no_majority','ambiguous'])
  const key = e => e.uart + '@' + e.byte
  function check(ok, message) {
    if (!ok) throw Error('数据不一致 · ' + message)
  }
  function equal(a,b) {
    if (a === b) return true
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
        Array.isArray(a) !== Array.isArray(b)) return false
    const keys = Object.keys(a)
    return keys.length === Object.keys(b).length &&
      keys.every(k => Object.hasOwn(b,k) && equal(a[k],b[k]))
  }
  function sameBase(base, other, name) {
    check(other && Object.keys(base).every(k=>equal(base[k],other[k])), name)
  }

  // Closed intervals. Equal endpoints leave order unresolved, even across ports.
  function relation(a,b) {
    if (a.cross_segment || b.cross_segment) return 'isolated'
    const x=a.interval_us, y=b.interval_us
    if (!x || !y) return 'unknown'
    return x[1]<y[0] ? 'before' : y[1]<x[0] ? 'after' : 'overlap'
  }

  function validateChunks(chunks) {
    const prior = new Map()
    for (const [i,c] of chunks.entries()) {
      check(Object.keys(c).sort().join(' ')==='anchor calibrated_us extrapolated interval_us model play_us segment size sync_us t_us transition uart unwrapped_us','块字段 '+i)
      const p = prior.get(c.uart)
      const span = c.interval_us
      check(port(c.uart) && natural(c.size) && c.size>0 && natural(c.segment) &&
        natural(c.t_us) && natural(c.unwrapped_us) && integer(c.sync_us) &&
        integer(c.calibrated_us) && integer(c.play_us), '块 '+i)
      check(c.play_us === Math.max(p?.play_us ?? -Infinity,c.calibrated_us), '回放钳制 '+i)
      check(c.segment === (p ? p.segment+Number(cut.has(c.transition)) : 0) &&
        (p ? [null,'wrap','jitter','reset','break','gap'].includes(c.transition)
           : c.transition==='start'), '分段 '+i)
      check([null,'accepted','rejected','unresolved'].includes(c.anchor),'同步点 '+i)
      check(unknown.has(c.model) || ['fitted','offset_only','two_point','weak_span'].includes(c.model),'模型 '+i)
      check(unknown.has(c.model) ? span===null && c.extrapolated===null :
        typeof c.extrapolated==='boolean' && Array.isArray(span) && span.length===2 &&
        span.every(integer) && span[0]<=c.calibrated_us && c.calibrated_us<=span[1], '区间 '+i)
      if (p && c.segment===p.segment) check(c.model===p.model,'段模型 '+i)
      prior.set(c.uart,c)
    }
  }

  // Source order is solely for presentation and local UART sequence checks.
  function derive(chunks,records) {
    check(Array.isArray(chunks) && Array.isArray(records),'帧表')
    validateChunks(chunks)
    const lane={A:[],B:[]}
    chunks.forEach((c,i)=>lane[c.uart].push(i))
    const cursor = {A:{i:0,pos:0,byte:0},B:{i:0,pos:0,byte:0}}
    const states = new Map()
    const global = {A:{seen:new Set(),max:-1},B:{seen:new Set(),max:-1}}
    let previousEnd=-1
    const summary = {events:records.length,original_flags:0,local_flags:0,withdrawn:0,
                     isolated:0,unknown:0,wraps:0,resets:0}
    for (const c of chunks) {
      if(c.transition==='wrap') summary.wraps++
      if(c.transition==='reset') summary.resets++
    }
    const rows = records.map(r=>{
      const {uart,byte,sources,sample,original}=r
      check(port(uart) && byte===cursor[uart].byte && Array.isArray(sources) && sources.length,'来源 '+key(r))
      check(sample===null ? original==='error' : natural(sample) &&
        ['ok','duplicate','late'].includes(original),'样本 '+key(r))
      if(sample!==null){
        const old=global[uart]
        const flag=old.seen.has(sample)?'duplicate':sample<old.max?'late':'ok'
        check(original===flag,'原序列 '+key(r))
        old.max=Math.max(old.max,sample)
        old.seen.add(sample)
      }
      const at=cursor[uart]
      for (const s of sources) {
        check(Object.keys(s).sort().join(' ')==='chunk start stop' &&
          natural(s.chunk) && lane[uart][at.i]===s.chunk && at.pos===s.start &&
          natural(s.stop) && s.stop>s.start && s.stop<=chunks[s.chunk].size,'字节范围 '+key(r))
        at.byte+=s.stop-s.start
        at.pos=s.stop
        if(at.pos===chunks[s.chunk].size) {at.i++;at.pos=0}
      }
      const end=sources.at(-1).chunk, last=chunks[end]
      check(end>=previousEnd,'末块顺序')
      previousEnd=end
      const cross_segment=sources.some(s=>chunks[s.chunk].segment!==last.segment)
      const segment=last.segment, session=uart+'/'+segment
      if(!states.has(session)) states.set(session,{seen:new Map(),max:-1})
      const st=states.get(session)
      let local='ok', prior=null
      if (cross_segment) {local='isolated';summary.isolated++}
      else if (sample===null) local='error'
      else {
        if (st.seen.has(sample)) {
          local='duplicate'
          prior=st.seen.get(sample)
        } else {
          if (sample<st.max) local='late'
          st.seen.set(sample,key(r))
          st.max=Math.max(st.max,sample)
        }
      }
      const flag=x=>x==='duplicate'||x==='late'
      const withdrawn=flag(original)&&local==='ok'
      if(flag(original)) summary.original_flags++
      if(flag(local)) summary.local_flags++
      if(withdrawn) summary.withdrawn++
      if(!last.interval_us) summary.unknown++
      return {id:key(r),uart,byte,sources,sample,original,session,segment,end,
        t_us:last.t_us,sync_us:last.sync_us,calibrated_us:last.calibrated_us,
        play_us:last.play_us,interval_us:last.interval_us,cross_segment,local,prior,withdrawn}
    })
    for(const u of ['A','B']) check(cursor[u].i===lane[u].length,'未覆盖尾部 '+u)
    return {schema,chunks,rows,summary}
  }

  function build(replay,clock) {
    check(Array.isArray(replay.events) && Array.isArray(clock.events) &&
      replay.events.length===clock.events.length && replay.chunks.length===clock.chunks.length &&
      equal(replay.offset_us,clock.offset_us) && equal(replay.stats,clock.stats),'日志配对')
    const models=new Map(clock.models.map(m=>[m.uart+'/'+m.segment,m.status]))
    const chunks=clock.chunks.map((c,i)=>{
      sameBase(replay.chunks[i],c,'块 '+i)
      check(c.id===i && /^(?:[0-9a-f]{2})+$/i.test(c.hex),'块号或十六进制 '+i)
      const {uart,segment,transition,t_us,sync_us,calibrated_us,unwrapped_us,play_us,
        interval_us,extrapolated}=c
      return {uart,segment,transition,size:c.hex.length/2,t_us,sync_us,calibrated_us,
        unwrapped_us,play_us,interval_us,extrapolated,anchor:c.anchor??null,
        model:models.get(uart+'/'+segment)}
    })
    const events=new Map(clock.events.map(e=>[key(e),e]))
    const records=replay.events.map(e=>{
      const id=key(e), match=events.get(id)
      sameBase(e,match,id)
      events.delete(id)
      const last=chunks[e.sources.at(-1).chunk]
      check(['segment','t_us','unwrapped_us','play_us','calibrated_us','interval_us','sync_us']
        .every(k=>equal(match[k],last[k])) && match.cross_segment===
        e.sources.some(s=>chunks[s.chunk].segment!==last.segment), '帧时基 '+id)
      const raw=e.sources.map(s=>replay.chunks[s.chunk].hex.slice(2*s.start,2*s.stop)).join('')
      check(raw.toLowerCase()===e.raw_hex.toLowerCase() && ['frame','error'].includes(e.kind),'帧原文 '+id)
      return {uart:e.uart,byte:e.byte,sources:e.sources,sample:e.kind==='frame'?e.sample:null,
              original:e.kind==='frame'?e.sequence??'ok':'error'}
    })
    records.sort((a,b)=>a.sources.at(-1).chunk-b.sources.at(-1).chunk ||
      a.sources.at(-1).stop-b.sources.at(-1).stop)
    return structuredClone(derive(chunks,records))
  }

  function readTable(value) {
    const obj=typeof value==='string'?JSON.parse(value.replace(/^\uFEFF/,'')):value
    check(obj?.schema===schema && Array.isArray(obj.rows),'需要 clock-links/1')
    const rebuilt=derive(obj.chunks,obj.rows)
    check(equal(obj,rebuilt),'派生字段或统计')
    return structuredClone(rebuilt)
  }
  const api={relation,build,readTable}
  if(typeof module==='object') module.exports=api
  else root.ClockLinks=api
})(globalThis)
