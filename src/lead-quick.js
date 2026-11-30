// 「核实入库」一键确认：把采集线索里已有的公开事实直接组装成一条完整报价。
// 原则：只带入原文事实；系统补全的部分（规格归类、计价口径、有效期、报价日）
// 一律写进备注并在确认卡上标出来，入库后仍可在报价详情里改，不静默编造。
import { dayString, addMonths, provinces, bases, normalizePrice } from './core.js';

const FROZEN = {
  '清远鸡': { id: 'frozen-qingyuan-chicken', category: '鸡', name: '清远鸡' },
  '白条鹅': { id: 'frozen-white-goose', category: '鹅', name: '白条鹅' },
  '清远麻鸡': { id: 'frozen-qingyuan-ma-chicken', category: '鸡', name: '清远麻鸡' },
  '鸽子': { id: 'frozen-pigeon', category: '鸽', name: '鸽子' },
};
// 2026-11-28 用户反馈：采购比价里筛选「鹅」，产品名却显示「其他冻品」，而且鸭 / 鸡 / 牛的
// 报价都被并进了同一条产品。根因是旧兜底把产品 id 写死成 'frozen-other'，品类只能由第一条
// 入库报价锁定，后面别的品类全都复用这条记录。现在按品类解析成规范产品，兜底 id 带品类后缀，
// 只在真的判断不出品类时才落到「其他冻品」。
// 命名跟产品库现有习惯一致：禽类白条整只叫「白条X」，畜类叫「X肉」。
const SPECIES_ORDER = ['鸽', '鹅', '鸭', '鸡', '猪', '羊', '牛'];
const SPECIES_NAME = { 鸽: '鸽子', 鹅: '白条鹅', 鸭: '白条鸭', 鸡: '白条鸡', 猪: '猪肉', 羊: '羊肉', 牛: '牛肉' };
const SPECIES_ID = { 鸽: 'frozen-pigeon', 鹅: 'frozen-white-goose', 鸭: 'frozen-white-duck', 鸡: 'frozen-white-chicken', 猪: 'frozen-white-pig', 羊: 'frozen-white-lamb', 牛: 'frozen-white-beef' };
// 整只鸡的品种分流。顺序有意义：先「清远麻鸡」再「清远鸡」，避免短词先命中。
const BREED = [
  { re: /清远麻鸡/, id: 'frozen-qingyuan-ma-chicken', category: '鸡', name: '清远麻鸡' },
  { re: /清远鸡/, id: 'frozen-qingyuan-chicken', category: '鸡', name: '清远鸡' },
  { re: /三黄鸡/, id: 'frozen-sanhuang-chicken', category: '鸡', name: '三黄鸡' },
];
const speciesOf = text => SPECIES_ORDER.find(s => String(text || '').includes(s)) || '';
// 2026-11-30：整只胴体本身就是可比规格（同一产品线内都是整只，单只重量属于细节）。
// 原来写「规格待核实」，hasComparableSpec() 判为不可比 → 入库了也不进均价，
// 白条鹅 89 条入库却统计为 0 就是这个原因。重量差异写进备注，不占规格字段。
const SPEC = '白条整只';
const SPEC_PART = '部位 · 规格待核实';
// 2026-11-29 用户要求：白条类（白条鸡 / 白条鸭 / 白条鹅 / 白条猪等）采集到就直接入库，
// 不必逐条人工确认。这里只放宽「要不要人点确认」，不放宽数据前提——单价必须能折成元/kg、
// 地区必须能落到省份，否则写不进 quotes（price/province 非空且有取值范围），
// 强行入库只会得到一条算不进均价的脏记录。
export const AUTO_VALID_MONTHS = 1;
const WHITE_STRIP = /白条/;
// 不是整只白条胴体的情形：部位（掌翅腿爪等）、蛋苗活禽、设备与服务、熟食与切割品。
// 这些标题里即便带「白条」或品类字段被判成白条，也不该自动进均价——按只 / 按件的价折算不了元/kg。
const NON_CARCASS = /掌|翅|腿|爪|头|脖|肝|肠|胗|心|骨|血|架|碎|羽绒|蛋|苗|活禽|毛(鸡|鸭|鹅)|设备|机械|分选|检测|胸|块|丁|丝|片|分割|熟食|烧鸡|烤鸡|卤|熏|炸|扒|酱|盐焗|白切|肉条/;
// 2026-11-30：鸡的供货标题普遍写品种名（「清远鸡」「二级三黄鸡」「黄油鸡」）而不写「白条」，
// 鹅则直接写「白条鹅」。结果是同规模线索里鹅自动入库 89 条、鸡 0 条——鸡的 41 条整只胴体
// 全被「必须含白条二字」卡住。整只品种名与「白条」是同一件事，等价对待。
const WHOLE_BIRD = /清远麻鸡|清远鸡|三黄鸡|黄油鸡|文昌鸡|麻黄鸡|麻鸡|土鸡|草鸡|柴鸡|童子鸡|老母鸡|母鸡|公鸡|走地鸡|散养鸡|白羽鸡|整鸡|鸽子|乳鸽|整鸽/;

