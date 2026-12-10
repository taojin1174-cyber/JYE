// 首屏速度约束（2026-12-10）：
// 工厂库和完整采集线索只在进入对应页面后读取，不能在每次打开行情总览时一并等待。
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
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: key => memory.delete(key),
};

const { defaultPermissions } = await import('../src/permissions.js');
const member = {
  id: 'u-1',
  email: 'admin@example.com',
  display_name: '管理员',
  role: 'admin',
  active: true,
  must_change_password: false,
  ...defaultPermissions('admin'),
};
const product = { id: 'p-1', category: '鸭', name: '白条鸭', state: '冻品', spec: '净膛' };
const quote = {
  id: 'q-1',
  product_id: 'p-1',
  supplier: '测试供应商',
  province: '山东',
  city: '聊城市',
  price: 8.4,
  basis: 'factory',
  source: 'manual',
  quoted_on: '2026-12-10',
  valid_until: '2027-01-10',
  status: 'approved',
  created_at: '2026-12-10T00:00:00Z',
};
const lead = {
  id: 'lead-1',
  source_id: 'single',
  source_name: '单一来源',
  title: '白条鸭供货',
  url: 'https://example.com/lead-1',
  price_text: '8.40 元/公斤',
  region_text: '山东聊城市',
  published_on: '2026-12-10',
  category: '鸭',
  kind: 'supply',
  details: '',
  status: 'pending',
  fetched_at: '2026-12-10T00:00:00Z',
};
const factory = {
  id: 'factory-1',
  name: '测试食品厂',
  province: '广东',
  city: '佛山',
  address: '测试地址',
  products: '预制菜',
  certifications: 'HACCP',
  verify_status: 'verified',
  data_origin: 'test',
  source_url: 'https://example.com/factory-1',
  collected_at: '2026-12-10T00:00:00Z',
};

const calls = [];
globalThis.fetch = async (input, init = {}) => {
  const { pathname, search } = new URL(String(input?.href || input?.url || input));
  const method = (init.method || 'GET').toUpperCase();
  calls.push(`${method} ${pathname}${search}`);
  const json = (value, status = 200) => ({
    ok: status < 400,
    status,
    text: async () => (value == null ? '' : JSON.stringify(value)),
  });
  if (pathname === '/auth/v1/user') return json({ id: member.id });
  if (pathname === '/rest/v1/rpc/member_role') return json(true);
  if (pathname === '/rest/v1/members') return json([member]);
  if (pathname === '/rest/v1/products') return json([product]);
  if (pathname === '/rest/v1/quotes') return json([quote]);
  if (pathname === '/rest/v1/collection_items') return json([lead]);
  if (pathname === '/rest/v1/factory_resources') return json([factory]);
  if (pathname === '/rest/v1/collect_batches') return json([]);
  if (pathname === '/rest/v1/deletion_requests') return json([]);
  if (pathname === '/rest/v1/management_audit') return json([]);
  return json([]);
};

const { store } = await import('../src/store.js');

test('首屏只读行情，线索和工厂在进入对应页面后才加载且只加载一次', async () => {
  calls.length = 0;
  let view = await store.init();

  assert.equal(
    calls.filter(call => call.includes('/rest/v1/collection_items')).length,
    0,
    '行情首屏不应读取完整线索表',
  );
  assert.equal(
    calls.filter(call => call.includes('/rest/v1/factory_resources')).length,
    0,
    '行情首屏不应读取完整工厂库',
  );
  assert.equal(view.leads.length, 0);
  assert.equal(view.factories.length, 0);
  assert.equal(view.leadsLoaded, false);
  assert.equal(view.factoriesLoaded, false);

  calls.length = 0;
  view = await store.loadLeads();
  const leadLoads = calls.filter(call => call.includes('/rest/v1/collection_items')).length;
  assert.ok(leadLoads > 0, '第一次进入数据中心应加载线索');
  assert.ok(leadLoads <= 4, '首轮线索分页应并发读取，不应逐页串行');
  assert.equal(view.leads.length, 1);
  assert.equal(view.leadsLoaded, true);

  calls.length = 0;
  view = await store.loadLeads();
  assert.equal(calls.filter(call => call.includes('/rest/v1/collection_items')).length, 0);
  assert.equal(view.leads.length, 1);

  calls.length = 0;
  view = await store.loadFactories();
  const factoryLoads = calls.filter(call => call.includes('/rest/v1/factory_resources')).length;
  assert.ok(factoryLoads > 0, '第一次进入资源中心应加载工厂库');
  assert.ok(factoryLoads <= 4, '首轮工厂分页应并发读取，不应逐页串行');
  assert.equal(view.factories.length, 1);
  assert.equal(view.factoriesLoaded, true);

  calls.length = 0;
  view = await store.loadFactories();
  assert.equal(calls.filter(call => call.includes('/rest/v1/factory_resources')).length, 0);
  assert.equal(view.factories.length, 1);
});
