// 离线测试：不联网，不需要任何密钥。运行：node --test test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as lib from './lib.mjs';
import { run } from './collect.mjs';
import { callAI, resolveProvider } from './ai-client.mjs';
import * as web from './inbox-verify.mjs';

const baseCfg = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url), 'utf8'));
const KNOWN_CODE = '91350100M000100Y43'; // GB 32100-2015 标准中的示例代码

// ---------- 名称、信用代码 ----------

test('名称规范化：两端实现一致，且同名不同地区的括号内容被保留', () => {
  const samples = ['广州美味食品有限公司', '美味食品（广州）有限公司', ' 美味 食品 有限公司 ', 'ＡＢＣ食品股份有限公司', '某某集团', ''];
  for (const s of samples) assert.equal(lib.normalizeName(s), web.normalizeName(s));
  assert.equal(lib.normalizeName('美味食品（广州）有限公司'), '美味食品广州');
  assert.notEqual(lib.normalizeName('美味食品（广州）有限公司'), lib.normalizeName('美味食品（成都）有限公司'));
});

test('统一社会信用代码：标准示例通过，改一位或非法字符不通过', () => {
  assert.equal(lib.validateCreditCode(KNOWN_CODE), true);
  assert.equal(web.validateCreditCode(KNOWN_CODE), true);
  assert.equal(lib.validateCreditCode('91350100M000100Y44'), false);
  assert.equal(lib.validateCreditCode('91350100M000100I43'), false); // I 不是合法字符
  assert.equal(lib.validateCreditCode('123'), false);
});

test('地址推出省市；没写省不瞎猜', () => {
  assert.deepEqual(lib.deriveRegion('广东省广州市白云区示范路88号'), { province: '广东', city: '广州市' });
  assert.deepEqual(lib.deriveRegion('广西壮族自治区南宁市青秀区某路1号'), { province: '广西', city: '南宁市' });
  assert.deepEqual(lib.deriveRegion('上海市浦东新区某路1号'), { province: '上海', city: '' });
  assert.deepEqual(lib.deriveRegion('白云区示范路88号'), { province: '', city: '' });
});

test('电话提取：手机、座机、400', () => {
  const p = lib.extractPhones('电话 020-87654321，手机13800138000，热线 400-123-4567');
  assert.deepEqual(p, ['13800138000', '020-87654321', '400-123-4567']);
});

// ---------- 防编造 ----------

const PAGE = '广州美味食品有限公司 地址：广东省广州市白云区太和镇示范路88号 联系人：张经理 电话：020-87654321 '
  + `统一社会信用代码：${KNOWN_CODE} 主营产品：预制菜、速冻调理包 认证：HACCP、ISO22000 年产5000吨 支持OEM代工`;
const META = { source_type: 'official_site', source_url: 'https://a.example/', collected_at: '2026-12-02T00:00:00.000Z' };

test('AI 编造的内容被原文核对剔除，原文有的保留并带证据', () => {
  const rec = lib.buildFactoryRecord({
    name: '广州美味食品有限公司', address: '广东省广州市白云区太和镇示范路88号', contact_name: '李总',
    contact_phone: '020-87654321、13900000000', credit_code: KNOWN_CODE,
    products: '预制菜、速冻调理包、鲍鱼', certifications: 'HACCP、BRC', capacity: '年产5000吨',
  }, PAGE, META);
  assert.equal(rec.name, '广州美味食品有限公司');
  assert.equal(rec.contact_name, '');                 // 原文没有“李总”
  assert.equal(rec.contact_phone, '020-87654321');    // 编造的手机号被剔除
  assert.equal(rec.products, '预制菜、速冻调理包');     // “鲍鱼”被剔除
  assert.equal(rec.certifications, 'HACCP');          // “BRC”被剔除
  assert.equal(rec.credit_code, KNOWN_CODE);
  assert.equal(rec.province, '广东');
  assert.equal(rec.city, '广州市');
  assert.equal(rec.oem_mentioned, true);
  for (const k of ['name', 'address', 'contact_phone', 'credit_code', 'products', 'certifications', 'capacity']) {
    assert.ok(rec.evidence[k] && PAGE.includes(rec.evidence[k].slice(0, 6)), `${k} 缺少证据`);
  }
  assert.equal(rec.evidence.contact_name, undefined);
});

