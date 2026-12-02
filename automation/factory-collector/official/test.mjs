// 官方名单采集器的单测。跑：node automation/factory-collector/official/test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLicense, classify, MAJOR_NAMES } from './sc-code.mjs';
import { tableToObjects } from './xlsx.mjs';
import { parseTables, pickListTable, rowsToObjects } from './html-table.mjs';
import { mergeOfficialRows } from './collect-official.mjs';
import { FACTORY_CATEGORIES } from '../../../src/factory-view.js';

// 真实证号：SC + 类别(3位) + 41(河南) + 14(郑州) + 顺序 + 校验

test('证号解析：类别、省份都能取出来', () => {
  const info = parseLicense('SC10441140200093');
  assert.equal(info.major, 104);
  assert.equal(info.majorName, '肉制品');
  assert.equal(info.province, '河南');
});

test('证号解析：QS 旧号、空值、添加剂段都不算坏，只是不属于 13 类', () => {
  assert.equal(parseLicense(''), null);
  assert.equal(parseLicense('QS411402010001'), null);
  assert.equal(parseLicense('SC20141052300197').majorName, '食品添加剂');
});

test('肉制品按品种明细细分：腌腊→腊味，调理→调理肉制品，其余→肉制品', () => {
  assert.equal(classify('SC10441140200093', '腌腊肉制品:腊肠;腊肉').category, '腊味');
  assert.equal(classify('SC10441140200093', '预制调理肉制品:速冻肉串').category, '调理肉制品');
  assert.equal(classify('SC10441140200093', '热加工熟肉制品:酱卤肉制品').category, '肉制品');
  // 明细什么都没有时，证上写的就是肉制品，不猜
  assert.equal(classify('SC10441140200093', '').category, '肉制品');
});

test('速冻食品按品种明细细分：饺子/包点/面点', () => {
  assert.equal(classify('SC11141140200093', '速冻面米制品:速冻饺子').category, '饺子');
  assert.equal(classify('SC11141140200093', '速冻面米制品:速冻包子、馒头').category, '包点');
  assert.equal(classify('SC11141140200093', '速冻面米制品:其他').category, '面点');
  assert.equal(classify('SC11141140200093', '速冻调制食品:毛肚').category, '火锅食材');
});

test('能一一对应的类别不猜', () => {
  assert.equal(classify('SC12441140200093', '糕点').category, '烘焙糕点');
  assert.equal(classify('SC12541140200093', '豆制品').category, '豆制品');
  assert.equal(classify('SC12241140200093', '干制水产品').category, '水产制品');
  assert.equal(classify('SC11941140200093', '蛋制品').category, '蛋制品');
  assert.equal(classify('SC10341140200093', '调味料').category, '调味品');
});

test('不在 13 类里的一律丢弃，不写「其他」', () => {
  for (const [major, why] of [[105, '乳制品'], [106, '饮料'], [116, '蔬菜制品'], [115, '酒类'], [127, '保健食品'], [201, '食品添加剂']]) {
    const r = classify(`SC${major}41140200093`, '');
    assert.equal(r.category, null, `${why} 不该被归进任何标准大类`);
    assert.equal(typeof r.reason, 'string');
  }
});

test('分类结果必须落在资源中心那 14 类里（两边不能各写一套）', () => {
  const majors = Object.keys(MAJOR_NAMES).map(Number);
  for (const m of majors) {
    for (const text of ['', '腊肠', '饺子', '包子', '豆制品', '糕点', '调味料', '毛肚', '干制水产品', '蛋制品', '预制菜']) {
      const r = classify(`SC${m}41140200093`, text);
      if (r.category !== null) assert.ok(FACTORY_CATEGORIES.includes(r.category), `${m}/${text} → ${r.category} 不在 14 类里`);
    }
  }
});

test('表头两行时选命中最多的那行（河南表的坑）', () => {
  const rows = [
    ['2026年6月食品生产许可获证企业名单'],
    ['序号', '企业名称', '单位地址', '单位地址', '许可内容', '证书编号'],          // 合并表头
    ['序号', '企业名称', '住所', '生产地址', '产品类别', '类别名称', '品种明细', '证书编号'], // 真实表头
    ['1', '郑州某食品有限公司', '郑州市X路', '郑州市X路1号', '肉制品', '腌腊肉制品', '腊肠', 'SC10441140200093'],
  ];
  const { header, objects } = tableToObjects(rows, { headerHints: ['企业名称', '品种明细', '许可证', '地址'] });
  assert.ok(header.includes('品种明细'));
  assert.equal(objects.length, 1);
  assert.equal(objects[0]['品种明细'], '腊肠');
});

test('HTML 表格：从多张表里挑最像名单的那张', () => {
  const html = `
    <table><tr><td>导航</td><td>首页</td></tr><tr><td>新闻</td><td>更多</td></tr></table>
    <table>
      <tr><th>序号</th><th>单位名称</th><th>生产许可证编号</th><th>地址</th><th>食品类别</th></tr>
      <tr><td>1</td><td>山东某食品有限公司</td><td>SC10337152100260</td><td>阳谷县某路</td><td>调味品</td></tr>
    </table>`;
  assert.equal(parseTables(html).length, 2);
  const t = pickListTable(html, ['企业名称', '单位名称', '许可证', '食品类别', '地址']);
  const { objects } = rowsToObjects(t);
  assert.equal(objects.length, 1);
  assert.equal(objects[0]['单位名称'], '山东某食品有限公司');
});

test('同一家企业多张证合并成一条，别在库里存成两家', () => {
  const merged = mergeOfficialRows([
    { name: '某食品有限公司', credit_code: '91410103MA3X569J97', province: '河南', city: '郑州', products: '调味品｜调味料', license: 'SC10341140200093', address: 'A' },
    { name: '某食品有限公司', credit_code: '91410103MA3X569J97', province: '河南', city: '郑州', products: '肉制品｜酱卤', license: 'SC10441140200093', address: '' },
  ]);
  assert.equal(merged.length, 1);
  assert.ok(merged[0].products.includes('调味品'));
  assert.ok(merged[0].products.includes('肉制品'));
  assert.equal(merged[0].address, 'A');
});
