/* Parent REEDBANK defines the actual starting stock, cells and building prices. */
(function(root,build){
  if(typeof module!=="undefined"&&module.exports)module.exports=build(require("../playable/engine.js").spec);
  else root.CraftSamples=build(root.XCamp.spec);
})(globalThis,function(spec){
  "use strict";
  const format="camp-craft/1";
  const items={"苇材":spec.stock[0],"麻绳":spec.stock[1],"空地":spec.cells.length};
  const recipes=Object.entries(spec.cost).map(([k,[wood,rope]])=>{
    items[k]=0;
    return {id:"建"+k,use:{"苇材":wood,"麻绳":rope,"空地":1},give:{[k]:1}};
  });
  const base={format,items,recipes,goal:Object.fromEntries(Object.keys(spec.cost).map(k=>[k,1]))};
  const gate={format,items:{...items,"研究点":1,"灯图":0,"炭芯":0,"潮灯":0},
    recipes:[...recipes,
      {id:"研读灯图",use:{"研究点":1},give:{"灯图":1},limit:1},
      {id:"制炭",need:{"炭窑":1},use:{"苇材":1},give:{"炭芯":2}},
      {id:"装配潮灯",need:{"灯桩":1,"灯图":1},use:{"炭芯":1},give:{"潮灯":1}},
      {id:"改装雾帆",need:{"雾帆":1,"绳桥":1},use:{"麻绳":2},give:{"潮灯":1}}],
    goal:{"潮灯":2}};
  const loop={format,items:{"苇材":2,"火种":0,"热炭":0,"引火绳":0},
    recipes:[{id:"炭床点火",use:{"热炭":1},give:{"火种":2}},
      {id:"引燃炭床",use:{"火种":1,"苇材":1},give:{"热炭":2}},
      {id:"浸炭",use:{"热炭":1},give:{"引火绳":1}}],goal:{"引火绳":2}};
  const opened=JSON.parse(JSON.stringify(loop));
  opened.recipes.push({id:"拾取余火",give:{"火种":1},limit:1});
  const scarce={format,items:{"研究点":0,"灯图":0,"桥图":0,"灯桥":0},
    recipes:[{id:"营地调查",give:{"研究点":1},limit:1},
      {id:"研究灯桩",use:{"研究点":1},give:{"灯图":1},limit:1},
      {id:"研究绳桥",use:{"研究点":1},give:{"桥图":1},limit:1},
      {id:"架灯桥",need:{"灯图":1,"桥图":1},give:{"灯桥":1}}],goal:{"灯桥":1}};
  const missing={format,items:{"苇材":2,"盐晶":0,"反光片":0,"航标":0},
    recipes:[{id:"磨片",use:{"盐晶":2},give:{"反光片":1}},
      {id:"立标",use:{"苇材":2,"反光片":1},give:{"航标":1}}],goal:{"航标":1}};
  return {"潮灯 · 替代路线":gate,"营地 · 原始四配方":base,"火种 · 有入口环":opened,
    "火种 · 无入口环":loop,"灯桥 · 一次性研究点":scarce,"航标 · 缺失来源":missing};
});
