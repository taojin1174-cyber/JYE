// 入库前的结构自检：主表是否有 factory_kind 列。
//
// 没有这一列时，入库函数 20261203_factory_kind.sql 还没执行，
// 此时如果硬灌，包材会被当成食品写进去（或者整批失败），
// 所以这里直接拦下并给出可执行的结论，不做任何写入。
const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!URL || !KEY) {
  console.error('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const res = await fetch(`${URL}/rest/v1/factory_resources?select=factory_kind&limit=1`, {
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
});
const text = await res.text();

if (res.ok) {
  console.log('OK 主表已有 factory_kind 列');
  process.exit(0);
}

if (text.includes('42703') || /column .*factory_kind.* does not exist/i.test(text)) {
  console.error('MISSING_COLUMN 主表还没有 factory_kind 列');
  console.error('请先在 Supabase SQL Editor 执行 supabase/migrations/20261203_factory_kind.sql，再重跑本工作流。');
  process.exit(2);
}

console.error(`列检查失败：${res.status} ${text.slice(0, 200)}`);
process.exit(1);
