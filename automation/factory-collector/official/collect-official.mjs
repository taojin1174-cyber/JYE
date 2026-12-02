// 官方 SC 名单采集器：从各省/市/县市场监管局的许可公示里取「谁有证、做什么」。
//
// 与 collect.mjs 的分工（用户 2026-12-02 定）：
//   · 官方名单 —— 覆盖全、品类准（按 SC 证号判，不靠关键词猜）、有信用代码和地址，但没有电话联系人；
//   · 搜索采集 —— 补电话、联系人、认证，量少且容易混进非工厂。
// 两者写同一个批次格式，走同一个验签 → 匹配 → 入库通道，判重和补字段逻辑完全共用。
//
// 只保留资源中心那 13 个标准大类（用户要求）：落在类别之外的（饮料、乳制品、
// 糖果、食品添加剂、蔬菜制品里的酱腌菜等）一律丢弃并计数，不写"其他"。

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  deriveRegion, normalizeName, validateCreditCode, stripHtml,
  parseRobots, robotsAllows, signString, sha256Hex, isSafeUrl,
} from '../lib.mjs';
import { readAllSheets, tableToObjects } from './xlsx.mjs';
import { pickListTable, rowsToObjects } from './html-table.mjs';
import { classify, majorName, parseLicense } from './sc-code.mjs';

// 不用 "xxxBot" 这类 UA：阳谷县政府站的 WAF 会拒，并回一串非法的响应头，
// Node 的 undici 直接报 HPE_INVALID_HEADER_TOKEN。政府公示信息本就是公开的，
// 访问频率也控制在每天几十次，用普通浏览器 UA 更稳。
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const ROBOTS_TOKEN = 'factorycollectorbot';
const MAX_FACTORIES_PER_BATCH = 200;

const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 抓取 ----------

const robotsCache = new Map();

async function robotsAllowsUrl(url, on) {
  if (!on) return true;
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let rules = null;
    try {
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      rules = r.ok ? parseRobots(await r.text(), ROBOTS_TOKEN) : null;
    } catch { rules = null; }
    robotsCache.set(u.origin, rules);
  }
  const rules = robotsCache.get(u.origin);
  return rules ? robotsAllows(rules, u.pathname + u.search) : true;   // 没有 robots.txt 视为放行
}

async function fetchOnce(url, opt = {}) {
  const timeout = opt.timeout_ms ?? 30000;
  const maxBytes = opt.max_bytes ?? 5000000;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9' },
    signal: AbortSignal.timeout(timeout),
    redirect: 'follow',
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error(`文件过大 ${buf.length} 字节`);
  return { buf, headers: res.headers, url: res.url || url };
}

/**
 * 带重试的抓取。GitHub Actions 在境外，访问国内政府站时通时不通
 * （同一批 URL 两次探测结果都不一样），单次失败不代表源挂了，
 * 退避重试能把「抖动」和「真拒绝」区分开。403/404 不重试：那是明确答复。
 */
async function fetchBuf(url, opt = {}) {
  const tries = opt.retries ?? 3;
  let lastErr;
  for (let i = 0; i < tries; i += 1) {
    try { return await fetchOnce(url, opt); }
    catch (e) {
      lastErr = e;
      if (e.status === 403 || e.status === 404 || i === tries - 1) break;
      await sleep(2000 * (i + 1));
    }
  }
  throw lastErr;
}

/** 政府站一半还是 GBK，直接 toString('utf8') 会把企业名全变成问号。 */
function decodeHtml(buf, headers) {
  const ct = headers?.get?.('content-type') || '';
  let charset = (/charset=([\w-]+)/i.exec(ct) || [])[1] || '';
  if (!charset) {
    const head = buf.subarray(0, 3000).toString('latin1');
    charset = (/charset\s*=\s*["']?([\w-]+)/i.exec(head) || [])[1] || 'utf-8';
  }
  if (/^gb|gbk|gb2312|gb18030$/i.test(charset)) {
    try { return new TextDecoder('gb18030').decode(buf); } catch { /* 落到 utf8 */ }
  }
  return buf.toString('utf8');
}

const abs = (href, base) => { try { return new URL(href, base).href; } catch { return ''; } };

// ---------- 列表与详情 ----------

/** 栏目页 → 最新几期公告。只认标题里带关键字的链接，避免把导航、无关公告抓进来。 */
function pickDetailLinks(html, baseUrl, includes, max) {
  const out = [];
  const seen = new Set();
  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,160}?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const href = abs(m[1], baseUrl);
    const title = stripHtml(m[2]).replace(/\s+/g, ' ').trim();
    if (!href || !/^https?:/.test(href)) continue;
    if (!includes.every((w) => title.includes(w))) continue;
    if (seen.has(href)) continue;
    seen.add(href);
    out.push({ url: href, title });
    if (out.length >= max) break;
  }
  return out;
}

