// One ephemeral UI session per view. Only canonical operations, never file handles or derived HTML.
function remember(view, snapshot, restore) {
  const key="soramax.products.reedbank-camp.v1."+view;
  const label=document.getElementById("tabStatus");
  const toggle=document.getElementById("keep");
  const warn=()=>{label.textContent="未暂存，请手动导出";};
  function persist(){
    try {
      sessionStorage.setItem(key,JSON.stringify(toggle.checked?snapshot():false));
      label.textContent=toggle.checked?"同标签续局 · 长期请导出":"仅手动导出";
    } catch {
      try {sessionStorage.setItem(key,"false");}catch{}
      warn();
    }
  }
  try {
    const saved=JSON.parse(sessionStorage.getItem(key));
    toggle.checked=saved!==false;
    if(saved){
      restore(saved);
      label.textContent="已续局 · 长期请导出";
    } else if(saved===false) label.textContent="仅手动导出";
  } catch {label.textContent="暂存不可用，请导入文件";}
  toggle.onchange=persist;
  // Save before navigation, including browser Back and refresh.
  window.addEventListener("pagehide",persist);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)persist();});
  for(const type of ["click","change","input"])document.addEventListener(type,()=>queueMicrotask(persist));
}
function option(id,value){
  const el=document.getElementById(id);
  if([...el.options].some(x=>x.value===value))el.value=value;
}
function validPos(i,n){return Number.isInteger(i)&&i>=0&&i<n;}

