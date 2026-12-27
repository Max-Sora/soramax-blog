import { previewTransfer, parseSnapshot } from './transfer.mjs';
import { createEngine, validateSettings } from './compare.mjs';

const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fields=(v,names)=>{if(!obj(v)||Object.keys(v).some(k=>!names.includes(k)))throw Error('对象或字段不符合协议');};
const money=v=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e7||Math.abs(v*100-Math.round(v*100))>1e-6)throw Error('金额须为0–10000000美元且最多两位小数');return v;};
const financial=['rent','priceUnit','utilities','parking','deposit','knownFees'];

export function parseDecisions(text){
  const scan=parseSnapshot(text);
  if(scan.issues.some(e=>['empty','too_large','invalid_json','duplicate_field','dangerous_key','too_deep'].includes(e.code)))throw Error('确认JSON不安全或有重复字段');
  return JSON.parse(text.replace(/^\uFEFF/u,''));
}

/** Input text is held transiently; no identity field is returned, including on failure. */
export function inspectTransfer(text){
  const p=previewTransfer(text);
  if(!p.ok)throw Error('迁移校验失败：'+[...new Set(p.issues.map(e=>e.code))].join(','));
  if(p.listings.length<2||p.listings.length>5)throw Error('须提供2–5条待比较房源');
  const seen=new Set();
  const candidates=p.listings.map((l,i)=>{
    const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
    const fingerprints=[`provider:${l.source}:${l.providerId}`];
    if(l.sourceUrl)fingerprints.push('url:'+l.sourceUrl);
    if(l.duplicateGroup)fingerprints.push('group:'+l.duplicateGroup);
    if(!/未提供|unknown|not provided|search area/iu.test(l.address))fingerprints.push('address:'+norm(l.address)+'|'+l.zip);
    for(const f of fingerprints){if(seen.has(f))throw Error('疑似重复房源，须在迁移工具内核对；不自动合并');seen.add(f);}
    for(const k of ['rent','utilities','parking','deposit'])if(l[k]!==null)money(l[k]);
    for(const v of Object.values(l.knownFees??{}))if(v!==null)money(v);
    const m=/^(\d+)\s*months?$/iu.exec(l.leaseTerm.trim());
    return {alias:`C${i+1}`,contractMonths:m?Number(m[1]):null,...Object.fromEntries(financial.map(k=>[k,k==='knownFees'?{application:l.knownFees?.application??null,other:l.knownFees?.other??null}:l[k]]))};
  });
  return {schema:'rentscope.transfer-preview.v1',format:p.incomingFormat,candidates};
}

