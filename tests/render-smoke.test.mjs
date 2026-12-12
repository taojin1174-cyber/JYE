import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settingsLock } from '../src/settings-lock.js';
import { accessLock } from '../src/access-lock.js';
import { config } from '../config.js';
import { dayString, shiftDay, addMonths } from '../src/core.js';

// 本机模式的数据键名，由 config.localTrial 决定；用于预置「已入库」等历史状态。
const DATA_KEY = config.localTrial ? 'hqt-trial-data-v2' : 'hqt-data-v2';

const snapshot = JSON.parse(readFileSync(new URL('./fixtures/leads.json', import.meta.url), 'utf8'));

// 2026-12-10：让 fixture 日期跟着「今天」走，避免测试数据随时间腐化。
// published_on / fetched_at 统一改为「今天 − N 天」，N 按原先后顺序循环 0/1/2/3，
// 保留原来的先后相对关系；断言里的价格、标题不变。
const today = dayString();
snapshot.items.forEach((it, i) => {
  const d = shiftDay(today, -(i % 4));
  it.published_on = d;
  it.fetched_at = `${d}T01:00:00.000Z`;
});

// 最小 DOM 桩：只验证模块能完整启动、4 个 hash 页面都能渲染出正确结构。
function stubDom(hash, { unlocked = true, data = snapshot, storage = {}, discovery = null } = {}) {
  // 全站访问门：默认按「已解锁」启动，另有一条用例验证未解锁时只显示密码页。
  const memory = new Map([[`hqt-access:/:${accessLock.verifier.slice(0, 16)}`, 'unlocked'], ...Object.entries(storage)]);
  if (!unlocked) memory.clear();
  const unlockedKey = `hqt-settings:/:${settingsLock.verifier.slice(0, 16)}`;
  const session = new Map([[unlockedKey, 'unlocked']]);
  const el = () => ({ innerHTML: '', textContent: '', open: false, classList: { add() {}, remove() {} }, showModal() { this.open = true; }, close() { this.open = false; }, querySelector: () => null, addEventListener() {} });
  const clicks = [], changes = [];
  const app = el(), toast = el(), dialog = el();
  // 历史查询只重绘结果区；给这两个选择器最小桩，才能验证输入关键词后其余记录被滤掉。
  const results = el(), card = { ...el(), set outerHTML(html) { app.innerHTML = html; } };
  globalThis.document = {
    querySelector: sel => sel === '#app' ? app : sel === '#toast' ? toast : sel === '#dialog' ? dialog : sel === '[data-improve-results]' ? results : sel === '[data-improve-card]' ? card : null,
    addEventListener: (type, fn) => { if (type === 'click') clicks.push(fn); if (type === 'change') changes.push(fn); },
    // 风格切换要往 <html data-skin> 上写；给个最小的 dataset 桩，才能断言「切了就生效」。
    documentElement: { dataset: {} },
  };
  globalThis.window = { addEventListener() {} };
  globalThis.location = { hash, pathname: '/', reload() {} };
  globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
  globalThis.sessionStorage = { getItem: k => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: k => session.delete(k) };
  // 采集快照走 data/discovery.json，其余请求（云端表）走 data；两者结构不同，需要分开供给。
  globalThis.fetch = async input => {
    const url = typeof input === 'string' ? input : String(input?.href || input?.url || input);
    if (discovery && url.includes('discovery.json')) return { ok: true, json: async () => discovery };
    return { ok: true, json: async () => data };
  };
  app.__click = dataset => {
    const target = { dataset, closest: sel => (sel === 'button,a' ? target : null) };
    for (const fn of clicks) fn({ target });
  };
  app.__change = (dataset, value) => {
    const target = { dataset, value, id: '', files: [] };
    for (const fn of changes) fn({ target });
  };
  app.__results = results;
  return app;
}

const cases = [
  // 2026-11-28 采购比价并入总览：一页里既有筛选行、品类卡片、走势，也有原来的报价表。
  // 参数区默认收起，首屏只有顶栏一行入口；下拉里的「全部品类」要点筛选才出现。
  // 2026-11-30 需求：录入报价 / 导出数据挪进「系统设置」，总览顶栏只留两个页签 + 筛选。
  ['overview', ['均价走势', '供货报价', '筛选', '记录改进方案']],
  ['compare', ['供货报价']],
  // 2026-12-12 需求：底栏新增「观物研创」，站内展示选品参谋快照与小红书采集状态。
  ['guanwu', ['观物研创', '社媒反馈', '小红书', '微博', '打开小红书', '本期选品立项', '档期推演', '系统状态', '数据可信度', '采集源', '推演窗口']],
  ['settings', ['自动采集线索', '已处理', '数据中心', '基础设置']],
  // 2026-12-01 风格调改：基础设置顶部一张卡，两个风格点哪个全站切哪个。
  ['settings/general', ['管理品类', '导入备份', '此设备（未上传）', '产品库', '改进建议', '最近入库', '风格调改', 'APPLE 风', '暖纸食艺', '现代清爽', '极简精密']],
  // 2026-11-30 需求：右上角账户入口并入系统设置，作为「账户」栏目。
  // 同页下半部分是员工与权限：本机模式下给说明，连上团队数据库后才是可操作的账号表。
  ['settings/account', ['账户', '当前账号', '访问保护', '退出访问', '员工与权限', '连接团队数据库后']],
];

for (const [hash, markers] of cases) {
  test(`页面 #${hash} 正常渲染且不再重复大标题`, async () => {
    const app = stubDom('#' + hash);
    await import(`../src/app.js?route=${encodeURIComponent(hash)}`);
    assert.ok(app.innerHTML.length > 500, '页面内容过短，可能启动失败');
    assert.doesNotMatch(app.innerHTML, /暂时无法读取数据|页面暂未加载完成/);
    assert.doesNotMatch(app.innerHTML, /class="page-heading"|<h1>行情总览|MARKET OVERVIEW/);
    for (const marker of markers) assert.match(app.innerHTML, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    // 来源中心在密码解锁后本来就展示出处；前台三页必须零出处。
    if (!hash.startsWith('settings')) assert.doesNotMatch(app.innerHTML, /roujiaosuo\.com|cnfowl\.com|禽网|畜牧总站|肉交所/);
  });
}

test('站点名：总览页标签只有「肉价通」，内页才加页面前缀', async () => {
  stubDom('#overview');
  await import('../src/app.js?route=site-title-overview');
  assert.equal(globalThis.document.title, '肉价通', '总览页浏览器标签应只显示站点名');

  stubDom('#settings');
  await import('../src/app.js?route=site-title-settings');
  assert.equal(globalThis.document.title, '系统设置 · 肉价通', '内页保留页面前缀，便于区分标签页');
});

test('改进建议：悬浮球角标与面板显示待处理条数', async () => {
  // 待处理记录存在 localStorage（hqt-improve-v1），离线/试用模式下不读云端表。
  const notes = [
    { id: 'note-1', content: '第一条', module: '行情总览', created_at: '2026-12-12T00:00:00Z', status: 'open' },
    { id: 'note-2', content: '第二条', module: '行情总览', created_at: '2026-12-12T00:01:00Z', status: 'open' },
  ];
  const app = stubDom('#overview', { storage: { 'hqt-improve-v1': JSON.stringify(notes) } });
  await import('../src/app.js?route=note-badge');
  assert.match(app.innerHTML, /class="note-badge"[^>]*data-note-badge>2</, '悬浮球应带待处理条数角标');
  assert.match(app.innerHTML, /已录入 2 条待处理/, '面板底部应写明条数');
  assert.match(app.innerHTML, /aria-label="记录改进方案，已有 2 条待处理"/, '读屏也要能听到条数');
});

test('改进建议：没有待处理记录时不加角标', async () => {
  const app = stubDom('#overview');
  await import('../src/app.js?route=note-badge-empty');
  assert.doesNotMatch(app.innerHTML, /data-note-badge/, '空列表不该挂角标');
  assert.match(app.innerHTML, /暂无待处理记录/);
});

test('基础设置页：七个面板是可折叠卡片，产品库带删除入口', async () => {
  const app = stubDom('#settings/general');
  await import('../src/app.js?route=settings-fold');
  const html = app.innerHTML;
  const folds = html.match(/<details class="panel fold[ "]/g) || [];
  assert.equal(folds.length, 7, '产品库/数据来源/统计口径/数据备份/账户与权限/改进建议/最近入库都应是折叠卡片');
  assert.ok(!/<section class="panel">/.test(html), '基础设置不应再有不可折叠的面板');
  assert.match(html, /data-delete-product="/, '产品库应提供删除按钮');
  assert.match(html, /data-action="add-product"/, '产品库应保留添加按钮');
  // 收起态是紧凑入口卡：图标块 + 标题 + 一行副标题，副标题不能放在 h2 里（会被窄屏样式隐藏）。
  assert.equal((html.match(/class="fold-icon"/g) || []).length, 7, '七张卡都应有图标块');
  assert.equal((html.match(/class="fold-title"/g) || []).length, 7, '七张卡都应有标题容器');
  assert.match(html, /<small>[\d]+ 个规格<\/small>/, '产品库应显示规格数量');
  assert.match(html, /<small>人工确认后入库<\/small>/);
  assert.match(html, /<h2>最近入库<\/h2>/, '最近入库应作为折叠卡收在这里，不再占用总览页');
  // 2026-12-02（1202-04）：账户功能收进基础设置，不再单独占一个栏目。
  assert.match(html, /data-account-fold/, '账户与权限应是基础设置里的折叠卡');
  assert.match(html, /<h2>账户与权限<\/h2>/);
  assert.match(html, /data-action="lock-access"/, '账户卡里保留退出访问');
});

test('1201-02/03 数据中心：来源目录与线索标题默认折叠', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=1201-data-center-fold');
  const html = app.innerHTML;
  assert.match(html, /<details class="panel fold source-catalog"/, '来源目录应改成可折叠卡片');
  assert.doesNotMatch(html, /<details class="panel fold source-catalog"[^>]*\sopen/, '来源目录默认必须收起');
  assert.match(html, /class="lead-title-fold"/, '原文产品 / 标题应包在原生 details 里');
  assert.doesNotMatch(html, /<details class="lead-title-fold"\s+open/, '标题默认必须收起');
  assert.match(html, /class="lead-title-clamp"/, '收起态应显示两行截断标题');
});

