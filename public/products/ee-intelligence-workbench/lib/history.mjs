// Synthetic-only module; no filesystem or UI dependencies.
import {scopeContext,scopeLines} from './history-scope.mjs';
import {verifySource,rebuild} from './history-evidence.mjs';
const fail = () => { throw new Error('Invalid synthetic input'); };
const keys = (o, allowed) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every(k => allowed.includes(k));
const integer = n => Number.isInteger(n) && n >= 0 && n <= 100000;
const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
export function validate(input) {
  if (!keys(input, ['version','kind','scope','attempts','replayScope','scopeContext','sourceEvidence']) || input.version !== 1 || input.kind !== 'simulation' || !Array.isArray(input.attempts) || input.attempts.length>5000) fail();
  if (input.replayScope != null) { const r=input.replayScope; if (!keys(r,['includedRecords','totalRecords','partial']) || !integer(r.includedRecords) || !integer(r.totalRecords) || r.totalRecords<r.includedRecords || r.partial !== (r.totalRecords>r.includedRecords)) fail(); }
  const s = input.scope;
  if (!keys(s,['included','total','partial']) || !integer(s.included) || !integer(s.total) || s.included !== input.attempts.length || s.total < s.included || typeof s.partial !== 'boolean' || s.partial !== (s.total > s.included)) fail();
  for (const a of input.attempts) {
    if (!keys(a,['attempt','minute','durationSeconds','outcome','complete']) || !integer(a.attempt) || a.attempt < 1 || !integer(a.minute) || !integer(a.durationSeconds) || !['failure','success','unknown'].includes(a.outcome) || typeof a.complete !== 'boolean') fail();
  }
  if(input.scopeContext!==undefined && stable(input.scopeContext)!==stable(scopeContext(input))) fail();
  verifySource(input);
  return input;
}
export function wilson(successes, n) {
  if (!n) return null;
  const z=1.959963984540054, p=successes/n, d=1+z*z/n;
  const center=(p+z*z/(2*n))/d, margin=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return [Math.max(0,center-margin),Math.min(1,center+margin)];
}
export function summarize(input) {
  validate(input);
  const verifiedSource=verifySource(input);
  const groups = new Map();
  for (const a of input.attempts) groups.set(a.attempt, [...(groups.get(a.attempt) ?? []), a]);
  let failures=0, successes=0, unknown=0, duplicates=0, fragments=0;
  const timeline=[];
  for (const rows of groups.values()) {
    const unique=[...new Map(rows.map(a=>[JSON.stringify([a.attempt,a.minute,a.durationSeconds,a.outcome,a.complete]),a])).values()];
    duplicates += rows.length-unique.length;
    const values=new Set(unique.map(a=>a.outcome));
    const comparable=verifiedSource && unique.every(a=>a.complete && a.durationSeconds>=60) && !values.has('unknown') && values.size===1;
    const status=comparable ? unique[0].outcome : 'unknown';
    if (unique.some(a=>!a.complete)) fragments++;
    if (status==='failure') failures++; else if (status==='success') successes++; else unknown++;
    timeline.push({minute:Math.min(...unique.map(a=>a.minute)),status,observationSeconds:Math.max(...unique.map(a=>a.durationSeconds)), evidenceCount:unique.length});
  }
  timeline.sort((a,b)=>a.minute-b.minute);
  const denominator=failures+successes;
  return {kind:'simulation', scope:structuredClone(input.scope), ...(input.replayScope?{replayScope:{...input.replayScope},scopeContext:scopeContext(input)}:{}), failures, successes, denominator, unknown, duplicateRecords:duplicates, fragmentAttempts:fragments, rate:denominator ? failures/denominator : null, interval95:wilson(failures,denominator), timeline, notices:[...(input.scope.partial||input.replayScope?.partial?['片段范围：不能代表完整记录，也不能与完整范围直接比较。']:[]),...(!input.sourceEvidence&&!input.replayScope?['旧历史缺少来源证据，未验证尝试不进入分母。 / Legacy history has no source evidence; unverified attempts are excluded.']:[]),...scopeLines(input,'zh'),...scopeLines(input,'en'),...(unknown?['未知、冲突、少于 60 秒或不完整的尝试不进入分母。']:[]),'独立尝试与观测时长均为模拟声明，区间不代表实物故障概率。']};
}
export function fromReplay(replay) {
  // Replay's supports/against concern hypotheses, not boot success/failure.
  const wrapper = replay?.purpose === 'anonymous-evidence-handoff';
  const scenario=wrapper ? replay.scenario : replay;
  if (scenario?.version!==1 || scenario?.kind!=='simulation' || !Array.isArray(scenario.records) || scenario.records.length>200 || (wrapper && replay.kind!==undefined && replay.kind!=='simulation')) fail();
  if (wrapper && (!replay.scope || replay.scope.includedRecords!==scenario.records.length || !integer(replay.scope.totalRecords) || replay.scope.totalRecords<scenario.records.length || replay.scope.partial!==(replay.scope.totalRecords>scenario.records.length))) fail();
  const totalRecords=wrapper?replay.scope.totalRecords:scenario.coverage?.totalRecords??scenario.records.length;
  if(!integer(totalRecords)||totalRecords<scenario.records.length || (scenario.coverage && (scenario.coverage.totalRecords!==totalRecords || scenario.coverage.partial!==(totalRecords>scenario.records.length)))) fail();
  const sessions=new Map();
  for (const r of scenario.records) {
    if (r?.source!=='simulation' || !integer(r.session) || r.session<1 || !integer(r.minute) || !['supports','against','unknown'].includes(r.result) || typeof r.complete!=='boolean') fail();
    sessions.set(r.session, Math.min(sessions.get(r.session) ?? r.minute, r.minute));
  }
  const attempts=[...sessions.values()].sort((a,b)=>a-b).map((minute,i)=>({attempt:i+1,minute,durationSeconds:0,outcome:'unknown',complete:false}));
  // Original scope counts evidence rows, not sessions; preserve as notice, not attempt totals.
  const replayScope={includedRecords:scenario.records.length,totalRecords,partial:totalRecords>scenario.records.length};
  const sourceEvidence={type:'hypothesis-replay',scope:replayScope,records:scenario.records.map(({session,minute,result,complete,source})=>({session,minute,result,complete,source}))};
  return exportSafe({version:1,kind:'simulation',scope:{included:attempts.length,total:attempts.length,partial:false},attempts,replayScope,sourceEvidence});
}
export function exportSafe(input) {
  validate(input);
  return {version:1,kind:'simulation',scope:{included:input.scope.included,total:input.scope.total,partial:input.scope.partial},attempts:input.attempts.map(({attempt,minute,durationSeconds,outcome,complete})=>({attempt,minute,durationSeconds,outcome,complete})),...(input.replayScope ? {replayScope:{...input.replayScope},scopeContext:scopeContext(input)} : {}),...(input.sourceEvidence?{sourceEvidence:structuredClone(input.sourceEvidence)}:{})};
}
export function fromObservations(records){const sourceEvidence={type:'independent-observations',records:structuredClone(records)};return exportSafe({version:1,kind:'simulation',...rebuild(sourceEvidence),sourceEvidence});}
