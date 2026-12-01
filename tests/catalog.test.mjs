// 品类/部位单一目录（2026-12-01）：锁住「全部部位都要上」这条需求的五处联动。
// 过去采集词、归类、部位下拉、导入白名单、自动入库各写一份，扩词时改一处漏四处；
// 这里断言它们确实从同一份目录派生，任何一个环节掉队都会失败。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG, KEYWORDS, CATS, CAT_DESC, CAT_OF, PART_PRODUCT, PAGE_CAP,
  PARTS_BY_CATEGORY, partsFor, classifyTitle, DEFAULT_PART,
} from '../src/catalog.js';
import { classify as scrapeClassify } from '../scripts/roujiaosuo-scrape.mjs';

test('猪鸡鸭鹅全部常见部位都在下拉字典里，白条仍排第一', () => {
  const expected = {
    猪: ['五花', '肘', '耳', '皮', '心', '肚', '腰', '头', '肝', '肠', '舌', '后腿', '前腿', '里脊'],
    鸡: ['爪', '翅', '腿', '胸', '脖', '胗', '架', '肠', '心', '肝'],
    鸭: ['掌', '胸', '翅', '头', '腿', '胗', '肠', '脖', '舌', '肝', '锁骨'],
    鹅: ['翅', '掌', '肠', '肝', '头', '胗', '胸'],
  };
  for (const [species, parts] of Object.entries(expected)) {
    const list = partsFor(species);
    assert.equal(list[0], DEFAULT_PART, `${species} 白条应在第一位`);
    for (const part of parts) assert.ok(list.includes(part), `${species} 缺部位 ${part}`);
    assert.ok(list.includes('其他'), `${species} 应有兜底「其他」`);
  }
});

test('每个采集词都有页数上限，标签与产品 id 无重复', () => {
  const labels = CATS;
  assert.equal(new Set(labels).size, labels.length, '品名标签不能重复');
  const ids = Object.values(PART_PRODUCT).map(p => p.id);
  assert.equal(new Set(ids).size, ids.length, '产品 id 不能重复');
  for (const kw of KEYWORDS) assert.ok(PAGE_CAP[kw] > 0, `采集词 ${kw} 缺页数上限`);
  for (const cat of labels) {
    assert.ok(CAT_DESC[cat], `${cat} 缺详情描述`);
    assert.ok(CAT_OF[cat], `${cat} 缺大类映射`);
  }
});

test('采集端归类与目录归类一致：新增部位能单独成标，不再并进白条', () => {
  const cases = [
    ['冷冻猪肝 一级', '猪肝'],
    ['白条猪五花肉', '五花肉'],
    ['母猪前腿肉', '猪前腿'],
    ['新鲜猪肘子', '猪肘'],
    ['冷冻鸡爪 20kg', '鸡爪'],
    ['白条鸡腿', '鸡腿'],
    ['鸭掌 冻品', '鸭掌'],
    ['仔鹅胗', '鹅胗'],
    ['白条鹅掌', '鹅掌'],
    ['清远麻鸡', '清远麻鸡'],
    ['母猪寸排 冷冻', '排骨'],
    ['3603猪手 冷冻', '猪手'],
  ];
  for (const [title, want] of cases) {
    assert.equal(classifyTitle(title), want, `目录归类 ${title}`);
    assert.equal(scrapeClassify({ title }), want, `采集端归类 ${title}`);
    assert.ok(CATS.includes(want), `${want} 不在导入白名单，采集后会被丢弃`);
    assert.ok(PART_PRODUCT[want] || want.startsWith('白条') || want === '清远麻鸡', `${want} 没有独立产品`);
  }
});

test('骨碎和肉馅不归类，避免与寸排/肉块并价', () => {
  for (const title of ['龙骨块', '尾骨块', '牛肉馅', '猪肉丸']) {
    assert.equal(classifyTitle(title), '', `${title} 不应归类`);
    assert.equal(scrapeClassify({ title }), '', `${title} 不应被采集端归类`);
  }
});

test('整只与部位识别不串味：整鸡腿算腿，白条鸡算白条', () => {
  assert.equal(CATALOG['猪'].whole[0].label, '白条猪');
  assert.equal(classifyTitle('白条猪'), '白条猪');
  assert.equal(classifyTitle('白条猪五花肉'), '五花肉', '部位优先于整只');
  assert.equal(classifyTitle('白条鸡'), '白条鸡');
});
