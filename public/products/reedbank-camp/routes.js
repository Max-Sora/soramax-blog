(function(root){
  const routes={
    normal:[
      ["build","A","A3","雾帆"],["build","B","D3","灯桩"],
      ["link","A"],["retry","A"],["wait",2]
    ],
    conflict:[
      ["build","A","D3","绳桥"],["build","B","A3","雾帆"],
      ["link","A"],["wait",2],["build","A","D3","灯桩"],["wait",1]
    ],
    rollback:[
      ["build","A","A3","雾帆"],["build","B","D3","绳桥"],["wait",3],
      ["link","A"],["wait",3],["restore",30],
      ["build","A","B3","撤销"],["build","B","D2","灯桩"],
      ["build","A","D3","灯桩"],["build","B","C2","炭窑"],
      ["build","A","A1","雾帆"],["build","B","A3","雾帆"],
      ["build","A","B3","雾帆"],["build","B","C3","雾帆"],["wait",1]
    ]
  };
  if(typeof module!=="undefined" && module.exports)module.exports=routes;
  else root.CampRoutes=routes;
})(globalThis);
