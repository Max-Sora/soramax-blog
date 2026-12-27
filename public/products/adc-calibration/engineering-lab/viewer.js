(() => {
  'use strict';
  const root = document.getElementById('lab');
  const labs = {
    corners: ['Analytical model', 'Buck converter ripple', 'How far can the ripple bound move when L and ESR change?', 'models/config.json'],
    bias12: ['Synthetic readings', 'A hidden voltage offset', 'Can two instruments track perfectly and still disagree?', 'data/synthetic.csv and data/calibration.csv'],
    tolerance: ['Small-signal model', 'RF matching margins', 'Which component corners push return loss below 10 dB?', 'models/bfu.s2p, data/matching.csv and data/focus.csv']
  };
  function start() {
    const {data,manifest} = globalThis.LabSnapshot;
    const E = globalThis.LabEngine;
    const {signed} = E;
    const buck=E.power(data.corners), meter=E.bias(data.bias12), radio=E.rf(data.tolerance);
    const state={variant:'A',vin:12,load:1,tol:0,esr:4,group:'A-1',corner:0,range:'Band'};
    let key;
    const pct = v => signed(v,0)+'%';
    const pick = (id,label,values,fmt=String) => `<label>${label}<select id="${id}">${values.map(v=>
      `<option value="${v}"${state[id]===v?' selected':''}>${fmt(v)}</option>`).join('')}</select></label>`;
    const btn=(id,text)=>`<button id="${id}">${text}</button>`;
    const metric=(label,value,unit,detail='')=>`<div class="metric"><span>${label}</span><strong>${value} <small>${unit}</small></strong>${detail}</div>`;
    const table=(head,rows)=>`<div class="scroll"><table><thead><tr>${head.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>
      `<tr>${r.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const details=(title,body)=>`<details><summary>${title}</summary>${body}</details>`;

    function corners() {
      const {variant,vin,load,tol,esr}=state;
      const rows=data.corners.filter(r=>r.variant===variant && r.vin===vin && r.load===load);
      const row=rows.find(r=>r.tol===tol && r.esr===esr);
      const m=E.ripple(row);
      const map=E.deviations.map(d=>`<span>${pct(d)}</span>`+E.resistances.map(res=>{
        const r=rows.find(r=>r.tol===d && r.esr===res);
        return `<button id="cell_${d}_${res}" aria-label="L ${pct(d)}, ESR ${res} milliohms, ${r.bound.toFixed(3)} millivolts peak to peak" aria-pressed="${r===row}" class="level${Math.ceil(r.bound/buck.peak*5)}">${r.bound.toFixed(3)}</button>`;
      }).join('')).join('');
      return `<div class="controls">
        ${pick('variant','Design',['A','B'],v=>v==='A'?'A · 15 µH / 28 µF':'B · 10 µH / 20 µF')}
        ${pick('vin','Input',E.inputs,v=>v+' V')}${pick('load','Load',E.loads,v=>v+' A')}
        ${btn('reset','A reference')}${btn('peak','Peak bound')}</div>
        <div class="grid"><section>
          <h2>Ripple bound <small>mVpp</small></h2>
          <p>Choose a cell to inspect its capacitor and ESR terms.</p>
          <div class="matrix"><span>L shift</span>${E.resistances.map(r=>`<span>${r} mΩ</span>`).join('')}${map}</div>
          <div class="legend"><span>Columns · ESR</span><span>Rows · L tolerance</span></div>
          <p>Darker cells have larger bounds on a common 0–${buck.peak.toFixed(2)} mVpp scale. The outlined cell is selected.</p>
        </section><aside>
          <h2>${row.l} µH · ${esr} mΩ <small>${m.mode}</small></h2>
          ${metric('Upper bound',m.total.toFixed(4),'mVpp')}
          <svg class="bar" viewBox="0 0 320 14" role="img" aria-label="Capacitor ${m.cap.toFixed(4)} and ESR ${m.esr.toFixed(4)} millivolts">
            <rect width="320" height="14" class="orange"/><rect width="${320*m.cap/m.total}" height="14" class="teal"/></svg>
          <div class="legend"><span class="first">C · ${m.cap.toFixed(4)} mV</span><span class="second">ESR · ${m.esr.toFixed(4)} mV</span></div>
          <p>Inductor swing <b>${m.current.toFixed(4)} App</b><br>Mode boundary <b>${m.boundary.toFixed(4)} A</b></p>
          <p>${m.mode==='DCM'?'Below the boundary, the inductor current returns to zero. The charge term uses the discontinuous interval.':'In continuous conduction, the current swing depends on input and inductance at this fixed frequency.'}</p>
        </aside></div>
        ${details('Model assumptions and tied peaks',`<p>5 V output, ideal 500 kHz buck, constant load and fixed effective capacitance. The conservative sum is ΔQ/C + ΔI × ESR. In CCM, ΔQ = ΔI/(8f). In DCM, integrate the positive capacitor current over the shortened conduction interval. The peaks of the two terms can occur at different times.</p>
        <p>${buck.discontinuous} of 162 cases enter DCM. Design B reaches ${buck.peak.toFixed(4)} mVpp at 13.2 V, −20% L and 8 mΩ at both 0.5 and 1 A. The shortcut selects 1 A. Pulse skipping, PCB parasitics and actual part distributions are outside this sweep.</p>`)}`;
    }

    // Discrete markers only. Every point is also available in an accessible table.
    function plot(label,low,high,step,xLabels,draw) {
      const y=v=>220-188*(v-low)/(high-low);
      let grid='';
      for(let v=low;v<=high;v+=step) {
        grid+=`<path class="gridline" d="M48 ${y(v)}H478"/><text x="40" y="${y(v)+5}" text-anchor="end">${v}</text>`;
      }
      return `<svg class="plot" viewBox="0 0 510 260" role="img" aria-label="${label}">
        ${grid}${xLabels.map(([x,t])=>`<text x="${x}" y="245" text-anchor="middle">${t}</text>`).join('')}
        ${draw(y)}</svg>`;
    }
    const circle=(x,y,t)=>`<circle cx="${x}" cy="${y}" r="4.5" class="teal"><title>${t}</title></circle>`;
    const guide=(y,kind='threshold')=>`<path class="${kind}" d="M48 ${y}H478"/>`;
    function bias12() {
      const id=state.group, rows=data.bias12.pairs.filter(r=>r.group===id);
      const a=meter.results[id], flags=a.byLoad.filter(s=>s.flag).length;
      const extent=Math.max(15,...a.d.map(Math.abs),Math.abs(a.low),Math.abs(a.high));
      const step=extent<=15?5:extent<=40?10:50;
      const low=Math.floor(Math.min(-6,a.low,...a.d)/step)*step;
      const high=Math.ceil(Math.max(6,a.high,...a.d)/step)*step;
      const x=i=>60+29*i;
      const chart=plot('ADC minus DMM in millivolts, five pairs per load',low,high,step,
        E.loads.map((v,i)=>[x(5*i+2),v+' A']),y=>
          `<rect class="band" x="48" y="${y(5)}" width="430" height="${y(-5)-y(5)}"/>
          ${[4.5,9.5].map(i=>`<path class="gridline" d="M${x(i)} 32V220"/>`).join('')}
          ${guide(y(a.bias),'average')}${a.d.map((v,i)=>circle(x(i),y(v),`${rows[i].load} A · #${rows[i].sample} · ${signed(v,3)} mV`)).join('')}`);
      return `<div class="controls">${pick('group','Sample and run',E.groups)}${btn('offset','Fixed offset')}${btn('outlier','Single outlier')}</div>
        <div class="grid"><section>
          <h2>ADC − DMM <small>mV</small></h2>
          <div class="legend"><span class="first">Paired difference</span><span class="mean">Group mean</span></div>
          ${chart}
          <p>Each load shows samples 1–5 in order. Shading marks ±5 mV for context. Only the mean at each load is screened. The vertical scale adapts to the group.</p>
          ${table(['Load','Mean (mV)','Review'],a.byLoad.map((s,i)=>[E.loads[i]+' A',signed(s.bias,3),s.flag?'Flag':'Within ±5']))}
        </section><aside>
          <h2>${id} <small>15 synthetic pairs</small></h2>
          ${metric('Mean bias',signed(a.bias,4),'mV')}
          ${metric('Pearson correlation',a.r===null?'Undefined':a.r.toFixed(6),'r')}
          <p>Agreement limits<br><b>${signed(a.low,4)} to ${signed(a.high,4)} mV</b><br>Mean ± 1.96 sample SD</p>
          <p><b>${flags} of 3 loads flagged.</b> ${id==='A-1'?'Correlation removes a constant offset when it centers each channel. Every pair still differs by 12 mV.':id==='B-1'?'Inspect sample 3 at 1 A. One −150 mV difference shifts the load mean and widens the limits.':'Review each load separately. This screening rule alone cannot establish instrument accuracy.'}</p>
        </aside></div>
        ${details('Inspect the 15 pairs for '+id,table(['Load','No.','DMM (V)','ADC (V)','Δ (mV)'],rows.map(r=>[r.load+' A',r.sample,r.dmm.toFixed(4),r.adc.toFixed(4),signed(r.delta,2)])))}
        ${details('Independent calibration · one held-out point',`<p>Two fit points give indicated = ${meter.gain.toFixed(4)} × reference + ${meter.offset.toFixed(4)} V. Inverting this fit changes the 5 V holdout error from ${signed(meter.before,4)} to ${signed(meter.after,4)} mV. This separate synthetic exercise leaves all 60 pairs unchanged.</p>`+table(['Role','Reference (V)','Indicated (V)'],data.bias12.calibration.map(r=>[r.role,r.ref.toFixed(4),r.raw.toFixed(4)])))}`;
    }

    function tolerance() {
      const {corner,range}=state, full=range==='Full';
      const {points,offsets}=data.tolerance[corner], s=radio.summary[corner];
      const shown=points.filter(p=>full || E.band.includes(p.mhz));
      const x=mhz=>58+410*(mhz-(full?400:1700))/(full?1600:300);
      const top=Math.max(40,10*Math.ceil(Math.max(...shown.flatMap(p=>[p.input,p.output]))/10));
      const ticks=full?[400,800,1200,1600,2000]:E.band;
      const chart=plot('Input and output return loss in dB at discrete frequencies in MHz',0,top,10,
        ticks.map(v=>[x(v),v]),y=>`<path class="threshold" d="M${x(1700)} ${y(10)}H${x(2000)}"/>`+shown.map(p=>
          circle(x(p.mhz),y(p.input),`${p.mhz} MHz · Input ${p.input.toFixed(3)} dB`)+
          `<path class="diamond" d="M${x(p.mhz)} ${y(p.output)-5}l5 5-5 5-5-5z"><title>${p.mhz} MHz · Output ${p.output.toFixed(3)} dB</title></path>`).join(''));
      const describe=i=>i===0?'Nominal':`${String(i).padStart(2,'0')} · ${data.tolerance[i].offsets.map(pct).join(' / ')}`;
      const minPort=(name,k)=>metric(name+' minimum',s[k][k].toFixed(4),'dB',
        `${s[k].mhz} MHz · ${signed(s[k][k]-10)} dB margin`);
      return `<div class="controls">
        ${pick('corner','Cin / Lin / Lout / R',data.tolerance.map((_,i)=>i),describe)}
        ${pick('range','Plot range',['Band','Full'],v=>v==='Band'?'1700–2000 MHz':'400–2000 MHz')}
        ${btn('nominal','Nominal')}${btn('lower','All −5%')}</div>
        <div class="grid"><section>
          <h2>Return loss <small>dB · higher is better</small></h2>
          <div class="legend"><span class="first">Input</span><span class="port">Output</span><span class="target">10 dB</span></div>
          ${chart}
          <p>Frequency in MHz · ${shown.length} discrete samples. No interpolation. ${full?'The dashed target applies only from 1700 to 2000 MHz.':'The dashed line marks the screening target.'}</p>
          ${table(['Component','Shift','Value'],['Series C in','Shunt L in','Series L out','Damping R × 2'].map((label,i)=>
            [label,pct(offsets[i]),([2.9,2.7,5.1,4][i]*(1+offsets[i]/100)).toFixed(3)+' '+['pF','nH','nH','Ω each'][i]]))}
        </section><aside>
          <h2>Band screen <small>7 samples</small></h2>
          <p>1700–2000 MHz · BFU520</p>
          ${minPort('Input','input')}${minPort('Output','output')}
          <p>At least one in-band value falls below 10 dB in <b>${radio.missedIn}/16 input</b> and <b>${radio.missedOut}/16 output</b> corners. The nominal case is excluded. These counts do not estimate failure probability.</p>
        </aside></div>
        ${details('Inspect '+shown.length+' plotted samples',table(['MHz','Input (dB)','Output (dB)'],shown.map(p=>[p.mhz,p.input.toFixed(4),p.output.toFixed(4)])))}
        ${details('Model and limits',`<p>RL = −20 log₁₀ |Sᵢᵢ|. The source uses a 50 Ω small-signal model at 5 V and nominal 10 mA. Four factors take ±5% endpoints. Both damping resistors move together and the output shunt stays open. The screen uses seven samples even in full view.</p><p>Return loss alone cannot establish stability. PCB and bias routing parasitics are excluded.</p>`)}`;
    }
    function render(focus) {
      const [type,title,question,needs]=labs[key];
      const source=manifest.sources[key];
      const folder=source.path.slice(0,source.path.lastIndexOf('/'));
      document.title=title+' · Engineering lab';
      document.querySelectorAll('nav a').forEach(a=>a.setAttribute('aria-current',a.hash==='#'+key?'page':'false'));
      root.innerHTML=`<div class="heading"><div><div class="tag">${type}</div><h1>${title}</h1><p>${question}</p></div>
        <button id="replay">Reproduce result <span aria-hidden="true">↻</span></button></div>
        <div id="status" role="status" aria-live="polite"></div>
        ${({corners,bias12,tolerance})[key]()}
        ${details('Replay method and SHA-256',`<p>Recalculate from the local snapshot. The export includes your selection, the replay summary and the digest for this dataset.</p><code>${manifest.excerptSha256}</code>`)}<div class=actions><button id=one>Save selection</button> <button id=all>Save all</button> <label>Restore JSON <input type=file id=restore accept=.json></label> <a href=../lab-evidence/index.html#en/${key}/pitch>Explain this result</a></div>`;
      if(focus) document.getElementById(focus)?.focus({preventScroll:true});
    }
    function route() {
      const fragment=location.hash.slice(1);
      key=Object.hasOwn(labs,fragment)?fragment:'corners';
      render();
    }
    function pack(which,k,v){
      return {schema:'lab-replay/1',digest:manifest.excerptSha256,which,key:k,state:v,
        results:Object.fromEntries((which==='all'?Object.keys(labs):[k]).map(name=>[name,E.replay(data,name)]))}
    }
    function saveReplay(which){
      const a=document.createElement('a')
      a.download='replay.json'
      a.href=URL.createObjectURL(new Blob([JSON.stringify(pack(which,key,state))],{type:'application/json'}))
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),2000)
    }
    root.addEventListener('change',async e=>{
      if(e.target.id!=='restore'||!e.target.files[0])return
      const file=e.target.files[0]
      e.target.value=''
      try{
        if(file.size>65536)throw Error()
        const p=JSON.parse(await file.text())
        const valid={variant:['A','B'],vin:E.inputs,load:E.loads,tol:E.deviations,esr:E.resistances,group:E.groups,corner:data.tolerance.map((_,i)=>i),range:['Band','Full']}
        if(!Object.hasOwn(labs,p.key)||typeof p.key!=='string'||!['one','all'].includes(p.which)||
          Object.keys(p.state).length!==Object.keys(valid).length||
          Object.entries(valid).some(([k,allowed])=>!allowed.includes(p.state[k]))||
          JSON.stringify(p)!==JSON.stringify(pack(p.which,p.key,p.state)))throw Error()
        Object.assign(state,p.state)
        key=p.key
        location.hash=key
        render()
        document.getElementById('status').textContent='Verified and restored'
      }catch{document.getElementById('status').textContent='Rejected file. Use a current replay export.'}
    })

    root.addEventListener('change',event=>{
      const {id,value}=event.target;
      if(!Object.hasOwn(state,id)) return;
      state[id]=typeof state[id]==='number'?Number(value):value;
      render(id);
    });
    root.addEventListener('click',event=>{
      const id=event.target.closest('button')?.id;
      if(!id) return;
      if(id==='one'||id==='all')return saveReplay(id); if(id==='replay'){
        const status=document.getElementById('status');
        try {status.textContent='Recomputed from snapshot · '+E.replay(data,key);}
        catch {status.textContent='Data check failed. Verify the excerpt with node extract.mjs --check.';}
        return;
      }
      if(id.startsWith('cell_')){
        const [,tol,esr]=id.split('_');
        Object.assign(state,{tol:+tol,esr:+esr});
      } else {
        const presets={
          reset:{variant:'A',vin:12,load:1,tol:0,esr:4},
          peak:{variant:'B',vin:13.2,load:1,tol:-20,esr:8},
          offset:{group:'A-1'},outlier:{group:'B-1'},nominal:{corner:0},
          lower:{corner:data.tolerance.findIndex(c=>c.offsets.every(v=>v===-5))}
        };
        Object.assign(state,presets[id]);
      }
      render(id);
    });
    window.addEventListener('hashchange',route);
    route();
  }
  try { start(); } catch {
    root.textContent='Lab data unavailable. Keep all files together and verify the bundle with node reproduce.mjs.';
  }
})();
