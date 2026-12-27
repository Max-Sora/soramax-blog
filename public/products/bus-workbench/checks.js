'use strict';
const rulesKeys=[...Object.keys(BusTiming.names),...Object.keys(BusTiming.device)];
function populate(settings){
  for(const [k,val] of Object.entries(settings))$('rule-'+k).value=val;
}
function ruleValues(){
  return Object.fromEntries(rulesKeys.map(k=>{
    const raw=$('rule-'+k).value.trim();
    return [k,['addresses','direction'].includes(k)?raw:raw===''?NaN:Number(raw)];
  }));
}
function displayChecks(){
  $('checksSummary').textContent=['protocol','timing','device'].map((k,i)=>
    ['协议','时序','器件'][i]+' '+r.issues.filter(e=>e.category===k&&e.severity==='error').length).join('　·　');
  $('metricsTable').innerHTML=Object.entries(r.stats).map(([k,st])=>
    '<tr><td>'+BusTiming.names[k]+'</td><td>'+r.rules[k]+'</td><td>'+(st.min??'—')+'</td><td>'+(st.max??'—')+'</td><td>'+st.count+'</td><td class="'+(st.violations?'error':'')+'">'+st.violations+'</td></tr>').join('');
  $('finding').textContent=r.firstError?describe(r.firstError):r.segments.length?'没有检出越限，未观测项不作合格判断。':'未找到有效起始，无法核验器件。';
}
function describe(e){
  return e.code+' · '+us(e.t)+' · '+e.message+(e.line?' · 采集行 '+(e.fromLine&&e.fromLine!==e.line?e.fromLine+' → ':'')+e.line:'');
}
$('ruleInputs').innerHTML=Object.keys(BusTiming.names).map(k=>'<label>'+BusTiming.names[k]+'<input type="number" min="0" max="1000000000" step="1" id="rule-'+k+'"></label>').join('');
populate({...BusTiming.presets.standard,...BusTiming.device});
$('profile').onchange=()=>{if($('profile').value!=='custom')populate(BusTiming.presets[$('profile').value]);};
$('ruleInputs').oninput=()=>$('profile').value='custom';
$('applyRules').onclick=()=>{request++;load(source);if($('alert').hidden&&r.firstError)focusEvent(r.firstError);};
$('faultDemo').onclick=()=>{
  populate({...BusTiming.presets.standard,...BusTiming.device,addresses:'50',maxLow:14000,registerMax:15});
  $('profile').value='standard';demo('mixed');
};
$('clearRules').onclick=()=>{populate({...BusTiming.presets.standard,...BusTiming.device});$('profile').value='standard';load(source);};
$('bundle').onclick=()=>{
  const text=JSON.stringify(BusTiming.pack(r));
  if(new Blob([text]).size>33554432)return fail(Error('记录超过 32 MiB，请缩短采集'));
  download('capture.json',text);
};
$('restore').onclick=()=>$('bundleFile').click();
$('bundleFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const token=++request;
  try{
    if(file.size>33554432)throw Error('记录超过 32 MiB');
    const {csv,r:checked}=BusTiming.unpack(JSON.parse(await file.text()));
    if(token!==request)return;
    populate(checked.rules);$('profile').value='custom';
    for(const key of ['glitch','stretch','timeout'])$(key).value=checked.config[key]/(key==='glitch'?1:1000);
    load({text:csv,name:'检查记录 · 已重算'});
  }catch(err){if(token===request)fail(err);}
};
demo('mixed');
