(() => {
  'use strict';

  const { reconcile, toCsv, maxBytes } = globalThis.BookisleCatalog;
  const { decodeUtf8, FileFormatError } = globalThis.BookisleEncoding;
  const $ = id => document.getElementById(id);
  const inputs = { baseline: $('baseline'), incoming: $('incoming') };
  const revisions = { baseline: 0, incoming: 0 };
  const loading = new Set();
  const uploadErrors = {};
  const names = { baseline: '现有书目', incoming: '待处理书目' };
  let prepared = null;

  function invalidate(message) {
    prepared = null;
    $('export').disabled = true;
    document.querySelector('.results').hidden = true;
    $('feedback').textContent = message;
  }

  function add(parent, tag, content) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    parent.append(node);
    return node;
  }

  function focusLine(source, line) {
    const input = inputs[source];
    const lines = input.value.split('\n');
    const start = lines.slice(0, line - 1).reduce((offset, text) => offset + text.length + 1, 0);
    input.focus();
    input.setSelectionRange(start, start + (lines[line - 1]?.length || 0));
  }

  function analyze() {
    if (loading.size || Object.keys(uploadErrors).length) {
      invalidate(loading.size ? '正在读取文件。' : '请替换未能读取的文件，或直接编辑对应输入框。');
      return;
    }
    const result = reconcile(inputs.baseline.value, inputs.incoming.value);
    const statistics = [['保留', result.stats.retained], ['新增', result.stats.added], ['重复', result.stats.duplicates],
      ['冲突记录', result.stats.conflicts], ['待修正', result.issues.length]];
    $('stats').replaceChildren();
    for (const [label, count] of statistics) {
      const cell = add($('stats'), 'div');
      add(cell, 'dt', label);
      add(cell, 'dd', count);
    }
    $('issues').replaceChildren();
    if (result.ok) add($('issues'), 'li', '没有错误或冲突。');
    for (const issue of result.issues) {
      const row = add($('issues'), 'li');
      const locator = add(row, 'button', names[issue.source] + ' 第 ' + issue.line + ' 行，第 ' + issue.column + ' 列');
      locator.type = 'button';
      locator.className = 'locator';
      locator.addEventListener('click', () => focusLine(issue.source, issue.line));
      add(row, 'span', ' ' + issue.message +
        (issue.priorLine ? '（对照' + names[issue.priorSource] + '第 ' + issue.priorLine + ' 行）' : ''));
    }
    $('records').replaceChildren();
    for (const { record, line, source, status, prior } of result.changes.slice(0, 30)) {
      const labels = { retained: '保留', added: '新增', duplicate: '重复' };
      add($('records'), 'li', labels[status] + ' · ' + record.isbn + ' · ' + record.title +
        '（' + names[source] + '第 ' + line + ' 行' + (prior ? '，同 ' + names[prior.source] + '第 ' + prior.line + ' 行' : '') + '）');
    }
    if (result.changes.length > 30) add($('records'), 'li', '预览前 30 条。导出包含所有通过检查的书目。');
    if (!result.changes.length) add($('records'), 'li', '暂无书目。');
    document.querySelector('.results').hidden = false;
    prepared = result.ok ? result.records : null;
    $('export').disabled = !prepared;
    $('feedback').textContent = result.ok ? '检查完成，可导出 ' + result.records.length + ' 条书目。' :
      '有 ' + result.issues.length + ' 项待修正，点击行号可定位。';
  }

  $('review').addEventListener('submit', event => { event.preventDefault(); analyze(); });
  $('sample').addEventListener('click', () => {
    for (const source of Object.keys(inputs)) {
      revisions[source]++;
      loading.delete(source);
      delete uploadErrors[source];
    }
    const library = globalThis.BookisleOffline;
    const books = library.catalog(library.createDemo());
    inputs.baseline.value = toCsv(books);
    inputs.incoming.value = toCsv([
      books[0],
      { ...books[1], author: '请核对作者' },
      { isbn: 'DEMO-006', title: '岛屿笔记，第一辑', author: '演示编者', categoryName: '文学小说', shelfCode: 'A02' },
      { isbn: '错误编号', title: '夜读选集', author: '演示编者', categoryName: '文学小说', shelfCode: 'A02' }
    ]);
    analyze();
  });
  for (const [source, input] of Object.entries(inputs)) {
    input.addEventListener('input', () => {
      revisions[source]++;
      loading.delete(source);
      delete uploadErrors[source];
      invalidate('书目已修改，请重新检查。');
    });
    $(source + '-file').addEventListener('change', async event => {
      const control = event.target;
      const file = control.files[0];
      if (!file) return;
      control.value = '';
      const revision = ++revisions[source];
      loading.add(source);
      invalidate('正在读取 ' + names[source] + '。');
      try {
        if (file.size > maxBytes) throw new Error('文件超过 512 KiB');
        const text = decodeUtf8(await file.arrayBuffer());
        if (revisions[source] !== revision) return;
        input.value = text;
        delete uploadErrors[source];
        invalidate(names[source] + '已读取，请检查并合并。');
      } catch (error) {
        if (revisions[source] !== revision) return;
        uploadErrors[source] = true;
        invalidate(file.size > maxBytes ? names[source] + '超过 512 KiB。' :
          error instanceof FileFormatError ? error.message : names[source] + '无法读取。');
      } finally {
        if (revisions[source] === revision) loading.delete(source);
      }
    });
  }
  $('export').addEventListener('click', () => {
    if (!prepared) return;
    const url = URL.createObjectURL(new Blob([toCsv(prepared)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bookisle-catalog.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('feedback').textContent = '已请求下载 ' + prepared.length + ' 条合并书目。';
  });
})();
