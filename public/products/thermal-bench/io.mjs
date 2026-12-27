import {limit,parse,options,fit,compare} from './engine.mjs'
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const json=s=>{try{return JSON.parse(limit(s))}catch{throw Error('JSON 格式错误或超过 1 MiB')}}
const config={air:'1',spread:'1',extra:'W/K',capacity:'J/K',fraction:'1',area:'m2'}
const outputs={hot_rmse:'K',board_rmse:'K',peak_drop:'K',R:'K/W',C:'J/K',h:'W/(m2 K)'}
// Imported source records remain unchanged. This tool owns a separate block of applied values.
const used=Object.fromEntries(Object.entries(config).map(([k,u])=>['used_'+k,u]))
const owned={...outputs,...used}
const own=r=>r.id.startsWith('thermal.bench.')
function equal(a,b){
  if(a===b)return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]))
}
function valid(project){
  const p=project
  limit(JSON.stringify(p))
  check(p?.schema==='ee-project/1'&&Array.isArray(p.records)&&p.records.length<=5000,'需要 ee-project/1，最多 5000 条')
  const safe=x=>typeof x==='string'&&x.trim()&&!/[\\\x00-\x1f]|(?:^|[ :])\/|(?:\.{2}\/)|:\/|(?:[a-f\d]{2}:){5}/i.test(x)
  check(safe(p.projectId),'工程标识不合规')
  const ids=new Set()
  for(const r of p.records){
    check(r&&[r.id,r.source,r.kind].every(safe)&&typeof r.unit==='string'&&r.unit.trim()&&Number.isFinite(r.value),'记录需要编号、来源、类型、单位与有限数值')
    check(!ids.has(r.id),'工程内编号重复')
    ids.add(r.id)
    if(r.id.startsWith('thermal.bench.')){
      const key=r.id.slice(14)
      check(Object.hasOwn(owned,key)&&r.source==='thermal-bench'&&r.kind==='thermal.'+key&&r.unit===owned[key],'计算结果编号冲突')
    }
  }
  function audit(v){
    if(typeof v==='string')check(!/\\|:\/|^\/|\.\.\/|(?:[a-f\d]{2}:){5}/i.test(v),'不接受路径或设备信息')
    if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){
      check(!/^(?:name|.*path|.*name|device.*|hardware.*|serial.*|imei|mac|email|owner)$/i.test(k),'请先脱敏')
      audit(x)
    }
  }
  const applied=p.records.filter(r=>own(r)&&r.kind.startsWith('thermal.used_'))
  check(!applied.length||applied.length===Object.keys(config).length,'工程实际计算参数缺项')
  audit(p)
  return p
}
export function project(text,previous,base){
  let p=valid(json(text))
  if(previous){
    check(p.projectId===previous.projectId,'工程不同，请先解除绑定')
    // Only a complete, validated result block can supersede previous derived values.
    const replace=p.records.filter(own).length===Object.keys(owned).length
    const map=new Map(previous.records.filter(r=>!replace||!own(r)).map(r=>[r.id,r]))
    for(const r of p.records){
      check(!map.has(r.id)||equal(map.get(r.id),r),'与当前工程编号冲突')
      if(!map.has(r.id))map.set(r.id,r)
    }
    p=valid({...previous,...p,records:[...map.values()]})
  }
  const o={...base},seen=new Set()
  for(const r of p.records){
    if(!r.kind.startsWith('thermal.'))continue
    const k=r.kind.slice(8)
    if(!Object.hasOwn(config,k))continue
    check(!seen.has(k)&&config[k]===r.unit,'热参数重复或单位不匹配')
    o[k]=r.value;seen.add(k)
  }
  const actual={}
  for(const r of p.records)if(own(r)&&r.kind.startsWith('thermal.used_'))actual[r.kind.slice(13)]=r.value
  // Source records must remain valid even if an applied value takes precedence.
  options({...actual,...o})
  return {p,o:options({...o,...actual})}
}
export function dump(p,s){
  const {model,errors,plans}=s
  const vals={hot_rmse:errors[2].rmse,board_rmse:errors[3].rmse,peak_drop:plans[0].peak-plans[3].peak,...model}
  const records=p.records.filter(r=>!r.id.startsWith('thermal.bench.'))
  for(const [k,v] of Object.entries(options(s.o)))vals['used_'+k]=v
  for(const [key,unit] of Object.entries(owned))
    records.push({id:'thermal.bench.'+key,source:'thermal-bench',kind:'thermal.'+key,unit,value:vals[key]})
  return JSON.stringify(valid({...p,records}))
}
export function calculate(csv,opt,source){
  const d=parse(csv),o=options(opt),model=fit(d,o)
  check(['synthetic','user','measured'].includes(source),'来源不合法')
  const canonical=[csv.trim().split(/\r?\n/)[0],...d.rows.map(({t,p,a,h,b},i)=>[t,i<d.end?'train':'test',p,a,h,b].join(','))].join('\n')
  return {...d,o,model,csv:canonical,source,...compare(d,model,o)}
}
export function restore(text){
  const p=json(text)
  check(p?.schema==='thermal-study/1','需要 thermal-study/1')
  return calculate(p.csv,p.options,p.source)
}
export function save(s){
  return limit(JSON.stringify({schema:'thermal-study/1',source:s.source,csv:s.csv,options:s.o,model:s.model,errors:s.errors,plans:s.plans.map(({out,...r})=>r)}))
}
