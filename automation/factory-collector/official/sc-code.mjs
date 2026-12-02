// 官方 SC 证号 → 资源中心那 13 个标准大类。
//
// 为什么按证号判而不是按关键词猜：食品生产许可证编号是 SC + 14 位数字，
// 前 3 位就是《食品生产许可分类目录》的类别编码（类别号 + 100，例：104 肉制品、
// 111 速冻食品、122 水产制品、124 糕点、125 豆制品）。这是监管口径的硬标识，
// 比从"主营产品"里正则匹配准得多 —— 一家厂写"酱卤制品"，证上是 104，
// 不会因为文案写法不同就掉进"其他"。
//
// 用户 2026-12-02 的要求：只保留系统里设置好的品类，其它一律不要。
// 因此这里对不在 13 类里的类别返回 null，由调用方丢弃并计数，不写"其他"。

/** 类别编码（前 3 位）→ 官方类别名。编号 = 类别号 + 100。 */
export const MAJOR_NAMES = {
  101: '粮食加工品', 102: '食用油、油脂及其制品', 103: '调味品', 104: '肉制品',
  105: '乳制品', 106: '饮料', 107: '方便食品', 108: '饼干', 109: '罐头',
  110: '冷冻饮品', 111: '速冻食品', 112: '薯类和膨化食品', 113: '糖果制品',
  114: '茶叶及相关制品', 115: '酒类', 116: '蔬菜制品', 117: '水果制品',
  118: '炒货食品及坚果制品', 119: '蛋制品', 120: '可可及焙烤咖啡产品',
  121: '食糖', 122: '水产制品', 123: '淀粉及淀粉制品', 124: '糕点',
  125: '豆制品', 126: '蜂产品', 127: '保健食品', 128: '特殊医学用途配方食品',
  129: '婴幼儿配方食品', 130: '特殊膳食食品', 131: '其他食品',
  // 食品添加剂是独立编号段（2xx），也在 SC 证号里出现，但它不是任何一个食品大类
  201: '食品添加剂', 202: '复配食品添加剂', 203: '食品用香精', 204: '食品用香料',
  205: '食品工业用加工助剂', 206: '其他食品添加剂',
};

/** 能直接一一对应的类别：不需要看品种明细。 */
const DIRECT = {
  101: '面点',        // 挂面、生干面制品、米粉（粮食加工品里只有这类能落到 13 类）
  103: '调味品',
  108: '烘焙糕点',    // 饼干
  119: '蛋制品',
  122: '水产制品',
  124: '烘焙糕点',    // 糕点
  125: '豆制品',
};

/** 需要看品种明细再细分的类别。 */
const NEEDS_TEXT = new Set([104, 111, 107, 101]);

/** 品种明细里的细分规则，按「先具体后宽泛」排列。 */
const TEXT_RULES = [
  ['腊味', /腌腊|腊肠|腊肉|腊味|香肠|火腿(?!肠)|板鸭|酱板鸭|咸肉/],
  ['饺子', /饺子|水饺|蒸饺|煎饺|锅贴|馄饨|云吞|抄手/],
  ['包点', /包子|包点|馒头|花卷|烧麦|烧卖|小笼|叉烧包|奶黄包|豆沙包|发糕/],
  ['火锅食材', /毛肚|黄喉|鸭肠|鹅肠|丸滑|虾滑|鱼滑|火锅|涮品/],
  ['水产制品', /鱼糜|鱼丸|鱼豆腐|虾滑|虾仁|蟹|贝类|海参|鱿鱼|紫菜|海带|水产/],
  ['调理肉制品', /调理|腌制|裹粉|上浆|肉串|烤串|串串/],
  ['肉制品', /肉制品|酱卤|卤味|烧腊|肉干|肉松|肉丸|贡丸|培根|熏煮|酱肉|肘花|火腿肠/],
  ['预制菜', /预制菜|菜肴|料理包|方便菜|净菜|半成品/],
];

