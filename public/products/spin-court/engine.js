// SI units throughout. Flight rows: [seconds, x,y,z, vx,vy,vz, wx,wy,wz] (rad/s).
if(typeof module!=='undefined'&&module.exports)require('./bank.js');
(function(B){
'use strict';
const {radius:R,blade:[ax,az,H],mass:m,table:[W,L,N],env,velocity:bat}=B;
const norm=v=>Math.hypot(...v), dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const add=(a,b,k=1)=>a.map((x,i)=>x+k*b[i]);
const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const pos=row=>row.slice(1,4);
function sample(rows,t){
  if(t<=rows[0][0])return rows[0];
  if(t>=rows.at(-1)[0])return rows.at(-1);
  let a=0,b=rows.length-1;
  while(b-a>1){const mid=(a+b)>>1;if(rows[mid][0]<t)a=mid;else b=mid;}
  const p=rows[a],q=rows[b],dt=q[0]-p[0],s=(t-p[0])/dt;
  const out=[t,...p.slice(1)];
  for(let i=1;i<=3;i++){
    const v=p[i+3],w=q[i+3],d=(q[i]-p[i])/dt,c=3*d-2*v-w,k=v+w-2*d;
    out[i]+=dt*s*(v+s*(c+s*k));
    out[i+3]=v+s*(2*c+3*s*k);
  }
  return out;
}
function incoming(feed,t){
  return sample(feed.arcs[t>=feed.arcs[1][0][0]?1:0],t);
}
function axes({pitch,yaw}){
  const a=pitch*Math.PI/180,b=yaw*Math.PI/180;
  const x=[Math.cos(b),-Math.sin(b),0],y=[Math.sin(b)*Math.cos(a),Math.cos(b)*Math.cos(a),Math.sin(a)];
  return [x,y,cross(x,y)];
}
function center(f,cmd,t){
  return add(f.center,bat,clamp(t-f.at-cmd.offsetMs/1000,-B.duration/2,B.duration/2));
}
// Closest point on the same elliptical solid as ttlab.ccd, in racket coordinates.
function separation([x,y,z]){
  let dx=0,dz=0;
  if((x/ax)**2+(z/az)**2>1){
    let a=0,b=Math.hypot(ax*x,az*z);
    for(let i=0;i<45;i++){
      const u=(a+b)/2;
      if((ax*x/(ax*ax+u))**2+(az*z/(az*az+u))**2>1)a=u;else b=u;
    }
    dx=x*b/(ax*ax+b);dz=z*b/(az*az+b);
  }
  return [dx,y-clamp(y,-H,H),dz];
}
function touch(f,cmd){
  const basis=axes(cmd),mid=f.at+cmd.offsetMs/1000;
  const arc=f.arcs[1], start=Math.max(mid-B.duration/2,arc[0][0]),end=Math.min(mid+B.duration/2,arc.at(-1)[0]);
  if(start>=end)return null;
  function distance(t,details=false){
    const row=sample(arc,t),delta=add(pos(row),center(f,cmd,t),-1);
    const local=separation(basis.map(u=>dot(u,delta))),d=norm(local);
    if(!details)return d-R;
    const normal=[0,1,2].map(i=>dot(local,basis.map(v=>v[i]))/d);
    return {row,normal,rim:!!(local[0]||local[2])};
  }
  // Conservative distance bound on the three bundled post-bounce arcs.
  const bound=norm(arc[0].slice(4,7))+B.gravity*(end-arc[0][0])+norm(bat)+.001;
  const stack=[[start,end,distance(start),distance(end)]];
  for(let count=0;stack.length;count++){
    if(count>50000)throw Error('接触点无法确定');
    const [a,b,ga,gb]=stack.pop();
    if(ga*gb>0&&Math.abs(ga)+Math.abs(gb)>bound*(b-a))continue;
    const t=(a+b)/2;
    if(b-a<1e-12){
      if(ga>0&&gb<=0){
        const h=distance(t,true);
        if(dot(add(h.row.slice(4,7),bat,-1),h.normal)<-1e-8)return h;
      }
      continue;
    }
    const g=distance(t);
    stack.push([t,b,g,gb],[a,t,ga,g]);
  }
  return null;
}
function impact({row,normal:n}){
  const mat=B.material,v=row.slice(4,7),omega=row.slice(7),r=n.map(x=>-R*x);
  const rel=add(add(v,cross(omega,r)),bat,-1),vn=dot(rel,n);
  const speed=Math.abs(dot(add(v,bat,-1),n));
  const zeta=mat.normal_damping_ns_pm*(1+.02*speed)/(2*Math.sqrt(mat.normal_stiffness_npm*m));
  const kelvin=clamp(Math.exp(-zeta*Math.PI/Math.sqrt(1-zeta*zeta)),.02,1.05);
  const e=clamp(.5*(mat.normal_restitution+kelvin+mat.velocity_restitution_slope*speed),.02,1.08);
  const tang=add(rel,n,-vn),jn=-(1+e)*vn;
  const jt=tang.map(x=>-x*Math.min((1+.96*mat.tangential_restitution)*.4,mat.static_friction*jn/Math.max(1e-12,norm(tang))));
  return [...row.slice(0,4),...add(add(v,n,jn),jt),...add(omega,cross(r,jt),1.5/(R*R))];
}
function acceleration(v,w){
  const speed=norm(v),axis=cross(w,v);
  const k=.5*env.air_density_kgm3*Math.PI*R*R/m;
  const lift=k*env.magnus_scale*R/(1+2*R*norm(axis)/Math.max(1e-20,speed*speed));
  return v.map((x,i)=>-k*env.drag_coefficient*speed*x+axis[i]*lift-(i===2?B.gravity:0));
}
function step(row,h){
  const p=pos(row),v=row.slice(4,7),w=row.slice(7);
  const a=acceleration(v,w),v2=add(v,a,h/2),b=acceleration(v2,w);
  const v3=add(v,b,h/2),c=acceleration(v3,w),v4=add(v,c,h),d=acceleration(v4,w);
  const advance=(s,l,m,n,o)=>s.map((x,i)=>x+h/6*(l[i]+2*m[i]+2*n[i]+o[i]));
  return [row[0]+h,...advance(p,v,v2,v3,v4),...advance(v,a,b,c,d),...w];
}
function outbound(first){
  const path=[first];
  let a=first,clearance=null;
  while(a[0]<2){
    const b=step(a,.002);
    const events=[];
    for(const [axis,value,kind] of [[3,R,'floor'],[2,0,'net'],[2,L,'long'],[2,-L,'back']]){
      if((a[axis]-value)*(b[axis]-value)>0||a[axis]===value)continue;
      let l=0,r=.002;
      for(let j=0;j<36;j++){
        const u=(l+r)/2;
        if((step(a,u)[axis]-value)*(a[axis]-value)>0)l=u;else r=u;
      }
      events.push([step(a,r),kind]);
    }
    for(const [hit,kind] of events.sort((u,v)=>u[0][0]-v[0][0])){
      const [,x,y,z]=hit;
      let status;
      if(kind==='net'){
        clearance=z-R-N;
        if(clearance>0||Math.abs(x)>W+R)continue;
        status='OUTBOUND_NET_HIT';
      }else if(kind==='floor')status=Math.abs(x)>W?'LANDED_OUTSIDE_TABLE':y>0?'LANDED_OPPONENT':'LANDED_OWN_HALF';
      else status=kind==='long'?'OUTBOUND_LONG':'OUTBOUND_REVERSED';
      path.push(hit);
      return {status:first[5]<=0?'INSUFFICIENT_FORWARD_REBOUND':status,path,clearance,landing:kind==='floor'?pos(hit):null};
    }
    path.push(b);a=b;
  }
  return {status:'OUTBOUND_TIMEOUT',path,clearance,landing:null};
}
function solve(feed,cmd){
  if(!Number.isInteger(feed)||!B.feeds[feed]||!cmd||![cmd.pitch,cmd.yaw,cmd.offsetMs].every(Number.isFinite)
    ||cmd.pitch< -45||cmd.pitch>20||Math.abs(cmd.yaw)>25||Math.abs(cmd.offsetMs)>400)throw Error('参数超出范围');
  const h=touch(B.feeds[feed],cmd);
  const base={feed,command:{pitch:cmd.pitch,yaw:cmd.yaw,offsetMs:cmd.offsetMs}};
  if(!h)return {...base,status:'MISS_RACKET',path:[],contact:null,clearance:null,landing:null};
  const first=impact(h);
  return {...base,contact:{t:first[0],normal:h.normal,rim:h.rim,velocity:first.slice(4,7),
    spinRps:first.slice(7).map(x=>x/(2*Math.PI))},...outbound(first)};
}
const api={step,solve,axes,center,acceleration,incoming,sample,pos,clamp};
if(typeof module!=='undefined')module.exports=api;else globalThis.GameEngine=api;
})(globalThis.ServeBank);
