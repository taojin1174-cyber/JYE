// 白条线索自动入库（2026-11-29）：
// 用户要求「白条鸡 / 白条鸭 / 白条鹅 / 白条猪，只要有白条就自动入库」，
// 并要求打开时能分清是系统入库还是人工入库、有效期默认一个月。
// 这里锁住三件事：哪些线索可以自动入库、自动入库的报价长什么样、人工路径不受影响。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQuickQuote, autoConvertible as autoConvertibleRaw, isWhiteStripLead, dedupeAutoQuotes, guardOutliers, guardPriceBand } from '../src/lead-quick.js';
import { validateQuote, addMonths } from '../src/core.js';

const TODAY = '2026-11-10';
// 判定里带了「原文发布超过 14 天不入库」，测试样本固定在某一天，必须把「今天」一起固定住。
const autoConvertible = (l, today = TODAY) => autoConvertibleRaw(l, today);

const base = {
  id: 'lead-auto-1',
  kind: 'supply',
  title: '白条鸭 冷冻整鸭 一级',
  price_text: '4.20 元/公斤',
  region_text: '山东聊城市',
  url: 'https://example.com/duck',
  source_name: '单一来源',
  published_on: '2026-11-09',
  category: '鸭',
  status: 'pending',
  details: '品类：白条鸭（冻品）；联系人：王老板；电话：13800138000；规格/单个重量：1.8 kg/只；原文货量：20 吨；鲜冻线索：冻品。',
};
const lead = overrides => ({ ...base, ...overrides });

test('白条类线索可自动入库，四个主力品类都认', () => {
  for (const title of ['白条鸡 冻品', '白条鸭 冷冻整鸭', '白条鹅 一级', '白条猪 冷鲜']) {
    assert.equal(isWhiteStripLead(lead({ title })), true, title);
    assert.equal(autoConvertible(lead({ title })).ok, true, title);
  }
});

test('非白条线索不自动入库：蛋苗、设备仍排除，部位货单独放行', () => {
  // 2026-11-30 规则变更：明确部位的货按独立产品入库（见下方「部位线索按独立产品入库」）。
  // 这里只保留真正该排除的蛋苗、设备、检测服务。
  const cases = ['白条鸭分级分选机', '鸭苗 出壳苗', '白条鸭检测服务'];
  for (const title of cases) {
    assert.equal(autoConvertible(lead({ title })).ok, false, title);
  }
  // 部位不是整只胴体，即使品类字段写了鹅也不该判成白条。
  assert.equal(isWhiteStripLead(lead({ title: '冻鹅掌', details: '品类：鹅（冻品）；' })), false);
});

test('白条但不满足入库前提时留人工：区间价、按只计价、地区不明、缺链接', () => {
  assert.match(autoConvertible(lead({ price_text: '4.20 - 4.50 元/公斤' })).reason, /单一单价/);
  assert.match(autoConvertible(lead({ price_text: '38 元/只' })).reason, /单一单价/);
  assert.match(autoConvertible(lead({ region_text: '聊城某冷库' })).reason, /省份/);
  assert.match(autoConvertible(lead({ url: '' })).reason, /原文链接/);
  assert.equal(autoConvertible(lead({ kind: 'market' })).ok, false, '行情资讯不是供货线索');
});

test('自动入库的报价：有效期默认一个月、带系统标记、可直接通过校验', () => {
  const q = buildQuickQuote(lead(), [], TODAY, { auto: true });

  assert.equal(q.ok, true, q.reasons.join('；'));
  assert.equal(q.quote.valid_until, addMonths(TODAY, 1));
  assert.equal(q.quote.valid_until, '2026-12-10');
  assert.equal(q.quote.collector_key, 'auto:lead-auto-1', '幂等键按线索生成');
  assert.equal(q.quote.status, 'approved');
  assert.equal(q.quote.source, 'engine');
  assert.match(q.quote.notes, /系统自动入库（整只胴体）/);
  assert.match(q.quote.notes, /有效期默认 1 个月（至 2026-12-10）/);
  assert.doesNotThrow(() => validateQuote(q.quote, [q.product], TODAY));
  // 确认卡上直接显示算好的到期日，不再让人选。
  const row = q.rows.find(r => r.label === '报价日 / 有效期');
  assert.equal(row.value, '2026-11-10 → 2026-12-10');
});

test('人工核实入库仍然不预设有效期，也不带自动入库标记', () => {
  const q = buildQuickQuote(lead(), [], TODAY);
  assert.equal(q.quote.valid_until, '');
  assert.equal(q.quote.collector_key, undefined);
  assert.match(q.quote.notes, /系统补全（可修改）/);
  assert.throws(() => validateQuote(q.quote, [q.product], TODAY), /有效期/);
});

test('同类白条线索复用已有规格，不因自动入库反复建产品', () => {
  const first = buildQuickQuote(lead(), [], TODAY, { auto: true });
  const second = buildQuickQuote(lead({ id: 'lead-auto-2', url: 'https://example.com/duck2' }), [first.product], TODAY, { auto: true });
  assert.equal(second.product.id, first.product.id);
  assert.equal(second.quote.product_id, first.product.id);
});

