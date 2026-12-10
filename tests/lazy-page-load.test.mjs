// 页面按需加载（2026-12-10）：总览不读重数据，进入资源中心 / 数据中心后再加载并显示。
import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../config.js';
import { accessLock } from '../src/access-lock.js';
import { settingsLock } from '../src/settings-lock.js';
config.supabaseUrl = 'https://example.supabase.co';
config.supabaseKey = 'sb_publishable_test_only';
config.allowDemo = false;
config.localTrial = false;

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
  title: '测试白条鸭供货',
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
  calls.push(`${(init.method || 'GET').toUpperCase()} ${pathname}${search}`);
  const json = (value, status = 200) => ({
    ok: status < 400,
    status,
    text: async () => (value == null ? '' : JSON.stringify(value)),
    json: async () => value,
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

const memory = new Map([
  [`hqt-access:/:${accessLock.verifier.slice(0, 16)}`, 'unlocked'],
  [`session:hqt-settings:/:${settingsLock.verifier.slice(0, 16)}`, 'unlocked'],
  ['hqt-session-v1', JSON.stringify({
    access_token: 't',
    refresh_token: 'r',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3000,
    user: { id: member.id },
  })],
]);
const element = () => ({
  innerHTML: '',
  textContent: '',
  open: false,
  classList: { add() {}, remove() {}, toggle() {} },
  showModal() { this.open = true; },
  close() { this.open = false; },
  querySelector: () => null,
  addEventListener() {},
  scrollIntoView() {},
  focus() {},
});
const app = element();
const dialog = element();
const toast = element();
const windowListeners = new Map();
const documentListeners = new Map();
globalThis.localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: key => memory.delete(key),
};
globalThis.sessionStorage = {
  getItem: key => memory.get(`session:${key}`) ?? null,
  setItem: (key, value) => memory.set(`session:${key}`, String(value)),
  removeItem: key => memory.delete(`session:${key}`),
};
globalThis.document = {
  querySelector: selector => selector === '#app' ? app : selector === '#dialog' ? dialog : selector === '#toast' ? toast : null,
  addEventListener: (type, fn) => {
    const list = documentListeners.get(type) || [];
    list.push(fn);
    documentListeners.set(type, list);
  },
  documentElement: { dataset: {} },
};
globalThis.window = {
  innerWidth: 1280,
  addEventListener: (type, fn) => {
    const list = windowListeners.get(type) || [];
    list.push(fn);
    windowListeners.set(type, list);
  },
  scrollTo() {},
};
globalThis.location = { hash: '', pathname: '/', reload() {} };

const waitFor = async predicate => {
  for (let i = 0; i < 40; i += 1) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(`等待页面异步加载超时：${app.innerHTML.slice(0, 2000)}；请求=${calls.join(' | ')}`);
};

await import('../src/app.js?lazy-page-load');
await waitFor(() => app.innerHTML.includes('均价走势'));
assert.equal(calls.filter(call => call.includes('/rest/v1/factory_resources')).length, 0);
assert.equal(calls.filter(call => call.includes('/rest/v1/collection_items')).length, 0);

test('进入资源中心后才读取并显示工厂库', async () => {
  calls.length = 0;
  location.hash = '#resources';
  for (const listener of windowListeners.get('hashchange') || []) listener();
  await waitFor(() => app.innerHTML.includes('测试食品厂'));
  assert.ok(calls.some(call => call.includes('/rest/v1/factory_resources')));
  assert.equal(calls.filter(call => call.includes('/rest/v1/collection_items')).length, 0);
});

test('进入数据中心后才读取并显示采集线索', async () => {
  calls.length = 0;
  location.hash = '#settings';
  for (const listener of windowListeners.get('hashchange') || []) listener();
  await waitFor(() => app.innerHTML.includes('测试白条鸭供货'));
  assert.ok(calls.some(call => call.includes('/rest/v1/collection_items')));
});
