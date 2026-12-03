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

// 标准大类 = 参考页固定的 14 类（2026-12-02 用户指定：类别照它的下拉来）。
// 下拉里的顺序就是这个顺序，不按条数重排——两边页面看起来才会是同一套分类。
export const FACTORY_CATEGORIES = [
  '腊味', '饺子', '包点', '面点', '调理肉制品', '肉制品', '豆制品',
  '预制菜', '水产制品', '蛋制品', '烘焙糕点', '火锅食材', '调味品', '其他',
];

// 匹配顺序按「先具体、后宽泛」：腊肠必须先进腊味，不能被肉制品抢走；
// 水饺先进饺子，不能被面点抢走；鱼丸进水产制品，不能被肉丸那条抢走。
const CATEGORY_RULES = [
  ['腊味', /腊肠|腊肉|腊味|腌腊|香肠|火腿(?!肠)|咸肉|板鸭|酱板鸭/],
  ['饺子', /饺子|水饺|蒸饺|煎饺|锅贴|馄饨|云吞|抄手/],
  ['包点', /包子|包点|馒头|花卷|烧麦|烧卖|小笼|叉烧包|奶黄包|豆沙包|发糕|银丝卷/],
  ['火锅食材', /火锅|毛肚|黄喉|鸭肠|鹅肠|涮品/],
  ['水产制品', /水产|鱼|虾|蟹|贝|海参|鱿鱼|紫菜|海带|鱼糜|鱼丸|鱼豆腐/],
  ['蛋制品', /蛋制品|咸蛋|咸鸭蛋|皮蛋|蛋液|卤蛋|蛋品|蛋黄|蛋白液|鸭蛋|鸡蛋|鹅蛋|鹌鹑蛋|蛋类/],
  ['豆制品', /豆制品|豆腐|腐竹|豆干|豆浆|千张|豆皮|素鸡|油豆腐/],
  ['烘焙糕点', /烘焙|糕点|面包|饼干|蛋糕|月饼|桃酥|西点|吐司|酥饼/],
  ['面点', /面点|米面|面粉|挂面|面条|米粉|米线|粉丝|河粉|年糕|馍|粮食加工/],
  ['调理肉制品', /调理|腌制|烤串|肉串|串串|裹粉|上浆|奥尔良/],
  ['肉制品', /肉制品|酱卤|卤味|烧腊|肉干|肉松|肉丸|贡丸|灌肠|培根|熏煮|酱肉|肘花|火腿肠/],
  ['预制菜', /预制菜|净菜|料理包|半成品|方便菜|即食菜|菜肴制品/],
  ['调味品', /调味|酱料|豆瓣|酱油|味精|鸡精|食醋|香辛料|底料|汤料/],
];

// 官方 SC 名单带出来的记录，products 以「类名｜明细」开头（例：腊味｜腌腊肉制品：腊肠）。
// 这是按许可证编号判定的，比关键词可靠，所以优先采信；普通记录不含"｜"，走下面的规则。
const OFFICIAL_CATEGORY = /^([^｜|]{2,6})[｜|]/;

export function factoryCategory(row = {}) {
  const raw = String(row.products || '');
  const marked = OFFICIAL_CATEGORY.exec(raw);
  if (marked && FACTORY_CATEGORIES.includes(marked[1]) && marked[1] !== '其他') return marked[1];
  const text = `${raw} ${row.name || ''} ${row.source_sheet || ''}`;
  for (const [name, re] of CATEGORY_RULES) if (re.test(text)) return name;
  return '其他';
}

// ---------- 工厂类型：食品工厂 / 包材工厂（2026-12-03 用户要求两个入口） ----------
// 表上只加一列 factory_kind（food / packaging，默认 food），不拆两张表：
// 两边的字段高度重合（名称、地区、地址、联系人、电话、认证、产能、MOQ），
// 拆表会让"找一家供应商"变成跨表联合查询，得不偿失。品类清单各自独立。
export const FACTORY_KINDS = [
  { key: 'food', label: '食品工厂' },
  { key: 'packaging', label: '包材工厂' },
];

