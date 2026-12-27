/* Pure policy module. Uses the same implementation in Node and browsers. */
(function (root) {
  'use strict'
  const platforms = { windows: 'Windows', macos: 'macOS', linux: 'Linux', other: '其他平台', unknown: '未确认' }
  const launchers = { pcl: 'PCL', hmcl: 'HMCL', prism: 'Prism', official: '官方启动器', unknown: '其他或未知' }
  const formats = { unknown: '未核实', both: '两种均支持', mrpack: '仅支持 .mrpack', zip: '仅支持 .zip', none: '两种均不支持' }
  const configs = { isolate: '新建独立实例', keep: '迁移并保留本地修改', replace: '直接覆盖原配置' }
  const verdicts = { pass: '符合条件', unknown: '待核实', blocked: '不兼容' }
  const families = { forge: 'Forge', neoforge: 'NeoForge', fabric: 'Fabric', quilt: 'Quilt', unknown: '未确认' }
  const modes = { public: '双包对比', custom: '自填清单', ready: '正常升级', blocked: '冲突升级' }
  const defaults = {
    mode: 'public', platform: 'unknown', launcher: 'unknown', formats: 'unknown',
    java: null, bits: null, mc: '', loader: 'unknown', build: '', config: 'isolate', freeBytes: null
  }
  const choices = { mode: modes, platform: platforms, launcher: launchers, formats, loader: families, config: configs }
  const severities = ['pass', 'unknown', 'blocked']
  const reason = { missing: '缺前置', version: '依赖版本不符', conflict: '互斥', cycle: '循环' }
  const invalid = () => { throw new Error('输入不符合预演格式，请检查选项、版本与容量。') }

  function requirement(spec) {
    if (!spec || Object.getPrototypeOf(spec)!==Object.prototype ||
        Object.keys(spec).sort().join(',')!=='archiveBytes,build,format,java,loader,mc' ||
        !['mrpack','zip'].includes(spec.format) || !Object.hasOwn(families,spec.loader) ||
        typeof spec.loader!=='string' || spec.loader==='unknown' ||
        !Number.isInteger(spec.java) || spec.java<1 || spec.java>99 ||
        !Number.isSafeInteger(spec.archiveBytes) || spec.archiveBytes<1 ||
        ![spec.build,spec.mc].every(s=>typeof s==='string' && /^\d{1,3}(\.\d{1,3}){1,3}$/.test(s))) {
      throw new Error('请填全包要求。版本用点分数字，包大小为正整数字节。')
    }
    return {...spec}
  }

  function validate(input) {
    if (input?.mode==='custom' && Object.hasOwn(input,'spec')) {
      const {spec,...env}=input
      return {...validateBase(env),spec:requirement(spec)}
    }
    if(input?.mode==='custom') invalid()
    return validateBase(input)
  }
  function validateBase(input) {
    if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
        Object.keys(input).length !== Object.keys(defaults).length ||
        !Object.keys(defaults).every(key => Object.hasOwn(input, key))) invalid()
    for (const [key, options] of Object.entries(choices)) {
      if (typeof input[key] !== 'string' || !Object.hasOwn(options, input[key])) invalid()
    }
    const { java, bits, mc, build, freeBytes } = input
    if (java !== null && (!Number.isInteger(java) || java < 1 || java > 99)) invalid()
    if (![null, 32, 64].includes(bits)) invalid()
    if (freeBytes !== null && (!Number.isSafeInteger(freeBytes) || freeBytes < 0)) invalid()
    for (const s of [mc, build]) {
      if (typeof s !== 'string' || (s !== '' && !/^\d{1,3}(\.\d{1,3}){1,3}$/.test(s))) invalid()
    }
    if (input.loader === 'unknown' && build) invalid()
    if ((input.platform === 'unknown' || ['unknown','official'].includes(input.launcher)) && input.formats !== 'unknown') invalid()
    return Object.fromEntries(Object.keys(defaults).map(k => [k, input[k]]))
  }

  function assess(i, pack) {
    const sim = pack.model === 'upgrade'
    const checks = []
    const add = (criterion, status, evidence, source, next = '') =>
      checks.push({ criterion, status, evidence, source, next })
    const source = i.mode === 'custom' ? '手填清单' : '模拟清单 · ' + pack.name
    const guide = '预演导入规则'
    const env = platforms[i.platform] + ' / ' + launchers[i.launcher] + ' / .' + pack.format
    const method = { prism: '添加实例 → 导入', hmcl: '将原包拖入窗口', pcl: '将原包拖入窗口' }[i.launcher]
    if (i.launcher === 'official') {
      add('平台与格式', 'blocked', env + '。官方启动器不适用本次导入流程。', guide, '选择可导入该格式的启动器。')
    } else if (!method || i.platform === 'unknown' || i.formats === 'unknown') {
      add('平台与格式', 'unknown', env + '。缺少该系统上具体版本的格式支持证据。', guide, '核对本机启动器的导入菜单与支持格式。')
    } else {
      const ok = i.formats === 'both' || i.formats === pack.format
      add('平台与格式', ok ? 'pass' : 'blocked', env + '。' + formats[i.formats] + '。',
        '手动声明的本机能力' + (sim ? ' · 模拟格式' : ' · ' + guide), ok ? method : '换用明确支持此格式的版本。')
    }

    const java = (i.java ?? '未知') + ' / ' + (i.bits ? i.bits + ' 位' : '位数未知')
    const j = i.bits === 32 ? 'blocked' : i.java === pack.java && i.bits === 64 ? 'pass' : 'unknown'
    add('Java', j, '所选 ' + java + '。预演基准为 64 位 Java ' + pack.java + '。' +
      (i.bits === 32 ? '32 位不符合本流程要求。' : i.java && i.java !== pack.java ? '其他主版本未验证。' : ''),
      source + (sim ? ' · 模拟采用 64 位' : ' · ' + guide), j === 'pass' ? '' : '核对启动器为该实例选择的运行时。')

    const game = !i.mc ? 'unknown' : i.mc === pack.mc ? 'pass' : 'blocked'
    add('游戏版本', game, '目标 ' + (i.mc || '未知') + '，清单指定 ' + pack.mc + '。', source,
      game === 'pass' ? '' : '为该包单独选用清单版本。')
    const [family, build] = pack.loader.split(' ')
    const loader = i.loader === 'unknown' ? 'unknown' : families[i.loader] !== family ? 'blocked'
      : !i.build ? 'unknown' : i.build === build ? 'pass' : 'blocked'
    add('加载器', loader, '目标 ' + families[i.loader] + ' ' + (i.build || '构建未知') +
      '，清单指定 ' + pack.loader + '。按精确版本复现。', source,
      loader === 'pass' ? '' : '核对加载器家族及完整构建号。')

    if (i.config === 'replace') {
      add('配置保留', 'blocked', '直接覆盖可能丢失本地修改。', '预演保留策略', '改用独立实例。')
    } else if (i.config === 'isolate') {
      add('配置保留', 'pass', '计划使用独立空目录，原配置留在原处，不迁移。', '预演保留策略', '实际导入前核对目标为空。')
    } else if (!sim) {
      add('配置保留', 'unknown', '当前清单未提供基础、本地与新版配置。', source, '在副本上逐项核对，或选择独立实例。')
    } else {
      add('配置保留', pack.conflicts ? 'blocked' : 'pass',
        '保留本地修改 ' + pack.preserved + ' 项，冲突 ' + pack.conflicts + ' 项。', '模拟三方配置对比',
        pack.conflicts ? '在模拟副本中先解决冲突。' : '')
    }

    // One empty staging volume. Archive bytes are a floor, never an installed size.
    const required = sim ? pack.fullBytes + pack.downloadBytes : pack.archiveBytes
    const lack = i.freeBytes !== null && i.freeBytes < required
    const storage = lack ? 'blocked' : sim && i.freeBytes !== null ? 'pass' : 'unknown'
    const budget = sim ? '模拟暂存 ' + pack.downloadBytes + ' B + 独立副本 ' + pack.fullBytes +
      ' B = ' + required + ' B，复用节省传输 ' + pack.savedBytes + ' B。'
      : '同卷新暂存原包至少 ' + required + ' B，解压、补全和临时空间未知。'
    add('可用空间', storage, (i.freeBytes === null ? '未提供可用量。' : '可用 ' + i.freeBytes + ' B。') +
      budget + (lack ? '至少差 ' + (required - i.freeBytes) + ' B。' : ''),
      sim ? '模拟增量与同卷副本' : source + ' · size',
      lack ? '选择空间更充足的目标卷。' : storage === 'unknown' ? '核实目标卷余量与完整安装峰值。' : '')

    if (!sim) {
      add('模组依赖', 'unknown', '只有整合包元数据，未提供完整客户端依赖图。', source,
        '核对客户端依赖和补全方式。')
    } else {
      add('模组依赖', pack.errors.length ? 'blocked' : 'pass',
        '模拟客户端声明图中有 ' + pack.errors.length + ' 项阻断。' +
          pack.errors.map(code => reason[code] || code).join('、'), '模拟客户端依赖图',
        pack.errors.length ? '先补齐前置依赖、对齐版本，再处理互斥项。' : '')
    }
    const counts = Object.fromEntries(severities.map(s => [s, checks.filter(c => c.status === s).length]))
    return { pack: { ...pack, ...(sim ? { errors: [...pack.errors] } : {}) },
      status: counts.blocked ? 'blocked' : counts.unknown ? 'unknown' : 'pass', counts, checks }
  }

  function preview(data, request = {}) {
    if (!request || Object.getPrototypeOf(request) !== Object.prototype) invalid()
    const input = validate({ ...defaults, ...request })
    const simulation = true
    const t=input.spec
    const packs = t ? [{id:'custom',name:'自填包',simulation,model:'archive',format:t.format,
      loader:families[t.loader]+' '+t.build,java:t.java,mc:t.mc,archiveBytes:t.archiveBytes}]
      : input.mode==='public' ? data.catalog : [data.simulations[input.mode]]
    if (!packs.length || packs.some(p=>p?.simulation!==true)) invalid()
    const results = packs.map(p => assess(input, p))
    results.sort((a,b) => a.counts.blocked - b.counts.blocked || a.counts.unknown - b.counts.unknown)
    return { schema: 'import-preview/1', simulation, input, results }
  }

  // Match against a fresh computation. Do not trust or display imported report text.
  function same(expected, value) {
    if (expected === value) return true
    if (!expected || !value || typeof expected !== 'object' || typeof value !== 'object' ||
        Array.isArray(expected) !== Array.isArray(value)) return false
    const keys = Object.keys(expected)
    return keys.length === Object.keys(value).length &&
      keys.every(k => Object.hasOwn(value,k) && same(expected[k], value[k]))
  }

  function restore(data, text) {
    if (typeof text !== 'string' || new TextEncoder().encode(text).length > 65536) invalid()
    // JSON.parse alone collapses duplicate keys. Scan string tokens before parsing.
    const scopes=[]
    for(const m of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
      const token=m[0]
      if(token==='{') scopes.push(new Set())
      else if(token==='}') scopes.pop()
      else if(token.endsWith(':')){
        const key=JSON.parse(token.slice(0,-1)),keys=scopes.at(-1)
        if(!keys || keys.has(key)) invalid()
        keys.add(key)
      }
    }
    let parsed
    try { parsed = JSON.parse(text) } catch { invalid() }
    const fresh = preview(data, validate(parsed?.input))
    if (!same(fresh, parsed)) throw new Error('计划已更改，或清单、规则版本不匹配。请重新预演。')
    return fresh
  }

  function example(mode) {
    if(mode==='custom')return {...example('public'),mode,spec:{format:'mrpack',java:17,mc:'1.20.1',loader:'forge',build:'47.4.18',archiveBytes:268435456}}
    return { mode, platform:'windows', launcher:'prism', formats:'both', java:mode === 'public' ? 17 : 21,
      bits:64, mc:'1.20.1', loader:'forge', build:'47.4.18', config:mode === 'public' ? 'isolate' : 'keep',
      freeBytes:mode === 'public' ? 1073741824 : 39936 }
  }

  function capacity(value,unit) {
    value=value.trim()
    if(!value)return null
    const factor={B:1n,MiB:1048576n,GiB:1073741824n}[unit]
    if(typeof factor!=='bigint'||!/^\d{1,16}(\.\d{1,9})?$/.test(value)||(unit==='B'&&value.includes('.')))
      throw new Error('容量须为非负数，最多 9 位小数，字节须为整数。')
    const [n,f='']=value.split('.')
    const bytes=Number(BigInt(n+f)*factor/10n**BigInt(f.length))
    if(!Number.isSafeInteger(bytes))throw new Error('容量超过可精确处理的范围。')
    return bytes
  }

  const api = { capacity, preview, restore, example, defaults: Object.freeze(defaults), choices, verdicts }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.ImportPreview = api
})(globalThis)
