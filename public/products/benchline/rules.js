/* Same dependency-free API for classic file:// scripts and Node. */
(function (root) {
  "use strict";
  const roles = {
    board:"主板", cpu:"处理器", ram:"内存", gpu:"显卡",
    chassis:"机箱", drive:"存储", psu:"电源"
  };
  const keys = Object.keys(roles);
  const socket = ["S1","S2","S3"], memory = ["DDR4","DDR5"];
  const slot = ["X8","X16"], port = ["M2","SATA"];
  // Arrays are closed vocabularies. Numbers are minimum integer values.
  const fields = {
    board:{socket, memory, maxRamGb:1, slot, port, lanes:1, reserveW:0},
    cpu:{socket, memory, watts:1},
    ram:{memory, gb:1},
    gpu:{slot, lengthMm:1, lanes:1, watts:1, cable8:0, cable16:0},
    chassis:{clearanceMm:1},
    drive:{port, lanes:0},
    psu:{watts:1, cable8:0, cable16:0}
  };
  const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const num = (v, min) => Number.isSafeInteger(v) && v >= min && v <= 1e7 ? v : null;
  const part = (role, data) => Object.fromEntries(Object.entries(fields[role]).map(([name, type]) => {
    const v = data?.[name];
    return [name, Array.isArray(type) ? (type.includes(v) ? v : null) : num(v, type)];
  }));

  function normalize(input) {
    if (!object(input)) throw Error("请输入 JSON 对象");
    let pc = input;
    let source = "BOM";
    if (Object.hasOwn(input,"inspections")) {
      if (!Array.isArray(input.inspections) || !object(input.inspections.at(-1)?.pc))
        throw Error("交接包末轮缺少 pc");
      pc = input.inspections.at(-1).pc;
      source = "REVIEW";
    } else if (!Object.hasOwn(input,"bom") || object(input.hardware) || Array.isArray(input.disks)) {
      if (!object(input.hardware) && !Array.isArray(input.disks) && !object(input.benchmarks))
        throw Error("需要 BOM、PC01 或交接包");
      source = "PC01";
    }
    const raw = input.bom ?? pc.bom ?? {}, pool = input.options ?? pc.options ?? {};
    if (!object(raw) || !object(pool)) throw Error("bom 与 options 须为对象");
    const bom = {}, options = {};
    for (const k of keys) {
      const list = pool[k] ?? [];
      if (!Array.isArray(list) || list.length > 4 || !list.every(object))
        throw Error("每类须为最多四件的候选数组");
      bom[k] = part(k, raw[k]);
      options[k] = list.map(v => part(k,v));
    }
    const imported = {source};
    if (source !== "BOM") {
      const ram = num(pc.hardware?.ram_gb,1);
      const disks = Array.isArray(pc.disks) ? pc.disks : [];
      const sizes = disks.map(d => num(d?.capacity_gb,1));
      imported.diskCount = disks.length || null;
      imported.totalGb = sizes.length && sizes.every(v => v !== null) ? sizes.reduce((a,b)=>a+b,0) : null;
      imported.ramGb = ram;
      imported.ramConflict = ram !== null && bom.ram.gb !== null && ram !== bom.ram.gb;
      if (ram !== null) bom.ram.gb = imported.ramConflict ? null : ram;
    }
    return {bom,options,imported};
  }

  const eq = (a,b) => a === b;
  const le = (a,b) => a <= b;
  const rules = [
    ["R01","处理器接口","cpu.socket = board.socket",eq],
    ["R02","内存代际 · 主板","ram.memory = board.memory",eq],
    ["R03","内存代际 · 处理器","ram.memory = cpu.memory",eq],
    ["R04","内存容量","ram.gb <= board.maxRamGb",le],
    ["R05","显卡接口","gpu.slot = board.slot",eq],
    ["R06","存储接口","drive.port = board.port",eq],
    ["R07","显卡净空","gpu.lengthMm <= chassis.clearanceMm",le],
    ["R08","共享通道","gpu.lanes + drive.lanes <= board.lanes",(a,b,c)=>a+b<=c],
    ["R09","独立 8 针线","gpu.cable8 <= psu.cable8",le],
    ["R10","独立 16 针线","gpu.cable16 <= psu.cable16",le],
    ["R11","供电总量","cpu.watts + gpu.watts + board.reserveW <= psu.watts",(a,b,c,d)=>a+b+c<=d]
  ].map(([id,title,formula,test]) => {
    const refs = formula.match(/\w+\.\w+/g).map(s=>s.split("."));
    return {id,title,formula,test,refs,parts:[...new Set(refs.map(([k])=>k))]};
  });

  const values = (r, parts) => r.refs.map(([k,f])=>parts[k][f]);
  function status(rule, nums) {
    if (nums.includes(null)) return "unknown";
    return rule.test(...nums) ? "pass" : "fail";
  }
  function audit(data, picks = {}) {
    const parts = {};
    for (const k of keys) {
      const n = picks[k] ?? 0;
      if (!Number.isInteger(n) || n < 0 || n > data.options[k].length)
        throw Error("候选编号越界");
      parts[k] = n ? data.options[k][n-1] : data.bom[k];
    }
    const checks = rules.map(r=>{
      const nums = values(r,parts);
      const evidence = r.refs.map(([k,f],i)=>{
        let path = picks[k] ? "options."+k+"["+(picks[k]-1)+"]."+f : "bom."+k+"."+f;
        if (!picks[k] && k==="ram" && f==="gb" && data.imported.ramGb != null) {
          path = (data.imported.source==="REVIEW" ? "inspections[-1].pc." : "") + "hardware.ram_gb";
          if (data.imported.ramConflict) path += " ≠ bom.ram.gb";
        }
        return {path, value:nums[i]};
      });
      return {id:r.id,title:r.title,formula:r.formula,parts:r.parts.slice(),state:status(r,nums),evidence};
    });
    const counts = {pass:0, fail:0, unknown:0};
    checks.forEach(c=>counts[c.state]++);
    return {state:counts.fail ? "fail" : counts.unknown ? "unknown" : "pass",counts,checks};
  }

  function solve(data) {
    // Each role is assigned once. Once a constraint's final role is assigned,
    // later choices cannot repair it. Reject both failed and unknown branches.
    const ends = keys.map((_,i)=>rules.filter(r=>Math.max(...r.parts.map(k=>keys.indexOf(k)))===i));
    const chosen = {}, parts = {};
    let minimum = Infinity, count = 0, plans = [];
    function visit(i, cost) {
      if (cost > minimum) return;
      if (i === keys.length) {
        if (cost < minimum) {
          minimum = cost;
          count = 0;
          plans = [];
        }
        count++;
        if (plans.length < 50) plans.push({...chosen});
        return;
      }
      const k = keys[i];
      for (let n=0; n<=data.options[k].length; n++) {
        const next = cost + (n ? 1 : 0);
        if (next > minimum) continue;
        parts[k] = n ? data.options[k][n-1] : data.bom[k];
        if (!ends[i].every(r=>status(r,values(r,parts))==="pass")) continue;
        if (n) chosen[k] = n;
        visit(i+1,next);
        delete chosen[k];
      }
    }
    visit(0,0);
    return {minimum:count ? minimum : null,count,plans};
  }

  function analyze(input) {
    const data = normalize(input);
    return {schema:1, ...data, baseline:audit(data), solution:solve(data)};
  }
  function preview(result, index) {
    if (!Number.isInteger(index) || !result.solution.plans[index]) throw Error("无此方案");
    return audit(result,result.solution.plans[index]);
  }
  function filter(view, state="all", role="all") {
    return view.checks.filter(r=>(state==="all" || state===r.state) && (role==="all" || r.parts.includes(role)));
  }
  const api = {roles,analyze,preview,filter};
  if (typeof module!=="undefined" && module.exports) module.exports=api;
  else root.PC07=api;
})(globalThis);
