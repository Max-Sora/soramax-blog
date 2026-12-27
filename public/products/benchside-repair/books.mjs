import {append,headers,rows,fmt,range,diff,pack,paperArchive,reopen,columns,cells,toCSV,auditLines} from './accounts.mjs'
export const samples={
 history:headers.history+'\r\nH-41,2026-11-20,boot,14000,18000,18500\r\nH-42,2026-12-05,heat,9000,12500,\r\n',
 cash:headers.cash+'\r\nE-61,H-41,2026-11-21,income,18500\r\nE-62,H-41,2026-12-01,refund,500\r\nE-63,H-41,2026-12-01,expense,3400\r\n'
}
const table=(cols,lines)=>'<div class="scroll"><table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+
 '</tr></thead><tbody>'+lines.map(list=>'<tr>'+list.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
export function breakdown(order,report,actual){
 const list=auditLines(order,{...report,claimedExtra:actual.extraCents})
 return '<h3>首版 → 当前 → 申报 / Quote audit</h3>'+table(['项目','首版','当前含授权','申报','偏离区间'],list.map(r=>[r.name,range(r.first),range(r.last),fmt(r.value),fmt(r.outside)]))+
  '<p class="note">偏离区间按最近边界计算，区间内为零。申报总额与重算差 / Claim − calculated　'+
  fmt(report.result.calculated===null?null:actual.totalCents-report.result.calculated)+'</p>'
}
export function showBooks({$,on,btn,row,input,w,data,lang,apply,save,msg,openTicket}){
 const t=(zh,en)=>lang?en:zh
 const list=rows(w,data)
 const totals=list.reduce((s,r)=>[s[0]+r.paid,s[1]+r.expense,s[2]+r.net],[0,0,0])
 const all=list.map(r=>'<option value="'+r.ticket+'">'+r.ticket+'</option>').join('')
 $('panel').innerHTML='<article class="journal"><div class="bar"><div><small>USD　/　LOCAL</small><h2>'+t('历史工单与收支','Ticket and cash journal')+'</h2></div>'+
 row(btn('bookLang',lang?'中文':'English'),btn('saveBooks','JSON · '+t('存档','Save')),btn('paperBooks','HTML · '+t('双语存档','Bilingual archive'),true))+'</div>'+
 '<p>'+t('导入匿名 CSV 或重新打开双语档案。H 为只读历史，IRV 为当前工作簿。收入不代表客户授权。','Import anonymous CSV or reopen an archive. H is historical, IRV is active. Income never grants approval.')+'</p>'+
 row('<label class="upload">'+t('选择 CSV / 存档','Open CSV / archive')+'<input type="file" multiple id="records" accept=".csv,.html,.json"></label>',btn('sampleBooks',t('预览样例','Preview sample')),btn('historyTemplate',t('工单模板','Ticket template')),btn('cashTemplate',t('收支模板','Cash template'))) +
 '<div id="previewBooks" role="status"></div><details><summary>'+t('格式与规则','Import rules')+'</summary><p>UTF-8 CSV · USD 整数美分 / integer cents · YYYY-MM-DD。H-1 至 H-999999，症状 slow / boot / heat / network。settledCents 留空代表待定。E-1 至 E-99999999，金额为正，income 收入、refund 退款、expense 支出。可关联工作簿中的 IRV-101 等编号。无引号、无身份或备注字段。</p><p>CSV files append as one batch. Duplicate IDs and unknown tickets reject the entire batch. Archives replace the journal and workbook only after confirmation. 500 historical tickets / 2,000 entries. 导入原工作簿会替换档案，请先保存。</p></details>'+
 '<div class="metric">'+t('实收净额 − 支出 = 现金净额','Payments after refunds − expenses = net cash')+'<strong>'+fmt(totals[0])+' − '+fmt(totals[1])+' = '+fmt(totals[2])+'</strong></div>'+
 (list.length?'<div class="form"><label>'+t('查看工单','Select ticket')+'<select id="focusTicket">'+all+'</select></label><label>'+t('按状态查看汇总','Filter rows')+'<select id="filterBooks"><option value="all">全部 / All</option><option value="gap">有差异 / Variance</option><option value="pending">待定 / Pending</option></select></label></div><div id="detail"></div><div id="tableBooks"></div>':'<p>尚无记录 / No records yet</p>')+
 row(btn('exportHistory','工单 CSV / Tickets'),btn('exportCash','收支 CSV / Cash'))+
 '<p class="note">偏离区间 / Outside = 结算超出当前区间的有符号金额。收款差 / Gap = 收入 − 退款 − 结算。缺结算证据显示待定，不代表未付款，缺少收支记录时列示零笔。历史金额仅按文件列示。工作簿日期按收机 UTC 日期显示。总计涵盖全部记录。</p></article>'
 const stage=async (files,replace)=>{
  let next
  if(replace)next=await reopen(files[0])
  else next={w,data:append(w,data,files),lang}
  if(!$('previewBooks')||$('previewBooks')!==panel)return
  const n=next.data
  panel.innerHTML='<div class="tint">'+(replace?'替换全部 / Replace all':'追加 / Append')+' · IRV '+next.w.book.orders.length+' · H '+n.history.length+' · E '+n.cash.length+
   row(btn('applyBooks','确认 / Apply',true),btn('cancelBooks','取消 / Cancel'))+'</div>'
  on('cancelBooks',()=>panel.replaceChildren())
  on('applyBooks',async()=>{await apply(next,replace);msg('已载入 / Loaded')})
 }
 const panel=$('previewBooks')
 on('records',async e=>{
  const files=[...e.target.files];e.target.value='';panel.replaceChildren()
  if(!files.length)return
  const csv=files.every(x=>/\.csv$/i.test(x.name))
  if(files.length>(csv?2:1)||files.some(x=>x.size>(csv?262144:2097152)))throw Error('选择一至两份 CSV 或一个档案 / Check file type and size')
  await stage(await Promise.all(files.map(f=>f.text())),!csv)
 },'onchange')
 on('bookLang',()=>apply({w,data,lang:1-lang},false))
 on('sampleBooks',()=>{panel.replaceChildren();return stage(Object.values(samples),false)})
 for(const [key,name] of [['history','History'],['cash','Cash']]){
  on(key+'Template',()=>save(key+'.csv',samples[key]))
  $('export'+name).disabled=!data[key].length
  on('export'+name,()=>save(key+'-export.csv',toCSV(data,key)))
 }
 on('saveBooks',async()=>save('archive.json',await pack(w,data,lang)))
 on('paperBooks',async()=>save('archive.html',paperArchive(w,data,await pack(w,data,lang))))
 if(!list.length)return
 function display(){
  const r=list.find(x=>x.ticket===$('focusTicket').value)
  const records=data.cash.filter(e=>e.ticket===r.ticket)
  $('detail').innerHTML='<h3>'+r.ticket+' · '+t('结算减区间下限 / 上限','Settlement minus lower / upper bound')+'</h3>'+
   '<p>'+t('首版','First')+' '+diff(r.versusFirst)+'　·　'+t('当前','Current')+' '+diff(r.versusLast)+'</p>'+
   (r.ticket.startsWith('IRV-')?btn('auditTicket','逐项核对 / Item audit'):'')+
   (records.length?table(['ID','日期 / Day','类别 / Type','USD'],records.map(e=>[e.entry,e.day,e.type,fmt(e.cents)])):'<p>无收支记录 / No cash events</p>')
  on('auditTicket',()=>openTicket(+r.ticket.slice(4)))
  const filter=$('filterBooks').value
  const selected=list.filter(x=>filter==='all'||(filter==='pending'?x.settled===null:x.gap||x.outside))
  $('tableBooks').innerHTML='<h3>'+selected.length+' '+t('张工单','tickets')+'</h3>'+table(columns,selected.map(cells))
 }
 on('focusTicket',display,'onchange');on('filterBooks',display,'onchange');display()
}
