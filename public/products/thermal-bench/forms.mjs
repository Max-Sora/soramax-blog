import {panel,hold} from './draft.mjs'
import {parse} from './screen.mjs'
import {validate} from './experiment.mjs'

export function draft(root,download){
  root.innerHTML=`<summary>改板输入与浏览器求解</summary>
  <p id="dr-desc"></p>
  <form id="dr-form">
    <label>环境 °C<input name="ambient" required type="number" min="-20" max="65" step="any"></label>
    <label>顶面换热 W/(m²·K)<input name="air" required type="number" min="0" max="80" step="any"></label>
    <label>顶层区内铜覆盖 %<input name="fill" required type="number" min="0" max="100" step="any"></label>
    <label>孔壁 μm<input name="via" required type="number" min="0" max="50" step="any"></label>
    <label>U1 脉冲 mW<input name="power" type="number" min="0.1" max="150" step="any" required></label>
    <label>预算<select name="slots"><option>4</option><option>6</option></select></label>
    <label>漏峰目标 K<input name="limit" required type="number" min="0" max="100" step="any"></label>
    <button class="primary" id="dr-solve">计算四层与布点</button>
  </form>
  <div class="tools">
    <button id="dr-import">载入输入文件</button><input type="file" multiple hidden id="dr-in" accept=".json">
    <button id="dr-save">下载 draft.json</button><button id="dr-hold">下载 unseen.json</button><button id="dr-reset">恢复示例输入</button>
  </div>
  <p>可同时选择板和留出 JSON，也可只替换一份。文件各不超过 128 KiB，仅用合成数据。更改草稿不影响当前结果。下载的输入仍可用于独立本机求解。</p>
  <details><summary>更改几何、训练与留出文件</summary>
  <p>下载模板后编辑。板宽 10–20、高 8–14，单位 mm，均取整数。矩形依次为中心 x、y、宽、高；四个铜区另附外、内覆盖率。三个热源按 U1、L1、R3 排列。功率向量以 W 表示，高载合计 10–150 mW。测点选 0.125 + 0.25n 格心，编号 S 加两位数字，数量多于预算且不超过 16。</p>
  <p>训练 4–12 行 T 编号，留出 1–12 行 H 编号，均加两位数字。每行 W 包含三个功率，spot 可附矩形和额外功率。工况总功率 5–150 mW。重复温度场会被拒绝。先按训练场冻结布局，再用留出评分。主动反复试算不构成独立盲测。</p></details>
  <p id="dr-msg" role="status"></p>`
  const get=id=>root.querySelector('#dr-'+id),form=get('form')
  let a,b
  const message=t=>{get('msg').textContent=t}
  function load(p,h){
    validate(p,h)
    a=structuredClone(p);b=structuredClone(h)
    const {ambient,h_top,plating_um}=p.boundary
    const values={ambient,air:h_top,via:plating_um,fill:p.copper[0][5]*100,power:p.pulse_W[0]*1000,slots:p.budget,limit:p.target_K}
    for(const [name,v] of Object.entries(values))form.elements[name].value=v
    get('desc').textContent=`${p.size_mm.join(' × ')} mm · ${p.sites.length} 个候选 · ${p.train.length} 训练场 · ${h.holdout.length} 留出场。三档网格，4 s 高低载阶跃。`
    message('')
  }
  function inputs(){
    const v=Object.fromEntries(new FormData(form)),p=structuredClone(a)
    Object.assign(p.boundary,{ambient:+v.ambient,h_top:+v.air,plating_um:+v.via})
    if(+v.fill!==p.copper[0][5]*100)p.copper[0][5]=+v.fill/100
    if(+v.power!==p.pulse_W[0]*1000)p.pulse_W[0]=+v.power/1000
    p.budget=+v.slots;p.target_K=+v.limit
    validate(p,b)
    return {input:p,hold:b}
  }
  load(panel,hold)
  form.oninput=()=>message('草稿已更改，计算后更新下方结果。')
  form.addEventListener('invalid',()=>message('输入为空或越界，请核对标出的数值。'),true)
  function valid(fn){
    if(!form.reportValidity())return
    try{fn(inputs())}catch(e){message(e.message)}
  }
  form.onsubmit=e=>{e.preventDefault();valid(data=>api.run(data))}
  get('save').onclick=()=>valid(v=>download('draft.json',JSON.stringify(v.input,null,2)))
  get('hold').onclick=()=>download('unseen.json',JSON.stringify(b,null,2))
  get('reset').onclick=()=>load(panel,hold)
  get('import').onclick=()=>get('in').click()
  get('in').onchange=async()=>{
    const files=[...get('in').files];get('in').value=''
    if(!files.length)return
    try{
      if(files.length>2)throw Error('最多选择两份输入')
      let p,h
      for(const file of files){
        if(file.size>131072)throw Error('输入文件超过 128 KiB')
        const v=parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
        if(v?.schema==='thermal-lab/2'&&!p)p=v
        else if(v?.schema==='thermal-hold/2'&&!h)h=v
        else throw Error('请输入一份板文件或留出文件，类型不可重复')
      }
      load(p??inputs().input,h??b)
      message('输入已校验。点击计算后替换下方结果。')
    }catch(e){message(e.message+'。原草稿保留。')}
  }
  const api={load,run:null}
  return api
}
export function showLayers(root,local){
  root.hidden=!local
  if(!local)return
  const {panel:p,inner_K,lock}=local.body
  const data=[p.levels[2].field,...inner_K]
  const a=p.boundary.ambient,w=p.mm[0]*4,h=p.mm[1]*4
  const hi=Math.max(...data.map(x=>Math.max(...x))),lo=Math.min(...data.map(x=>Math.min(...x)))
  root.innerHTML=`<h2>高载四层稳态 <span>${p.mm.join(' × ')} mm · 0.25 mm · ${p.train.length} 训练 / ${p.cases.length} 留出</span></h2>
    <p>合成输入 · 高载 ${(1000*p.levels[2].input_W).toFixed(3)} mW · 环境 ${a} °C · 顶面换热 ${p.boundary.h_top} W/(m²·K)。四层共用色标，深蓝到橙黄对应 ${(lo+a).toFixed(3)} 至 ${(hi+a).toFixed(3)} °C。此处是脉冲高载平衡，下面的留出工况另计。</p>
    <div class="layer-list"></div><output></output>
    <small>布局摘要 ${lock.slice(0,16)}… · 摘要用于检查文件一致性，来源由用户声明。</small>`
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
