// 网站端参考实现（Node 20+，零依赖）：验签、格式校验、名称规范化、匹配判断。
// 网站只持有“公钥”。即使网站被攻破，也无法伪造收集器的批次。
import crypto from 'node:crypto';

export class BatchError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_FACTORIES = 200;
export const MAX_LEADS = 100;

// ---------- 名称与信用代码（与 collector/lib.mjs 保持一致，test.mjs 会比对） ----------

export function normalizeName(s) {
  let t = String(s ?? '').normalize('NFKC').toLowerCase();
  t = t.replace(/[\s·.,，。、;；:：'"“”‘’!！?？\-_—–()（）[\]【】{}《》<>]/g, '');
  t = t.replace(/(股份有限公司|有限责任公司|有限公司|集团)$/, '');
  return t;
}

const CC_CHARS = '0123456789ABCDEFGHJKLMNPQRTUWXY';
const CC_WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28];

export function validateCreditCode(code) {
  const c = String(code ?? '').trim().toUpperCase();
  if (!/^[0-9A-HJ-NP-RT-UW-Y]{18}$/.test(c)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += CC_CHARS.indexOf(c[i]) * CC_WEIGHTS[i];
  return CC_CHARS[(31 - (sum % 31)) % 31] === c[17];
}

export const sha256Hex = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------- 验签 + 校验 ----------

/**
 * 读取一个批次文件的文本，先验签，再解析，再逐项校验。
 * 任何一步失败都抛 BatchError，调用方应整体拒绝该文件，数据库不做任何改动。
 */
export function verifyBatchFile(fileText, { publicKeyPem, keyId = 'k1' }) {
  if (Buffer.byteLength(fileText, 'utf8') > MAX_FILE_BYTES) throw new BatchError('too_large', '批次文件超过 2 MB');
  let outer;
  try { outer = JSON.parse(fileText); } catch { throw new BatchError('bad_json', '文件不是合法 JSON'); }
  if (!outer || outer.alg !== 'ed25519') throw new BatchError('bad_alg', '签名算法不受支持');
  if (outer.key_id !== keyId) throw new BatchError('bad_key', '密钥编号不匹配');
  if (typeof outer.payload !== 'string' || typeof outer.sig !== 'string') throw new BatchError('bad_shape', '缺少 payload 或 sig');
  let ok = false;
  try {
    ok = crypto.verify(null, Buffer.from(outer.payload, 'utf8'), crypto.createPublicKey(publicKeyPem), Buffer.from(outer.sig, 'base64'));
  } catch { ok = false; }
  if (!ok) throw new BatchError('bad_signature', '签名校验失败');
  let payload;
  try { payload = JSON.parse(outer.payload); } catch { throw new BatchError('bad_json', 'payload 不是合法 JSON'); }
  return { batch: validateBatch(payload), fileSha256: sha256Hex(fileText) };
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isHttpUrl = (s) => { try { return /^https?:$/.test(new URL(s).protocol); } catch { return false; } };
const isIso = (s) => typeof s === 'string' && s.length <= 40 && !Number.isNaN(Date.parse(s));

const FIELD_MAX = {
  name: 80, province: 20, city: 30, address: 200, credit_code: 18, contact_name: 40,
  contact_phone: 100, products: 500, certifications: 500, capacity: 500,
  // 工厂类型：食品 / 包材。缺省一律 food，老批次（没有这个字段）行为完全不变。
  factory_kind: 16,
};
const EVIDENCE_MAX = 120;
const STAT_NUM = [
  'searches', 'pages_fetched', 'pages_blocked_robots', 'pages_skipped', 'skipped_excluded', 'skipped_seen',
  'ai_calls', 'ai_input_tokens', 'ai_output_tokens', 'tavily_credits',
];

/** 只保留白名单字段；未知字段丢弃；超长字段清空；非法信用代码清空。返回净化后的对象。 */
export function validateBatch(p) {
  if (!isObj(p) || p.schema !== 'factory-batch/1') throw new BatchError('bad_schema', '不支持的 schema');
  if (typeof p.batch_id !== 'string' || !/^\d{8}T\d{6}Z-[A-Za-z0-9]{1,20}$/.test(p.batch_id)) throw new BatchError('bad_batch_id', 'batch_id 格式不对');
  if (!isIso(p.created_at)) throw new BatchError('bad_time', 'created_at 不是合法时间');
  if (!Array.isArray(p.factories) || p.factories.length > MAX_FACTORIES) throw new BatchError('too_many', 'factories 缺失或超过 200 条');
  const leadsIn = p.leads ?? [];
  if (!Array.isArray(leadsIn) || leadsIn.length > MAX_LEADS) throw new BatchError('too_many', 'leads 超过 100 条');

  const warnings = [];
  const factories = [];
  for (const [i, f] of p.factories.entries()) {
    if (!isObj(f)) { warnings.push(`第 ${i + 1} 条不是对象，已丢弃`); continue; }
    const out = { oem_mentioned: f.oem_mentioned === true, evidence: {} };
    for (const [k, max] of Object.entries(FIELD_MAX)) {
      const v = typeof f[k] === 'string' ? f[k].normalize('NFKC').trim() : '';
      if (v.length > max) { warnings.push(`第 ${i + 1} 条的 ${k} 过长，已清空`); out[k] = ''; } else out[k] = v;
    }
    if (!out.name) { warnings.push(`第 ${i + 1} 条没有名称，已丢弃`); continue; }
    // 只认 packaging；空或未知值都落到 food，与数据库默认值一致，老批次不受影响。
    out.factory_kind = out.factory_kind === 'packaging' ? 'packaging' : 'food';
    out.credit_code = out.credit_code.toUpperCase();
    if (out.credit_code && !validateCreditCode(out.credit_code)) { warnings.push(`第 ${i + 1} 条的信用代码不合法，已清空`); out.credit_code = ''; }
    if (typeof f.source_url !== 'string' || f.source_url.length > 500 || !isHttpUrl(f.source_url)) { warnings.push(`第 ${i + 1} 条来源网址不合法，已丢弃`); continue; }
    out.source_url = f.source_url;
    out.source_type = ['official_site', 'directory', 'gov'].includes(f.source_type) ? f.source_type : 'official_site';
    out.collected_at = isIso(f.collected_at) ? f.collected_at : p.created_at;
    if (isObj(f.evidence)) {
      for (const k of Object.keys(FIELD_MAX)) {
        const e = f.evidence[k];
        if (out[k] && typeof e === 'string' && e.length <= EVIDENCE_MAX) out.evidence[k] = e;
      }
    }
    factories.push(out);
  }

  const leads = [];
  for (const l of leadsIn) {
    if (!isObj(l) || typeof l.url !== 'string' || l.url.length > 500 || !isHttpUrl(l.url)) continue;
    leads.push({ title: String(l.title ?? '').slice(0, 120), url: l.url, domain: new URL(l.url).hostname });
  }

  const stats = {};
  for (const k of STAT_NUM) stats[k] = Number.isFinite(p.stats?.[k]) ? p.stats[k] : 0;
  stats.est_cost_usd = Number.isFinite(p.stats?.est_cost_usd) ? p.stats.est_cost_usd : null;
  stats.errors = (Array.isArray(p.stats?.errors) ? p.stats.errors : []).slice(0, 50)
    .map((e) => ({ stage: String(e?.stage ?? '').slice(0, 20), message: String(e?.message ?? '').slice(0, 200) }));

  return {
    batch_id: p.batch_id,
    created_at: p.created_at,
    rule_version: typeof p.rule_version === 'string' && /^[A-Za-z0-9]{1,16}$/.test(p.rule_version) ? p.rule_version : '',
    keywords: (Array.isArray(p.keywords) ? p.keywords : []).slice(0, 100).map((k) => String(k).slice(0, 100)),
    stats, factories, leads, warnings,
  };
}

// ---------- 去重键与匹配 ----------

export const dedupeKey = (c) => (c.credit_code ? `cc:${c.credit_code}` : `nm:${normalizeName(c.name)}|${c.province}|${c.city}`);

/** 新工厂写入主表时用的 source_key，加 web: 前缀，不会和现有导入数据冲突。 */
export const webSourceKey = (c) => `web:${sha256Hex(dedupeKey(c) + '|' + (c.credit_code ? '' : normalizeAddress(c.address))).slice(0, 24)}`;

function normalizeAddress(a) {
  return String(a ?? '').normalize('NFKC').toLowerCase().replace(/[\s·.,，。、;；:：\-_—–()（）]/g, '')
    .replace(/^(.{1,4}?(省|自治区|特别行政区))/, '').replace(/^(.{1,6}?(市|自治州|地区|盟))/, '');
}

const addressSimilar = (a, b) => {
  const x = normalizeAddress(a), y = normalizeAddress(b);
  if (x.length < 4 || y.length < 4) return false;
  return x.includes(y) || y.includes(x);
};

/** 地区关系：'diff' 明确不同；'same' 省相同（城市不冲突）；'unknown' 缺信息。 */
function regionRelation(a, b) {
  if (a.province && b.province && a.province !== b.province) return 'diff';
  if (a.city && b.city && a.city !== b.city) return 'diff';
  // 城市相同即可确认同一地区，不必再要求省份齐全（很多源页只写“涪陵区”不写省份）
  if (a.city && b.city && a.city === b.city) return 'same';
  if (!a.province || !b.province) return 'unknown';
  return 'same';
}

/**
 * 匹配判断（纯函数）。调用方负责从数据库取出“可能相关”的行：
 *   exclusions：与候选 credit_code 相同，或 name_norm 相同的排除名单行
 *   factories ：与候选 credit_code 相同，或 name_norm 相同的主表行（含 id、credit_code、name_norm、province、city、address）
 * 返回 { decision, factory_id, reason }，decision 取值：
 *   excluded | same（同一家，之后再判断是补空还是冲突）| suspected_duplicate | new
 */
export function decideMatch(cand, { exclusions = [], factories = [] }) {
  const nn = normalizeName(cand.name);

  for (const x of exclusions) {
    if (cand.credit_code && x.credit_code && x.credit_code === cand.credit_code) return { decision: 'excluded', factory_id: null, reason: 'credit_code' };
  }
  let excludedUnknown = false;
  for (const x of exclusions) {
    if (!nn || x.name_norm !== nn) continue;
    const rel = regionRelation(cand, x);
    if (rel === 'same') return { decision: 'excluded', factory_id: null, reason: 'name_region' };
    if (rel === 'unknown') excludedUnknown = true;
  }

  for (const f of factories) {
    if (cand.credit_code && f.credit_code && f.credit_code === cand.credit_code) return { decision: 'same', factory_id: f.id, reason: 'credit_code' };
  }
  let suspect = null;
  for (const f of factories) {
    if (f.name_norm !== nn) continue;
    if (cand.credit_code && f.credit_code && f.credit_code !== cand.credit_code) continue; // 两个不同的法人主体
    const rel = regionRelation(cand, f);
    if (rel === 'diff') continue;                                                          // 同名不同地区：不合并
    if (addressSimilar(cand.address, f.address)) return { decision: 'same', factory_id: f.id, reason: 'name_address' };
    if (rel === 'unknown') {
      // 地区不明，但存量缺的那部分正好由候选补上 → 判同一家，走「只补空字段」。
      // 不这样处理就会一路卡在「疑似重复」，缺省份的老记录永远补不上（20261202 涪陵榨菜即此情形）。
      const fillsRegion = (!f.province && cand.province) || (!f.city && cand.city);
      if (fillsRegion) return { decision: 'same', factory_id: f.id, reason: 'name_fill_region' };
      suspect ??= { factory_id: f.id, reason: 'name_same_region_unknown' };
      continue;
    }
    suspect ??= { factory_id: f.id, reason: 'name_same_address_differs' };
  }
  if (suspect) return { decision: 'suspected_duplicate', ...suspect };
  if (excludedUnknown) return { decision: 'suspected_duplicate', factory_id: null, reason: 'exclusion_region_unknown' };
  return { decision: 'new', factory_id: null, reason: '' };
}

export const AUTO_WRITABLE_FIELDS = [
  'province', 'city', 'address', 'credit_code', 'contact_name', 'contact_phone', 'products', 'certifications', 'capacity',
];

/** 同名且省份不冲突，即视为同一家：不同来源网页常一个带省份、一个不带。 */
export function sameEntityInBatch(a, b) {
  if (a.credit_code && b.credit_code) return a.credit_code === b.credit_code;
  const pa = String(a.province || '').trim();
  const pb = String(b.province || '').trim();
  if (pa && pb && pa !== pb) return false; // 同名不同省：两家不同的厂
  return true;                             // 有一边省份未知：宁合不拆
}

function mergeInto(earlier, later) {
  for (const field of AUTO_WRITABLE_FIELDS) {
    const current = String(earlier.payload[field] ?? '').trim();
    const incoming = String(later.payload[field] ?? '').trim();
    if (!incoming) continue;
    if (!current) earlier.payload[field] = incoming;
    else if (incoming.length > current.length) earlier.payload[field] = incoming;
  }
  for (const field of ['province', 'city', 'address', 'credit_code']) {
    const incoming = String(later[field] ?? '').trim();
    if (incoming && !String(earlier[field] || '').trim()) earlier[field] = incoming;
  }
  if (String(later.source_url || '') && !earlier.source_url) earlier.source_url = later.source_url;
  return earlier;
}

/**
 * 批内归并。库里的记录能判重，但同一批尚未提交的候选彼此看不见，
 * 同一家公司会被不同来源页各插一条。这里按名归并，字段取并集。
 * 返回 { list, merged }，merged 为被合并掉的条数。
 */
export function mergeBatchCandidates(list) {
  const out = [];
  const seen = new Map(); // name_norm → out 中已收录的条目
  let merged = 0;
  for (const item of list) {
    const nn = normalizeName(item.name);
    const same = (seen.get(nn) || []).find((x) => sameEntityInBatch(x.payload || {}, item.payload || {}));
    if (same) { mergeInto(same, item); merged += 1; continue; }
    out.push(item);
    if (!seen.has(nn)) seen.set(nn, []);
    seen.get(nn).push(item);
  }
  return { list: out, merged };
}

/**
 * 对“同一家”的已有工厂，决定每个字段怎么处理（纯函数）。
 * existing：主表这一行；cand：候选。返回 { fill: {字段: 值}, conflicts: [{field, current, proposed}] }
 * 规则：现有为空才补；现有非空且不同进待确认；相同则忽略。
 */
export function planFieldUpdates(existing, cand) {
  const fill = {}, conflicts = [];
  for (const f of AUTO_WRITABLE_FIELDS) {
    const proposed = String(cand[f] ?? '').trim();
    const current = String(existing[f] ?? '').trim();
    if (!proposed) continue;
    if (!current) fill[f] = proposed;
    else if (current !== proposed) conflicts.push({ field: f, current, proposed });
  }
  return { fill, conflicts };
}
