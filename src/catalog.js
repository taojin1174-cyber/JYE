// 肉价通「品类 › 部位 › 产品」单一事实源（2026-12-01 用户要求「全部猪、鸡鸭鹅等全部部位都要上」后建立）。
//
// 背景：采集词、标题归类、部位下拉、导入映射、自动入库产品过去分散在 scrape / import /
// build / lead-quick / parts 五处，各写一份。扩猪类部位时改了采集词却漏了归类，
// 结果「猪肝」采回来被 /猪/ 兜底判成白条猪，并进整只均价。现在全部从本表派生。
//
// 字段约定：
// - label：采集端写进 category 的品名，同时是 CATS 白名单与 PART_PRODUCT 的键，必须唯一。
// - kw：公开供货站的搜索词。
// - re：标题识别正则（抓回来的标题 → label），按数组顺序匹配，先具体后笼统。
// - part：部位名（前端下拉 / 分组）；整只用「白条」。
// - name/id：产品库里的产品名与固定 id；id 一旦上线不再改，避免已有报价断链。
// - pages：采集翻页上限，按公开供货站实测货源量给；大词多翻，冷门词 2 页即可。
//
// 业务铁律（不可放宽）：不同部位绝不合并成一个均价。每个部位独立产品、独立算价。
// 骨碎（龙骨块 / 尾骨块）与肉馅等混杂规格不归类，交给人工，见 CLASSIFY_RULES 之后的白名单。

export const DEFAULT_PART = '白条';

