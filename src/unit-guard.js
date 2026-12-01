// 价格口径自检（2026-12-02）
//
// 背景：库里 price 一律按「元/kg」存。历史上存在两类单位混填：
//   1) 把「元/斤」的数字当「元/kg」录 → 存进来只有真实值的一半，均价被拉低；
//   2) 把「元/kg」的数字选了「元/斤」→ 存进来是真实值的两倍，均价被抬高。
// 这两种错误只看单条判断不出来，必须横向对照。
//
// 判定依据按可信度从高到低：
//   declared —— 备注里的「标价 12.5元/斤」原文。数字对得上就是确定性结论，不靠猜；
//   median   —— 同产品（=同品类/同鲜冻/同规格）组内中位价。斤/公斤混填的偏差恰好是 2 倍；
//   band     —— 品类常识区间（白条鸡/白条鸭等）。整组都录错时中位价也跟着错，只能靠绝对区间兜。
//
// 只做「读时归一」：不写库、不改历史记录、不动 status。
// 被纠正的条目会带 priceFix，详情页与体检面板都能看到原值，随时可以按原值保留。

export const UNIT_EXEMPT_KEY = 'rjt-unit-exempt';
// 组内少于 5 条时中位价没有代表性，宁可不判。
export const UNIT_GROUP_MIN = 5;
// 「少一半」的判定带。0.5 是理论中心，但真实报价有地区差价与规格差，
// 收到 0.45–0.58 只认最像「恰好一半」的那批；宽了就变成猜测。
export const HALF_BAND = [0.45, 0.58];
// 低值条目在组内的占比上限：超过就是「双峰」（一级品/二级品各一群），不是单位错误。
const LOW_SHARE_MAX = 0.35;
// 相对判定只做「少一半」这一向：把元/斤当元/kg 录是隐性的，看数字像正常价；
// 反过来（元/kg 当元/斤）会明显高于常识，入库护栏与人工审核本来就拦得住，
// 这里再自动折半只会把真实高价（土猪、散养）砍掉。原文能佐证时仍会纠正。
// 天然低价、不该按单位错误处理的情形：次级品、毛禽、按只计价、种苗、蛋品、下脚料。
const EXCLUDE = /二级|三级|次品|统货|尾货|次等|毛鸡|毛鸭|毛鹅|毛猪|活体|活禽|苗|雏|按只|元\s*\/\s*只|元\s*\/\s*羽|元\s*\/\s*头|鸡蛋|鸭蛋|鹅蛋|下脚料|骨架|碎/;

// 品类常识价格带（元/kg，出厂含税不含运）。只用于否决明显不可能的纠正结果。
const KIND_BAND = {
  '白条鸡': [5, 25], '三黄鸡': [5, 25], '黄油鸡': [5, 25], '清远鸡': [10, 32], '清远麻鸡': [10, 32],
  '白条鸭': [6, 20], '白条鹅': [8, 35], '老鹅': [8, 35], '猪肉': [10, 32], '白条猪': [10, 32],
  '牛肉': [30, 75], '羊肉': [30, 80], '鸽子': [12, 45],
};

const num = value => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function median(list) {
  const values = list.filter(v => Number.isFinite(v)).sort((a, b) => a - b);
  if (!values.length) return null;
  const half = Math.floor(values.length / 2);
  return values.length % 2 ? values[half] : (values[half - 1] + values[half]) / 2;
}

// 备注里的标价原文：自动入库时写成「标价：12.90元/公斤」，人工录入可能没有。
// 只认带单位的那一处，避免把「货量 10000 公斤」当成价格。
export function declaredPrice(notes) {
  const text = String(notes || '');
  const m = text.match(/标价[：:\s]*([\d]+(?:\.\d+)?)\s*元\s*\/\s*(公斤|千克|kg|KG|斤|市斤|吨)/);
  if (!m) return null;
  const value = num(m[1]);
  if (!value) return null;
  // 判断顺序不能反：「公斤」里也含「斤」字，先认吨、再认公斤/千克/kg，最后才轮到斤。
  const unit = /吨/.test(m[2]) ? 'ton' : /公斤|千克|kg/i.test(m[2]) ? 'kg' : 'jin';
  return { value, unit };
}

