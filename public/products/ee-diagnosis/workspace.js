(function(g){'use strict';
const P=g.EEProject,clone=structuredClone,ok=(x,m)=>{if(!x)throw Error(m);};
const token=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(x)&&!/^([a-z]:|https?:)/i.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const exact=(o,fields)=>ok(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===fields.length&&Object.keys(o).every(k=>fields.includes(k)),'Unexpected or missing fields');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),finite=x=>typeof x==='number'&&Number.isFinite(x);
const equalRecord=(a,b)=>['id','kind','unit','value','source','condition'].every(k=>a[k]===b[k]);
const pick=(o,ks)=>Object.fromEntries(ks.filter(k=>Object.hasOwn(o,k)).map(k=>[k,clone(o[k])]));
const tools={restore:'diagnostic-pack',open:'project',import:'project',board:'board-evidence',register:'board-registration',select:'diagnostic-pack',bind:'measurement-pair',compare:'diagnostic-pack',retract:'measurement-pair',withdraw:'project',return:'diagnostic-pack'};
function bounded(input){const text=typeof input==='string'?input:JSON.stringify(input);ok(new TextEncoder().encode(text).length<=4194304,'Workspace maximum 4 MiB');return P.parseJSON(text);}
function board(raw){
 // Recompute registration and sequence; legacy derived fields never authorize a binding.
 g.BoardEvidence.join(raw);
 const b={version:1,kind:'simulation',boardId:raw.boardId,
 registration:{boardId:raw.boardId,data:g.BoardRegistration.exportPoints(raw.registration.data.scenario)},
 sequence:{boardId:raw.boardId,timeUnit:'ms',data:g.PowerSequence.validate(raw.sequence.data)},
 evidence:{boardId:raw.boardId,data:{synthetic:true,points:raw.evidence.data.points.map(p=>({...pick(p,['point_number','rail','mode','normalized_status','conclusion','baseline_interval_comparison','evidence_gaps']),measurement:pick(p.measurement,['status','mode','unit','value','lower','upper','resolution','limit','percent','counts','error','reason']),probe_short:pick(p.probe_short,['status','mode','unit','value','lower','upper','resolution','limit','percent','counts','error','reason'])}))}},
 links:raw.links.map(l=>pick(l,['pointId','rail','signal','evidenceNumber','evidenceRail','coordinatesConfirmed','timeMs']))};
 g.BoardEvidence.join(b);return b;
}
function voltage(r){ok(r&&r.kind==='voltage'&&['V','mV'].includes(r.unit),'Explicit voltage V/mV required');return r.value*(r.unit==='mV'?.001:1);}
function assess(record,range){
 exact(range,['unit','limit','resolution','percent','counts']);
 const v=voltage(record);ok(Math.abs(v*1e6-Math.round(v*1e6))<1e-7&&Math.abs(v)<1e6,'DC adapter supports at most 6 decimal V');
 for(const key of ['limit','resolution','percent'])ok(typeof range[key]==='string'&&/^\d{1,6}(\.\d{1,6})?$/.test(range[key]),'Explicit decimal range specification required');
 const resolution=Number(range.resolution),limit=Number(range.limit),percent=Number(range.percent),counts=range.counts,error=Math.abs(v)*percent/100+resolution*counts;
 return {input:{reading:v.toFixed(6)+' V',mode:'voltage_dc',range:clone(range)},meter:{status:'ok',quantity:'voltage',unit:'V',value:String(v)},assessment:{status:'ok',mode:'voltage_dc',unit:'V',value:String(v),resolution:String(resolution),limit:String(limit),percent:String(percent),counts,error:String(error),lower:String(v-error),upper:String(v+error)}};
}
function unresolved(s,recordId){return s.conflicts.some(c=>c.status==='pending'&&c.recordIds.includes(recordId));}
function binding(s,p){
 exact(p,['recordId','boardId','pointId','rail','signal','coordinatesConfirmed','timeUnit','window','time','conditionTag','conditions','range']);
 ok(s.board&&p.boardId===s.board.boardId,'Wrong or missing board binding');
 ok(p.coordinatesConfirmed===true&&p.timeUnit==='ms','Confirmed coordinates and ms required');
 const r=s.project.records.find(r=>r.id===p.recordId);voltage(r);
 ok(!unresolved(s,p.recordId),'Record has unresolved conflict');ok(token(p.conditionTag),'Explicit anonymous condition tag required');
 ok(r.condition===undefined||r.condition===p.conditionTag,'Condition tag conflicts with source');
 exact(p.conditions,['mode','rangeId','temperatureC','loadState','reference','procedure']);
 const joined=g.BoardEvidence.join(s.board),link=joined.links.find(l=>l.pointId===p.pointId);
 ok(link&&p.rail===link.rail&&p.signal===link.signal,'Missing point or rail/signal mismatch');
 ok(Array.isArray(p.window)&&p.window.length===2&&p.window.every(finite)&&p.window[0]>=0&&p.window[1]<=joined.durationMs,'Window outside sequence');
 const sample={...pick(p,['boardId','pointId','coordinatesConfirmed','timeUnit','window','time','conditions']),...assess(r,p.range)};
 // Existing model validates resolution, range, time window and all condition fields.
 g.MeasurementPair.calculate({version:1,kind:'simulation',boardId:p.boardId,boardEvidence:joined,samples:[sample,clone(sample)]});
 return {payload:clone(p),coordinate:clone(link.board),sample,conditionOrigin:r.condition===undefined?'explicit-user-declaration':'source-token-and-user-declaration'};
}
function invalidate(s,predicate,reason){for(const c of s.comparisons)if(c.status==='active'&&predicate(c)){c.status='withdrawn';c.reason=reason;}}
function active(s,id){const b=s.bindings.find(b=>b.id===id);ok(b&&b.status==='active'&&b.revision===s.revision&&!unresolved(s,b.payload.recordId),'Inactive, stale or conflicted binding');return b;}
function calculation(s,p){
 exact(p,['before','after']);ok(p.before!==p.after,'Choose different bindings');
 const a=active(s,p.before),b=active(s,p.after);ok(a.payload.recordId!==b.payload.recordId,'Choose different records');
 ok(a.payload.conditionTag===b.payload.conditionTag,'Condition tags differ');
 const measurement={version:1,kind:'simulation',boardId:s.board.boardId,boardEvidence:g.BoardEvidence.join(s.board),samples:[a.sample,b.sample]};
 const input={version:1,kind:'simulation',boardBundle:s.board,measurement};
 const packet=g.DiagnosticPack.transfer(input,a.payload.pointId),result=g.DiagnosticPack.compare(input,packet).result;
 return {input,packet,result};
}
function state(){return {project:null,board:null,revision:0,bindings:[],comparisons:[],conflicts:[],selection:null};}
function apply(s,e){
 const {type,payload:p,id}=e;ok(type in tools,'Unknown event type');ok(type==='open'||s.project,'Open a project first');
 if(type==='restore'){
 exact(p,['tool','input','beforeRecord','afterRecord','conditionTag']);ok(['measurement-pair','diagnostic-pack'].includes(p.tool),'Unsupported restoration tool');ok(token(p.conditionTag),'Explicit restoration condition required');
 const raw=p.input;let measurement;
 if(p.tool==='diagnostic-pack'){const scenario=raw.purpose==='diagnostic-workflow'?raw.scenario:raw;if(raw.purpose==='diagnostic-workflow')g.DiagnosticPack.replay(raw);g.DiagnosticPack.open(scenario);measurement=scenario.measurement;apply(s,{type:'board',id,payload:scenario.boardBundle});}
 else measurement=raw.purpose==='measurement-pair-replay'?raw.scenario:raw;
 const checked=g.MeasurementPair.calculate(measurement);ok(s.board,'Import an explicit board bundle first');const joined=g.BoardEvidence.join(s.board);ok(joined.boardId===checked.boardId,'Restoration board mismatch');const link=joined.links.find(l=>l.pointId===checked.pointId);ok(link,'Unlinked restoration point');const old=measurement.boardEvidence.links.filter(l=>l.pointId===checked.pointId);ok(old.length===1&&same(old[0].board,link.board)&&old[0].timeMs===link.timeMs,'Restoration coordinate/time mismatch');
 for(const [i,recordId] of [p.beforeRecord,p.afterRecord].entries()){const sample=measurement.samples[i],record=s.project.records.find(r=>r.id===recordId);ok(Math.abs(voltage(record)-checked.samples[i].assessment.value)<1e-12,'Restoration source reading mismatch');apply(s,{type:'bind',id:id+'-'+i,payload:{recordId,boardId:joined.boardId,pointId:sample.pointId,rail:link.rail,signal:link.signal,coordinatesConfirmed:sample.coordinatesConfirmed,timeUnit:sample.timeUnit,window:sample.window,time:sample.time,conditionTag:p.conditionTag,conditions:sample.conditions,range:sample.input.range}});}
 apply(s,{type:'compare',id,payload:{before:id+'-0',after:id+'-1'}});return;
 }
 if(type==='open'){ok(!s.project,'Project already open');s.project=P.validate(p);return;}
 if(type==='import'){
  const incoming=P.validate(p);ok(incoming.projectId===s.project.projectId,'Project mixing refused');
  const clashes=incoming.records.filter(r=>{const old=s.project.records.find(x=>x.id===r.id);return old&&!equalRecord(old,r);}).map(r=>r.id);
  if(clashes.length){s.conflicts.push({id,recordIds:clashes,incoming,status:'pending'});invalidate(s,c=>[c.before,c.after].some(bid=>clashes.includes(s.bindings.find(b=>b.id===bid).payload.recordId)),'conflicting import '+id);}
  else s.project=P.merge(s.project,incoming);return;
 }
 if(type==='withdraw'){exact(p,['conflictId','reason']);ok(['incoming-retracted','duplicate-wrong-context'].includes(p.reason),'Choose explicit withdrawal reason');const c=s.conflicts.find(c=>c.id===p.conflictId);ok(c&&c.status==='pending','No pending conflict');c.status='withdrawn';c.reason=p.reason;return;}
 if(type==='board'||type==='register'){
  let next;if(type==='board')next=board(p);else {ok(s.board,'Load board before registration');const b=clone(s.board);b.registration.data=g.BoardRegistration.exportPoints(p);next=board(b);}
  s.board=next;s.revision++;for(const b of s.bindings)if(b.status==='active'){b.status='withdrawn';b.reason='board or registration updated';}
  invalidate(s,()=>true,'board or registration updated');s.selection=null;return;
 }
 if(type==='select'){exact(p,['pointId']);ok(s.board,'No board loaded');const selected=g.BoardEvidence.select(g.BoardEvidence.join(s.board),p.pointId);s.selection={pointId:p.pointId,cursorMs:selected.cursorMs};return;}
 if(type==='bind'){const checked=binding(s,p);for(const b of s.bindings)if(b.payload.recordId===p.recordId&&b.status==='active'){b.status='withdrawn';b.reason='explicitly rebound';invalidate(s,c=>c.before===b.id||c.after===b.id,'binding replaced');}s.bindings.push({id,revision:s.revision,status:'active',...checked});return;}
 if(type==='retract'){exact(p,['bindingId','reason']);ok(['wrong-location','wrong-condition','superseded'].includes(p.reason),'Explicit retraction reason required');const b=s.bindings.find(b=>b.id===p.bindingId);ok(b&&b.status==='active','No active binding');b.status='withdrawn';b.reason=p.reason;invalidate(s,c=>c.before===b.id||c.after===b.id,'binding retracted: '+p.reason);return;}
 if(type==='compare'){const checked=calculation(s,p);s.comparisons.push({id,...clone(p),status:'active',...checked});s.selection={pointId:checked.packet.pointId,cursorMs:checked.packet.cursorMs};return;}
 if(type==='return'){exact(p,['comparisonId']);const c=s.comparisons.find(c=>c.id===p.comparisonId);ok(c&&c.status==='active','Withdrawn comparison cannot restore old position');s.selection={pointId:c.packet.returnPoint,cursorMs:c.packet.cursorMs};return;}
}
function replay(input){
 const data=bounded(input);exact(data,['schema','kind','events']);ok(data.schema==='ee-board-workspace/1'&&data.kind==='simulation','Synthetic workspace schema required');
 ok(Array.isArray(data.events)&&data.events.length>0&&data.events.length<=1000,'Expected 1–1000 events');const s=state();
 data.events.forEach((e,i)=>{exact(e,['id','tool','type','payload']);ok(e.id==='e'+(i+1)&&Object.hasOwn(tools,e.type)&&e.tool===tools[e.type],'Event order or tool mismatch');apply(s,e);});
 return {document:data,state:s};
}
function start(project){return replay({schema:'ee-board-workspace/1',kind:'simulation',events:[{id:'e1',type:'open',tool:'project',payload:P.validate(project)}]}).document;}
function act(document,type,payload){const prior=replay(document),candidate=clone(prior.document);ok(Object.hasOwn(tools,type),'Unknown action');let p=bounded(payload);if(type==='board')p=board(p);if(type==='register')p=g.BoardRegistration.validate(p);candidate.events.push({id:'e'+(candidate.events.length+1),tool:tools[type],type,payload:p});return replay(candidate).document;}
function serialize(document){return JSON.stringify(replay(document).document);}
function exportTool(document,tool){const s=replay(document).state;
 if(tool==='project')return P.validate(s.project);
 ok(s.board,'No board');if(tool==='board-evidence')return clone(s.board);
 if(tool==='board-registration')return g.BoardRegistration.exportPoints(s.board.registration.data.scenario);
 const c=[...s.comparisons].reverse().find(c=>c.status==='active');ok(c,'No active comparison to export');
 if(tool==='measurement-pair')return g.MeasurementPair.exportReplay(c.input.measurement);
 if(tool==='diagnostic-pack')return g.DiagnosticPack.exportReplay(c.input,c.packet);
 throw Error('Unknown export tool');
}
function example(){
 const x=clone(g.DiagnosticExample),project={schema:'ee-project/1',projectId:'demo',records:[{id:'before',kind:'voltage',unit:'V',value:1,source:'meter',condition:'cold'},{id:'after',kind:'voltage',unit:'mV',value:1012,source:'meter',condition:'cold'},{id:'keep',kind:'ratio',unit:'1',value:.8,source:'other'}]};
 let d=start(project);d=act(d,'board',x.boardBundle);d=act(d,'select',{pointId:'TP01'});
 return d;
}
function bindingExample(recordId){const s=g.DiagnosticExample.measurement.samples[recordId==='after'?1:0];return {recordId,boardId:s.boardId,pointId:s.pointId,rail:'CORE_1V',signal:'VOUT',coordinatesConfirmed:true,timeUnit:'ms',window:clone(s.window),time:s.time,conditionTag:'cold',conditions:clone(s.conditions),range:clone(s.input.range)};}
g.EEWorkspace=Object.freeze({start,act,replay,serialize,exportTool,example,bindingExample,parse:bounded});
})(globalThis);