export const CATALOG = {
  猪: {
    whole: [
      { label: '白条猪', kw: '白条猪', re: /白条猪|整猪|生猪/, name: '白条猪', id: 'frozen-white-pig', pages: 6 },
    ],
    parts: [
      { part: '排骨', label: '排骨', kw: '排骨', re: /排骨|肋排|寸排|前排/, name: '猪排骨', id: 'frozen-pig-ribs', pages: 8 },
      { part: '蹄', label: '猪手', kw: '猪手', re: /猪手|猪蹄|猪脚/, name: '猪蹄', id: 'frozen-pig-trotter', pages: 6 },
      { part: '五花', label: '五花肉', kw: '五花肉', re: /五花肉|五花/, name: '猪五花肉', id: 'frozen-pig-belly', pages: 5 },
      { part: '肘', label: '猪肘', kw: '猪肘', re: /猪肘|肘子/, name: '猪肘', id: 'frozen-pig-elbow', pages: 6 },
      { part: '耳', label: '猪耳', kw: '猪耳', re: /猪耳/, name: '猪耳', id: 'frozen-pig-ear', pages: 5 },
      { part: '皮', label: '猪皮', kw: '猪皮', re: /猪皮/, name: '猪皮', id: 'frozen-pig-skin', pages: 5 },
      { part: '心', label: '猪心', kw: '猪心', re: /猪心/, name: '猪心', id: 'frozen-pig-heart', pages: 5 },
      { part: '肚', label: '猪肚', kw: '猪肚', re: /猪肚/, name: '猪肚', id: 'frozen-pig-tripe', pages: 5 },
      { part: '尾', label: '猪尾', kw: '猪尾', re: /猪尾/, name: '猪尾', id: 'frozen-pig-tail', pages: 4 },
      { part: '骨', label: '猪龙骨', kw: '龙骨', re: /龙骨(?!块)|筒骨|脊骨/, name: '猪龙骨', id: 'frozen-pig-bone', pages: 4 },
      { part: '腰', label: '猪腰', kw: '猪腰', re: /猪腰/, name: '猪腰', id: 'frozen-pig-kidney', pages: 4 },
      { part: '头', label: '猪头肉', kw: '猪头肉', re: /猪头肉|猪头/, name: '猪头肉', id: 'frozen-pig-head', pages: 4 },
      { part: '肝', label: '猪肝', kw: '猪肝', re: /猪肝/, name: '猪肝', id: 'frozen-pig-liver', pages: 4 },
      { part: '肠', label: '猪大肠', kw: '猪大肠', re: /猪大肠|大肠/, name: '猪大肠', id: 'frozen-pig-intestine', pages: 4 },
      { part: '舌', label: '猪舌', kw: '猪舌', re: /猪舌/, name: '猪舌', id: 'frozen-pig-tongue', pages: 3 },
      { part: '后腿', label: '猪后腿', kw: '猪后腿', re: /猪后腿|后腿肉/, name: '猪后腿', id: 'frozen-pig-hindleg', pages: 4 },
      { part: '前腿', label: '猪前腿', kw: '猪前腿', re: /猪前腿|前腿肉/, name: '猪前腿', id: 'frozen-pig-foreleg', pages: 4 },
      { part: '梅花肉', label: '梅花肉', kw: '梅花肉', re: /梅花肉|梅花/, name: '猪梅花肉', id: 'frozen-pig-collar', pages: 3 },
      { part: '里脊', label: '猪里脊', kw: '猪里脊', re: /里脊/, name: '猪里脊', id: 'frozen-pig-tenderloin', pages: 2 },
    ],
  },
  鸡: {
    whole: [
      { label: '清远麻鸡', kw: '清远麻鸡', re: /清远麻鸡|麻鸡/, name: '清远麻鸡', id: 'frozen-qingyuan-ma-chicken', pages: 4 },
      { label: '清远鸡', kw: '清远鸡', re: /清远鸡/, name: '清远鸡', id: 'frozen-qingyuan-chicken', pages: 4 },
      { label: '三黄鸡', kw: '三黄鸡', re: /三黄鸡/, name: '三黄鸡', id: 'frozen-sanhuang-chicken', pages: 6 },
      { label: '白条鸡', kw: '白条鸡', re: /白条鸡|白羽鸡|整鸡/, name: '白条鸡', id: 'frozen-white-chicken', pages: 6 },
    ],
    parts: [
      { part: '爪', label: '鸡爪', kw: '鸡爪', re: /鸡爪|凤爪/, name: '鸡爪', id: 'frozen-chicken-feet', pages: 6 },
      { part: '翅', label: '鸡翅', kw: '鸡翅', re: /鸡翅|鸡翼/, name: '鸡翅', id: 'frozen-chicken-wing', pages: 5 },
      { part: '腿', label: '鸡腿', kw: '鸡腿', re: /鸡腿|琵琶腿/, name: '鸡腿', id: 'frozen-chicken-leg', pages: 5 },
      { part: '胸', label: '鸡胸', kw: '鸡胸', re: /鸡胸/, name: '鸡胸肉', id: 'frozen-chicken-breast', pages: 5 },
      { part: '胸', label: '鸡柳', kw: '鸡柳', re: /鸡柳/, name: '鸡柳', id: 'frozen-chicken-tender', pages: 3 },
      { part: '脖', label: '鸡脖', kw: '鸡脖', re: /鸡脖/, name: '鸡脖', id: 'frozen-chicken-neck', pages: 4 },
      { part: '胗', label: '鸡胗', kw: '鸡胗', re: /鸡胗|鸡肫/, name: '鸡胗', id: 'frozen-chicken-gizzard', pages: 4 },
      { part: '架', label: '鸡架', kw: '鸡架', re: /鸡架/, name: '鸡架', id: 'frozen-chicken-frame', pages: 3 },
      { part: '肠', label: '鸡肠', kw: '鸡肠', re: /鸡肠/, name: '鸡肠', id: 'frozen-chicken-intestine', pages: 3 },
      { part: '心', label: '鸡心', kw: '鸡心', re: /鸡心/, name: '鸡心', id: 'frozen-chicken-heart', pages: 3 },
      { part: '肝', label: '鸡肝', kw: '鸡肝', re: /鸡肝/, name: '鸡肝', id: 'frozen-chicken-liver', pages: 3 },
    ],
  },
  鸭: {
    whole: [
      { label: '白条鸭', kw: '白条鸭', re: /白条鸭|整鸭|白羽鸭/, name: '白条鸭', id: 'frozen-white-duck', pages: 6 },
    ],
    parts: [
      { part: '掌', label: '鸭掌', kw: '鸭掌', re: /鸭掌|鸭脚/, name: '鸭掌', id: 'frozen-duck-feet', pages: 4 },
      { part: '胸', label: '鸭胸', kw: '鸭胸', re: /鸭胸/, name: '鸭胸', id: 'frozen-duck-breast', pages: 4 },
      { part: '翅', label: '鸭翅', kw: '鸭翅', re: /鸭翅/, name: '鸭翅', id: 'frozen-duck-wing', pages: 4 },
      { part: '头', label: '鸭头', kw: '鸭头', re: /鸭头/, name: '鸭头', id: 'frozen-duck-head', pages: 4 },
      { part: '腿', label: '鸭腿', kw: '鸭腿', re: /鸭腿/, name: '鸭腿', id: 'frozen-duck-leg', pages: 4 },
      { part: '胗', label: '鸭胗', kw: '鸭胗', re: /鸭胗|鸭肫/, name: '鸭胗', id: 'frozen-duck-gizzard', pages: 3 },
      { part: '肠', label: '鸭肠', kw: '鸭肠', re: /鸭肠/, name: '鸭肠', id: 'frozen-duck-intestine', pages: 3 },
      { part: '脖', label: '鸭脖', kw: '鸭脖', re: /鸭脖/, name: '鸭脖', id: 'frozen-duck-neck', pages: 3 },
      { part: '舌', label: '鸭舌', kw: '鸭舌', re: /鸭舌/, name: '鸭舌', id: 'frozen-duck-tongue', pages: 3 },
      { part: '肝', label: '鸭肝', kw: '鸭肝', re: /鸭肝/, name: '鸭肝', id: 'frozen-duck-liver', pages: 3 },
      { part: '锁骨', label: '鸭锁骨', kw: '鸭锁骨', re: /鸭锁骨/, name: '鸭锁骨', id: 'frozen-duck-collarbone', pages: 3 },
      { part: '架', label: '鸭架', kw: '鸭架', re: /鸭架/, name: '鸭架', id: 'frozen-duck-frame', pages: 2 },
    ],
  },
  鹅: {
    whole: [
      { label: '白条鹅', kw: '白条鹅', re: /白条鹅|老鹅|整鹅|白羽鹅/, name: '白条鹅', id: 'frozen-white-goose', pages: 5 },
    ],
    parts: [
      { part: '翅', label: '鹅翅', kw: '鹅翅', re: /鹅翅/, name: '鹅翅', id: 'frozen-goose-wing', pages: 2 },
      { part: '掌', label: '鹅掌', kw: '鹅掌', re: /鹅掌|鹅脚/, name: '鹅掌', id: 'frozen-goose-feet', pages: 2 },
      { part: '肠', label: '鹅肠', kw: '鹅肠', re: /鹅肠/, name: '鹅肠', id: 'frozen-goose-intestine', pages: 2 },
      { part: '肝', label: '鹅肝', kw: '鹅肝', re: /鹅肝/, name: '鹅肝', id: 'frozen-goose-liver', pages: 2 },
      { part: '头', label: '鹅头', kw: '鹅头', re: /鹅头/, name: '鹅头', id: 'frozen-goose-head', pages: 2 },
      { part: '胗', label: '鹅胗', kw: '鹅胗', re: /鹅胗|鹅肫/, name: '鹅胗', id: 'frozen-goose-gizzard', pages: 2 },
      { part: '胸', label: '鹅胸', kw: '鹅胸', re: /鹅胸/, name: '鹅胸', id: 'frozen-goose-breast', pages: 2 },
    ],
  },
  牛: {
    whole: [
      { label: '白条牛', kw: '白条牛', re: /白条牛|整牛/, name: '白条牛', id: 'frozen-white-beef', pages: 3 },
    ],
    parts: [
      { part: '牛腩', label: '牛腩', kw: '牛腩', re: /牛腩/, name: '牛腩', id: 'frozen-beef-brisket', pages: 8 },
      { part: '腱子', label: '牛腱', kw: '牛腱', re: /牛腱|腱子/, name: '牛腱子', id: 'frozen-beef-shank', pages: 5 },
      { part: '腿', label: '牛腿', kw: '牛腿', re: /牛腿|牛后腿|牛前腿/, name: '牛腿', id: 'frozen-beef-leg', pages: 4 },
      { part: '里脊', label: '牛里脊', kw: '牛里脊', re: /牛里脊/, name: '牛里脊', id: 'frozen-beef-tenderloin', pages: 3 },
    ],
  },
  羊: {
    whole: [
      { label: '白条羊', kw: '白条羊', re: /白条羊|羊酮体|羊胴体|整羊/, name: '白条羊', id: 'frozen-white-lamb', pages: 4 },
    ],
    parts: [
      { part: '腿', label: '羊腿', kw: '羊腿', re: /羊腿|羊后腿|羊前腿/, name: '羊腿', id: 'frozen-lamb-leg', pages: 8 },
      { part: '排', label: '羊排', kw: '羊排', re: /羊排|羊肋排/, name: '羊排', id: 'frozen-lamb-rack', pages: 5 },
      { part: '肩', label: '羊肩', kw: '羊肩', re: /羊肩/, name: '羊肩', id: 'frozen-lamb-shoulder', pages: 3 },
      { part: '颈', label: '羊颈', kw: '羊颈', re: /羊颈/, name: '羊颈', id: 'frozen-lamb-neck', pages: 3 },
    ],
  },
  鸽: {
    whole: [
      { label: '鸽子', kw: '鸽子', re: /鸽|乳鸽/, name: '鸽子', id: 'frozen-pigeon', pages: 4 },
    ],
    parts: [],
  },
};