/** 老数据没有这一列时一律当食品厂，不让历史记录从界面上消失。 */
/**
 * 工厂类型。优先用数据库列；列还没上线时（迁移未执行）回退看产品名前缀——
 * 采集器给包材写的 products 一定是「包材品类｜明细」，食品写的是「腊味｜明细」，
 * 两套品类没有交集，所以这个回退不会把食品误判成包材。
 */
export function factoryKind(row = {}) {
  const explicit = String(row.factory_kind || '').trim().toLowerCase();
  if (explicit === 'packaging' || explicit === 'food') return explicit;
  const prefix = /^([^｜|]{1,8})[｜|]/.exec(String(row.products || ''));
  // 「其他」两套品类都有，靠它分辨会把食品误判成包材，所以这里必须排除。
  if (!prefix || prefix[1] === '其他') return 'food';
  return PACKAGING_CATEGORIES.includes(prefix[1]) ? 'packaging' : 'food';
}

// 包材按"采购时怎么叫"分类，不按行业统计口径分：买东西的人找的是纸箱、彩盒、卷膜，不是"纸和纸板容器制造业"。
export const PACKAGING_CATEGORIES = [
  '纸箱', '彩盒', '软包装', '塑料瓶罐', '玻璃瓶罐', '金属罐',
  '标签', '吸塑内托', '泡沫缓冲', '收缩膜', '胶带', '纸袋', '其他',
];

// 同样是"先具体后宽泛"：软包装要先于塑料瓶罐（复合卷膜常被写成"塑料包装"）；
// 彩盒要先于纸箱（卡盒厂也接外箱）；标签先于其他（不干胶常含"塑料"）。
const PACKAGING_RULES = [
  ['软包装', /复合袋|卷膜|软包|自立袋|三边封|四边封|八边封|中封|铝箔袋|镀铝|蒸煮袋|真空袋|包装膜|复合膜|塑塑|纸塑|封口膜|盖膜|肠衣膜/],
  ['标签', /标签|不干胶|贴纸|标贴|商标|吊牌|套标|热缩标/],
  ['彩盒', /彩盒|卡盒|纸盒|礼盒|精装盒|手工盒|天地盖|坑盒|展示盒|抽屉盒|书型盒/],
  ['纸箱', /纸箱|瓦楞|外箱|carton|纸板|蜂窝纸|重型包装|周转箱/],
  ['吸塑内托', /吸塑|泡壳|内托|塑料托盘|植绒|折边|吸塑盒|托盒/],
  ['泡沫缓冲', /泡沫|eps|epe|珍珠棉|缓冲|发泡|气柱|气泡袋/],
  ['收缩膜', /收缩膜|缠绕膜|pe膜|保鲜膜|拉伸膜|热收缩|打包膜/],
  ['胶带', /胶带|封箱|打包带|捆扎|bopp/],
  ['玻璃瓶罐', /玻璃瓶|玻璃罐|玻璃|晶白料|钠钙/],
  ['金属罐', /马口铁|铁罐|金属罐|铝罐|易拉罐|三片罐|两片罐|铝盒|铝箔餐盒|金属盖|皇冠盖/],
  ['塑料瓶罐', /pet|塑料瓶|塑瓶|瓶坯|hdpe|pp瓶|塑料罐|塑料桶|吹瓶|注塑|中空/],
  ['纸袋', /纸袋|手提袋|淋膜袋|牛皮纸袋|食品纸袋|方底袋|尖底袋/],
];

export function packagingCategory(row = {}) {
  const raw = String(row.products || '');
  const marked = OFFICIAL_CATEGORY.exec(raw);
  if (marked && PACKAGING_CATEGORIES.includes(marked[1]) && marked[1] !== '其他') return marked[1];
  const text = `${raw} ${row.name || ''} ${row.source_sheet || ''}`;
  for (const [name, re] of PACKAGING_RULES) if (re.test(text)) return name;
  return '其他';
}

/** 一套接口两套品类：页面只认 kind，不关心底下是哪张规则表。 */
export function categoriesOf(kind = 'food') {
  return kind === 'packaging' ? PACKAGING_CATEGORIES : FACTORY_CATEGORIES;
}

