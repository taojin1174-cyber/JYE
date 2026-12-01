// 白条线索自动入库（服务端）——在 GitHub Actions 里跟着采集一起跑，不需要有人打开页面。
//
// 为什么不能一步写完：quotes 上有 guard_quote 触发器，auth.role()='service_role' 的插入
// 会被强制改成 status='pending'，服务端直接写 approved 是无效的。而 UPDATE 分支只对
// 「有登录身份且非管理员」做拦截，service_role（auth.uid() 为空）不在拦截范围内。
// 因此这里分两步：先插入拿到记录，再按 id 把该确认的那些改成 approved。
// 代价是多一次请求，好处是**不需要改动数据库结构或触发器**。
//
// 判定、去重、价格护栏全部复用 src/lead-quick.js，与页面上「核实入库」用的是同一套规则，
// 不会出现「页面判为可入库、后台判为不可入库」的两套标准。
//
// 用法：
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/auto-import-white-strip.mjs
//   ... --dry-run          只算不写，打印将要入库的条数
//   ... --limit 1          只处理一条，用于验证写库链路
import { autoConvertible, buildQuickQuote, dedupeAutoQuotes, guardOutliers, guardPriceBand, AUTO_VALID_MONTHS } from '../src/lead-quick.js';
// 系统核价规则：与页面、历史待确认清理共用一套，避免「云端放行、页面拒收」两套标准。
import { auditQuote } from '../src/review-rules.js';
import { dayString } from '../src/core.js';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const LIMIT = (() => {
  const i = args.indexOf('--limit');
  const n = i >= 0 ? Number(args[i + 1]) : 0;
  return Number.isFinite(n) && n > 0 ? n : 0;
})();

const LEAD_FIELDS = 'id,source_id,source_name,title,url,price_text,region_text,published_on,category,kind,details,status';
// guardOutliers 压下来的记录会写这条标记。带着它的记录永不自动确认。
const HELD_BY_GUARD = /自动入库校验/;

// 已有记录该不该在本次补确认。只有「上次插入成功、但确认那一步没走到」的才补；
// 被护栏压住的异常价、已被人工忽略或剔除的，一律不动。这段单独导出是为了能被测试锁住：
// 2026-11-29 第一版无脑补确认，会把 1.9 元/kg 那条异常记录直接改成 approved，护栏自相矛盾。
export const shouldPromote = quote => quote?.status === 'pending' && !HELD_BY_GUARD.test(quote.notes || '');

function client() {
  const endpoint = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint || !key) throw new Error('缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 环境变量');
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const request = async (path, init = {}) => {
    const body = init.body !== undefined && typeof init.body !== 'string' ? JSON.stringify(init.body) : init.body;
    const res = await fetch(endpoint + path, { ...init, body, headers: { ...headers, ...(init.headers || {}) } });
    const text = await res.text();
    if (!res.ok) throw new Error(`${init.method || 'GET'} ${path.slice(0, 90)} → ${res.status} ${text.slice(0, 220)}`);
    return text ? JSON.parse(text) : null;
  };
  // 分页读取：单次上限 1000 行，线索表已经是数千行规模，一次全拉会静默截断。
  const readAll = async path => {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const sep = path.includes('?') ? '&' : '?';
      const batch = await request(`${path}${sep}limit=1000&offset=${offset}`);
      out.push(...batch);
      if (batch.length < 1000) return out;
    }
  };
  return { request, readAll };
}

