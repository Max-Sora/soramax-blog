(function(g){'use strict';
const ok=(v,m)=>{if(!v)throw Error(m);},id=v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(v);
const numeric=v=>{ok(typeof v==='string'&&/^\d+(\.\d+)?$/.test(v),'Invalid evidence numeric value');const n=Number(v);ok(Number.isFinite(n),'Nonfinite reading');return n;};
function join(b){
ok(b&&b.version===1&&b.kind==='simulation'&&id(b.boardId),'Synthetic bundle and explicit board ID required');
for(const name of ['registration','sequence','evidence'])ok(b[name]&&b[name].boardId===b.boardId,'Wrong or missing board binding: '+name);
ok(b.sequence.timeUnit==='ms','Time unit conflict: milliseconds required');
ok(b.registration.data?.kind==='simulation'&&b.sequence.data?.kind==='simulation'&&b.evidence.data?.synthetic===true,'Mixed provenance rejected');
const reg=g.BoardRegistration.analyze(b.registration.data.scenario),seq=g.PowerSequence.validate(b.sequence.data),analysis=g.PowerSequence.analyze(seq);
ok(reg.checkpoint.passed,'Unconfirmed registration: fifth point failed');
const raw=b.evidence.data.points;ok(Array.isArray(raw)&&raw.length<=100,'Invalid evidence points');const evidence=new Map();
for(const p of raw){ok(Number.isSafeInteger(p.point_number)&&p.point_number>0&&!evidence.has(p.point_number),'Ambiguous evidence number');evidence.set(p.point_number,p);}
ok(Array.isArray(b.links)&&b.links.length>0&&b.links.length<=100,'Explicit links required');const seenPoints=new Set(),seenEvidence=new Set();
const links=b.links.map(l=>{
ok(l&&id(l.pointId)&&id(l.rail)&&['EN','VOUT','PGOOD'].includes(l.signal),'Invalid link identifiers');
ok(!seenPoints.has(l.pointId)&&!seenEvidence.has(l.evidenceNumber),'Ambiguous point/evidence mapping');seenPoints.add(l.pointId);seenEvidence.add(l.evidenceNumber);
ok(l.coordinatesConfirmed===true,'Unconfirmed coordinates');const p=reg.points.find(p=>p.id===l.pointId);ok(p&&p.inside,'Missing or outside-board coordinate');
const rail=seq.rails.find(r=>r.id===l.rail);ok(rail,'Unknown sequence rail');const e=evidence.get(l.evidenceNumber);ok(e&&e.rail===l.evidenceRail&&['core','memory'].includes(e.rail),'Unknown or conflicting evidence rail');
ok(e.mode==='resistance'&&e.normalized_status==='ok'&&e.measurement?.status==='ok'&&e.measurement.mode==='resistance'&&e.measurement.unit==='Ω','Evidence mode/unit conflict or unresolved reading');
ok(e.probe_short?.status==='ok'&&e.probe_short.mode==='resistance'&&e.probe_short.unit==='Ω','Probe baseline unit conflict');
ok(e.conclusion==='undetermined','Unsupported evidence conclusion');
const value=numeric(e.measurement.value),lower=numeric(e.measurement.lower),upper=numeric(e.measurement.upper);ok(lower<=value&&value<=upper,'Inconsistent evidence interval');
ok(typeof l.timeMs==='number'&&Number.isFinite(l.timeMs)&&l.timeMs>=0&&l.timeMs<=seq.duration,'Invalid linked time');const tick=Math.round(l.timeMs*1e6);ok(rail.waves[l.signal].some(([t])=>Math.round(t*1e6)===tick),'Link must reference an existing waveform edge');
return {pointId:l.pointId,board:[...p.board],observed:[...p.observed],rail:l.rail,signal:l.signal,timeMs:tick/1e6,evidence:{number:l.evidenceNumber,rail:e.rail,mode:'resistance',unit:'Ω',value,interval:[lower,upper],baseline:numeric(e.probe_short.value),conclusion:'undetermined'},association:'synthetic declared link; not a synchronized physical measurement'};
});
return {version:1,kind:'simulation',boardId:b.boardId,boardIdentity:'declared synthetic binding, not independently verified',durationMs:seq.duration,links,sequence:seq,analysis,unlinked:{coordinates:reg.points.length-links.length,evidence:raw.length-links.length},limitations:['Static resistance evidence is not a timed voltage sample','Explicit rail aliases are synthetic declarations','Derived registration coordinates and sequence findings are recomputed']};
}
function select(result,pointId){const link=result.links.find(l=>l.pointId===pointId);ok(link,'Unknown linked point');const rail=result.sequence.rails.find(r=>r.id===link.rail);return {link,cursorMs:link.timeMs,signals:Object.fromEntries(Object.entries(rail.waves).map(([s,w])=>[s,g.PowerSequence.valueAt(w,link.timeMs)])),anomalies:result.analysis.anomalies.filter(a=>a.rail===link.rail)};}
g.BoardEvidence=Object.freeze({join,select});})(globalThis);
