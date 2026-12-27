// Shared immutable rules for the page and replay checker. One unit = 40 Wh.
(function (root) {
  'use strict'
  const modes = {
    calm: {name:'缓和', radio:5, bench:6, favors:4, parts:5, limit:5},
    normal: {name:'标准', radio:6, bench:7, favors:6, parts:3, limit:4},
    storm: {name:'暴雨', radio:7, bench:7, favors:7, parts:2, limit:4}
  }
  const names = ['冰柜','电台','检测台','灯光']
  const requests = [['渔行送来一筐鲜鱼','邻居寄存冰袋'],['码头请求联络','巡夜队等候回音'],['诊所急修手电','船工送来旧马达'],['巷口需要引路','邻居借光找钥匙']]
  const faults = [
    ['冰柜结霜','蒸发器裹上厚冰，压缩机空转。','换除霜片'],
    ['电台失谐','雷声盖过信号，天线接头松脱。','换接头'],
    ['探针氧化','潮气渗入检测台，读数开始漂移。','换探针'],
    ['灯管频闪','雨水漫过窗台，镇流器嗡嗡作响。','换镇流器'],
    ['冷气泄漏','冰柜门封开裂，白雾正往外冒。','换密封圈'],
    ['电波干扰','附近发电机启动，耳机里全是杂音。','换滤波器'],
    ['检测台过热','散热扇卡死，焊台温度持续升高。','换风扇'],
    ['线路受潮','屋顶开始漏水，照明线路接触不良。','换线束']
  ]
  const feasible=typeof module!=='undefined'?require('./search.js'):root.searchGrid
  function create(seed=2048,mode='normal'){
    for(let attempt=0;attempt<32;attempt++){
      const game=deal(seed,mode,attempt)
      if(feasible(game))return game
    }
    throw Error('未生成可解关卡')
  }
  function deal(seed,mode,attempt) {
    if(!Object.hasOwn(modes,mode)||!Number.isSafeInteger(seed)||seed<0||seed>999999) throw Error('种子应为 0–999999 的整数，难度须有效')
    let n=(seed+attempt*1000003)>>>0
    function rand(k) {
      n=(n+0x6D2B79F5)>>>0
      let z=Math.imul(n^n>>>15,1|n)
      z^=z+Math.imul(z^z>>>7,61|z)
      return Math.floor(((z^z>>>14)>>>0)/4294967296*k)
    }
    function shuffle(a){
      for(let i=a.length-1;i>0;i--){
        const j=rand(i+1)
        ;[a[i],a[j]]=[a[j],a[i]]
      }
      return a
    }
    const events=shuffle([0,1,2,3,4,5,6,7])
    const order=shuffle([0,1,2,3]).concat(shuffle([0,1,2,3]))
    const extra=shuffle([0,0,3,3,-1,-1,-1,-1])
    const costs=shuffle(['part','part','part','part','part','cell','cold','light'])
    const high=shuffle([2,2,2,2,1,1,1,1])
    const hours=events.map((id,t)=>({
      text:faults[id], fault:id%4, cost:costs[t],
      ask:order[t], request:requests[order[t]][t>>2], need:high[t],
      cold:extra[t]===0?2:1, light:extra[t]===3?2:1
    }))
    return {seed,mode,attempt,rules:{...modes[mode]},hours}
  }
  function start(g){return {t:0,energy:25,parts:g.rules.parts, values:[4,0,0,3],favors:0,end:null}}
  function ending(g,s) {
    const [cold,r,b,light]=s.values, q=g.rules
    if(cold<=0)return '冰柜失温'
    if(light<=0)return '黑暗降临'
    if(s.t<8)return null
    if(r<q.radio||b<q.bench||s.favors<q.favors)return '未竟的委托'
    if(r>=q.radio+3)return '海岸之声'
    if(b>=q.bench+3)return '金牌匠人'
    return s.favors===8?'整条街的灯':'守到天明'
  }
  const wins=['海岸之声','金牌匠人','整条街的灯','守到天明']
  function step(g,s,a){
    if(s.end||s.t>=8)throw Error('本局已结束')
    const h=g.hours[s.t], p=a.power, fix=a.fix, q=g.rules
    if(!Array.isArray(p)||p.length!==4||typeof fix!=='boolean'||!Array.from(p).every(v=>Number.isInteger(v)&&v>=0&&v<=2))throw Error('无效配电')
    const sum=p.reduce((x,y)=>x+y,0)
    if(sum>q.limit)throw Error('超过本时配电上限')
    const cost=sum+Number(fix&&h.cost==='cell')
    const parts=s.parts-Number(fix&&h.cost==='part')
    if(parts<0)throw Error('备件不足')
    if(cost>s.energy)throw Error('电量不足')
    const net=p.map((v,i)=>Math.max(0,v-Number(!fix&&h.fault===i)))
    const [c,r,b,l]=s.values
    const values=[Math.min(6,c+2*net[0]-h.cold-Number(fix&&h.cost==='cold')),
      r+net[1],b+net[2],Math.min(5,l+2*net[3]-h.light-Number(fix&&h.cost==='light'))]
    const hit=net[h.ask]>=h.need
    const next={t:s.t+1,energy:s.energy-cost,parts,values,favors:s.favors+Number(hit)}
    next.end=ending(g,next)
    return {next,net,cost,hit}
  }
  function time(t){return String((22+t)%24).padStart(2,'0')+':00'}
  const api={create,start,step,time,names,wins,modes}
  if(typeof module!=='undefined')module.exports=api
  else root.Grid=api
})(globalThis)
