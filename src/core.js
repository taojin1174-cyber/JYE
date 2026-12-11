export const provinces = ['北京','天津','河北','山西','内蒙古','辽宁','吉林','黑龙江','上海','江苏','浙江','安徽','福建','江西','山东','河南','湖北','湖南','广东','广西','海南','重庆','四川','贵州','云南','西藏','陕西','甘肃','青海','宁夏','新疆','台湾','香港','澳门'];
export const bases = { factory: '出厂 · 含税 · 不含运', delivered: '到货 · 含税', untaxed: '出厂 · 未税 · 不含运' };
// 2026-12-02（1202-03）：不再有「待确认」这个人工队列；pending 只作为系统核价的瞬时状态。
export const statuses = { approved: '已入库', pending: '系统核价中', rejected: '未采用' };
export function dayString(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit' }).format(date);
}
// 日期偏移使用中午，避免 UTC 切日。所有行情日期均为北京时间自然日。
export function shiftDay(day, delta) { return dayString(new Date(Date.parse(day + 'T12:00:00+08:00') + delta * 86400000)); }
// 有效期按整月计：报价日 + N 个月。目标月没有该日时对齐到当月最后一天（1/31 + 1 月 = 2/28 或 2/29）。
export function addMonths(day, months) {
  const [y, m, d] = String(day || '').split('-').map(Number);
  if (!y || !m || !d) throw new Error('有效期需要合法的报价日期');
  const total = y * 12 + (m - 1) + Number(months);
  const year = Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}