test('同一报价被多源重复采集时只入一条，过期的旧报价不占位', () => {
  const q = (id, price, over = {}) => ({
    id, product_id: 'frozen-white-goose', province: '山东', city: '潍坊市', price,
    supplier: '老李（供货方）', valid_until: '2026-12-10', status: 'approved', ...over,
  });
  const incoming = [q('a', 7), q('b', 7), q('c', 7), q('d', 7.5)];
  const existing = [
    q('old-active', 7),                        // 已有一条有效同价：新来的 7 元全部跳过
    q('old-expired', 9, { valid_until: '2026-11-01' }), // 已过期：允许同价重新入库
  ];
  const kept = dedupeAutoQuotes([...incoming, q('e', 9)], existing, '2026-11-29');
  assert.deepEqual(kept.map(x => x.id), ['d', 'e'], '7 元重复全部合并，9 元因旧记录过期可重新入一条');
});

test('价格明显偏离同产品的自动入库记录转为待确认，不直接进均价', () => {
  const q = (id, price) => ({ id, product_id: 'frozen-white-goose', price, status: 'approved', valid_until: '2026-12-10', notes: '' });
  const batch = [q('a', 14), q('b', 13.5), q('c', 15), q('bad', 1.9), q('guangdong', 33)];
  guardOutliers(batch, [], '2026-11-29');
  const bad = batch.find(x => x.id === 'bad');
  assert.equal(bad.status, 'pending', '1.9 元/kg 远低于中位价，应转待确认');
  assert.match(bad.notes, /明显低于同产品参考价.*转为待确认/);
  assert.equal(batch.find(x => x.id === 'guangdong').status, 'approved', '地区高价属正常差价，不拦');
  assert.ok(batch.filter(x => x.id !== 'bad').every(x => x.status === 'approved'), '正常价不受影响');
});

test('已过期样本不参与参考价，样本不足三条时不做偏离判断', () => {
  const q = (id, price, valid) => ({ id, product_id: 'p', price, status: 'approved', valid_until: valid, notes: '' });
  const batch = [q('x', 30, '2026-12-10'), q('y', 3, '2026-12-10')];
  guardOutliers(batch, [q('old', 3, '2026-11-01')], '2026-11-29');
  assert.ok(batch.every(x => x.status === 'approved'), '只有两条候选、旧样本已过期，不做判断');
});

// 2026-11-30：鸡的线索数量不比鹅少（同批 96 vs 94），自动入库却是 0 vs 89。
// 根因是判定要求标题含「白条」，而鸡的供货标题写品种名（清远鸡 / 三黄鸡）。
// 下面三条锁住「整只品种名等同胴体」「按品种分线」「单位写错的高价要拦」。
const chicken = overrides => lead({
  id: 'lead-chicken-1',
  category: '鸡',
  title: '清远鸡 冻品 整只',
  price_text: '16 元/公斤',
  region_text: '广东清远市',
  url: 'https://example.com/chicken',
  details: '品类：鸡（冻品）；联系人：陈老板；电话：13900139000；规格/单个重量：1.3 kg/只；原文货量：5 吨；鲜冻线索：冻品。',
  ...overrides,
});

test('整只品种名等同白条胴体：清远鸡 / 三黄鸡 / 黄油鸡可自动入库', () => {
  for (const title of ['清远鸡 冻品 整只', '二级三黄鸡', '黄油鸡（清远鸡）', '散养土鸡 整只']) {
    assert.equal(isWhiteStripLead(chicken({ title })), true, title);
    assert.equal(autoConvertible(chicken({ title })).ok, true, title);
  }
});

test('明确部位独立入库；熟食切割与无法归类的零碎仍不入库', () => {
  // 2026-12-01「全部部位都要上」：鸡胸、鸡腿已从排除名单移入独立产品，各自算价。
  for (const title of ['鸡胸肉 冷冻', '单冻琵琶腿']) {
    assert.equal(autoConvertible(chicken({ title })).ok, true, title);
  }
  // 鸡脚筋、烧鸡、鸡块没有对应的可比产品，归进去会拉平均价，继续留人工。
  for (const title of ['鸡脚筋', '烧鸡 清远鸡', '清远鸡块']) {
    assert.equal(autoConvertible(chicken({ title })).ok, false, title);
  }
});

test('整只鸡按品种分产品线，品种差价不混成一条均价', () => {
  const ids = ['清远鸡', '清远麻鸡', '三黄鸡'].map(t =>
    buildQuickQuote(chicken({ title: t }), [], TODAY, { auto: true }).product);
  assert.deepEqual(ids.map(p => p.id), ['frozen-qingyuan-chicken', 'frozen-qingyuan-ma-chicken', 'frozen-sanhuang-chicken']);
  assert.deepEqual(ids.map(p => p.name), ['清远鸡', '清远麻鸡', '三黄鸡']);
  // 规格必须是可比文本，否则入库也不进均价。
  assert.ok(ids.every(p => p.spec === '白条整只'));
});

