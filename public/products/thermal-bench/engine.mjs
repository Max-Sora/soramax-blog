import {issue} from './mesh-proof.mjs'
export const header='time_s,split,power_W,ambient_C,hot_C,board_C'
const require=(ok,msg)=>{if(!ok)throw Error(msg)}
export function limit(text){
  require(typeof text==='string'&&new TextEncoder().encode(text).length<=1048576,'文件必须为 UTF-8，最大 1 MiB')
  return text
}
export function parse(text){
  const [title,...lines]=limit(text).trim().split(/\r?\n/)
  require(title===header,'请检查 CSV 表头及单位')
  require(lines.length<=2000,'最多 2000 个时刻')
  let end=0,last=-1
  const rows=lines.map((line,i)=>{
    const cells=line.split(',').map(v=>v.trim()), split=cells.splice(1,1)[0]
    const bad='第 '+(i+2)+' 行有误'
    require(cells.length===5&&cells.every(s=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(+s)),bad+'，需要五个数值和分组')
    const [t,p,a,h,b]=cells.map(Number)
    require((i?t>last:t===0)&&t<=1e7&&p>=0&&p<=50&&[a,h,b].every(v=>v>=-100&&v<=500),bad+'，检查时间、功率和温度范围')
    require(split==='test'||(split==='train'&&end===i),bad+'，先 train 后 test')
    if(split==='train')end++
    const dt=t-last;last=t
    return {t,p,a,h,b,dt:i?dt:0}
  })
  require(end>=7&&rows.length-end>=3,'至少 7 个训练点和 3 个连续留出点')
  require(rows.slice(1,end).some(v=>v.p>0),'训练区间缺少非零功率，热参数不可辨识')
  return {rows,end}
}
export function options(o){
  require(o&&[['air',0.2,10],['spread',0.1,2],['extra',0,1],['capacity',0.01,500],['area',1e-5,1],['fraction',0.01,1]].every(([k,a,b])=>Number.isFinite(o[k])&&o[k]>=a&&o[k]<=b),'检查换热倍率、热阻倍率、附加热导、总热容、面积和热源比例')
  return Object.fromEntries(['air','spread','extra','capacity','area','fraction'].map(k=>[k,o[k]]))
}
// Exact constant-input propagation about equilibrium. Slow root via determinant.
export function simulate(rows,m,o,end=rows.length){
  const g=1/m.R,H=m.h*o.area+(m.G||0),c=m.C,b=o.capacity-c
  const A=-g/c,B=g/c,D=g/b,E=-(g+H)/b
  const gap=Math.hypot(A-E,2*Math.sqrt(B*D)),fast=(A+E-gap)/2,slow=g*H/(c*b*fast)
  let x=rows[0].h,y=rows[0].b
  const out=[{h:x,b:y}]
  for(let i=1;i<end;i++){
    const {p,a,dt}=rows[i],v=a+p/H,u=v+p*o.fraction*m.R
    const l=Math.exp(slow*dt),k=-l*Math.expm1(-gap*dt)/gap
    const X=x-u,Y=y-v
    x=u+l*X+k*((A-slow)*X+B*Y)
    y=v+l*Y+k*(D*X+(E-slow)*Y)
    out.push({h:x,b:y})
  }
  return out
}
export function metrics(rows,out,start,end,key){
  let s=0,abs=0,q=0,max=0,n=end-start
  for(let i=start;i<end;i++){
    const e=out[i][key]-rows[i][key]
    s+=e;abs+=Math.abs(e);q+=e*e;max=Math.max(max,Math.abs(e))
  }
  return {rmse:Math.sqrt(q/n),mae:abs/n,bias:s/n,max,n}
}
// Training-only local sensitivity in log coordinates. Pivoted modified Gram-Schmidt.
export function excitation({rows,end},m,o){
  const columns=['R','C','h'].map(key=>{
    const run=step=>simulate(rows,{...m,[key]:m[key]*Math.exp(step)},o,end)
    const plus=run(.001),minus=run(-.001)
    return plus.slice(1).flatMap((r,i)=>['h','b'].map(k=>(r[k]-minus[i+1][k])/.002))
  })
  const norm=v=>Math.hypot(...v),scale=Math.max(...columns.map(norm))
  const pivots=[]
  while(columns.length){
    columns.sort((a,b)=>norm(b)-norm(a))
    const u=columns.shift(),size=norm(u)
    if(!Number.isFinite(size)||size<=Math.max(1e-10,1e-7*scale))break
    pivots.push(size)
    for(const v of columns){
      const proj=v.reduce((sum,x,i)=>sum+x*u[i],0)/(size*size)
      for(let j=0;j<v.length;j++)v[j]-=proj*u[j]
    }
  }
  return {rank:pivots.length,pivots}
}
export function fit({rows,end},o){
  const train=rows.slice(1,end)
  require(train.some(r=>r.p>0),'实际训练区间缺少非零输入，热参数不可辨识')
  require(train.some(r=>Math.max(Math.abs(r.h-rows[0].h),Math.abs(r.b-rows[0].b))>1e-6),
    '训练温度恒定或变化过小，热容不可辨识。请提供含升温或降温过程的样本')
  const bounds=[[.05,1000],[.0001*o.capacity,.8*o.capacity],[.5,500]].map(x=>x.map(Math.log))
  const unpack=([r,c,h])=>({R:Math.exp(r),C:Math.exp(c),h:Math.exp(h)})
  const cost=z=>{
    const r=simulate(rows,unpack(z),o,end)
    return ['h','b'].reduce((s,k)=>s+metrics(rows,r,1,end,k).rmse**2,0)
  }
  let best=Infinity,result
  for(const seed of [[40,.01,8],[5,.2,40],[120,.001,3]]){
    let z=[seed[0],seed[1]*o.capacity,seed[2]].map(Math.log),v=cost(z)
    for(let step=1;step>1e-5;step*=.5){
      for(let round=0;round<12;round++){
        const prev=v
        for(let i=0;i<3;i++)for(const d of [-1,1]){
          const t=z.slice()
          t[i]=Math.min(bounds[i][1],Math.max(bounds[i][0],z[i]+d*step))
          const w=cost(t)
          if(w<v){v=w;z=t}
        }
        if(prev===v)break
      }
    }
    if(v<best){
      best=v
      result={...unpack(z),boundary:z.some((x,i)=>bounds[i].some(y=>Math.abs(y-x)<.001))}
    }
  }
  require(result,'求解失败，请核对数据')
  const {rank}=excitation({rows,end},result,o)
  require(rank===3,'训练响应对参数的独立敏感度不足（'+rank+'/3），热参数不可辨识。请缩短采样间隔或改变激励')
  return result
}
export function compare({rows,end},model,o){
  const P=Math.max(...rows.map(v=>v.p)),Ta=Math.max(...rows.map(v=>v.a))
  const plans=[['基线',1,1,0],['增强换热',o.air,1,0],['改善扩散',1,o.spread,0],['组合散热',o.air,o.spread,o.extra]].map(([name,h,r,G])=>{
    const m={...model,h:model.h*h,R:model.R*r,G},out=simulate(rows,m,o)
    return {name,out,peak:Math.max(...out.map(v=>v.h)),end:out.at(-1).h,
      steady:Ta+P*(o.fraction*m.R+1/(o.area*m.h+G))}
  })
  const errors=[]
  for(const [split,a,b] of [['训练',1,end],['留出',end,rows.length]])
    for(const key of ['h','b'])errors.push({split,key,...metrics(rows,plans[0].out,a,b,key)})
  return {plans,errors}
}
// Evidence schema for the fixed board. Never select a coarser fallback on corrupt evidence.
const positive=x=>Number.isFinite(x)&&x>0
const nonneg=x=>Number.isFinite(x)&&x>=0
const list=(rows,keys,fn)=>Array.isArray(rows)&&rows.length===keys.length&&keys.every((key,i)=>rows[i]&&fn(rows[i],key,i))
const topology=r=>r.pad_islands===6&&r.en_separate===true
const goodDiff=d=>d&&['peak_diff_K','peak_diff_pct','pad_diff_K','roi_rms_K','roi_max_K'].every(k=>nonneg(d[k]))
const close=(d,p,k)=>d.peak_diff_pct<=p&&d.pad_diff_K<=k&&d.roi_rms_K<=k
const candidate=(data,p,k)=>data.local.slice(0,-1).find(r=>topology(r)&&close(r.to_finest,p,k)&&close(r.to_next,p,k))?.name||null
export function evidence(data){
  if(issue(data))return false
  const {control:c,diagnostics:a,checks,local,uniform,temporal,refined,manufactured}=data||{}
  if(data?.schema!==1||data.model!=='simulation_only'||!a||c?.reference!=='L3'||
     c.status!=='empirical_match'||c.independent_checks_stable!==true||
     ![c.peak_tol_pct,c.local_tol_K,c.time_tol_K].every(positive))return false
  const cell=r=>positive(r.peak_K)&&positive(r.input_W)&&positive(r.elapsed_s)&&Number.isInteger(r.nodes)&&r.nodes>0&&
    Number.isFinite(r.residual_W)&&nonneg(r.relative_error)&&r.relative_error<=1e-8&&Math.abs(r.residual_W)<=1e-8*r.input_W
  if(!list(local,['L0','L1','L2','L3'],(r,key,i)=>r.name===key&&cell(r)&&r.pitch_mm===.2/2**i&&
    (i===0?r.pad_islands===4&&r.en_separate===true:topology(r))&&
    Array.isArray(r.pad_means_K)&&r.pad_means_K.length===6&&r.pad_means_K.every(Number.isFinite)&&
    (i===3||goodDiff(r.to_finest)&&goodDiff(r.to_next))))return false
  if(!list(uniform,['U0','U1','U2'],(r,key)=>r.name===key&&cell(r)&&goodDiff(r.to_finest))||
    !list(checks,['wider','far'],(r,key)=>r.name===key&&cell(r)&&topology(r)&&goodDiff(r.comparison)&&
    close(r.comparison,c.peak_tol_pct,c.local_tol_K)))return false
  const consistent=(r,base,d)=>{
    const diff=Math.abs(r.peak_K-base.peak_K)
    const pad=Math.max(...r.pad_means_K.map((v,i)=>Math.abs(v-base.pad_means_K[i])))
    return Math.abs(diff-d.peak_diff_K)<1e-9&&Math.abs(100*diff/base.peak_K-d.peak_diff_pct)<1e-9&&
      Math.abs(pad-d.pad_diff_K)<1e-9&&d.roi_rms_K<=d.roi_max_K
  }
  if(!local.slice(0,-1).every((r,i)=>consistent(r,local[3],r.to_finest)&&consistent(r,local[i+1],r.to_next))||
     !checks.every((r,i)=>Array.isArray(r.pad_means_K)&&r.pad_means_K.length===6&&
       consistent(r,local[2-i],r.comparison)))return false
  if(c.selected!=='L2'||candidate(data,c.peak_tol_pct,c.local_tol_K)!==c.selected)return false
  if(!list(manufactured,[8,16,32,64],(r,key,i)=>r.nx===key&&r.ny===2*key&&positive(r.rms_K)&&
      (!i||r.order>1.8&&r.order<2.2))||a.measured_order!==manufactured.at(-1).order||
      a.max_steady_rel!==Math.max(...[...local,...uniform,...checks].map(r=>r.relative_error)))return false
  const time=(rows,steps,fine)=>list(rows,steps,(r,dt,i)=>r.dt_s===dt&&nonneg(r.max_step_J)&&r.max_step_J<=1e-8&&
      nonneg(r.max_cumulative_J)&&r.max_cumulative_J<=1e-8&&
      (i===steps.length-1||nonneg(r.to_finest_K)&&(!fine||nonneg(r.curve_max_K))))
  return time(temporal,[1,.5,.25,.125,.0625],false)&&time(refined,[.0625,.03125,.015625,.0078125],true)&&
    a.max_step_J===Math.max(...temporal.map(r=>r.max_step_J))&&
    a.max_cumulative_J===Math.max(...temporal.map(r=>r.max_cumulative_J))&&
    c.selected_dt_s===(temporal.slice(0,-1).find(r=>r.to_finest_K<=c.time_tol_K)?.dt_s||null)
}
export function decide(data,p,k,t){
  if(!evidence(data))return {grid:null,dt:null,stable:false,invalid:true}
  require([p,k,t].every(positive),'容差必须大于零')
  const stable=data.checks.every(r=>close(r.comparison,p,k))
  return {grid:stable?candidate(data,p,k):null,
    dt:data.temporal.slice(0,-1).find(r=>r.to_finest_K<=t)?.dt_s||null,stable}
}
export function optimize(rows,k,omit=-1){
  const train=rows.filter(r=>r.family==='train').map(r=>r.values.map(v=>r.peak-v))
  const ids=train[0].map((_,i)=>i).filter(i=>i!==omit)
  let best=Infinity,total=Infinity,answer,count=0
  const chosen=[],loss=Array.from({length:k+1},()=>new Float64Array(train.length).fill(Infinity))
  function visit(depth,start){
    for(let j=start;j<=ids.length-k+depth;j++){
      const id=ids[j],v=loss[depth+1]
      chosen[depth]=id
      let max=0,sum=0
      for(let r=0;r<train.length;r++){
        const d=v[r]=Math.min(loss[depth][r],train[r][id])
        max=Math.max(max,d);sum+=d
      }
      if(depth+1<k)visit(depth+1,j+1)
      else{
        count++
        if(max<best||max===best&&sum<total){best=max;total=sum;answer=chosen.slice()}
      }
    }
  }
  visit(0,0)
  return {answer,count,best}
}
export function sensorCSV(sites,rows){
  const csv=['time_s,source,domain,sensor_id,x_mm,y_mm,temp_C,status']
  rows.forEach((row,i)=>sites.forEach((s,j)=>csv.push([i,'synthetic','board',s.id,...s.xy,(row[j]/1e7).toFixed(7),'ok'].join(','))))
  return csv.join('\n')+'\n'
}
