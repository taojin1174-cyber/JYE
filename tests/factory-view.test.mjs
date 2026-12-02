import test from 'node:test';
import assert from 'node:assert/strict';
import {
  factoryMissing, isFactoryComplete, factorySourceKind, factoryStats,
  filterFactories, provincesOf, lastCollectedAt, SOURCE_LABEL,
  factoryRating, factoryCategory, factoryOem, factoryQuality, filterResourceRows, FACTORY_CATEGORIES,
  resourceFacets, resourceStats, paginateRows, factoryDetailFields,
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

// ---------- 资源中心（与美而美研发平台同版式）的派生口径 ----------

const rcRows = [
  { id: 1, name: '广东甲食品', province: '广东', city: '佛山', products: '腊肠、腊肉', certifications: 'BRC、HACCP', contact_phone: '13800000001', contact_name: '张经理', oem_status: 'yes' },
  { id: 2, name: '山东乙食品', province: '山东', city: '潍坊', products: '速冻调理肉串', certifications: 'HACCP', oem_status: 'pending' },
  { id: 3, name: '河南丙食品', province: '河南', city: '', products: '包子、馒头', certifications: '', oem_status: 'no' },
  { id: 4, name: '广东丁食品', province: '广东', city: '广州', products: '豆腐、豆干', certifications: 'ISO22000', oem_status: 'yes' },
];

test('评级按认证推导：A=国际认证，B=HACCP/ISO22000，C=其它，无认证不评级', () => {
  assert.equal(factoryRating({ certifications: 'BRC、HACCP' }), 'A');
  assert.equal(factoryRating({ certifications: 'FSSC22000' }), 'A');
  assert.equal(factoryRating({ certifications: 'HACCP' }), 'B');
  assert.equal(factoryRating({ certifications: 'ISO22000' }), 'B');
  assert.equal(factoryRating({ certifications: 'SC' }), 'C');
  assert.equal(factoryRating({ certifications: '' }), '');
});

test('官方 SC 名单的品类标注优先于关键词：明细里出现糕点也不能把预制菜改判', () => {
  // 官方名单的 products 以「类名｜…」开头，类名是按许可证编号判的，比关键词可靠
  assert.equal(factoryCategory({ products: '预制菜｜方便食品：烘烤类糕点:酥类' }), '预制菜');
  assert.equal(factoryCategory({ products: '腊味｜腌腊肉制品：腊肠' }), '腊味');
  assert.equal(factoryCategory({ products: '水产制品｜干制水产品' }), '水产制品');
  // 没有标注的照旧走关键词，别把普通记录也当成官方标注
  assert.equal(factoryCategory({ products: '速冻水饺' }), '饺子');
});

test('标准大类：只归到参考页那 14 类，腊肠不能被更宽的肉制品抢走', () => {
  assert.equal(factoryCategory({ products: '腊肠、腊肉' }), '腊味');
  assert.equal(factoryCategory({ products: '香肠' }), '腊味');
  assert.equal(factoryCategory({ products: '火腿肠' }), '肉制品');
  assert.equal(factoryCategory({ products: '速冻水饺' }), '饺子');
  assert.equal(factoryCategory({ products: '包子、馒头' }), '包点');
  assert.equal(factoryCategory({ products: '挂面、米粉' }), '面点');
  assert.equal(factoryCategory({ products: '速冻调理肉串' }), '调理肉制品');
  assert.equal(factoryCategory({ products: '豆腐、豆干' }), '豆制品');
  assert.equal(factoryCategory({ products: '鱼丸、虾滑' }), '水产制品');
  assert.equal(factoryCategory({ products: '毛肚、黄喉' }), '火锅食材');
  assert.equal(factoryCategory({ products: '咸鸭蛋' }), '蛋制品');
  assert.equal(factoryCategory({ products: '蛋糕、面包' }), '烘焙糕点');
  assert.equal(factoryCategory({ products: '酱油、豆瓣酱' }), '调味品');
  // 分不到 14 类里任何一类的，一律进「其他」，不再出现「未分类」「食用油脂」这类参考页没有的名字。
  assert.equal(factoryCategory({ products: '食用油' }), '其他');
  assert.equal(factoryCategory({ products: '不明产品' }), '其他');
  assert.deepEqual(
    [...new Set(['陈皮普洱', '食用油', '不明产品'].map((p) => factoryCategory({ products: p })))],
    ['其他'],
  );
  // 下拉 14 项一个不多一个不少，顺序与参考页一致。
  assert.deepEqual(FACTORY_CATEGORIES, ['腊味', '饺子', '包点', '面点', '调理肉制品', '肉制品', '豆制品', '预制菜', '水产制品', '蛋制品', '烘焙糕点', '火锅食材', '调味品', '其他']);
});

test('代工状态只认 yes/no，未知一律待确认', () => {
  assert.equal(factoryOem({ oem_status: 'yes' }), 'yes');
  assert.equal(factoryOem({ oem_status: 'no' }), 'no');
  assert.equal(factoryOem({ oem_status: 'pending' }), 'pending');
  assert.equal(factoryOem({}), 'pending');
});

test('完整度按原始字段计算，派生项不计入', () => {
  const full = { province: 'x', address: 'x', contact_name: 'x', contact_phone: 'x', products: 'x', license: 'x', certifications: 'x', capacity: 'x', scale: 'x', area: 'x', personnel: 'x', moq: 'x', lead_time: 'x', price_range: 'x', communication: 'x', notes: 'x' };
  assert.equal(factoryQuality(full).score, 100);
  assert.equal(factoryQuality({}).score, 0);
  const q = factoryQuality({ province: '广东', products: '腊肠' });
  assert.ok(q.score > 0 && q.score < 100);
  assert.ok(q.missing.includes('工厂地址'));
});

test('资源中心筛选：关键词/品类/省份/城市/评级/代工可叠加', () => {
  assert.equal(filterResourceRows(rcRows, { keyword: '腊肠' }).length, 1);
  assert.equal(filterResourceRows(rcRows, { province: '广东' }).length, 2);
  assert.equal(filterResourceRows(rcRows, { city: '广东|广州' }).length, 1);
  assert.equal(filterResourceRows(rcRows, { category: '包点' }).length, 1);
  assert.equal(filterResourceRows(rcRows, { category: '腊味' }).length, 1);
  assert.equal(filterResourceRows(rcRows, { rating: 'A' }).length, 1);
  assert.equal(filterResourceRows(rcRows, { rating: 'unrated' }).length, 1);
  assert.equal(filterResourceRows(rcRows, { oem: 'yes' }).length, 2);
  assert.equal(filterResourceRows(rcRows, { province: '广东', oem: 'yes' }).length, 2);
  assert.equal(filterResourceRows(rcRows, { province: '山东', oem: 'yes' }).length, 0);
});

test('分面统计给出候选值与条数，常用项在前', () => {
  const f = resourceFacets(rcRows);
  assert.equal(f.provinces[0].name, '广东');
  assert.equal(f.provinces[0].count, 2);
  assert.equal(f.cities.length, 3);
  // 14 类全部列出、顺序固定；没有数据的类是 0 条，不从下拉里消失。
  assert.equal(f.categories.length, 14);
  assert.equal(f.categories[0].name, '腊味');
  assert.equal(f.categories[0].count, 1);
  assert.equal(f.categories.find((x) => x.name === '肉制品').count, 0);
  assert.equal(f.categories[13].name, '其他');
});

test('分页每页 24 条，页码越界自动收回', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ id: i + 1 }));
  const p1 = paginateRows(many, 1);
  assert.equal(p1.rows.length, 24);
  assert.equal(p1.pageCount, 3);
  assert.equal(paginateRows(many, 99).page, 3);
  assert.equal(paginateRows(many, 0).page, 1);
});

test('统计四格：总数、A级、可代工、当前结果', () => {
  const s = resourceStats(rcRows, 2);
  assert.equal(s.total, 4);
  assert.equal(s.gradeA, 1);
  assert.equal(s.oem, 2);
  assert.equal(s.matching, 2);
});

test('详情字段按参考页顺序，空值不渲染', () => {
  const fields = factoryDetailFields({ province: '广东', products: '腊肠', certifications: 'BRC' });
  const labels = fields.map(([k]) => k);
  assert.deepEqual(labels.slice(0, 5), ['地区 / 省份', '系统评级', '资料完整度', '待补充项目', '标准大类']);
  assert.ok(!labels.includes('工厂地址'), '空字段不应出现在详情里');
});
