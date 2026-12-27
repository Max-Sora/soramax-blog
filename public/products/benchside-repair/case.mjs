import { example, issues } from "./estimate.mjs";
import { empty, change, backup, readBackup, actions } from "./ledger.mjs";
import { hundredths, proposal, reconcile } from "./compare.mjs";
import * as stock from "./stock.mjs";
import { pricing } from "./status.mjs";

const format="soramax.repair/1";
const requireValue=(ok,msg="Invalid or unexpected fields.")=>{if(!ok)throw Error(msg)};
const object=x=>x!==null && typeof x==="object" && !Array.isArray(x);
const keys=(o,list)=>requireValue(object(o)&&Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k)));
const pick=(s,options)=>requireValue(typeof s==="string"&&options.includes(s));
const integer=(n,min=0,max=9999900)=>requireValue(Number.isSafeInteger(n)&&n>=min&&n<=max,"Check quantities and cent values.");
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const kinds=["SSD","RAM","FAN","BAT"];
export const labels=Object.fromEntries(Object.entries(issues).map(([k,v])=>[k,v[1]]));
export const optional="Optional data transfer (0.5 h)";
export const money=n=>n===null?"Pending":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n/100);
export const decimal=n=>String(Math.floor(n/100))+"."+String(n%100).padStart(2,"0");
export const blank=()=>({issue:"slow",visit:"dropoff",miles:"0",parts:"known",partLow:"",partHigh:"",hoursLow:"1",hoursHigh:"1.50",hourly:"80"});
export const fees=Object.fromEntries(Object.entries(issues).map(([k,v])=>[k,v[2]]));
export function parseAmount(value,max=9999900){
  requireValue(typeof value==="string"&&/^\d{1,10}(?:\.\d{1,2})?$/.test(value),"Use plain non-negative numbers with up to two decimals. USD only.");
  const n=hundredths(value);
  requireValue(n<=max,"Amount or hours above the allowed limit.");
  return n;
}
export function parseJSON(text){
  requireValue(typeof text==="string"&&text.length<=262144,"Use a JSON file up to 256 KiB.");
  // Reject duplicate properties and numeric literals JSON.parse would silently round.
  const frames=[];
  for(const token of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}\[\]]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)){
    const t=token[0];
    if(t==="{"||t==="["){frames.push(new Set());requireValue(frames.length<=18,"File is too deeply nested.");}
    else if(t==="}"||t==="]")frames.pop();
    else if(t.startsWith('"')){
      if(t.endsWith(":")){
        const k=JSON.parse(t.slice(0,-1)),set=frames.at(-1);
        requireValue(set&&!set.has(k)&&!["__proto__","constructor","prototype"].includes(k),"Duplicate or invalid JSON field.");
        set.add(k);
      }
    }else requireValue(/^\d{1,16}(\.\d{1,2})?$/.test(t)&&Number(t)<=Number.MAX_SAFE_INTEGER,"Unsupported numeric precision or sign.");
  }
  const item=JSON.parse(text);
  requireValue(object(item),"Expected one JSON object.");
  return item;
}
export function quoteInput(f){
  keys(f,Object.keys(blank()));
  pick(f.issue,Object.keys(issues));pick(f.visit,["onsite","dropoff"]);pick(f.parts,["known","none","unknown"]);
  const val=(key,max)=>parseAmount(f[key],max)/100;
  const q={issue:f.issue,visit:f.visit,miles:f.visit==="onsite"?val("miles",10000):0,parts:f.parts,
    partLow:f.parts==="known"?val("partLow"):null,partHigh:f.parts==="known"?val("partHigh"):null,
    hoursLow:val("hoursLow",10000),hoursHigh:val("hoursHigh",10000),hourly:val("hourly")};
  requireValue(q.hoursLow<=q.hoursHigh&&q.partLow<=q.partHigh,"Check lower and upper bounds.");
  return q;
}
export function formOf(q){
  const out=blank();
  for(const k of Object.keys(out))out[k]=q[k]===null?"":String(q[k]);
  return out;
}
export const billForm=actual=>({hours:decimal(actual.hours100),parts:decimal(actual.partsCents),extra:decimal(actual.extraCents),total:decimal(actual.totalCents)});
export const actualFrom=(form,version)=>({version,hours100:parseAmount(form.hours,10000),partsCents:parseAmount(form.parts),extraCents:parseAmount(form.extra),totalCents:parseAmount(form.total,9999999999)});
export const messages={
  unknown:"Price the parts before settlement.",consent:"Current quote needs explicit transfer approval. Declined work cannot be settled here.",
  stage:"Complete the repair first.",stale:"Quote changed. Review the current version.",hours:"Hours outside the quoted range.",
  parts:"Parts charge outside the quoted range.",extra:"Extra charge differs from approval.",range:"Claim outside the approved range.",
  mismatch:"Declared total differs from the line sum."
};
function validateBill(x){
  keys(x,["version","hours100","partsCents","extraCents","totalCents"]);
  integer(x.version,1,128);integer(x.hours100,0,10000);integer(x.partsCents);integer(x.extraCents);integer(x.totalCents,0,9999999999);
}
function costsFor(s,o,actual){
  const copy={...o,costs:{...o.costs,hours:actual.hours100}};
  const r=stock.report(s,copy);
  return {issued:r.issuedCost,labor:r.labor,trip:o.costs.trip,reserve:r.reserve,cost:r.cost};
}
export function audit(state,x){
  validateBill(x);
  const report=reconcile(backup(state.book),101,x);
  const cost=costsFor(state.inventory,state.inventory.orders[0],x);
  return {ok:report.ok,blocks:report.blocks,lines:report.result.lines,
    calculated:report.result.calculated,claimed:x.totalCents,cost,
    gross:cost.cost===null||report.result.calculated===null?null:report.result.calculated-cost.cost};
}

