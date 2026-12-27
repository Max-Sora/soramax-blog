// Voltage in integer mV, current in µA. Shared by browser and Node.
globalThis.Mirror = (() => {
  const processes = ['tt','ss','ff','sf','fs'], temps = [-20,27,85], modes = ['out','supply']
  const keys = modes.flatMap(m => processes.flatMap(p => temps.map(t => p+'_'+t+'_'+m)))
  const start = mode => mode==='supply' ? 1350 : 0
  const pass = (ua,tol) => Math.abs(ua-100)<=tol
  function check(ok, message) { if (!ok) throw Error(message) }
  function tolerance(t) { check(Number.isFinite(t) && t>=0 && t<100,'容差须在 [0,100) %') }
  function validate(curves) {
    for (const key of keys) {
      const series=curves[key], mode=key.split('_')[2]
      check(Array.isArray(series) && series.length===(1800-start(mode))/5+1,'缺失或重复扫描 · '+key)
      Array.from(series).forEach((r,i)=>{
        check(Array.isArray(r) && r.length===4 && Array.from(r).every(Number.isFinite) &&
          r[0]===start(mode)+i*5,'网格或数据异常 · '+key+' #'+i)
        const [mv,u,out]=r
        check(Math.abs(mv/1000-out-(mode==='out'?0:u*.009))<=1e-7,'负载线异常 · '+key)
      })
    }
    check(Object.keys(curves).length===keys.length,'未知扫描')
    return curves
  }
  function intervals(series,mask) {
    check(series.length===mask.length,'掩码长度不符')
    const ranges=[]
    for(let i=0;i<series.length;i++) {
      if(!mask[i]) continue
      const mv=series[i][0]
      if(i===0 || !mask[i-1] || series[i-1][0]+5!==mv) ranges.push([mv,mv])
      else ranges.at(-1)[1]=mv
    }
    return ranges
  }
  // Each threshold is independent, including when both are inside one 5 mV cell.
  function crossings(series,tol) {
    tolerance(tol)
    const hits=[]
    for(const level of new Set([100-tol,100+tol])) {
      for(let i=0;i<series.length;i++) {
        const [x,y]=series[i], next=series[i+1]
        if(y===level) hits.push({mv:x,level,bracket:[x,x]})
        if(!next || next[0]-x!==5 || (y-level)*(next[1]-level)>=0) continue
        hits.push({mv:x+5*(level-y)/(next[1]-y),level,bracket:[x,next[0]]})
      }
    }
    return hits.sort((a,b)=>a.mv-b.mv)
  }
  function analyze(curves,key,tol) {
    tolerance(tol)
    check(keys.includes(key),'无此偏置或工艺温度扫描')
    const [proc,temp,mode]=key.split('_')
    const series=curves[key], baseline=curves['tt_27_'+mode]
    const group=keys.filter(k=>k.endsWith('_'+mode))
    const masks=group.map(k=>curves[k].map(r=>pass(r[1],tol)))
    const mask=masks[group.indexOf(key)]
    const common=mask.map((_,i)=>masks.every(m=>m[i]))
    return {key,proc,temp,mode,tol,series,baseline,mask,common,group,
      empty:group.filter((_,i)=>!masks[i].some(Boolean)),
      ranges:intervals(series,mask),shared:intervals(series,common),hits:crossings(series,tol)}
  }
  function nearest(a,mv) {
    check(Number.isFinite(mv) && mv>=a.series[0][0] && mv<=1800,'偏置超出扫描范围')
    return Math.round((mv-a.series[0][0])/5)
  }
  function csv(a,index,id) {
    const header='archive,trace,process,temp_C,sweep,bias_V,OUT_V,REF_V,Iref_uA,Iout_uA,error_pct,tolerance_pct,pass,all_15_pass,TT27_uA,cursor'
    return [header,...a.series.map(([mv,u,out,ref],i)=>[id,a.key,a.proc,a.temp,a.mode,mv/1000,out,ref,
      100,u,u-100,a.tol,+a.mask[i],+a.common[i],a.baseline[i][1],+(i===index)].join(','))].join('\r\n')+'\r\n'
  }
  return {processes,temps,modes,keys,start,check,pass,validate,intervals,crossings,analyze,nearest,csv}
})()
