(function(scope) {
  'use strict';
  const stages = { post: 'POST', memory: '内存', storage: '存储', firmware: '固件', installation: '安装阶段' };
  const hypotheses = {
    post_block: { label: 'POST 阶段受阻', stage: 'post' },
    memory_path: { label: '内存相关假设', stage: 'memory' },
    storage_path: { label: '存储相关假设', stage: 'storage' },
    firmware_state: { label: '固件状态假设', stage: 'firmware' },
    installation_state: { label: '安装阶段假设', stage: 'installation' },
    solder_joint: { label: '焊点连接异常（待核假设）', stage: 'post' }
  };
  const statuses = { excluded: '已排除 · 限当前记录', reproduce: '待复现', hypothesis: '待核假设' };
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const owns = (object, key) => typeof key === 'string' && Object.hasOwn(object, key);
  function validate(input) {
    let envelopeScope;
    if (input && Object.hasOwn(input, 'purpose')) {
      assert(input.version === 1 && input.purpose === 'anonymous-evidence-handoff', 'Invalid handoff envelope');
      envelopeScope = input.scope;
      assert(envelopeScope && typeof envelopeScope === 'object', 'Missing handoff scope; completeness unknown');
      input = input.scenario;
    }
    assert(input && input.version === 1 && ['simulation','measured'].includes(input.kind), 'Invalid version or provenance');
    assert(Array.isArray(input.records) && input.records.length <= 200, 'Expected at most 200 records');
    let totalRecords = input.records.length;
    if (input.coverage !== undefined) {
      assert(input.coverage && Number.isInteger(input.coverage.totalRecords) && input.coverage.totalRecords >= totalRecords && input.coverage.totalRecords <= 200, 'Invalid scenario coverage');
      assert(input.coverage.partial === (input.coverage.totalRecords > input.records.length), 'Inconsistent scenario coverage');
      totalRecords = input.coverage.totalRecords;
    }
    if (envelopeScope) {
      assert(envelopeScope.includedRecords === input.records.length && Number.isInteger(envelopeScope.totalRecords) && envelopeScope.totalRecords >= input.records.length && envelopeScope.totalRecords <= 200, 'Invalid handoff scope counts');
      assert(envelopeScope.partial === (envelopeScope.totalRecords > input.records.length) && envelopeScope.displayFiltersApplied === false, 'Inconsistent handoff scope');
      assert(input.coverage === undefined || totalRecords === envelopeScope.totalRecords, 'Conflicting scope and coverage');
      totalRecords = envelopeScope.totalRecords;
    }
    const records = input.records.map(record => {
      assert(record && owns(stages, record.stage) && owns(hypotheses, record.hypothesis), 'Unknown stage or hypothesis');
      assert(hypotheses[record.hypothesis].stage === record.stage, 'Stage / hypothesis mismatch');
      assert(Number.isSafeInteger(record.minute) && record.minute >= 0 && record.minute <= 100000, 'Invalid relative minute');
      assert(Number.isSafeInteger(record.session) && record.session >= 1 && record.session <= 99, 'Invalid session');
      assert(['supports','against','unknown'].includes(record.result), 'Invalid evidence result');
      assert(['observation','claim'].includes(record.basis), 'Invalid evidence basis');
      assert(typeof record.complete === 'boolean', 'Coverage must be a boolean');
      assert(record.source === input.kind, 'Mixed provenance is not allowed');
      return { minute: record.minute, session: record.session, stage: record.stage, hypothesis: record.hypothesis,
        result: record.result, basis: record.basis, complete: record.complete, source: record.source };
    }).sort((a,b) => a.minute - b.minute);
    return { version: 1, kind: input.kind, records: records.map((r,i) => ({id:`E${String(i+1).padStart(2,'0')}`, ...r})),
      ...(totalRecords > records.length ? {coverage:{totalRecords,partial:true}} : {}) };
  }
  function replay(input, count) {
    const scenario = validate(input);
    if (count === undefined) count = scenario.records.length;
    assert(Number.isInteger(count) && count >= 0 && count <= scenario.records.length, 'Invalid replay count');
    const records = scenario.records.slice(0,count);
    const findings = Object.entries(hypotheses).map(([id,definition]) => {
      const evidence = records.filter(record => record.hypothesis === id);
      const observed = evidence.filter(record => record.basis === 'observation');
      const supports = observed.filter(record => record.result === 'supports');
      const against = observed.filter(record => record.result === 'against');
      const conflict = supports.length > 0 && against.length > 0;
      const unresolved = evidence.some(record => record.basis === 'claim' || record.result === 'unknown' || !record.complete);
      const sessions = [...new Set(against.filter(r => r.complete).map(r => r.session))];
      let status = 'hypothesis', reason = '缺少足以判断的观察记录';
      if (conflict) { status = 'reproduce'; reason = '支持与反对观察并存，冲突保留'; }
      else if (supports.length) { status = 'reproduce'; reason = '存在支持观察，仍需独立复现'; }
      else if (id !== 'solder_joint' && sessions.length >= 2 && !unresolved) {
        status = 'excluded'; reason = '至少两个不同会话有完整反对观察，仅在当前记录范围内排除';
      } else if (unresolved) reason = '记录包含缺项、未知结果或转述，不能据此排除';
      else if (id === 'solder_joint') reason = '焊点异常仅作待核假设，记录回放不能确诊';
      else if (sessions.length === 1) reason = '仅有一个有效会话，独立证据不足';
      return { id, ...definition, status, reason, conflict, unresolved, independentAgainstSessions: sessions,
        evidenceIds: evidence.map(r => r.id) };
    });
    return { kind: scenario.kind, count, total: scenario.records.length, sourceTotal:scenario.coverage?.totalRecords ?? scenario.records.length, importedPartial:!!scenario.coverage, records, findings,
      stages: Object.entries(stages).map(([id,label]) => ({ id,label,observed:records.some(r => r.stage === id),records:records.filter(r => r.stage === id).length })) };
  }
  function filterRecords(result, stage = 'all', status = 'all') {
    assert(stage === 'all' || owns(stages,stage), 'Unknown stage filter');
    assert(status === 'all' || owns(statuses,status), 'Unknown status filter');
    const ids = result.findings.filter(f => status === 'all' || f.status === status).map(f => f.id);
    return result.records.filter(r => (stage === 'all' || r.stage === stage) && ids.includes(r.hypothesis));
  }
  function handoff(input, count) {
    const result = replay(input,count);
    return { version:1, purpose:'anonymous-evidence-handoff', kind:result.kind,
      scope:{ includedRecords:result.count, totalRecords:result.sourceTotal, partial:result.count < result.sourceTotal, displayFiltersApplied:false },
      scenario:{ version:1,kind:result.kind,records:result.records,
        ...(result.count < result.sourceTotal ? {coverage:{totalRecords:result.sourceTotal,partial:true}} : {}) }, findings:result.findings,
      limitations:['教学规则，仅限当前记录范围','不同会话由提交者声明，未独立验证','矛盾与缺项不构成维修结论','焊点连接异常不能由此确诊'] };
  }
  function example() {
    const r=(minute,session,stage,hypothesis,result,complete=true,basis='observation') => ({minute,session,stage,hypothesis,result,complete,basis,source:'simulation'});
    return {version:1,kind:'simulation',records:[
      r(0,1,'post','post_block','supports'), r(5,1,'memory','memory_path','against'),
      r(10,2,'memory','memory_path','against'), r(15,1,'storage','storage_path','unknown',false),
      r(20,1,'firmware','firmware_state','supports',false), r(25,2,'firmware','firmware_state','against'),
      r(30,1,'installation','installation_state','unknown',false),
      r(35,1,'post','solder_joint','supports',false,'claim'),
      r(40,3,'memory','memory_path','supports')
    ]};
  }
  scope.BootEvidence=Object.freeze({validate,replay,filterRecords,handoff,example,stages,hypotheses,statuses});
})(globalThis);
