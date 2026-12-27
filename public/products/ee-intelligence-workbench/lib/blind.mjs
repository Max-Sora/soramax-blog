/** Blind simulation: synthetic evidence game. No hardware, IO, credentials or network. */
export const VERSION = 1;
export const TESTS = Object.freeze([
  Object.freeze({ id: 'alpha', title: '模拟证据卡 Alpha', cost: 2, values: Object.freeze(['low', 'high']) }),
  Object.freeze({ id: 'beta', title: '模拟证据卡 Beta', cost: 3, values: Object.freeze(['low', 'high']) }),
  Object.freeze({ id: 'spectrum', title: '模拟完整谱卡', cost: 8, values: Object.freeze(['amber', 'blue', 'cyan', 'violet']) }),
  Object.freeze({ id: 'mirror', title: '模拟 Alpha 镜像卡', cost: 4, values: Object.freeze(['low', 'high']) }),
  Object.freeze({ id: 'baseline', title: '模拟基线卡', cost: 1, values: Object.freeze(['steady']) }),
]);
const WORLDS = Object.freeze([
  { id: 'H1', label: '模拟时序偏移', alpha: 'low', beta: 'low', spectrum: 'amber', mirror: 'low', baseline: 'steady' },
  { id: 'H2', label: '模拟缓存失配', alpha: 'high', beta: 'low', spectrum: 'blue', mirror: 'high', baseline: 'steady' },
  { id: 'H3', label: '模拟状态漂移', alpha: 'low', beta: 'high', spectrum: 'cyan', mirror: 'low', baseline: 'steady' },
  { id: 'H4', label: '模拟标记错序', alpha: 'high', beta: 'high', spectrum: 'violet', mirror: 'high', baseline: 'steady' },
].map(Object.freeze));
const sessions = new WeakMap();
const testFor = id => {
  const test = TESTS.find(test => test.id === id);
  if (!test) throw new Error('Unknown simulation card');
  return test;
};
const candidatesFor = evidence => WORLDS.filter(world => evidence.every(item => world[item.testId] === item.value));
function checked(evidence) {
  if (!Array.isArray(evidence) || evidence.length > 100) throw new Error('Expected at most 100 evidence entries');
  return evidence.map(item => {
    const test = testFor(item?.testId);
    if (!test.values.includes(item.value)) throw new Error('Invalid simulation value');
    return { testId: test.id, value: item.value };
  });
}

/** Pure shared evaluator: candidates are opaque hypothesis IDs; no hidden label. */
export function analyzeEvidence(input) {
  const evidence = checked(input);
  let prior = WORLDS;
  const trace = evidence.map((item, index) => {
    const next = prior.filter(world => world[item.testId] === item.value);
    const repeated = evidence.slice(0, index).some(previous => previous.testId === item.testId);
    const conflict = prior.length > 0 && next.length === 0;
    const kind = prior.length === 0 ? 'blocked_by_conflict' : conflict ? 'conflict' : next.length === prior.length ? 'redundant' : 'informative';
    const result = { ...item, index, cost: testFor(item.testId).cost, before: prior.length, after: next.length, repeated, kind };
    prior = next;
    return result;
  });
  // All minimal inconsistent subsets (bounded test set); repeats remain in the trace.
  const unique = [...new Map(evidence.map(item => [item.testId + ':' + item.value, item])).values()];
  const conflictSets = [];
  for (let mask = 1; mask < 2 ** unique.length; mask++) {
    const subset = unique.filter((_, i) => mask & (1 << i));
    if (candidatesFor(subset).length === 0 && subset.every((_, i) => candidatesFor(subset.filter((_, j) => i !== j)).length > 0)) conflictSets.push(subset);
  }
  const missing = TESTS.filter(test => prior.length > 1 && new Set(prior.map(world => world[test.id])).size > 1)
    .map(test => ({ testId: test.id, cost: test.cost, outcomes: new Set(prior.map(world => world[test.id])).size }));
  return { status: prior.length === 0 ? 'conflict' : prior.length === 1 ? 'identified' : 'ambiguous', candidateIds: prior.map(world => world.id), trace, conflictSets, missing, totalCost: trace.reduce((sum, entry) => sum + entry.cost, 0), redundantCost: trace.filter(entry => entry.kind === 'redundant').reduce((sum, entry) => sum + entry.cost, 0) };
}

