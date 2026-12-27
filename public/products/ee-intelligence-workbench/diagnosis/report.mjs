import {validateTraining} from './training.mjs';import {inspect} from '../lib/workshop.mjs';import {generatePortfolio} from './portfolio.mjs';
import {fromReplay} from '../lib/history.mjs';import {exportWorkshop} from '../lib/workshop.mjs';
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
// Accept an older report only if every field equals a v4 projection of a fresh
// recomputation. Never trust an imported rate or label. Returned data is upgraded.
function legacyProjection(value){
 if(Array.isArray(value))return value.map(legacyProjection);
 if(!value||typeof value!=='object')return value;
 const copy=Object.fromEntries(Object.entries(value).filter(([k])=>k!=='scopeContext').map(([k,v])=>[k,legacyProjection(v)]));
 if(value.replayScope&&value.timeline&&Object.hasOwn(value,'denominator')){
  delete copy.replayScope;
  copy.notices=[...(value.scope.partial?['片段范围：不能代表完整记录，也不能与完整范围直接比较。']:[]),...(value.unknown?['未知、冲突、少于 60 秒或不完整的尝试不进入分母。']:[]),'独立尝试与观测时长均为模拟声明，区间不代表实物故障概率。'];
 }
 return copy;
}
const verifiedEqual=(actual,input)=>stable(actual)===stable(input)||stable(legacyProjection(actual))===stable(input);
export function checkpointReview(input){const t=validateTraining(input);let previous=null;return t.checkpoints.map((p,index)=>{const r=inspect(p.record),history=r.suppliedHistory;const row={index,event:p.event,guess:p.record.guess,feedback:r.feedback,candidates:r.analysis.candidateIds,spent:r.spent,observations:p.record.observations.length,retracted:p.record.observations.filter(o=>o.retracted).length,historyChanged:stable(history)!==stable(previous),history};previous=history;return row;});}
export function makeHistoryReview(input){const training=validateTraining(input),result={schema:'ee-training-review/1',mode:'synthetic',training,review:checkpointReview(training)};if(new TextEncoder().encode(JSON.stringify(result)).length>1048576)throw Error('History handoff exceeds 1 MiB');return result;}
export function readHistoryReview(value){if(typeof value==='string'){if(new TextEncoder().encode(value).length>1048576)throw Error('1 MiB maximum');value=JSON.parse(value);}if(!value||value.schema!=='ee-training-review/1'||Object.keys(value).some(k=>!['schema','mode','training','review'].includes(k)))throw Error('Invalid history schema');const actual=makeHistoryReview(value.training);if(!verifiedEqual(actual,value))throw Error('History differs from recomputation; state retained');return actual;}
export function readTrainingInput(value){if(typeof value==='string'){if(new TextEncoder().encode(value).length>1048576)throw Error('1 MiB maximum');value=JSON.parse(value);}if(value?.purpose==='anonymous-evidence-handoff')return validateTraining({schema:'ee-training/1',workshop:exportWorkshop({observations:[],guess:null,historyScenario:fromReplay(value)}),checkpoints:[]});return value?.schema==='ee-training-review/1'?readHistoryReview(value).training:validateTraining(value);}
export function makeReportBundle(input,language='zh'){
 const training=validateTraining(input),result=generatePortfolio(training,language);const bundle={schema:'ee-retrospective/1',mode:'synthetic',language,training,derived:{cases:result.cases,audit:result.audit,historyReview:checkpointReview(training),normalizer:result.normalizer}};
 if(new TextEncoder().encode(JSON.stringify(bundle)).length>1048576)throw Error('Report handoff exceeds 1 MiB');return bundle;
}
export function readReportBundle(text){
 if(typeof text==='string'){if(new TextEncoder().encode(text).length>1048576)throw Error('Report input exceeds 1 MiB');const match=text.match(/<script type="application\/json" id="report-handoff">([\s\S]*?)<\/script>/);try{text=JSON.parse(match?match[1]:text);}catch{throw Error('Invalid report handoff');}}
 if(!text||text.schema!=='ee-retrospective/1'||text.mode!=='synthetic'||Object.keys(text).some(k=>!['schema','mode','language','training','derived'].includes(k)))throw Error('Invalid report schema');
 const actual=makeReportBundle(text.training,text.language);if(!verifiedEqual(actual,text))throw Error('Report differs from recomputation; state retained');return actual;
}
export function reportHtml(bundle){const safe=readReportBundle(bundle),html=generatePortfolio(safe.training,safe.language).html;const json=JSON.stringify(safe).replace(/</g,'\\u003c');const output=html.replace('</body>',`<script type="application/json" id="report-handoff">${json}</script></body>`);if(new TextEncoder().encode(output).length>1048576)throw Error('Report HTML exceeds 1 MiB; export JSON instead');return output;}
