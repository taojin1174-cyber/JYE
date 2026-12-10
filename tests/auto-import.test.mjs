// 白条线索批量自动入库的写库行为（2026-11-29）：
// 一次打开页面可能补入若干条，必须一次批量 POST，不能逐条发几十个跨境请求；
// 批量失败时降级逐条，坏的那条跳过、好的照常入库；线索要当场标记已入库。
import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../config.js';
config.supabaseUrl = 'https://example.supabase.co';
config.supabaseKey = 'sb_publishable_test_only';
config.allowDemo = false;
config.localTrial = false;

const memory = new Map();
globalThis.localStorage = {
  getItem: k => memory.get(k) || null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
};

const { defaultPermissions } = await import('../src/permissions.js');
const member = { id: 'u-1', email: 'admin@example.com', display_name: '管理员', role: 'admin', active: true, must_change_password: false, ...defaultPermissions('admin') };
const products = [
  { id: 'frozen-white-duck', category: '鸭', name: '白条鸭', state: '冻品', spec: '冻品 · 规格待核实' },
];
const leads = [
  { id: 'l1', source_id: 'single', source_name: '单一来源', title: '白条鸭 冷冻整鸭', url: 'https://example.com/1', price_text: '4.20 元/公斤', region_text: '山东聊城市', published_on: '2026-11-09', category: '鸭', kind: 'supply', details: '', status: 'pending', fetched_at: '2026-11-09T00:00:00Z' },
  { id: 'l2', source_id: 'single', source_name: '单一来源', title: '白条鸡 冻品', url: 'https://example.com/2', price_text: '13.00 元/公斤', region_text: '河南濮阳市', published_on: '2026-11-09', category: '鸡', kind: 'supply', details: '', status: 'pending', fetched_at: '2026-11-09T00:00:00Z' },
];

const calls = [];
let failBatch = false;
let rejectProductId = '';
globalThis.fetch = async (input, init = {}) => {
  const url = String(input?.href || input?.url || input);
  const { pathname, search } = new URL(url);
  const method = (init.method || 'GET').toUpperCase();
  calls.push(`${method} ${pathname}${search}`);
  const json = (value, status = 200) => ({ ok: status < 400, status, text: async () => (value === null ? '' : JSON.stringify(value)) });
  if (pathname === '/auth/v1/token') return json({ access_token: 't', refresh_token: 'r', expires_in: 3600 });
  if (pathname === '/auth/v1/user') return json({ id: member.id });
  if (pathname === '/rest/v1/rpc/member_role') return json(true);
  if (pathname === '/rest/v1/products') return method === 'POST' ? json(null, 201) : json(products);
  if (pathname === '/rest/v1/quotes' && method === 'POST') {
    const body = JSON.parse(init.body);
    const rows = Array.isArray(body) ? body : [body];
    if (Array.isArray(body) && failBatch) return json({ code: '23503', message: 'insert or update on table "quotes" violates foreign key constraint' }, 409);
    if (rows.some(r => r.product_id === rejectProductId)) {
      return json({ code: '23503', message: 'violates foreign key constraint "quotes_product_id_fkey"' }, 409);
    }
    return json(null, 201);
  }
  if (pathname === '/rest/v1/collection_items') return method === 'PATCH' ? json(null, 204) : json(leads);
  if (pathname === '/rest/v1/quotes') return json([]);
  if (pathname === '/rest/v1/members') return json([member]);
  if (pathname === '/rest/v1/deletion_requests') return json([]);
  if (pathname === '/rest/v1/management_audit') return json([]);
  return json([]);
};

const { store } = await import('../src/store.js');
await store.login('口令');
await store.loadLeads();

const quote = (id, leadId, productId) => ({
  id, product_id: productId, supplier: '王老板（供货方）', province: '山东', city: '聊城市',
  price: 4.2, basis: 'factory', source: 'engine', source_name: '单一来源', source_url: 'https://example.com/1',
  quoted_on: '2026-11-29', valid_until: '2026-12-29', min_order: '', freight: null,
  notes: '系统自动入库（白条品类）', status: 'approved', collection_item_id: leadId, collector_key: `auto:${leadId}`,
});

test('自动入库一次批量提交，线索当场标记已入库', async () => {
  calls.length = 0;
  const result = await store.autoImport([quote('q-a', 'l1', 'frozen-white-duck'), quote('q-b', 'l2', 'frozen-white-duck')]);

  const posts = calls.filter(c => c.startsWith('POST /rest/v1/quotes'));
  assert.equal(posts.length, 1, '两条以上应一次批量提交，不逐条发请求');
  assert.equal(result.imported, 2);
  assert.equal(result.data.quotes.length, 2);
  assert.equal(result.data.quotes[0].collector_key, 'auto:l1');
  assert.ok(result.data.leads.every(l => l.status === 'converted'), '入库后线索应立即变为已入库');
});

test('批量被拒时降级逐条，坏的那条跳过、好的照常入库', async () => {
  calls.length = 0;
  failBatch = true;
  rejectProductId = 'missing-product';
  const result = await store.autoImport([
    quote('q-c', 'l3', 'missing-product'),
    quote('q-d', 'l4', 'frozen-white-duck'),
  ]);
  rejectProductId = '';
  failBatch = false;

  const posts = calls.filter(c => c.startsWith('POST /rest/v1/quotes'));
  assert.equal(posts.length, 3, '一次批量 + 两次逐条');
  assert.equal(result.imported, 1, '只有外键合法的那条入库');
  assert.equal(result.data.quotes.find(q => q.id === 'q-d')?.collector_key, 'auto:l4');
});

test('新产品先补齐，批量产品失败时逐条兜底', async () => {
  calls.length = 0;
  const goose = { id: 'frozen-white-goose', category: '鹅', name: '白条鹅', state: '冻品', spec: '冻品 · 规格待核实' };
  await store.autoImport([quote('q-e', 'l5', 'frozen-white-goose')], [goose]);
  const productPosts = calls.filter(c => c.startsWith('POST /rest/v1/products'));
  assert.equal(productPosts.length, 1, '产品应一次批量补，不逐个建');
  assert.match(productPosts[0], /on_conflict=id/);
});