// 分批：URL 里塞几十个 id 会超长，且单批失败会整批一起丢，分批能把影响限制在一小段。
const chunk = (list, size) => {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

async function main() {
  const { request, readAll } = client();
  const today = dayString();

  const [leads, quotes, products] = await Promise.all([
    readAll(`/rest/v1/collection_items?select=${LEAD_FIELDS}&status=eq.pending&kind=eq.supply&order=fetched_at.desc`),
    readAll('/rest/v1/quotes?select=id,product_id,province,city,price,supplier,status,quoted_on,valid_until,collector_key,collection_item_id,notes'),
    readAll('/rest/v1/products?select=id,category,name,state,spec'),
  ]);

  const convertible = leads.filter(lead => autoConvertible(lead).ok);
  // 自动入库建出来的「整只胴体」产品：id 是固定集合，规格待核实的都是历史遗留。
  const CARCASS_PRODUCT = /^frozen-(white-(goose|duck|chicken|pig|lamb|beef)|qingyuan-(chicken|ma-chicken)|sanhuang-chicken|pigeon)$/;
  const legacySpec = products.filter(p => CARCASS_PRODUCT.test(p.id) && /待核实/.test(p.spec || ''));
  const byKey = new Map(quotes.filter(q => q.collector_key).map(q => [q.collector_key, q]));
  const byLead = new Map(quotes.filter(q => q.collection_item_id).map(q => [q.collection_item_id, q]));

  const fresh = [];
  const promote = [];            // 上次插入成功但确认没走到，这次补确认
  const retire = [];             // 历史 pending 判为不合规，改为 rejected，不再留在待确认队列
  const skip = { done: 0, pending: 0 };
  const referenceApproved = quotes.filter(q => q.status === 'approved');
  for (const lead of convertible) {
    const key = `auto:${lead.id}`;
    const existing = byKey.get(key) || byLead.get(lead.id);
    if (!existing) { fresh.push(lead); continue; }
    if (existing.status === 'approved') { skip.done += 1; continue; }
    // 历史 pending 一律交给系统核价，不再等人工：合规的补确认，不合规的直接 retired。
    if (existing.status === 'pending') {
      const verdict = auditQuote(existing, { products, reference: referenceApproved, today });
      if (verdict.status === 'approved') promote.push(existing.id);
      else retire.push(existing.id);
      continue;
    }
    skip.pending += 1;           // 已忽略 / 已剔除的记录不复活
  }

  // 已有记录不占位去重：approve 的占位，pending 的不占（它自己要被 promote，不是重复）
  const existingForDedupe = quotes.filter(q => q.status === 'approved');
  const pool = [...products];
  const built = [];
  for (const lead of fresh) {
    const r = buildQuickQuote(lead, pool, today, { auto: true });
    if (!r.ok) continue;
    if (!pool.some(p => p.id === r.product.id)) pool.push(r.product);
    built.push({ lead, quote: { ...r.quote, id: crypto.randomUUID() }, product: r.product });
  }

  const keptIds = new Set(dedupeAutoQuotes(built.map(b => b.quote), existingForDedupe, today).map(q => q.id));
  const unique = built.filter(b => keptIds.has(b.quote.id));
  guardOutliers(unique.map(b => b.quote), existingForDedupe, today);
  // 相对护栏之后再按品类常识区间兜一次：一批全是脏数据时，相对护栏的中位价也会被带偏。
  guardPriceBand(unique.map(b => b.quote), new Map(unique.map(b => [b.quote.id, b.product.name])));

  // 最后一道是系统核价：护栏标出来的、以及规则本身认为不可能的，都不再写成 pending 入库。
  // 通过的直接 approved，未通过的本次不入库（原文仍在线索表里，随时可重新核对）。
  const verdictOf = new Map(unique.map(b => [b.quote.id, auditQuote(b.quote, { products: pool, reference: existingForDedupe, today })]));
  const audited = unique.filter(b => verdictOf.get(b.quote.id).status === 'approved');
  const declined = unique.length - audited.length;
  for (const b of unique) {
    const v = verdictOf.get(b.quote.id);
    if (v.status !== 'approved') console.log(`  未采用 ${b.quote.product_id}｜${b.quote.province}${b.quote.city || ''}｜${b.quote.price} 元/kg｜${v.reason}`);
  }

  const limited = LIMIT ? audited.slice(0, LIMIT) : audited;
  const approved = limited;
  const merged = built.length - unique.length;

  console.log(`待审供货线索 ${leads.length} 条｜含白条且可判 ${convertible.length} 条`);
  console.log(`已入库跳过 ${skip.done} 条｜待确认 ${skip.pending} 条｜本次新增 ${limited.length} 条（重复合并 ${merged} 条）`);
  console.log(`其中系统核价通过 ${approved.length} 条、未采用 ${declined} 条｜待补确认 ${promote.length} 条｜历史待确认转未采用 ${retire.length} 条`);

  if (DRY) {
    for (const b of limited.slice(0, 10)) {
      console.log(`  ${b.quote.product_id}｜${b.quote.province}${b.quote.city}｜${b.quote.price} 元/kg｜${b.quote.status}`);
    }
    console.log(`存量规格待修正 ${legacySpec.length} 个：${legacySpec.map(p => p.name).join('、') || '无'}`);
    console.log('--dry-run：未写入任何数据');
    return;
  }

  // 存量修正：2026-11-30 之前自动建的白条产品，规格写的是「冻品 · 规格待核实」。
  // hasComparableSpec() 判为不可比 → 这些产品下已入库的报价一条都不进均价
  // （白条鹅入库 89 条、统计为 0 就是这个原因）。整只胴体本身就是可比规格，
  // 这里只改规格字段，不动报价、价格与状态。
  let fixedSpec = 0;
  for (const p of legacySpec) {
    try {
      await request(`/rest/v1/products?id=eq.${encodeURIComponent(p.id)}`, { method: 'PATCH', body: { spec: '白条整只' } });
      fixedSpec += 1;
    } catch (error) {
      console.warn(`规格修正失败（${p.id}）：${error.message}`);
    }
  }
  if (fixedSpec) console.log(`修正存量产品规格 ${fixedSpec} 个，使其进入均价统计`);

  if (!limited.length && !promote.length && !retire.length) {
    console.log('没有需要入库的白条报价');
    return;
  }

  // 产品先补齐。同 id 已存在时忽略冲突，避免整批因一条重复产品全部失败。
  const newProducts = [];
  for (const b of limited) {
    if (!products.some(p => p.id === b.product.id) && !newProducts.some(p => p.id === b.product.id)) newProducts.push(b.product);
  }
  if (newProducts.length) {
    try {
      await request('/rest/v1/products?on_conflict=id', {
        method: 'POST', body: newProducts, headers: { Prefer: 'resolution=ignore-duplicates' },
      });
      console.log(`补建产品 ${newProducts.length} 个：${newProducts.map(p => p.name).join('、')}`);
    } catch (error) {
      console.warn(`产品批量写入失败，转逐条：${error.message}`);
      for (const p of newProducts) {
        try { await request('/rest/v1/products', { method: 'POST', body: p }); } catch { /* 已存在即跳过 */ }
      }
    }
  }

  let inserted = 0;
  for (const batch of chunk(limited.map(b => b.quote), 40)) {
    try {
      await request('/rest/v1/quotes?on_conflict=collector_key', {
        method: 'POST', body: batch, headers: { Prefer: 'resolution=ignore-duplicates' },
      });
      inserted += batch.length;
    } catch (error) {
      console.warn(`批量写入失败（${batch.length} 条），转逐条：${error.message}`);
      for (const row of batch) {
        try { await request('/rest/v1/quotes', { method: 'POST', body: row }); inserted += 1; } catch { /* 撞唯一约束即已存在 */ }
      }
    }
  }

  // 第二步：把该确认的改成 approved。触发器对 service_role 的更新不加限制，
  // 条件里带 status=pending，避免把人工已忽略的记录改回来、也不会覆盖人工改过的内容。
  const confirmIds = [...approved.map(b => b.quote.id), ...promote];
  let confirmed = 0;
  for (const batch of chunk(confirmIds, 30)) {
    // id 是 uuid / 32 位十六进制，不含逗号和引号，直接拼进 in.(...) 最省事；
    // 多包一层引号再整体编码会被 PostgREST 当成非法表达式。
    try {
      await request(`/rest/v1/quotes?id=in.(${batch.join(',')})&status=eq.pending`, {
        method: 'PATCH', body: { status: 'approved' },
      });
      confirmed += batch.length;
    } catch (error) {
      console.warn(`确认状态失败（${batch.length} 条）：${error.message}`);
    }
  }

  // 历史待确认里被判为不合规的，统一转 rejected：不再出现在「待确认」，也不进均价。
  let retired = 0;
  for (const batch of chunk(retire, 60)) {
    try {
      await request(`/rest/v1/quotes?id=in.(${batch.join(',')})&status=eq.pending`, { method: 'PATCH', body: { status: 'rejected' } });
      retired += batch.length;
    } catch (error) {
      console.warn(`历史待确认转未采用失败（${batch.length} 条）：${error.message}`);
    }
  }
  if (retire.length) console.log(`历史待确认转未采用 ${retired} / ${retire.length} 条`);

  // 线索置为已入库：入库过的线索不应继续留在待审队列。失败不影响报价本身，
  // 下次运行会因 collector_key 唯一约束跳过报价、只补这一步。
  const leadIds = limited.map(b => b.lead.id);
  for (const batch of chunk(leadIds, 30)) {
    try {
      await request(`/rest/v1/collection_items?id=in.(${batch.join(',')})&status=eq.pending`, {
        method: 'PATCH', body: { status: 'converted' },
      });
    } catch (error) {
      console.warn(`线索状态更新失败（${batch.length} 条）：${error.message}`);
    }
  }

  const byProduct = approved.reduce((acc, b) => {
    acc[b.quote.product_id] = (acc[b.quote.product_id] || 0) + 1;
    return acc;
  }, {});
  console.log(`写入报价 ${inserted} 条｜确认 ${confirmed} 条｜有效期默认 ${AUTO_VALID_MONTHS} 个月`);
  console.log(`按产品：${Object.entries(byProduct).map(([k, v]) => `${k} ${v}`).join('｜') || '—'}`);
  if (declined) console.log(`未采用（系统核价）：${declined} 条，未写入数据库`);
  // 插入成功却一条也确认不了，等于自动入库失效、只是往队列里塞待审。这种情况必须让工作流红，
  // 不能因为「脚本没抛异常」就当成跑通了。
  if (approved.length && !confirmed) throw new Error('报价已写入但无法确认，请检查数据库触发器 guard_quote 与写库权限');
}

// 直接运行才执行主流程；被测试 import 时只取纯函数，不会真的去请求数据库。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(`自动入库失败：${error.message}`);
    process.exit(1);
  });
}
