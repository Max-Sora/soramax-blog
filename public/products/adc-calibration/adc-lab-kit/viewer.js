'use strict';
(()=>{
  const K=globalThis.ADCKit, {cases,bias}=globalThis.ADCExamples;
  const $=id=>document.getElementById(id);
  const fmt=(n,d=2)=>n===null?'—':n.toFixed(d);
  let record,a,zoom=false,serial=0;
  const say=t=>{$('status').textContent=t;};
  const comments={
    clean:'A single 90% full-scale cosine with deterministic quantization.',
    distortion:'The same cosine with second and third harmonics added before quantization.',
    alias:'The 60,000 Hz and 5,536 Hz examples produce identical codes. Frequency alone cannot identify the original tone.',
    offgrid:'The tone is 0.375 bin above the nearest line. Inspect the broadened main lobe.',
    local:'Recalculated from your local synthetic input.'
  };
  const warnings={
    alias:'The declared input exceeds Nyquist. The folded frequency is consistent with multiple source tones.',
    rail_contact:'At least one sample reaches a rail. Inspect possible clipping. ENOB is withheld.',
    off_grid:'Leakage spreads power across bins. Single-bin distortion, SNR, SINAD, SFDR and ENOB are withheld.',
    harmonic_collision:'Harmonics overlap each other, DC, Nyquist or the fundamental. SNR and THD are unresolved.',
    no_ac:'No AC tone was detected.',
    dc_or_nyquist:'The predicted tone is at or too close to DC or Nyquist.',
    tone_mismatch:'The expected coherent tone is weaker than another AC line. Check the metadata.'
  };
  const table=(headers,rows)=>'<table><thead><tr>'+headers.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  function draw(){
    const k=+$('bin').value, end=a.n/2,center=Math.round(a.cycles);
    const lo=zoom?Math.max(0,center-12):0,hi=zoom?Math.min(end,center+12):end;
    const x=i=>52+564*(i-lo)/(hi-lo),y=v=>30+(6-v)*242/186;
    let paths='',labels='';
    for(const db of [0,-30,-60,-90,-120,-150,-180]){
      labels+=`<path class="line" d="M52 ${y(db)}H616"/><text x="44" y="${y(db)+4}" text-anchor="end">${db}</text>`;
    }
    for(let i=0;i<=4;i++){
      const bin=Math.round(lo+(hi-lo)*i/4);
      labels+=`<text x="${x(bin)}" y="295" text-anchor="middle">${bin}</text>`;
    }
    for(let i=lo;i<=hi;i++)paths+=`M${x(i).toFixed(2)} 272V${y(a.dbfs[i]).toFixed(2)}`;
    const tones=[a.folded_hz,...a.harmonics_hz].map((hz,i)=>{
      const b=Math.round(hz/a.bin_hz);
      if(b<lo||b>hi)return '';
      return `<circle cx="${x(b)}" cy="${y(a.dbfs[b])}" r="4" class="${i?'harmonic':'signal'}"><title>${i?'H'+(i+1):'Tone'} · bin ${b}</title></circle>`;
    }).join('');
    $('plot').innerHTML=`<svg viewBox="0 0 650 310" role="img" aria-label="Spectrum in dBFS by bin. Use the slider to inspect each bin.">
      ${labels}<path class="lines" d="${paths}"/>${tones}
      <path class="guide" d="M${x(k)} 22V272"/></svg>`;
    $('plot').querySelector('svg').onclick=e=>{
      const rect=e.currentTarget.getBoundingClientRect();
      $('bin').value=Math.round(lo+((e.clientX-rect.left)*650/rect.width-52)*(hi-lo)/564);draw();
    };
    $('readout').textContent=`Bin ${k} / ${end} · ${fmt(k*a.bin_hz,4)} Hz · ${fmt(a.dbfs[k],4)} dBFS`;
  }
  function range(){
    const center=Math.round(a.cycles);
    $('bin').min=zoom?Math.max(0,center-12):0;
    $('bin').max=zoom?Math.min(a.n/2,center+12):a.n/2;
    $('bin').value=center;
    $('zoom').textContent=zoom?'Full spectrum':'Zoom to tone';draw();
  }
  function show(r,name){
    const result=K.analyze(r);
    record=r;a=result;zoom=false;
    for(const id of Object.keys(cases))$(id).setAttribute('aria-pressed',String(id===name));
    say(comments[name]);
    $('summary').innerHTML=[['SNR','snr_db','dB'],['SINAD','sinad_db','dB'],['THD','thd_dbc','dBc'],['SFDR','sfdr_dbc','dBc'],['ENOB','enob_bits','bits']]
      .map(([label,key,unit])=>`<div>${label}<strong>${fmt(a.metrics[key])} <small>${unit}</small></strong></div>`).join('');
    $('description').textContent=`${r.bits}-bit · ${a.n} samples · ${r.fs_hz} Hz · ${fmt(a.bin_hz,4)} Hz/bin · ${a.window==='rectangular'?'Rectangular':'Periodic Hann'}`;
    $('wave').innerHTML=`<svg viewBox="0 0 640 96" role="img" aria-label="First 64 codes scaled to the full unsigned range">
      <path class="line" d="M5 48H635"/><polyline class="wave" points="${r.codes.slice(0,64).map((v,i)=>[5+10*i,91-86*v/(2**r.bits-1)].join(',')).join(' ')}"/></svg>`;
    $('map').innerHTML=`<p>Declared input <b>${r.tone_hz} Hz</b><br>Nyquist <b>${r.fs_hz/2} Hz</b><br>Folded cycles <b>${fmt(a.cycles,5)}</b></p>`+
      table(['Order','Folded Hz','Bin'],[a.folded_hz,...a.harmonics_hz].map((hz,i)=>[
        `<button class="tone" data-bin="${Math.round(hz/a.bin_hz)}">${i?'H'+(i+1):'Tone'}</button>`,fmt(hz),fmt(hz/a.bin_hz,3)]))+
      `<p>DC from midscale · ${fmt(a.dc_codes,4)} LSB<br>Rail hits · ${a.rails}</p>`;
    $('notes').innerHTML=a.warnings.map(k=>`<p class="warning">${warnings[k]}</p>`).join('')||'<p>Coherent record. Each distinct harmonic uses one folded bin.</p>';
    range();
  }
  function save(name,text,type){
    const url=URL.createObjectURL(new Blob([text],{type}));
    const link=document.createElement('a');link.href=url;link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  $('report').onclick=()=>save('adc-replay.json',JSON.stringify(K.report(record))+'\n','application/json');
  $('codes').onclick=()=>save('adc-codes.csv',K.codeCSV(record),'text/csv');
  $('spectrum').onclick=()=>save('adc-spectrum.csv',K.spectrumCSV(record),'text/csv');
  $('file').onchange=async e=>{
    const f=e.target.files[0],ticket=++serial;e.target.value='';
    if(!f)return;
    try{
      if(f.size>K.limit)throw new Error('Use files up to 2 MiB.');
      const s=await f.text();
      if(ticket===serial)show(K.parse(s),'local');
    }catch(err){if(ticket===serial)say('Rejected · '+(err.name==='Error'?err.message:'Check file format.')+' · Previous record retained.');}
  };
  $('bin').oninput=draw;$('zoom').onclick=()=>{zoom=!zoom;range();};
  $('map').onclick=e=>{
    if(e.target.dataset.bin===undefined)return;
    zoom=false;range();$('bin').value=e.target.dataset.bin;draw();
  };
  for(const id of Object.keys(cases))$(id).onclick=()=>{serial++;show(cases[id],id);};
  const c=bias.calibration;
  $('reference').innerHTML='<p>The original ADC exercise contains 60 synthetic pairs at different loads. It supplies a DC example only. The demos inject the A-1 offset into a new 10 V span at 12 bits, rounded to five codes. These independent waveforms are generated locally.</p>'+
    table(['Group','Mean mV','Pearson r','Flags'],Object.entries(bias.groups).map(([id,g])=>[id,fmt(g.bias,4),fmt(g.r,6),g.flags+' / 3']))+
    `<p>Loads are flagged above 5 mV absolute mean error. Independent holdout · ${fmt(c.before,4)} → ${fmt(c.after,4)} mV. The calibration fit is separate from both experiments.</p>`;
  show(cases.distortion,'distortion');
})();
