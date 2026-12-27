(function(root){
  'use strict';
  const I=typeof module==='undefined'?root.DrawerStock:require('./inventory.js');
  const slots={rs:'R',rl:'R',cl:'C',rp:'R',cp:'C'};
  const defaults={rs:100000,rl:1000000,cl:20e-12,rp:1000000,cp:80e-12};
  const maxParts=5;
  const ops=['S','P'];
  function checkPlan(plan){
    if(!plan||typeof plan!=='object'||Array.isArray(plan))throw Error('方案必须是按 RC 位置索引的对象');
    for(const k of Object.keys(plan)) if(!Object.hasOwn(slots,k))throw Error('未知 RC 位置 '+k);
  }
  function integer(n,a,b,label){
    if(!Number.isSafeInteger(n)||n<a||n>b)throw Error(label+' 须为 '+a+' 到 '+b+' 的整数');
    return n;
  }
  function checkStock(stock){
    if(!Array.isArray(stock)||stock.length>200)throw Error('库存格式错误');
    const map=new Map();
    for(const p of stock){
      if(!/^[A-Z][A-Z0-9_-]{0,23}$/.test(p.id)||map.has(p.id)||!['R','C'].includes(p.type)||
        !Number.isFinite(p.value)||p.value<1e-18||p.value>1e15||!Number.isFinite(p.tol)||p.tol<0||p.tol>=100)
        throw Error('库存批次无效或编号重复');
      integer(p.qty,0,100000,'数量');
      map.set(p.id,p);
    }
    return map;
  }
  function leaf(p){
    return {value:p.value,low:p.value*(1-p.tol/100),high:p.value*(1+p.tol/100)};
  }
  function combine(type,op,nodes){
    const additive=(op==='S')===(type==='R');
    function evalAt(key){
      if(additive)return nodes.reduce((sum,n)=>sum+n[key],0);
      const base=Math.min(...nodes.map(n=>n[key]));
      return base/nodes.reduce((sum,n)=>sum+base/n[key],0);
    }
    return {value:evalAt('value'),low:evalAt('low'),high:evalAt('high')};
  }
  function describe(range,target){
    const {value,low,high}=range;
    return {...range,tolerancePct:100*Math.max(value-low,high-value)/value,
      errorPct:100*Math.abs(value-target)/target,
      worstPct:100*Math.max(Math.abs(low-target),Math.abs(high-target))/target};
  }
  // Plan leaves are explicit physical tokens, for example R1#2, never an anonymous quantity.
  function compile(stock,plan={}){
    const map=checkStock(stock), used=new Set(),bom=[],networks={};
    checkPlan(plan);
    for(const [slot,type] of Object.entries(slots)){
      if(!Object.hasOwn(plan,slot))continue;
      let size=0;
      const items=[];
      function visit(tree,depth=1){
        if(depth>maxParts)throw Error('网络过深');
        if(typeof tree==='string'){
          const match=/^([A-Z][A-Z0-9_-]*)#([1-9]\d*)$/.exec(tree);
          const p=match&&map.get(match[1]);
          if(!p||p.type!==type||Number(match[2])>p.qty)throw Error('无此实物、数量超限或种类不符 · '+tree);
          if(used.has(tree))throw Error('实物被重复占用 · '+tree);
          if(++size>maxParts)throw Error('单个网络最多 5 件');
          used.add(tree);
          items.push({slot,unit:tree,id:p.id,bin:p.bin,type,value:p.value,tol:p.tol});
          return {...leaf(p),expr:tree};
        }
        if(!tree||!ops.includes(tree.op)||!Array.isArray(tree.children)||tree.children.length<2||tree.children.length>maxParts)
          throw Error('无效串并联网络');
        const children=tree.children.map(c=>visit(c,depth+1));
        return {...combine(type,tree.op,children),expr:tree.op+'('+children.map(n=>n.expr).join(',')+')'};
      }
      const network=visit(plan[slot]);
      networks[slot]={...network,size};
      for(const item of items)bom.push({...item,expr:network.expr});
    }
    const probeArgs=['--vin','3.3V'];
    for(const [slot,type] of Object.entries(slots)){
      const x=networks[slot]?.value??defaults[slot];
      probeArgs.push('--'+slot,String(Number(x.toPrecision(15)))+(type==='R'?'ohm':'F'));
    }
    return {networks,bom,probeArgs,unassigned:Object.keys(slots).filter(k=>!networks[k])};
  }
  function bomCSV(compiled){
    const quote=x=>'"'+String(x).replaceAll('"','""')+'"';
    const lines=['slot,unit,id,bin,type,value_si,tol_pct,network'];
    for(const r of compiled.bom)
      lines.push([r.slot,r.unit,r.id,quote(r.bin),r.type,r.value,r.tol,quote(r.expr)].join(','));
    return lines.join('\r\n')+'\r\n';
  }
  // Generate binary splits, flatten associative runs and sort commutative children.
  // Different topologies or lots remain distinct even if their nominal values coincide.
  function search(stock,query,plan={}){
    checkPlan(plan);
    const {slot,target,max=3,limit=20,mode='all',budget=null}=query;
    if(!Object.hasOwn(slots,slot))throw Error('未知 RC 位置');
    const type=slots[slot], goal=I.quantity(target,type);
    integer(max,1,maxParts,'最大件数');integer(limit,1,100,'返回数量');
    if(!['all','S','P'].includes(mode))throw Error('连接方式须为 all / S / P');
    if(budget!==null&&(!Number.isFinite(budget)||budget<0))throw Error('最坏误差限制须为非负数');
    const other={...plan};
    delete other[slot];
    const reserved=new Set(compile(stock,other).bom.map(x=>x.unit));
    const available=new Map(),layers=Array.from({length:max+1},()=>[]);
    const top=[];
    let examined=0,matched=0,attempts=0;
    const rank=n=>Number(n.toPrecision(12));
    const compare=(a,b)=>rank(a.worstPct)-rank(b.worstPct)||rank(a.errorPct)-rank(b.errorPct)||
      a.size-b.size||(a.key<b.key?-1:a.key>b.key?1:0);
    function keep(node,size){
      if(++examined>80000)throw Error('网络数超过 80000，请减少批次、件数或限定连接方式');
      if(size<max)layers[size].push(node);
      const score=describe(node,goal);
      if(budget!==null&&score.worstPct>budget+32*Number.EPSILON*Math.max(100,budget))return;
      matched++;
      const item={...score,size};
      if(top.length>=limit&&compare(item,top.at(-1))>=0)return;
      let a=0,b=top.length;
      while(a<b){
        const mid=(a+b)>>1;
        if(compare(top[mid],item)<=0)a=mid+1;
        else b=mid;
      }
      top.splice(a,0,item);
      if(top.length>limit)top.pop();
    }
    for(const p of stock){
      if(p.type!==type)continue;
      const units=[];
      for(let i=1;i<=p.qty&&units.length<max;i++){
        const unit=p.id+'#'+i;
        if(!reserved.has(unit))units.push(unit);
      }
      if(!units.length)continue;
      available.set(p.id,units);
      keep({...leaf(p),key:p.id,ids:[p.id]},1);
    }
    for(let size=2;size<=max;size++){
      const seen=new Set();
      for(let left=1;left<=size/2;left++){
        const a=layers[left],b=layers[size-left];
        for(let i=0;i<a.length;i++){
          for(let j=a===b?i:0;j<b.length;j++){
            if(++attempts>500000)throw Error('组合尝试超过 500000，请缩小库存或最大件数');
            const u=a[i],v=b[j], ids=u.ids.concat(v.ids);
            if(ids.some(id=>ids.filter(s=>s===id).length>available.get(id).length))continue;
            for(const op of mode==='all'?ops:[mode]){
              const children=(u.op===op?u.children:[u]).concat(v.op===op?v.children:[v]);
              children.sort((x,y)=>x.key<y.key?-1:x.key>y.key?1:0);
              const key=op+'('+children.map(c=>c.key).join(',')+')';
              if(seen.has(key))continue;
              seen.add(key);
              keep({...combine(type,op,children),op,children,ids,key},size);
            }
          }
        }
      }
    }
    const candidates=top.map(n=>{
      const counters=new Map();
      function assign(x){
        if(!x.op){
          const i=counters.get(x.key)||0;
          counters.set(x.key,i+1);
          return available.get(x.key)[i];
        }
        return {op:x.op,children:x.children.map(assign)};
      }
      const tree=assign(n);
      const assigned=compile(stock,{...other,[slot]:tree});
      const {expr,size,value,low,high}=assigned.networks[slot];
      return {tree,expr,size,...describe({value,low,high},goal)};
    });
    return {slot,type,target:goal,max,mode,budget,examined,matched,candidates};
  }
  const api={slots,defaults,compile,bomCSV,search};
  if(typeof module==='undefined')root.PartsSelection=api;
  else module.exports=api;
})(globalThis);
