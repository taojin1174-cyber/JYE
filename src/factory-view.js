// 工厂资源的展示派生（纯函数，无 DOM、无网络）。
// 字段名与 factory_resources 表一列不差：这里只决定「怎么显示」，不改数据结构。
// 之所以单独成文件：资源中心要与另一个网站的工厂库共用同一套口径，
// 判断「缺哪些字段」「来源属于哪类」的规则必须只有一份，避免两边各写一套。

export const FACTORY_FIELDS = [
  ['name', '名称'],
  ['province', '省'],
  ['city', '市'],
  ['address', '地址'],
  ['credit_code', '信用代码'],
  ['contact_name', '联系人'],
  ['contact_phone', '电话'],
  ['products', '产品'],
  ['certifications', '认证'],
  ['capacity', '产能'],
];

// 真正影响「能不能拿来用」的缺口：省份、地址、产品。联系人缺了还能查，缺这三项基本用不上。
export const KEY_FIELDS = ['province', 'address', 'products'];

export function factoryMissing(row = {}) {
  return KEY_FIELDS.filter((f) => !String(row[f] ?? '').trim());
}

export function isFactoryComplete(row = {}) {
  return factoryMissing(row).length === 0;
}

/** 来源分三类：政府公示 / 行业名录 / 企业官网。页面按这个给不同的说明，不给颜色花活。 */
export function factorySourceKind(url = '') {
  let host = '';
  try { host = new URL(String(url)).hostname.toLowerCase().replace(/^www\./, ''); } catch { return 'unknown'; }
  if (host === 'gov.cn' || host.endsWith('.gov.cn')) return 'gov';
  if (['foodtalks.cn', '21food.cn', 'foodmate.net', 'cnfood.com'].some((d) => host === d || host.endsWith(`.${d}`))) return 'directory';
  return 'official';
}

export const SOURCE_LABEL = { gov: '政府公示', directory: '行业名录', official: '企业官网', unknown: '未提供来源' };

export function factoryStats(rows = []) {
  const total = rows.length;
  const unverified = rows.filter((r) => r.verify_status === 'unverified').length;
  const incomplete = rows.filter((r) => !isFactoryComplete(r)).length;
  const provinces = new Set(rows.map((r) => String(r.province || '').trim()).filter(Boolean));
  const web = rows.filter((r) => r.data_origin === 'web').length;
  return { total, unverified, incomplete, provinces: provinces.size, web };
}

/** 搜索覆盖名称、产品、地区、联系人：日常找人就是按这几样找。 */
export function factoryHaystack(row = {}) {
  return [row.name, row.province, row.city, row.address, row.products, row.certifications, row.contact_name, row.credit_code]
    .map((v) => String(v ?? '')).join(' ').toLowerCase();
}

export function filterFactories(rows = [], { keyword = '', province = '', category = '', onlyIncomplete = false } = {}) {
  const kw = String(keyword).trim().toLowerCase();
  return rows.filter((r) => {
    if (province && String(r.province || '') !== province) return false;
    if (category && !String(r.products || '').includes(category)) return false;
    if (onlyIncomplete && isFactoryComplete(r)) return false;
    if (kw && !factoryHaystack(r).includes(kw)) return false;
    return true;
  });
}

/** 省份列表按出现次数降序，常用省排前面，不用每次滚到底。 */
export function provincesOf(rows = []) {
  const count = new Map();
  for (const r of rows) {
    const p = String(r.province || '').trim();
    if (p) count.set(p, (count.get(p) || 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')).map(([name, n]) => ({ name, n }));
}

/** 最近一次采集时间：优先取批次，其次取工厂的 collected_at。 */
export function lastCollectedAt({ batches = [], factories = [] } = {}) {
  const times = [
    ...batches.map((b) => b.created_at),
    ...factories.map((f) => f.collected_at),
  ].filter((t) => t && !Number.isNaN(Date.parse(t))).map((t) => Date.parse(t));
  return times.length ? new Date(Math.max(...times)).toISOString() : '';
}
