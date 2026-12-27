// Explicit, atomic file exchange. No background persistence.
export function ensure(ok,msg){if(!ok)throw Error(msg)}
const size=v=>new TextEncoder().encode(v).length
export function checkProject(p){
  const safe=s=>typeof s==='string'&&s.trim().length>0&&!/[\\\x00-\x1f@]|(?:^|[.:/])\/|(?:serial|device)[-_ ]?id/i.test(s)
  ensure(p?.schema==='ee-project/1'&&safe(p.projectId)&&Array.isArray(p.records)&&p.records.length<=5000,'工程格式或数量错误')
  const ids=new Set()
  for(const r of p.records){
    ensure(r&&[r.id,r.unit,r.source,r.kind].every(safe)&&Number.isFinite(r.value)&&!r.source.includes('/'),'记录缺字段、单位、有限值或含路径标识')
    ensure(!ids.has(r.id),'记录 ID 重复')
    ids.add(r.id)
  }
  ensure(size(JSON.stringify(p))<=1048576,'工程超过 1 MiB')
  return p
}
export function exchange(prefix,describe,apply){
  let base={schema:'ee-project/1',projectId:'bench-demo',records:[]},locked=false
  const record=(k,v,u)=>({id:prefix+'.'+k,kind:k,unit:u,source:prefix,value:v})
  function decode(p){
    const spec=describe(), own=p.records.filter(r=>r.id.startsWith(prefix+'.'))
    if(!own.length)return null
    ensure(own.length===Object.keys(spec).length,'当前模块的记录不完整')
    const values=Object.create(null)
    for(const r of own){
      const k=r.id.slice(prefix.length+1)
      ensure(Object.hasOwn(spec,k)&&r.kind===k&&r.unit===spec[k][1]&&r.source===prefix,'模块记录冲突或单位不符')
      values[k]=r.value
    }
    return values
  }
  return {
    read(text){
      ensure(size(text)<=1048576,'工程超过 1 MiB')
      const p=checkProject(JSON.parse(text))
      ensure(!locked||p.projectId===base.projectId,'工程不同，请先明确新建')
      const values=decode(p)
      if(values)apply(values)
      base=p;locked=true
      return values?'已回读并重算':'已载入其他模块记录，保留本页参数'
    },
    write(){
      const records=base.records.filter(r=>!r.id.startsWith(prefix+'.'))
      for(const [k,[v,u]] of Object.entries(describe()))records.push(record(k,v,u))
      const out=checkProject({...base,records})
      locked=true
      return JSON.stringify(out)
    },
    reset(){locked=false;base={schema:'ee-project/1',projectId:'bench-demo',records:[]}}
  }
}
export function saveText(name,value,type='application/json'){
  const url=URL.createObjectURL(new Blob([value],{type}))
  const a=document.createElement('a')
  a.href=url;a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
}
export function connect(io,custom){
  const id=k=>document.getElementById(k), status=(s,bad=false)=>{id('ee-msg').textContent=s;id('ee-msg').dataset.bad=bad}
  id('ee-file').onchange=async e=>{
    try{
      const f=e.target.files[0]
      if(!f)return
      ensure(f.size<=1048576,'文件超过 1 MiB')
      const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
      status(custom&&/\.csv$/i.test(f.name)?custom(text):io.read(text))
    }catch(err){status('拒绝导入，保留原状态。'+err.message,true)}
    finally{e.target.value=''}
  }
  id('ee-save').onclick=()=>{
    try{saveText('ee-project.json',io.write());status('已导出工程。请只分享匿名样例。')}
    catch(err){status(err.message,true)}
  }
  id('ee-reset').onclick=()=>{io.reset();status('新建工程，已解除之前的文件关联，保留本页参数。')}
}
