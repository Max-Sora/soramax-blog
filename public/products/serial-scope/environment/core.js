/* Shared by the offline browser and Node. No I/O. */
(function(root){
  'use strict'
  const sensors=[
    {key:'temp',name:'温度',label:'TEMP',unit:'°C',ascii:'C',scale:10,color:'#bc5230'},
    {key:'rh',name:'相对湿度',label:'RH',unit:'%RH',ascii:'%',scale:10,color:'#1967a3'},
    {key:'lux',name:'光照',label:'LIGHT',unit:'lx',ascii:'lx',scale:1,color:'#9a6917'},
    {key:'noise',name:'噪声',label:'NOISE',unit:'dB',ascii:'dB',scale:10,color:'#087466'}
  ]
  const keys=['missing','stale','stuck']
  function check(ok,field){if(!ok)throw Error('缺失或无效字段 '+field)}
  const valid=(x,min=0)=>Number.isSafeInteger(x)&&x>=min
  function validate(r){
    check(r?.version===1&&r.kind==='simulation'&&r.pipeline?.schema===1,'simulation / pipeline v1')
    check(typeof r.epoch==='string' && r.epoch.endsWith('Z') && Number.isFinite(Date.parse(r.epoch)),'epoch')
    check(valid(r.period_us,1000)&&valid(r.deadline_us)&&r.deadline_us<r.period_us,'period / deadline')
    check(valid(r.slots,1)&&r.slots<=10000&&valid(r.slots*r.period_us),'slots')
    check(valid(r.stale_minutes)&&valid(r.stuck_samples,2),'alarm settings')
    const p=r.pipeline
    check(Array.isArray(p.events)&&Array.isArray(p.changes)&&Array.isArray(p.missing_ranges)&&p.summary,'pipeline')
    const seen=new Set()
    for(const e of p.events){
      check(valid(e.sample)&&e.sample<r.slots&&!seen.has(e.sample),'sample')
      seen.add(e.sample)
      check(valid(e.segment)&&valid(e.play_us)&&valid(e.available_us,e.play_us),'event time')
      check(e.interval_us===null || Array.isArray(e.interval_us)&&e.interval_us.length===2&&
        e.interval_us.every(n=>Number.isSafeInteger(n))&&e.interval_us[0]<=e.interval_us[1],'interval_us')
      check(['processed','overwrite','fifo_full'].includes(e.outcome),'outcome')
      if(e.outcome==='processed'){
        check(Array.isArray(e.values)&&e.values.length===4&&e.values.every(n=>n===null||Number.isSafeInteger(n)),'values')
        const [,rh,lux]=e.values
        check((rh===null||rh>=0&&rh<=1000)&&(lux===null||lux>=0),'humidity / lux')
      }
    }
    for(const change of p.changes){
      check(valid(change.play_us)&&valid(change.segment)&&['start','reset','wrap','break','gap','jitter'].includes(change.transition),'clock transition')
    }
    return r
  }

  function replay(input){
    const r=validate(input), p=r.pipeline
    const arrivals=p.events.slice().sort((a,b)=>a.available_us-b.available_us||a.sample-b.sample)
    const clocks=p.changes.slice().sort((a,b)=>a.play_us-b.play_us)
    const history=[],alerts=[]
    let segment=0,ci=0,ai=0
    const fresh=()=>sensors.map(()=>({value:null,sample:null,run:0}))
    let memory=fresh()
    for(let i=0;i<r.slots;i++){
      const time=i*r.period_us,now=time+r.deadline_us
      const transitions=[],delivered=[]
      while(ci<clocks.length && clocks[ci].play_us<=now){
        const c=clocks[ci++]
        transitions.push(c.transition)
        if(['reset','break','gap'].includes(c.transition)){
          memory=fresh()
          segment=c.segment
        }
      }
      let current=null
      while(ai<arrivals.length && arrivals[ai].available_us<=now){
        const event=arrivals[ai++]
        check(event.sample<=i,'future sample')
        if(event.segment!==segment)continue
        delivered.push({sample:event.sample,outcome:event.outcome})
        if(event.sample===i)current=event
        if(event.outcome!=='processed'||event.sample===i)continue
        // A late completion can update a held value, never its original sampling time.
        event.values.forEach((v,k)=>{
          if(v!==null && (memory[k].sample??-1)<event.sample)
            memory[k]={sample:event.sample,value:v,run:0}
        })
      }
      const readings=sensors.map((sensor,k)=>{
        const v=current?.outcome==='processed'?current.values[k]:null
        const previous=memory[k]
        const run=v===null?0:previous.sample===i-1&&previous.value===v?previous.run+1:1
        if(v!==null)memory[k]={sample:i,value:v,run}
        else memory[k].run=0
        const m=memory[k]
        const ageUs=m.sample===null?null:now-m.sample*r.period_us
        const stale=ageUs!==null && ageUs>r.stale_minutes*60000000
        const stuck=run>=r.stuck_samples
        return {key:sensor.key,value:v===null?null:v/sensor.scale,
          held:m.value===null?null:m.value/sensor.scale,lastSample:m.sample,ageUs,run,
          missing:v===null,stale,stuck}
      })
      const reset=transitions.includes('reset')
      const counts=Object.fromEntries(keys.map(key=>[key,readings.filter(x=>x[key]).length]))
      const frame={i,time,now,reset,segment,transitions,delivered,readings,counts,
        outcome:current?.outcome??'deadline',interval:current?.interval_us??null}
      frame.alarm=reset||keys.some(k=>counts[k]>0)
      if(reset)alerts.push({slot:i,kind:'reset',channels:[]})
      for(const kind of keys){
        const channels=readings.filter(x=>x[kind] && (reset||!history.at(-1)?.readings.find(y=>x.key===y.key)?.[kind])).map(x=>x.key)
        if(channels.length)alerts.push({slot:i,kind,channels})
      }
      history.push(frame)
    }
    return {history,alerts}
  }

  function paper(input,frame){
    const iso=us=>new Date(Date.parse(input.epoch)+Math.floor(us/1000)).toISOString()
    const now=iso(frame.now)
    const validTimes=frame.readings.filter(v=>v.lastSample!==null).map(v=>v.lastSample*input.period_us)
    const updated=validTimes.length?iso(Math.min(...validTimes)):now
    const rows=frame.readings.map((r,k)=>{
      const s=sensors[k]
      const flags=keys.filter(key=>r[key]).map(key=>key==='missing'?'MISS':key.toUpperCase())
      const value=r.held===null?'--':(r.missing?'~':'')+r.held+s.ascii
      return {event_id:s.key,title:s.label+' '+value+' '+(flags.join(' ')||'OK'),
        start_at:r.lastSample===null?now:iso(r.lastSample*input.period_us)}
    })
    rows.push({event_id:'clock',title:'SLOT '+frame.i+' / SEG '+frame.segment+' / '+(frame.transitions.join(',').toUpperCase()||'RUN'),start_at:now})
    rows.push({event_id:'alarm',title:'MISS '+frame.counts.missing+' STALE '+frame.counts.stale+' STUCK '+frame.counts.stuck,start_at:now})
    const status=!validTimes.length?'NO DATA':frame.reset?'RESET':frame.alarm?'ALERT':'OK'
    return {schedule:{selected:rows.map(e=>e.event_id)},source:{events:rows},
      state:{updated_at:updated,status:'ENV SIM / '+status},now,timezone:'UTC',stale_minutes:input.stale_minutes}
  }
  const api={sensors,validate,replay,paper}
  if(typeof module==='object'&&module.exports)module.exports=api
  else root.EnvironmentBuffer=api
})(globalThis)
