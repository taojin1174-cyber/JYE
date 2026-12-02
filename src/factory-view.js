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

// ---------- 资源中心（与美而美研发平台同版式）用到的派生口径 ----------
// 表里没有「标准大类」「A/B/C 评级」「完整度」这三列，也不打算加列：
// 它们全部由现有字段推导，数据库结构保持不变，导出的 JSON 仍可原样灌进另一套库。

export const RESOURCE_PAGE_SIZE = 24;

/** 详情弹窗的字段顺序与标签，和参考页一致。表里没有的列不伪造，缺就显示「待补充」。 */
export const RESOURCE_DETAIL_FIELDS = [
  ['region', '地区 / 省份'],
  ['rating', '系统评级'],
  ['quality', '资料完整度'],
  ['missing', '待补充项目'],
  ['category', '标准大类'],
  ['source_sheet', '原始分类'],
  ['products', '主营产品'],
  ['communication', '最新沟通'],
  ['address', '工厂地址'],
  ['contact_name', '联系人'],
  ['contact_phone', '联系电话'],
  ['license', '生产许可证'],
  ['certifications', '体系认证'],
  ['capacity', '月/年产能'],
  ['scale', '工厂规模'],
  ['area', '厂房面积'],
  ['personnel', '人员数量'],
  ['moq', 'MOQ'],
  ['lead_time', '交货周期'],
  ['price_range', '报价区间'],
  ['notes', '备注'],
];

/** 算完整度只看「真能填的原始字段」，派生项（评级、品类、完整度自身）不计入，否则永远虚高。 */
const QUALITY_FIELDS = [
  ['province', '地区 / 省份'],
  ['address', '工厂地址'],
  ['contact_name', '联系人'],
  ['contact_phone', '联系电话'],
  ['products', '主营产品'],
  ['license', '生产许可证'],
  ['certifications', '体系认证'],
  ['capacity', '月/年产能'],
  ['scale', '工厂规模'],
  ['area', '厂房面积'],
  ['personnel', '人员数量'],
  ['moq', 'MOQ'],
  ['lead_time', '交货周期'],
  ['price_range', '报价区间'],
  ['communication', '最新沟通'],
  ['notes', '备注'],
];

/** 评级规则与参考页一致：A＝BRC/FDA/FSSC/SQF 等国际认证；B＝HACCP / ISO22000；C＝其它有效认证。 */
const RATING_A = /(brc|brcgs|fssc|sqf|ifs|fda)/i;
const RATING_B = /(haccp|iso\s*22000|iso22000)/i;

export function factoryRating(row = {}) {
  const cert = String(row.certifications || '');
  if (!cert.trim()) return '';
  if (RATING_A.test(cert)) return 'A';
  if (RATING_B.test(cert)) return 'B';
  return 'C';
}

export function ratingLabel(row = {}) {
  const r = factoryRating(row);
  return r ? `${r}级` : '未评级';
}

/** 代工状态：表里只有 yes / no / pending 三值，未知一律按「待确认」，不猜成可代工。 */
export function factoryOem(row = {}) {
  const v = String(row.oem_status || '').trim().toLowerCase();
  return v === 'yes' ? 'yes' : v === 'no' ? 'no' : 'pending';
}

// 关键词按「先具体、后宽泛」排序：腊肠要先进腊味，不能被「肉制品」抢走。
const CATEGORY_RULES = [
  ['腊味', /腊肠|腊肉|腌腊|腊味|香肠|火腿/],
  ['调理肉制品', /调理|腌制|烤串|肉串|串串|腌制肉/],
  ['肉制品', /肉制品|酱卤|卤味|烧腊|肉干|肉松|肉丸|贡丸|灌肠|培根/],
  ['酱腌菜', /榨菜|泡菜|酱腌|酸菜|腌菜|咸菜/],
  ['面点', /面点|包点|馒头|包子|饺子|馄饨|烧麦|小笼|糕点|烘焙|面包|饼干/],
  ['豆制品', /豆制品|豆腐|腐竹|豆干|豆浆|千张/],
  ['蛋制品', /蛋制品|咸蛋|皮蛋|蛋液|卤蛋|蛋品/],
  ['食用油脂', /食用油|油脂|植物油|猪油|调和油|花生油|菜籽油/],
  ['汤羹', /汤羹|高汤|浓汤|炖汤|汤料/],
  ['速冻食品', /速冻|冷冻/],
  ['预制菜', /预制菜|净菜|料理包|半成品/],
  ['调味品', /调味|酱料|豆瓣|酱油|味精|鸡精/],
  ['乳制品', /乳制品|奶粉|牛奶|酸奶|奶酪|乳业/],
];

