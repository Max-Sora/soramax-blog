/** Offline migration helpers. No storage, network, filesystem, or third-party dependencies. */
export const STORAGE_KEY = 'rentscope:manual-listings:v1';
export const SCHEMA = 'rentscope.listing-transfer';
export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_LISTINGS = 1000;

const requiredText = ['id', 'source', 'providerId', 'title', 'address', 'city', 'propertyType', 'leaseTerm', 'availability', 'licenseStatus'];
const optionalText = ['duplicateGroup', 'sourceNote'];
const keys = new Set([...requiredText, ...optionalText, 'sourceUrl', 'state', 'zip', 'coordinates', 'rent', 'priceUnit', 'bedrooms', 'bathrooms', 'utilities', 'parking', 'deposit', 'lastVerified', 'listedDate', 'lastSeen', 'dataStatus', 'sqft', 'furnished', 'tags', 'knownFees', 'meta']);
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const issue = (path, code, message) => ({ path, code, message });
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const controls = /[\u0000-\u001f\u007f-\u009f]/u;

function validDate(value, dateOnly = false) {
  if (typeof value !== 'string') return false;
  const pattern = dateOnly ? /^\d{4}-\d{2}-\d{2}$/u : /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/u;
  if (!pattern.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return month >= 1 && month <= 12 && day >= 1 && day <= maxDay;
}

function objectKeys(value, allowed, path, issues) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issues.push(issue(`${path}.${key}`, 'unknown_field', '未知字段：请在原 JSON 中明确处理，工具不会静默丢弃。'));
  }
}

/** Empty URL is compatible with the existing optional source URL. Never fetch it. */
export function validateSourceUrl(value) {
  if (value === '') return null;
  if (typeof value !== 'string' || value.length > 2048) return '来源 URL 必须是字符串（最多 2048 字符），未知时使用空字符串。';
  if (value !== value.trim() || /\s|[\\\u0000-\u001f\u007f-\u009f]/u.test(value)) return '来源 URL 不得含空白、控制字符或反斜杠。';
  if (!/^https?:\/\//iu.test(value)) return '来源 URL 仅允许完整的 http:// 或 https:// 地址。';
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return '来源 URL 不得含登录凭据，且必须是 HTTP(S)。';
  } catch { return '来源 URL 不是有效的绝对地址。'; }
  return null;
}

