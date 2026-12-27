'use strict'
// No DOM, file, or network access. This module validates measurements, never exports input.
globalThis.Precision = (() => {
  const rules = Object.freeze(Object.fromEntries(Object.entries({
    capacity_gb: ['容量', 'GB', 0.000001, 10000000],
    health_percent: ['健康度', '%', 0, 100],
    power_on_hours: ['通电时间', 'h', 0, 10000000],
    ram_gb: ['内存', 'GB', 0.000001, 4096],
    r23_multi: ['R23 多核', 'pts', 0.000001, 10000000],
    time_spy: ['Time Spy', 'pts', 0.000001, 10000000]
  }).map(([k,[name, unit, min, max]]) => [k, Object.freeze({name, unit, min, max})])))
  const localOnly = '本机档案仅供本机复核，不能导出匿名批次或公开交接。请单独载入原始匿名记录。'
  const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v)
  const has = (v,k) => obj(v) && Object.hasOwn(v,k)
  const local = v => ['inspection-private/1','inspection/2'].includes(v?.schema) || has(v,'working') || has(v,'sources')
  const range = k => {
    const {name, min, max, unit} = rules[k]
    return name+' '+min+'–'+max+' '+unit
  }
  // Reject extra non-zero places before IEEE-754 can hide them (also covers underflow).
  function sixPlaces(token) {
    const [base, exponent='0'] = token.toLowerCase().split('e')
    const digits = base.replace(/[-.]/g,'')
    if (!/[1-9]/.test(digits)) return true
    const trailing = digits.length - digits.replace(/0+$/,'').length
    return (base.split('.')[1] || '').length - trailing - Number(exponent) <= 6
  }
  function reading(k, value, where='', token) {
    if (!Object.hasOwn(rules,k)) throw Error('未定义的读数字段。')
    if (value === null) return null
    const {min,max} = rules[k]
    let why = ''
    if (!Number.isFinite(value)) why = '须为有限数字'
    else if (value < min) why = '低于下限'
    else if (value > max) why = '超过上限'
    else if (!sixPlaces(token ?? String(value)) || Number(value.toFixed(6)) !== value) why = '超出精度'
    if (why) throw Error(where+' '+k+' '+why+'。'+range(k)+'（含两端），最多六位小数。未测请省略字段或填 null。')
    return value
  }
  function edit(k, input) {
    if (input === '') return null
    const numeric = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(input)
    return reading(k, numeric ? Number(input) : NaN, '编辑读数', input)
  }
  function device(d, index=0, raw) {
    if (local(d)) throw Error(localOnly)
    if (!obj(d)) throw Error('设备记录须为对象。')
    const fields = (o,t,keys,path) => {
      for (const k of keys) if (has(o,k)) reading(k,o[k],path,t?.[k])
    }
    const scores = ['r23_multi','time_spy']
    const rounds = d?.inspections === undefined ? [{pc:d}] : d.inspections
    if (!Array.isArray(rounds)) throw Error('inspections 须为数组。')
    rounds.forEach((r,i) => {
      const path = '第 '+(index+1)+' 台，第 '+(i+1)+' 轮'
      const p = r?.pc, t = d.inspections === undefined ? {pc:raw} : raw?.inspections?.[i]
      fields(p?.hardware,t?.pc?.hardware,['ram_gb'],path)
      fields(p?.benchmarks,t?.pc?.benchmarks,scores,path)
      if (Array.isArray(p?.disks)) p.disks.forEach((disk,n) =>
        fields(disk,t?.pc?.disks?.[n],['capacity_gb','health_percent','power_on_hours'],path+'，第 '+(n+1)+' 盘'))
      if (Array.isArray(r?.repeats)) r.repeats.forEach((s,n) =>
        fields(s,t?.repeats?.[n],scores,path+'，第 '+(n+1)+' 次复测'))
    })
  }
  function check(x,raw) {
    if (local(x)) throw Error(localOnly)
    if (Array.isArray(x?.devices)) x.devices.forEach((d,i)=>device(d,i,raw?.devices?.[i]))
    else if (obj(x)) device(x,0,raw)
  }
  // Validate recognized v4 measurement paths only. Policy limits and BOM have their own rules.
  function inspect(x,t) {
    if (x?.schema === 'inspection/2') throw Error('10 组本机档案不能作为批次。请从原工具导出匿名验机批次。')
    if (x?.schema === 'inspection-private/1') {
      check(x.working,t?.working)
      if (Array.isArray(x.sources)) x.sources.forEach((s,i)=>checkSource(s?.source,t?.sources?.[i]?.source))
    } else if (x?.schema === 'inspection-transfer/1') check(x.batch,t?.batch)
    else if (x?.schema === 'inspection-evidence/1') check(x.device,t?.device)
    else checkSource(x,t)
  }
  function checkSource(x,t) {
    check(x,t)
    if (Array.isArray(x?.events)) x.events.forEach((e,i)=>check(e,t?.events?.[i]))
  }
  function parse(text, limit=1048576) {
    let x, tokens
    try {
      if (typeof text !== 'string' || new TextEncoder().encode(text).length > limit) throw Error()
      x = JSON.parse(text)
      // Preserve original numeric lexemes on a parallel tree, even on pre-reviver-context engines.
      const stack = []
      let last
      const shadow = text.replace(/"(?:[^"\\]|\\.)*"|[{}:]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, token => {
        if (token === '{') stack.push(new Set())
        if (token === '}') stack.pop()
        if (token === ':') {
          const key = JSON.parse(last)
          if (stack.at(-1).has(key)) throw Error()
          stack.at(-1).add(key)
        }
        last = token
        return /^[-0-9]/.test(token) ? '"'+token+'"' : token
      })
      tokens = JSON.parse(shadow)
    } catch { throw Error('JSON 无效、字段重复或超出文件上限。') }
    inspect(x,tokens)
    return x
  }
  // Disk interchange subset; no opaque metadata, raw labels, or source clock are returned.
  function disksFor10(text) {
    const x = parse(text)
    if (local(x)) throw Error(localOnly)
    if (x?.schema !== 'inspection-batch/1' || !Array.isArray(x.devices) || x.devices.length !== 1)
      throw Error('10 组只接收单机 inspection-batch/1 匿名批次。')
    const rounds = x.devices[0]?.inspections
    if (!Array.isArray(rounds) || !rounds.length || rounds.length>12) throw Error('须有 1–12 轮记录。')
    const inspections = rounds.map((r,i) => {
      const disks = r?.pc?.disks
      if (!Array.isArray(disks) || !disks.length || disks.length>16 || !disks.every(obj))
        throw Error('第 '+(i+1)+' 轮须有 1–16 块盘。无盘无法交接，请勿补造读数。')
      return {pc:{disks:disks.map(d=>({capacity_gb:d.capacity_gb??null,
        health_percent:d.health_percent??null,power_on_hours:d.power_on_hours??null}))}}
    })
    return {schema:'inspection-batch/1',devices:[{inspections}]}
  }
  return Object.freeze({rules, range, reading, edit, device, check, parse, disksFor10, localOnly, local})
})()
if (typeof module !== 'undefined') module.exports = globalThis.Precision
