// Offline view, no network, no solver. The numerical data remain in results.json.
(function(){
'use strict';
const family={all:'全部盲测',single:'新单热源',dual:'双热源',patch:'局部热斑'};
const method={extend:'原六点增补',minimax:'训练最优'};
const fmt=(n,d=3)=>n.toFixed(d);
const css=`
:host{display:block;container-type:inline-size;color:#153749;--green:#006d62;--brick:#ae4025;--line:#dbe3e6;--sub:#516877;font:14px/1.56 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
*{box-sizing:border-box}main{padding:26px clamp(14px,3vw,42px)}
header,.row,.toolbar,.keys,.scale{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header,.row{justify-content:space-between}
h1,h2,p{margin:0}h1{font-size:clamp(25px,3vw,35px);letter-spacing:-.035em}h2{font-size:17px}
.tag{font:bold 12px Consolas,monospace;letter-spacing:.13em;color:var(--green)}
small,.sub,footer{font-size:13px;color:var(--sub)}
.pill{border:1px solid #bed8d3;background:#e0f3ef;padding:6px 10px;color:#005c54;border-radius:6px}
.proof{margin-top:15px;padding:13px 18px;border-left:4px solid var(--green);background:#daedea}
.toolbar{margin:14px 0;align-items:end;gap:14px}
select,button,.download{font:inherit;color:inherit;border:1px solid #c4d2d7;background:white;border-radius:6px;padding:7px 12px;cursor:pointer}
button:hover,select:hover{border-color:var(--green)}a{color:var(--green)}.download{margin-left:auto;text-decoration:none;color:white;background:var(--green);font-weight:600}
button:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid #ed9f31;outline-offset:2px}
.toolbar label{display:grid;gap:3px;font-size:13px;color:var(--sub)}
select{font-size:14px;color:#133547}
section,.stats{background:white;border:1px solid var(--line);border-radius:12px;min-width:0}
section{padding:18px}.stats{display:grid;grid-template-columns:repeat(4,1fr);margin:14px 0}
.stats div{margin:15px 0;padding:0 18px;border-right:1px solid var(--line)}.stats div:last-child{border:0}
.stats b{display:block;font-size:clamp(22px,2.3vw,30px);line-height:1.4}
.warm{color:var(--brick)}.cool{color:var(--green)}
.panes{display:grid;grid-template-columns:1.4fr minmax(340px,1fr);gap:14px;align-items:start}
.map{position:relative;aspect-ratio:59/38;margin:12px 0 7px}
.map img,.map svg{display:block;width:100%;height:100%;position:absolute;inset:0;border-radius:5px}
.map img{image-rendering:pixelated}.map svg{overflow:visible}
.map g[data-site]{cursor:pointer}
.scale{font:13px Consolas,monospace;gap:6px}.scale i{height:9px;flex:1;border-radius:3px}
.keys{font-size:13px;color:var(--sub);margin:10px 0;gap:5px 16px}
.box{background:#eef5f5;border-radius:7px;padding:11px 14px;line-height:1.75;margin-top:12px}
#bars{display:grid;gap:3px;margin:12px 0}
.bar{display:grid;grid-template-columns:96px auto 61px;gap:6px;align-items:center;font:13px "Segoe UI","Microsoft YaHei",sans-serif;padding:5px 6px;text-align:left;border:1px solid transparent}
.bar[aria-pressed=true],button.active{background:#e5f3f0;border-color:#389988}
.bar i{height:11px;background:#eff3f4;position:relative;border-radius:2px}
.bar i:after{position:absolute;left:18.75%;top:-4px;height:19px;width:1.5px;background:#314d5a;content:""}
.bar em{display:block;height:100%;background:var(--green);border-radius:2px}.bar em.over{background:#cf633c}
.bar b{text-align:right}
.scroll{overflow:auto;margin:10px 0 0}
table{width:100%;border-collapse:collapse;text-align:right;white-space:nowrap;font-size:13px}
th{background:#f3f6f7;font-weight:600;color:#465e6d}
td,th{border-bottom:1px solid #edf1f2;padding:6px 10px}
td:first-child,th:first-child{text-align:left}
td button{font-size:13px;padding:3px 6px}
tr.active{background:#e1f3ef}
footer{padding:14px 0 0}.note{font-size:13px;line-height:1.7;color:var(--sub);margin-top:10px}
#caseLabel{font-size:20px}.wide{margin-top:14px}
@container(max-width:875px){.panes{grid-template-columns:1fr}.stats{grid-template-columns:1fr 1fr}.stats div:nth-child(2){border:none}.download{margin-left:0}}
@container(max-width:480px){main{padding:10px}section{padding:12px}.toolbar{gap:8px}.stats div{margin:9px 0;padding:0 10px}.bar{grid-template-columns:87px auto 53px;font-size:12px}.proof{padding:9px 11px}.stats small{font-size:12px}}
`;
const page=`<style>${css}@media(prefers-color-scheme:dark){:host{color-scheme:light;filter:invert(1) hue-rotate(180deg)}canvas,img{filter:invert(1) hue-rotate(180deg)}} button,select{min-height:38px}</style><main>
<header><div><div class="tag">BLIND STUDY　 /　 REV A　 /　 01</div><h1>温度布点独立盲测</h1></div><span class="pill">纯仿真　·　无实测数据</span></header>
<p class="proof" id="proof"></p>
<div class="toolbar">
<label>布点规则<select id="method"><option value="extend">原六点增补</option><option value="minimax">训练最优</option></select></label>
<label>点数预算<select id="budget"></select></label>
<label>测试族<select id="group">${Object.entries(family).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
<label>采样状态<select id="loss"><option value="normal">全部有效</option><option value="lost">移除最高读数</option></select></label>
<button id="download" class="download">导出选中布局 CSV ↓</button></div>
<div class="stats" id="stats"></div>
<div class="panes">
<section>
<div class="row"><h2 id="caseLabel"></h2><label><input type="checkbox" id="eligible"> 高亮 3 K 合格区</label><button id="worst">定位本组最差</button></div>
<p class="sub" id="desc"></p>
<div class="map"><img id="field" alt="当前工况下的顶面仿真温度场"><svg id="markers" viewBox="0 0 590 380" aria-label="白点为传感器，星形为参考峰温"></svg></div>
<div class="scale"><span>28 °C</span><i id="legend"></i><span>46 °C</span></div>
<div class="keys"><span>✦ 参考热点</span><span>● 传感器</span><span>◎ 最高有效读数</span><span>× 失效点</span></div>
<div class="box" id="detail"></div>
<p class="note" id="point"></p>
</section>
<section><div class="row"><h2>逐例漏峰量 / K</h2><small>竖线为 3 K</small></div>
<p class="sub">点击工况查看热图。橙色表示超过目标。</p>
<div id="bars"></div>
<p class="note" id="setInfo"></p></section>
</div>
<section class="wide"><div class="row"><h2>固定方案对照</h2><small id="filter"></small></div>
<div class="scroll"><table><thead><tr><th>选择方案</th><th>点数</th><th>训练最坏 K</th><th>盲测最坏 K</th><th>盲测中位 K</th><th>超 3 K</th></tr></thead><tbody id="table"></tbody></table></div>
<p class="note">训练列始终采用全部有效读数。盲测按当前选定分组和失效状态统计。增补方案保留原六点，按最远距离补点。训练最优方案在全板中心网格上分别求解，各预算的点位可以不同。</p></section>
<details class="wide"><summary>为何少于 13 点不够？</summary><div class="box" id="witness"></div></details>
<footer>0.25 mm 网格 · 坐标原点在左上，向右为 x，向下为 y。CSV 含全部 16 个工况的原始合成读数，time_s 只表示帧号。盲测后未重新选点。模型未校准，不能用于制造或安全放行。</footer>
</main>`;

class BlindStudy extends HTMLElement{
  constructor(){
    super();this.attachShadow({mode:'open'});
    this.$=id=>this.shadowRoot.getElementById(id);
  }
  connectedCallback(){
    const data=globalThis.thermalBlindData;
    if(!data||!data.study.simulation_only){this.shadowRoot.textContent='缺少仿真数据包';return;}
    const $=this.$,s=this.s=data.study;
    this.images=data.images;this.areas=data.eligible;
    this.shadowRoot.innerHTML=page;
    $('budget').innerHTML=[...new Set(s.designs.map(d=>d.budget))].map(k=>`<option value="${k}">${k} 点</option>`).join('');
    $('legend').style.background='linear-gradient(90deg,'+data.colors.join(',')+')';
    const p=s.diagnostic;
    $('proof').textContent=`完整盲测的 ${p.lower_bound} 个工况没有可共用的合格位置。要让所有工况漏峰不超过 3 K，至少需要 ${p.lower_bound} 个点。两套预先锁定的 16 点方案都未达标。`;
    $('witness').textContent=`在 35,872 个网格中心逐一检查。工况 ${p.disjoint_ids.join('、')} 的合格位置集合两两不相交，每个集合至少要一个点。事后覆盖核验得到全组最少 ${p.min_sites} 点。此数字针对已知的 16 个仿真场，不能保证未来工况。若任失一点仍须达标，按同一互斥关系至少要 ${2*p.lower_bound} 点。`;
    for(const id of ['method','budget','group','loss'])$(id).onchange=()=>this.draw(id==='group');
    $('worst').onclick=()=>this.draw(true);
    $('eligible').onchange=()=>this.draw(false);
    $('bars').onclick=e=>{const button=e.target.closest('button');if(button){this.frame=Number(button.dataset.frame);this.draw(false);}};
    $('table').onclick=e=>{
      const button=e.target.closest('button');if(!button)return;
      const d=s.designs.find(x=>x.name===button.dataset.name);
      $('method').value=d.family;$('budget').value=String(d.budget);this.draw(false);
    };
    $('markers').onclick=e=>{const site=e.target.closest('[data-site]');if(site)this.readPoint(+site.dataset.site);};
    this.draw(true);
  }
  readPoint(i){
    const p=this.current.sites[i],r=this.current.rows[this.frame];
    this.$('point').textContent=`${p.id}　(${p.xy.join(', ')}) mm　原读数 ${fmt(r.readings_ticks[i]/1e7,4)} °C${this.lost&&p.id===r.worst_outage_id?' · 此帧已移除':''}　|　点击白点切换读数`;
  }
  draw(reset){
    const $=this.$,s=this.s,group=$('group').value;
    const d=this.current=s.designs.find(x=>x.family===$('method').value&&x.budget===+$('budget').value);
    const lost=this.lost=$('loss').value==='lost';
    const metric=lost?'one_loss_K':'gap_K';
    const cases=s.blind_cases.filter(c=>group==='all'||c.family===group);
    const worst=cases.reduce((a,b)=>d.rows[b.frame][metric]>d.rows[a.frame][metric]?b:a);
    if(reset)this.frame=worst.frame;
    const f=this.frame,c=s.blind_cases[f],r=d.rows[f];
    const stats=item=>lost?item.blind[group].outage:item.blind[group];
    const a=stats(d);
    const card=(key,v,sub)=>`<div><small>${key}</small><b>${v}</b><small>${sub}</small></div>`;
    $('stats').innerHTML=card('盲测最坏漏峰',fmt(a.worst_K)+' K','本组最差 '+worst.id)+
      card('盲测中位漏峰',fmt(a.median_K)+' K',family[group]+' · '+a.n+' 例')+
      card('超出 3 K',a.above+' / '+a.n,lost?'任一点失效的最坏情况':'所有采样有效')+
      card('训练最坏漏峰',fmt(d.train.worst_K)+' K','16 个训练场 · 未移除');
    $('download').onclick=()=>this.dispatchEvent(new CustomEvent('layoutcsv'));
    $('caseLabel').textContent=`${c.id} · ${family[c.family]}　${fmt(r[metric])} K`;
    $('caseLabel').className=r[metric]>3?'warm':'cool';
    const v=c.source;
    $('desc').textContent=c.family==='patch'?
      `热斑中心 (${v[0]}, ${v[1]}) mm · ${v[2]} × ${v[3]} mm · 转移 ${Math.round(v[4]*100)}% 功率`:
      '重新分配总功率　'+v.filter((_,i)=>i%2===0).map((name,i)=>name+' '+Math.round(v[i*2+1]*100)+'%').join('  /  ');
    $('field').src='data:image/png;base64,'+this.images[f];
    const points=d.sites.map((p,i)=>({...p,i,temp:r.readings_ticks[i]/1e7,off:lost&&p.id===r.worst_outage_id}));
    const hot=points.filter(p=>!p.off).reduce((a,b)=>a.temp>=b.temp?a:b);
    let markup='';
    if($('eligible').checked){
      const regions=this.areas[f].map(id=>'M'+(id%236)*2.5+','+Math.floor(id/236)*2.5+'h2.5v2.5h-2.5Z').join('');
      markup='<rect width="590" height="380" fill="#0d2039" opacity=".48"/><path d="'+regions+'" fill="#74ffec" stroke="#74ffec" stroke-width=".65"/>';
    }
    markup+=points.map(p=>{
      const [x,y]=p.xy.map(z=>10*z);
      return `<g data-site="${p.i}" transform="translate(${x} ${y})" style="cursor:pointer"><title>${p.id} · ${fmt(p.temp,4)} °C</title>
      <circle r="10" fill="transparent"/>${hot===p?'<circle r="10" stroke="#fff" stroke-width="2.5" fill="none"/>':''}
      ${p.off?'<path stroke="#361b32" stroke-width="4" d="M-6,-6L6,6M6,-6L-6,6"/>':'<circle r="5" fill="white" stroke="#183246" stroke-width="2.5"/>'}
      <text x="${x>530?-11:11}" y="${y<24?18:-7}" text-anchor="${x>530?'end':'start'}" font-size="13" font-weight="bold" stroke="#13334b" stroke-width="3" fill="white" paint-order="stroke">${p.id}</text></g>`;
    }).join('');
    const [x,y]=c.peak_xy.map(z=>z*10);
    if(!$('eligible').checked)markup+=`<path d="M0,-12L3,-3L12,0L3,3L0,12L-3,3L-12,0L-3,-3Z" transform="translate(${x} ${y})" fill="#ffe364" stroke="#512929" stroke-width="2" pointer-events="none"/>`;
    $('markers').innerHTML=markup;
    $('detail').textContent=`参考峰温 ${fmt(c.peak_C)} °C，位于 (${c.peak_xy.join(', ')}) mm。${lost?'移除 '+r.worst_outage_id+' 后，':''}最高有效点 ${hot.id} 读数 ${fmt(hot.temp)} °C。${s.diagnostic.eligible_counts[f]} 个网格中心可在此工况达到 3 K 目标。${$('eligible').checked?'青色为合格区，已暂时隐藏星形标记。':''}`;
    this.readPoint(hot.i);
    $('bars').innerHTML=cases.map(item=>{
      const gap=d.rows[item.frame][metric];
      return `<button class="bar" data-frame="${item.frame}" aria-pressed="${f===item.frame}"><span>${item.id} · ${family[item.family]}</span><i><em class="${gap>3?'over':''}" style="width:${100*gap/16}%"></em></i><b>${fmt(gap)}</b></button>`;
    }).join('');
    $('setInfo').textContent='各条使用相同的 0–16 K 量程。漏峰量 = 全场峰温 − 最高有效读数。选择布局后保留当前工况以便横向对照。';
    $('filter').textContent=family[group]+' · '+(lost?'任失一点':'全部有效');
    $('table').innerHTML=s.designs.map(item=>{
      const st=stats(item);
      return `<tr class="${item===d?'active':''}"><td><button data-name="${item.name}" class="${item===d?'active':''}">${method[item.family]} · ${item.budget}</button></td><td>${item.budget}</td><td>${fmt(item.train.worst_K)}</td><td>${fmt(st.worst_K)}</td><td>${fmt(st.median_K)}</td><td>${st.above} / ${st.n}</td></tr>`;
    }).join('');
  }
}
if(!customElements.get('thermal-blind-study'))customElements.define('thermal-blind-study',BlindStudy);
})();
