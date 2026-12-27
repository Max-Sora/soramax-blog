// Geometry and numerical analysis are independent of the viewer and the DOM.
(function(root){
'use strict';
const domains={
  board:{x:0,y:0,nx:236,ny:152,step:.25},
  u1:{x:18,y:12.5,nx:160,ny:120,step:.025}
};
const header='time_s,source,domain,sensor_id,x_mm,y_mm,temp_C,status';
const counts=[5,9,13,21,33,49];
const round=x=>+x.toFixed(5);
const sq=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
const inside=(g,x,y)=>x>=g.x&&y>=g.y&&x<g.x+g.step*g.nx&&y<g.y+g.step*g.ny;
function check(ok,msg){if(!ok)throw Error(msg);}
function dec(s,row){
  check(/^-?\d+(?:\.\d{1,7})?$/.test(s)&&Number.isFinite(+s),row+'数值格式不符');
  return +s;
}
function parseCSV(text){
  check(typeof text==='string'&&text.length<=1048576,'CSV 上限为 1 MiB');
  const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
  check(lines.shift()===header,'表头应为 '+header);
  check(lines.length>0&&lines.length<=8192,'需要 1–8192 行数据');
  const catalog=new Map(),locations=new Set(),groups=new Map();
  let source,domain;
  lines.forEach((line,k)=>{
    const row='第 '+(k+2)+' 行 · ',a=line.split(',');
    check(a.length===8,row+'需要八列，以逗号分隔');
    const [raw,kind,region,id,sx,sy,temp,status]=a;
    check(['synthetic','measured'].includes(kind)&&['board','u1'].includes(region),row+'来源或区域无效');
    if(!k){source=kind;domain=region;}
    check(kind===source&&region===domain,row+'不能混合实测与合成或不同区域');
    check(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(id),row+'传感器编号无效');
    const t=dec(raw,row),x=dec(sx,row),y=dec(sy,row);
    check(t>=0&&t<1e7,row+'时间超出约定');
    check(round(x)===x&&round(y)===y&&inside(domains[region],x,y),row+'坐标越界或多于五位小数');
    check(status==='ok'||status==='missing',row+'状态须为 ok 或 missing');
    check((temp==='')===(status==='missing'),row+'缺测温度必须留空，有效温度必须填写');
    const value=status==='ok'?dec(temp,row):null;
    check(value===null||value>=-273.15&&value<10000,row+'温度超出格式范围');
    if(!catalog.has(id)){
      const key=x+','+y;
      check(!locations.has(key),row+'重复坐标 '+key);
      locations.add(key);catalog.set(id,{id,x,y});
      check(catalog.size<=64,row+'最多 64 个位置');
    }else check(catalog.get(id).x===x&&catalog.get(id).y===y,row+'同一编号的位置改变');
    if(!groups.has(t))groups.set(t,new Map());
    const samples=groups.get(t);
    check(!samples.has(id),row+'同一时刻重复编号 '+id);
    samples.set(id,value);
  });
  check(groups.size<=128,'最多 128 帧');
  return {source,domain,frames:[...groups].sort(([a],[b])=>a-b).map(([time,m])=>({
    time,points:[...catalog.values()].map(p=>({...p,v:m.get(p.id)??null}))
  }))};
}
function exportCSV({source,domain,frames}){
  const rows=[header];
  for(const {time,points} of frames)for(const {id,x,y,v} of points){
    const format=n=>Number(n.toFixed(7)).toFixed(7).replace(/\.?0+$/,'');
    rows.push([format(time),source,domain,id,x,y,v===null?'':format(v),v===null?'missing':'ok'].join(','));
  }
  return rows.join('\r\n')+'\r\n';
}

// Integer 10 nm ticks avoid ambiguous orientation and boundary decisions.
const tick=x=>Math.round(x*1e5);
const xy=p=>({x:tick(p.x),y:tick(p.y)});
const orient=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
function inCircle(a,b,c,d){
  const ax=a.x-d.x,ay=a.y-d.y,bx=b.x-d.x,by=b.y-d.y,cx=c.x-d.x,cy=c.y-d.y;
  const p=(ax*ax+ay*ay)*(bx*cy-by*cx);
  const q=(bx*bx+by*by)*(cx*ay-cy*ax);
  const r=(cx*cx+cy*cy)*(ax*by-ay*bx);
  // Keep the original diagonal on (near-)cocircular ties.
  return p+q+r>1e-12*(Math.abs(p)+Math.abs(q)+Math.abs(r));
}
function triangulate(ps){
  const tri=[],order=ps.map((_,i)=>i).sort((a,b)=>ps[a].x-ps[b].x||ps[a].y-ps[b].y);
  const cross=(a,b,c)=>orient(ps[a],ps[b],ps[c]);
  const ccw=(a,b,c)=>cross(a,b,c)>0?[a,b,c]:[b,a,c];
  // The two monotone hull walks fill exactly the pockets exposed by the next point.
  for(const sign of [1,-1]){
    const stack=[];
    for(const i of order){
      while(stack.length>1&&sign*cross(stack.at(-2),stack.at(-1),i)<0){
        const j=stack.pop();
        tri.push(ccw(stack.at(-1),j,i));
      }
      stack.push(i);
    }
  }
  // Lawson flips. Rebuild adjacency once per sweep and use disjoint flips.
  for(let pass=0;pass<256;pass++){
    const edges=new Map(),used=new Set();
    for(let i=0;i<tri.length;i++){
      const t=tri[i];
      for(let k=0;k<3;k++){
        const a=t[k],b=t[(k+1)%3],c=t[(k+2)%3],pair=edges.get(b*128+a);
        edges.set(a*128+b,[i,c]);
        if(!pair||used.has(pair[0]))continue;
        const [j,d]=pair;
        if(cross(c,d,a)*cross(c,d,b)>=0||!inCircle(ps[a],ps[b],ps[c],ps[d]))continue;
        tri[i]=ccw(c,d,a);tri[j]=ccw(c,d,b);
        used.add(i);used.add(j);break;
      }
    }
    if(!used.size)return tri;
  }
  throw Error('三角剖分未稳定，请核对坐标尺度');
}
function fit(points){
  check(points.length<=64,'最多 64 个位置');
  const indices=new Map();
  for(const p of points){
    check(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<=60&&Math.abs(p.y)<=60&&
      (p.v===null||Number.isFinite(p.v)),'无效样本');
    const key=tick(p.x)+','+tick(p.y);
    check(!indices.has(key),'重复坐标 '+key);
    indices.set(key,p);
  }
  const valid=points.filter(p=>p.v!==null),ps=valid.map(xy);
  const triangles=triangulate(ps);
  const cells=triangles.map(([i,j,k])=>{
    const a=ps[i],b=ps[j],c=ps[k];
    return {a,b,c,area:orient(a,b,c),u:valid[i].v,v:valid[j].v,w:valid[k].v,
      xmin:Math.min(a.x,b.x,c.x),xmax:Math.max(a.x,b.x,c.x),
      ymin:Math.min(a.y,b.y,c.y),ymax:Math.max(a.y,b.y,c.y)};
  });
  function predict(x,y,extrapolate=false){
    check(Number.isFinite(x)&&Number.isFinite(y),'无效查询坐标');
    const p=xy({x,y}),measured=indices.get(p.x+','+p.y);
    if(measured&&measured.v!==null)return {kind:'sample',v:measured.v};
    for(const t of cells){
      if(p.x<t.xmin||p.x>t.xmax||p.y<t.ymin||p.y>t.ymax)continue;
      const a=orient(t.b,t.c,p),b=orient(t.c,t.a,p),c=t.area-a-b;
      if(a>=0&&b>=0&&c>=0)return {kind:'inside',v:(a*t.u+b*t.v+c*t.w)/t.area};
    }
    if(extrapolate&&cells.length){
      let best=0;
      for(let i=1;i<ps.length;i++)if(sq(ps[i],p)<sq(ps[best],p))best=i;
      return {kind:'outside',v:valid[best].v};
    }
    return {kind:cells.length?'outside':'degenerate',v:null};
  }
  return {valid,triangles,predict,reason:cells.length?'':valid.length<3?'有效点不足三个':'有效点共线'};
}
const rms=a=>a.length?Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length):null;
const hottest=pts=>pts.reduce((a,p)=>!a||p.v>a.v?p:a,null);
function analyze(points,truth=null){
  const mesh=fit(points),peak=hottest(mesh.valid);
  const folds=mesh.valid.map(p=>{
    const others=mesh.valid.filter(q=>q!==p);
    const pred=fit(others).predict(p.x,p.y);
    const remaining=hottest(others)?.v??null;
    return {id:p.id,x:p.x,y:p.y,actual:p.v,pred:pred.v,kind:pred.kind,
      error:pred.v===null?null:pred.v-p.v,remaining,
      miss:truth&&remaining!==null?truth.v-remaining:null};
  });
  const errors=folds.filter(r=>r.error!==null).map(r=>r.error);
  return {mesh,peak,folds,hotFold:folds.find(r=>r.id===peak?.id)??null,
    valid:mesh.valid.length,total:points.length,nLOO:errors.length,rmse:rms(errors),
    bias:errors.length?errors.reduce((a,b)=>a+b,0)/errors.length:null,
    gap:truth&&peak?truth.v-peak.v:null,offset:truth&&peak?Math.sqrt(sq(peak,truth)):null};
}
function field(mesh,g,reference=null,extend=false){
  const n=g.nx*g.ny,values=new Float64Array(n).fill(NaN);
  const classes=new Uint8Array(n),errors=reference?new Float64Array(n).fill(NaN):null;
  let covered=0,sum=0;
  for(let j=0;j<g.ny;j++)for(let i=0;i<g.nx;i++){
    const idx=j*g.nx+i,p=mesh.predict(g.x+(i+.5)*g.step,g.y+(j+.5)*g.step,extend);
    if(p.v===null)continue;
    values[idx]=p.v;
    classes[idx]=p.kind==='sample'?1:p.kind==='inside'?2:3;
    if(classes[idx]===3||mesh.reason)continue;
    covered++;
    if(reference){errors[idx]=p.v-reference[idx];sum+=errors[idx]**2;}
  }
  return {values,classes,errors,coverage:covered/n,gridRMSE:covered&&reference?Math.sqrt(sum/covered):null};
}
function foldCSV(a){
  return ['sensor_id,x_mm,y_mm,observed_C,predicted_C,support,pred_minus_obs_K,remaining_peak_C,reference_minus_remaining_K',
    ...a.folds.map(r=>[r.id,r.x,r.y,r.actual,r.pred,r.kind,r.error,r.remaining,r.miss].join(','))].join('\r\n')+'\r\n';
}

// Sample existing cell centers only. The placement rule reads coordinates, never temperatures.
function experiment(packet,domain,plan='blind'){
  const M=root.XThermModel;
  check(['board','u1'].includes(domain)&&['blind','guided'].includes(plan),'区域或方案不支持');
  const g=packet.grids[domain==='board'?0:1];
  const reference=g.fields[domain==='board'?'top_C':'L3_C'];
  const selected=[];
  const add=i=>{if(!selected.includes(i))selected.push(i);};
  const at=(fx,fy)=>M.index(g,g.x+g.nx*g.step*fx,g.y+g.ny*g.step*fy);
  for(const [x,y] of [[.07,.07],[.93,.07],[.07,.93],[.93,.93]])add(at(x,y));
  if(plan==='guided'){
    const pad=packet.pads.find(p=>p[0]==='U1.5');
    add(M.index(g,pad[1],pad[2]));
  }else add(at(.5,.5));
  const candidates=[];
  for(let j=0;j<=18;j++)for(let i=0;i<=24;i++){
    const idx=at(.07+.86*i/24,.07+.86*j/18);
    candidates.push({idx,...M.center(g,idx),dist:Infinity});
  }
  let done=0;
  while(selected.length<counts.at(-1)){
    while(done<selected.length){
      const p=M.center(g,selected[done++]);
      for(const c of candidates)c.dist=Math.min(c.dist,sq(c,p));
    }
    const best=candidates.reduce((a,b)=>a.dist>=b.dist?a:b);
    check(best.dist>0,'候选点不足');
    add(best.idx);
  }
  const points=selected.map((idx,i)=>({id:'S'+String(i+1).padStart(2,'0'),...M.center(g,idx),v:reference[idx]}));
  const imax=M.extreme(reference),truth={...M.center(g,imax),v:reference[imax]};
  return {domain,plan,reference,truth,points,g};
}
function compare(exp){
  return counts.map(n=>{
    const a=analyze(exp.points.slice(0,n),exp.truth);
    return {n,peak:a.peak.v,gap:a.gap,offset:a.offset,nLOO:a.nLOO,rmse:a.rmse,
      hotError:a.hotFold.error,dropHotGap:a.hotFold.miss};
  });
}
function compareCSV(items){
  const cols=['domain','plan','n','peak_C','gap_K','offset_mm','loo_n','loo_rmse_K','hot_pred_minus_obs_K','drop_hot_gap_K'];
  return [cols.join(','),...items.flatMap(({domain,plan,rows})=>rows.map(r=>
    [domain,plan,r.n,r.peak,r.gap,r.offset,r.nLOO,r.rmse,r.hotError,r.dropHotGap].join(',')))].join('\r\n')+'\r\n';
}
function threshold(peak,truth,limit){
  if(!peak||!Number.isFinite(limit))return 'unknown';
  if(peak.v>=limit)return 'found';
  return truth?(truth.v>=limit?'missed':'below'):'unverified';
}
root.SensorMap=Object.freeze({parseCSV,exportCSV,domains,header,counts,fit,analyze,field,foldCSV,
  experiment,compare,compareCSV,threshold});
})(globalThis);