function validateListing(value, path) {
  const issues = [];
  if (!record(value)) return { listing: null, issues: [issue(path, 'invalid_record', '每条房源必须是 JSON 对象。')] };
  objectKeys(value, keys, path, issues);
  function text(key, required = true, max = 4096) {
    if (!required && !Object.hasOwn(value, key)) return;
    const data = value[key];
    if (typeof data !== 'string' || (required && !data.trim()) || data.length > max || controls.test(data)) issues.push(issue(`${path}.${key}`, 'invalid_text', `字段必须是${required ? '非空' : ''}文本，最多 ${max} 字符且不含控制字符。`));
  }
  for (const key of requiredText) text(key, true, ['id', 'providerId'].includes(key) ? 200 : key === 'title' ? 300 : 4096);
  for (const key of optionalText) {
    if (key === 'sourceNote' && typeof value[key] === 'string') {
      if (value[key].length > 4096 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value[key])) issues.push(issue(`${path}.${key}`, 'invalid_text', '备注过长或含不支持的控制字符。'));
    } else text(key, false);
  }
  for (const key of ['id', 'providerId']) {
    if (typeof value[key] === 'string' && value[key] !== value[key].trim()) issues.push(issue(`${path}.${key}`, 'invalid_id', 'ID 首尾不得含空白。'));
  }
  if (typeof value.state !== 'string' || !/^(?:[A-Z]{2})?$/u.test(value.state)) issues.push(issue(`${path}.state`, 'invalid_state', '州必须是两个大写字母或空字符串。'));
  if (typeof value.zip !== 'string' || !/^\d{5}$/u.test(value.zip)) issues.push(issue(`${path}.zip`, 'invalid_zip', 'ZIP 必须是五位字符串（保留前导零）。'));
  const urlError = validateSourceUrl(value.sourceUrl);
  if (urlError) issues.push(issue(`${path}.sourceUrl`, 'unsafe_url', urlError));
  if (!record(value.coordinates)) issues.push(issue(`${path}.coordinates`, 'invalid_coordinates', '缺少 lat/lng 坐标对象。'));
  else {
    objectKeys(value.coordinates, new Set(['lat', 'lng']), `${path}.coordinates`, issues);
    if (!finite(value.coordinates.lat) || Math.abs(value.coordinates.lat) > 90 || !finite(value.coordinates.lng) || Math.abs(value.coordinates.lng) > 180) issues.push(issue(`${path}.coordinates`, 'invalid_coordinates', '坐标必须是有限数值，lat ±90、lng ±180。'));
  }
  for (const key of ['rent', 'bedrooms', 'bathrooms']) {
    if (!finite(value[key]) || value[key] < 0 || (key !== 'bedrooms' && value[key] === 0) || (key === 'bedrooms' && !Number.isInteger(value[key]))) issues.push(issue(`${path}.${key}`, 'invalid_number', key === 'bedrooms' ? '卧室数必须是非负整数。' : '金额/浴室数必须是大于零的有限数值。'));
  }
  for (const key of ['utilities', 'parking', 'deposit']) {
    if (value[key] !== null && (!finite(value[key]) || value[key] < 0)) issues.push(issue(`${path}.${key}`, 'invalid_fee', '费用必须是非负有限数值；未知费用必须使用 null。'));
  }
  if (Object.hasOwn(value, 'sqft') && (!finite(value.sqft) || value.sqft < 0)) issues.push(issue(`${path}.sqft`, 'invalid_area', '面积必须是非负有限数值；未知时省略该字段。'));
  if (Object.hasOwn(value, 'furnished') && typeof value.furnished !== 'boolean') issues.push(issue(`${path}.furnished`, 'invalid_boolean', '家具字段必须是 boolean。'));
  if (!['month', 'bed', 'semester', 'year'].includes(value.priceUnit)) issues.push(issue(`${path}.priceUnit`, 'invalid_price_unit', '仅支持 month / bed / semester / year，工具保留原计价口径。'));
  if (value.dataStatus !== 'user_submitted') issues.push(issue(`${path}.dataStatus`, 'not_manual', '本工具只迁移 user_submitted 手工房源，不转换为 LIVE/verified。'));
  for (const key of ['lastVerified', 'listedDate', 'lastSeen']) {
    if ((key === 'lastVerified' || Object.hasOwn(value, key)) && !validDate(value[key], key === 'lastVerified')) issues.push(issue(`${path}.${key}`, 'invalid_date', '日期必须是有效 YYYY-MM-DD 或 ISO 时间（lastVerified 仅限日期）。'));
  }
  if (!Array.isArray(value.tags) || value.tags.length > 50 || value.tags.some((tag) => typeof tag !== 'string' || !tag.trim() || tag.length > 120 || controls.test(tag))) issues.push(issue(`${path}.tags`, 'invalid_tags', 'tags 必须是最多 50 个短文本的数组。'));
  if (Object.hasOwn(value, 'knownFees')) {
    if (!record(value.knownFees)) issues.push(issue(`${path}.knownFees`, 'invalid_fees', 'knownFees 必须是对象。'));
    else {
      objectKeys(value.knownFees, new Set(['application', 'other']), `${path}.knownFees`, issues);
      for (const [key, fee] of Object.entries(value.knownFees)) {
        if (fee !== null && (!finite(fee) || fee < 0)) issues.push(issue(`${path}.knownFees.${key}`, 'invalid_fee', '费用必须是非负数值或 null。'));
      }
    }
  }
  if (Object.hasOwn(value, 'meta')) {
    const meta = value.meta;
    if (!record(meta)) issues.push(issue(`${path}.meta`, 'invalid_meta', 'meta 必须是对象。'));
    else {
      objectKeys(meta, new Set(['sourceKind', 'verification', 'submittedAt', 'observedAt', 'locationPrecision', 'notes']), `${path}.meta`, issues);
      if (meta.sourceKind !== 'manual' || !['user', 'none'].includes(meta.verification)) issues.push(issue(`${path}.meta`, 'invalid_provenance', '手工房源必须保留 manual 及 user/none 核验状态。'));
      if (!['exact', 'zip', 'search_area'].includes(meta.locationPrecision)) issues.push(issue(`${path}.meta.locationPrecision`, 'invalid_precision', '地点精度必须是 exact / zip / search_area。'));
      for (const key of ['submittedAt', 'observedAt']) if (Object.hasOwn(meta, key) && !validDate(meta[key])) issues.push(issue(`${path}.meta.${key}`, 'invalid_date', '时间字段必须是有效 ISO 时间。'));
      if (Object.hasOwn(meta, 'notes') && (typeof meta.notes !== 'string' || meta.notes.length > 4096 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(meta.notes))) issues.push(issue(`${path}.meta.notes`, 'invalid_text', '备注必须是最多 4096 字符的文本。'));
    }
  }
  return { listing: issues.length ? null : value, issues };
}

