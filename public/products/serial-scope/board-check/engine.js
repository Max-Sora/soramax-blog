'use strict'
function requireData(ok,msg='摘要字段或计数不一致'){if(!ok)throw Error(msg)}
function parseNet(text){
 requireData(new TextEncoder().encode(text).length<=262144,'网表超过 256 KiB')
 requireData(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text),'只支持文本导出')
 const parts=new Set(), nets=new Set(), nodes=new Map()
 function component(ref,loc){
  requireData(ref&&!parts.has(ref),loc+' 位号为空或重复')
  parts.add(ref)
 }
 function connect(name,members,loc){
  requireData(name&&!nets.has(name)&&members.length,loc+' 网名重复、空白或无端点')
  nets.add(name)
  for(const [pin,source] of members){
   requireData(/^[^()[\]\s]+-[^()[\]\s-]+$/u.test(pin)&&!nodes.has(pin),source+' 端点重复或格式无效')
   nodes.set(pin,{pin,net:name,source})
  }
 }
 const xml=text.trimStart().startsWith('<')
 if(xml){
  requireData(!/<!\s*(DOCTYPE|ENTITY)\b/i.test(text),'不支持 DTD 或实体声明')
  const root=new DOMParser().parseFromString(text,'application/xml').documentElement
  const groups=[...root.children].filter(n=>n.tagName==='nets')
  requireData(root.tagName==='export'&&groups.length===1,'需要 KiCad XML 的 export/nets')
  for(const c of root.querySelectorAll(':scope > components > comp'))component(c.getAttribute('ref'),'comp')
  let i=0
  for(const net of groups[0].children){
   const loc='net['+(++i)+']'
   requireData(net.tagName==='net',loc+' 非法网表元素')
   const members=[...net.children].map((n,j)=>{
    const ref=n.getAttribute('ref'),pin=n.getAttribute('pin')
    requireData(n.tagName==='node'&&ref&&pin&&!pin.includes('-'),loc+' 缺少位号或脚号')
    return [ref+'-'+pin,loc+'/node['+(j+1)+']']
   })
   connect(net.getAttribute('name'),members,loc)
  }
 }else{
  let open='',start,fields
  text.split(/\r\n?|\n/).forEach((line,i)=>{
   const s=line.trim(),loc='L'+(i+1)
   if(!s)return
   if(!open){
    requireData(s==='['||s==='(',loc+' 应以独立的 [ 或 ( 开始')
    open=s;start=loc;fields=[]
   }else if(s===']'||s===')'){
    requireData((open==='['?']':')')===s&&fields.length,loc+' 区块为空或括号不匹配')
    if(open==='[')component(fields[0][0],start)
    else connect(fields[0][0],fields.slice(1),start)
    open=''
   }else{
    requireData(s!=='['&&s!=='(',loc+' 不能嵌套区块')
    fields.push([s,loc])
   }
  })
  requireData(!open,start+' 区块未结束')
 }
 requireData(nodes.size,'没有可核对的端点')
 return {nodes,net_count:nets.size,node_count:nodes.size,format:xml?'kicad-xml':'protel'}
}

// The fixed profile's rule order, endpoints and descriptions come from the Python checker.
function reviewNet(text){
 const {nodes,...meta}=parseNet(text)
 const nets=pins=>new Set(pins.map(p=>nodes.get(p)?.net).filter(Boolean))
 const counts={PASS:0,FAIL:0,UNKNOWN:0}
 const rules=LAB.specs.map(({key:id,title:expected,pins})=>{
  const [type,a,b]=id.split('.'), all=nets(pins)
  const evidence=pins.map(p=>nodes.get(p)).filter(Boolean),missing=pins.filter(p=>!nodes.has(p))
  let bad=false
  if(type==='isolate'){
   const left=nets(LAB.profile.mcu[a])
   bad=[...nets(LAB.profile.mcu[b])].some(n=>left.has(n))
  }else if(type==='name')bad=[...all].some(n=>!LAB.profile.rail_names[a].includes(n))
  else if(type==='link'){
   requireData(pins.length===4,'跨接映射异常')
   const actual=nets(pins.slice(0,2)),anchors=nets(pins.slice(2))
   const clash=(i,j)=>nodes.has(pins[i])&&nodes.get(pins[i]).net===nodes.get(pins[j])?.net
   bad=clash(0,1)||clash(2,3)||(anchors.size===2&&[...actual].some(n=>!anchors.has(n)))||
    (actual.size===2&&[...anchors].some(n=>!actual.has(n)))
  }else bad=all.size>1
  const status=bad?'FAIL':missing.length?'UNKNOWN':'PASS'
  counts[status]++
  return {id,expected,status,evidence,missing}
 })
 return {profile:'demo-7',...meta,status:counts.FAIL?'FAIL':counts.UNKNOWN?'UNKNOWN':'PASS',counts,rules}
}

function inspectStats(obj){
 const {schema,basis,status,kicad,inventory:i,crosscheck:c,diagnostics:d}=obj
 requireData(schema===1&&status==='UNKNOWN'&&['local-pcb-import','synthetic'].includes(basis)&&
   typeof kicad==='string'&&(basis==='synthetic'?kicad==='synthetic':/^10\.\d+\.\d+$/.test(kicad)),'需要 demo.py 或 extract.py 生成的汇总')
 function numbers(group,keys){
  const result={}
  for(const k of keys.split(' ')){
   requireData(Number.isSafeInteger(group?.[k])&&group[k]>=0&&group[k]<=1e8)
   result[k]=group[k]
  }
  return result
 }
 const inventory=numbers(i,'footprints pads endpoints merged_same_net_pads unassigned_pads unnumbered_assigned_pads used_nets single_endpoint_nets')
 const crosscheck=numbers(c,'front back pads_smd pads_through_hole outline_segments')
 const diagnostics=numbers(d,'import_errors import_warnings skipped_layer_messages fontconfig_messages other_messages')
 requireData(i.reviewer_xml_roundtrip===true&&c.component_and_pad_counts_agree===true&&d.import_errors===0)
 requireData(i.endpoints>0&&i.footprints>0&&i.pads===i.endpoints+i.merged_same_net_pads+i.unassigned_pads+i.unnumbered_assigned_pads&&
   i.footprints===c.front+c.back&&c.pads_smd+c.pads_through_hole<=i.pads)
 const histogram=i.endpoints_per_net_histogram
 requireData(histogram&&typeof histogram==='object'&&!Array.isArray(histogram))
 let nets=0,total=0
 for(const [size,n] of Object.entries(histogram)){
  requireData(/^[1-9]\d*$/.test(size)&&+size<=i.endpoints&&Number.isSafeInteger(n)&&n>0&&n<=i.used_nets)
  nets+=n;total+=n*Number(size)
 }
 requireData(nets===i.used_nets&&total===i.endpoints&&(histogram['1']||0)===i.single_endpoint_nets)
 requireData((c.dimensions_agree===null&&c.rectangle_mm===null)||(c.outline_segments===4&&c.dimensions_agree===true&&Array.isArray(c.rectangle_mm)&&
  c.rectangle_mm.length===2&&c.rectangle_mm.every(n=>Number.isFinite(n)&&n>0)))
 Object.assign(inventory,{reviewer_xml_roundtrip:true,endpoints_per_net_histogram:histogram})
 Object.assign(crosscheck,{component_and_pad_counts_agree:true,dimensions_agree:c.dimensions_agree,rectangle_mm:c.rectangle_mm})
 return {schema,basis,status,kicad,inventory,crosscheck,diagnostics,missing:LAB.stats.missing}
}
