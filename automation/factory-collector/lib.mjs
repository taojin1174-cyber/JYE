// 收集器的纯函数库：无网络、无第三方依赖，便于测试。
import crypto from 'node:crypto';

export const PROVINCES = [
  '北京', '天津', '上海', '重庆', '河北', '山西', '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽',
  '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '海南', '四川', '贵州', '云南', '陕西',
  '甘肃', '青海', '台湾', '内蒙古', '广西', '西藏', '宁夏', '新疆', '香港', '澳门',
];

// ---------- 名称与信用代码 ----------

/** 名称规范化。网站端 inbox-verify.mjs 里有同一份实现，test.mjs 会比对两者一致。 */
export function normalizeName(s) {
  let t = String(s ?? '').normalize('NFKC').toLowerCase();
  t = t.replace(/[\s·.,，。、;；:：'"“”‘’!！?？\-_—–()（）[\]【】{}《》<>]/g, '');
  t = t.replace(/(股份有限公司|有限责任公司|有限公司|集团)$/, '');
  return t;
}

const CC_CHARS = '0123456789ABCDEFGHJKLMNPQRTUWXY';
const CC_WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28];

/** 统一社会信用代码（GB 32100-2015）：18 位，含校验位。 */
export function validateCreditCode(code) {
  const c = String(code ?? '').trim().toUpperCase();
  if (!/^[0-9A-HJ-NP-RT-UW-Y]{18}$/.test(c)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += CC_CHARS.indexOf(c[i]) * CC_WEIGHTS[i];
  return CC_CHARS[(31 - (sum % 31)) % 31] === c[17];
}

export function deriveRegion(address) {
  const a = String(address ?? '').normalize('NFKC').replace(/\s+/g, '');
  const province = PROVINCES.find((p) => a.startsWith(p)) || '';
  if (!province) return { province: '', city: '' };
  const rest = a.slice(province.length).replace(/^(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)/, '');
  const m = /^([\u4e00-\u9fa5]{2,6}?(?:市|自治州|地区|盟))/.exec(rest);
  return { province, city: m ? m[1] : '' };
}

// ---------- 电话 ----------

export function extractPhones(text) {
  const t = String(text ?? '').normalize('NFKC');
  const found = [];
  const res = [
    /(?<!\d)1[3-9]\d{9}(?!\d)/g,
    /(?<!\d)0\d{2,3}[-\s]?\d{7,8}(?!\d)/g,
    /(?<!\d)[48]00[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g,
  ];
  for (const re of res) for (const m of t.matchAll(re)) if (!found.includes(m[0])) found.push(m[0]);
  return found;
}

// ---------- 来源核对（防编造的核心） ----------

const normText = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\-—–_·,，。;；:：、]/g, '');

/** 返回一个函数：判断某个值是否在页面文字里原样出现（忽略空白和常见分隔符）。 */
export function makeGrounder(pageText) {
  const hay = normText(pageText);
  return (value) => {
    const v = normText(value);
    return v.length > 0 && hay.includes(v);
  };
}

/** 在页面文字里截取该值周围的原文片段，作为证据。找不到返回空字符串。 */
export function snippetAround(text, value, radius = 24) {
  const v = String(value ?? '').normalize('NFKC').trim();
  if (!v) return '';
  const esc = [...v].map((ch) => ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  const re = new RegExp(esc.join('[\\s\\-—–_·]*'), 'i');
  const m = re.exec(text);
  if (!m) return '';
  const s0 = Math.max(0, m.index - radius);
  const s1 = Math.min(text.length, Math.max(m.index + m[0].length + radius, s0 + 1));
  return text.slice(s0, Math.min(s1, s0 + 120)).replace(/\s+/g, ' ').trim();
}

const COMPANY_END = /(公司|厂|集团|合作社|基地|中心|工坊)$/;
const OEM_RE = /代工|OEM|ODM|贴牌|代加工|定制加工/i;

/**
 * 把 AI 返回的字段，逐项对照页面原文核对后，生成一条工厂记录。
 * 任何字段只要在页面里找不到原文，就置空。名称核对不过，整条丢弃（返回 null）。
 */
export function buildFactoryRecord(ai, text, meta) {
  if (!ai || typeof ai !== 'object') return null;
  const g = makeGrounder(text);
  const clip = (v, n) => String(v ?? '').normalize('NFKC').trim().slice(0, n);
  const rec = {
    name: '', province: '', city: '', address: '', credit_code: '', contact_name: '', contact_phone: '',
    products: '', certifications: '', capacity: '', oem_mentioned: false,
    source_type: meta.source_type, source_url: meta.source_url, evidence: {}, collected_at: meta.collected_at,
  };
  const ev = (field, val) => {
    const s = snippetAround(text, val);
    if (!s) return false;
    rec.evidence[field] = s;
    return true;
  };

  const name = clip(ai.name, 60);
  if (!(COMPANY_END.test(name) && g(name) && ev('name', name))) return null;
  rec.name = name;

  const addr = clip(ai.address, 120);
  if (addr.length >= 6 && g(addr) && ev('address', addr)) {
    rec.address = addr;
    const { province, city } = deriveRegion(addr);
    rec.province = province;
    rec.city = city;
    if (province) rec.evidence.province = rec.evidence.address;
    if (city) rec.evidence.city = rec.evidence.address;
  }

  const cn = clip(ai.contact_name, 20);
  if (cn.length >= 2 && g(cn) && ev('contact_name', cn)) rec.contact_name = cn;

  const phones = extractPhones(clip(ai.contact_phone, 80)).filter((p) => g(p)).slice(0, 3);
  if (phones.length && ev('contact_phone', phones[0])) rec.contact_phone = phones.join('、');

  const cc = clip(ai.credit_code, 18).toUpperCase();
  if (validateCreditCode(cc) && g(cc) && ev('credit_code', cc)) rec.credit_code = cc;

  for (const field of ['products', 'certifications']) {
    const items = [...new Set(
      clip(ai[field], 300).split(/[、,，;；\n]+/).map((x) => x.trim()).filter((x) => x && x.length <= 30 && g(x)),
    )].slice(0, 15);
    if (items.length && ev(field, items[0])) rec[field] = items.join('、');
  }

  const cap = clip(ai.capacity, 120);
  if (cap.length >= 2 && g(cap) && ev('capacity', cap)) rec.capacity = cap;

  rec.oem_mentioned = OEM_RE.test(text);
  return rec;
}

// ---------- 页面文字 ----------

function decodeEntities(t) {
  return t
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)));
}