test('名称不在原文里，整条丢弃；名称不像企业，也丢弃', () => {
  assert.equal(lib.buildFactoryRecord({ name: '不存在食品有限公司' }, PAGE, META), null);
  assert.equal(lib.buildFactoryRecord({ name: '示范路88号' }, PAGE, META), null);
  assert.equal(lib.buildFactoryRecord(null, PAGE, META), null);
});

test('信用代码校验位错误会被清空，即使原文里有', () => {
  const bad = '91350100M000100Y44';
  const rec = lib.buildFactoryRecord({ name: '广州美味食品有限公司', credit_code: bad }, PAGE + ' ' + bad, META);
  assert.equal(rec.credit_code, '');
});

// ---------- 轮换、robots、来源分类 ----------

test('关键词轮换：一个完整周期不重复、全覆盖；相邻两次不扎堆在同一品类', () => {
  const { total } = lib.pickKeywords(baseCfg, 0, 1);
  // 模板数会随来源调研调整（2026-12-02 从 2 条扩到 4 条），断言按配置算，不写死。
  assert.equal(total, baseCfg.categories.length * baseCfg.regions.length * baseCfg.search.templates.length);
  const all = lib.pickKeywords(baseCfg, 0, total).items.map((i) => i.query);
  assert.equal(new Set(all).size, total);
  const first = lib.pickKeywords(baseCfg, 0, 20);
  // 品类数随业务调整（2026-12-02 收窄到资源中心那 13 类）：一轮能覆盖几个就覆盖几个，
  // 但不得少于「品类数」与「本轮次数」中的较小者，否则说明步长退化成了连续取。
  assert.equal(new Set(first.items.map((i) => i.category)).size, Math.min(20, baseCfg.categories.length));
  const second = lib.pickKeywords(baseCfg, first.cursor, 20);
  const overlap = second.items.filter((i) => first.items.some((j) => j.query === i.query));
  assert.equal(overlap.length, 0);
});

test('robots.txt：Disallow、Allow 优先级、通配符', () => {
  const rules = lib.parseRobots('User-agent: *\nDisallow: /admin\nAllow: /admin/public\nDisallow: /*.pdf$\n');
  assert.equal(lib.robotsAllows(rules, '/about'), true);
  assert.equal(lib.robotsAllows(rules, '/admin/x'), false);
  assert.equal(lib.robotsAllows(rules, '/admin/public/a'), true);
  assert.equal(lib.robotsAllows(rules, '/files/a.pdf'), false);
  const all = lib.parseRobots('User-agent: *\nDisallow: /\n');
  assert.equal(lib.robotsAllows(all, '/'), false);
});

test('来源分类：付费信用平台和国家公示系统不碰，B2B 平台只记线索', () => {
  assert.equal(lib.classifyUrl('https://www.tianyancha.com/x', baseCfg), 'blocked');
  assert.equal(lib.classifyUrl('https://www.gsxt.gov.cn/x', baseCfg), 'blocked');
  assert.equal(lib.classifyUrl('https://detail.1688.com/x', baseCfg), 'platform');
  assert.equal(lib.classifyUrl('https://scjg.gz.gov.cn/x', baseCfg), 'gov');
  assert.equal(lib.classifyUrl('https://www.weiwei-food.com/', baseCfg), 'official_site');
  assert.equal(lib.isSafeUrl('http://127.0.0.1/x'), false);
  assert.equal(lib.isSafeUrl('file:///etc/passwd'), false);
});

// ---------- 网站端：匹配规则 ----------

