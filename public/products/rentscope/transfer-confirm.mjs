import {inspectTransfer,buildComparison,readComparison} from './vendor/transfer-bridge.mjs';
import * as rules from './vendor/cost.mjs';
export function confirmationDraft(text,settings){return {schema:'rentscope.transfer-decisions.v1',items:inspectTransfer(text).candidates.map(c=>({alias:c.alias,currency:'',months:c.contractMonths??null,people:1,confirmTerm:false,acknowledgeMonthlyEstimate:false})),settings:structuredClone(settings),acknowledgeUnknownFees:false};}
export function canonicalTransfer(report){readComparison(report,rules);return {...structuredClone(report),dataStatus:'user_submitted_unverified',limitations:['User-confirmed financial comparison, not verified listing data.','No housing identity retained; no calendar or moving dates inferred.','Amounts and term still may be sensitive; redacted is not anonymous.']};}
export function confirmTransfer(text,decisions){return canonicalTransfer(buildComparison(text,decisions,rules));}
