import sample from './sample.js';
import {center, JsonContractError, maxBytes, maxSessionBytes, readDocument, readEdits, readScene, review, saveSession} from './model.js';

const $ = id => document.getElementById(id);
const feedback = $('feedback');
const format = n => Math.abs(n) < .0000005 ? '0' : String(Number(n.toFixed(6)));
const xy = point => point.map(format).join(', ');
let scene = readScene(sample), edits = [{}, {}], result, view = 'overlay', importTicket = 0;

function message(text, error = false) {
  feedback.textContent = text;
  feedback.classList.toggle('error', error);
}

function currentControl() {
  const page = Number($('revision').value), tag = $('anchor').value;
  return {page, tag, point: edits[page][tag] || scene.pages[page].anchors[tag]};
}

function syncFields() {
  const {point} = currentControl();
  $('x').value = point[0];
  $('y').value = point[1];
}

function line(p, q, css) {
  return `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" class="${css}"/>`;
}

const lines = (feature, style) => feature.segments.map(([p, q]) => line(p, q, style)).join('');

function draw() {
  if (view === 'overlay' && result.status === 'refused') {
    $('graphic').textContent = result.reason;
    return;
  }
  const index = view === '1' ? 1 : 0;
  const page = scene.pages[index];
  const anchors = {...page.anchors, ...edits[index]};
  let features = page.features;
  let content = '';
  if (view === 'overlay') {
    features = [...result.unchanged.map(m => m.before), ...result.removed, ...result.added,
      ...result.moved.flatMap(m => [m.before, m.after])];
    content = result.unchanged.map(m => lines(m.before, 'neutral')).join('');
    content += result.removed.map(f => lines(f, 'old')).join('') + result.added.map(f => lines(f, 'new')).join('');
    for (const move of result.moved) {
      content += lines(move.before, 'old') + lines(move.after, 'new');
      content += line(center(move.before), center(move.after), 'arrow');
    }
  } else {
    content = page.features.map(f => lines(f, f.kind)).join('');
  }
  for (const [tag, [x, y]] of Object.entries(anchors)) {
    content += `<circle cx="${x}" cy="${y}" r="4" class="ref"/><text x="${x + 6}" y="${y - 5}">${tag}</text>`;
  }
  const points = [...Object.values(anchors), ...features.flatMap(f => f.segments.flat())];
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const width = Math.max(...xs) - x, height = Math.max(...ys) - y;
  const margin = Math.max(14, Math.max(width, height) * .048);
  const title = view === 'overlay' ? 'Aligned engineering drawing differences' : `Drawing revision ${index ? 'B' : 'A'}`;
  $('graphic').innerHTML = `<svg role="img" aria-label="${title}" viewBox="${x - margin} ${y - margin} ${width + 2 * margin} ${height + 2 * margin}">` +
    '<defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
    '<path d="M 0 0 L 10 5 L 0 10 z"/></marker></defs>' + content + '</svg>';
}

function describe() {
  const output = $('results');
  output.replaceChildren();
  const summary = document.createElement('p');
  summary.className = result.status === 'accepted' ? 'status-ok' : 'status-refused';
  summary.textContent = result.status === 'accepted'
    ? `${result.unchanged.length} unchanged · ${result.moved.length} moved · ${result.added.length} added · ${result.removed.length} removed`
    : `Review refused · ${result.reason}`;
  output.append(summary);
  const reg = result.registration;
  if (reg.errors) {
    const metrics = document.createElement('p');
    metrics.className = 'hint';
    metrics.textContent = `Fit RMS ${format(reg.rms)} pt · Check E ${format(reg.errors.E)} pt · Check F ${format(reg.errors.F)} pt` +
      (result.status === 'accepted' ? ` · Max overlap ${format(result.overlap)} pt` : '');
    output.append(metrics);
  }
  if (result.status !== 'accepted') return;
  const entries = [
    ...result.moved.map(m => `Moved ${m.before.kind} · Δ (${xy(m.delta)}) pt`),
    ...result.added.map(f => f.kind === 'line' ? `Added line · (${xy(f.segments[0][0])}) to (${xy(f.segments[0][1])}) pt` : `Added ${f.kind} · (${xy(center(f))}) pt`),
    ...result.removed.map(f => f.kind === 'line' ? `Removed line · (${xy(f.segments[0][0])}) to (${xy(f.segments[0][1])}) pt` : `Removed ${f.kind} · (${xy(center(f))}) pt`),
  ];
  if (!entries.length) return;
  const list = document.createElement('ul');
  for (const text of entries) {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
  }
  output.append(list);
}

function recompute() {
  result = review(scene, edits);
  draw();
  describe();
}

class ImportError extends Error {}

const byteCount = new Intl.NumberFormat('en-US');
const bytesText = bytes => `${byteCount.format(bytes)} bytes`;
const geometryLimit = bytes => new ImportError(`Geometry is ${bytesText(bytes)}. The limit is 256 KiB ` +
  `(${bytesText(maxBytes)}). Use the local converter’s --check to measure a compact export. ` +
  'If compact output is still over budget, review the PDF in the local Python companion.');

