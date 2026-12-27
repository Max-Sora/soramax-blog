(function(){
'use strict';
const S=globalThis.SensorMap, M=globalThis.XThermModel;
const css=`
:host{display:block;container-type:inline-size;font:14px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;color:#142f41;--teal:#04695e;--muted:#516978;--border:#d7e1e4;--hot:#aa3e24;font-variant-numeric:tabular-nums}
*{box-sizing:border-box}[hidden]{display:none!important}
main{padding:24px clamp(14px,3vw,42px);background:#eef2f4}
header,.row,.controls,.actions,.legend,.scale{display:flex;flex-wrap:wrap;align-items:center;gap:9px}
header,.row{justify-content:space-between}
h1,h2,p{margin:0}h1{font-size:clamp(23px,3vw,32px);letter-spacing:-.04em}h2{font-size:17px}
small,.muted,footer,.hint{color:var(--muted);font-size:13px}
.tag{font:bold 12px/1.6 Consolas,monospace;letter-spacing:.14em;color:var(--teal)}
.badge{display:inline-block;font-size:13px;font-weight:600;background:#d9ebe6;padding:5px 11px;color:#005e53;border-radius:5px}
.actions{gap:6px}button,select,input{font:inherit;color:inherit;background:white;border:1px solid #bfcfd5;padding:7px 11px;min-height:36px;border-radius:6px}
button,select{cursor:pointer}button{font-weight:600}button:hover,select:hover{border-color:var(--teal)}
button:disabled{opacity:.55;cursor:default}button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #da9912;outline-offset:1px}
.dark,button[aria-pressed="true"]{background:var(--teal);border-color:var(--teal);color:white}
.mini{font-size:13px;padding:4px 9px;min-height:30px}
.panel,.metrics{background:white;border-radius:12px;border:1px solid var(--border);min-width:0}
.panel{padding:16px}.controls{margin-top:15px;align-items:end;gap:11px}
.controls label{display:grid;gap:4px;color:var(--muted);font-size:13px}
.controls select,.controls input{color:#142f41;font-size:14px}
#limit{width:105px}.controls .actions{margin-left:auto}
#alert{color:#962e18;background:#fff1df;padding:9px 14px;border-left:4px solid #c46932;margin-top:10px}
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:12px 0}
.metric{margin:15px 0;padding:0 18px;border-right:1px solid var(--border);min-width:0}
.metric:last-child{border:0}.metric b{display:block;font-size:clamp(21px,2.4vw,30px);line-height:1.4}
.metric small{display:block}.good{color:var(--teal)}.warn{color:var(--hot)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:16px}
.plot .row{margin-bottom:10px;min-height:28px}.plot strong{font-size:16px}
.map{position:relative;border-radius:6px;overflow:hidden;background:#e5eaed}
canvas{display:block;width:100%;image-rendering:pixelated}
.map svg{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:manipulation}
svg g[data-i]{cursor:pointer}
.scale{font:12px Consolas,monospace;margin:9px 0;gap:7px}.scale i{flex:1;height:8px;border-radius:2px}
.legend{color:#375767;font-size:13px;gap:8px 20px}
.legend b{font-size:17px;vertical-align:middle}
.legend i{display:inline-block;border:1px solid #9baab1;width:14px;height:12px;margin:0 4px 0 0}
.hatch{background:repeating-linear-gradient(135deg,#81939c 0 2px,#edf1f2 2px 5px)}
input[type=checkbox]{min-height:0;accent-color:var(--teal)}
#probe{background:#edf5f4;padding:9px 12px;margin:9px 0;border-radius:5px;color:#174f4a}
.hint{margin-top:9px}
table{width:100%;border-collapse:collapse;font-size:13px;text-align:right}
td,th{white-space:nowrap;padding:7px 6px;border-bottom:1px solid #e4ebed}
th{background:#f5f8f9;color:#4d646e;position:sticky;top:0;z-index:1}
td:first-child,th:first-child{text-align:left}
td button{font-size:13px;padding:3px 7px;min-height:28px}
tr.active{background:#e4f3ef}tr.missing{color:#93391f;background:#fff7eb}
.scroll{overflow:auto;margin:12px 0;max-height:337px}
.bar{display:inline-block;height:8px;border-radius:2px;background:#cb6a43;margin-right:6px}
.details{margin:12px 0 0}summary{cursor:pointer;color:var(--teal)}
footer{padding:15px 0 3px}a{color:var(--teal)}
@container(max-width:940px){.two{grid-template-columns:1fr}.metrics{grid-template-columns:1fr 1fr}.metric:nth-child(2){border:none}.pair{gap:13px}.controls .actions{margin-left:0}.metric{margin:9px 0}}
@container(max-width:720px){.pair{grid-template-columns:1fr}.panel{padding:12px}main{padding:14px}.metric{padding:0 10px}.metric small{font-size:12px}.controls{gap:8px}.legend{gap:6px 11px}button,input,select{font-size:13px;padding:6px 9px}}
`;
const page=`<style>${css}@media(prefers-color-scheme:dark){:host{color-scheme:light;filter:invert(1) hue-rotate(180deg)}canvas,img{filter:invert(1) hue-rotate(180deg)}} button,select{min-height:38px}</style><main>
<header><div><div class="tag">EE INTELLIGENCE　/　SENSORS</div><h1>温度布点与热点漏检</h1></div>
<div class="actions"><span id="source" class="badge"></span><button id="import">导入 CSV</button><button id="reset" hidden>返回合成实验</button><input type="file" id="file" accept=".csv,text/csv" hidden></div></header>
<div id="alert" role="alert" hidden></div>
<div class="panel controls">
<label id="regionLabel">参考温度场<select id="domain"><option value="board">全板顶面 · 0.25 mm</option><option value="u1">U1 局部 · 0.025 mm</option></select></label>
<label id="planLabel">布点方式<select id="plan"><option value="blind">分散布点</option><option value="guided">优先覆盖 U1.5</option></select></label>
<label id="countLabel">布点数<select id="count"></select></label>
<label id="frameLabel" hidden>采样帧<select id="frame"></select></label>
<label>演示阈值 °C<input type="number" step="any" id="limit" value="34"></label>
<div class="actions"><button id="omit">移除最高点</button><button id="undo">恢复布点</button><button id="save" class="dark">导出当前帧</button></div>
</div>
<div class="metrics" id="metrics"></div>
<section class="panel">
<div class="row"><h2 id="verdict"></h2><div class="actions"><label><input type="checkbox" id="extend"> 最近邻外推</label><label><input type="checkbox" id="edges" checked> 三角网</label><button class="mini" id="diff" aria-pressed="false">查看误差场</button></div></div>
<div class="pair">
${['a','b'].map(key=>`<div class="plot"><div class="row"><strong id="${key}title"></strong><small id="${key}sub"></small></div>
<div class="map"><canvas id="${key}map"></canvas><svg id="${key}overlay" role="img" aria-label="点选传感器临时切换缺测状态"></svg></div>
<div class="scale" id="${key}scale"></div></div>`).join('')}
</div>
<div class="legend" id="legend"></div><div id="probe"></div>
<p class="muted" id="support"></p></section>
<div class="two">
<section class="panel"><div class="row"><h2 id="compareTitle"></h2><button class="mini" id="exportCompare">比较 CSV ↓</button></div>
<div class="scroll" id="comparison"></div><p id="explain" class="hint"></p>
</section>
<section class="panel"><div class="row"><h2>逐点留一验证</h2><button class="mini" id="saveLOO">验证 CSV ↓</button></div>
<div class="scroll" id="folds"></div><p class="hint" id="foldHint"></p></section></div>
<details class="panel details"><summary>CSV 约定与误差口径</summary>
<p class="hint">首行固定为 <code style="overflow-wrap:anywhere">${S.header}</code>。来源为 synthetic 或 measured，区域为 board 或 u1。每个编号的位置固定，缺测写空温度与 missing。导入仅在当前页内存中处理，不关联内置参考场。</p>
<p class="hint">峰值差 = 参考峰温 − 有效采样最高温。留一误差 = 去掉该点后的同坐标预测 − 原读数。留一 RMSE 仅用其余点凸包内可预测的点。外推和缺测不计入验证。</p>
</details>
<footer>仅离线软件实验 · 内置数据为 1 A 板层仿真。阈值用于比较采样漏检，不能用于制造、器件结温或安全判断。导入数据的来源由文件声明，未经核验。</footer>
</main>`;
const fmt=(n,d=3)=>Number.isFinite(n)?n.toFixed(d):'—';
const labelPlan=p=>p==='guided'?'优先 U1.5':'分散';
const table=(heads,rows)=>`<table><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const download=(name,csv)=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=name+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
function bitmap(el,values,g,lo,hi,diff,mask){
  // The shared palette accepts finite samples. Mask empty cells after color lookup.
  const img=M.pixels(values.map(v=>Number.isFinite(v)?v:lo),lo,hi,diff);
  for(let i=0;i<values.length;i++){
    const stripe=(i%g.nx+Math.floor(i/g.nx))%5<2;
    if(!Number.isFinite(values[i]))img.set([222,229,233,255],4*i);
    else if(!diff&&mask?.[i]===3){
      for(let c=0;c<3;c++)img[4*i+c]=stripe?img[4*i+c]*.47:img[4*i+c]*.6+100;
    }
  }
  el.width=g.nx;el.height=g.ny;
  el.getContext('2d').putImageData(new ImageData(img,g.nx,g.ny),0,0);
}

class Panel extends HTMLElement{
  constructor(){
    super();this.attachShadow({mode:'open'});
    this.$=id=>this.shadowRoot.getElementById(id);
    this.muted=new Set();this.cache=new Map();this.diff=false;
  }
  async connectedCallback(){
    if(this.started)return;this.started=true;
    try{
      this.packet=await M.unpack(globalThis.XThermPacket);
      this.shadowRoot.innerHTML=page;
      this.bind();this.change();
    }catch(e){this.shadowRoot.textContent='无法打开本地温度实验。'+e.message;this.started=false;}
  }
  cached(domain,plan){
    const key=domain+plan;
    if(!this.cache.has(key)){
      const exp=S.experiment(this.packet,domain,plan);
      this.cache.set(key,{domain,plan,exp,rows:S.compare(exp)});
    }
    return this.cache.get(key);
  }
  warn(text=''){
    this.$('alert').hidden=!text;this.$('alert').textContent=text;
  }
  bind(){
    const $=this.$;
    $('count').innerHTML=S.counts.map(n=>`<option value="${n}">${n} 点</option>`).join('');
    $('count').value='21';
    for(const id of ['domain','plan','count','frame','undo'])$(id)[id==='undo'?'onclick':'onchange']=()=>this.change();
    $('limit').oninput=()=>this.metrics();
    $('edges').onchange=()=>this.maps();
    $('extend').onchange=()=>this.render();
    $('diff').onclick=()=>{this.diff=!this.diff;this.maps();};
    $('reset').onclick=()=>{this.user=null;this.diff=false;this.change();};
    $('omit').onclick=()=>{if(this.a.peak)this.toggle(this.a.peak.id);};
    $('import').onclick=()=>$('file').click();
    $('file').onchange=async()=>{
      const file=$('file').files[0];if(!file)return;
      try{
        if(file.size>1048576)throw Error('文件超过 1 MiB');
        this.loadCSV(await file.text());
      }catch(e){this.warn('未加载文件，保留原数据。'+e.message);}
      finally{$('file').value='';}
    };
    $('save').onclick=()=>download(this.source+'-'+this.domain,S.exportCSV({source:this.source,domain:this.domain,frames:[{time:this.time,points:this.points}]}));
    $('saveLOO').onclick=()=>download(this.source+'-loo',S.foldCSV(this.a));
    $('exportCompare').onclick=()=>download('synthetic-'+this.domain+'-comparison',S.compareCSV(this.cases));
    $('comparison').onclick=e=>{
      const item=e.target.closest('button');if(!item)return;
      if(this.user)$('frame').value=item.dataset.frame;
      else{$('count').value=item.dataset.n;$('plan').value=item.dataset.plan;}
      this.change();
    };
    $('folds').onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      this.toggle(b.dataset.id);
    };
    for(const key of ['a','b']){
      const svg=$(key+'overlay');
      svg.onclick=e=>{
        const mark=e.target.closest('g[data-i]');
        if(mark){this.toggle(this.points[+mark.dataset.i].id);return;}
        this.pointer(svg,e);
      };
      svg.onpointermove=e=>this.pointer(svg,e);
    }
  }
  pointer(svg,e){
    const r=svg.getBoundingClientRect(),g=this.g;
    const x=g.x+(e.clientX-r.left)/r.width*g.nx*g.step;
    const y=g.y+(e.clientY-r.top)/r.height*g.ny*g.step;
    const mark=e.target.closest('g[data-i]');
    if(mark){const p=this.points[+mark.dataset.i];this.probe(p.x,p.y,p);return;}
    if(x<g.x||y<g.y||x>=g.x+g.nx*g.step||y>=g.y+g.ny*g.step)return;
    this.probe(x,y);
  }
  probe(x,y,p){
    const est=this.a.mesh.predict(x,y,this.$('extend').checked);
    const ref=this.exp?this.exp.reference[M.index(this.g,x,y)]:null;
    const how=est.kind==='sample'?this.sampleLabel:est.kind==='inside'?'插值':est.kind==='outside'&&est.v!==null?'外推':'无估计';
    this.$('probe').textContent=`${p?p.id+'　':''}(${fmt(x,4)}, ${fmt(y,4)}) mm　${p?.v===null?'缺测　':''}${how} ${fmt(est.v)} °C`+
      (this.exp?`　参考 ${fmt(ref)} °C`:'')+(this.exp&&est.v!==null?`　差值 ${fmt(est.v-ref)} K`:'');
  }
  loadCSV(text){
    const parsed=S.parseCSV(text);
    const $=this.$;
    this.user=parsed;this.diff=false;
    $('frame').innerHTML=parsed.frames.map((f,i)=>`<option value="${i}">${f.time} s</option>`).join('');
    $('frame').value='0';this.change();
  }
  change(){
    const $=this.$;
    this.warn();this.muted.clear();
    const imported=!!this.user;
    for(const id of ['regionLabel','planLabel','countLabel','diff','exportCompare'])$(id).hidden=imported;
    for(const id of ['frameLabel','reset'])$(id).hidden=!imported;
    this.source=this.user?.source??'synthetic';
    this.sampleLabel=this.source==='measured'?'实测点（文件声明）':'合成采样点';
    this.domain=this.user?.domain??$('domain').value;
    this.g=S.domains[this.domain];
    $('source').textContent=imported?(this.source==='measured'?'导入 · 声明实测，未核验':'导入 · 合成数据'):'合成采样 · 仿真参考';
    if(imported){
      const frame=this.user.frames[+$('frame').value];
      this.base=frame.points;this.time=frame.time;this.exp=null;
    }else{
      this.cases=['blind','guided'].map(p=>this.cached(this.domain,p));
      this.exp=this.cached(this.domain,$('plan').value).exp;
      this.base=this.exp.points.slice(0,+$('count').value);this.time=0;
    }
    this.render();
  }
  toggle(id){
    const point=this.base.find(p=>p.id===id);if(!point||point.v===null)return;
    if(this.muted.has(id))this.muted.delete(id);else this.muted.add(id);
    this.render();
  }
  render(){
    const $=this.$;
    this.points=this.base.map(p=>this.muted.has(p.id)?{...p,v:null}:p);
    this.a=S.analyze(this.points,this.exp?.truth);
    this.field=S.field(this.a.mesh,this.g,this.exp?.reference,$('extend').checked);
    $('omit').disabled=!this.a.peak;$('undo').disabled=!this.muted.size;
    this.metrics();this.maps();this.compare();this.folds();
    const p=this.a.peak??this.points[0];this.probe(p.x,p.y,p);
  }
  metrics(){
    const a=this.a,$=this.$;
    const metric=(label,value,note,cls='')=>`<div class="metric"><small>${label}</small><b class="${cls}">${value}</b><small>${note}</small></div>`;
    const verdict=S.threshold(a.peak,this.exp?.truth,$('limit').valueAsNumber);
    const messages={found:'有采样点达到阈值',missed:'参考场达到阈值，采样点漏检',below:'参考场未达到阈值',unverified:'采样未达阈值，区域峰值未知',unknown:'缺少有效读数或阈值'};
    $('verdict').textContent=messages[verdict];
    $('verdict').className=verdict==='missed'?'warn':'';
    const h=a.hotFold;
    $('metrics').innerHTML=
      metric('有效布点',a.valid+' / '+a.total,`缺测 ${a.total-a.valid} 个 · 覆盖 ${fmt(this.field.coverage*100,1)}%`)+
      metric('最高采样温度',fmt(a.peak?.v)+' °C',a.peak?`${a.peak.id} · (${a.peak.x}, ${a.peak.y}) mm`:'无有效点')+
      (this.exp?metric('参考峰温 − 采样峰温',fmt(a.gap)+' K',`峰位偏移 ${fmt(a.offset,2)} mm`,verdict==='missed'?'warn':'good'):
        metric('最高点留一误差',fmt(h?.error)+' K','预测 − 读数 · 无参考场'))+
      metric('留一 RMSE',fmt(a.rmse)+' K',`可评估 ${a.nLOO} / ${a.valid} 个有效点`);
  }
  maps(){
    const $=this.$,{g,field:f,a}=this,{nx,ny,step}=g;
    const temperatures=a.mesh.valid.map(p=>p.v);
    const lo=this.exp?(this.domain==='board'?28.5:31):temperatures.length?Math.min(...temperatures)-.5:0;
    const hi=this.exp?(this.domain==='board'?36:40):temperatures.length?Math.max(...temperatures)+.5:1;
    const showError=this.diff&&!!this.exp;
    $('diff').setAttribute('aria-pressed',String(showError));
    $('diff').textContent=showError?'返回插值场':'查看误差场';
    const blank=new Float64Array(nx*ny).fill(NaN);
    const title=this.domain==='board'?'全板顶面':'U1 局部';
    $('atitle').textContent=this.exp?title+' · 参考场':title+' · 采样位置';
    $('asub').textContent=this.exp?'参考峰值 '+fmt(this.exp.truth.v)+' °C':this.time+' s · 无参考场';
    $('btitle').textContent=showError?'插值 − 参考':'分片线性插值';
    $('bsub').textContent=a.mesh.reason|| (this.exp?'凸包内 RMSE '+fmt(f.gridRMSE)+' K':a.mesh.triangles.length+' 个三角形');
    bitmap($('amap'),this.exp?.reference??blank,g,lo,hi,false);
    const lim=showError?Math.max(.1,Math.ceil(f.errors.reduce((v,t)=>Number.isFinite(t)?Math.max(v,Math.abs(t)):v,0)*10)/10):1;
    bitmap($('bmap'),showError?f.errors:f.values,g,showError?-lim:lo,showError?lim:hi,showError,f.classes);
    const scale=(min,max,diff)=>`<span>${fmt(min,2)} ${diff?'K':'°C'}</span><i style="background:linear-gradient(90deg,${(diff?M.diverging:M.thermal).join(',')})"></i><span>${fmt(max,2)} ${diff?'K':'°C'}</span>`;
    $('ascale').innerHTML=scale(lo,hi,false);
    $('bscale').innerHTML=showError?scale(-lim,lim,true):scale(lo,hi,false);
    $('legend').innerHTML=`<span>● ${this.sampleLabel}</span><span><b class="warn">×</b> 缺测</span>${this.exp?'<span>✦ 参考热点</span>':''}<span><i style="background:#dee5e9"></i>无估计</span>${!showError&&$('extend').checked?'<span><i class="hatch"></i>最近邻外推</span>':''}`;
    $('support').textContent=(a.mesh.reason?a.mesh.reason+'，无法确定平面，已停用插值和外推。':'')+
     `左上原点为 (${g.x}, ${g.y}) mm，宽 ${roundText(nx*step)} mm，高 ${roundText(ny*step)} mm。点击有效点临时移除，再点恢复。外推不参与误差统计。`;
    const w=600,h=w*ny/nx,k=w/(nx*step),u=p=>(p.x-g.x)*k,v=p=>(p.y-g.y)*k;
    for(const side of ['a','b']){
      const svg=$(side+'overlay');svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
      let markup='';
      if(side==='b'&&$('edges').checked){
        const pts=a.mesh.valid;
        markup+=a.mesh.triangles.map(t=>`<polygon points="${t.map(j=>u(pts[j])+','+v(pts[j])).join(' ')}" fill="none" stroke="#122540" stroke-opacity=".5" stroke-width="1"/>`).join('');
      }
      if(this.exp){
        const t=this.exp.truth;
        markup+=`<path transform="translate(${u(t)} ${v(t)})" d="M0 -15L4 -4L15 0L4 4L0 15L-4 4L-15 0L-4 -4Z" stroke="#302321" stroke-width="2" fill="#ffe176"/>`;
      }
      this.points.forEach((p,i)=>{
        const cx=u(p),cy=v(p),gap=p.v===null;
        const left=cx>w-56,dy=cy<22?20:-10;
        markup+=`<g data-i="${i}" transform="translate(${cx} ${cy})"><title>${p.id} · ${gap?'缺测':fmt(p.v)+' °C'}</title>
          <circle r="12" fill="transparent"/>`;
        if(gap)markup+='<circle r="8" fill="#fff3df"/><path d="M-5 -5L5 5M-5 5L5 -5" stroke="#aa361e" stroke-width="3"/>';
        else{
          const color=side==='a'&&!this.exp?'rgb('+[...M.pixels([p.v],lo,hi)].slice(0,3).join(',')+')':'#142e42';
          markup+=`<circle r="${side==='a'&&!this.exp?8:5}" stroke="white" stroke-width="2.2" fill="${color}"/>`;
        }
        if((this.points.length<=21||a.peak?.id===p.id)&&p.id.length<=6)markup+=`<text x="${left?-8:8}" y="${dy}" font-size="13" font-weight="bold" text-anchor="${left?'end':'start'}" fill="white" stroke="#152f41" stroke-width="3" paint-order="stroke" pointer-events="none">${p.id}</text>`;
        markup+='</g>';
      });
      svg.innerHTML=markup;
    }
  }

  compare(){
    const $=this.$;
    if(this.user){
      $('compareTitle').textContent='采样帧 · 原始记录';
      $('comparison').innerHTML=table(['时间 s','有效点','缺测','峰温 °C','最高点'],this.user.frames.map((f,i)=>{
        const valid=f.points.filter(p=>p.v!==null),p=valid.reduce((a,b)=>!a||a.v<b.v?b:a,null);
        return `<tr class="${i===+$('frame').value?'active':''}"><td><button data-frame="${i}">${f.time}</button></td><td>${valid.length}</td><td>${f.points.length-valid.length}</td><td>${fmt(p?.v)}</td><td>${p?.id??'—'}</td></tr>`;
      }));
      $('explain').textContent='切换帧会取消临时移除。未知区域峰值，不能从离散点确认有无漏检。';
      return;
    }
    $('compareTitle').textContent='不同布点数 · 完整方案';
    const rows=[];
    for(let i=0;i<S.counts.length;i++)for(const {plan,rows:data} of this.cases){
      const r=data[i],chosen=+$('count').value===r.n&&plan===$('plan').value;
      rows.push(`<tr class="${chosen?'active':''}"><td><button data-n="${r.n}" data-plan="${plan}">${r.n} · ${labelPlan(plan)}</button></td>
        <td><i class="bar" style="width:${Math.min(55,r.gap*8)}px"></i>${fmt(r.gap)}</td><td>${fmt(r.rmse)}</td><td>${r.nLOO}</td><td>${fmt(r.hotError)}</td><td>${fmt(r.dropHotGap)}</td></tr>`);
    }
    $('comparison').innerHTML=table(['点数 · 方式','峰值差 K','留一 RMSE K','折数','最高点留一 K','去最高后差 K'],rows);
    $('explain').textContent='点击方案切换并恢复完整布点。最高点留一是同位置预测减原读数，去最高后差是参考峰温减其余点最高读数。两种方案均保留四个外围点，分别加入中心或 U1.5 焊盘，再按离已有点最远的候选逐个加点。留一误差小也可能漏掉窄热点。';
  }
  folds(){
    const $=this.$,a=this.a;
    const rows=this.points.map(p=>{
      const r=a.folds.find(f=>f.id===p.id),absent=this.base.find(q=>q.id===p.id).v===null;
      const state=absent?'原缺测':!r?'已移除':r.kind==='outside'?'凸包外':r.kind==='degenerate'?'退化':'内插';
      return `<tr class="${!r?'missing':a.peak?.id===p.id?'active':''}"><td><button data-id="${p.id}" ${absent?'disabled':''} title="切换该点">${p.id}</button></td>
        <td>${fmt(p.v)}</td><td>${fmt(r?.pred)}</td><td>${fmt(r?.error)}</td><td>${state}</td><td>${p.x}, ${p.y}</td></tr>`;
    });
    $('folds').innerHTML=table(['编号','读数 °C','预测 °C','误差 K','留一位置','坐标 mm'],rows);
    const h=a.hotFold;
    $('foldHint').textContent=h?`去掉最高点 ${h.id} 后，其余点最高温 ${fmt(h.remaining)} °C。同位置留一误差 ${fmt(h.error)} K。${this.exp&&h.miss!==null?'相对参考峰温仍差 '+fmt(h.miss)+' K。':''}破折号表示无法评估。`:'没有有效温度，无法进行留一验证。';
  }
}
const roundText=x=>Number(x.toFixed(5));
if(!customElements.get('sensor-map'))customElements.define('sensor-map',Panel);
})();
