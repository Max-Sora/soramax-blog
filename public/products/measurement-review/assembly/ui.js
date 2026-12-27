'use strict';
let result = null, index = 0;
const file = document.getElementById('file'), next = document.getElementById('next'), save = document.getElementById('save'), status = document.getElementById('status'), summary = document.getElementById('summary');
file.addEventListener('change', async () => {
  result = null; index = 0; next.disabled = save.disabled = true; summary.textContent = '';
  for (const slot of AssemblyReplay.slots) document.getElementById('slot-' + slot).setAttribute('fill', '#ddd');
  try {
    if (!file.files[0] || file.files[0].size > 200000) throw Error('invalid');
    result = AssemblyReplay.review(JSON.parse(await file.files[0].text()));
    summary.textContent = JSON.stringify(result, null, 2);
    status.textContent = '已导入合成清单；按记录顺序回放。';
    next.disabled = result.steps.length === 0; save.disabled = false;
  } catch { status.textContent = '清单无效，请检查匿名合成格式。'; }
});
next.addEventListener('click', () => {
  if (!result || index >= result.steps.length) return;
  const step = result.steps[index++];
  document.getElementById('slot-' + step.slot).setAttribute('fill', step.flags.length ? '#f5adad' : '#94d7b1');
  status.textContent = `记录 ${index}/${result.steps.length}：位置 ${step.slot}` + (step.flags.length ? '，需复核' : '');
  next.disabled = index >= result.steps.length;
});
save.addEventListener('click', () => {
  if (!result) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], {type:'application/json'}));
  const a = document.createElement('a'); a.href = url; a.download = 'synthetic-handoff.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