export function stripHtml(html) {
  let t = String(html ?? '');
  t = t.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|iframe|template)\b[\s\S]*?<\/\1>/gi, ' ');
  t = t.replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/td|\/th)\b[^>]*>/gi, '\n');
  t = t.replace(/<[^>]+>/g, ' ');
  t = decodeEntities(t).normalize('NFKC');
  return t.replace(/[ \t\f\v\u00a0\u3000]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}

/** 找同一网站里“联系我们/关于我们/资质”等页面的链接。只返回同源链接。 */
export function findLinks(html, baseUrl, words) {
  const out = [];
  const base = new URL(baseUrl);
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = (m[2].replace(/<[^>]+>/g, '') + ' ' + m[1]).toLowerCase();
    if (!words.some((w) => label.includes(w))) continue;
    try {
      const u = new URL(m[1], base);
      if (!/^https?:$/.test(u.protocol) || u.origin !== base.origin) continue;
      u.hash = '';
      if (u.href !== base.href && !out.includes(u.href)) out.push(u.href);
    } catch { /* 忽略坏链接 */ }
  }
  return out;
}

// ---------- robots.txt ----------

export function parseRobots(txt, uaToken = 'factorycollectorbot') {
  const groups = [];
  let cur = null;
  let lastWasUA = false;
  for (const raw of String(txt ?? '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const i = line.indexOf(':');
    if (!line || i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === 'user-agent') {
      if (!cur || !lastWasUA) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase());
      lastWasUA = true;
    } else if (k === 'allow' || k === 'disallow') {
      if (cur) cur.rules.push({ allow: k === 'allow', path: v });
      lastWasUA = false;
    } else lastWasUA = false;
  }
  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && uaToken.includes(a)));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules);
}

