const $ = id => document.getElementById(id);
const names = ['left', 'top', 'right', 'bottom'];
const workspaceLimit = 8 * 1024 * 1024;
const planLimit = 32 * 1024;
let model, selected = 0, importTicket = 0;

function feedback(message, bad = false) {
  const node = $('feedback');
  node.textContent = message;
  node.classList.toggle('error', bad);
}

function box(value) {
  return Array.isArray(value) && value.length === 4 && value.every(Number.isFinite)
    && value[0] < value[2] && value[1] < value[3];
}

const contains = (outer, inner) => inner[0] >= outer[0] && inner[1] >= outer[1]
  && inner[2] <= outer[2] && inner[3] <= outer[3];
const inset = ([x, y, x2, y2], [l, t, r, b]) => [x + l, y + t, x2 - r, y2 - b];
const marginsOf = ([x, y, x2, y2], [l, t, r, b]) => [l - x, t - y, x2 - r, y2 - b];

function snap(value) {
  const doubled = value * 2;
  const lower = Math.floor(doubled);
  return (doubled - lower === .5 && lower % 2 === 0 ? lower : Math.round(doubled)) / 2;
}

function checkedCrop(page, values) {
  if (!Array.isArray(values) || values.length !== 4 || !values.every(v => Number.isFinite(v) && v >= 0)) {
    throw new Error('Enter four finite, nonnegative margins.');
  }
  const raw = inset(page.bounds_pt, values);
  const result = inset(page.bounds_pt, values.map(snap));
  if (!box(raw) || !box(result) || !contains(page.bounds_pt, result)) throw new Error('Margins must leave a positive area inside the half-page.');
  return result;
}

async function readLocal(file, limit) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf' || (await file.slice(0, 8).text()).startsWith('%PDF-')) {
    throw new Error('Prepare the PDF with the local kit, then import the generated JSON.');
  }
  if (!/\.json$/i.test(file.name)) throw new Error('Choose a JSON file.');
  if (file.size > limit) throw new Error(`The file exceeds ${limit.toLocaleString('en-US')} bytes.`);
  try {
    return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()));
  } catch {
    throw new Error('The file is not valid UTF-8 JSON.');
  }
}

async function checkPreview(encoded) {
  if (typeof encoded !== 'string' || encoded.length < 32 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error('Workspace previews must be PNG.');
  }
  const prefix = Uint8Array.from(atob(encoded.slice(0, 32)), char => char.charCodeAt(0));
  const header = new DataView(prefix.buffer);
  const width = header.getUint32(16), height = header.getUint32(20);
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a || header.getUint32(12) !== 0x49484452
      || width < 1 || height < 1 || width > 900 || height > 700) throw new Error('Workspace PNG previews must be up to 900 × 700 pixels.');
  const image = new Image();
  image.src = 'data:image/png;base64,' + encoded;
  await image.decode();
  if (image.naturalWidth !== width || image.naturalHeight !== height) throw new Error('Invalid preview dimensions.');
  return image;
}

async function workspace(value) {
  if (value?.schema !== 'lecture-crop-workspace/1' || typeof value.source_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.source_sha256)
      || !Array.isArray(value.spreads) || ![1,2,3,4].includes(value.spreads.length)
      || !Array.isArray(value.pages) || value.pages.length !== value.spreads.length * 2) throw new Error('Invalid crop workspace format.');
  for (const spread of value.spreads) {
    const size = spread?.size_pt;
    if (!Array.isArray(size) || size.length !== 2 || !size.every(v => Number.isFinite(v) && v > 0) || size[0] > 1200 || size[1] > 900) {
      throw new Error('Invalid workspace spread dimensions.');
    }
  }
  for (const [i, page] of value.pages.entries()) {
    const spread = Math.floor(i / 2), left = i % 2 === 0;
    const [width, height] = value.spreads[spread].size_pt;
    if (page?.spread !== spread || page.side !== (left ? 'left' : 'right') || !box(page.bounds_pt) || !box(page.auto_pt)
        || !contains([0,0,width,height], page.bounds_pt) || !contains(page.bounds_pt, page.auto_pt)) throw new Error('Invalid half-page bounds or crop suggestion.');
    const [l,t,r,b] = page.bounds_pt;
    if (t !== 0 || b !== height || (left ? l !== 0 : r !== width || l !== value.pages[i - 1].bounds_pt[2])) {
      throw new Error('Half-page bounds do not split the full spread.');
    }
  }
  const images = await Promise.all(value.spreads.map(spread => checkPreview(spread.preview_png)));
  return {sha:value.source_sha256, spreads:value.spreads, pages:value.pages, images,
    crops:value.pages.map(page => page.auto_pt), history:value.pages.map(() => [])};
}