// 报价日到某到期日之间是否为整月（1–3 个月）。用于编辑旧报价时判断能否回显为月数。
export function monthsBetween(day, until) {
  for (const n of [1, 2, 3]) if (addMonths(day, n) === until) return n;
  return 0;
}
export function normalizePrice(price, unit) {
  const n = Number(price);
  if (!Number.isFinite(n) || n <= 0) throw new Error('价格须大于 0');
  if (!['kg','jin','ton'].includes(unit)) throw new Error('不支持的计价单位');
  return Math.round(n * ({ kg:1, jin:2, ton:0.001 }[unit]) * 10000) / 10000;
}
// 运费可按斤/吨报价，入库前统一折算成元/kg；留空表示未填。
export function normalizeFreight(value, unit = 'kg') {
 if (value === '' || value == null) return null;
 const n = Number(value);
 if (!Number.isFinite(n) || n < 0) throw new Error('运费不能为负数');
 if (!['kg','jin','ton'].includes(unit)) throw new Error('不支持的运费计价单位');
 return Math.round(n * ({ kg:1, jin:2, ton:0.001 }[unit]) * 10000) / 10000;
}
export const money = value => value == null ? '—' : Number(value).toFixed(2);
// 2026-12-02 用户要求：全站单价统一按「元/市斤」录入与展示。
// 存储层和统计层仍然是元/kg —— 历史报价、自动采集护栏、第三方行情都是元/kg，
// 改库会让老数据口径断层，所以只在「录入」和「展示」两端换算：1 市斤 = 0.5 kg。
export const UNIT_LABEL = '元/市斤';
export const UNIT_SHORT = '元/斤';
// kg 价 → 斤价（展示用）；保留四位小数再四舍五入到两位，避免 5.5 → 2.75 → 2.8 的连环误差。
export const jin = value => {
 if (value == null || value === '') return null;
 const n = Number(value);
 return Number.isFinite(n) ? Math.round(n / 2 * 10000) / 10000 : null;
};
// 展示用：把库里的元/kg 直接渲染成元/市斤的数字。
export const moneyJin = value => money(jin(value));
// 线索「标价原文」是自由文本，单位混杂（元/公斤、元/斤、元/吨、元/只）。
// 排序前统一折算成元/kg：按斤 ×2、按吨 ÷1000，区间价取中值；
// 按只/羽计价（苗价）与重量单位不可比，返回 null，排序时沉底。
export function leadPriceKg(text) {
  const s = String(text || '');
  if (!s.trim()) return null;
  if ((s.match(/元/g)||[]).length!==1) return null;
  // 只认紧贴「元」的那段数字，避免把标题里的年份、规格数字当价格。
  const m = s.match(/(?<![\d.,])([+-]?\s*\d+(?:\.\d+)?)(?:\s*[-~至到]\s*(\d+(?:\.\d+)?))?\s*元\s*\/\s*(公斤|千克|kg|斤|吨)(?![a-z])/i);
  if (!m) return null;
  const low = Number(m[1]), high = m[2] ? Number(m[2]) : low;
  if (!Number.isFinite(low) || low <= 0 || !Number.isFinite(high) || high < low) return null;
  const raw = (low + high) / 2;
  const value = Math.round(raw * 10000) / 10000;
  if (m[3]==='斤') return Math.round(value * 2 * 10000) / 10000;
  if (m[3]==='吨') return Math.round(value / 1000 * 10000) / 10000;
  return value;
}
export function matchesLeadCategory(lead,category) {
  return !category || lead.category===category || String(lead.title||'').includes(category);
}
export function isValidQuote(q, day = dayString()) {
  return !q.deleted_at && q.status === 'approved' && q.quoted_on <= day && q.valid_until >= day && Number.isFinite(Number(q.price)) && Number(q.price) > 0;
}
// 未核实规格不能被当成同一个可比规格；仅排除统计，不删除报价。
export function hasComparableSpec(product) {
  return Boolean(product?.spec?.trim()) && !/待核实|待确认|待填写|未填|未注明|未知/.test(product.spec);
}
export function latestQuotes(quotes, {day = dayString(), days = 7, productId = '', category = '', products = [], province = '', basis = 'factory', source = '', includeUnconfirmedSpecs = false} = {}) {
  const start = days > 0 ? shiftDay(day, -(days - 1)) : '';
  const bySupplier = new Map();
  for (const q of quotes) {
    if (!isValidQuote(q, day) || (start && q.quoted_on < start)) continue;
    const definition=products.find(p=>p.id===q.product_id);
    if (products.length && (!definition || (!includeUnconfirmedSpecs && !hasComparableSpec(definition)))) continue;
    if (productId && q.product_id !== productId) continue;
    if (category && products.find(p => p.id === q.product_id)?.category !== category) continue;
    if (province && q.province !== province) continue;
    if (basis && q.basis !== basis) continue;
    if (source && q.source !== source) continue;
    const key = [q.product_id, q.supplier.trim().toLowerCase(), q.province, q.basis].join('|');
    const old = bySupplier.get(key);
    if (!old || q.quoted_on > old.quoted_on || (q.quoted_on === old.quoted_on && Date.parse(q.created_at) > Date.parse(old.created_at))) bySupplier.set(key, q);
  }
  return [...bySupplier.values()];
}
export function summarize(quotes) {
  if (!quotes.length) return { count:0, average:null, median:null, min:null, max:null, provinceCount:0, sparse:true };
  const values = quotes.map(q => Number(q.price)).sort((a,b) => a-b);
  const n = values.length;
  const provinceCount = new Set(quotes.map(q => q.province)).size;
  return { count:n, average:values.reduce((a,b) => a+b,0)/n, median:n%2 ? values[(n-1)/2] : (values[n/2-1]+values[n/2])/2, min:values[0], max:values[n-1], provinceCount, sparse:n<5 || provinceCount<3 };
}
export function trend(quotes, options, count = 7) {
  const end = options.day || dayString();
  return Array.from({length:count}, (_,i) => {
    const day = shiftDay(end, i-count+1);
    return { day, ...summarize(latestQuotes(quotes, {...options, day})) };
  });
}
export function validateQuote(q, products, today = dayString()) {
  if (!products.some(p => p.id === q.product_id)) throw new Error('请选择产品');
  if (!q.supplier?.trim()) throw new Error('请填写供应商或市场名称');
  if (!provinces.includes(q.province)) throw new Error('请选择省份');
  if (!bases[q.basis]) throw new Error('请选择价格口径');
  if (!['manual','engine'].includes(q.source)) throw new Error('来源类型无效');
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && dayString(new Date(value+'T12:00:00+08:00')) === value;
  if (!validDate(q.quoted_on) || q.quoted_on > today) throw new Error('请填写有效报价日，且不能晚于今天');
  if (!validDate(q.valid_until) || q.valid_until < q.quoted_on) throw new Error('有效期须为有效日期，且不能早于报价日');
  if (!Number.isFinite(Number(q.price)) || Number(q.price) <= 0) throw new Error('价格须大于 0');
  if (q.source_url && !/^https?:\/\//i.test(q.source_url)) throw new Error('来源链接须以 https:// 或 http:// 开头');
  if (q.freight != null && (!Number.isFinite(Number(q.freight)) || Number(q.freight)<0)) throw new Error('运费不能为负数');
  return q;
}
export function csvCell(value) {
  let s = String(value ?? '');
  if (/^[\s]*[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"','""') + '"';
}
