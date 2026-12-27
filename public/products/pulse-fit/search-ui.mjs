import {valid,generate,decode,runFour,verify} from './stat.mjs'
export function setupSearch({$,put,num,table,save,err}){
 const value=id=>$(id).valueAsNumber
 const msg=t=>put('benchMsg',t)
 let fit,p,sampling=null,epoch=0,controller,last
 const slot=()=>Number($('ssSlot').value)||0
 const fields=()=>({k:value('ssK'),objective:$('ssObjective').value,target:value('ssTarget')})
 function ready(){$('stopBench').disabled=true;$('startBench').disabled=false;$('saveBench').disabled=!last}
 function stop(){
   epoch++;controller?.abort();controller=null;ready()
 }
 function clear(){
   last=null;stop();$('ssOutcome').hidden=true;msg('')
 }
 function guard(fn){try{fn()}catch(e){msg(err(e))}}
 function sync(){
   $('problem').value=JSON.stringify(p)
   put('ssSize','待检查')
   put('ssSource',sampling?'六槽种子 '+sampling.seed+' · 每槽 '+sampling.width+' 项。完整来源下标随结果导出。':'自定义数值 · 仅计算下方样本，不计外部属性或套装。')
   guard(()=>put('ssSize',num(valid(p,value('ssRuns')))+' 种组合'))
 }
 function update(){
   clear();sampling=null;sync()
 }
 function draw(index=0){
   const sel=$('ssSlot')
   sel.replaceChildren(...p.axes.map((a,i)=>new Option('槽 '+(i+1)+' · '+a.length+' 项',i)))
   sel.value=index
   const rows=p.axes[index]
   $('ssAdd').disabled=rows.length>=64
   table('ssRows',['项','P','C','M','来源下标',''],rows.map((r,i)=>{
     const remove=document.createElement('button')
     remove.textContent='删除';remove.disabled=rows.length===1
     remove.onclick=()=>{rows.splice(i,1);update();draw(index)}
     const inputs=r.map((v,j)=>{
       const field=document.createElement('input')
       field.type='number';field.min=0;field.max=10000;field.value=v??''
       field.setAttribute('aria-label','槽'+(index+1)+' 项'+i+' '+'PCM'[j])
       field.oninput=()=>{
         r[j]=Number.isFinite(field.valueAsNumber)?field.valueAsNumber:null
         update()
         for(const cell of $('ssRows').querySelectorAll('td:nth-child(5)'))cell.textContent='—'
       }
       return field
     })
     return [i,...inputs,sampling?.sources[index].indices[i]??'—',remove]
   }))
 }
 function apply(q,s=null,r=1){
   valid(q,r);p=structuredClone(q);sampling=s
   $('ssObjective').value=q.objective;$('ssTarget').value=q.target;$('ssK').value=q.k;$('ssRuns').value=r
   if(s){$('ssSeed').value=s.seed;$('ssWidth').value=s.width}
   $('ssSlot').disabled=false;sync();draw()
 }
 function reset(space){
   fit={axes:space.axes,k:5,objective:space.objective,target:space.target}
   clear();apply(fit)
 }
 $('fromFit').onclick=()=>reset(fit)
 $('ssSlot').onchange=()=>draw(slot())
 $('ssAdd').onclick=()=>{const i=slot();p.axes[i].push([0,0,0]);update();draw(i);$('ssRows').scrollTop=$('ssRows').scrollHeight}
 $('ssGenerate').onclick=()=>guard(()=>{
   const q=generate({...fields(),width:value('ssWidth'),seed:value('ssSeed')})
   valid(q.problem,value('ssRuns'));clear();apply(q.problem,q.sampling,value('ssRuns'))
 })
 for(const id of ['ssSeed','ssWidth'])$(id).oninput=()=>{stop();msg('种子参数待生成。当前样本未变，请点击“按种子生成六槽”。')}
 for(const id of ['ssObjective','ssTarget','ssK','ssRuns'])$(id).oninput=()=>{
   clear()
   if(!p){msg('请先修正完整样本 JSON 或重新生成。');return}
   Object.assign(p,fields());sync()
 }
 $('problem').oninput=()=>{
   clear();p=null;sampling=null;put('ssRows','');put('ssSize','待修正');put('ssSource','')
   $('ssSlot').disabled=$('ssAdd').disabled=true
   guard(()=>{const raw=$('problem').value,q=JSON.parse(raw);valid(q);apply(q,null,value('ssRuns'));$('problem').value=raw})
 }
 function display(r){
   const a=r.variants[1].stats,w=a.witness,b=r.top[0]
   put('ssWinner','第 1 名 · #'+b.index+'　'+num(b.score)+' 分')
   msg(num(r.size)+' 组合 · 四路前 '+r.top.length+' 名完全一致，最大分差 0，相邻同分 '+r.tiedAdjacentRows+' 对。共 '+r.repeats+' 轮。')
   table('benchmark',['模式','实算','跳过','检查上界','裁剪分支','中位 ms'],r.variants.map(v=>[v.threads+' 线程 · '+(v.prune?(v.stats.fallback?'回退穷举':'剪枝'):'穷举'),...[v.stats.evaluated,v.stats.pruned,v.stats.checks,v.stats.cuts].map(num),v.medianMs.toFixed(3)]))
   put('ssProof',a.fallback||(!w?'未遇到可严格剪除的前缀。':'串行首次剪枝 · 前缀 ['+w.prefix.join(', ')+'] 的上界 '+w.upper+' < 当时第 '+r.problem.k+' 名 '+w.threshold+'，跳过编号 ['+w.from+', '+w.to+')。'))
   table('ssBlocks',['双线程','分块 [起, 止)','实算','跳过'],r.variants.slice(2).flatMap(v=>v.stats.blocks.map(t=>[v.prune?'请求剪枝':'穷举','['+t.from+', '+t.to+')',num(t.evaluated),num(t.pruned)])))
   table('results',['排名','编号','单位分','各槽下标','P / C / M'],r.top.map((x,i)=>[i+1,x.index,num(x.score),x.choices.join(' · '),x.stats.join(' / ')]))
   last=r;$('ssOutcome').hidden=false
 }
 async function run(file){
   stop()
   const id=epoch
   controller=new AbortController()
   $('startBench').disabled=$('saveBench').disabled=true;$('stopBench').disabled=false
   try{
     if(file?.size>2097152)throw Error('文件超过 2 MiB')
     const input=file?decode(await file.text()):{problem:JSON.parse($('problem').value),sampling,repeats:value('ssRuns')}
     if(id!==epoch)return
     const result=await runFour(input,controller.signal,t=>{if(id===epoch)msg(t)})
     if(id!==epoch)return
     verify(input.record,result)
     if(file)apply(result.problem,result.sampling,result.repeats)
     display(result)
     if(file)msg('已回读并复算。'+$('benchMsg').textContent)
   }catch(e){if(id===epoch)msg(err(e)+(file?' 文件未应用。':''))}
   finally{if(id===epoch)ready()}
 }
 $('ssRead').onchange=()=>{const f=$('ssRead').files[0];$('ssRead').value='';if(f)run(f)}
 $('stopBench').onclick=()=>{stop();msg('已取消。')}
 $('startBench').onclick=()=>run()
 $('saveBench').onclick=()=>{if(last)save('search.json',JSON.stringify(last))}
 return reset
}
