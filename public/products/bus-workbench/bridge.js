(function(){
  'use strict';
  const g=id=>document.getElementById(id),page=document.body.dataset.lab;
  let project=null;
  const show=(text,bad=false)=>{
    g('projectStatus').textContent=text;
    g('projectStatus').className=bad?'error':'';
  };
  function write(name,body){
    const a=document.createElement('a');
    a.download=name;a.href=URL.createObjectURL(new Blob([body],{type:'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1200);
  }
  function measurements(){
    if(page==='timing'){
      const out=[['segments','1',r.segments.length],['errors','1',r.issues.filter(e=>e.severity==='error').length]];
      for(const [k,v] of Object.entries(r.stats))if(v.min!=null)out.push([k+'Min','ns',v.min]);
      if(r.firstError)out.push(['firstFault','ns',r.firstError.t]);
      return out;
    }
    if(page==='capture-import')return pair?[['sampleCount','1',pair.capture.rows.length],['glitches','1',pair.filtered.glitches.length]]:[];
    if(page==='virtual-i2c')return report?.ok?[['clockRequests','1',state.clock],['duration','ns',state.rows.at(-1).t]]:[];
    if(page==='can-lab')return result.worst==null?[]:[['worstWait','us',result.timeline[result.worst].waitUs],['frames','1',result.timeline.length]];
    if(page==='parts-selection')return Object.entries(snapshot.networks).map(([slot,n])=>[slot,P.slots[slot]==='R'?'ohm':'F',n.value]);
    const m=result.summary;
    return m.phase?[['referenceFrequency','Hz',m.phase.referenceHz],['phaseBA','deg',m.phase.deltaDeg],['delayBA','s',m.phase.delayS]]:[];
  }
  function present(p){
    project=p;
    g('projectKey').value=p.projectId;
    g('projectKey').readOnly=true;
    g('projectRows').textContent=p.records.slice(-12).map(v=>v.kind+'   '+v.value+' '+v.unit+'  ·  '+v.source).join('\n');
    show('工程 '+p.projectId+' · '+p.records.length+' 条记录，显示末 12 条');
  }
  g('eeOpen').onclick=()=>g('eeFile').click();
  g('eeFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      if(f.size>1048576)throw Error('工程超过 1 MiB');
      const parsed=JSON.parse(await f.text());
      present(EEFiles.merge(project,parsed));
    }catch(err){show('未导入，工程保持不变。'+err.message,true);}
  };
  g('eeSave').onclick=()=>{
    try{
      const p=EEFiles.append(project,g('projectKey').value.trim(),'bus-workbench.'+page,measurements());
      write('ee-project.json',JSON.stringify(p));present(p);
    }catch(err){show(err.message,true);}
  };
  if(['can-lab','parts-selection'].includes(page)){
    g('reopen').onclick=()=>g('again').click();
    g('again').onchange=async e=>{
      const f=e.target.files[0];e.target.value='';if(!f)return;
      try{
        if(f.size>16777216)throw Error('记录超过 16 MiB');
        const o=JSON.parse(await f.text());
        if(page==='can-lab'){
          if(o.schema!=='can-lab/1')throw Error('CAN 记录版本不符');
          const cfg=CanLab.simulate(o.config).config;
          g('inputs').replaceChildren();cfg.nodes.forEach(row);
          g('duration').value=cfg.windowUs;g('rate').value=cfg.kbps;run(cfg);
        }else{
          if(o.schema!=='parts-plan/1'||!o.plan||o.stock!==source)throw Error('版本或库存快照不符，请先导入对应库存');
          P.compile(stock,o.plan);plan=o.plan;renderPlan();search();
        }
        messageRestore('已验证输入并重算',false);
      }catch(err){messageRestore('未应用。'+err.message,true);}
    };
    function messageRestore(s,bad){g('reopenMsg').textContent=s;g('reopenMsg').className=bad?'error':'';}
  }
})();
