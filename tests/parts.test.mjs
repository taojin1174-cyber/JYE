// 部位维度（2026-11-30）：产品规格下拉按部位分组，白条（整只）排第一并作为选定品类后的默认。
// 这些断言锁住「部位识别」和「默认落点」，避免以后再加品类时把整只与部位又混回一条。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partOf, groupByPart, defaultProductId, isWholeCarcass, partsFor, DEFAULT_PART } from '../src/parts.js';

const p = (category, name, state = '冻品', spec = '') => ({ id: `${category}-${name}-${state}`, category, name, state, spec });

test('整只胴体识别为白条，部位各自归类', () => {
  const cases = [
    [p('鸡', '白条鸡', '冻品', '白条整只'), '白条'],
    [p('鹅', '白条鹅', '鲜品', '整鹅 · 3–4 kg/只'), '白条'],
    [p('鸡', '白羽鸡', '鲜品', '白条整鸡 · 1–1.5 kg/只'), '白条'],
    [p('猪', '猪肉', '鲜品', '胴体 · 一级'), '白条'],
    [p('鸡', '鸡腿'), '腿'],
    [p('鸡', '鸡胸肉'), '胸'],
    [p('鸭', '鸭翅'), '翅'],
    [p('鹅', '鹅掌'), '掌'],
    [p('鸡', '鸡爪'), '爪'],
    [p('鸡', '鸡胗'), '胗'],
    [p('猪', '五花肉'), '五花'],
    [p('猪', '排骨'), '排骨'],
    [p('羊', '羊腿', '冻品', '带骨后腿'), '腿'],
  ];
  for (const [product, want] of cases) assert.equal(partOf(product), want, `${product.name} / ${product.spec}`);
});

test('部位优先于整只：整鸡腿算腿，不算白条', () => {
  // 「整鸡腿」同时含「整鸡」与「腿」，按部位判才符合采购口径。
  assert.equal(partOf(p('鸡', '整鸡腿')), '腿');
  assert.equal(partOf(p('鸡', '白条鸡翅')), '翅');
});

test('分组时白条永远排第一，其余按品类部位表顺序', () => {
  const list = [p('鸡', '鸡爪'), p('鸡', '白条鸡', '冻品', '白条整只'), p('鸡', '鸡腿'), p('鸡', '鸡胸肉')];
  const groups = groupByPart(list, '鸡');
  assert.equal(groups[0][0], DEFAULT_PART, '白条在第一组');
  // 2026-12-01 起顺序跟随 src/catalog.js 的部位字典（按货源量排），不再写死具体次序。
  const expected = partsFor('鸡').filter(part => part !== DEFAULT_PART && ['爪', '腿', '胸'].includes(part));
  assert.deepEqual(groups.map(([part]) => part), [DEFAULT_PART, ...expected]);
});

test('同部位内鲜品排在冻品前，便于先看鲜品比价', () => {
  const list = [p('鸡', '鸡腿', '冻品'), p('鸡', '鸡腿', '鲜品')];
  const [[, rows]] = groupByPart(list, '鸡');
  assert.deepEqual(rows.map(r => r.state), ['鲜品', '冻品']);
});

test('默认选中项是该品类的白条；没有白条时退回第一个产品', () => {
  const withWhite = [p('鸡', '鸡腿'), p('鸡', '白条鸡', '冻品', '白条整只')];
  assert.equal(defaultProductId(withWhite), '鸡-白条鸡-冻品');
  assert.equal(isWholeCarcass(withWhite[1]), true);
  assert.equal(isWholeCarcass(withWhite[0]), false);

  const partsOnly = [p('鸡', '鸡腿'), p('鸡', '鸡胸肉')];
  assert.equal(defaultProductId(partsOnly), '鸡-鸡腿-冻品');
  assert.equal(defaultProductId([]), '');
});

test('未登记的品类也给一套「白条 + 部位」结构，不会退化成自由文本', () => {
  const parts = partsFor('兔');
  assert.equal(parts[0], DEFAULT_PART);
  assert.ok(parts.length >= 3);
  assert.equal(partsFor('鸡').includes('胗'), true);
});
