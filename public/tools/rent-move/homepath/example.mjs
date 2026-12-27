import baseline from '../sample.mjs';
import {calculate} from '../workflow.mjs';
export const supplement={income:112800,monthlyDebt:375,savings:64000,intendedDownPayment:42000,insuranceAnnual:1920,hoaMonthly:65,mortgageRate:6.25,termYears:30,propertyTaxRate:1.12,maintenanceRate:1};
export function syntheticCalendar(rent=2617,movingCents=23345){
 const s=structuredClone(baseline);s.listings[0].rent=rent;s.config.acknowledged=true;s.config.plan.moves[0].cents=movingCents;
 return calculate(JSON.stringify(s.listings),s.config).calendar;
}
