// Loaded after the game UI. Playback commits the same actions as manual play.
(()=>{
'use strict'
const box=$('kit')
let route=null, timer=0, reading=false
function say(message,bad=false){
  $('feedback').textContent=message
  $('feedback').classList.toggle('danger',bad)
}
function controls(){
  for(const el of document.querySelectorAll('main,header'))el.inert=!!route||reading
  $('take').hidden=!route
  $('single').disabled=!!timer||reading
  $('auto').disabled=reading
  $('auto').textContent=timer?'Ⅱ 暂停':route?'▶ 继续':'▶ 回放'
  $('open').disabled=!!route||reading
  $('routes').disabled=!!route||reading
}
function pause(){
  clearTimeout(timer)
  timer=0
  controls()
}
function leave(){
  route=null
  pause()
}
function refresh(){
  leave()
  $('level').textContent=session.title
  $('level').title=session.title
  $('routes').replaceChildren(...session.labels.map((name,i)=>new Option(name,i)))
  $('capacity').textContent=' / '+Portable.start(g).energy*40+' Wh'
  say('')
}
function confirmReset(){
  return !(s.t&&!s.end||sum()||fix)||confirm('这会从开局开始，替换当前未导出的值班进度。继续吗？')
}
function begin(){
  if(route)return true
  if(!confirmReset())return false
  const index=$('routes').selectedIndex
  const chosen=session.paths[index]
  start(g.seed,g.mode,session)
  $('routes').selectedIndex=index
  route=chosen
  controls()
  return true
}
function preview(){
  const a=route[s.t]
  power=[...a.power]
  fix=a.fix
  warning=false
  render()
  say('回放第 '+(s.t+1)+' / '+route.length+' 步 · '+power.join(' / ')+' · '+(fix?'修理':'保留'))
}
function advance(){
  // The file has already been verified with Grid.step, including zero draws.
  warning=true
  commit()
  if(s.end||s.t===route.length){
    leave()
    say(s.end?'回放完成 · '+s.end:'已到记录末尾，可继续手动值班')
    return false
  }
  return true
}
function loop(){
  preview()
  timer=setTimeout(()=>{
    if(advance())loop()
  },950)
  controls()
}
$('auto').onclick=()=>{
  if(timer)return pause()
  if(begin())loop()
}
$('single').onclick=()=>{
  if(begin()){preview();advance()}
}
$('take').onclick=()=>{
  leave()
  say('已接管 · 可调整档位并继续值班')
}
document.addEventListener('keydown',e=>{
  if((route||reading)&&!box.contains(e.target)&&!modal.open&&e.key!=='Tab'){
    e.preventDefault()
    e.stopImmediatePropagation()
  }else if(box.contains(e.target)&&(route||reading||e.key==='Enter'))e.stopPropagation()
},true)
function install(text){
  const checked=Portable.prepare(text)
  if(!confirmReset())return
  start(checked.game.seed,checked.game.mode,checked)
  say('已复核 · 可手动值班或回放')
}
$('open').onclick=()=>$('loadFile').click()
$('loadFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||reading||route)return
  reading=true
  controls()
  try{
    if(file.size>Portable.maxBytes)throw Error('文件超过 128 KiB')
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    install(text)
  }catch(error){say('未载入 · '+error.message,true)}
  finally{reading=false;controls()}
}
document.addEventListener('grid-start',refresh)
refresh()
if(location.hash.startsWith('#plan=')){
  try{install(decodeURIComponent(location.hash.slice(6)))}
  catch(error){say('未载入 · '+error.message,true)}
}
})()
