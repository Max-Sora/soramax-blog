const DAY = 86400000;
const sum = (rows, key) => rows.reduce((a, row) => a + row[key], 0);
const fields = ['rentCents', 'discountCents', 'feesCents', 'movingCents', 'depositPaidCents', 'depositReturnedCents', 'depositForfeitCents', 'cashOutCents', 'cashInCents', 'netCostCents'];
function integer(v, label, max = 1000000000) { if (!Number.isSafeInteger(v) || v < 0 || v > max) throw new Error(`${label} 必须为非负整数，最大 ${max}`); return v; }
function round(a, b) { return Number((BigInt(a) * 2n + BigInt(b)) / (2n * BigInt(b))); }
export function cents(dollars) {
  if (typeof dollars !== 'number' || !Number.isFinite(dollars) || dollars < 0) throw new Error('美元金额无效');
  const text = dollars.toFixed(8); const [whole, decimals] = text.split('.');
  const value = round(BigInt(whole) * 100000000n + BigInt(decimals), 1000000);
  return integer(value, '美元换算分');
}
export function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/u.test(value)) throw new Error('日期须为0100–9998年 YYYY-MM-DD');
  if (+value.slice(0,4)<100 || +value.slice(0,4)>9998) throw new Error('日期年份超出0100–9998');
  const n = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== value) throw new Error('无效日期');
  return n;
}
const iso = (n) => new Date(n).toISOString().slice(0, 10);
export function allocate(total, count) { integer(total, '金额'); if (!Number.isInteger(count) || count < 1 || count > 3660) throw new Error('分配数量无效'); return Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0)); }
const share = (total, people, index) => allocate(total, people)[index];
function checkKeys(object, allowed) { if (!object || typeof object !== 'object' || Array.isArray(object)) throw new Error('配置须为对象'); for (const key of Object.keys(object)) if (!allowed.includes(key)) throw new Error(`未知配置字段 ${key}`); }