const row = (o) => ({ id: 1, credit_code: '', name_norm: web.normalizeName(o.name), province: '', city: '', address: '', ...o });
const cand = (o) => ({ name: '美味食品有限公司', credit_code: '', province: '', city: '', address: '', ...o });

test('匹配：信用代码相同 → 同一家', () => {
  const r = web.decideMatch(cand({ credit_code: KNOWN_CODE, name: '改名后的公司有限公司' }), { factories: [row({ id: 7, name: '旧名有限公司', credit_code: KNOWN_CODE })] });
  assert.deepEqual([r.decision, r.factory_id, r.reason], ['same', 7, 'credit_code']);
});

test('匹配：同名同省，地址相近 → 同一家；地址不同 → 疑似重复', () => {
  const f = row({ id: 3, name: '美味食品有限公司', province: '广东', city: '广州市', address: '广东省广州市白云区太和镇示范路88号' });
  const same = web.decideMatch(cand({ province: '广东', city: '广州市', address: '广州市白云区太和镇示范路88号' }), { factories: [f] });
  assert.equal(same.decision, 'same');
  const diff = web.decideMatch(cand({ province: '广东', city: '广州市', address: '广州市番禺区某路1号' }), { factories: [f] });
  assert.equal(diff.decision, 'suspected_duplicate');
});

test('匹配：同名不同省、或同省不同市 → 不合并，按新工厂', () => {
  const f = row({ id: 3, name: '美味食品有限公司', province: '广东', city: '广州市', address: '某路1号' });
  assert.equal(web.decideMatch(cand({ province: '四川', address: '某路1号' }), { factories: [f] }).decision, 'new');
  assert.equal(web.decideMatch(cand({ province: '广东', city: '佛山市', address: '某路1号' }), { factories: [f] }).decision, 'new');
});

test('匹配：同名但有一方省为空 → 疑似重复，绝不自动合并', () => {
  const f = row({ id: 3, name: '美味食品有限公司', province: '广东' });
  assert.equal(web.decideMatch(cand({ province: '' }), { factories: [f] }).decision, 'suspected_duplicate');
});

test('匹配：存量缺省份、候选带着省份 → 判同一家并补齐，不再挂起', () => {
  const f = row({ id: 5, name: '重庆市涪陵榨菜集团股份有限公司' });
  const r = web.decideMatch(cand({ name: '重庆市涪陵榨菜集团股份有限公司', province: '重庆', city: '涪陵区' }), { factories: [f] });
  assert.deepEqual([r.decision, r.factory_id, r.reason], ['same', 5, 'name_fill_region']);
});

test('匹配：一方缺省份但地址对得上 → 判同一家（原先会挂成疑似重复）', () => {
  const f = row({ id: 6, name: '美味食品有限公司', address: '重庆市涪陵区江北街道二渡村一组' });
  assert.equal(web.decideMatch(cand({ address: '涪陵区江北街道二渡村一组' }), { factories: [f] }).decision, 'same');
});

test('匹配：同名但两个不同的信用代码 → 是两个主体，按新工厂', () => {
  const other = '91330100716105852F';
  const f = row({ id: 3, name: '美味食品有限公司', province: '广东', credit_code: other });
  assert.equal(web.decideMatch(cand({ province: '广东', credit_code: KNOWN_CODE }), { factories: [f] }).decision, 'new');
});

test('排除名单：信用代码、同名同地区命中；地区不明时不静默放行', () => {
  const ex = [{ credit_code: KNOWN_CODE, name_norm: '', province: '', city: '' }, { credit_code: '', name_norm: '美味食品', province: '广东', city: '' }];
  assert.equal(web.decideMatch(cand({ credit_code: KNOWN_CODE }), { exclusions: ex }).decision, 'excluded');
  assert.equal(web.decideMatch(cand({ province: '广东' }), { exclusions: ex }).decision, 'excluded');
  assert.equal(web.decideMatch(cand({ province: '四川' }), { exclusions: ex }).decision, 'new');
  assert.equal(web.decideMatch(cand({ province: '' }), { exclusions: ex }).decision, 'suspected_duplicate');
});