/** Reject prototype keys and extreme nesting before accessing imported object fields. */
function inspectTree(root) {
  const stack = [{ value: root, path: '$', depth: 0 }];
  while (stack.length) {
    const { value, path, depth } = stack.pop();
    if (value === null || typeof value !== 'object') continue;
    if (depth > 12) return issue(path, 'too_deep', 'JSON 嵌套超过 12 层。');
    for (const key of Object.keys(value)) {
      if (forbiddenKeys.has(key)) return issue(`${path}.${key}`, 'dangerous_key', '不允许原型相关字段。');
      stack.push({ value: value[key], path: `${path}.${key}`, depth: depth + 1 });
    }
  }
  return null;
}

// JSON.parse silently keeps the last repeated object member. Reject that ambiguity.
// Syntax has already been checked by JSON.parse; this scanner only tracks member names.
function repeatedMember(text) {
  const tokens = text.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\]:,]/gu);
  const stack = [];
  for (const [token] of tokens) {
    const frame = stack.at(-1);
    if (token === '{') stack.push({ keys: new Set(), expectingKey: true });
    else if (token === '[') stack.push(null);
    else if (token === '}' || token === ']') stack.pop();
    else if (frame && token === ',') frame.expectingKey = true;
    else if (frame && token === ':') frame.expectingKey = false;
    else if (frame?.expectingKey && token.startsWith('"')) {
      const key = JSON.parse(token);
      if (frame.keys.has(key)) return issue('$', 'duplicate_field', `JSON 对象字段重复：${key.slice(0, 120)}。拒绝静默取最后一个值。`);
      frame.keys.add(key);
    }
  }
  return null;
}

