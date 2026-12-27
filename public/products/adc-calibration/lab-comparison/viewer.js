(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const say=text=>{$('status').textContent=text;};
  let C;
  try{
    // Classic scripts keep direct disk opening possible. Use the exact same sibling
    // data and validators that engineering-lab/api.mjs exposes to module consumers.
    const {data,manifest}=globalThis.LabSnapshot, engine=globalThis.LabEngine;
    C=globalThis.createLabComparison({
      read:id=>structuredClone(data[id]),source:id=>manifest.sources[id],
      analyze:(id,input)=>({corners:engine.power,bias12:engine.bias,tolerance:engine.rf})[id](input)
    });
  }catch{say('Local lab unavailable. Check the two adjacent folders and reload.');return;}
  for(const key of ['baseline','regression']){
    const link=document.querySelector('a[href="./'+key+'.json"]')
    link.onclick=event=>{
      event.preventDefault()
      const a=document.createElement('a')
      a.download=key+'.json'
      a.href=URL.createObjectURL(new Blob([C.serialize(C[key]())],{type:'application/json'}))
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),2000)
    }
  }
  const {format:f,spec}=C;
  const sides=['A','B'],metrics=Object.keys(spec);
  const statuses={regressions:'Pass → fail',recoveries:'Fail → pass',unknown:'Incomplete',stable:'Stable',outside:'Outside band'};
  const coverage={missingA:'A missing',missingB:'B missing',duplicateA:'A duplicate',duplicateB:'B duplicate'};
  const options=(entries,selected)=>entries.map(([v,l])=>`<option value="${v}"${v===selected?' selected':''}>${l}</option>`).join('');
  const button=(id,label)=>`<button id="${id}">${label}</button>`;
  const tag=(text,kind)=>`<span class="tag ${kind}">${text}</span>`;
  const value=(p,s)=>p[s].length===1?p[s][0].normalized:null;
  const sign=v=>v===null?'—':(v>0?'+':'')+f(v);
  const pointLabel=p=>{
    const [a,b,c,d,e]=p.key.split('/');
    if(p.metric==='ripple') return `${a} · ${b} V · ${c} A · L ${d}% · ${e} mΩ`;
    if(p.metric==='bias') return `${a} · ${b} A · pair ${c}`;
    return `${p.metric==='input'?'In':'Out'} · ${a}/${b}/${c}/${d}% · ${e} MHz`;
  };
  let inputs={}, report, points, groups, indexById, selected=0, limits=C.defaults(),overrides={};
  let filter='attention',metric='all',page=0,query='',full=false,epoch=0;
  const pageSize=10;
  function rebuild(initial=false){
    report=C.compare(inputs.A.snapshot,inputs.B.snapshot,{limits,overrides});
    for(const k of sides) report[k].trace=inputs[k].trace;
    points=report.points;
    groups=new Map(report.conclusions.map(g=>[g.id,g]));
    indexById=new Map(points.map((p,i)=>[p.id,i]));
    if(initial){
      const found=points.findIndex(p=>p.change==='regressions'&&p.exceeded);
      selected=found>=0?found:Math.max(0,points.findIndex(p=>p.issues.length||p.exceeded||p.change==='recoveries'));
      filter=points.some(attention)?'attention':'all';
      page=0; query='';metric='all';full=false;
    }
    render();
  }
  function provenance(k){
    const m=report[k], t=m.trace;
    $('meta'+k).innerHTML=`<p>r${m.revision} · ${m.evidence} · ${m.records.toLocaleString('en-US')} rows</p>
            ${t.excerpt==='mismatch'?'<p><b>Warning · embedded data digest mismatch</b></p>':''}
      <details><summary>${t.known} · ${t.sha256?t.sha256.slice(0,12):'hash unavailable'}</summary>
      <p>File SHA-256</p><code>${t.sha256||'Unavailable here. Use the Node CLI.'}</code>
      <p>Embedded excerpt digest · ${t.excerpt}</p><p>Declared source hashes · ${t.differs.length?'differs from local lab for '+t.differs.join(', '):'same as local lab'}</p>
      ${Object.entries(m.sources).map(([id,h])=>`<b>${id}</b><code>${h}</code><code>Local reference · ${report.localSources[id].path}</code>`).join('')}</details>`;
  }
  function screenList(){
    const changed=report.conclusions.filter(g=>g.change!=='stable');
    const rows=changed.map(g=>{
      const items=g.points.map(id=>points[indexById.get(id)]);
      const focus=items.find(p=>p.issues.length)||items.find(p=>p.delta!==0&&g.B.drivers.includes(p.id))||
        items.find(p=>p.delta!==0)||items[0];
      return `<button class="finding" data-point="${indexById.get(focus.id)}" aria-pressed="${points[selected].group===g.id}">
        ${tag(statuses[g.change],g.change)} <b>${spec[g.metric].name}</b>
        <code>${g.id.split(':')[1]}</code>${f(g.A.value)} → ${f(g.B.value)} ${spec[g.metric].unit}</button>`;
    }).join('');
    return `<section class="rail"><h2>Screen changes <small>${changed.length}</small></h2>
      <p>Choose a decision to inspect its samples.</p><div class="findings">${rows||'<p>No changed or incomplete screens.</p>'}</div></section>`;
  }
  function family(p){
    if(p.metric==='ripple') return points.filter(r=>r.metric===p.metric&&r.key.split('/').slice(0,3).join('/')===p.key.split('/').slice(0,3).join('/'));
    if(p.metric==='bias') return points.filter(r=>r.group===p.group);
    const prefix=p.key.slice(0,p.key.lastIndexOf('/'));
    return points.filter(r=>r.metric===p.metric&&r.key.slice(0,r.key.lastIndexOf('/'))===prefix&&(full||!p.group||r.group));
  }
  function chart(p){
    const rows=family(p), buck=p.metric==='ripple', bias=p.metric==='bias', rf=!buck&&!bias;
    const key=r=>r.key.split('/').at(-1);
    const values=rows.flatMap(r=>sides.map(k=>value(r,k))).filter(n=>n!==null);
    const guides=buck?[16]:bias?[-5,5]:[10];
    const lo=Math.min(...values,...guides),hi=Math.max(...values,...guides);
    const pad=Math.max(0.4,(hi-lo)*0.13);
    const y=n=>219-185*(n-lo+pad)/(hi-lo+2*pad);
    const x=i=>80+480*(rf?(Number(key(rows[i]))-Number(key(rows[0])))/(Number(key(rows.at(-1)))-Number(key(rows[0]))):i/(rows.length-1));
    const ticks=Array.from({length:5},(_,i)=>{
      const v=lo-pad+i*(hi-lo+2*pad)/4;
      return `<path class="grid" d="M65 ${y(v)}H576"/><text text-anchor="end" x="59" y="${y(v)+5}">${Number(v.toPrecision(3))}</text>`;
    }).join('');
    const marks=rows.map((r,i)=>{
      const a=value(r,'A'),b=value(r,'B'),cx=x(i);
      const tick=buck?r.key.split('/').slice(-2).join('/'):key(r);
      const label=pointLabel(r)+' · A '+f(a)+' · B '+f(b)+' '+p.unit;
      return `<g data-point="${indexById.get(r.id)}" role="button" tabindex="0" aria-label="${label}" class="mark">
        <title>${label}</title>
        ${r.id===p.id?`<path class="selection" d="M${cx} 22V224"/>`:''}
        ${a!==null&&b!==null?`<path class="bridge" d="M${cx} ${y(a)}V${y(b)}"/>`:''}
        ${a===null?'':`<circle cx="${cx}" cy="${y(a)}" r="6" class="left"/>`}
        ${b===null?'':`<rect x="${cx-3.5}" y="${y(b)-3.5}" width="7" height="7" class="right"/>`}
        ${r.issues.length?`<text text-anchor="middle" x="${cx}" y="19">!</text>`:''}
        ${rows.length<=9||[400,800,1200,1600,2000].includes(+key(r))?`<text text-anchor="middle" x="${cx}" y="248">${tick}</text>`:''}
        <rect class="hit" x="${cx-(rows.length>9?1.8:23)}" y="24" width="${rows.length>9?3.6:46}" height="205"/></g>`;
    }).join('');
    const guide=guides.map(v=>`<path class="rule" d="M${rf?x(rows.findIndex(r=>+key(r)===1700)):65} ${y(v)}H576"/>`).join('');
    return `<div class="legend"><b>○ A</b><b>■ B</b><span>– – ${bias?'Load screen reference':'Screen limit'}</span><span>! Unresolved</span></div>
      <div class="plot"><svg viewBox="0 0 605 260" aria-label="A and B comparison in ${p.unit}" role="group">${ticks}${guide}${marks}</svg></div>
      <div class="flex"><small>${buck?'L shift (%) / ESR (mΩ)':bias?'Sample number · screen uses the mean':'Frequency (MHz) · Cin / Lin / Lout / R offsets in %'}</small>
      ${rf?button('range',rows.length>9?'Band only':'Full sweep'):''}</div>`;
  }
  function detail(){
    const p=points[selected], g=groups.get(p.group), raw=k=>p[k].map(r=>`#${r.row} · ${Number(r.value.toPrecision(10))} ${r.unit}`).join(' / ')||'Missing';
    const number=(id,n)=>`<input type="number" id="${id}" min="0" max="1000000" step="any" value="${n}">`;
    return `<section class="inspector" id="inspect">
      <div class="flex"><h2>${spec[p.metric].name} <small>${p.unit}</small></h2>${tag(statuses[p.change],p.change)}</div>
      <p><b>${pointLabel(p)}</b></p>
      ${chart(p)}
      <div class="reading">${sides.map(k=>`<div>${k}<strong>${f(value(p,k))}</strong></div>`).join('')}
      <div>Δ B − A<strong>${sign(p.delta)}</strong></div></div>
      <p>${p.issues.length?p.issues.map(k=>coverage[k]).join(' · '):p.exceeded?'Beyond the drift limit.':'Within the drift limit.'}
      ${g?`Screen · ${f(g.A.value)} → ${f(g.B.value)} ${p.unit}.`:''} ${report.screens[p.metric]}.</p>
      <details><summary>Source values and point ID</summary><code>${p.id}</code><p>A · ${raw('A')}</p><p>B · ${raw('B')}</p>
      <p>Rows use 1-based positions in the projected snapshot. Repeated keys have no selected value.</p></details>
      <div class="limits">
        <label>Metric limit (${p.unit})${number('metricLimit',limits[p.metric])}</label>
        <label>This point (${p.unit})${number('pointLimit',p.limit)}</label>
        ${button('clearPoint',Object.hasOwn(overrides,p.id)?'Clear override':'Use metric limit')}
      </div>
      <small>Change a value and press Enter or leave the field. Absolute drift limits are separate from the fixed screens. ${Object.keys(overrides).length} point overrides.</small>
    </section>`;
  }

  function attention(p){return p.issues.length||p.exceeded||['regressions','recoveries'].includes(p.change);}
  function table(){
    const filtered=points.filter(p=>(metric==='all'||metric===p.metric)&&
      (filter==='all'||filter==='attention'&&attention(p)||filter==='gap'&&p.issues.length||
      filter==='limit'&&p.exceeded||filter==='flip'&&['regressions','recoveries'].includes(p.change)||
      filter==='override'&&Object.hasOwn(overrides,p.id))&&
      (p.id+' '+pointLabel(p)).toLowerCase().includes(query.toLowerCase()));
    const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
    page=Math.max(0,Math.min(page,pages-1));
    $('rows').innerHTML=`<div class="scroll"><table><thead><tr><th>Point</th><th>A</th><th>B</th><th>Δ</th><th>Limit</th><th>Unit</th><th>Finding</th></tr></thead>
      <tbody>${filtered.slice(page*pageSize,(page+1)*pageSize).map(p=>`<tr>
      <td><button data-point="${indexById.get(p.id)}" aria-pressed="${points[selected]===p}">${p.id}</button></td>
      <td>${f(value(p,'A'))}</td><td>${f(value(p,'B'))}</td><td>${sign(p.delta)}</td><td>${p.limit}${Object.hasOwn(overrides,p.id)?'*':''}</td><td>${p.unit}</td>
      <td>${p.issues.length?p.issues.map(k=>coverage[k]).join(' · '):(p.exceeded?'Over limit · ':'')+statuses[p.change]}</td></tr>`).join('')}</tbody></table></div>
      <div class="flex tools"><small>${filtered.length} points · page ${page+1} of ${pages} · * override</small>
      <div class="actions"><button id="prev" ${page===0?'disabled':''}>Previous</button><button id="next" ${page===pages-1?'disabled':''}>Next</button></div></div>`;
  }
  function render(){
    sides.forEach(provenance);
    const c=report.counts;
    $('review').innerHTML=`<div class="counts">${[[c.matched+'/'+c.expected,'Matched'],[c.exceeded,'Over drift limit'],[c.unresolved,'Missing / duplicate'],[c.regressions,'Pass → fail'],[c.recoveries,'Fail → pass'],[c.unknown,'Incomplete']].map(([n,k])=>`<div><strong>${n}</strong>${k}</div>`).join('')}</div>
      <p class="note">${report.changedSources.length?'Declared source hashes changed for '+report.changedSources.join(', ')+'.':'A and B declare the same upstream sources.'} File hashes identify the supplied bytes. Source labels are declarations.</p>
      <div class="workspace">${screenList()}${detail()}</div>
      <section class="explorer"><h2>Point explorer</h2>
      <div class="actions tools">
        <label>Metric<select id="metric">${options([['all','All metrics'],...metrics.map(k=>[k,spec[k].name])],metric)}</select></label>
        <label>Show<select id="filter">${options([['all','All points'],['attention','Needs review'],['limit','Over drift limit'],['gap','Coverage issues'],['flip','Flipped screens'],['override','Overrides']],filter)}</select></label>
        <label>Find a point<input id="query" type="search" placeholder="Key or frequency"></label>
        ${button('clear','Reset limits')}</div><div id="rows"></div></section>`;
    $('query').value=query;
    table();
    $('json').disabled=$('csv').disabled=false;
  }
  async function update(k,file){
    const ticket=++epoch;
    const controls=['fileA','fileB','swap','json','csv'];
    controls.forEach(id=>$(id).disabled=true);
    say('Checking data locally…');
    try{
      let next;
      if(file){
        if(file.size>C.maxBytes) throw new Error('Use a file up to 2 MiB.');
        const input=await C.inspect(new Uint8Array(await file.arrayBuffer()));
        next={...inputs,[k]:input};
      }else{
        const [A,B]=await Promise.all([C.baseline(),C.regression()].map(s=>C.inspect(C.serialize(s))));
        next={A,B};
      }
      if(ticket!==epoch)return;
      inputs=next;
      limits=C.defaults();overrides={};
      rebuild(true);
      say(file?'Local file loaded. Limits reset to defaults.':'Demo · derived baseline and simulated regression.');
    }catch(err){
      if(ticket===epoch) say('Import failed. '+(err instanceof TypeError?'Check UTF-8 encoding and local access.':err.message)+' The previous comparison is unchanged.');
    }finally{
      if(ticket===epoch){
        controls.forEach(id=>$(id).disabled=false);
        for(const side of sides) $('file'+side).value='';
      }
    }
  }
  function download(kind){
    const blob=new Blob([kind==='csv'?C.csv(report):C.serialize(report)],{type:kind==='csv'?'text/csv;charset=utf-8':'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='lab-review.'+kind;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  for(const k of sides) $('file'+k).addEventListener('change',e=>{
    const file=e.target.files[0];
    if(file) update(k,file);
  });
  $('demo').onclick=()=>update();
  $('swap').onclick=()=>{
    inputs={A:inputs.B,B:inputs.A};rebuild(true);say('A and B exchanged. Thresholds retained.');
  };
  $('json').onclick=()=>download('json');
  $('csv').onclick=()=>download('csv');
  $('review').addEventListener('input',e=>{
    if(e.target.id==='query'){query=e.target.value.trim();page=0;table();}
  });
  $('review').addEventListener('change',e=>{
    const {id,value:v}=e.target;
    if(id==='filter'||id==='metric'){
      if(id==='filter') filter=v; else metric=v;
      page=0;table();return;
    }
    if(id==='pointLimit'||id==='metricLimit'){
      const p=points[selected];
      if(!v.trim()||!Number.isFinite(+v)||+v<0||+v>1e6){
        e.target.value=id==='pointLimit'?p.limit:limits[p.metric];
        say('Enter a drift limit from 0 to 1000000.');return;
      }
      if(id==='pointLimit') overrides[p.id]=+v; else limits[p.metric]=+v;
      rebuild();say('Drift limit applied. Fixed decision screens are unchanged.');
    }
  });
  function choose(target){
    const el=target.closest('[data-point]');
    if(!el) return;
    const fromPlot=!!el.closest('svg');
    selected=Number(el.dataset.point);
    if(!fromPlot) full=!points[selected].group;
    render();
    if(fromPlot) document.querySelector('svg [data-point="'+selected+'"]')?.focus({preventScroll:true});
    else $('inspect').scrollIntoView({block:'nearest'});
  }
  $('review').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.type==='number'){e.preventDefault();e.target.blur();}
    if(['Enter',' '].includes(e.key)&&e.target.closest('svg [data-point]')){
      e.preventDefault();choose(e.target);
    }
  });
  $('review').addEventListener('click',e=>{
    const id=e.target.id;
    if(['prev','next'].includes(id)){page+=id==='prev'?-1:1;table();}
    else if(id==='clear'){limits=C.defaults();overrides={};rebuild();}
    else if(id==='clearPoint'){delete overrides[points[selected].id];rebuild();}
    else if(id==='range'){
      const p=points[selected];
      if(!p.group){
        const band=family(p).find(r=>r.group);
        selected=indexById.get(band.id); full=false;
      } else full=!full;
      render();
    }else choose(e.target);
  });
  update();
})();