/** Pure browser engine; injected live interfaces are shared with the previous tools. */
export function createCalendar({ previewTransfer, compareEngine }) {
  function generate(listingText, plan) {
    const parsed = previewTransfer(listingText);
    if (!parsed.ok) throw new Error(parsed.issues.slice(0, 10).map((e) => `${e.path}: ${e.message}`).join('\n'));
    checkKeys(plan, ['leases', 'moves']);
    if (!Array.isArray(plan.leases) || !plan.leases.length || plan.leases.length > 10 || !Array.isArray(plan.moves) || plan.moves.length > 30) throw new Error('须有1–10份租约、0–30次搬家');
    const rows = new Map(), seen = new Set(), references = [];
    const get = (n) => { const date = iso(n); if (!rows.has(date)) rows.set(date, { date, activeLeases: [], ...Object.fromEntries(fields.map((key) => [key, 0])) }); return rows.get(date); };
    for (const lease of plan.leases) {
      checkKeys(lease, ['listingId', 'start', 'end', 'people', 'shareIndex', 'refundBps', 'refundDelayDays', 'billing', 'unknown', 'extrasMonthlyCents', 'oneTimeCents', 'coupons']);
      if (seen.has(lease.listingId)) throw new Error('同一房源配置重复'); seen.add(lease.listingId);
      const listing = parsed.listings.find((l) => l.id === lease.listingId); if (!listing) throw new Error('房源ID不存在');
      const start = day(lease.start), end = day(lease.end);
      if (end < start || (end - start) / DAY > 730) throw new Error('租期颠倒或超过731天');
      integer(lease.people, '人数', 12); if (!lease.people) throw new Error('人数至少1');
      integer(lease.shareIndex, '分摊人序号', lease.people - 1);
      if (listing.priceUnit === 'bed' && (lease.people !== 1 || lease.shareIndex !== 0)) throw new Error('按床必须配置1人，不二次分摊');
      integer(lease.refundBps, '退款基点', 10000); integer(lease.refundDelayDays, '退款延迟天数', 365);
      if (!['actual-days', 'full-month'].includes(lease.billing)) throw new Error('计费须为actual-days或full-month');
      checkKeys(lease.unknown, ['utilitiesCents', 'parkingCents', 'depositCents']);
      const resolve = (key) => { const value = listing[key] === null ? lease.unknown[`${key}Cents`] : cents(listing[key]); return integer(value, `未知${key}的显式分假设`); };
      const utilities = resolve('utilities'), parking = resolve('parking'), deposit = resolve('deposit');
      integer(lease.extrasMonthlyCents, '额外月费'); integer(lease.oneTimeCents, '额外一次性费');
      if (!Array.isArray(lease.coupons) || lease.coupons.length > 30) throw new Error('优惠须为数组，最多30项');
      const projection = compareEngine.compare(listing, { months: 1, people: lease.people, settings: { utilities: [utilities/100, utilities/100], parking: [parking/100, parking/100], deposit: [deposit/100, deposit/100], transport: [0, 0], oneTimeFees: [0, 0], refund: lease.refundBps/10000 } });
      const rent = cents(projection.monthlyRent);
      references.push({ listingId: listing.id, normalizedRentCents: rent, rentBasis: listing.priceUnit, originalEstimate: projection.range[0] });
      const firstMonth = lease.start.slice(0, 7), lastMonth = lease.end.slice(0, 7);
      for (const coupon of lease.coupons) {
        checkKeys(coupon, ['month', 'type', 'value']);
        if (typeof coupon.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/u.test(coupon.month) || coupon.month < firstMonth || coupon.month > lastMonth) throw new Error('优惠月份必须处于租约内');
        if (!['fixed', 'percent', 'free-month'].includes(coupon.type)) throw new Error('未知优惠类型');
        integer(coupon.value, '优惠值', coupon.type === 'percent' ? 10000 : 1000000000);
        if (coupon.type === 'free-month' && coupon.value !== 0) throw new Error('free-month的value须为0');
      }
      const perMonth = new Map();
      for (let n = start; n <= end; n += DAY) { const month = iso(n).slice(0, 7); if (!perMonth.has(month)) perMonth.set(month, []); perMonth.get(month).push(n); get(n).activeLeases.push(listing.id); }
      for (const [month, dates] of perMonth) {
        const [year, mm] = month.split('-').map(Number), calendarDays = new Date(Date.UTC(year, mm, 0)).getUTCDate();
        const prorate = (amount) => lease.billing === 'full-month' ? amount : round(BigInt(amount) * BigInt(dates.length), calendarDays);
        const baseRent = prorate(rent); let after = baseRent;
        // Apply coupons in user order to this month's prorated rent, capped at zero.
        for (const coupon of lease.coupons.filter((c) => c.month === month)) {
          const discount = coupon.type === 'free-month' ? after : coupon.type === 'percent' ? round(BigInt(after) * BigInt(coupon.value), 10000) : coupon.value;
          after -= Math.min(after, discount);
        }
        const personalBase = share(baseRent, lease.people, lease.shareIndex), personalRent = share(after, lease.people, lease.shareIndex);
        const rentDays = allocate(personalRent, dates.length), discountDays = allocate(personalBase-personalRent, dates.length);
        const fees = share(prorate(utilities+parking+lease.extrasMonthlyCents), lease.people, lease.shareIndex), feeDays = allocate(fees, dates.length);
        dates.forEach((n, i) => { const row = get(n); row.rentCents += rentDays[i]; row.discountCents += discountDays[i]; row.feesCents += feeDays[i]; row.netCostCents += rentDays[i]+feeDays[i]; });
        get(dates[0]).cashOutCents += personalRent + fees;
      }
      const personalDeposit = share(deposit, lease.people, lease.shareIndex), refund = share(round(BigInt(deposit)*BigInt(lease.refundBps), 10000), lease.people, lease.shareIndex);
      const knownOnce = cents(projection.knownOnce), once = share(knownOnce+lease.oneTimeCents, lease.people, lease.shareIndex);
      get(start).depositPaidCents += personalDeposit; get(start).cashOutCents += personalDeposit + once;
      get(start).feesCents += once; get(start).netCostCents += once;
      const settlement = get(end + lease.refundDelayDays * DAY);
      settlement.depositReturnedCents += refund; settlement.cashInCents += refund; settlement.depositForfeitCents += personalDeposit-refund; settlement.netCostCents += personalDeposit-refund;
    }
    for (const move of plan.moves) { checkKeys(move, ['date', 'cents']); const row = get(day(move.date)); integer(move.cents, '搬家费用分'); row.movingCents += move.cents; row.cashOutCents += move.cents; row.netCostCents += move.cents; }
    const dates = [...rows.keys()].sort(); const start = day(dates[0]), end = day(dates.at(-1)); if ((end-start)/DAY > 3660) throw new Error('整体现金日历跨度不得超过3661天');
    for (let n = start; n <= end; n += DAY) get(n);
    const daily = [...rows.values()].sort((a,b) => a.date.localeCompare(b.date));
    let held = 0, balance = 0, peak = 0;
    for (const row of daily) { held += row.depositPaidCents-row.depositReturnedCents-row.depositForfeitCents; row.depositHeldCents = held; row.cashNetCents = row.cashOutCents-row.cashInCents; balance += row.cashNetCents; row.cumulativeCashCents = balance; peak = Math.max(peak, balance); }
    const months = [...new Set(daily.map((r) => r.date.slice(0,7)))].map((month) => { const days = daily.filter((r) => r.date.startsWith(month)); return { month, ...Object.fromEntries([...fields, 'cashNetCents'].map((key) => [key, sum(days,key)])), overlapDays: days.filter((r) => r.activeLeases.length>1).length, depositHeldEndCents: days.at(-1).depositHeldCents }; });
    const totals = Object.fromEntries([...fields, 'cashNetCents'].map((key) => [key, sum(daily,key)]));
    for (const key of Object.keys(totals)) { if (!Number.isSafeInteger(totals[key]) || totals[key] !== sum(months,key)) throw new Error('每日与月汇总整数分不守恒'); }
    if (totals.cashNetCents !== totals.netCostCents || held !== 0) throw new Error('结清后现金净额与净成本不守恒');
    return { schema: 'rentscope.lease-calendar.v1', unit: 'integer USD cents; one selected person', references, daily, months, totals, peakFundingCents: peak, overlapDays: daily.filter((r) => r.activeLeases.length>1).length, assumptions: ['首末日均计费；UTC民用日期，不依赖本机时区。', '月租与月费按当月实际天数或full-month计费，半分向上；余分按日期/分摊人序号优先分配。', '月费在当月首个占用日一次支付；账本每日分摊是成本归属，非每日实际扣款。', '优惠按数组顺序仅抵当月折算租金，最多抵至0；percent的value为基点。', '押金支付不是净成本；结算日才计假定退还与没收。退款不是保证。', '搬家费用是所选个人的额外现金支出；无实际商业交易。', '原semester/year采用lease-compare实际月化结果；这里假定月付，若合同要求预付则不适用。', '未知费用必须显式输入分假设；零不是自动推定。重叠日仅报告双租义务，不代表可解约。'] };
  }
  return { generate };
}

/** Allowlist export: deliberately excludes imported names, IDs, addresses, links and notes. */
export function redactedExport(report) {
  const clean = (row, timeKey) => ({ [timeKey]: row[timeKey], ...Object.fromEntries([...fields, 'cashNetCents'].map((key) => [key, row[key]])), ...(timeKey === 'date' ? { activeLeaseCount: row.activeLeases.length, depositHeldCents: row.depositHeldCents, cumulativeCashCents: row.cumulativeCashCents } : { overlapDays: row.overlapDays, depositHeldEndCents: row.depositHeldEndCents }) });
  return { schema: report.schema, redacted: true, disclosure: '仅移除房源身份字段；日期和财务金额仍可能敏感，分享前自行复核。', unit: report.unit, assumptions: report.assumptions, daily: report.daily.map((r) => clean(r,'date')), months: report.months.map((r) => clean(r,'month')), totals: Object.fromEntries([...fields,'cashNetCents'].map((key)=>[key,report.totals[key]])), peakFundingCents: report.peakFundingCents, overlapDays: report.overlapDays };
}
