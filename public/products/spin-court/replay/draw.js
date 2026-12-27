// Orthographic projection in metres. Repaint on input or a new playback frame.
(function(){
  'use strict';
  const {rotate,table:T}=FitReplay;
  const green='#51e2c1', blue='#9eafff', amber='#ffc675', white='#f3f9ff';
  function surface(id){
    const canvas=document.getElementById(id), d=Math.min(devicePixelRatio||1,2);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    }
    const c=canvas.getContext('2d');
    c.setTransform(d,0,0,d,0,0);
    c.clearRect(0,0,w,h);
    c.lineCap='round';c.lineJoin='round';
    function path(points,colour,width=1,fill=null,dash=[]){
      c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      if(fill){ c.closePath();c.fillStyle=fill;c.fill(); }
      if(colour){c.setLineDash(dash);c.strokeStyle=colour;c.lineWidth=width;c.stroke();c.setLineDash([]);}
    }
    function dot([x,y],r,color,edge,l=1) {
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
      if(edge){c.lineWidth=l;c.strokeStyle=edge;c.stroke();}
    }
    function text(x,y,string,color=white,align='left',font='12px Consolas, monospace'){
      c.font=font;c.textAlign=align;c.fillStyle=color;c.fillText(string,x,y);
    }
    return {w,h,c,path,dot,text};
  }

  const X=T.halfWidth,Y=T.halfLength;
  const corners=[[-X,-Y,0],[X,-Y,0],[X,Y,0],[-X,Y,0]];
  const add=(a,b,s=1)=>a.map((x,i)=>x+s*b[i]);
  function scene(run,index,view,options,side){
    const {w,h,c,path,dot,text}=surface('scene');
    const {az,el,zoom}=view;
    const rot=p=>rotate(p,az,el);
    const frames=run.frames, f=frames[index],accent=side==='A'?green:blue;
    const span=[...corners,...frames.map(p=>p.obs),...frames.map(p=>p.pred)].map(rot);
    if(options.rays&&run.cameras)span.push(...run.cameras.map(rot));
    const bounds=[0,1].map(k=>{
      const t=span.map(p=>p[k]);return [Math.min(...t),Math.max(...t)];
    });
    const scale=Math.min(Math.max(1,w-66)/(bounds[0][1]-bounds[0][0]),Math.max(1,h-92)/(bounds[1][1]-bounds[1][0]))*zoom;
    const [cx,cy]=view.focus?rot(f.obs):bounds.map(([a,b])=>(a+b)/2);
    function P(p){
      const [x,y]=rot(p);
      return [w/2+(x-cx)*scale,h/2+(y-cy)*scale];
    }
    function line(a,b,color,width=1,dash=[]){path([P(a),P(b)],color,width,null,dash);}
    for(let i=-14;i<=14;i++){
      const k=i*.25;
      line([k,-3.5,-.1],[k,3.5,-.1],'#41678e30');
      line([-3.5,k,-.1],[3.5,k,-.1],'#41678e30');
    }
    const below=corners.map(p=>P(add(p,[0,0,-.06])));
    c.shadowColor='#020810aa';c.shadowBlur=20;c.shadowOffsetY=10;
    path(below,'#15293b',1,'#07182c');c.shadowBlur=c.shadowOffsetY=0;
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      path([P(corners[i]),P(corners[j]),below[j],below[i]],'#355a78',1,'#0c2945');
    }
    const fill=c.createLinearGradient(0,0,w,h);
    fill.addColorStop(0,'#184978');fill.addColorStop(.6,'#155085');fill.addColorStop(1,'#113b69');
    path(corners.map(P),'#b2d8ed',1.6,fill);
    line([0,-Y,0],[0,Y,0],'#a1c8dea6',1);
    for(let y=-1.2;y<1.3;y+=.2)line([-X,y,0],[X,y,0],'#789cc423');
    const L=X+.10,H=T.net;
    path([[-L,0,0],[L,0,0],[L,0,H],[-L,0,H]].map(P),'#92b7ca',1,'#06192597');
    for(let x=-L;x<L;x+=.038)line([x,0,0],[x,0,H],'#bddeec43',.6);
    for(let z=.035;z<H;z+=.035)line([-L,0,z],[L,0,z],'#bddeec4f',.6);
    line([-L,0,H],[L,0,H],'#c6e5f4',1.5);
    for(const x of [-L,L])line([x,0,-.016],[x,0,H],'#92b5d0',3);
    if(run.cameras&&options.rays)run.cameras.forEach((p,i)=>{
      const [x,y]=P(p);line(p,f.obs,'#e8b7ff',1.4,[5,4]);dot([x,y],5,'#eeceff');

    });
    const pos=frames.map(p=>P(p.obs));
    function curve(key,color,width,dashes) {
      let track=[];
      for(const frame of frames){
        if(frame.breakBefore&&track.length){path(track,color,width,null,dashes);track=[];}
        track.push(P(frame[key]));
      }
      if(track.length)path(track,color,width,null,dashes);
    }
    if(options.model){
      curve('pred',accent+'30',9);curve('pred',accent,3);
    }
    if(options.observed)pos.forEach((p,i)=>dot(p,i===index?5:2.65,white,'#0a263f',1));
    if(options.truth&&f.exact)curve('exact','#fb99fc',1.5,[4,3]);
    const p=P(f.obs),q=P(f.pred);
    const foot=P([f.obs[0],f.obs[1],0]);
    path([p,foot],'#cceeff90',1,null,[3,4]);dot(foot,3,'#09182a99','#9ed2e7');
    if(options.observed){
      dot(p,Math.max(5,T.radius*scale),white,'#203544',1.5);
      dot(p,Math.max(10,T.radius*scale+4),'transparent',white,1.2);
    }
    if(options.model)dot(q,3,accent,'#082522');
    if(options.factor){
      const end=P(add(f.obs,f.delta,options.factor/1000));
      const a=Math.atan2(end[1]-p[1],end[0]-p[0]);
      const head=v=>[end[0]-8*Math.cos(a+v),end[1]-8*Math.sin(a+v)];
      path([p,end],amber,2.2);
      if(Math.hypot(end[0]-p[0],end[1]-p[1])>7)path([head(.5),end,head(-.5)],amber,2);
      const x=Math.max(10,Math.min(w-116,end[0]+9)),y=Math.max(42,Math.min(h-38,end[1]-15));
      c.fillStyle='#0c1728ed';c.beginPath();c.roundRect(x,y-17,101,25,5);c.fill();
      text(x+50,y,f.mm.toFixed(3)+' mm',amber,'center','bold 13px Consolas, monospace');
    }
    // Screen-space leader labels, independent of the projected camera centres.
    if(run.cameras&&options.rays){
      const centres=run.cameras.map(P), boxes=[];
      const end=P(add(f.obs,f.delta,options.factor/1000));
      const obstacles=[[0,0,164,48],[w-106,0,106,100],[0,h-72,w,72],[p[0]-14,p[1]-14,28,28],
        ...centres.map(([x,y])=>[x-7,y-7,14,14])];
      if(options.factor)obstacles.push([Math.max(10,Math.min(w-116,end[0]+9)),Math.max(42,Math.min(h-38,end[1]-15))-17,101,25]);
      for(const [i,[x,y]] of centres.entries()){
        if(x<0||x>w||y<0||y>h)continue;
        let best={score:Infinity};
        const nearX=Math.max(32,Math.min(w-32,x)),nearY=Math.max(16,Math.min(h-16,y));
        for(let dy=-132;dy<=132;dy+=12)for(let dx=-132;dx<=132;dx+=12){
          const u=nearX+dx,v=nearY+dy;
          if(u<32||u>w-32||v<16||v>h-16)continue;
          if(boxes.some(([a,b])=>Math.abs(a-u)<61&&Math.abs(b-v)<28))continue;
          const hits=obstacles.filter(([a,b,dx,dy])=>u+29>a&&u-29<a+dx&&v+13>b&&v-13<b+dy).length;
          const score=hits*1e5+Math.hypot(u-x,v-y)+(i===0?u>x:u<x)*9;
          if(score<best.score)best={u,v,score};
        }
        if(!Number.isFinite(best.score))continue;
        const {u,v}=best;
        path([[x,y],[u,v]],'#eeceff',1.2);
        boxes.push([u,v,i]);
      }
      for(const [u,v,i] of boxes){
        c.fillStyle='#261c39';c.beginPath();c.roundRect(u-26,v-10,52,20,5);c.fill();
        text(u,v+4,'CAM '+(i?'B':'A'),'#f3dcff','center','bold 12px Consolas, monospace');
      }
    }
    // Axis triad and a screen scale derived from the actual projection.
    const ox=w-52,oy=52;
    [[1,0,0],[0,1,0],[0,0,1]].forEach((v,i)=>{
      const [x,y]=rot(v),color=['#ff968e','#66e6b7','#8cbfff'][i];
      if(Math.hypot(x,y)<.1)return;
      path([[ox,oy],[ox+x*26,oy+y*26]],color,1.6);
      text(ox+x*36,oy+y*36+4,'XYZ'[i],color,'center');
    });
    const unit=[1,.5,.25,.1,.05,.02,.01,.005].find(x=>x*scale<83)??.005;
    const bottom=h-44;
    path([[20,bottom-4],[20,bottom],[20+scale*unit,bottom],[20+scale*unit,bottom-4]],'#99b3ce');
    text(20,bottom-9,unit*1000+' mm','#a8c3db');
    return pos;
  }

  function plot(run,other,index,side) {
    const {w,h,c,path,dot,text}=surface('plot');
    const l=42,r=w-19,t=22,b=h-22;
    const points=run.frames, min=points[0].t, max=points.at(-1).t;
    const ymax=Math.max(.1,Math.ceil(10*Math.max(run.train.max,run.validation.max,
      other?.validation.max||0,other?.train.max||0))/10);
    const x=v=>l+(v-min)*(r-l)/(max-min), y=v=>b-v*(b-t)/ymax;
    const split=x(points[run.n].t);
    c.fillStyle='#ffba5115';c.fillRect(split,t,r-split,b-t);
    text(l,t-7,'训练 · '+run.n,'#88c6bf');
    text(r,t-7,'留出 · '+run.validation.n,amber,'right');
    for(let j=0;j<=2;j++){
      const v=ymax*j/2;
      path([[l,y(v)],[r,y(v)]],'#334153');
      text(l-7,y(v)+4,Number(v.toPrecision(3)).toString(),'#95abc5','right');
    }
    const ticks=Math.max(2,Math.floor(w/125));
    for(let i=0;i<=ticks;i++){
      const ts=min+i*(max-min)/ticks;
      text(x(ts),h-4,(ts*1000).toFixed(0)+(i===ticks?' ms':''),'#95abc5',i===ticks?'right':'center');
    }
    points.forEach((p,i)=>{
      if(!p.breakBefore)return;
      const left=x(points[i-1].t),right=x(p.t);
      c.save();c.beginPath();c.rect(left,t,right-left,b-t);c.clip();
      for(let u=left;u<right+b-t;u+=7)path([[u,t],[u-b+t,b]],'#68799045');
      c.restore();
    });
    path([[split,t],[split,b]],'#dfa861',1,null,[4,4]);
    function series(a,id,active){
      const color=(id==='A'?green:blue)+(active?'':'b0');
      let prev;
      for(const f of a.frames){
        const p=[x(f.t),y(f.mm)];
        if(prev&&!f.breakBefore)path([prev,p],color,active?2:1.5);
        dot(p,active?2.3:1.7,color);prev=p;
      }
    }
    if(other)series(other,side==='A'?'B':'A',false);
    series(run,side,true);
    const p=points[index],xp=x(p.t);
    path([[xp,t],[xp,b]],white,1.2);dot([xp,y(p.mm)],4.2,white,'#152437',1.2);
    return u=>min+Math.min(1,Math.max(0,(u-l)/(r-l)))*(max-min);
  }
  globalThis.ReplayDraw={scene,plot};
})();
