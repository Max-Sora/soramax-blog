// Portable level and run interchange. No DOM, storage or filesystem access.
(function(root){
'use strict'
const node=typeof module!=='undefined'
const Grid=node?require('./engine.js'):root.Grid
const S=node?require('./level-studio/studio.js'):root.Studio
const solve=node?require('./search.js'):root.searchGrid
const runFormat='x-grid-run/1'
const maxBytes=128*1024
const requireThat=(condition,message)=>{if(!condition)throw Error(message)}
function exact(o,keys){
  requireThat(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)),'记录字段不完整或有多余字段')
}
function gameFor(level){
  const l=S.normalize(level)
  // Only data from fixed catalogs enters the game's HTML log. User titles
  // are displayed separately via textContent.
  const requests=['街坊寄存冰袋','码头请求联络','邻居送来旧电器','巷口借光引路']
  const repairs=['换密封圈','换接头','换探针','换灯管']
  return {mode:'normal',seed:2048,custom:true,rules:{...l.rules,name:'自定义'},
    hours:l.hours.map(h=>({...h,request:requests[h.ask],
      text:[Grid.names[h.fault]+'故障','本时冷量 −'+h.cold+'，照明 −'+h.light+'。',repairs[h.fault]]}))}
}
function start(game){
  const state=Grid.start(game)
  if(game.custom)state.energy=game.rules.energy
  return state
}
function trace(game,path){
  requireThat(Array.isArray(path)&&path.length<=8,'记录最多包含八步')
  let state=start(game)
  const states=[state]
  for(const a of path){
    exact(a,['power','fix'])
    state=Grid.step(game,state,a).next
    states.push(state)
  }
  return states
}
function equalFinal(a,b){
  exact(b,Object.keys(a))
  requireThat(Object.keys(a).every(k=>JSON.stringify(a[k])===JSON.stringify(b[k])),'记录末态与逐时重算不符')
}
function record(bundle,path,final){
  const actual=trace(bundle.game,path).at(-1)
  equalFinal(actual,final)
  return bundle.level?{format:runFormat,level:S.normalize(bundle.level),path,final:actual}:
    {version:1,mode:bundle.game.mode,seed:bundle.game.seed,path,final:actual}
}
function original(game){
  const path=solve(game)
  requireThat(path&&Grid.wins.includes(trace(game,path).at(-1).end),'原版胜路复核失败')
  return {game,title:game.rules.name+' #'+game.seed,paths:[path],labels:['参考胜路']}
}
function fromLevel(text,options){
  const {level,result,verification}=S.verify(text,options)
  requireThat(result.status!=='none','关卡无解，请先在工作台调整资源')
  requireThat(verification!=='pending'&&result.status!=='unknown','复核超时，结论未定。请在工作台检查关卡')
  const game=gameFor(level)
  for(const path of result.paths){
    requireThat(Grid.wins.includes(trace(game,path).at(-1).end),'胜路与游戏规则不符')
  }
  return {game,level,title:level.name,paths:result.paths,labels:result.paths.map((_,i)=>'胜路 '+(i?'B':'A'))}
}
function prepare(text,options={ms:3000}){
  requireThat(typeof text==='string'&&new TextEncoder().encode(text).length<=maxBytes,'仅支持 128 KiB 以内的 JSON')
  text=text.replace(/^\uFEFF/,'')
  let x
  try{x=JSON.parse(text)}catch{throw Error('无法读取 JSON')}
  requireThat(x&&typeof x==='object'&&!Array.isArray(x),'文件结构无效')
  if(x.format===S.format)return fromLevel(text,options)
  let bundle
  if(x.format===runFormat){
    exact(x,['format','level','path','final'])
    bundle=fromLevel(S.pack(x.level),options)
  }else{
    requireThat(x.version===1,'不支持的文件版本')
    exact(x,['version','seed','mode','path','final'])
    requireThat(typeof x.mode==='string'&&Object.hasOwn(Grid.modes,x.mode),'无效难度')
    bundle=original(Grid.create(x.seed,x.mode))
  }
  equalFinal(trace(bundle.game,x.path).at(-1),x.final)
  if(x.path.length){
    bundle.paths.unshift(x.path)
    bundle.labels.unshift('实录 · '+x.path.length+' 时')
  }
  return bundle
}
const api={maxBytes,prepare,record,original,start,trace}
if(node)module.exports=api
else root.Portable=api
})(globalThis)