test('改进建议：管理员两页都有右下角悬浮球，面板写明自动归入的版块', async () => {
  const app = stubDom('#overview');
  await import('../src/app.js?route=note-orb');
  const html = app.innerHTML;
  assert.match(html, /class="note-orb"/, '管理员应看到右下角悬浮球');
  assert.match(html, /data-action="note-toggle"[^>]*aria-expanded="false"/, '默认收起，且有展开状态');
  assert.match(html, /class="note-ring"/, '恢复原来的悬浮球视觉');
  assert.match(html, /id="improve-form"/, '点开只留一个输入框和提交');
  // 版块自动识别：总览页记的就归到行情总览，不需要使用者自己选。
  assert.match(html, /class="note-spot"[^>]*>行情总览/);
  assert.match(html, /data-action="note-history"[^>]*>查历史记录/, '悬浮球直接给历史查询入口，不再让人去设置里翻');
  assert.match(html, /class="shell has-note"/, '页脚要给悬浮球让出位置');
  assert.doesNotMatch(html, /<select[^>]*improve-form|name="module"/, '不再让使用者手选版块');
});

test('悬浮球弹窗：有待处理条目时提供「复制清单」，且不会误提交表单', async () => {
  const storage = { 'hqt-improve-v1': JSON.stringify([
    { id: 'n1', module: '行情总览', context: '鸡 · 白条鸡', content: '品类卡片字太小', status: 'open', created_at: '2026-11-30T05:18:00.000Z' },
  ]) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=note-orb-copy');
  const html = app.innerHTML;
  // 1212-01：复制全部只复制当前待处理，复制完即清空，不再混入已处理旧记录。
  assert.match(html, /data-action="note-copy"[^>]*>复制全部</, '弹窗里应能复制全部待处理记录');
  assert.match(html, /type="button" data-action="note-copy"/, '复制不能触发表单提交');
  assert.match(html, /复制成功后待处理即清空/, '复制后应清空待处理，避免下次累积重复复制');
  assert.match(html, /已有 1 条/, '弹窗提示当前条目数');
  assert.match(html, /data-action="note-open-editor"[^>]*>编辑</, '弹窗里能直接去卡片编辑');
});

test('基础设置：改进建议按版块分组，复制并清空按钮在同一条底部', async () => {
  const storage = {
    'hqt-improve-v1': JSON.stringify([
      { id: 'n1', module: '行情总览', context: '鸡 · 白条鸡', content: '品类卡片字太小', status: 'open', created_at: '2026-11-30T05:18:00.000Z' },
      { id: 'n2', module: '系统设置 · 基础设置', context: '', content: '产品库删除按钮太靠右', status: 'open', created_at: '2026-11-30T05:20:00.000Z' },
    ]),
  };
  const app = stubDom('#settings/general', { storage });
  await import('../src/app.js?route=improve-card');
  const html = app.innerHTML;
  assert.match(html, /data-improve-card/, '改进建议应是基础设置里的一张折叠卡');
  assert.match(html, /2 条待处理/);
  assert.match(html, /<h3>行情总览<small>1 条<\/small><\/h3>/, '按版块分组，抬头就是版块名');
  assert.match(html, /品类卡片字太小/, '原文照录');
  assert.match(html, /class="improve-ctx">鸡 · 白条鸡</, '总览记录带上当时的品类与规格');
  assert.match(html, /11-30 13:18/, '按北京时间显示记录时间');
  assert.match(html, /data-action="note-copy"/, '复制入口只有一个');
  // 2026-11-30：取走动作有两个——复制到剪贴板、下载成 .md（攒批后交给 AI 读文件）。
  assert.match(html, /data-action="note-download"[^>]*>下载并清空</, '应能下载成文件并清空待处理');
  assert.match(html, /data-action="note-tab" data-tab="open"/, '应有待处理视图');
  assert.match(html, /data-action="note-tab" data-tab="archived"/, '应有已处理（留底）视图');
  assert.match(html, /class="improve-tab active" data-action="note-tab" data-tab="open"/, '默认停在待处理');
  assert.match(html, /data-improve-query="keyword"/, '有待处理/已处理共用的关键词查询框');
  assert.match(html, /data-improve-query="module"[^>]*>[\s\S]*全部版块/, '可按版块查询');
  assert.match(html, /data-improve-query="month"[^>]*>[\s\S]*全部月份/, '可按月份查询');
  assert.match(html, /data-action="note-query-clear"/, '可一键清空查询');
  assert.match(html, /data-improve-count[^>]*>共 2 条/, '显示当前条数');
  assert.match(html, /只留最近 20 条/, '说明已处理只留 20 条，超出覆盖最早的');
  // 1212-01：待处理视图的「复制全部」= 复制 + 清空；已处理视图才是只读复制。
  assert.match(html, /data-action="note-copy"[^>]*>复制全部</, '卡片里能一键复制全部待处理记录');
  assert.doesNotMatch(html, /data-action="note-copy-all"[^>]*>复制全部</, '待处理视图不再出现只读的复制全部');
  assert.equal((html.match(/data-action="note-edit"/g) || []).length, 2, '待处理每条都有编辑入口');
  assert.match(html, /data-action="note-edit"[^>]*data-note-id="n1"/, '编辑按钮带记录 id');
});

test('基础设置：点「编辑」就地改正文，保存走 store.updateImprovement', async () => {
  const storage = { 'hqt-improve-v1': JSON.stringify([
    { id: 'n1', module: '行情总览', context: '鸡 · 白条鸡', content: '品类卡片字太小', status: 'open', created_at: '2026-11-30T05:18:00.000Z' },
  ]) };
  const app = stubDom('#settings/general', { storage });
  await import('../src/app.js?route=improve-edit');
  app.__click({ action: 'note-edit', noteId: 'n1' });
  const html = app.innerHTML;
  assert.match(html, /data-note-edit="n1"/, '编辑态应把正文换成输入框');
  assert.match(html, /品类卡片字太小<\/textarea>/, '输入框预填原正文');
  assert.match(html, /data-action="note-save-edit"[^>]*data-note-id="n1"/, '有保存按钮');
  assert.match(html, /data-action="note-edit-cancel"/, '有取消按钮');
  app.__click({ action: 'note-edit-cancel' });
  assert.doesNotMatch(app.innerHTML, /data-note-edit="n1"/, '取消后回到只读');
});

test('基础设置：本机归档的历史在「已处理」可见，输入关键词即时过滤', async () => {
  const app = stubDom('#settings/general', { storage: { 'hqt-improve-archive-v1': JSON.stringify([
    { id: 'a1', module: '行情总览', context: '猪 · 猪排骨', content: '猪排骨报价偏低', status: 'archived', created_at: '2026-11-30T02:00:00.000Z', archived_at: '2026-12-01T02:00:00.000Z' },
    { id: 'a2', module: '系统设置 · 基础设置', context: '', content: '导出按钮靠右', status: 'archived', created_at: '2026-11-30T02:00:00.000Z', archived_at: '2026-11-30T03:00:00.000Z' },
  ]) } });
  await import('../src/app.js?route=improve-archive-query');
  app.__click({ action: 'note-tab', tab: 'archived' });
  let html = app.innerHTML;
  assert.match(html, /已处理 <b>2<\/b>/, '本机归档的历史要能查到，不再一片空白');
  assert.match(html, /猪排骨报价偏低/, '归档原话照录');
  assert.match(html, /12-01 10:00/, '已处理显示归档时间（北京时间）');
  // 2026-12-02（1201-01）：已处理的每条都能单独再复制一次，不必从整份清单里抠。
  assert.equal((html.match(/data-action="note-copy-one"/g) || []).length, 2, '已处理每条都有单条复制按钮');
  assert.match(html, /data-action="note-copy-one"[^>]*data-note-id="a1"/, '复制按钮带记录 id');
  assert.match(html, /data-note-seq="1"/, '复制按钮带列表序号，编号与清单一致');
  app.__change({ improveQuery: 'keyword' }, '排骨');
  assert.match(app.__results.innerHTML, /猪排骨报价偏低/);
  assert.doesNotMatch(app.__results.innerHTML, /导出按钮靠右/, '关键词只留下命中的历史');
  assert.match(app.__results.innerHTML, /查到 1 \/ 共 2 条/);
  app.__click({ action: 'note-query-clear' });
  assert.match(app.innerHTML, /共 2 条/, '清空查询后恢复全部历史');
});

test('基础设置：切到「已处理」是留底视图，空态明确说原话不会丢', async () => {
  const app = stubDom('#settings/general', { storage: { 'hqt-improve-v1': JSON.stringify([
    { id: 'n1', module: '行情总览', context: '', content: '走势图太矮', status: 'open', created_at: '2026-11-30T05:18:00.000Z' },
  ]) } });
  await import('../src/app.js?route=improve-history');
  app.__click({ action: 'note-tab', tab: 'archived' });
  const html = app.innerHTML;
  assert.match(html, /class="improve-tab active" data-action="note-tab" data-tab="archived"/, '切到已处理');
  assert.match(html, /还没有处理过的记录/, '空历史要说清楚，不是加载失败');
  assert.match(html, /留底/, '告知复制/下载后原话与时间仍保留');
  assert.doesNotMatch(html, /复制并清空/, '已处理视图不再提供「复制并清空」（悬浮球的「复制清单」不受影响）');
});

test('系统设置页的导出与录入按钮并入栏目行，不再单独占一行', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=settings-tabs');
  const html = app.innerHTML;
  assert.doesNotMatch(html, /class="page-actions/, '不应再输出独立的操作行');
  const start = html.indexOf('<div class="settings-tabs">');
  assert.ok(start >= 0, '缺少栏目行');
  // 栏目行现在只有两个视图（数据中心 / 基础设置）：报价审核已由系统核价取代。
  const bar = html.slice(start, start + 1600);
  assert.match(bar, /data-settings-view="general"/, '栏目行应含基础设置');
  assert.match(bar, /data-settings-view="sources"/, '栏目行应含数据中心');
  assert.doesNotMatch(bar, /data-settings-view="review"/, '报价审核栏目已下线');
  assert.match(bar, /data-action="export"/, '导出按钮应在栏目行内');
  assert.match(bar, /data-action="add"/, '录入按钮应在栏目行内');
  assert.doesNotMatch(bar, /data-action="lock-settings"/, '锁定按钮已去掉，栏目行只留导出与录入');
});

test('未解锁时只显示访问密码页，页面不含任何报价或线索', async () => {
  const app = stubDom('#overview', { unlocked: false });
  await import('../src/app.js?route=locked');
  assert.match(app.innerHTML, /请输入访问密码/);
  assert.match(app.innerHTML, /id="access-form"/);
  assert.doesNotMatch(app.innerHTML, /产品参考均价|供货报价|待确认报价|自动采集线索/);
});

test('已入库的线索不消失，改为沉到列表末尾并标注', async () => {
  // 预置一条本机已入库记录：它在采集快照里仍然存在（发布日 2026-11-10，本应排在前面）。
  const storage = { [DATA_KEY]: JSON.stringify({ products: [], quotes: [], leads: [{ id: 'fixture-0003', status: 'converted' }] }) };
  const app = stubDom('#settings', { storage });
  await import('../src/app.js?route=lead-done-last');
  // 默认只看「可核实入库」（2026-11-28），这里要连同行情 / 资讯一起看沉底位置，先切回全部处理方式。
  app.__change({ filter: 'leadUse' }, '');
  const html = app.innerHTML;
  const body = html.slice(html.indexOf('<tbody>') + 7, html.indexOf('</tbody>'));
  const rows = body.split('<tr').filter(Boolean);
  const last = rows.at(-1);
  assert.equal(rows.length, 10, '已入库的线索仍留在列表里，不应被隐藏');
  assert.match(last, /lead-done/, '已入库的线索应排在本页最后一行');
  assert.match(last, /白条鹅（净膛）/, '排到末尾的应是刚入库的那条线索');
  assert.match(last, /已入库/, '已入库的行要标注状态，避免与待核实混淆');
  assert.doesNotMatch(last, /data-lead="/, '已入库的线索不应再出现核实入库按钮');
  assert.equal(rows.filter(r => !/lead-done/.test(r)).length, rows.length - 1, '只有已入库的那一行被淡化');
});

test('线索表可按标题、标价、地区与发布日期排序', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=lead-sort');
  const rows = () => {
    const start = app.innerHTML.indexOf('<tbody>') + 7;
    return app.innerHTML.slice(start, app.innerHTML.indexOf('</tbody>')).split('<tr').filter(Boolean);
  };
  const regions = () => rows().map(r => (r.match(/<td>([^<]*)<div class="product-spec">\d{4}-\d{2}-\d{2}/) || [])[1]);

  // 三列都可点击排序。
  for (const col of ['title', 'price', 'date']) {
    assert.match(app.innerHTML, new RegExp(`<button class="th-sort" type="button" data-lead-sort="${col}"`), `${col} 列应可点击排序`);
  }

  // 默认按发布日期从新到旧：首行是样本里最新的今天。
  assert.match(app.innerHTML, /<th scope="col" aria-sort="descending"><button class="th-sort"[^>]*data-lead-sort="date"/, '发布日期列头应标为降序');
  assert.match(rows()[0], new RegExp(dayString()), '默认应按发布日期从新到旧');

  // 点一次改为从早到晚：首行变成最早的今天 − 3 天。
  app.__click({ leadSort: 'date' });
  assert.match(app.innerHTML, /<th scope="col" aria-sort="ascending"><button class="th-sort"[^>]*data-lead-sort="date"/, '点击后应切换为升序');
  assert.match(rows()[0], new RegExp(shiftDay(dayString(), -3)), '升序时最早的线索应排在第一行');

  // 再点一次改为按地区拼音，顺序应与地区拼音升序一致。
  app.__click({ leadSort: 'date' });
  const byRegion = regions();
  assert.deepEqual(byRegion, [...byRegion].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')), '第三态应按地区拼音排序');

  // 第三次点回到从新到旧。
  app.__click({ leadSort: 'date' });
  assert.match(rows()[0], new RegExp(dayString()), '第三次点击应切回从新到旧');
});

test('线索表「标价原文」按折算后的元/kg 排序，按只计价的沉底', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=lead-sort-price');
  app.__change({ filter: 'leadUse' }, ''); // 最低价的毛鸡来自行情线索，需先放开处理方式
  const rows = () => {
    const start = app.innerHTML.indexOf('<tbody>') + 7;
    return app.innerHTML.slice(start, app.innerHTML.indexOf('</tbody>')).split('<tr').filter(Boolean);
  };

  // 从低到高：4.35 元/斤（=8.70 元/kg）最低。
  app.__click({ leadSort: 'price' });
  assert.match(rows()[0], /毛鸡 4\.35 元\/斤/, '升序首行应是最便宜的 8.70 元/kg');
  assert.match(app.innerHTML, /<th scope="col" aria-sort="ascending"><button class="th-sort"[^>]*data-lead-sort="price"/);

  // 从高到低：10.50 元/斤 折 21.00 元/kg，高于 16.00 元/公斤，应排第一。
  app.__click({ leadSort: 'price' });
  assert.match(rows()[0], /10\.50元\/斤/, '按斤计价需折算后比较，21.00 元/kg 应排第一');
  assert.doesNotMatch(rows()[0], /元\/只/, '按只计价的苗价不参与重量单位排序');

  // 按只计价与「见原文」的线索沉在末尾，不随方向翻转。
  assert.match(rows().at(-1), /见原文|元\/只/, '无可用单价的线索应排在最后');
});

test('线索表「原文产品 / 标题」可切换升降序', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=lead-sort-title');
  const rows = () => {
    const start = app.innerHTML.indexOf('<tbody>') + 7;
    return app.innerHTML.slice(start, app.innerHTML.indexOf('</tbody>')).split('<tr').filter(Boolean);
  };
  app.__click({ leadSort: 'title' });
  const ascFirst = rows()[0], ascLast = rows().at(-1);
  assert.match(app.innerHTML, /<th scope="col" aria-sort="ascending"><button class="th-sort"[^>]*data-lead-sort="title"/);
  app.__click({ leadSort: 'title' });
  assert.match(app.innerHTML, /<th scope="col" aria-sort="descending"><button class="th-sort"[^>]*data-lead-sort="title"/);
  assert.equal(rows()[0], ascLast, '标题倒序时首行应等于升序时的末行');
  assert.notEqual(rows()[0], ascFirst, '切换方向后首行应改变');
});

