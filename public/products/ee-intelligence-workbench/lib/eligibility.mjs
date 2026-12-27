import {validate} from './history.mjs';
export function classifyRows(history){
 if(!history)return [];validate(history);const independent=history.sourceEvidence?.type==='independent-observations',seen=new Set();
 return history.attempts.map((a,index)=>{const group=history.attempts.filter(x=>x.attempt===a.attempt),duplicate=seen.has(a.attempt);seen.add(a.attempt);const conflict=new Set(group.map(x=>x.outcome)).size>1,eligible=independent&&!conflict&&group.every(x=>x.complete&&x.durationSeconds>=60&&x.outcome!=='unknown');
 const reason=!independent?'unverified-source':conflict?'conflict':group.some(x=>!x.complete)?'incomplete':group.some(x=>x.durationSeconds<60)?'short-duration':group.some(x=>x.outcome==='unknown')?'unknown':duplicate?'duplicate':'eligible';
 const reasons={ 'unverified-source':['旧记录自述，未证实','Legacy self-report, unverified'],conflict:['同次结果冲突','Conflicting outcomes in this attempt'],incomplete:['观测不完整','Incomplete observation'],'short-duration':['不足60秒','Less than 60 seconds'],unknown:['结果未知','Unknown outcome'],duplicate:['重复编号，不重复计数','Duplicate attempt, not counted again'],eligible:['独立合成观测满足规则','Independent synthetic observation meets rules']};
 const counted=eligible&&!duplicate;return {index,attempt:a.attempt,originalOutcome:a.outcome,inDenominator:counted,reason,zh:`${reasons[reason][0]}；${counted?'计入分母一次':'不计入分母'}。原行结果：${a.outcome}。`,en:`${reasons[reason][1]}; ${counted?'included once in denominator':'excluded from denominator'}. Original row outcome: ${a.outcome}.`};
 });
}
export function qualifyCases(cases,audit,history){const rows=classifyRows(history);const links=audit.links.map(l=>l.kind==='attempt'?{...l,eligibility:rows[l.index]}:l);return {cases:cases.map(c=>({...c,timeline:c.timeline.map(t=>({...t,...(links.find(l=>l.evidenceId===t.evidence[0])?.eligibility?{qualification:links.find(l=>l.evidenceId===t.evidence[0]).eligibility}:{})}))})),audit:{...audit,links,rowEligibility:rows}};}
