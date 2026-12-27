import {createBinding} from './binding.mjs';
import {exportExpense,readExpense,expenseFragment} from './expenses.mjs';
import expenseSample from './expense-sample.mjs';
import {confirmationDraft,confirmTransfer,canonicalTransfer} from './transfer-confirm.mjs';
import {mergeSnapshot,snapshotBackup,restoreSnapshot} from './snapshot.mjs';
import sample from './sample.mjs';
import {rebuildSelection} from './selection.mjs';
import {calculate,parse,exportReplay,reloadReplay,importMoves,applyPreferences} from './workflow.mjs';
const $=id=>document.getElementById(id);let current=null,expense=null,transfer=null,revision=0;
const snapshotGate=createBinding(),resultGate=createBinding(),expenseGate=createBinding(),transferGate=createBinding();
const snapshotSignature=()=>JSON.stringify([$ ('listings').value,$('baseline').value,$('backupFormat').value]);
const resultSignature=()=>JSON.stringify([$ ('listings').value,$('config').value,$('preferences').value]);
const expenseSignature=()=>JSON.stringify([$ ('expenseBasis').value]);
const transferSignature=()=>JSON.stringify([$ ('listings').value,$('transferDecisions').value]);
function clearTransfer(){transfer=null;transferGate.invalidate();$('transferExport').disabled=true;$('transferResult').textContent='需重新确认或回读';try{const d=parse($('transferDecisions').value);d.acknowledgeUnknownFees=false;for(const i of d.items??[])i.confirmTerm=false;$('transferDecisions').value=JSON.stringify(d,null,2);}catch{}}
function invalidateResults(){current=null;resultGate.invalidate();$('export').disabled=true;$('exportEndpoints').disabled=true;$('results').hidden=true;}
function invalidateSnapshot(){snapshotGate.invalidate();$('downloadBackup').disabled=true;$('backupConsent').checked=false;$('snapshotStatus').textContent='预览未绑定当前输入，请重新预览';}
function clearApprovals(){revision++;invalidateResults();invalidateSnapshot();clearTransfer();$('confirm').checked=false;$('expenseConsent').checked=false;$('replace').checked=false;$('preferenceReview').textContent='';}
function edited(){clearApprovals();$('status').textContent='输入或操作变更，旧确认已清除';}
function clearExpense(){expense=null;expenseGate.invalidate();$('expenseExport').disabled=true;$('expenseConsent').checked=false;$('replace').checked=false;$('expenseResult').textContent='费用结果需重新计算或回读';}
function syncSelection(config){$('preferences').value=JSON.stringify(rebuildSelection($('preferences').value,config),null,2);$('preferenceReview').textContent='';}
for(const id of ['listings','config','baseline','preferences','moves'])$(id).addEventListener('input',edited);
$('backupFormat').onchange=edited;
$('confirm').onchange=()=>{revision++;invalidateResults();};
for(const id of ['backupConsent','expenseConsent','replace'])$(id).addEventListener('change',()=>{revision++;});
$('expensePerson').onchange=edited;
function downloadJson(text,name){const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function fail(prefix,e){$('status').textContent=prefix+e.message;}
function table(target,head,rows){const t=document.createElement('table');for(const [i,row]of [head,...rows].entries()){const tr=document.createElement('tr');for(const value of row){const td=document.createElement(i===0?'th':'td');td.textContent=String(value);tr.append(td);}t.append(tr);}$(target).replaceChildren(t);}
function show(report){$('results').hidden=false;$('output').textContent=JSON.stringify(report,null,2);table('compare',['候选/月数','端点','月支出','搬入','首月现金','全期现金','净成本','现金月均','净月均','固定净费'],report.comparison.flatMap(r=>r.range.map((end,i)=>[r.title+'/'+r.months,i===0?'低假设':'高假设',...['recurring','moveIn','firstMonthCash','grossCash','netCost','monthlyAverageCash','netAverage','fixedNet'].map(k=>end[k].toFixed(2))])));table('months',['月份','租金','费用','搬家','现金出','现金入'],report.calendar.months.map(r=>[r.month,r.rentCents,r.feesCents,r.movingCents,r.cashOutCents,r.cashInCents]));
 const points=report.sensitivity;const lo=Math.min(...points.map(p=>p.netAverageLow)),hi=Math.max(...points.map(p=>p.netAverageHigh));const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 700 160');svg.setAttribute('aria-label','第一候选水电假设与净月均成本');svg.setAttribute('role','img');for(const key of ['netAverageLow','netAverageHigh']){const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('points',points.map((p,i)=>`${20+i*660/(points.length-1)},${140-(p[key]-lo)/Math.max(1,hi-lo)*120}`).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke',key.endsWith('Low')?'#4088ce':'#ce8640');line.setAttribute('stroke-width','3');svg.append(line);}$('curve').replaceChildren(svg);$('status').textContent=`计算通过：${report.calendar.months.length}个月；搬家${report.calendar.totals.movingCents}分；共同期限盈亏平衡：${report.breakEven.status}`;}

