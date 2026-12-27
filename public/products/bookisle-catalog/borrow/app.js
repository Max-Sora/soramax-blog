(() => {
  'use strict';

  const { createKit, applyEvent, getView, exportKit, importKit, backupLimit } = globalThis.BookisleKit;
  const { decodeUtf8, readBackup, FileFormatError } = globalThis.BookisleEncoding;
  const element = id => document.getElementById(id);
  const reader = element('reader');
  const search = element('search');
  const category = element('category');
  const period = element('period');
  const time = element('time');
  const feedback = element('feedback');
  let state = createKit();
  let preview;
  let fileRevision = 0;
  let backupRevision = 0;
  const inventoryStatus = element('inventory-status');
  const inventoryConfirm = element('inventory-confirm');
  const inventoryChanges = element('inventory-changes');
  const labels = {
    BORROWED: '借阅中', OVERDUE: '逾期', READY: '已确认', WAITING: '候补中',
    CHECKED_OUT: '已领用', COMPLETED: '已结清', CANCELLED: '已取消', EXPIRED: '已过期',
    FULFILLED: '已取书', OUT: '待归还', RETURNED: '已归还', MISSING: '缺失', DAMAGED: '损坏'
  };

  const empty = message => '<p class="muted">' + message + '</p>';
  const escape = text => String(text).replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const button = (action, id, caption) =>
    '<button type="button" data-action="' + action + '" data-id="' + id + '">' + caption + '</button>';
  const dateLabel = value => value.replace('T', ' ');
  for (const unit of getView(state).equipment.equipment) element('unit').add(new Option(unit.id + ' · ' + unit.name, unit.id));
  time.value = state.equipment.now;

  function renderSummary(summary) {
    const columns = [
      ['books', '图书', { overdue: '逾期借阅', waiting: '等待预约', ready: '待取书' }],
      ['equipment', '设备', { overdue: '逾期借单', waiting: '候补', ready: '已确认时段',
        partial: '部分归还', missing: '待补齐附件', damaged: '待修复部件' }]
    ];
    element('summary').innerHTML = columns.map(([domain, name, metrics]) =>
      '<div data-summary="' + domain + '"><h3>' + name + '</h3><dl>' + Object.entries(metrics).map(([key, label]) =>
        '<div><dt>' + label + '</dt><dd data-metric="' + key + '">' + summary[domain][key] + '</dd></div>'
      ).join('') + '</dl></div>').join('');
  }

  function renderBooks(view) {
    const active = view.loans.filter(loan => loan.readerId === reader.value && loan.returnTime === null);
    const reservations = view.reservations.filter(row => row.readerId === reader.value && ['WAITING', 'READY'].includes(row.status));
    element('catalog').innerHTML = view.catalog.filter(book => !category.value || book.categoryName === category.value).map(book => {
      const loan = active.find(row => row.bookId === book.id);
      const reserved = reservations.find(row => row.bookId === book.id);
      const ready = reserved?.status === 'READY';
      const borrowable = loan ? 0 : book.borrowableStock;
      const action = loan ? '' : borrowable ? button('borrow', book.id, ready ? '领取预留' : '借阅') :
        reserved ? '' : button('reserve', book.id, '预约');
      return '<div class="record" data-book="' + book.id + '"><div><strong>' + escape(book.title) +
        '</strong><p>' + escape(book.author) + ' · ' + escape(book.isbn) + ' · 在馆 ' + book.availableStock + ' / ' + book.totalStock +
        '</p><p>当前读者可借 ' + borrowable + ' 册' + (book.heldStock ? ' · 已预留 ' + book.heldStock + ' 册' : '') +
        (ready ? '（含你的 1 册）' : '') + (reserved?.status === 'WAITING' ? ' · 你正在排队' : '') +
        (loan ? ' · 你已借阅此书' : '') + '</p></div>' + action + '</div>';
    }).join('') || empty('没有匹配的书目。');
    const title = id => escape(state.books.books.find(book => book.id === id).title);
    const loanRows = active.map(row => '<div class="record"><span>' + title(row.bookId) + ' · ' +
      labels[row.status] + ' · 应还 ' + row.dueTime.slice(0, 10) + '</span>' + button('return', row.id, '归还') + '</div>');
    const reservationRows = reservations.map(row => '<div class="record"><span>' + title(row.bookId) + ' · ' +
      (row.status === 'READY' ? '待取书' : labels[row.status]) + '</span>' + button('cancel', row.id, '取消预约') + '</div>');
    element('book-records').innerHTML = [...loanRows, ...reservationRows].join('') || empty('当前读者没有在借或待取图书。');
    const stats = globalThis.BookisleOffline.dashboard(state.books, Number(period.value));
    const count = stats.trend.reduce((total, entry) => total + entry.value, 0);
    element('book-trend').textContent = '近 ' + stats.days + ' 天图书借阅 ' + count + ' 次';
    const list = (rows, tag) => '<' + tag + '>' + rows.map(row =>
      '<li>' + escape(row.name) + ' · ' + row.value + ' 次</li>').join('') + '</' + tag + '>';
    element('book-breakdown').innerHTML = '<h4>每日借阅</h4>' + list(stats.trend, 'ul') + '<h4>热门图书</h4>' +
      (stats.hotBooks.length ? list(stats.hotBooks, 'ol') : empty('这段时间没有借阅。'));
  }

  function renderEquipment(view) {
    element('units').innerHTML = view.equipment.map(unit => '<div class="record"><div><strong>' +
      unit.id + ' · ' + unit.name + '</strong><p>' + unit.items.map(item => item.name).join('、') +
      '</p></div><span>' + (unit.blocked ? '损耗待处理' : unit.out ? '借出中' : '在库') + '</span></div>').join('');
    const reservations = view.reservations.filter(row => row.actor === reader.value && ['READY', 'WAITING'].includes(row.status));
    const loans = view.loans.filter(loan => loan.actor === reader.value && loan.returnTime === null);
    const rows = reservations.map(row => {
      const pickup = row.status === 'READY' && row.start <= view.now && view.now < row.end ?
        button('checkout', row.id, '领用') : '';
      return '<div class="record"><div><strong>' + row.equipmentId + ' · ' + labels[row.status] +
        '</strong><p>' + dateLabel(row.start) + ' 至 ' + dateLabel(row.end) + '</p></div><div class="tools">' +
        pickup + button('cancel', row.id, '取消预约') + '</div></div>';
    });
    for (const loan of loans) {
      const items = loan.items.map(item => '<label>' + item.name +
        (item.outcome !== 'OUT' ? '<span>' + labels[item.outcome] + '</span>' :
          '<select name="' + item.itemId + '"><option value="">本次不处理</option><option value="RETURNED">完好归还</option>' +
          '<option value="MISSING">确认缺失</option><option value="DAMAGED">损坏归还</option></select>') + '</label>');
      rows.push('<form class="return-form" data-loan="' + loan.id + '"><strong>' + loan.equipmentId +
        (loan.partial ? ' · 部分归还' : '') + (loan.overdue ? ' · 逾期' : '') + '</strong><p>应还 ' +
        dateLabel(loan.dueTime) + '</p>' + items.join('') + '<button>提交归还</button></form>');
    }
    element('equipment-records').innerHTML = rows.join('') || empty('当前读者没有预约或未结借单。');
    element('incidents').innerHTML = view.incidents.map(row => '<div class="record"><span>' +
      row.equipmentId + ' · ' + row.itemName + ' · ' + labels[row.kind] + (row.resolvedAt ? '（已处理）' : '') +
      '</span>' + (row.resolvedAt ? '' : button('restore', row.id, row.kind === 'MISSING' ? '补齐' : '修复')) +
      '</div>').join('') || empty('暂无损耗记录。');
  }

  function render() {
    const selected = category.value;
    category.replaceChildren(new Option('全部', ''));
    for (const name of new Set(state.books.books.map(book => book.categoryName).filter(Boolean))) {
      category.add(new Option(name, name));
    }
    if ([...category.options].some(option => option.value === selected)) category.value = selected;
    const view = getView(state, { readerId: reader.value, query: search.value });
    renderSummary(view.summary);
    renderBooks(view.books);
    renderEquipment(view.equipment);
  }

  function report(result) {
    feedback.textContent = result.message;
    feedback.dataset.error = String(!result.ok);
    if (result.ok && result.state !== state) {
      if (preview) {
        clearPreview('库存或借还状态已变化，请重新选择文件核对。');
      }
      state = result.state;
      time.value = state.equipment.now;
      render();
    }
  }

  function submit(domain, action) {
    const stream = state.streams[domain];
    const ids = new Set(stream.map(row => row.id));
    let number = stream.length + 1;
    while (ids.has('E' + number)) number++;
    const result = applyEvent(state, { domain, id: 'E' + number, action });
    report(result);
    return result;
  }

  function clearPreview(message) {
    preview = undefined;
    inventoryConfirm.disabled = true;
    inventoryChanges.replaceChildren();
    inventoryStatus.textContent = message;
  }

  element('inventory-file').addEventListener('change', async event => {
    const control = event.target;
    const file = control.files[0];
    if (!file) return;
    control.value = '';
    const revision = ++fileRevision;
    clearPreview('正在读取 CSV。');
    try {
      if (file.size > globalThis.BookisleCatalog.maxBytes) {
        clearPreview('CSV 须在 512 KiB 以内。');
        return;
      }
      const content = decodeUtf8(await file.arrayBuffer());
      if (revision !== fileRevision) return;
      const result = globalThis.BookisleInventory.preview(state.books, content);
      const add = result.changes.filter(row => row.status === 'add').length;
      const update = result.changes.length - add;
      inventoryStatus.textContent = (result.ok ? '待确认' : '本批有冲突，未更改库存') +
        '。新增 ' + add + '，更新 ' + update + '，已相同 ' + result.unchanged.length + '，批内重复 ' + result.duplicates + '。';
      for (const row of result.issues) {
        const item = document.createElement('li');
        item.textContent = [row.line && '第 ' + row.line + ' 行', row.column && '第 ' + row.column + ' 列',
          row.isbn, row.message].filter(Boolean).join(' · ');
        inventoryChanges.append(item);
      }
      for (const change of result.changes) {
        const item = document.createElement('li');
        item.textContent = (change.status === 'add' ? '新增 · ' : '更新 · ') + change.isbn + ' · ' + change.title +
          '，总册数 ' + (change.oldStock === undefined ? '' : change.oldStock + ' → ') + change.stock +
          (change.metadata?.length ? '，涉及' + change.metadata.join('、') : '');
        inventoryChanges.append(item);
      }
      if (result.ok && result.changes.length) {
        preview = { state, rows: result.rows };
        inventoryConfirm.disabled = false;
      } else if (result.ok) {
        inventoryStatus.textContent += ' 没有需要入库的变更。';
      }
    } catch (error) {
      if (revision === fileRevision) {
        clearPreview(error instanceof FileFormatError ? error.message : '无法读取该 CSV 文件。');
      }
    }
  });
  inventoryConfirm.addEventListener('click', () => {
    if (!preview || preview.state !== state) return clearPreview('请重新选择文件预览。');
    const rows = preview.rows;
    clearPreview('正在确认库存变更。');
    const result = submit('books', { type: 'catalogImport', rows });
    inventoryStatus.textContent = result.message;
  });

  reader.addEventListener('change', render);
  search.addEventListener('input', () => renderBooks(getView(state, { readerId: reader.value, query: search.value }).books));
  category.addEventListener('change', render);
  period.addEventListener('change', render);
  for (const id of ['catalog', 'book-records']) element(id).addEventListener('click', event => {
    const target = event.target.closest('button[data-action]');
    if (!target) return;
    const type = target.dataset.action;
    const field = type === 'return' ? 'loanId' : type === 'cancel' ? 'reservationId' : 'bookId';
    submit('books', { type, readerId: reader.value, [field]: Number(target.dataset.id) });
  });
  for (const id of ['equipment-records', 'incidents']) element(id).addEventListener('click', event => {
    const target = event.target.closest('button[data-action]');
    if (!target) return;
    const type = target.dataset.action;
    const id = target.dataset.id;
    submit('equipment', type === 'restore' ? { type, incidentId: id } : { type, actor: reader.value, reservationId: id });
  });
  element('schedule').addEventListener('submit', event => {
    event.preventDefault();
    submit('equipment', { type: 'reserve', actor: reader.value, equipmentId: element('unit').value,
      start: element('start').value, end: element('end').value });
  });
  element('clock').addEventListener('submit', event => {
    event.preventDefault();
    submit('equipment', { type: 'advance', now: time.value });
  });
  element('equipment-records').addEventListener('submit', event => {
    event.preventDefault();
    const items = [...new FormData(event.target)].filter(([, outcome]) => outcome)
      .map(([itemId, outcome]) => ({ itemId, outcome }));
    if (!items.length) return report({ ok: false, message: '请选择至少一个部件的处理结果' });
    submit('equipment', { type: 'return', actor: reader.value, loanId: event.target.dataset.loan, items });
  });
  element('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportKit(state)) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = '书屿-库存与借还备份.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    report({ ok: true, message: '已请求保存套件事件文件', state });
  });
  element('import').addEventListener('change', async event => {
    const control = event.target;
    const file = control.files[0];
    if (!file) return;
    control.value = '';
    const revision = ++backupRevision;
    try {
      if (file.size > backupLimit) return report({ ok: false, message: '事件备份须在 2 MiB 以内' });
      const bytes = await file.arrayBuffer();
      if (revision !== backupRevision) return;
      report(importKit(state, readBackup(bytes, backupLimit)));
    } catch (error) {
      if (revision === backupRevision) {
        report({ ok: false, message: error instanceof FileFormatError ? error.message : '无法读取该备份文件。' });
      }
    }
  });
  render();
})();
