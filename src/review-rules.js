// 系统核价规则（2026-12-02 / 1202-02、03、05）
//
// 用户要求：待确认太多，报价统一由系统审核，不再需要人工干预。
// 规则集中在这一个文件里，三处共用，避免出现「页面一套、云端脚本一套」：
//   1) 采集脚本 scripts/auto-import-white-strip.mjs 入库前判定；
//   2) 历史待确认清理 scripts/auto-review-quotes.mjs；
//   3) 页面自动入库（无服务端时的兜底）。
//
// 判定只做两件事：放行可信报价，拒收明显不可能的报价。拒收不是删除——
// 异常记录不写进 quotes，原文仍留在 collection_items 里，随时可以重新核对。
//
// 价格单位：quotes.price 一律是元/kg（与 core.js 口径一致）。

import { dayString, provinces, hasComparableSpec } from './core.js';

export const REVIEW_VERSION = 'system-1';
// 低于同产品参考价 45% 视为单位写错（元/斤当元/kg）或品类错配；偏高放到 3 倍，
// 因为广东三十几元与山东十四元是真实地区差价（约 2.3 倍），拦了会把正常报价全打成异常。
export const LOW_RATIO = 0.45;
export const HIGH_RATIO = 3;
// 参考样本少于 3 条时中位价没有代表性，只走绝对区间。
export const MIN_REFERENCE = 3;

// 品类常识区间（元/kg，出厂含税不含运）。只用于兜住「物理上不可能」的价格，
// 所以下限取常识下限的一半、上限放宽到两倍——真实地区差价不拦。
export const CATEGORY_BAND = {
  '白条鸡': [5, 25], '三黄鸡': [5, 25], '黄油鸡': [5, 25], '清远鸡': [10, 32], '清远麻鸡': [10, 32],
  '白条鸭': [6, 20], '白条鹅': [8, 35], '老鹅': [8, 35],
  '猪肉': [10, 32], '白条猪': [10, 32], '牛肉': [30, 75], '羊肉': [30, 80], '鸽子': [12, 45],
};
const BAND_LOW = 0.5;
const BAND_HIGH = 2;

const median = list => {
  const values = list.map(Number).filter(v => Number.isFinite(v)).sort((a, b) => a - b);
  if (!values.length) return null;
  const half = Math.floor(values.length / 2);
  return values.length % 2 ? values[half] : (values[half - 1] + values[half]) / 2;
};

const supplierKey = value => String(value || '').trim().toLowerCase();
const round = value => Math.round(Number(value) * 100) / 100;

// 报价是否可以进入均价：产品存在、规格可比、价格为正、日期合法、省份可识别。
// 这些是数据库本身也要求的硬条件，系统核价只是把「不满足」翻译成可读原因。
function hardCheck(quote, products, today) {
  if (!quote) return '报价不存在';
  if (!(Number(quote.price) > 0)) return '价格缺失或为 0';
  const product = (products || []).find(p => p.id === quote.product_id);
  if (!product) return '产品规格已被移除';
  if (!hasComparableSpec(product)) return `「${product.name}」规格待核实，无法计入均价`;
  if (!provinces.includes(String(quote.province || ''))) return '报价省份无法识别';
  if (!String(quote.supplier || '').trim()) return '缺少供应商或市场名称';
  const on = String(quote.quoted_on || '');
  const until = String(quote.valid_until || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on) || on > today) return '报价日期无效或晚于今天';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < on) return '有效期无效或早于报价日';
  return '';
}

// 核一条报价。reference 是当前已入库的有效报价（用于同产品中位价与重复判定）。
// 返回 { status, reason, rule, mid }，status 只有 approved / rejected 两种——
// 系统核价不产生「待确认」，这正是 1202-03 要求的效果。
export function auditQuote(quote, { products = [], reference = [], today = dayString() } = {}) {
  const hard = hardCheck(quote, products, today);
  if (hard) return { status: 'rejected', reason: hard, rule: 'hard', mid: null };

  const product = products.find(p => p.id === quote.product_id);
  const price = Number(quote.price);
  const peers = (reference || []).filter(q =>
    q && q.product_id === quote.product_id && q.id !== quote.id &&
    q.status === 'approved' && !q.deleted_at && q.valid_until >= today && Number(q.price) > 0
  );

  // 去重：同产品 + 同省 + 同市 + 同供应商 + 同价，只留一条。
  // 采集端会把同一份报价反复抓回来（实测最多 26 次），重复入库会把样本数拉偏。
  const dup = peers.find(q =>
    q.province === quote.province && String(q.city || '') === String(quote.city || '') &&
    supplierKey(q.supplier) === supplierKey(quote.supplier) && Number(q.price) === price
  );
  if (dup) return { status: 'rejected', reason: '重复报价（同产品、地区、供应商与价格已入库）', rule: 'duplicate', mid: null };

  const mid = peers.length >= MIN_REFERENCE ? median(peers.map(q => q.price)) : null;
  if (mid) {
    if (price < mid * LOW_RATIO) {
      return {
        status: 'rejected',
        reason: `${round(price)} 元/kg 低于同产品参考价 ${round(mid)} 元/kg 的 ${Math.round(LOW_RATIO * 100)}%，疑似把元/斤当成元/kg 录入`,
        rule: 'low', mid,
      };
    }
    if (price > mid * HIGH_RATIO) {
      return {
        status: 'rejected',
        reason: `${round(price)} 元/kg 高于同产品参考价 ${round(mid)} 元/kg 的 ${HIGH_RATIO} 倍，疑似把元/吨当成元/kg 录入`,
        rule: 'high', mid,
      };
    }
  }

  // 绝对区间兜底：一批数据整体错时，中位价自己也跟着错，相对判定就拦不住了。
  const band = CATEGORY_BAND[product.name];
  if (band) {
    if (price < band[0] * BAND_LOW) {
      return { status: 'rejected', reason: `${round(price)} 元/kg 低于「${product.name}」常识下限，单位或品类可能写错`, rule: 'band', mid };
    }
    if (price > band[1] * BAND_HIGH) {
      return { status: 'rejected', reason: `${round(price)} 元/kg 高于「${product.name}」常识上限，单位可能写错`, rule: 'band', mid };
    }
  }

  return { status: 'approved', reason: '', rule: '', mid };
}

// 批量核价：同批内先放行的记录会成为后面的参考，避免整批互相看不到参考价。
export function auditQuotes(quotes, { products = [], reference = [], today = dayString() } = {}) {
  const pool = [...(reference || [])];
  const out = [];
  for (const quote of quotes || []) {
    const result = auditQuote(quote, { products, reference: pool, today });
    out.push({ quote, ...result });
    if (result.status === 'approved') pool.push({ ...quote, status: 'approved' });
  }
  return out;
}

// 给界面用的一句话摘要：系统核价到底放行了多少、拒收多少、拒收原因各几条。
export function auditSummary(results = []) {
  const rows = Array.isArray(results) ? results : [];
  const rejected = rows.filter(r => r.status === 'rejected');
  const byRule = rejected.reduce((acc, r) => { acc[r.rule || 'other'] = (acc[r.rule || 'other'] || 0) + 1; return acc; }, {});
  return { total: rows.length, approved: rows.length - rejected.length, rejected: rejected.length, byRule };
}
