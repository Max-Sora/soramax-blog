(() => {
  'use strict';

  const fields = ['isbn', 'title', 'author', 'categoryName', 'shelfCode'];
  const stock = 'totalStock';
  const maxBytes = 512 * 1024;
  const maxRows = 1000;
  const byteLength = text => new TextEncoder().encode(text).length;

  // 记录物理行，带引号的跨行字段仍属于一条书目。
  function parseCsv(text, source) {
    const rows = [];
    const bad = (line, column, message) => ({ rows: [], issues: [{ source, line, column, message }] });
    if (byteLength(text) > maxBytes) return bad(1, 1, '文件超过 512 KiB');
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    let cells = [];
    let field = '';
    let mode = 'plain';
    let line = 1;
    let column = 1;
    let rowLine = 1;
    function finishRow() {
      cells.push(field);
      if (cells.length > 1 || cells[0].trim()) rows.push({ line: rowLine, cells });
      cells = [];
      field = '';
      mode = 'plain';
    }
    for (let index = 0; index < text.length; index++, column++) {
      const char = text[index];
      if (mode === 'quoted') {
        if (char === '"' && text[index + 1] === '"') {
          field += '"';
          index++;
          column++;
        } else if (char === '"') {
          mode = 'closed';
        } else {
          field += char;
          if (char === '\n') { line++; column = 0; }
        }
      } else if (char === ',') {
        cells.push(field);
        field = '';
        mode = 'plain';
      } else if (char === '\n') {
        finishRow();
        line++;
        column = 0;
        rowLine = line;
      } else if (mode === 'closed') {
        return bad(line, column, '闭合引号后需要逗号或换行');
      } else if (char === '"') {
        if (field) return bad(line, column, '引号只能出现在字段起始处');
        mode = 'quoted';
      } else {
        field += char;
      }
    }
    if (mode === 'quoted') return bad(line, column, '引号未闭合');
    finishRow();
    if (rows.length > maxRows + 1) return bad(rows[maxRows + 1].line, 1, '此表超过 1,000 条书目');
    return { rows, issues: [] };
  }

  function isbn13Check(base) {
    const sum = Array.from(base, (char, index) => Number(char) * (index % 2 ? 3 : 1))
      .reduce((total, number) => total + number, 0);
    return String((10 - sum % 10) % 10);
  }

  function normalizeIsbn(value) {
    const code = value.normalize('NFKC').toUpperCase().trim();
    if (/^(?:DEMO-|ISBN-D)\d{3,8}$/.test(code)) return code;
    const digits = code.replace(/[\s\-‐‑–—]/g, '');
    if (/^97[89]\d{10}$/.test(digits) && isbn13Check(digits.slice(0, 12)) === digits[12]) return digits;
    if (!/^\d{9}[\dX]$/.test(digits)) return null;
    const sum = Array.from(digits, (char, index) => (char === 'X' ? 10 : Number(char)) * (10 - index))
      .reduce((total, number) => total + number, 0);
    if (sum % 11) return null;
    const base = '978' + digits.slice(0, 9);
    return base + isbn13Check(base);
  }

  function readCatalog(text, source, optional = false) {
    if (!text.trim() && optional) return { records: [], issues: [] };
    const { rows, issues } = parseCsv(text, source);
    if (issues.length) return { records: [], issues };
    const header = rows.shift();
    const order = header?.cells.map(cell => cell.trim()) || [];
    const hasStock = order.includes(stock);
    const expected = fields.length + Number(hasStock);
    if (order.length !== expected || !fields.every(field => order.includes(field))) {
      return { records: [], issues: [{
        source, line: header?.line || 1, column: 1, message: '表头需包含 ' + fields.join(', ') + '，可加 totalStock'
      }] };
    }
    const records = [];
    for (const row of rows) {
      const issue = (column, message) => issues.push({ source, line: row.line, column, message });
      if (row.cells.length !== expected) {
        issue(Math.min(row.cells.length + 1, expected + 1), '该行有 ' + row.cells.length + ' 列，应为 ' + expected + ' 列');
        continue;
      }
      const start = issues.length;
      const record = Object.fromEntries(order.map((field, index) => [field, row.cells[index].trim()]));
      record.isbn = normalizeIsbn(record.isbn);
      if (!record.isbn) issue(order.indexOf('isbn') + 1, '无效的 ISBN 校验位或演示编号');
      for (const field of fields.slice(1)) {
        const value = record[field];
        const column = order.indexOf(field) + 1;
        if (['title', 'author'].includes(field) && !value) issue(column, field + ' 不能为空');
        if (value.length > 240 || /[\u0000-\u0008\u000B-\u001F]/u.test(value)) issue(column, field + ' 超长或含控制字符');
        const normalized = value.normalize('NFKC');
        if (/(?:^|\n)\s*[=+\-@]/u.test(normalized)) issue(column, field + ' 含电子表格式的公式前缀');
      }
      if (hasStock) {
        const quantity = record[stock];
        if (!quantity) delete record[stock];
        else if (!/^(?:0|[1-9]\d{0,2}|1000)$/.test(quantity)) {
          issue(order.indexOf(stock) + 1, '总册数应为 0–1000 的整数，或留空');
        } else record[stock] = Number(quantity);
      }
      if (issues.length === start) records.push({ source, line: row.line, record, order });
    }
    return { records, issues };
  }

  function toCsv(records) {
    const columns = records.some(row => Object.hasOwn(row, stock)) ? [...fields, stock] : fields;
    const escape = value => {
      const text = String(value ?? '');
      return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    };
    return '\uFEFF' + [columns.join(','), ...records.map(row => columns.map(key => escape(row[key])).join(','))].join('\r\n') + '\r\n';
  }

  function reconcile(baseline, incoming) {
    const first = readCatalog(baseline, 'baseline', true);
    const second = readCatalog(incoming, 'incoming');
    const unique = new Map();
    const issues = [...first.issues, ...second.issues];
    const changes = [];
    const stats = { retained: 0, added: 0, duplicates: 0, conflicts: 0 };
    for (const row of [...first.records, ...second.records]) {
      const prior = unique.get(row.record.isbn);
      if (!prior) {
        unique.set(row.record.isbn, row);
        const status = row.source === 'baseline' ? 'retained' : 'added';
        stats[status]++;
        changes.push({ ...row, status });
        continue;
      }
      const differing = fields.slice(1).filter(key => prior.record[key] !== row.record[key]);
      if (Object.hasOwn(prior.record, stock) && Object.hasOwn(row.record, stock) &&
          prior.record[stock] !== row.record[stock]) differing.push(stock);
      if (!differing.length) {
        if (!Object.hasOwn(prior.record, stock) && Object.hasOwn(row.record, stock)) {
          prior.record = { ...prior.record, [stock]: row.record[stock] };
        }
        stats.duplicates++;
        changes.push({ ...row, status: 'duplicate', prior });
        continue;
      }
      stats.conflicts++;
      for (const field of differing) issues.push({
        source: row.source, line: row.line, column: row.order.indexOf(field) + 1,
        message: field + ' 与同编号书目冲突', priorSource: prior.source, priorLine: prior.line
      });
    }
    const records = Array.from(unique.values(), entry => entry.record);
    if (records.length > maxRows || byteLength(toCsv(records)) > maxBytes) issues.push({
      source: 'incoming', line: 1, column: 1, message: '合并结果超过回读上限，请分批处理'
    });
    issues.sort((a, b) => a.source.localeCompare(b.source) || a.line - b.line || a.column - b.column);
    return { records, changes, issues, stats, ok: issues.length === 0 };
  }

  globalThis.BookisleCatalog = Object.freeze({ reconcile, toCsv, normalizeIsbn, maxBytes });
})();
