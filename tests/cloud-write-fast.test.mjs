// 云端写库的响应速度约束（2026-11-29）：
// 过去 saveQuote 内部 reload 一次、调用方再 reload 一次，入库要重读两遍全库，
// 跨境链路上 5～12 秒才有结果，用户以为没存上。这里锁住三点：
// 1) 一次入库只发一次 POST，返回即带新数据；2) 线索当场标记已转报价；
// 3) 写库失败（同线索重复入库）给人话提示。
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
const product = { id: 'p-1', category: '鹅', name: '白条鹅', state: '冻品', spec: '一级' };
const lead = { id: 'lead-1', source_id: 'single', source_name: '单一来源', title: '白条鹅 4.2 元/kg', url: 'https://example.com/a', price_text: '4.20 元/kg', region_text: '山东 聊城市', published_on: '2026-11-28', category: '鹅', kind: 'supply', details: '', status: 'pending', fetched_at: '2026-11-28T00:00:00Z' };
const quote = { id: 'q-1', product_id: 'p-1', supplier: '某供应商', province: '山东', city: '聊城市', price: 4.2, basis: 'factory', source: 'engine', source_name: '单一来源', source_url: 'https://example.com/a', quoted_on: '2026-11-28', valid_until: '2026-12-28', min_order: '', freight: null, notes: '系统补全', status: 'approved', collection_item_id: 'lead-1' };

const calls = [];
let duplicateOnPost = false;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input?.href || input?.url || input);
  const { pathname, search } = new URL(url);
  const method = (init.method || 'GET').toUpperCase();
  calls.push(`${method} ${pathname}${search}`);
  const json = (value, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(value) });
  if (pathname === '/auth/v1/token') return json({ access_token: 't', refresh_token: 'r', expires_in: 3600 });
  if (pathname === '/auth/v1/user') return json({ id: member.id });
  if (pathname === '/rest/v1/rpc/member_role') return json(true);
  if (pathname === '/rest/v1/quotes') {
    if (method === 'POST' && duplicateOnPost) return json({ code: '23505', message: 'duplicate key value violates unique constraint "quotes_collection_item_id_key"' }, 409);
    if (method === 'POST') return json(null, 201);
    return json([]);
  }
  if (pathname === '/rest/v1/products') return method === 'POST' ? json(null, 201) : json([product]);
  if (pathname === '/rest/v1/members') return json([member]);
  if (pathname === '/rest/v1/collection_items') return json([lead]);
  if (pathname === '/rest/v1/deletion_requests') return json([]);
  if (pathname === '/rest/v1/management_audit') return json([]);
  return json([]);
};

const { store } = await import('../src/store.js');
await store.login('口令');
await store.loadLeads();

test('写库成功后立即返回本地结果，不再整库重读第二遍', async () => {
  calls.length = 0;
  const before = memory.size;
  const result = await store.saveQuote(quote);

  const posts = calls.filter(c => c.startsWith('POST /rest/v1/quotes'));
  assert.equal(posts.length, 1, '一次入库只应发一次 POST');
  assert.equal(calls.filter(c => c.startsWith('GET /rest/v1/quotes')).length, 0, '返回前不应再重读报价表');

  assert.equal(result.quotes.length, 1);
  assert.equal(result.quotes[0].id, 'q-1');
  assert.equal(result.quotes[0].status, 'approved');
  assert.equal(result.leads.find(l => l.id === 'lead-1').status, 'converted', '线索应立即标记已转报价');
  assert.ok(memory.size >= before);
});

test('审计表只取最近 200 条，不再整表翻页', async () => {
  calls.length = 0;
  await store.reload();
  const audit = calls.filter(c => c.includes('/rest/v1/management_audit'));
  assert.equal(audit.length, 1);
  assert.match(audit[0], /limit=200/);
  assert.match(audit[0], /order=created_at\.desc/);
});

test('同一条线索重复入库给中文提示，不暴露 duplicate key', async () => {
  duplicateOnPost = true;
  await assert.rejects(() => store.saveQuote({ ...quote, id: 'q-2' }), /已经入库/);
  duplicateOnPost = false;
});
