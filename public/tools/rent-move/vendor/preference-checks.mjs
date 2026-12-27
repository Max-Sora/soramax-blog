/** Financial replay placeholders are validator bridges, never housing evidence. */
export function missingHousingFields(listing){
 const replay=listing.tags?.includes('FINANCIAL_REPLAY')||
  (listing.source==='Finance replay (unverified)'&&listing.licenseStatus==='User financial replay; no listing identity or location retained');
 return {
  city:replay||typeof listing.city!=='string'||/^(?:\s*|未提供|unknown|not provided)$/iu.test(listing.city.trim()),
  bedrooms:replay||!Number.isInteger(listing.bedrooms)||listing.bedrooms<0,
  furnished:replay||typeof listing.furnished!=='boolean',
 };
}
export function combineChecks(checks){
 const values=Object.values(checks);
 if(values.some(v=>!['Met','Conflict','Unknown'].includes(v)))throw Error('Invalid preference check');
 return values.includes('Conflict')?'Conflict':values.includes('Unknown')?'Unknown':'Met';
}
export function preferenceChecks(listing,p,low,high){
 const missing=missingHousingFields(listing);
 return {
  budget:high<=p.maxMonthlyUsd?'Met':low>p.maxMonthlyUsd?'Conflict':'Unknown',
  bedrooms:p.minBedrooms===0?'Met':missing.bedrooms?'Unknown':listing.bedrooms>=p.minBedrooms?'Met':'Conflict',
  city:!p.cities.length?'Met':missing.city?'Unknown':p.cities.some(c=>c.trim().toLowerCase()===listing.city.trim().toLowerCase())?'Met':'Conflict',
  furnished:p.furnished==='any'?'Met':missing.furnished?'Unknown':listing.furnished===(p.furnished==='yes')?'Met':'Conflict',
 };
}
