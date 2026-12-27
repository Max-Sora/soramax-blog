(function(){
'use strict';
const M=globalThis.XThermModel;
const styles=`
:host{display:block;color:#173449;font:14px/1.55 "Segoe UI","Microsoft YaHei",sans-serif;--accent:#056d68;--line:#dce5e8;--sub:#516b77;font-variant-numeric:tabular-nums;container-type:inline-size}
*{box-sizing:border-box} [hidden]{display:none!important}
.frame{padding:28px clamp(14px,3vw,44px);background:#edf2f3}
h1,h2,h3,p{margin:0}h1{font-size:clamp(24px,3vw,34px);line-height:1.28;letter-spacing:-.03em}
h2{font-size:17px}small,.sub{font-size:13px;color:var(--sub)}
.tag{color:var(--accent);letter-spacing:.12em;font:bold 12px/1.6 Consolas,monospace}
header,nav,.row,.actions,.legend,.key{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header,nav,.row{justify-content:space-between}
header{margin-bottom:20px}.flag{background:#fff3df;color:#864410;padding:6px 10px;border-radius:6px;font-size:13px}
nav{border-bottom:1px solid #cbd8da;margin-bottom:16px}
button,input{font:inherit;color:inherit;border:1px solid #cad9dd;background:white;padding:7px 12px;border-radius:6px;min-height:36px}
button{cursor:pointer;font-weight:600}button:hover{border-color:#118780;color:#006960}
button:focus-visible,input:focus-visible,canvas:focus-visible{outline:3px solid #f3ab49;outline-offset:2px}
button[aria-pressed=true],.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.primary:hover{background:#075556;color:white}
nav button,nav button[aria-pressed]{background:none;border:0;border-bottom:3px solid transparent;border-radius:0;color:var(--sub);padding:10px 12px;font-size:16px}
nav button[aria-pressed=true]{color:var(--accent);border-color:var(--accent)}
.panel{background:white;border:1px solid var(--line);border-radius:13px;padding:18px;min-width:0}
.layout{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(350px,1fr);gap:16px;align-items:start}
.stack{display:grid;gap:14px;min-width:0}
.actions{gap:6px}.actions button{font-size:13px;padding:6px 10px}
.map{position:relative;margin:18px 10px 8px 32px}
canvas{display:block;width:100%;image-rendering:pixelated;cursor:crosshair;touch-action:manipulation}
#markers{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.ticks{display:flex;justify-content:space-between;margin:0 6px 14px 30px;font:12px Consolas,monospace;color:var(--sub)}
.legend{gap:8px;font:12px Consolas,monospace}.legend i{height:10px;flex:1;border-radius:3px;position:relative}.legend i.signed:after{content:"0";position:absolute;left:50%;top:-4px;transform:translateX(-50%);height:18px;line-height:18px;padding:0 4px;background:white;border-radius:3px;border:1px solid #cbd8da}
.ytick{position:absolute;left:-36px;width:31px;text-align:right;transform:translateY(-50%);font:12px Consolas,monospace;color:var(--sub)}
.note{margin:14px 0 0;font-size:13px;color:var(--sub)}
#reading{font-size:30px;font-weight:700;color:var(--accent);line-height:1.45}
.coords{display:flex;align-items:end;gap:7px;margin-top:10px}.coords label{flex:1;min-width:0;font-size:12px;color:var(--sub)}
.coords input{width:100%;font-size:14px;padding:6px 7px;color:#173449}
#locerr{color:#a73120}.matrix{margin-top:12px;width:100%;border-collapse:collapse;font-size:13px}
th,td{font-weight:400;padding:6px 3px;text-align:right;border-bottom:1px solid #e8eeef}
th{font-size:12px;color:var(--sub)}td:first-child,th:first-child{text-align:left}
tr.active td{color:var(--accent);font-weight:700;background:#e9f6f2}
.key{font-size:12px;gap:6px 12px;margin-top:6px}.key b{font-weight:600}
.chart svg{display:block;width:100%;cursor:crosshair;overflow:visible}
.chart{margin:10px 0}.callout{padding:13px 15px;background:#e2f1ef;border-radius:9px;color:#174e4e;font-size:13px}
footer{margin:20px 0 0;color:var(--sub);font-size:13px;border-top:1px solid #cddadd;padding-top:12px}
.time-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:18px 0}
.time-grid div{border-left:3px solid #9acdc7;padding-left:12px}.time-grid b{display:block;font-size:21px}
#range{flex:1;min-width:120px;accent-color:var(--accent);padding:0}
#timeChart{max-width:1020px;margin:14px auto}#timeChart svg{max-height:410px}
@container(max-width:880px){.layout{grid-template-columns:1fr}.panel{padding:14px}.time-grid{grid-template-columns:1fr 1fr}nav .sub{display:none}.frame{padding:16px}nav button{padding:9px;font-size:14px}}
@container(max-width:460px){.frame{padding:10px}.actions button{padding:5px 7px}.panel{padding:12px}.map{margin-left:28px}.time-grid b{font-size:17px}nav button{padding:8px 6px}#reading{font-size:25px}.time-grid{gap:8px}.time-grid div{padding-left:6px}.matrix{font-size:12px}.coords{gap:4px}.coords button{padding:6px 8px}}
`;
const page=`<style>${styles}@media(prefers-color-scheme:dark){:host{color-scheme:light;filter:invert(1) hue-rotate(180deg)}canvas,img{filter:invert(1) hue-rotate(180deg)}} button,select{min-height:38px}</style><div class="frame">
<header><div><div class="tag">PCB　/　REV A　·　12 V → 5 V</div><h1>PCB 热场回放</h1></div><div class="flag">教学仿真　·　未实测　·　非器件结温</div></header>
<nav><div id="tabs"><button data-tab="board">四层温度</button><button data-tab="roi">网格误差</button><button data-tab="time">瞬态曲线</button></div><div class="sub">环境 25 °C　/　板框 59 × 38 mm</div></nav>
<section id="spatial" class="layout">
<div class="panel">
<div class="row"><div><h2 id="title"></h2><div id="meta" class="sub"></div></div><button id="extreme" class="primary">定位热点</button></div>
<div class="actions" id="fields" style="margin-top:14px"></div>
<div class="map"><canvas id="map" tabindex="0" aria-label="网格读数，使用方向键移动，按 Home 定位极值"></canvas><svg id="markers"></svg><div id="ylabels"></div></div><div id="xlabels" class="ticks"></div>
<div class="legend"><span id="min"></span><i id="scale"></i><span id="max"></span></div>
<div class="row" style="margin-top:14px"><label><input type="checkbox" id="pads" checked style="min-height:auto;accent-color:#056d68"> 顶层焊盘投影</label><button id="csv">导出场数据 CSV ↓</button></div>
<p class="note">坐标单位 mm，原点在左上。点击锁定读数，方向键逐格移动，Shift 加速。圆环标记极值，十字标记当前读数。</p>
</div>
<div class="stack">
<div class="panel"><div class="row"><h2 id="probe">单元读数</h2><button id="lock">跟随指针</button></div>
<div class="row"><output id="reading"></output><small id="which"></small></div>
<form class="coords" id="loc"><label>X / mm<input type="number" id="x" step="any" required></label><label>Y / mm<input type="number" id="y" step="any" required></label><button type="submit">定位</button></form>
<div role="status" id="locerr"></div><table class="matrix" id="matrix"></table>
</div>
<div class="panel"><div class="row"><h2 id="profileTitle">温度剖面</h2><div class="actions"><button data-axis="x">横向</button><button data-axis="y">纵向</button></div></div>
<div class="key" id="keys"></div><div class="chart" id="profile"></div>
<div class="row"><small id="section"></small><button id="linecsv">导出剖面 ↓</button></div></div>
<div class="callout" id="insight"></div></div></section>
<section hidden class="panel" id="time">
<div class="row"><h2>已保存的瞬态序列</h2><div class="actions"><button data-series="dwell">秒级阶跃</button><button data-series="pulse">微秒脉冲</button></div></div>
<p class="note" id="stimulus"></p><div class="time-grid" id="timeValues"></div>
<div class="key" id="timeKeys"></div><div id="timeChart" class="chart"></div>
<div class="row"><button id="play" class="primary">▶ 播放</button><input type="range" id="range" aria-label="回放帧" value="0" min="0" step="1"><button id="timecsv">导出时间序列 ↓</button></div>
<p class="note" id="frame"></p><p class="note">曲线取自原仿真记录。起点取低载热稳态，播放按采样点推进，未保存逐时刻的二维场。</p>
</section>
<footer>数据来自 PCB 与 网格收敛实验。板层仿真采用假设的换热、材料和热源分配。网格差异用于数值对照，无法代表实物精度，不能用于制造或安全放行。</footer>
</div>`;
const layers=['顶面','内层 1','内层 2','底面'], grids=['U2','L2','L3'];
const names=['U2 温度','L2 温度','L3 温度','U2 − L3','L2 − L3'];
const colors=['#067a72','#c4591e','#495aaa','#a73a71','#55731a'];
const fmt=(v,d=3)=>v.toFixed(d);
const ticks=(a,b,n=4)=>Array.from({length:n+1},(_,j)=>+(a+(b-a)*j/n).toFixed(4));
const legend=labels=>labels.map((l,i)=>`<b style="color:${colors[i]}">● ${l}</b>`).join('');
function graph(lines,xmin,xmax,marker,unit,big=false){
  const w=big?840:400,h=big?295:177,x0=48,x1=w-16,y0=12,y1=h-28;
  const values=lines.flat();
  let a=Math.min(...values),b=Math.max(...values);
  const step=Math.max(.002,(b-a)*.08);
  a-=step;b+=step;
  const X=i=>x0+(x1-x0)*i/(lines[0].length-1),Y=v=>y1-(y1-y0)*(v-a)/(b-a);
  const digits=b-a<.1?3:b-a<2?2:1;
  let svg=`<svg viewBox="0 0 ${w} ${h}" fill="#506779" font-size="${big?14:12}" role="img" aria-label="${unit}"><title>${unit}</title>`;
  for(const y of ticks(a,b,3))svg+=`<path d="M${x0},${Y(y)}H${x1}" stroke="#dce6e9"/><text x="${x0-6}" y="${Y(y)+4}" text-anchor="end">${fmt(y,digits)}</text>`;
  for(const [i,x] of ticks(xmin,xmax).entries())svg+=`<text x="${x0+(x1-x0)*i/4}" y="${h-7}" text-anchor="middle">${+x.toFixed(2)}</text>`;
  for(let j=lines.length-1;j>=0;j--){
    const pts=lines[j].map((v,i)=>fmt(X(i),2)+','+fmt(Y(v),2)).join(' ');
    svg+=`<polyline points="${pts}" fill="none" stroke="${colors[j]}" stroke-width="2" stroke-linejoin="round"/>`;
  }
  svg+=`<path d="M${X(marker)},${y0}V${y1}" stroke="#203849" stroke-dasharray="4 3"/>`;
  lines.forEach((v,j)=>{svg+=`<circle cx="${X(marker)}" cy="${Y(v[marker])}" r="3.6" stroke="white" fill="${colors[j]}"/>`;});
  return svg+'</svg>';
}
function chartIndex(e,n,big=false){
  const area=e.currentTarget.querySelector('svg').getBoundingClientRect(),w=big?840:400;
  return Math.round(Math.min(1,Math.max(0,((e.clientX-area.left)/area.width*w-48)/(w-64)))*(n-1));
}
function download(name,csv){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.download='simulation-'+name+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}

class ThermalPlayback extends HTMLElement{
  constructor(){
    super();this.attachShadow({mode:'open'});
    this.$=id=>this.shadowRoot.getElementById(id);
    this.tab='board';this.layer=0;this.field=4;this.axis='x';this.locked=true;
    this.track='dwell';this.t=0;this.timer=null;
  }
  async connectedCallback(){
    if(this.loaded)return;
    this.loaded=true;
    try{
      this.data=await M.unpack(globalThis.XThermPacket);
      this.boardPeaks=M.boardKeys.map(k=>Math.max(...this.data.grids[0].fields[k]));
      this.shadowRoot.innerHTML=page;this.bind();this.show('board');
    }catch(e){this.shadowRoot.textContent='无法读取回放数据。'+e.message;this.loaded=false;}
  }
  disconnectedCallback(){this.stop();}
  press(key,value){
    this.shadowRoot.querySelectorAll('[data-'+key+']').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset[key]===String(value))));
  }
  bind(){
    const $=this.$,map=$('map');
    this.shadowRoot.addEventListener('click',e=>{
      const {tab,axis,series,field}=e.target.dataset;
      if(tab){
        const restore=this.tab==='time'&&tab===(this.local?'roi':'board')?this.i:null;
        this.show(tab);
        if(restore!==null)this.pin(restore);
      }
      if(axis){this.axis=axis;this.update();}
      if(series){this.stop();this.track=series;this.t=0;this.drawTime();}
      if(field!==undefined){
        if(this.local)this.field=+field;else this.layer=+field;
        this.paint();
      }
    });
    $('pads').onchange=()=>this.mark();
    $('extreme').onclick=()=>this.pin(this.hot);
    $('lock').onclick=()=>{this.locked=!this.locked;this.update();};
    $('loc').onsubmit=e=>{
      e.preventDefault();
      try{this.pin(M.index(this.g,$('x').valueAsNumber,$('y').valueAsNumber));}
      catch(err){$('locerr').textContent=err.message+'，右边与下边界不包含在内。';}
    };
    const at=e=>{
      const r=map.getBoundingClientRect(),{nx,ny}=this.g;
      const toCell=(p,size)=>Math.max(0,Math.min(size-1,Math.floor(p*size)));
      return toCell((e.clientY-r.top)/r.height,ny)*nx+toCell((e.clientX-r.left)/r.width,nx);
    };
    map.onpointermove=e=>{
      if(!this.locked&&e.pointerType!=='touch'){
        const i=at(e);if(i!==this.i){this.i=i;this.update();}
      }
    };
    map.onclick=e=>this.pin(at(e));
    map.onkeydown=e=>{
      const {nx,ny}=this.g;
      const delta={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(e.key==='Home'){e.preventDefault();this.pin(this.hot);return;}
      if(!delta)return;
      e.preventDefault();
      const move=(v,d,n)=>Math.min(n-1,Math.max(0,v+d*(e.shiftKey?10:1)));
      this.pin(move(this.i%nx,delta[0],nx)+nx*move(Math.floor(this.i/nx),delta[1],ny));
    };
    $('profile').onclick=e=>this.pin(this.line[chartIndex(e,this.line.length)]);
    $('csv').onclick=()=>download(this.tab,M.csv(this.g));
    $('linecsv').onclick=()=>download(this.tab+'-profile-'+this.axis,M.csv(this.g,this.line));
    $('timecsv').onclick=()=>download(this.track,M.timeCSV(this.data[this.track]));
    $('range').oninput=()=>{this.stop();this.t=+$('range').value;this.drawTime();};
    $('timeChart').onclick=e=>{this.stop();this.t=chartIndex(e,this.data[this.track].length,true);this.drawTime();};
    $('play').onclick=()=>{
      if(this.timer){this.stop();return;}
      const end=this.data[this.track].length-1;
      if(this.t===end)this.t=0;
      this.drawTime();$('play').textContent='Ⅱ 暂停';
      this.timer=setInterval(()=>{this.t++;this.drawTime();if(this.t>=end)this.stop();},100);
    };
  }
  stop(){clearInterval(this.timer);this.timer=null;if(this.$('play'))this.$('play').textContent='▶ 播放';}
  show(tab){
    const $=this.$;
    this.stop();this.tab=tab;this.press('tab',tab);
    $('time').hidden=tab!=='time';$('spatial').hidden=tab==='time';
    if(tab==='time'){this.drawTime();return;}
    this.local=tab==='roi';this.g=this.data.grids[+this.local];
    $('fields').innerHTML=(this.local?names:layers).map((s,i)=>`<button data-field="${i}">${s}</button>`).join('');
    const {nx,ny,x,y,step}=this.g;
    $('xlabels').innerHTML=ticks(x,x+step*nx).map(v=>`<span>${v}</span>`).join('');
    $('ylabels').innerHTML=ticks(y,y+step*ny).map((v,i)=>`<span class="ytick" style="top:${i*25}%">${v}</span>`).join('');
    this.locked=true;this.paint(true);
  }
  pin(i){this.locked=true;this.i=i;this.update();}
  paint(reset=false){
    const $=this.$,r=this.local,{nx,ny,fields}=this.g;
    this.diff=r&&this.field>=3;
    const selected=r?this.field:this.layer;
    const values=fields[(r?M.roiKeys:M.boardKeys)[selected]];
    this.press('field',selected);
    this.hot=M.extreme(values,this.diff);
    if(reset)this.i=this.hot;
    this.values=values;
    const max=values[this.hot],unit=this.diff?' K':' °C';
    $('extreme').textContent=this.diff?'定位最大绝对差':'定位热点';
    $('title').textContent=r?'U1 局部 · '+names[selected]:'1 A 稳态 · '+layers[selected];
    $('meta').textContent=`${nx} × ${ny}　·　${this.g.step} mm ${r?'对照像素':'网格'}　·　${this.diff?'最大绝对差 '+fmt(Math.abs(max)):'峰值 '+fmt(max)}${unit}`;
    const hi=this.diff?(this.field===3?5:1.5):r?40:36;
    const lo=this.diff?-hi:r?31:28.5;
    const map=$('map');map.width=nx;map.height=ny;
    const pixels=M.pixels(values,lo,hi,this.diff);
    map.getContext('2d').putImageData(new ImageData(pixels,nx,ny),0,0);
    $('min').textContent=lo+unit;$('max').textContent=hi+unit;
    $('scale').className=this.diff?'signed':'';
    $('scale').style.background='linear-gradient(90deg,'+(this.diff?M.diverging:M.thermal).join(',')+')';
    const [u,l,f]=this.data.metrics,comp=[0,3].includes(this.field)?u:l;
    $('insight').textContent=r?
      `L3 是数值参考。${comp.grid} 与 L3 峰值温升差 ${fmt(comp.pct,2)}%，场差 RMS ${fmt(comp.rms)} K，最大绝对场差 ${fmt(comp.max)} K。差值图用蓝色表示负差，红色表示正差，色标范围随图变化。若不给 EN 焊盘分热，L3 峰值温升由 ${fmt(f.peak)} 降至 ${fmt(this.data.excludeEN)} K。`:
      `全板为 U2 均匀网格。0.5 与 0.25 mm 网格的峰值温升差 ${fmt(this.data.originalPct,2)}%。切换到“网格误差”查看 U1 加密后的顶面结果，局部参考峰温 ${fmt(f.peak+this.data.ambient,2)} °C。`;
    this.update();
  }
  mark(){
    const {nx,ny,x,y,step}=this.g,$=this.$;
    const w=640,h=w*ny/nx,scale=w/(nx*step);
    const svg=$('markers');svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
    const xx=i=>(i%nx+.5)*w/nx,yy=i=>(Math.floor(i/nx)+.5)*h/ny;
    let lines='';
    if($('pads').checked){
      for(const [id,cx,cy,pw,ph] of this.data.pads){
        if(cx<x||cx>=x+nx*step||cy<y||cy>=y+ny*step)continue;
        const u=(cx-x)*scale,v=(cy-y)*scale;
        lines+=`<rect x="${u-pw*scale/2}" y="${v-ph*scale/2}" width="${pw*scale}" height="${ph*scale}" stroke="white" stroke-width="1.35" opacity=".85" fill="none"/>`;
        if(this.local)lines+=`<text x="${u-pw*scale/2+9}" y="${v-ph*scale/2+23}" font-size="18" fill="white" stroke="#183346" stroke-width="3" paint-order="stroke">${id}${id==='U1.5'?' EN':''}</text>`;
      }
      if(!this.local) for(const [k,u] of [['U1',20],['L1',28.1],['R3',44]]){
        lines+=`<text x="${u*scale}" y="${9*scale}" font-size="16" fill="white" stroke="#17374d" stroke-width="3" paint-order="stroke" text-anchor="middle">${k}</text>`;
      }
    }
    const a=xx(this.i),b=yy(this.i);
    lines+=`<circle cx="${xx(this.hot)}" cy="${yy(this.hot)}" r="8" fill="none" stroke="#142939" stroke-width="5"/><circle cx="${xx(this.hot)}" cy="${yy(this.hot)}" r="8" fill="none" stroke="white" stroke-width="2"/>`;
    for(const [color,size] of [['#0d2639',2.7],['white',1.3]]){
      lines+=`<path d="M${a},0V${h}M0,${b}H${w}" stroke="${color}" stroke-width="${size}" stroke-dasharray="5 4"/><circle cx="${a}" cy="${b}" r="3.5" fill="white" stroke="#173449" stroke-width="1.4"/>`;
    }
    svg.innerHTML=lines;
  }
  update(){
    const $=this.$,r=this.local,i=this.i,g=this.g,f=g.fields,p=M.center(g,i);
    this.mark();
    $('lock').textContent=this.locked?'跟随指针':'锁定读数';
    $('probe').textContent=this.locked?'已锁定单元':'指针读数';
    $('x').value=p.x;$('y').value=p.y;$('locerr').textContent='';
    $('reading').textContent=fmt(this.values[i],5)+(this.diff?' K':' °C');
    $('which').textContent=(r?names[this.field]:layers[this.layer])+' · 第 '+(Math.floor(i/g.nx)+1)+' 行 '+(i%g.nx+1)+' 列';
    const keys=r?M.roiKeys.slice(0,3):M.boardKeys;
    let rows=`<tr><th>${r?'网格 / mm':'板层'}</th><th>此处 °C</th><th>峰值 °C</th>${r?'<th>此处差 K</th>':''}</tr>`;
    keys.forEach((k,j)=>{
      const a=r?this.data.metrics[j]:null;
      const hot=r?a.peak+this.data.ambient:this.boardPeaks[j];
      const active=r?(this.diff?this.field-3:this.field):this.layer;
      rows+=`<tr class="${j===active?'active':''}"><td>${r?grids[j]+' / '+a.pitch:layers[j]}</td><td>${fmt(f[k][i])}</td><td>${fmt(hot)}</td>${r?'<td>'+(j===2?'参考':fmt(f[M.roiKeys[3+j]][i]))+'</td>':''}</tr>`;
    });
    $('matrix').innerHTML=rows;
    this.press('axis',this.axis);
    this.line=M.slice(g,i,this.axis);
    const across=this.axis==='x',fixed=across?'y':'x';
    $('section').textContent=`${fixed} = ${p[fixed]} mm　·　${this.line.length} 点`;
    const profileKeys=this.diff?M.roiKeys.slice(3):keys;
    $('keys').innerHTML=legend(this.diff?names.slice(3):r?grids:layers);
    $('profileTitle').textContent=this.diff?'剖面差值 K':'温度剖面 °C';
    $('profile').innerHTML=graph(profileKeys.map(k=>this.line.map(n=>f[k][n])),
      M.center(g,this.line[0])[this.axis],M.center(g,this.line.at(-1))[this.axis],this.line.indexOf(i),'距离 mm');
  }
  drawTime(){
    const $=this.$,pulse=this.track==='pulse',rows=this.data[this.track],r=rows[this.t],end=rows.length-1;
    const t=pulse?Math.round(r[0]*1e6)+' µs':r[0]+' s';
    this.press('series',this.track);$('range').max=end;$('range').value=this.t;
    $('stimulus').textContent=pulse?'原仿真 400–1000 µs 窗口 · 横轴为相对时间 µs，10 µs 采样，0.1 → 0.8 → 0.1 A。':'教学延长阶跃 · 横轴为时间 s，2 s 采样，0.8 A 维持 120 s 后恢复至 0.1 A。';
    const values=[['相对时间',t],['顶面峰温',fmt(r[1]+this.data.ambient,4)+' °C'],['U1 平均温升',fmt(r[3],4)+' K'],['最大局部增量',fmt(r[8]*1000,2)+' mK']];
    $('timeValues').innerHTML=values.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('');
    $('timeKeys').innerHTML=legend(pulse?['相对初态的最大局部增温 / mK']:['顶面峰值 / K','顶面平均 / K','U1 / K','L1 / K','R3 / K']);
    const lines=pulse?[rows.map(v=>v[8]*1000)]:[1,2,3,4,5].map(n=>rows.map(v=>v[n]));
    $('timeChart').innerHTML=graph(lines,0,pulse?600:240,this.t,'步末温升',true);
    $('frame').textContent=`采样点 ${this.t} / ${end}　·　顶面热点 (${r[6]}, ${r[7]}) mm　·　顶面平均温升 ${fmt(r[2],5)} K`;
  }
}
if(!customElements.get('thermal-playback'))customElements.define('thermal-playback',ThermalPlayback);
})();
