(function(E,G,B){
'use strict';
const [X,Y,net]=B.table;
const orange='#ff8348',mint='#64ffdb';
function surface(id){
  const el=document.getElementById(id),w=el.clientWidth,h=el.clientHeight,d=Math.min(devicePixelRatio,2);
  if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){el.width=Math.round(w*d);el.height=Math.round(h*d);}
  const c=el.getContext('2d');
  c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
  return {c,w,h};
}
function meter(ms,done){
  const {c,w,h}=surface('meter');
  const y=h*.54;
  function rect(x,b,t,col){c.fillStyle=col;c.fillRect(x,y-t/2,b,t);}
  rect(0,w,6,'#344969');rect(w*.35,w*.3,8,'#26736b');rect(w*.43,w*.14,9,mint);
  for(let i=1;i<20;i++)rect(w*i/20,1,i%5?10:17,'#a9bfde66');
  const x=E.clamp(w*(.5+ms/280),4,w-4);
  c.shadowColor=done&&Math.abs(ms)>40?orange:'white';c.shadowBlur=9;
  rect(x-2,4,h*.85,done&&Math.abs(ms)>40?orange:'white');c.shadowBlur=0;
}
function draw(s,angles,record,t,phase){
  const {c,w,h}=surface('court');
  if(!w||!h)return;
  const small=w<550;
  const si=.46,co=Math.sqrt(1-si*si),D=3.6,F=Math.min(w*1.35,h*1.62);
  const depth=([,y,z])=>D+co*y-si*z;
  const P=p=>[w/2+F*p[0]/depth(p),h*.468-F*(si*p[1]+co*p[2])/depth(p)];
  const gradient=(top,bottom,y=0,end=h)=>{const g=c.createLinearGradient(0,y,0,end);g.addColorStop(0,top);g.addColorStop(1,bottom);return g;};
  function path(points,fill,edge,thick=1){
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    if(fill){c.closePath();c.fillStyle=fill;c.fill();}
    if(edge){c.strokeStyle=edge;c.lineWidth=thick;c.stroke();}
  }
  const poly=(points,...args)=>path(points.map(P),...args);
  const line=(a,b,col,width=1)=>poly([a,b],null,col,width);
  function oval([x,y],a,b,col){
    c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);c.fillStyle=col;c.fill();
  }
  function glow(color,blur){c.shadowBlur=blur;c.shadowColor=color;}
  function text(x,y,msg,size,color,align='center'){
    c.fillStyle=color;c.textAlign=align;c.font='bold '+size+'px Arial, Microsoft YaHei, sans-serif';c.fillText(msg,x,y);
  }
  const round=(r,fn)=>Array.from({length:64},(_,i)=>fn(r*Math.cos(i*Math.PI/32),r*Math.sin(i*Math.PI/32)));
  const ring=(x,y,z,r,fill,col,width)=>poly(round(r,(u,v)=>[x+u,y+v,z]),fill,col,width);
  // Back wall, luminous floor markings and a bank of overhead arena lamps.
  c.fillStyle=gradient('#09101f','#14284a');c.fillRect(0,0,w,h);
  const wall=h*.18;
  for(let i=0;i<26;i++){
    const x=i*w/25;
    c.fillStyle=i%5?'#213654':'#36587b';c.fillRect(x,0,1,wall);
    if(i%5===0){
      glow('#5aaaff',12);c.fillStyle='#88cffd';c.fillRect(x-18,wall*.23,36,2);
      glow('transparent',0);
      path([[x-16,wall*.23],[x+16,wall*.23],[x+w*.1,wall],[x-w*.1,wall]],gradient('#80d6ff20','#76adff00',0,wall));
    }
  }
  c.fillStyle='#172940';c.fillRect(0,wall*.68,w,wall*.32);
  for(const x of [.125,.875]){
    text(w*x,wall*.9,'//   LANDING   CLUB',small?8:11,'#7d99bd');
  }
  c.fillStyle=gradient('#233957','#0c1527',wall);c.fillRect(0,wall,w,h-wall);
  c.fillStyle='#49a3d7';c.fillRect(0,wall,w,1);
  c.save();c.beginPath();c.rect(0,wall,w,h-wall);c.clip();
  for(let i=-10;i<=10;i++){
    const x=i*.6;
    line([x,-2,-.76],[x,12,-.76],'#52769e40');
    if(i>=-3)line([-9,x,-.76],[9,x,-.76],'#52769e40');
  }
  for(const side of [-1,1]){
    line([side*1.52,-2,-.76],[side*1.52,12,-.76],'#79a9e461',3);
    line([side*1.58,-2,-.76],[side*1.58,12,-.76],'#79a9e42b');
  }
  c.restore();
  oval([w*.5,h*.88],Math.min(w*.49,F*.53),h*.19,'#03091669');
  const corners=[[-X,-Y,0],[X,-Y,0],[X,Y,0],[-X,Y,0]];
  for(const [x,y] of corners){
    line([x*.9,y*.88,-.76],[x*.9,y*.88,0],'#050d19',14);
    line([x*.9,y*.88,-.76],[x*.9,y*.88,0],'#345073',3);
  }
  poly([corners[0],corners[1],[X,-Y,-.085],[-X,-Y,-.085]],'#07142b','#335278');
  line([-X,-Y,-.066],[X,-Y,-.066],'#249de3',2);
  poly(corners,gradient('#134591','#168bcb',h*.2,h*.91),'#dbf4ff',2);
  for(let i=1;i<22;i++)line([-X,-Y+i*Y/11,0],[X,-Y+i*Y/11,0],'#d5ffff09');
  line([0,-Y,0],[0,Y,0],'#d3efffe0',1.5);
  line([-X,-Y,0],[X,-Y,0],'#e4f6ff',3);
  const [x,y]=s.target;
  glow('#ff793c',12);
  ring(x,y,.001,.23,'#ff7849c9','#ffecb2',2);glow('transparent',0);
  ring(x,y,.002,.145,'#eb4c24','#fff4d7',1.5);
  ring(x,y,.003,.07,'#fff5c8','#fff',1);
  const [tx,ty]=P([x,y+.24,0]);
  if(phase==='ready'){
    text(tx,ty-9,'▼  100',small?10:13,'#fff0c9');
  }
  const result=record?.result,hit=result?.contact;
  const row=G.ball(s,result,t),p=E.pos(row);
  function drawBall(){
    const bp=P(p),r=Math.max(4,F*.02/depth(p));
    if(Math.abs(p[0])<X&&Math.abs(p[1])<Y)oval(P([p[0],p[1],.002]),r*1.15,r*.46,'#04132966');
    const g=c.createRadialGradient(bp[0]-r*.28,bp[1]-r*.48,0,...bp,r);
    g.addColorStop(0,'white');g.addColorStop(.72,'#f7fafc');g.addColorStop(1,'#aac0d7');
    glow('#f6fffc',9);oval(bp,r,r,g);glow('transparent',0);
  }
  const trajectory=(a,b,color,width)=>{
    if(b<=a)return;
    poly(Array.from({length:64},(_,i)=>E.pos(G.ball(s,result,a+(b-a)*i/63))),null,color,width);
  };
  if(phase==='ready'){
    c.setLineDash([4,7]);trajectory(0,s.feed.arcs[1][0][0],'#e4fcff87',1.5);c.setLineDash([]);
    const [,bx,by]=s.feed.arcs[1][0];ring(bx,by,.002,.044,'#fff3','#fff8');
  }else if(hit&&t>=hit.t){
    trajectory(0,hit.t,'#dcf3ff55',1.4);trajectory(hit.t,t,mint,2.6);
  }else trajectory(Math.max(0,t-.105),t,'#e8f8ffb8',2);
  if(p[1]>0)drawBall();
  const n=X+.07;
  poly([[-n,0,0],[n,0,0],[n,0,net],[-n,0,net]],'#06142bc4');
  for(let a=-n;a<=n;a+=.025)line([a,0,0],[a,0,net],'#92c4ed68',.65);
  for(let z=0;z<net;z+=.023)line([-n,0,z],[n,0,z],'#8dbce96b',.7);
  line([-n,0,net],[n,0,net],'#e2f4ff',2.5);
  for(const a of [-n,n])line([a,0,-.045],[a,0,net+.01],'#a0b3ce',4);
  const cmd=result?.command??{...angles,offsetMs:0};
  const anchor=E.center(s.feed,cmd,result?.command?t:0),[u,v,q]=E.axes(cmd);
  const local=(a,b,d=0)=>anchor.map((l,i)=>l+a*u[i]+b*q[i]+d*v[i]);
  const paddle=(r,d)=>round(r,(a,b)=>local(a*B.blade[0],b*B.blade[1],d));
  if(phase==='ready'||phase==='serve'){
    // Normal indicator only. Does not predict the returned trajectory.
    const [x0,y0]=P(local(0,.075)),[xEnd,yEnd]=P(local(0,.075,.52));
    const a=Math.atan2(yEnd-y0,xEnd-x0),len=E.clamp(Math.hypot(xEnd-x0,yEnd-y0),18,68);
    const x1=x0+len*Math.cos(a),y1=y0+len*Math.sin(a);
    const tip=d=>[x1-8*Math.cos(a+d),y1-8*Math.sin(a+d)];
    path([[x0,y0],[x1,y1]],null,'#ffe39f',2);
    path([tip(.52),[x1,y1],tip(-.52)],null,'#ffe39f',2);
  }
  if(hit&&t>hit.t+.08)c.globalAlpha=.53;
  glow('#021732',8);
  poly([local(-.016,-.06),local(.016,-.06),local(.02,-.175),local(-.02,-.175)],'#d39b5c','#ffce96',1.5);
  glow('transparent',0);
  line(local(0,-.08),local(0,-.175),'#895331',3);
  poly(paddle(1,.0067),'#371b27','#ebc58b',3);
  poly(paddle(1,-.0067),'#ee4140','#481926',1.5);
  poly(paddle(.91,-.007),gradient('#ff5647','#b71429',P(anchor)[1]-24,P(anchor)[1]+24));
  const label=P(local(0,-.045,-.007));
  text(...label,'LC',small?7:10,'#ffb399');
  c.globalAlpha=1;
  if(phase==='done'&&hit){
    trajectory(0,hit.t,'#dcf3ff99',1.5);
    trajectory(hit.t,t,mint,2.6);
  }
  if(p[1]<=0)drawBall();
  if(hit&&t>=hit.t&&t-hit.t<.055){
    const at=P(E.pos(result.path[0]));
    c.beginPath();c.arc(...at,9+(t-hit.t)*520,0,Math.PI*2);c.strokeStyle=mint;c.lineWidth=2;c.stroke();
  }
  if(phase==='done'&&result.landing&&record.score.points>0){
    const [a,b]=result.landing;
    ring(a,b,.003,.05,'#4ff5bf70',mint,2);
    line([a,b,.003],[x,y,.003],mint,1);
  }
  if(phase==='done'){
    const points=record.score.points;
    text(w/2,wall*.57,'+ '+points,small?20:29,points>=40?mint:orange);
  }
}
globalThis.Court={draw,meter};
})(GameEngine,Landing,ServeBank);
