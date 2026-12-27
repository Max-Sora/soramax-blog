// Pixel workshop. Coordinates are in half-tile space, Z is height in pixels.
const Art=(()=>{
  const ink='#0b1024', pale='#e1f5ff', gold='#ffcf67'
  const colors=['#62e3fa','#68edb0','#c69aff','#ffd065']
  function scene(canvas,active,t){
    const ctx=canvas.getContext('2d')
    let seed=842
    const rand=n=>((seed=Math.imul(seed,16807)>>>0)%n)
    function rect(x,y,w,h,c){
      ctx.fillStyle=c
      ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))
    }
    function line(x,y,X,Y,c,w=1){
      const steps=Math.max(Math.abs(X-x),Math.abs(Y-y),1)
      for(let i=0;i<=steps;i++)rect(x+(X-x)*i/steps,y+(Y-y)*i/steps,w,w,c)
    }
    function glow(x,y,r,color){
      let g=ctx.createRadialGradient(x,y,0,x,y,r)
      g.addColorStop(0,color)
      g.addColorStop(1,'transparent')
      ctx.save()
      ctx.globalCompositeOperation='lighter'
      rect(x-r,y-r,2*r,2*r,g)
      ctx.restore()
    }
    let sky=ctx.createLinearGradient(0,0,0,216)
    sky.addColorStop(0,t===8?'#905172':'#151a40')
    sky.addColorStop(.46,t===8?'#ffad7d':'#38497d')
    sky.addColorStop(1,'#0d1835')
    rect(0,0,400,232,sky)
    for(let k=0;k<2;k++)for(let x=-10;x<400;){
      let w=10+rand(23),y=22+rand(43)+42*k
      let color=k?'#101933':'#202e58'
      rect(x,y,w,218,color)
      rect(x+4,y-4,6,5,color)
      if(rand(2))rect(x+5,y-13,1,10,color)
      for(let i=3;i<w-3;i+=5)for(let j=4;j<90;j+=7)
        if(rand(5)<3)rect(x+i,y+j,2+rand(2),2+rand(2),['#253763','#425487','#465892','#e5a571','#687dc1'][rand(5)])
      x+=w+rand(4)
    }
    rect(0,136,400,96,'#0e1730')
    for(let j=0;j<380;j++){
      let x=rand(400),y=134+rand(99)
      rect(x,y,rand(18)+1,1,['#152043','#202d4b','#17244a','#101a35'][rand(4)])
    }
    for(let x of [21,374]){
      rect(x,46,4,130,ink);rect(x-7,55,19,3,ink);rect(x-5,50,2,6,ink)
      for(let i=-60;i<=60;i++){
        rect(x+i,55+Math.abs(i)*.65-i*i*.006,1,1,ink)
        rect(x+i,58+Math.abs(i)*.82-i*i*.005,1,1,ink)
      }
    }
    for(let j=0;j<190;j++){
      let x=rand(400),y=rand(232)
      line(x,y,x-1,y+3+rand(5),'#7cacf949')
    }
    const X=(u,v)=>200+u-v,Y=(u,v,z)=>68+(u+v)*.45-z
    const L=(u,v,z,a,b,h,c,w)=>line(X(u,v),Y(u,v,z),X(a,b),Y(a,b,h),c,w)
    function top(u,v,z,w,d,c){
      for(let i=0;i<=w+d;i++){
        let a=Math.min(i,w),b=Math.max(i-d,0)
        rect(X(u,v)+2*b-i,Y(u,v,z)+i*.45,2*(a-b)+1,1,c)
      }
    }
    function box(u,v,z,w,d,h,a,b,c,rim){
      for(let i=0;i<=d;i++)rect(X(u+w,v+i),Y(u+w,v+i,z+h),1,h+1,b)
      for(let i=0;i<=w;i++)rect(X(u+i,v+d),Y(u+i,v+d,z+h),1,h+1,c)
      top(u,v,z+h,w,d,a)
      if(rim){
        L(u+w,v,z+h,u+w,v+d,z+h,rim)
        L(u,v+d,z+h,u+w,v+d,z+h,rim)
        L(u+w,v+d,z+h,u+w,v+d,z,rim)
      }
    }
    const metal=['#5b6d88','#364866','#202c48'], wood=['#bb7054','#8b4741','#5a343a']
    const block=(u,v,z,w,d,h,p=metal,r)=>box(u,v,z,w,d,h,...p,r)
    // Slab, inspection panels and wooden floor.
    box(-3,-3,-10,176,176,10,'#364365','#223550','#1f2640','#596483')
    for(let i=0;i<170;i+=17){
      for(let j=0;j<170;j+=34){
        let c=['#694652','#705055','#805958','#755255','#785259'][rand(5)]
        top(i,j,0,16,33,c)
        L(i,j+1,0,i,j+31,0,'#94665f')
        for(let k=0;k<4;k++){
          let a=i+2+rand(13),b=j+rand(26)
          L(a,b,0,a,b+5,0,'#48344366')
        }
      }
      L(173,i,-2,173,i,-9,ink)
      L(i,173,-2,i,173,-9,ink)
      L(174,i+4,-4,174,i+11,-4,'#415878')
      L(i+4,174,-4,i+11,174,-4,'#425475')
    }
    top(66,63,1,56,67,'#2f2037')
    top(68,65,1,52,63,'#903e4a')
    top(71,68,1,46,57,'#ce795b')
    top(72,69,1,44,55,'#713445')
    for(let i=75;i<115;i+=4)L(i,72,1,i,121,1,'#81384a')
    // Masonry
    box(-4,-4,0,5,177,62,'#526389','#334465','#18263e','#7987a8')
    box(1,-4,0,172,5,62,'#485881','#213450','#283653','#707d9a')
    for(let i=0;i<62;i+=7){
      L(2,1,i,2,171,i,'#24334c')
      L(1,2,i,171,2,i,'#1e2944')
      for(let j=(i%2)*8+4;j<170;j+=18){
        L(2,j,i,2,j,i+6,'#293650');L(j,2,i,j,2,i+6,'#22304a')
      }
    }
    for(let i of [4,85,168]){
      block(2,i,0,4,4,62,metal,'#5d7391')
      block(i,2,0,4,4,62,metal,'#516283')
    }
    for(let z of [6,56]){
      L(5,5,z,5,168,z,ink,2)
      L(5,5,z+1,168,5,z+1,'#18223e',2)
    }
    // Window on left wall and conduits.
    block(2,19,23,4,61,31,[ink,ink,ink])
    for(let k=0;k<4;k++){
      let v=22+14*k
      block(6,v,26,1,12,25,['#779fce','#3b689c','#293857'])
      for(let j=0;j<10;j++){
        let a=v+rand(10),z=30+rand(20)
        L(8,a,z,8,a+1,z-3,'#69a1d2')
      }
      block(7,v,26,1,12,4+rand(8),['#24335d','#24335d','#263256'])
    }
    block(4,18,22,6,64,2,metal,'#718eaa')
    for(let v of [93,98,159]){
      L(6,v,0,6,v,54,ink,3);L(7,v,0,7,v,55,'#70819a')
      for(let z of [5,24,49])L(6,v,z,8,v,z,'#9ca8b0',2)
    }
    // Pegboard and suspended tools.
    block(91,2,24,65,3,29,['#9a644e',ink,'#593e42'],'#d49161')
    for(let x=94;x<155;x+=4)for(let z=27;z<53;z+=4)L(x,6,z,x,6,z,'#30263a')
    for(let i=0;i<8;i++){
      let x=97+i*7,z=36+rand(6),c=['#ff9159','#7adcee','#eca751','#c0c8d5'][i%4]
      L(x,7,z,x,7,47,'#171936',3)
      L(x,8,z,x,8,48,c,2)
      L(x-1,8,48,x+2,8,48,c,2)
      L(x,8,z,x,8,z+3,'#3b3351',2)
    }
    block(92,4,54,63,5,2,metal)
    L(96,9,54,151,9,54,'#ffdda4',2)
    glow(315,70,48,'#ff812637')
    // Shelves of parts
    for(let z of [15,33,49]){
      block(19,4,z,55,12,2,wood,'#ec9c62')
      for(let x=22;x<68;x+=11){
        let c=['#a75d49','#508baa','#d5995a','#5ba59e'][rand(4)]
        block(x,6,z+2,8,8,5+rand(5),['#ca9b73',ink,c])
        L(x+2,15,z+6,x+5,15,z+6,'#ffdcab',2)
      }
    }
    // Chest freezer
    top(9,104,1,46,53,'#382b41')
    block(10,105,2,38,47,32,['#9cd7e1','#4496ac','#276484'],'#8ef8ff')
    block(11,104,32,39,49,5,['#c0e8ef','#5793ac','#3a6c8a'],'#f4ffff')
    for(let i of [0,22]){
      top(14,107+i,38,32,20,'#477eaa')
      top(16,109+i,38,28,16,'#6adcea')
      for(let a=0;a<3;a++)L(21+a*6,111+i,38,21+a*6,120+i,38,'#b1faff')
    }
    block(49,110,19,1,38,9,[ink,'#205573',ink])
    L(51,116,25,51,130,25,colors[0],2)
    for(let j=0;j<6;j++)L(50,112+j*3,6,50,112+j*3,13,ink)
    block(24,153,25,11,1,2,metal)
    glow(105,110,39,active[0]?'#16f3ff98':'#11cfff38')
    function desk(u,v,w,d){
      top(u-2,v-1,1,w+6,d+5,'#422e40')
      for(let x of [u,u+w-5])for(let y of [v,v+d-5])block(x,y,1,4,4,19,[ink,'#673a39','#3a2838'])
      block(u,v,17,w,d,4,wood,'#f1a567')
    }
    // Radio with antenna, dial and speaker.
    desk(12,28,35,51)
    block(16,32,21,19,37,17,['#506574','#1a3243','#132235'],'#839795')
    for(let i=0;i<5;i++)L(36,35+i*2,24,36,35+i*2,34,'#465969')
    block(36,48,28,1,17,7,[ink,'#4bebb0',ink])
    for(let i=0;i<5;i++)L(38,49+i*3,32,38,49+i*3,34,'#287e69')
    for(let i=0;i<3;i++)block(36,49+i*6,23,2,3,3,metal,pale)
    L(21,38,37,21,45,59,ink,2);L(22,38,37,22,45,59,'#9dafbf')
    L(22,45,59,22,45,60,'#ff715f',2)
    block(38,48,22,7,19,1,[ink,ink,ink])
    for(let i=0;i<5;i++)L(39,50+i*3,23,43,50+i*3,23,'#8a9da6')
    glow(182,77,31,active[1]?'#2cff9999':'#22fc973e')
    // Electronics station, oscilloscope, probes.
    desk(83,12,70,36)
    block(129,17,2,22,28,15,metal)
    for(let i=0;i<3;i++)L(132,46,5+i*5,145,46,5+i*5,'#9aacbb')
    block(90,15,22,29,18,20,['#9697ac','#4e526b','#626480'],'#bcbac9')
    block(92,34,25,20,1,14,[ink,ink,ink])
    for(let i=0;i<18;i++)L(93+i,36,32+Math.round(3*Math.sin(i*.85)),94+i,36,32+Math.round(3*Math.sin((i+1)*.85)),colors[2])
    for(let i=0;i<3;i++)L(115,35,27+i*4,116,35,27+i*4,gold,2)
    block(127,16,22,17,13,10,metal)
    L(130,30,29,141,30,29,'#ff895f',2)
    top(110,36,22,23,10,'#1b635b')
    for(let j=0;j<8;j++)block(111+rand(19),36+rand(8),23,2,2,1,[gold,ink,ink])
    glow(272,86,35,active[2]?'#ac5cff97':'#a554f555')
    // Crates, plants and stool.
    function crate(u,v,z){
      block(u,v,z,18,17,14,wood,'#f6b870')
      for(let i=2;i<18;i+=5)L(u+i,v+17,z+1,u+i,v+17,z+13,'#382c38')
      L(u+18,v+1,z+2,u+18,v+16,z+12,'#e19456',2)
      L(u+8,v,z+14,u+8,v+16,z+14,'#ffc583',2)
    }
    crate(64,136,1);crate(86,142,1);crate(65,136,15)
    crate(144,53,1)
    function plant(u,v,z){
      block(u,v,z,10,10,9,['#372b38','#b35946','#813c40'],'#ffbc74')
      for(let j=0;j<15;j++){
        let a=u+rand(21)-5,b=v+rand(19)-4,h=z+15+rand(15)
        L(u+5,v+5,z+9,a,b,h,['#276568','#439977','#85bf79'][j%3],2)
        L(a,b,h,a+2,b,h-4,'#57ad78',2)
      }
    }
    plant(146,55,16);plant(11,155,0)
    block(62,78,1,3,3,11,metal)
    block(56,72,11,14,14,4,wood,'#ffad76')
    // Technician sprite, facing right.
    const sprite=[
      '    kkkkkk    ','  kkttttttkk  ',' ktttttccctk  ',' ktttccccttkkk','kbbbtkkkkkkkkk','kbbbksssssksk ',' kbbksskskssk ','  kbbssoooosk ','   kktsssskk  ','  kcttttttk   ',' ktcttyyytkk  ',' kttktbbbtssk ',' kssktyyytkk  ','  kkbbbbbbk   ','   kbkkkbk    ','  kddk kddk   ','  kkkk kkkk   ']
    function paint(x,y,rows,palette,scale=2){
      rows.forEach((row,j)=>[...row].forEach((ch,i)=>{
        if(palette[ch])rect(x+i*scale,y+j*scale,scale,scale,palette[ch])
      }))
    }
    top(83,88,2,15,17,'#392238')
    paint(178,119,sprite,{k:ink,t:'#289692',c:'#6df9d6',b:'#383251',s:'#ffcf91',o:'#ed8761',d:'#91604d',y:gold})
    // Amber work lamp and curled shop cat.
    top(133,97,2,19,18,ink)
    block(134,98,2,17,16,3,metal)
    block(141,105,4,3,3,42,metal,gold)
    L(142,106,46,134,106,57,ink,3);L(142,106,46,134,106,57,gold,2)
    block(127,99,49,14,14,6,['#ffe3a0','#f6a341','#bf602e'],gold)
    block(124,96,46,20,20,3,['#ffa839','#ffbf54','#ef873d'],gold)
    L(125,116,45,144,116,45,'#ffffc0',3)
    glow(227,131,active[3]?85:58,active[3]?'#ffae38b8':'#ff9c3766')
    glow(233,175,41,active[3]?'#fca35372':'#eb833626')
    paint(174,177,['  r  r      ','  ryyr   rr ',' rkyykyyy r ',' rwwwwyyyyr ','  rywwyrry  ','  kkkkkkkk  '],{r:'#cd633b',k:ink,y:'#ffbf6a',w:'#fff0bb'})
    for(let j=0;j<4;j++){
      if(active[j])glow([108,182,268,227][j],[106,76,82,138][j],16,colors[j]+'66')
    }
  }
  function icon(canvas,i){
    const c=canvas.getContext('2d'),color=colors[i]
    const rect=(x,y,w,h,s)=>{c.fillStyle=s;c.fillRect(x,y,w,h)}
    const shell=(x,y,w,h)=>{
      rect(x-1,y-1,w+2,h+2,ink);rect(x,y,w,h,color)
      rect(x+2,y+2,w-3,h-3,'#293856');rect(x,y,1,h,pale)
    }
    if(i===0){
      shell(5,3,14,18);rect(6,10,12,1,color)
      for(let j of [6,13])rect(8,j,1,3,pale)
      rect(7,21,2,1,color);rect(15,21,2,1,color)
    }else if(i===1){
      for(let j=0;j<8;j++)rect(6+j,2+j,2,1,pale)
      shell(3,8,18,12);rect(6,11,6,6,color);rect(7,12,4,4,ink)
      rect(14,11,5,2,pale);rect(15,15,2,2,color)
    }else if(i===2){
      shell(2,5,20,14);rect(5,8,11,8,ink)
      for(let k=0;k<10;k++)rect(5+k,11+Math.round(Math.sin(k)*2),1,2,color)
      for(let j of [9,13])rect(18,j,2,2,pale)
      rect(5,20,14,1,color)
    }else{
      rect(9,3,6,14,color);rect(6,5,12,8,color);rect(8,12,8,3,color)
      rect(8,6,2,4,pale);rect(9,17,6,2,pale);rect(10,20,4,1,color)
      for(let j of [2,20])rect(j,8,2,1,color)
    }
  }
  return {scene,icon,colors}
})()
