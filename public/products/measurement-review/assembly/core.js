(function (root) {
  'use strict';
  const slots = ['A', 'B', 'C', 'D'];
  const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(x);
  function review(data) {
    if (!data || data.synthetic !== true || !validId(data.work_order) || !Array.isArray(data.expected) || !data.expected.length || !Array.isArray(data.events) || data.expected.length > 20 || data.events.length > 50) throw Error('invalid synthetic manifest');
    const expected = new Set(), expectedParts = new Set();
    for (const item of data.expected) {
      if (!item || !validId(item.part) || (item.part_type !== undefined && !validId(item.part_type)) || !slots.includes(item.slot) || expected.has(item.slot) || expectedParts.has(item.part)) throw Error('invalid expected positions or duplicate instance');
      expected.add(item.slot); expectedParts.add(item.part);
    }
    const seen = new Set(), seenParts = new Set(), issues = [], steps = [];
    for (const event of data.events) {
      if (!event || !validId(event.work_order) || !validId(event.part) || (event.part_type !== undefined && !validId(event.part_type)) || !slots.includes(event.slot)) throw Error('invalid event');
      const flags = [];
      if (event.work_order !== data.work_order) flags.push('cross_work_order');
      if (seen.has(event.slot)) flags.push('duplicate_position');
      seen.add(event.slot);
      if (seenParts.has(event.part)) flags.push('duplicate_instance');
      seenParts.add(event.part);
      if (!data.expected.some(x => x.slot === event.slot && x.part === event.part && (x.part_type === undefined || x.part_type === event.part_type))) flags.push('unexpected_part');
      issues.push(...flags); steps.push({slot:event.slot, flags});
    }
    const matches = (x, item) => x.work_order === data.work_order && x.slot === item.slot && x.part === item.part && (item.part_type === undefined || x.part_type === item.part_type);
    for (const item of data.expected) if (!data.events.some(x => matches(x, item))) issues.push('missing_part');
    const retest = data.retest;
    if (!retest || retest.work_order !== data.work_order || retest.synthetic !== true || !Array.isArray(retest.comparisons) || !retest.comparisons.length) issues.push('missing_retest');
    else if (retest.comparisons.some(x => !x || !Array.isArray(x.after) || !x.after.length || x.after.some(r => !r || !r.reading || r.reading.status !== 'ok') || !Array.isArray(x.issues) || x.issues.length)) issues.push('retest_review');
    return {schema:'assembly-handoff-v1', synthetic:true, expected_count:data.expected.length, completed_count:data.expected.filter(x => data.events.some(e => matches(e, x))).length, steps, issues, status:issues.length ? 'review' : 'recorded'};
  }
  const api = {review, slots};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof globalThis !== 'undefined') globalThis.AssemblyReplay = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
