// 从 GitHub Actions（境外）探测省级市场监管局站点可达性。
//
// 为什么需要它：官方名单只在各省局网站发布，而不少政府站会拒境外 IP
// （河南局直接 403）。本机在国内测不出来，只能在 Actions 里如实探一遍，
// 再决定 sources.json 收哪几个省 —— 不做无结果的猜。
//
// 用法：node automation/factory-collector/official/probe.mjs
// 输出：每站状态码 + 找到的「食品生产许可」相关链接，并存 probe-result.json

import fs from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const CANDIDATES = [
  ['河南', 'https://scjg.henan.gov.cn/'],
  ['山东', 'http://amr.shandong.gov.cn/'],
  ['广东', 'https://amr.gd.gov.cn/'],
  ['江苏', 'http://scjgj.jiangsu.gov.cn/'],
  ['浙江', 'http://zjamr.zj.gov.cn/'],
  ['四川', 'https://scjgj.sc.gov.cn/'],
  ['湖南', 'http://amr.hunan.gov.cn/'],
  ['湖北', 'http://scjg.hubei.gov.cn/'],
  ['安徽', 'http://amr.ah.gov.cn/'],
  ['河北', 'http://scjg.hebei.gov.cn/'],
  ['福建', 'http://scjgj.fujian.gov.cn/'],
  ['江西', 'http://amr.jiangxi.gov.cn/'],
  ['陕西', 'http://snamr.shaanxi.gov.cn/'],
  ['辽宁', 'http://scjg.ln.gov.cn/'],
  ['北京', 'http://scjgj.beijing.gov.cn/'],
  ['天津', 'http://scjg.tj.gov.cn/'],
  ['重庆', 'http://scjgj.cq.gov.cn/'],
  ['上海', 'http://scjgj.sh.gov.cn/'],
  ['广西', 'http://scjdglj.gxzf.gov.cn/'],
  ['云南', 'http://amr.yn.gov.cn/'],
  ['山西', 'https://scjgj.shanxi.gov.cn/'],
  ['内蒙古', 'http://amr.nmg.gov.cn/'],
  ['吉林', 'http://scjg.jl.gov.cn/'],
  ['黑龙江', 'http://amr.hlj.gov.cn/'],
  ['贵州', 'http://amr.guizhou.gov.cn/'],
  ['甘肃', 'http://scjg.gansu.gov.cn/'],
];

async function probe(name, base) {
  const t0 = Date.now();
  try {
    const res = await fetch(base, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9' },
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    });
    const buf = Buffer.from(await res.arrayBuffer());
    let html = buf.toString('utf8');
    if (!/<\/html>/i.test(html)) { try { html = new TextDecoder('gb18030').decode(buf); } catch { /* 保持 utf8 */ } }
    const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,60}?)<\/a>/gi)]
      .map((m) => [m[1], m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, '').trim()])
      .filter(([, t]) => /食品生产许可|生产许可|行政许可|食品生产/.test(t))
      .slice(0, 3)
      .map(([h, t]) => ({ text: t.slice(0, 30), href: h }));
    return { name, base, status: res.status, ms: Date.now() - t0, bytes: buf.length, links };
  } catch (e) {
    return { name, base, status: 'ERR', ms: Date.now() - t0, error: String(e.message).slice(0, 80) };
  }
}

const out = [];
for (const [name, base] of CANDIDATES) {
  const r = await probe(name, base);
  out.push(r);
  console.log(`${String(r.status).padEnd(4)} ${name.padEnd(4)} ${r.base.padEnd(38)} ${r.ms}ms ${r.bytes || ''}`);
  if (r.links?.length) r.links.forEach((l) => console.log(`       ↳ ${l.text}  ${l.href}`));
  await new Promise((res) => setTimeout(res, 800));
}

fs.writeFileSync('probe-result.json', JSON.stringify(out, null, 2));
const ok = out.filter((r) => r.status === 200).map((r) => r.name);
console.log(`\n可达 ${ok.length}/${out.length}：${ok.join('、')}`);