export function categoryOf(kind, row = {}) {
  return kind === 'packaging' ? packagingCategory(row) : factoryCategory(row);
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
export function factoryDetailFields(row = {}, kind = factoryKind(row)) {
  const q = factoryQuality(row);
  const map = {
    region: factoryRegion(row),
    rating: ratingLabel(row),
    quality: `${q.score}%`,
    missing: q.missing.length ? q.missing.join('、') : '无',
    category: categoryOf(kind, row),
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

/**
 * 省份只比到「省级」为止：「广东」「广东省」是同一个地区。
 * 数据来自各省公示，有的写全称有的写简称，不归一化就会在下拉里出现两个广东，
 * 而且选中其中一个会漏掉另一种写法的全部记录。
 */
export function provinceKey(value = '') {
  return String(value).trim()
    .replace(/(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/, '')
    .trim();
}

/**
 * 城市去掉尾缀「市」：广东存「东莞」、贵州存「贵阳市」，不归一化的话同一座城市会占两个选项，
 * 选中其中一个就把另一半记录筛掉了。只处理 3 字以上，「沙市」这类本身以市结尾的地名不动。
 */
export function cityKey(value = '') {
  const v = String(value).trim();
  return v.length > 2 ? v.replace(/市$/, '').trim() : v;
}

/** 资源中心的六项筛选：关键词、标准大类、省份、城市（省份|城市）、评级、代工状态。 */
export function filterResourceRows(rows = [], { keyword = '', category = '', province = '', city = '', rating = '', oem = '', kind = '' } = {}) {
  const kw = String(keyword).trim().toLowerCase();
  const [cityProvince, cityName] = String(city || '').split('|');
  const wantedProvince = provinceKey(province);
  const wantedCityProvince = provinceKey(cityProvince);
  return rows.filter((r) => {
    if (kind && factoryKind(r) !== kind) return false;
    if (wantedProvince && provinceKey(r.province) !== wantedProvince) return false;
    // 城市本身带省份（省份|城市），两条条件必须同时成立，避免只按市名跨省误命中。
    if (wantedCityProvince && provinceKey(r.province) !== wantedCityProvince) return false;
    if (cityName && cityKey(r.city) !== cityKey(cityName)) return false;
    if (category && categoryOf(kind || factoryKind(r), r) !== category) return false;
    if (rating && (factoryRating(r) || 'unrated') !== rating) return false;
    if (oem && factoryOem(r) !== oem) return false;
    if (kw && !factoryHaystack(r).includes(kw)) return false;
    return true;
  });
}

/** 下拉选项的候选值与条数，带 count 提示，常用项排前面。 */
export function resourceFacets(rows = [], kind = 'food') {
  const list = categoriesOf(kind);
  // 城市键统一用归一化省份：「广东|广州」与「广东省|广州」合成同一条，避免下拉里重复。
  const cities = new Map();
  for (const r of rows) {
    const p = provinceKey(r.province);
    const c = cityKey(r.city);
    if (!p || !c) continue;
    const key = `${p}|${c}`;
    cities.set(key, (cities.get(key) || 0) + 1);
  }
  const provinceMap = new Map();
  for (const r of rows) {
    const key = provinceKey(r.province);
    if (!key) continue;
    provinceMap.set(key, (provinceMap.get(key) || 0) + 1);
  }
  return {
    // 固定品类全部列出（顺序同参考页），条数为 0 的照样在列表里，筛选时不会“用着用着选项消失”。
    categories: list.map((name) => ({ name, count: rows.filter((r) => categoryOf(kind, r) === name).length })),
    provinces: [...provinceMap.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
      .map(([name, count]) => ({ name, count })),
    cities: [...cities.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')).map(([value, count]) => ({ value, count })),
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

/** 两个切换按钮上的条数。切到另一边也能立刻看到那边有多少家，不用点进去才发现是空的。 */
export function kindCounts(rows = []) {
  const out = { food: 0, packaging: 0 };
  for (const r of rows) out[factoryKind(r)] += 1;
  return out;
}