test('线索默认只显示近 30 天，更早的折叠但可切到全部时间', async () => {
  // 采集会抓到多年前的行情文章，这类老线索默认不该占据列表。
  const old = { ...snapshot.items[0], id: 'fixture-old', published_on: shiftDay(dayString(), -45), title: '45 天前的历史行情文章' };
  const data = { ...snapshot, items: [...snapshot.items, old] };
  const app = stubDom('#settings', { data });
  await import('../src/app.js?route=lead-range');
  assert.doesNotMatch(app.innerHTML, /45 天前的历史行情文章/, '默认不该显示 45 天前的线索');
  assert.match(app.innerHTML, /折叠 1 条旧线索/, '应提示被折叠的旧线索数量');
  assert.match(app.innerHTML, /data-filter="leadRange"/, '应提供发布时间下拉');
  app.__change({ filter: 'leadRange' }, '0');
  assert.match(app.innerHTML, /45 天前的历史行情文章/, '选「全部时间」后旧线索应重新出现');
  assert.doesNotMatch(app.innerHTML, /折叠 1 条/, '不再显示折叠提示');
});

test('访问密码配置只含盐与派生值，且迭代次数达标', () => {
  const source = readFileSync(new URL('../src/access-lock.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /password\s*[:=]\s*['"][^'"]+['"]/i, '配置文件里不得出现明文密码');
  assert.equal(accessLock.algorithm, 'PBKDF2');
  assert.equal(accessLock.hash, 'SHA-256');
  assert.ok(accessLock.iterations >= 100000, '迭代次数过低');
  assert.match(accessLock.salt, /^[0-9a-f]{32}$/);
  assert.match(accessLock.verifier, /^[0-9a-f]{64}$/);
});

// 2026-12-02（1202-01）：品类卡改成「全品类白条均价条」——猪也要在，且一行排开。
test('1202-01 总览顶部按品类列白条均价，猪在内且一行排开', async () => {
  const app = stubDom('#overview');
  await import('../src/app.js?route=1202-01-cat-strip');
  const html = app.innerHTML;
  const cards = html.slice(html.indexOf('<div class="cards">'), html.indexOf('class="panel chart-panel"'));
  assert.match(cards, /data-cat="猪"/, '猪要有自己的格子');
  assert.match(cards, /data-cat="鸡"/);
  assert.match(cards, /data-cat="鹅"/);
  // 一格 = 一个品类，不再拿某个代表规格当卡片主体。
  assert.doesNotMatch(cards, /class="card-price"><strong>/, '不再是单品价格卡');
  assert.match(cards, /class="cat-price"/, '每格都要有品类均价');
  assert.match(cards, /元\/市斤/, '单位统一元/市斤');

  const settings = stubDom('#settings');
  await import('../src/app.js?route=lead-use-filter');
  assert.match(settings.innerHTML, /data-filter="leadUse"/);
  assert.match(settings.innerHTML, /可自动入库/);
  assert.match(settings.innerHTML, /仅作参考/);
});

test('采购比价：供货价表头点击可切换升降序', async () => {
  const app = stubDom('#compare');
  await import('../src/app.js?route=price-sort-header');
  const prices = () => [...app.innerHTML.matchAll(/<td class="number[^"]*">([^<]+)</g)]
    .map(m => Number(String(m[1]).replace(/[^\d.]/g, '')))
    .filter(n => Number.isFinite(n) && n > 0);
  assert.match(app.innerHTML, /data-sort-price/, '供货价表头应有排序按钮');
  assert.match(app.innerHTML, /aria-sort="ascending"/, '默认按供货价从低到高');
  assert.match(app.innerHTML, /供货价：从低到高/);
  const asc = prices();
  if (asc.length > 1) assert.deepEqual(asc, [...asc].sort((a, b) => a - b), '默认应为升序');

  app.__click({ sortPrice: '' });
  assert.match(app.innerHTML, /aria-sort="descending"/, '点击后应变为降序');
  assert.match(app.innerHTML, /供货价：从高到低/);
  const desc = prices();
  if (desc.length > 1) assert.deepEqual(desc, [...desc].sort((a, b) => b - a), '降序排列应生效');

  app.__click({ sortPrice: '' });
  assert.match(app.innerHTML, /aria-sort="ascending"/, '再点一次应回到升序');
});

test('过期报价退出均价与最近入库，卡片标出有效至与剩余天数', async () => {
  const today = dayString();
  const base = { basis: 'factory', source: 'engine', source_name: '测试来源', source_url: '', min_order: '', freight: null, status: 'approved', city: '', created_at: '2020-03-01T00:00:00Z' };
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [{ id: 'chicken-fresh', category: '鸡', name: '清远鸡', state: '鲜品', spec: '1.2kg/只' }],
    quotes: [
      { ...base, id: 'q-expired', product_id: 'chicken-fresh', supplier: '过期供应商', province: '广东', price: 20, quoted_on: '2020-03-01', valid_until: '2020-04-01', notes: '已经过期的旧报价' },
      { ...base, id: 'q-live', product_id: 'chicken-fresh', supplier: '有效供应商', province: '广东', price: 10, quoted_on: today, valid_until: addMonths(today, 2), notes: '仍在有效期内的报价' },
    ],
  }) };
  const overviewApp = stubDom('#overview', { storage });
  await import('../src/app.js?route=validity-note');
  const html = overviewApp.innerHTML;
  // 2026-12-02（1202-01）：品类条给的是「该品类白条均价」，单价仍只统计未过期样本。
  const strip = html.slice(html.indexOf('<div class="cards">'), html.indexOf('class="panel chart-panel"'));
  const price = strip.match(/class="cat-price">([\d.]+)<small>元\/市斤/)?.[1];
  assert.equal(price, '5.00', '品类均价只应统计未过期报价，且按元/市斤展示（10 元/kg = 5 元/斤）');
  assert.match(strip, /1 条白条/, '只要一条有效样本，过期那条不计入');
  assert.doesNotMatch(html, /最近入库/, '最近入库已移到系统设置，总览页不再出现');

  // 最近入库移到「系统设置 → 基础设置」，默认折叠，展开后仍只含未过期报价。
  const settingsApp = stubDom('#settings/general', { storage });
  await import('../src/app.js?route=validity-note-settings');
  const settingsHtml = settingsApp.innerHTML;
  assert.match(settingsHtml, /<details class="panel fold full">[\s\S]*最近入库/, '最近入库应以折叠卡形式出现在基础设置');
  assert.doesNotMatch(settingsHtml, /过期供应商/, '过期报价不应进入最近入库');
  assert.match(settingsHtml, /有效供应商/, '有效报价仍应出现在最近入库');
});