test('补空与冲突：只补空白；不同内容进待确认；沟通和备注不在可写名单里', () => {
  const { fill, conflicts } = web.planFieldUpdates(
    { address: '人工填写的地址', contact_phone: '', capacity: '', products: '预制菜' },
    { address: '网上的地址', contact_phone: '020-87654321', capacity: '年产5000吨', products: '预制菜', city: '广州市' },
  );
  assert.deepEqual(fill, { city: '广州市', contact_phone: '020-87654321', capacity: '年产5000吨' });
  assert.deepEqual(conflicts, [{ field: 'address', current: '人工填写的地址', proposed: '网上的地址' }]);
  for (const f of ['communication', 'notes', 'rating', 'id', 'source_key', 'created_at']) assert.ok(!web.AUTO_WRITABLE_FIELDS.includes(f));
});

// ---------- 端到端（全部模拟，不联网） ----------

const SITE = 'https://www.weiwei-food.example';
const html = (body) => `<html><head><meta charset="utf-8"></head><body>${body}</body></html>`;
const PAGES = {
  [`${SITE}/`]: html(`<script>var x='广州假冒食品有限公司'</script><h1>广州美味食品有限公司</h1><p>专业预制菜生产厂家，支持OEM代工。</p>
    <a href="/contact.html">联系我们</a><a href="/about.html">关于我们</a><a href="https://other.example/contact">外链联系我们</a>`),
  [`${SITE}/contact.html`]: html(`<p>地址：广东省广州市白云区太和镇示范路88号</p><p>联系人：张经理 电话：020-87654321</p><p>统一社会信用代码：${KNOWN_CODE}</p>`),
  [`${SITE}/about.html`]: html('<p>主营产品：预制菜、速冻调理包、酱料。认证：HACCP、ISO22000。年产5000吨。</p>'),
  'https://noaccess.example/': html('<h1>禁止爬取有限公司</h1>'),
};

function makeFetch(calls) {
  return async (url, opts = {}) => {
    url = String(url);
    calls.push(url);
    if (url === 'https://api.tavily.com/search') {
      assert.match(opts.headers.authorization, /^Bearer /);
      const body = JSON.parse(opts.body);
      assert.ok(body.exclude_domains.includes('tianyancha.com'));
      return Response.json({ results: [
        { title: '广州美味食品有限公司', url: `${SITE}/` },
        { title: '某工厂 - 1688', url: 'https://detail.1688.com/offer/1.html' },
        { title: '企业信息', url: 'https://www.qcc.com/firm/x.html' },
        { title: '食品厂招聘普工', url: 'https://jobs.example/1' },
        { title: '禁止爬取公司', url: 'https://noaccess.example/' },
      ] });
    }
    if (url === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions') {
      const body = JSON.parse(opts.body);
      assert.equal(body.model, 'gemini-3.5-flash-lite');
      assert.match(opts.headers.authorization, /^Bearer /);
      assert.equal(body.messages[0].role, 'system');
      assert.match(body.messages[0].content, /不可信的外部数据/);
      assert.match(body.messages[1].content, /<page_text>/);
      return Response.json({
        usage: { prompt_tokens: 1200, completion_tokens: 150 },
        choices: [{ message: { role: 'assistant', content: '好的：{"name":"广州美味食品有限公司","address":"广东省广州市白云区太和镇示范路88号","contact_name":"李总",'
          + `"contact_phone":"020-87654321、13900000000","credit_code":"${KNOWN_CODE}","products":"预制菜、速冻调理包、鲍鱼","certifications":"HACCP、BRC","capacity":"年产5000吨"}` } }],
      });
    }
    const u = new URL(url);
    if (u.pathname === '/robots.txt') {
      return u.hostname === 'noaccess.example' ? new Response('User-agent: *\nDisallow: /\n') : new Response('', { status: 404 });
    }
    if (PAGES[url]) return new Response(PAGES[url], { headers: { 'content-type': 'text/html; charset=utf-8' } });
    return new Response('not found', { status: 404 });
  };
}