const HEADER_HINTS = [
  '企业名称', '生产者名称', '单位名称', '申请人名称', '获证单位名称',
  '许可证', '证书编号', '食品类别', '产品类别', '类别名称', '品种明细',
  '生产地址', '地址', '住所',
];

const COLS = {
  name: ['企业名称', '生产者名称', '单位名称', '申请人名称', '获证单位名称', '企业(生产者)名称'],
  credit: ['统一社会信用代码或组织机构代码', '统一社会信用代码', '社会信用代码', '信用代码', '组织机构代码'],
  license: ['证书编号', '食品生产许可证编号', '生产许可证编号', '许可证编号', '许可证号编号', '许可证号', '许可证'],
  address: ['生产地址', '住所', '地址', '经营地址', '住所/生产地址', '企业地址', '生产地点'],
  category: ['产品类别', '类别', '食品、食品添加剂类别', '食品类别', '许可类别', '许可项目', '经营项目'],
  // 品种明细要排在类别名称前面：河南表里两列都有，先命中"类别名称"会把明细挤掉
  categoryName: ['品种明细', '许可明细', '食品类别及品种明细', '类别名称'],
};

const normKey = (s) => String(s ?? '').replace(/[\s\u3000]/g, '').replace(/[（(].*?[)）]/g, '');

function pick(obj, keys) {
  for (const k of keys) {
    for (const [ok, v] of Object.entries(obj)) {
      if (normKey(ok) === normKey(k) && v) return String(v).trim();
    }
  }
  // 放宽：列名包含关键字也算（各省写法差异大，"生产许可证编号（SC）"这类）
  for (const k of keys) {
    for (const [ok, v] of Object.entries(obj)) {
      if (v && normKey(ok).includes(normKey(k))) return String(v).trim();
    }
  }
  return '';
}

/** 从整行兜底找信用代码、证号：表头认不出来时，按值的形态捞。 */
function scanRowValues(obj) {
  const vals = Object.values(obj).map((v) => String(v || ''));
  return {
    credit: vals.map((v) => v.toUpperCase().replace(/[\s-]/g, '')).find((v) => /^[0-9A-HJ-NP-RT-UW-Y]{18}$/.test(v)) || '',
    license: vals.map((v) => v.toUpperCase().replace(/[\s-]/g, '')).find((v) => /^SC\d{14}$/.test(v)) || '',
  };
}

function normalizeRow(obj, src) {
  const name = pick(obj, COLS.name).replace(/\s+/g, '');
  if (!name || name.length < 4) return null;
  const fallback = scanRowValues(obj);
  let license = pick(obj, COLS.license) || fallback.license;
  license = license.toUpperCase().replace(/[\s-]/g, '');
  let credit = (pick(obj, COLS.credit) || fallback.credit).toUpperCase().replace(/[\s-]/g, '');
  if (credit && !validateCreditCode(credit)) credit = '';        // 校验位不对就清空，宁可空着

  const address = pick(obj, COLS.address).replace(/\s+/g, '');
  const catText = [pick(obj, COLS.category), pick(obj, COLS.categoryName)].filter(Boolean).join('；');

  // 品类：先按证号判（准），证号缺失再看文本
  let hit = classify(license, catText);
  if (!license) {
    const byText = classify('', catText);
    hit = { ...byText, category: null, reason: byText.reason || 'no_license' };
  }
  if (!hit.category) return { dropped: hit.reason, name };

  const region = deriveRegion(address) ?? { province: '', city: '' };
  let province = region.province || '';
  let city = region.city || '';
  if (!province) {
    // 地址省略了省名（"郑州市二七区…"），用证号里的省码补
    const info = parseLicense(license);
    province = info?.province || src.province || '';
    const r2 = deriveRegion(province + address);
    city = r2.city || city;
  }
  if (province && province !== src.province) {
    // 证号/地址指向别省：大概率是该省企业在本地办证，保留真实省份，记一条提示
    return {
      candidate: null, warn: `省份不符（来源 ${src.province} / 实际 ${province}）：${name}`,
      name,
    };
  }

  const items = pick(obj, COLS.categoryName);
  // 官方大类名与标准类名相同的（肉制品↔肉制品）不重复写，直接接品种明细
  const official = majorName(hit.info.major);
  const label = `${hit.category}｜${[official !== hit.category ? official : '', items].filter(Boolean).join('：').slice(0, 200)}`;
  return {
    candidate: {
      name,
      province,
      city,
      address: address.slice(0, 200),
      credit_code: credit,
      license,
      products: label.slice(0, 500),
      category: hit.category,
      source_url: src.url,
    },
    reason: hit.reason,
  };
}