test('点击品类卡片打开可比均价：多规格逐行比较，不跨规格混算', async () => {
  const today = dayString();
  const base = { basis: 'factory', source: 'engine', source_name: '测试来源', source_url: '', min_order: '', freight: null, status: 'approved', city: '', created_at: '2020-03-01T00:00:00Z' };
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'goose-a', category: '鹅', name: '白条鹅', state: '冻品', spec: '3-4 斤/只' },
      { id: 'goose-b', category: '鹅', name: '白条鹅', state: '冻品', spec: '4-5 斤/只' },
    ],
    quotes: [
      { ...base, id: 'g1', product_id: 'goose-a', supplier: '甲', province: '广东', price: 20, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
      { ...base, id: 'g2', product_id: 'goose-b', supplier: '乙', province: '广东', price: 26, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
    ],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=comparable');
  app.__click({ comparable: 'goose-a' });
  const html = globalThis.document.querySelector('#dialog').innerHTML;
  assert.match(html, /可比均价/, '应打开可比均价弹窗');
  assert.match(html, /3-4 斤\/只/, '第一个规格应单独成行');
  assert.match(html, /4-5 斤\/只/, '第二个规格应单独成行');
  assert.match(html, /10\.00/, '3-4 斤规格显示自己的均价（20 元/kg = 10 元/斤）');
  assert.match(html, /13\.00/, '4-5 斤规格显示自己的均价（26 元/kg = 13 元/斤）');
  assert.match(html, /较 30 日前/, '应给出同比列');
  assert.match(html, /不混算|不能直接相减/, '应提示跨规格不可直接比价');
  // 两个规格各自只有 1 条样本，不能出现合并后的 11.50 均价。
  assert.doesNotMatch(html, /11\.50/, '不得把不同重量合并成一个均价');
});

test('总览：卡片只出鹅鸡鸭三类，顺序为筛选 → 卡片 → 走势 → 报价表，产品参考均价已移除', async () => {
  const today = dayString();
  const base = { basis: 'factory', source: 'manual', source_name: '', source_url: '', min_order: '', freight: null, status: 'approved', city: '', created_at: '2020-03-01T00:00:00Z' };
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'goose', category: '鹅', name: '白条鹅', state: '冻品', spec: '3-4 斤/只' },
      { id: 'chicken', category: '鸡', name: '清远鸡', state: '冻品', spec: '2-3 斤/只' },
      { id: 'duck', category: '鸭', name: '白条鸭', state: '冻品', spec: '3 斤/只' },
      { id: 'lamb', category: '羊', name: '羊肉', state: '鲜品', spec: '胴体' },
      { id: 'egg', category: '蛋品', name: '鲜鸡蛋', state: '鲜品', spec: '30 斤/箱' },
    ],
    quotes: [
      { ...base, id: 'l1', product_id: 'lamb', supplier: '甲', province: '内蒙古', price: 52, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
      { ...base, id: 'e1', product_id: 'egg', supplier: '乙', province: '河北', price: 9, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
    ],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=overview-merged');
  const html = app.innerHTML;

  assert.doesNotMatch(html, /产品参考均价/, '产品参考均价汇总表已按用户要求移除');

  const toolbarAt = html.indexOf('id="market-toolbar-root"');
  const cardsAt = html.indexOf('<div class="cards">');
  const chartAt = html.indexOf('class="panel chart-panel"');
  const tableAt = html.indexOf('class="panel market-results"');
  assert.ok(toolbarAt >= 0 && cardsAt > toolbarAt, '参数容器在卡片之前（收起时为空节点）');
  assert.ok(chartAt > cardsAt, '走势排在卡片之后');
  assert.ok(tableAt > chartAt, '报价表排在走势之后');

  // 2026-11-30 需求：总览顶栏只留「行情总览 / 系统设置 + 筛选」，录入与导出搬进系统设置，
  // 避免看行情时被维护动作分散注意力（原来一行五个入口，手机上尤其挤）。
  assert.match(html, /aria-controls="market-filters"/, '筛选按钮应声明它控制的参数区');
  assert.match(html, /data-action="toggle-filters"[^>]*aria-expanded="false"/, '首屏参数收起');
  assert.doesNotMatch(html, /class="market-toolbar open"/, '收起时不应留一块空的参数区');
  const header = html.slice(0, html.indexOf('</header>'));
  const centerAt = header.indexOf('<div class="topbar-center">');
  const actionsAt = header.indexOf('<div class="top-actions">');
  assert.ok(centerAt >= 0 && actionsAt > centerAt, '页签带子与右上操作区同处一条顶栏');
  const navAt = header.indexOf('data-page="overview"');
  const settingsAt = header.indexOf('data-page="settings"');
  const toggleAt = header.indexOf('data-action="toggle-filters"');
  assert.ok(navAt >= 0 && settingsAt > navAt, '两个页签依次排列');
  // 2026-12-01 需求：页面名由「数据设置」改为「系统设置」，顶栏页签要跟着改。
  assert.match(header, /data-page="settings"[^>]*>系统设置/, '第二个页签叫「系统设置」');
  // 2026-12-01 需求 1201-01：筛选按钮放到右上角原身份文字处，删掉「管理员」三个字。
  assert.ok(toggleAt > actionsAt, '筛选按钮在右上角操作区');
  assert.doesNotMatch(header, /<span class="who"/, '顶栏不再显示身份文字');
  assert.doesNotMatch(header, /data-action="add"/, '录入报价不再留在总览顶栏');
  assert.doesNotMatch(header, /data-action="export"/, '导出数据不再留在总览顶栏');
  assert.match(header, /class="brand" data-home/, '点肉价通要能回到首页默认视图');
  assert.doesNotMatch(header, /data-action="account"/, '顶栏不再挂账户弹窗按钮');
  assert.doesNotMatch(html.slice(html.indexOf('</header>'), cardsAt), /data-action="toggle-filters"/,
    '筛选按钮不应再出现在下方卡片里');

  // 2026-12-02（1202-01）：品类条列出全部品类，每格是该品类白条均价，不再按规格出一张卡。
  const cards = html.slice(cardsAt, chartAt);
  for (const c of ['鹅', '鸡', '鸭', '羊', '蛋品']) assert.match(cards, new RegExp(`data-cat="${c}"`), `${c} 应有自己的格子`);
  assert.match(cards, /class="cat-price">26\.00/, '羊：52 元/kg = 26 元/市斤');
  assert.match(cards, /class="cat-price">4\.50/, '蛋品没有白条报价，退回全部规格均价：9 元/kg = 4.50 元/市斤');
  assert.match(cards, /全规格/, '退回全部规格时要在角标里说明，不能让人当成整只价');

  // 报价表默认跟随筛选行的「全部品类」，与控件一致
  const table = html.slice(tableAt);
  assert.match(table, /羊肉/, '筛选为全部品类时，羊的报价应出现在明细里');
  assert.match(table, /鲜鸡蛋/, '筛选为全部品类时，蛋品的报价也应出现');

  // 点品类格子 = 把筛选切到该品类，规格回到默认白条，走势和报价表同步
  app.__click({ cat: '羊' });
  // 参数区收起时下拉不渲染，改看筛选按钮 title 里的当前条件——它就是收起态唯一能看懂的凭据。
  assert.match(app.innerHTML, /title="当前条件：羊 · 羊肉/, '点卡片应把品类与规格一起切过去');
  assert.doesNotMatch(app.innerHTML, /鲜鸡蛋/, '切到羊之后报价表只剩羊');
});

test('五个入口同处一条顶栏：参数默认收起，点筛选才展开，重置跟在参数末尾', async () => {
  const app = stubDom('#overview');
  await import('../src/app.js?route=filter-bar');
  assert.doesNotMatch(app.innerHTML, /class="market-toolbar open"/, '进入页面参数是收起的');
  assert.match(app.innerHTML, /aria-expanded="false"/, '收起状态同步给辅助技术');
  assert.doesNotMatch(app.innerHTML, /id="market-filters"/, '收起时参数区不渲染，首屏不留一行空白');
  // 收起后看不到参数，条件写进 title 才算说得清自己筛了什么
  assert.match(app.innerHTML, /title="当前条件：[^"]*点击展开参数"/, '收起时把当前条件写进 title');

  // 测试桩里没有真实的顶栏节点，展开效果要通过「改条件触发重渲染」验证状态确实被记住。
  app.__click({ action: 'toggle-filters' });
  app.__change({ filter: 'days' }, '30');
  assert.match(app.innerHTML, /class="market-toolbar open"/, '点筛选后展开参数区');
  assert.match(app.innerHTML, /aria-expanded="true"/, '展开状态同步给辅助技术');
  assert.match(app.innerHTML, /id="market-filters"/);
  assert.ok(app.innerHTML.indexOf('data-action="reset-filters"') > app.innerHTML.indexOf('id="market-filters"'),
    '重置跟在参数区末尾');
  // 参数区里不能再出现操作按钮——否则又变回「参数一行、按钮一行」。
  const bar = app.innerHTML.slice(app.innerHTML.indexOf('<div class="market-bar">'), app.innerHTML.indexOf('<div class="cards">'));
  assert.doesNotMatch(bar, /page-bar-actions/, '操作按钮已上移顶栏，参数区里不该再有');
  assert.doesNotMatch(bar, /filter-drawer/, '参数不再另起一块');

  app.__click({ action: 'toggle-filters' });
  app.__change({ filter: 'days' }, '7');
  assert.doesNotMatch(app.innerHTML, /class="market-toolbar open"/, '再点一次收起');
  assert.match(app.innerHTML, /aria-expanded="false"/);
});

test('选中不展示卡片的品类时不输出空卡片容器，避免留出空白块', async () => {
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'goose', category: '鹅', name: '白条鹅', state: '冻品', spec: '3-4 斤/只' },
      { id: 'pig', category: '猪', name: '白条猪', state: '鲜品', spec: '胴体' },
    ],
    quotes: [],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=empty-cards');
  assert.match(app.innerHTML, /<div class="cards">/, '默认视图应有卡片容器');
  assert.doesNotMatch(app.innerHTML, /market-top no-cards/, '有卡片时仍应两栏并排');
  app.__change({ filter: 'category' }, '猪');
  assert.doesNotMatch(app.innerHTML, /<div class="cards">/, '猪不出卡片，不应留空容器');
  assert.match(app.innerHTML, /class="market-top no-cards"/, '没有卡片时走势图应独占整行');
});

