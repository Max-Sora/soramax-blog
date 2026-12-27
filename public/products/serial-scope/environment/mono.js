// 400 x 300, grayscale depth 1. Device-independent PNG packing of thresholded browser text.
(function(root){
'use strict'
const W=400,H=300
function render(req){
 const canvas=document.createElement('canvas')
 canvas.width=W;canvas.height=H
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H)
 ctx.fillStyle='#000';ctx.fillRect(0,0,W,41)
 const stale=Date.parse(req.now)-Date.parse(req.state.updated_at)>req.stale_minutes*60000
 const date=s=>s.slice(0,16).replace('T',' ')
 ctx.fillStyle='#fff';ctx.font='bold 13px monospace'
 ctx.fillText(stale?'STALE DATA - CHECK SOURCE':'SCHEDULE / FRESH',8,16)
 ctx.fillText(date(req.now)+' UTC +0000',8,34)
 ctx.fillStyle='#000';ctx.fillText('BUILD: '+req.state.status,8,61)
 ctx.font='bold 11px monospace'
 const rows=req.source.events.slice().sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))
 rows.forEach((row,i)=>ctx.fillText(date(row.start_at).slice(5).replace('-','/')+' UTC  '+row.title.slice(0,34),8,85+i*29,384))
 const rgba=ctx.getImageData(0,0,W,H).data,bytes=new Uint8Array(51*H)
 for(let i=0;i<W*H;i++)if(rgba[4*i]>127)bytes[Math.floor(i/W)*51+1+(i%W>>3)]|=128>>(i%8)
 return encode(bytes)
}
function word(x){return [x>>>24,x>>>16&255,x>>>8&255,x&255]}
function chunk(tag,data){
 const bytes=[...new TextEncoder().encode(tag),...data]
 let crc=-1
 for(const x of bytes){
  crc^=x
  for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
 }
 return [...word(data.length),...bytes,...word(~crc)]
}
function encode(bytes){
 // Single uncompressed DEFLATE block, followed by Adler-32.
 const n=bytes.length
 let a=1,b=0
 for(const v of bytes){a=(a+v)%65521;b=(b+a)%65521}
 const z=[120,1,1,n&255,n>>8,255-(n&255),255-(n>>8),...bytes,...word((b<<16)|a)]
 const png=[137,80,78,71,13,10,26,10,...chunk('IHDR',[...word(W),...word(H),1,0,0,0,0]),...chunk('IDAT',z),...chunk('IEND',[])]
 return btoa(String.fromCharCode(...png))
}
root.monoPaper=render
})(globalThis)
