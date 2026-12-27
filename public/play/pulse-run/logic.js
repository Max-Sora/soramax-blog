// Pure finite, acyclic patch panel. Gate outputs are addressed after primary inputs.
const gates = {
  AND: {pins:['A','B'],symbol:'A ∧ B',logic:([a,b])=>a&b},
  XOR: {pins:['A','B'],symbol:'A ⊕ B',logic:([a,b])=>a^b},
  REG: {pins:['D','EN','R'],symbol:'D → Q',logic:([d,e,r],q)=>r?0:e?d:q},
  INV: {pins:['A'],symbol:'¬A',logic:([a])=>1-a},
  ALL: {pins:['A','B','C'],symbol:'A ∧ B ∧ C',logic:([a,b,c])=>a&b&c},
  SPACE: {pins:['A','B'],symbol:'¬A ∨ B',logic:([a,b])=>(1-a)|b},
  MASK: {pins:['A','B'],symbol:'A ∧ ¬B',logic:([a,b])=>a&(1-b)},
  NOR: {pins:['A','B'],symbol:'¬(A ∨ B)',logic:([a,b])=>1-(a|b)}
}
const grid=Array.from({length:8},(_,i)=>[i>>2,i>>1&1,i&1])
function table(rows,bits){
  return rows.map((inputs,t)=>({t,inputs,want:[+bits[t]]}))
}
function levels(traces){
  const specs=[
    ['双钥气闸','同步解锁','两把钥匙 K1、K2 同时为 1 才能开门。灯 L 只是照明。','与门的两个输入必须同时为高。',['K1','L','K2'],['AND'],'OPEN',table(grid,'00000101')],
    ['岔路信标','异或选路','左右探头恰好一个亮，且电源 P 接通时，点亮信标。','先判断 L 与 R 是否不同，再把 G1 输出接到下一个门。',['P','L','R'],['XOR','AND'],'BEAM',table(grid,'00000110')],
    ['记忆舱','上升沿锁存','复位 RST 优先清零。写入 WE 有效时记住 BIT，其他拍保持上次的值。','Q 初值为 0。按 D、使能 EN、复位 R 的顺序接线，本关查看沿后的 Q。',['WE','RST','BIT'],['REG'],'Q',table([[0,1,1],[1,0,1],[0,0,0],[1,0,0],[0,0,1],[1,0,1],[1,1,1],[0,0,1]],'01100100')],
    ['对接桥','双向握手','货物有效 VALID、出口就绪 READY 同时成立才传输。RST 为 1 时禁止传输。','让反相器产生运行信号，再用三输入与门检查所有条件。',['VALID','RST','READY'],['INV','ALL'],'FIRE',table(grid,'00000100')],
    ['满仓换轨','FIFO 反压','队列未满或本拍弹出旧字 POP 时，入口可以接收。复位时必须关闭。','先用 ¬A ∨ B 产生可用空间，再让复位屏蔽入口。第 8 拍满仓也能出入。',['RST','FULL','POP'],['SPACE','MASK'],'READY',traces.fifo],
    ['最后一班','暂存与时序','暂存占用 HELD 或复位时关闭入口。把 G1 作为 READY，再与 VALID 握手。路径不得超过 10 ns。','两条 HELD 线同值但延迟不同。源延时加每级门 2 ns，既要校验 READY 也要校验 FIRE。',['VALID','H 远','RST','H 近'],['NOR','AND'],'FIRE',traces.skid]
  ]
  return specs.map(([title,tag,goal,hint,inputs,ops,out,rows],i)=>{
    const ports=[]
    const blocks=ops.map((op,j)=>{
      const g=gates[op],offset=ports.length
      for(const pin of g.pins)ports.push({pin,j,choices:inputs.length+j})
      return {op,pins:g.pins,symbol:g.symbol,offset}
    })
    return {id:i+1,title,tag,goal,hint,inputs,out,blocks,ports,rows,delays:i===5?[1,7,1,2]:null}
  })
}

