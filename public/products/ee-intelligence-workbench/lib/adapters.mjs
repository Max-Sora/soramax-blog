import {calculate,exampleInput} from './formula.mjs';
import {inspect} from './workshop.mjs';
import {exportWorkshop} from './workshop.mjs';
import {appendRecords,record} from './project.mjs';
export function computeChain(project,chain,input,run=1){
 if(!Number.isInteger(run)||run<1||run>1000)throw Error('Run must be 1..1000');
 let records,result;
 if(['measurement','power'].includes(chain)){
  const id=chain==='measurement'?'difference':'total';result=calculate(id,input??exampleInput(id));
  records=[record(`run${run}.${chain}`,chain==='measurement'?'voltage-difference':'ripple-bound',result.value,result.unit,'analytical-synthetic')];
 }else if(chain==='diagnosis'){
  result=inspect(input);const canonical=new TextEncoder().encode(JSON.stringify(exportWorkshop(input),(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v));const signature=Array.from({length:Math.ceil(canonical.length/6)},(_,i)=>{let n=0;for(const c of canonical.slice(i*6,i*6+6))n=n*256+c;return record(`run${run}.evidence.${i}`,'evidence-chunk',n,'1','synthetic-binding');});const existing=project.records.filter(r=>r.id.startsWith(`run${run}.`));if(existing.length&&JSON.stringify(existing.filter(r=>r.id.startsWith(`run${run}.evidence.`)))!==JSON.stringify(signature))throw Error('Run evidence changed; use a new run number');records=[...signature,...[record(`run${run}.candidates`,'hypothesis-count',result.analysis.candidateIds.length,'1','diagnosis-simulation'),record(`run${run}.cost`,'virtual-time',result.spent,'min','diagnosis-simulation')]];
  if(result.suppliedHistory?.rate!==null&&result.suppliedHistory?.rate!==undefined)records.push(record(`run${run}.recurrence`,'synthetic-recurrence',result.suppliedHistory.rate,'1','history-simulation'));
 }else throw Error('Browser chain unavailable; use the local reference runner');
 return {project:appendRecords(project,records),result,mode:'synthetic-or-analytical'};
}
