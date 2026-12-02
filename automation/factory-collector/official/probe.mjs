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

// 已知的具体公告/附件页：光测首页看不出附件能不能下，直接测落地页更准
const TEST_PAGES = [
  ['惠州·xls附件', 'https://hzamr.huizhou.gov.cn/attachment/0/339/339542/5732748.xls'],
  ['台山·xlsx附件', 'http://www.cnts.gov.cn/jmtssscj/attachment/0/351/351313/3361742.xlsx'],
  ['蓬江·HTML表格', 'https://www.pjq.gov.cn/ztzl/zdlyxxgkzl/spaqxxgk/zlxx/spzlxx/content/post_3485563.html'],
  ['冠县·HTML表格', 'http://www.guanxian.gov.cn/site_gxgxxzspfwja/channel_655dc46a6831f359a71ea6d4/doc_6980198be61c4d28d46210f2.html'],
  ['莱芜·HTML表格', 'https://zwfw.jinan.gov.cn/col/col58004/art/2026/art_118397c4441a46d6b7572ca55b4f4c6b.html'],
  ['阳谷·HTML表格', 'http://www.yanggu.gov.cn/site_ygxxzspjabj/channel_x_7256_16282/'],
  ['山东局·首页', 'http://amr.shandong.gov.cn/'],
  ['江苏局·首页', 'http://scjgj.jiangsu.gov.cn/'],
  ['湖南局·首页', 'http://amr.hunan.gov.cn/'],
  ['福建局·首页', 'http://scjgj.fujian.gov.cn/'],
  ['辽宁局·首页', 'http://scjg.ln.gov.cn/'],
  ['北京局·首页', 'http://scjgj.beijing.gov.cn/'],
  ['上海局·首页', 'http://scjgj.sh.gov.cn/'],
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

console.log('\n=== 具体公告 / 附件页 ===');
for (const [name, base] of TEST_PAGES) {
  const r = await probe(name, base);
  out.push(r);
  console.log(`${String(r.status).padEnd(4)} ${name.padEnd(14)} ${r.base.slice(0, 60)} ${r.ms}ms ${r.bytes || ''}`);
  await new Promise((res) => setTimeout(res, 800));
}

fs.writeFileSync('probe-result.json', JSON.stringify(out, null, 2));
const ok = out.filter((r) => r.status === 200).map((r) => r.name);
console.log(`\n可达 ${ok.length}/${out.length}：${ok.join('、')}`);
