function uint(value, label) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value))) throw Error(label + '须为非负安全整数')
  return Number(value)
}

export function evaluate(plan) {
  const start = uint(plan.start, '起点'), end = uint(plan.end, '终点')
  if (start >= end) throw Error('终点必须晚于起点')
  if (!Array.isArray(plan.actions) || !plan.actions.length) throw Error('至少需要一个动作')
  const ids = new Set(), hits = []
  let total = 0, count = 0, duration = end
  for (const [i, row] of plan.actions.entries()) {
    const label = '第 ' + (i+1) + ' 行'
    const id = uint(row.id, label + '编号')
    if (ids.has(id)) throw Error(label + '动作编号重复')
    ids.add(id)
    if (typeof row.name !== 'string' || !row.name.trim()) throw Error(label + '缺少动作名称')
    const cast = uint(row.start, label + '起手')
    duration = Math.max(duration, cast)
    if (typeof row.hits !== 'string') throw Error(label + '缺少逐击数据')
    if (row.hits.trim() === '-') continue
    const entries = row.hits.trim().split(/[\s,，]+/)
    let prev = -1
    for (const [j, token] of entries.entries()) {
      const m = /^(\d+)[:：](\d+)(\*?)$/.exec(token)
      if (!m) throw Error(label + '第 ' + (j+1) + ' 击请按 偏移:伤害 填写')
      const offset = uint(m[1], label + '偏移'), damage = uint(m[2], label + '伤害')
      if (offset < prev) throw Error(label + '请按命中先后排列')
      prev = offset
      const at = uint(cast + offset, label + '命中时间')
      const status = at < start ? '窗前' : at >= end ? '窗后' :
        at === start && m[3] ? '触发击' : '窗内'
      const credit = status === '窗内' ? damage : 0
      total = uint(total + credit, '累计伤害')
      if (status === '窗内') count++
      duration = Math.max(duration, at)
      hits.push({key:id + '/' + j, id, name:row.name, number:j+1, at, damage, status, credit})
    }
  }
  hits.sort((a,b) => a.at-b.at)
  return {start, end, duration, hits, total, count}
}

export function compare(before, after) {
  const pairs = new Map()
  for (const [side, result] of [['before', before], ['after', after]]) {
    for (const hit of result.hits) {
      if (!pairs.has(hit.key)) pairs.set(hit.key, {})
      pairs.get(hit.key)[side] = hit
    }
  }
  return [...pairs.values()].map(({before:b, after:a}) => ({
    before:b, after:a, delta:(a?.credit ?? 0)-(b?.credit ?? 0),
    changed: !b || !a || b.at !== a.at || b.damage !== a.damage ||
      b.status !== a.status || b.name !== a.name
  })).sort((x,y) => (x.after ?? x.before).at - (y.after ?? y.before).at)
}

export function replayAt(result, ms) {
  uint(ms, '游标')
  let total = 0, count = 0
  for (const hit of result.hits) {
    if (hit.at > ms) break
    if (hit.status === '窗内') { total += hit.damage; count++ }
  }
  return {total, count}
}
