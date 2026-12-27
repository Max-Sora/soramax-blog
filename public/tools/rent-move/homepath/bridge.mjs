import {parse} from '../workflow.mjs';
import {adaptRentScope} from './legacy/rentscope-adapter.mjs';
import {fields} from './legacy/adapter.mjs';
import {ledgerFields} from './legacy/calendar-validation.mjs';
import {syntheticCalendar} from './example.mjs';
export const packetSchema='homepath.calendar-review.v1';
export const maxBytes=2097152;
const standard=syntheticCalendar();
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function keys(v,allowed,label){if(!object(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw Error(label+': 对象或字段不符，拒绝身份及未知字段');}
function canonical(v){if(Array.isArray(v))return v.map(canonical);if(object(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));return v;}
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function parseInput(text){if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)throw Error('输入最多2MiB');return parse(text);}
export function reviewCalendar(calendar,supplement={},confirmed=false){
 if(confirmed!==true)throw Error('须明确确认输入属于本人或已获授权、已去标识、单人USD及日期费用假设');
 keys(calendar,['schema','redacted','disclosure','unit','assumptions','daily','months','totals','peakFundingCents','overlapDays'],'calendar');
 if(calendar.redacted!==true)throw Error('仅接受真实模块的 redacted 日历导出');
 // Free-text provenance must match upstream constants; no identity-bearing notes are retained.
 if(calendar.disclosure!==standard.disclosure||!same(calendar.assumptions,standard.assumptions))throw Error('说明或假设与已签模块不一致；请在原模块重新导出');
 if(!Array.isArray(calendar.daily)||calendar.daily.length>3662||!Array.isArray(calendar.months)||calendar.months.length>121)throw Error('日历范围无效或过大');
 for(const r of calendar.daily)keys(r,['date',...ledgerFields,'activeLeaseCount','depositHeldCents','cumulativeCashCents'],'daily');
 for(const r of calendar.months)keys(r,['month',...ledgerFields,'overlapDays','depositHeldEndCents'],'months');
 keys(calendar.totals,ledgerFields,'totals');
 keys(supplement,fields.map(f=>f[1]),'supplement');
 const result=adaptRentScope('lease-calendar',calendar,supplement);
 if(result.errors.length)throw Error(result.errors.join('; '));
 return {schema:packetSchema,calendar:structuredClone(calendar),supplement:structuredClone(supplement),result};
}
export function reviewText(text,supplementText='{}',confirmed=false){
 const source=parseInput(text);
 if(source?.schema===packetSchema){
  keys(source,['schema','calendar','supplement','result'],'packet');
  const checked=reviewCalendar(source.calendar,source.supplement,confirmed);
  if(!same(checked.result,source.result))throw Error('回读复算不一致；禁止信任保存的ready或金额');
  return checked;
 }
 return reviewCalendar(source,parseInput(supplementText),confirmed);
}
export function exportReview(packet){return JSON.stringify(reviewText(JSON.stringify(packet),'{}',true),null,2);}
// Atomic result ownership: reject leaves the previous validated packet untouched.
export function createSession(){let current=null;return {
 accept(text,supplement,confirmed){const next=reviewText(text,supplement,confirmed);current=next;return structuredClone(next);},
 get current(){return current===null?null:structuredClone(current);},
 export(){if(!current)throw Error('暂无已验证结果');return exportReview(current);}
};}