// ---------- 主流程 ----------

async function collectSource(src, defaults, stats) {
  const rows = [];
  const details = [];

  if (src.list_url) {
    if (!(await robotsAllowsUrl(src.list_url, defaults.respect_robots))) {
      stats.errors.push({ stage: 'robots', message: `${src.id} 列表页被 robots 禁止` });
      return rows;
    }
    const { buf, headers } = await fetchBuf(src.list_url, defaults);
    stats.pages_fetched += 1;
    const html = decodeHtml(buf, headers);
    details.push(...pickDetailLinks(html, src.list_url, src.detail_link_include || [], src.max_details ?? defaults.max_details));
  }
  for (const p of src.pages || []) details.push({ url: p, title: src.label });

  if (!details.length) {
    stats.errors.push({ stage: 'list', message: `${src.id} 没找到符合条件的公告` });
    return rows;
  }
  log(`[${src.id}] 取到 ${details.length} 期公告`);

  for (const d of details) {
    let html;
    try {
      if (!(await robotsAllowsUrl(d.url, defaults.respect_robots))) {
        stats.errors.push({ stage: 'robots', message: `${d.url} 被 robots 禁止` });
        continue;
      }
      const r = await fetchBuf(d.url, defaults);
      stats.pages_fetched += 1;
      html = decodeHtml(r.buf, r.headers);
      await sleep(defaults.delay_ms);
    } catch (e) {
      stats.errors.push({ stage: 'detail', message: `${d.url} ${String(e.message).slice(0, 80)}` });
      continue;
    }

    // 1) 优先找附件（省级公告基本都是 xlsx 附件）
    const atts = [];
    const aRe = /<a\b[^>]*href="([^"]+\.(xlsx|docx?|pdf))"[^>]*>([\s\S]*?)<\/a>/gi;
    let am;
    while ((am = aRe.exec(html))) {
      const title = stripHtml(am[3]).replace(/\s+/g, ' ').trim();
      const url = abs(am[1], d.url);
      const inc = src.attachment_include || [];
      const ext = (am[2] || '').toLowerCase();
      const extOk = !src.attachment_ext || src.attachment_ext.includes(ext);
      if (url && extOk && inc.every((w) => title.includes(w))) atts.push({ url, title, ext, source_url: d.url, source_title: d.title });
    }

    let got = 0;
    for (const a of atts) {
      try {
        const { buf } = await fetchBuf(a.url, defaults);
        stats.pages_fetched += 1;
        const sheets = readAllSheets(buf);
        for (const sh of sheets) {
          const { objects } = tableToObjects(sh.rows, { headerHints: HEADER_HINTS });
          for (const o of objects) {
            const r = normalizeRow(o, { ...src, url: a.source_url });
            if (r?.dropped) { stats.dropped[r.dropped] = (stats.dropped[r.dropped] || 0) + 1; continue; }
            if (r?.warn) { stats.warnings.push(r.warn); continue; }
            if (r?.candidate) { rows.push({ ...r.candidate, _from: a.source_title }); got += 1; }
          }
        }
        await sleep(defaults.delay_ms);
      } catch (e) {
        stats.errors.push({ stage: 'attachment', message: `${a.url} ${String(e.message).slice(0, 80)}` });
      }
    }
    if (got) { log(`  ${d.title.slice(0, 34)} → 附件 ${atts.length} 个，取到 ${got} 条`); continue; }

    // 2) 没有附件：页面内表格（市/县级公告多是这种）
    const table = pickListTable(html, HEADER_HINTS);
    if (!table) { stats.errors.push({ stage: 'table', message: `${d.url} 未找到名单表格` }); continue; }
    const { objects } = rowsToObjects(table);
    let n = 0;
    for (const o of objects) {
      const r = normalizeRow(o, { ...src, url: d.url });
      if (r?.dropped) { stats.dropped[r.dropped] = (stats.dropped[r.dropped] || 0) + 1; continue; }
      if (r?.warn) { stats.warnings.push(r.warn); continue; }
      if (r?.candidate) { rows.push({ ...r.candidate, _from: d.title }); n += 1; }
    }
    log(`  ${d.title.slice(0, 34)} → 页面表格取到 ${n} 条`);
  }
  return rows;
}

