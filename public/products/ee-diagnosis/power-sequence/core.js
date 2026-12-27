(function (scope) {
  'use strict';
  const signals = ['EN', 'VOUT', 'PGOOD'];
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const clone = value => JSON.parse(JSON.stringify(value));
  // One integer tick is 0.000001 ms (1 ns). All timing comparisons use ticks.
  const ticks = value => Math.round(value * 1000000);
  const milliseconds = value => value / 1000000;
  function windowRange(value) {
    assert(Array.isArray(value) && value.length === 2 && value.every(finite) && value[0] >= 0 && value[1] >= value[0], 'Invalid timing window');
    return value.map(v => milliseconds(ticks(v)));
  }
  function validate(input) {
    assert(input && input.version === 1, 'Expected version 1');
    assert(['simulation', 'measured'].includes(input.kind), 'Invalid provenance');
    assert(finite(input.duration) && input.duration > 0 && input.duration <= 100000, 'Invalid duration');
    const duration = milliseconds(ticks(input.duration));
    assert(duration > 0, 'Duration below time resolution');
    assert(Array.isArray(input.rails) && input.rails.length > 0 && input.rails.length <= 12, 'Expected 1–12 rails');
    const ids = new Set();
    const rails = input.rails.map(rail => {
      assert(rail && typeof rail.id === 'string' && /^[A-Z][A-Z0-9_]{0,15}$/.test(rail.id) && !ids.has(rail.id), 'Invalid or duplicate rail ID');
      ids.add(rail.id);
      const waves = {};
      for (const name of signals) {
        const points = rail.waves?.[name];
        assert(Array.isArray(points) && points.length > 0 && points.length <= 200, 'Invalid waveform');
        let previous = -1;
        let state;
        waves[name] = points.map((point, index) => {
          assert(Array.isArray(point) && point.length === 2 && finite(point[0]) && point[0] >= 0 && point[0] <= input.duration && ticks(point[0]) > previous, 'Invalid waveform time');
          assert(point[1] === 0 || point[1] === 1, 'Waveforms must be thresholded 0/1');
          assert(index !== 0 || point[0] === 0, 'Waveforms must start at t=0');
          assert(index !== 0 || point[1] === 0, 'Startup capture must begin with every signal low');
          assert(index === 0 || state !== point[1], 'Consecutive states must alternate');
          previous = ticks(point[0]); state = point[1]; return [milliseconds(previous), point[1]];
        });
      }
      return { id: rail.id, windows: { vout: windowRange(rail.windows?.vout), pgood: windowRange(rail.windows?.pgood) }, waves };
    });
    assert(Array.isArray(input.dependencies) && input.dependencies.length <= 30, 'Invalid dependencies');
    const pairs = new Set();
    const dependencies = input.dependencies.map(dep => {
      assert(dep && ids.has(dep.from) && ids.has(dep.to) && dep.from !== dep.to, 'Unknown dependency rail');
      const key = `${dep.from}/${dep.to}`;
      assert(!pairs.has(key), 'Duplicate dependency'); pairs.add(key);
      return { from: dep.from, to: dep.to, window: windowRange(dep.window) };
    });
    const visiting = new Set(), visited = new Set();
    function visit(id) {
      assert(!visiting.has(id), 'Dependency cycle');
      if (visited.has(id)) return;
      visiting.add(id);
      dependencies.filter(d => d.from === id).forEach(d => visit(d.to));
      visiting.delete(id); visited.add(id);
    }
    rails.forEach(rail => visit(rail.id));
    return { version: 1, kind: input.kind, duration, rails, dependencies };
  }
  const valueAt = (wave, time) => wave.filter(point => ticks(point[0]) <= ticks(time)).at(-1)?.[1] ?? 0;
  const rises = wave => wave.filter(point => point[1] === 1).map(point => point[0]);
  function analyze(input) {
    const data = validate(input), anomalies = [], pending = [];
    const railById = Object.fromEntries(data.rails.map(rail => [rail.id, rail]));
    function record(rail, signal, time, code, related, detail) {
      anomalies.push({ rail, signal, time, code, related, detail });
    }
    function checkTiming(targetRail, targetSignal, referenceRail, referenceSignal, range) {
      const target = railById[targetRail].waves[targetSignal], reference = railById[referenceRail].waves[referenceSignal];
      const minimum = ticks(range[0]), maximum = ticks(range[1]);
      for (const time of rises(target)) {
        const start = rises(reference).filter(t => ticks(t) <= ticks(time)).at(-1);
        const delay = ticks(time) - ticks(start);
        if (start === undefined || valueAt(reference, time) === 0) {
          record(targetRail, targetSignal, time, 'without_reference', referenceRail, `${referenceSignal} is low or has no rising edge`);
        } else if (delay < minimum) {
          record(targetRail, targetSignal, time, 'early', referenceRail, `Delay ${milliseconds(delay)} ms < ${range[0]} ms`);
        } else if (delay > maximum) {
          record(targetRail, targetSignal, time, 'late', referenceRail, `Delay ${milliseconds(delay)} ms > ${range[1]} ms`);
        }
      }
      for (const start of rises(reference)) {
        const end = ticks(reference.find(p => p[0] > start && p[1] === 0)?.[0] ?? Infinity);
        const deadline = ticks(start) + maximum;
        const found = rises(target).some(t => ticks(t) >= ticks(start) + minimum && ticks(t) <= deadline && ticks(t) < end);
        // A canceled reference pulse does not create a later missing-edge claim.
        if (!found && end > deadline) {
          if (deadline <= ticks(data.duration)) record(targetRail, targetSignal, milliseconds(deadline), 'missing_deadline', referenceRail, `No qualified rising edge by ${milliseconds(deadline)} ms`);
          else pending.push({ rail: targetRail, signal: targetSignal, deadline: milliseconds(deadline) });
        }
      }
    }
    for (const rail of data.rails) {
      for (const signal of signals) {
        for (const [time, state] of rail.waves[signal].slice(1)) {
          if (state === 0) record(rail.id, signal, time, 'startup_drop', rail.id, 'Falling edge during monotonic startup window');
        }
      }
      if (!rises(rail.waves.EN).length) pending.push({ rail: rail.id, signal: 'EN', deadline: null });
      checkTiming(rail.id, 'VOUT', rail.id, 'EN', rail.windows.vout);
      checkTiming(rail.id, 'PGOOD', rail.id, 'VOUT', rail.windows.pgood);
      for (const [referenceName, targetName] of [['EN', 'VOUT'], ['VOUT', 'PGOOD']]) {
        for (const [time, state] of rail.waves[referenceName]) {
          if (state === 0 && valueAt(rail.waves[targetName], time) === 1) record(rail.id, targetName, time, 'held_after_reference_fall', rail.id, `${targetName} remains high after ${referenceName} falls`);
        }
      }
    }
    for (const dep of data.dependencies) checkTiming(dep.to, 'EN', dep.from, 'PGOOD', dep.window);
    anomalies.sort((a, b) => a.time - b.time || a.rail.localeCompare(b.rail) || a.signal.localeCompare(b.signal) || a.code.localeCompare(b.code));
    const first = anomalies.filter(a => a.time === anomalies[0]?.time);
    const roots = [...new Set(first.map(a => a.rail))];
    const affected = new Set(roots);
    function propagate(id) {
      data.dependencies.filter(d => d.from === id).forEach(d => { if (!affected.has(d.to)) { affected.add(d.to); propagate(d.to); } });
    }
    roots.forEach(propagate);
    const impact = [...affected].filter(id => !roots.includes(id)).map(rail => ({ rail, observed: anomalies.some(a => a.rail === rail) }));
    const hypotheses = first.map(a => ({ rail: a.rail, signal: a.signal, candidates: [
      `${a.signal} generation or threshold crossing`,
      `${a.related} reference / enable sequence`,
      'Timing specification or acquisition alignment'
    ] }));
    return { status: anomalies.length ? 'anomaly' : pending.length ? 'incomplete' : 'within_model', first, anomalies, pending, impact, hypotheses };
  }
  function inject(input, options) {
    const data = validate(input);
    assert(options && signals.includes(options.signal), 'Unknown injection signal');
    const rail = data.rails.find(r => r.id === options.rail);
    assert(rail, 'Unknown injection rail');
    const wave = rail.waves[options.signal];
    assert(['early', 'delay', 'jitter'].includes(options.type) && finite(options.amount) && options.amount > 0, 'Invalid injection');
    const amount = ticks(options.amount);
    assert(amount > 0 && amount <= ticks(data.duration), 'Injection outside time resolution or duration');
    assert(wave.length > 1, 'No transitions available to inject');
    if (options.type === 'jitter') {
      const index = wave.findIndex(p => p[0] > 0 && p[1] === 1);
      assert(index >= 0, 'Jitter needs a rising edge after t=0');
      const start = ticks(wave[index][0]), width = amount;
      const end = ticks(wave[index + 1]?.[0] ?? data.duration);
      assert(start + width * 2 < end, 'Jitter would overlap another edge or capture end');
      wave.splice(index + 1, 0, [milliseconds(start + width), 0], [milliseconds(start + width * 2), 1]);
    } else {
      const delta = options.type === 'early' ? -amount : amount;
      for (let i = 1; i < wave.length; i++) wave[i][0] = milliseconds(ticks(wave[i][0]) + delta);
      assert(wave[1][0] > 0, 'Injection crosses initial t=0 state');
    }
    data.kind = 'simulation';
    return validate(data);
  }
  function makeTestCase(input, options = null) {
    const source = validate(input);
    const scenario = options ? inject(source, options) : source;
    const result = analyze(scenario);
    return { version: 1, sourceKind: source.kind, injection: options ? {
      rail: options.rail, signal: options.signal, type: options.type, amount: options.amount
    } : null, scenario, expected: { status: result.status, first: result.first.map(({ rail, signal, time, code }) => ({ rail, signal, time, code })) } };
  }
  function example() {
    return clone({ version: 1, kind: 'simulation', duration: 24, rails: [
      { id: 'SYS_5V', windows: { vout: [1, 4], pgood: [1, 3] }, waves: { EN: [[0, 0], [2, 1]], VOUT: [[0, 0], [5, 1]], PGOOD: [[0, 0], [7, 1]] } },
      { id: 'CORE_1V', windows: { vout: [1, 4], pgood: [1, 3] }, waves: { EN: [[0, 0], [9, 1]], VOUT: [[0, 0], [12, 1]], PGOOD: [[0, 0], [14, 1]] } },
      { id: 'IO_3V3', windows: { vout: [1, 4], pgood: [1, 3] }, waves: { EN: [[0, 0], [16, 1]], VOUT: [[0, 0], [19, 1]], PGOOD: [[0, 0], [21, 1]] } }
    ], dependencies: [{ from: 'SYS_5V', to: 'CORE_1V', window: [1, 4] }, { from: 'CORE_1V', to: 'IO_3V3', window: [1, 4] }] });
  }
  scope.PowerSequence = Object.freeze({ validate, valueAt, analyze, inject, makeTestCase, example });
})(globalThis);