test('单位写错的高价转待确认，真实地区差价不拦', () => {
  const q = (id, price, pid = 'frozen-qingyuan-chicken') => ({ id, product_id: pid, price, status: 'approved', valid_until: '2026-12-10', notes: '' });
  const batch = [q('a', 16), q('b', 15), q('c', 17), q('typo', 12000), q('guangdong', 35)];
  guardOutliers(batch, [], '2026-11-30');
  assert.equal(batch.find(x => x.id === 'typo').status, 'pending', '12000 元/公斤是元/吨写错，应转待确认');
  assert.match(batch.find(x => x.id === 'typo').notes, /明显高于同产品参考价/);
  assert.equal(batch.find(x => x.id === 'guangdong').status, 'approved', '地区差价不拦');
});

test('旧帖不入库：站内搜索按相关度排，第 20 页还翻得到 8 月的价', () => {
  const fresh = autoConvertible(lead({ published_on: '2026-11-28' }), '2026-11-30');
  const old = autoConvertible(lead({ published_on: '2026-08-24' }), '2026-11-30');
  const edge14 = autoConvertible(lead({ published_on: '2026-11-16' }), '2026-11-30');
  const edge15 = autoConvertible(lead({ published_on: '2026-11-15' }), '2026-11-30');
  assert.equal(fresh.ok, true, '两天前的帖照常入库');
  assert.equal(edge14.ok, true, '正好 14 天仍在窗口内');
  assert.equal(edge15.ok, false, '第 15 天起按旧帖处理');
  assert.match(edge15.reason, /旧帖/);
  assert.equal(old.ok, false);
  assert.match(old.reason, /98 天前/);
  // 原文没写日期时不猜，仍按可入库处理（与人工核实流程一致）。
  assert.equal(autoConvertible(lead({ published_on: '' }), '2026-11-30').ok, true);
});

test('品类常识价格带：元/斤写成元/公斤的鸭价转待确认，正常价放行', () => {
  const q = (id, price) => ({ id, product_id: 'duck-frozen', price, status: 'approved', notes: '' });
  const batch = [q('dirty', 4.5), q('ok', 9.2), q('low', 3.5), q('high', 26)];
  guardPriceBand(batch, new Map(batch.map(x => [x.id, '白条鸭'])));
  assert.equal(batch.find(x => x.id === 'dirty').status, 'pending');
  assert.match(batch.find(x => x.id === 'dirty').notes, /常识区间 3\.00–10\.00 元\/市斤/, '提示按元/市斤给出，与录入展示口径一致');
  assert.equal(batch.find(x => x.id === 'ok').status, 'approved');
  assert.equal(batch.find(x => x.id === 'low').status, 'pending');
  assert.equal(batch.find(x => x.id === 'high').status, 'pending');
  // 没有登记价格带的产品不误伤。
  const other = [{ id: 'p', product_id: 'frozen-pigeon', price: 60, status: 'approved', notes: '' }];
  guardPriceBand(other, new Map([['p', '鸽子']]));
  assert.equal(other[0].status, 'approved');
});

// 2026-11-30 晚（需求 08–10）：行情总览里猪、牛、羊、鸽长期没有数据。
// 根因之一是部位货被一刀切挡在自动入库外，而猪牛羊的货源恰恰主要在部位上。
// 这里锁住「部位单独成产品、不与白条混算」这件事。
test('部位线索按独立产品入库，不并入白条均价', () => {
  const cases = [
    { title: '母猪寸排 冷冻 一级', cat: '排骨', id: 'frozen-pig-ribs' },
    { title: '3603猪手 冷冻', cat: '猪手', id: 'frozen-pig-trotter' },
    { title: '巴西2015牛腩', cat: '牛腩', id: 'frozen-beef-brisket' },
    { title: '澳洲686大羊后腿', cat: '羊腿', id: 'frozen-lamb-leg' },
    { title: '羔羊排 冷冻', cat: '羊排', id: 'frozen-lamb-rack' },
  ];
  for (const c of cases) {
    const l = lead({
      title: c.title,
      price_text: '48.50 元/公斤',
      published_on: '2026-11-28',
      details: `品类：${c.cat}（冻品）；联系人：王老板；电话：13800138000；规格/单个重量：20 kg/箱；原文货量：5 吨；鲜冻线索：冻品。`,
    });
    assert.equal(autoConvertible(l, '2026-11-30').ok, true, `${c.title} 应可自动入库`);
    const q = buildQuickQuote(l, [], '2026-11-30', { auto: true });
    assert.equal(q.ok, true, `${c.title}: ${q.reasons.join('；')}`);
    assert.equal(q.quote.product_id, c.id, `${c.title} 应归到独立部位产品`);
    assert.match(q.quote.notes, /可比部位/);
  }
});

test('笼统大词与混杂骨件仍不自动入库', () => {
  // 搜「排骨」整页里混着龙骨块（5.5 元/kg）、尾骨块（5.8），与寸排（27.5）差 5 倍，不能并价。
  for (const title of ['龙骨块', '尾骨块', '大块牛肉', '牛肉馅']) {
    assert.equal(autoConvertible(lead({ title, published_on: '2026-11-28', details: '品类：待核实（冻品）；' }), '2026-11-30').ok, false, title);
  }
});
