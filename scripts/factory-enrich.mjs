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
import { callAI, resolveProvider } from '../automation/factory-collector/ai-client.mjs';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
// 与采集器共用同一套模型通道：默认 auto（有 Gemini 免费层密钥就用免费的，否则回退到已有密钥）。
const AI = resolveProvider({
  provider: process.env.ENRICH_PROVIDER || 'auto',
  model: process.env.ENRICH_MODEL || '',
}, process.env);
const AI_KEY = process.env[AI.keyEnv] || '';
const LIMIT = Number(process.env.ENRICH_LIMIT || 12);
const NETWORK = process.env.ENRICH_NETWORK !== '0';

if (!SUPABASE_URL || !SERVICE_KEY) { console.error('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY'); console.error('::error::补齐任务缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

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
  const out = await callAI({
    cfg: { provider: AI.name, model: AI.model, max_tokens: 700 },
    env: process.env,
    system: '你是信息提取器。只从 <page_text> 内逐字摘取，只输出 JSON。找不到的字段输出空字符串，禁止推测。',
    user: `<page_text>\n${text.replaceAll('</page_text>', '')}\n</page_text>`,
    log,
  });
  const raw = out.text;
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(raw.slice(a, b + 1)); } catch { return null; }
}

const FIELDS = ['city', 'address', 'credit_code', 'contact_name', 'contact_phone', 'products', 'certifications', 'capacity'];

// 原页补不出来时，允许按企业名重新搜一次。Tavily 免费额度有限，给这一条通道单独设预算，
// 不与采集器共用计数（采集器自己按 monthly_search_cap 记）。
const TAVILY_KEY = process.env.TAVILY_API_KEY || '';
let searchBudget = Number(process.env.ENRICH_SEARCH_BUDGET || 8);
const SEARCH_EXCLUDE = ['tianyancha.com', 'qcc.com', 'qixin.com', 'aiqicha.baidu.com',
  'gsxt.gov.cn', 'creditchina.gov.cn', 'zhihu.com', 'tieba.baidu.com'];

/** 按企业名搜「联系电话 地址」，返回可能含企业信息的页面，最多 3 个。 */
async function searchUrls(name, region) {
  if (!TAVILY_KEY || searchBudget <= 0) return [];
  searchBudget -= 1;
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${TAVILY_KEY}` },
      body: JSON.stringify({
        query: `${name} ${region || ''} 联系电话 地址`.trim(),
        search_depth: 'basic', max_results: 5, include_answer: false, exclude_domains: SEARCH_EXCLUDE,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const urls = (data.results || []).map((r) => r?.url).filter(Boolean);
    // 只读前 3 个，优先企业官网：名录站、新闻稿往往本身就是空的
    return urls.slice(0, 3);
  } catch { return []; }
}

async function main() {
  // 候选：来源网址在、且关键字段有空。先按「最久没查」取一批保证轮转不饿死，
  // 再在批内按缺口多的优先 —— 缺电话又缺地址的排在只缺一项的前面。
  const GAP_FIELDS = ['contact_phone', 'address', 'city', 'credit_code', 'products'];
  const gapOf = (r) => GAP_FIELDS.filter((f) => !String(r[f] || '').trim()).length;
  const rows = await request('/rest/v1/factory_resources?select=*&source_url=neq.&order=last_checked_at.asc.nullsfirst&limit=400');
  const targets = rows
    .filter((r) => gapOf(r) > 0)
    .sort((a, b) => gapOf(b) - gapOf(a))
    .slice(0, LIMIT);
  log(`模型：${AI.label} · ${AI.model}${NETWORK && AI_KEY ? '' : '（未配置密钥或已关闭网络，只做本地回填）'}`);
  log(`待补 ${targets.length} 家（候选池 ${rows.length} 家）｜重新搜索预算 ${TAVILY_KEY ? searchBudget : 0} 次`);

  let filled = 0, checked = 0, searched = 0;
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
      // 3. 原页仍缺电话或地址 → 按企业名重新搜一次，换个来源继续补
      const missPhone = !String(row.contact_phone || patch.contact_phone || '').trim();
      const missAddr = !String(row.address || patch.address || '').trim();
      if ((missPhone || missAddr) && searchBudget > 0) {
        const before = searchBudget;
        for (const url of await searchUrls(row.name, row.province || row.city)) {
          if (url === row.source_url) continue;
          const text = await fetchText(url);
          if (!text) continue;
          const rec = buildFactoryRecord(await aiExtract(text), text, {
            source_type: 'official_site', source_url: url, collected_at: today(),
          });
          if (rec) {
            for (const f of FIELDS) {
              const next = String(rec[f] || '').trim();
              const cur = String(row[f] || patch[f] || '').trim();
              if (next && !cur) patch[f] = next;
            }
          }
          if (String(row.contact_phone || patch.contact_phone || '').trim()
            && String(row.address || patch.address || '').trim()) break;
        }
        if (searchBudget < before) searched += 1;
      }
    }
    // 新补进来的地址要能反推出省份/城市，否则库里还是「有地址没地区」
    if (patch.address && (!row.province || !row.city)) {
      const region = deriveRegion(patch.address);
      if (!row.province && region.province && !patch.province) patch.province = region.province;
      if (!row.city && region.city && !patch.city) patch.city = region.city;
    }
    patch.last_checked_at = today();
    await patchFactory(row.id, patch);
    for (const [f, v] of Object.entries(patch)) {
      if (f === 'last_checked_at' || f === 'name_norm') continue;
      await logFill(row.id, f, '', v, row.source_url || '');
      filled += 1;
    }
    checked += 1;
  }
  log(`完成：检查 ${checked} 家，补 ${filled} 个字段，重新搜索 ${searched} 家`);
}

main().catch((error) => {
  const msg = String(error?.message || error).slice(0, 300);
  console.error('补齐失败：', msg);
  // 公开注解：日志要管理员权限才能下载，注解在公开仓库可直接读。
  console.error(`::error::工厂补齐失败：${msg.replace(/\n/g, ' ')}`);
  process.exit(1);
});
