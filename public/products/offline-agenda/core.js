'use strict';
globalThis.AgendaCore=(()=>{
function dec(s){let out='';for(let i=0;i<s.length;i++){if(s[i]!=='\\'){out+=s[i];continue}if(++i>=s.length||!/[nN,;\\]/.test(s[i]))throw Error('无效转义');out+=/[nN]/.test(s[i])?'\n':s[i]}return out} const enc=s=>s.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
function utc(s){if(!/^\d{8}T\d{6}Z$/.test(s))throw Error('只支持 UTC 秒精度时间');const iso=`${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}T${s.slice(9,11)}:${s.slice(11,13)}:${s.slice(13,15)}Z`;const d=new Date(iso);if(!Number.isFinite(+d)||d.toISOString()!==iso.replace('Z','.000Z'))throw Error('无效日期');return iso}
function parse(text){if(new TextEncoder().encode(text).length>1048576)throw Error('文件超过 1 MiB');const lines=[];for(const l of text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').split('\n')){if(/^[ \t]/.test(l)){if(!lines.length)throw Error('非法折行');lines[lines.length-1]+=l.slice(1)}else if(l)lines.push(l)}if(lines.shift()!=='BEGIN:VCALENDAR'||lines.pop()!=='END:VCALENDAR')throw Error('需要完整 VCALENDAR');let e=null,out=[];for(const l of lines){if(l==='BEGIN:VEVENT'){if(e)throw Error('嵌套事件');e={};continue}if(l==='END:VEVENT'){if(!e||!e.UID||!e.SUMMARY||!e.DTSTART||!e.DTEND)throw Error('事件缺少必填字段');out.push({id:e.UID,title:e.SUMMARY,start:e.DTSTART,end:e.DTEND,location:e.LOCATION||''});e=null;continue}if(!e){if(/^(VERSION|PRODID|CALSCALE|METHOD):/.test(l))continue;throw Error('不支持的组件或字段')}const i=l.indexOf(':');if(i<0)throw Error('无效字段');const key=l.slice(0,i),v=l.slice(i+1);if(!['UID','SUMMARY','DTSTART','DTEND','LOCATION','DTSTAMP','DESCRIPTION'].includes(key)||key in e)throw Error('不支持或重复字段: '+key);e[key]=key==='DTSTART'||key==='DTEND'?utc(v):dec(v)}if(e||!out.length||out.length>200)throw Error('事件数须为 1–200 且组件完整');validate(out);return out}
function validate(rows){let ids=new Set;for(const e of rows){if(!e.id||!e.title||ids.has(e.id))throw Error('UID 必须唯一且标题非空');ids.add(e.id);for(const v of [e.start,e.end]){if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v.replace('Z','.000Z'))throw Error('无效 UTC 时间')}if(Date.parse(e.start)>=Date.parse(e.end))throw Error('结束时间必须晚于开始时间')}}
function solve(rows,minutes,routes=[],strategy='xagenda'){
 if(!['xevent','xagenda'].includes(strategy))throw Error('请选择排程策略');
 validate(rows);if(!Number.isInteger(minutes)||minutes<0||minutes>1440)throw Error('转场须为 0–1440 整数分钟');
 if(!Array.isArray(routes)||routes.length>400)throw Error('有向转场必须为不超过 400 条的数组');const routeMap=new Map();for(const r of routes){if(!r||typeof r.from!=='string'||typeof r.to!=='string'||!Number.isInteger(r.minutes)||r.minutes<0||r.minutes>1440)throw Error('有向转场须含 from、to 字符串及 0–1440 整数分钟');const key=JSON.stringify([r.from,r.to]);if(routeMap.has(key))throw Error('有向转场重复');routeMap.set(key,r.minutes)}
 for(const e of rows){if(e.weight===undefined)e.weight=1;if(!Number.isInteger(e.weight)||e.weight<0||e.weight>1000)throw Error('权重须为 0–1000 整数')}
 const gap=minutes*60000,conflicts=[];
 const reasons=(a,b)=>{const r=[];if(a.group&&a.group===b.group)r.push('互斥组 '+a.group);const [x,y]=[a,b].sort((m,n)=>Date.parse(m.start)-Date.parse(n.start));const mins=routeMap.get(JSON.stringify([x.location||'',y.location||'']))??minutes;if(Date.parse(x.end)+mins*60000>Date.parse(y.start))r.push('时间或转场冲突');return r};
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const why=reasons(rows[i],rows[j]);if(why.length)conflicts.push({a:rows[i].id,b:rows[j].id,reasons:why})}
 const mandatory=rows.filter(e=>e.required), blocked=conflicts.filter(c=>mandatory.some(e=>e.id===c.a)&&mandatory.some(e=>e.id===c.b));
 if(blocked.length)return {feasible:false,optimal:false,ids:[],conflicts,blocked,omitted:[]};
 const optional=rows.filter(e=>!e.required&&mandatory.every(m=>!reasons(e,m).length));let chosen=[];
 const cmp=(a,b)=>{const x=Array.from(a,c=>c.codePointAt(0)),y=Array.from(b,c=>c.codePointAt(0));for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];return x.length-y.length};
 let method='weighted_interval_dp',upper=null;
 if(strategy==='xevent'&&rows.length>20)throw Error('X-EVENT 精确策略最多 20 条；请缩小配置或选择 X-AGENDA');
 if(strategy==='xevent'||rows.some(e=>e.group)||routes.length){
  if(rows.length>20){method='greedy_bounded';let selected=[...mandatory];for(const e of rows.filter(x=>!x.required&&x.weight>0).sort((a,b)=>b.weight-a.weight||Date.parse(a.end)-Date.parse(b.end)||cmp(a.id,b.id))){if(selected.every(x=>!reasons(e,x).length))selected.push(e)}chosen=selected.filter(x=>!x.required);upper=mandatory.reduce((n,e)=>n+e.weight,0)+rows.filter(e=>!e.required).reduce((n,e)=>n+Math.max(0,e.weight),0);
  }else{method='exact_search';let best=[],bestScore=-1,stack=[];const suffix=Array(optional.length+1).fill(0);for(let i=optional.length-1;i>=0;i--)suffix[i]=suffix[i+1]+optional[i].weight;
   const order=a=>[...mandatory,...a].map(x=>x.id).sort(cmp);const less=(a,b)=>{a=order(a);b=order(b);for(let i=0;i<Math.min(a.length,b.length);i++){const c=cmp(a[i],b[i]);if(c)return c<0}return a.length<b.length};
   function search(i,score){if(score+suffix[i]<bestScore)return;if(i===optional.length){if(score>bestScore||(score===bestScore&&less(stack,best))){best=stack.slice();bestScore=score}return}const e=optional[i];if(stack.every(x=>!reasons(e,x).length)){stack.push(e);search(i+1,score+e.weight);stack.pop()}search(i+1,score)}search(0,0);chosen=best;}
 }else{
  const es=optional.sort((a,b)=>Date.parse(a.end)-Date.parse(b.end)||Date.parse(a.start)-Date.parse(b.start)||cmp(a.id,b.id)),dp=[0],prev=[];
  for(let i=0;i<es.length;i++){let j=i;while(j>0&&Date.parse(es[j-1].end)+gap>Date.parse(es[i].start))j--;prev[i]=j;dp[i+1]=Math.max(dp[i],dp[j]+es[i].weight)}
  for(let i=es.length;i>0;){if(dp[prev[i-1]]+es[i-1].weight>dp[i-1]){chosen.push(es[i-1]);i=prev[i-1]}else i--}
 }
 const selected=[...mandatory,...chosen],ids=selected.map(e=>e.id),omitted=rows.filter(e=>!ids.includes(e.id)).map(e=>({id:e.id,blockers:selected.flatMap(x=>{const why=reasons(e,x);return why.length?[{id:x.id,reasons:why}]:[]})}));
 const score=selected.reduce((n,e)=>n+e.weight,0);if(upper===null)upper=score;
 return {feasible:true,ids,score,method,lower_bound:score,upper_bound:upper,optimal:score===upper,conflicts,blocked:[],omitted};
}
function exportICS(rows){validate(rows);const fmt=s=>s.replace(/[-:]/g,'');let lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Local Agenda//EN'];for(const e of rows)lines.push('BEGIN:VEVENT','UID:'+enc(e.id),'DTSTAMP:20260101T000000Z','SUMMARY:'+enc(e.title),'DTSTART:'+fmt(e.start),'DTEND:'+fmt(e.end),'LOCATION:'+enc(e.location||''),'END:VEVENT');lines.push('END:VCALENDAR');return lines.map(fold).join('\r\n')+'\r\n'}
function fold(line){let parts=[],cur='';for(const c of line){if(new TextEncoder().encode(cur+c).length>75){parts.push(cur);cur=' '}cur+=c}parts.push(cur);return parts.join('\r\n')}
return {parse,validate,solve,exportICS};})();
