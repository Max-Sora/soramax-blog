export const DEFAULTS = Object.freeze({ utilities: [0, 200], parking: [0, 150], deposit: [0, 2000], transport: [0, 150], oneTimeFees: [0, 250], refund: 1 });
const numeric = (v) => typeof v === 'number' && Number.isFinite(v);
export function inferredMonths(listing) {
  const match = /^(\d+)\s*months?$/iu.exec(listing.leaseTerm.trim());
  if (match && +match[1] >= 1 && +match[1] <= 120) return { months: +match[1], assumed: false };
  return { months: listing.priceUnit === 'semester' ? 5 : 12, assumed: true };
}
export function validateSettings(settings) {
  for (const key of ['utilities', 'parking', 'deposit', 'transport', 'oneTimeFees']) {
    const v = settings[key];
    if (!Array.isArray(v) || v.length !== 2 || !v.every(numeric) || v[0] < 0 || v[1] < v[0] || v[1] > 1e7) throw new Error(`${key} 必须为 0 ≤ 下界 ≤ 上界 ≤ 10000000 的有限区间。`);
  }
  if (!numeric(settings.refund) || settings.refund < 0 || settings.refund > 1) throw new Error('押金退还比例须在 0–1。');
}

/** Inject the automatically extracted original implementation; no copied cost formula. */
export function createEngine(rules) {
  if (typeof rules.calculateCost !== 'function' || typeof rules.monthlyRent !== 'function') throw new Error('原成本接口不可用。');
  function compare(listing, { months = inferredMonths(listing).months, people = 1, settings = DEFAULTS } = {}) {
    validateSettings(settings);
    if (!Number.isInteger(months) || months < 1 || months > 120 || !Number.isInteger(people) || people < 1 || people > 12) throw new Error('租期须为 1–120 整月；人数须为 1–12 整数。');
    const divisor = listing.priceUnit === 'bed' ? 1 : people;
    const knownOnce = (listing.knownFees?.application ?? 0) + (listing.knownFees?.other ?? 0);
    const endpoints = [0, 1].map((end) => {
      const deposit = listing.deposit ?? settings.deposit[end];
      const resolved = { ...listing, deposit };
      const original = rules.calculateCost(resolved, { roommates: people - 1, utilities: settings.utilities[end], parking: settings.parking[end], transport: settings.transport[end], leaseMonths: months, oneTimeFees: knownOnce + settings.oneTimeFees[end] });
      const refundable = deposit * settings.refund;
      const fixedNet = (deposit - refundable + knownOnce + settings.oneTimeFees[end]) / divisor;
      return { recurring: original.perPersonMonthly, moveIn: original.moveInTotal / divisor, firstMonthCash: (original.moveInTotal + settings.transport[end]) / divisor, grossCash: original.leaseTotal / divisor, netCost: (original.leaseTotal - refundable) / divisor, monthlyAverageCash: original.leaseTotal / months / divisor, netAverage: (original.leaseTotal - refundable) / months / divisor, fixedNet };
    });
    return { id: listing.id, title: listing.title, priceUnit: listing.priceUnit, rent: listing.rent, months, people: divisor, requestedPeople: people, monthlyRent: rules.monthlyRent(listing), range: endpoints, unknownFields: ['utilities', 'parking', 'deposit'].filter((key) => listing[key] === null), knownOnce, settings, notes: ['USER_ADDED 未核验；区间是假设而非市场统计或实际费用保证。', '搬入沿用原规则：首月租金/水电/停车+押金+一次性费用；交通单列于首月现金。', listing.priceUnit === 'bed' ? '按床费用视为每床一人，不再分摊；需多床时分别签约。' : `整租现金和费用按 ${people} 人均摊。`, 'semester 沿用原估算除以 5，year 除以 12；修改租期不改变原价格月化规则。', '搬入与首月现金仅为月化估算；学期/年费若需预付，实际搬入现金可能更高，须核对合同付款计划。', '盈亏平衡是共同月数的累计净成本曲线，不表示允许提前解约或免除剩余租约义务。', `押金按 ${settings.refund * 100}% 退还假设；现金总额含押金，净成本扣除假定退款。`, '原模块忽略 knownFees；本工具将已知申请/其他费加至一次性费用，区间为额外预留费用。'] };
  }
  return { compare };
}

/** Same-horizon net cash crossover, never extrapolate silently beyond either contract. */
export function breakEven(a, b, aEnd = 0, bEnd = 0) {
  const x = a.range[aEnd], y = b.range[bEnd];
  const slope = x.recurring - y.recurring;
  const fixed = x.fixedNet - y.fixedNet;
  const horizon = Math.min(a.months, b.months);
  if (Math.abs(slope) < 1e-9) return { status: Math.abs(fixed) < 1e-9 ? 'equal' : 'parallel', months: null, horizon };
  const months = -fixed / slope;
  return { status: months <= 0 ? 'no_positive_crossing' : months > horizon ? 'outside_contract' : 'within_contract', months, horizon };
}

export function sensitivity(engine, listing, options, steps = 10) {
  if (!Number.isInteger(steps) || steps < 1 || steps > 100) throw new Error('采样步数须为 1–100。');
  const settings = options.settings ?? DEFAULTS;
  validateSettings(settings);
  return Array.from({ length: steps + 1 }, (_, index) => {
    const utilities = settings.utilities[0] + (settings.utilities[1] - settings.utilities[0]) * index / steps;
    const result = engine.compare(listing, { ...options, settings: { ...settings, utilities: [utilities, utilities] } });
    return { utilities, netAverageLow: result.range[0].netAverage, netAverageHigh: result.range[1].netAverage };
  });
}
