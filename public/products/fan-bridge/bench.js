'use strict'
globalThis.Fans=(()=>{
 const defaults={event:'dropout',injected:'A',view:'A',ppr:2,noise:.006,seed:201,environment:'clean',drive:true,single:true,slot:3}
 const check=(v,msg)=>{if(!v)throw Error(msg)}
 const round=(n,d)=>Number(n.toFixed(d))
 const sum=xs=>xs.reduce((a,b)=>a+b,0)
 function validate(c){
   check(c&&Object.keys(c).length===Object.keys(defaults).length&&Object.keys(defaults).every(k=>Object.hasOwn(c,k)),'参数字段不完整')
   check(fixture.cases.includes(c.event)&&['A','B'].includes(c.injected)&&['A','B'].includes(c.view),'工况或通道不支持')
   check(['clean','flat','gap','neighbor','noiseOnly'].includes(c.environment)&&typeof c.drive==='boolean'&&typeof c.single==='boolean','信号条件无效')
   check(Number.isInteger(c.ppr)&&c.ppr>=1&&c.ppr<=32,'每转脉冲数应为 1–32 的整数')
   check(Number.isInteger(c.slot)&&c.slot>=0&&c.slot<4,'请选择有效窗口')
   check(Number.isFinite(c.noise)&&c.noise>=0&&c.noise<=.03,'噪声标准差应为 0–0.03 au')
   check(Number.isInteger(c.seed)&&c.seed>=1&&c.seed<=999950,'种子应为 1–999950 的整数')
 }
 // Deterministic sensor noise only. PI uses the original observed pulse train.
 function gaussian(seed){
   let n=seed
   const u=()=>{n=(1664525*n+1013904223)>>>0;return (n+.5)/4294967296}
   return ()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u())
 }
 const tau=2*Math.PI
 function simulate(cfg,channel){
   validate(cfg)
   check(Object.hasOwn(fixture.motors,channel),'未知通道')
   const {full,inertia_s:tc,target}=fixture.motors[channel],ff=target/full
   const alpha=-Math.expm1(-.001/tc),noise=gaussian(cfg.seed+(channel==='B'?1000000:0))
   let rpm=0,turns=0,integral=0,filtered=0,active=false,count=0,prev=0,passed=0
   function command(error,protect=true){
     const delta=2.6*error*100/1000
     const trial=ff+.85*error+integral+delta
     if(!protect||!((trial>1&&delta>0)||(trial<0&&delta<0)))integral+=delta
     else{
       const margin=(delta>0?1:0)-(trial-delta)
       if(margin*delta>0)integral+=margin
     }
     const x=255*Math.min(1,Math.max(0,ff+.85*error+integral))
     return x%1===.5&&Math.floor(x)%2===0?Math.floor(x):Math.round(x)
   }
   const samples=[],gates=[]
   let pwm=command(ff)
   for(let i=0;i<10000;i++){
     const injected=channel===cfg.injected&&i>=3000&&i<5000
     const fault=injected?cfg.event:'baseline'
     if(fault==='stall'||fault==='stall_raw')rpm=0
     else{
       const eq=full*pwm/255*(fault==='load'?.64:1)
       turns+=(eq*.001+(rpm-eq)*tc*alpha)/60
       rpm+=(eq-rpm)*alpha
     }
     const edge=Math.floor(turns*cfg.ppr)
     const observed=fault==='dropout'?0:fault==='half'?Math.floor(edge/2)-Math.floor(prev/2):edge-prev
     prev=edge;passed+=observed
     const angle=tau*turns
     const base=round((rpm/full)**2*(Math.sin(angle)+.3*Math.sin(5*angle)),8)
     const z=noise()*cfg.noise
     const env=injected?cfg.environment:'clean'
     const phase=tau*60*i/1000+2.741
     let signal=base+z
     if(env==='flat')signal=0
     if(env==='noiseOnly')signal=z
     if(env==='neighbor')signal=.12*base+.85*(Math.sin(phase)+.3*Math.sin(5*phase))+z
     const vibration=env==='gap'&&i%500===149?null:round(signal,8)
     samples.push({ms:i+1,vibration,observed,pwm,rpm})
     if((i+1)%100)continue
     const tach=passed*600/cfg.ppr
     filtered=.5*(filtered+tach)
     count=(active?tach/target>=.88:tach/target<=.70)?count+1:0
     if(count>=(active?4:3)){active=!active;count=0}
     const next=command((target-filtered)/full,cfg.event!=='stall_raw'||channel!==cfg.injected||i<3000)
     gates.push({ms:i+1,pulses:passed,tach,filtered,pwm,next,alarm:+active,integral,rpm})
     pwm=next;passed=0
   }
   const alarm=gates.find(g=>g.ms>3000&&g.ms<=5000&&g.alarm)?.ms??null
   const clear=alarm?gates.find(g=>g.ms>alarm&&!g.alarm)?.ms??null:null
   const post=gates.slice(49)
   const recovery=post.findIndex((g,i)=>i<=post.length-5&&post.slice(i,i+5).every(h=>Math.abs(h.rpm/target-1)<=.05+1e-12))
   const peak=100*Math.max(0,...post.map(g=>g.rpm/target-1))
   return {gates,samples,target,alarm,clear,peak:round(peak,3),recovery:recovery<0?null:recovery*100}
 }
 function run(c){
   validate(c)
   const channels={A:simulate(c,'A'),B:simulate(c,'B')}
   const channel=channels[c.view],env=c.view===c.injected?c.environment:'clean'
   const conditions={fs:1000,ppr:c.ppr,drive:c.drive,single:c.single,sensor:env==='clean'||env==='neighbor',isolated:env!=='neighbor'}
   const windows=Array.from({length:4},(_,slot)=>{
     const ms=3000+slot*500,rows=channel.samples.slice(ms,ms+500)
     const input={vibration:rows.map(s=>s.vibration),observed:rows.map(s=>s.observed)}
     const gate=channel.gates.slice(ms/100,ms/100+5)
     const pulses=sum(input.observed)
     check(pulses===sum(gate.map(g=>g.pulses)),'控制与采样计数不符')
     const result=Classify.diagnose(input,conditions)
     return {ms,pulses,input,result}
   })
   const labels=new Set(windows.map(w=>w.result.decision))
   const episode=labels.size===1?windows[0].result.decision:'unknown'
   return {config:{...c},channels,channel,conditions,windows,selected:windows[c.slot],episode}
 }
 // This is an experiment generator, never a way to infer truth from a classifier.
 function acoustics(run,gain=.85){
   const c=run.config, event=c.view===c.injected?c.event:'baseline'
   const excluded=why=>({why,config:null})
   if(c.ppr!==2||!c.drive||!c.single||!run.conditions.sensor||!run.conditions.isolated)return excluded('当前假设不足，不能生成单一真值的声学场景。')
   if(!['baseline','dropout'].includes(event))return excluded('声学入口仅能重建正常与全丢脉冲，不能表示此工况。')
   if(c.slot!==3)return excluded('仅使用最后一窗近稳态区间 4.5–5.0 s。')
   const hz=run.channel.samples.slice(4500,5000).map(x=>x.rpm/60)
   const f=sum(hz)/hz.length
   if(Math.max(...hz)-Math.min(...hz)>1.5||f<15||f>90)return excluded('转速波动或频率超出声学桥接范围。')
   check(Number.isFinite(gain)&&gain>=0&&gain<=1.2,'邻机增益超界')
   return {why:'',config:{schema:'synthetic-acoustics/1',kind:'fan',target_hz:round(f,6),phase_rad:2.741,
     noise:c.noise,neighbor_gain:gain,truth:event==='baseline'?'normal':'loss',seed_start:c.seed,count:3}}
 }
 function snapshot(r){
   return {schema:'fan-bridge/1',config:r.config,conditions:r.conditions,episode:r.episode,
     windows:r.windows.map(({ms,pulses,result})=>({ms,pulses,result})),input:r.selected.input}
 }
 function same(a,b){
   if(a===b)return true
   return !!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
 }
 function parseEvidence(text){
   const scopes=[]
   for(let i=0;i<text.length;i++){
     const ch=text[i]
     if(ch==='{')scopes.push(new Set())
     else if(ch==='}')scopes.pop()
     else if(ch==='"'){
       const start=i
       while(++i<text.length&&text[i]!=='"'){
         if(text[i]==='\\')i++
       }
       let j=i+1
       while(j<text.length&&' \t\r\n'.includes(text[j]))j++
       if(text[j]!==':'||!scopes.length)continue
       const key=JSON.parse(text.slice(start,i+1))
       const scope=scopes.at(-1)
       check(!scope.has(key),'JSON 对象含重复字段，请删除重复项后重试。')
       scope.add(key)
     }
   }
   // Native parsing remains the authority for the complete JSON grammar.
   return JSON.parse(text)
 }
 function restore(text){
   check(typeof text==='string'&&new TextEncoder().encode(text).length<=65536,'回放文件超过 64 KiB')
   const d=parseEvidence(text)
   check(d?.schema==='fan-bridge/1','只接受本工具的回放 JSON')
   const r=run(d.config)
   check(same(snapshot(r),d),'记录与复算不符')
   return r
 }
 function csv(run,mode){
   const gate=mode==='control'
   const lines=[gate?'channel,time_ms,pulses,tach_rpm,filtered_rpm,pwm,next_pwm,alarm,integral,sim_rpm':'channel,time_ms,vibration_au,observed']
   for(const [id,ch] of Object.entries(run.channels)){
     if(gate)for(const g of ch.gates)lines.push([id,g.ms,g.pulses,g.tach,g.filtered,g.pwm,g.next,g.alarm,g.integral,g.rpm].join(','))
     else for(const s of ch.samples)lines.push([id,s.ms,s.vibration,s.observed].join(','))
   }
   return lines.join('\r\n')
 }
 return {defaults,simulate,run,acoustics,snapshot,restore,csv}
})()