// 物种兜底正则：只在前述具体规则都不命中时用，避免「猪肝」被 /猪/ 抢先判成白条猪。
const SPECIES_FALLBACK = [
  { label: '鸽子', re: /鸽/, name: '鸽子' },
  { label: '白条鹅', re: /鹅/, name: '白条鹅' },
  { label: '白条鸭', re: /鸭/, name: '白条鸭' },
  { label: '白条鸡', re: /鸡/, name: '白条鸡' },
  { label: '白条猪', re: /猪/, name: '白条猪' },
  { label: '白条羊', re: /羊/, name: '白条羊' },
  { label: '白条牛', re: /牛/, name: '白条牛' },
];

// 骨碎与肉馅：搜「排骨」整页里混着龙骨块（5.5 元/kg）、尾骨块（5.8）与寸排（27.5）差 5 倍，
// 归到任一产品都会拉平均价，宁可丢弃交人工。先于部位规则拦截。
const REJECT = /龙骨块|尾骨块|肉馅|肉糜|肉丸|肉片|肉丝/;

const allEntries = () => Object.entries(CATALOG).flatMap(([species, group]) => [
  ...group.whole.map(e => ({ ...e, species, part: DEFAULT_PART, whole: true })),
  ...group.parts.map(e => ({ ...e, species, whole: false })),
]);

