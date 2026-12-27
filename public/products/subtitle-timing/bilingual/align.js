(function(root){
  // Keep the original row objects so confirmations remain attached to the
  // same pairing. Equal start times retain their original alignment order.
  function chronological(rows){return rows.map((row,index)=>({row,index})).sort((a,b)=>a.row.start-b.row.start||a.index-b.index).map(x=>x.row);}
  function align(a,b){
    const n=a.length,m=b.length;
    if ((n+1)*(m+1)>250000 || n+m>10000) throw Error('字幕数量过大：动态规划最多 250000 格且合计最多 10000 条，请分段处理');
    for(const cues of [a,b]) for(let i=0;i<cues.length;i++){
      const c=cues[i]; if(!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||c.end<=c.start||(i&&c.start<cues[i-1].start)) throw Error('字幕时间无效或未按开始时间排序');
    }
    const dp=Array.from({length:n+1},()=>Array(m+1).fill(Infinity)), prev=Array.from({length:n+1},()=>Array(m+1));dp[0][0]=0;
    const span=x=>({start:Math.min(...x.map(c=>c.start)),end:Math.max(...x.map(c=>c.end))});
    for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
      if(!Number.isFinite(dp[i][j]))continue;
      for(const [x,y] of [[1,0],[0,1],[1,1],[1,2],[2,1]]){
        if(i+x>n||j+y>m)continue;
        // Every cue in a merged group must overlap an opposite cue by at
        // least 10% of its own duration. A group span alone can bridge a
        // long silent gap and hide an untranslated cue.
        if(x+y>2){const left=a.slice(i,i+x),right=b.slice(j,j+y);const supported=(c,others)=>others.some(o=>Math.max(0,Math.min(c.end,o.end)-Math.max(c.start,o.start))>=Math.max(0.001,(c.end-c.start)*0.1));if(!left.every(c=>supported(c,right))||!right.every(c=>supported(c,left)))continue;}
        let cost=1.15, confidence=0;
        if(x&&y){const p=span(a.slice(i,i+x)),q=span(b.slice(j,j+y));const overlap=Math.max(0,Math.min(p.end,q.end)-Math.max(p.start,q.start));const union=Math.max(p.end,q.end)-Math.min(p.start,q.start);const gap=Math.max(0,Math.max(p.start,q.start)-Math.min(p.end,q.end)); confidence=overlap/union;cost=1-confidence+Math.min(gap,4)*0.6+0.12*(x+y-2);}
        if(dp[i][j]+cost<dp[i+x][j+y]){dp[i+x][j+y]=dp[i][j]+cost;prev[i+x][j+y]={i,j,x,y,confidence};}
      }
    }
    const out=[];let i=n,j=m;while(i||j){const p=prev[i][j];if(!p)throw Error('无法对齐');const left=a.slice(p.i,i),right=b.slice(p.j,j),all=[...left,...right];out.push({left,right,start:Math.min(...all.map(c=>c.start)),end:Math.max(...all.map(c=>c.end)),confidence:p.confidence,confirmed:false});i=p.i;j=p.j;}return chronological(out.reverse());
  }
  function exportCues(rows){return chronological(rows).map((r,i)=>{if(r.left.length&&r.right.length&&r.confidence<0.5&&!r.confirmed)throw Error(`第 ${i+1} 组低置信配对尚未确认`);return {start:r.start,end:r.end,content:[r.left.map(c=>c.content).join(' '),r.right.map(c=>c.content).join(' ')].filter(Boolean).join('\n')};});}
  const api={align,exportCues,chronological};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Bilingual=api;
})(globalThis);
