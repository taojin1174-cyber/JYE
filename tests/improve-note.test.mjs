import test from 'node:test';
import assert from 'node:assert/strict';
import { improveSpot, groupImprovements, improvementText, improvementItemText, improveTime, improveMonth, improveMonths, queryImprovements, IMPROVE_MODULES, IMPROVE_ARCHIVE_LIMIT } from '../src/improve-note.js';

// 改进建议：版块自动识别 + 汇总文字。这两件事直接决定「复制出来能不能看懂要改哪里」。

test('版块自动识别：总览只记版块，系统设置细分到四个视图', () => {
  assert.deepEqual(improveSpot('overview', 'sources', {}), { module: '行情总览', context: '' });
  assert.deepEqual(improveSpot('settings', 'sources', {}), { module: '系统设置 · 数据中心', context: '' });
  assert.deepEqual(improveSpot('settings', 'review', {}), { module: '系统设置 · 报价审核', context: '' });
  assert.deepEqual(improveSpot('settings', 'general', {}), { module: '系统设置 · 基础设置', context: '' });
  // 2026-12-02（1202-04）：账户并入基础设置，从这里记的建议归到基础设置，不再单开栏目。
  assert.deepEqual(improveSpot('settings', 'account', {}), { module: '系统设置 · 基础设置', context: '' });
  // 未知视图不能让记录丢版块，落回数据中心。
  assert.equal(improveSpot('settings', 'unknown', {}).module, '系统设置 · 数据中心');
  // 2026-12-02（1202-01）：资源中心是独立页面，记的建议归它自己的版块。
  assert.deepEqual(improveSpot('resources', 'sources', {}), { module: '资源中心', context: '' });
  // 2026-12-12：观物研创是独立页签，建议归到自己的版块。
  assert.deepEqual(improveSpot('guanwu', 'sources', {}), { module: '观物研创', context: '' });
  // 「系统设置 · 账户」仍留在清单里，只为让 12-02 之前的历史记录还能按版块筛出来。
  assert.equal(IMPROVE_MODULES.length, 7);
  assert.ok(IMPROVE_MODULES.includes('系统设置 · 账户'));
  assert.ok(IMPROVE_MODULES.includes('资源中心'));
  assert.ok(IMPROVE_MODULES.includes('观物研创'));
});

test('版块自动识别：总览带上当前品类与规格，作为这条记录的位置', () => {
  assert.deepEqual(improveSpot('overview', 'sources', { category: '鸡', productName: '白条鸡' }), { module: '行情总览', context: '鸡 · 白条鸡' });
  // 只选了品类还没选规格，就只写品类，不留「·」这类空占位。
  assert.equal(improveSpot('overview', 'sources', { category: '鹅' }).context, '鹅');
  assert.equal(improveSpot('overview', 'sources', { category: '', productName: '' }).context, '');
});

test('时间按北京时间显示，月份日期补零', () => {
  assert.equal(improveTime('2026-11-30T05:20:00.000Z'), '11-30 13:20');
  assert.equal(improveTime('2026-01-02T16:05:00.000Z'), '01-03 00:05');
  assert.equal(improveTime(''), '');
  assert.equal(improveTime('not-a-date'), '');
});

test('按版块分组，组内按记录时间正序', () => {
  const rows = [
    { module: '行情总览', content: '第二条', created_at: '2026-11-30T02:00:00.000Z' },
    { module: '系统设置 · 基础设置', content: '另版块', created_at: '2026-11-30T01:00:00.000Z' },
    { module: '行情总览', content: '第一条', created_at: '2026-11-30T00:00:00.000Z' },
  ];
  const groups = groupImprovements(rows);
  assert.deepEqual(groups.map(group => group.module), ['行情总览', '系统设置 · 基础设置']);
  assert.deepEqual(groups[0].items.map(row => row.content), ['第一条', '第二条']);
  // 空版块不丢记录，落到「未标注版块」，便于事后人工归位。
  assert.equal(groupImprovements([{ content: 'x' }])[0].module, '未标注版块');
});

