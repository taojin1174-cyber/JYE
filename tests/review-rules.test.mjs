// 系统核价规则（2026-12-02 / 1202-02、03、05）
// 用户要求：报价不再人工逐条确认，由系统直接审定。
// 这些用例锁住「哪些放行、哪些拒收」，避免以后调阈值时把正常地区差价误杀。
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditQuote, auditQuotes, auditSummary, LOW_RATIO, HIGH_RATIO } from '../src/review-rules.js';
import { dayString, addMonths } from '../src/core.js';

const today = dayString();
const products = [
  { id: 'p-chicken', category: '鸡', name: '白条鸡', state: '冻品', spec: '白条整只' },
  { id: 'p-unknown', category: '鸡', name: '白条鸡', state: '鲜品', spec: '规格待核实' },
  { id: 'p-pork', category: '猪', name: '猪肉', state: '鲜品', spec: '白条猪 · 一级' },
];

const base = {
  id: 'q1', product_id: 'p-chicken', supplier: '潍坊禽业', province: '山东', city: '潍坊',
  price: 14, basis: 'factory', source: 'engine', status: 'pending',
  quoted_on: today, valid_until: addMonths(today, 1), notes: '',
};

const approved = (over = {}) => ({
  ...base, id: 'ref-1', status: 'approved', supplier: `参考${Math.random().toString(36).slice(2, 7)}`,
  price: 14, ...over,
});

test('正常报价直接通过，不产生待确认', () => {
  const result = auditQuote({ ...base, price: 14.2 }, { products, reference: [], today });
  assert.equal(result.status, 'approved');
  assert.equal(result.reason, '');
});

test('低于同产品参考价 45% 判为单位写错，直接拒收', () => {
  const refs = [approved({ id: 'r1', price: 14 }), approved({ id: 'r2', price: 15 }), approved({ id: 'r3', price: 13 })];
  const result = auditQuote({ ...base, supplier: '新供应商', price: 6 }, { products, reference: refs, today });
  assert.equal(result.status, 'rejected');
  assert.equal(result.rule, 'low');
  assert.match(result.reason, /元\/斤当成元\/kg/);
  assert.ok(6 < 14 * LOW_RATIO);
});

test('高于参考价 3 倍判为吨价当公斤价，直接拒收', () => {
  const refs = [approved({ id: 'r1', price: 14 }), approved({ id: 'r2', price: 15 }), approved({ id: 'r3', price: 13 })];
  const result = auditQuote({ ...base, supplier: '写错的供应商', price: 12000 }, { products, reference: refs, today });
  assert.equal(result.status, 'rejected');
  assert.equal(result.rule, 'high');
  assert.match(result.reason, /元\/吨/);
  assert.ok(12000 > 14 * HIGH_RATIO);
});

test('真实地区差价不拦：广东 30 元 vs 山东 14 元仍在 3 倍以内', () => {
  const refs = [approved({ id: 'r1', price: 14 }), approved({ id: 'r2', price: 13 }), approved({ id: 'r3', price: 15 })];
  const result = auditQuote({ ...base, supplier: '广东鹅场', province: '广东', city: '广州', price: 32 }, { products, reference: refs, today });
  assert.equal(result.status, 'approved');
});

test('参考样本不足 3 条时不做相对判定，避免首条数据被误杀', () => {
  const refs = [approved({ id: 'r1', price: 14 })];
  const result = auditQuote({ ...base, supplier: '新供应商', price: 6 }, { products, reference: refs, today });
  assert.equal(result.status, 'approved');
});

test('同产品、同地区、同供应商、同价的重复报价只留一条', () => {
  const refs = [approved({ id: 'r1', supplier: '潍坊禽业', province: '山东', city: '潍坊', price: 14 })];
  const result = auditQuote({ ...base, price: 14 }, { products, reference: refs, today });
  assert.equal(result.status, 'rejected');
  assert.equal(result.rule, 'duplicate');
});

test('规格待核实的产品不能进均价，核价阶段就拒收', () => {
  const result = auditQuote({ ...base, product_id: 'p-unknown' }, { products, reference: [], today });
  assert.equal(result.status, 'rejected');
  assert.equal(result.rule, 'hard');
  assert.match(result.reason, /规格待核实/);
});

test('省份识别不了、日期晚于今天都拒收', () => {
  const province = auditQuote({ ...base, province: '火星' }, { products, reference: [], today });
  assert.equal(province.status, 'rejected');
  const future = auditQuote({ ...base, quoted_on: '2099-01-01' }, { products, reference: [], today });
  assert.equal(future.status, 'rejected');
});

test('整批都偏低时靠常识区间兜底，不把 1.9 元/kg 当正常价', () => {
  // 参考价本身也偏低（整批录错），相对判定失效，绝对区间仍要拦住。
  const refs = [1.9, 2.1, 2.0].map((price, i) => approved({ id: `bad-${i}`, price, product_id: 'p-chicken' }));
  const result = auditQuote({ ...base, supplier: '另一家', price: 1.9 }, { products, reference: refs, today });
  assert.equal(result.status, 'rejected');
  assert.equal(result.rule, 'band');
});

test('批量核价：先放行的记录会成为后面的参考', () => {
  const rows = [
    { ...base, id: 'a', supplier: '甲', price: 14 },
    { ...base, id: 'b', supplier: '乙', price: 13.5 },
    { ...base, id: 'c', supplier: '丙', price: 13.8 },
    { ...base, id: 'd', supplier: '丁', price: 6 },
  ];
  const results = auditQuotes(rows, { products, reference: [], today });
  assert.equal(results.find(r => r.quote.id === 'a').status, 'approved');
  assert.equal(results.find(r => r.quote.id === 'b').status, 'approved');
  assert.equal(results.find(r => r.quote.id === 'c').status, 'approved');
  const summary = auditSummary(results);
  assert.equal(summary.total, 4);
  assert.equal(summary.approved, 3);
  assert.equal(summary.rejected, 1);
  assert.ok(summary.byRule.low >= 1);
});

test('核价只返回 approved / rejected，不再产生 pending 队列', () => {
  const inputs = [
    { ...base, id: 'ok', supplier: '甲' },
    { ...base, id: 'bad', supplier: '乙', price: 1 },
    { ...base, id: 'no-spec', product_id: 'p-unknown' },
  ];
  for (const row of inputs) {
    const result = auditQuote(row, { products, reference: [approved({ id: 'r1' }), approved({ id: 'r2' }), approved({ id: 'r3' })], today });
    assert.ok(['approved', 'rejected'].includes(result.status));
  }
});
