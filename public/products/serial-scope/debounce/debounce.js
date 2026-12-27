/* Shared, deterministic functions. No DOM and no filesystem access. */
(function(root){
  'use strict'
  const names=Object.freeze({delay:'定时复核',integrator:'饱和积分',fsm:'四态消抖'})
  const methods=Object.keys(names)
  const basic='time_us,raw,truth', full=basic+',device_us,transition'
  function requireValue(ok,why){if(!ok)throw new Error(why)}
  function natural(text,path){
    requireValue(/^\d+$/.test(text) && Number.isSafeInteger(+text),path+' 需要非负安全整数')
    return +text
  }
  function parseCSV(text){
    const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/)
    const header=lines.shift().trim()
    requireValue(header===basic || header===full,'表头应为 '+basic+' 或 '+full)
    const raw=[],truth=[],markers=[]
    let last=-1
    for(const [i,line] of lines.entries()){
      const path='第 '+(i+2)+' 行'
      const cols=line.split(',').map(v=>v.trim())
      requireValue(cols.length===(header===basic?3:5),path+' 列数不符')
      const [time,a,b,device,transition]=cols
      const t=natural(time,path+' time_us')
      requireValue(t>=last,path+' 校准时间倒退，请先校时')
      requireValue((a||b) && [a,b].every(v=>['','0','1'].includes(v)),path+' 电平需为 0 或 1，至少一路有值')
      if(header===full){
        const tick=natural(device,path+' device_us')
        requireValue(!a || !b,path+' 带设备时间的行只能描述一路')
        requireValue(['','start','wrap','jitter'].includes(transition),path+' 存在重启或断点，请分段导入')
        if(transition && transition!=='start')markers.push({t,type:transition,port:a?'A':'B',tick})
      }
      for(const [v,series] of [[a,raw],[b,truth]]){
        if(v==='')continue
        requireValue(!series.length || t>series.at(-1).t,path+' 同一路不能重用时间戳')
        series.push({t,v:+v})
      }
      last=t
    }
    requireValue(raw.length>=2,'至少需要两个 A 路采样')
    requireValue(truth.length && truth[0].v===0 && truth[0].t<=raw[0].t,'首个采样前须有空闲真值 0')
    requireValue(truth.at(-1).t<=raw.at(-1).t,'真值超出采样终点，请补齐 A 路')
    const intervals=raw.slice(1).map((p,i)=>p.t-raw[i].t).sort((a,b)=>a-b)
    const period=intervals[Math.floor(intervals.length/2)]
    const presses=[]
    let high=false
    for(const {t,v} of truth){
      if(v && !high)presses.push({start:t,end:null})
      if(!v && high)presses.at(-1).end=t
      high=!!v
    }
    return {raw,truth,markers,presses,period,start:truth[0].t,end:raw.at(-1).t}
  }

  function simulate(data,method,windowUs){
    requireValue(methods.includes(method),'未知算法')
    requireValue(Number.isSafeInteger(windowUs) && windowUs>0,'窗口必须为正整数微秒')
    const limit=Math.ceil(windowUs/data.period)
    let level=0, candidate=null, accumulator=0
    const edges=[],triggers=[]
    // Only A samples advance a filter. Ground truth is unavailable to it.
    for(const {t,v} of data.raw){
      let next=level
      if(method==='integrator'){
        accumulator=Math.max(0,Math.min(limit,accumulator+(v?1:-1)))
        if(accumulator===limit)next=1
        if(accumulator===0)next=0
      }else{
        // FSM: stable low, confirming high, stable high, confirming low.
        // The delay method ignores intermediate reversals until the scheduled check.
        if(method==='fsm' && v===level)candidate=null
        if(candidate===null && v!==level)candidate=t
        if(candidate!==null && t-candidate>=windowUs){
          next=v
          candidate=null
        }
      }
      if(next!==level){
        level=next
        edges.push({t,v:level})
        if(level)triggers.push(t)
      }
    }
    return {method,windowUs,limit:method==='integrator'?limit:null,edges,triggers}
  }

  function score(data,result){
    const presses=data.presses.map(p=>({...p,detected:null}))
    const events=[],latencies=[]
    let i=0,falseCount=0,missed=0,hanging=0
    for(const t of result.triggers){
      while(i<presses.length && presses[i].end!==null && t>=presses[i].end)i++
      const p=presses[i]
      const inside=p && t>=p.start
      if(inside && p.detected===null){
        p.detected=t
        latencies.push(t-p.start)
        events.push({t,kind:'hit',press:i+1,latency:t-p.start})
      }else{
        falseCount++
        events.push({t,kind:inside?'duplicate':'false',press:inside?i+1:null,latency:null})
      }
    }
    presses.forEach((p,j)=>{
      if(p.detected!==null)return
      if(p.end===null)hanging++
      else missed++
      events.push({t:p.end??data.end,kind:p.end===null?'open':'miss',press:j+1,latency:null})
    })
    latencies.sort((a,b)=>a-b)
    events.sort((a,b)=>a.t-b.t)
    const hits=latencies.length
    const stats={hits,falseCount,missed,hanging,
      meanUs:hits?Math.round(latencies.reduce((s,v)=>s+v,0)/hits):null,
      p95Us:hits?latencies[Math.ceil(.95*hits)-1]:null,maxUs:hits?latencies.at(-1):null}
    return {...result,events,stats}
  }
  function compare(data,windowUs){
    return methods.map(method=>score(data,simulate(data,method,windowUs)))
  }
  function scan(data,windows){
    requireValue(Array.isArray(windows) && windows.length,'请指定扫描窗口')
    const rows=[]
    for(const w of new Set(windows)){
      for(const r of compare(data,w))rows.push({method:r.method,windowUs:w,limit:r.limit,...r.stats})
    }
    return rows
  }
  function exportCSV(results,rows){
    const table=[['record','method','window_us','integrator_samples','hits','false_count','missed','open','mean_us','p95_us','max_us','event','time_us','press','latency_us']]
    function add(type,m,s,e={}){
      table.push([type,m.method,m.windowUs,m.limit,s.hits,s.falseCount,s.missed,s.hanging,s.meanUs,s.p95Us,s.maxUs,e.kind,e.t,e.press,e.latency])
    }
    for(const m of results){
      add('summary',m,m.stats)
      for(const e of m.events)add('event',m,{},e)
    }
    for(const row of rows)add('scan',row,row)
    return table.map(row=>row.join(',')).join('\r\n')+'\r\n'
  }
  function levelAt(series,t){
    let left=0,right=series.length
    while(left<right){
      const mid=Math.floor((left+right)/2)
      if(series[mid].t<=t)left=mid+1
      else right=mid
    }
    return left?series[left-1].v:0
  }
  const api={names,parseCSV,simulate,score,compare,scan,exportCSV,levelAt}
  if(typeof module==='object'&&module.exports)module.exports=api
  else root.Debounce=api
})(globalThis)
