import {day} from './vendor/calendar.mjs';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,a)=>{if(!obj(v)||Object.keys(v).some(k=>!a.includes(k)))throw Error('费用包字段不符，禁止身份或附加文本');};
const int=(v,max=1e9)=>{if(!Number.isSafeInteger(v)||v<0||v>max)throw Error('费用/权重须为范围内整数，拒绝布尔值');return v;};
const person=p=>{if(!/^P[1-8]$/.test(p))throw Error('仅允许P1–P8别名');return p;};
export function reconcileExpense(basis){
 keys(basis,['schema','currency','redacted','trips','budgets']);if(basis.schema!=='rentscope.moving-expense-basis.v1'||basis.currency!=='USD'||basis.redacted!==true)throw Error('费用基础协议不符');
 if(!Array.isArray(basis.trips)||basis.trips.length<1||basis.trips.length>4)throw Error('仅支持1–4趟');
 const moves={},allocations=[];let fleetCents=0;
 for(const trip of basis.trips){keys(trip,['date','costCents','weights']);day(trip.date);int(trip.costCents);fleetCents+=trip.costCents;int(fleetCents);if(!obj(trip.weights)||!Object.keys(trip.weights).length||Object.keys(trip.weights).length>8)throw Error('缺少分摊证据');
  const names=Object.keys(trip.weights).sort();let total=0n;for(const p of names){person(p);int(trip.weights[p],8000000);if(!trip.weights[p])throw Error('体积权重须大于0');total+=BigInt(trip.weights[p]);}
  const shares={},remainders=[];let used=0;for(const p of names){const n=BigInt(trip.costCents)*BigInt(trip.weights[p]);shares[p]=Number(n/total);used+=shares[p];remainders.push({p,r:n%total});}
  remainders.sort((a,b)=>a.r===b.r?a.p.localeCompare(b.p):a.r>b.r?-1:1);for(let i=0;i<trip.costCents-used;i++)shares[remainders[i].p]++;
  for(const p of names){moves[p]??={};moves[p][trip.date]=(moves[p][trip.date]??0)+shares[p];int(moves[p][trip.date]);}
  allocations.push({date:trip.date,costCents:trip.costCents,shares});
 }
 keys(basis.budgets,Object.keys(moves));const participants=Object.keys(moves).sort().map(p=>{const budget=basis.budgets[p]??null;if(budget!==null)int(budget);const rows=Object.entries(moves[p]).sort().map(([date,cents])=>({date,cents}));const totalCents=rows.reduce((s,r)=>s+r.cents,0);return {participant:p,moves:rows,totalCents,budgetCents:budget,remainingCents:budget===null?null:budget-totalCents,budgetStatus:budget===null?'Unknown':budget>=totalCents?'Met':'Conflict'};});
 if(participants.reduce((s,p)=>s+p.totalCents,0)!==fleetCents)throw Error('分账不守恒');
 return {fleetCents,allocations,participants};
}
export function exportExpense(basis){return {schema:'rentscope.moving-expense-transfer.v1',redacted:true,basis:structuredClone(basis),result:reconcileExpense(basis)};}
export function readExpense(packet){keys(packet,['schema','redacted','basis','result']);if(packet.schema!=='rentscope.moving-expense-transfer.v1'||packet.redacted!==true)throw Error('费用转出协议不符');const r=reconcileExpense(packet.basis);if(JSON.stringify(r)!==JSON.stringify(packet.result))throw Error('费用转出回读不一致');return r;}
export function expenseFragment(packet,participant){person(participant);const p=readExpense(packet).participants.find(p=>p.participant===participant);if(!p)throw Error('参加者不存在');return {moves:structuredClone(p.moves)};}
