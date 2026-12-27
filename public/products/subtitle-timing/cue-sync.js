(function(root){
 const r=typeof module!=="undefined"&&module.exports?require('../retime/core.js'):root.Retime;
 const w=typeof module!=="undefined"&&module.exports?require('../chapter-workflow/workflow.js'):root.ChapterWorkflow;
 function valid(c){if(!Array.isArray(c))throw Error('条目无效');c.forEach((x,i)=>{if(!Number.isFinite(x.start)||!Number.isFinite(x.end)||x.start<0||x.end<=x.start||typeof x.content!=='string'||!x.content.trim())throw Error('第 '+(i+1)+' 条无效')});return c}
 function move(c,i,delta,group){valid(c);if(!Number.isInteger(i)||i<0||i>=c.length||!Number.isFinite(delta))throw Error('移动参数无效');let out=c.map((x,n)=>n===i||(group&&n>=i)?{...x,start:Math.round((x.start+delta)*1000)/1000,end:Math.round((x.end+delta)*1000)/1000}:{...x});return valid(out)}
 function issues(c,duration){valid(c);if(!Number.isFinite(duration)||duration<=0)throw Error('片长无效');let found=[];c.forEach((x,i)=>{if(x.end>duration)found.push({type:'越界',index:i});for(let j=0;j<i;j++)if(c[j].start<x.end&&x.start<c[j].end)found.push({type:'重叠',index:i,other:j})});return found}
 function frame(t,fps){if(!Number.isFinite(t)||t<0||!Number.isFinite(fps)||fps<=0)throw Error('帧率或时间无效');return Math.round(t*fps)}
 function exportTable(c,fps,duration){issues(c,duration);return JSON.stringify({schema:'cue-sync/1',fps,duration,cues:valid(c).map(x=>({...x,startFrame:frame(x.start,fps),endFrame:frame(x.end,fps)}))},null,2)}
 function importTable(s){let x=JSON.parse(s);if(x.schema!=='cue-sync/1')throw Error('剪辑表格式无效');frame(0,x.fps);issues(x.cues,x.duration);return {fps:x.fps,duration:x.duration,cues:valid(x.cues).map(({start,end,content})=>({start,end,content}))}}
 const api={valid,move,issues,frame,exportTable,importTable,parse:r.parse,srt:r.srt,excerpt:w.excerpt};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CueSync=api;
})(globalThis);
