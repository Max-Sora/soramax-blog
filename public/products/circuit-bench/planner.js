'use strict'
globalThis.Planner=(()=>{
 const $=id=>document.getElementById(id)
 const fmt=(x,n=3)=>x==null?'—':x.toFixed(n)
 const corners=k=>refs.cases[k].join('/')
 const cell=(arr,tag)=>'<tr>'+arr.map(v=>'<'+tag+'>'+v+'</'+tag+'>').join('')+'</tr>'
 const table=(heads,rows)=>'<thead>'+cell(heads,'th')+'</thead><tbody>'+rows.map(r=>cell(r,'td')).join('')+'</tbody>'
 const unit=u=>({uH:'µH',uF:'µF',ohm:'Ω',mOhm:'mΩ'}[u]||u)
 let edited=false,active
 const note=(s,bad=false)=>{$('planStatus').textContent=s;$('planStatus').classList.toggle('alert',bad)}
 function fill(a,c){
   $('inputs').replaceChildren()
   for(const [key,title,u,,lo,hi,n] of Study.fields[a.mode]){
     const label=document.createElement('label'),input=document.createElement('input'),hint=document.createElement('small')
     label.textContent=title+' / '+unit(u)
     input.id='param-'+key;input.value=c[key].join(', ');input.autocomplete='off'
     if(!n)input.inputMode='decimal'
     hint.textContent=n?'列表 · 最多 '+n+' 项':lo+' – '+hi
     input.oninput=()=>{edited=true;note('参数待应用。下方保留上次结果。')}
     label.append(input,hint);$('inputs').append(label)
   }
 }
 function read(){
   return Object.fromEntries(Study.fields[active.mode].map(([k])=>[k,$('param-'+k).value.split(/[,，]/).map(Lab.number)]))
 }
 function limitText(v,limit,digits){
   const s=fmt(v,digits)
   return Math.abs(v)!==limit&&fmt(Math.abs(v),digits)===fmt(limit,digits)?String(v):s
 }
 function buck(s,c){
   const peak=s.rows[0],gap=[...s.compared].sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff))[0]
   $('headline').innerHTML='<b>'+s.rows.length+' 组 · 最大纹波上界 '+limitText(s.high,c.ceiling[0],5)+' mVpp · '+s.ties+' 组并列</b><p>首个最坏点 '+peak.tag+' / '+peak.f+' kHz / '+peak.v+' V / '+peak.i+' A / '+peak.l+' µH / '+peak.r+' mΩ · '+peak.mode+'</p><p>电容 '+fmt(peak.cap)+' + ESR '+fmt(peak.esr)+' mVpp · 超过 '+c.ceiling[0]+' mVpp 的工况 '+s.excess+' 组</p>'
   const summary=gap?'最大绝对差 '+limitText(Math.abs(gap.diff),c.gap[0],3)+' mVpp，出现在 '+gap.tag+'、'+gap.v+' V、'+gap.i+' A。'+s.miss+' 组严格超过差限。':'当前没有同参数的仿真记录。'
   $('diagnosis').innerHTML='<h3>同条件仿真快照 · '+s.compared.length+' 组</h3><p>偏差取归档滤后纹波减去理想上界。'+summary+'</p>'+
     (gap?'<div class="scroll" tabindex="0"><table>'+table(['方案','V','A','模式','理想上界 mVpp','快照 mVpp','偏差 mVpp','快照均值 V'],s.compared.map(r=>[r.tag,r.v,r.i,r.mode,fmt(r.value,4),r.snap[6],limitText(r.diff,c.gap[0],4)+(r.outside?' ◆':''),r.snap[3]]))+'</table></div>':'')+
     '<h3>完整扫描 · 按纹波降序</h3><p>临界值为 ΔI/2。下方读数区使用列表的第一个频率 '+c.freq[0]+' kHz 及每行自己的元件值。原 162 组参考表保持 500 kHz。</p>'
   $('scan').innerHTML=table(['方案','kHz','输入 V','负载 A','L µH','C µF','ESR mΩ','模式','临界 A','摆幅 App','上界 mVpp'],s.rows.map(r=>[r.tag,r.f,r.v,r.i,fmt(r.l),r.C,r.r,r.mode,fmt(r.boundary,5),fmt(r.delta,5),limitText(r.value,c.ceiling[0],5)+(r.over?' ◆':'')]))
 }
 function radio(s,c){
   const w=s.worst,mus=s.rows.filter(r=>r.mu!=null).map(r=>r.mu)
   $('headline').innerHTML='<b>'+s.grid.length+' 频点 × 17 组合 · 最低回损 '+fmt(w.floor)+' dB · 最大 IL50 '+fmt(s.il)+' dB</b><p>'+w.f+' MHz · '+(w.ri<=w.ro?'IN':'OUT')+' · 偏差 '+corners(w.k)+' % · 低于 '+c.floor[0]+' dB 的工况 '+s.excess+' 组</p><p>现有点最小 μ '+fmt(mus.length?Math.min(...mus):null,5)+' · μ ≤ 1 共 '+mus.filter(v=>v<=1).length+' 组 · 未定义 '+(s.rows.length-mus.length)+' 组。不能证明全频稳定。</p>'
   $('diagnosis').innerHTML='<h3>逐点结果 · 标称及 16 个端点</h3><p>◆ 表示任一端回损低于下限。下方读数、偏差和热图同步使用该网络及所选频点。下方参考热图仅覆盖 1700–2000 MHz。搜索 E24 时会另查该器件的全部离散点，包括当前范围外的点。</p>'
   $('scan').innerHTML=table(['MHz','元件偏差 %','IN dB','OUT dB','IL50 dB','GT dB','μ','回损'],s.rows.map(r=>[r.f,corners(r.k),fmt(r.ri),fmt(r.ro),fmt(r.il),fmt(r.gt),fmt(r.mu,5),r.bad?'◆':'达标']))
 }
 function render(a){
   active=a;edited=false
   const rf=a.mode==='rf'
   $('designTitle').textContent=(rf?'射频设计扫描 · 自定义元件与 E24 前沿':'降压设计扫描 · A/B 多工况与开关频率')+(a.config?'　已应用':'')
   $('guidance').textContent=rf?'使用'+(a.model?'当前 S2P':'归档中的 37 个离散采样点')+'，仅扫描区间内已有的频率。可用 MHz 为 '+(a.model?.grid||refs.grid).join('、')+'。若读数超出区间，请先另存工程，再选择仅计算模型。':'输入用逗号分隔的参数列表。两套方案共用输入、负载、开关频率、电感偏差和 ESR，按所有组合计算，最多 4096 组。首个频率用于下方读数对照。'
   $('assumptions').innerHTML=rf?
     '<p>50 Ω focus 拓扑，1.9 GHz 归一化，电容 Q=120、电感 Q=45，两侧阻尼同步。IL50 为两段无源网络分别作 50 Ω 端接时的插损之和，GT 为完整有源级增益。μ 仅在已有点计算。无定义的量记作 —。</p><p>E24 穷举 3185 个原窗口组合，最大化最低回损并最小化最高 IL50。对原设计、前沿及回损达标者复核当前器件所有离散点的 μ。例：归档 E1184 在 460 MHz 的 μ 为 0.843766。未验证连续偏差、器件偏置与稳定性。</p>':
     '<p>理想固定 5 V、恒流负载。CCM / BCM 按 ΔI/(8f) 求充电量，DCM 按三角电流的正充电面积求值。电容与 ESR 峰值相加仅为理想估计上界。自定义频率是解析假设，非硬件额定范围。</p><p>原仿真 27 °C、预充电、500 kHz、20 MHz 二阶低通，稳态窗 300–400 µs。仅在输入、负载、方案 L/C、零电感偏差、4 mΩ 全部对应时引用。原均值要求 4.85–5.15 V，稳态纹波 ≤50 mVpp。未重跑控制器、环路、寄生、阶跃或启动。差限只用于标注，不能证明实物误差。</p>'
   fill(a,a.config||Study.defaults(a.mode,a.model))
   $('solved').hidden=!a.study;$('findParts').hidden=!rf
   $('searchResult').replaceChildren()
   if(a.study)(rf?radio:buck)(a.study,a.config)
   note(a.study?'已按当前设计计算。导出 EE 工程可恢复参数。':'尚未应用设计扫描。')
 }
 function chart(front){
   const x=front.map(v=>v.il),y=front.map(v=>v.rl)
   const point=v=>[36+478*(v.il-Math.min(...x))/(Math.max(...x)-Math.min(...x)||1),164-135*(v.rl-Math.min(...y))/(Math.max(...y)-Math.min(...y)||1)]
   return '<svg class="front" viewBox="0 0 560 205" role="img" aria-label="前沿，横轴最大插损，纵轴最低回损"><path d="M30 22V170H530" fill="none" stroke="#8db0b6"/><g fill="#ddf8f7" font-size="13"><text x="30" y="17">RL ↑ '+fmt(Math.max(...y))+' dB</text><text x="30" y="191">'+fmt(Math.min(...x))+'</text><text x="200" y="191">IL50 → dB</text><text x="488" y="191">'+fmt(Math.max(...x))+'</text></g>'+front.map(v=>{const [x,y]=point(v);return '<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+(v.bad?'#ffaf79':'#61e2c5')+'"><title>'+v.id+' · '+fmt(v.rl)+' / '+fmt(v.il)+'</title></circle>'}).join('')+'</svg>'
 }
 function monitor(r,download){
   const M=RFScreen,panel=$('screen'),entry=v=>v.id+' · '+fmt(v.il)+' dB'
   const best=r.guarded,raw=r.choice
   const info=v=>v?entry(v)+' · 最低 μ '+fmt(v.guard.min?.mu,6)+(v.guard.min?' @ '+v.guard.min.f+' MHz':'')+(v.guard.unknown?' · 有未定义点':''):'无解'
   panel.innerHTML='<h3>回损与 μ 联合筛查</h3><p id="muScope">'+(r.m?'当前 S2P':'BFU520 归档')+' · 回损 '+r.band.length+' 点 × 17 组合，μ 使用全部 '+r.grid.length+' / 37 个离散频点 × 17 组合。'+(r.complete?'':'缺失频点不作判定。')+'不插值、不外推，不能证明连续频带稳定。</p>'+
     '<p id="muCount">回损达标 '+r.passing+' / '+r.catalog.length+' · 联合通过 '+r.eligible.length+' · μ 已查 '+r.checked.length+' 个网络（含 focus、前沿与所有回损达标者）。失败 '+r.flags+' 点，含未定义 '+r.unknown+' 点。</p>'+
     '<div class="gate"><span>仅按回损</span><b id="rawPick">'+info(raw)+'</b><span>再要求 μ &gt; 1</span><b id="guardPick">'+info(best)+'</b></div>'+
     '<p>均按最高 IL50 最小选择，单位 dB。'+(best?'联合选择可能不在原前沿。':raw?'回损有解，但没有候选通过全部 μ 检查。':'当前回损下限无解。')+'</p>'+
     '<div class="buttons"><button id="refPick">原设计</button><button id="rlPick">回损优选</button><button id="muPick">联合优选</button><label>编号 <input id="inspectID" maxlength="6" autocomplete="off"></label><button id="inspectGo">查证</button><button id="fillMu">填入该网络</button></div>'+
     '<div id="muLog" role="status"></div><div id="muPoint"></div><div id="muPlot"></div>'+
     '<details><summary>逐频最低 μ 与偏差见证</summary><p>数字为标称值的偏差百分比，按输入 C、输入 L、输出 L、两侧同步 R 排列。每频点取 17 组中最小值，未定义优先拦截。μ 等于 1 也失败。</p><div class="scroll" tabindex="0"><table id="muRows"></table></div></details>'+
     '<div class="buttons"><button id="summaryMu">筛查表 CSV</button><button id="failureMu">全部 μ 失败 CSV</button><button id="proofMu">导出见证 JSON</button><button id="openMu">核验见证</button><input hidden type="file" accept=".json" id="readMu"></div>'+
     '<p>见证包含器件数值与所选编号的逐频包络。先回读相同 EE 工程并重新搜索，再核验见证（64 KiB）。筛查表中未查者留空，单独查证不改变批次。</p>'
   let selected
   const log=(msg,bad=false)=>{$('muLog').textContent=msg;$('muLog').classList.toggle('alert',bad)}
   function plot(g){
     const narrow=innerWidth<620,W=narrow?330:760,H=168
     const values=g.curve.flatMap(p=>p.mu==null?[]:[p.mu])
     const min=Math.min(.99,...values),max=Math.max(1.01,...values)
     const x=f=>r.grid.length===1?W/2:60+(W-89)*(f-r.grid[0])/(r.grid.at(-1)-r.grid[0])
     const y=v=>135-109*(v-min)/(max-min)
     const label=(a,b,t)=>'<text x="'+a+'" y="'+b+'" text-anchor="middle">'+t+'</text>'
     return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="离散频点的最小 μ，橙色表示失败" fill="#e6f4f3" font-size="12"><path d="M50 '+y(1)+'H'+(W-14)+'" stroke="#acced0" stroke-dasharray="4 4"/>'+
       label(26,y(1)+4,'μ = 1')+label(x(r.grid[0]),157,r.grid[0])+(r.grid.length>1?label(x(r.grid.at(-1)),157,r.grid.at(-1)):'')+(r.grid.length>1?label(W/2,157,'MHz'):'')+
       g.curve.map(p=>'<circle cx="'+x(p.f)+'" cy="'+(p.mu==null?10:y(p.mu))+'" r="3.4" fill="'+(M.pass(p.mu)?'#65e1be':'#ff965e')+'"><title>'+p.f+' MHz · '+fmt(p.mu,8)+' · '+corners(p.k)+'%</title></circle>').join('')+'</svg>'
   }
   function view(id){
     const {v,g,w,scope}=M.inspect(r,id)
     selected=v
     $('inspectID').value=id
     $('muPoint').innerHTML='<b>'+id+' · '+(scope==='extra'?'另查 · ':'')+(g.ok?'通过':'未通过')+' · '+(w.mu==null?'μ 未定义':'最低 μ '+(Math.abs(w.mu-1)<1e-6?String(w.mu):fmt(w.mu,8)))+' @ '+w.f+' MHz</b><br>偏差 '+corners(w.k)+' % · 失败 '+g.flags+' 点 / '+g.failed+' 组 · 标称 '+v.parts.join(' / ')+'（pF、nH、nH、Ω）'
     $('muPlot').innerHTML=plot(g)
     $('muRows').innerHTML=table(['MHz','最低 μ','偏差 %','筛查'],g.curve.map(p=>[p.f,fmt(p.mu,9),corners(p.k),p.mu==null?'未定义':M.pass(p.mu)?'通过':'失败']))
     log('')
   }
   const safe=fn=>async()=>{try{
     if(edited)throw Error('请先应用设计参数')
     await fn()
   }catch(e){log((e instanceof SyntaxError?'JSON 无效':e.message)+'。保留上次结果。',true)}}
   $('rlPick').disabled=!raw;$('muPick').disabled=!best
   for(const [button,v] of [['refPick',r.ref],['rlPick',raw],['muPick',best]])if(v)$(button).onclick=safe(()=>view(v.id))
   $('inspectGo').onclick=safe(()=>{const id=$('inspectID').value.trim();view(id.toLowerCase()==='focus'?'focus':id.toUpperCase())})
   $('fillMu').onclick=safe(()=>{['ci','li','lo','r'].forEach((k,i)=>$('param-'+k).value=selected.parts[i]);edited=true;note('已填入 '+selected.id+'，请计算并应用参数。');$('param-ci').focus()})
   $('summaryMu').onclick=safe(()=>download('mu-screen.csv',M.summary(r)))
   $('failureMu').onclick=safe(()=>download('mu-failures.csv',M.flags(r)))
   $('proofMu').onclick=safe(()=>download(selected.id+'-mu.json',JSON.stringify(M.proof(r,selected.id))))
   $('openMu').onclick=()=>$('readMu').click()
   const reader=$('readMu')
   reader.onchange=safe(async()=>{
     const f=reader.files[0];reader.value=''
     if(!f)return
     if(f.size>65536)throw Error('见证文件过大')
     const id=M.restore(r,new TextDecoder('utf8',{fatal:true}).decode(await f.arrayBuffer()))
     if(!panel.isConnected||edited)return
     view(id);log('复算一致 · '+id+' · '+r.grid.length+' 个离散频点')
   })
   view(raw?.id||'focus')
 }

 function search(download){
   if(!active.config||edited)throw Error('请先应用当前参数')
   const a=active, r=RFScreen.analyze(a.config,a.model), el=$('searchResult')
   el.innerHTML='<section id="screen"></section><h3>本次穷举 · '+r.catalog.length+' 个候选 / '+r.front.length+' 个前沿点</h3><p>'+r.passing+' 个候选达到回损下限 · '+r.failures+' 条失败工况。'+(r.choice?'达标中最低插损为 '+r.choice.id+'，此处前沿只比较回损与插损。':'当前下限无解。')+' 橙色为回损未达标。点击编号填入参数，再计算应用。</p>'+chart(r.front)+
    '<div class="scroll"><table>'+table(['候选','C / L / L / R','最低 RL','最高 IL50','失败数'],r.front.map(v=>['<button data-choice="'+v.id+'">'+v.id+'</button>',v.parts.join(' / '),fmt(v.rl),fmt(v.il),v.bad]))+'</table></div>'+
    '<div class="buttons"><button id="allParts">候选 CSV</button><button id="rejects">全部回损失败 CSV</button></div>'
   monitor(r,download)
   for(const btn of el.querySelectorAll('[data-choice]'))btn.onclick=()=>{
     const row=r.front.find(v=>v.id===btn.dataset.choice)
     ;['ci','li','lo','r'].forEach((k,i)=>$('param-'+k).value=row.parts[i])
     edited=true;note('已填入 '+row.id+'，请计算并应用参数。');$('param-ci').focus()
   }
   $('allParts').onclick=()=>download('e24.csv',['id,Cin_pF,Lin_nH,Lout_nH,R_ohm,worst_RL_dB,max_IL50_dB,failures,frontier',...r.catalog.map(v=>[v.id,...v.parts,v.rl,v.il,v.bad,+r.front.includes(v)].join(','))].join('\r\n'))
   $('rejects').onclick=()=>{
     const lines=['id,Cin_pF,Lin_nH,Lout_nH,R_ohm,MHz,Cin_pct,Lin_pct,Lout_pct,R_pct,RL_in_dB,RL_out_dB,IL50_dB']
     let block=''
     Study.search(a.config,a.model,row=>{
       block+='\r\n'+row.join(',')
       if(block.length>262144){lines.push(new Blob([block]));block=''}
     })
     download('failures.csv',new Blob([...lines,block],{type:'text/csv;charset=utf-8'}))
   }
 }
 $('defaultPlan').onclick=()=>{fill(active,Study.defaults(active.mode,active.model));edited=true;note('已填入默认值，待应用。')}
 $('cancelPlan').onclick=()=>render(active)
 return {read,render,search,note,get edited(){return edited}}
})()
