(() => {
  'use strict';

  const KIND = 'bookisle-equipment-demo';
  const MAX_EVENTS = 500;
  const START = '2026-12-25T09:00';
  const actors = ['A', 'B', 'C'];
  const equipment = [
    { id: 'CAM-01', name: '相机套装 · 01', items: [
      { id: 'body', name: '相机机身' }, { id: 'battery', name: '电池' }, { id: 'strap', name: '肩带' }
    ] },
    { id: 'CAM-02', name: '相机套装 · 02', items: [
      { id: 'body', name: '相机机身' }, { id: 'battery', name: '电池' }, { id: 'strap', name: '肩带' }
    ] },
    { id: 'MIC-01', name: '录音套装 · 01', items: [
      { id: 'body', name: '录音机' }, { id: 'cable', name: '连接线' }
    ] }
  ];
  const findEquipment = id => equipment.find(unit => unit.id === id);
  const openLoan = loan => loan.items.some(item => item.outcome === 'OUT');
  const usable = (state, equipmentId) => !state.incidents.some(row => row.equipmentId === equipmentId && row.resolvedAt === null);
  const hasOpenLoan = (state, equipmentId) => state.loans.some(row => row.equipmentId === equipmentId && openLoan(row));
  const overlaps = (first, second) => first.start < second.end && second.start < first.end;
  const validTime = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
    const date = new Date(value + ':00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value;
  };

  function createDemo() {
    return { now: START, reservations: [], loans: [], incidents: [], events: [] };
  }

  // READY 与 WAITING 沿用书屿沙盘。候补按提交顺序尝试晋级，互不冲突的时段可分别晋级。
  function advanceQueue(state) {
    for (const row of state.reservations) {
      if (['READY', 'WAITING'].includes(row.status) && row.end <= state.now) row.status = 'EXPIRED';
    }
    for (const row of state.reservations.filter(row => row.status === 'WAITING')) {
      const conflict = state.reservations.some(other =>
        other.equipmentId === row.equipmentId &&
        ['READY', 'CHECKED_OUT'].includes(other.status) &&
        overlaps(row, other)
      );
      if (usable(state, row.equipmentId) && !conflict) row.status = 'READY';
    }
  }

  function hasFields(value, fields) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
  }

  const commands = {
    reserve: ['actor', 'equipmentId', 'start', 'end'],
    cancel: ['actor', 'reservationId'],
    checkout: ['actor', 'reservationId'],
    return: ['actor', 'loanId', 'items'],
    restore: ['incidentId'],
    advance: ['now']
  };
  const validId = value => typeof value === 'string' && /^E[1-9]\d{0,8}$/.test(value);
  const outcomes = ['RETURNED', 'MISSING', 'DAMAGED'];

  function normalize(action) {
    if (!action || typeof action.type !== 'string' || !Object.hasOwn(commands, action.type) || !validId(action.id)) return null;
    const fields = commands[action.type];
    if (!hasFields(action, ['id', 'type', ...fields])) return null;
    if (fields.includes('actor') && !actors.includes(action.actor)) return null;
    for (const field of fields) {
      if (['start', 'end', 'now'].includes(field) && !validTime(action[field])) return null;
      if (['reservationId', 'loanId'].includes(field) && !validId(action[field])) return null;
    }
    if (action.type === 'reserve' && !findEquipment(action.equipmentId)) return null;
    if (action.type === 'restore' && (typeof action.incidentId !== 'string' || !/^E[1-9]\d{0,8}-(body|battery|strap|cable)$/.test(action.incidentId))) return null;
    const result = { id: action.id, type: action.type };
    for (const field of fields) result[field] = action[field];
    if (action.type === 'return') {
      if (!Array.isArray(action.items) || !action.items.length || action.items.length > 3 ||
          action.items.some(item => !hasFields(item, ['itemId', 'outcome']) ||
            !['body', 'battery', 'strap', 'cable'].includes(item.itemId) || !outcomes.includes(item.outcome))) return null;
      result.items = action.items.map(({ itemId, outcome }) => ({ itemId, outcome }))
        .sort((a, b) => a.itemId.localeCompare(b.itemId));
    }
    return result;
  }

  function perform(state, action) {
    switch (action.type) {
      case 'reserve': {
        if (action.start < state.now || action.end <= action.start) return ['INVALID_SLOT', '请选择当前或未来的有效时段'];
        const duplicate = state.reservations.some(row =>
          row.actor === action.actor && row.equipmentId === action.equipmentId &&
          ['WAITING', 'READY', 'CHECKED_OUT'].includes(row.status) && overlaps(row, action)
        );
        if (duplicate) return ['DUPLICATE_SLOT', '该演示读者已有重叠的预约'];
        const { id, actor, equipmentId, start, end } = action;
        state.reservations.push({ id, actor, equipmentId, start, end, status: 'WAITING' });
        return null;
      }
      case 'cancel': {
        const row = state.reservations.find(row => row.id === action.reservationId && row.actor === action.actor);
        if (!row || !['WAITING', 'READY'].includes(row.status)) return ['CANCEL_UNAVAILABLE', '当前读者没有可取消的该项预约'];
        row.status = 'CANCELLED';
        return null;
      }
      case 'checkout': {
        const row = state.reservations.find(row => row.id === action.reservationId && row.actor === action.actor);
        if (!row || row.status !== 'READY' || row.start > state.now || row.end <= state.now) {
          return ['PICKUP_UNAVAILABLE', '请在已确认的预约时段内领用'];
        }
        if (!usable(state, row.equipmentId) || hasOpenLoan(state, row.equipmentId)) {
          return ['EQUIPMENT_BLOCKED', '实例仍在外借或有未处理的损耗'];
        }
        row.status = 'CHECKED_OUT';
        state.loans.push({
          id: action.id, reservationId: row.id, equipmentId: row.equipmentId, actor: row.actor,
          borrowTime: state.now, dueTime: row.end, returnTime: null,
          items: findEquipment(row.equipmentId).items.map(({ id, name }) => ({ itemId: id, name, outcome: 'OUT', recordedAt: null }))
        });
        return null;
      }
      case 'return': {
        const loan = state.loans.find(row => row.id === action.loanId && row.actor === action.actor);
        const itemIds = new Set(action.items.map(item => item.itemId));
        if (!loan || itemIds.size !== action.items.length || action.items.some(item =>
          !loan.items.some(row => row.itemId === item.itemId && row.outcome === 'OUT')
        )) return ['RETURN_CONFLICT', '归还清单重复、已处理，或不属于当前读者的借单'];
        for (const { itemId, outcome } of action.items) {
          const item = loan.items.find(row => row.itemId === itemId);
          item.outcome = outcome;
          item.recordedAt = state.now;
          if (outcome !== 'RETURNED') state.incidents.push({
            id: action.id + '-' + itemId, equipmentId: loan.equipmentId, loanId: loan.id,
            itemId, itemName: item.name, kind: outcome, recordedAt: state.now, resolvedAt: null
          });
        }
        if (!openLoan(loan)) {
          loan.returnTime = state.now;
          state.reservations.find(row => row.id === loan.reservationId).status = 'COMPLETED';
        }
        return null;
      }
      case 'restore': {
        const incident = state.incidents.find(row => row.id === action.incidentId && row.resolvedAt === null);
        if (!incident || hasOpenLoan(state, incident.equipmentId)) return ['RESTORE_UNAVAILABLE', '请先结清借单，并选择未处理的损耗记录'];
        incident.resolvedAt = state.now;
        return null;
      }
      case 'advance':
        if (action.now <= state.now) return ['CLOCK_CONFLICT', '演示时钟只能向前推进'];
        state.now = action.now;
        return null;
    }
  }

  function applyAction(state, rawAction) {
    const fail = (code, message) => ({ ok: false, code, message, state });
    const action = normalize(rawAction);
    if (!action) return fail('INVALID_EVENT', '操作字段或取值无效');
    const existing = state.events.find(row => row.id === action.id);
    if (existing) {
      if (JSON.stringify(existing) !== JSON.stringify(action)) return fail('EVENT_CONFLICT', '同一操作编号对应不同内容');
      return { ok: true, code: 'UNCHANGED', message: '已处理过此操作', state };
    }
    if (state.events.length >= MAX_EVENTS) return fail('EVENT_LIMIT', '本次演示已达到 500 项操作上限');
    const next = structuredClone(state);
    const failure = perform(next, action);
    if (failure) return fail(...failure);
    next.events.push(action);
    advanceQueue(next);
    const status = next.reservations.find(row => row.id === action.id)?.status;
    const message = action.type === 'reserve' ? (status === 'READY' ? '时段已确认' : '已加入候补') : '操作已保存到本次演示';
    return { ok: true, code: 'OK', message, state: next };
  }

  function getView(state) {
    const loans = state.loans.map(loan => {
      const overdue = openLoan(loan) && state.now >= loan.dueTime;
      return { ...structuredClone(loan), overdue, partial: openLoan(loan) && loan.items.some(item => item.outcome !== 'OUT') };
    });
    return {
      simulation: true, now: state.now, actors: [...actors],
      equipment: equipment.map(unit => ({
        ...structuredClone(unit),
        out: hasOpenLoan(state, unit.id),
        blocked: !usable(state, unit.id)
      })),
      reservations: structuredClone(state.reservations), loans, incidents: structuredClone(state.incidents),
      summary: {
        checkedOut: loans.filter(openLoan).length,
        waiting: state.reservations.filter(row => row.status === 'WAITING').length,
        overdue: loans.filter(loan => loan.overdue).length,
        unresolved: state.incidents.filter(row => row.resolvedAt === null).length
      }
    };
  }

  function exportFile(state) {
    return { kind: KIND, schemaVersion: 1, simulation: true, events: structuredClone(state.events) };
  }

  function importFile(state, input) {
    const fail = (code, message) => ({ ok: false, code, message, state });
    if (!hasFields(input, ['kind', 'schemaVersion', 'simulation', 'events']) ||
        input.kind !== KIND || input.schemaVersion !== 1 || input.simulation !== true ||
        !Array.isArray(input.events) || input.events.length > MAX_EVENTS) return fail('INVALID_FILE', '文件格式或记录数量不符合仿真规范');
    const events = [];
    const ids = new Set();
    for (const raw of input.events) {
      const action = normalize(raw);
      if (!action || ids.has(action.id)) return fail('INVALID_FILE', '文件中有无效或重复的操作编号');
      ids.add(action.id);
      events.push(action);
    }
    const commonLength = Math.min(state.events.length, events.length);
    for (let index = 0; index < commonLength; index++) {
      if (JSON.stringify(state.events[index]) !== JSON.stringify(events[index])) {
        return fail('HISTORY_CONFLICT', '文件与当前演示从第 ' + (index + 1) + ' 项操作开始分叉');
      }
    }
    let next = state;
    for (const action of events.slice(commonLength)) {
      const result = applyAction(next, action);
      if (!result.ok) return fail('REPLAY_CONFLICT', '操作 ' + action.id + ' 回放失败。' + result.message);
      next = result.state;
    }
    return { ok: true, code: next === state ? 'UNCHANGED' : 'OK',
      message: next === state ? '文件已包含在当前记录中' : '已导入并回放操作记录', state: next };
  }

  globalThis.BookisleEquipment = Object.freeze({ createDemo, applyAction, getView, exportFile, importFile });
})();