// 原文与入库价的比对结论。返回 ok / half（该 ×2）/ double（该 ÷2）/ thousand（该 ÷1000）/ unknown。
export function judgeDeclared(price, declared) {
  if (!declared) return 'unknown';
  const factor = { kg: 1, jin: 2, ton: 0.001 }[declared.unit];
  const expect = declared.value * factor;
  // 区间价、四舍五入都会带来小偏差，容差放到 6%；极小金额再留 0.02 的绝对余量。
  const tol = Math.max(0.02, expect * 0.06);
  if (Math.abs(price - expect) <= tol) return 'ok';
  const rawTol = Math.max(0.02, declared.value * 0.06);
  if (declared.unit === 'jin' && Math.abs(price - declared.value) <= rawTol) return 'half';
  if (declared.unit === 'ton' && Math.abs(price - declared.value) <= Math.max(0.5, declared.value * 0.02)) return 'thousand';
  if (declared.unit === 'kg' && Math.abs(price - declared.value * 2) <= rawTol * 2) return 'double';
  return 'unknown';
}

// 产品名可能写成「鸡 · 白条鸡 · 冻品 · 2-3 斤」，取第一个能命中的常识带。
export function kindBand(...names) {
  for (const name of names) {
    const text = String(name || '');
    for (const [key, band] of Object.entries(KIND_BAND)) {
      if (text.includes(key)) return { key, band };
    }
  }
  return null;
}

function readExempt() {
  try {
    const rows = JSON.parse(localStorage.getItem(UNIT_EXEMPT_KEY) || '[]');
    return new Set(Array.isArray(rows) ? rows.map(row => String(row)) : []);
  } catch {
    return new Set();
  }
}

export function readUnitExempt() {
  return [...readExempt()];
}

// 体检面板里点「按原值保留」：记在本机，下次读数据不再纠正这条。
export function addUnitExempt(id) {
  const set = readExempt();
  set.add(String(id));
  try {
    localStorage.setItem(UNIT_EXEMPT_KEY, JSON.stringify([...set].slice(-200)));
  } catch {
    // 存储不可用（隐私模式）时只是记不住，下一轮会重新纠正，不阻断页面。
  }
  return [...set];
}

export function clearUnitExempt() {
  try {
    localStorage.removeItem(UNIT_EXEMPT_KEY);
  } catch {
    // 同上，忽略。
  }
}

const FIX_TEXT = {
  half: '按「元/斤」录入但记成了元/kg，已折半还原',
  double: '按「元/kg」录入但记成了元/斤，已折回',
  thousand: '按「元/吨」录入但漏了折算，已改为元/kg',
};

