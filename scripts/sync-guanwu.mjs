// 把「观物研创」最新一期数据同步成前端可直接 import 的模块。
// 用法：npm run guanwu:sync
// 可指定其它快照：GUANWU_DATA="D:/path/latest.json" npm run guanwu:sync
import { readFile, writeFile, access } from 'node:fs/promises';

// 2026-12-12 起观物研创已并入本仓库 guanwu/，不再有邻仓。
// 仍保留旧路径回退，方便迁移当天的老脚本继续跑。
const candidates = [
  process.env.GUANWU_DATA,
  new URL('../guanwu/output/dashboard/data/latest.json', import.meta.url),
  new URL('../../观物研创/output/dashboard/data/latest.json', import.meta.url),
].filter(Boolean);
let source = null;
for (const file of candidates) {
  try { await access(file); source = file; break; } catch { /* 试下一个 */ }
}
if (!source) throw new Error('找不到观物研创快照：请先运行 npm run guanwu:run，或设置 GUANWU_DATA');
const report = JSON.parse(await readFile(source, 'utf8'));

// 只保留页面用得到的字段，避免把采集原文或内部路径带进静态产物。
const snapshot = {
  base_date: report.base_date || '',
  generated_at: report.generated_at || '',
  window: report.window || {},
  stats: report.stats || {},
  pain_radar: report.pain_radar || [],
  items: report.items || [],
  watch: report.watch || [],
  rejected: report.rejected || [],
  quality: report.quality || {},
  meta: report.meta || {},
};

const body = `// 由 scripts/sync-guanwu.mjs 从「观物研创」最新快照生成，请勿手改。
// 重新同步：npm run guanwu:sync
export const guanwuSnapshot = ${JSON.stringify(snapshot, null, 2)};
`;
await writeFile(new URL('../src/guanwu-data.js', import.meta.url), body);
console.log(`已同步观物研创快照：基准日 ${snapshot.base_date} · 立项 ${snapshot.items.length} 条 · 档期 ${(snapshot.window.occasions || []).length} 个`);
