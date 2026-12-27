(function(root){
  'use strict';
  const scenarios={
    mixed:{kbps:500,windowUs:10000,nodes:[
      {name:'转速',id:0x123,dlc:4,fill:0x55,periodUs:1000},
      {name:'遥测',id:0x048c005a,extended:true,dlc:8,fill:0xaa,periodUs:1800},
      {name:'制动',id:0x080,dlc:8,fill:0x12,periodUs:3000},
      {name:'心跳',id:0x700,dlc:1,fill:0x05,periodUs:1000,timeoutUs:2200,mute:[3000,7000]}
    ]},
    ide:{kbps:500,windowUs:1000,nodes:[
      {name:'标准远程',id:0x345,remote:true,dlc:4},
      {name:'扩展数据',id:0x0d140001,extended:true,dlc:4,fill:0x55}
    ]},
    suffix:{kbps:250,windowUs:1800,nodes:[
      {name:'模块 A',id:0x12340001,extended:true,dlc:3},
      {name:'模块 B',id:0x12340000,extended:true,dlc:4},
      {name:'模块 C',id:0x12340002,extended:true,dlc:1}
    ]},
    load:{kbps:250,windowUs:3600,nodes:[
      {name:'快周期',id:0x18,dlc:8,periodUs:600,phaseUs:110},
      {name:'长帧',id:0x600,dlc:8,periodUs:1200},
      {name:'状态',id:0x710,dlc:3,periodUs:900,timeoutUs:2000}
    ]}
  };
  if(typeof module==='undefined') root.CanScenarios=scenarios;
  else module.exports=scenarios;
})(globalThis);