function inspect(level,links){
  if(links.length!==level.ports.length)throw Error('pin count')
  links.forEach((v,i)=>{
    if(v!==null&&(!Number.isInteger(v)||v<0||v>=level.ports[i].choices))throw Error('illegal route')
  })
  const delay=level.delays?.slice()
  if(delay){
    for(const g of level.blocks){
      const values=g.pins.map((_,i)=>delay[links[g.offset+i]])
      delay.push(values.every(Number.isFinite)?Math.max(...values)+2:null)
    }
  }
  let error=null, q=0
  const frames=level.rows.map(({t,inputs,want},index)=>{
    const values=[...inputs]
    const outputs=level.blocks.map(g=>{
      const args=g.pins.map((_,i)=>values[links[g.offset+i]])
      const y=args.every(Number.isInteger)?gates[g.op].logic(args,q):null
      if(g.op==='REG')q=y
      values.push(y)
      return y
    })
    const got=outputs.slice(-want.length)
    const k=want.findIndex((w,i)=>got[i]!==null&&w!==got[i])
    if(!error&&k>=0)error={index,t,signal:k===want.length-1?level.out:'READY',want:want[k],got:got[k]}
    return {t,values,outputs,got,want}
  })
  const missing=links.indexOf(null)
  const ns=delay?delay.slice(level.inputs.length):[]
  if(missing!==-1)error={missing}
  else if(!error&&ns.some(n=>n>10))error={late:ns.indexOf(Math.max(...ns)),ns:Math.max(...ns)}
  return {frames,error,ns,ok:!error}
}

function enumerate(level){
  const solutions=[],links=[]
  let tried=0,late=0
  function walk(i){
    if(i===level.ports.length){
      const check=inspect(level,links)
      tried++
      if(check.ok)solutions.push([...links])
      if(check.error?.late!==undefined)late++
      return
    }
    for(let k=0;k<level.ports[i].choices;k++){links[i]=k;walk(i+1)}
  }
  walk(0)
  return {tried,late,solutions}
}

function patch(level,state,pin,source){
  const next=state.links.slice()
  if(!Number.isInteger(pin)||!level.ports[pin])throw Error('unknown pin')
  if(source===next[pin])return state
  next[pin]=source
  inspect(level,next)
  return {links:next,history:[...state.history,state.links]}
}
function undo(state){
  return state.history.length?{links:state.history.at(-1),history:state.history.slice(0,-1)}:state
}
function fresh(level){
  return {links:level.ports.map(()=>null),history:[]}
}