async function readImport(file) {
  const filename = file.name.toLowerCase();
  const pdfHelp = 'PDF files need local conversion. Follow “PDF to browser review”, then import the generated session JSON.';
  if (filename.endsWith('.pdf') || file.type.toLowerCase().split(';')[0].trim() === 'application/pdf') {
    throw new ImportError(pdfHelp);
  }
  const header = await file.slice(0, 1024).text();
  if (header.trimStart().startsWith('%PDF-')) throw new ImportError(pdfHelp);
  if (!filename.endsWith('.json')) {
    throw new ImportError('Choose a .json geometry file or a saved review.');
  }
  if (file.size > maxSessionBytes) {
    throw new ImportError(`This file is ${bytesText(file.size)}. The largest supported review is 512 KiB ` +
      `(${bytesText(maxSessionBytes)}). Choose a smaller review or a compact geometry export.`);
  }
  // A leading schema can reject an oversized geometry before reading the full text.
  if (file.size > maxBytes && /^\s*\{\s*"schema"\s*:\s*"drawing-geometry\/1"\s*[,}]/.test(header)) {
    throw geometryLimit(file.size);
  }

  const bytes = await file.arrayBuffer();
  let document;
  try {
    const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    document = readDocument(text);
  } catch (error) {
    if (error instanceof JsonContractError) throw new ImportError(error.message);
    throw new ImportError('The file is not valid UTF-8 JSON. Choose a geometry export or a saved review.');
  }
  const input = document.value;
  const session = input?.schema === 'drawing-review-session/1';
  if (!session && input?.schema !== 'drawing-geometry/1') {
    throw new ImportError('Unsupported JSON format. Use drawing-geometry/1 or drawing-review-session/1.');
  }
  if (!session && file.size > maxBytes) throw geometryLimit(file.size);

  let geometry;
  try {
    geometry = readScene(session ? input.geometry : input);
  } catch (error) {
    throw new ImportError(`Invalid drawing geometry. ${error.message}`);
  }
  const geometryBytes = session ? document.tokenBytes : file.size;
  if (geometryBytes > maxBytes) throw geometryLimit(geometryBytes);

  let controls = [{}, {}];
  if (session) {
    try {
      controls = readEdits(input.edits, geometry);
    } catch {
      throw new ImportError('Invalid saved anchor edits. Use in-page coordinates for anchors A–D.');
    }
  }
  return {geometry, controls, session, geometryBytes, result: review(geometry, controls)};
}

$('sample').addEventListener('click', () => {
  importTicket++;
  scene = readScene(sample);
  edits = [{}, {}];
  $('file-budget').textContent = '';
  syncFields(); recompute(); message('Synthetic drawing loaded.');
});
$('file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const ticket = ++importTicket;
  $('file-budget').textContent = `Selected file: ${bytesText(file.size)}. Geometry limit: 256 KiB. Review limit: 512 KiB.`;
  try {
    const candidate = await readImport(file);
    if (ticket !== importTicket) return;
    scene = candidate.geometry;
    edits = candidate.controls;
    result = candidate.result;
    syncFields(); draw(); describe();
    $('file-budget').textContent = `Imported file: ${bytesText(file.size)}. Geometry budget used: ${bytesText(candidate.geometryBytes)} of ${bytesText(maxBytes)}.`;
    message(candidate.session ? 'Saved review imported and recalculated.' : 'Geometry imported and recalculated.');
  } catch (error) {
    if (ticket !== importTicket) return;
    const detail = error instanceof ImportError ? error.message : 'The file could not be read. Choose a local .json file and try again.';
    message(`Import rejected. ${detail}`, true);
  }
});
$('anchor-form').addEventListener('submit', event => {
  event.preventDefault();
  const {page, tag} = currentControl();
  const proposal = edits.map((set, i) => i === page ? {...set, [tag]: [$('x').valueAsNumber, $('y').valueAsNumber]} : set);
  try {
    edits = readEdits(proposal, scene);
    recompute(); message('Anchor applied.');
  } catch (error) { message(error.message, true); }
});
$('reset').addEventListener('click', () => {
  edits = [{}, {}]; syncFields(); recompute(); message('Original anchor coordinates restored.');
});
for (const id of ['revision', 'anchor']) $(id).addEventListener('change', syncFields);
for (const id of ['pdf-steps', 'local-overlay']) {
  document.querySelector(`a[href="#${id}"]`).addEventListener('click', () => { $(id).open = true; });
}
for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => {
    view = button.dataset.view;
    for (const other of document.querySelectorAll('[data-view]')) other.setAttribute('aria-pressed', other === button);
    draw();
  });
}
$('export').addEventListener('click', () => {
  const geometryBytes = new Blob([JSON.stringify(scene)]).size;
  if (geometryBytes > maxBytes) {
    message(`Saved geometry needs ${bytesText(geometryBytes)} and exceeds the 256 KiB review limit.`, true);
    return;
  }
  const bytes = saveSession(scene, edits, result);
  const file = new Blob([bytes], {type: 'application/json'});
  if (file.size > maxSessionBytes) {
    message(`Review needs ${bytesText(file.size)} and exceeds the 512 KiB download limit.`, true);
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url; link.download = 'drawing-review.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  message('Review download requested.');
});
syncFields(); recompute();