// 主入口：扫一遍全部报价，返回纠正结果与体检明细。
// 不修改入参；纠正后的条目是新对象，原值留在 priceFix 里。
export function auditUnitMixups(quotes = [], products = [], options = {}) {
  const exempt = options.exempt ? new Set(options.exempt.map(String)) : readExempt();
  const nameOf = new Map(products.map(p => [p.id, p.name]));
  const groups = new Map();
  for (const q of quotes) {
    if (!q || q.deleted_at || !num(q.price)) continue;
    const list = groups.get(q.product_id) || [];
    list.push(q);
    groups.set(q.product_id, list);
  }

  const rows = [];
  const midOf = new Map();
  for (const [productId, list] of groups) {
    const prices = list.map(q => num(q.price));
    const mid = median(prices);
    midOf.set(productId, mid);
    // 双峰组（一级品 / 二级品各一群）不做相对判定：这类组的中位价没有意义，
    // 拿到哪边都会把另一边当成「少一半」。组内低值占比超过上限就整组跳过。
    const lowShare = mid ? prices.filter(p => p / mid < 0.7).length / prices.length : 0;
    const bimodal = lowShare > LOW_SHARE_MAX;
    for (const q of list) {
      if (exempt.has(String(q.id))) continue;
      const price = num(q.price);
      const declared = declaredPrice(q.notes);
      const verdict = judgeDeclared(price, declared);
      let factor = null;
      let basis = '';
      let confidence = '';

      if (verdict === 'half') {
        factor = 2; basis = 'declared'; confidence = 'high';
      } else if (verdict === 'double') {
        factor = 0.5; basis = 'declared'; confidence = 'high';
      } else if (verdict === 'thousand') {
        factor = 0.001; basis = 'declared'; confidence = 'high';
      } else if (verdict === 'ok') {
        // 原文能对上就到此为止：这条是对的，别让统计口径再把它带偏。
        continue;
      } else if (!bimodal && list.length >= UNIT_GROUP_MIN && mid && !EXCLUDE.test(`${q.notes || ''} ${q.kind_label || ''} ${nameOf.get(productId) || ''}`)) {
        const ratio = price / mid;
        if (ratio >= HALF_BAND[0] && ratio <= HALF_BAND[1]) {
          factor = 2; basis = 'median'; confidence = 'medium';
        }
        if (factor) {
          const fixed = price * factor;
          // 纠正后应回到中位价附近（±40%）；偏离说明不是 2 倍关系，放弃。
          if (fixed / mid > 1.4 || mid / fixed > 1.4) {
            factor = null;
            basis = '';
          }
        }
      }

      // 绝对区间否决：产品名命中常识带时，纠正结果必须落在带宽的 0.5～2 倍内，
      // 否则更可能是真实的极端行情（产地差价、尾货），不能当单位错误处理。
      if (factor) {
        const band = kindBand(nameOf.get(productId), q.kind_label, q.category);
        if (band) {
          const fixed = price * factor;
          const [lo, hi] = band.band;
          if (fixed < lo * 0.5 || fixed > hi * 2) {
            factor = null;
            basis = '';
          }
        }
      }

      if (!factor) continue;
      const to = Math.round(price * factor * 100) / 100;
      if (!(to > 0)) continue;
      // 原文判定的理由按实际结论取；统计判定的理由只看倍数方向。
      const reason = basis === 'declared'
        ? FIX_TEXT[verdict] || FIX_TEXT.half
        : FIX_TEXT[factor === 2 ? 'half' : 'double'];
      rows.push({
        id: q.id,
        productId,
        productName: nameOf.get(productId) || q.product_id,
        supplier: q.supplier || '',
        province: q.province || '',
        from: price,
        to,
        factor,
        basis,
        confidence,
        mid,
        verdict,
        reason,
      });
    }
  }

  return { rows, byId: new Map(rows.map(row => [String(row.id), row])), hints: collectGroupHints(groups, nameOf, midOf) };
}

// 整组都按斤录入时，组内每条的比值都接近 1，逐条判定永远判不出来。
// 这类只能靠品类常识区间：中位价明显低于常识下限，就提示「整组可能按斤录」。
// 不自动加倍——整组翻倍是最大的一次性改动，必须由人确认。
function collectGroupHints(groups, nameOf, midOf) {
  const hints = [];
  for (const [productId, list] of groups) {
    const mid = midOf.get(productId);
    const band = kindBand(nameOf.get(productId));
    if (!band || !mid || list.length < UNIT_GROUP_MIN) continue;
    if (mid >= band.band[0] * 0.85) continue;
    hints.push({
      productId,
      productName: nameOf.get(productId) || productId,
      mid,
      count: list.length,
      band: band.band,
      suggested: Math.round(mid * 2 * 100) / 100,
    });
  }
  return hints;
}

// 把纠正结果套到报价上。返回新数组，原数组与原始对象都不动。
export function applyUnitMixups(quotes = [], audit) {
  const byId = audit?.byId;
  if (!byId || !byId.size) return quotes;
  return quotes.map(q => {
    const fix = byId.get(String(q.id));
    if (!fix) return q;
    return { ...q, price: fix.to, priceFix: { raw: fix.from, factor: fix.factor, basis: fix.basis, reason: fix.reason } };
  });
}

// 体检摘要：给面板显示用，避免页面自己数。
export function unitAuditSummary(audit, quotes = []) {
  const rows = audit?.rows || [];
  const total = quotes.filter(q => !q.deleted_at).length;
  return {
    total,
    fixed: rows.length,
    declared: rows.filter(row => row.basis === 'declared').length,
    median: rows.filter(row => row.basis === 'median').length,
    half: rows.filter(row => row.factor === 2).length,
    double: rows.filter(row => row.factor === 0.5).length,
  };
}
