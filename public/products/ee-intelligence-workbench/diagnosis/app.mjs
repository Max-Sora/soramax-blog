import {readWorkspace} from './workspace.mjs';
import {makeReportBundle,readReportBundle,reportHtml,checkpointReview,makeHistoryReview,readTrainingInput} from './report.mjs';
import {scopeLines} from '../lib/history-scope.mjs';
import sampleTraining from '../samples/training-with-checkpoints.json' with {type:'json'};
import {createSession,CARDS,auditSolvability,validateTraining} from './training.mjs';import {generatePortfolio} from './portfolio.mjs';
import {validateProject,exportProject} from '../lib/project.mjs';import {computeChain} from '../lib/adapters.mjs';
let session=createSession(),language='zh',project={schema:'ee-project/1',projectId:'demo',records:[]};
const $=id=>document.getElementById(id),el=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
function safe(action){try{action();$('status').textContent='完成 / Completed';}catch(e){$('status').textContent=e.message+' · 当前记录保留 / State retained';}}
function scopeBlock(history,label){const box=el('div','');box.className='scope-summary';box.append(el('strong',label));for(const lang of ['zh','en'])for(const line of scopeLines(history,lang))box.append(el('p',line));return box;}
function showHistory(){const review=checkpointReview(session.export());$('history-review').textContent=JSON.stringify(review,null,2);const final=session.finalRecord().historyScenario;$('history-scopes').replaceChildren(...(final?.replayScope?[scopeBlock(final,'最终记录 / Final record')]:[]),...review.filter(p=>p.history?.replayScope).map(p=>scopeBlock(p.history,`检查点 / Checkpoint ${p.index}: ${p.event}`)));}
function clear(){showHistory(); $('retrospective').replaceChildren(); }
function download(name,text,type='application/json'){if(type==='application/json'&&new TextEncoder().encode(text).length>1048576)throw Error('1 MiB maximum');const url=URL.createObjectURL(new Blob([text],{type})),a=el('a','');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function render(){const s=session.state(),r=s.report,locked=s.frozen||s.replay!==null,limit=s.checkpoints.length>=101||s.observationCount>=100;
 $('cards').replaceChildren(...CARDS.map(card=>{const b=el('button',`${card.id} · ${card.cost}虚拟分钟`);b.dataset.card=card.id;b.disabled=locked||limit;b.onclick=()=>safe(()=>{session.select(card.id);clear();render();});return b;}));
 $('guess').value=s.record.guess??'';$('guess').disabled=locked;$('infer').disabled=locked||s.checkpoints.length>=101;$('confirmed').disabled=locked;$('submit').disabled=locked||s.checkpoints.length>=101;
 $('inject').disabled=locked||limit||!s.record.observations.some(o=>o.testId==='alpha'&&!o.retracted);
 $('trace').replaceChildren(...s.record.observations.map((o,i)=>{const row=el('div',`${i+1}. ${o.testId}=${o.value} · ${o.origin} ${o.retracted?'已撤回 / retracted':''}`);row.className='row';if(!o.retracted&&!locked){const b=el('button',`撤回 ${i+1}`);b.disabled=s.checkpoints.length>=101;b.onclick=()=>safe(()=>{session.retract(i);clear();render();});row.append(b);}return row;}));
 $('analysis').replaceChildren(el('h3',r.conclusion==='unknown'?'未知 / Unknown':'仅模型内可区分 / Identified in model'),el('p',`候选 ${r.analysis.candidateIds.join(', ')||'无'} · ${s.spent} 虚拟分钟 · ${r.feedback}`),el('pre',JSON.stringify({evidence:r.analysis.trace,conflicts:r.analysis.conflictSets,missing:r.minimumOmissions},null,2)));
 const audit=auditSolvability();$('paths').replaceChildren(el('p',s.reveal?`最低成本 ${s.reveal.minimumCost}；路径 ${JSON.stringify(s.reveal.minimalPaths)}`:`模型策略最坏成本 ${audit.optimalPolicy.worstCost} 虚拟分钟；当前最少补充 ${r.minimumOmissions.minimumCost??'冲突待复核'}`));
 $('matches').replaceChildren(...r.matches.slice(0,3).map(match=>{const row=el('div',`${match.id} · score ${match.score} · conflicts ${match.conflicts.join(';')||'none'} · missing ${match.missing.join(';')||'none'}`);row.className='row';const history=r.histories.find(h=>h.caseId===match.id);if(history)row.append(el('p',`合成复现 ${history.statistics.failures}/${history.statistics.denominator}；未知 ${history.statistics.unknown}`));const b=el('button','选择该合成历史');b.disabled=locked||s.checkpoints.length>=101;b.onclick=()=>safe(()=>{session.history(match.id);clear();render();});row.append(b);return row;}));
 if(r.suppliedHistory){const scope=scopeBlock(r.suppliedHistory,'导入历史 / Imported history');scope.id='supplied-scope';$('matches').append(scope,el('pre',JSON.stringify(r.suppliedHistory,null,2)));}
 const checkpoint=$('checkpoint');checkpoint.replaceChildren(el('option','最终记录 / Final'));checkpoint.firstChild.value='final';s.checkpoints.forEach((cp,i)=>{const o=el('option',`${i}: ${cp.event} · ${cp.record.observations.length} observations`);o.value=String(i);checkpoint.append(o);});checkpoint.value=s.replay===null?'final':String(s.replay);
 $('replay-info').textContent=s.replay===null?(s.frozen?'回导/揭晓只读 / Read-only':'当前实时模拟 / Live simulation'):`只读检查点 ${s.replay}；导出仍保留最终记录和全部检查点`;
 $('reveal').textContent=s.reveal?(s.reveal.scoreEligible?'证据支持的合成答题 / Evidence-supported synthetic answer':'未计分：猜中不等于证据充分 / Unscored: matching the label is insufficient')+'\n'+JSON.stringify(s.reveal,null,2):'';$('project').textContent=exportProject(project);
}
$('new').onclick=()=>safe(()=>{const next=createSession(Number($('seed').value));session=next;$('confirmed').checked=false;clear();render();});
$('inject').onclick=()=>safe(()=>{session.inject();clear();render();});$('infer').onclick=()=>safe(()=>{session.infer($('guess').value||null);clear();render();});
$('submit').onclick=()=>safe(()=>{session.submit($('guess').value,$('confirmed').checked);clear();render();});
$('sample-training').onclick=event=>{event.preventDefault();safe(()=>download('synthetic-training.json',JSON.stringify(validateTraining(sampleTraining))));};
$('export-training').onclick=()=>safe(()=>{const text=session.export();$('training-json').value=text;download('ee-training.json',text);});
function importTraining(text){session.import(readTrainingInput(text));$('confirmed').checked=false;clear();render();}
$('import').onclick=()=>safe(()=>importTraining($('training-json').value));
$('training-file').onchange=async()=>{try{const file=$('training-file').files[0];if(!file||file.size>1048576)throw Error('1 MiB maximum');const text=await file.text();importTraining(text);$('training-json').value=text;$('status').textContent='已回导，只读 / Imported read-only';}catch(e){$('status').textContent=e.message+' · State retained';}};
$('replay').onclick=()=>safe(()=>{session.replay($('checkpoint').value==='final'?null:Number($('checkpoint').value));clear();render();});
function report(lang){const output=generatePortfolio(session.export(),lang);const box=$('retrospective');box.replaceChildren(el('h3',lang==='zh'?'合成训练复盘 · 未闭环':'Synthetic retrospective · Open'),el('p',lang==='zh'?'全部分类证据未测；不是维修建议。':'All categorical evidence is unmeasured; no repair advice.'),el('pre',JSON.stringify({checkpoints:output.audit.checkpoints,links:output.audit.links,missing:output.audit.minimumOmissions},null,2)));download(`retrospective-${lang}.html`,output.html,'text/html');}
$('report-zh').onclick=()=>safe(()=>report('zh'));$('report-en').onclick=()=>safe(()=>report('en'));
$('language').onclick=()=>{language=language==='zh'?'en':'zh';document.documentElement.lang=language==='en'?'en':'zh-CN';$('language').textContent=language==='en'?'中文':'English';$('analysis').setAttribute('lang',document.documentElement.lang);};
$('open-project').onclick=()=>safe(()=>{const next=validateProject($('project-json').value);project=next;render();});
$('merge-metrics').onclick=()=>safe(()=>{const result=computeChain(project,'diagnosis',session.finalRecord(),Number($('run').value));project=result.project;render();});
$('export-project').onclick=()=>safe(()=>download('ee-project.json',exportProject(project)));
render();

let reportLanguage='zh';
function previewReport(bundle){const box=$('retrospective');box.replaceChildren(el('h3',bundle.language==='zh'?'已重算的中英交接复盘 · 未闭环':'Recomputed retrospective handoff · Open'),el('p','Python normalizer not run; categorical evidence remains unmeasured.'),scopeBlock(bundle.derived.audit.statistics,'报告证据范围 / Report evidence scope'),el('pre',JSON.stringify(bundle.derived,null,2)));paintEligibility(bundle);showHistory();}
for(const lang of ['zh','en'])$('report-'+lang).onclick=()=>safe(()=>{const bundle=makeReportBundle(session.export(),lang);reportLanguage=lang;previewReport(bundle);$('report-json').value=JSON.stringify(bundle);download(`retrospective-${lang}.html`,reportHtml(bundle),'text/html');});
$('report-bundle').onclick=()=>safe(()=>{const bundle=makeReportBundle(session.export(),reportLanguage);$('report-json').value=JSON.stringify(bundle);download('retrospective-handoff.json',JSON.stringify(bundle));});
function importReport(text){const bundle=readReportBundle(text);session.import(bundle.training);reportLanguage=bundle.language;$('confirmed').checked=false;clear();render();previewReport(bundle);$('report-json').value=JSON.stringify(bundle);}
$('report-import').onclick=()=>safe(()=>importReport($('report-json').value));
$('report-file').onchange=async()=>{try{const f=$('report-file').files[0];if(!f||f.size>1048576)throw Error('1 MiB maximum');importReport(await f.text());$('status').textContent='报告交接数据已重算并只读回导 / Recomputed report imported';}catch(e){$('status').textContent=e.message+' · State retained';}};
$('export-review').onclick=()=>safe(()=>{const data=makeHistoryReview(session.export());download('history-review.json',JSON.stringify(data));});
showHistory();

function paintEligibility(bundle){const box=el('section','');box.id='row-eligibility';box.append(el('h3','逐行统计资格 / Row eligibility'));const stats=bundle.derived.audit.statistics;box.append(el('p',stats?`失败 / failure ${stats.failures}；分母 / denominator ${stats.denominator}；比例 / rate ${stats.rate===null?'未知 / unknown':stats.rate}`:'未提供历史 / No history supplied'));for(const row of bundle.derived.audit.rowEligibility??[])box.append(el('p',`${row.index+1}. ${row.zh} ${row.en}`));$('retrospective').prepend(box);}
$('workspace-export').onclick=()=>{try{const state=session.state(),data=readWorkspace({schema:'ee-workspace/1',training:JSON.parse(session.export()),project,checkpoint:state.replay,reportLanguage,showReport:!!$('retrospective').children.length});download('ee-workspace.json',JSON.stringify(data));$('workspace-status').textContent='已保存已确认状态 / Confirmed state saved';}catch(e){$('workspace-status').textContent=e.message+' · State retained';}};
$('workspace-file').onchange=async()=>{try{const f=$('workspace-file').files[0];if(!f||f.size>1048576)throw Error('1 MiB maximum');const data=readWorkspace(await f.text()),next=createSession();next.import(data.training);next.replay(data.checkpoint);const report=data.showReport?makeReportBundle(data.training,data.reportLanguage):null;session=next;project=data.project;reportLanguage=data.reportLanguage;$('confirmed').checked=false;clear();render();if(report)previewReport(report);$('workspace-status').textContent='已恢复，只读 / Workspace restored read-only';}catch(e){$('workspace-status').textContent=e.message+' · State retained';}};
