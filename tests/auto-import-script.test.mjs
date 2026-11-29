// 服务端自动入库脚本的判定守卫。
// 这里只测纯函数：真正写库的路径靠 CI 里跑一次 dry-run 与一条实写来验证，
// 单元测试管的是「哪种已有记录可以在本次被补确认」这个曾经出错的判断。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldPromote } from '../scripts/auto-import-white-strip.mjs';

test('已确认的记录不会在下次运行时被重复处理', () => {
  assert.equal(shouldPromote({ status: 'approved', notes: '' }), false);
});

test('插入成功但确认没走到的记录，下次运行补确认', () => {
  assert.equal(shouldPromote({ status: 'pending', notes: '★ 系统自动入库（白条品类）：……' }), true);
});

test('被价格护栏压下来的记录永远不自动确认', () => {
  const held = {
    status: 'pending',
    notes: '★ 系统自动入库（白条品类）：……\n★ 自动入库校验：1.9 元/kg 明显低于同产品参考价 14 元/kg（86%），疑似单位或品类写错，已转为待确认。',
  };
  assert.equal(shouldPromote(held), false, '护栏记录被自动确认，等于护栏自相矛盾');
});

test('被人工忽略或剔除的记录不复活', () => {
  assert.equal(shouldPromote({ status: 'rejected', notes: '★ 系统自动入库（白条品类）：……' }), false);
  assert.equal(shouldPromote(null), false);
});
