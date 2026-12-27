import {evaluate,compare} from './model.mjs'
export const limits = Object.freeze({chars:32768, bytes:24000, actions:256, hits:1024})
const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true})
const rules = 'window-lab/ms-1'

function expect(ok, message) {
  if (!ok) throw new Error(message)
}
function fields(value, keys, label) {
  expect(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k=>Object.hasOwn(value,k)),
    label + '字段缺失或包含未知字段，必须包含 ' + keys.join('、'))
}
function name(value, max, label) {
  expect(typeof value === 'string' && value.trim() && value.length <= max &&
    !/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(value), label+'为空、过长或含控制字符')
  return value.trim().normalize('NFC')
}


export function inspect(document) {
  fields(document, ['team','plan'], '分享内容')
  const {team, plan} = document
  expect(Array.isArray(team) && team.length === 3, '需要三名有顺序的队员')
  const members = Array.from(team, x=>name(x,32,'队员名'))
  expect(new Set(members).size === 3, '队员不能重复')
  fields(plan,['start','end','actions'],'窗口')
  expect(Array.isArray(plan.actions) && plan.actions.length >= 1 &&
    plan.actions.length <= limits.actions, '动作数必须在 1–256 之间')
  const actions = Array.from(plan.actions, (a,i)=>{
    fields(a,['id','name','start','hits'],'动作 '+(i+1))
    expect(typeof a.hits === 'string' && a.hits.length <= 2048 &&
      /^[0-9:：*，,\s-]+$/u.test(a.hits), '第 '+(i+1)+' 行逐击文本无效或过长')
    return {id:a.id, name:name(a.name,64,'动作名'), start:a.start, hits:a.hits}
  })
  const result = evaluate({start:plan.start,end:plan.end,actions})
  expect(result.hits.length <= limits.hits,'逐击数量超过 1024')
  for (const a of actions) {
    a.id = Number(a.id)
    a.start = Number(a.start)
  }
  return {document:{team:members,plan:{start:result.start,end:result.end,actions}},result}
}

function checksum(text) {
  let value = 0xffffffff
  for (const byte of utf8.encode(text)) {
    value ^= byte
    for (let k=0;k<8;k++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0)
  }
  return ((~value) >>> 0).toString(16).padStart(8,'0')
}
function base64(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
function summary(r) { return {hits:r.hits.length, inside:r.count, total:r.total} }

function serialize({document,result}) {
  const payload = {rules, ...document, summary:summary(result)}
  const bytes = utf8.encode(JSON.stringify(payload))
  expect(bytes.length <= limits.bytes, '内容超过 24,000 字节')
  const body = 'ZZR2.' + base64(bytes)
  return body + '.' + checksum(body)
}

export function encode(document) {
  return serialize(inspect(document))
}

export function decode(code) {
  expect(typeof code === 'string' && code.length <= limits.chars,'分享码为空或超过 32,768 字符')
  const trimmed = code.trim()
  const match = /^(ZZR[12])\.([A-Za-z0-9_-]+)\.([a-f0-9]{8})$/.exec(trimmed)
  expect(match, '格式错误或版本不支持，仅支持 ZZR1 和 ZZR2')
  const [,version,payload,crc] = match
  expect(payload.length <= limits.bytes*4/3, '内容超过 24,000 字节')
  expect(checksum(version+'.'+payload) === crc, '校验失败，分享码可能被截断或改动')
  let raw
  try {
    const bytes = Uint8Array.from(atob(payload.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0))
    if (base64(bytes) !== payload) throw Error()
    const text = decoder.decode(bytes)
    raw = JSON.parse(text)
    if (JSON.stringify(raw) !== text) throw Error()
  } catch {
    throw Error('编码无效，需使用完整的 UTF-8 紧凑 JSON 分享码')
  }
  let checked
  if (version === 'ZZR1') {
    fields(raw,['team','start','end','actions'],'旧版')
    const {team,...plan} = raw
    checked = inspect({team,plan})
  } else {
    fields(raw,['rules','team','plan','summary'],'新版')
    expect(raw.rules === rules,'窗口规则版本不匹配')
    checked = inspect({team:raw.team, plan:raw.plan})
    const reference = summary(checked.result)
    fields(raw.summary,Object.keys(reference),'回放摘要')
    expect(Object.keys(reference).every(k=>raw.summary[k]===reference[k]),'逐击复算结果与回放摘要不符')
  }
  return {...checked, version, code:serialize(checked)}
}

function difference(current, next) {
  const old = current.document, incoming = next.document
  const members = incoming.team.map((x,i)=>({slot:i+1, before:old.team[i], after:x}))
    .filter(x=>x.before!==x.after)
  const changes = new Map()
  for (const [side,plan] of [['before',old.plan],['after',incoming.plan]]) {
    plan.actions.forEach((row,index)=>{
      if (!changes.has(row.id)) changes.set(row.id,{id:row.id})
      changes.get(row.id)[side] = {...row,position:index+1}
    })
  }
  const actions = [...changes.values()].filter(row=>JSON.stringify(row.before)!==JSON.stringify(row.after))
  const hits = compare(current.result,next.result)
  return {members,actions,hits,delta:next.result.total-current.result.total,
    windowChanged:old.plan.start!==incoming.plan.start || old.plan.end!==incoming.plan.end}
}


export function session(initial) {
  let current = decode(encode(initial)), previous = null, candidate = null
  const invalidate = () => { candidate = null }
  return {
    snapshot:()=>structuredClone(current),
    canUndo:()=>previous !== null,
    invalidate,
    preview(input) {
      invalidate()
      const next = typeof input === 'string' ? decode(input) : decode(encode(input))
      const ticket = Symbol('preview')
      const diff = difference(current,next)
      candidate = {ticket, code:next.code}
      return {ticket,next,diff}
    },
    apply(ticket) {
      expect(candidate && ticket === candidate.ticket,'预览已失效，请重新校验')
      const next = decode(candidate.code)
      invalidate()
      previous = current
      current = next
    },
    undo() {
      invalidate()
      expect(previous,'暂无可撤销的导入')
      current = previous
      previous = null
    }
  }
}