export function parseSnapshot(text) {
  const failure = (error) => ({ format: 'invalid', rows: [], issues: [error] });
  if (typeof text !== 'string' || !text.trim()) return failure(issue('$', 'empty', '请粘贴或选择 JSON 文件。'));
  if (new TextEncoder().encode(text).byteLength > MAX_BYTES) return failure(issue('$', 'too_large', 'JSON 超过 2 MiB，拒绝解析。'));
  let value;
  try { value = JSON.parse(text.replace(/^\uFEFF/u, '')); } catch { return failure(issue('$', 'invalid_json', 'JSON 语法错误；没有修改任何数据。')); }
  const repeated = repeatedMember(text);
  if (repeated) return failure(repeated);
  const unsafe = inspectTree(value);
  if (unsafe) return failure(unsafe);
  let listings;
  let format;
  if (Array.isArray(value)) { listings = value; format = 'legacy'; }
  else if (record(value)) {
    const issues = [];
    objectKeys(value, new Set(['schema', 'version', 'storageKey', 'exportedAt', 'listings']), '$', issues);
    if (value.schema !== SCHEMA || value.version !== 1 || value.storageKey !== STORAGE_KEY || !validDate(value.exportedAt) || !Array.isArray(value.listings)) issues.push(issue('$', 'invalid_envelope', '备份必须使用 schema、version=1、正确 storageKey、有效 exportedAt 和 listings 数组。'));
    if (issues.length) return { format: 'invalid', rows: [], issues };
    listings = value.listings; format = 'backup';
  } else return failure(issue('$', 'invalid_shape', '仅接受原 localStorage 房源数组或 RentScope v1 备份对象。'));
  if (listings.length > MAX_LISTINGS) return failure(issue('$', 'too_many', '最多接受 1000 条房源。'));
  const rows = listings.map((item, index) => ({ index, title: record(item) && typeof item.title === 'string' ? item.title.slice(0, 300) : '(无有效标题)', ...validateListing(item, `$[${index}]`) }));
  return { format, rows, issues: rows.flatMap((row) => row.issues) };
}

const nameKey = (value) => value.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();

/** Existing snapshot is optional. All merges are preview-only; any conflict blocks export. */
export function previewTransfer(incomingText, baselineText = '') {
  const incoming = parseSnapshot(incomingText);
  const baseline = baselineText.trim() ? parseSnapshot(baselineText) : { format: 'empty', rows: [], issues: [] };
  const rows = [
    ...baseline.rows.map((row) => ({ ...row, origin: 'existing' })),
    ...incoming.rows.map((row) => ({ ...row, origin: 'incoming' })),
  ];
  const issues = [
    ...baseline.issues.map((item) => ({ ...item, origin: 'existing' })),
    ...incoming.issues.map((item) => ({ ...item, origin: 'incoming' })),
  ];
  const candidates = rows.filter((row) => row.listing);
  if (rows.length > MAX_LISTINGS) issues.push(issue('$', 'too_many', '合并后超过 1000 条上限。'));
  for (const [field, code, label] of [['id', 'duplicate_id', 'ID'], ['title', 'duplicate_title', '标题']]) {
    const groups = new Map();
    for (const row of candidates) {
      const key = field === 'title' ? nameKey(row.listing.title) : row.listing.id;
      const group = groups.get(key) ?? [];
      group.push(row); groups.set(key, group);
    }
    for (const group of groups.values()) if (group.length > 1) {
      for (const row of group) issues.push({ ...issue(`$[${row.index}].${field}`, code, `${label} 重复（${group.length} 条）：请在原 JSON 中明确改名或移除副本，再预览。`), origin: row.origin });
    }
  }
  const listings = candidates.map((row) => row.listing);
  return { ok: issues.length === 0, incomingFormat: incoming.format, baselineFormat: baseline.format, rows, issues, listings, total: rows.length, valid: candidates.length, rejected: rows.length - candidates.length };
}

export function serializeTransfer(listings, { format = 'backup', exportedAt = new Date().toISOString() } = {}) {
  if (!['legacy', 'backup'].includes(format)) throw new Error('不支持的导出格式。');
  const preview = previewTransfer(JSON.stringify(listings));
  if (!preview.ok) throw new Error(`导出被校验阻止：${preview.issues.map((item) => `${item.path} ${item.message}`).join('; ')}`);
  if (!validDate(exportedAt)) throw new Error('导出时间无效。');
  const value = format === 'legacy' ? preview.listings : { schema: SCHEMA, version: 1, storageKey: STORAGE_KEY, exportedAt, listings: preview.listings };
  const output = `${JSON.stringify(value, null, 2)}\n`;
  if (new TextEncoder().encode(output).byteLength > MAX_BYTES) throw new Error('导出文件超过 2 MiB；请拆分批次。');
  return output;
}
