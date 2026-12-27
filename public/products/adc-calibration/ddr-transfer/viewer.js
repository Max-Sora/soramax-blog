'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const samples=globalThis.DDRTransferSamples, presets=globalThis.DDRFixtures;
  const status=(kind,text)=>{$('status').className=kind;$('status').textContent=text;};
  if(!globalThis.DDRWork||!globalThis.createDDRTransfer||!presets||!samples){
    status('bad','Blocked · keep the Workbench folder beside the transfer folder.');return;
  }
  const gate=globalThis.createDDRTransfer(globalThis.DDRWork,id=>structuredClone(presets.snapshots[id]));
  const sides=['budget','window'];
  const inputs={},version={budget:0,window:0};
  const msg={
    MIXED_REVISION:'The two layouts or revisions differ.',
    MIXED_PROFILE:'The settings, offsets or simulation identifiers differ.',
    STROBE_P:'The P-leg arrival disagrees with a data-bit witness.',
    STROBE_N:'The N-leg arrival disagrees with a data-bit witness.',
    BIT_FLIGHT:'Data flight time disagrees with the route.',
    ROUTE_SET:'The geometry differs from the registered revision.',
    WEB_CRYPTO:'This browser cannot check the local fingerprint.',
    REPLAY:'The analytic results disagree with the Workbench replay.'
  };
  const fmt=n=>n===null?'—':n.toFixed(6);
  let generation=0, verified=null;
  function clear(){
    $('useA').disabled=$('useB').disabled=true;generation++;verified=null;$('result').replaceChildren();
    $('export').disabled=$('audit').disabled=true;
    status('wait','Checking local inputs…');
  }
  function reject(code){
    clear();
    status('bad','Blocked · '+code+' · '+(msg[code]||'Select a matching pair of sanitized files.'));
  }
  function display(v){
    const {identity:i,window:w,profile:p}=v, t=p.settings;
    const width=w.byte.width_ps;
    const bar=(name,r)=>{
      const left=Math.max(0,Math.min(1250,r.left_ps)),right=Math.max(0,Math.min(1250,r.right_ps));
      const x=n=>100+n*0.38;
      return `<text x="0" y="16">${name}</text><path class="track" d="M100 11H575"/>
        ${right>left?`<path class="bar" d="M${x(left)} 11H${x(right)}"/>`:''}
        <text x="337" y="42" text-anchor="middle">${fmt(r.left_ps)} → ${fmt(r.right_ps)} ps</text>`;
    };
    $('result').innerHTML=`<section class="proof">
      <div class="flex"><h2>${i.layout} · r${i.revision} · ${i.channel}</h2><b>${p.rate_MTps} MT/s</b></div>
      <p>11 paths · 18 strobe checks · 2 group intersections</p>
      <div class="metrics">
        <div>Via rule · ${v.via.status}<strong>${fmt(v.via.margin)} mm</strong>${v.via.net} / ${v.via.peer}</div>
        <div>Byte · ${w.byte.status}<strong>${fmt(width)} ps</strong>Shared window</div>
        <div>UI/2 · ${w.byte.fixed_margin_ps>=0&&width>0?'Inside':'Outside'}<strong>${fmt(w.byte.fixed_margin_ps)} ps</strong>Fixed-phase margin</div>
      </div>
      <div class="scroll"><svg viewBox="0 0 600 157" role="img" aria-label="Analytical intervals clipped to one UI with a midpoint marker">
        <g transform="translate(0,15)">${bar('DQ + DM',w.byte)}</g>
        <g transform="translate(0,77)">${bar('DQ only',w.dq_only)}</g>
        <path class="marker" d="M337.5 7V101"/><text x="337" y="148" text-anchor="middle">UI/2 · 625 ps</text>
      </svg></div>
      <p>Bars clipped to 0–1250 ps. Labels use unwrapped phase.</p>
      <p><b>Setup</b> · ${w.byte.opening.join(', ')} vs ${v.drivers.setup.strobe.join(' / ')}<br>
      <b>Hold</b> · ${w.byte.closing.join(', ')} vs ${v.drivers.hold.strobe.join(' / ')}</p>
      <details><summary>Trace the strobe checks</summary>
        <p>Adjusted D minus each signed difference must recover the same P and N arrivals on every row.</p>
        <div class="scroll"><table><thead><tr><th>Net</th><th>D ps</th><th>P ps</th><th>N ps</th><th>Limit</th><th>Margin ps</th></tr></thead>
        <tbody>${w.bits.map(b=>{
          const d=b.flight_ps+t.dq_offset_ps+(p.offsets[b.net]??0);
          return `<tr><td>${b.net}</td><td>${fmt(d)}</td><td>${fmt(d-b.dq_minus_p_ps)}</td><td>${fmt(d-b.dq_minus_n_ps)}</td><td>${b.limiting}</td><td>${fmt(b.margin_ps)}</td></tr>`;
        }).join('')}</tbody></table></div>
      </details>
      <details><summary>Revision and run settings</summary>
      <p>Anonymous family · ${i.board}</p><p>Route SHA-256</p><code>${i.geometry_sha256}</code>
      <p>Approved budget SHA-256</p><code>${i.budget_sha256}</code>
      <pre>${JSON.stringify(p,null,2)}</pre></details>
    </section>`;
  }
  async function check(download){
    clear();
    const token=generation;
    if(!inputs.budget||!inputs.window){reject('INCOMPLETE_PAIR');return;}
    try{
      const v=await DDRLab.verify(inputs.budget,inputs.window);
      if(token!==generation)return;
      display(v);verified=v;
      for(const id of ['A','B']){
        const btn=$('use'+id);btn.disabled=false;btn.onclick=()=>{if(verified===v)DDRLoadSide(id,v.route)}
      }
      $('export').disabled=$('audit').disabled=false;
      status('ok',(v.schema==='ddr-synthetic-review/1'?'Synthetic · ':'Registered · ')+'Matched · geometry, channel and analytical replay agree.');
      if(download){
        const payload=download==='export'?verified.route:verified;
        const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'}));
        const a=document.createElement('a');a.href=url;a.download=download==='export'?'route.json':'verified.json';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),1200);
      }
    }catch(e){
      if(token===generation)reject(/^[A-Z_]+$/.test(e.message)?e.message:'INVALID');
    }
  }
  function sample(id){
    for(const side of sides){
      version[side]++;
      const name=id==='mixed'?(side==='budget'?'nominal':'shifted'):id;
      inputs[side]=structuredClone(samples[name][side]);
      $(side+'Label').textContent=name==='nominal'?'Nominal preset':'Shifted preset';
      $(side).value='';
    }
    check();
  }
  for(const side of sides){
    $(side).onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file)return;
      const loading=++version[side];
      clear();inputs[side]=null;$(side+'Label').textContent='Reading…';
      try{
        if(file.size>gate.limit)throw new Error('SIZE');
        const value=gate.parse(await file.text());
        if(version[side]!==loading)return;
        inputs[side]=value;$(side+'Label').textContent='Local selection';
        check();
      }catch{
        if(version[side]!==loading)return;
        $(side+'Label').textContent='Rejected';reject('INVALID_FILE');
      }
    };
  }
  for(const b of document.querySelectorAll('[data-case]'))b.onclick=()=>sample(b.dataset.case);
  for(const k of ['export','audit'])$(k).onclick=()=>{if(verified)check(k);};
  $('verifyTab').addEventListener('click',()=>{if(!generation)sample('nominal')});
})();
