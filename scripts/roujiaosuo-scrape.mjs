import { writeFile } from 'node:fs/promises';
// 2026-12-01：采集词/页数/归类统一从 src/catalog.js 派生，不再在本文件重复维护一份。
import { KEYWORDS as ALL_KEYWORDS, PAGE_CAP as CATALOG_PAGE_CAP, classifyTitle } from '../src/catalog.js';

const BASE = 'https://www.roujiaosuo.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
// 2026-11-30：原来只搜四个词，站内真正的大池子没碰过——白条鸡 3771 条 / 白条鸭 1710 条 /
// 三黄鸡 1106 条，而白条鹅只有 86 条、清远鸡 34 条。结果是「鸡鸭的报价样本一直很少」。
//
// 2026-11-30 晚（需求 08–10）：猪、牛、羊、鸽四条线整体缺失，行情总览里「猪·猪肉」「羊·羊肉」
// 「鸽·鸽子」一直没有数据。实测站内货源：白条猪 49 / 排骨 11,300 / 猪手 3,031 /
// 鸽子 54 / 白条羊 73 / 羊腿 1,674 / 羊排 若干 / 牛腩 4,436 / 牛腱 若干。
// 笼统大词「牛肉」(4,207)、「羊肉」(3,789) 不采：标题从「牛肉四分体」到「牛肉馅」跨 32–72 元/kg，
// 混成一个均价没有业务意义，采回来也只能整批丢弃。只采品名明确、同一产品内可比的词。
// 部位词照样采，入库时按标题归到独立部位产品（排骨 / 牛腩 / 羊腿…），不并入白条均价。
// 词表见 src/catalog.js：猪/鸡/鸭/鹅全部常见部位，按肉交所实测货源筛选。
// 大词全量翻页要十几分钟，且后面全是几个月前的旧帖。列表按发布时间倒序，只取前几页即可覆盖当天供货；
// 同一条线索换词再搜到也不会重复入库（id 由原文链接哈希生成）。
const MAX_PAGES = 20;
// 畜类各词的池子大小差很多（牛腩 4,436 条，白条羊只有 73 条），统一 20 页要么白抓要么不够。
// 按「能覆盖近两周供货」定页数：每页 20 条，部位货 4–8 页就有 80–160 条近期样本。
const PAGE_CAP = CATALOG_PAGE_CAP;
// 本机只想验证某几个词时用：RJ_ONLY=牛腩,猪手 RJ_MAX_PAGES=2 node scripts/roujiaosuo-scrape.mjs
// 两个变量都只影响本次运行，云端不设即按上表全量跑。
const ONLY = String(process.env.RJ_ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const HARD_CAP = Number(process.env.RJ_MAX_PAGES) > 0 ? Number(process.env.RJ_MAX_PAGES) : 0;
const pageCap = kw => (HARD_CAP ? Math.min(HARD_CAP, PAGE_CAP[kw] || MAX_PAGES) : PAGE_CAP[kw] || MAX_PAGES);
const KEYWORDS = ONLY.length ? ALL_KEYWORDS.filter(k => ONLY.includes(k)) : ALL_KEYWORDS;
// 2026-12-01：云端定时任务用「只抓列表」模式。
// 入库真正需要的字段——标题、单价、仓库地区、发布日期、原文链接——列表页已全部给出，
// 详情只补联系人/电话/规格/认证等展示信息，不参与 autoConvertible 判定。
// 逐条抓详情曾把云端采集拖到 40+ 分钟仍未进库（67 词 × 每页 20 条 ≈ 5400 条详情），
// 跳过详情后只剩 270 次列表请求，几分钟跑完，当天线索能当天进库。
// 本机想补展示信息时不设这个变量，仍按原样抓详情。
const SKIP_DETAIL = String(process.env.RJ_SKIP_DETAIL || '') === '1';
const dayString = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const TODAY = dayString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => String(s ?? '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();

async function get(url, attempt = 0) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9' }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } catch (e) {
    if (attempt < 2) { await sleep(700 * (attempt + 1)); return get(url, attempt + 1); }
    throw new Error(e.message + (e.cause?.code ? ' (' + e.cause.code + ')' : ''));
  }
}

function parseDateText(text) {
  const s = String(text || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(s)) return s.replaceAll('/', '-');
  const before = new Date();
  const h = s.match(/(\d+)\s*小时前/), d = s.match(/(\d+)\s*天前/), m = s.match(/(\d+)\s*分钟前/);
  if (h) return dayString(new Date(before.getTime() - Number(h[1]) * 3600000));
  if (d) return dayString(new Date(before.getTime() - Number(d[1]) * 86400000));
  if (m) return dayString(before);
  if (/今天/.test(s)) return TODAY;
  if (/昨天/.test(s)) return dayString(new Date(before.getTime() - 86400000));
  return '';
}