test('端到端：搜索→读页面→核对→签名→验签；平台只记线索；守 robots；不泄露密钥', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-'));
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
  const env = { TAVILY_API_KEY: 'tvly-SECRET-111', GEMINI_API_KEY: 'gm-SECRET-222', SIGNING_PRIVATE_KEY: privPem, SEARCHES_LIMIT: '2', GITHUB_RUN_ID: '12345' };
  const cfg = structuredClone(baseCfg);
  cfg.limits.page_delay_ms = 0; cfg.limits.search_delay_ms = 0;
  const calls = [];
  const now = new Date('2026-12-03T10:37:00Z');
  const out = await run({ cfg, env, fetchImpl: makeFetch(calls), inboxDir: dir, now, log: () => {}, sleepFn: async () => {} });

  assert.equal(out.batchId, '20261203T103700Z-12345');
  const text = fs.readFileSync(out.batchFile, 'utf8');
  const { batch } = web.verifyBatchFile(text, { publicKeyPem: pubPem, keyId: 'k1' });

  assert.equal(batch.factories.length, 1);
  const f = batch.factories[0];
  assert.equal(f.name, '广州美味食品有限公司');
  assert.equal(f.contact_name, '');
  assert.equal(f.contact_phone, '020-87654321');
  assert.equal(f.products, '预制菜、速冻调理包');
  assert.equal(f.certifications, 'HACCP');
  assert.equal(f.credit_code, KNOWN_CODE);
  assert.equal(f.province, '广东');
  assert.equal(f.source_url, `${SITE}/`);
  assert.equal(f.oem_mentioned, true);

  assert.equal(batch.leads.length, 1);                       // 只有 1688 作为线索
  assert.equal(batch.leads[0].domain, 'detail.1688.com');
  assert.ok(!calls.some((u) => u.includes('1688.com')));     // 没有抓取平台页面
  assert.ok(!calls.some((u) => u.includes('qcc.com')));      // 没有碰付费信用平台
  assert.ok(!calls.some((u) => u.includes('jobs.example') && !u.endsWith('robots.txt'))); // 招聘被排除词过滤
  assert.ok(!calls.some((u) => u === 'https://noaccess.example/'));                       // robots 禁止
  assert.ok(!calls.some((u) => u.includes('other.example/contact')));                      // 不跟外站链接
  assert.equal(batch.stats.pages_blocked_robots, 1);
  assert.equal(batch.stats.ai_calls, 1);                     // 只读 1 个有效站点，AI 只调 1 次
  assert.equal(batch.stats.est_cost_usd, 0);                 // 免费层，成本恒为 0

  for (const secret of ['tvly-SECRET-111', 'gm-SECRET-222', 'PRIVATE KEY']) {
    assert.ok(!text.includes(secret), `批次文件泄露了 ${secret}`);
    assert.ok(!fs.readFileSync(path.join(dir, 'state.json'), 'utf8').includes(secret));
  }

  // 状态：游标前进，URL 记入已见，月度计数增加
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.equal(state.cursor, 2);
  assert.equal(state.month_searches, 2);
  assert.ok(state.seen[`${SITE}/`]);

  // 再跑一次（不同时间）：已见页面不重复读取，换了一批关键词
  const calls2 = [];
  const out2 = await run({ cfg, env, fetchImpl: makeFetch(calls2), inboxDir: dir, now: new Date('2026-12-04T10:37:00Z'), log: () => {}, sleepFn: async () => {} });
  assert.ok(!calls2.includes(`${SITE}/`));
  assert.equal(out2.payload.factories.length, 0);
  assert.notDeepEqual(out2.payload.keywords, batch.keywords);

  // 篡改：改一个字符，验签必须失败
  const outer = JSON.parse(text);
  outer.payload = outer.payload.replace('广州美味', '广州美昧');
  assert.throws(() => web.verifyBatchFile(JSON.stringify(outer), { publicKeyPem: pubPem }), (e) => e.code === 'bad_signature');
  // 用别人的公钥验，必须失败
  const other = crypto.generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' });
  assert.throws(() => web.verifyBatchFile(text, { publicKeyPem: other }), (e) => e.code === 'bad_signature');
});

