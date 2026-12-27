// All internal times are integer nanoseconds. Shared by file:// and Node.
(function (root) {
  'use strict';
  const defaults = { glitch: 200, stretch: 12000, timeout: 35000 };
  const hex = (v, n = 2) => '0x' + v.toString(16).toUpperCase().padStart(n, '0');
  const address = s => s.address == null ? '—' : hex(s.address, s.tenBit ? 3 : 2);

  const timePowers = Object.freeze({s:9, ms:6, us:3, ns:0, ps:-3, fs:-6});
  // Shift the decimal point as text. The first discarded digit settles ties
  // before applying the sign, without converting fractional times to binary.
  function parseTimeNs(value, unit, line, allowSuffix=false, factor=1) {
    const fail = why => { throw Error('第 ' + line + ' 行 · ' + why); };
    const m = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?(?:\s*([a-zµμ]+))?$/i.exec(value);
    if (!m || (m[4] && !allowSuffix)) fail('时间格式错误');
    const scale = (m[4] || unit || '').toLowerCase().replace(/[µμ]/g,'u');
    if (!Object.hasOwn(timePowers,scale)) fail('时间缺单位或单位未知');
    if (factor!==1 && factor!==10 && factor!==100) fail('时基倍率无效');
    const [whole, frac=''] = m[2].split('.');
    const digits = (whole+frac).replace(/^0+/,'');
    const shift = timePowers[scale] + (factor===100?2:factor===10?1:0) + Number(m[3]||0);
    const split = digits.length - frac.length + shift;
    if (!digits || split<0) return 0;
    if (split>16) fail('时间超出安全范围');
    const magnitude = Number(digits.slice(0,split).padEnd(split,'0')) + (digits[split]>='5'?1:0);
    if (magnitude>4503599627370495) fail('时间超出安全范围');
    return magnitude && m[1]==='-' ? -magnitude : magnitude;
  }

  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    const sep = lines[0].match(/[,;\t]/)?.[0];
    const fields = line => line.split(sep).map(x => x.trim().replace(/^"([^"]*)"$/, '$1').trim());
    const head = fields(lines[0]).map(x => x.toLowerCase().replace(/[µμ]/g, 'u'));
    const c = head.indexOf('scl'), d = head.indexOf('sda');
    const time = head.findIndex(h => /^(time(stamp)?|t)(_|\s|\[|\()/.test(h));
    const suffix = head[time]?.replace(/^(?:time(?:stamp)?|t)/, '').trim();
    const unit = suffix?.match(/^_?([num]?s)$/)?.[1] ??
      suffix?.match(/^\[([num]?s)\]$/)?.[1] ?? suffix?.match(/^\(([num]?s)\)$/)?.[1];
    if (head.length !== 3 || c < 0 || d < 0 || !unit)
      throw Error('需要三列表头，例如 time_us,SCL,SDA（支持 s / ms / us / ns）');
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const row = fields(lines[i]);
      const fail = why => { throw Error('第 ' + (i + 1) + ' 行 · ' + why); };
      if (row.length !== 3 || !/^[01]$/.test(row[c]) || !/^[01]$/.test(row[d]))
        fail('需要三列，SCL 和 SDA 只能为 0 或 1');
      const t = parseTimeNs(row[time],unit,i+1);
      if (rows.length && t <= rows.at(-1).t) fail('时间倒退、重复或取整到同一 ns');
      rows.push({ t, scl: Number(row[c]), sda: Number(row[d]) });
      if (rows.length > 250000) fail('超过 250000 个样点，请分段导入');
    }
    if (rows.length < 2) throw Error('至少需要两个时间点');
    return rows;
  }

  // Drop a pulse only after observing both edges. Never guess its width at EOF.
  function filter(raw, threshold) {
    const glitches = [];
    if (!threshold) return { rows: raw, glitches };
    function edges(key) {
      const stack = [];
      let level = raw[0][key];
      for (const r of raw) {
        if (r[key] === level) continue;
        level = r[key];
        if (stack.length && r.t - stack.at(-1) < threshold) {
          const t = stack.pop();
          glitches.push({ channel: key.toUpperCase(), t, end: r.t });
        } else stack.push(r.t);
      }
      return stack;
    }
    const c = edges('scl'), d = edges('sda');
    const rows = [raw[0]];
    let i = 0, j = 0, { scl, sda } = raw[0];
    while (i < c.length || j < d.length) {
      const t = Math.min(c[i] ?? Infinity, d[j] ?? Infinity);
      if (c[i] === t) { i++; scl ^= 1; }
      if (d[j] === t) { j++; sda ^= 1; }
      rows.push({ t, scl, sda });
    }
    const t = raw.at(-1).t;
    if (t !== rows.at(-1).t) rows.push({ t, scl, sda });
    return { rows, glitches: glitches.sort((a,b) => a.t - b.t) };
  }

  function analyze(raw, options = {}) {
    const config = { ...defaults, ...options };
    const { glitch, stretch, timeout } = config;
    if (![glitch, stretch, timeout].every(Number.isSafeInteger) || glitch < 0 || stretch <= 0 || timeout <= stretch)
      throw Error('阈值须为整纳秒，毛刺 ≥ 0，且 0 < 延展 < 超时');
    const { rows, glitches } = filter(raw, glitch);
    const segments = [], issues = [], stretches = [];
    let s = null, bits = [], pending = null, low = null, transaction = 0;
    let prefix = rows[0].scl === 0 || rows[0].sda === 0;
    function issue(t, code, message, severity = 'error') {
      const item = { t, code, message, severity, segment: s?.id ?? null };
      issues.push(item);
      if (s) s.issues.push(item);
    }
    function begin(t) {
      const prev = s;
      if (prev) finish(t, 'Sr');
      else transaction++;
      s = { id: segments.length + 1, transaction, start: t, startKind: prev ? 'Sr' : 'S',
        address: null, direction: null, tenBit: false, bytes: [], issues: [], stretches: [], partial: [] };
      segments.push(s);
    }
    function byte() {
      const value = bits.slice(0, 8).reduce((v, b) => v * 2 + b.value, 0);
      const ack = !bits[8].value, t = bits[8].t;
      let kind = 'DATA';
      if (!s.bytes.length) {
        kind = 'ADDR';
        s.direction = value & 1 ? 'R' : 'W';
        s.tenBit = (value & 0xf8) === 0xf0;
        if (!s.tenBit) s.address = value >> 1;
        else if (s.direction === 'R') {
          const prev = segments.at(-2);
          if (s.startKind === 'Sr' && prev?.tenBit && prev.address != null &&
              (prev.address >> 8) === ((value >> 1) & 3) && prev.bytes.every(b => b.ack))
            s.address = prev.address;
          else issue(bits[0].t, 'TEN_CONTEXT', '10 位读地址缺少匹配的写前缀');
        }
      } else if (s.tenBit && s.direction === 'W' && s.bytes.length === 1) {
        kind = 'ADDR_LO';
        s.address = ((s.bytes[0].value & 6) << 7) | value;
      }
      const b = { kind, value, ack, start: bits[0].t, ackTime: t, bits };
      s.bytes.push(b);
      if (!ack && kind !== 'DATA') issue(t, 'ADDRESS_NACK', '地址未获应答');
      else if (!ack && s.direction === 'W') issue(t, 'DATA_NACK', '写入 ' + hex(value) + ' 未获应答');
      bits = [];
    }
    function commit() {
      if (!pending) return;
      if (!bits.length && s.bytes.at(-1)?.ack === false)
        issue(pending.t, 'AFTER_NACK', 'NACK 后仍有数据时钟');
      bits.push(pending);
      pending = null;
      if (bits.length === 9) byte();
    }
    function finish(t, endKind) {
      s.end = t;
      s.endKind = endKind;
      s.partial = bits;
      if (bits.length) issue(t, bits.length === 8 ? 'MISSING_ACK' : 'PARTIAL_BYTE',
        bits.length === 8 ? '缺少第 9 位应答时钟' : '字节未完成，仅收到 ' + bits.length + ' 位');
      else if (!s.bytes.length) issue(t, 'NO_ADDRESS', '起始后缺少地址');
      else if (s.tenBit && s.direction === 'W' && s.address == null && s.bytes[0].ack)
        issue(t, 'TEN_INCOMPLETE', '缺少 10 位地址低字节');
      else if (endKind !== 'EOF' && s.direction === 'R' && s.bytes.at(-1).kind === 'DATA' && s.bytes.at(-1).ack)
        issue(t, 'READ_END_ACK', '末个读字节仍为 ACK', 'warning');
      if (endKind === 'EOF') issue(t, 'MISSING_STOP', '采集结束，未见 STOP');
      bits = [];
      s = null;
    }
    function lowEnd(end, open = false) {
      if (low == null) return;
      const width = end - low;
      if (width > stretch) {
        const event = { t: low, end, width, open, segment: s?.id ?? null };
        stretches.push(event);
        if (s) s.stretches.push(event);
        if (width > timeout) issue(low + timeout, 'SCL_TIMEOUT', 'SCL 持续低电平超时');
      }
      low = null;
    }
    if (prefix) issue(rows[0].t, 'LEADING_FRAGMENT', '采集开头总线非空闲，等待 START', 'warning');
    if (!rows[0].scl) low = rows[0].t;
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i-1], b = rows[i], t = b.t;
      if (!a.scl && b.scl) {
        lowEnd(t);
        if (a.sda !== b.sda) issue(t, 'AMBIGUOUS_EDGE', 'SCL 上升与 SDA 同时变化，采样不确定');
        if (s) pending = { t, value: b.sda };
        else if (!prefix) {
          issue(t, 'ORPHAN_CLOCK', '未见 START，忽略前导时钟', 'warning');
          prefix = true;
        }
      } else if (a.scl && !b.scl) {
        commit();
        low = t;
      } else if (b.scl && a.sda !== b.sda) {
        // This high phase belongs to STOP/Sr setup, not a sampled data bit.
        pending = null;
        if (!b.sda) begin(t);
        else if (s) finish(t, 'P');
        else issue(t, 'ORPHAN_STOP', 'STOP 前未见 START', 'warning');
        prefix = false;
      }
    }
    const end = rows.at(-1).t;
    lowEnd(end, true);
    commit();
    if (s) finish(end, 'EOF');
    // A fault discovered on ACK can refer back to the first bit of the address.
    // Stable sorting keeps detection order for diagnostics sharing a timestamp.
    const byTime = (a,b) => a.t-b.t;
    issues.sort(byTime);
    for (const segment of segments) segment.issues.sort(byTime);
    const firstError = issues.find(x => x.severity === 'error') ?? null;
    return { raw, rows, glitches, config, segments, stretches, issues, firstError, transactionCount: transaction };
  }

  function report(r, id) {
    const selected = id == null ? null : r.segments[id - 1];
    if (id != null && !selected) throw Error('分段编号不存在');
    const issues = selected ? selected.issues : r.issues;
    return { unit: 'ns', config: r.config,
      start: selected?.start ?? r.raw[0].t, end: selected?.end ?? r.raw.at(-1).t,
      transactionCount: selected ? 1 : r.transactionCount,
      glitches: selected ? r.glitches.filter(g => g.t >= selected.start && g.t < selected.end) : r.glitches,
      stretches: selected ? selected.stretches : r.stretches,
      issues, firstError: issues.find(x => x.severity === 'error') ?? null,
      segments: selected ? [selected] : r.segments };
  }
  function byteCSV(r, id) {
    const lines = ['segment,transaction,start_ns,end_ns,start_kind,end_kind,address,direction,byte_index,kind,value,first_bit_ns,ack_ns,ack,partial_bits,issues'];
    for (const s of report(r, id).segments) {
      const prefix = [s.id, s.transaction, s.start, s.end, s.startKind, s.endKind, s.address == null ? '' : address(s), s.direction];
      const tail = [s.partial.map(b => b.value).join(''), s.issues.map(x => x.code).join('|')];
      if (!s.bytes.length) lines.push([...prefix, '', '', '', '', '', '', ...tail].join(','));
      s.bytes.forEach((b,i) => lines.push([...prefix, i, b.kind, hex(b.value), b.start, b.ackTime, b.ack ? 'ACK' : 'NACK', ...tail].join(',')));
    }
    return lines.join('\r\n') + '\r\n';
  }
  const api = { defaults, timePowers, parseTimeNs, parseCSV, analyze, report, byteCSV, hex, address };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Bus = api;
})(globalThis);