export function robotsAllows(rules, path) {
  let best = null;
  for (const r of rules) {
    if (r.path === '') continue;
    let p = r.path;
    const anchored = p.endsWith('$');
    if (anchored) p = p.slice(0, -1);
    const re = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + (anchored ? '$' : ''));
    if (!re.test(path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

// ---------- 来源分类与安全 ----------

const hostOf = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, '');
const hostMatches = (host, domain) => host === domain || host.endsWith('.' + domain);

export function isSafeUrl(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return false;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')) return false;
    return true;
  } catch { return false; }
}

/** blocked 完全不碰；platform 只记链接；其余按来源类型分类。 */
export function classifyUrl(url, cfg) {
  const host = hostOf(url);
  if ((cfg.blocked_domains || []).some((d) => hostMatches(host, d))) return 'blocked';
  if ((cfg.platform_domains || []).some((d) => hostMatches(host, d))) return 'platform';
  if (host === 'gov.cn' || host.endsWith('.gov.cn')) return 'gov';
  if ((cfg.directory_domains || []).some((d) => hostMatches(host, d))) return 'directory';
  return 'official_site';
}

export function priorityOf(url, cfg) {
  const host = hostOf(url);
  if ((cfg.priority_domains || []).some((d) => hostMatches(host, d))) return 0;
  const kind = classifyUrl(url, cfg);
  return { gov: 1, directory: 2, official_site: 3 }[kind] ?? 9;
}

export { hostOf };

// ---------- 关键词轮换 ----------

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** 品类 × 地区 × 模板 的全部组合，用互质步长遍历：相邻两天不会落在同一品类或同一地区。 */
export function pickKeywords(cfg, cursor, n) {
  const C = cfg.categories, R = cfg.regions, T = cfg.search.templates;
  const N = C.length * R.length * T.length;
  if (!N || n <= 0) return { items: [], cursor: cursor || 0, total: N };
  // 步长要让每一条依次换品类、换省份、换模板（各 +1），否则连续几次搜索会全落在同一品类：
  // 原先固定 7919，组合总数涨到 7936 后 7919 逼近 N，取模后退化成「连续取」，一天搜的全是一个品类。
  // 同时必须与 N 互质，才能保证一个周期内不重复。
  let stride = (R.length * T.length + T.length + 1) % N;
  if (stride <= 1 || gcd(stride, N) !== 1) {
    stride = 3;
    while (stride < N && gcd(stride, N) !== 1) stride += 2;
  }
  const count = Math.min(n, N);
  const items = [];
  for (let i = 0; i < count; i++) {
    const idx = ((((cursor || 0) + i) % N) * stride) % N;
    const t = idx % T.length;
    const r = Math.floor(idx / T.length) % R.length;
    const c = Math.floor(idx / (T.length * R.length));
    items.push({
      category: C[c], region: R[r],
      query: T[t].replaceAll('{category}', C[c]).replaceAll('{region}', R[r]),
    });
  }
  return { items, cursor: ((cursor || 0) + count) % N, total: N };
}

// ---------- 签名与费用 ----------

export function signString(str, privateKeyPem) {
  const key = crypto.createPrivateKey(String(privateKeyPem).replace(/\\n/g, '\n'));
  return crypto.sign(null, Buffer.from(str, 'utf8'), key).toString('base64');
}

export function sha256Hex(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

/** 没配价格就返回 null，不瞎估。 */
export function estimateCostUsd(inTok, outTok, ai) {
  const pi = ai?.price_per_mtok_in_usd, po = ai?.price_per_mtok_out_usd;
  if (typeof pi !== 'number' || typeof po !== 'number') return null;
  return Math.round(((inTok * pi + outTok * po) / 1e6) * 10000) / 10000;
}
