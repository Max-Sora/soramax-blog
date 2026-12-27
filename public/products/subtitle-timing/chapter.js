(function(root){
 const r=typeof module!=="undefined"&&module.exports?require("../retime/core.js"):root.Retime;
 const search=typeof module!=="undefined"&&module.exports?require("../subtitle-search/search.js"):root.SubtitleSearch;
 function chapters(text){const c=r.parse(text);c.forEach((x,i)=>{if(i&&Math.round(c[i-1].end*1000)!==Math.round(x.start*1000))throw Error('章节时间轴不连续或重叠：第 '+(i+1)+' 章')});return c}
 function subtitles(text){const c=r.parse(text);c.forEach((x,i)=>{if(i&&x.start<c[i-1].start)throw Error('字幕时间倒序：第 '+(i+1)+' 条')});return c}
 function select(ch,cues){return cues.filter(c=>c.start<ch.end&&c.end>ch.start).map(c=>({...c,start:Math.max(c.start,ch.start),end:Math.min(c.end,ch.end)}))}
 function excerpt(ch,cues){return r.srt(select(ch,cues))}
 const api={chapters,subtitles,select,excerpt,index:search.build,search:search.search,seek:search.seekTarget};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ChapterWorkflow=api;
})(globalThis);
