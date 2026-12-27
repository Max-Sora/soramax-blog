// Pure measurements, typed project records and offline replay.
export const groups=['A-1','B-1','B-2','C-1'], loads=[0.1,0.5,1]
export const columns='run_id sample_id vin_V vout_V iout_A time_s source dut method attempt instrument range_V point unit calibration status'.split(' ')
export function need(condition,msg){if(!condition)throw Error(msg)}
export function number(s){
  need((typeof s==='number'||typeof s==='string'&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s.trim()))&&Number.isFinite(+s),'请输入有限数值，不能留空')
  return +s
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
const delta=(a,b)=>+((a-b)*1000).toFixed(9)
export function calibrate(cal){
  need(cal.length===6&&cal.every(x=>Number.isFinite(x)&&Math.abs(x)<=10),'校准电压须在 ±10 V 内')
  const [x,y,u,v,h,k]=cal
  need(x<h&&h<u&&y<v,'需要递增的两点训练值，盲检参考须在两点之间')
  const gain=(v-y)/(u-x),offset=y-gain*x
  need(Number.isFinite(gain)&&gain>0&&Number.isFinite(offset),'训练点退化')
  const points=[0,2,4].map(i=>{
    const ref=cal[i],raw=cal[i+1],corrected=(raw-offset)/gain
    need(Number.isFinite(corrected*1000),'校正溢出')
    return {ref,raw,corrected,before:delta(raw,ref),after:delta(corrected,ref)}
  })
  return {gain,offset,points}
}
export function agreement(pairs){
  need(pairs.length>=2,'缺少配对')
  const diffs=pairs.map(p=>delta(p.adc,p.dmm)),bias=mean(diffs)
  const sd=Math.sqrt(diffs.reduce((s,v)=>s+(v-bias)**2,0)/(diffs.length-1))
  const centered=k=>{
    const a=pairs.map(p=>p[k]),m=mean(a)
    return a.map(x=>x===a[0]&&a.every(v=>v===x)?0:x-m)
  }
  const x=centered('dmm'),y=centered('adc')
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
  const den=Math.sqrt(dot(x,x)*dot(y,y))
  return {diffs,bias,low:bias-1.96*sd,high:bias+1.96*sd,r:den?Math.min(1,Math.max(-1,dot(x,y)/den)):null,flag:Math.abs(bias)>5}
}
export function readCSV(text){
  const [head,...rows]=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/)
  if(head==='source,instrument,role,reference_V,indicated_V'){
    const parts=rows.map(r=>r.split(','))
    need(parts.length===3&&parts.every(a=>a.length===5&&a[0]==='synthetic'&&a[1]==='MOCK-CAL')&&parts.map(a=>a[2]).sort().join()==='fit,fit,holdout','校准角色或格式不符')
    const cal=parts.sort((a,b)=>a[2]===b[2]?number(a[3])-number(b[3]):a[2]==='fit'?-1:1).flatMap(a=>a.slice(3).map(number))
    calibrate(cal)
    return {cal}
  }
  need(head===columns.join(',')&&rows.length===120,'需要 120 行原格式合成读数，或 3 行校准表')
  const seen=new Map()
  for(const row of rows){
    const a=row.split(',')
    const [run,id,vin,val,amp,time,src,dut,method,attempt,instr,range,point,unit,trim,status]=a
    const g=dut+'-'+attempt,j=loads.indexOf(number(amp)),k=run+'-'+id+'-'+method
    need(a.length===16&&groups.includes(g)&&j!==-1&&run===g+'-'+(j+1)&&/^[1-5]$/.test(id)&&
      number(vin)===12&&number(range)===10&&src==='synthetic'&&['ADC','DMM'].includes(method)&&instr==='MOCK-'+method&&
      point==='LOAD'&&unit==='V'&&trim==='UNTRIMMED'&&status==='OK'&&!seen.has(k),'重复、单位或样本标识错误')
    seen.set(k,{v:number(val),t:number(time)})
  }
  const pairs=[]
  for(const g of groups)for(let j=1;j<=3;j++)for(let i=1;i<=5;i++){
    const k=g+'-'+j+'-'+i
    const a=seen.get(k+'-ADC'),d=seen.get(k+'-DMM')
    need(a&&d&&a.t===d.t,'缺少同一时标的配对')
    pairs.push({time:a.t,dmm:d.v,adc:a.v})
  }
  validatePairs(pairs)
  return {pairs}
}
function validatePairs(pairs){
  need(pairs.length===60,'需 60 对')
  pairs.forEach(({time,dmm,adc},i)=>{
    need(Number.isFinite(time)&&time>=30&&(i%5===0||time>pairs[i-1].time),'时标须从 30 秒起，组内严格递增')
    need([dmm,adc].every(x=>Number.isFinite(x)&&Math.abs(x)<=10),'电压超出 ±10 V 量程')
  })
  need(Math.min(...pairs.slice(30,45).map(p=>p.time))>Math.max(...pairs.slice(15,30).map(p=>p.time)),'B 复测时序错误')
}
export function simulate(s){
  const voltage=x=>Number.isInteger(x)?x.toFixed(1):String(x)
  validatePairs(s.pairs)
  const fit=calibrate(s.cal)
  const {timeout,retries,delay,group}=s
  need(Number.isInteger(group)&&groups[group]&&Number.isInteger(timeout)&&timeout>=1&&timeout<=10000&&
    Number.isInteger(delay)&&delay>=0&&delay<=10000&&Number.isInteger(retries)&&retries>=0&&retries<=10,'组、时限、延时或重试次数越界')
  const events=[],readings=[],missing=[]
  s.pairs.forEach(({time,dmm,adc},i)=>{
    const [dut,attempt]=groups[Math.floor(i/15)].split('-'),j=Math.floor(i/5)%3
    const run=dut+'-'+attempt+'-'+(j+1),sid=i%5+1
    let ok=false
    for(let k=1;k<=retries+1;k++){
      const n=events.length+1
      ok=(n===3?delay:1)<=timeout
      events.push([n,run,sid,'DMM',attempt,k,'MEAS:VOLT:DC?',timeout,ok?'OK':'TIMEOUT',ok?voltage(dmm):''])
      if(ok)break
    }
    if(!ok)missing.push(i)
    for(const method of ok?['DMM','ADC']:['ADC']){
      readings.push([run,sid,'12.0',voltage(method==='DMM'?dmm:adc),loads[j].toFixed(1),time,'synthetic',dut,method,attempt,'MOCK-'+method,'10.0','LOAD','V','UNTRIMMED','OK'])
    }
  })
  need([0,1].includes(s.resume),'补采标志错误')
  if(s.resume){
    need(missing.length===1,'没有可补采的槽位')
    const i=missing.pop(),prev=events[2],v=voltage(s.pairs[i].dmm)
    events.push([events.length+1,...prev.slice(1,5),1,...prev.slice(6,8),'OK',v])
    const row=readings[2*i].slice()
    row[3]=v;row[8]='DMM';row[10]='MOCK-DMM'
    readings.splice(2*i,0,row)
  }
  const panels=groups.map((_,i)=>{
    if(missing.some(n=>Math.floor(n/15)===i))return null
    const rows=s.pairs.slice(i*15,i*15+15)
    return {...agreement(rows),byLoad:loads.map((_,j)=>agreement(rows.slice(j*5,j*5+5)))}
  })
  return {fit,panels,events,missing,readings}
}
export function settings(s){
  const fields={group:[s.group,'1'],timeout:[s.timeout,'ms'],retries:[s.retries,'1'],delay:[s.delay,'ms'],resume:[s.resume,'1']}
  s.cal.forEach((v,i)=>fields['cal.'+i]=[v,'V'])
  s.pairs.forEach((p,i)=>{for(const k of ['time','adc','dmm'])fields[k+'.'+i]=[p[k],k==='time'?'s':'V']})
  return fields
}
export function hydrate(base,fields){
  const s=structuredClone(base)
  for(const [k,v] of Object.entries(fields)){
    const [key,i]=k.split('.')
    if(i===undefined)s[key]=v
    else if(key==='cal')s.cal[i]=v
    else s.pairs[i][key]=v
  }
  simulate(s)
  return s
}
