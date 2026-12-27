export const issues = {
  slow: ['运行缓慢', 'Slow performance', 25, 1, 1.5, 'speed'],
  boot: ['无法开机', 'Startup failure', 40, 1, 2, 'power'],
  heat: ['过热或异响', 'Heat or fan noise', 30, 0.5, 1.5, 'fan'],
  network: ['网络故障', 'Network issues', 20, 0.5, 1, 'wifi']
}

export function example(known = false) {
  return { issue: 'slow', visit: 'onsite', miles: '5', parts: known ? 'known' : 'unknown',
    partLow: known ? '55' : '', partHigh: known ? '85' : '', hoursLow: '1', hoursHigh: '1.5',
    hourly: '80', dispatch: '15', perMile: '2',
    fees: Object.fromEntries(Object.entries(issues).map(([id, value]) => [id, String(value[2])])) }
}

export class InputError extends Error {
  constructor(field, zh, en) {
    super(en)
    this.field = field
    this.messages = [zh, en]
  }
}

// Store decimals as hundredths. Round each charge to cents only once.
function decimal(value, key, max = 99999) {
  if (!['string','number'].includes(typeof value) || !/^\d+(?:\.\d{1,2})?$/.test(String(value))
      || Number(value) > max) {
    throw new InputError(key, '请输入 0 到 ' + max + ' 之间的数字，最多两位小数。',
      'Enter a number from 0 to ' + max + ' with up to two decimal places.')
  }
  return Math.round(Number(value) * 100)
}

function checkRange(low, high, field) {
  if (high < low) throw new InputError(field, '上限不能低于下限。', 'Maximum must be at least the minimum.')
}

export function calculate(s) {
  if (!Object.hasOwn(issues, s.issue) || !['onsite','dropoff'].includes(s.visit)
      || !['unknown','known','none'].includes(s.parts)) {
    throw new InputError('issue', '请选择有效的维修选项。', 'Choose valid repair options.')
  }
  const onsite = s.visit === 'onsite'
  const miles = onsite ? decimal(s.miles, 'miles', 100) : 0
  let parts = null
  if (s.parts === 'known') {
    const low = decimal(s.partLow, 'partLow')
    const high = decimal(s.partHigh, 'partHigh')
    checkRange(low, high, 'partHigh')
    parts = [low, high]
  } else if (s.parts === 'none') parts = [0, 0]
  const hours = [decimal(s.hoursLow, 'hoursLow', 100), decimal(s.hoursHigh, 'hoursHigh', 100)]
  checkRange(...hours, 'hoursHigh')
  const base = decimal(s.fees?.[s.issue], 'fee')
  const hourly = decimal(s.hourly, 'hourly')
  const dispatch = onsite ? decimal(s.dispatch, 'dispatch') : 0
  const perMile = onsite ? decimal(s.perMile, 'perMile') : 0
  const travel = dispatch + Math.round(miles * perMile / 100)
  const labor = hours.map(h => Math.round(h * hourly / 100))
  const subtotal = labor.map(cost => base + travel + cost)
  const total = parts === null ? null : subtotal.map((cost,i) => cost + parts[i])
  return {issue: s.issue, onsite, miles, base, hourly, dispatch, perMile, travel,
    hours, labor, parts, noParts: s.parts === 'none', subtotal, total}
}

const currency = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', minimumFractionDigits:0, maximumFractionDigits:2})
export const money = cents => currency.format(cents / 100)
const span = ([a,b], format) => a === b ? format(a) : format(a) + ' – ' + format(b)
export const amount = range => span(range, money)

export function items(q, lang) {
  const t = (zh,en) => lang ? en : zh
  return [
    [t('故障检测','Diagnostics'), issues[q.issue][lang], money(q.base)],
    [t('上门交通','Travel'), q.onsite
      ? money(q.dispatch) + ' + ' + q.miles/100 + ' mi × ' + money(q.perMile) + '/mi'
      : t('送修，无上门费','Drop-off'), money(q.travel)],
    [t('维修工时','Labor'), span(q.hours, h => h/100) + ' h × ' + money(q.hourly) + '/h', amount(q.labor)],
    [t('配件','Parts'), q.parts === null ? t('待确认，未计入小计','Pending, excluded from subtotal')
      : q.noParts ? t('无需配件','No parts required') : t('手动输入的费用','Entered cost'), q.parts === null ? t('待定','TBD') : amount(q.parts)]
  ]
}

export const paperStyle = `
  .paper{box-sizing:border-box;max-width:720px;margin:4vh auto;padding:32px;color:#142f32;font:16px/1.5 Arial,sans-serif}
  .paper h1{font-size:31px;line-height:1.2;margin:32px 0 10px}
  .paper table{width:100%;border-collapse:collapse;margin:28px 0;font-size:15px}
  .paper th,.paper td{text-align:left;border-bottom:1px solid #bcc8c7;padding:13px 4px}
  .paper tr>*:last-child{text-align:right}
  .paper .sum{border-top:2px solid;padding-top:14px;font-size:20px}
  .paper small{display:block;margin-top:32px}
  @media(max-width:520px){.paper{padding:8px}.paper table{font-size:13px}}
  @media print{.paper{margin:0 auto;padding:0;break-inside:avoid}}
`

export function paper(q) {
  return `<article class="paper" lang="en">
    <b>BENCHSIDE &nbsp; / &nbsp; IRVINE, CA</b>
    <h1>Computer repair estimate</h1>
    Demo only · All prices are editable examples in USD.
    <p>${issues[q.issue][1]} · ${q.onsite ? 'On-site service, one-way mileage' : 'Drop-off service'}</p>
    <table><thead><tr><th>Service</th><th>Details</th><th>Amount</th></tr></thead>
    <tbody>${items(q,1).map(row => '<tr>' + row.map(v => '<td>' + v + '</td>').join('') + '</tr>').join('')}</tbody></table>
    <p class="sum"><strong>${q.total ? 'Estimated total' : 'Known subtotal'} &nbsp; ${amount(q.total ?? q.subtotal)}</strong></p>
    ${q.total ? '' : '<p><b>Final total pending.</b> Parts cost is unknown and will be added after confirmation.</p>'}
    <small>Fictional example for planning only. No appointment, payment or work authorization.</small>
  </article>`
}

export function englishFile(q) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Benchside | Repair estimate</title><style>${paperStyle}</style><body>${paper(q)}</body></html>`
}
