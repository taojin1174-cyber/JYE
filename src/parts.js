// 产品「部位」维度（2026-11-30 用户定版）。
//
// 背景：过去产品库靠自由文本的 name + spec 表达规格，同一个品类里「白条整只」和
// 「单冻琵琶腿」混在一个下拉里，看不出谁是谁的下级；报价录入也只能从已有记录里挑，
// 新品类先要人手工建产品才能录报价。
//
// 现在把「部位」提成一级结构：每个品类先有「白条（整只）」作为默认，再按腿 / 翅 / 胸 /
// 爪 等部位细分。不改数据库结构——部位仍由产品的名称与规格文本推导，老数据无需迁移。
// 之所以不新增 part 字段：products 表有 unique(category,name,state,spec) 与多处外键，
// 加字段要连带改 RLS、导出与备份脚本，收益不抵风险。

// 每个品类可选的部位。第一项固定是「白条」，作为默认与整只胴体的统一叫法。
export const PARTS_BY_CATEGORY = {
  鸡: ['白条', '腿', '翅', '胸', '爪', '胗', '架', '脖', '头', '肝', '肠', '其他'],
  鸭: ['白条', '腿', '翅', '胸', '掌', '胗', '脖', '头', '肝', '肠', '其他'],
  鹅: ['白条', '腿', '翅', '胸', '掌', '胗', '脖', '头', '肝', '肠', '其他'],
  猪: ['白条', '五花', '腿', '里脊', '排骨', '蹄', '肝', '肠', '头', '其他'],
  牛: ['白条', '腱子', '肋条', '里脊', '牛腩', '腿', '其他'],
  羊: ['白条', '腿', '排', '肩', '颈', '其他'],
  鸽: ['白条', '其他'],
};
// 没登记过的品类（兔、驴等）：给一套保守的通用部位，保证「白条 + 部位」结构一致。
export const GENERIC_PARTS = ['白条', '腿', '翅', '胸', '爪', '其他'];
export const DEFAULT_PART = '白条';

export const partsFor = category => PARTS_BY_CATEGORY[category] || GENERIC_PARTS;
// 品类为「全部」时的排序依据：所有品类的部位取并集，白条仍排第一。
export const ALL_PARTS = [...new Set([DEFAULT_PART, ...Object.values(PARTS_BY_CATEGORY).flat()])];

// 部位识别顺序：先整只，再具体部位。顺序错了会把「整鸡腿」判成白条。
// 整只的几种叫法：白条 / 胴体 / 整只，以及直接用品種名命名的情况（「清远鸡」「三黄鸡」）。
// 老记录的规格写着「冻品 · 规格待核实」，只能靠名称里的品种判断它是整只。
const WHOLE = /白条|胴体|整只|整鸡|整鸭|整鹅|整猪|整羊|整牛|清远鸡|清远麻鸡|三黄鸡|黄油鸡|文昌鸡|麻黄鸡|土鸡|草鸡|鸽子/;
const PARTS = [
  ['五花', /五花/],
  ['里脊', /里脊/],
  ['排骨', /排骨|肋排/],
  ['肋条', /肋条/],
  ['牛腩', /牛腩/],
  ['腱子', /腱子/],
  ['蹄', /蹄/],
  ['爪', /爪/],
  ['掌', /掌/],
  ['翅', /翅/],
  ['腿', /腿/],
  ['胸', /胸/],
  ['胗', /胗|肫/],
  ['架', /架/],
  ['脖', /脖/],
  ['头', /头/],
  ['肝', /肝/],
  ['肠', /肠/],
  ['排', /排/],
  ['肩', /肩/],
  ['颈', /颈/],
];

// 从产品记录推导部位。名称优先——「鸡腿 / 冻品」比规格文本更能说明这是什么。
// 顺序：先认具体部位，再判整只。「整鸡腿」「白条鸡翅」这类词里部位才是真身，
// 反过来先判整只会把它们全归到白条。
export function partOf(product) {
  if (!product) return '';
  const name = String(product.name || '');
  const spec = String(product.spec || '');
  const text = `${name} ${spec}`;
  for (const [part, re] of PARTS) if (re.test(text)) return part;
  if (WHOLE.test(text)) return DEFAULT_PART;
  return '其他';
}

export const isWholeCarcass = product => partOf(product) === DEFAULT_PART;

// 按部位分组，白条永远排第一，其余按品类部位表的顺序，未列出的排到最后。
export function groupByPart(products, category) {
  const order = category ? partsFor(category) : ALL_PARTS;
  const buckets = new Map();
  for (const p of products) {
    const part = partOf(p) || '其他';
    if (!buckets.has(part)) buckets.set(part, []);
    buckets.get(part).push(p);
  }
  const rank = part => {
    const i = order.indexOf(part);
    return i < 0 ? order.length + 1 : i;
  };
  return [...buckets.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'zh'))
    .map(([part, list]) => [part, list.sort((a, b) => productOrder(a) - productOrder(b) || String(a.name).localeCompare(String(b.name), 'zh'))]);
}

// 同部位内：鲜品排冻品前面，再按名称。用户比价时先看鲜品。
const productOrder = p => (p.state === '鲜品' ? 0 : 1);

// 默认选中项：当前品类的「白条」；没有白条就取第一个产品。
export function defaultProductId(products) {
  if (!products.length) return '';
  const white = products.find(p => isWholeCarcass(p));
  return (white || products[0]).id;
}