test('定时任务当天只跑一次；月度上限到了就停', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-'));
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  const env = { TAVILY_API_KEY: 't', GEMINI_API_KEY: 'g', SIGNING_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), SEARCHES_LIMIT: '1', GITHUB_EVENT_NAME: 'schedule' };
  const cfg = structuredClone(baseCfg);
  cfg.limits.page_delay_ms = 0; cfg.limits.search_delay_ms = 0;
  const empty = async (url) => (String(url).includes('tavily') ? Response.json({ results: [] }) : new Response('', { status: 404 }));
  const a = await run({ cfg, env, fetchImpl: empty, inboxDir: dir, now: new Date('2026-12-03T10:37:00Z'), log: () => {}, sleepFn: async () => {} });
  assert.ok(a.batchId);
  const b = await run({ cfg, env, fetchImpl: empty, inboxDir: dir, now: new Date('2026-12-03T15:00:00Z'), log: () => {}, sleepFn: async () => {} });
  assert.equal(b.skipped, 'already_ran_today');

  cfg.limits.monthly_search_cap = 1;
  const c = await run({ cfg, env: { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' }, fetchImpl: empty, inboxDir: dir, now: new Date('2026-12-05T10:37:00Z'), log: () => {}, sleepFn: async () => {} });
  assert.equal(c.skipped, 'monthly_cap');
});

// ---------- 网站端：格式校验 ----------

function signed(payloadObj, { privateKey, keyId = 'k1' }) {
  const payload = JSON.stringify(payloadObj);
  return JSON.stringify({ alg: 'ed25519', key_id: keyId, payload, sig: crypto.sign(null, Buffer.from(payload), privateKey).toString('base64') });
}
const basePayload = () => ({
  schema: 'factory-batch/1', batch_id: '20261203T103700Z-1', created_at: '2026-12-03T10:37:00Z', stats: {}, keywords: [], leads: [],
  factories: [{ name: '好厂有限公司', source_url: 'https://a.example/', credit_code: '91350100M000100Y44', hack: 'x', evidence: { name: 'x', address: 'y' } }],
});

test('网站校验：未知字段丢弃、坏信用代码清空、超长拒收、脚本文字原样保留（由显示层转义）', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'pem' });
  const p = basePayload();
  p.factories.push({ name: '<script>alert(1)</script>有限公司', source_url: 'https://b.example/' });
  p.factories.push({ name: '坏链接有限公司', source_url: 'javascript:alert(1)' });
  const { batch } = web.verifyBatchFile(signed(p, { privateKey }), { publicKeyPem: pub });
  assert.equal(batch.factories.length, 2);                       // javascript: 链接那条被丢弃
  assert.equal(batch.factories[0].credit_code, '');              // 校验位错
  assert.equal('hack' in batch.factories[0], false);             // 未知字段没了
  assert.equal(batch.factories[0].evidence.address, undefined);  // 地址为空，证据也不保留
  assert.equal(batch.factories[1].name, '<script>alert(1)</script>有限公司');
  assert.ok(batch.warnings.length >= 2);

  const big = basePayload();
  big.factories = Array.from({ length: 201 }, (_, i) => ({ name: `厂${i}有限公司`, source_url: 'https://a.example/' }));
  assert.throws(() => web.verifyBatchFile(signed(big, { privateKey }), { publicKeyPem: pub }), (e) => e.code === 'too_many');
  assert.throws(() => web.verifyBatchFile('x'.repeat(web.MAX_FILE_BYTES + 1), { publicKeyPem: pub }), (e) => e.code === 'too_large');
  assert.throws(() => web.verifyBatchFile(signed(basePayload(), { privateKey, keyId: 'k9' }), { publicKeyPem: pub }), (e) => e.code === 'bad_key');
  const badId = basePayload(); badId.batch_id = '../../etc/passwd';
  assert.throws(() => web.verifyBatchFile(signed(badId, { privateKey }), { publicKeyPem: pub }), (e) => e.code === 'bad_batch_id');
});

