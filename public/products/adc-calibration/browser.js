(() => {
  // dist/bench-core.mjs
  var groups = ["A-1", "B-1", "B-2", "C-1"];
  var loads = [0.1, 0.5, 1];
  var columns = "run_id sample_id vin_V vout_V iout_A time_s source dut method attempt instrument range_V point unit calibration status".split(" ");
  function need(condition, msg) {
    if (!condition) throw Error(msg);
  }
  function number(s) {
    need((typeof s === "number" || typeof s === "string" && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s.trim())) && Number.isFinite(+s), "\u8BF7\u8F93\u5165\u6709\u9650\u6570\u503C\uFF0C\u4E0D\u80FD\u7559\u7A7A");
    return +s;
  }
  var mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  var delta = (a, b) => +((a - b) * 1e3).toFixed(9);
  function calibrate(cal) {
    need(cal.length === 6 && cal.every((x2) => Number.isFinite(x2) && Math.abs(x2) <= 10), "\u6821\u51C6\u7535\u538B\u987B\u5728 \xB110 V \u5185");
    const [x, y, u, v, h, k] = cal;
    need(x < h && h < u && y < v, "\u9700\u8981\u9012\u589E\u7684\u4E24\u70B9\u8BAD\u7EC3\u503C\uFF0C\u76F2\u68C0\u53C2\u8003\u987B\u5728\u4E24\u70B9\u4E4B\u95F4");
    const gain = (v - y) / (u - x), offset = y - gain * x;
    need(Number.isFinite(gain) && gain > 0 && Number.isFinite(offset), "\u8BAD\u7EC3\u70B9\u9000\u5316");
    const points = [0, 2, 4].map((i) => {
      const ref = cal[i], raw = cal[i + 1], corrected = (raw - offset) / gain;
      need(Number.isFinite(corrected * 1e3), "\u6821\u6B63\u6EA2\u51FA");
      return { ref, raw, corrected, before: delta(raw, ref), after: delta(corrected, ref) };
    });
    return { gain, offset, points };
  }
  function agreement(pairs) {
    need(pairs.length >= 2, "\u7F3A\u5C11\u914D\u5BF9");
    const diffs = pairs.map((p) => delta(p.adc, p.dmm)), bias = mean(diffs);
    const sd = Math.sqrt(diffs.reduce((s, v) => s + (v - bias) ** 2, 0) / (diffs.length - 1));
    const centered = (k) => {
      const a = pairs.map((p) => p[k]), m = mean(a);
      return a.map((x2) => x2 === a[0] && a.every((v) => v === x2) ? 0 : x2 - m);
    };
    const x = centered("dmm"), y = centered("adc");
    const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    const den = Math.sqrt(dot(x, x) * dot(y, y));
    return { diffs, bias, low: bias - 1.96 * sd, high: bias + 1.96 * sd, r: den ? Math.min(1, Math.max(-1, dot(x, y) / den)) : null, flag: Math.abs(bias) > 5 };
  }
  function validatePairs(pairs) {
    need(pairs.length === 60, "\u9700 60 \u5BF9");
    pairs.forEach(({ time, dmm, adc }, i) => {
      need(Number.isFinite(time) && time >= 30 && (i % 5 === 0 || time > pairs[i - 1].time), "\u65F6\u6807\u987B\u4ECE 30 \u79D2\u8D77\uFF0C\u7EC4\u5185\u4E25\u683C\u9012\u589E");
      need([dmm, adc].every((x) => Number.isFinite(x) && Math.abs(x) <= 10), "\u7535\u538B\u8D85\u51FA \xB110 V \u91CF\u7A0B");
    });
    need(Math.min(...pairs.slice(30, 45).map((p) => p.time)) > Math.max(...pairs.slice(15, 30).map((p) => p.time)), "B \u590D\u6D4B\u65F6\u5E8F\u9519\u8BEF");
  }
  function simulate(s) {
    const voltage = (x) => Number.isInteger(x) ? x.toFixed(1) : String(x);
    validatePairs(s.pairs);
    const fit2 = calibrate(s.cal);
    const { timeout, retries, delay, group } = s;
    need(Number.isInteger(group) && groups[group] && Number.isInteger(timeout) && timeout >= 1 && timeout <= 1e4 && Number.isInteger(delay) && delay >= 0 && delay <= 1e4 && Number.isInteger(retries) && retries >= 0 && retries <= 10, "\u7EC4\u3001\u65F6\u9650\u3001\u5EF6\u65F6\u6216\u91CD\u8BD5\u6B21\u6570\u8D8A\u754C");
    const events = [], readings = [], missing = [];
    s.pairs.forEach(({ time, dmm, adc }, i) => {
      const [dut, attempt] = groups[Math.floor(i / 15)].split("-"), j = Math.floor(i / 5) % 3;
      const run = dut + "-" + attempt + "-" + (j + 1), sid = i % 5 + 1;
      let ok = false;
      for (let k = 1; k <= retries + 1; k++) {
        const n = events.length + 1;
        ok = (n === 3 ? delay : 1) <= timeout;
        events.push([n, run, sid, "DMM", attempt, k, "MEAS:VOLT:DC?", timeout, ok ? "OK" : "TIMEOUT", ok ? voltage(dmm) : ""]);
        if (ok) break;
      }
      if (!ok) missing.push(i);
      for (const method of ok ? ["DMM", "ADC"] : ["ADC"]) {
        readings.push([run, sid, "12.0", voltage(method === "DMM" ? dmm : adc), loads[j].toFixed(1), time, "synthetic", dut, method, attempt, "MOCK-" + method, "10.0", "LOAD", "V", "UNTRIMMED", "OK"]);
      }
    });
    need([0, 1].includes(s.resume), "\u8865\u91C7\u6807\u5FD7\u9519\u8BEF");
    if (s.resume) {
      need(missing.length === 1, "\u6CA1\u6709\u53EF\u8865\u91C7\u7684\u69FD\u4F4D");
      const i = missing.pop(), prev = events[2], v = voltage(s.pairs[i].dmm);
      events.push([events.length + 1, ...prev.slice(1, 5), 1, ...prev.slice(6, 8), "OK", v]);
      const row = readings[2 * i].slice();
      row[3] = v;
      row[8] = "DMM";
      row[10] = "MOCK-DMM";
      readings.splice(2 * i, 0, row);
    }
    const panels = groups.map((_, i) => {
      if (missing.some((n) => Math.floor(n / 15) === i)) return null;
      const rows = s.pairs.slice(i * 15, i * 15 + 15);
      return { ...agreement(rows), byLoad: loads.map((_2, j) => agreement(rows.slice(j * 5, j * 5 + 5))) };
    });
    return { fit: fit2, panels, events, missing, readings };
  }
  function settings(s) {
    const fields2 = { group: [s.group, "1"], timeout: [s.timeout, "ms"], retries: [s.retries, "1"], delay: [s.delay, "ms"], resume: [s.resume, "1"] };
    s.cal.forEach((v, i) => fields2["cal." + i] = [v, "V"]);
    s.pairs.forEach((p, i) => {
      for (const k of ["time", "adc", "dmm"]) fields2[k + "." + i] = [p[k], k === "time" ? "s" : "V"];
    });
    return fields2;
  }
  function hydrate(base2, fields2) {
    const s = structuredClone(base2);
    for (const [k, v] of Object.entries(fields2)) {
      const [key, i] = k.split(".");
      if (i === void 0) s[key] = v;
      else if (key === "cal") s.cal[i] = v;
      else s.pairs[i][key] = v;
    }
    simulate(s);
    return s;
  }

  // dist/bench-ee.mjs
  function ensure(ok, msg) {
    if (!ok) throw Error(msg);
  }
  var size = (v) => new TextEncoder().encode(v).length;
  function checkProject(p) {
    const safe = (s) => typeof s === "string" && s.trim().length > 0 && !/[\\\x00-\x1f@]|(?:^|[.:/])\/|(?:serial|device)[-_ ]?id/i.test(s);
    ensure(p?.schema === "ee-project/1" && safe(p.projectId) && Array.isArray(p.records) && p.records.length <= 5e3, "\u5DE5\u7A0B\u683C\u5F0F\u6216\u6570\u91CF\u9519\u8BEF");
    const ids = /* @__PURE__ */ new Set();
    for (const r of p.records) {
      ensure(r && [r.id, r.unit, r.source, r.kind].every(safe) && Number.isFinite(r.value) && !r.source.includes("/"), "\u8BB0\u5F55\u7F3A\u5B57\u6BB5\u3001\u5355\u4F4D\u3001\u6709\u9650\u503C\u6216\u542B\u8DEF\u5F84\u6807\u8BC6");
      ensure(!ids.has(r.id), "\u8BB0\u5F55 ID \u91CD\u590D");
      ids.add(r.id);
    }
    ensure(size(JSON.stringify(p)) <= 1048576, "\u5DE5\u7A0B\u8D85\u8FC7 1 MiB");
    return p;
  }
  function saveText(name, value, type = "application/json") {
    const url = URL.createObjectURL(new Blob([value], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // dist/example.mjs
  var bench = { "group": 0, "timeout": 100, "retries": 1, "delay": 1, "resume": 0, "pairs": [{ "time": 31, "dmm": 5.0316, "adc": 5.0436 }, { "time": 32, "dmm": 5.0325, "adc": 5.0445 }, { "time": 33, "dmm": 5.0319, "adc": 5.0439 }, { "time": 34, "dmm": 5.0324, "adc": 5.0444 }, { "time": 35, "dmm": 5.0329, "adc": 5.0449 }, { "time": 51, "dmm": 5.0001, "adc": 5.0121 }, { "time": 52, "dmm": 4.9995, "adc": 5.0115 }, { "time": 53, "dmm": 4.9991, "adc": 5.0111 }, { "time": 54, "dmm": 5.0004, "adc": 5.0124 }, { "time": 55, "dmm": 4.9994, "adc": 5.0114 }, { "time": 71, "dmm": 4.9604, "adc": 4.9724 }, { "time": 72, "dmm": 4.9603, "adc": 4.9723 }, { "time": 73, "dmm": 4.9596, "adc": 4.9716 }, { "time": 74, "dmm": 4.9599, "adc": 4.9719 }, { "time": 75, "dmm": 4.9596, "adc": 4.9716 }, { "time": 31, "dmm": 5.0322, "adc": 5.033 }, { "time": 32, "dmm": 5.0322, "adc": 5.0329 }, { "time": 33, "dmm": 5.0329, "adc": 5.0333 }, { "time": 34, "dmm": 5.0322, "adc": 5.0326 }, { "time": 35, "dmm": 5.0328, "adc": 5.0334 }, { "time": 51, "dmm": 5.0006, "adc": 5.001 }, { "time": 52, "dmm": 4.9999, "adc": 5.0002 }, { "time": 53, "dmm": 4.9998, "adc": 5.0004 }, { "time": 54, "dmm": 5.0004, "adc": 5.0012 }, { "time": 55, "dmm": 4.9994, "adc": 5.0001 }, { "time": 71, "dmm": 4.9608, "adc": 4.9616 }, { "time": 72, "dmm": 4.96, "adc": 4.9608 }, { "time": 73, "dmm": 4.96, "adc": 4.81 }, { "time": 74, "dmm": 4.9597, "adc": 4.9602 }, { "time": 75, "dmm": 4.9598, "adc": 4.9599 }, { "time": 131, "dmm": 5.0323, "adc": 5.0327 }, { "time": 132, "dmm": 5.0312, "adc": 5.0317 }, { "time": 133, "dmm": 5.0317, "adc": 5.0325 }, { "time": 134, "dmm": 5.032, "adc": 5.0326 }, { "time": 135, "dmm": 5.0312, "adc": 5.0318 }, { "time": 151, "dmm": 4.9987, "adc": 4.9992 }, { "time": 152, "dmm": 5.0009, "adc": 5.001 }, { "time": 153, "dmm": 4.9999, "adc": 5.0002 }, { "time": 154, "dmm": 4.9997, "adc": 5.0004 }, { "time": 155, "dmm": 4.9995, "adc": 5.0001 }, { "time": 171, "dmm": 4.9608, "adc": 4.9613 }, { "time": 172, "dmm": 4.96, "adc": 4.9606 }, { "time": 173, "dmm": 4.9599, "adc": 4.9606 }, { "time": 174, "dmm": 4.9599, "adc": 4.9604 }, { "time": 175, "dmm": 4.9589, "adc": 4.9595 }, { "time": 31, "dmm": 5.032, "adc": 5.0322 }, { "time": 32, "dmm": 5.0316, "adc": 5.0321 }, { "time": 33, "dmm": 5.0326, "adc": 5.0331 }, { "time": 34, "dmm": 5.032, "adc": 5.0326 }, { "time": 35, "dmm": 5.0328, "adc": 5.0333 }, { "time": 51, "dmm": 5.0001, "adc": 5.0006 }, { "time": 52, "dmm": 5, "adc": 5.0004 }, { "time": 53, "dmm": 4.9992, "adc": 4.9996 }, { "time": 54, "dmm": 5.0006, "adc": 5.0014 }, { "time": 55, "dmm": 4.999, "adc": 4.9993 }, { "time": 71, "dmm": 4.851, "adc": 4.8516 }, { "time": 72, "dmm": 4.851, "adc": 4.8513 }, { "time": 73, "dmm": 4.851, "adc": 4.8514 }, { "time": 74, "dmm": 4.851, "adc": 4.8514 }, { "time": 75, "dmm": 4.851, "adc": 4.8517 }], "cal": [4.8, 4.8116, 5.2, 5.2124, 5, 5.0122] };

  // dist/drift.mjs
  var header = "role,time_s,reference_V,adc_V";
  var demo = header + `
fit,0,4.8,4.806
fit,10,5.2,5.2072
holdout,25,4.95,4.9593
fit,40,4.85,4.8608
holdout,50,5,5.0118
fit,60,5.15,5.1632
holdout,75,5.05,5.0651
fit,90,4.8,4.8168
fit,100,5.2,5.218`;
  var keys = (o, fields2) => o && Object.keys(o).sort().join(" ") === [...fields2].sort().join(" ");
  var bytes = (s) => new TextEncoder().encode(s).length;
  function csv(rows) {
    return [header, ...rows.map((r) => [r.role, r.time, r.dmm, r.adc].join(","))].join("\n");
  }
  function parse(text2) {
    need(bytes(text2) <= 1048576, "Maximum file size is 1 MiB.");
    const [h, ...lines] = text2.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    need(h === header, "Expected " + header);
    return lines.map((s, i) => {
      const row = s.split(",").map((x) => x.trim());
      need(row.length === 4, "Check column count on line " + (i + 2));
      try {
        return { role: row[0], time: number(row[1]), dmm: number(row[2]), adc: number(row[3]) };
      } catch {
        throw Error("Expected decimal numbers on line " + (i + 2));
      }
    });
  }
  function metrics(rows) {
    const { bias, diffs } = agreement(rows);
    return { bias, rmse: Math.sqrt(diffs.reduce((a, x) => a + x * x, 0) / rows.length), peak: Math.max(...diffs.map(Math.abs)) };
  }
  function fit(rows) {
    need(Array.isArray(rows) && rows.length <= 1e3, "Use at most 1,000 rows.");
    let last = -1;
    for (const [i, r] of rows.entries()) {
      need(keys(r, ["role", "time", "dmm", "adc"]) && ["fit", "holdout"].includes(r.role), "Use fit or holdout on row " + (i + 1));
      need([r.time, r.adc, r.dmm].every(Number.isFinite) && r.time >= 0 && r.time <= 1e9 && r.time > last, "Seconds must increase strictly from a nonnegative time. Check row " + (i + 1));
      need(Math.max(Math.abs(r.adc), Math.abs(r.dmm)) <= 10, "Input exceeds \xB110 V on row " + (i + 1));
      last = r.time;
    }
    const train = rows.filter((r) => r.role === "fit"), test = rows.filter((r) => r.role === "holdout");
    need(train.length >= 3 && test.length >= 2, "Mark at least 3 fit and 2 holdout rows.");
    const ranges = {}, labels = { time: "time (s)", dmm: "reference (V)", adc: "ADC (V)" };
    for (const k of Object.keys(labels)) {
      const a = train.map((r) => r[k]);
      const low = Math.min(...a), high = Math.max(...a);
      ranges[k] = [low, high];
      const outside = test.find((r) => r[k] < low || r[k] > high);
      need(!outside, "No extrapolation. Holdout " + labels[k] + " outside [" + low + ", " + high + "] at " + outside?.time + " s.");
    }
    const sum = (f) => train.reduce((a, r) => a + f(r), 0), error = (r) => +((r.adc - r.dmm) * 1e3).toFixed(9);
    const origin = sum((r) => r.time) / train.length, offset = sum(error) / train.length;
    const variance = sum((r) => (r.time - origin) ** 2);
    need(variance > 1e-16, "Insufficient time span.");
    const slope = sum((r) => (r.time - origin) * (error(r) - offset)) / variance;
    const results = test.map((r) => {
      const predicted = offset + slope * (r.time - origin);
      const corrected = r.adc - predicted / 1e3;
      need(Number.isFinite(corrected) && Math.abs(corrected) <= 10, "Correction exceeds \xB110 V.");
      return { ...r, predicted, corrected, before: error(r), after: error({ ...r, adc: corrected }) };
    });
    const before = metrics(test), after = metrics(results.map((r) => ({ ...r, adc: r.corrected })));
    const diff = before.rmse - after.rmse;
    return { ranges, origin, offset, slope, before, after, verdict: Math.abs(diff) < 1e-9 ? "Unchanged" : diff > 0 ? "Lower RMSE" : "Higher RMSE", results };
  }
  function fromBench(s = bench) {
    const check2 = simulate(s);
    need(!check2.missing.length, "Incomplete pairs. Resume the acquisition in the paired bench first.");
    return s.pairs.slice(s.group * 15, s.group * 15 + 15).map((p, i) => ({ role: i >= 5 && i < 10 ? "holdout" : "fit", time: p.time, dmm: p.dmm, adc: p.adc }));
  }
  function report(rows) {
    return { schema: "adc-drift/1", units: "s,V,mV,mV/s", model: "linear time offset", rows, result: fit(rows) };
  }
  var equal = (a, b) => typeof a === "number" ? typeof b === "number" && Math.abs(a - b) <= 1e-11 * Math.max(1, Math.abs(a)) : a === b || !!(a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b) && keys(a, Object.keys(b)) && Object.keys(a).every((k) => Object.hasOwn(b, k) && equal(a[k], b[k])));
  function verify(p) {
    need(p?.schema === "adc-drift/1" && equal(report(p.rows), p), "Report mismatch. Recalculate from the CSV.");
    return p.rows;
  }
  function check(p, locked) {
    checkProject(p);
    need(!locked || locked === p.projectId, "Different project. Choose New project first.");
    const token = (v) => !/[\\/]|\.\./.test(v);
    need(keys(p, ["schema", "projectId", "records"]) && token(p.projectId), "Use a short anonymous project ID.");
    for (const r of p.records) {
      need(keys(r, ["id", "unit", "source", "kind", "value"]) && [r.id, r.kind, r.source].every(token) && !/[\\:]|\.\./.test(r.unit), "Use anonymous IDs and units only.");
    }
  }
  function decode(p, prefix, spec) {
    need(!p.records.some((r) => r.source === prefix && !r.id.startsWith(prefix + ".")), "Namespace conflict in " + prefix);
    const records = p.records.filter((r) => r.id.startsWith(prefix + "."));
    if (!records.length) return null;
    need(records.length === Object.keys(spec).length, "Incomplete " + prefix + " records.");
    const vals = /* @__PURE__ */ Object.create(null);
    for (const r of records) {
      const k = r.id.slice(prefix.length + 1);
      need(Object.hasOwn(spec, k) && r.kind === k && r.source === prefix && r.unit === spec[k][1], "ID or unit conflict in " + prefix);
      vals[k] = r.value;
    }
    return vals;
  }
  function fields(rows, bound2) {
    const a = { count: [rows.length, "1"], linked: [+bound2, "1"] };
    rows.forEach((r, i) => {
      for (const k of ["time", "dmm", "adc", "role"]) a[k + "." + i] = k === "role" ? [+(r.role === "holdout"), "1"] : [r[k], k === "time" ? "s" : "V"];
    });
    return a;
  }
  function readProject(p, locked) {
    check(p, locked);
    const b = decode(p, "paired", settings(bench));
    const state = b && hydrate(bench, b);
    need(!p.records.some((r) => r.source === "adcdrift" && !r.id.startsWith("adcdrift.")), "Namespace conflict.");
    const count = p.records.find((r) => r.id === "adcdrift.count")?.value;
    let rows = null, bound2 = !!state, updated = false;
    if (p.records.some((r) => r.id.startsWith("adcdrift."))) {
      need(Number.isInteger(count) && count >= 5 && count <= 1e3, "Invalid drift row count.");
      const v = decode(p, "adcdrift", fields(Array.from({ length: count }, () => ({})), false));
      need([0, 1].includes(v.linked), "Invalid link.");
      bound2 = !!v.linked;
      rows = Array.from({ length: count }, (_, i) => {
        const role = v["role." + i];
        need([0, 1].includes(role), "Invalid role.");
        return { role: role ? "holdout" : "fit", time: v["time." + i], dmm: v["dmm." + i], adc: v["adc." + i] };
      });
      fit(rows);
    }
    if (bound2) {
      need(state, "Linked pairs missing.");
      const fresh = fromBench(state);
      updated = !!rows && csv(fresh) !== csv(rows);
      rows = fresh;
    }
    if (rows) fit(rows);
    return { state, rows, bound: bound2, updated };
  }
  function project(base2, rows, bound2 = false) {
    fit(rows);
    const p = base2 ?? { schema: "ee-project/1", projectId: "bench-demo", records: [] };
    const original = readProject(p);
    if (bound2) need(original.state && csv(fromBench(original.state)) === csv(rows), "Link mismatch.");
    const records = p.records.filter((r) => !r.id.startsWith("adcdrift."));
    for (const [kind, [value, unit]] of Object.entries(fields(rows, bound2))) records.push({ id: "adcdrift." + kind, source: "adcdrift", kind, unit, value });
    const out = structuredClone({ ...p, records });
    check(out);
    return out;
  }

  // dist/merge.mjs
  var own = (r) => r.id.startsWith("adcdrift.");
  var index = (p) => new Map((p?.records ?? []).map((r) => [r.id, r]));
  var assert = (v, message) => {
    if (!v) throw Error(message);
  };
  var sameType = (a, b) => ["kind", "unit", "source"].every((k) => a[k] === b[k]);
  function freeze(o) {
    if (o && typeof o === "object") {
      for (const v of Object.values(o)) freeze(v);
      Object.freeze(o);
    }
    return o;
  }
  function proposal(base2, candidate, { refresh = false, omitted = 0, updated = false } = {}) {
    readProject(candidate, base2?.projectId);
    const before = index(base2), after = index(candidate), changes = [];
    for (const [id, a] of before) {
      const b = after.get(id);
      if (!b) {
        assert(own(a), "Cannot remove records outside ADC inputs.");
        changes.push({ id, before: a, after: null });
      } else {
        assert(sameType(a, b), "Record type, unit or source changed for " + id + ". No records merged.");
        if (a.value !== b.value) changes.push({ id, before: a, after: b });
      }
    }
    for (const [id, b] of after) if (!before.has(id)) changes.push({ id, before: null, after: b });
    const review = freeze(structuredClone({
      projectId: candidate.projectId,
      changes,
      omitted,
      updated,
      refresh,
      added: changes.filter((c) => !c.before).length,
      removed: changes.filter((c) => !c.after).length,
      changed: changes.filter((c) => c.before && c.after).length,
      requiresConfirmation: changes.some((c) => c.before !== null)
    }));
    const saved = JSON.stringify(base2), next = JSON.stringify(candidate);
    let applied = false;
    function accept(active, confirmed) {
      assert(!applied && saved === JSON.stringify(active), "Stale review. Reopen the file.");
      assert(!review.requiresConfirmation || confirmed === review, "Conflict. Entire batch rejected. Review changes first.");
      const file = JSON.parse(next);
      const data = readProject(file, active?.projectId);
      applied = true;
      return { file, data };
    }
    return Object.freeze({ review, accept });
  }
  function prepareImport(base2, incoming) {
    if (base2) readProject(base2);
    readProject(incoming, base2?.projectId);
    const out = index(base2), sent = index(incoming);
    const replacingADC = incoming.records.some(own);
    let omitted = 0;
    for (const [id, r] of out) {
      if (sent.has(id)) {
        assert(sameType(r, sent.get(id)), "Record type, unit or source changed for " + id + ". No records merged.");
      } else if (replacingADC && own(r)) {
        out.delete(id);
      } else omitted++;
    }
    for (const r of incoming.records) out.set(r.id, r);
    let merged = { ...incoming, records: [...out.values()] };
    const j = readProject(merged, base2?.projectId);
    const refresh = replacingADC || incoming.records.some((r) => r.id.startsWith("paired.")) && j.bound;
    if (j.updated && refresh) {
      merged = project(merged, j.rows, true);
      const original = index(base2), resolved = index(merged);
      for (const r of incoming.records) {
        if (own(r) && original.has(r.id) && original.get(r.id).value !== r.value)
          assert(resolved.get(r.id)?.value === r.value, "Incoming ADC changes contradict the linked bench.");
      }
    }
    return proposal(base2, merged, { refresh, omitted, updated: j.updated && refresh });
  }
  function prepareExport(base2, rows, bound2 = false) {
    if (base2) readProject(base2);
    return proposal(base2, project(base2, rows, bound2));
  }

  // dist/app.mjs
  var el = (k) => document.getElementById(k);
  var text = (k, v) => el(k).textContent = v;
  var say = (s, bad = false) => {
    text("status", s);
    el("status").classList.toggle("bad", bad);
  };
  var base = null;
  var bound = false;
  var current = null;
  var revision = 0;
  var pairedState = null;
  var fmt = (x, n = 4) => x !== 0 && Math.abs(x) < 0.5 * 10 ** -n ? x.toExponential(2) : String(+x.toFixed(n));
  function graph(rows, r) {
    const w = el("plot").clientWidth < 500 ? 350 : 660, h = 245, p = 55, q = w - 15;
    const [a, b] = r.ranges.time;
    const err = (s) => (s.adc - s.dmm) * 1e3, line = (t) => r.offset + r.slope * (t - r.origin);
    const peak = Math.max(0.01, ...rows.map((s) => Math.abs(err(s))), ...r.results.map((s) => Math.abs(s.after)), Math.abs(line(a)), Math.abs(line(b))) * 1.12;
    const x = (t) => p + (t - a) / (b - a) * (q - p), y = (v) => 119 - 88 * v / peak;
    let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Time versus error before and after correction"><text x="0" y="14">Error \xB7 mV</text>`;
    for (const i of [-1, -0.5, 0, 0.5, 1]) {
      const v = peak * i;
      svg += `<path d="M${p} ${y(v)}H${q}" class="${i === 0 ? "zero" : "grid"}"/><text x="${p - 7}" y="${y(v) + 4}" text-anchor="end">${fmt(v, 2)}</text>`;
    }
    for (const f of [0, 0.5, 1]) {
      const t = a + (b - a) * f;
      svg += `<text x="${x(t)}" y="232" text-anchor="${f === 1 ? "end" : "middle"}">${fmt(t, 3)} s</text>`;
    }
    svg += `<path class="trend" d="M${x(a)} ${y(line(a))}L${x(b)} ${y(line(b))}"/>`;
    for (const s of rows) svg += `<circle cx="${x(s.time)}" cy="${y(err(s))}" r="4" class="${s.role}"><title>${s.time} s \xB7 ${fmt(err(s))} mV</title></circle>`;
    for (const s of r.results) svg += `<path class="adjust" transform="translate(${x(s.time)} ${y(s.after)})" d="M0 -5L5 0L0 5L-5 0Z"><title>${s.time} s \xB7 ${fmt(s.after)} mV</title></path>`;
    el("plot").innerHTML = svg + "</svg>";
  }
  function projectLabel() {
    text("project", base ? "EE project \xB7 " + base.projectId + " \xB7 " + base.records.length + " records loaded" : "Standalone \xB7 no project attached");
  }
  function commit(rows, source, link = false, p = base, state = pairedState) {
    const r = fit(rows);
    closeReview();
    revision++;
    base = p;
    pairedState = state;
    bound = link;
    current = { rows, r };
    el("rows").value = csv(rows);
    text("origin", source);
    projectLabel();
    el("result").hidden = el("review").hidden = false;
    el("waiting").hidden = true;
    text("verdict", r.verdict);
    el("verdict").classList.toggle("bad", r.after.rmse > r.before.rmse);
    text("slope", fmt(r.slope, 6));
    text("before", fmt(r.before.rmse));
    text("after", fmt(r.after.rmse));
    graph(rows, r);
    text("finding", `At ${fmt(r.origin)} s the fitted offset is ${fmt(r.offset)} mV. ${rows.length - r.results.length} training pairs \xB7 ${r.results.length} held-out checks.${r.after.rmse > r.before.rmse ? " The correction increased error. Keep the raw readings and check for load-dependent bias." : ""}`);
    text("domain", `Training limits \xB7 ${r.ranges.time.join("\u2013")} s \xB7 reference ${r.ranges.dmm.join("\u2013")} V \xB7 ADC ${r.ranges.adc.join("\u2013")} V`);
    text("summary", `Bias ${fmt(r.before.bias)} \u2192 ${fmt(r.after.bias)} mV  /  peak |error| ${fmt(r.before.peak)} \u2192 ${fmt(r.after.peak)} mV`);
    el("values").innerHTML = r.results.map((s) => "<tr>" + [s.time, s.dmm, s.adc, s.before, s.predicted, s.corrected, s.after].map((n) => "<td>" + fmt(n, 6) + "</td>").join("") + "</tr>").join("");
    say("Verified within training limits. Compare errors on the held-out rows below.");
  }
  function dirty() {
    closeReview();
    revision++;
    current = null;
    bound = false;
    el("result").hidden = el("review").hidden = true;
    el("waiting").hidden = false;
    text("origin", "Independent draft");
    text("verdict", "Pending");
    say("Edited samples. Recalculate before exporting.");
  }
  el("rows").oninput = dirty;
  el("group").replaceChildren(...groups.map((g, i) => new Option("Run " + g, i)));
  function action(id, fn) {
    el(id).onclick = () => {
      try {
        fn();
      } catch (e) {
        say(e.message, true);
      }
    };
  }
  action("run", () => {
    try {
      commit(parse(el("rows").value), current ? el("origin").textContent : "Independent input", bound);
      if (innerWidth < 850) el("verdict").scrollIntoView({ block: "center" });
    } catch (e) {
      el("status").scrollIntoView({ block: "center" });
      throw e;
    }
  });
  action("demo", () => commit(parse(demo), "Synthetic drift \xB7 illustrative"));
  action("paired", () => {
    const group = +el("group").value;
    commit(fromBench({ ...bench, group }), "Synthetic run " + groups[group] + " \xB7 middle load held out");
  });
  action("new", () => {
    closeReview();
    base = pairedState = null;
    bound = false;
    revision++;
    projectLabel();
    if (current) text("origin", "Independent copy \xB7 previous project detached");
    say("Project detached. Current readings retained as a standalone series.");
  });
  action("csv", () => saveText("samples.csv", csv(current.rows), "text/csv"));
  action("report", () => saveText("drift.json", JSON.stringify(report(current.rows))));
  var pending = null;
  function closeReview() {
    pending = null;
    el("conflict").hidden = true;
    el("ack").checked = false;
    el("apply").disabled = true;
    el("diff").replaceChildren();
  }
  function reviewPlan(plan, active, kind, done) {
    closeReview();
    const d = plan.review;
    const apply = (confirmation) => done(plan.accept(active, confirmation), d);
    if (!d.requiresConfirmation) return apply();
    pending = { revision, apply, d };
    say("Conflict. Entire batch rejected. Current project unchanged.", true);
    text("conflictTitle", kind === "export" ? "Review changes before export" : "Review incoming changes");
    text("counts", d.projectId + " \xB7 " + d.changed + " changed \xB7 " + d.added + " new \xB7 " + d.removed + " removed \xB7 " + d.omitted + " omitted and retained");
    text("explain", d.updated ? "The linked run changed. The proposed column includes recalculated ADC inputs." : "No changes have been applied. Review every affected ID. Omitted records from other tools stay in the project.");
    const fragment = document.createDocumentFragment();
    for (const { id, before, after } of d.changes) {
      const row = document.createElement("tr");
      const display = (r) => r ? String(r.value) + " " + r.unit : "\u2014";
      for (const v of [id, display(before), display(after)]) {
        const cell = document.createElement("td");
        cell.textContent = v;
        row.appendChild(cell);
      }
      fragment.appendChild(row);
    }
    el("diff").appendChild(fragment);
    el("diff").parentElement.parentElement.scrollTop = 0;
    text("apply", kind === "export" ? "Apply and download" : "Apply reviewed changes");
    el("conflict").hidden = false;
    el("cancel").focus({ preventScroll: true });
    el("conflict").scrollIntoView({ block: "nearest" });
  }
  el("ack").onchange = () => {
    el("apply").disabled = !pending || !el("ack").checked;
  };
  action("cancel", () => {
    closeReview();
    say("Batch discarded. Current project unchanged.");
  });
  action("apply", () => {
    const task = pending;
    if (!task || task.revision !== revision || !el("ack").checked) throw Error("Review expired. Reopen the file.");
    closeReview();
    task.apply(task.d);
  });
  action("save", () => {
    if (!current) return;
    const plan = prepareExport(base, current.rows, bound);
    reviewPlan(plan, base, "export", ({ file }) => {
      saveText("ee-project.json", JSON.stringify(file));
      base = file;
      revision++;
      projectLabel();
      say("Project exported. Other modules\u2019 records preserved.");
    });
  });
  function mergeInput(p) {
    const active = base;
    const plan = prepareImport(active, p);
    if (plan.review.refresh && !current) throw Error("Run or reset the draft before importing another series.");
    if (plan.review.refresh && base && current) {
      const previous = readProject(base);
      if (previous.rows && (csv(previous.rows) !== csv(current.rows) || previous.bound !== bound))
        throw Error("Save or detach your edited ADC series before replacing it.");
    }
    reviewPlan(plan, active, "import", ({ file, data: j }, d) => {
      if (d.refresh && j.rows) {
        commit(j.rows, j.bound ? "Linked bench \xB7 " + groups[j.state.group] : "EE project \xB7 independent series", j.bound, file, j.state);
      } else {
        base = file;
        pairedState = j.state;
        revision++;
        projectLabel();
      }
      const title = d.requiresConfirmation ? "Reviewed changes applied." : d.updated ? "Bench changed. Linked run recomputed." : "EE project loaded.";
      say(title + " " + file.records.length + " records \xB7 " + d.added + " added \xB7 " + d.omitted + " omitted records retained.");
    });
  }
  action("print", () => window.print());
  el("file").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = "";
    closeReview();
    const token = ++revision;
    try {
      if (f.size > 1048576) throw Error("File exceeds 1 MiB.");
      const s = new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer());
      if (token !== revision) return;
      if (/\.csv$/i.test(f.name)) return commit(parse(s), "Imported CSV \xB7 unverified source");
      let p;
      try {
        p = JSON.parse(s);
      } catch {
        throw Error("Expected UTF-8 JSON or a .csv table.");
      }
      if (p?.schema === "adc-drift/1") {
        commit(verify(p), "Recomputed report \xB7 independent series");
        say("Report verified by recalculation.");
        return;
      }
      mergeInput(p);
    } catch (err) {
      if (token === revision) say("File rejected. Previous state retained. " + err.message, true);
    }
  };
  window.addEventListener("resize", () => {
    if (current) graph(current.rows, current.r);
  });
  el("demo").click();
})();
