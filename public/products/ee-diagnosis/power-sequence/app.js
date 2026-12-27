'use strict';
const model = globalThis.PowerSequence;
const $ = id => document.getElementById(id);
let baseline = model.example(), current = baseline, injection = null;
const names = ['EN', 'VOUT', 'PGOOD'];
const colors = ['#78ceba', '#efc285', '#afa8ef'];
const formatTime = value => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6, useGrouping: false });
const codes = { early: '提前越界', late: '延迟越界', missing_deadline: '到截止时刻缺少有效边沿', without_reference: '参考信号未有效', held_after_reference_fall: '参考下降后仍保持高电平', startup_drop: '上电窗口内发生回落' };
function safe(action) {
  try { action(); $('error').hidden = true; }
  catch (error) { $('error').textContent = `校验失败，当前波形保留。${error.message}`; $('error').hidden = false; }
}
function wavePath(wave, y) {
  const x = time => 130 + time / current.duration * 640;
  let path = `M130 ${y - wave[0][1] * 20}`;
  for (const point of wave.slice(1)) path += ` H${x(point[0])} V${y - point[1] * 20}`;
  return path + ' H770';
}
function draw() {
  const rows = current.rails.flatMap(rail => names.map((signal, i) => ({ rail, signal, color: colors[i] })));
  const height = 55 + rows.length * 46;
  let svg = `<svg viewBox="0 0 800 ${height}" role="img" aria-label="供电信号基线与注入后波形">`;
  for (let i = 0; i <= 8; i++) {
    const x = 130 + i * 80;
    svg += `<line class="grid" x1="${x}" y1="28" x2="${x}" y2="${height - 15}"/><text x="${x}" y="17" text-anchor="middle">${(current.duration * i / 8).toFixed(1)}</text>`;
  }
  svg += '<text x="35" y="17">TIME / ms</text>';
  rows.forEach(({ rail, signal, color }, i) => {
    const y = 62 + i * 46;
    const base = baseline.rails.find(r => r.id === rail.id).waves[signal];
    svg += `<text x="10" y="${y - 6}">${rail.id} ${signal}</text><path class="baseline" d="${wavePath(base, y)}"/><path class="trace" stroke="${color}" d="${wavePath(rail.waves[signal], y)}"/>`;
  });
  svg += `<line id="cursor-line" class="cursor" x1="130" x2="130" y1="25" y2="${height - 15}"/></svg>`;
  $('waves').innerHTML = svg;
  $('waves').firstElementChild.addEventListener('click', event => {
    const box = event.currentTarget.getBoundingClientRect();
    setCursor(Math.max(0, Math.min(current.duration, ((event.clientX - box.left) / box.width * 800 - 130) / 640 * current.duration)));
  });
  $('cursor').max = current.duration;
  setCursor(Math.min(Number($('cursor').value), current.duration));
}
function setCursor(time) {
  $('cursor').value = time;
  $('cursor-label').textContent = `${formatTime(Number(time))} ms`;
  const x = 130 + time / current.duration * 640;
  const line = $('cursor-line'); line.setAttribute('x1', x); line.setAttribute('x2', x);
  $('values').replaceChildren();
  current.rails.forEach(rail => names.forEach(signal => {
    const span = document.createElement('span');
    span.textContent = `${rail.id}.${signal} = ${model.valueAt(rail.waves[signal], time)}`;
    $('values').append(span);
  }));
}
function anomalyButton(anomaly) {
  const button = document.createElement('button'); button.className = 'anomaly';
  const title = document.createElement('strong');
  title.textContent = `${formatTime(anomaly.time)} ms · ${anomaly.rail}.${anomaly.signal} · ${codes[anomaly.code]}`;
  const detail = document.createElement('small'); detail.textContent = anomaly.detail;
  button.append(title, detail); button.addEventListener('click', () => setCursor(anomaly.time));
  return button;
}
function render() {
  draw();
  $('provenance').textContent = current.kind === 'measured' ? '实测导入 · 提交者声明' : injection ? `注入仿真 · 基线为${baseline.kind === 'measured' ? '实测声明' : '仿真'}` : '仿真样例';
  const result = model.analyze(current);
  $('status').textContent = { within_model: '当前符合教学约束', incomplete: '捕获或启动信息不完整', anomaly: `${result.anomalies.length} 项异常` }[result.status];
  $('first').replaceChildren();
  if (result.first.length) {
    const note = document.createElement('p'); note.textContent = `首个异常时刻 · ${result.first.length} 项同时违反约束`; $('first').append(note);
    result.first.forEach(a => $('first').append(anomalyButton(a)));
  } else {
    const note = document.createElement('p'); note.className = 'success';
    note.textContent = result.pending.length ? '存在尚未启动或截止时刻超出捕获范围的信号，不能据此确认时序正常。' : '未观察到教学约束违反，可注入偏移对照变化。'; $('first').append(note);
  }
  $('impact').replaceChildren();
  result.impact.forEach(item => {
    const row = document.createElement('div'); row.className = 'impact-row';
    row.textContent = `${item.rail} — ${item.observed ? '当前波形也有异常' : '结构上可能受影响，当前未见异常'}`; $('impact').append(row);
  });
  if (!result.impact.length) $('impact').textContent = result.first.length ? '依赖表中没有可追踪的下游轨。' : '尚无首个异常传播起点。';
  $('hypotheses').replaceChildren();
  result.hypotheses.forEach(item => {
    const div = document.createElement('div'); div.className = 'hypothesis';
    const title = document.createElement('strong'); title.textContent = `${item.rail}.${item.signal} · 保留多个解释`;
    const note = document.createElement('p'); note.textContent = '信号产生或阈值变化、上游参考/使能时序、规范窗口或采集对齐均可能解释该现象。仅凭波形无法唯一定位，需补充独立观察。';
    div.append(title, note); $('hypotheses').append(div);
  });
  if (!result.hypotheses.length) $('hypotheses').textContent = '当前没有异常假设；这不构成真实电路健康结论。';
  $('all').replaceChildren(); result.anomalies.forEach(a => $('all').append(anomalyButton(a)));
  result.pending.forEach(p => { const note = document.createElement('p'); note.textContent = `${p.rail}.${p.signal} — ${p.deadline === null ? '未观察到启动' : `截止 ${p.deadline} ms，超出捕获范围`}`; $('all').append(note); });
  $('dependencies').innerHTML = '<table><thead><tr><th>上游 PGOOD</th><th>下游 EN</th><th>允许延迟（ms）</th></tr></thead><tbody>' + current.dependencies.map(d => `<tr><td>${d.from}</td><td>${d.to}</td><td>${d.window[0]}–${d.window[1]}</td></tr>`).join('') + '</tbody></table>';
}
function load(input) {
  const validated = model.validate(input);
  baseline = validated; current = validated; injection = null;
  $('rail').replaceChildren();
  baseline.rails.forEach(rail => { const option = document.createElement('option'); option.value = rail.id; option.textContent = rail.id; $('rail').append(option); });
  $('input').value = JSON.stringify(baseline, null, 2); render();
}
function download(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('apply').addEventListener('click', () => safe(() => {
  const options = { rail: $('rail').value, signal: $('signal').value, type: $('type').value, amount: Number($('amount').value) };
  const next = model.inject(baseline, options); current = next; injection = options; render();
}));
$('reset').addEventListener('click', () => safe(() => { current = baseline; injection = null; render(); }));
$('sample').addEventListener('click', () => safe(() => load(model.example())));
$('import').addEventListener('click', () => safe(() => { if ($('input').value.length > 256000) throw new Error('JSON too large'); load(JSON.parse($('input').value)); }));
$('file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  try { if (file.size > 256000) throw new Error('JSON too large'); const text = await file.text(); safe(() => load(JSON.parse(text))); }
  catch (error) { $('error').hidden = false; $('error').textContent = error.message; }
});
$('cursor').addEventListener('input', () => setCursor(Number($('cursor').value)));
$('export').addEventListener('click', () => download(current, 'power-sequence.json'));
$('test-export').addEventListener('click', () => download(model.makeTestCase(baseline, injection), 'power-sequence-test.json'));
load(baseline);