test('汇总文字：抬头就是版块 / 位置，逐条带上下文与时间', () => {
  const rows = [
    { module: '行情总览', context: '鸡 · 白条鸡', content: '品类卡片价格字号偏小', created_at: '2026-11-30T05:18:00.000Z' },
    { module: '系统设置 · 基础设置', context: '', content: '产品库删除按钮太靠右', created_at: '2026-11-30T05:20:00.000Z' },
  ];
  const text = improvementText(rows, new Date('2026-11-30T05:20:00.000Z'));
  assert.match(text, /^肉价通 · 改进清单 \| 2026-11-30 13:20 · 共 2 条\n站点：bbroot01\.bbroot\.com/);
  assert.match(text, /1130-01 位置：行情总览 › 鸡 · 白条鸡\n内容：品类卡片价格字号偏小\n时间：11-30 13:18/);
  assert.match(text, /1130-02 位置：系统设置 · 基础设置\n内容：产品库删除按钮太靠右\n时间：11-30 13:20/);
  // 没有记录时不产出半截文字，避免把空清单粘出去。
  assert.equal(improvementText([]), '');
});

test('汇总文字：同版块多条按 1/2/3 编号，不重复抬头', () => {
  const rows = [
    { module: '行情总览', context: '', content: 'A', created_at: '2026-11-30T00:00:00.000Z' },
    { module: '行情总览', context: '', content: 'B', created_at: '2026-11-30T00:10:00.000Z' },
  ];
  const text = improvementText(rows, new Date('2026-11-30T00:20:00.000Z'));
  assert.equal((text.match(/位置：行情总览/g) || []).length, 2);
  assert.match(text, /1130-01 位置：行情总览\n内容：A\n时间：11-30 08:00/);
  assert.match(text, /1130-02 位置：行情总览\n内容：B\n时间：11-30 08:10/);
});

test('编号带记录日期：跨天的条目不会都从 01 重排', () => {
  // 用户按编号说「改第几条」，编号重复就会指错条；跨天必须能区分开。
  const rows = [
    { module: '行情总览', content: '前天记的', created_at: '2026-11-28T02:00:00.000Z' },
    { module: '行情总览', content: '今天记的', created_at: '2026-11-30T02:00:00.000Z' },
  ];
  const text = improvementText(rows, new Date('2026-11-30T02:30:00.000Z'));
  assert.match(text, /1128-01 位置：行情总览/);
  assert.match(text, /1130-02 位置：行情总览/);
  assert.match(text, /共 2 条/);
});

const history = [
  { module: '行情总览', context: '猪 · 猪排骨', content: '猪排骨报价偏低', created_at: '2026-11-30T02:00:00.000Z', archived_at: '2026-12-01T02:00:00.000Z' },
  { module: '系统设置 · 基础设置', context: '', content: 'APPLE 风导出按钮靠右', created_at: '2026-11-30T02:00:00.000Z', archived_at: '2026-11-30T03:00:00.000Z' },
  { module: '行情总览', context: '', content: '猪手部位不全', created_at: '2026-11-28T02:00:00.000Z', archived_at: '2026-11-28T03:00:00.000Z' },
];

test('历史查询：关键词覆盖原文与位置，英文不区分大小写', () => {
  assert.deepEqual(queryImprovements(history, { keyword: '排骨' }).map(row => row.content), ['猪排骨报价偏低']);
  assert.deepEqual(queryImprovements(history, { keyword: '猪' }).map(row => row.content), ['猪排骨报价偏低', '猪手部位不全']);
  assert.deepEqual(queryImprovements(history, { keyword: 'apple' }).map(row => row.content), ['APPLE 风导出按钮靠右']);
  assert.equal(queryImprovements(history, { keyword: '不存在的词' }).length, 0);
  assert.equal(queryImprovements(history).length, 3, '没有条件时返回全部');
});

