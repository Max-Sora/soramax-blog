'use strict'
const el=id=>document.getElementById(id),{day,kits,curves,grids}=samples
const defaults={water:{cap:8.066,demand:day.demand,price:day.price}}
for(const key of Object.keys(kits))defaults[key]=kits[key].config
let tab,result
const texts={
water:['把泵水时间移到低价时段','修改 24 小时需水量、电价或峰值上限，保持初末水量均为 200 m³。页面直接给出最低可行峰值和逐时排班。','固定扬程，每立方米 0.109 kWh，流量上限 85 m³/h，水箱 80–400 m³。枚举连续区间的最低必要补水量，再按电价从低到高锁定前后可行的最大流量。表中按需基准不受自设峰限约束。冲突时给出截至首个冲突的可达区间，改用显示的最低峰值可恢复。仅连续流，不计启停。'],
peak:['需要开几次泵？','网页逐时检查启停约束下的水量可达性。导出参数后用下方源码包求解费用最优排班和下界。','固定合成日，初始 200 m³，初始停机已满足最短时长，禁止跨日延续开停义务。每小时合并同一状态及剩余锁定时间的重叠储量区间。图表仅画可达外包络，内部可能有断档。启动费与需量费影响本机最优成本，不影响水量可行性。整日按最大小时平均功率计费。'],
timing:['还剩多少采样余量？','比较三套 800 MT/s 合成布线，按调优组的逐位裕量排序。下方源码包可重放固定种子相关抖动与尾部抽样。','UI 为 1250 ps。相对方差为 σDQ² + σDQS² − 2ρσDQσDQS。用 DQS 两腿较早和较晚的到达时间扣除建立、保持和两侧 kσ，再求九线交集。图示为固定采样点逐位裕量。样本数和种子仅影响本机抽样。不含封装、串扰或训练，不代表实测眼图。'],
matching:['配对偏差会抵消多少？','选择仿真电压区间，比较三种偏差假设的整段解析覆盖率。用下方源码包重放配对样本、逐点区间和面积极限。','15 个工艺温度角的直流仿真误差与自设高斯偏差分别计算。每对器件共用一个偏移，取全部容差区间的交集。独立局部方差为 2σ²/A，共同项完全共享时抵消。种子和配对数仅影响本机抽样。覆盖率不代表工艺良率或实物性能。']
}
const names={cap:'峰值上限 kW',demand:'每小时需水 m³/h · 从 00 时起',price:'每小时电价 USD/kWh',minimum:'最低流量 m³/h',startup:'启动费 USD/次',up:'最短开机 h',down:'最短停机 h',demand_fee:'需量费 USD/kW',target:'末水量 m³',setup_ps:'建立 ps',hold_ps:'保持 ps',dq_offset_ps:'DQ 偏移 ps',dqs_offset_ps:'DQS 偏移 ps',pair_offset_ps:'差分偏移 ps',dq_sigma_ps:'DQ RMS ps',dqs_sigma_ps:'DQS RMS ps',rho:'相关系数 ρ',k:'单侧倍数 k',seed:'随机种子',samples:'每位样本数',offsets:'逐位偏移 ps · 如 {"DQ2":10}',sweep:'扫描变量',low:'起点 mV',high:'终点 mV',areas:'相对面积 · 递增',tol:'容差 ±%',local:'局部 σ 百分点',common:'共同 σ 百分点',leak:'残留比例',n:'配对数'}
function need(x,m='请检查输入范围、单位与字段'){if(!x)throw Error(m)}
const num=(x,l=0,h=1e6)=>need(Number.isFinite(x)&&x>=l&&x<=h)
const integer=(x,l,h)=>{num(x,l,h);need(Number.isInteger(x),'需要整数')}
const fmt=(x,n=3)=>Number(x.toFixed(n)),sum=a=>a.reduce((x,y)=>x+y,0)
const hrs=Array.from({length:24},(_,i)=>i)
function water({cap,demand:d,price:p}){
 num(cap,0,11.5)
 for(const a of [p,d]){need(Array.isArray(a)&&a.length===24,'请填满 24 个时段');a.forEach(x=>num(x,0,1000))}
 let floor=0
 for(let j=1;j<=24;j++)for(let i=0;i<j;i++)floor=Math.max(floor,(sum(d.slice(i,j))+(j===24?200:80)-(i?400:200))/(j-i))
 let max=Math.min(85,cap/.109),lo=200,hi=200,trace=[]
 const minpow=floor*.109,base=sum(d.map((x,i)=>x*p[i]*.109))
 for(const i of hrs){
   lo=Math.max(80,lo-d[i]);hi=Math.min(400,hi+max-d[i])
   const error=hi<lo-1e-8?'储备不足':i===23&&hi<200-1e-8?'末水量不足':''
   trace.push([i,lo,hi,error])
   if(error)return {big:i+':00 '+error,label:'首个冲突时段',desc:floor>85+1e-9?'超过额定流量，需修改需求。':'最低峰值 '+minpow.toFixed(10)+' kW。点击下方按钮恢复。',head:['小时','下界 m³','上界 m³','原因'],rows:trace,bars:trace.map(r=>r[2]),recover:floor<=85+1e-9?minpow:null}
 }
 const q=Array(24).fill(0)
 for(const t of [...hrs].sort((a,b)=>p[a]-p[b])){
   let a=200,b=200
   for(let i=0;i<t;i++)a=Math.max(80,a+q[i]-d[i])
   for(let i=23;i>t;i--)b=Math.min(400,b+d[i]-q[i])
   q[t]=Math.max(0,Math.min(max,b+d[t]-a))
 }
 let v=200
 const original=d.every((v,i)=>v===day.demand[i]&&p[i]===day.price[i])
 const rows=hrs.map(i=>{
   const before=v;v+=q[i]-d[i];need(v>=80-1e-7&&v<=400+1e-7,'储量越界')
   return [i,d[i],p[i],before,q[i],v,q[i]*.109,q[i]*.109*p[i],i===23?200:trace[i][1],i===23?200:trace[i][2],d[i],original?day.dispatch[i]:'']
 })
 need(Math.abs(v-200)<1e-7,'末水量不符')
 return {label:'日费用 USD · 逐时泵流量 m³/h',big:sum(rows.map(r=>r[7])).toFixed(5),desc:'峰值 '+fmt(Math.max(...q)*.109)+' kW · 最低可行 '+minpow.toFixed(8)+' kW · 末水量 200 m³。'+(Math.max(...d)<=85?'按需基准 '+base.toFixed(5)+' USD / '+fmt(Math.max(...d)*.109)+' kW。':'按需基准超额定。')+'原合成日无额外峰限为 18.79705 USD / 9.265 kW。',head:['小时','需求 m³/h','价格 USD/kWh','期初 m³','流量 m³/h','期末 m³','功率 kW','费用 USD','可达下界 m³','可达上界 m³','按需 m³/h','原日无额外峰限 m³/h'],rows,bars:q}
}
function peak(c){
 Object.values(c).forEach(x=>num(x,0,10000));num(c.minimum,.00001,85);num(c.target,80,400)
 for(const k of ['up','down'])integer(c[k],1,10000)
 let states={'0:0':[[200,200]]},rows=[]
 for(const i of hrs){
   const next={}
   for(const [key,bands] of Object.entries(states)){
     const [prev,wait]=key.split(':').map(Number)
     for(const on of [0,1]){
       if(prev!==on&&wait)continue
       const lock=on===prev?Math.max(0,wait-1):(on?c.up:c.down)-1
       if(lock>23-i)continue
       for(const [a,b] of bands){
         let l=Math.max(80,a+on*c.minimum-day.demand[i]),h=Math.min(400,b+on*85-day.demand[i])
         if(l>h+1e-7)continue
         if(i===23){if(c.target<l-1e-7||c.target>h+1e-7)continue;l=h=c.target}
         ;(next[on+':'+lock]??=[]).push([l,h])
       }
     }
   }
   for(const key in next){
     let merged=[]
     for(const [l,h] of next[key].sort((a,b)=>a[0]-b[0])){
       const last=merged.at(-1)
       if(last&&l<=last[1]+1e-7)last[1]=Math.max(last[1],h)
       else merged.push([l,h])
     }
     next[key]=merged
   }
   states=next
   const all=Object.values(next).flat()
   if(!all.length)return {big:i+':00 无解',label:'首个冲突时段',desc:'检查启停锁定、流量和末水量。',rows:[...rows,[i,day.demand[i],day.price[i],'—','—',0]],head:peakHead,bars:rows.map(r=>r[4])}
   rows.push([i,day.demand[i],day.price[i],Math.min(...all.map(b=>b[0])),Math.max(...all.map(b=>b[1])),all.length])
 }
 return {label:'可达储量上界 m³ · 费用需本机求解',big:'24 h 可行',desc:'末水量 '+c.target+' m³。导出参数求解总费用、启动次数与峰值。',rows,head:peakHead,bars:rows.map(r=>r[4])}
}
const peakHead=['小时','需求 m³/h','价格 USD/kWh','下界 m³','上界 m³','区间数']

