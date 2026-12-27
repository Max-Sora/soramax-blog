import {preferenceChecks,combineChecks} from './preference-checks.mjs';
import {previewTransfer} from './transfer.mjs';
import {createEngine} from './compare.mjs';
import * as rules from './cost.mjs';
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const fail=message=>{throw new Error(message);};
function preferences(p){
 if(!object(p)||Object.keys(p).some(k=>!['maxMonthlyUsd','minBedrooms','cities','furnished'].includes(k)))fail('Unknown preference field');
 if(!Number.isFinite(p.maxMonthlyUsd)||p.maxMonthlyUsd<0||p.maxMonthlyUsd>1e7)fail('maxMonthlyUsd must be finite USD 0..10000000');
 if(!Number.isInteger(p.minBedrooms)||p.minBedrooms<0||p.minBedrooms>20)fail('minBedrooms must be integer 0..20');
 if(!Array.isArray(p.cities)||p.cities.length>20||p.cities.some(x=>typeof x!=='string'||!x.trim()||x.length>80))fail('cities must contain short nonempty strings');
 if(!['any','yes','no'].includes(p.furnished))fail('furnished must be any/yes/no');
}
export function prepareComparison(workspaceText,p,candidateIds){
 preferences(p);
 if(typeof workspaceText!=='string'||new TextEncoder().encode(workspaceText).length>2*1024*1024)fail('Workspace exceeds 2 MiB');
 const bundle=JSON.parse(workspaceText);
 if(!object(bundle)||bundle.schema!=='rentscope.offline-workspace.v1')fail('Expected actual offline workspace v1');
 const imported=previewTransfer(bundle.listingText);if(!imported.ok)fail('Original listing validator rejected input');
 if(!Array.isArray(candidateIds)||candidateIds.length<2||candidateIds.length>5||new Set(candidateIds).size!==candidateIds.length||candidateIds.some(x=>typeof x!=='string'))fail('Select 2..5 unique candidate IDs');
 if(!object(bundle.comparison)||!Array.isArray(bundle.comparison.items))fail('Missing original comparison configuration');
 const engine=createEngine(rules);
 const results=candidateIds.map((id,i)=>{
   const listing=imported.listings.find(x=>x.id===id);const configs=bundle.comparison.items.filter(x=>x.listingId===id);
   if(!listing||configs.length!==1)fail('Candidate needs exactly one explicit existing months/people configuration');
   const config=configs[0];
   if(!Number.isInteger(config.months)||!Number.isInteger(config.people))fail('Explicit integer months/people required');
   const compare=engine.compare(listing,{...config,settings:bundle.comparison.settings});
   const low=compare.range[0].recurring,high=compare.range[1].recurring;
   const checks=preferenceChecks(listing,p,low,high);
   const status=combineChecks(checks);
   return {alias:`C${i+1}`,checks,status,recurringLowUsd:low,recurringHighUsd:high,unknownFees:compare.unknownFields,config};
 });
 const output=structuredClone(bundle);output.comparison.items=results.map(r=>r.config);
 return {workspaceText:JSON.stringify(output,null,2)+'\n',review:{schema:'homepath.preference-review.v1',preferences:structuredClone(p),candidates:results.map(({config,...r})=>r),limits:['Preference screening only, no rental availability or eligibility assurance','Unknown means missing evidence or an overlapping budget range. Conflict requires known contrary evidence. A known Conflict dominates other Unknown checks; otherwise Unknown dominates Met. Financial replay placeholders never prove city, bedroom count or furniture.','Comparison shortlist changes only; calendar leases and moving plan remain unchanged','Exported workspace retains source listing data: do not publish personal input']}};
}
export function readback(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>2*1024*1024)fail('Export exceeds 2 MiB');
 const value=JSON.parse(text);if(value?.schema!=='rentscope.offline-workspace.v1')fail('Wrong export schema');
 const p=previewTransfer(value.listingText);if(!p.ok)fail('Original validator rejected exported listings');
 return value;
}
