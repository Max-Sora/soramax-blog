// Browser geometry pass. Thresholds and results are checked against the local Python engine.
export const fitTags = 'ABCD';
const tags = 'ABCDEF';
const kinds = ['line', 'door', 'window'];
const tolerance = .55;
export const maxBytes = 256 * 1024;
export const maxSessionBytes = 2 * maxBytes;
const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

export class JsonContractError extends Error {}

function skipSpace(text, index) {
  while (' \t\r\n'.includes(text[index] ?? '\0')) index++;
  return index;
}

export function readDocument(text) {
  const stack = [];
  let geometryStart, geometryEnd;
  for (const token of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/g)) {
    const [content] = token;
    if (content === '{' || content === '[') {
      if (stack.length >= 64) throw new JsonContractError('JSON nesting exceeds 64 levels.');
      stack.push({keys: content === '{' ? new Set() : null, start: token.index});
    } else if (content === '}' || content === ']') {
      const frame = stack.pop();
      if (frame && frame.start === geometryStart) geometryEnd = token.index + 1;
    } else {
      const keys = stack.at(-1)?.keys;
      const colon = skipSpace(text, token.index + content.length);
      if (keys && text[colon] === ':') {
        const name = JSON.parse(content);
        if (keys.has(name)) throw new JsonContractError('Duplicate JSON object keys are ambiguous.');
        keys.add(name);
        if (stack.length === 1 && name === 'geometry') geometryStart = skipSpace(text, colon + 1);
      }
    }
  }
  const value = JSON.parse(text, (key, item) => {
    if (typeof item === 'number' && !Number.isFinite(item)) throw new JsonContractError('JSON numbers must be finite.');
    return item;
  });
  const geometry = geometryEnd === undefined ? '' : text.slice(geometryStart, geometryEnd);
  const tokenBytes = new TextEncoder().encode(geometry.replace(/"(?:[^"\\]|\\[\s\S])*"|[ \t\r\n]+/g,
    term => term.startsWith('"') ? term : '')).length;
  return {value, tokenBytes};
}

function isPoint(value, size) {
  return Array.isArray(value) && value.length === 2 && value.every(
    (number, i) => Number.isFinite(number) && number >= 0 && number <= size[i]);
}

export function readScene(scene) {
  if (scene?.schema !== 'drawing-geometry/1' || scene.units !== 'pt' ||
      !Array.isArray(scene.pages) || scene.pages.length !== 2) {
    throw new Error('Expected two pages in drawing-geometry/1, in PDF points.');
  }
  const pages = scene.pages.map(page => {
    const size = page?.size_pt;
    if (!isPoint(size, [5000, 5000]) || size.some(v => v <= 0)) throw new Error('Invalid page dimensions.');
    const points = page.anchors;
    if (!points || typeof points !== 'object' || Array.isArray(points) ||
        Object.keys(points).length !== tags.length || [...tags].some(tag => !Object.hasOwn(points, tag))) {
      throw new Error('Supply exactly six anchor keys A–F per page.');
    }
    const anchors = Object.fromEntries([...tags].map(tag => {
      const point = points[tag];
      if (!isPoint(point, size)) throw new Error('Anchor coordinates must be finite numbers inside the page.');
      return [tag, [...point]];
    }));
    if (!Array.isArray(page.features) || !page.features.length || page.features.length > 160) {
      throw new Error('Each page must contain 1–160 features.');
    }
    const features = page.features.map(feature => {
      if (!kinds.includes(feature?.kind) || !Array.isArray(feature.segments) ||
          !feature.segments.length || feature.segments.length > 16) throw new Error('Invalid vector feature.');
      const segments = feature.segments.map(edge => {
        if (!Array.isArray(edge) || edge.length !== 2 || !edge.every(p => isPoint(p, size)) ||
            distance(...edge) === 0) throw new Error('Invalid vector segment.');
        return edge.map(point => [...point]);
      });
      return {kind: feature.kind, segments};
    });
    return {size_pt: [...size], anchors, features};
  });
  return {schema: 'drawing-geometry/1', units: 'pt', pages};
}

export function readEdits(edits, scene) {
  if (!Array.isArray(edits) || edits.length !== 2) throw new Error('Expected two sets of anchor edits.');
  return edits.map((page, i) => {
    if (!page || typeof page !== 'object' || Array.isArray(page)) throw new Error('Invalid anchor edits.');
    return Object.fromEntries(Object.entries(page).map(([tag, point]) => {
      if (![...fitTags].includes(tag) || !isPoint(point, scene.pages[i].size_pt)) {
        throw new Error('Only A–D can be changed, using a point inside the selected page.');
      }
      return [tag, [...point]];
    }));
  });
}

const mean = ps => ps.reduce(([x, y], p) => [x + p[0] / ps.length, y + p[1] / ps.length], [0, 0]);
const subtract = (p, q) => p.map((value, i) => value - q[i]);

function hasSpan(centered) {
  let xx = 0, xy = 0, yy = 0;
  for (const [x, y] of centered) { xx += x * x; xy += x * y; yy += y * y; }
  const delta = Math.hypot(xx - yy, 2 * xy);
  const major = Math.sqrt((xx + yy + delta) / 2);
  const minor = Math.sqrt(Math.max(0, (xx + yy - delta) / 2));
  return major >= 150 && minor >= .22 * major;
}

