'use strict';
const api=globalThis.BootEvidence, $=id=>document.getElementById(id);
let scenario=api.validate(api.example());
const labels={supports:'支持该假设',against:'反对该假设',unknown:'结果未知',observation:'观察记录',claim:'转述 / 猜测'};
function element(tag,text,className) {const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;return node;}
function safe(fn){try{fn();$('error').hidden=true;}catch(error){$('error').textContent=`载入失败，保留当前记录。${error.message}`;$('error').hidden=false;}}
function render(){
  const result=api.replay(scenario,Number($('cursor').value));
  const visible=api.filterRecords(result,$('stage').value,$('status').value);
  $('position').textContent=`${result.count} / ${result.total} 条 · ${result.records.at(-1)?.minute ?? 0} min${result.importedPartial ? ` · 导入片段 ${result.total}/${result.sourceTotal}（来源声明）` : ''}`;
  $('prev').disabled=result.count===0;$('next').disabled=result.count===result.total;
  $('kind').textContent=scenario.kind==='simulation'?'仿真记录':'实测记录 · 提交者声明';
  $('stages').replaceChildren(...result.stages.map(stage=>{
    const node=element('div',stage.label,stage.observed?'seen':'');node.append(element('small',stage.observed?`${stage.records} 条记录`:'缺少记录'));return node;
  }));
  $('record-count').textContent=`展示 ${visible.length} / 已纳入 ${result.count}`;
  $('timeline').replaceChildren();
  visible.forEach(record=>{
    const event=element('article','', 'event');event.id=record.id;
    event.append(element('small',`${record.id} · T+${record.minute} min · 会话 ${record.session}`),element('h3',`${api.stages[record.stage]} · ${api.hypotheses[record.hypothesis].label}`),element('p',`${labels[record.result]} · ${labels[record.basis]}`),element('p',record.complete?'覆盖记录完整（提交声明）':'覆盖信息缺失',record.complete?'':'flags'));
    $('timeline').append(event);
  });
  if(!visible.length)$('timeline').append(element('p','当前回放时点和筛选下没有记录。','empty'));
  $('findings').replaceChildren();
  result.findings.forEach(finding=>{
    const card=element('article','','finding');card.dataset.hypothesis=finding.id;card.dataset.status=finding.status;
    card.append(element('h3',finding.label),element('span',api.statuses[finding.status],`badge ${finding.status}`));
    if(finding.conflict)card.append(element('p','冲突证据并存','flags'));
    card.append(element('p',finding.reason));
    const links=element('div','','links');
    finding.evidenceIds.forEach(id=>{
      const link=element('a',id);link.href=`#${id}`;
      link.addEventListener('click',()=>{ $('stage').value='all';$('status').value='all';render(); });
      links.append(link);
    });
    card.append(links);$('findings').append(card);
  });
}
function load(input){
  const next=api.validate(input);scenario=next;$('cursor').max=next.records.length;$('cursor').value=next.records.length;
  $('input').value=JSON.stringify(next,null,2);$('stage').value='all';$('status').value='all';render();
}
for(const [key,value] of Object.entries(api.stages)){const option=element('option',value);option.value=key;$('stage').append(option);}
for(const [key,value] of Object.entries(api.statuses)){const option=element('option',value);option.value=key;$('status').append(option);}
['cursor','stage','status'].forEach(id=>$(id).addEventListener('input',render));
$('prev').addEventListener('click',()=>{$('cursor').value=Number($('cursor').value)-1;render();});
$('next').addEventListener('click',()=>{$('cursor').value=Number($('cursor').value)+1;render();});
$('end').addEventListener('click',()=>{$('cursor').value=scenario.records.length;render();});
$('sample').addEventListener('click',()=>safe(()=>load(api.example())));
$('load').addEventListener('click',()=>safe(()=>{if($('input').value.length>256000)throw new Error('Input too large');load(JSON.parse($('input').value));}));
$('file').addEventListener('change',async event=>{
  const file=event.target.files[0];if(!file)return;
  try{if(file.size>256000)throw new Error('Input too large');const text=await file.text();safe(()=>load(JSON.parse(text)));}
  catch(error){$('error').textContent=error.message;$('error').hidden=false;}
});
$('export').addEventListener('click',()=>{
  const data=api.handoff(scenario,Number($('cursor').value));
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='anonymous-boot-handoff.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
load(scenario);
