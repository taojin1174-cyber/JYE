import test from 'node:test';
import assert from 'node:assert/strict';
import {
  factoryMissing, isFactoryComplete, factorySourceKind, factoryStats,
  filterFactories, provincesOf, lastCollectedAt, SOURCE_LABEL,
} from '../src/factory-view.js';

const rows = [
  { id: 1, name: '山东甲食品有限公司', province: '山东', city: '潍坊', address: '山东省潍坊市某路 1 号', products: '速冻调理食品、肉丸', certifications: 'SC、HACCP', verify_status: 'verified', data_origin: 'web', source_url: 'https://www.example.com/a', collected_at: '2026-12-01T20:00:00Z' },
  { id: 2, name: '河南乙食品有限公司', province: '河南', city: '', address: '', products: '预制菜', verify_status: 'unverified', data_origin: 'web', source_url: 'https://foodtalks.cn/company/1', collected_at: '2026-12-02T01:00:00Z' },
  { id: 3, name: '广东丙食品厂', province: '广东', city: '广州', address: '广州市某工业园', products: '', verify_status: 'verified', data_origin: 'import', source_url: '', collected_at: '' },
];

test('缺项判定只看省份、地址、产品三项', () => {
  assert.deepEqual(factoryMissing(rows[0]), []);
  assert.deepEqual(factoryMissing(rows[1]), ['address']);
  assert.deepEqual(factoryMissing(rows[2]), ['products']);
  assert.equal(isFactoryComplete(rows[0]), true);
  assert.equal(isFactoryComplete(rows[1]), false);
});

test('来源按域名分三类，政务站与名录要能分开', () => {
  assert.equal(factorySourceKind('https://www.samr.gov.cn/x'), 'gov');
  assert.equal(factorySourceKind('https://www.foodtalks.cn/company/1'), 'directory');
  assert.equal(factorySourceKind('https://www.example.com/a'), 'official');
  assert.equal(factorySourceKind(''), 'unknown');
  assert.equal(SOURCE_LABEL.directory, '行业名录');
});

test('统计：总数、待核实、资料不全、覆盖省份', () => {
  const s = factoryStats(rows);
  assert.equal(s.total, 3);
  assert.equal(s.unverified, 1);
  assert.equal(s.incomplete, 2);
  assert.equal(s.provinces, 3);
  assert.equal(s.web, 2);
});

test('筛选：关键词覆盖名称/产品/地区，省份与只看缺项可叠加', () => {
  assert.equal(filterFactories(rows, { keyword: '肉丸' }).length, 1);
  assert.equal(filterFactories(rows, { keyword: '山东' }).length, 1);
  assert.equal(filterFactories(rows, { province: '河南' }).length, 1);
  assert.equal(filterFactories(rows, { onlyIncomplete: true }).length, 2);
  assert.equal(filterFactories(rows, { province: '河南', onlyIncomplete: true }).length, 1);
  assert.equal(filterFactories(rows, { keyword: '不存在' }).length, 0);
});

test('省份按出现次数降序，最近采集时间取最大值', () => {
  const p = provincesOf([...rows, { province: '河南' }]);
  assert.equal(p[0].name, '河南');
  assert.equal(p[0].n, 2);
  assert.equal(lastCollectedAt({ factories: rows }), '2026-12-02T01:00:00.000Z');
  assert.equal(lastCollectedAt({ factories: [] }), '');
});
