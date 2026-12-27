/** Offline proposed interchange schema, not a verified RentScope export schema. */
export const schema = 'rentscope-synthetic-budget/v1';
export const fields = Object.freeze([
  ['monthlyGrossIncomeUsd', 'income', 12, 0.01, 1e10],
  ['monthlyDebtPaymentsUsd', 'monthlyDebt', 1, 0, 1e10],
  ['liquidSavingsUsd', 'savings', 1, 0, 1e12],
  ['plannedDownPaymentUsd', 'intendedDownPayment', 1, 0, 1e12],
  ['monthlyHomeownersInsuranceUsd', 'insuranceAnnual', 12, 0, 1e10],
  ['monthlyHoaUsd', 'hoaMonthly', 1, 0, 1e10],
  ['annualMortgageRatePct', 'mortgageRate', 1, 0, 100],
  ['termYears', 'termYears', 1, 1, 100],
  ['annualPropertyTaxRatePct', 'propertyTaxRate', 1, 0, 100],
  ['annualMaintenanceRatePct', 'maintenanceRate', 1, 0, 100],
].map(Object.freeze));
export function adaptBudget(source) {
  const errors = [], missing = [], partialInput = {}, mappings = [];
  const warnings = [
    'Proposed synthetic interchange only; real RentScope export schema has not been verified.',
    'HomePath uses gross income, not take-home pay; rent and living expenses are not mortgage debt.',
    'Format compatibility only. No eligibility, loan approval, GIS or affordability guarantee.',
    'HomePath remainingMonthlyIncome excludes taxes and ordinary living expenses; upfront closing cash may exceed savings.',
  ];
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { schemaVersion: 1, ready: false, homepathInput: null, partialInput, missing, errors: ['Expected a JSON object'], warnings, mappings };
  }
  if (source.schema !== schema) errors.push('schema must be rentscope-synthetic-budget/v1');
  if (source.currency !== 'USD') errors.push('currency must be USD; no currency conversion is performed');
  if (source.period !== 'monthly') errors.push('period must be monthly');
  for (const [from, to, factor, min, max] of fields) {
    const value = source[from];
    if (!Object.hasOwn(source, from) || value === null || value === undefined) { missing.push(from); continue; }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (from === 'termYears' && !Number.isInteger(value))) {
      errors.push(`${from}: expected finite numeric value in [${min}, ${max}]${from === 'termYears' ? ', integer years' : ''}`); continue;
    }
    partialInput[to] = Math.round(value * factor * 100) / 100;
    mappings.push({ from, to, multiplier: factor });
  }
  if (partialInput.intendedDownPayment > partialInput.savings) errors.push('plannedDownPaymentUsd exceeds liquidSavingsUsd; not silently clamped');
  const known = new Set(['schema', 'currency', 'period', ...fields.map(f => f[0])]);
  if (Object.keys(source).some(k => !known.has(k))) warnings.push('Unrecognized fields were ignored; their names and values are not exported.');
  const ready = missing.length === 0 && errors.length === 0;
  return { schemaVersion: 1, ready, homepathInput: ready ? partialInput : null, partialInput, missing, errors, warnings, mappings };
}