test('走势图独占整行时坐标系同步加宽，右侧不再留白', async () => {
  const today = dayString();
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'goose', category: '鹅', name: '白条鹅', state: '冻品', spec: '3-4 斤/只' },
      { id: 'pig', category: '猪', name: '白条猪', state: '鲜品', spec: '胴体' },
    ],
    quotes: ['山东', '河南', '江苏'].map((province, i) => ({
      id: `q-${i}`, product_id: 'pig', supplier: `供应商${i}`, province, city: '', price: 18 + i, basis: 'factory',
      source: 'manual', source_name: '', source_url: '', quoted_on: today, valid_until: today,
      min_order: '', freight: null, notes: '', status: 'approved', created_at: `${today}T00:00:00Z`,
    })),
  }) };
  const app = stubDom('#overview', { storage });
  globalThis.window.innerWidth = 1440; // 桌面宽度：手机仍用窄坐标系，避免图被压扁
  await import('../src/app.js?route=wide-chart');
  app.__change({ filter: 'category' }, '猪');
  assert.match(app.innerHTML, /class="chart wide"/, '整行时应标记宽图');
  assert.match(app.innerHTML, /viewBox="0 0 900 165"/, '宽图用加宽的坐标系，图形才不会缩在中间');
});

test('切换品类时清空已选规格，走势不再落到别的品类上', async () => {
  const today = dayString();
  const mkQuote = (id, productId, price, province) => ({
    id, product_id: productId, supplier: `供应商${id}`, province, city: '', price, basis: 'factory',
    source: 'manual', source_name: '', source_url: '', quoted_on: today, valid_until: today,
    min_order: '', freight: null, notes: '', status: 'approved', created_at: `${today}T00:00:00Z`,
  });
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'goose', category: '鹅', name: '白条鹅', state: '冻品', spec: '3-4 斤/只' },
      { id: 'pig', category: '猪', name: '白条猪', state: '鲜品', spec: '胴体' },
    ],
    quotes: [mkQuote('g1', 'goose', 22, '广东'), mkQuote('g2', 'goose', 23, '广西'), mkQuote('g3', 'goose', 24, '江西'), mkQuote('p1', 'pig', 18, '山东')],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=switch-category');
  app.__click({ pick: 'goose' });
  assert.match(app.innerHTML, /均价走势 <small>白条鹅 · 冻品/, '先看鹅的走势');
  app.__change({ filter: 'category' }, '猪');
  assert.doesNotMatch(app.innerHTML, /均价走势 <small>白条鹅/, '换品类后不该还停在鹅上');
  assert.match(app.innerHTML, /均价走势 <small>白条猪 · 鲜品/, '走势应跟随新品类里真有样本的规格');
});

test('数据中心：筛选组排在最左，标题与类型切换在其后', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=lead-head-order');
  const html = app.innerHTML;
  const headAt = html.indexOf('class="panel-head lead-head"');
  assert.ok(headAt > 0, '缺少线索面板头部');
  const head = html.slice(headAt, headAt + 1400);

  const filtersAt = head.indexOf('class="lead-filters"');
  const titleAt = head.indexOf('自动采集线索');
  const kindAt = head.indexOf('class="segmented"');

  assert.ok(filtersAt >= 0 && titleAt >= 0 && kindAt >= 0, '三个部分都应存在');
  assert.ok(filtersAt < titleAt, '筛选组应在标题之前（放最左边）');
  assert.ok(titleAt < kindAt, '标题应在类型切换之前');

  // 五个筛选项都要在筛选组里，顺序保持原样（2026-11-28 起「来源」排在最左）
  const filters = head.slice(filtersAt, titleAt);
  const order = ['全部来源', '全部品类', '全部处理方式', '近 30 天'].map((t) => filters.indexOf(t));
  assert.ok(order.every((i) => i >= 0), '四个下拉都应保留');
  assert.deepEqual(order, [...order].sort((a, b) => a - b), '筛选顺序应保持不变');
});

