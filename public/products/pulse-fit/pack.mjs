import {portable} from './portable.mjs'
// Uncompressed ZIP for the three small UTF-8 course files.
function crc(bytes){
 let c=-1
 for(const v of bytes){c^=v;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0)}
 return ~c>>>0
}
const u16=n=>[n&255,(n>>>8)&255],u32=n=>[...u16(n),...u16(n>>>16)]
export function pack(course,code){
 const enc=new TextEncoder(),local=[],catalog=[]
 let offset=0,size=0
 for(const [name,text] of Object.entries({'index.html':portable(course.document),'course.json':JSON.stringify(course,null,2),'example-code.txt':code})){
   const key=enc.encode(name),data=enc.encode(text)
   const base=[20,0,0,8,0,0,0,0,33,0,...u32(crc(data)),...u32(data.length),...u32(data.length),...u16(key.length),0,0]
   const header=Uint8Array.from([80,75,3,4,...base,...key])
   const entry=Uint8Array.from([80,75,1,2,20,0,...base,...Array(10).fill(0),...u32(offset),...key])
   local.push(header,data);catalog.push(entry)
   offset+=header.length+data.length;size+=entry.length
 }
 const end=Uint8Array.from([80,75,5,6,0,0,0,0,3,0,3,0,...u32(size),...u32(offset),0,0])
 return new Blob([...local,...catalog,end],{type:'application/zip'})
}