/** Only the original injected cost engine calculates costs. No inferred currency or expenses. */
export function buildComparison(text,decisions,rules){
  const preview=inspectTransfer(text);
  fields(decisions,['schema','items','settings','acknowledgeUnknownFees']);
  if(decisions.schema!=='rentscope.transfer-decisions.v1'||decisions.acknowledgeUnknownFees!==true)throw Error('须确认未知费用区间是假设');
  fields(decisions.settings,['utilities','parking','deposit','transport','oneTimeFees','refund']);
  validateSettings(decisions.settings);
  for(const k of ['utilities','parking','deposit','transport','oneTimeFees'])decisions.settings[k].forEach(money);
  if(!Array.isArray(decisions.items)||decisions.items.length!==preview.candidates.length)throw Error('每条候选须明确确认');
  const ids=new Set();const engine=createEngine(rules);
  const requests=decisions.items.map(d=>{
    fields(d,['alias','currency','months','people','confirmTerm','acknowledgeMonthlyEstimate']);
    if(ids.has(d.alias))throw Error('重复确认项');ids.add(d.alias);
    const c=preview.candidates.find(c=>c.alias===d.alias);if(!c)throw Error('候选别名无效');
    if(d.currency!=='USD')throw Error('币种不明或不支持；须确认USD，不执行汇率转换');
    if(d.confirmTerm!==true||!Number.isInteger(d.months)||d.months<1||d.months>120||!Number.isInteger(d.people)||d.people<1||d.people>12)throw Error('须确认1–120整月租期及1–12人数');
    if(c.contractMonths!==null&&c.contractMonths!==d.months)throw Error('确认租期与原合同不符');
    if(['semester','year'].includes(c.priceUnit)){
      if(d.acknowledgeMonthlyEstimate!==true||d.months!==(c.priceUnit==='semester'?5:12))throw Error('学期/学年仅支持确认原5/12月估算口径，非付款计划');
    }
    return {alias:c.alias,currency:'USD',months:d.months,people:d.people,financial:Object.fromEntries(financial.map(k=>[k,c[k]]))};
  });
  if(new Set(requests.map(r=>r.months)).size!==1)throw Error('不可比租期：本桥仅支持相同合同月数，不截短或延长原合同');
  const comparison=requests.map(r=>{
    const out=engine.compare({...r.financial,id:r.alias,title:r.alias},{months:r.months,people:r.people,settings:decisions.settings});
    return {alias:r.alias,priceUnit:out.priceUnit,months:out.months,people:out.people,monthlyRent:out.monthlyRent,knownOnce:out.knownOnce,range:out.range,unknownFields:out.unknownFields};
  });
  for(const c of comparison)for(const end of c.range)for(const v of Object.values(end))if(typeof v!=='number'||!Number.isFinite(v)||v>Number.MAX_SAFE_INTEGER)throw Error('派生费用超限');
  return {schema:'rentscope.transfer-comparison.v1',redacted:true,dataStatus:'user_submitted_unverified',currency:'USD',requests,settings:structuredClone(decisions.settings),comparison,limitations:['非LIVE数据；合成样例仅供回归。','月租与一次性申请/其他费分离；押金另列，默认退还假设须确认。','未知一次性费用使用额外预留区间，不当作已确认零费用。','保留金额和租期，不能保证匿名。','不含地址/联系人/原始文本；不能还原原localStorage或完整offline-workspace日历输入。','semester/5与year/12仅月化估算，不代表实际付款安排。']};
}

export function readComparison(report,rules){
  fields(report,['schema','redacted','dataStatus','currency','requests','settings','comparison','limitations']);
  if(report.schema!=='rentscope.transfer-comparison.v1'||report.redacted!==true||report.currency!=='USD')throw Error('比较协议不符');
  fields(report.settings,['utilities','parking','deposit','transport','oneTimeFees','refund']);validateSettings(report.settings);
  for(const k of ['utilities','parking','deposit','transport','oneTimeFees'])report.settings[k].forEach(money);
  if(!Array.isArray(report.requests)||report.requests.length<2||report.requests.length>5||!Array.isArray(report.comparison))throw Error('回读条数错误');
  const engine=createEngine(rules),seen=new Set();
  const actual=report.requests.map(r=>{
    fields(r,['alias','currency','months','people','financial']);fields(r.financial,financial);
    if(!/^C[1-5]$/u.test(r.alias)||seen.has(r.alias)||r.currency!=='USD')throw Error('回读别名或币种错误');seen.add(r.alias);
    if(!['month','bed','semester','year'].includes(r.financial.priceUnit))throw Error('价格单位错误');
    for(const k of ['rent','utilities','parking','deposit'])if(r.financial[k]!==null)money(r.financial[k]);
    if(r.financial.rent===null)throw Error('缺月租');
    fields(r.financial.knownFees,['application','other']);for(const v of Object.values(r.financial.knownFees))if(v!==null)money(v);
    return engine.compare({...r.financial,id:r.alias,title:r.alias},{months:r.months,people:r.people,settings:report.settings});
  });
  if(new Set(actual.map(a=>a.months)).size!==1)throw Error('不可比租期');
  const projection=a=>({alias:a.id,priceUnit:a.priceUnit,months:a.months,people:a.people,monthlyRent:a.monthlyRent,knownOnce:a.knownOnce,range:a.range,unknownFields:a.unknownFields});
  if(JSON.stringify(actual.map(projection))!==JSON.stringify(report.comparison))throw Error('回读费用不一致');
  return actual;
}
