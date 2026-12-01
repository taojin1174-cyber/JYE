// 系统核价：把历史遗留的「待确认」报价一次性判完（2026-12-02 / 1202-02、03、05）。
//
// 用户要求：待确认太多，以后统一由系统审核，不需要人工干预。
// 页面与采集脚本都已改成「入库即核价」，但库里 12-02 之前积压的 pending 不会自己消失。
// 这个脚本在每次采集后跑一次，按 src/review-rules.js 的同一套规则：
//   通过 → approved（进入均价）；不通过 → rejected（不参与统计，记录保留，不物理删除）。
// 不产生新的 pending，所以跑完之后「待确认」不会再增加。
//
// 用法：
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/auto-review-quotes.mjs
//   ... --dry-run   只打印判定结果，不写库

import { auditQuote } from '../src/review-rules.js';
import { dayString } from '../src/core.js';
import { pathToFileURL } from 'node:url';

const DRY = process.argv.slice(2).includes('--dry-run');

function client() {
  const endpoint = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint || !key) throw new Error('缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 环境变量');
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const request = async (path, init = {}) => {
    const body = init.body !== undefined && typeof init.body !== 'string' ? JSON.stringify(init.body) : init.body;
    const res = await fetch(endpoint + path, { ...init, body, headers: { ...headers, ...(init.headers || {}) } });
    const text = await res.text();
    if (!res.ok) throw new Error(`${init.method || 'GET'} ${path.slice(0, 90)} → ${res.status} ${text.slice(0, 220)}`);
    return text ? JSON.parse(text) : null;
  };
  const readAll = async path => {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const sep = path.includes('?') ? '&' : '?';
      const batch = await request(`${path}${sep}limit=1000&offset=${offset}`);
      out.push(...batch);
      if (batch.length < 1000) return out;
    }
  };
  return { request, readAll };
}

const chunk = (list, size) => {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

async function main() {
  const { request, readAll } = client();
  const today = dayString();

  const [pending, products, approved] = await Promise.all([
    readAll('/rest/v1/quotes?select=id,product_id,province,city,supplier,price,status,quoted_on,valid_until,notes,collector_key&status=eq.pending&order=created_at.asc'),
    readAll('/rest/v1/products?select=id,category,name,state,spec'),
    readAll('/rest/v1/quotes?select=id,product_id,province,city,supplier,price,status,deleted_at,valid_until&status=eq.approved'),
  ]);

  if (!pending.length) {
    console.log('没有待核价的报价，系统核价无需运行');
    return;
  }

  const pass = [];
  const reject = [];
  const byRule = {};
  for (const quote of pending) {
    const verdict = auditQuote(quote, { products, reference: approved, today });
    if (verdict.status === 'approved') pass.push(quote.id);
    else {
      reject.push(quote.id);
      byRule[verdict.rule || 'other'] = (byRule[verdict.rule || 'other'] || 0) + 1;
      console.log(`  未采用 ${quote.id}｜${quote.province}${quote.city || ''}｜${quote.price} 元/kg｜${verdict.reason}`);
    }
  }
  console.log(`待核价 ${pending.length} 条｜系统通过 ${pass.length} 条｜未采用 ${reject.length} 条 ${JSON.stringify(byRule)}`);
  if (DRY) {
    console.log('--dry-run：未写入任何数据');
    return;
  }

  let updated = 0;
  for (const [status, ids] of [['approved', pass], ['rejected', reject]]) {
    for (const batch of chunk(ids, 60)) {
      await request(`/rest/v1/quotes?id=in.(${batch.join(',')})&status=eq.pending`, {
        method: 'PATCH', body: { status },
      });
      updated += batch.length;
    }
  }
  console.log(`已写回 ${updated} 条：approved ${pass.length} 条、rejected ${reject.length} 条`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(`系统核价失败：${error.message}`);
    process.exit(1);
  });
}
