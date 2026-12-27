(function (root) {
  function time(s) {
    const m = /^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/.exec(s.trim());
    if (!m || +m[2] > 59 || +m[3] > 59) throw Error('无效时间戳');
    return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
  }
  function parse(s) {
    const blocks = s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/);
    return blocks.map((block) => {
      const lines = block.split('\n');
      const i = lines.findIndex(x => x.includes('-->'));
      if (i < 0) throw Error('缺少时间轴');
      const parts = lines[i].split(/\s*-->\s*/);
      if (parts.length !== 2 || i + 1 >= lines.length) throw Error('无效字幕');
      const start = time(parts[0]), end = time(parts[1]);
      if (end <= start) throw Error('字幕结束时间必须晚于开始时间');
      return { start, end, content: lines.slice(i + 1).join('\n') };
    });
  }
  function transform(cues, sourceStart, sourceEnd, targetStart, targetEnd) {
    if (![sourceStart, sourceEnd, targetStart, targetEnd].every(Number.isFinite) || sourceStart < 0 || targetStart < 0 || sourceEnd <= sourceStart || targetEnd <= targetStart) throw Error('锚点必须非负且依次递增');
    const scale = (targetEnd - targetStart) / (sourceEnd - sourceStart);
    return cues.map(c => {
      const start = targetStart + (c.start - sourceStart) * scale;
      const end = targetStart + (c.end - sourceStart) * scale;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < -1e-9 || end <= start) throw Error('校正后出现负时间或无效字幕，请调整锚点');
      return { ...c, start: Math.max(0, start), end };
    });
  }
  function stamp(t) {
    if (!Number.isFinite(t) || t < 0) throw Error('无效时间');
    let ms = Math.round(t * 1000), h = Math.floor(ms / 3600000); ms %= 3600000;
    let m = Math.floor(ms / 60000); ms %= 60000; let s = Math.floor(ms / 1000); ms %= 1000;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(ms).padStart(3,'0')}`;
  }
  function srt(cues) { return cues.map((c,i) => {
    if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end < 0 || Math.round(c.end * 1000) <= Math.round(c.start * 1000)) throw Error(`第 ${i + 1} 条字幕在毫秒取整后时长为零或负数`);
    return `${i+1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.content}\n`;
  }).join('\n'); }
  const api = { parse, transform, srt, stamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Retime = api;
})(globalThis);

;
(function(root){
 function build(cues){const grams=new Map(),texts=cues.map(c=>String(c.content).toLowerCase());texts.forEach((text,i)=>{const seen=new Set();for(let n=0;n<=text.length-3;n++)seen.add(text.slice(n,n+3));for(const g of seen){if(!grams.has(g))grams.set(g,[]);grams.get(g).push(i)}});return {cues,texts,grams};}
 function search(index,query){const q=query.trim().toLowerCase();if(!q)return [];let candidates=q.length>=3?(index.grams.get(q.slice(0,3))||[]):index.texts.map((_,i)=>i);return candidates.filter(i=>index.texts[i].includes(q)).map(i=>({index:i,cue:index.cues[i]}));}
 function bookmark(cue,index){if(!Number.isFinite(cue.start)||cue.start<0)throw Error('无效时间');return {index:index+1,start:cue.start,end:cue.end,text:cue.content};}
 function seekTarget(cue,duration){if(!Number.isFinite(cue.start)||cue.start<0)throw Error('无效时间');if(Number.isFinite(duration)&&cue.start>duration)throw Error('字幕时间超出视频时长');return cue.start;}
 function createClock(now=()=>performance.now()){let base=0,started=now(),playing=false;return {seek(t){if(!Number.isFinite(t)||t<0||t>6)throw Error('刻度范围为 0–6 秒');base=Math.round(t*1000)/1000;started=now()},read(){return Math.min(6,base+(playing?(now()-started)/1000:0))},play(){if(!playing){started=now();playing=true}},pause(){if(playing){base=this.read();playing=false}}};}
 const api={build,search,bookmark,seekTarget,createClock};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SubtitleSearch=api;
})(globalThis);

;
(function(root){
 const r=typeof module!=="undefined"&&module.exports?require("../retime/core.js"):root.Retime;
 const search=typeof module!=="undefined"&&module.exports?require("../subtitle-search/search.js"):root.SubtitleSearch;
 function chapters(text){const c=r.parse(text);c.forEach((x,i)=>{if(i&&Math.round(c[i-1].end*1000)!==Math.round(x.start*1000))throw Error('章节时间轴不连续或重叠：第 '+(i+1)+' 章')});return c}
 function subtitles(text){const c=r.parse(text);c.forEach((x,i)=>{if(i&&x.start<c[i-1].start)throw Error('字幕时间倒序：第 '+(i+1)+' 条')});return c}
 function select(ch,cues){return cues.filter(c=>c.start<ch.end&&c.end>ch.start).map(c=>({...c,start:Math.max(c.start,ch.start),end:Math.min(c.end,ch.end)}))}
 function excerpt(ch,cues){return r.srt(select(ch,cues))}
 const api={chapters,subtitles,select,excerpt,index:search.build,search:search.search,seek:search.seekTarget};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ChapterWorkflow=api;
})(globalThis);
;
(function(root){const wf=root.ChapterWorkflow, rt=root.Retime

;
  const ms=t=>Math.round(t*1000)
  const copy=x=>JSON.parse(JSON.stringify(x))
  function need(ok,msg){if(!ok)throw Error(msg)}

;
  function check(points,duration){
    need(points.length&&points[0].start===0,"首章必须从零开始")
    points.forEach((p,i)=>{
      need(Number.isSafeInteger(p.start)&&p.start>=0&&p.start<duration&&(!i||p.start>points[i-1].start),
           "第 "+(i+1)+" 章起点越界或不递增")
      need(typeof p.title==="string"&&p.title.trim()&&p.title===p.title.trim()&&p.title.length<=300&&
          !/[\r\n\0\u2028\u2029]|-->/.test(p.title),"标题需为 1 至 300 字的单行文本")
      for(const k of ["marks","cues","reasons"])need(Array.isArray(p[k]),"缺少章节证据 "+k)
    })
  }
  function bilingual(text,duration){
    const cues=wf.subtitles(text)
    need(cues.length>0,"字幕为空")
    for(const [i,c] of cues.entries()){
      const lines=c.content.split(/\r?\n/).map(x=>x.replace(/<[^>]*>/g,"").trim()).filter(Boolean)
      need(ms(c.end)<=duration,"字幕超出片尾 · 第 "+(i+1)+" 条")
      need(lines.some((a,j)=>/\p{Script=Han}/u.test(a)&&lines.some((b,k)=>k!==j&&/[a-z]/i.test(b))),
           "需分行提供中文和英文 · 第 "+(i+1)+" 条")
    }
    return cues
  }
  function chapterText(points,duration){
    check(points,duration)
    const srt=rt.srt(points.map((p,i)=>({start:p.start/1000,end:(points[i+1]?.start??duration)/1000,content:p.title})))
    const rows=wf.chapters(srt)
    need(rows.length===points.length&&rows.every((c,i)=>ms(c.start)===points[i].start&&
       ms(c.end)===(points[i+1]?.start??duration)&&c.content===points[i].title),"章节回读失败")
    return srt
  }
  function inspect(srt,subs,duration){
    const chapters=wf.chapters(srt),cues=bilingual(subs,duration)
    need(ms(chapters[0].start)===0&&ms(chapters.at(-1).end)===duration,"首尾与时间轴不一致")
    const excerpts=chapters.map(ch=>{
      const text=wf.excerpt(ch,cues)
      if(!text)return ""
      const rows=bilingual(text,duration)
      need(rows.every(r=>r.start>=ch.start&&r.end<=ch.end),"节选越界")
      return text
    })
    return {chapters,cues,excerpts}
  }

;
  class Editor {constructor(points,duration,subs){check(points,duration);this.data={points};this.duration=duration;this.subs=subs;this.back=[];this.forward=[]}

;
    get points(){return this.data.points}
    get chapters(){return wf.chapters(chapterText(this.points,this.duration))}
    snapshot(){return copy(this.data)}
    change(next){
      check(next,this.duration)
      this.back.push(this.points)
      if(this.back.length>80)this.back.shift()
      this.forward=[]
      this.data.points=next
    }
    edit(i,start,name,insert=false){
      const next=this.points.slice(),title=name.trim()
      if(insert){
        i=next.filter(p=>p.start<start).length
        next.splice(i,0,{start,title,reasons:["手动新增"],marks:[],cues:[]})
      }else{
        need(next[i],"请选择章节")
        next[i]={...next[i],start,title,reasons:[...new Set([...next[i].reasons,"人工修订"])]}
      }
      this.change(next)
      return i
    }
    merge(i){
      need(i>0&&this.points[i],"请选择第二章或之后的章节")
      const next=this.points.slice(), a=copy(next[i-1]),b=next[i]
      for(const k of ["marks","cues","reasons"])a[k]=[...new Set([...a[k],...b[k]])]
      a.reasons.push("合入 "+rt.stamp(b.start/1000)+" "+b.title)
      next.splice(i-1,2,a)
      this.change(next)
      return i-1
    }
    undo(redo=false){
      const [src,dst]=redo?[this.forward,this.back]:[this.back,this.forward]
      if(!src.length)return false
      dst.push(this.points)
      this.data.points=src.pop()
      return true
    }
    replace(srt){
      const rows=wf.chapters(srt)
      need(ms(rows.at(-1).end)===this.duration,"章节片尾与当前工程不符")
      this.change(rows.map(r=>({start:ms(r.start),title:r.content,marks:[],cues:[],reasons:["章节回读"]})))
    }
    search(i,q=""){
      const rows=wf.select(this.chapters[i],this.subs)
      return q.trim()?wf.search(wf.index(rows),q).map(hit=>hit.cue):rows
    }

;
  }
  root.ChapterEditor={Editor,chapterText,inspect,bilingual}
})(globalThis)