// 2026-11-30 晚（需求 08–10）：部位货过去一律挡在自动入库之外，理由是「按只 / 按件折算不了元/kg」。
// 但猪牛羊部位货本来就按公斤标价，标题也已明确到部位；挡掉的结果是排骨、猪手、牛腩
// 三条线在行情总览里长期没有数据。改为：按部位独立建产品、独立算均价，不并入白条。
// 不并价的理由有实测支撑——搜「排骨」出来的龙骨块 5.5 元/kg、尾骨块 5.8，而寸排 27.5，差 5 倍。
// spec 直接写部位名（「排骨」「牛腩」），既让 hasComparableSpec 通过，也让 parts.js 的 partOf 认得。
export const PART_PRODUCT = {
  '排骨': { id: 'frozen-pig-ribs', category: '猪', name: '猪排骨', part: '排骨', re: /排骨|肋排|寸排|前排/ },
  '猪手': { id: 'frozen-pig-trotter', category: '猪', name: '猪蹄', part: '蹄', re: /猪手|猪蹄|猪脚/ },
  '牛腩': { id: 'frozen-beef-brisket', category: '牛', name: '牛腩', part: '牛腩', re: /牛腩/ },
  '牛腱': { id: 'frozen-beef-shank', category: '牛', name: '牛腱子', part: '腱子', re: /牛腱|腱子/ },
  '羊腿': { id: 'frozen-lamb-leg', category: '羊', name: '羊腿', part: '腿', re: /羊腿|羊后腿|羊前腿/ },
  '羊排': { id: 'frozen-lamb-rack', category: '羊', name: '羊排', part: '排', re: /羊排|羊肋排/ },
};

// 线索属于哪个部位产品。先认采集端写进「品类」的品名（最可信），再退回标题正则。
// 注意：线索的 category 字段存的是动物（猪 / 牛 / 羊），不是品名，所以不能拿它直接查表。
export function leadPartCategory(lead) {
  const label = pick(lead?.details || '', '品类').replace(/（[^）]*）$/, '');
  if (PART_PRODUCT[label]) return label;
  const title = String(lead?.title || '');
  for (const key of Object.keys(PART_PRODUCT)) if (PART_PRODUCT[key].re.test(title)) return key;
  return '';
}
const pick = (details, key) => {
  const m = String(details || '').match(new RegExp(`${key}：([^；。]*)[；。]`));
  return m ? m[1].trim() : '';
};

// 是否整只胴体线索：标题写着「白条」或整只品种名，且标题本身不是部位、蛋苗、熟食或设备服务。
// 设备、检测服务由采集端大多已过滤，这里再判一次，避免「白条鸭分级分选机」被当成胴体入库。
export function isWhiteStripLead(lead) {
  const title = String(lead?.title || '');
  const details = String(lead?.details || '');
  if (NON_CARCASS.test(title)) return false;
  if (WHITE_STRIP.test(title) || WHITE_STRIP.test(pick(details, '品类'))) return true;
  return WHOLE_BIRD.test(title);
}