/** 省份代码（证号第 4-5 位）→ 省名，用于校验抓到的名单是否串省。 */
export const PROVINCE_CODES = {
  11: '北京', 12: '天津', 13: '河北', 14: '山西', 15: '内蒙古',
  21: '辽宁', 22: '吉林', 23: '黑龙江',
  31: '上海', 32: '江苏', 33: '浙江', 34: '安徽', 35: '福建', 36: '江西', 37: '山东',
  41: '河南', 42: '湖北', 43: '湖南', 44: '广东', 45: '广西', 46: '海南',
  50: '重庆', 51: '四川', 52: '贵州', 53: '云南', 54: '西藏',
  61: '陕西', 62: '甘肃', 63: '青海', 64: '宁夏', 65: '新疆',
};

/**
 * 解析证号。返回 null 表示不是合法 SC 证号（旧版 QS 号、手写错误、空值）。
 * 结构：SC + 3 位类别 + 2 位省 + 2 位市 + 6 位顺序 + 1 位校验，共 14 位数字。
 */
export function parseLicense(license) {
  const s = String(license ?? '').toUpperCase().replace(/[\s\-]/g, '');
  const m = /^SC(\d{14})$/.exec(s);
  if (!m) return null;
  const digits = m[1];
  const major = Number(digits.slice(0, 3));
  if (!MAJOR_NAMES[major]) return null;
  return {
    license: `SC${digits}`,
    major,
    majorName: MAJOR_NAMES[major],
    provinceCode: digits.slice(3, 5),
    province: PROVINCE_CODES[Number(digits.slice(3, 5))] ?? '',
    cityCode: digits.slice(5, 7),
    serial: digits.slice(7, 13),
    check: digits.slice(13),
  };
}

/**
 * 判定标准大类。落在 13 类之外返回 null（调用方丢弃，不写"其他"）。
 * @param {string} license 证书编号
 * @param {string} text    类别名称 + 品种明细，用来细分 104/111/107
 */
export function classify(license, text = '') {
  const info = parseLicense(license);
  if (!info) return { category: null, reason: 'bad_license', info: null };
  const { major } = info;

  if (NEEDS_TEXT.has(major)) {
    // 107 方便食品：只有"方便菜肴 / 料理包"这种才落预制菜，方便面落不了任何一类
    if (major === 107) {
      return /菜肴|料理包|方便菜|预制菜/.test(text)
        ? { category: '预制菜', reason: 'major107_text', info }
        : { category: null, reason: 'out_of_scope', info };
    }
    // 101 粮食加工品：只有挂面/生干面制品算面点，大米、小麦粉不算
    if (major === 101) {
      return /挂面|生干面|面制品|面条|米粉|米线|粉丝/.test(text)
        ? { category: '面点', reason: 'major101_text', info }
        : { category: null, reason: 'out_of_scope', info };
    }
    // 104 肉制品、111 速冻食品：品种明细里找最具体的那一类
    for (const [name, re] of TEXT_RULES) {
      if (re.test(text)) {
        // 速冻食品不该被判成"肉制品"或"调味品"这类非速冻类别
        if (major === 111 && !['腊味', '饺子', '包点', '火锅食材', '水产制品', '调理肉制品', '肉制品'].includes(name)) continue;
        return { category: name, reason: `major${major}_text`, info };
      }
    }
    // 104 命中不了细则：证上写的就是肉制品，归肉制品
    if (major === 104) return { category: '肉制品', reason: 'major104_default', info };
    // 111 命中不了细则：速冻面米制品归面点，其余不猜
    if (major === 111) {
      return /面米|面点|米面/.test(text)
        ? { category: '面点', reason: 'major111_default', info }
        : { category: null, reason: 'out_of_scope', info };
    }
    return { category: null, reason: 'out_of_scope', info };
  }

  const direct = DIRECT[major];
  if (direct) return { category: direct, reason: `major${major}`, info };
  return { category: null, reason: 'out_of_scope', info };
}

/** 官方类别名，写进 products 前缀，人看得出来源。 */
export const majorName = (major) => MAJOR_NAMES[major] ?? '';