export function createTrial(seed = 1) {
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('Seed must be a nonnegative safe integer');
  // Reproducible label chosen before evidence selection, never inferred from the answers.
  const world = WORLDS[((Math.imul(seed, 1664525) + 1013904223) >>> 0) % WORLDS.length];
  const handle = Object.freeze({});
  sessions.set(handle, { world, evidence: [], ended: false, retracted: [], finish: null });
  return handle;
}
function state(handle) {
  const value = sessions.get(handle);
  if (!value) throw new Error('Unknown trial');
  return value;
}
export function viewTrial(handle) {
  const trial = state(handle);
  const active = trial.evidence.filter((_, i) => !trial.retracted.includes(i));
  return { version: VERSION, mode: 'synthetic', ended: trial.ended, analysis: analyzeEvidence(active), spent: trial.evidence.reduce((sum, entry) => sum + testFor(entry.testId).cost, 0), observations: trial.evidence.map((entry, i) => ({ ...entry, retracted: trial.retracted.includes(i) })), result: trial.finish ? structuredClone(trial.finish) : null };
}
export function selectEvidence(handle, testId, suppliedValue) {
  const trial = state(handle);
  if (trial.ended) throw new Error('Trial already ended');
  if (trial.evidence.length >= 100) throw new Error('Trial observation limit reached');
  const test = testFor(testId);
  const value = suppliedValue === undefined ? trial.world[test.id] : suppliedValue;
  checked([{ testId, value }]);
  trial.evidence.push({ testId, value, origin: suppliedValue === undefined ? 'generated_simulation' : 'injected_simulation' });
  return viewTrial(handle);
}
export function retractEvidence(handle, index) {
  const trial = state(handle);
  if (trial.ended) throw new Error('Trial already ended');
  if (!Number.isInteger(index) || index < 0 || index >= trial.evidence.length || trial.retracted.includes(index)) throw new Error('Invalid retraction');
  trial.retracted.push(index);
  return viewTrial(handle); // Virtual time is never refunded.
}

/** Enumerate all 2^5 measured-card sets for each synthetic ground truth. */
export function enumeratePaths(hypothesisId) {
  const world = WORLDS.find(world => world.id === hypothesisId);
  if (!world) throw new Error('Unknown hypothesis');
  const states = Array.from({ length: 2 ** TESTS.length }, (_, mask) => {
    const tests = TESTS.filter((_, i) => mask & (1 << i));
    const candidateIds = candidatesFor(tests.map(test => ({ testId: test.id, value: world[test.id] }))).map(world => world.id);
    return { mask, testIds: tests.map(test => test.id), cost: tests.reduce((sum, test) => sum + test.cost, 0), candidateIds, solved: candidateIds.length === 1 };
  });
  const solutions = states.filter(entry => entry.solved).sort((a, b) => a.cost - b.cost || a.mask - b.mask);
  const minimalPaths = solutions.filter(entry => !solutions.some(other => other.mask !== entry.mask && (other.mask & entry.mask) === other.mask));
  return { hypothesisId, enumeratedStates: states.length, minimumCost: solutions[0]?.cost ?? null, cheapestPaths: solutions.filter(entry => entry.cost === solutions[0]?.cost).map(entry => entry.testIds), minimalPaths: minimalPaths.map(entry => ({ testIds: entry.testIds, cost: entry.cost })), states };
}

