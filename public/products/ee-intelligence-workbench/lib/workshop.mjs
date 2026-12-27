import * as blind from './blind.mjs';
import * as history from './history.mjs';
import index from './case-index.json' with { type:'json' };

const fail = () => { throw new Error('Invalid anonymous simulation input'); };
const keys = (obj, allowed) => obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).every(key => allowed.includes(key));
const ids = ['H1','H2','H3','H4'];
export const CARDS = blind.TESTS;
export const trialAPI = blind;
export function validateObservations(input) {
  if (!Array.isArray(input) || input.length > 100) fail();
  const observations = input.map(item => {
    if (!keys(item,['testId','value','origin','cost','retracted']) || !['generated_simulation','injected_simulation'].includes(item.origin) || typeof item.retracted !== 'boolean') fail();
    const card = CARDS.find(card => card.id === item.testId);
    if (!card || !card.values.includes(item.value) || (item.cost !== undefined && item.cost !== card.cost)) fail();
    return { testId:card.id,value:item.value,origin:item.origin,retracted:item.retracted };
  });
  blind.analyzeEvidence(observations.filter(item=>!item.retracted));
  return observations;
}
/** Independent original synthetic histories, not inferred from hidden labels or hypothesis supports. */
export function archiveFor(caseId) {
  if (!index.cases.some(item => item.id === caseId)) fail();
  const number = Number(caseId.slice(-1));
  const attempts = [
    {attempt:1,minute:0,durationSeconds:120,outcome:'failure',complete:true},
    {attempt:1,minute:0,durationSeconds:120,outcome:'failure',complete:true},
    {attempt:2,minute:5,durationSeconds:90,outcome:number % 2 ? 'success':'failure',complete:true},
    {attempt:3,minute:10,durationSeconds:20,outcome:'failure',complete:false},
    {attempt:4,minute:15,durationSeconds:60,outcome:'unknown',complete:true},
  ];
  return history.fromObservations(attempts.map(a=>({...a,kind:'simulation',source:'independent-boot-observation',independent:true})));
}
export function mapEvidence(observations) {
  const measurements = {};
  const conflicts = [];
  const add = (key,value) => { if (measurements[key] && measurements[key] !== value) conflicts.push(key); else measurements[key]=value; };
  for (const item of observations.filter(item=>!item.retracted)) {
    if (item.testId === 'alpha' || item.testId === 'mirror') add('standby',item.value==='low'?'absent':'present');
    if (item.testId === 'beta') add('video',item.value==='low'?'absent':'present');
    if (item.testId === 'baseline') add('input','present');
    if (item.testId === 'spectrum') {
      add('standby',['amber','cyan'].includes(item.value)?'absent':'present');
      add('video',['amber','blue'].includes(item.value)?'absent':'present');
    }
  }
  return {query:{stage:'post',symptoms:['no-display'],measurements},conflicts:[...new Set(conflicts)],notice:'教学映射：卡片分类值仅映射到 case-match 的合成枚举，不是实际硬件测量。'};
}
/** All inclusion-minimal sets that distinguish every remaining possible world. */
export function minimumOmissions(analysis, observations) {
  if (analysis.status === 'conflict') return {status:'conflict',minimumCost:null,sets:[]};
  if (analysis.status === 'identified') return {status:'complete',minimumCost:0,sets:[{testIds:[],cost:0}]};
  const observed = new Set(observations.filter(item=>!item.retracted).map(item=>item.testId));
  const paths = analysis.candidateIds.map(id => blind.enumeratePaths(id));
  const plans = [];
  for (let mask = 1; mask < 2 ** CARDS.length; mask++) {
    const tests = CARDS.filter((_,i)=>mask & (1<<i));
    if (tests.some(card=>observed.has(card.id))) continue;
    const combinedMask = CARDS.reduce((sum,card,i)=>sum | ((observed.has(card.id) || tests.includes(card)) ? 1<<i:0),0);
    if (paths.every(path=>path.states[combinedMask].solved)) plans.push({mask,testIds:tests.map(card=>card.id),cost:tests.reduce((sum,card)=>sum+card.cost,0)});
  }
  const minimal = plans.filter(plan=>!plans.some(other=>other.mask!==plan.mask && (other.mask & plan.mask)===other.mask)).sort((a,b)=>a.cost-b.cost);
  return {status:'unknown',minimumCost:minimal[0]?.cost??null,sets:minimal.map(({mask,...rest})=>rest)};
}
export function inspect(input) {
  if (input?.purpose === 'anonymous-case-workshop') {
    const safe = importWorkshop(input);
    return inspect({observations:safe.observations,guess:safe.guess,...(safe.historyScenario?{historyScenario:safe.historyScenario}:{})});
  }
  if (!keys(input,['observations','guess','historyScenario']) || (input.guess != null && !ids.includes(input.guess))) fail();
  const observations = validateObservations(input.observations);
  const analysis = blind.analyzeEvidence(observations.filter(item=>!item.retracted));
  const mapping = mapEvidence(observations);
  const key = ['standby','video','input'].map(key=>mapping.query.measurements[key]??'?').join('|');
  const matches = analysis.status === 'conflict' ? [] : structuredClone(index.rows[key]);
  const histories = matches.slice(0,3).map(match=>({caseId:match.id,scenario:archiveFor(match.id),statistics:history.summarize(archiveFor(match.id))}));
  const guessed = input.guess ?? null;
  const feedback = analysis.status === 'conflict' ? 'conflicting_evidence' : !guessed ? 'unknown' : !analysis.candidateIds.includes(guessed) ? 'contradicted_inference' : analysis.status !== 'identified' ? 'unsupported_inference' : 'supported_in_model';
  return {version:1,mode:'synthetic',conclusion:analysis.status==='identified'?'identified_in_model':'unknown',analysis,mapping,matches,histories,minimumOmissions:minimumOmissions(analysis,observations),feedback,spent:observations.reduce((sum,item)=>sum+CARDS.find(card=>card.id===item.testId).cost,0),suppliedHistory:input.historyScenario ? history.summarize(history.exportSafe(input.historyScenario)):null,notice:'相似排名与复现率不能确认故障原因；所有结果均为仿真教学。'};
}
export function exportWorkshop(input) {
  inspect(input);
  return {version:1,purpose:'anonymous-case-workshop',mode:'synthetic',observations:validateObservations(input.observations),guess:input.guess??null,...(input.historyScenario?{historyScenario:history.exportSafe(input.historyScenario)}:{})};
}
export function importWorkshop(value) {
  if (typeof value==='string') { if (value.length>200000) fail(); try {value=JSON.parse(value);} catch {fail();} }
  if (!keys(value,['version','purpose','mode','observations','guess','historyScenario']) || value.version!==1 || value.purpose!=='anonymous-case-workshop' || value.mode!=='synthetic') fail();
  return exportWorkshop({observations:value.observations,guess:value.guess,...(value.historyScenario?{historyScenario:value.historyScenario}:{})});
}
/** Bridge existing anonymous blind export, dropping claimed derived metrics and label assessment. */
export function fromBlindLearning(value) {
  if (!keys(value,['version','mode','virtualTimeUnit','ended','spent','status','candidateCount','redundantCost','conflictCount','observations','assessment']) || value.version!==1 || value.mode!=='synthetic' || value.virtualTimeUnit!=='minute') fail();
  return exportWorkshop({observations:validateObservations(value.observations)});
}