function priceInfo(text) {
  const s = String(text || '').replace(/\s+/g, ' ');
  const m = s.match(/(\d+(?:\.\d+)?)\s*[-~至]\s*(\d+(?:\.\d+)?)\s*元\s*\/\s*(公斤|千克|斤|吨|只|羽|个)/)
    || s.match(/(\d+(?:\.\d+)?)\s*元\s*\/\s*(公斤|千克|斤|吨|只|羽|个)/);
  if (!m) return { raw: s.trim(), value: null, unit: '', perJin: null, note: '未标明清晰单价' };
  let low, high, unit;
  if (m[2] && /(公斤|千克|斤|吨|只|羽|个)/.test(m[2] || '')) { unit = m[2]; low = Number(m[1]); high = null; }
  else { unit = m[3] || m[2]; low = Number(m[1]); high = m[2] && !Number.isNaN(Number(m[2])) ? Number(m[2]) : null; }
  const mid = high == null ? low : (low + high) / 2;
  const factor = { '公斤': 0.5, '千克': 0.5, '斤': 1, '吨': 0.0005 }[unit];
  const perJin = factor == null ? null : Math.round(mid * factor * 10000) / 10000;
  return {
    raw: s.trim(), value: mid, unit, perJin,
    low: high == null ? null : low, high,
    note: factor == null ? '按' + unit + '计价，不折算为元/斤' : ''
  };
}

function specWeight(text) {
  const s = String(text || '');
  const patterns = [
    /(\d+(?:\.\d+)?)\s*[-~至]\s*(\d+(?:\.\d+)?)\s*(kg|公斤|斤|g|克)\s*[\/每]\s*(只|羽|个)/i,
    /(\d+(?:\.\d+)?)\s*(kg|公斤|斤|g|克)\s*[\/每]\s*(只|羽|个)/i,
    /(\d+(?:\.\d+)?)\s*[-~至]\s*(\d+(?:\.\d+)?)\s*斤重/,
  ];
  for (const p of patterns) { const m = s.match(p); if (m) return m[0]; }
  return '';
}

