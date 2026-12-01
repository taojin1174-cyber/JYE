// 价格口径自检（2026-12-02）
// 只测判定与还原，不涉及数据库：库里的记录永远不动，改的是交给页面的副本。
import test from 'node:test';
import assert from 'node:assert/strict';
import { declaredPrice, judgeDeclared, auditUnitMixups, applyUnitMixups, unitAuditSummary, kindBand, HALF_BAND } from '../src/unit-guard.js';

const q = (id, price, notes = '', extra = {}) => ({ id, product_id: 'p1', price, notes, ...extra });
const product = [{ id: 'p1', name: '鸡 · 白条鸡 · 冻品' }];

test('备注标价原文：认得出元/斤、元/公斤、元/吨，不把货量当价格', () => {
  assert.deepEqual(declaredPrice('标价：12.90元/公斤；信息日期：2026-11-10'), { value: 12.9, unit: 'kg' });
  assert.deepEqual(declaredPrice('标价：8.5 元/斤；货量：10000 公斤'), { value: 8.5, unit: 'jin' });
  assert.deepEqual(declaredPrice('标价：9000元/吨'), { value: 9000, unit: 'ton' });
  assert.equal(declaredPrice('货量：10000 公斤；没有标价'), null);
});

test('原文比对：斤价没乘 2 判 half，乘过 2 判 ok，吨价漏换算判 thousand', () => {
  assert.equal(judgeDeclared(8.5, { value: 8.5, unit: 'jin' }), 'half');
  assert.equal(judgeDeclared(17, { value: 8.5, unit: 'jin' }), 'ok');
  assert.equal(judgeDeclared(12.9, { value: 12.9, unit: 'kg' }), 'ok');
  assert.equal(judgeDeclared(9000, { value: 9000, unit: 'ton' }), 'thousand');
  assert.equal(judgeDeclared(9, { value: 9000, unit: 'ton' }), 'ok');
});

test('同规格中位价：落在半价带才还原，且纠正后必须回到中位附近', () => {
  const quotes = [q('a', 15), q('b', 16), q('c', 15.5), q('d', 16.2), q('e', 7.8)];
  const audit = auditUnitMixups(quotes, product, { exempt: [] });
  assert.equal(audit.rows.length, 1, '只有 7.8 那条被还原');
  assert.equal(audit.rows[0].id, 'e');
  assert.equal(audit.rows[0].to, 15.6);
  assert.equal(audit.rows[0].basis, 'median');
  // 其余四条不能被动：本来就在中位价附近。
  assert.ok(!audit.byId.has('a'));
});

test('多一倍只在有原文佐证时折回；统计路径不猜，避免砍掉真实高价', () => {
  // 元/kg 当元/斤录会明显高于常识，入库护栏和人工审核本来就能拦；
  // 只靠「是中位价两倍」去折半，会把土猪、散养这类真实高价砍掉。
  const stat = [q('a', 16), q('b', 15.5), q('c', 16.2), q('d', 15.8), q('e', 32)];
  assert.equal(auditUnitMixups(stat, product, { exempt: [] }).rows.length, 0, '没有原文不动手');

  const noted = [...stat.slice(0, 4), q('e', 32, '标价：16元/公斤')];
  const audit = auditUnitMixups(noted, product, { exempt: [] });
  assert.equal(audit.rows.length, 1);
  assert.equal(audit.rows[0].id, 'e');
  assert.equal(audit.rows[0].to, 16);
  assert.equal(audit.rows[0].basis, 'declared');
});

test('样本不足 5 条不判：宁可漏，不能把真实低价当单位错误', () => {
  const quotes = [q('a', 15), q('b', 16), q('c', 8)];
  assert.equal(auditUnitMixups(quotes, product, { exempt: [] }).rows.length, 0);
  assert.ok(HALF_BAND[0] < 0.533 && 0.533 < HALF_BAND[1], '0.53 本来落在判定带里，缺的是样本量');
});

