import { trialAPI, importWorkshop, exportWorkshop, inspect, archiveFor } from './workshop.mjs';

const fail=()=>{throw Error('Invalid synthetic training record');};
const keys=(obj,allowed)=>obj && typeof obj==='object' && !Array.isArray(obj) && Object.keys(obj).every(key=>allowed.includes(key));
/** Run the existing blind engine, preserving checkpoints before conflicts/retractions alter the view. */
export function runSyntheticTraining(seed=17) {
  const trial=trialAPI.createTrial(seed);
  trialAPI.selectEvidence(trial,'alpha');
  const checkpoints=[];
  const save=guess=>{const record=exportWorkshop({observations:trialAPI.viewTrial(trial).observations,guess});checkpoints.push({record});};
  const wrong=['H1','H2','H3','H4'].find(id=>!trialAPI.viewTrial(trial).analysis.candidateIds.includes(id));
  save(wrong);
  const alpha=trialAPI.viewTrial(trial).observations[0].value;
  trialAPI.selectEvidence(trial,'mirror',alpha==='low'?'high':'low');
  save(wrong);
  trialAPI.retractEvidence(trial,1);
  trialAPI.selectEvidence(trial,'alpha'); // deliberate redundant paid observation
  save(wrong);
  trialAPI.finishTrial(trial,wrong); // actual submission; the exported workshop never includes the hidden label
  const workshop=exportWorkshop({observations:trialAPI.viewTrial(trial).observations,guess:wrong,historyScenario:archiveFor('sim-3')});
  return validateTraining({version:1,kind:'synthetic-training',workshop,checkpoints});
}
export function validateTraining(value) {
  if(typeof value==='string'){if(value.length>250000)fail();try{value=JSON.parse(value);}catch{fail();}}
  if(value?.purpose==='anonymous-case-workshop')return {version:1,kind:'synthetic-training',workshop:importWorkshop(value),checkpoints:[]};
  if(!keys(value,['version','kind','workshop','checkpoints'])||value.version!==1||value.kind!=='synthetic-training'||!Array.isArray(value.checkpoints)||value.checkpoints.length>8)fail();
  const workshop=importWorkshop(value.workshop);
  const checkpoints=value.checkpoints.map(item=>{if(!keys(item,['record']))fail();return {record:importWorkshop(item.record)};});
  return {version:1,kind:'synthetic-training',workshop,checkpoints};
}
export function adaptTraining(value) {
  const training=validateTraining(value);
  const report=inspect(training.workshop);
  const observations=training.workshop.observations;
  const attempts=training.workshop.historyScenario?.attempts??[];
  if(observations.length+attempts.length>20 || observations.length+attempts.length+1>30)throw Error('Casebook capacity exceeded; refusing to truncate evidence');
  const evidence=[];const timeline=[];const links=[];
  let minute=0;
  for(const [i,item] of observations.entries()){
    const id=`E${evidence.length+1}`;
    evidence.push({source:'synthetic_fixture',reading:'unmeasured'});
    const cost=trialAPI.TESTS.find(card=>card.id===item.testId).cost;minute+=cost;
    timeline.push({minute,action:'reading_check',outcome:'inconclusive',evidence:[id]});
    links.push({evidenceId:id,kind:'card',index:i,card:item.testId,value:item.value,origin:item.origin,retracted:item.retracted,virtualCost:cost});
  }
  const offset=minute;
  // Sort only the portfolio timeline; original attempt order, duplicate rows and scope remain untouched in training.
  for(const [i,item] of attempts.map((item,index)=>({item,index})).sort((a,b)=>a.item.minute-b.item.minute||a.index-b.index).map(({item,index})=>[index,item])){
    const id=`E${evidence.length+1}`;evidence.push({source:'synthetic_fixture',reading:'unmeasured'});
    minute=offset+item.minute;
    timeline.push({minute,action:'observe',outcome:item.outcome==='failure'?'failed':'inconclusive',evidence:[id]});
    links.push({evidenceId:id,kind:'attempt',index:i,attempt:item.attempt,outcome:item.outcome,complete:item.complete,durationSeconds:item.durationSeconds,relativeMinute:item.minute});
  }
  timeline.push({minute,action:'symptom_retest',outcome:'inconclusive',evidence:[]});
  const casebookInput={cases:[{kind:'simulation',symptom:'black_screen',conclusion:'needs_further_testing',confidence:'low',evidence,timeline}]};
  return {training,casebookInput,audit:{mode:'synthetic',closed:false,links,checkpoints:training.checkpoints.map((item,index)=>({index,guess:item.record.guess,feedback:inspect(item.record).feedback,analysis:inspect(item.record).analysis})),finalFeedback:report.feedback,candidates:report.analysis.candidateIds,minimumOmissions:report.minimumOmissions,statistics:report.suppliedHistory,notice:'Categorical simulation evidence is not a physical reading. Missing retest remains open.'}};
}
export function roundtripTraining(value) {
  const safe=validateTraining(value);const before=adaptTraining(safe);
  const after=adaptTraining(JSON.stringify(safe));
  return {equal:JSON.stringify(before)===JSON.stringify(after),workshopReimported:JSON.stringify(importWorkshop(safe.workshop))===JSON.stringify(safe.workshop),mode:'synthetic'};
}
