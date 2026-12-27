'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const status=t=>{$('status').textContent=t;};
  const D=globalThis.DDRWork,F=globalThis.DDRFixtures;
  if(!D||!F){status('Local data missing. Restore the adjacent files.');return;}
  const {snapshots,manifest}=F, sides=['A','B'];
  const names={baseline:'Original',lane:'Tuned lane',dq_long:'Long DQ0'};
  let inputs={},labels={},rule='via',scope='byte',net='DQ0',span=8,leg='DQS_P',diff,results,stress;
  const epochs={A:0,B:0};
  const f=(n,d=3)=>n===null?'—':n.toFixed(d);
  const signed=(n,d=3)=>n===null?'—':(n>0?'+':'')+f(n,d);
  const option=(id,text,on)=>`<option value="${id}"${on?' selected':''}>${text}</option>`;
  const btn=(name,txt)=>`<button data-net="${name}" aria-pressed="${net===name}">${txt||name}</button>`;
  const badge=(ok,text)=>`<b class="badge ${ok?'good':'bad'}">${text}</b>`;
  const table=(h,rows)=>`<div class="scroll"><table><thead><tr>${h.map(v=>`<th scope="col">${v}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const card=(title,n,sub)=>`<div>${title}<strong>${n}</strong>${sub}</div>`;
  function select(side,key){
    inputs[side]=structuredClone(snapshots[key]);labels[side]=key;
  }
  function reset(){
    epochs.A++;epochs.B++;select('A','lane');select('B','dq_long');
    net='DQ0';rule=$('rule').value='via';scope=$('scope').value='byte';leg='DQS_P';span=8;
    render();status('Three published layouts · 33 paths. Import a saved ddr-route/1 JSON to replace either version.');
  }
  function metrics(){
    const w=diff.windows[scope], B=results.B,g=B.worst[rule];
    const changes=[...Object.entries(diff.settingsDelta),...Object.entries(diff.offsetsDelta)].filter(([,d])=>d!==0).map(([k])=>k);
    const n=diff.paths.filter(p=>p.checks[rule].flip).length;
    return `<div class="metrics">
      ${card('Route changes',diff.changed.length+' / 11',diff.changed.join(', ')||'No length or via change')}
      ${card('B · tightest rule',signed(g.margin,4)+' '+g.unit,g.net+' / '+g.peer+' · '+g.status)}
      ${card('B · common window',f(w.B.width_ps)+' ps','Δ '+signed(w.delta.width_ps)+' ps')}
      ${card('B · margin at UI/2',f(w.B.fixed_margin_ps)+' ps','Δ '+signed(w.delta.fixed_margin_ps)+' ps')}
    </div><p class="small">${n} route-rule verdicts changed. Net changes use total length &gt; 0.000001 mm in magnitude or a different via count. Relative failures can propagate to unchanged peers.</p>
    ${changes.length?`<p class="notice">Timing assumptions differ · ${changes.join(', ')}. The window delta includes these effects. Inspect the assumptions below.</p>`:''}`;
  }
  function explorer(){
    const key={via:'total_mm',planar:'planar_mm',proxy:'flight_ps'}[rule],unit=rule==='proxy'?'ps':'mm';
    return `<section class="explorer"><h2>Path review</h2><p>Choose a bit, mask or strobe. Δ = B − A.</p>
      ${table(['Net','B '+unit,'Δ '+unit,'B slack'],diff.paths.map(p=>{
        const x=results.B.routes[p.net],c=p.checks[rule];
        return [btn(p.net,p.net+(p.changed?' *':'')),f(x[key],3),signed(p[key],4),
          `<span class="${c.B.margin<0?'negative':'positive'}">${signed(c.B.margin,4)}</span>`];
      }))}
      <p class="small">* Route change · Slack uses the tightest rule. Negative values exceed the selected limit.</p>
      <div class="actions">${btn(results.B.worst[rule].net,'Worst route') }${btn(results.B.bits.find(b=>scope==='byte'||b.net!=='DM').net,'Worst fixed margin')}</div>
    </section>`;
  }
  function chart(){
    const selected=D.data.includes(net);
    const rows=[];
    for(const side of sides){
      const r=results[side], b=r.bits.find(b=>b.net===net);
      if(selected)rows.push({label:side+' · '+net,side,...b});
      rows.push({label:side+' · '+(scope==='byte'?'Byte':'DQ'),side,...r[scope]});
    }
    const lo=Math.min(0,...rows.flatMap(w=>[w.left_ps,w.right_ps]));
    const hi=Math.max(D.ui,...rows.flatMap(w=>[w.left_ps,w.right_ps]));
    const x=n=>100+475*(n-lo)/(hi-lo);
    const height=rows.length*66+65;
    const guides=[lo,D.phase,hi].map(t=>`<path class="guide" d="M${x(t)} 26V${height-14}"/><text x="${x(t)}" y="18" text-anchor="middle">${Number(t.toPrecision(5))}</text>`).join('');
    return `<div class="scroll"><svg class="plot" viewBox="0 0 632 ${height}" role="img" aria-label="Estimated intervals in ps and fixed sampling phase">
      ${guides}
      ${rows.map((r,i)=>{
        const y=55+i*66,L=x(r.left_ps),R=x(r.right_ps);
        return `<text x="5" y="${y+5}">${r.label}</text>
          <path class="track" d="M100 ${y}H575"/>
          <path class="window ${r.side}" d="M${L} ${y}H${R}" ${L>=R?'stroke-dasharray="3 5"':''}/>
          <text text-anchor="middle" x="337" y="${y+29}">${f(r.left_ps)} → ${f(r.right_ps)} ps · ${R>L?f(r.right_ps-r.left_ps)+' ps':'CLOSED'}</text>`;
      }).join('')}
      <path class="phase" d="M${x(D.phase)} 26V${height-14}"/></svg></div>`;
  }
  function inspect(){
    const p=diff.paths.find(r=>r.net===net), isBit=D.data.includes(net);
    const pair=sides.map(k=>results[k].bits.find(b=>b.net===net));
    const w=results.B[scope], driver=D.drivers(results.B,scope);
    const detail=side=>{
      const d=driver[side];
      return `<div><b>${side==='setup'?'Opens · setup':'Closes · hold'}</b> · ${d.strobe.join(' / ')} · ${signed(d.margin_ps)} ps
        <div class="actions ties">${d.bits.map(n=>btn(n)).join('')}</div></div>`;
    };
    const legInfo=isBit?
      table(['Bit vs '+leg,'A ps','B ps','Δ ps'],[[leg==='DQS_P'?'D − P':'D − N',leg==='DQS_P'?'dq_minus_p_ps':'dq_minus_n_ps'],
        ['Setup','setup_margin_ps'],['Hold','hold_margin_ps'],['Fixed','margin_ps']].map(([label,key])=>[label,f(pair[0][key],6),f(pair[1][key],6),signed(p.timing[key],6)])):
      table(['Strobe','A ps','B ps','Δ ps'],[['P arrival','P'],['N arrival','N'],['|P − N|','pair_skew_ps']].map(([label,key])=>
        [label,f(results.A[key],6),f(results.B[key],6),signed(results.B[key]-results.A[key],6)]));
    return `<section id="inspect">
      <div class="flex"><h2>${net} · ${isBit?'Data vs strobe':'Strobe pair'}</h2>
      <div class="actions"><select aria-label="Selected net" id="net">${D.nets.map(n=>option(n,n,net===n)).join('')}</select>
      ${isBit?`<select id="leg" aria-label="Diagnostic strobe leg">${D.strobes.map(n=>option(n,n,leg===n)).join('')}</select>`:''}</div></div>
      <p>${p.changed?'Route changed':'Route unchanged by the length / via criterion'} · Δ length <b>${signed(p.total_mm,6)} mm</b> · Δ flight <b>${signed(p.flight_ps,6)} ps</b>.</p>
      ${!isBit?'<p>A strobe sets the timing reference. Only DQ and DM have data windows.</p>':net==='DM'&&scope==='dq_only'?'<p>DM is shown separately and excluded from the DQ-only intersection.</p>':''}
      ${chart()}
      <p class="small">Dashed marker · UI/2 = 625 ps. ${badge(w.status==='OPEN',w.status)} ${badge(w.fixed_margin_ps>=0&&w.status==='OPEN',w.fixed_margin_ps>=0&&w.status==='OPEN'?'Fixed phase inside':'Fixed phase outside')} · B</p>
      <div class="edges">${detail('setup')}${detail('hold')}</div>
      ${legInfo}
      <p class="small">${isBit?'The leg selector changes the diagnostic difference. Both strobe legs constrain the window.':'The earlier leg limits setup and the later leg limits hold. Select a DQ to see its signed offset.'}</p>
    </section>`;
  }
  function routing(){
    const x=results.A.routes[net],y=results.B.routes[net];
    const fields=[['Front mm','front_mm'],['Back mm','back_mm'],['Vias','vias'],['Via mm','via_mm'],['Total mm','total_mm'],['Flight ps','flight_ps']];
    return `<section><h2>${net} · route and governing checks</h2>
      ${table(['Component','A','B','Δ'],fields.map(([label,k])=>[label,f(x[k],6),f(y[k],6),signed(y[k]-x[k],6)]))}
      ${table(['Side','View','Rule','Peer','Actual','Limit','Slack','Verdict'],D.modes.flatMap(m=>sides.map(k=>{
        const c=results[k].routes[net][m];
        return [k,m+' · '+c.unit,c.rule,c.peer,f(c.actual,7),f(c.limit,7),signed(c.margin,7),badge(c.status==='PASS',c.status)];
      })))}
      <p class="small">Planar copper × 5.592968 ps/mm + via count × 1.511 mm × 6.836 ps/mm. The delay proxy scales relative tolerances by copper speed. The 54.6 mm length cap has no timing equivalent.</p>
    </section>`;
  }

  function corners(){
    const worst=stress.worstFixed.slice().sort((a,b)=>a.fixed_margin_ps-b.fixed_margin_ps)[0];
    const window=stress.worstWindow.slice().sort((a,b)=>a.signed_ps-b.signed_ps)[0];
    const at=w=>`ρ ${w.rho} · P−N offset ${signed(w.pair_offset_ps)} ps`;
    return `<section>
      <div class="flex"><h2>B · worst combinations</h2>
      <label>Extra P−N offset<select id="span">${[0,8,20,50].map(n=>option(n,'±'+n+' ps',n===span)).join('')}</select></label></div>
      <p>Illustrative stress sweep · ${stress.rows.length} combinations. The settings above remain unchanged.</p>
      <div class="edges"><div><b>Minimum fixed margin · ${f(worst.fixed_margin_ps)} ps</b><br>${at(worst)}</div>
      <div><b>Smallest signed window · ${f(window.signed_ps)} ps</b><br>${at(window)}</div></div>
      <details><summary>Inspect the timing grid, edge drivers and ties</summary>
      ${table(['ρ','Offset ps','Guard ps','Signed ps','Fixed ps','Setup · early leg','Hold · late leg'],stress.rows.map(row=>
        [row.rho,signed(row.pair_offset_ps),f(row.guard_ps),f(row.signed_ps)+(stress.worstWindow.includes(row)?' *':''),
          f(row.fixed_margin_ps)+(stress.worstFixed.includes(row)?' *':''),row.opening.join(', ')+' / '+row.drivers.setup.strobe.join(' + '),
          row.closing.join(', ')+' / '+row.drivers.hold.strobe.join(' + ')]))}
      <p class="small">* Within 0.001 ps of the minimum. A negative signed width indicates overlap loss. Only the displayed grid is screened.</p></details>
    </section>`;
  }
  function sources(){
    const fields=Object.keys(D.defaults).map(k=>[k,inputs.A.settings[k],inputs.B.settings[k]]);
    const stored=k=>labels[k]==='imported'||scope!=='byte'?'—':f(manifest.empirical[labels[k]],6);
    return `<section><details><summary>Assumptions, source checks and simulated quantiles</summary>
      <p>Analytical estimates use the same symbol without phase wrapping. σ = √[(σD − σS)² + 2σDσS(1 − ρ)]. Guard G = kσ. P and N include common delay and opposite halves of the pair offset. D includes global and bit offsets.</p>
      <p>L = D − min(P, N) + setup + G. R = UI + D − max(P, N) − hold − G. The group opens at max L and closes at min R. Its width is clipped at zero. The midpoint margin can be negative even with a positive width.</p>
      ${table(['Assumption','A','B'],[...fields,...D.data.map(n=>[n+' offset ps',inputs.A.offsets[n]??0,inputs.B.offsets[n]??0]),
        ['Guard ps',f(results.A.guard_ps,6),f(results.B.guard_ps,6)],['Upstream quantile width ps',stored('A'),stored('B')]])}
      <p>Stored quantile widths apply to built-in byte cases only. They use ${manifest.samples} synthetic trials per bit and seed ${manifest.seed}. No random trials run in this viewer. Package delay, signal integrity, training and device specifications remain unresolved.</p>
      ${manifest.sources.map(src=>`<p>${src.name}</p><code>${src.sha256}</code>`).join('')}
    </details></section>`;
  }
  function render(focus){
    diff=D.compare(inputs.A,inputs.B);
    results={A:D.analyze(inputs.A),B:D.analyze(inputs.B)};
    stress=D.sweep(inputs.B,span,scope);
    sides.forEach(k=>{
      $(k).innerHTML=D.cases.map(id=>option(id,names[id],labels[k]===id)).join('')+
        (labels[k]==='imported'?option('imported','Imported r'+inputs[k].revision,true):'');
    });
    $('analysis').innerHTML=metrics()+`<div class="workspace">${explorer()}${inspect()}</div>`+routing()+corners()+sources();
    $('export').disabled=$('csv').disabled=false;
    if(focus)$(focus)?.focus({preventScroll:true});
  }
  function download(name,value,type='application/json'){
    const text=typeof value==='string'?value:JSON.stringify(value,null,2)+'\n';
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}));
    link.download=name;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  for(const k of sides){
    $(k).onchange=e=>{
      if(e.target.value==='imported')return;
      epochs[k]++;select(k,e.target.value);render(k);status('Built-in layout selected. The stress grid is illustrative.');
    };
    $('file'+k).onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file)return;
      const intent=++epochs[k];
      try{
        D.check(file.size<=D.maxBytes,'Use a JSON file up to 128 KiB.');
        const text=await file.text();
        if(intent!==epochs[k])return;
        const next=D.parse(text);
        D.sweep(next,50);
        inputs[k]=next;labels[k]='imported';render();
        status('Imported '+k+' · 11 paths validated. All margins and windows recalculated.');
      }catch(err){
        if(intent===epochs[k])status('Rejected. '+(err.name==='Error'?err.message:'Check the selected file.')+' Previous comparison retained.');
      }
    };
    $('save'+k).onclick=()=>download('ddr-'+k+'.json',inputs[k]);
  }
  $('reset').onclick=reset;
  $('swap').onclick=()=>{
    epochs.A++;epochs.B++;inputs={A:inputs.B,B:inputs.A};labels={A:labels.B,B:labels.A};render();status('A and B swapped. Differences use B − A.');
  };
  $('scope').onchange=e=>{scope=e.target.value;render('scope');};
  $('rule').onchange=e=>{rule=e.target.value;render('rule');};
  $('analysis').onchange=e=>{
    const {id,value}=e.target;
    if(id==='span')span=Number(value);else if(id==='net')net=value;else if(id==='leg')leg=value;else return;
    render(id);
  };
  $('analysis').onclick=e=>{
    const b=e.target.closest('[data-net]');
    if(!b)return;
    net=b.dataset.net;
    if(D.strobes.includes(net))leg=net;
    render('net');
    if(innerWidth<900)$('inspect').scrollIntoView({block:'start'});
  };
  $('export').onclick=()=>download('ddr-diff.json',{diff,stress,view:{net,scope,rule,leg},
    provenance:sides.map(k=>labels[k]==='imported'?{kind:'external projection'}:{kind:'stored',layout:labels[k],sha256:manifest.snapshots[labels[k]]})});
  $('csv').onclick=()=>download('ddr-paths.csv',D.csv(diff),'text/csv;charset=utf-8');
  reset();
})();
