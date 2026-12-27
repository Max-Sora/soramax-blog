globalThis.drawParts=function(view){
  const api=PC07;
  const labels = {fail:"冲突", unknown:"未知", pass:"通过"};
  const coords = {cpu:[82,48], ram:[296,40], board:[296,145], drive:[508,40],
                  gpu:[508,150], chassis:[508,266], psu:[82,260]};
  function svg(tag, attrs, text="") {
    const element = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [k,v] of Object.entries(attrs)) element.setAttribute(k,v);
    element.textContent = text;
    return element;
  }
  function worst(rows) {
    return Object.keys(labels).find(s=>rows.some(row=>row.state===s));
  }
  function drawGraph() {
    const graph = $("graph");
    graph.replaceChildren();
    const edges = new Map();
    for (const rule of view.checks) {
      const to = rule.parts.at(-1);
      for (const from of rule.parts.slice(0,-1)) {
        const key = [from,to].sort().join(":");
        if (!edges.has(key)) edges.set(key,[]);
        edges.get(key).push(rule);
      }
    }
    for (const [pair,rows] of edges) {
      const [a,b] = pair.split(":");
      const path = svg("path",{d:"M"+coords[a]+" L"+coords[b],class:worst(rows)});
      path.append(svg("title",{},rows.map(r=>r.title+" · "+labels[r.state]).join("\n")));
      graph.append(path);
    }
    for (const [key,[x,y]] of Object.entries(coords)) {
      const rows = api.filter(view,"all",key);
      const state = worst(rows);
      const selected = Object.keys(api.roles)[$("part").selectedIndex-1]===key;
      const g = svg("g",{transform:"translate("+x+" "+y+")",class:state+(selected?" selected":""),
                         role:"button",tabindex:0,"aria-pressed":selected,"aria-label":api.roles[key]+" "+labels[state]});
      g.append(svg("rect",{x:-64,y:-29,width:128,height:58,rx:10}),
               svg("text",{"text-anchor":"middle",y:-4},api.roles[key]),
               svg("text",{"text-anchor":"middle",y:16,class:"note"},labels[state]+" · "+rows.length+" 项"));
      function toggle() {
        $("part").selectedIndex=selected?0:Object.keys(api.roles).indexOf(key)+1;
        rules();
      }
      g.addEventListener("click",toggle);
      g.addEventListener("keydown",e=>{
        if (e.key==="Enter" || e.key===" ") {
          e.preventDefault();
          toggle();
          graph.querySelectorAll("g")[Object.keys(coords).indexOf(key)].focus();
        }
      });
      graph.append(g);
    }
  }
  drawGraph();
};