function register(target, source) {
  const aPoints = [...fitTags].map(tag => target[tag]);
  const bPoints = [...fitTags].map(tag => source[tag]);
  const ab = mean(aPoints), bb = mean(bPoints);
  const u = aPoints.map(p => subtract(p, ab)), v = bPoints.map(p => subtract(p, bb));
  if (!hasSpan(u) || !hasSpan(v)) return {reason: 'Fit anchors need a wide, two-dimensional spread.'};
  let dot = 0, cross = 0, norm = 0;
  for (let i = 0; i < v.length; i++) {
    const [vx, vy] = v[i], [ux, uy] = u[i];
    dot += vx * ux + vy * uy; cross += vx * uy - vy * ux; norm += vx * vx + vy * vy;
  }
  const a = dot / norm, b = cross / norm;
  const linear = ([x, y]) => [a * x - b * y, b * x + a * y];
  const [tx, ty] = subtract(ab, linear(bb));
  const transform = p => { const [x, y] = linear(p); return [x + tx, y + ty]; };
  const scale = Math.hypot(a, b), angle = Math.atan2(b, a) * 180 / Math.PI;
  const errors = Object.fromEntries([...tags].map(tag => [tag, distance(target[tag], transform(source[tag]))]));
  const rms = Math.sqrt([...fitTags].reduce((sum, tag) => sum + errors[tag] ** 2, 0) / 4);
  let reason = null;
  if (scale < .75 || scale > 1.30 || Math.abs(angle) > 12) reason = 'Scale or rotation is outside the supported range.';
  else if (rms > .75 || [...fitTags].some(tag => errors[tag] > 1.25)) reason = 'Fit anchor residuals are too large.';
  else if (errors.E > 1.25 || errors.F > 1.25) reason = 'Independent check anchor residuals are too large.';
  return {matrix: [[a, -b, tx], [b, a, ty]], transform, rms, errors, scale, angle, reason};
}

const segmentError = ([p, q], [r, s]) => Math.min(Math.max(distance(p, r), distance(q, s)),
  Math.max(distance(p, s), distance(q, r)));

function shapeError(first, second) {
  if (first.kind !== second.kind || first.segments.length !== second.segments.length) return Infinity;
  const directed = (a, b) => Math.max(...a.map(edge => Math.min(...b.map(other => segmentError(edge, other)))));
  return Math.max(directed(first.segments, second.segments), directed(second.segments, first.segments));
}

export function center(feature) {
  const points = feature.segments.flat();
  return [0, 1].map(i => {
    const axis = points.map(p => p[i]);
    return (Math.min(...axis) + Math.max(...axis)) / 2;
  });
}

const mapFeature = (feature, fn) => ({kind: feature.kind, segments: feature.segments.map(edge => edge.map(fn))});
function moveError(a, b) {
  if (a.kind === 'line' || a.kind !== b.kind || distance(center(a), center(b)) > 75) return Infinity;
  const centered = feature => { const c = center(feature); return mapFeature(feature, p => subtract(p, c)); };
  return shapeError(centered(a), centered(b));
}

function match(before, after, metric) {
  const pairs = [], left = new Set(), right = new Set();
  for (const [i, a] of before.entries()) {
    for (const [j, b] of after.entries()) {
      const error = metric(a, b);
      if (error > tolerance) continue;
      if (left.has(i) || right.has(j)) return null;
      left.add(i); right.add(j);
      pairs.push({before: a, after: b, error, delta: subtract(center(b), center(a))});
    }
  }
  return {pairs, before: before.filter((_, i) => !left.has(i)), after: after.filter((_, j) => !right.has(j))};
}

export function review(scene, edits) {
  const [a, b] = scene.pages;
  const anchors = [{...a.anchors, ...edits[0]}, {...b.anchors, ...edits[1]}];
  const {transform, reason, ...registration} = register(...anchors);
  if (reason) return {status: 'refused', reason, registration};
  const aligned = b.features.map(feature => mapFeature(feature, transform));
  const exact = match(a.features, aligned, shapeError);
  const motion = exact && match(exact.before, exact.after, moveError);
  if (!motion) return {status: 'refused', reason: 'Multiple plausible feature matches require manual review.', registration};
  return {status: 'accepted', registration, unchanged: exact.pairs, moved: motion.pairs,
    added: motion.after, removed: motion.before, overlap: Math.max(0, ...exact.pairs.map(pair => pair.error))};
}

export function saveSession(scene, edits, result) {
  const {status, reason, registration} = result;
  const report = {status, reason, registration};
  if (status === 'accepted') report.difference = {
    unchanged: result.unchanged.length, max_overlap_pt: result.overlap,
    moved: result.moved.map(m => ({kind: m.before.kind, from_pt: center(m.before), to_pt: center(m.after), delta_pt: m.delta})),
    added: result.added.map(f => ({kind: f.kind, center_pt: center(f)})),
    removed: result.removed.map(f => ({kind: f.kind, center_pt: center(f)})),
  };
  return JSON.stringify({schema: 'drawing-review-session/1', geometry: scene, edits, report});
}
