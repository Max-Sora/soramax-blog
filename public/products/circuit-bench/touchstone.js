'use strict'
globalThis.Touchstone=(()=>{
 function requireOK(ok,reason){if(!ok) throw Error(reason)}
 const one=[1,0], zero=[0,0]
 const add=([a,b],[c,d])=>[a+c,b+d]
 const sub=([a,b],[c,d])=>[a-c,b-d]
 const mul=([a,b],[c,d])=>[a*c-b*d,a*d+b*c]
 function div([a,b],[c,d]){
   const k=c*c+d*d
   requireOK(k>0 && Number.isFinite(k),'复数除法异常')
   return [(a*c+b*d)/k,(b*c-a*d)/k]
 }
 const rl=z=>-20*Math.log10(Math.hypot(...z))
 const impedance=g=>mul([50,0],div(add(one,g),sub(one,g)))
 // Same normalized ABCD orientation and S11,S12,S21,S22 order as tolerance/main.py.
 function network(z,y,r){
   const b=add(z,[r/50,0]), d=add(one,mul(b,y))
   const den=add(add(one,b),add(y,d))
   const through=div([2,0],den)
   return [div(sub(add(one,b),add(y,d)),den),through,through,div(sub(add(b,d),add(one,y)),den)]
 }
 function join([a,b,c,d],[e,f,g,h]){
   const den=sub(one,mul(d,e))
   return [add(a,div(mul(mul(b,e),c),den)),div(mul(b,f),den),div(mul(c,g),den),add(h,div(mul(mul(g,d),f),den))]
 }

 // Complex network helpers above are shared with the archived Smith replay.
 const header='# MHz S MA R 50'
 const keys=['MHz','S11mag','S11deg','S21mag','S21deg','S12mag','S12deg','S22mag','S22deg']
 const example=header+'\n'+[
 '1700 .60 -120 2.8 91 .04 34 .38 -61',
 '1750 .58 -126 2.7 88 .04 31 .36 -64',
 '1800 .56 -132 2.6 85 .04 28 .34 -67',
 '1850 .54 -138 2.5 82 .04 25 .32 -70',
 '1900 .52 -144 2.4 79 .04 22 .30 -73',
 '1950 .50 -150 2.3 76 .04 19 .28 -76',
 '2000 .48 -156 2.2 73 .04 16 .26 -79'
 ].join('\n')+'\n'
 function parse(text){
   requireOK(typeof text==='string'&&new TextEncoder().encode(text).length<=65536,'S2P 限 64 KiB')
   let headerSeen=false
   const rows=[]
   for(const [index,line] of text.split(/\r\n?|\n/).entries()){
     const s=line.split('!')[0].trim(),loc='S2P 第 '+(index+1)+' 行 · '
     if(!s)continue
     if(s.startsWith('#')){
       requireOK(!headerSeen&&/^#\s*MHz\s+S\s+MA\s+R\s+50(?:\.0+)?$/i.test(s),loc+'需要唯一的 '+header)
       headerSeen=true
       continue
     }
     requireOK(headerSeen,loc+'缺少单位与格式 '+header)
     const tokens=s.split(/\s+/)
     requireOK(tokens.length===9,loc+'每行需要频率与四对幅角，共 9 列')
     const row=tokens.map(t=>{
       const n=Number(t)
       requireOK(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)&&Number.isFinite(n)&&
         !(n===0&&/[1-9]/.test(t.split(/[eE]/)[0])),loc+'数值无效')
       return n
     })
     requireOK(refs.grid.includes(row[0]),loc+'频率不在原 MHz 网格内')
     requireOK(!rows.length||row[0]>rows.at(-1)[0],loc+'频率必须严格递增且不重复')
     for(let k=1;k<9;k+=2)requireOK(row[k]>=0,loc+'线性幅度不可为负')
     rows.push(row)
   }
   requireOK(rows.length>0,'S2P 缺少有效频点')
   return rows
 }
 function matrix(row){
   function polar(i){
     const t=(row[i+1]%360)*Math.PI/180
     return [row[i]*Math.cos(t),row[i]*Math.sin(t)]
   }
   // Touchstone uses 11,21,12,22 while join uses 11,12,21,22.
   return [polar(1),polar(5),polar(3),polar(7)]
 }
 function cascade(device,f,corner,base){
   const [ci,li,lo,dr]=corner.map(x=>1+x/100)
   const a=base[0]/ci,b=base[1]/li,c=base[2]*lo,R=base[3]*dr,h=f/1900
   const left=network([Math.abs(a)/120,a/h],[Math.abs(b)/45,b/h],R)
   const right=network([c/45,c*h],zero,R)
   return [join(join(left,device),right),left,right]
 }
 function evaluate(row,corner){
   const [result]=cascade(matrix(row),row[0],corner,[-0.5776948932555184,-1.551217768926855,1.2176813125314039,4])
   const loss=[rl(result[0]),rl(result[3])]
   requireOK(result.flat().every(Number.isFinite)&&loss.every(Number.isFinite),row[0]+' MHz 匹配奇异或回损不是有限值')
   return loss
 }
 const serialize=rows=>header+'\n'+rows.map(row=>row.join(' ')).join('\n')+'\n'
 function solve(text){
   const rows=parse(text)
   const grid=rows.map(r=>r[0])
   const rf=refs.cases.map(c=>rows.map(r=>evaluate(r,c)))
   return {rows,grid,rf}
 }
 function sweep(model){
   return ['Cin_pct,Lin_pct,Lout_pct,R_pct,MHz,RL_in_dB,RL_out_dB',
    ...refs.cases.flatMap((c,i)=>model.grid.map((f,j)=>[...c,f,...model.rf[i][j]].join(',')))].join('\r\n')
 }
 return {matrix,cascade,rl,mul,sub,keys,example,parse,solve,serialize,sweep,evaluate}
})()
