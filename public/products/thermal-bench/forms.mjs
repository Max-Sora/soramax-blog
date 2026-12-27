import {panel,hold} from './draft.mjs'
export function draft(root,download){
  root.innerHTML=`<summary>改板输入 · 导出本机求解</summary>
  <p>自造 15 × 12 mm 板 · 13 个候选，9 个训练场与 7 个留出场。这里编辑的是新输入模板，不修改正在查看的结果。</p>
  <form id="dr-form">
    <label>环境 °C<input name="ambient" required type="number" min="-20" max="65" step="any" value="26.5"></label>
    <label>顶面换热 W/(m²·K)<input name="air" required type="number" min="0" max="80" step="any" value="16"></label>
    <label>顶层区内铜覆盖 %<input name="fill" required type="number" min="0" max="100" value="14.5" step="any"></label>
    <label>孔壁 μm<input name="via" required type="number" min="0" max="50" step="any" value="18"></label>
    <label>U1 脉冲 mW<input name="power" type="number" min="1" max="112" step="any" value="49" required></label>
    <label>预算<select name="slots"><option>4</option><option>6</option></select></label>
    <button class="primary" id="dr-save">下载 draft.json</button><button type="button" id="dr-hold">下载 unseen.json</button>
  </form>
  <p>把两份文件放到本机复现包的 run.py 同目录。其他几何、各层铜区、热源与候选可直接编辑 JSON。使用新的运行目录名。</p>
  <code>python -B run.py run-new --panel draft.json --hold unseen.json</code>
  <p>完成后用上方导入按钮打开 run-new/thermal-local.json。网页只复核输出，不在浏览器运行四层方程。本机包由交接方另行提供。</p>`
  root.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const v=Object.fromEntries(new FormData(e.currentTarget))
    const p=structuredClone(panel)
    Object.assign(p.boundary,{ambient:+v.ambient,h_top:+v.air,plating_um:+v.via})
    p.copper[0][5]=+v.fill/100;p.budget=+v.slots;p.pulse_W[0]=+v.power/1000
    download('draft.json',JSON.stringify(p,null,2))
  }
  root.querySelector('#dr-hold').onclick=()=>download('unseen.json',JSON.stringify(hold,null,2))
}
export function showLayers(root,local){
  root.hidden=!local
  if(!local)return
  const {panel:p,inner_K,lock}=local.body
  const data=[p.levels[2].field,...inner_K]
  const a=p.boundary.ambient,w=p.mm[0]*4,h=p.mm[1]*4
  const hi=Math.max(...data.map(x=>Math.max(...x))),lo=Math.min(...data.map(x=>Math.min(...x)))
  root.innerHTML=`<h2>高载四层稳态 <span>${p.mm.join(' × ')} mm · 0.25 mm · ${p.train.length} 训练 / ${p.cases.length} 留出</span></h2>
    <p>本机合成输入 · 高载 ${(1000*p.levels[2].input_W).toFixed(3)} mW · 环境 ${a} °C · 顶面换热 ${p.boundary.h_top} W/(m²·K)。四层共用色标，深蓝到橙黄对应 ${(lo+a).toFixed(3)} 至 ${(hi+a).toFixed(3)} °C。此处是脉冲高载平衡，下面的留出工况另计。</p>
    <div class="layer-list"></div><output></output>
    <small>本机锁 ${lock.slice(0,16)}… · 摘要用于检查文件一致性，来源由用户声明。</small>`
  const read=root.querySelector('output')
  data.forEach((values,i)=>{
    const canvas=document.createElement('canvas'),box=document.createElement('div')
    canvas.width=w;canvas.height=h
    const ctx=canvas.getContext('2d')
    values.forEach((v,j)=>{
      const t=(v-lo)/(hi-lo||1),x=Math.round(8+t*244),y=Math.round(52+145*Math.sqrt(t)),z=Math.round(100+100*Math.sin(t*Math.PI)-66*t)
      ctx.fillStyle='rgb('+[x,y,z].join(',')+')'
      ctx.fillRect(j%w,Math.floor(j/w),1,1)
    })
    const label='L'+(i+1)+' 峰值 '+(Math.max(...values)+a).toFixed(4)+' °C'
    canvas.setAttribute('aria-label',label)
    canvas.onpointermove=canvas.onpointerdown=e=>{
      const r=canvas.getBoundingClientRect(),x=Math.floor((e.clientX-r.left)*w/r.width),y=Math.floor((e.clientY-r.top)*h/r.height)
      if(x>=0&&x<w&&y>=0&&y<h)read.textContent='('+(x+.5)/4+', '+(y+.5)/4+') mm · '+data.map((row,k)=>'L'+(k+1)+' '+(a+row[y*w+x]).toFixed(4)+' °C').join(' / ')
    }
    box.append(canvas,label);root.querySelector('.layer-list').append(box)
  })
  read.textContent='点按任意层，同坐标比较四层温度。'
}