// ---------- 模型调用层：默认免费 provider，可回退付费 provider ----------

test('默认走 Gemini 免费层：OpenAI 兼容请求体，密钥走 Authorization', async () => {
  const calls = [];
  const fake = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts.body), headers: opts.headers });
    return Response.json({ usage: { prompt_tokens: 10, completion_tokens: 5 }, choices: [{ message: { content: '{"name":"甲"}' } }] });
  };
  const out = await callAI({ cfg: baseCfg.ai, env: { GEMINI_API_KEY: 'k-1' }, system: 'S', user: 'U', fetchImpl: fake, sleepFn: async () => {} });
  assert.equal(out.text, '{"name":"甲"}');
  assert.equal(out.provider, 'gemini');
  assert.equal(out.inputTokens, 10);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /generativelanguage\.googleapis\.com/);
  assert.equal(calls[0].headers.authorization, 'Bearer k-1');
  assert.equal(calls[0].body.messages[0].role, 'system');
  assert.equal(calls[0].body.model, 'gemini-3.5-flash-lite');
});

test('遇到 429 自动退避重试；可切 Groq 与 Anthropic', async () => {
  let n = 0;
  const fakeRetry = async () => {
    n++;
    if (n === 1) return new Response('rate limited', { status: 429 });
    return Response.json({ usage: { prompt_tokens: 1, completion_tokens: 1 }, choices: [{ message: { content: 'ok' } }] });
  };
  const out = await callAI({ cfg: { ...baseCfg.ai, provider: 'groq' }, env: { GROQ_API_KEY: 'g' }, system: 'S', user: 'U', fetchImpl: fakeRetry, sleepFn: async () => {} });
  assert.equal(out.text, 'ok');
  assert.equal(n, 2);

  const seen = [];
  const anth = async (url, opts) => {
    seen.push({ url: String(url), body: JSON.parse(opts.body), headers: opts.headers });
    return Response.json({ usage: { input_tokens: 3, output_tokens: 2 }, content: [{ type: 'text', text: '{"name":"乙"}' }] });
  };
  const o2 = await callAI({ cfg: { ...baseCfg.ai, provider: 'anthropic' }, env: { ANTHROPIC_API_KEY: 'a' }, system: 'S', user: 'U', fetchImpl: anth, sleepFn: async () => {} });
  assert.equal(o2.text, '{"name":"乙"}');
  assert.equal(o2.outputTokens, 2);
  assert.match(seen[0].url, /api\.anthropic\.com\/v1\/messages/);
  assert.equal(seen[0].headers['x-api-key'], 'a');
  assert.equal(seen[0].body.system, 'S');            // Anthropic 用独立 system 字段
  assert.equal(seen[0].body.messages.length, 1);
});

test('缺少密钥时报错并指明变量名；未知 provider 直接拒绝', async () => {
  await assert.rejects(
    () => callAI({ cfg: baseCfg.ai, env: {}, system: 'S', user: 'U', fetchImpl: async () => new Response('') }),
    /GEMINI_API_KEY/,
  );
  assert.throws(() => resolveProvider({ provider: 'no-such' }), /未知的 AI provider/);
});

