'use strict';
const I=DrawerStock,P=PartsSelection,V=PartsView,$=id=>document.getElementById(id);
const esc=V.esc,fmt=I.display;
const pct=x=>Number(x.toPrecision(5))+'%';
const names={rs:'Rs',rl:'Rl',cl:'Cl',rp:'Rp',cp:'Cp'};
let stock,source,plan={},result,chosen,snapshot,version=0;
const button=(name,fn)=>{
  const b=document.createElement('button');
  b.textContent=name;b.onclick=fn;return b;
};
function alertText(message=''){
  $('alert').hidden=!message;
  $('alert').textContent=message;
}
function install(text,label,demo=false){
  try{
    const parsed=I.parseCSV(text);
    stock=parsed;source=text;plan={};
    $('editor').value=text;
    $('source').textContent=label;
    $('type').textContent=demo?'仿真':'本地 CSV';
    renderPlan();
    search();
  }catch(e){alertText('未换入，仍使用上次库存。'+e.message);}
}
function renderPlan(){
  snapshot=P.compile(stock,plan);
  $('counts').textContent=stock.length+' 批 · '+stock.reduce((n,p)=>n+p.qty,0)+' 件 · 已选 '+snapshot.bom.length+' 件';
  $('statsPlan').textContent=Object.keys(plan).length+' / 5 个位置';
  $('all').disabled=$('savePlan').disabled=!snapshot.bom.length;
  $('args').textContent=snapshot.probeArgs.join(' ');
  $('defaults').textContent=snapshot.unassigned.length?'沿用 probe 默认值，未占用库存的有 '+snapshot.unassigned.map(k=>names[k]).join('、')+'。参数使用标称值。':'五个位置全部来自已选库存，参数使用标称值。';
  const slots=$('slots');
  slots.replaceChildren();
  for(const [slot,type] of Object.entries(P.slots)){
    const net=snapshot.networks[slot];
    const el=document.createElement('article');
    el.className=net?'pinned':'';
    el.innerHTML='<b>'+names[slot]+'　'+fmt(net?.value??P.defaults[slot],type)+'</b><small>'+esc(net?.expr??'默认值 · 未选用')+'</small>';
    el.append(button(net?'重选':'搜索',()=>{setSlot(slot);$('query').scrollIntoView({block:'nearest'});}));
    if(net)el.append(button('释放',()=>{delete plan[slot];renderPlan();search();}));
    slots.append(el);
  }
  $('items').innerHTML=stock.map(p=>{
    const remaining=p.qty-snapshot.bom.filter(b=>b.id===p.id).length;
    return '<tr>'+[p.id,p.bin,fmt(p.value,p.type),'±'+pct(p.tol),remaining+' / '+p.qty,[p.bands,p.mark].filter(Boolean).join(' · ')||'—'].map(s=>'<td>'+esc(s)+'</td>').join('')+'</tr>';
  }).join('');
}
function setSlot(k){
  $('slot').value=k;
  $('goal').value=fmt(P.defaults[k],P.slots[k]);
  search();
}
function clearResults(reason){
  result=chosen=null;
  $('stats').textContent=reason;
  $('results').replaceChildren();
  $('selected').textContent='接线预览';
  $('circuit').replaceChildren();
  $('detail').textContent=reason;
  $('pin').disabled=$('bom').disabled=$('svg').disabled=true;
}
function search(){
  alertText();
  try{
    const query={slot:$('slot').value,target:$('goal').value,max:Number($('max').value),
      budget:$('budget').value===''?null:Number($('budget').value),mode:$('mode').value};
    const r=P.search(stock,query,plan);
    if(!r.candidates.length){
      clearResults(r.examined?'检查 '+r.examined+' 个网络，无方案满足偏差限制':'此种类没有可用库存');return;
    }
    result=r;
    $('stats').textContent='检查 '+r.examined+' · 符合 '+r.matched+' · 展示前 '+r.candidates.length;
    $('results').innerHTML=r.candidates.map((x,i)=>{
      const kind=x.size===1?'单件':x.tree.children.some(c=>typeof c!=='string')?'混合':x.tree.op==='S'?'串联':'并联';
      return '<tr data-index="'+i+'"><td><button>#'+(i+1)+'</button>'+kind+'</td><td>'+fmt(x.value,r.type)+'</td><td>'+x.size+'</td><td>'+pct(x.errorPct)+'</td><td>'+pct(x.worstPct)+'</td></tr>';
    }).join('');
    $('results').parentElement.parentElement.scrollTop=0;
    preview(0);
  }catch(e){clearResults('请调整输入');alertText(e.message);}
}
function preview(i){
  chosen=result.candidates[i];
  const {slot,type}=result;
  $('results').querySelectorAll('tr').forEach((tr,j)=>tr.className=i===j?'active':'');
  $('selected').textContent=names[slot]+' · #'+(i+1)+'　'+fmt(chosen.value,type);
  const pinned=snapshot.networks[slot]?.expr===chosen.expr;
  $('pin').textContent=pinned?'已选用':plan[slot]?'替换此位置':'选用此方案';
  $('pin').disabled=pinned;
  $('bom').disabled=$('svg').disabled=false;
  $('circuit').innerHTML=V.circuit(stock,chosen.tree);
  const items=P.compile(stock,{[slot]:chosen.tree}).bom;
  $('detail').innerHTML='<b>'+fmt(chosen.low,type)+' — '+fmt(chosen.high,type)+'</b>'+
    '相对标称容差上界 '+pct(chosen.tolerancePct)+' · 最坏目标偏差 '+pct(chosen.worstPct)+
    '<br><code>'+esc(chosen.expr)+'</code>　S 串联 / P 并联<br>'+
    items.map(p=>esc(p.unit+' @ '+p.bin)).join('　');
}
function save(name,text,type='text/csv;charset=utf-8'){
  const a=document.createElement('a');
  a.download=name;
  a.href=URL.createObjectURL(new Blob([text],{type}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1200);
}
$('query').onsubmit=e=>{e.preventDefault();search();};
$('query').oninput=()=>clearResults('参数已改，请重新搜索');
$('slot').onchange=e=>setSlot(e.target.value);
$('results').onclick=e=>{const tr=e.target.closest('[data-index]');if(tr)preview(Number(tr.dataset.index));};
$('pin').onclick=()=>{
  const next={...plan,[result.slot]:chosen.tree};
  P.compile(stock,next);
  plan=next;
  renderPlan();
  preview(result.candidates.indexOf(chosen));
};
$('edit').onclick=()=>{$('stock').open=true;$('stock').scrollIntoView({block:'start'});};
$('demo').onclick=()=>{version++;install(PartsDemo,'教学抽屉',true);};
$('open').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  const token=++version;
  try{
    if(file.size>1048576)throw Error('文件超过 1 MiB');
    const text=await file.text();
    if(version===token)install(text,file.name);
  }catch(err){if(version===token)alertText(err.message);}
};
$('apply').onclick=()=>{version++;install($('editor').value,'编辑库存');$('query').scrollIntoView({block:'nearest'});};
$('exportStock').onclick=()=>save('inventory.csv',source);
$('bom').onclick=()=>save('candidate.csv',P.bomCSV(P.compile(stock,{[result.slot]:chosen.tree})));
$('svg').onclick=()=>save('circuit.svg',V.circuit(stock,chosen.tree),'image/svg+xml');
$('all').onclick=()=>save('bom.csv',P.bomCSV(snapshot));
$('savePlan').onclick=()=>save('plan.json',JSON.stringify({schema:'parts-plan/1',stock:source,plan},null,2),'application/json');
$('probe').onclick=()=>save('probe-args.txt',snapshot.probeArgs.join(' ')+'\n','text/plain');
function practice(reveal){
  try{
    const decoded=I.bands($('bands').value);
    $('resistor').innerHTML=V.resistor(decoded.colors);
    const guess=$('guess').value.trim();
    const msg=guess?(Math.abs(I.quantity(guess,'R')/decoded.value-1)<1e-10?'正确。':'再试一次。'):'';
    $('answer').textContent=reveal?msg+fmt(decoded.value,'R')+' ±'+pct(decoded.tol):'按从左到右的色环填写阻值，再解码核对。';
  }catch(err){$('answer').textContent=err.message;}
}
$('practice').onsubmit=e=>{e.preventDefault();practice(true);};
$('question').onclick=()=>{
  const random=n=>Math.floor(Math.random()*n);
  $('bands').value=[1+random(9),random(10),random(7),[1,2,10,11][random(4)]].map(i=>I.colors[i]).join('');
  $('guess').value='';
  practice(false);
};
$('demo').click();
practice(false);
