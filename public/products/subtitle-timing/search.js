(function(root){
 function build(cues){const grams=new Map(),texts=cues.map(c=>String(c.content).toLowerCase());texts.forEach((text,i)=>{const seen=new Set();for(let n=0;n<=text.length-3;n++)seen.add(text.slice(n,n+3));for(const g of seen){if(!grams.has(g))grams.set(g,[]);grams.get(g).push(i)}});return {cues,texts,grams};}
 function search(index,query){const q=query.trim().toLowerCase();if(!q)return [];let candidates=q.length>=3?(index.grams.get(q.slice(0,3))||[]):index.texts.map((_,i)=>i);return candidates.filter(i=>index.texts[i].includes(q)).map(i=>({index:i,cue:index.cues[i]}));}
 function bookmark(cue,index){if(!Number.isFinite(cue.start)||cue.start<0)throw Error('无效时间');return {index:index+1,start:cue.start,end:cue.end,text:cue.content};}
 function seekTarget(cue,duration){if(!Number.isFinite(cue.start)||cue.start<0)throw Error('无效时间');if(Number.isFinite(duration)&&cue.start>duration)throw Error('字幕时间超出视频时长');return cue.start;}
 function createClock(now=()=>performance.now()){let base=0,started=now(),playing=false;return {seek(t){if(!Number.isFinite(t)||t<0||t>6)throw Error('刻度范围为 0–6 秒');base=Math.round(t*1000)/1000;started=now()},read(){return Math.min(6,base+(playing?(now()-started)/1000:0))},play(){if(!playing){started=now();playing=true}},pause(){if(playing){base=this.read();playing=false}}};}
 const api={build,search,bookmark,seekTarget,createClock};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SubtitleSearch=api;
})(globalThis);