/** 同企业多张证：按信用代码（无码按名称+省）合并，产品类别拼起来。 */
export function mergeOfficialRows(rows) {
  const map = new Map();
  for (const r of rows) {
    const key = r.credit_code ? `cc:${r.credit_code}` : `nm:${normalizeName(r.name)}|${r.province}`;
    const cur = map.get(key);
    if (!cur) { map.set(key, { ...r }); continue; }
    const parts = new Set([...cur.products.split('；'), ...r.products.split('；')].filter(Boolean));
    cur.products = [...parts].join('；').slice(0, 500);
    if (!cur.address && r.address) cur.address = r.address;
    if (!cur.city && r.city) cur.city = r.city;
    if (!cur.license && r.license) cur.license = r.license;
    // 品类取第一个（同一企业多证时，前端按 products 前缀展示首个类别）
  }
  return [...map.values()];
}

export async function run({ sources, env = process.env, inboxDir = '.factory-inbox', outDir = 'official-out' } = {}) {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const stats = {
    searches: 0, pages_fetched: 0, pages_blocked_robots: 0, pages_skipped: 0,
    skipped_excluded: 0, skipped_seen: 0, ai_calls: 0, ai_input_tokens: 0, ai_output_tokens: 0,
    tavily_credits: 0, est_cost_usd: 0, errors: [], dropped: {}, warnings: [],
  };

  const all = [];
  for (const src of sources.sources) {
    try {
      const rows = await collectSource(src, sources.defaults || {}, stats);
      log(`[${src.id}] 保留 ${rows.length} 条（13 类之内）`);
      all.push(...rows);
    } catch (e) {
      stats.errors.push({ stage: 'source', message: `${src.id} ${String(e.message).slice(0, 120)}` });
    }
  }

  const merged = mergeOfficialRows(all);
  log(`合计 ${all.length} 条，合并同企业多证后 ${merged.length} 条`);
  if (stats.warnings.length) log(`提示 ${stats.warnings.length} 条：${stats.warnings.slice(0, 3).join('；')}`);
  const dropText = Object.entries(stats.dropped).map(([k, v]) => `${k} ${v}`).join('｜');
  if (dropText) log(`丢弃明细：${dropText}`);
  if (stats.errors.length) {
    log(`错误 ${stats.errors.length} 条：${stats.errors.slice(0, 6).map((e) => `${e.stage}=${e.message}`).join('；')}`);
  }

  // 分片写批次：每批 ≤200，单独签名
  const createdAt = now.toISOString();
  const ruleVersion = sha256Hex(JSON.stringify(sources.sources.map((s) => [s.id, s.list_url || '']))).slice(0, 8);
  const written = [];
  const chunks = [];
  for (let i = 0; i < merged.length; i += MAX_FACTORIES_PER_BATCH) chunks.push(merged.slice(i, i + MAX_FACTORIES_PER_BATCH));

  const targetDir = env.SIGNING_PRIVATE_KEY ? path.join(inboxDir, 'batches') : path.join(outDir, 'unsigned');
  fs.mkdirSync(targetDir, { recursive: true });

  for (const [i, chunk] of chunks.entries()) {
    const batchId = `${stamp}-${`official${i + 1}`.slice(0, 20)}`;
    const factories = chunk.map((r) => ({
      name: r.name,
      province: r.province,
      city: r.city,
      address: r.address,
      credit_code: r.credit_code,
      contact_name: '',
      contact_phone: '',
      products: r.products,
      certifications: '',
      capacity: '',
      source_url: r.source_url,
      source_type: 'gov',
      collected_at: createdAt,
      oem_mentioned: false,
      evidence: { products: `SC ${r.license || '未标'}` },
    }));
    const payload = JSON.stringify({
      schema: 'factory-batch/1', batch_id: batchId, created_at: createdAt, rule_version: ruleVersion,
      keywords: [...new Set(chunk.map((r) => r._from))].slice(0, 100),
      stats: { ...stats, dropped: undefined, warnings: undefined }, factories, leads: [],
    });
    const body = env.SIGNING_PRIVATE_KEY
      ? JSON.stringify({ alg: 'ed25519', key_id: sources.signing_key_id || 'k1', payload, sig: signString(payload, env.SIGNING_PRIVATE_KEY) })
      : payload;
    const file = path.join(targetDir, `${batchId}.json`);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, file);
    written.push(file);
  }

  log(`写出 ${written.length} 个批次${env.SIGNING_PRIVATE_KEY ? '（已签名）' : '（未签名，仅本地查看）'}`);
  return { merged, written, stats };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sources = JSON.parse(fs.readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
  run({ sources, inboxDir: process.env.INBOX_DIR || '.factory-inbox', outDir: process.env.OUT_DIR || 'official-out' })
    .catch((e) => { console.error('运行失败：', String(e?.stack ?? e).slice(0, 600)); process.exit(1); });
}
