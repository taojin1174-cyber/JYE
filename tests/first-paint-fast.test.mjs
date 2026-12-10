// 首屏速度约束（2026-11-29）：
// 用户反馈「打开网站还是有点慢」。实测境外数据库单次往返 0.5～1 秒、线索表 2155 条要翻 3 页，
// 而首屏原来把它们全部串起来等：身份校验 3 次 + 逐页翻。这里锁住三点，避免以后改回去：
// 1) 会话里已有 user 时不再调 /auth/v1/user；2) 身份查询与基础表同时发出；
// 3) 分页一次并发 4 页，不是一页一页等。
import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../config.js';
config.supabaseUrl = 'https://example.supabase.co';
config.supabaseKey = 'sb_publishable_test_only';
config.allowDemo = false;
config.localTrial = false;

const SESSION_KEY = 'hqt-session-v1';
const memory = new Map([[SESSION_KEY, JSON.stringify({
  access_token: 't',
  refresh_token: 'r',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3000,
  user: { id: 'u-1', email: 'admin@example.com' },
})]]);
globalThis.localStorage = {
  getItem: k => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
};

const { defaultPermissions } = await import('../src/permissions.js');
const member = { id: 'u-1', email: 'admin@example.com', display_name: '管理员', role: 'admin', active: true, must_change_password: false, ...defaultPermissions('admin') };

const calls = [];
const clock = [];
const row = i => ({ id: `lead-${i}`, source_id: 's', source_name: '来源', title: `线索 ${i}`, url: 'https://example.com/x', price_text: '1 元/kg', region_text: '山东', category: '鹅', kind: 'supply', details: '', status: 'pending', fetched_at: '2026-11-28T00:00:00Z' });
const wait = ms => new Promise(done => setTimeout(done, ms));

globalThis.fetch = async (input, init = {}) => {
  const { pathname, search } = new URL(String(input?.href || input?.url || input));
  const method = (init.method || 'GET').toUpperCase();
  const at = Date.now();
  calls.push(`${method} ${pathname}${search}`);
  clock.push({ path: pathname, search, at });
  const json = (value, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(value) });
  if (pathname === '/auth/v1/user') return json({ id: member.id });
  if (pathname === '/rest/v1/rpc/member_role') return json(true);
  if (pathname === '/rest/v1/members') return json([member]);
  if (pathname === '/rest/v1/products') return json([]);
  if (pathname === '/rest/v1/quotes') return json([]);
  if (pathname === '/rest/v1/deletion_requests') return json([]);
  if (pathname === '/rest/v1/management_audit') return json([]);
  if (pathname === '/rest/v1/collection_items') {
    const offset = Number(new URLSearchParams(search).get('offset') || 0);
    await wait(40); // 模拟跨境往返
    const start = offset;
    const rows = [];
    for (let i = start; i < Math.min(start + 1000, 3000); i += 1) rows.push(row(i));
    return json(rows);
  }
  return json([]);
};

const { store } = await import('../src/store.js');
let view;

test('会话里已带 user 时，首屏不再多走一次 /auth/v1/user', async () => {
  calls.length = 0;
  view = await store.init();
  assert.ok(view, '应当直接进入已登录状态');
  assert.equal(calls.filter(c => c.includes('/auth/v1/user')).length, 0, '不该为了拿 id 再跨境问一次');
});

test('身份校验与基础表同时发出，不互相排队', async () => {
  const firstBase = Math.min(...clock.filter(c => c.search.includes('order=')).map(c => c.at));
  const profile = clock.find(c => c.path === '/rest/v1/members');
  const role = clock.find(c => c.path === '/rest/v1/rpc/member_role');
  assert.ok(profile && role, '身份校验必须仍然发出');
  assert.ok(Math.abs(firstBase - profile.at) < 30, '基础表应与身份查询同一批发出，而不是等它返回');
  assert.ok(Math.abs(firstBase - role.at) < 30, 'role 校验同样应并排发出');
});

test('首屏不读线索；进入数据中心后分页一次并发 4 页', async () => {
  assert.equal(clock.filter(c => c.path === '/rest/v1/collection_items').length, 0, '行情首屏不应读取完整线索表');
  clock.length = 0;
  calls.length = 0;
  view = await store.loadLeads();
  const items = clock.filter(c => c.path === '/rest/v1/collection_items');
  const offsets = items.map(c => Number(new URLSearchParams(c.search).get('offset')));
  assert.deepEqual(offsets.slice(0, 4).sort((a, b) => a - b), [0, 1000, 2000, 3000], '第一轮应同时取 4 页');
  const spread = Math.max(...items.slice(0, 4).map(c => c.at)) - Math.min(...items.slice(0, 4).map(c => c.at));
  assert.ok(spread < 30, '4 页应在同一瞬间发出，否则还是串行');
  assert.equal(view.leads.length, 3000, '并发读完仍要拿到完整 3000 条');
});
