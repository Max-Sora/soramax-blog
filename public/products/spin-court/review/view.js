(function(E,G,R,B){
'use strict';
const orange='#ff8957',mint='#59efd0';
function surface(id){
  const canvas=document.getElementById(id),w=canvas.clientWidth,h=canvas.clientHeight;
  const d=Math.min(2,devicePixelRatio||1),c=canvas.getContext('2d');
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
  }
  c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);c.lineJoin='round';c.lineCap='round';
  function line(ps,col,width=1,fill=null,dash=[]){
    c.beginPath();ps.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    if(fill){c.closePath();c.fillStyle=fill;c.fill();}
    if(col){c.setLineDash(dash);c.strokeStyle=col;c.lineWidth=width;c.stroke();c.setLineDash([]);}
  }
  function dot(p,r,col){c.beginPath();c.arc(...p,r,0,Math.PI*2);c.fillStyle=col;c.fill();}
  return {c,w,h,line,dot};
}
function chart(d,t,end){
  const {w,h,c,line,dot}=surface('chart');
  const x=v=>4+(w-8)*v/end,ys=Math.max(1,...d.frames.map(f=>f.mm)),y=v=>h-6-(h-13)*v/ys;
  for(let i=0;i<3;i++)line([[4,y(i*ys/2)],[w-4,y(i*ys/2)]],'#314765');
  if(d.frames.length){
    const start=x(d.frames[0].t),stop=x(d.frames.at(-1).t);
    c.fillStyle='#56eac515';c.fillRect(start,3,stop-start,h-6);
    line(d.frames.map(f=>[x(f.t),y(f.mm)]),mint,2);
    if(t>=d.frames[0].t&&t<=d.frames.at(-1).t){
      const f=d.frames[R.nearest(d,t)];dot([x(f.t),y(f.mm)],3.5,'white');
    }
  }
  line([[x(t),1],[x(t),h-1]],'#dfeeff',1.5);
}
function court(a,b,t,view){
  const {c,w,h,line,dot}=surface('court');
  if(!w||!h)return;
  const s=G.setup(a.seed),[X,Y,N]=B.table;
  const corners=[[-X,-Y,0],[X,-Y,0],[X,Y,0],[-X,Y,0]];
  const rot=p=>R.rotate(p,view.az,view.el);
  const box=[...corners,[0,0,N],[0,1.1,.58],...a.result.path.map(E.pos),...b.result.path.map(E.pos)].map(rot);
  const bounds=[0,1].map(i=>[Math.min(...box.map(p=>p[i])),Math.max(...box.map(p=>p[i]))]);
  const k=Math.min((w-40)/(bounds[0][1]-bounds[0][0]),(h-69)/(bounds[1][1]-bounds[1][0]));
  const [cx,cy]=bounds.map(([x,y])=>(x+y)/2);
  function P(p){const [x,y]=rot(p);return [w/2+k*(x-cx),h/2+2+k*(y-cy)];}
  const path=(ps,...args)=>line(ps.map(P),...args);
  const edge=(a,b,col,width)=>path([a,b],col,width);
  const loop=fn=>Array.from({length:61},(_,i)=>fn(Math.cos(i*Math.PI/30),Math.sin(i*Math.PI/30)));
  for(let i=-13;i<=13;i++){
    const x=i*.25;edge([x,-4,-.18],[x,4,-.18],'#81c5ff14');edge([-4,x,-.18],[4,x,-.18],'#81c5ff14');
  }
  const bottom=corners.map(([x,y])=>[x,y,-.065]);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;path([corners[i],corners[j],bottom[j],bottom[i]],'#3f729d',1,'#081d36');
  }
  const g=c.createLinearGradient(0,0,w,h);
  g.addColorStop(0,'#167fae');g.addColorStop(1,'#15468b');
  path(corners,'#c3ebff',1.8,g);
  edge([0,-Y,0],[0,Y,0],'#d8efffa6',1.4);
  for(let y=-1.2;y<=1.2;y+=.2)edge([-X,y,0],[X,y,0],'#92e0ff1a');
  const [tx,ty]=a.target;
  for(const [r,col] of [[.23,'#ffc56355'],[.145,'#ffb64688'],[.07,'#ffe8ac']]){
    path(loop((u,v)=>[tx+r*u,ty+r*v,.001]),'#ffde8c',1.4,col);
  }
  const n=X+.06;
  path([[-n,0,0],[n,0,0],[n,0,N],[-n,0,N]],'#8bb4d1',1,'#071929aa');
  for(let x=-n;x<n;x+=.035)edge([x,0,0],[x,0,N],'#9ad3ff60',.65);
  for(let z=.03;z<N;z+=.03)edge([-n,0,z],[n,0,z],'#9ad3ff60',.65);
  edge([-n,0,N],[n,0,N],'#e4f5ff',2);
  const records=[[a,orange,'A'],[b,mint,'B']];
  const marks=[];
  for(const [r,col,name] of records){
    const result=r.result,end=G.stop(s,result),contact=result.contact;
    const until=contact?.t??end;
    const incoming=s.feed.arcs.flat().filter(f=>f[0]<until);
    path([...incoming.map(E.pos),E.pos(E.incoming(s.feed,until))],'#edf4ff72',1.6,null,[4,5]);
    const p=result.path;
    if(p.length){
      path(p.map(E.pos),col+'32',7);
      path(p.map(E.pos),col,2.2,null,name==='A'?[6,3]:[]);
    }
    if(result.landing){
      const [x,y]=result.landing;
      edge([x,y,.003],[tx,ty,.003],col,1.7);
      const pt=P([x,y,.003]);dot(pt,6,'#09192a');dot(pt,4,col);
      marks.push([pt,col,name]);
    }
    if(result.command){
      const center=E.center(s.feed,result.command,t),[u,v,q]=E.axes(result.command);
      const local=(x,z)=>center.map((l,i)=>l+u[i]*x+q[i]*z);
      edge(local(0,-.075),local(0,-.175),'#e3b782',5);
      path(loop((x,z)=>local(x*.0785,z*.075)),col,1.5,col+'77');
      if(contact&&Math.abs(t-contact.t)<.03)dot(P(E.pos(p[0])),10,col+'77');
    }
    if(t<=end){
      const ball=E.pos(G.ball(s,result,t));
      const color=t<until?'#ffffff':col;
      path([ball,[ball[0],ball[1],0]],color+'7d',1,null,[3,3]);
      const screen=P(ball);
      dot(screen,Math.max(5,k*.02+2),'#071426');dot(screen,Math.max(3.5,k*.02),color);
    }
  }
  for(const [[x,y],col,name] of marks){
    const u=x+(name==='A'?-16:16),v=y+(name==='A'?13:-13);
    dot([u,v],10,'#09182b');c.font='bold 13px Arial';c.textAlign='center';c.fillStyle=col;c.fillText(name,u,v+4);
  }
  const o=[w-46,46];
  [[1,0,0],[0,1,0],[0,0,1]].forEach((v,i)=>{
    const [x,y]=rot(v);if(Math.hypot(x,y)<.18)return;
    const col=[orange,mint,'#93bfff'][i];line([o,[o[0]+x*23,o[1]+y*23]],col,1.5);
    c.fillStyle=col;c.textAlign='center';c.font='bold 11px Arial';c.fillText('XYZ'[i],o[0]+x*32,o[1]+y*32+3);
  });
}
globalThis.ReviewView={chart,court};
})(GameEngine,Landing,FitReplay,ServeBank);
