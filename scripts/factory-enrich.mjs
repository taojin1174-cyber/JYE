// 工厂数据补齐：把「字段不齐」的现有记录补到可用，不改人工内容。
//
// 三类补齐，按成本从低到高：
//   1. 本地回填（不需要联网、不需要密钥）：license 里的 18 位统一社会信用代码 → credit_code；
//      name_norm 为空 → 由名称规范化；city 为空 → 从 address 解析。
//   2. 网络补齐（需要 ANTHROPIC_API_KEY）：用 source_url 重新读一次原页，只补空字段。
//   3. 校验时间：无论有没有补到内容，都刷新 last_checked_at，便于知道哪些长期没有来源可核。
//
// 硬约束：只写白名单字段（同采集器），不碰 communication / notes / rating / created_at；
// 与现有内容不一致的值不覆盖，只补空。
import {
  buildFactoryRecord, deriveRegion, normalizeName, stripHtml, validateCreditCode,
} from '../automation/factory-collector/lib.mjs';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const AI_KEY = process.env.ANTHROPIC_API_KEY || '';
const LIMIT = Number(process.env.ENRICH_LIMIT || 12);
const NETWORK = process.env.ENRICH_NETWORK !== '0';

if (!SUPABASE_URL || !SERVICE_KEY) { console.error('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const HEADERS = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
const log = (...a) => console.log(...a);

async function request(pathname, { method = 'GET', body } = {}) {
  const res = await fetch(`${SUPABASE_URL}${pathname}`, {
    method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let value = null;
  try { value = text ? JSON.parse(text) : null; } catch { /* 非 JSON */ }
  if (!res.ok) throw new Error(`${method} ${pathname} → ${res.status} ${value?.message || text.slice(0, 160)}`);
  return value;
}

const today = () => new Date().toISOString();

async function logFill(factoryId, field, oldValue, newValue, sourceUrl) {
  await request('/rest/v1/collect_change_log', {
    method: 'POST',
    body: { factory_id: factoryId, field, old_value: oldValue, new_value: newValue, action: 'fill', source_url: sourceUrl, actor: 'enrich' },
  });
}

async function patchFactory(id, patch) {
  if (!Object.keys(patch).length) return;
  await request(`/rest/v1/factory_resources?id=eq.${id}`, { method: 'PATCH', body: patch });
}

/** 从 license 文本里找合法的 18 位代码。找不到返回空串，不猜。 */
function creditFromLicense(license) {
  const text = String(license || '').toUpperCase();
  for (const m of text.matchAll(/[0-9A-HJ-NP-RT-UW-Y]{18}/g)) {
    if (validateCreditCode(m[0])) return m[0];
  }
  return '';
}

/** 读一页，限 1.5 MB、15 秒，遵守 robots。失败返回空串。 */
async function fetchText(url) {
  try {
    const robots = await fetch(new URL('/robots.txt', url).href, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (robots && robots.ok) {
      const txt = await robots.text();
      const rules = [];
      for (const line of txt.split(/\r?\n/)) {
        const m = /^\s*(user-agent|disallow|allow)\s*:\s*(.*)$/i.exec(line);
        if (!m) continue;
        if (m[1].toLowerCase() === 'user-agent' && m[2].trim() === '*') rules.push({ any: true });
        else if (rules.length && /disallow/i.test(m[1]) && m[2].trim() === '/') return '';
      }
    }
    const res = await fetch(url, {
      headers: { 'user-agent': 'FactoryCollectorBot/1.0 (data enrichment)', accept: 'text/html' },
      signal: AbortSignal.timeout(15000), redirect: 'follow',
    });
    if (!res.ok) return '';
    const buf = Buffer.from(await res.arrayBuffer()).subarray(0, 1500000);
    return stripHtml(buf.toString('utf8'));
  } catch { return ''; }
}

async function aiExtract(text) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': AI_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.ENRICH_MODEL || 'claude-haiku-5-5', max_tokens: 700,
      system: '你是信息提取器。只从 <page_text> 内逐字摘取，只输出 JSON。找不到的字段输出空字符串，禁止推测。',
      messages: [{ role: 'user', content: `<page_text>\n${text.replaceAll('</page_text>', '')}\n</page_text>` }],
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const j = await res.json();
  const raw = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(raw.slice(a, b + 1)); } catch { return null; }
}

const FIELDS = ['city', 'address', 'credit_code', 'contact_name', 'contact_phone', 'products', 'certifications', 'capacity'];

async function main() {
  // 需要补的行：来源网址在、且关键字段有空。按「缺口多」优先，补一批就停。
  const rows = await request('/rest/v1/factory_resources?select=*&source_url=neq.&order=last_checked_at.asc.nullsfirst&limit=200');
  const targets = rows
    .filter((r) => ['city', 'address', 'credit_code', 'products', 'certifications'].some((f) => !String(r[f] || '').trim()))
    .slice(0, LIMIT);
  log(`待补 ${targets.length} 家（候选池 ${rows.length} 家）`);

  let filled = 0, checked = 0;
  for (const row of targets) {
    const patch = {};
    // 1. 本地回填，零成本先做
    if (!row.credit_code) {
      const cc = creditFromLicense(row.license);
      if (cc) patch.credit_code = cc;
    }
    if (!row.name_norm) patch.name_norm = normalizeName(row.name);
    if (!row.city && row.address) {
      const region = deriveRegion(row.address);
      if (region.city) patch.city = region.city;
      if (!row.province && region.province) patch.province = region.province;
    }
    // 2. 网络补齐：只读原页，AI 抽取后仍要原文核对（buildFactoryRecord 内置）
    if (NETWORK && AI_KEY) {
      const text = await fetchText(row.source_url);
      if (text) {
        const rec = buildFactoryRecord(await aiExtract(text), text, {
          source_type: 'official_site', source_url: row.source_url, collected_at: today(),
        });
        if (rec) {
          for (const f of FIELDS) {
            const next = String(rec[f] || '').trim();
            const cur = String(row[f] || patch[f] || '').trim();
            if (next && !cur) patch[f] = next;
          }
        }
      }
    }
    patch.last_checked_at = today();
    await patchFactory(row.id, patch);
    for (const [f, v] of Object.entries(patch)) {
      if (f === 'last_checked_at' || f === 'name_norm' || f === 'province') continue;
      await logFill(row.id, f, '', v, row.source_url || '');
      filled += 1;
    }
    checked += 1;
  }
  log(`完成：检查 ${checked} 家，补 ${filled} 个字段`);
}

main().catch((error) => { console.error('补齐失败：', String(error?.message || error).slice(0, 300)); process.exit(1); });
