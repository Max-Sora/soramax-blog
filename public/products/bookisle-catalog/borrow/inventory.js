(() => {
  'use strict';

  const csv = globalThis.BookisleCatalog;
  const fields = ['isbn', 'title', 'author', 'categoryName', 'shelfCode'];
  const labels = { title: '书名', author: '作者', categoryName: '分类', shelfCode: '书架' };

  function plan(booksState, records, sourceLines = new Map()) {
    const byCode = new Map(booksState.books.map(book => [book.isbn, book]));
    const changes = [];
    const unchanged = [];
    const issues = [];
    for (const row of records) {
      const prior = byCode.get(row.isbn);
      const line = sourceLines.get(row.isbn);
      if (!prior) {
        changes.push({ status: 'add', isbn: row.isbn, title: row.title, line, stock: row.totalStock ?? 1 });
        continue;
      }
      const metadata = fields.slice(1).filter(key => prior[key] !== row[key]);
      const stock = row.totalStock ?? prior.totalStock;
      const stockChanged = stock !== prior.totalStock;
      if (!metadata.length && !stockChanged) {
        unchanged.push(row.isbn);
        continue;
      }
      const borrowed = booksState.loans.filter(loan => loan.bookId === prior.id && loan.returnTime === null).length;
      const waiting = booksState.reservations.some(reservation => reservation.bookId === prior.id &&
        ['WAITING', 'READY'].includes(reservation.status));
      const conflict = stock < borrowed ? '总册数不能低于已借出的 ' + borrowed + ' 册' :
        waiting ? '存在排队或待取预约，请先处理预约' :
        metadata.length && borrowed ? '存在未归还借阅，归还后可更新书目信息' : '';
      if (conflict) {
        issues.push({ line, isbn: row.isbn, message: conflict });
        continue;
      }
      changes.push({ status: 'update', isbn: row.isbn, title: row.title, line, stock,
        oldStock: prior.totalStock, metadata: metadata.map(key => labels[key]) });
    }
    if (booksState.books.length + changes.filter(row => row.status === 'add').length > 1000) {
      issues.push({ message: '合并后库存最多容纳 1,000 种书目' });
    }
    return { changes, unchanged, issues, ok: issues.length === 0 };
  }

  function preview(booksState, input) {
    const parsed = csv.reconcile('', input);
    if (!parsed.ok) return { ok: false, issues: parsed.issues, changes: [], unchanged: [], duplicates: parsed.stats.duplicates };
    const lines = new Map();
    for (const change of parsed.changes) {
      if (!lines.has(change.record.isbn)) lines.set(change.record.isbn, change.line);
    }
    const result = plan(booksState, parsed.records, lines);
    const changing = new Set(result.changes.map(row => row.isbn));
    return { ...result, duplicates: parsed.stats.duplicates,
      rows: parsed.records.filter(row => changing.has(row.isbn)) };
  }

  function normalizeRows(rows) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 1000) return null;
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row) ||
          Object.keys(row).length !== fields.length + Number(Object.hasOwn(row, 'totalStock')) ||
          fields.some(key => !Object.hasOwn(row, key) || typeof row[key] !== 'string' || row[key].length > 240) ||
          (Object.hasOwn(row, 'totalStock') &&
            (!Number.isInteger(row.totalStock) || row.totalStock < 0 || row.totalStock > 1000))) return null;
    }
    const result = csv.reconcile('', csv.toCsv(rows));
    if (!result.ok || result.records.length !== rows.length) return null;
    return result.records.map(row => ({
      ...Object.fromEntries(fields.map(key => [key, row[key]])),
      ...(Object.hasOwn(row, 'totalStock') ? { totalStock: row.totalStock } : {})
    }));
  }

  function apply(booksState, rows) {
    const result = plan(booksState, rows);
    if (!result.ok) return { ok: false, code: 'INVENTORY_CONFLICT', state: booksState,
      message: result.issues.map(issue => [issue.isbn, issue.message].filter(Boolean).join(' · ')).join('。') };
    if (!result.changes.length) return { ok: true, code: 'UNCHANGED', state: booksState, message: '库存已包含相同内容' };
    const changed = new Map(result.changes.map(change => [change.isbn, change]));
    const source = new Map(rows.map(row => [row.isbn, row]));
    let id = Math.max(0, ...booksState.books.map(book => book.id));
    const books = booksState.books.map(book => {
      const change = changed.get(book.isbn);
      return change ? { ...book, ...source.get(book.isbn), totalStock: change.stock } : book;
    });
    for (const change of result.changes) {
      if (change.status === 'add') books.push({ ...source.get(change.isbn), id: ++id, totalStock: change.stock });
    }
    return { ok: true, code: 'OK', state: { ...booksState, books },
      message: '已提交 ' + result.changes.length + ' 项库存变更' };
  }

  globalThis.BookisleInventory = Object.freeze({ preview, normalizeRows, apply });
})();