/** Exact adaptive policy DP over candidate sets; costs positive, so repeats cannot improve optimum. */
export function optimalPolicy(candidateIds = WORLDS.map(world => world.id)) {
  if (!Array.isArray(candidateIds) || new Set(candidateIds).size !== candidateIds.length || candidateIds.some(id => !WORLDS.some(world => world.id === id))) throw new Error('Invalid candidate set');
  const memo = new Map();
  function solve(ids) {
    if (ids.length <= 1) return { worstCost: 0, expectedCost: 0, nextTest: null };
    const key = [...ids].sort().join(',');
    if (memo.has(key)) return memo.get(key);
    const choices = TESTS.flatMap(test => {
      const groups = new Map();
      for (const world of WORLDS.filter(world => ids.includes(world.id))) groups.set(world[test.id], [...(groups.get(world[test.id]) ?? []), world.id]);
      if (groups.size <= 1) return [];
      const children = [...groups.values()].map(group => ({ size: group.length, plan: solve(group) }));
      return [{ nextTest: test.id, worstCost: test.cost + Math.max(...children.map(child => child.plan.worstCost)), expectedCost: test.cost + children.reduce((sum, child) => sum + child.size / ids.length * child.plan.expectedCost, 0) }];
    });
    const best = choices.sort((a, b) => a.worstCost - b.worstCost || a.expectedCost - b.expectedCost)[0];
    memo.set(key, best);
    return best;
  }
  return { ...solve(candidateIds), prior: 'uniform synthetic hypotheses; worst-cost objective' };
}

export function auditSolvability() {
  const paths = WORLDS.map(world => enumeratePaths(world.id));
  return { mode: 'synthetic', hypotheses: WORLDS.length, cards: TESTS.length, enumeratedStates: paths.reduce((sum, path) => sum + path.enumeratedStates, 0), allSolvable: paths.every(path => path.minimumCost !== null), twoPathsPerHypothesis: paths.every(path => path.minimalPaths.length >= 2), paths: paths.map(({ states, ...rest }) => rest), optimalPolicy: optimalPolicy() };
}
export function finishTrial(handle, guess) {
  const trial = state(handle);
  if (trial.ended) throw new Error('Trial already ended');
  if (!WORLDS.some(world => world.id === guess)) throw new Error('Choose H1, H2, H3 or H4');
  const view = viewTrial(handle);
  const optimum = enumeratePaths(trial.world.id);
  const evidenceSufficient=view.analysis.status==='identified'&&view.analysis.candidateIds[0]===trial.world.id;
  const scoreEligible=evidenceSufficient&&guess===trial.world.id;
  trial.finish = { guess, correct: scoreEligible, guessMatchesTruth:guess===trial.world.id, scoreEligible, scoreStatus:scoreEligible?'evidence-supported':'unscored', truthId: trial.world.id, label: trial.world.label, evidenceSufficient, minimumCost: optimum.minimumCost, cheapestPaths: optimum.cheapestPaths, minimalPaths: optimum.minimalPaths, excessCost: scoreEligible?Math.max(0,view.spent-optimum.minimumCost):null };
  trial.ended = true;
  return viewTrial(handle);
}
/** Field-by-field anonymous export; no caller text, identity, time, seed or filesystem path. */
export function exportLearning(handle) {
  const trial = state(handle);
  const view = viewTrial(handle);
  return { version: VERSION, mode: 'synthetic', virtualTimeUnit: 'minute', ended: view.ended, spent: view.spent, status: view.analysis.status, candidateCount: view.analysis.candidateIds.length, redundantCost: view.analysis.redundantCost, conflictCount: view.analysis.conflictSets.length, observations: trial.evidence.map((entry, i) => ({ testId: entry.testId, value: entry.value, origin: entry.origin, cost: testFor(entry.testId).cost, retracted: trial.retracted.includes(i) })), assessment: trial.finish ? { correct: trial.finish.correct, evidenceSufficient: trial.finish.evidenceSufficient, minimumCost: trial.finish.minimumCost, excessCost: trial.finish.excessCost } : null };
}
