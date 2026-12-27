export const discNames={"31000":1,"31200":2,"31300":3,"31400":4,"31500":5,"31600":6,"31800":7}
export const mainStats=[["生命值"],["攻击力"],["防御力"],["攻击力%","生命值%","防御力%","异常精通","暴击率","暴击伤害"],["攻击力%","生命值%","防御力%","穿透率","风伤","火伤","冰伤","物理伤害","电伤","以太伤害"],["攻击力%","生命值%","防御力%","能量自动回复","冲击力%","异常掌控%"]]
export const rollValues                         = {
  生命值: 112,
  攻击力: 19,
  防御力: 15,
  '生命值%': 3,
  '攻击力%': 3,
  '防御力%': 4.8,
  暴击率: 2.4,
  暴击伤害: 4.8,
  穿透值: 9,
  异常精通: 9,
}
export const slotMains = mainStats
export const elementName = (attr        ) =>
  (
    ({
      电属性: '电伤',
      火属性: '火伤',
      燎源: '火伤',
      冰属性: '冰伤',
      风属性: '风伤',
      以太: '以太伤害',
      流明: '以太伤害',
      物理: '物理伤害',
      凛刃: '物理伤害',
    })
  )[attr]
const max                         = {
  生命值: 2200,
  攻击力: 316,
  防御力: 184,
  '生命值%': 30,
  '攻击力%': 30,
  '防御力%': 48,
  暴击率: 24,
  暴击伤害: 48,
  穿透率: 24,
  异常精通: 92,
  能量自动回复: 60,
  '冲击力%': 18,
  '异常掌控%': 30,
}
export function mainValue(name        , level        ) {
  return ((max[name] ?? 30) * (5 + level)) / 20
}
export function validId(id        ) {
  if (typeof id !== 'string' || !id.trim() || id !== id.trim() || id.length > 80)
    throw Error('请输入有效的实例 ID')
}
export function checkDrive(d       , slot        ) {
  validId(d.id)
  if (
    !Number.isInteger(slot) ||
    slot < 1 ||
    slot > 6 ||
    d.slot !== slot ||
    !Number.isInteger(d.set) ||
    !Object.hasOwn(discNames, d.set) ||
    !slotMains[slot - 1].includes(d.main)
  )
    throw Error('套装或主词条与槽位不符')
  if (!Number.isInteger(d.level) || d.level < 0 || d.level > 15 || !Array.isArray(d.subs))
    throw Error('仅支持 S 级 0 至 15 级驱动盘')
  const names = new Set([d.main])
  let rolls = 0
  for (const x of d.subs) {
    if (
      !x ||
      typeof x.name !== 'string' ||
      !Object.hasOwn(rollValues, x.name) ||
      !Number.isInteger(x.rolls) ||
      x.rolls < 1 ||
      x.rolls > 6
    )
      throw Error('副词条名称或档数错误')
    if (names.has(x.name)) throw Error('主副词条不能重复')
    names.add(x.name)
    rolls += x.rolls
  }
  const upgrades = Math.floor(d.level / 3),
    initial = rolls - upgrades
  if (![3, 4].includes(initial) || d.subs.length !== Math.min(4, rolls))
    throw Error(
      '副词条应为三或四条起始，每三级一档。当前共 ' +
        rolls +
        ' 档，需 ' +
        (3 + upgrades) +
        ' 或 ' +
        (4 + upgrades) +
        ' 档',
    )
  return { initial, upgrades, rolls }
}
export function readDrives(b       , attr        ) {
  const stats                         = Object.create(null),
    counts                         = {}
  const add = (name        , v        ) => {
    stats[name] = (stats[name] ?? 0) + v
  }
  if (b.pieces !== undefined || b.disc === 'custom') {
    if (
      !Array.isArray(b.pieces) ||
      b.pieces.length !== 6 ||
      b.disc !== 'custom' ||
      b.main !== undefined
    )
      throw Error('逐件模式请提供六个盘位，不能叠加预设')
    for (const [i, d] of b.pieces.entries()) {
      if (d === null) continue
      checkDrive(d, i + 1)
      counts[d.set] = (counts[d.set] ?? 0) + 1
      const element = elementName(attr)
      add(d.main === element ? '本属性伤害' : d.main, mainValue(d.main, d.level))
      for (const x of d.subs) add(x.name, rollValues[x.name] * x.rolls)
    }
  }
  return { stats, counts }
}

const subNames = Object.keys(rollValues)
const levels = Array.from({ length: 16 }, (_, i) => i)
const allSets = Object.keys(discNames)
  .map(Number)
  .sort((a, b) => a - b)
function filter   (values                          , defaults              , label        ) {
  if (values === undefined) return defaults
  if (!Array.isArray(values)) throw Error(label + '筛选必须是数组')
  for (const x of values) if (!defaults.includes(x)) throw Error(label + '筛选含未登记项')
  return defaults.filter((x) => values.includes(x))
}
function unitsLimit(n                    ) {
  if (n !== undefined && (!Number.isSafeInteger(n) || n < 0)) throw Error('有效档数应为非负整数')
}
function bounds(i        , n        ) {
  if (typeof i !== 'bigint' || i < 0n || i >= n) throw RangeError('驱动盘下标越界')
}