test('双峰组（一级品/二级品各一群）整组跳过', () => {
  // 6 条 12 元 + 4 条 6 元的二级品：中位价 12，6/12=0.5 正好在带里，
  // 但这不是单位错误，是两种货。低值占比 40% 超过上限，整组不判。
  const quotes = [
    ...[1, 2, 3, 4, 5, 6].map(i => q('h' + i, 12)),
    ...[1, 2, 3, 4].map(i => q('l' + i, 6)),
  ];
  assert.equal(auditUnitMixups(quotes, product, { exempt: [] }).rows.length, 0);
});

test('次级品 / 毛禽 / 按只计价不参与相对判定', () => {
  const base = [q('a', 12), q('b', 12.2), q('c', 11.8), q('d', 12.1)];
  const cases = [
    q('x', 6, '产品：二级三黄鸡 标价：6元/公斤'),
    q('y', 6, '产品：毛鸡 标价：6元/公斤'),
    q('z', 6, '按只计价 6元/只'),
  ];
  for (const row of cases) {
    assert.equal(auditUnitMixups([...base, row], product, { exempt: [] }).rows.length, 0, `${row.id} 不该被还原`);
  }
});

test('原文能对上就不再用中位价推翻：正确的记录不能被统计口径带偏', () => {
  // notes 明写 15 元/公斤，就是 15 元/kg；同组其他三条 30 是另一回事，不能反过来改这条。
  const quotes = [q('a', 15, '标价：15元/公斤'), q('b', 30), q('c', 30), q('d', 31)];
  const audit = auditUnitMixups(quotes, product, { exempt: [] });
  assert.ok(!audit.byId.has('a'), '有原文佐证的记录不参与统计判定');
});

test('常识区间否决：整组价格都远低于常识带时不做加倍，避免把脏数据放大一倍', () => {
  // 白条鸡常识带 5–25 元/kg。这一组中位价只有 2，说明整组是脏价或毛禽价，
  // 这时候按「少一半」加倍只会把错误做成两倍错误，宁可不判。
  const quotes = [q('a', 2), q('b', 2.1), q('c', 1.9), q('d', 2.2), q('e', 1)];
  const audit = auditUnitMixups(quotes, product, { exempt: [] });
  assert.ok(!audit.byId.has('e'), '加倍后仍是 2 元/kg，远离常识带，不纠正');
  assert.equal(kindBand('鸡 · 白条鸡 · 冻品').key, '白条鸡');
});

test('豁免名单里的记录不再还原', () => {
  const quotes = [q('a', 15), q('b', 16), q('c', 15.5), q('d', 16.2), q('e', 7.8)];
  assert.equal(auditUnitMixups(quotes, product, { exempt: ['e'] }).rows.length, 0);
});

test('还原只改副本：入参数组与原始记录都保持原值', () => {
  const quotes = [q('a', 15), q('b', 16), q('c', 15.5), q('d', 16.2), q('e', 7.8)];
  const audit = auditUnitMixups(quotes, product, { exempt: [] });
  const fixed = applyUnitMixups(quotes, audit);
  assert.equal(quotes[4].price, 7.8, '原数组不被改写');
  assert.equal(fixed[4].price, 15.6);
  assert.equal(fixed[4].priceFix.raw, 7.8);
  assert.equal(fixed[0].priceFix, undefined, '未命中的记录不带纠正标记');
  assert.notEqual(fixed, quotes, '返回新数组，避免和 store 里的缓存互相污染');
});

test('摘要统计分得清原文判定与统计判定', () => {
  const quotes = [q('a', 15), q('b', 16), q('c', 15.5), q('d', 16.2), q('e', 7.8), q('f', 8.2, '标价：8.2元/斤')];
  const audit = auditUnitMixups(quotes, product, { exempt: [] });
  const stat = unitAuditSummary(audit, quotes);
  assert.equal(stat.total, 6);
  assert.equal(stat.fixed, audit.rows.length);
  assert.equal(stat.declared, 1, '只有带标价原文的那条是确定性的');
  assert.equal(stat.half, audit.rows.filter(row => row.factor === 2).length);
});