// 自动入库的可判条件：供货线索 + 白条 + 单一单价 + 地区可落省份 + 有原文链接。
// 2026-11-30：站内搜索按相关度排、不按时间，扩词后第 8 页还能翻到 8 月的帖。
// 旧帖原样当「今天报价」入库会把均价拉回几个月前，超过两周就不再自动入库，留给人工判断。
export const STALE_DAYS = 14;
export function staleDaysOf(lead, today = dayString()) {
  const date = String(lead?.published_on || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const days = Math.round((Date.parse(`${today}T12:00:00+08:00`) - Date.parse(`${date}T12:00:00+08:00`)) / 86400000);
  return Number.isFinite(days) ? days : null;
}
export function autoConvertible(lead, today = dayString()) {
  if (!lead) return { ok: false, reason: '线索不存在' };
  if (lead.kind !== 'supply') return { ok: false, reason: '不是供货线索' };
  // 整只胴体与明确部位都放行；部位单独成产品，不与白条混算均价。
  if (!isWhiteStripLead(lead) && !leadPartCategory(lead)) {
    return { ok: false, reason: '不是整只胴体或明确部位（蛋苗 / 熟食 / 设备 / 笼统大词）' };
  }
  const stale = staleDaysOf(lead, today);
  if (stale !== null && stale > STALE_DAYS) return { ok: false, reason: `原文发布 ${stale} 天前（旧帖，价格需重新核实）` };
  if (!/^\d+(?:\.\d+)?\s*元\s*\/\s*(公斤|千克|斤|吨)$/.test(String(lead.price_text || '').trim())) {
    return { ok: false, reason: '原文不是单一单价（区间价 / 面议 / 按只计价）' };
  }
  const region = String(lead.region_text || '');
  if (!provinces.some(p => region.startsWith(p))) return { ok: false, reason: '地区无法匹配到省份' };
  if (!lead.url) return { ok: false, reason: '缺少原文链接' };
  return { ok: true, reason: '' };
}

// 把一条线索归到具体产品：先认预设的四个货源品类，再按品类（鹅 / 鸭 / 鸡 / 猪 / 羊 / 牛）
// 归到规范产品；同类同鲜冻状态复用库里已有记录，避免同一个品类反复新建产品。
function resolveProduct(lead, products, catLabel, state) {
  const list = Array.isArray(products) ? products : [];
  // 部位优先：同一个品类的部位与大词不能共用一个产品，否则 5.5 元的龙骨会把排骨均价拉平。
  const partKey = leadPartCategory(lead);
  if (partKey) {
    const preset = PART_PRODUCT[partKey];
    return list.find(p => p.id === preset.id && p.state === state)
      || list.find(p => p.id === preset.id)
      || { id: preset.id, category: preset.category, name: preset.name, state, spec: preset.part };
  }
  const known = FROZEN[catLabel];
  if (known) return list.find(p => p.id === known.id) || { ...known, state, spec: SPEC };

  // 2026-11-30：整只鸡按品种分产品线。三黄鸡 6 元/kg、清远鸡 16–21 元/kg、白羽鸡约 10 元/kg，
  // 品种差价接近三倍；混成一条「白条鸡」均价会被拉平，也过不了价格护栏。原文标题最可信。
  const text = `${lead.title || ''} ${catLabel}`;
  const breed = BREED.find(b => b.re.test(text));
  if (breed) {
    const spec = isWhiteStripLead(lead) ? SPEC : SPEC_PART;
    return list.find(p => p.id === breed.id && p.state === state)
      || list.find(p => p.id === breed.id)
      || { id: breed.id, category: breed.category, name: breed.name, state, spec };
  }

  // 原文「品类」字段最可信，其次才看标题与采集时的粗判；蛋 / 苗 / 活禽 / 毛禽不是白条胴体，
  // 不往「白条X」上硬套，按原文品类单独记一条。
  const head = catLabel || String(lead.title || '');
  const species = /蛋|苗|活禽|毛(鸡|鸭|鹅)/.test(head) ? '' : speciesOf(head) || speciesOf(lead.title) || speciesOf(lead.category);
  if (species) {
    const name = SPECIES_NAME[species];
    const spec = isWhiteStripLead(lead) ? SPEC : SPEC_PART;
    const same = list.find(p => p.category === species && p.name === name && p.state === state)
      || list.find(p => p.id === SPECIES_ID[species] && p.state === state);
    return same || { id: SPECIES_ID[species], category: species, name, state, spec };
  }

  const label = String(catLabel || lead.category || '待分类').slice(0, 20);
  const slug = label.replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'na';
  return { id: `frozen-other-${slug}`, category: lead.category || label, name: label, state, spec: SPEC_PART };
}

// 自动入库前的去重：同一份报价会被多个来源、多天重复采到。2026-11-29 实测 106 条可入库
// 线索里有 54 条是同产品 / 同地区 / 同价 / 同供应商的重复，最多一条重复 26 次。
// 全入库会把样本数和均价一起拉偏，所以先按这四项合并；已过期的旧报价不算占位，允许重新入库。
export function dedupeAutoQuotes(quotes, existing = [], today = dayString()) {
  const keyOf = q => [q.product_id, q.province, q.city, q.price, q.supplier].join('|');
  const seen = new Set((existing || []).filter(q => q.status !== 'rejected' && q.valid_until >= today).map(keyOf));
  const out = [];
  for (const q of quotes) {
    const key = keyOf(q);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

// 自动入库的价格护栏：采集数据里存在明显写错的价格（实测一条「鲜白条鹅 1900 元/吨」= 1.9 元/kg，
// 同产品中位价十四元）。这类记录直接进均价会把整条走势压扁。
// 只拦「明显偏低」：低于参考价 45% 才转待确认。偏高不拦——白条鹅广东三十几元、山东十四元
// 都是真实地区差价，按高价拦会把正常报价全打成待审，反而增加人工负担。
export function guardOutliers(quotes, existing = [], today = dayString(), lowRatio = 0.45, highRatio = 3) {
  const median = list => {
    const sorted = [...list].sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  };
  const candidates = new Map();
  for (const q of quotes) {
    const list = candidates.get(q.product_id) || [];
    list.push(Number(q.price));
    candidates.set(q.product_id, list);
  }
  const midOf = new Map();
  for (const [pid, list] of candidates) {
    const active = (existing || [])
      .filter(q => q.product_id === pid && q.status === 'approved' && q.valid_until >= today)
      .map(q => Number(q.price));
    // 已有有效样本满 3 条就以历史为准；否则用本批候选自己的中位价互相校验，避免首次上线无基准。
    const mid = active.length >= 3 ? median(active) : (list.length >= 3 ? median(list) : null);
    if (mid) midOf.set(pid, mid);
  }
  for (const q of quotes) {
    const mid = midOf.get(q.product_id);
    if (!mid) continue;
    const price = Number(q.price);
    // 高值也要拦：采集里存在单位写错的记录（实测「三黄鸡、清远鸡 12000 元/公斤」，
    // 同产品中位价 16 元），进均价会把整条走势抬到天上。
    // 阈值放到 3 倍——白条鹅广东三十几元 vs 山东十四元是真实地区差价，约 2.3 倍，不能拦。
    if (price > mid * highRatio) {
      q.status = 'pending';
      q.notes += `\n★ 自动入库校验：${q.price} 元/kg 明显高于同产品参考价 ${mid} 元/kg（${Math.round((price / mid - 1) * 100)}%），疑似单位写错（元/吨当成元/公斤），已转为待确认。`;
      continue;
    }
    if (price >= mid * lowRatio) continue;
    q.status = 'pending';
    q.notes += `\n★ 自动入库校验：${q.price} 元/kg 明显低于同产品参考价 ${mid} 元/kg（${Math.round((1 - price / mid) * 100)}%），疑似单位或品类写错，已转为待确认。`;
  }
  return quotes;
}

// 冻品白条整只的常识价格带（元/kg，出厂不含运）。相对护栏看「同批中位价」，
// 一批里混进大量脏数据时中位价自己被带偏，就拦不住了；绝对区间是另一道兜底。
// 2026-11-30 实测：白条鸭抓到一批 4.2–4.8 元/kg（山东临沂），明显是把元/斤写成元/公斤，
// 或毛鸭价当白条价。这类进均价会把整条品类拉低一半。
const PRICE_BAND = {
  '白条鸡': [5, 25], '三黄鸡': [5, 25], '清远鸡': [10, 32], '清远麻鸡': [10, 32],
  '白条鸭': [6, 20], '白条鹅': [10, 35], '猪肉': [10, 32], '白条猪': [10, 32],
};
export function guardPriceBand(quotes, nameOf) {
  for (const q of quotes) {
    const name = nameOf?.get?.(q.id) || '';
    const band = PRICE_BAND[name];
    if (!band || !q.price) continue;
    const price = Number(q.price);
    if (price >= band[0] && price <= band[1]) continue;
    q.status = 'pending';
    q.notes += `\n★ 自动入库校验：${price} 元/kg 不在「${name}」的常识区间 ${band[0]}–${band[1]} 元/kg 内（多见于元/斤写成元/公斤，或毛禽价当白条价），已转为待确认。`;
  }
  return quotes;
}

export function buildQuickQuote(lead, products, today = dayString(), options = {}) {  const auto = options.auto === true;
  const details = String(lead.details || '');
  const region = String(lead.region_text || '');
  const match = String(lead.price_text || '').match(/^(\d+(?:\.\d+)?)\s*元\s*\/\s*(公斤|千克|斤|吨)$/);
  const price = match ? normalizePrice(match[1], { '公斤': 'kg', '千克': 'kg', '斤': 'jin', '吨': 'ton' }[match[2]]) : '';
  const province = provinces.find(p => region.startsWith(p)) || '';
  const city = province ? region.slice(province.length) : region;

  const catLabel = pick(details, '品类').replace(/（[^）]*）$/, '');
  const hint = pick(details, '鲜冻线索');
  const state = /鲜/.test(hint) && !/冻/.test(hint) ? '鲜品' : '冻品';
  const product = resolveProduct(lead, products, catLabel, state);
  const partKey = leadPartCategory(lead);

  const contact = pick(details, '联系人');
  const phone = pick(details, '电话').replace(/（.*$/, '');
  const specClue = pick(details, '规格/单个重量');
  const volume = pick(details, '原文货量');
  const originalDate = String(lead.published_on || '');
  const staleDays = /^\d{4}-\d{2}-\d{2}$/.test(originalDate)
    ? Math.round((Date.parse(`${today}T12:00:00+08:00`) - Date.parse(`${originalDate}T12:00:00+08:00`)) / 86400000)
    : null;
  const quoted_on = today;
  // 人工核对：有效期不预设，由录入人当场选 1 / 2 / 3 个月，避免系统替人决定这条报价"还能用多久"。
  // 系统自动入库：默认 1 个月（2026-11-29 用户指定），到期自动退出均价与比价。
  const valid_until = auto ? addMonths(today, AUTO_VALID_MONTHS) : '';
  // 供应商只记联系人，不写入任何平台 / 渠道名称，避免报价列表泄露出处。
  const supplier = contact ? `${contact}（供货方）` : String(lead.title || '未注明供应商');

  // 备注只保留核价事实与系统补全说明；出处信息统一由「原始来源」字段在解锁后查看。
  // 部位货按部位名单独记，注明「已与白条分开统计」，避免后来看记录的人以为它被并进了整只均价。
  const autoKind = partKey ? `可比部位·${PART_PRODUCT[partKey].part}` : '整只胴体';
  const notes = [
    `产品：${lead.title || ''}；标价：${lead.price_text || '待核实'}；信息日期：${originalDate || '未注明'}（价格需向供货商复核）`,
    `地区：${region || '未注明'}；规格 / 单个重量：${specClue || '待核实'}；货量：${volume || '未注明'}（发布量，不是起订量）`,
    auto
      ? `★ 系统自动入库（${autoKind}）：产品规格按「${product.category} / ${product.name} / ${state} / ${product.spec}」归类；单只重量与税运条件未注明，另记在下方；计价口径暂按「${bases.factory}」，报价日 ${quoted_on}，有效期默认 1 个月（至 ${valid_until}），到期自动退出均价，可在报价详情中修改。`
      : `★ 系统补全（可修改）：产品规格按「${product.category} / ${product.name} / ${state} / ${product.spec}」归类；计价口径暂按「${bases.factory}」记录，税运条件未注明；报价日按核实当天 ${quoted_on}，有效期由录入人现场选择 1 / 2 / 3 个月；起订量与运费待询。`,
  ].join('\n');

  const quote = {
    id: '',
    product_id: product.id,
    supplier,
    province,
    city,
    price,
    basis: 'factory',
    source: 'engine',
    source_name: lead.source_name || '',
    source_url: lead.url || '',
    quoted_on,
    valid_until,
    status: 'approved',
    min_order: '',
    freight: null,
    notes,
    collection_item_id: lead.id,
    // 自动入库的幂等键：同一线索重复跑也只有一个 collector_key，撞唯一约束即跳过。
    collector_key: auto ? `auto:${lead.id}` : undefined,
  };

  const reasons = [];
  if (!price) reasons.push('原文未给出可折算的单一单价（区间价 / 面议），需手工填写价格');
  if (!province) reasons.push('原文地区无法匹配到省份，需手工选择省份');
  if (!lead.url) reasons.push('缺少原文链接');

  const rows = [
    { label: '产品 / 规格', value: `${product.category} · ${product.name} · ${state} · ${product.spec}`, note: '按品类自动归类' },
    { label: '供货价', value: price ? `¥ ${price} / kg` : '待填写', note: `标价 ${lead.price_text || '待核实'}` },
    { label: '供应商', value: supplier, note: contact ? '供货方联系人' : '按产品名暂记' },
    { label: '地区', value: `${province}${city ? ' · ' + city : ''}`, note: '仓库所在地' },
    { label: '报价日 / 有效期', value: auto ? `${quoted_on} → ${valid_until}` : `${quoted_on} → 待选择`, note: auto ? `系统入库默认 ${AUTO_VALID_MONTHS} 个月，到期自动退出统计` : '报价日 + 你选的 1/2/3 个月，到期自动退出统计' },
    { label: '计价口径', value: bases.factory, note: '默认值，税运条件待核实' },
  ];

  return { ok: reasons.length === 0, reasons, auto, quote, product, rows, contact, phone, specClue, originalDate, staleDays };
}
