#!/usr/bin/env node
// 工厂资源导出：把 Supabase 里的工厂库整表导出成 JSON + CSV，供另一个网站导入。
//
// 为什么走 GitHub Actions 而不是网页按钮：
//   导出包含联系人、电话、地址、信用代码，属于内部资料。网页按钮意味着任何登录用户都能一键拿走全库；
//   放在 Actions 里，产物只存在运行记录（Artifacts，需仓库权限才能下载），不落到公开目录。
//
// 为什么用 service_role：
//   要导出全字段（含内部列），只能绕过 RLS。这个密钥只存在于仓库 Secrets，不进前端、不进仓库。
//
// 字段与 factory_resources 同名同序，JSON 结构固定为 { schema_version, exported_at, count, fields, rows }，
// 另一个网站按字段名直接映射即可，不需要改写。schema_version 变更才代表契约变化。
import fs from 'node:fs';
import path from 'node:path';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const OUT_DIR = process.env.EXPORT_DIR || 'exports';
const LIMIT = Number(process.env.EXPORT_LIMIT || 0); // 0 = 全量
const PAGE = 1000;

// 与 supabase/migrations/20261202_factory_resources.sql 的主表列一一对应，顺序保持一致。
const FIELDS = [
  'id', 'name', 'province', 'city', 'address', 'credit_code', 'name_norm',
  'contact_name', 'contact_phone', 'products', 'certifications', 'capacity',
  'license', 'scale', 'area', 'personnel', 'moq', 'lead_time', 'price_range',
  'communication', 'notes', 'rating', 'source_key', 'source_sheet', 'data_origin',
  'verify_status', 'source_url', 'collected_at', 'last_checked_at', 'oem_status',
  'search_text', 'created_at',
];

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const HEADERS = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  Accept: 'application/json',
};

/** 分页读全表。limit=0 时读到不满一页为止。 */
async function readAll() {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const size = LIMIT > 0 ? Math.min(PAGE, LIMIT - out.length) : PAGE;
    if (size <= 0) break;
    const url = `${SUPABASE_URL}/rest/v1/factory_resources?select=${FIELDS.join(',')}&order=id.asc&limit=${size}&offset=${offset}`;
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(45000) });
    const text = await res.text();
    if (!res.ok) throw new Error(`读取失败 ${res.status} ${text.slice(0, 200)}`);
    const page = JSON.parse(text || '[]');
    out.push(...page);
    if (page.length < size) break;
  }
  return out;
}

/** CSV：双引号包裹，内部引号加倍，换行压成空格（对方用 Excel 打开不会串行）。 */
function toCsv(rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`;
  const lines = [FIELDS.map(cell).join(',')];
  for (const row of rows) lines.push(FIELDS.map((f) => cell(row[f])).join(','));
  return lines.join('\r\n');
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

const rows = await readAll();
const payload = {
  schema_version: 'factory-1',
  exported_at: new Date().toISOString(),
  count: rows.length,
  fields: FIELDS,
  rows,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
const base = path.join(OUT_DIR, `factories-${stamp()}`);
fs.writeFileSync(`${base}.json`, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
// CSV 加 UTF-8 BOM，Excel/WPS 直接双击打开不乱码。
fs.writeFileSync(`${base}.csv`, `\ufeff${toCsv(rows)}\r\n`, 'utf8');

const verified = rows.filter((r) => r.verify_status === 'verified').length;
const web = rows.filter((r) => r.data_origin === 'web').length;
console.log(`已导出 ${rows.length} 家工厂：已核验 ${verified}、网页采集 ${web}`);
console.log(`JSON ${base}.json`);
console.log(`CSV  ${base}.csv`);
