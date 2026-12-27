import * as blind from '../lib/blind.mjs';
import {importWorkshop,fromBlindLearning,exportWorkshop,inspect,archiveFor} from '../lib/workshop.mjs';
export const LIMIT=1048576;
const kinds=['start','select','inject','retract','infer','history','submit'];
const fail=()=>{throw Error('Invalid synthetic training; current state retained');};
export function encodeTraining(value){const data=validateTraining(value);const text=JSON.stringify(data);if(new TextEncoder().encode(text).length>LIMIT)fail();return text;}
export function validateTraining(value){
 if(typeof value==='string'){if(new TextEncoder().encode(value).length>LIMIT)fail();try{value=JSON.parse(value);}catch{fail();}}
 if(value?.purpose==='anonymous-case-workshop')return {schema:'ee-training/1',workshop:importWorkshop(value),checkpoints:[]};
 if(value?.mode==='synthetic'&&value?.observations&&!value.schema)return {schema:'ee-training/1',workshop:fromBlindLearning(value),checkpoints:[]};
 if(value?.kind==='synthetic-training'&&value.version===1)value={schema:'ee-training/1',workshop:value.workshop,checkpoints:value.checkpoints};
 if(!value||value.schema!=='ee-training/1'||Object.keys(value).some(k=>!['schema','workshop','checkpoints'].includes(k))||!Array.isArray(value.checkpoints)||value.checkpoints.length>101)fail();
 const workshop=importWorkshop(value.workshop),checkpoints=value.checkpoints.map(c=>{if(!c||Object.keys(c).some(k=>!['record','event'].includes(k))||(c.event!==undefined&&!kinds.includes(c.event)))fail();return {event:c.event??'infer',record:importWorkshop(c.record)};});
 const safe={schema:'ee-training/1',workshop,checkpoints};if(new TextEncoder().encode(JSON.stringify(safe)).length>LIMIT)fail();return safe;
}
export function createSession(seed=17){
 let handle=blind.createTrial(seed),record=exportWorkshop({observations:[],guess:null}),points=[{event:'start',record:structuredClone(record)}],frozen=false,replay=null,reveal=null;
 function state(){const selected=replay===null?record:points[replay].record;const analysis=inspect(selected);return {record:structuredClone(selected),report:analysis,frozen,replay,checkpoints:structuredClone(points),reveal:reveal?structuredClone(reveal):null,spent:analysis.spent,observationCount:record.observations.length};}
 function guard(){if(frozen||replay!==null)throw Error('Read-only or revealed session');if(points.length>=101)throw Error('Checkpoint limit reached');}
 function commit(event){points.push({event,record:structuredClone(record)});return state();}
 return {
  state,
  select(id){guard();record.observations=blind.selectEvidence(handle,id).observations;return commit('select');},
  inject(){guard();const a=record.observations.find(r=>r.testId==='alpha'&&!r.retracted);if(!a)throw Error('Select Alpha first');record.observations=blind.selectEvidence(handle,'mirror',a.value==='low'?'high':'low').observations;return commit('inject');},
  retract(index){guard();record.observations=blind.retractEvidence(handle,index).observations;return commit('retract');},
  infer(guess){guard();const next=exportWorkshop({...record,guess});record=next;return commit('infer');},
  history(id){guard();record=exportWorkshop({...record,historyScenario:archiveFor(id)});return commit('history');},
  submit(guess,confirmed){guard();if(confirmed!==true)throw Error('Confirm synthetic submission first');exportWorkshop({...record,guess});const out=blind.finishTrial(handle,guess);record.guess=guess;reveal=out.result;commit('submit');frozen=true;return state();},
  import(value){const next=validateTraining(value);record=next.workshop;points=next.checkpoints;handle=null;frozen=true;replay=null;reveal=null;return state();},
  replay(index){if(index!==null&&(!Number.isInteger(index)||index<0||index>=points.length))fail();replay=index;return state();},
  export(){return encodeTraining({schema:'ee-training/1',workshop:record,checkpoints:points});},
  finalRecord(){return structuredClone(record);}
 };
}
export const CARDS=blind.TESTS;
export const auditSolvability=blind.auditSolvability;