$('sample').onclick=()=>{appliedModelBinding=null;edited();$('listings').value=JSON.stringify(sample.listings,null,2);$('config').value=JSON.stringify(sample.config,null,2);syncSelection(sample.config);$('status').textContent='合成案例已载入；旧预览及确认已失效';};
$('run').onclick=()=>{invalidateResults();try{if(!$('confirm').checked)throw Error('请明确确认USD及费用假设');const c=parse($('config').value);c.acknowledged=true;modelBudgetGuard(c);const report=calculate($('listings').value,c);current={text:$('listings').value,config:c,report};resultGate.bind(resultSignature(),current);show(report);$('export').disabled=false;$('exportEndpoints').disabled=false;}catch(e){$('confirm').checked=false;fail('计算失败：',e);}};
function activeResult(){if(!$('confirm').checked)throw Error('需重新确认');const r=resultGate.take(resultSignature());modelBudgetGuard(r.config);return r;}
$('export').onclick=()=>{try{const c=activeResult();downloadJson(JSON.stringify(exportReplay(c.text,c.config),null,2),'rentscope-replay.json');}catch(e){edited();fail('导出拒绝：',e);}};
$('exportEndpoints').onclick=()=>{try{const c=activeResult();downloadJson(JSON.stringify({schema:'rentscope.cost-endpoints.v1',currency:'USD',unit:'per selected person',comparison:c.report.comparison},null,2),'rentscope-endpoints.json');}catch(e){edited();fail('导出拒绝：',e);}};
$('screen').onclick=()=>{edited();try{const s=parse($('preferences').value);const r=applyPreferences($('listings').value,parse($('config').value),s.preferences,s.candidateIds);$('config').value=JSON.stringify(r.config,null,2);$('preferenceReview').textContent=JSON.stringify(r.review,null,2);$('status').textContent='偏好逐项审查及31模块回读通过；请重新确认比较';}catch(e){fail('偏好失败，保留输入：',e);}};
$('applyMoves').onclick=()=>{try{const replace=$('replace').checked;edited();const c=importMoves(parse($('config').value),parse($('moves').value),replace);$('config').value=JSON.stringify(c,null,2);$('status').textContent='搬家费已更新；替换及费用确认已消耗，请重新确认计算';}catch(e){fail('费用拒绝：',e);}};
$('mergeSnapshot').onclick=()=>{invalidateSnapshot();try{const sig=snapshotSignature();const plan=mergeSnapshot($('listings').value,$('baseline').value);const bytes=snapshotBackup($('listings').value,$('baseline').value,$('backupFormat').value);snapshotGate.bind(sig,{count:plan.count,bytes});$('snapshotStatus').textContent=`合并预览通过：${plan.count}条；仅可下载本次预览的原字段备份`;$('downloadBackup').disabled=false;}catch(e){$('snapshotStatus').textContent=e.message;}};
$('downloadBackup').onclick=()=>{try{if(!$('backupConsent').checked)throw Error('请重新确认原字段备份隐私提示');const preview=snapshotGate.take(snapshotSignature());downloadJson(preview.bytes,'rentscope-snapshot.json');$('snapshotStatus').textContent=`已下载本次预览${preview.count}条原字段备份`;}catch(e){invalidateSnapshot();$('snapshotStatus').textContent=e.message;}};
async function readFileEvent(event,validate,apply,prefix){const f=event.target.files?.[0];edited();const token=revision;if(!f)return;try{if(f.size>2097152)throw Error('最多2MiB');const value=validate(await f.text());if(token!==revision)return;clearApprovals();apply(value);}catch(e){if(token!==revision)return;clearApprovals();if(prefix==='恢复')$('snapshotStatus').textContent='恢复失败（保留输入，旧确认清除）：'+e.message;fail(prefix+'失败（保留输入，旧确认清除）：',e);}}
$('restoreSnapshot').onchange=e=>readFileEvent(e,restoreSnapshot,text=>{$('listings').value=text;$('baseline').value='';$('snapshotStatus').textContent='原字段恢复成功；须重新预览并确认';},'恢复');
$('reload').onchange=e=>readFileEvent(e,t=>reloadReplay(parse(t)),r=>{$('listings').value=r.listingText;$('config').value=JSON.stringify(r.config,null,2);syncSelection(r.config);show(r.report);$('status').textContent='回放复算一致；仅供复核，请重新确认和计算后转出';},'导入');
$('expenseBasis').addEventListener('input',()=>{edited();clearExpense();});
$('expenseSample').onclick=()=>{edited();clearExpense();$('expenseBasis').value=JSON.stringify(expenseSample,null,2);};
function showExpense(packet){readExpense(packet);expense=packet;expenseGate.bind(expenseSignature(),packet);$('expenseResult').textContent=JSON.stringify(packet.result,null,2);$('expenseExport').disabled=false;}
$('expenseRun').onclick=()=>{edited();clearExpense();try{modelExpenseGuard();showExpense(exportExpense(parse($('expenseBasis').value)));}catch(e){fail('费用拒绝：',e);}};
$('expenseExport').onclick=()=>{try{modelExpenseGuard();downloadJson(JSON.stringify(expenseGate.take(expenseSignature()),null,2),'rentscope-moving-expense.json');}catch(e){clearExpense();fail('费用导出拒绝：',e);}};
$('expenseReload').onchange=e=>{clearExpense();return readFileEvent(e,t=>{const p=parse(t);readExpense(p);return p;},p=>{$('expenseBasis').value=JSON.stringify(p.basis,null,2);showExpense(p);$('status').textContent='费用包回读复算一致；个人及替换须重新确认';},'费用回读');};
$('expenseApply').onclick=()=>{try{const consent=$('expenseConsent').checked,replace=$('replace').checked;const person=$('expensePerson').value;edited();modelExpenseGuard();const packet=expenseGate.take(expenseSignature());if(!consent)throw Error('须确认当前个人别名');const fragment=expenseFragment(packet,person);const c=importMoves(parse($('config').value),fragment,replace);$('config').value=JSON.stringify(c,null,2);$('moves').value=JSON.stringify(fragment);appliedModelBinding=modelExpenseBinding?{...modelExpenseBinding,moves:JSON.stringify(c.plan.moves)}:null;$('status').textContent='仅当前个人份额已替换；个人/替换确认已消耗，请重新确认计算';}catch(e){$('expenseConsent').checked=false;$('replace').checked=false;fail('费用转入拒绝：',e);}};
$('transferDecisions').addEventListener('input',()=>{revision++;transfer=null;transferGate.invalidate();$('transferExport').disabled=true;$('transferResult').textContent='确认输入已更改，须重算';});
$('transferDraft').onclick=()=>{edited();try{$('transferDecisions').value=JSON.stringify(confirmationDraft($('listings').value,parse($('config').value).settings),null,2);}catch(e){fail('模板失败：',e);}};
function showTransfer(doc){transfer=canonicalTransfer(doc);transferGate.bind(transferSignature(),transfer);$('transferResult').textContent=JSON.stringify(transfer,null,2);$('transferExport').disabled=false;}
$('transferRun').onclick=()=>{transfer=null;transferGate.invalidate();$('transferExport').disabled=true;try{showTransfer(confirmTransfer($('listings').value,parse($('transferDecisions').value)));$('status').textContent='逐项合同确认及原桥回读通过；无日期计划补造';}catch(e){clearTransfer();fail('合同确认拒绝：',e);}};
$('transferExport').onclick=()=>{try{downloadJson(JSON.stringify(transferGate.take(transferSignature()),null,2),'rentscope-confirmed-comparison.json');}catch(e){clearTransfer();fail('合同导出拒绝：',e);}};
$('transferReload').onchange=e=>readFileEvent(e,t=>canonicalTransfer(parse(t)),r=>{showTransfer(r);$('status').textContent='已确认比较转出回读一致；当前工作流仍须重新确认';},'合同回读');
$('print').onclick=()=>window.print();

document.addEventListener('rentscope:model-change',edited);

let modelExpenseBinding=null,appliedModelBinding=null;
function modelRequestText(){return document.getElementById('modelRequest')?.value??'';}
function costsOnly(text){const b=parse(text);return JSON.stringify({schema:b.schema,currency:b.currency,redacted:b.redacted,trips:b.trips});}
document.addEventListener('rentscope:model-expense',e=>{modelExpenseBinding={...e.detail,costs:costsOnly($('expenseBasis').value)};});
function modelExpenseGuard(){if(!modelRequestText().trim())return;if(!modelExpenseBinding||modelExpenseBinding.requestText!==modelRequestText()||modelExpenseBinding.solutionText!==$('modelSolution').value||modelExpenseBinding.costs!==costsOnly($('expenseBasis').value))throw Error('当前请求没有匹配的新解费用，请重新求解并核验转入');}
function modelBudgetGuard(config){if(!modelRequestText().trim())return;if(!appliedModelBinding||appliedModelBinding.requestText!==modelRequestText()||appliedModelBinding.solutionText!==$('modelSolution').value||appliedModelBinding.moves!==JSON.stringify(config.plan.moves))throw Error('当前搬家请求尚未以匹配的新解确认入账，禁止沿用旧预算');}
