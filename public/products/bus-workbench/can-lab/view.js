(function(root){
  'use strict';
  const C=typeof module==='undefined'?root.CanLab:require('./can.js');
  const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const colors=['#49d7b7','#79adff','#c4a2ff','#f6b868','#ee8e98','#75e2f6'];
  const states={offline:'离线',online:'在线',pending:'待心跳',unmonitored:'未监测'};
  const name=(r,k)=>r.config.nodes[k].name;
  function breakdown(r,x) {
    return name(r,x.winner)+' 第 '+x.instance+' 帧 · '+x.release+' µs 就绪 → '+x.start+
      ' µs 发送 · 等待 '+x.waitUs+' µs = 本节点排队 '+x.queueUs+' + 总线忙 '+x.busyUs+
      ' + 仲裁落败 '+x.lostUs+'（'+x.lossCount+' 轮）';
  }
  function timeline(r,index,cursor) {
    const nodes=r.config.nodes, w=1200, left=164, width=1010, bottom=43+nodes.length*54;
    const x=t=>left+width*t/r.spanUs;
    const y=k=>43+k*54;
    const svg=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${bottom+138}" width="1200" height="${bottom+138}" font-family="Segoe UI,Microsoft YaHei,sans-serif" font-size="14" fill="#cee0f1">
      <rect width="100%" height="100%" fill="#102132"/>`];
    function text(a,b,s,color='#cee0f1',anchor='start'){
      svg.push(`<text x="${a}" y="${b}" fill="${color}" text-anchor="${anchor}">${esc(s)}</text>`);
    }
    function box(a,b,dx,h,color,extra=''){
      svg.push(`<rect x="${a}" y="${b}" width="${dx}" height="${h}" fill="${color}" rx="3" ${extra}/>`);
    }
    text(18,26,'节点 / 状态');
    text(113,26,'µs','#93a8be');
    if(r.spanUs>r.config.windowUs) {
      const start=x(r.config.windowUs);
      box(start,38,x(r.spanUs)-start,bottom-38,'#2c3042');
    }
    for(let i=0;i<=10;i++){
      const t=Math.round(i*r.spanUs/10);
      if(i && t===Math.round((i-1)*r.spanUs/10)) continue;
      text(x(t),26,t,'#99b1c8',i===10?'end':'middle');
      box(x(t),35,1,bottom-35,'#2a4053');
    }
    nodes.forEach((m,k)=>{
      const state=C.stateAt(r,k,cursor), grey=state==='offline', row=y(k);
      const color=grey?'#97a5b2':colors[k%colors.length];
      box(10,row,143,46,grey?'#414f5d':'#192f43');
      box(10,row,4,46,color);
      text(22,row+18,'N'+(k+1)+' '+(m.name.length>5?Array.from(m.name).slice(0,4).join('')+'…':m.name),color);
      if(state!=='unmonitored') text(146,row+18,states[state],grey?'#d3d9df':'#cde6f3','end');
      text(22,row+37,C.label(r.frames[k]),grey?'#bbc3cc':'#aac2d7');
      box(left,row+45,width,1,'#263d51');
      const events=r.stats[k].events;
      events.forEach((e,i)=>{
        if(e.state!=='offline') return;
        const end=events[i+1]?.t??r.config.windowUs, dx=x(end)-x(e.t);
        box(x(e.t),row,Math.max(1,dx),45,'#4a5664');
        if(dx>65) text(x(e.t)+dx/2,row+30,'离线','#e1e4e9','middle');
      });
    });
    for(const s of r.timeline) {
      const k=s.winner, row=y(k), a=x(s.start), dx=Math.max(.8,x(s.end)-a);
      const chosen=index===s.index;
      svg.push(`<g data-round="${s.index}" cursor="pointer"><title>${esc(breakdown(r,s))}</title>`);
      if(s.waitUs) {
        box(x(s.release),row+35,a-x(s.release),chosen?4:2,'#ffca70');
        box(x(s.release)-1,row+31,3,10,'#ffca70');
      }
      box(a,row+6,dx,23,colors[k%colors.length],chosen?'stroke="#fff" stroke-width="3"':'');
      if(dx>String(s.index+1).length*9+5) text(a+dx/2,row+23,s.index+1,'#102132','middle');
      svg.push('</g>');
    }
    svg.push(`<path d="M${x(cursor)} 35V${bottom}" stroke="#f1f6ff" stroke-dasharray="4 4"/>`);
    text(18,bottom+21,'节点状态 @ '+cursor+' µs　　色块编号为发送顺序　　金线为等待　　灰色为心跳超时'+
      (r.spanUs>r.config.windowUs?'　　紫底为窗口后排空':''),'#adbed1');
    const first=r.timeline.slice(0,8).map(s=>'N'+(s.winner+1)).join(' → ');
    text(18,bottom+51,'发送顺序　'+(first||'无报文')+(r.timeline.length>8?' …':'')+'　　共 '+r.timeline.length+' 帧','#e2f2ff');
    const active=r.timeline[index];
    if (active) {
      const loss=active.losses.at(-1);
      const reason=loss?'第 '+loss.bit+' 位，N'+(active.winner+1)+' 的 '+r.frames[active.winner].fields[loss.bit-1]+
        ' 发显性 0，N'+(loss.node+1)+' 的 '+loss.field+' 发隐性 1，后者退出':'仅一个节点就绪';
      text(18,bottom+80,'第 '+(index+1)+' 轮　'+reason+'。N'+(active.winner+1)+' 于 '+active.start+' µs 开始发送。','#91e7ce');
    }
    text(18,bottom+110,r.worst==null?'窗口内无释放':'最长等待　'+breakdown(r,r.timeline[r.worst]),'#ffca70');
    svg.push('</svg>');
    return svg.join('');
  }

  function explanation(r,slot,step){
    const k=slot.winner;
    if (!slot.decision) return name(r,k)+' 是本轮唯一就绪节点，无需竞争。';
    const lost=slot.losses.filter(l=>l.bit===step);
    const bus=r.frames[k].arb[step-1];
    const field=r.frames[k].fields[step-1];
    const prefix='第 '+step+' 位（含 SOF 和填充的线上第 '+r.frames[k].wireIndex[step-1]+' 位）· ';
    if (!lost.length) return prefix+field+'，在场节点都发 '+bus+'，继续比较。';
    const losers=lost.map(l=>name(r,l.node)+' '+l.field).join('、');
    return prefix+losers+' 发 1，总线由 '+field+' 的 0 主导，发 1 的节点退出。'+
      (step===slot.decision?name(r,k)+' 赢得本轮。':'剩余节点继续比较。');
  }
  function matrix(r,slot,step){
    const f=r.frames[slot.winner];
    const count=slot.decision||1;
    const columns=Array.from({length:count},(_,i)=>i+1);
    const cell=(n,body,cls='')=>'<td data-bit="'+n+'" class="'+cls+(step===n?' now':'')+'">'+body+'</td>';
    let html='<thead><tr><th>节点 / 帧 ID</th>'+columns.map(n=>'<th><button data-bit="'+n+'">'+n+'</button></th>').join('')+'<th>本轮结果</th></tr></thead><tbody>';
    for(const k of slot.eligible){
      const a=r.frames[k],loss=slot.losses.find(l=>l.node===k);
      const info=loss?(step>=loss.bit?'第 '+loss.bit+' 位退出':'竞争中'):(step>=count?'胜出':'竞争中');
      html+='<tr><td>N'+(k+1)+' '+esc(name(r,k))+' · '+C.label(a)+'</td>';
      for (const n of columns) {
        const bit=a.arb[n-1];
        if (n>step || (loss && n>loss.bit)) html+=cell(n,'·','muted');
        else html+=cell(n,'<b>'+bit+'</b><small>'+a.fields[n-1]+'</small>',loss?.bit===n?'lose':bit==='0'?'zero':'one');
      }
      html+='<td>'+info+'</td></tr>';
    }
    html+='<tr class="bus"><td>总线采样</td>'+columns.map(n=>cell(n,n<=step?f.arb[n-1]:'·')).join('')+
      '<td>'+(step>=count?'N'+(slot.winner+1)+' 发送':'继续')+'</td></tr></tbody>';
    return html;
  }
  const api={timeline,explanation,matrix,breakdown,esc,states};
  if (typeof module==='undefined') root.CanView=api;
  else module.exports=api;
})(globalThis);