function start(data){
  const rooms=levels(data), games=rooms.map(l=>({...fresh(l),won:false,t:0}))
  const $=id=>document.getElementById(id)
  const palette=['#6ee7c7','#ffb968','#a5bdff','#ff9ebb','#f8e492']
  let index=0,timer=null,source=null
  const room=()=>rooms[index], game=()=>games[index]
  const sourceName=n=>n<room().inputs.length?room().inputs[n]:'G1'
  const bit=n=>n??'·'
  const color=n=>palette[n<room().inputs.length?n:4]
  const summary=()=>inspect(room(),game().links)
  function notice(title,detail,type=''){
    $('msg').className='msg '+type
    $('msg').innerHTML=`<strong>${title}</strong><p>${detail}</p>`
  }
  function stop(){
    clearInterval(timer)
    timer=null
    $('play').textContent='▶ 重放'
  }
  function map(){
    const n=games.filter(x=>x.won).length
    $('score').textContent=`${n} / 6 解锁`
    $('nav').innerHTML=rooms.map((r,i)=>`<button data-room="${i}" aria-current="${i===index}" aria-label="第${i+1}舱 ${r.title}" class="${games[i].won?'done':''}">${games[i].won?'✓':i+1}</button>`).join('')
    $('advance').hidden=!game().won||n===6
    $('finish').hidden=n!==6
    const x=n*38+9
    $('tunnel').innerHTML=`<svg viewBox="0 0 300 59" aria-hidden="true">
      <path d="M15 43 H279" stroke="#99b6aa" stroke-width="3" stroke-dasharray="4 4"/>
      <path d="M15 43 H${x+7}" stroke="#148971" stroke-width="4"/>
      ${rooms.map((r,i)=>`<rect x="${11+i*38}" y="39" rx="3" width="11" height="10" fill="${games[i].won?'#118471':'#ccdad0'}" stroke="#49786b"/>`).join('')}
      <path d="M261 49V14H295V49Z" fill="#174149"/><path d="M267 49V20H289V49" fill="${n===6?'#80edba':'#436976'}"/>
      <path d="M272 35H283L278 29M283 35L278 41" stroke="#eefff9" stroke-width="2" fill="none"/>
      <g transform="translate(${x-5} 3)" stroke="#17383c" stroke-width="2">
      <path d="M12 10V3M6 29V36H1M18 29V36H23M1 20L-3 26M24 20L28 15" fill="none" stroke-linecap="round"/>
      <circle cx="12" cy="3" r="2.5" fill="#ffb24d"/><rect y="9" width="25" height="21" rx="5" fill="#ffb24d"/>
      <rect x="4" y="14" width="17" height="9" rx="3" fill="#17383c"/><path d="M9 17V20M16 17V20" stroke="#92ffdf"/>
      </g></svg>帮小栅接通六座舱门，逃离停摆的芯片`
  }
  function wires(){
    const bounds=$('board').getBoundingClientRect()
    $('wires').innerHTML=game().links.map((src,i)=>{
      if(src===null)return ''
      const a=$('src'+src).getBoundingClientRect(),b=$('pin'+i).getBoundingClientRect()
      const x=a.right-bounds.left,y=a.top+a.height/2-bounds.top
      const u=b.left-bounds.left,v=b.top+b.height/2-bounds.top
      const bend=(u-x)*.54
      const mid=$('gate0').getBoundingClientRect().bottom-bounds.top+9
      const path=src>=room().inputs.length
        ?`M${x-8} ${y} H${Math.min(x+12,bounds.width-2)} V${mid} H${u-18} V${v} H${u}`
        :`M${x} ${y} C${x+bend} ${y} ${u-bend} ${v} ${u} ${v}`
      return `<path d="${path}" stroke="#102f36" stroke-width="7" fill="none"/><path d="${path}" stroke="${color(src)}" stroke-width="3" stroke-linejoin="round" fill="none"/>`
    }).join('')
  }
  function render(){
    const l=room(),s=game(),res=summary(),frame=res.frames[s.t]
    $('clock').textContent=`CLK ↑  ${s.t} / ${l.rows.length-1}`
    $('sources').innerHTML=l.inputs.map((name,i)=>`<button class="signal" id="src${i}" data-src="${i}" data-hi="${frame.values[i]}" aria-pressed="${source===i}" style="--c:${color(i)}"><span>${name}${l.delays?`<em>${l.delays[i]} ns</em>`:''}</span><b>${frame.values[i]}</b></button>`).join('')
    $('chips').innerHTML=l.blocks.map((g,j)=>{
      const id=l.inputs.length+j,final=j===l.blocks.length-1
      const pins=g.pins.map((pin,k)=>{
        const i=k+g.offset,n=s.links[i]
        return `<button class="pin ${n===null?'':'filled'}" aria-label="G${j+1} ${pin} ${n===null?'未连接':sourceName(n)}" id="pin${i}" data-pin="${i}" style="--c:${n===null?'#90b5b5':color(n)}">${pin}·${n===null?'?':sourceName(n)}</button>`
      }).join('')
      const label=final?`<span class="final">${l.out}　${bit(frame.outputs[j])}</span>`:
        `<button class="out" id="src${id}" data-src="${id}" aria-pressed="${source===id}">G1 ↗ ${bit(frame.outputs[j])}</button>`
      return `<div class="chip" id="gate${j}"><div class="pins">${pins}</div><div class="chipbody"><span class="chipstrong">G${j+1} / ${g.op}</span><span class="symbol">${g.symbol}</span>${label}</div></div>`
    }).join('')
    $('advice').innerHTML=source===null?'点选信号，再点目标端口接线。已接端口可点断。'+(l.blocks.length>1?' <strong>G1 ↗</strong> 可接入 G2。':''):
      `已选 <strong>${sourceName(source)}</strong>　点目标端口连接，再点信号取消。`
    $('undo').disabled=!s.history.length
    $('clear').disabled=s.links.every(v=>v===null)
    $('back').disabled=s.t===0
    $('step').disabled=s.t===l.rows.length-1
    $('strip').innerHTML=res.frames.map((f,i)=>{
      const bad=f.got.some((v,k)=>v!==null&&v!==f.want[k])
      return `<button class="cell" aria-current="${i===s.t}" data-t="${i}"><span>${f.t}</span><i class="${f.want.at(-1)?'on':''}">${f.want.join('')}</i><i class="${bad?'wrong':f.got.at(-1)?'on':''}">${f.got.map(bit).join('')}</i></button>`
    }).join('')
    const bar=$('strip'),cell=bar.children[s.t]
    const rect=cell.getBoundingClientRect(),box=bar.getBoundingClientRect()
    if(rect.left<box.left||rect.right>box.right)bar.scrollLeft+=rect.left-box.left-box.width/2+rect.width/2
    $('caption').textContent=l.delays?`位序 READY / FIRE　·　每门 2 ns　·　到达 ${res.ns.map(bit).join(' / ')} ns　·　限时 10 ns`:
      `输出 ${l.out}　·　点击任意拍查看信号。点号表示尚未接通。`
    wires()
  }
  function enter(i){
    stop()
    index=i
    source=null
    const l=room()
    $('stage').textContent=`SECTOR 0${i+1} / ${l.tag}`
    $('title').textContent=l.title
    $('goal').textContent=l.goal
    $('hint').open=false
    $('hintText').textContent=l.hint
    $('kind').textContent=i<4?'教学测试向量':i===4?'RTL · 满载恢复':'RTL · 包中复位'
    map()
    render()
    if(game().won)notice('舱门已解锁','可以重放记录，或继续下一舱。','win')
    else notice('等待接线',i?'接好所有端口，验证每一拍。':'帮小栅修复逃生路线。先点 K1，再点右侧 A 端口。')
  }
  function edit(result){
    if(result===game())return
    Object.assign(game(),result,{won:false})
    source=null
    map()
    render()
    const count=game().links.filter(x=>x===null).length
    notice(count?'还有 '+count+' 个端口':'接线就绪',count?'依次补全标有 ? 的端口。':'逐拍检查，或直接验证全部测试向量。')
  }
  $('board').onclick=e=>{
    const el=e.target.closest('button')
    if(!el)return
    stop()
    if(el.dataset.src!==undefined){
      const n=+el.dataset.src
      source=source===n?null:n
      render()
    }else if(el.dataset.pin!==undefined){
      const i=+el.dataset.pin
      if(source!==null&&source>=room().ports[i].choices){
        notice('不能形成反馈环','G1 输出只能接入 G2。','fail')
        return
      }
      if(game().links[i]===source){source=null;render();return}
      edit(patch(room(),game(),i,source))
    }
  }
  $('undo').onclick=()=>{stop();edit(undo(game()))}
  $('clear').onclick=()=>{
    stop()
    edit({links:fresh(room()).links,history:[...game().history,game().links]})
  }
  $('nav').onclick=e=>{
    const el=e.target.closest('[data-room]')
    if(el)enter(+el.dataset.room)
  }
  $('advance').onclick=()=>{
    const next=games.findIndex((s,i)=>i>index&&!s.won)
    enter(next>=0?next:Math.max(0,games.findIndex(s=>!s.won)))
  }
  function seek(i){game().t=i;render()}
  $('strip').onclick=e=>{
    const el=e.target.closest('[data-t]')
    if(el){stop();seek(+el.dataset.t)}
  }
  $('step').onclick=()=>{stop();seek(game().t+1)}
  $('back').onclick=()=>{stop();seek(game().t-1)}
  $('play').onclick=()=>{
    if(timer){stop();return}
    seek(0)
    $('play').textContent='Ⅱ 暂停'
    timer=setInterval(()=>{
      seek(game().t+1)
      if(game().t===room().rows.length-1)stop()
    },room().rows.length>16?220:390)
  }
  $('check').onclick=()=>{
    stop()
    source=null
    const {error}=summary()
    render()
    if(!error){
      game().won=true
      map()
      notice('舱门已解锁',`全部 ${room().rows.length} 拍吻合。${index===5?'时序检查通过。':''}`,'win')
    }else if(error.missing!==undefined){
      const p=room().ports[error.missing]
      $('pin'+error.missing).classList.add('alert')
      notice('接线未完成',`G${p.j+1} 的 ${p.pin} 端口还未连接。`,'fail')
    }else if(error.late!==undefined){
      notice('时序超限',`G${error.late+1} 到达 ${error.ns} ns，超出 ${error.ns-10} ns。尝试更近的同值信号。`,'fail')
    }else{
      seek(error.index)
      notice(`首个错误 · 第 ${error.t} 拍`,`${error.signal} 应为 ${error.want}，实际 ${error.got}。已定位到出错拍，检查输入与门输出。`,'fail')
    }
  }
  new ResizeObserver(wires).observe($('board'))
  enter(0)
}