test('总览导出就是当前筛选的供货明细，不受分页限制', async () => {
  const today = dayString();
  const base = { basis: 'factory', source: 'manual', source_name: '', source_url: '', min_order: '', freight: null, status: 'approved', city: '', created_at: '2020-03-01T00:00:00Z' };
  const saved = {
    products: [
      { id: 'lamb', category: '羊', name: '羊肉', state: '鲜品', spec: '胴体' },
      { id: 'egg', category: '蛋品', name: '鲜鸡蛋', state: '鲜品', spec: '30 斤/箱' },
    ],
    quotes: [
      { ...base, id: 'l1', product_id: 'lamb', supplier: '甲', province: '内蒙古', price: 52, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
      { ...base, id: 'e1', product_id: 'egg', supplier: '乙', province: '河北', price: 9, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
    ],
  };
  const app = stubDom('#overview', { storage: { [DATA_KEY]: JSON.stringify(saved) } });
  await import('../src/app.js?route=export-scope');
  const createObjectURL = URL.createObjectURL;
  const revokeObjectURL = URL.revokeObjectURL;
  const createElement = document.createElement;
  let captured;
  URL.createObjectURL = blob => { captured = blob; return 'blob:qa-export'; };
  URL.revokeObjectURL = () => {};
  document.createElement = () => ({ click() {} });
  const read = async () => { app.__click({ action: 'export' }); return (await captured.text()).trim().split('\r\n'); };
  try {
    let lines = await read();
    assert.equal(lines.length, 3, '默认应导出两条明细 + 表头');
    app.__change({ filter: 'category' }, '羊');
    lines = await read();
    assert.equal(lines.length, 2, '选羊后只导出羊的报价');
    assert.match(lines[1], /^"羊"/);
  } finally { URL.createObjectURL = createObjectURL; URL.revokeObjectURL = revokeObjectURL; document.createElement = createElement; }
});

test('线索品类包含产品档案与采集到的扩展物种', async () => {
 const custom=structuredClone(snapshot);
 custom.items.push({...custom.items[0],id:'qa-pigeon',title:'白羽鸽',category:'鸽'});
 const app=stubDom('#settings',{data:custom});
 await import('../src/app.js?route=lead-category-regression');
 assert.match(app.innerHTML,/<select aria-label="线索品类"[^>]*>[\s\S]*?<option value="鸽"/);
});

test('手机隐藏导出文字后，操作按钮仍有独立的可读名称', async () => {
 const app=stubDom('#settings');
 await import('../src/app.js?route=export-accessible-label');
 const button=app.innerHTML.match(/<button[^>]*data-action="export"[^>]*>/)?.[0];
 assert.match(button||'',/aria-label="导出数据"/);
});

test('总览对待核实规格显示原因，不能把两条未知规格报价显示为均价', async () => {
 const today=dayString();
 const definitions=[{id:'unknown-goose',category:'鹅',name:'验收未核实鹅',state:'冻品',spec:'冻品 · 规格待核实'}];
 const quotes=[7.5,11.6].map((price,i)=>({id:'unverified-'+i,product_id:'unknown-goose',supplier:'验收供应商'+i,province:'广东',price,basis:'factory',source:'manual',status:'approved',quoted_on:today,valid_until:addMonths(today,1),created_at:new Date().toISOString()}));
 const saved={products:definitions,quotes,leads:[],audit:[],deletionRequests:[]};
 const app=stubDom('#overview',{storage:{[DATA_KEY]:JSON.stringify(saved)}});
 await import('../src/app.js?route=unknown-spec-averages');
 assert.doesNotMatch(app.innerHTML,/>9\.55</,'未知规格不能显示混合均价');
 assert.match(app.innerHTML,/不计入均价/,'规格已写待核实时，第二行只说结果，不重复一遍原因');
 saved.quotes[0].notes='联系手机：13800000000';
 const compare=stubDom('#compare',{storage:{[DATA_KEY]:JSON.stringify(saved)}});
 await import('../src/app.js?route=unknown-spec-comparison');
 assert.match(compare.innerHTML,/验收供应商0/);
 // 2026-11-28 用户要求报价表只留「产品、供应商与地区、元/kg 价」：联系方式不再单独占一列，
 // 改为进详情弹窗，表格只保留可一眼比较的四项。
 assert.doesNotMatch(compare.innerHTML,/<th>联系方式<\/th>/);
 assert.match(compare.innerHTML,/data-detail="unverified-0"/,'联系方式与报价条件从「详情」进入');
 assert.match(compare.innerHTML,/验收供应商1/);
 assert.match(compare.innerHTML,/不计入均价/);
 compare.__change({filter:'product'},'unknown-goose');
 assert.doesNotMatch(compare.innerHTML,/>9\.55</,'单选待核实规格也不能计算均价');
});

// 2026-11-28 用户反馈「均价走势没有显示」：图形没坏，是默认把这个 id 写死成白羽鸡，
// 而它在 7 天窗口内一条合格样本都没有。以下三条锁住修复后的行为。
test('均价走势默认落在最近 7 天真有样本的产品上，不落在空产品上', async () => {
 const today = dayString();
 const base = { basis: 'factory', source: 'engine', source_name: '测试来源', source_url: '', min_order: '', freight: null, status: 'approved', city: '', created_at: '2020-03-01T00:00:00Z' };
 const saved = {
  products: [
   { id: 'chicken-empty', category: '鸡', name: '白羽鸡', state: '鲜品', spec: '白条整鸡 · 1–1.5 kg/只' },
   { id: 'goose-has', category: '鹅', name: '白条鹅', state: '冻品', spec: '整鹅 · 3–4 kg/只' },
  ],
  quotes: [{ ...base, id: 'g1', product_id: 'goose-has', supplier: '甲', province: '广东', price: 18.5, quoted_on: today, valid_until: addMonths(today, 2), notes: '' }],
  leads: [], audit: [], deletionRequests: [],
 };
 const app = stubDom('#overview', { storage: { [DATA_KEY]: JSON.stringify(saved) } });
 await import('../src/app.js?route=chart-default-with-sample');
 assert.match(app.innerHTML, /均价走势 <small>白条鹅 · 冻品/, '默认应落在真有样本的产品上，而不是列表第一个');
 assert.match(app.innerHTML, /<svg class="chart"/, '有样本时应画出走势图');
 assert.match(app.innerHTML, /<rect class="chart-bar"/, '1201-01：均价走势应是柱形图');
 assert.doesNotMatch(app.innerHTML, /<polyline/, '折线不应再出现');
 assert.doesNotMatch(app.innerHTML, /最近 7 天没有可用样本/);
 // 1210-02：柱子宽度 +5px、圆角加深到 rx="4"。宽度足够立得住，不会细成一条线。
 const barWidth = Number((app.innerHTML.match(/<rect class="chart-bar"[^>]*width="([\d.]+)"/) || [])[1]);
 assert.ok(barWidth >= 45, `柱子宽度应不小于 45（实际 ${barWidth}）`);
 assert.match(app.innerHTML, /<rect class="chart-bar"[^>]*rx="4"/);
});

test('窗口内报价全是待核实规格时，均价走势要说明是规格原因，而不是笼统的「暂无」', async () => {
 const today = dayString();
 const base = { basis: 'factory', source: 'engine', source_name: '测试来源', source_url: '', min_order: '', freight: null, status: 'approved', city: '', created_at: '2020-03-01T00:00:00Z' };
 const saved = {
  products: [
   { id: 'unverified-goose', category: '鹅', name: '其他冻品', state: '冻品', spec: '冻品 · 规格待核实' },
  ],
  quotes: [
   { ...base, id: 'u1', product_id: 'unverified-goose', supplier: '甲', province: '河南', price: 11.6, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
   { ...base, id: 'u2', product_id: 'unverified-goose', supplier: '乙', province: '河南', price: 16.8, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
  ],
  leads: [], audit: [], deletionRequests: [],
 };
 const app = stubDom('#overview', { storage: { [DATA_KEY]: JSON.stringify(saved) } });
 await import('../src/app.js?route=chart-empty-unverified-spec');
 assert.match(app.innerHTML, /最近 7 天没有可用样本/);
 assert.match(app.innerHTML, /2 条报价规格为「待核实」/, '应指出是规格待核实挡住了统计');
 assert.doesNotMatch(app.innerHTML, /暂无有效报价，录入后即可查看走势/, '旧的含糊提示应被替换');
});

test('手动选到没有样本的产品时，空图给出可一键切换到有样本产品的入口', async () => {
 const today = dayString();
 const base = { basis: 'factory', source: 'engine', source_name: '测试来源', source_url: '', min_order: '', freight: null, status: 'approved', city: '', created_at: '2020-03-01T00:00:00Z' };
 const saved = {
  products: [
   { id: 'goose-old', category: '鹅', name: '白条鹅', state: '冻品', spec: '整鹅 · 3–4 kg/只' },
   { id: 'goose-live', category: '鹅', name: '白条鹅', state: '鲜品', spec: '整鹅 · 2–3 kg/只' },
  ],
  quotes: [
   { ...base, id: 'o1', product_id: 'goose-old', supplier: '甲', province: '广东', price: 18.5, quoted_on: shiftDay(today, -13), valid_until: shiftDay(today, -1), notes: '' },
   { ...base, id: 'o2', product_id: 'goose-live', supplier: '乙', province: '广东', price: 20.2, quoted_on: today, valid_until: addMonths(today, 2), notes: '' },
  ],
  leads: [], audit: [], deletionRequests: [],
 };
 const app = stubDom('#overview', { storage: { [DATA_KEY]: JSON.stringify(saved) } });
 await import('../src/app.js?route=chart-empty-switch');
 assert.match(app.innerHTML, /均价走势 <small>白条鹅 · 鲜品/, '首次进入应自动落在有样本的产品上');
 app.__change({ filter: 'product' }, 'goose-old');
 assert.match(app.innerHTML, /最近 7 天没有可用样本/, '手动选到空产品应给出解释');
 assert.match(app.innerHTML, /最近一次入库是/);
 assert.match(app.innerHTML, /data-pick="goose-live"/, '应给出有样本产品的一键切换入口');
});

// 2026-11-28 用户反馈「只是找到了肉交所的数据」：惠农网 108 条、顺企网 6 条其实早已在库里，
// 但肉交所一家占了九成且都有发布日期，其余来源被挤到几十页之后。来源筛选就是解决这个。
test('线索可按来源筛选，肉交所的多个子源合并成一条', async () => {
  const base = { kind: 'supply', status: 'pending', fetched_at: '2026-11-27T00:00:00Z', published_on: null, url: 'https://example.com/x', region_text: '郑州', details: '' };
  const discovery = {
    fetched_at: '2026-11-27T21:09:54Z',
    runs: [],
    items: [
      { ...base, id: 'a1', source_id: 'roujiaosuo', source_name: '肉交所', title: '肉交所白条鹅甲', price_text: '11.00元/公斤' },
      { ...base, id: 'a2', source_id: 'roujiaosuo_cats', source_name: '肉交所·四品类', title: '肉交所白条鹅乙', price_text: '11.20元/公斤' },
      { ...base, id: 'b1', source_id: 'cnhnb', source_name: '惠农网', title: '惠农白条鹅', price_text: '8.21元/斤' },
      { ...base, id: 'c1', source_id: 'qiye11467', source_name: '顺企网', title: '顺企白条鹅', price_text: '9800.00元/吨' },
    ],
  };
  const app = stubDom('#settings', { discovery });
  await import('../src/app.js?route=lead-source-filter');

  assert.match(app.innerHTML, /data-filter="leadSource"/, '线索筛选组里应有来源下拉');
  assert.match(app.innerHTML, /肉交所（2）/, '肉交所的两个子源应合并计数');
  assert.match(app.innerHTML, /惠农网（1）/);
  assert.match(app.innerHTML, /顺企网（1）/);

  const rows = () => app.innerHTML.slice(app.innerHTML.indexOf('<tbody>') + 7, app.innerHTML.indexOf('</tbody>'));
  app.__change({ filter: 'leadSource' }, 'cnhnb');
  assert.match(rows(), /惠农白条鹅/, '切到惠农网后应只剩惠农网的线索');
  assert.doesNotMatch(rows(), /肉交所白条鹅/, '其他来源的线索不应再出现');
  assert.doesNotMatch(rows(), /顺企白条鹅/);
});

// 2026-11-28 用户要求：打开「自动采集线索」默认就看能核价的那批，不用每次先切一次筛选。
test('数据中心默认只列「可自动入库」的线索，行情与资讯需手动切回', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=lead-use-default');
  const rows = () => app.innerHTML.slice(app.innerHTML.indexOf('<tbody>') + 7, app.innerHTML.indexOf('</tbody>'));

  assert.match(app.innerHTML, /<option value="convertible" selected>可自动入库/, '处理方式下拉应默认选中「可核实入库」');
  assert.match(rows(), /白条鹅（净膛）/, '供货线索应照常列出');
  assert.doesNotMatch(rows(), /全国肉鸡/, '默认不列行情均价');
  assert.doesNotMatch(rows(), /畜产品价格监测周报/, '默认不列行业资讯');
  assert.equal(rows().split('<tr').length - 1, 8, '快照里的 8 条供货线索应全部可见');

  // 主动切到不能核价的类型时，默认的处理方式不能把结果清空
  app.__click({ leadKind: 'market' });
  assert.match(rows(), /全国肉鸡/, '点「行情均价」应真能看到行情线索，而不是被处理方式筛成空表');

  app.__click({ leadKind: '' });
  app.__change({ filter: 'leadUse' }, '');
  assert.match(rows(), /畜产品价格监测周报/, '把处理方式改成全部后，资讯也应出现');
});

test('默认筛选下空表时给出改回「全部处理方式」的提示，而不是只说没有线索', async () => {
  const base = { kind: 'market', status: 'pending', fetched_at: '2026-11-27T00:00:00Z', published_on: null, url: 'https://example.com/m', region_text: '全国', details: '', price_text: '见原文' };
  const discovery = { fetched_at: '2026-11-27T00:00:00Z', runs: [], items: [{ ...base, id: 'm1', source_id: 'roujiaosuo', source_name: '肉交所', title: '全国毛鸡参考价' }] };
  const app = stubDom('#settings', { discovery });
  await import('../src/app.js?route=lead-use-empty');
  assert.match(app.innerHTML, /当前只看「可自动入库」/, '空表时应告诉用户可以改回全部处理方式');
});

// 2026-11-28 用户给的样例：「白条鸭冻品 / 一级白条鸭 / 山东 · 聊城市 / 4.20 元/kg」就可以了。
// 报价表只保留这四项，联系方式、采购条件、报价日与有效期收进「详情」。
test('供货报价表只列产品、供应商与地区、元/市斤价，其余收进详情', async () => {
  const today = dayString();
  const saved = {
    products: [{ id: 'duck-frozen', category: '鸭', name: '白条鸭', state: '冻品', spec: '整鸭 · 1.5–2 kg/只' }],
    quotes: [{ id: 'q1', product_id: 'duck-frozen', supplier: '一级白条鸭', province: '山东', city: '聊城市', price: 4.2, basis: 'factory', source: 'manual', status: 'approved', quoted_on: today, valid_until: addMonths(today, 1), min_order: '500 kg', notes: '联系手机：13800000000', created_at: new Date().toISOString() }],
    leads: [], audit: [], deletionRequests: [],
  };
  const app = stubDom('#overview', { storage: { [DATA_KEY]: JSON.stringify(saved) } });
  await import('../src/app.js?route=quote-table-compact');
  const table = app.innerHTML.slice(app.innerHTML.indexOf('class="panel market-results"'));

  assert.equal((table.match(/<th[ >]/g) || []).length, 4, '表头只应有四列');
  assert.match(table, /白条鸭/, '产品名照常显示');
  assert.match(table, /一级白条鸭/, '供应商照常显示');
  assert.match(table, /山东 · 聊城市/, '地区与供应商同一格');
  assert.match(table, /2\.10/, '价格按元/市斤显示（4.2 元/kg = 2.1 元/斤）');
  assert.match(table, /1 个有效样本 · 全部有效/, '默认应展示全部当前有效报价，而不是只给近 7 天样本');
  assert.match(table, /同规格、地区、供应商取最新一条/, '表尾说明样本为什么会少于总报价数');
  assert.doesNotMatch(table, /采购条件|报价日 \/ 有效期/, '这两列已移出表格');
  assert.doesNotMatch(table, /tel:/, '联系方式不再出现在表格里');
});

// 2026-11-29：白条线索改为系统自动入库后，必须能分清「系统入库」和「人工入库」。
test('系统自动入库的线索在列表里单独标注，不混同人工入库', async () => {
  const storage = {
    [DATA_KEY]: JSON.stringify({
      products: [],
      quotes: [{ id: 'q-auto', collection_item_id: 'fixture-0003', collector_key: 'auto:fixture-0003', product_id: 'none', status: 'approved', quoted_on: dayString(), valid_until: addMonths(dayString(), 1) }],
      leads: [{ id: 'fixture-0003', status: 'converted' }],
    }),
  };
  const app = stubDom('#settings', { storage });
  await import('../src/app.js?route=lead-auto-done');
  app.__change({ filter: 'leadUse' }, '');
  const body = app.innerHTML.slice(app.innerHTML.indexOf('<tbody>') + 7, app.innerHTML.indexOf('</tbody>'));
  const last = body.split('<tr').filter(Boolean).at(-1);
  assert.match(last, /系统已入库/, '自动入库的线索要写明是系统入库');
  assert.doesNotMatch(last, /data-lead="/, '已入库后不再出现核实入库按钮');
});

test('报价详情报价里写明系统入库还是人工入库', async () => {
  const today = dayString();
  const definitions = [{ id: 'p-duck', category: '鸭', name: '白条鸭', state: '冻品', spec: '一级' }];
  const common = { product_id: 'p-duck', supplier: '王老板', province: '山东', city: '聊城市', price: 4.2, basis: 'factory', source: 'engine', status: 'approved', quoted_on: today, valid_until: addMonths(today, 1), notes: '', min_order: '', freight: null, created_at: new Date().toISOString() };
  const storage = { [DATA_KEY]: JSON.stringify({ products: definitions, quotes: [{ ...common, id: 'q-sys', collector_key: 'auto:l1' }, { ...common, id: 'q-man' }], leads: [] }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=quote-origin');
  const dlg = globalThis.document.querySelector('#dialog');
  app.__click({ detail: 'q-sys' });
  assert.match(dlg.innerHTML, /系统自动核价入库/, '系统写入的报价要标出来，并说明系统核价与默认有效期');
  app.__click({ detail: 'q-man' });
  assert.match(dlg.innerHTML, /人工录入 · 系统核价通过/, '人工录入的报价应标明经系统核价通过');
});

test('产品规格下拉按部位分组，选定品类后默认落在白条', async () => {
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'c-white', category: '鸡', name: '白条鸡', state: '冻品', spec: '白条整只' },
      { id: 'c-leg', category: '鸡', name: '鸡腿', state: '冻品', spec: '腿' },
      { id: 'c-wing', category: '鸡', name: '鸡翅', state: '冻品', spec: '翅' },
      { id: 'g-white', category: '鹅', name: '白条鹅', state: '冻品', spec: '白条整只' },
    ],
    quotes: [],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=parts-dropdown');
  // 桩里没有真实 toolbar 节点，toggle 只改状态；用一次条件变更把新状态渲染出来。
  app.__click({ action: 'toggle-filters' });
  app.__change({ filter: 'days' }, '7');
  const html = app.innerHTML;
  assert.match(html, /<optgroup label="白条（整只）">/, '白条单独成组并排第一');
  assert.match(html, /<optgroup label="腿">/, '部位按组列出');
  assert.match(html, /<optgroup label="翅">/);
  // 品类为「全部」时不预选具体产品，否则明细会被缩到某一个品类的白条。
  assert.match(html, /<option value="" selected>全部产品规格<\/option>/);

  // 选定品类后默认落到该品类的白条。
  app.__change({ filter: 'category' }, '鸡');
  assert.match(app.innerHTML, /<option value="c-white" selected>/, '选「鸡」后默认选中白条鸡');
  assert.doesNotMatch(app.innerHTML, /<option value="g-white" selected>/, '不应落到别的品类的白条');
});

// 2026-12-01 需求：系统设置 › 基础设置 增加「风格调改」卡，点哪个全站切哪个。
// 只验外观层：data-skin 落在 <html>、选择记在本机、卡片选中态即时跟上。
test('切换风格：点 APPLE 风立即全站生效并记在本机', async () => {
  const app = stubDom('#settings/general');
  await import('../src/app.js?route=skin-switch');
  assert.match(app.innerHTML, /风格调改/, '基础设置顶部应有风格卡');
  // 2026-12-11：默认皮肤改为 APPLE 风，原「默认」档位下线。
  assert.match(app.innerHTML, /data-skin-choice="apple"[^>]*aria-pressed="true"/, 'APPLE 风是默认选中项');
  assert.doesNotMatch(app.innerHTML, /data-skin-choice="classic"/, '不再提供松绿默认风格');

  app.__click({ skinChoice: 'apple' });
  assert.equal(globalThis.document.documentElement.dataset.skin, 'apple', '切到 APPLE 风应写到 <html data-skin>');
  assert.equal(globalThis.localStorage.getItem('rjt-skin'), 'apple', '选择要记在本机，刷新后仍然生效');
  assert.match(app.innerHTML, /data-skin-choice="apple"[^>]*aria-pressed="true"/, '卡片选中态即时跟上');

  // 2026-12-11：新增「暖纸食艺」，同样点一下全站生效、记在本机。
  assert.match(app.innerHTML, /data-skin-choice="warm"[^>]*aria-pressed="false"/, '暖纸食艺初始未选中');
  app.__click({ skinChoice: 'warm' });
  assert.equal(globalThis.document.documentElement.dataset.skin, 'warm', '切到暖纸食艺应写到 <html data-skin>');
  assert.equal(globalThis.localStorage.getItem('rjt-skin'), 'warm', '暖纸食艺也要记在本机');
  assert.match(app.innerHTML, /data-skin-choice="warm"[^>]*aria-pressed="true"/, '暖纸食艺选中态即时跟上');

  // 2026-12-11：现代清爽 / 极简精密也能整站切换。
  app.__click({ skinChoice: 'clinical' });
  assert.equal(globalThis.document.documentElement.dataset.skin, 'clinical');
  assert.equal(globalThis.localStorage.getItem('rjt-skin'), 'clinical');
  app.__click({ skinChoice: 'precision' });
  assert.equal(globalThis.document.documentElement.dataset.skin, 'precision');
  assert.equal(globalThis.localStorage.getItem('rjt-skin'), 'precision');

  // 切回默认：属性要能还原，不能只加不减。
  app.__click({ skinChoice: 'apple' });
  assert.equal(globalThis.document.documentElement.dataset.skin, 'apple');
  assert.equal(globalThis.localStorage.getItem('rjt-skin'), 'apple');
});

// 2026-12-02（1202-02）：选了品类就进入这条产品线，筛选参数下面不该再挂一张
// 「该品类记录最多的规格」卡（用户在白羽鸡页面看到鸡爪卡，认为多余）。
test('1202-02 选定品类后不再渲染品类概览卡', async () => {
  const app = stubDom('#overview');
  await import('../src/app.js?route=1202-cat-card');
  assert.match(app.innerHTML, /class="cards"/, '全部品类时应保留品类概览');
  app.__change({ filter: 'category' }, '鸡');
  assert.doesNotMatch(app.innerHTML, /class="cards"/, '选定品类后不再显示代表规格卡');
});

// 2026-12-02（1202-03/04）：系统设置顶栏显示数据库更新时间；「账户」不再单列一栏。
test('1202-03/04 系统设置：顶栏带数据库更新时间，账户并入基础设置', async () => {
  const app = stubDom('#settings', { discovery: snapshot });
  await import('../src/app.js?route=1202-db-stamp');
  const today = dayString();
  assert.match(app.innerHTML, new RegExp(`class="db-stamp"[^>]*>数据更新 ${today}`), '应显示年月日时分（北京时间）');
  assert.equal((app.innerHTML.match(/data-settings-view="/g) || []).length, 2, '栏目应收回到两个：数据中心 / 基础设置');
  assert.doesNotMatch(app.innerHTML, /data-settings-view="account"/, '账户不再单独占栏目');

  // 旧链接仍可用：落到基础设置，并把账户卡展开滚到视野内。
  const old = stubDom('#settings/account');
  await import('../src/app.js?route=1202-old-account');
  assert.match(old.innerHTML, /<h2>账户与权限<\/h2>/);
  assert.doesNotMatch(old.innerHTML, /data-settings-view="account"/);
});

// 2026-12-02（价格口径自检）：数据中心顶部要有体检卡，能说明「库里原始记录不变」。
test('数据中心带价格口径体检卡，说明只改展示不改库', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=1202-unit-audit');
  const html = app.innerHTML;
  assert.match(html, /<h2>价格口径体检<\/h2>/);
  assert.match(html, /数据库里的原始记录不动/, '必须写明不改库，避免误解为批量改价');
  assert.match(html, /class="panel fold unit-audit"/, '与其他折叠卡同一形态，默认收起');
});

// 2026-12-02（1202-07）：用户选「全部产品规格」后不能再被自动改回白条。
// 过去 applyDefaultProduct 每次渲染都执行，选了「全部」下一次渲染就跳回白条，
// 表现就是「选云南后，后面的全部没法选择」——看不到该地区全部规格的价格。
test('1202-07 手动选「全部产品规格」后保持住，不再被强制改回白条', async () => {
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'c-white', category: '鸡', name: '白条鸡', state: '冻品', spec: '白条整只' },
      { id: 'c-leg', category: '鸡', name: '鸡腿', state: '冻品', spec: '腿' },
    ],
    quotes: [],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=1202-07-all-specs');
  app.__click({ action: 'toggle-filters' });
  app.__change({ filter: 'category' }, '鸡');
  assert.match(app.innerHTML, /<option value="c-white" selected>/, '切品类时仍默认落在白条');

  app.__change({ filter: 'product' }, '');
  assert.match(app.innerHTML, /<option value="" selected>全部产品规格<\/option>/, '选「全部」后应保持，才能看该地区全部规格');
});

// 2026-12-02（1202-06）：报价详情给管理员一个删除入口，核对有问题可自己删。
test('1202-06 报价详情提供删除入口，并说明到期自动下架', async () => {
  const today = dayString();
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [{ id: 'p-duck', category: '鸭', name: '白条鸭', state: '冻品', spec: '一级' }],
    quotes: [{ id: 'q-del', product_id: 'p-duck', supplier: '王老板', province: '山东', city: '聊城', price: 4.2, basis: 'factory', source: 'manual', status: 'approved', quoted_on: today, valid_until: addMonths(today, 1), notes: '', created_at: new Date().toISOString() }],
    leads: [],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=1202-06-delete');
  app.__click({ detail: 'q-del' });
  assert.match(globalThis.document.querySelector('#dialog').innerHTML, /data-delete-quote="q-del"/, '详情里应有删除按钮');

  const expired = stubDom('#overview', { storage: { [DATA_KEY]: JSON.stringify({
    products: [{ id: 'p-duck', category: '鸭', name: '白条鸭', state: '冻品', spec: '一级' }],
    quotes: [{ id: 'q-old', product_id: 'p-duck', supplier: '王老板', province: '山东', city: '聊城', price: 4.2, basis: 'factory', source: 'manual', status: 'approved', quoted_on: shiftDay(today, -60), valid_until: shiftDay(today, -5), notes: '', created_at: new Date().toISOString() }],
    leads: [],
  }) } });
  await import('../src/app.js?route=1202-06-expired');
  expired.__click({ detail: 'q-old' });
  assert.match(globalThis.document.querySelector('#dialog').innerHTML, /已过期，自动下架/, '到期报价应说明已自动下架');
});

// 2026-12-02（1202-01）：用户问过期数据会不会清理，给一张只读的占用卡，不静默删数据。
test('1202-01 数据中心显示数据占用与保留，明确不自动删除历史报价', async () => {
  const app = stubDom('#settings');
  await import('../src/app.js?route=1202-01-health');
  assert.match(app.innerHTML, /数据占用与保留/);
  assert.match(app.innerHTML, /系统不会自动删除历史报价/);
  assert.match(app.innerHTML, /500 MB/);
  assert.match(app.innerHTML, /系统核价规则/, '把系统审核依据摊开给用户看');
  assert.match(app.innerHTML, /review-rules\.js/, '说明阈值只有一份实现，便于以后核对');
});

// 2026-12-02（1202-05）：报价审核整块下线，旧链接落到数据中心；不再出现「待确认」。
test('1202-05 旧「报价审核」链接落到数据中心，全站不再有待确认队列', async () => {
  const app = stubDom('#review');
  await import('../src/app.js?route=1202-05-retire-review');
  assert.match(app.innerHTML, /自动采集线索/, '旧链接应落到数据中心');
  assert.doesNotMatch(app.innerHTML, /待确认|报价审核/, '不再有报价审核栏目与待确认文案');
  assert.doesNotMatch(app.innerHTML, /刷新记录/, '审核页的刷新按钮一并下线');
});

// 2026-12-02（1202-09）：员工与权限不再是独立面板，收进「账户与权限」折叠卡。
test('1202-09 员工与权限并入账户与权限卡片', async () => {
  const app = stubDom('#settings/account');
  await import('../src/app.js?route=1202-09-staff-in-account');
  const html = app.innerHTML;
  assert.match(html, /<h2>账户与权限<\/h2>/);
  assert.match(html, /员工与权限/, '员工与权限应出现在账户卡内');
  assert.doesNotMatch(html, /<section class="panel full staff-panel">/, '不应再单独占一块面板');
  const fold = html.slice(html.indexOf('data-account-fold'), html.indexOf('</details>', html.indexOf('data-account-fold')));
  assert.match(fold, /员工与权限/, '员工与权限要真的在折叠卡内部，而不是卡片后面另起一块');
});

// 2026-12-02（1202-07 返工）：用户第二次反馈「还是没办法选择全部规格」。
// 这次不再依赖「下次渲染再补默认白条」的标记，改为切品类时当场落白条；
// 手动选过「全部」的品类会记住，刷新 / 切页回来仍是全部。
test('1202-07 猪品类下选「全部产品规格」能选中，且摘要写明全部规格', async () => {
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'pork-white', category: '猪', name: '白条猪', state: '冻品', spec: '白条整只' },
      { id: 'pork-rib', category: '猪', name: '猪肋排', state: '冻品', spec: '肋排' },
    ],
    quotes: [],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=1202-07-pig-all');
  app.__click({ action: 'toggle-filters' });
  app.__change({ filter: 'category' }, '猪');
  assert.match(app.innerHTML, /<option value="pork-white" selected>/, '切到猪默认落在白条猪');

  app.__change({ filter: 'product' }, '');
  assert.match(app.innerHTML, /<option value="" selected>全部产品规格<\/option>/, '必须能选中全部规格');
  assert.match(app.innerHTML, /class="filter-summary">猪 · 全部规格/, '摘要要显示「全部规格」，让用户看得出生效了');
});

test('1202-07 「全部规格」记住：切走再切回、刷新都还是全部', async () => {
  const storage = { [DATA_KEY]: JSON.stringify({
    products: [
      { id: 'pork-white', category: '猪', name: '白条猪', state: '冻品', spec: '白条整只' },
      { id: 'pig-rib', category: '猪', name: '猪肋排', state: '冻品', spec: '肋排' },
    ],
    quotes: [],
  }) };
  const app = stubDom('#overview', { storage });
  await import('../src/app.js?route=1202-07-pig-memory');
  app.__click({ action: 'toggle-filters' });
  app.__change({ filter: 'category' }, '猪');
  app.__change({ filter: 'product' }, '');
  // 换个周期触发一次重绘，相当于「数据回填 / 切页回来」。
  app.__change({ filter: 'days' }, '30');
  assert.match(app.innerHTML, /<option value="" selected>全部产品规格<\/option>/, '重绘后不能被改回白条');
});

test('基础设置底部标出前端版本，便于分辨缓存里的旧代码', async () => {
  const app = stubDom('#settings/general');
  await import('../src/app.js?route=build-stamp&v=abc123def456');
  assert.match(app.innerHTML, /前端版本 abc123def456/);
});

// 2026-12-01（1201-02）：顶栏不再出现「团队工作台 / 正式版 / 管理员」这类模式与身份文字。
// 顶栏只留品牌、两个页签，右侧是筛选（总览）或数据库时间（设置）。
test('1201-02 顶栏不显示团队工作台、正式版与管理员身份文字', async () => {
  for (const hash of ['#overview', '#settings']) {
    const app = stubDom(hash);
    await import(`../src/app.js?route=1201-02-${encodeURIComponent(hash)}`);
    const bar = app.innerHTML.slice(0, app.innerHTML.indexOf('</header>'));
    assert.doesNotMatch(bar, /团队工作台|正式版|管理员|编辑人员|只读/, '顶栏不应再出现模式或身份文字');
    assert.match(bar, /肉价通/, '品牌仍在');
    assert.match(bar, /行情总览/);
    assert.match(bar, /系统设置/);
  }
});


// 2026-12-02（1202-01）：行情总览右侧新增「资源中心」，内容未接入前只给空态，不放占位数据。
test('1202-01 顶栏在行情总览右侧有资源中心，页面为空态骨架', async () => {
  const app = stubDom('#overview');
  await import('../src/app.js?route=1202-01-resources-nav');
  const bar = app.innerHTML.slice(0, app.innerHTML.indexOf('</header>'));
  const order = [...bar.matchAll(/data-page="([a-z]+)"/g)].map(m => m[1]);
  // 2026-12-12：观物研创作为选品参谋页签插在资源中心与系统设置之间。
  assert.deepEqual(order, ['overview', 'resources', 'guanwu', 'settings'], '观物研创放在资源中心之后、系统设置之前');

  const page = stubDom('#resources');
  await import('../src/app.js?route=1202-01-resources-page');
  // 2026-12-02 晚：版式改为与美而美研发平台资源中心一致（卡片网格 + 六项筛选 + 四格统计）。
  assert.match(page.innerHTML, /class="resource-center"/);
  assert.match(page.innerHTML, /<span>资源中心<\/span>/);
  // 1212-01：资源中心标题不再带左侧 Logo。
  assert.doesNotMatch(page.innerHTML, /center-brand-title[^>]*>[\s\S]{0,80}<img/, '资源中心标题不应再放 Logo');
  // 2026-12-02：资源中心接上工厂资源库，空库时给采集说明，不放假条目。
  assert.match(page.innerHTML, /工厂资料库还没有内容/);
  assert.match(page.innerHTML, /id="resource-list"/, '结果区要独立，搜索时不重绘整页');
  assert.match(page.innerHTML, /id="resource-search"/, '搜索框与参考页同位置');
  assert.match(page.innerHTML, /class="resource-stats"/, '四格统计：工厂资料 / A级 / 可代工 / 当前结果');
  assert.match(page.innerHTML, /data-rc-filter="category"/, '标准大类筛选');
  assert.match(page.innerHTML, /data-rc-filter="province"/, '省份筛选');
  assert.match(page.innerHTML, /data-rc-filter="rating"/, '评级筛选');
  assert.match(page.innerHTML, /data-rc-action="export"/, '导出筛选结果');
  assert.match(page.innerHTML, /03:30/, '把自动采集时间写在页面上');
  assert.doesNotMatch(page.innerHTML, /toggle-filters/, '资源中心页不该带总览的筛选区');
});

// 2026-12-02（1202-02）：品类条不再用左侧彩色竖线（用户反馈「太 AI」），改为极浅同色底 + 统一细边框。
test('1202-02 品类卡不带左侧彩色竖线', async () => {
  const app = stubDom('#overview');
  await import('../src/app.js?route=1202-02-no-accent-line');
  assert.match(app.innerHTML, /class="price-card cat-card"/);
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const catRules = css.split('\n').filter(line => line.includes('.cat-card'));
  assert.ok(catRules.length, '应有品类卡样式');
  for (const line of catRules) {
    assert.doesNotMatch(line, /border-left:\s*\d+px\s+solid\s+var\(--cat\)/, `不应再有左侧彩色竖线：${line}`);
  }
  assert.match(css, /\.cat-card\{[^}]*background:var\(--cat-soft\)/, '改为浅色底区分品类');
});

// 1211-02：七张品类卡等宽撑满整行，左右两端与容器对齐，不再是挤在左边。
test('1211-02 品类卡平均撑满一行，左右对齐', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.market-top \.cat-card\{flex:1 1 0;min-width:124px/, '品类卡应等宽吃满剩余空间');
  assert.match(css, /\.market-top \.cards\{display:flex;flex-wrap:nowrap;gap:10px/, '卡片行保留横向排列与统一间距');
  assert.match(css, /\.cat-price\{[^}]*font-size:22px/, '价格字号放大一档');
});

// 1211-01：资源中心载入态要有转圈、说明与骨架条，而不是一行白字。
test('1211-01 资源中心载入态：转圈 + 说明 + 骨架条', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /class="resource-loading" role="status" aria-live="polite"/, '载入区要能被辅助技术读出');
  assert.match(app, /class="resource-loading-spinner"/, '有转圈指示');
  assert.match(app, /正在载入工厂资源/, '保留原来的说明文字');
  assert.match(app, /class="resource-loading-skeleton"[\s\S]*<i><\/i>/, '有骨架占位条');
  const css = readFileSync(new URL('../src/resource-center.css', import.meta.url), 'utf8');
  assert.match(css, /@keyframes resourceSpin/, '转圈动画');
  assert.match(css, /@keyframes resourceShimmer/, '骨架微光动画');
  // 自动采集状态条：把最近批次摆到页面上，用户不必猜后台有没有在跑。
  assert.match(app, /resourceCollectStatus/, '资源中心渲染采集状态');
  assert.match(app, /class="resource-collect-status"/, '状态条有稳定的类名');
  assert.match(readFileSync(new URL('../src/store.js', import.meta.url), 'utf8'), /collect_batches\?select=batch_id/, '读取最近批次');
});
