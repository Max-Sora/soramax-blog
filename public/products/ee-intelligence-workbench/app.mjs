import {validateProject,mergeProjects,exportProject} from './lib/project.mjs';
import {computeChain} from './lib/adapters.mjs';
import {getFormula,exampleInput} from './lib/formula.mjs';
import * as blind from './lib/blind.mjs';
import {exportWorkshop,archiveFor} from './lib/workshop.mjs';
const $=id=>document.getElementById(id),el=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
let project={schema:'ee-project/1',projectId:'demo',records:[]},trial=blind.createTrial(17);
const example={schema:'ee-project/1',projectId:'demo',records:[{id:'retained.pcb',kind:'board-revision',unit:'1',value:2,source:'synthetic-pcb'}]};
function show(){ $('project').textContent=exportProject(project);}
function safe(action){try{action();$('status').textContent='完成 / Completed';}catch(e){$('status').textContent=e.message+' · 当前工程保留 / Project retained';}}
function native(){return exportWorkshop({observations:blind.viewTrial(trial).observations,guess:blind.viewTrial(trial).result?.guess??null,historyScenario:archiveFor('sim-3')});}
function render(){const chain=$('chain').value;$('result').textContent='';$('diagnosis').hidden=chain!=='diagnosis';$('inputs').replaceChildren();if(chain==='diagnosis')return;const f=getFormula(chain==='measurement'?'difference':'total');for(const input of f.inputs){const label=el('label',input.name+' / '+input.unit);const value=el('input','');value.type='number';value.step='any';value.value=input.example.value;value.dataset.name=input.name;value.dataset.unit=input.unit;value.oninput=()=>{$('result').textContent='输入已改变 / Recalculate';};label.append(value);$('inputs').append(label);}}
function download(name,value){const payload=typeof value==='string'?value:JSON.stringify(value);if(new TextEncoder().encode(payload).byteLength>1048576)throw Error('1 MiB maximum');const url=URL.createObjectURL(new Blob([payload],{type:'application/json'})),a=el('a','');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('example').onclick=()=>safe(()=>{project=validateProject(example);$('incoming').value=exportProject(project);show();});
$('open-project').onclick=()=>safe(()=>{const next=validateProject($('incoming').value);project=next;show();});
$('merge').onclick=()=>safe(()=>{const next=mergeProjects(project,$('incoming').value);project=next;show();});
$('file').onchange=async()=>{try{const file=$('file').files[0];if(!file||file.size>1048576)throw Error('1 MiB maximum');const text=await file.text();const next=mergeProjects(project,text);project=next;$('incoming').value=text;show();$('status').textContent='工程已合并 / Imported';}catch(e){$('status').textContent=e.message+' · Project retained';}};
$('export').onclick=()=>safe(()=>download('ee-project.json',exportProject(project)));

$('chain').onchange=render;
$('execute').onclick=()=>safe(()=>{const chain=$('chain').value;const input=chain==='diagnosis'?native():Object.fromEntries([...$('inputs').querySelectorAll('input')].map(i=>[i.dataset.name,{value:i.valueAsNumber,unit:i.dataset.unit}]));const out=computeChain(project,chain,input,Number($('run').value));project=out.project;show();$('result').textContent=JSON.stringify(out.result,null,2);});
show();render();