const scoreKeys=["r23_multi","time_spy"];
function med(v){
  const xs=[...v].sort((a,b)=>a-b);
  const h=Math.floor(xs.length/2);
  return xs.length?xs.length%2?xs[h]:(xs[h-1]+xs[h])/2:null;
}
export function handover(e){
  keys(e,["minutes","r23_multi","time_spy"]);integer(e.minutes,1,525600);
  const scores=scoreKeys.map(id=>{
    const v=e[id];requireValue(Array.isArray(v)&&v.length===2);
    for(const side of v){requireValue(Array.isArray(side)&&side.length<=25);for(const n of side)integer(n,1,10000000)}
    const counts=v.map(side=>side.length),medians=v.map(med);
    return {id,counts,medians,delta:Math.min(...counts)>=3?medians[1]-medians[0]:null};
  });
  requireValue(scores.some(r=>Math.min(...r.counts)>0),"Enter at least one paired benchmark.");
  return scores;
}
function scoresOf(text){
  if(!text.trim())return [];
  const cells=text.split(",");
  requireValue(cells.every(x=>/^\d{1,8}$/.test(x.trim())),"Use positive whole scores separated by commas.");
  return cells.map(Number);
}
export function evidenceOf(f){
  requireValue(/^\d{1,6}$/.test(f.minutes),"Use whole elapsed minutes, in chronological order.");
  const e={minutes:Number(f.minutes),r23_multi:[scoresOf(f.a),scoresOf(f.b)],time_spy:[scoresOf(f.c),scoresOf(f.d)]};
  handover(e);return e;
}
export const evidenceForm=e=>e?{minutes:String(e.minutes),a:e.r23_multi[0].join(", "),b:e.r23_multi[1].join(", "),c:e.time_spy[0].join(", "),d:e.time_spy[1].join(", ")}:{minutes:"",a:"",b:"",c:"",d:""};
export function inspectionScores(text){
  const x=parseJSON(text);keys(x,["tool","result"]);
  requireValue(x.tool==="inspection","Select a numeric inspection.json from PC inspection.");
  keys(x.result,["ram_gb","r23_multi","time_spy","disks"]);
  const scores=scoreKeys.map(k=>x.result[k]);
  requireValue(scores.some(x=>x!==null),"This file contains no benchmark score.");
  for(const n of scores)if(n!==null)integer(n,1,10000000);
  return scores.map(n=>n===null?"":String(n));
}
function apply(s,e){
  requireValue(object(e)&&typeof e.op==="string");
  const op=e.op, order=s.book.orders[0], sku=e.sku;
  const alter=command=>{s.inventory=stock.apply(s.inventory,{...command,rev:s.inventory.log.length,order:"IRV-101"})};
  const update=(action,data=null)=>{s.book=change(s.book,101,action,data,s.events.length+1)};
  requireValue(!s.receipt||op==="collect","Confirmed settlements are locked.");
  if(op==="create"||op==="revise"){
    keys(e,["op","quote"]);keys(e.quote,Object.keys(blank()));
    const q=quoteInput(formOf(e.quote));
    requireValue(Object.keys(q).every(k=>q[k]===e.quote[k]),"Quote contains invalid precision or inactive values.");
    requireValue(op==="create"?!order:!!order,"Start with one anonymous intake.");
    requireValue(!order||!["completed","collected"].includes(order.stage),"Completed quotes cannot change.");
    requireValue(!order||!exact(q,order.input),"Change a quote value first.");
    if(order&&q.parts==="none")requireValue(!s.inventory.orders[0].lines.length,"Return and release all parts, then remove demand first.");
    update(op,q);
    if(!order)alter({type:"create"});
    alter({type:"price",quote:{...example(),...q},costs:s.inventory.orders[0].costs});
  }else{
    requireValue(!!order,"Intake missing.");
    if(["diagnose","review","approve","withdraw","decline","complete","collect"].includes(op)){
      keys(e,["op"]);
      requireValue(actions(order).includes(op),"Action unavailable at this stage.");
      if(op==="complete"){
        const r=stock.report(s.inventory,s.inventory.orders[0]);
        requireValue(!r.pending&&!r.missing,"Issue all required parts first.");
      }
      if(op==="collect")requireValue(s.receipt||order.decision==="decline","Confirm the settlement before collection.");
      update(op);
    }else if(["receive","add","cut","reserve","release","issue","back"].includes(op)){
      keys(e,op==="receive"?["op","sku","n","unit"]:["op","sku","n"]);
      requireValue(order.stage==="repairing","Make a quote decision before issuing stock.");
      pick(sku,kinds);integer(e.n,1,999);if(op==="receive")integer(e.unit);
      try{alter({type:op,sku,n:e.n,unit:e.unit})}catch{throw Error("Check stock, demand and reserved quantity. No parts changed.");}
    }else if(op==="test"){
      keys(e,["op","evidence"]);requireValue(["repairing","completed"].includes(order.stage),"Handover requires an active or completed repair.");
      s.scores=handover(e.evidence);s.evidence=e.evidence;
    }else if(op==="settle"){
      keys(e,["op","actual"]);
      const result=audit(s,e.actual);
      requireValue(result.ok,result.blocks.map(k=>messages[k]).join(" "));
      s.actual=e.actual;s.receipt=result;
    }else throw Error("Unsupported case event.");
  }
  s.events.push(e);
}
export function replay(events){
  requireValue(Array.isArray(events)&&events.length>0&&events.length<=128,"Use 1 to 128 events per case.");
  const s={book:empty(),inventory:stock.empty(),events:[],receipt:null,actual:null,evidence:null,scores:[]};
  for(const e of events)apply(s,e);
  const order=s.book.orders[0];
  const report=stock.report(s.inventory,s.inventory.orders[0]);
  const count=Object.fromEntries(kinds.map(k=>[k,stock.overview(s.inventory,k)]));
  const price=pricing(order);
  return {...s,order,report,count,price,version:order.versions.length,actions:actions(order),
    ready:!report.missing&&report.pending===0,proposal:proposal(backup(s.book),101)};
}
export const start=q=>replay([{op:"create",quote:q}]);
export const step=(s,e)=>replay([...s.events,e]);
export function exampleCase(done=false){
  const first=quoteInput({...blank(),visit:"onsite",miles:"5",partLow:"55",partHigh:"85"});
  const events=[{op:"create",quote:first},{op:"diagnose"},{op:"review"}];
  if(done)events.push({op:"approve"},{op:"revise",quote:{...first,partLow:65,partHigh:95}},{op:"approve"},
    {op:"receive",sku:"SSD",n:1,unit:3450},...["add","reserve","issue"].map(op=>({op,sku:"SSD",n:1})),
    {op:"test",evidence:{minutes:80,r23_multi:[[10950,11000,11050],[11100,11150,11200]],time_spy:[[8100,8080,8120],[8130,8140,8150]]}},
    {op:"complete"});
  return replay(events);
}
export function summary(s){
  return {format:"soramax.repair-summary/1",currency:"USD",unit:"cent",stage:s.order.stage,
    version:s.version,transfer:s.order.decision,allowed:s.price.total,issuedCost:s.report.issuedCost,
    items:s.report.lines.map(l=>({sku:l.sku,quantity:l.qty,issued:l.issued})),
    scores:s.scores,settlement:s.receipt};
}
export const packet=s=>({format,currency:"USD",unit:"cent",events:s.events,result:summary(s)});
export function loadCase(text){
  let data;
  try{data=parseJSON(text)}catch(e){throw Error(e instanceof SyntaxError?"Invalid JSON file.":e.message)}
  if(data.format===format){
    keys(data,["format","currency","unit","events","result"]);
    requireValue(data.currency==="USD"&&data.unit==="cent","Use USD and integer cents only.");
    const state=replay(data.events);
    requireValue(exact(data.result,summary(state)),"Case result does not match replay.");
    return {state,source:"Replay checked. Only the anonymous events were restored."};
  }
  if(data.format==="benchside-ledger/1"){
    requireValue(Array.isArray(data.events)&&data.events.length<=128,"Use a small anonymous ledger.");
    const book=readBackup(text);
    requireValue(book.orders.length===1,"Only single-order ledgers are supported. Export one synthetic order.");
    return {state:start(book.orders[0].input),source:"Imported the current quote only. No stock, authorization or payment was inferred."};
  }
  requireValue(["repair-quote","repair-status"].includes(data.tool),"Use a repair case, single-order ledger or Repair estimate export.");
  keys(data,["tool","inputs","result"]);
  const f=data.inputs;
  keys(f,Object.keys(blank()).concat(["fee","dispatch","perMile"]));
  requireValue(Object.values(f).every(x=>typeof x==="string"&&x.length<48),"Invalid estimate input.");
  const q=quoteInput(formOf(f));
  requireValue(parseAmount(f.fee)===fees[q.issue]*100&&(q.visit==="dropoff"||(parseAmount(f.dispatch)===1500&&parseAmount(f.perMile)===200)),
    "Custom diagnostic or travel rates are not supported. Keep this estimate in the original tool.");
  const state=start(q);
  requireValue(exact(data.result?.quote,state.order.quote),"Estimate lines differ from recomputed USD amounts.");
  return {state,source:"Imported base estimate in USD. Start a new decision; old approvals do not transfer."};
}