// Only these tiny axes are materialized. No drive, Cartesian product or upgrade history is cached.
const combinations = new Map                                        ()
function choose(n        , k        ) {
  const key = n + ',' + k
  const seen = combinations.get(key)
  if (seen) return seen
  const out             = []
  const pending           = []
  function visit(next        ) {
    if (pending.length === k) {
      out.push(pending.slice())
      return
    }
    for (let j = next; j <= n - k + pending.length; j++) {
      pending.push(j)
      visit(j + 1)
      pending.pop()
    }
  }
  if (k >= 0 && k <= n) visit(0)
  combinations.set(key, out)
  return out
}
const divisions = new Map                                        ()
function partition(rolls        , lines        )                                 {
  const key = rolls + ',' + lines
  const old = divisions.get(key)
  if (old) return old
  // Positive compositions via cuts in the rolls-1 internal gaps. For S discs there are
  // at most 5 upgrades after 4 lines, so a single line can never exceed 6 rolls.
  const rows =
    lines === 0
      ? rolls === 0
        ? [[]]
        : []
      : choose(rolls - 1, lines - 1).map((cuts) => {
          let last = 0
          return [...cuts.map((i) => i + 1), rolls].map((end) => {
            const v = end - last
            last = end
            return v
          })
        })
  divisions.set(key, rows)
  return rows
}

function compile(q            ) {
  const { slot, initial, units } = q
  if (!Number.isInteger(slot) || slot < 1 || slot > 6) throw Error('盘位必须在 1 至 6 之间')
  if (initial !== undefined && initial !== 3 && initial !== 4)
    throw Error('S 盘初始副词条必须为三或四条')
  unitsLimit(units)
  const sets = filter(q.sets, allSets, '套装')
  const mains = filter(q.mains, slotMains[slot - 1], '主词条')
  const selectedLevels = filter(q.levels === undefined ? [15] : q.levels, levels, '等级')
  const effective = new Set(filter(q.effective, subNames, '有效副词条'))
  const buckets           = Array.from({ length: 10 }, (_, units) => ({ units, count: 0n, blocks: [] }))
  for (const main of mains) {
    const valid = subNames.filter((s) => s !== main)
    const names = [
      valid.filter((s) => effective.has(s)),
      valid.filter((s) => !effective.has(s)),
    ]
    for (const level of selectedLevels)
      for (const start of initial === undefined ? [3, 4] : [initial]) {
        const total = start + Math.floor(level / 3)
        const length = Math.min(4, total)
        for (let used = 0; used <= length; used++) {
          const other = length - used
          const selected = [choose(names[0].length, used), choose(names[1].length, other)]
          const pairs = BigInt(selected[0].length) * BigInt(selected[1].length) * BigInt(sets.length)
          if (!pairs) continue
          for (let u = 0; u <= total; u++) {
            if (units !== undefined && u !== units) continue
            const rolls = [partition(u, used), partition(total - u, other)]
            const size = pairs * BigInt(rolls[0].length) * BigInt(rolls[1].length)
            if (!size) continue
            const bucket = buckets[u]
            bucket.count += size
            bucket.blocks.push({ end: bucket.count, main, level, names, selected, rolls })
          }
        }
      }
  }
  function at(bucket        , index        , id         ) {
    // Binary search within a unit bucket, then decode mixed-radix axes.
    let lo = 0,
      hi = bucket.blocks.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (bucket.blocks[mid].end > index) hi = mid
      else lo = mid + 1
    }
    const block = bucket.blocks[lo]
    let offset = index - (bucket.blocks[lo - 1]?.end ?? 0n)
    function pick   (choices              ) {
      const radix = BigInt(choices.length)
      const i = Number(offset % radix)
      offset /= radix
      return choices[i]
    }
    const set = pick(sets)
    const subs                = []
    for (const group of [0, 1]         ) {
      const positions = pick(block.selected[group])
      const allocation = pick(block.rolls[group])
      positions.forEach((pos, i) => subs.push({ name: block.names[group][pos], rolls: allocation[i] }))
    }
    subs.sort((a, b) => subNames.indexOf(a.name) - subNames.indexOf(b.name))
    const { main, level } = block
    const code = subs.map((x) => subNames.indexOf(x.name) + 'x' + x.rolls).join('-')
    const generated =
      'sim-S-' + slot + '-' + set + '-' + level + '-' + slotMains[slot - 1].indexOf(main) + '-' + code
    const drive        = { id: id === undefined ? generated : id, slot, set, main, level, subs }
    checkDrive(drive, slot)
    return drive
  }
  return {
    slot,
    buckets: buckets.filter((x) => x.count > 0n),
    at,
    countByUnits: buckets.map((x) => x.count),
  }
}
export function driveSpace(query            )             {
  const axis = compile(query)
  const count = axis.countByUnits.reduce((n, x) => n + x, 0n)
  return {
    count,
    countByUnits: Object.freeze(axis.countByUnits),
    at(i, id) {
      bounds(i, count)
      for (const b of axis.buckets) {
        if (i < b.count) return axis.at(b, i, id)
        i -= b.count
      }
      throw Error('驱动盘计数不一致')
    },
  }
}