function timing(s){
 for(const k of Object.keys(s))if(k!=='offsets')num(s[k],-1e9,1e9)
 for(const k of ['setup_ps','hold_ps','dq_sigma_ps','dqs_sigma_ps'])num(s[k])
 num(s.rho,-1,1);num(s.k,1e-9,8);integer(s.samples,1000,500000);integer(s.seed,-1e9,1e9)
 need(s.offsets&&s.offsets.constructor===Object)
 for(const [key,v] of Object.entries(s.offsets)){need(/^(DQ[0-7]|DM)$/.test(key));num(v,-1e9,1e9)}
 const d=s.dq_sigma_ps,q=s.dqs_sigma_ps,sd=Math.sqrt((d-q)**2+2*d*q*(1-s.rho))
 let cases={}
 for(const [key,g] of Object.entries(grids)){
   const p=g.DQS_P+s.dqs_offset_ps+s.pair_offset_ps/2,n=g.DQS_N+s.dqs_offset_ps-s.pair_offset_ps/2
   const bits=Object.keys(g).filter(b=>!b.startsWith('DQS')).map(b=>{
     const a=g[b]+s.dq_offset_ps+(s.offsets[b]||0),l=a-Math.min(p,n)+s.setup_ps+s.k*sd,r=1250+a-Math.max(p,n)-s.hold_ps-s.k*sd
     return [b,l,r,Math.min(625-l,r-625),625-l<=r-625?'setup':'hold']
   }).sort((a,b)=>a[3]-b[3]||a[0].localeCompare(b[0]))
   cases[key]={width:Math.max(0,Math.min(...bits.map(b=>b[2]))-Math.max(...bits.map(b=>b[1]))),bits}
 }
 const rows=cases.lane.bits
 return {big:fmt(cases.lane.width)+' ps',label:'调优组共同窗口 · 各线裕量 ps',desc:'初版 '+fmt(cases.baseline.width)+' ps · 故障组 '+fmt(cases.dq_long.width)+' ps · 相对 σ '+fmt(sd)+' ps · 最小裕量 '+rows[0][0]+'。',head:['信号','左界 ps','右界 ps','裕量 ps','限制'],rows,bars:rows.map(b=>b[3]),ticks:rows.map(b=>b[0])}
}
function cdf(z){
 const x=Math.abs(z),t=1/(1+.2316419*x)
 const tail=.3989422804014327*Math.exp(-x*x/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+1.330274429*t))))
 return z===0?.5:z<0?tail:1-tail
}
function matching(c){
 need(['supply','out'].includes(c.sweep))
 const start=c.sweep==='out'?0:1350
 integer(c.low,start,1800);integer(c.high,c.low,1800);need(!(c.low%5||c.high%5),'电压须落在 5 mV 网格')
 integer(c.seed,-1e9,1e9);integer(c.n,64,4096);num(c.tol,0,10);num(c.local,0,3);num(c.common,0,3);num(c.leak,-1,1);need(c.target>.5&&c.target<1&&Number.isFinite(c.target))
 need(Array.isArray(c.areas)&&c.areas.length>0&&c.areas.length<=12)
 c.areas.forEach((a,i)=>{num(a,.1,100);need(!i||a>c.areas[i-1],'面积应递增')})
 const errs=Object.keys(curves).filter(k=>k.endsWith('_'+c.sweep)).flatMap(k=>curves[k].slice((c.low-start)/5,(c.high-start)/5+1))
 const lo=-c.tol-Math.min(...errs),hi=c.tol-Math.max(...errs)
 const rows=c.areas.map(a=>{
   const probs=[Math.SQRT2,0,c.leak].map(r=>{
     const sd=Math.hypot(c.local*Math.sqrt(2/a),c.common*r)
     return 100*(sd?Math.max(0,cdf(hi/sd)-cdf(lo/sd)):Number(lo<=0&&hi>=0))
   })
   return [a,...probs]
 })
 const ok=rows.find(r=>r[2]>=100*c.target)
 return {label:'完全共享 · 首个达标面积 / 整段概率 %',big:ok?ok[0]+' ×':'扫描内未达标',desc:'允许偏移 '+fmt(lo)+' 至 '+fmt(hi)+' 个百分点。'+errs.length+' 个约束，整段目标 '+fmt(100*c.target)+'%。网页采用正态近似，临界值请核对本机 erfc 结果。',head:['面积 ×','独立 %','共享 %','残留 %'],rows,bars:rows.map(r=>r[2]),ticks:c.areas}
}
function chart(b,ticks){
 if(!b.length)return ''
 const low=Math.min(0,...b),diff=Math.max(0,...b)-low||1,w=568/b.length,y=v=>145-118*(v-low)/diff
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 188" role="img" aria-label="结果分布"><rect width="600" height="188" fill="#eff6f3"/>'+b.map((v,i)=>{
   let x=16+w*i
   return '<rect x="'+(x+2)+'" width="'+(w-4)+'" y="'+Math.min(y(0),y(v))+'" height="'+Math.abs(y(v)-y(0))+'" fill="'+(v<0?'#bc4e28':'#10766b')+'"><title>'+fmt(v)+'</title></rect><text x="'+(x+w/2)+'" y="170" text-anchor="middle" font-size="15" fill="#163b3c">'+(ticks?ticks[i]:i)+'</text>'
 }).join('')+'</svg>'
}
function save(name,text,type){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}))
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const fields=()=>Object.entries(defaults[tab])
function parseInput(s){
 const obj=JSON.parse(s)
 // In a parameter file the only nested object is the per-bit offset map.
 const count=Object.keys(obj||{}).length+Object.keys(obj?.offsets||{}).length
 need((s.match(/"(?:[^"\\]|\\.)*"\s*:/g)||[]).length===count,'JSON 字段重复或不符')
 return obj
}
function apply(c,notice){
 need(c&&typeof c==='object'&&Object.keys(c).length===fields().length&&fields().every(([k])=>Object.hasOwn(c,k)))
 const r=({water,peak,timing,matching})[tab](c)
 result={...r,config:c}
 for(const [k] of fields())el('f_'+k).value=Array.isArray(c[k])?c[k].join(', '):typeof c[k]==='object'?JSON.stringify(c[k]):c[k]
 el('hero').innerHTML=r.label+'<strong>'+r.big+'</strong>'
 el('detail').textContent=r.desc
 if(r.recover!=null){
   const b=document.createElement('button');b.id='recover';b.textContent='恢复至最低峰值';b.onclick=()=>apply({...c,cap:r.recover},'已恢复至最低可行峰值');el('detail').append(b)
 }
 el('sheet').innerHTML='<table><thead><tr>'+r.head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+r.rows.map(row=>'<tr>'+row.map(x=>'<td>'+(typeof x==='number'?fmt(x,5):x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
 el('chart').innerHTML=chart(r.bars,r.ticks)
 el('svg').disabled=!r.bars.length
 el('msg').textContent=notice
 el('save').disabled=false
}
function attempt(f){
 try{f()}catch(e){el('msg').textContent='未应用，保留上次结果。'+(e instanceof SyntaxError?'JSON 格式错误':e.message);el('save').disabled=true}
}
function switchTab(){
 tab=Object.hasOwn(defaults,location.hash.slice(1))?location.hash.slice(1):'water'
 for(const a of document.querySelectorAll('#tabs a'))a.toggleAttribute('aria-current',a.hash==='#'+tab)
 ;[el('title').textContent,el('intro').textContent,el('help').textContent]=texts[tab]
 el('form').innerHTML=fields().map(([k,v])=>{
   const big=typeof v==='object',id='f_'+k
   const label=tab==='matching'&&k==='target'?'覆盖目标 0.5–1':names[k]
   const input=k==='sweep'?'<select id="'+id+'"><option value="out">OUT</option><option value="supply">VDD</option></select>':big?'<textarea id="'+id+'"></textarea>':'<input id="'+id+'" type="number" step="any">'
   return '<label class="'+(big?'wide':'')+'">'+label+input+'</label>'
 }).join('')+'<button id="run">重新计算</button>'
 el('file').value=''
 const kit=kits[tab]
 el('kit').hidden=!kit
 el('kit').innerHTML=kit?'<h2>在本机完成计算</h2><p>'+kit.deps+'。先下载、核对 SHA-256 并解压。将上方导出的 '+tab+'.json 放在 run.py 旁。也可用 example.json 运行内置样例。</p><a id="zip" class="action" download href="./'+tab+'.zip">下载 Python 源码 · '+kit.size+' B</a><p>压缩包 SHA-256</p><code>'+kit.sha+'</code><p>在解压目录中依次执行</p><code>python -B run.py --check<br>python -B -X utf8 run.py '+tab+'.json</code><p>新输出目录包含 '+kit.report+'。</p>':''
 apply(defaults[tab],'已加载合成示例')
}
el('form').oninput=()=>{el('save').disabled=true;el('msg').textContent='输入已改动，结果和表格仍为上次计算。'}
el('form').onsubmit=e=>{
 e.preventDefault()
 attempt(()=>apply(Object.fromEntries(fields().map(([k,v])=>{
   const s=el('f_'+k).value.trim()
   need(s.length>0,'请填全参数')
   return [k,k==='offsets'?parseInput(s):k==='sweep'?s:Array.isArray(v)?s.split(',').map(x=>{need(x.trim());return Number(x)}):Number(s)]
 })),'已重新计算'))
}
el('reset').onclick=()=>apply(defaults[tab],'已还原')
el('file').onchange=async e=>{
 const f=e.target.files[0],key=tab;e.target.value='';if(!f||key!==tab)return
 try{need(f.size<=65536);const raw=await f.text();if(tab===key)attempt(()=>apply(parseInput(raw),'已回读并复算'))}
 catch{el('msg').textContent='文件无法读取或超过 64 KiB'}
}
el('save').onclick=()=>save(tab+'.json',JSON.stringify(result.config,null,2),'application/json')
el('csv').onclick=()=>save(tab+'.csv','\uFEFF'+[result.head,...result.rows].map(r=>r.join(',')).join('\r\n'),'text/csv')
el('svg').onclick=()=>save(tab+'.svg',el('chart').innerHTML,'image/svg+xml')
window.addEventListener('hashchange',switchTab)
switchTab()