test('历史查询：版块与月份按归档时间算，可叠加', () => {
  assert.deepEqual(queryImprovements(history, { module: '行情总览' }).map(row => row.content), ['猪排骨报价偏低', '猪手部位不全']);
  assert.deepEqual(queryImprovements(history, { month: '2026-11' }).map(row => row.content), ['APPLE 风导出按钮靠右', '猪手部位不全']);
  assert.deepEqual(queryImprovements(history, { keyword: '猪', month: '2026-11' }).map(row => row.content), ['猪手部位不全']);
  assert.deepEqual(queryImprovements(history, { module: '行情总览', month: '2026-12' }).map(row => row.content), ['猪排骨报价偏低']);
});

test('历史查询：月份按北京时间归属，选项从数据生成且新的在上', () => {
  assert.equal(improveMonth('2026-11-30T16:05:00.000Z'), '2026-12', 'UTC 还是 11 月，北京时间已是 12 月');
  assert.equal(improveMonth('not-a-date'), '');
  assert.deepEqual(improveMonths(history), ['2026-12', '2026-11']);
  // 归档时间坏掉时退回记录时间，不把坏数据算成当前月份。
  const broken = [{ module: '行情总览', content: '归档时间坏了', created_at: '2026-11-28T02:00:00.000Z', archived_at: 'not-a-date' }];
  assert.deepEqual(queryImprovements(broken, { month: '2026-11' }).map(row => row.content), ['归档时间坏了']);
});

// 2026-12-02（1201-01）：已处理的每条要能单独再复制一次，格式必须和整份清单里的那一条一致。
test('单条再复制：抬头带站点与条数，编号沿用 MMDD-序号', () => {
  const row = { module: '系统设置 · 报价审核', context: '', content: '产品之间加分隔线', created_at: '2026-12-01T15:59:00.000Z' };
  const text = improvementItemText(row, 3, new Date('2026-12-02T00:05:00.000Z'));
  assert.match(text, /^肉价通 · 改进清单 \| 2026-12-02 08:05 · 共 1 条/);
  assert.match(text, /站点：bbroot01\.bbroot\.com/);
  assert.match(text, /1201-03 位置：系统设置 · 报价审核\n内容：产品之间加分隔线\n时间：12-01 23:59/);
  // 位置里的 context 拼在版块后面，与整份清单的写法一致。
  const withCtx = improvementItemText({ ...row, module: '行情总览', context: '羊 · 羊肉' }, 1, new Date('2026-12-02T00:05:00.000Z'));
  assert.match(withCtx, /位置：行情总览 › 羊 · 羊肉/);
  // 记录时间坏掉时退回复制当天，编号仍要有。
  const broken = improvementItemText({ module: '行情总览', content: '时间丢了', created_at: 'bad' }, 2, new Date('2026-12-02T00:05:00.000Z'));
  assert.match(broken, /1202-02 位置：行情总览/);
});

// 2026-12-11：复制全部会混进已处理条目，抬头要能一眼分清；站名不再重复两遍。
test('复制全部：抬头带待处理 / 已处理统计，站名只出现一次', () => {
  const rows = [
    { module: '行情总览', context: '', content: 'A', status: 'open', created_at: '2026-12-11T00:00:00.000Z' },
    { module: '资源中心', context: '', content: 'B', status: 'archived', created_at: '2026-12-10T00:00:00.000Z', archived_at: '2026-12-11T01:00:00.000Z' },
  ];
  const text = improvementText(rows, new Date('2026-12-11T02:00:00.000Z'));
  assert.match(text, /^肉价通 · 改进清单 \| 2026-12-11 10:00 · 共 2 条\n站点：bbroot01\.bbroot\.com\n状态：待处理 1 · 已处理 1/);
  assert.doesNotMatch(text, /站点：肉价通/);
  // 只有待处理时不多加状态行，保持清单紧凑。
  const pendingOnly = improvementText([rows[0]], new Date('2026-12-11T02:00:00.000Z'));
  assert.doesNotMatch(pendingOnly, /状态：/);
});

test('已处理只留 20 条，用于覆盖而不是长期备份', () => {
  assert.equal(IMPROVE_ARCHIVE_LIMIT, 20);
});