(() => {
  "use strict";
  const P=window.CraftPlanner, samples=window.CraftSamples;
  const $=id=>document.getElementById(id);
  const clone=x=>JSON.parse(JSON.stringify(x));
  const bag=x=>Object.entries(x||{}).map(([k,n])=>k+" ×"+n).join("、")||"无";
  const label={reachable:"可达",unreachable:"不可达",unknown:"未判定"};
  const color={reachable:"good",unreachable:"bad",unknown:"unknown"};
  const cycleLabel={entered:"有入口 · 各项可得",partial:"部分可达",deadlock:"无入口死锁",
    blocked:"外部入口受阻",unknown:"待判定"};
  let doc,result,step,selected,pathOnly=false,zoom=1;
  const inventory=()=>step?result.trace.steps[step-1].stock:doc.items;
  const itemKey=k=>"i:"+k,recipeKey=k=>"r:"+k;
  const compact=(s,n=9)=>s.length>n?s.slice(0,n-1)+"…":s;
  function notify(msg=""){
    $("notice").textContent=msg;$("notice").hidden=!msg;
  }
  function explain(x) {
    switch(x.kind){
      case "budget":return "达到搜索预算，尚不能确认有解或无解。可缩小目标、移除无关配方，或在模块接口调高预算。";
      case "missing":return x.item+" 起始为零且无任何来源，该分支无法启动。";
      case "deadlock":return x.items.join("、")+" 构成无入口环。初始全为零，每种产法又要求先有环内材料。";
      case "jointGoal":return "目标各自可得，但没有一种做法能在同一库存中同时保留所有目标。";
      case "jointInputs":return "「"+x.id+"」的前置数量分别可得，但无法同时凑齐。";
      case "limit":return "若放开全部次数限制则可达。放宽后的路径需要 "+x.over.map(r=>r.id+" "+r.used+" 次（限 "+r.limit+"）").join("、")+"。";
      case "quantity":return x.item+" 能获得单件，但无法同时持有 "+x.n+" 件。";
      default:return "所有可行的反向需求均已检查，没有一组被初始库存覆盖。";
    }
  }
  function layout(){
    const nodes=new Map(),edges=[],chosen=new Set(result.target.sequence||[]);
    const focus=new Set(Object.keys(doc.goal));
    for(const r of doc.recipes)if(chosen.has(r.id))
      [...Object.keys(P.requirements(r)),...Object.keys(r.give)].forEach(k=>focus.add(k));
    for(const k of Object.keys(doc.items))if(!pathOnly||focus.has(k))
      nodes.set(itemKey(k),{id:k,type:"item",...result.items[k]});
    for(const [i,r] of doc.recipes.entries()){
      if(pathOnly&&!chosen.has(r.id))continue;
      const key=recipeKey(r.id);
      nodes.set(key,{...result.recipes[i],type:"recipe",rule:r,chosen:chosen.has(r.id)});
      for(const k of Object.keys(P.requirements(r)))
        edges.push({a:itemKey(k),b:key,read:!r.use?.[k],chosen:chosen.has(r.id)});
      for(const k of Object.keys(r.give))
        edges.push({a:key,b:itemKey(k),chosen:chosen.has(r.id)});
    }
    const adj=new Map([...nodes.keys()].map(k=>[k,new Set()]));
    edges.forEach(e=>adj.get(e.a).add(e.b));
    const groups=P.components(adj),owner=new Map();
    groups.forEach((g,i)=>g.forEach(k=>owner.set(k,i)));
    const rank=groups.map(()=>0);
    // Tarjan returns the sink components first. Give each cyclic group two columns.
    for(let i=groups.length-1;i>=0;i--){
      for(const k of groups[i])for(const dest of adj.get(k)){
        const other=owner.get(dest);
        if(i!==other)rank[other]=Math.max(rank[other],rank[i]+(groups[i].length>1?2:1));
      }
    }
    const cols=[];
    for(const [k,n] of nodes){
      const i=owner.get(k);
      n.col=rank[i]+Number(groups[i].length>1&&n.type==="recipe");
      (cols[n.col]??=[]).push(k);
    }
    // Sort each layer toward its neighbours to reduce crossings.
    for(let pass=0;pass<4;pass++){
      const order=pass%2?[...cols].reverse():cols;
      for(const col of order){
        if(!col)continue;
        for(const k of col){
          const near=edges.filter(e=>(pass%2?e.a:e.b)===k).map(e=>nodes.get(pass%2?e.b:e.a).row)
            .filter(Number.isFinite);
          nodes.get(k).weight=near.length?near.reduce((a,b)=>a+b,0)/near.length:col.indexOf(k);
        }
        col.sort((a,b)=>nodes.get(a).weight-nodes.get(b).weight);
        col.forEach((k,j)=>nodes.get(k).row=j);
      }
    }
    const rows=Math.max(...cols.map(c=>c?.length||0));
    for(const n of nodes.values()){
      n.x=28+n.col*202;
      n.y=25+82*(n.row+Math.floor((rows-cols[n.col].length)/2));
    }
    return {nodes,edges,width:cols.length*202-8,height:rows*82+24};
  }

  function graph(){
    const {nodes,edges,width,height}=layout();
    const svg=$("graph"),stock=inventory();
    const available=$("viewport").clientWidth-4;
    const natural=Math.max(.82,Math.min(1.16,available/width));
    const scale=zoom===0?Math.min(1.16,available/width,395/height):natural*zoom;
    $("pan").hidden=width*scale<=available;
    svg.setAttribute("viewBox","0 0 "+width+" "+height);
    svg.setAttribute("width",width*scale);
    svg.setAttribute("height",height*scale);
    const colors=["#829890","#13775b","#b06640"];
    let markup="<defs>"+colors.map((c,i)=>'<marker id="tip'+i+'" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path fill="'+c+'" d="M0 0L6 3L0 6Z"/></marker>').join("")+"</defs>";
    edges.sort((a,b)=>Number(a.chosen)-Number(b.chosen));
    for(const [i,e] of edges.entries()){
      const a=nodes.get(e.a),b=nodes.get(e.b);
      const loop=a.col>=b.col,hi=e.a===selected||e.b===selected;
      const style=e.chosen?1:loop?2:0;
      const y=a.y+28,z=b.y+28,left=a.x+142,right=b.x;
      let d;
      if(loop){
        const bend=a.y<b.y?12:-12;
        const lane=a.x-(a.y<b.y?18:42);
        d="M"+a.x+" "+(y+bend)+" H"+lane+" V"+(z-bend)+" H"+(b.x+143);
      }else if(b.col>a.col+1){
        const lane=a.y+66+(i%3)*4;
        d="M"+left+" "+y+" h22 V"+lane+" H"+(right-20)+" V"+z+" H"+(right-1);
      }else d="M"+left+" "+y+" C"+(left+33)+" "+y+" "+(right-33)+" "+z+" "+(right-1)+" "+z;
      markup+='<path fill="none" d="'+d+'" stroke="'+colors[style]+'" stroke-linejoin="round" stroke-width="'+
        (hi?2.8:e.chosen?2.2:1.45)+'" '+(e.read?'stroke-dasharray="5 4" ':"")+'marker-end="url(#tip'+style+')" />';
    }
    const active=result.target.sequence?.[step-1];
    for(const [key,n] of nodes){
      const item=n.type==="item",isGoal=item&&doc.goal[n.id],focus=key===selected;
      const fill=n.status==="unreachable"?"#fbe2d7":n.status==="unknown"?"#fff1ca":isGoal?"#fbe4a4":
        item?"#fffef7":active===n.id?"#ffd987":n.chosen?"#cdebdc":"#e4eae4";
      const sub=item?"库存 "+stock[n.id]+(isGoal?" / 目标 "+isGoal:""):
        (n.rule.limit?"限 "+n.rule.limit+" 次":"可重复")+(n.chosen?" · 路径":"");
      markup+='<g role="button" tabindex="0" aria-label="'+n.id+' '+sub+'" data-node="'+key+'" transform="translate('+n.x+' '+n.y+')">'+
        '<title>'+n.id+" · "+sub+" · "+label[n.status]+'</title><rect width="142" height="56" rx="'+(item?18:3)+'" fill="'+fill+'" stroke="'+
        (focus?"#163d35":n.status==="unreachable"?"#b7654e":n.chosen?"#21866c":"#9bafa2")+'" stroke-width="'+(focus?3:1.2)+'"/>'+
        '<text x="71" y="23" text-anchor="middle" font-weight="bold" font-size="14" fill="#193e38">'+compact(n.id)+'</text>'+
        '<text x="71" y="42" text-anchor="middle" font-size="12" fill="#455d51">'+sub+'</text></g>';
    }
    svg.innerHTML=markup;
    $("pathOnly").disabled=!result.target.sequence;
    $("pathOnly").setAttribute("aria-pressed",pathOnly);
    $("pathOnly").textContent=pathOnly?"查看全部":"只看最短路径";
    inspector();
  }
  function inspector(){
    const k=selected.slice(2);
    let text="";
    if(selected.startsWith("i:")){
      const info=result.items[k];
      text="<strong>"+k+"</strong>　"+(info.steps===null?label[info.status]:"取得 1 件最少 "+info.steps+" 步")+
        "　·　初始 "+doc.items[k]+"　·　来源 "+(info.sources.join(" 或 ")||"无制作来源");
    }else{
      const i=doc.recipes.findIndex(r=>r.id===k),r=doc.recipes[i],info=result.recipes[i];
      text="<strong>"+k+"</strong>　消耗 "+bag(r.use)+"　·　前置 "+bag(r.need)+"　·　产出 "+bag(r.give)+
        "　·　"+(info.firstAt?"最早第 "+info.firstAt+" 步":label[info.status])+
        (info.missing.length?"　缺量或不可得 "+info.missing.join("、"):"");
    }
    $("detail").innerHTML=text;
    $("inspectGoal").hidden=!selected.startsWith("i:");
  }
  function renderStep(){
    const plan=result.target.sequence;
    if(plan){
      $("seek").max=plan.length;$("seek").value=step;
      $("prev").disabled=step===0;$("next").disabled=step===plan.length;
      for(const btn of $("steps").querySelectorAll("[data-step]"))
        btn.classList.toggle("current",Number(btn.dataset.step)===step);
      const now=inventory(),before=step<2?doc.items:result.trace.steps[step-2].stock;
      const diff=Object.keys(now).filter(k=>now[k]!==before[k]).map(k=>k+" "+before[k]+" → "+now[k]).join("　");
      $("stockDiff").textContent=step?"第 "+step+" 步 · "+diff:"初始库存 · "+bag(Object.fromEntries(Object.entries(now).filter(([,v])=>v)));
    }else $("stockDiff").textContent="";
    graph();
  }
  function render(){
    const {target,trace,items,cycles}=result;
    $("goal").textContent=bag(doc.goal);
    $("outcome").className=target.status==="reachable"?"good":target.status==="unreachable"?"bad":"unknown";
    $("outcome").textContent=target.sequence?"最短 "+target.sequence.length+" 步":label[target.status];
    $("planTitle").textContent=trace?"制作序列":"诊断说明";
    $("explored").textContent="检查需求状态 "+target.explored;
    $("bar").hidden=!trace;
    if(trace){
      $("steps").innerHTML='<button class="step" data-step="0"><b>0</b><span>初始状态</span><small>尚未制作</small></button>'+
        trace.steps.map(({id},i)=>'<button class="step" data-step="'+(i+1)+'"><b>'+(i+1)+'</b><span>'+id+
        '</span><small>产出 '+bag(doc.recipes.find(r=>r.id===id).give)+'</small></button>').join("");
    }else{
      const repairs=(target.repairs||[]).filter(r=>Object.entries(r.add).every(([k,v])=>doc.items[k]+v<=1e6));
      $("steps").innerHTML=result.reasons.map(x=>"<p>"+explain(x)+"</p>").join("")+
        (repairs.length?"<small>已验证的补给方案，点击修改初始库存并重算</small><br>":"")+
        repairs.map(r=>'<button class="repair" data-repair="'+target.repairs.indexOf(r)+'">补 '+bag(r.add)+'</button>').join("");
    }
    $("cycles").innerHTML=cycles.length?cycles.map(g=>"<p><b>"+cycleLabel[g.state]+"</b>　"+g.group.join("、")+
      "<br>初始种子 "+(g.seeded.join("、")||"无")+" · 环外配方 "+(g.entry.join("、")||"无")+"</p>").join(""):"<p>没有检测到材料依赖环。</p>";
    $("materials").innerHTML=Object.entries(items).map(([k,v])=>'<button class="'+color[v.status]+'" data-material="'+k+'">'+k+
      '<small>'+(v.steps===null?label[v.status]:v.steps+" 步")+'</small></button>').join("");
    renderStep();
  }
  function apply(raw){
    const next=clone(P.read(raw)),answer=P.analyze(next);
    doc=next;result=answer;step=0;zoom=1;pathOnly=false;
    selected=itemKey(Object.keys(doc.goal)[0]);
    $("item").innerHTML=Object.keys(doc.items).map(k=>"<option>"+k+"</option>").join("");
    $("item").value=selected.slice(2);
    $("qty").value=doc.goal[selected.slice(2)];
    $("editor").hidden=$("store").hidden=true;
    notify();render();
    $("viewport").scrollLeft=0;
  }
  function guarded(fn){try{fn();}catch(e){notify(e.message);}}
  function choose(key){
    selected=key;
    if(key.startsWith("i:")){$("item").value=key.slice(2);$("qty").value=1;}
    graph();
  }
  function single(k,n){guarded(()=>apply({...doc,goal:{[k]:n}}));}
  $("sample").innerHTML=Object.keys(samples).map(k=>"<option>"+k+"</option>").join("");
  $("sample").onchange=$("reset").onclick=()=>apply(samples[$("sample").value]);
  $("change").onclick=()=>single($("item").value,Number($("qty").value));
  $("inspectGoal").onclick=()=>single(selected.slice(2),1);
  $("edit").onclick=()=>{
    $("store").hidden=true;
    if($("editor").hidden)$("json").value=JSON.stringify(doc,null,2);
    $("editor").hidden=false;
  };
  $("close").onclick=()=>$("editor").hidden=true;
  $("apply").onclick=()=>guarded(()=>apply(JSON.parse($("json").value)));
  $("stockBtn").onclick=()=>{
    $("editor").hidden=true;$("store").hidden=false;
    $("inventory").innerHTML=Object.entries(doc.items).map(([k,n])=>'<label>'+k+'<input data-stock="'+k+
      '" type="number" min="0" max="1000000" value="'+n+'"></label>').join("");
  };
  $("closeStock").onclick=()=>$("store").hidden=true;
  $("applyStock").onclick=()=>guarded(()=>{
    const next=clone(doc);
    for(const el of $("inventory").querySelectorAll("input"))next.items[el.dataset.stock]=el.valueAsNumber;
    apply(next);
  });
  $("steps").onclick=e=>{
    const b=e.target.closest("button");if(!b)return;
    if(b.dataset.step!==undefined){step=Number(b.dataset.step);renderStep();}
    else guarded(()=>{
      const next=clone(doc);
      for(const [k,v] of Object.entries(result.target.repairs[Number(b.dataset.repair)].add))next.items[k]+=v;
      apply(next);
    });
  };
  $("seek").oninput=e=>{step=Number(e.target.value);renderStep();};
  $("prev").onclick=()=>{step--;renderStep();};
  $("next").onclick=()=>{step++;renderStep();};
  $("graph").onclick=e=>{const n=e.target.closest("[data-node]");if(n)choose(n.dataset.node);};
  $("graph").onkeydown=e=>{
    if(e.key==="Enter"||e.key===" "){
      e.preventDefault();const k=e.target.dataset.node;
      if(k){choose(k);[...$("graph").querySelectorAll("[data-node]")].find(n=>n.dataset.node===k)?.focus();}
    }
  };
  $("materials").onclick=e=>{
    const b=e.target.closest("button");if(!b)return;
    pathOnly=false;choose(itemKey(b.dataset.material));
    $("inspector").scrollIntoView({block:"nearest"});
  };
  $("pathOnly").onclick=()=>{pathOnly=!pathOnly;choose(itemKey(Object.keys(doc.goal)[0]));};
  $("plus").onclick=()=>{zoom=zoom===0?1.2:Math.min(2.5,zoom*1.2);graph();};
  $("minus").onclick=()=>{zoom=zoom===0?0:Math.max(.3,zoom/1.2);graph();};
  $("fit").onclick=()=>{zoom=0;graph();};
  window.addEventListener("resize",()=>graph());
  $("save").onclick=()=>{
    const a=document.createElement("a");
    const data={format:P.REPORT,input:doc,result};
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
    a.download="reedbank-craft.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $("load").onclick=()=>$("file").click();
  $("file").onchange=async e=>{
    const f=e.target.files[0];e.target.value="";if(!f)return;
    try{
      if(f.size>4_000_000)throw Error("文件超过 4 MB");
      apply(JSON.parse((await f.text()).replace(/^\uFEFF/,"")));
      notify("已从 JSON 重新计算，未采用文件中的旧结论。");
    }catch(err){notify("导入失败 · "+err.message);}
  };
  apply(Object.values(samples)[0]);
  remember("craft",()=>({
    doc,step,selected,pathOnly,zoom,sample:$("sample").value,
    draft:$("editor").hidden?null:$("json").value,
    edits:$("store").hidden?null:[...$("inventory").querySelectorAll("input")].map(el=>el.value)
  }),s=>{
    apply(s.doc);
    option("sample",s.sample);
    if(validPos(s.step,(result.target.sequence?.length||0)+1))step=s.step;
    if(Number.isFinite(s.zoom)&&s.zoom>=0&&s.zoom<=2.5)zoom=s.zoom;
    pathOnly=!!s.pathOnly;
    if(layout().nodes.has(s.selected))selected=s.selected;
    render();
    if(typeof s.draft==="string"){$("edit").onclick();$("json").value=s.draft;}
    if(Array.isArray(s.edits)){
      $("stockBtn").onclick();
      $("inventory").querySelectorAll("input").forEach((el,i)=>{if(typeof s.edits[i]==="string")el.value=s.edits[i];});
    }
  });
})();