const ENTRIES = allEntries();

// 部位字典：每个品类「白条 + 全部已登记部位 + 其他」，顺序即前端下拉顺序。
export const PARTS_BY_CATEGORY = Object.fromEntries(Object.entries(CATALOG).map(([species, group]) => [
  species,
  [DEFAULT_PART, ...new Set(group.parts.map(e => e.part)), '其他'],
]));

export const GENERIC_PARTS = [DEFAULT_PART, '腿', '翅', '胸', '爪', '其他'];
export const partsFor = category => PARTS_BY_CATEGORY[category] || GENERIC_PARTS;
export const ALL_PARTS = [...new Set([DEFAULT_PART, ...Object.values(PARTS_BY_CATEGORY).flat()])];

// 采集词与每词页数。
export const KEYWORDS = [...new Set(ENTRIES.map(e => e.kw))];
export const PAGE_CAP = Object.fromEntries(ENTRIES.map(e => [e.kw, e.pages]));

// 标题归类规则：具体部位 → 品种/整只 → 物种兜底。白名单 label 保证导入端不会丢。
// 部位必须先于整只：「白条猪五花肉」归五花肉，不能并进白条猪均价。
const PART_RULES = ENTRIES.filter(e => !e.whole).map(e => ({ label: e.label, re: e.re }));
const WHOLE_RULES = ENTRIES.filter(e => e.whole).map(e => ({ label: e.label, re: e.re }));
export const CLASSIFY_RULES = [...PART_RULES, ...WHOLE_RULES, ...SPECIES_FALLBACK];
export function classifyTitle(title) {
  const t = String(title || '');
  if (!t || REJECT.test(t)) return '';
  return CLASSIFY_RULES.find(r => r.re.test(t))?.label || '';
}

// 导入端白名单与映射。
// CAT_DESC 用 label 而非 name：线索详情里的「品类：XX（冻品）」会被 leadPartCategory
// 原样取回去查 PART_PRODUCT，必须与 label 完全一致才能直接命中（否则只能靠标题正则兜底）。
export const CATS = [...new Set(ENTRIES.map(e => e.label))];
export const CAT_DESC = Object.fromEntries(ENTRIES.map(e => [e.label, `${e.label}（冻品）`]));
export const CAT_OF = Object.fromEntries(ENTRIES.map(e => [e.label, e.species]));

// 自动入库的部位产品预设。整只走 isWhiteStripLead，不进这张表。
export const PART_PRODUCT = Object.fromEntries(ENTRIES.filter(e => !e.whole).map(e => [
  e.label,
  { id: e.id, category: e.species, name: e.name, part: e.part, re: e.re },
]));

// 部位识别器：长词优先，避免「猪前腿」被「腿」抢先、「鸭锁骨」被「骨」抢先。
export const PART_MATCHERS = Object.values(PART_PRODUCT)
  .map(p => [p.part, p.re])
  .sort((a, b) => String(b[1].source).length - String(a[1].source).length);
