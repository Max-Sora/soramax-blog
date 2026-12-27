"use strict";
{
  const original={seed:42,links:null,orders:null};
  const sample={seed:915,links:[["B",4,19],["A",23,50]],orders:null};
  // Keep example links downloadable even on file:// and with the network disabled.
  const legacy='{"format": "reedbank-cursor/1", "seed": 42, "index": 10, "filter": "", "speed": "220"}';
  for(const [file,text] of [["scenario.json",JSON.stringify(sample)+"\n"],["bookmark.json",legacy]]){
    document.querySelector('a[download="'+file+'"]').href=URL.createObjectURL(new Blob([text],{type:"application/json"}));
  }
  let current,version=0;
  function notice(message,error=false){
    $("notice").textContent=message;$("notice").dataset.error=String(error);
  }
  function editable(){
    const seed=$("seed").value.trim();
    if(!/^\d{1,10}$/.test(seed))throw Error("种子应为 0 到 4294967295 的整数");
    function read(id,label){
      try{return JSON.parse($(id).value)}catch{throw Error(label+"的 JSON 语法有误，请使用英文双引号")}
    }
    return {seed:Number(seed),links:read("links","断连"),orders:read("orders","指令")};
  }
  function mark(){
    return {format:"reedbank-cursor/2",input:current,view:{index:pos,filter:$("filter").value,speed:$("speed").value}};
  }
  function dirty(value){
    $("save").disabled=$("export").disabled=value;
  }
  function install(data,message){
    const {input,trace,view}=ReedRelay.open(data);
    current=input;
    $("seed").value=input.seed;
    $("links").value=JSON.stringify(input.links);
    $("orders").value=JSON.stringify(input.orders);
    $("custom").open=input.orders!==null;
    mount(trace,view);
    dirty(false);notice(message+" · 已核对 "+frames.length+" 个事件");
  }
  function change(fn){
    version++;
    try{install(fn(),"复算通过")}catch(err){dirty(true);notice(err.message+"。下方保留上次结果。",true)}
  }
  for(const id of ["seed","links","orders"]){
    $(id).oninput=()=>{version++;stop();dirty(true);notice("输入待复算，下方保留上次结果。")};
    if(id!=="orders")$(id).onkeydown=e=>{if(e.key==="Enter")$("run").click()};
  }
  $("run").onclick=()=>change(editable);
  $("sample").onclick=()=>change(()=>sample);
  $("reset").onclick=()=>change(()=>original);
  function save(full){
    const data=mark();
    if(full){data.format="reedbank-replay/1";data.trace=d}
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
    a.download="reedbank-"+(full?"replay":"cursor")+"-"+current.seed+".json";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }
  $("export").onclick=()=>save(true);
  $("save").onclick=()=>save(false);
  $("load").onclick=()=>$("file").click();
  $("file").onchange=async e=>{
    const f=e.target.files[0];e.target.value="";
    if(!f)return;
    const ticket=++version;stop();
    try{
      if(f.size>1048576)throw Error("文件超过 1 MiB");
      const text=await f.text();
      if(ticket!==version)return;
      install(JSON.parse(text.replace(/^\uFEFF/,"")),"导入复算通过");
      $("keep").dispatchEvent(new Event("change"));
    }catch(err){
      if(ticket===version)notice("导入失败 · "+(err instanceof SyntaxError?"JSON 语法有误":err.message)+"。保留当前回放。",true);
    }
  };
  install(original,"复算通过");
  remember("trace",mark,m=>install(m,"已恢复"));
}