function parseList(html, keyword) {
  const out = [];
  const blocks = html.match(/<ul class="meat-list-item fl">([\s\S]*?)<\/ul>/gi) || [];
  for (const block of blocks) {
    const lis = [...block.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m => clean(m[1]));
    if (lis.length < 7) continue;
    const href = block.match(/href="(https:\/\/www\.roujiaosuo\.com\/sell\/show\/\d+\/)"/)?.[1] || '';
    if (!href) continue;
    out.push({
      id: href.match(/show\/(\d+)\//)?.[1] || '',
      url: href, keyword,
      title: lis[0],
      supply_type: lis[1],
      origin: lis[2],
      price_text: lis[3],
      volume_text: lis[4],
      warehouse: lis[5],
      updated_text: lis[6],
      updated_on: parseDateText(lis[6]),
    });
  }
  const pages = Number((html.match(/共\d+条\/(\d+)页/) || [])[1] || 1);
  const total = Number((html.match(/共(\d+)条\//) || [])[1] || out.length);
  return { items: out, pages, total };
}

function parseDetail(html) {
  const text = clean(html);
  const sellerBlock = html.match(/<div class="list-info">([\s\S]*?)<\/div>/i)?.[1] || '';
  const sellerClean = clean(sellerBlock);
  const liText = [...sellerBlock.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(m => clean(m[1]));
  const field = (label) => liText.find(x => x.startsWith(label))?.slice(label.length).trim() || '';
  const price = priceInfo(html.match(/价格：<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
  const volume = clean(html.match(/数量：<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
  const sellerTel = clean(html.match(/id="contact_tel"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
  const contactFromTag = clean(html.match(/联系卖家：([\s\S]*?)<\/span>/i)?.[1] || '');
  const desc = html.match(/<meta name="description" content="([^"]*)"/i)?.[1] || '';
  const shopUrl = html.match(/href="(https:\/\/www\.roujiaosuo\.com\/com\/[a-zA-Z0-9]+)"/)?.[1] || '';
  const frozenHint = /冻|冷冻|速冻/.test(text) || /冻|冷冻|速冻/.test(desc);
  const freshHint = /鲜品|鲜活|活禽/.test(text);
  return {
    contact: field('联系人：') || contactFromTag,
    supplier_region: field('所在地区：'),
    joined_year: field('入驻时间：'),
    certified: field('认证状态：'),
    seller_item_count: field('商品信息：'),
    shop_url: shopUrl,
    phone_masked: sellerTel,
    price_detail: price.raw,
    price_per_jin: price.perJin,
    price_unit: price.unit,
    price_note: price.note,
    volume_detail: volume,
    warehouse_detail: clean(html.match(/仓库位置：([\s\S]*?)<\/span>/i)?.[1] || ''),
    origin_detail: clean(html.match(/产地：<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/i)?.[1] || ''),
    goods_status: clean(html.match(/货物状态：([\s\S]*?)<\/span>/i)?.[1] || ''),
    description: desc,
    spec_weight: specWeight(text + ' ' + desc),
    state_hint: frozenHint ? '冻品线索' : freshHint ? '鲜品线索' : '未标注',
  };
}

// 归类只看标题、不拼搜索词：搜「排骨」会混进龙骨块(5.5 元/kg)、尾骨块(5.8)，
// 与寸排(27.5)差 5 倍，按搜索词兜底会把它们并进排骨均价。判不出就返回空，由导入端丢弃。
// 规则与白名单统一在 src/catalog.js，导出供单元测试直接验证。
export const classify = row => classifyTitle(row?.title);

// 列表请求分批并发：云端到国内站点的 RTT 高，270 页串行要 9 分钟以上。
// 并发度控制在 6，避免把站点打限流；同一批内的请求互不依赖，all/stats 写入是单线程安全的。
const LIST_CONCURRENCY = 6;
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }));
  return out;
}

async function main() {
  const all = new Map();
  const stats = [];
  // 阶段一：每个词先抓第 1 页，拿到总页数与首批线索。
  const first = await mapLimit(KEYWORDS, LIST_CONCURRENCY, async kw => {
    const url = BASE + '/sell/search.php?kw=' + encodeURIComponent(kw);
    try {
      const parsed = parseList(await get(url), kw);
      return { kw, pages: Math.min(parsed.pages || 1, pageCap(kw)), total: parsed.total, items: parsed.items };
    } catch (e) {
      console.error(`[列表] ${kw} 第1页失败: ${e.message}`);
      return { kw, pages: 1, total: 0, items: [] };
    }
  });
  for (const r of first) {
    for (const item of r.items) {
      if (!all.has(item.id)) all.set(item.id, { ...item, keywords: [r.kw] });
      else if (!all.get(item.id).keywords.includes(r.kw)) all.get(item.id).keywords.push(r.kw);
    }
    stats.push({ keyword: r.kw, pages: r.pages, total: r.total });
  }
  // 阶段二：并发抓每个词的第 2..N 页。
  const rest = [];
  first.forEach((r, idx) => { for (let page = 2; page <= r.pages; page++) rest.push({ idx, kw: r.kw, page }); });
  await mapLimit(rest, LIST_CONCURRENCY, async ({ idx, kw, page }) => {
    const url = BASE + '/sell/search.php?kw=' + encodeURIComponent(kw) + '&page=' + page;
    try {
      const parsed = parseList(await get(url), kw);
      for (const item of parsed.items) {
        if (!all.has(item.id)) all.set(item.id, { ...item, keywords: [kw] });
        else if (!all.get(item.id).keywords.includes(kw)) all.get(item.id).keywords.push(kw);
      }
      console.log(`[列表] ${kw} 第${page}/${first[idx].pages}页 -> ${parsed.items.length} 条`);
    } catch (e) { console.error(`[列表] ${kw} 第${page}页失败: ${e.message}`); }
  });
  const rows = [...all.values()];
  console.log(`[汇总] 去重后 ${rows.length} 条，开始抓详情…`);

  let done = 0, failed = 0;
  if (SKIP_DETAIL) {
    // 列表字段已足够入库：import-roujiaosuo-leads.mjs 读 title / price_text / warehouse /
    // updated_text / url / category，详情里的 contact、spec_weight 只是展示补充，缺了写「未公开」。
    // 这里显式把详情字段置空并保持 detail_ok=true，让导入端按列表值走 fallback。
    console.log('[详情] 跳过（RJ_SKIP_DETAIL=1），仅用列表字段入库');
    for (const row of rows) {
      row.detail_ok = true;
      row.skip_detail = true;
    }
  } else {
    for (let i = 0; i < rows.length; i += 3) {
      const batch = rows.slice(i, i + 3);
      await Promise.all(batch.map(async row => {
        try {
          const html = await get(row.url);
          Object.assign(row, parseDetail(html));
          row.detail_ok = true;
        } catch (e) { row.detail_ok = false; row.detail_error = e.message; failed++; }
        done++;
        if (done % 20 === 0) console.log(`[详情] ${done}/${rows.length}（失败 ${failed}）`);
      }));
      await sleep(220);
    }
  }
  for (const row of rows) {
    row.category = classify(row);
    const p = priceInfo(row.detail_ok && row.price_detail ? row.price_detail : row.price_text);
    row.price_raw = p.raw; row.price_value = p.value; row.price_unit_final = p.unit;
    row.price_per_jin = p.perJin; row.price_low = p.low; row.price_high = p.high; row.price_note = p.note;
    row.spec_weight = row.spec_weight || specWeight(row.title + ' ' + row.description);
    row.fetched_at = new Date().toISOString();
  }
  await writeFile(new URL('../data/roujiaosuo-leads.json', import.meta.url), JSON.stringify({ fetched_at: new Date().toISOString(), today: TODAY, stats, rows }, null, 2) + '\n', 'utf8');
  console.log(`[完成] ${rows.length} 条，详情失败 ${failed} 条，已写入 data/roujiaosuo-leads.json`);
  for (const c of KEYWORDS) console.log(`  ${c}: ${rows.filter(r => r.category === c).length} 条`);
}

// 只在直接执行时抓取；被测试 import 归类函数时不联网。
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch(e => { console.error('抓取失败:', e); process.exitCode = 1; });
}
