import {createSession,maxBytes} from './bridge.mjs';
import {syntheticCalendar,supplement} from './example.mjs';
const $=id=>document.getElementById('hp-'+id),session=createSession();let revision=0;
const json=x=>JSON.stringify(x,null,2);
// Recovery is explicit and memory-only; reload recovery uses the user's exported file.
const restore=document.createElement('button');restore.id='hp-restore';restore.type='button';restore.textContent='恢复上次已验证输入';restore.disabled=true;$('export').after(restore);
restore.onclick=()=>{const p=session.current;if(!p)return;stage(json(p.calendar),json(p.supplement));$('status').textContent='已恢复上次已验证输入；请重新确认后验证。刷新页面后可导入此前下载的文件恢复。';};
function draft(){revision++;$('confirm').checked=false;$('status').textContent='草稿已变更，需重新确认；下方仍是上次已验证结果（如有）。';}
function fail(e){$('confirm').checked=false;$('status').textContent='失败，保留上次已验证结果：'+e.message;}
function stage(text,extra){draft();$('source').value=text;if(extra!==undefined)$('supplement').value=extra;}
for(const id of ['source','supplement'])$(id).addEventListener('input',draft);
$('confirm').addEventListener('change',()=>revision++);
$('sample').onclick=()=>{stage(json(syntheticCalendar()),json(supplement));$('status').textContent='新的合成输入已载入，尚未确认；可修改金额后验证。';};
$('current').onclick=()=>{try{const output=document.getElementById('output');if(document.getElementById('results').hidden||!output.textContent)throw Error('请先在上方计算有效的租约结果');const report=JSON.parse(output.textContent);stage(json(report.calendar),'{}');$('status').textContent='已复制上方当前日历草稿；购房独立字段仍未知，请核对并确认。';}catch(e){draft();fail(e);}};
$('file').onchange=async e=>{draft();const token=revision;const f=e.target.files?.[0];if(!f)return;try{if(f.size>maxBytes)throw Error('文件最多2MiB');const text=await f.text();if(token!==revision)return;stage(text,'{}');$('status').textContent='文件仅载入草稿；需重新确认并验证。回读包使用包内独立字段。';}catch(error){if(token===revision)fail(error);}finally{e.target.value='';}};
$('run').onclick=()=>{revision++;try{const p=session.accept($('source').value,$('supplement').value,$('confirm').checked);$('source').value=json(p.calendar);$('supplement').value=json(p.supplement);restore.disabled=false;$('result').textContent=json(p.result);$('export').disabled=false;$('status').textContent=p.result.ready?'验证通过：租约账本一致；HomePath独立字段齐备。仅兼容输入，不是资格或购房可行性结论。':'租约账本一致；独立字段未齐备：'+p.result.missing.join(', ');$('confirm').checked=false;}catch(e){fail(e);}};
$('export').onclick=()=>{try{const text=session.export(),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='homepath-calendar-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('status').textContent='已导出上次已验证结果；未验证的草稿不会进入文件。日期和金额仍可能敏感。';}catch(e){fail(e);}};
