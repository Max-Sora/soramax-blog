import {setupSearch} from './search-ui.mjs'
import {analyze,reproduce} from './analysis.mjs'
import {chart,percent} from './chart.mjs'
import {samples} from './samples.mjs'
import {readArchive,archive,reportLimit} from './diff.mjs'
import {pack} from './pack.mjs'

export function setupTools({$,put,num,sign,table,save,err,kit,course}){
 const val=id=>$(id).value
 const set=(id,v)=>$(id).value=v
 const click=(id,fn)=>$(id).onclick=fn
 const clear=(...ids)=>ids.forEach(id=>put(id,''))
 let stable,raw,paramsEpoch=0,diffEpoch=0
 click('portable',()=>save('practice.zip',pack(course(),kit().code)))
 const reset=setupSearch({$,put,num,table,save,err})
 function clearParams(){
   paramsEpoch++;stable=null
   clear('analysisMsg','curve','margins','distribution','hitOdds')
   $('params').disabled=$('svg').disabled=true
 }
 for(const id of ['sourceCode','kind','delay','jitter'])$(id).oninput=clearParams
 function show(r){
   clearParams()
   stable=r
   const p=r.parameters
   for(const [id,v] of [['kind',p.mode],['delay',p.delay],['jitter',p.jitter],['sourceCode',p.code]])set(id,v)
   put('analysisMsg',r.version+' · '+r.team.join(' / ')+'　'+r.ways+' 种偏移。最低 '+num(r.min)+'，期望 '+num(r.expected)+'，最高 '+num(r.max)+'，维持原命中集合 '+percent(r.unchanged)+'。')
   $('curve').innerHTML=chart(r)
   table('distribution',['计入击数','组合数','概率'],r.distribution.map(b=>[b.count,b.ways,percent(b.probability)]))
   table('margins',['步骤','期望损失','期望新增','提前 / 推迟 ms','全带宽稳定中心 ms'],r.steps.map(s=>[s.name,num(s.loss),num(s.gain),s.margin.early+' / '+s.margin.late,s.robust?s.robust.lo+' … '+s.robust.hi:'无']))
   table('hitOdds',['步骤 / 击次（从 0）','计入概率','偏移区间 ms','分值'],r.hits.map(h=>[h.key,percent(h.probability),'['+h.enter+', '+h.exit+')',h.damage]))
   $('params').disabled=$('svg').disabled=false
 }
 click('take',()=>{clearParams();set('sourceCode',kit().code)})
 click('analyze',()=>{
   clearParams()
   try{show(analyze(val('sourceCode').trim(),{mode:val('kind'),delay:$('delay').valueAsNumber,jitter:$('jitter').valueAsNumber}))}
   catch(e){put('analysisMsg',err(e))}
 })
 click('params',()=>{if(stable)save('sensitivity.json',JSON.stringify(stable.parameters))})
 click('svg',()=>{if(stable)save('sensitivity.svg',chart(stable),'image/svg+xml')})
 function invalidate(){
   diffEpoch++;raw=null;$('eventSteps').hidden=true;$('archive').disabled=true
   clear('diffMsg','diffStats','diffRows','diffTimes')
 }
 const example=()=>{invalidate();set('rawA',samples[0]);set('rawB',samples[1])}
 example();click('exampleAB',example)
 $('rawA').oninput=$('rawB').oninput=invalidate
 function render(text){
   const {inputs,report:r}=readArchive(text)
   invalidate();raw=text;set('rawA',inputs[0]);set('rawB',inputs[1])
   const at=i=>i<0?'无':r.rows[i].at+' ms'
   put('diffMsg','首次变化 '+at(r.first)+'，首次时间差 '+at(r.firstTime)+'，首次倍率差 '+at(r.firstRate)+'，首次分差 '+(r.firstGap===null?'无':r.firstGap+' ms')+'。B − A 合计 '+sign(r.delta))
   const keys={presence:'增缺',window:'窗口',time:'时刻',trigger:'触发',base:'基数',rate:'倍率',joint:'联合',points:'分值'}
   table('diffStats',['归因','积分'],Object.entries(r.effects).map(([k,v])=>[keys[k],sign(v)]))
   const pair=(x,y)=>[x??'—',y??'—'].join(' / ')
   table('diffRows',['步骤','A / B 时刻 ms','基数','倍率 bp','判定','差额','变化','对齐'],r.rows.map(({id,left:a,right:b,tags,delta,method})=>[id,pair(a?.at,b?.at),pair(a?.base,b?.base),pair(a?.bp,b?.bp),pair(a?.status,b?.status),sign(delta),tags.join('、')||'一致',method==='ambiguous'?'不唯一':method==='key'?'事件键':'顺序']))
   table('diffTimes',['时刻 ms','A','B','累计差','未到齐'],r.timeline.map(t=>[t.ms,t.left,t.right,t.gap,t.pendingPairs]))
   const t=r.timeline
   $('eventSteps').hidden=!t.length
   if(t.length){
     $('cursor').max=t.length-1
     const seek=i=>{
       set('cursor',i)
       const v=t[i]
       put('point',v.ms+' ms · A '+num(v.left)+' / B '+num(v.right)+' · 差 '+sign(v.gap)+' · 待到齐 '+v.pendingPairs+' 对')
       $('stepBack').disabled=i===0;$('stepNext').disabled=i===t.length-1
     }
     const pos=()=>Number(val('cursor'))
     $('cursor').oninput=()=>seek(pos())
     click('stepBack',()=>seek(pos()-1));click('stepNext',()=>seek(pos()+1))
     for(const [id,ms] of [['timeFirst',r.rows[r.firstTime]?.at],['rateFirst',r.rows[r.firstRate]?.at],['gapFirst',r.firstGap]]){
       $(id).disabled=ms==null
       click(id,()=>seek(t.findIndex(v=>v.ms===ms)))
     }
     seek(0)
   }
   $('archive').disabled=false
 }
 click('diffAB',()=>{invalidate();try{render(archive(val('rawA'),val('rawB')))}catch(e){put('diffMsg',err(e))}})
 click('archive',()=>{if(raw)save('events.json',raw)})
 function loader(id,limit,epoch,render,msg){
   $(id).onchange=async()=>{
     const f=$(id).files[0];if(!f)return
     set(id,'')
     const token=epoch(true)
     try{
       if(f.size>limit)throw Error('文件过大')
       const text=await f.text()
       if(token===epoch())render(text)
     }catch(e){if(token===epoch())put(msg,err(e)+'，文件未应用。')}
   }
 }
 loader('readArchive',reportLimit,next=>next?++diffEpoch:diffEpoch,render,'diffMsg')
 loader('readParams',136000,next=>next?++paramsEpoch:paramsEpoch,t=>show(reproduce(t)),'analysisMsg')
 return {reset}
}
