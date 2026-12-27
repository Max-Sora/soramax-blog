(function(root){
  'use strict';
  const I=typeof module==='undefined'?root.DrawerStock:require('./inventory.js');
  const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ink=['#20262b','#874c2c','#de362c','#f58b21','#ffe145','#209d56','#127aca','#8a49ad','#8e969e','#fff','#cc9d3f','#cad2dc'];
  function resistor(colors){
    const paint=colors.map((color,i)=>{
      const x=(i===colors.length-1 && colors.length>=4)?241:100+i*(colors.length===5?31:40);
      return '<rect x="'+x+'" y="20" width="13" height="52" rx="2" fill="'+ink[I.colors.indexOf(color)]+'"/>';
    }).join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 352 92"><path d="M6 46H346" stroke="#88939e" stroke-width="7"/><rect x="70" y="20" width="212" height="52" rx="19" fill="#deb889"/>'+paint+'<path d="M90 29H260" stroke="#fff" stroke-opacity=".3" stroke-width="4" stroke-linecap="round"/></svg>';
  }
  function circuit(stock,tree){
    const map=new Map(stock.map(p=>[p.id,p]));
    function layout(t){
      if(typeof t==='string')return {unit:t,w:158,h:100};
      const children=t.children.map(layout),series=t.op==='S';
      return {children,series,w:series?children.reduce((s,n)=>s+n.w,0):Math.max(...children.map(n=>n.w))+58,
        h:series?Math.max(...children.map(n=>n.h)):children.reduce((s,n)=>s+n.h,0)};
    }
    const net=layout(tree),w=net.w+44,h=net.h+12,svg=[];
    function line(x,y,a,b){svg.push('<path d="M'+x+' '+y+'L'+a+' '+b+'" stroke="#7ba4bd" stroke-width="2"/>');}
    function dot(x,y){svg.push('<circle cx="'+x+'" cy="'+y+'" r="3.6" fill="#adcedd"/>');}
    function caption(x,y,txt,color){svg.push('<text x="'+x+'" y="'+y+'" fill="'+color+'">'+esc(txt)+'</text>');}
    function draw(n,x,y){
      const mid=x+n.w/2;
      if(n.unit){
        const p=map.get(n.unit.split('#')[0]);
        line(x,y,mid-34,y);line(mid+34,y,x+n.w,y);
        if(p.type==='R'){
          svg.push('<rect x="'+(mid-34)+'" y="'+(y-10)+'" width="68" height="20" stroke="#61dbbd" fill="#164143" stroke-width="2"/>');
        }else{
          line(mid-34,y,mid-6,y);line(mid+6,y,mid+34,y);
          for(const a of [mid-6,mid+6])svg.push('<path d="M'+a+' '+(y-16)+'v32" stroke="#9dbbff" stroke-width="4"/>');
        }
        caption(mid,y-24,I.display(p.value,p.type),'#eaf6ff');
        caption(mid,y+34,n.unit.length>17?n.unit.slice(0,8)+'…'+n.unit.slice(-7):n.unit,'#a0bfd3');
      }else if(n.series){
        for(const c of n.children){draw(c,x,y);x+=c.w;}
      }else{
        let top=y-n.h/2;
        for(const c of n.children){
          const cy=top+c.h/2,dx=(n.w-c.w)/2;
          for(const sign of [-1,1]){
            const a=mid+sign*(n.w/2-17);
            line(mid+sign*n.w/2,y,a,y);line(a,y,a,cy);line(a,cy,mid+sign*c.w/2,cy);
            dot(a,y);
          }
          draw(c,x+dx,cy);top+=c.h;
        }
      }
    }
    draw(net,22,h/2);dot(22,h/2);dot(w-22,h/2);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" font-family="Consolas,monospace" font-size="14" text-anchor="middle"><rect width="100%" height="100%" rx="8" fill="#102132"/>'+svg.join('')+'</svg>';
  }
  const api={esc,resistor,circuit};
  if(typeof module==='undefined')root.PartsView=api;
  else module.exports=api;
})(globalThis);
