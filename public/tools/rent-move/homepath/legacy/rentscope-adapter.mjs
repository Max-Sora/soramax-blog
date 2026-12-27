import { previewTransfer } from './reference/rentscope/tools/listing-transfer/transfer.mjs';
import { fields } from './adapter.mjs';
import { validateCalendar } from './calendar-validation.mjs';

// Accept actual module results, not the earlier synthetic RentScope interchange.
export function adaptRentScope(kind, source, supplemental = {}) {
  const errors = [], missing = [], partialInput = {}, context = {}, mappings = [];
  const warnings = [
    'RentScope rental costs do not supply HomePath gross income, mortgage debt, savings or ownership assumptions.',
    'Rental deposits are not down payments; rent is not mortgage debt; utilities are not HOA; renters insurance is not homeowners insurance.',
    'Comparison only, not eligibility or lending approval. HomePath ignores ordinary living costs and taxes in remaining income.',
    'All input fixtures in this delivery are synthetic. No current housing availability or GIS validation.',
  ];
  const map = (from, to, v, divisor = 1, cents = false) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e14 || (cents && !Number.isSafeInteger(v))) { errors.push(`Invalid numeric source field: ${from}`); return; }
    context[to] = Math.round(v / divisor * 100) / 100;
    mappings.push({from, to:`rentalContext.${to}`, divisor});
  };
  const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!obj(source) && kind !== 'listing-transfer') errors.push('Expected a module result object');
  else if (kind === 'lease-compare') {
    if (!Array.isArray(source.range) || source.range.length !== 2 || !source.range.every(obj) || !Number.isInteger(source.people) || source.people < 1 || !Number.isInteger(source.months) || source.months < 1) errors.push('Expected createEngine().compare() result');
    else {
      context.basis = 'USD per person; low/high assumption endpoints, not income or household budget';
      for (const [i,label] of ['Low','High'].entries()) for (const key of ['recurring','firstMonthCash','netAverage','monthlyAverageCash']) map(`range[${i}].${key}`,`${key}${label}Usd`,source.range[i][key]);
      if (!Array.isArray(source.unknownFields) || source.unknownFields.some(x => !['utilities','parking','deposit'].includes(x))) errors.push('Invalid unknownFields');
      else context.unknownFields = [...source.unknownFields];
      if (context.unknownFields?.length) warnings.push('Rental comparison includes assumed unknown fees; preserve its range.');
    }
  } else if (kind === 'lease-calendar') {
    const calendarErrors=validateCalendar(source);
    if (calendarErrors.length) errors.push(...calendarErrors);
    else {
      context.basis = 'USD for one selected person, by month; can include partial months, overlap and refunds';
      context.months = [];
      const seen = new Set();
      for (const row of source.months) {
        if (!obj(row) || !/^20\d\d-(0[1-9]|1[0-2])$/.test(row.month) || seen.has(row.month)) { errors.push('Invalid/duplicate calendar month'); continue; }
        seen.add(row.month); const out = {month:row.month};
        for (const key of ['rentCents','feesCents','cashOutCents','cashInCents','cashNetCents','netCostCents','depositPaidCents','depositReturnedCents']) {
          const to = key.replace('Cents','Usd');
          if (!Number.isSafeInteger(row[key]) || (key !== 'cashNetCents' && row[key] < 0)) { errors.push(`Invalid calendar cents: ${key}`); continue; }
          out[to] = row[key]/100;
        }
        context.months.push(out);
      }
      mappings.push({from:'months[*].*Cents',to:'rentalContext.months[*].*Usd',divisor:100});
      map('peakFundingCents','peakFundingUsd',source.peakFundingCents,100,true);
      warnings.push('Calendar is dated cash flow, not recurring monthly debt. Negative cashNet can be a deposit refund.');
    }
  } else if (kind === 'listing-transfer') {
    const parsed = previewTransfer(JSON.stringify(source));
    if (!parsed.ok) errors.push('Original listing-transfer validator rejected export; no imported identity fields are echoed.');
    else {
      context.basis = 'USD listing quotes, not a monthly household budget';
      context.listings = parsed.listings.map(l => ({rent:l.rent,priceUnit:l.priceUnit,utilities:l.utilities,parking:l.parking,deposit:l.deposit}));
      mappings.push({from:'listings[].{rent,priceUnit,utilities,parking,deposit}',to:'rentalContext.listings',divisor:1});
      warnings.push('Use the actual cost/compare module to normalize semester/year/bed; null fees remain unknown.');
    }
  } else if (kind === 'cost') {
    if (!Array.isArray(source.estimatedFields) || !Number.isInteger(source.unknownCount) || source.unknownCount < 0) errors.push('Expected calculateCost() result');
    else {
      for (const key of ['monthlyRent','monthlyTotal','perPersonMonthly','moveInTotal','leaseTotal','knownMonthly']) map(key,`${key}Usd`,source[key]);
      context.unknownCount=source.unknownCount;
      context.basis='USD: monthlyTotal is whole listing; perPersonMonthly is per person';
      warnings.push('Original cost.ts applies fallback estimates to unknown fees; zero deposit fallback does not mean a known zero.');
    }
  } else errors.push('Unsupported module kind');
  const rentalErrors=[...errors];
  const rentalDataValid=rentalErrors.length===0;
  const startSupplementErrors=errors.length;
  if (!obj(supplemental)) { errors.push('Supplemental HomePath inputs must be an object'); supplemental={}; }
  for (const [,to,,min,max] of fields) {
    const v = supplemental[to];
    if (!Object.hasOwn(supplemental,to) || v == null) {missing.push(to);continue;}
    const upper = ['income','insuranceAnnual'].includes(to) ? max*12 : max;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > upper || (to === 'termYears' && !Number.isInteger(v))) errors.push(`Invalid supplemental HomePath field: ${to}`);
    else partialInput[to]=v;
  }
  if (partialInput.intendedDownPayment>partialInput.savings) errors.push('Intended down payment exceeds savings');
  const homepathErrors=errors.slice(startSupplementErrors);
  const homepathFieldsReady=homepathErrors.length===0 && missing.length===0;
  const ready=rentalDataValid && homepathFieldsReady;
  return {schemaVersion:3,sourceKind:kind,rentalDataValid,homepathFieldsReady,ready,homepathInput:ready?partialInput:null,partialInput,rentalContext:rentalDataValid?context:null,missing,rentalErrors,homepathErrors,errors,warnings,mappings:rentalDataValid?mappings:[]};
}
