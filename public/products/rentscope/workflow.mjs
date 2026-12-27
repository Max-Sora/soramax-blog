import {candidateAliases} from './identity.mjs';
import {previewTransfer,parseSnapshot} from './vendor/transfer.mjs';
import {createEngine,breakEven,sensitivity} from './vendor/compare.mjs';
import * as rules from './vendor/cost.mjs';
import {createCalendar,redactedExport,day} from './vendor/calendar.mjs';
import {prepareComparison,readback} from './vendor/preferences.mjs';
export function applyPreferences(listingText,config,preferences,candidateIds){
 const input={schema:'rentscope.offline-workspace.v1',listingText,comparison:{items:config.items,settings:config.settings},calendarPlan:config.plan};
 const selected=prepareComparison(JSON.stringify(input),preferences,candidateIds);
 const checked=readback(selected.workspaceText);const updated={...structuredClone(config),items:checked.comparison.items};
 const aliases=candidateAliases(previewTransfer(listingText).listings);
 const review={...selected.review,candidates:selected.review.candidates.map((row,i)=>({...row,alias:aliases.get(checked.comparison.items[i].listingId)}))};
 return {config:updated,review};
}
const engine=createEngine(rules),calendar=createCalendar({previewTransfer,compareEngine:engine});
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function keys(v,allowed){if(!object(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw Error('未知字段或对象格式错误');}
export function parse(text){const s=parseSnapshot(text);if(s.issues.some(i=>['empty','too_large','invalid_json','duplicate_field','dangerous_key','too_deep'].includes(i.code)))throw Error('JSON语法、重复字段或安全限制不符');return JSON.parse(text.replace(/^\uFEFF/u,''));}
function moves(rows){if(!Array.isArray(rows)||rows.length>30)throw Error('搬家费用最多30项');const seen=new Set();for(const r of rows){keys(r,['date','cents']);day(r.date);if(seen.has(r.date))throw Error('重复搬家日期，禁止重复计入');seen.add(r.date);if(!Number.isSafeInteger(r.cents)||r.cents<0||r.cents>1e9)throw Error('搬家费须为0–10亿整数美分，拒绝布尔值');}}
export function importMoves(config,fragment,replace=false){keys(fragment,['moves']);moves(fragment.moves);moves(config.plan.moves);if(config.plan.moves.length&&!replace)throw Error('已有搬家费；须明确选择替换，禁止追加');const c=structuredClone(config);c.plan.moves=structuredClone(fragment.moves);return c;}
export function calculate(listingText,config){
 keys(config,['currency','acknowledged','items','settings','plan']);if(config.currency!=='USD'||config.acknowledged!==true)throw Error('须明确确认USD及费用/合同假设');
 keys(config.settings,['utilities','parking','deposit','transport','oneTimeFees','refund']);
 const p=previewTransfer(listingText);if(!p.ok)throw Error('房源导入失败：'+[...new Set(p.issues.map(e=>e.code))].join(','));
 for(const l of p.listings)for(const v of [l.rent,l.utilities,l.parking,l.deposit,...Object.values(l.knownFees??{})])if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e7))throw Error('房源费用须为0–10000000美元或未知null');
 if(!Array.isArray(config.items)||config.items.length<2||config.items.length>5)throw Error('比较须选择2–5套');
 moves(config.plan.moves);const seen=new Set();const aliases=candidateAliases(p.listings);
 const comparison=config.items.map((i,index)=>{keys(i,['listingId','months','people']);if(seen.has(i.listingId))throw Error('重复比较项');seen.add(i.listingId);const l=p.listings.find(l=>l.id===i.listingId);if(!l)throw Error('房源ID不存在');const r=engine.compare(l,{months:i.months,people:i.people,settings:config.settings});return {...r,id:aliases.get(l.id),title:aliases.get(l.id)};});
 const ledger=redactedExport(calendar.generate(listingText,config.plan));
 const cross=breakEven(comparison[0],comparison[1]);
 const l=p.listings.find(l=>l.id===config.items[0].listingId);
 const curve=sensitivity(engine,l,{months:config.items[0].months,people:config.items[0].people,settings:config.settings});
 return {schema:'rentscope.workflow-report.v1',redacted:true,comparison,calendar:ledger,breakEven:cross,sensitivity:curve,limits:['各候选按自己的合同月数估算，不将总额视为同租期比较；盈亏平衡仅在共同月数内解释。','已知水电费不会随假设滑动；敏感性水平线代表该字段已知。','按床不重复分摊；semester/5与year/12仅月化，非真实预付安排。','日期首末均计费，UTC；每份最多731天，整体最多3661天；比较最多120整月。','车辆优化需本地Python；浏览器仅接收已确认个人moves费用，不声明优化结果。']};
}
// Finance-only replay: never export original addresses, names, URLs, raw notes or IDs.
const finance=['rent','priceUnit','utilities','parking','deposit','knownFees'];
export function exportReplay(listingText,config){
 const report=calculate(listingText,config),p=previewTransfer(listingText);const aliases=candidateAliases(p.listings);
 const clean=p.listings.map(l=>({alias:aliases.get(l.id),...Object.fromEntries(finance.filter(k=>Object.hasOwn(l,k)).map(k=>[k,l[k]]))}));
 const c=structuredClone(config);c.items.forEach(i=>i.listingId=aliases.get(i.listingId));c.plan.leases.forEach(l=>l.listingId=aliases.get(l.listingId));
 return {schema:'rentscope.workflow-replay.v1',currency:'USD',financial:clean,config:c,report};
}
export function reloadReplay(doc){
 keys(doc,['schema','currency','financial','config','report']);if(doc.schema!=='rentscope.workflow-replay.v1'||doc.currency!=='USD'||!Array.isArray(doc.financial)||doc.financial.length>1000)throw Error('回放协议错误');
 const listings=doc.financial.map(l=>{keys(l,['alias',...finance]);if(typeof l.alias!=='string'||!/^C[1-9]\d{0,3}$/.test(l.alias))throw Error('别名错误');return {id:l.alias,providerId:l.alias,title:l.alias,source:'Finance replay (unverified)',sourceUrl:'',address:'未提供',city:'未提供',state:'',zip:'00000',coordinates:{lat:0,lng:0},bedrooms:0,bathrooms:1,propertyType:'Unknown',leaseTerm:'Not retained',availability:'Not retained',lastVerified:'2000-01-01',dataStatus:'user_submitted',licenseStatus:'User financial replay; no listing identity or location retained',tags:['FINANCIAL_REPLAY'],...Object.fromEntries(finance.filter(k=>Object.hasOwn(l,k)).map(k=>[k,l[k]]))};});
 const text=JSON.stringify(listings),report=calculate(text,doc.config);
 if(report.comparison.some((r,i)=>r.id!==doc.config.items[i].listingId))throw Error('候选身份与配置引用不一致');
 if(JSON.stringify(report)!==JSON.stringify(doc.report))throw Error('回读复算不一致（含候选身份/金额关联），当前输入保持不变；旧版歧义档须在原来源重新导出');
 return {listingText:text,config:structuredClone(doc.config),report};
}