function setCrop(index, next) {
  if (next.some((v,i) => v !== model.crops[index][i])) {
    model.history[index].push(model.crops[index]);
    model.crops[index] = next;
  }
}

function draw() {
  const page = model.pages[selected];
  const crop = model.crops[selected];
  const [width,height] = model.spreads[page.spread].size_pt;
  const image = model.images[page.spread];
  const sx = image.naturalWidth / width, sy = image.naturalHeight / height;
  const base = $('original');
  base.width = image.naturalWidth; base.height = image.naturalHeight;
  const context = base.getContext('2d');
  context.drawImage(image,0,0);
  for (const index of [page.spread * 2, page.spread * 2 + 1]) {
    const [x,y,r,b] = model.crops[index];
    context.strokeStyle = index === selected ? '#00c4a4' : '#e1a32d';
    context.lineWidth = index === selected ? 3 : 2;
    if (index !== selected) context.setLineDash([5,4]);
    context.strokeRect(x*sx,y*sy,(r-x)*sx,(b-y)*sy);
    context.setLineDash([]);
  }
  const [x,y,r,b] = crop;
  const preview = $('cropped');
  preview.width = Math.max(1,Math.round((r-x)*sx)); preview.height = Math.max(1,Math.round((b-y)*sy));
  preview.getContext('2d').drawImage(image,x*sx,y*sy,(r-x)*sx,(b-y)*sy,0,0,preview.width,preview.height);
  const values = marginsOf(page.bounds_pt, crop);
  names.forEach((name,i) => { $(name).value = Number(values[i].toFixed(6)); });
  $('undo').disabled = !model.history[selected].length;
  $('dimensions').textContent = `Crop ${Number((r-x).toFixed(3))} × ${Number((b-y).toFixed(3))} pt`;
}

$('workspace').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const ticket = ++importTicket;
  try {
    const candidate = await workspace(await readLocal(file, workspaceLimit));
    if (ticket !== importTicket) return;
    model = candidate;
    selected = 0;
    $('page').replaceChildren(...model.pages.map((page,i) => new Option(`Spread ${page.spread+1} / ${page.side}`,i)));
    $('editor').hidden = false;
    draw();
    feedback(`Workspace loaded: ${model.pages.length} half-pages.`);
  } catch (error) {
    if (ticket === importTicket) feedback(`Workspace rejected. ${error.message}`,true);
  }
});

$('page').addEventListener('change', () => { selected = Number($('page').value); draw(); });
$('margins').addEventListener('submit', event => {
  event.preventDefault();
  try {
    setCrop(selected, checkedCrop(model.pages[selected], names.map(name => $(name).valueAsNumber)));
    draw(); feedback('Margins applied to the selected half.');
  } catch (error) { feedback(error.message,true); }
});
$('undo').addEventListener('click', () => {
  if (model.history[selected].length) model.crops[selected] = model.history[selected].pop();
  draw(); feedback('Previous crop restored for the selected half.');
});
$('restore').addEventListener('click', () => { setCrop(selected,model.pages[selected].bounds_pt); draw(); feedback('Full half restored.'); });
$('auto').addEventListener('click', () => { setCrop(selected,model.pages[selected].auto_pt); draw(); feedback('Automatic crop restored.'); });

$('plan').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const ticket = ++importTicket;
  const current = model;
  try {
    const plan = await readLocal(file, planLimit);
    if (ticket !== importTicket || current !== model) return;
    if (plan?.schema !== 'lecture-crop-plan/1' || plan.source_sha256 !== model.sha || !Array.isArray(plan.margins_pt)
        || plan.margins_pt.length !== model.pages.length) throw new Error('This plan does not match the open workspace.');
    const next = plan.margins_pt.map((values,i) => checkedCrop(model.pages[i],values));
    next.forEach((crop,i) => setCrop(i,crop));
    draw(); feedback('Plan imported and applied.');
  } catch (error) {
    if (ticket === importTicket) feedback(`Plan rejected. ${error.message}`,true);
  }
});

$('save').addEventListener('click', () => {
  const value = {schema:'lecture-crop-plan/1',source_sha256:model.sha,
    margins_pt:model.pages.map((page,i) => marginsOf(page.bounds_pt,model.crops[i]))};
  const url = URL.createObjectURL(new Blob([JSON.stringify(value)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url; link.download = 'crop-plan.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  feedback('Crop plan download requested.');
});