start({"fifo":[{"t":0,"inputs":[1,0,0],"want":[0]},{"t":1,"inputs":[0,0,0],"want":[1]},{"t":2,"inputs":[0,0,0],"want":[1]},{"t":3,"inputs":[0,0,0],"want":[1]},{"t":4,"inputs":[0,1,0],"want":[0]},{"t":5,"inputs":[0,1,0],"want":[0]},{"t":6,"inputs":[0,1,0],"want":[0]},{"t":7,"inputs":[0,1,0],"want":[0]},{"t":8,"inputs":[0,1,1],"want":[1]},{"t":9,"inputs":[0,1,1],"want":[1]},{"t":10,"inputs":[0,1,1],"want":[1]},{"t":11,"inputs":[0,1,1],"want":[1]}],"skid":[{"t":0,"inputs":[0,0,1,0],"want":[0,0]},{"t":1,"inputs":[1,0,0,0],"want":[1,1]},{"t":2,"inputs":[1,0,0,0],"want":[1,1]},{"t":3,"inputs":[1,0,0,0],"want":[1,1]},{"t":4,"inputs":[1,0,0,0],"want":[1,1]},{"t":5,"inputs":[1,0,0,0],"want":[1,1]},{"t":6,"inputs":[1,0,0,0],"want":[1,1]},{"t":7,"inputs":[1,1,0,1],"want":[0,0]},{"t":8,"inputs":[1,1,0,1],"want":[0,0]},{"t":9,"inputs":[1,1,0,1],"want":[0,0]},{"t":10,"inputs":[1,1,0,1],"want":[0,0]},{"t":11,"inputs":[1,1,0,1],"want":[0,0]},{"t":12,"inputs":[1,1,0,1],"want":[0,0]},{"t":13,"inputs":[0,1,1,1],"want":[0,0]},{"t":14,"inputs":[1,0,0,0],"want":[1,1]},{"t":15,"inputs":[1,0,0,0],"want":[1,1]},{"t":16,"inputs":[1,0,0,0],"want":[1,1]},{"t":17,"inputs":[1,0,0,0],"want":[1,1]},{"t":18,"inputs":[1,0,0,0],"want":[1,1]},{"t":19,"inputs":[1,0,0,0],"want":[1,1]},{"t":20,"inputs":[1,0,0,0],"want":[1,1]},{"t":21,"inputs":[1,0,0,0],"want":[1,1]},{"t":22,"inputs":[1,0,0,0],"want":[1,1]},{"t":23,"inputs":[1,0,0,0],"want":[1,1]},{"t":24,"inputs":[1,0,0,0],"want":[1,1]},{"t":25,"inputs":[1,0,0,0],"want":[1,1]},{"t":26,"inputs":[1,0,0,0],"want":[1,1]},{"t":27,"inputs":[1,0,0,0],"want":[1,1]},{"t":28,"inputs":[1,0,0,0],"want":[1,1]},{"t":29,"inputs":[1,0,0,0],"want":[1,1]},{"t":30,"inputs":[1,0,0,0],"want":[1,1]},{"t":31,"inputs":[1,0,0,0],"want":[1,1]},{"t":32,"inputs":[1,0,0,0],"want":[1,1]},{"t":33,"inputs":[1,0,0,0],"want":[1,1]},{"t":34,"inputs":[1,0,0,0],"want":[1,1]},{"t":35,"inputs":[1,0,0,0],"want":[1,1]},{"t":36,"inputs":[1,0,0,0],"want":[1,1]},{"t":37,"inputs":[1,0,0,0],"want":[1,1]},{"t":38,"inputs":[1,0,0,0],"want":[1,1]},{"t":39,"inputs":[1,0,0,0],"want":[1,1]},{"t":40,"inputs":[1,0,0,0],"want":[1,1]},{"t":41,"inputs":[1,0,0,0],"want":[1,1]},{"t":42,"inputs":[1,0,0,0],"want":[1,1]},{"t":43,"inputs":[1,0,0,0],"want":[1,1]},{"t":44,"inputs":[1,0,0,0],"want":[1,1]},{"t":45,"inputs":[1,0,0,0],"want":[1,1]},{"t":46,"inputs":[0,0,0,0],"want":[1,0]},{"t":47,"inputs":[0,0,0,0],"want":[1,0]}],"sources":[{"file":"throughput","sha256":"f5a000a70205008b07d109e757884b4483ca14461c836d12c658c1b4a6687e23"},{"file":"queue-depth","sha256":"7f76bdd8a9d0b9e3bf9031ecaf72f11731a41fe93e393fc1a22ca4832475d1d6"}]})
