(function(root) {
  'use strict';
  const Bus = typeof module !== 'undefined' ? require('./bus.js') : root.Bus;
  const margin = 58, right = 18, height = 252;
  function search(rows, t) {
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].t <= t) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }
  function view(r, center, span) {
    const a = r.raw[0].t, b = r.raw.at(-1).t;
    span = Math.min(b-a, Math.max(1, Math.round(span)));
    const start = Math.max(a, Math.min(b-span, Math.round(center - span/2)));
    return { start, end:start+span, span };
  }
  const time = t => (t/1000).toFixed(3);
  function render(r, v, width, { raw=false, selected, cursor=null }={}) {
    const {start,end,span} = v;
    const w = width - margin - right;
    const x = t => Math.round((margin + ((t-start)/span)*w)*10)/10;
    const clamp = t => Math.max(start,Math.min(end,t));
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Consolas,monospace" font-size="12" fill="#acc3d6">
    <rect width="100%" height="100%" fill="#102132"/>
    <defs><clipPath id="plot"><rect x="${margin}" y="0" width="${w}" height="${height}"/></clipPath></defs>`];
    function text(px,y,str,color='#adc0d4',anchor='middle') {
      parts.push(`<text x="${px}" y="${y}" text-anchor="${anchor}" fill="${color}">${str}</text>`);
    }
    function line(px,y,y2,color,dash='') {
      parts.push(`<path d="M${px} ${y}V${y2}" stroke="${color}" ${dash}/>`);
    }
    function box(px,y,dx,h,color,opacity=1) {
      parts.push(`<rect x="${px}" y="${y}" width="${dx}" height="${h}" fill="${color}" opacity="${opacity}" rx="3"/>`);
    }
    const colors = ['#4be2bd','#83bcff'];
    text(28,20,'µs'); text(28,56,'I²C'); text(28,119,'SCL',colors[0]); text(28,201,'SDA',colors[1]);
    const want = 92 * span/w, base = 10**Math.floor(Math.log10(want));
    const tick = Math.max(1,Math.round([1,2,5,10].find(n => base*n >= want)*base));
    for (let t = Math.ceil(start/tick)*tick; t <= end; t+=tick) {
      line(x(t),28,238,'#24394c');
      const label = String(Number(time(t)));
      if (x(t)+label.length*3.7 < width-1) text(x(t),20,label);
    }
    parts.push('<g clip-path="url(#plot)">');
    const active = r.segments[selected-1];
    if (active && active.start<end && active.end>start)
      box(x(clamp(active.start)),29,x(clamp(active.end))-x(clamp(active.start)),207,'#3a8b99',.13);
    for (const e of r.stretches) {
      if (e.t>end || e.end<start) continue;
      const a=x(clamp(e.t)), dx=x(clamp(e.end))-a;
      box(a,76,Math.max(dx,1),76,'#ffb147',.16);
      if (dx>58) text(a+dx/2,90,Number(time(e.width))+'µs','#ffca72');
    }
    const rows = raw ? r.raw : r.rows;
    const first = search(rows,start), last = search(rows,end);
    for (const [k,key] of ['scl','sda'].entries()) {
      const y = bit => 136 + k*81 - bit*42;
      let prev = rows[first][key], path = 'M'+margin+' '+y(prev), lastX = -1;
      for (let i=first+1; i<=last; i++) {
        const b = rows[i];
        if (prev===b[key]) continue;
        const px = x(b.t);
        if (lastX!==px) path += 'H'+px+'V'+y(b[key]);
        else path += 'V'+y(b[key]);
        lastX = px;
        prev = b[key];
      }
      parts.push(`<path d="${path}H${width-right}" stroke="${colors[k]}" fill="none" stroke-width="1.8"/>`);
    }
    let edgeLabel = -20;
    function boundary(t,label) {
      if (t<start || t>end || x(t)-edgeLabel<19) return;
      edgeLabel = x(t);
      line(x(t),68,229,'#668095','stroke-dasharray="3 4"');
      text(x(t),245,label,'#deebf5');
    }
    let nextBlock = 0;
    for (const s of r.segments) {
      if (s.end < start || s.start > end) continue;
      boundary(s.start,s.startKind);
      if (s.endKind!=='Sr') boundary(s.end,s.endKind);
      for (const b of s.bytes) {
        const period = (b.ackTime-b.start)/8;
        const a = x(clamp(b.start - period*.35)), z = x(clamp(b.ackTime + period*.52));
        if (z<=a || a<nextBlock) continue;
        nextBlock=a+1;
        const addr = b.kind==='ADDR', bad = !b.ack && (b.kind!=='DATA' || s.direction==='W');
        box(a,37,Math.max(1,z-a-2),27,bad?'#733844':addr?'#195458':'#234666');
        const label = addr ? Bus.address(s)+' '+s.direction : Bus.hex(b.value);
        const full = label+(b.ack?' ACK':' NACK');
        if (z-a>label.length*7.5+5)
          text((a+z)/2,55,z-a>full.length*7.5+5?full:label,bad?'#ffc0b8':addr?'#99f9df':'#c3e1ff');
        for (const [i,bit] of b.bits.entries()) {
          if (bit.t<start || bit.t>end) continue;
          const spacing = x(bit.t)-x(i ? b.bits[i-1].t : bit.t-period);
          if (spacing>13) {
            text(x(bit.t),163,i===8?(bit.value?'N':'A'):bit.value,i===8?'#ffcc78':'#c2d7ef');
            parts.push(`<circle cx="${x(bit.t)}" cy="${217-42*bit.value}" r="3" fill="#d6e8ff"/>`);
          }
        }
      }
      for (const bit of s.partial) if (bit.t>=start && bit.t<=end) text(x(bit.t),163,bit.value,'#ffab91');
    }
    for (const g of r.glitches) if (g.t>=start && g.t<=end)
      box(x(g.t),g.channel==='SCL'?79:184,3,12,'#ce98ff');
    let mark = -1;
    for (const e of r.issues) {
      if (e.t<start || e.t>end || x(e.t)===mark) continue;
      mark = x(e.t);
      const color = e.severity==='error'?'#ff897d':'#ffc46d';
      line(mark,35,229,color,'stroke-dasharray="4 3"');
      parts.push(`<path d="M${mark-6} 27h12l-6 9Z" fill="${color}"/>`);
    }
    if (cursor!=null && cursor>=start && cursor<=end) line(x(cursor),28,229,'white','stroke-dasharray="2 5"');
    parts.push('</g></svg>');
    return parts.join('');
  }
  const api = {view,render,time,search,margin,right};
  if (typeof module !== 'undefined') module.exports=api;
  else root.Wave=api;
})(globalThis);
