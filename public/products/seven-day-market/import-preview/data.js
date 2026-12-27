;(function(root){
  'use strict'
  const common={simulation:true,mc:'1.20.1',loader:'Forge 47.4.18',java:17,format:'mrpack'}
  const upgrade={...common,model:'upgrade',id:'orchard',name:'模拟果园',version:'2.0',java:21,
    fullBytes:23552,downloadBytes:16384,savedBytes:7168}
  const data={
    catalog:[
      {...common,model:'archive',id:'grove',name:'青苔谷',version:'1.2',memoryGiB:6,archiveBytes:402653184},
      {...common,model:'archive',id:'harbor',name:'云杉港',version:'2.1',loader:'Forge 47.4.10',
        format:'zip',memoryGiB:7,archiveBytes:201326592}
    ],
    simulations:{
      ready:{...upgrade,conflicts:0,preserved:3,errors:[]},
      blocked:{...upgrade,conflicts:2,preserved:1,errors:['conflict','missing','version']}
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=data
  else root.ImportPreviewData=data
})(globalThis)
