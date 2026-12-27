// Anonymous synthetic source rows only. This verifies consistency, not authenticity.
const fail=()=>{throw Error('History source evidence inconsistent; state retained');};
const integer=n=>Number.isInteger(n)&&n>=0&&n<=100000;
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(x=>k.includes(x));
export const equal=(a,b)=>JSON.stringify(a,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)===JSON.stringify(b,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
export function rebuild(source){
 if(!keys(source,['type','records','scope'])||!Array.isArray(source.records)||source.records.length>5000)fail();
 if(source.type==='hypothesis-replay'){
  const r=source.scope;if(!keys(r,['includedRecords','totalRecords','partial'])||r.includedRecords!==source.records.length||!integer(r.totalRecords)||r.totalRecords<r.includedRecords||r.partial!==(r.totalRecords>r.includedRecords))fail();
  const sessions=new Map();for(const x of source.records){if(!keys(x,['session','minute','result','complete','source'])||x.source!=='simulation'||!integer(x.session)||x.session<1||!integer(x.minute)||!['supports','against','unknown'].includes(x.result)||typeof x.complete!=='boolean')fail();sessions.set(x.session,Math.min(sessions.get(x.session)??x.minute,x.minute));}
  const attempts=[...sessions.values()].sort((a,b)=>a-b).map((minute,i)=>({attempt:i+1,minute,durationSeconds:0,outcome:'unknown',complete:false}));
  return {scope:{included:attempts.length,total:attempts.length,partial:false},attempts,replayScope:{...r}};
 }
 if(source.type==='independent-observations'){
  if(source.scope!==undefined)fail();const attempts=source.records.map(x=>{if(!keys(x,['attempt','minute','durationSeconds','outcome','complete','kind','source','independent'])||x.kind!=='simulation'||x.source!=='independent-boot-observation'||x.independent!==true||!integer(x.attempt)||x.attempt<1||!integer(x.minute)||!integer(x.durationSeconds)||!['failure','success','unknown'].includes(x.outcome)||typeof x.complete!=='boolean')fail();return {attempt:x.attempt,minute:x.minute,durationSeconds:x.durationSeconds,outcome:x.outcome,complete:x.complete};});
  return {scope:{included:attempts.length,total:attempts.length,partial:false},attempts};
 }
 fail();
}
export function verifySource(input){
 if(input.sourceEvidence){const actual=rebuild(input.sourceEvidence);if(!equal(actual.scope,input.scope)||!equal(actual.attempts,input.attempts)||!equal(actual.replayScope??null,input.replayScope??null))fail();return input.sourceEvidence.type==='independent-observations';}
 // Older replay histories can be viewed, but cannot become scored observations.
 if(input.replayScope&&input.attempts.some(x=>x.durationSeconds!==0||x.outcome!=='unknown'||x.complete!==false))fail();
 return false;
}
