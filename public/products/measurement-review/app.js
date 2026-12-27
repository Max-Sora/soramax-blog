'use strict';
if(typeof module!=='undefined')require('./batch.js');
const $=id=>document.getElementById(id); let reading=null, project={schema:'ee-project/1',projectId:'demo',records:[]};
function parseReading(text){
  const r=BatchReview.norm(text);
  if(r.status!=='ok')return {status:'review',reason:r.reason};
  const digits=r.value.replace(/[^0-9]/g,'').replace(/^0+/,'');
  if(digits.length>15)return {status:'review',reason:'precision_boundary'};
  const value=Number(r.value); if(!Number.isFinite(value))return {status:'review',reason:'precision_boundary'};
  return {status:'ok',kind:r.quantity,unit:r.unit,value};
}
function calibration(x1,y1,x2,y2,hx,hy){if(![x1,y1,x2,y2,hx,hy].every(Number.isFinite)||x1>=x2||y1>=y2||hx<=x1||hx>=x2)throw Error('训练点或盲检无效');let gain=(y2-y1)/(x2-x1),offset=y1-gain*x1;return {gain,offset,before_mV:(hy-hx)*1000,after_mV:((hy-offset)/gain-hx)*1000};}
function validProject(p){return globalThis.EEProject30.validateProject(p);}
function addRecord(p,projectId,record){validProject(p);if(p.projectId!==projectId)throw Error('项目不匹配');return validProject({...p,records:[...p.records,record]});}
if(typeof module!=='undefined'){require('./project.js');module.exports={parseReading,calibration,validProject,addRecord};}
if(typeof document!=='undefined'){
  $('reading').oninput=()=>{reading=null;$('reading-result').textContent='读数已更改，请重新规范化。'};
  for(const id of ['x1','y1','x2','y2','hx','hy']) $(id).oninput=()=>{$('result').textContent='参数已更改，盲检结果已失效，请重新计算。'};
  $('normalize').onclick=()=>{reading=parseReading($('reading').value);$('reading-result').textContent=JSON.stringify(reading,null,2)};
  $('calculate').onclick=()=>{try{const ids=['x1','y1','x2','y2','hx','hy'];if(ids.some(id=>!$(id).value.trim()))throw Error('数值不能为空');const r=calibration(...ids.map(id=>Number($(id).value)));$('result').textContent=`增益 ${r.gain.toFixed(6)}，偏移 ${r.offset.toFixed(6)} V\n盲检差值：校正前 ${r.before_mV.toFixed(4)} mV；校正后 ${r.after_mV.toFixed(4)} mV`}catch(e){$('result').textContent=e.message}};
  $('file').onchange=async e=>{try{let f=e.target.files[0];if(!f||f.size>1048576)throw Error('文件过大');let p=validProject(await f.text());if(p.projectId!==$('project').value)throw Error('项目不匹配');project=p;$('project-result').textContent=`已导入 ${p.records.length} 条`}catch(err){$('project-result').textContent=err.message;e.target.value=''}};
  $('add').onclick=()=>{try{if(!reading||reading.status!=='ok'||reading.kind!=='voltage')throw Error('请先规范化有效电压');project=addRecord(project,$('project').value,{id:$('record').value,kind:reading.kind,unit:reading.unit,value:reading.value,source:'meter'});$('project-result').textContent=`已保存 ${project.records.length} 条`}catch(e){$('project-result').textContent=e.message}};
  $('download').onclick=()=>{try{validProject(project);if(project.projectId!==$('project').value)throw Error('项目不匹配');let u=URL.createObjectURL(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}));let a=document.createElement('a');a.href=u;a.download='ee-project.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}catch(e){$('project-result').textContent=e.message}};
}
