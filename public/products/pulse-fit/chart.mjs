import {limit} from './analysis.mjs'

export const percent=p=>p>0 && p<0.0001?'<0.01%':p<1 && p>0.9999?'>99.99%':(100*p).toFixed(2)+'%'
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

// A self-contained numerical plot. Team names and codes stay out of the SVG.
export function chart(r) {
  const {delay,jitter,mode}=r.parameters
  const pad=Math.max(25,Math.ceil(jitter*0.2))
  const a=Math.max(-limit,delay-jitter-pad), b=Math.min(limit,delay+jitter+pad)
  const visible=r.segments.filter(s=>s.hi>=a && s.lo<=b)
  const top=Math.max(...visible.map(s=>s.damage)), bottom=Math.min(...visible.map(s=>s.damage))
  const x=t=>+(40+720*(t-a)/(b+1-a)).toFixed(3)
  const y=v=>+(top===bottom?159:210-102*(v-bottom)/(top-bottom)).toFixed(2)
  const points=visible.map(s=>x(Math.max(a,s.lo))+','+y(s.damage)+' '+x(Math.min(b,s.hi)+1)+','+y(s.damage)).join(' ')
  const tags=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 440" width="800" height="440" role="img" aria-label="整轴偏移伤害与窗内击数概率">',
    '<rect width="800" height="440" rx="18" fill="#162932"/>',
    '<g font-family="system-ui,sans-serif" fill="#f3f9f5" font-size="16">']
  function label(px,py,value,anchor='start',color='#f3f9f5',size=16){
    tags.push(`<text x="${px}" y="${py}" fill="${color}" text-anchor="${anchor}" font-size="${size}">${xml(value)}</text>`)
  }
  label(40,40,'01   整轴同步偏移  /  窗内伤害')
  label(760,40,'中心 '+delay+' ± '+jitter+' ms','end','#89efcd')
  label(40,78,'图内范围  '+bottom+' – '+top,'start','#b6cbd2')
  const l=x(delay-jitter), w=Math.max(1,x(delay+jitter+1)-l)
  tags.push(`<rect x="${l}" y="94" width="${w}" height="130" fill="#244b51"/>
    <path d="M${x(delay)} 94v130" stroke="#ffbb75" stroke-dasharray="5 4"/>
    <polyline points="${points}" stroke="#89efcd" stroke-width="3" fill="none"/>
    <path d="M40 224H760 M40 263H760" stroke="#46606b"/>`)
  label(40,247,a+' ms')
  label(400,247,'色块为抖动范围  ·  虚线为中心','middle','#b6cbd2',14)
  label(760,247,b+' ms','end')
  label(40,298,'02   窗内击数分布  /  '+(mode==='shared'?'同步':'独立')+'抖动')
  const stride=Math.ceil(r.distribution.length/8), bins=[]
  for(let i=0;i<r.distribution.length;i+=stride){
    const group=r.distribution.slice(i,i+stride)
    bins.push({label:group[0].count+(group.length>1?'–'+group.at(-1).count:''),
      p:group.reduce((a,t)=>a+t.probability,0)})
  }
  if(stride>1) label(760,298,'按击数分组','end','#b6cbd2')
  const slot=720/bins.length, max=Math.max(...bins.map(t=>t.p))
  bins.forEach(({label:name,p},i)=>{
    const cx=40+slot*(i+0.5), h=54*p/max, bar=Math.min(144,slot-12)
    tags.push(`<rect x="${cx-bar/2}" y="${393-h}" width="${bar}" height="${h}" rx="3" fill="#89efcd"/>`)
    label(cx,385-h,p===0?'<0.01%':percent(Math.min(1,p)),'middle','#f3f9f5',14)
    label(cx,418,name,'middle','#b6cbd2',14)
  })
  return tags.join('')+'</g></svg>'
}
