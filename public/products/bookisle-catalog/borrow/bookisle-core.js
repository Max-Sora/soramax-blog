(() => {
  'use strict';

  const VERSION = 1;
  const DAY_MS = 86_400_000;
  const DEFAULT_TODAY = '2026-12-25';
  const readers = [
    { id: 'A', nickname: '演示读者 A' },
    { id: 'B', nickname: '演示读者 B' },
    { id: 'C', nickname: '演示读者 C' }
  ];
  const books = [
    { id: 1, title: '时间简史', author: '史蒂芬·霍金', categoryName: '自然科学', shelfCode: 'C01', totalStock: 1 },
    { id: 2, title: '活着', author: '余华', categoryName: '文学小说', shelfCode: 'A01', totalStock: 2 },
    { id: 3, title: '深入理解Java虚拟机', author: '周志明', categoryName: '计算机技术', shelfCode: 'B01', totalStock: 2 },
    { id: 4, title: '万历十五年', author: '黄仁宇', categoryName: '历史文化', shelfCode: 'D01', totalStock: 1 },
    { id: 5, title: '设计中的设计', author: '原研哉', categoryName: '艺术设计', shelfCode: 'F01', totalStock: 1 }
  ].map(book => ({ ...book, isbn: 'DEMO-' + String(book.id).padStart(3, '0') }));

  const atNoon = day => day + 'T12:00:00.000Z';
  const shiftDay = (day, offset) => new Date(Date.parse(atNoon(day)) + offset * DAY_MS).toISOString().slice(0, 10);
  const copyRows = rows => rows.map(row => ({ ...row }));
  const isOpen = loan => loan.returnTime === null;
  const isQueued = reservation => ['WAITING', 'READY'].includes(reservation.status);
  const nextId = rows => (rows.at(-1)?.id ?? 0) + 1;

  function createDemo({ today = DEFAULT_TODAY } = {}) {
    if (typeof today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(today) ||
        !Number.isFinite(Date.parse(atNoon(today))) || shiftDay(today, 0) !== today) {
      throw new RangeError('today 必须是有效的 YYYY-MM-DD 日期');
    }
    const loans = [
      ['A', 1, 3, null],
      ['C', 4, 35, null],
      ['A', 2, 2, 1],
      ['B', 2, 4, 2],
      ['C', 2, 6, 5],
      ['A', 3, 5, 3],
      ['B', 5, 18, 12]
    ].map(([readerId, bookId, borrowedDaysAgo, returnedDaysAgo], index) => {
      const borrowDay = shiftDay(today, -borrowedDaysAgo);
      const dueTime = atNoon(shiftDay(borrowDay, 30));
      return {
        id: index + 1, readerId, bookId, borrowTime: atNoon(borrowDay), dueTime,
        returnTime: returnedDaysAgo === null ? null : atNoon(shiftDay(today, -returnedDaysAgo)),
        status: returnedDaysAgo !== null ? 'RETURNED' : dueTime < atNoon(today) ? 'OVERDUE' : 'BORROWED'
      };
    });
    return {
      schemaVersion: VERSION, simulation: true, today,
      readers: copyRows(readers), books: copyRows(books), loans, reservations: []
    };
  }

  function availability(state, book, readerId) {
    const availableStock = book.totalStock - state.loans.filter(loan => loan.bookId === book.id && isOpen(loan)).length;
    const holds = state.reservations.filter(reservation => reservation.bookId === book.id && reservation.status === 'READY');
    const hasHold = holds.some(reservation => reservation.readerId === readerId);
    return { availableStock, heldStock: holds.length, borrowableStock: availableStock - holds.length + Number(hasHold) };
  }

  function catalog(state, { query = '', categoryName = '', readerId = '' } = {}) {
    const search = query.trim().toLowerCase();
    return state.books
      .filter(book => !categoryName || book.categoryName === categoryName)
      .filter(book => [book.title, book.author, book.isbn].some(value => value.toLowerCase().includes(search)))
      .map(book => ({ ...book, ...availability(state, book, readerId) }));
  }

  // 预约的先后顺序由递增编号决定。READY 占用可借名额，但还未形成借阅。
  function allocateHolds(state, book) {
    const { availableStock } = availability(state, book);
    state.reservations
      .filter(reservation => reservation.bookId === book.id && isQueued(reservation))
      .forEach((reservation, index) => {
        reservation.status = index < availableStock ? 'READY' : 'WAITING';
      });
  }

  function applyAction(state, action) {
    const { type, readerId, bookId, loanId, reservationId } = action;
    const fail = (code, message) => ({ ok: false, code, message, state });
    if (!state.readers.some(reader => reader.id === readerId)) return fail('INVALID_READER', '请选择演示读者');
    if (!['borrow', 'reserve', 'return', 'cancel'].includes(type)) return fail('INVALID_ACTION', '未知操作');

    const loan = state.loans.find(row => row.id === loanId && row.readerId === readerId);
    const reservation = state.reservations.find(row => row.id === reservationId && row.readerId === readerId);
    if (type === 'return' && (!loan || !isOpen(loan))) return fail('LOAN_UNAVAILABLE', '找不到该读者可归还的借阅');
    if (type === 'cancel' && (!reservation || !isQueued(reservation))) return fail('RESERVATION_UNAVAILABLE', '找不到该读者可取消的预约');
    const targetBookId = type === 'return' ? loan.bookId : type === 'cancel' ? reservation.bookId : bookId;
    const book = state.books.find(row => row.id === targetBookId);
    if (!book) return fail('BOOK_NOT_FOUND', '找不到该图书');

    const existingLoan = state.loans.find(row => row.bookId === book.id && row.readerId === readerId && isOpen(row));
    const existingReservation = state.reservations.find(row => row.bookId === book.id && row.readerId === readerId && isQueued(row));
    if (type === 'borrow' || type === 'reserve') {
      if (existingLoan) return fail('DUPLICATE_LOAN', '该读者已经借阅此书');
      const { borrowableStock } = availability(state, book, readerId);
      if (type === 'borrow' && !borrowableStock) return fail('NO_STOCK', '当前没有向该读者开放的可借名额，可以预约');
      if (type === 'reserve' && existingReservation) return fail('DUPLICATE_RESERVATION', '该读者已经预约此书');
      if (type === 'reserve' && borrowableStock) return fail('CAN_BORROW', '该读者当前可直接借阅');
    }

    const next = { ...state, loans: copyRows(state.loans), reservations: copyRows(state.reservations) };
    const time = atNoon(state.today);
    let message;
    switch (type) {
      case 'borrow':
        next.loans.push({
          id: nextId(next.loans), readerId, bookId: book.id, borrowTime: time,
          dueTime: atNoon(shiftDay(state.today, 30)), returnTime: null, status: 'BORROWED'
        });
        if (existingReservation) next.reservations.find(row => row.id === existingReservation.id).status = 'FULFILLED';
        message = '已借出《' + book.title + '》';
        break;
      case 'reserve':
        next.reservations.push({ id: nextId(next.reservations), readerId, bookId: book.id, reservedAt: time, status: 'WAITING' });
        message = '已预约《' + book.title + '》';
        break;
      case 'return': {
        const returned = next.loans.find(row => row.id === loan.id);
        returned.returnTime = time;
        returned.status = 'RETURNED';
        message = '已归还《' + book.title + '》';
        break;
      }
      case 'cancel':
        next.reservations.find(row => row.id === reservation.id).status = 'CANCELLED';
        message = '已取消《' + book.title + '》的预约';
        break;
    }
    allocateHolds(next, book);
    if (type === 'return' && next.reservations.some(row =>
      row.status === 'READY' && state.reservations.find(previous => previous.id === row.id)?.status === 'WAITING'
    )) message += '，排队预约现可取书';
    return { ok: true, code: 'OK', message, state: next };
  }

  function dashboard(state, days = 7) {
    if (days !== 7 && days !== 30) throw new RangeError('仅支持 7 天和 30 天');
    const counts = new Map();
    const titles = new Map(state.books.map(book => [book.id, book.title]));
    const recent = new Map();
    const trend = Array.from({ length: days }, (_, index) => {
      const date = shiftDay(state.today, index + 1 - days);
      counts.set(date, 0);
      return { date, name: date.slice(5), value: 0 };
    });
    for (const loan of state.loans) {
      const date = loan.borrowTime.slice(0, 10);
      if (!counts.has(date)) continue;
      counts.set(date, counts.get(date) + 1);
      const book = recent.get(loan.bookId) ?? { id: loan.bookId, name: titles.get(loan.bookId), value: 0, latest: '' };
      book.value++;
      if (loan.borrowTime > book.latest) book.latest = loan.borrowTime;
      recent.set(loan.bookId, book);
    }
    const hotBooks = [...recent.values()]
      .sort((a, b) => b.value - a.value || b.latest.localeCompare(a.latest) || a.id - b.id)
      .slice(0, 10)
      .map(({ id, name, value }) => ({ id, name, value }));
    const totalBooks = state.books.reduce((total, book) => total + book.totalStock, 0);
    const borrowedBooks = state.loans.filter(isOpen).length;
    const queued = state.reservations.filter(isQueued);
    return {
      days, trend: trend.map(day => ({ ...day, value: counts.get(day.date) })), hotBooks,
      summary: {
        bookKinds: state.books.length, totalBooks, borrowedBooks, availableBooks: totalBooks - borrowedBooks,
        overdue: state.loans.filter(loan => isOpen(loan) && loan.status === 'OVERDUE').length,
        waitingReservations: queued.filter(row => row.status === 'WAITING').length,
        readyReservations: queued.filter(row => row.status === 'READY').length
      }
    };
  }

  function exportDemo(state) {
    return {
      schemaVersion: VERSION, simulation: true, today: state.today,
      readers: copyRows(state.readers), books: catalog(state),
      loans: copyRows(state.loans), reservations: copyRows(state.reservations),
      dashboards: { '7': dashboard(state, 7), '30': dashboard(state, 30) }
    };
  }

  globalThis.BookisleOffline = Object.freeze({ createDemo, catalog, applyAction, dashboard, exportDemo });
})();
