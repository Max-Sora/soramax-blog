/* CRAFT. No DOM, filesystem, clock or random inputs. */
(function (root, factory) {
  const api=factory();
  if (typeof module!=="undefined" && module.exports) module.exports=api;
  else root.CraftPlanner=api;
})(globalThis, function () {
  "use strict";
  const FORMAT="camp-craft/1", REPORT="camp-analysis/1";
  const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
  const record=x=>x!==null && typeof x==="object" && !Array.isArray(x);
  const validName=x=>typeof x==="string" && /^[\p{L}\p{N}_ ·.-]{1,28}$/u.test(x) &&
    x.trim()===x && !(x in Object.prototype);
  const count=(n,min=1)=>Number.isSafeInteger(n)&&n>=min&&n<=1_000_000;
  function check(ok,msg){if(!ok)throw new Error(msg);}
  function fields(x,allowed,where){
    check(record(x)&&Object.keys(x).every(k=>allowed.includes(k)),where+" 存在未知字段或格式错误");
  }
  function validate(doc){
    fields(doc,["format","items","recipes","goal"],"模型");
    check(doc.format===FORMAT,"需要 "+FORMAT+" 模型");
    check(record(doc.items)&&Object.keys(doc.items).length>0&&Object.keys(doc.items).length<=48,
      "材料种类应为 1–48");
    for(const [id,n] of Object.entries(doc.items)){
      check(validName(id)&&count(n,0),"初始库存无效 · "+id);
    }
    function bag(x,where,required=false) {
      check(record(x)&&(!required||Object.keys(x).length),where+" 应为非空数量表");
      for(const [k,v] of Object.entries(x)){
        check(own(doc.items,k),where+" 引用了未声明的材料 · "+k);
        check(count(v),where+" 数量应为 1–1000000 的整数 · "+k);
      }
    }
    bag(doc.goal,"目标",true);
    check(Array.isArray(doc.recipes)&&doc.recipes.length<=72,"最多支持 72 条配方");
    const seen=new Set();
    for(const r of doc.recipes){
      fields(r,["id","use","need","give","limit"],"配方");
      check(validName(r.id)&&!seen.has(r.id),"配方编号无效或重复 · "+r.id);
      seen.add(r.id);
      if(own(r,"limit"))check(count(r.limit),"制作次数无效 · "+r.id);
      if(own(r,"use"))bag(r.use,r.id+" 消耗");
      if(own(r,"need"))bag(r.need,r.id+" 前置");
      bag(r.give,r.id+" 产物",true);
    }
    return doc;
  }
  const read=doc=>validate(doc?.format===REPORT?doc.input:doc);
  const covers=(bag,goal)=>Object.entries(goal).every(([k,n])=>bag[k]>=n);
  function requirements(r){
    const req={...r.use};
    for(const [k,n] of Object.entries(r.need||{}))req[k]=Math.max(req[k]||0,n);
    return req;
  }

  // Forward execution is separate from the backward search. Imported results
  // are never executed or trusted: use the model and compute the plan anew.
  function replay(doc,sequence,extra={}) {
    validate(doc);
    check(Array.isArray(sequence)&&record(extra),"序列或补给无效");
    const stock={...doc.items}, uses=new Map(), steps=[];
    const recipes=new Map(doc.recipes.map(r=>[r.id,r]));
    for(const [id,n] of Object.entries(extra)){
      check(own(stock,id)&&Number.isSafeInteger(n)&&n>=0,"补给无效");
      stock[id]+=n;
    }
    for(const id of sequence){
      const r=recipes.get(id);
      check(r,"未知配方 · "+id);
      const used=(uses.get(id)||0)+1;
      check(used<=(r.limit??Infinity),"超过次数 · "+id);
      check(covers(stock,requirements(r)),"库存或前置不足 · "+id);
      for(const [k,n] of Object.entries(r.use||{}))stock[k]-=n;
      for(const [k,n] of Object.entries(r.give))stock[k]+=n;
      uses.set(id,used);
      steps.push({id,stock:{...stock}});
    }
    return {steps,stock,met:covers(stock,doc.goal)};
  }

  function compile(doc,ignoreLimits=false){
    const names=Object.keys(doc.items);
    const start=Object.values(doc.items);
    const index=new Map(names.map((k,i)=>[k,i]));
    const rules=doc.recipes.map(r=>{
      const involved=new Set([...Object.keys(r.use||{}),...Object.keys(r.need||{}),...Object.keys(r.give)]);
      const cells=[...involved].map(k=>{
        const use=r.use?.[k]||0;
        return [index.get(k),Math.max(use,r.need?.[k]||0),(r.give[k]||0)-use];
      });
      // A private resource with no producer models each finite firing budget.
      if(!ignoreLimits && r.limit)cells.push([start.push(r.limit)-1,1,-1]);
      return {id:r.id,cells,gains:cells.filter(c=>c[2]>0).map(c=>c[0])};
    });
    return {names,start,rules};
  }
  function leq(a,b){
    for(let j=0;j<a.length;j++)if(a[j]>b[j])return false;
    return true;
  }
  function path(node){
    const ids=[];
    while(node.next){ids.push(node.via);node=node.next;}
    return ids;
  }
  function limits(options){
    const states=options.maxStates??4096, work=options.maxWork??3_000_000;
    check(Number.isInteger(states)&&states>=1&&states<=20000&&Number.isInteger(work)&&
      work>=1&&work<=30_000_000,"搜索预算无效");
    return {states,work};
  }

  // Backward breadth-first coverability. A requirement is an upward-closed
  // orthant. A weaker, no-longer suffix subsumes a stronger requirement.
  function search(net,goal,budget,wantRepairs=false){
    const {start,names,rules}=net;
    const target=start.map((_,i)=>i<names.length?(goal[names[i]]||0):0);
    const nodes=[{v:target,next:null}];
    const result=(status,node)=>({status,explored:nodes.length,sequence:node?path(node):null});
    if(leq(target,start))return result("reachable",nodes[0]);
    for(let h=0;h<nodes.length;h++){
      const cur=nodes[h];
      for(const rule of rules){
        if(!rule.gains.some(i=>cur.v[i]>0))continue;
        if(--budget.work<0)return result("unknown");
        const v=cur.v.slice();
        let impossible=false;
        for(const [j,pre,gain] of rule.cells){
          v[j]=Math.max(pre,cur.v[j]-gain);
          if(j>=names.length && v[j]>start[j]){impossible=true;break;}
        }
        if(impossible)continue;
        const next={v,via:rule.id,next:cur};
        if(leq(v,start))return result("reachable",next);
        let covered=false;
        for(const prior of nodes){
          if(--budget.work<0)return result("unknown");
          if(leq(prior.v,v)){covered=true;break;}
        }
        if(covered)continue;
        if(nodes.length>=budget.states)return result("unknown");
        nodes.push(next);
      }
    }
    const out=result("unreachable");
    if(wantRepairs){
      // Present concrete sufficient changes, with a witness. Never claim
      // they are the minimum, or suggest simply granting the full objective.
      const candidates=[];
      for(const node of nodes.slice(1)){
        const add={};
        for(let j=0;j<names.length;j++)if(node.v[j]>start[j])add[names[j]]=node.v[j]-start[j];
        if(Object.keys(add).some(k=>own(goal,k)))continue;
        const crafted=Object.keys(add).filter(k=>rules.some(r=>r.gains.includes(names.indexOf(k)))).length;
        candidates.push({add,node,crafted,total:Object.values(add).reduce((a,b)=>a+b,0)});
      }
      candidates.sort((a,b)=>a.crafted-b.crafted||a.total-b.total);
      const seen=new Set();
      out.repairs=[];
      for(const {add,node} of candidates){
        const key=JSON.stringify(add);
        if(seen.has(key))continue;
        seen.add(key);
        out.repairs.push({add,sequence:path(node)});
        if(out.repairs.length===3)break;
      }
    }
    return out;
  }

  // Tarjan components on the material projection. Only explanatory; a
  // dependency edge alone says nothing about simultaneous affordability.
  function components(adj){
    const idx=new Map(),low=new Map(),stack=[],active=new Set(),out=[];
    function visit(u){
      idx.set(u,idx.size);low.set(u,idx.get(u));stack.push(u);active.add(u);
      for(const v of adj.get(u)){
        if(!idx.has(v)){visit(v);low.set(u,Math.min(low.get(u),low.get(v)));}
        else if(active.has(v))low.set(u,Math.min(low.get(u),idx.get(v)));
      }
      if(low.get(u)!==idx.get(u))return;
      const group=[];
      let v;
      do{v=stack.pop();active.delete(v);group.push(v);}while(v!==u);
      out.push(group.reverse());
    }
    for(const u of adj.keys())if(!idx.has(u))visit(u);
    return out;
  }
  function cycles(doc,items){
    const adj=new Map(Object.keys(doc.items).map(k=>[k,new Set()]));
    for(const r of doc.recipes)for(const k of Object.keys(requirements(r)))
      for(const p of Object.keys(r.give))adj.get(k).add(p);
    const out=[];
    for(const group of components(adj)){
      if(group.length===1&&!adj.get(group[0]).has(group[0]))continue;
      const entry=doc.recipes.filter(r=>Object.keys(r.give).some(k=>group.includes(k))&&
        !Object.keys(requirements(r)).some(k=>group.includes(k))).map(r=>r.id);
      const live=group.filter(k=>items[k].status==="reachable");
      const seeded=group.filter(k=>doc.items[k]>0);
      const state=!entry.length&&!seeded.length?"deadlock":
        live.length===group.length?"entered":
        group.some(k=>items[k].status==="unknown")?"unknown":live.length?"partial":"blocked";
      out.push({group,state,entry,seeded,live});
    }
    return out;
  }

  function solve(doc,options={}){
    validate(doc);
    return search(compile(doc),doc.goal,limits(options));
  }
  function analyze(doc,options={}){
    validate(doc);
    const net=compile(doc), budget=limits(options), cache=new Map();
    const query=(goal,repairs=false)=>{
      const key=JSON.stringify(net.names.map(k=>goal[k]||0));
      if(!cache.has(key))cache.set(key,search(net,goal,budget,repairs));
      return cache.get(key);
    };
    const target=query(doc.goal,true);
    const trace=target.sequence?replay(doc,target.sequence):null;
    if(trace)check(trace.met,"最短序列复验失败");
    for(const r of target.repairs||[])check(replay(doc,r.sequence,r.add).met,"补给方案复验失败");
    const items={}, recipes=[];
    for(const k of net.names){
      const q=query({[k]:1});
      items[k]={status:q.status,steps:q.sequence?.length??null,
        sources:doc.recipes.filter(r=>own(r.give,k)).map(r=>r.id)};
    }
    for(const r of doc.recipes){
      const req=requirements(r), q=query(req);
      recipes.push({id:r.id,status:q.status,firstAt:q.sequence?q.sequence.length+1:null,
        missing:Object.entries(req).filter(([k,n])=>query({[k]:n}).status==="unreachable").map(([k])=>k)});
    }
    const groups=cycles(doc,items);
    const relevant=new Set(Object.keys(doc.goal));
    for(let prev=-1;prev!==relevant.size;){
      prev=relevant.size;
      for(const r of doc.recipes)if(Object.keys(r.give).some(k=>relevant.has(k)))
        Object.keys(requirements(r)).forEach(k=>relevant.add(k));
    }
    const reasons=[];
    if(target.status==="unknown")reasons.push({kind:"budget"});
    if(target.status==="unreachable"){
      for(const k of relevant)if(!doc.items[k]&&!items[k].sources.length)
        reasons.push({kind:"missing",item:k});
      for(const g of groups)if(g.state==="deadlock"&&g.group.some(k=>relevant.has(k)))
        reasons.push({kind:"deadlock",items:g.group});
      if(doc.recipes.some(r=>r.limit)){
        const relaxed=search(compile(doc,true),doc.goal,budget);
        if(relaxed.sequence){
          const over=doc.recipes.filter(r=>r.limit).map(r=>({id:r.id,limit:r.limit,
            used:relaxed.sequence.filter(id=>id===r.id).length})).filter(x=>x.used>x.limit);
          reasons.push({kind:"limit",over,relaxed:relaxed.sequence});
        }
      }
      const goalParts=Object.entries(doc.goal);
      if(goalParts.length>1&&goalParts.every(([k,n])=>query({[k]:n}).status==="reachable"))
        reasons.push({kind:"jointGoal"});
      for(const [i,r] of doc.recipes.entries()){
        if(!Object.keys(r.give).some(k=>relevant.has(k)))continue;
        const req=Object.entries(requirements(r));
        if(recipes[i].status==="unreachable"&&req.length>1&&
          req.every(([k,n])=>query({[k]:n}).status==="reachable"))
          reasons.push({kind:"jointInputs",id:r.id});
      }
      for(const [k,n] of goalParts)if(n>1&&items[k].status==="reachable"&&
        query({[k]:n}).status==="unreachable")reasons.push({kind:"quantity",item:k,n});
      if(!reasons.length)reasons.push({kind:"frontier"});
    }
    return {target,trace,items,recipes,cycles:groups,reasons};
  }
  function report(input,options={}){
    const model=JSON.parse(JSON.stringify(read(input)));
    return {format:REPORT,input:model,result:analyze(model,options)};
  }
  return {FORMAT,REPORT,read,validate,solve,analyze,replay,report,requirements,components};
});
