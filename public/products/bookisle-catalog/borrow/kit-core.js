(() => {
  'use strict';

  const book = globalThis.BookisleOffline;
  const equipment = globalThis.BookisleEquipment;
  const inventory = globalThis.BookisleInventory;
  const domains = ['books', 'equipment'];
  const kind = 'bookisle-offline-kit';
  const limit = 500;
  const backupLimit = 2 * 1024 * 1024;
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const hasFields = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
  const idPattern = /^E[1-9]\d{0,8}$/;
  const bookFields = { borrow: 'bookId', reserve: 'bookId', return: 'loanId', cancel: 'reservationId' };

  function createKit() {
    return {
      books: book.createDemo(), equipment: equipment.createDemo(),
      streams: { books: [], equipment: [] }
    };
  }

  function normalizeBook(action) {
    if (action.type === 'catalogImport' && hasFields(action, ['type', 'rows'])) {
      const rows = inventory.normalizeRows(action.rows);
      return rows ? { type: action.type, rows } : null;
    }
    if (typeof action.type !== 'string' || !Object.hasOwn(bookFields, action.type)) return null;
    const field = bookFields[action.type];
    if (!hasFields(action, ['type', 'readerId', field]) || !['A', 'B', 'C'].includes(action.readerId) ||
        !Number.isSafeInteger(action[field]) || action[field] < 1) return null;
    return { type: action.type, readerId: action.readerId, [field]: action[field] };
  }

  function applyEvent(state, event) {
    const fail = (code, message) => ({ ok: false, code, message, state });
    if (!hasFields(event, ['domain', 'id', 'action']) || !domains.includes(event.domain) ||
        typeof event.id !== 'string' || !idPattern.test(event.id) ||
        !event.action || typeof event.action !== 'object' || Array.isArray(event.action) ||
        Object.hasOwn(event.action, 'id')) return fail('INVALID_EVENT', '事件类型、编号或内容无效');

    const { domain, id } = event;
    const stream = state.streams[domain];
    const duplicate = stream.find(row => row.id === id);
    if (!duplicate && stream.length >= limit) return fail('EVENT_LIMIT', '此模块已达到操作上限');
    let result;
    let action;
    if (domain === 'books') {
      action = normalizeBook(event.action);
      if (!action) return fail('INVALID_EVENT', '图书事件字段无效');
      if (duplicate) return same(duplicate.action, action) ?
        { ok: true, code: 'UNCHANGED', message: '图书事件已处理', state } :
        fail('EVENT_CONFLICT', '同一图书事件编号对应不同内容');
      result = action.type === 'catalogImport' ? inventory.apply(state.books, action.rows) : book.applyAction(state.books, action);
    } else {
      result = equipment.applyAction(state.equipment, { ...event.action, id });
      if (result.code === 'UNCHANGED') return { ...result, state };
      if (result.ok) {
        const { id: eventId, ...canonical } = result.state.events.at(-1);
        action = canonical;
      }
    }
    if (!result.ok || result.code === 'UNCHANGED') return { ...result, state };
    const next = {
      ...state, [domain]: result.state,
      streams: { ...state.streams, [domain]: [...stream, { domain, id, action }] }
    };
    if (overLimit(next.streams)) return fail('BACKUP_LIMIT', '事件备份已达到 2 MiB，请分开处理批次');
    return {
      ok: true, code: 'OK', message: result.message,
      state: next
    };
  }

  function getSummary(state) {
    const equipmentView = equipment.getView(state.equipment);
    const bookLoans = state.books.loans.filter(loan => loan.returnTime === null);
    const bookReservations = state.books.reservations;
    const equipmentReservations = equipmentView.reservations;
    return {
      simulation: true,
      books: {
        openLoans: bookLoans.length,
        overdue: bookLoans.filter(loan => loan.status === 'OVERDUE').length,
        waiting: bookReservations.filter(row => row.status === 'WAITING').length,
        ready: bookReservations.filter(row => row.status === 'READY').length
      },
      equipment: {
        openLoans: equipmentView.summary.checkedOut,
        overdue: equipmentView.summary.overdue,
        waiting: equipmentView.summary.waiting,
        ready: equipmentReservations.filter(row => row.status === 'READY').length,
        partial: equipmentView.loans.filter(loan => loan.partial).length,
        missing: equipmentView.incidents.filter(row => row.kind === 'MISSING' && row.resolvedAt === null).length,
        damaged: equipmentView.incidents.filter(row => row.kind === 'DAMAGED' && row.resolvedAt === null).length
      }
    };
  }

  function getView(state, { readerId = 'B', query = '' } = {}) {
    return {
      summary: getSummary(state),
      books: {
        readers: structuredClone(state.books.readers),
        catalog: book.catalog(state.books, { readerId, query }),
        loans: structuredClone(state.books.loans),
        reservations: structuredClone(state.books.reservations),
        dashboard: book.dashboard(state.books, 7)
      },
      equipment: equipment.getView(state.equipment)
    };
  }

  function exportKit(state) {
    return { ...envelope(structuredClone(state.streams)) };
  }

  function envelope(streams) {
    return { kind, schemaVersion: 2, simulation: true, streams };
  }

  function overLimit(streams) {
    return new TextEncoder().encode(JSON.stringify(envelope(streams))).length + 1 > backupLimit;
  }

  function importKit(state, file) {
    const fail = (code, message) => ({ ok: false, code, message, state });
    if (!hasFields(file, ['kind', 'schemaVersion', 'simulation', 'streams']) ||
        file.kind !== kind || ![1, 2].includes(file.schemaVersion) || file.simulation !== true ||
        !hasFields(file.streams, domains) || domains.some(domain =>
          !Array.isArray(file.streams[domain]) || file.streams[domain].length > limit
        ) || overLimit(file.streams)) return fail('INVALID_FILE', '套件文件格式或事件数量无效');

    let replayed = createKit();
    const extended = {};
    for (const domain of domains) {
      const saved = state.streams[domain];
      const incoming = file.streams[domain];
      for (const [index, event] of incoming.entries()) {
        if (event?.domain !== domain) return fail('WRONG_STREAM', '事件出现在错误的模块流中');
        if (file.schemaVersion === 1 && event.action?.type === 'catalogImport') {
          return fail('REPLAY_CONFLICT', '旧版事件备份不能包含库存导入');
        }
        const result = applyEvent(replayed, event);
        if (result.code !== 'OK') return fail('REPLAY_CONFLICT', '第 ' + (index + 1) + ' 项事件无法回放。' + result.message);
        replayed = result.state;
        if (index < saved.length && !same(saved[index], replayed.streams[domain][index])) {
          return fail('HISTORY_CONFLICT', '当前记录与文件记录分叉，模块为 ' + domain);
        }
      }
      if (incoming.length > saved.length) extended[domain] = replayed[domain];
    }
    const changed = Object.keys(extended);
    if (!changed.length) return { ok: true, code: 'UNCHANGED', message: '文件中的事件已包含在当前记录中', state };
    const streams = { ...state.streams };
    for (const domain of changed) streams[domain] = replayed.streams[domain];
    if (overLimit(streams)) return fail('BACKUP_LIMIT', '合并后的事件备份超过 2 MiB');
    return { ok: true, code: 'OK', message: '已导入并回放分模块事件', state: { ...state, ...extended, streams } };
  }

  globalThis.BookisleKit = Object.freeze({ createKit, applyEvent, getSummary, getView, exportKit, importKit, backupLimit });
})();