export function factoryCategory(row = {}) {
  const text = `${row.products || ''} ${row.certifications || ''} ${row.source_sheet || ''}`;
  for (const [name, re] of CATEGORY_RULES) if (re.test(text)) return name;
  return '未分类';
}

/** 完整度：已填的原始字段占全部字段的百分比，与参考页「完整度 80%」同口径。 */
export function factoryQuality(row = {}) {
  const missing = QUALITY_FIELDS.filter(([k]) => !String(row[k] ?? '').trim()).map(([, label]) => label);
  const filled = QUALITY_FIELDS.length - missing.length;
  return { score: Math.round((filled / QUALITY_FIELDS.length) * 100), missing, filled, total: QUALITY_FIELDS.length };
}

/** 详情弹窗里的「地区 / 省份」：参考页这一格只显示省份；没有省份时退到城市，不留空行。 */
export function factoryRegion(row = {}) {
  return String(row.province || row.city || '').trim();
}

/** 详情弹窗用的键值对，空值直接去掉（参考页同样是 filter 掉空字段再渲染）。 */
export function factoryDetailFields(row = {}) {
  const q = factoryQuality(row);
  const map = {
    region: factoryRegion(row),
    rating: ratingLabel(row),
    quality: `${q.score}%`,
    missing: q.missing.length ? q.missing.join('、') : '无',
    category: factoryCategory(row),
    source_sheet: row.source_sheet,
    products: row.products,
    communication: row.communication,
    address: row.address,
    contact_name: row.contact_name,
    contact_phone: row.contact_phone,
    license: row.license,
    certifications: row.certifications,
    capacity: row.capacity,
    scale: row.scale,
    area: row.area,
    personnel: row.personnel,
    moq: row.moq,
    lead_time: row.lead_time,
    price_range: row.price_range,
    notes: row.notes,
  };
  return RESOURCE_DETAIL_FIELDS.map(([key, label]) => [label, map[key]]).filter(([, v]) => String(v ?? '').trim());
}

/** 资源中心的六项筛选：关键词、标准大类、省份、城市（省份|城市）、评级、代工状态。 */
export function filterResourceRows(rows = [], { keyword = '', category = '', province = '', city = '', rating = '', oem = '' } = {}) {
  const kw = String(keyword).trim().toLowerCase();
  const [cityProvince, cityName] = String(city || '').split('|');
  return rows.filter((r) => {
    if (province && String(r.province || '').trim() !== province) return false;
    if (cityProvince && String(r.province || '').trim() !== cityProvince) return false;
    if (cityName && String(r.city || '').trim() !== cityName) return false;
    if (category && factoryCategory(r) !== category) return false;
    if (rating && (factoryRating(r) || 'unrated') !== rating) return false;
    if (oem && factoryOem(r) !== oem) return false;
    if (kw && !factoryHaystack(r).includes(kw)) return false;
    return true;
  });
}

/** 下拉选项的候选值与条数，带 count 提示，常用项排前面。 */
export function resourceFacets(rows = []) {
  const countBy = (pick) => {
    const map = new Map();
    for (const r of rows) {
      const v = String(pick(r) || '').trim();
      if (v) map.set(v, (map.get(v) || 0) + 1);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
      .map(([name, count]) => ({ name, count }));
  };
  const cities = new Map();
  for (const r of rows) {
    const p = String(r.province || '').trim();
    const c = String(r.city || '').trim();
    if (!p || !c) continue;
    const key = `${p}|${c}`;
    cities.set(key, (cities.get(key) || 0) + 1);
  }
  return {
    categories: countBy(factoryCategory),
    provinces: countBy((r) => r.province),
    cities: [...cities.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count })),
  };
}

export function paginateRows(rows = [], page = 1, size = RESOURCE_PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Number(page) || 1), pageCount);
  return { page: current, pageCount, rows: rows.slice((current - 1) * size, current * size) };
}

/** 统计卡：工厂资料 / A 级工厂 / 明确可代工 / 当前结果，与参考页四格一致。 */
export function resourceStats(rows = [], matching = 0) {
  return {
    total: rows.length,
    gradeA: rows.filter((r) => factoryRating(r) === 'A').length,
    oem: rows.filter((r) => factoryOem(r) === 'yes').length,
    matching,
  };
}