test('只有 Anthropic 密钥时自动回退，不因缺 GEMINI_API_KEY 中断', async () => {
  const seen = [];
  const fake = async (url, opts) => {
    seen.push({ url: String(url), body: JSON.parse(opts.body) });
    return Response.json({ usage: { input_tokens: 2, output_tokens: 1 }, content: [{ type: 'text', text: '{}' }] });
  };
  const out = await callAI({ cfg: baseCfg.ai, env: { ANTHROPIC_API_KEY: 'a' }, system: 'S', user: 'U', fetchImpl: fake, sleepFn: async () => {} });
  assert.equal(out.provider, 'anthropic');
  assert.equal(out.model, 'claude-haiku-5-5');           // 自动换 provider 时用对方默认型号
  assert.match(seen[0].url, /api\.anthropic\.com\/v1\/messages/);
  assert.equal(seen[0].body.model, 'claude-haiku-5-5');

  // 补上免费层密钥后，下一次自动切回免费
  const free = await callAI({ cfg: baseCfg.ai, env: { GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a' }, system: 'S', user: 'U', fetchImpl: fake, sleepFn: async () => {} });
  assert.equal(free.provider, 'gemini');
});

test('批内归并：同名不同来源页合成一条，字段取并集', () => {
  const mk = (o) => ({ name: '重庆市涪陵榨菜集团股份有限公司', name_norm: '重庆市涪陵榨菜集团', province: '', city: '', address: '', credit_code: '', contact_name: '', contact_phone: '', products: '', certifications: '', capacity: '', source_url: '', ...o });
  const list = [
    mk({ contact_name: '赵平', certifications: 'HACCP', products: '榨菜', source_url: 'http://news.example/a' }),
    mk({ province: '重庆', city: '涪陵', address: '涪陵区二渡村一组', credit_code: '91500102208552322T', contact_phone: '023-88516507', products: '榨菜、泡菜、萝卜', source_url: 'http://stock.example/b' }),
  ].map((payload) => ({ name: payload.name, name_norm: payload.name_norm, province: payload.province, city: payload.city, address: payload.address, credit_code: payload.credit_code, source_url: payload.source_url, payload }));

  const { list: out, merged } = web.mergeBatchCandidates(list);
  assert.equal(out.length, 1);
  assert.equal(merged, 1);
  assert.equal(out[0].province, '重庆');                      // 后一条补齐省份
  assert.equal(out[0].credit_code, '91500102208552322T');
  assert.equal(out[0].payload.contact_name, '赵平');           // 前一条独有的字段不丢
  assert.equal(out[0].payload.contact_phone, '023-88516507');
  assert.equal(out[0].payload.certifications, 'HACCP');
  assert.equal(out[0].payload.products, '榨菜、泡菜、萝卜');   // 更完整的表述胜出
  assert.equal(out[0].source_url, 'http://news.example/a');    // 来源保留最早一条
});

test('批内归并：同名不同省不合并，不同公司不合并', () => {
  const mk = (name, province) => ({ name, name_norm: web.normalizeName(name), province, city: '', address: '', credit_code: '', source_url: '', payload: { name, province } });
  const { list: out, merged } = web.mergeBatchCandidates([
    mk('某某食品有限公司', '山东'),
    mk('某某食品有限公司', '河南'),
    mk('另一家食品有限公司', '山东'),
  ]);
  assert.equal(out.length, 3);
  assert.equal(merged, 0);
});

test('批内归并：同名但信用代码不同，视为两家', () => {
  const mk = (code) => ({ name: '甲食品有限公司', name_norm: web.normalizeName('甲食品有限公司'), province: '福建', city: '', address: '', credit_code: code, source_url: '', payload: { name: '甲食品有限公司', province: '福建', credit_code: code } });
  const { list: out } = web.mergeBatchCandidates([mk('91350100MA000001X'), mk('91350100MA000002Y')]);
  assert.equal(out.length, 2);
});
