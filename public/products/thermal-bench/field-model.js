// Pure browser data model. No DOM, fetch or external imports.
(function(root){
'use strict';
const boardKeys=['top_C','in1_C','in2_C','bottom_C'];
const roiKeys=['U2_C','L2_C','L3_C','U2_minus_L3_K','L2_minus_L3_K'];
const timeKeys=['time_s','peak_K','mean_K','U1_K','L1_K','R3_K','hot_x_mm','hot_y_mm','max_change_K'];

async function unpack(packet){
  if(typeof DecompressionStream==='undefined') throw Error('需要支持 gzip DecompressionStream 的现代浏览器');
  if(typeof packet!=='string'||packet.length>1000000) throw Error('数据包不可用');
  const binary=Uint8Array.from(atob(packet),c=>c.charCodeAt(0));
  const inflator=new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes=new Uint8Array(await new Response(inflator).arrayBuffer());
  let pos=bytes.indexOf(10);
  if(pos<1||pos>100000) throw Error('无效的数据头');
  const data=JSON.parse(new TextDecoder().decode(bytes.subarray(0,pos++)));
  if(data.schema!==1||data.simulation!==true||data.grids.length!==2) throw Error('不支持的版本');
  const [b,r]=data.grids;
  for(const [grid,expected] of [[b,[236,152,0,0,.25,1e7,...boardKeys]],
      [r,[160,120,18,12.5,.025,1e5,'L3_K',...roiKeys.slice(3)]]]){
    const {nx,ny,x,y,step,scale,keys}=grid;
    if(String([nx,ny,x,y,step,scale,...keys])!==String(expected)) throw Error('网格定义不匹配');
    grid.fields={};
    for(const name of keys){
      const v=new Int32Array(nx*ny);
      for(let i=0;i<v.length;i++){
        let n=0,shift=0,c;
        do{
          if(pos>=bytes.length||shift>28) throw Error('数据截断');
          c=bytes[pos++]; n|=(c&127)<<shift; shift+=7;
        }while(c&128);
        const d=(n>>>1)^-(n&1);
        v[i]=d+(i%nx?v[i-1]:0)+(i>=nx?v[i-nx]:0)-(i>=nx&&i%nx?v[i-nx-1]:0);
      }
      grid.fields[name]=Float64Array.from(v,q=>q/scale);
    }
  }
  if(pos!==bytes.length) throw Error('多余的网格数据');
  const f=r.fields;
  f.L3_C=f.L3_K.map(v=>+(v+data.ambient).toFixed(5));
  f.L2_C=f.L3_C.map((v,i)=>+(v+f.L2_minus_L3_K[i]).toFixed(5));
  // Always read U2 directly, independently of the rounded difference image.
  f.U2_C=f.L3_C.map((_,i)=>{
    const {x,y}=center(r,i);
    return b.fields.top_C[index(b,x,y)];
  });
  return data;
}

function index(g,x,y){
  // Left/top inclusive. Snap tiny decimal round-off at internal boundaries.
  const cell=(v,start,n)=>{
    if(!Number.isFinite(v)||v<start||v>=start+n*g.step) throw RangeError('坐标超出范围');
    return Math.min(n-1,Math.floor((v-start)/g.step+1e-10));
  };
  return cell(x,g.x,g.nx)+g.nx*cell(y,g.y,g.ny);
}
function center(g,i){
  if(!Number.isInteger(i)||i<0||i>=g.nx*g.ny) throw RangeError('网格索引无效');
  return {x:+(g.x+((i%g.nx)+.5)*g.step).toFixed(5),
    y:+(g.y+(Math.floor(i/g.nx)+.5)*g.step).toFixed(5)};
}
function extreme(values,absolute=false){
  let i=0;
  for(let j=1;j<values.length;j++){
    if(absolute?Math.abs(values[j])>Math.abs(values[i]):values[j]>values[i])i=j;
  }
  return i;
}
function slice(g,i,axis){
  center(g,i);
  if(!['x','y'].includes(axis)) throw RangeError('需要 x 或 y');
  const row=Math.floor(i/g.nx),col=i%g.nx;
  return Array.from({length:axis==='x'?g.nx:g.ny},(_,n)=>axis==='x'?row*g.nx+n:n*g.nx+col);
}
function csv(g,indices){
  const keys=g.step===.25?boardKeys:roiKeys;
  const out=['x_mm,y_mm,'+keys.join(',')];
  for(const i of indices??Array.from({length:g.nx*g.ny},(_,j)=>j)){
    const {x,y}=center(g,i);
    out.push([x,y,...keys.map(k=>g.fields[k][i])].join(','));
  }
  return out.join('\r\n')+'\r\n';
}
function timeCSV(rows){
  return [timeKeys,...rows].map(r=>r.join(',')).join('\r\n')+'\r\n';
}
const thermal=['#14284d','#1e527d','#087f91','#27b79c','#bfdb72','#ffda60','#f58040','#b62748'];
const diverging=['#174b96','#4299c5','#f6f3e9','#ef9264','#a82242'];
function palette(colors){
  return colors.map(hex=>[1,3,5].map(j=>parseInt(hex.slice(j,j+2),16)));
}
function pixels(v,low,high,diff=false){
  const ramp=palette(diff?diverging:thermal);
  const rgba=new Uint8ClampedArray(4*v.length);
  for(let i=0;i<v.length;i++){
    const z=Math.max(0,Math.min(1,(v[i]-low)/(high-low)))*(ramp.length-1);
    const k=Math.min(ramp.length-2,Math.floor(z)),t=z-k;
    for(let j=0;j<3;j++) rgba[i*4+j]=ramp[k][j]*(1-t)+ramp[k+1][j]*t;
    rgba[i*4+3]=255;
  }
  return rgba;
}
root.XThermModel=Object.freeze({unpack,index,center,extreme,slice,csv,timeCSV,pixels,
  boardKeys,roiKeys,thermal,diverging});
})(globalThis);
