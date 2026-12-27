import {solve} from './model-solver.mjs';import {parse} from './workflow.mjs';
const $=id=>document.getElementById(id);let sequence=0;
for(const id of ['modelRequest','modelSolution'])$(id).addEventListener('input',()=>sequence++);
$('browserSolve').onclick=async()=>{const token=++sequence,text=$('modelRequest').value;$('modelSolution').value='';$('modelSolution').dispatchEvent(new Event('input',{bubbles:true}));const current=sequence;
 try{if(!$('modelConsent').checked)throw Error('须确认仅为合成模型');$('browserSolve').disabled=true;const result=await solve(parse(text));if(current!==sequence||text!==$('modelRequest').value)return;$('modelSolution').value=JSON.stringify(result,null,2);$('modelSolution').dispatchEvent(new Event('input',{bubbles:true}));if(result.status==='optimal')$('modelVerify').click();else $('modelResult').textContent='未生成可转入行程：'+result.status;
 }catch(e){if(current===sequence)$('modelResult').textContent='网页求解拒绝：'+e.message;}finally{$('browserSolve').disabled=false;}};
