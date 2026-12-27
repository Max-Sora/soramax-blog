(function(root){
  'use strict';
  const size=p=>new TextEncoder().encode(JSON.stringify(p)).length;
  const token=x=>typeof x==='string'&&!!x.trim()&&!/[\x00-\x1f\\]|(?:^|\s)(?:[a-z]:|\.\.?)?\/|:\/\/|\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/i.test(x);
  function validate(p){
    if(!p||p.schema!=='ee-project/1'||!token(p.projectId)||!Array.isArray(p.records)||
      Object.keys(p).sort().join()!=='projectId,records,schema'||p.records.length>5000||size(p)>1048576)
      throw Error('需要 ee-project/1，限 1 MiB、5000 条记录');
    const ids=new Set();
    for(const r of p.records){
      if(!r||Object.keys(r).sort().join()!=='id,kind,source,unit,value'||!Number.isFinite(r.value)||
         ![r.id,r.kind,r.source,r.unit].every(token))throw Error('记录必须含编号、种类、显式单位、有限数值与来源');
      if(ids.has(r.id))throw Error('记录编号重复');
      ids.add(r.id);
    }
    return p;
  }
  function merge(current,addition){
    validate(addition);
    if(!current)return addition;
    validate(current);
    if(current.projectId!==addition.projectId)throw Error('拒绝混合不同工程');
    const records=new Map(current.records.map(r=>[r.id,r]));
    for(const item of addition.records){
      const old=records.get(item.id);
      if(old&&Object.keys(old).some(k=>item[k]!==old[k]))throw Error('记录编号冲突，未覆盖原值');
      records.set(item.id,item);
    }
    return validate({...current,records:[...records.values()]});
  }
  function append(project,projectId,source,values){
    if(!values.length)throw Error('请先完成一次计算');
    const keys=new Set(project?.records.map(r=>r.id));
    const records=values.map(([kind,unit,value])=>{
      let n=1;
      while(keys.has(source+'.'+kind+'.'+n))n++;
      const id=source+'.'+kind+'.'+n;
      keys.add(id);
      return {id,kind,unit,value,source};
    });
    return merge(project,{schema:'ee-project/1',projectId,records});
  }
  const api={validate,merge,append};
  if(typeof module==='undefined')root.EEFiles=api;else module.exports=api;
})(globalThis);
