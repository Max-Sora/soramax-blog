// Validate the actual complete RentScope ledger, using exact integer arithmetic.
export const ledgerFields = Object.freeze(['rentCents','discountCents','feesCents','movingCents','depositPaidCents','depositReturnedCents','depositForfeitCents','cashOutCents','cashInCents','netCostCents','cashNetCents']);
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const integer = (x, signed = false) => Number.isSafeInteger(x) && (signed || x >= 0);
export function validateCalendar(source) {
  const errors=[];
  if (!object(source) || source.schema !== 'rentscope.lease-calendar.v1' || source.unit !== 'integer USD cents; one selected person') return ['Expected lease-calendar v1 with integer USD cents'];
  if (!Array.isArray(source.months) || !source.months.length) errors.push('Calendar months must be a nonempty array');
  if (!Array.isArray(source.daily) || !source.daily.length) errors.push('Calendar daily must be a nonempty array');
  if (!object(source.totals)) errors.push('Calendar totals are required');
  if (errors.length) return errors;
  const validRow = (row,path) => {
    if (!object(row)) {errors.push(`${path}: expected ledger object`);return false;}
    let valid=true;
    for(const key of ledgerFields) if (!integer(row[key],key==='cashNetCents')) {errors.push(`${path}.${key}: expected safe integer cents`);valid=false;}
    return valid;
  };
  validRow(source.totals,'totals');
  source.daily.forEach((row,i)=>validRow(row,`daily[${i}]`));
  source.months.forEach((row,i)=>validRow(row,`months[${i}]`));
  if(errors.length)return errors;
  const equal = (actual,expected,path) => {
    if (!Number.isSafeInteger(actual) || BigInt(actual)!==expected) errors.push(`${path}: ledger mismatch or unsafe integer`);
  };
  const zero = () => Object.fromEntries(ledgerFields.map(k=>[k,0n]));
  const groups=new Map(), totals=zero();
  let previous=null, held=0n, balance=0n, peak=0n, overlap=0;
  for (const [i,row] of source.daily.entries()) {
    const date=row.date;
    const timestamp=typeof date==='string' && /^20\d\d-\d\d-\d\d$/.test(date)?Date.parse(date+'T00:00:00Z'):NaN;
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0,10)!==date) {errors.push(`daily[${i}]: invalid date`);continue;}
    if(previous!==null && timestamp!==previous+86400000) errors.push(`daily[${i}]: dates must be unique, ordered and consecutive`);
    previous=timestamp;
    const month=date.slice(0,7);
    if(!groups.has(month))groups.set(month,{sums:zero(),overlap:0,held:0n});
    const group=groups.get(month);
    for(const k of ledgerFields) {group.sums[k]+=BigInt(row[k]);totals[k]+=BigInt(row[k]);}
    equal(row.cashNetCents,BigInt(row.cashOutCents)-BigInt(row.cashInCents),`daily[${i}].cashNetCents`);
    equal(row.netCostCents,BigInt(row.rentCents)+BigInt(row.feesCents)+BigInt(row.movingCents)+BigInt(row.depositForfeitCents),`daily[${i}].netCostCents`);
    equal(row.cashInCents,BigInt(row.depositReturnedCents),`daily[${i}].cashInCents`);
    const count=source.redacted===true?row.activeLeaseCount:(Array.isArray(row.activeLeases)?row.activeLeases.length:undefined);
    if(!integer(count))errors.push(`daily[${i}]: missing active lease count`);
    if(count>1){group.overlap++;overlap++;}
    held+=BigInt(row.depositPaidCents)-BigInt(row.depositReturnedCents)-BigInt(row.depositForfeitCents);
    balance+=BigInt(row.cashNetCents); if(balance>peak)peak=balance;
    if(held<0n)errors.push(`daily[${i}]: negative deposit held`);
    equal(row.depositHeldCents,held,`daily[${i}].depositHeldCents`);
    equal(row.cumulativeCashCents,balance,`daily[${i}].cumulativeCashCents`);
    group.held=held;
  }
  const seen=new Set();let previousMonth='';
  for(const [i,row] of source.months.entries()){
    if(typeof row.month!=='string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(row.month) || seen.has(row.month) || row.month<=previousMonth){errors.push(`months[${i}]: invalid, duplicate or unordered month`);continue;}
    seen.add(row.month);previousMonth=row.month;
    const group=groups.get(row.month);
    if(!group){errors.push(`months[${i}]: no matching daily records`);continue;}
    for(const k of ledgerFields)equal(row[k],group.sums[k],`months[${i}].${k}`);
    equal(row.overlapDays,BigInt(group.overlap),`months[${i}].overlapDays`);
    equal(row.depositHeldEndCents,group.held,`months[${i}].depositHeldEndCents`);
  }
  if(groups.size!==seen.size || [...groups.keys()].some(k=>!seen.has(k)))errors.push('Calendar months must cover every daily month exactly once');
  for(const k of ledgerFields)equal(source.totals[k],totals[k],`totals.${k}`);
  if(totals.cashNetCents!==totals.netCostCents || held!==0n)errors.push('Calendar settlement does not conserve net cash/cost or deposits');
  equal(source.peakFundingCents,peak,'peakFundingCents');
  equal(source.overlapDays,BigInt(overlap),'overlapDays');
  return errors;
}
