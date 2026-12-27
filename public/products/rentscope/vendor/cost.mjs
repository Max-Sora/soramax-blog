




















/** Convert a provider's price unit to a comparable monthly figure. */
export function monthlyRent(listing         ) {
  if (!Number.isFinite(listing.rent) || listing.rent < 0) return 0;
  if (listing.priceUnit === 'semester') return listing.rent / 5;
  if (listing.priceUnit === 'year') return listing.rent / 12;
  return listing.rent;
}

export function calculateCost(listing         , assumptions                 )                {
  const safeAssumptions = {
    roommates: Math.max(0, Number.isFinite(assumptions.roommates) ? assumptions.roommates : 0),
    utilities: Math.max(0, Number.isFinite(assumptions.utilities) ? assumptions.utilities : 0),
    parking: Math.max(0, Number.isFinite(assumptions.parking) ? assumptions.parking : 0),
    transport: Math.max(0, Number.isFinite(assumptions.transport) ? assumptions.transport : 0),
    leaseMonths: Math.max(1, Number.isFinite(assumptions.leaseMonths) ? assumptions.leaseMonths : 12),
    oneTimeFees: Math.max(0, Number.isFinite(assumptions.oneTimeFees) ? assumptions.oneTimeFees : 0),
  };
  const isPerBed = listing.priceUnit === 'bed';
  const people = isPerBed ? 1 : Math.max(1, safeAssumptions.roommates + 1);
  const rent = monthlyRent(listing);
  const utilities = listing.utilities ?? safeAssumptions.utilities;
  const parking = listing.parking ?? safeAssumptions.parking;
  const transport = safeAssumptions.transport;
  const monthlyTotal = rent + utilities + parking + transport;
  const deposit = listing.deposit ?? 0;
  const moveInTotal = rent + utilities + parking + deposit + safeAssumptions.oneTimeFees;
  const leaseTotal = monthlyTotal * safeAssumptions.leaseMonths + deposit + safeAssumptions.oneTimeFees;
  const estimatedFields = [
    listing.utilities === null ? 'utilities' : '',
    listing.parking === null ? 'parking' : '',
    listing.deposit === null ? 'deposit' : '',
  ].filter(Boolean);
  const knownMonthly = rent + (listing.utilities ?? 0) + (listing.parking ?? 0) + transport;
  const rentBasis = listing.priceUnit === 'bed' ? 'per bed' : listing.priceUnit === 'semester' ? 'per semester → monthly estimate' : listing.priceUnit === 'year' ? 'per year → monthly estimate' : 'per unit';
  return {
    monthlyRent: rent,
    monthlyTotal,
    perPersonMonthly: monthlyTotal / people,
    moveInTotal,
    leaseTotal,
    knownMonthly,
    unknownCount: estimatedFields.length,
    estimatedFields,
    rentBasis,
  };
}

export function formatMoney(value                           ) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Unknown';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}
