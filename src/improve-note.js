// 改进建议（仅管理员）：右下角悬浮球记录 → 「数据设置 · 基础设置」汇总 → 一键复制后清空。
// 这里只放纯函数，方便直接测；挂页面在 app.js，读写库在 store.js。
//
// 版块自动识别，不再让使用者选：从哪一页记的，就归到哪个版块；
// 总览再补一句当前品类/规格，读汇总时才知道说的是哪张卡片、哪段走势。

export const IMPROVE_MODULES = ['行情总览', '数据设置 · 数据中心', '数据设置 · 报价审核', '数据设置 · 基础设置'];

const SETTINGS_VIEWS = { sources: '数据中心', review: '报价审核', general: '基础设置' };

// page / view 取自 app.js 的 state；productName 是当前选中规格的产品名（没选就空）。
export function improveSpot(page, view, { category = '', productName = '' } = {}) {
 if (page === 'settings') return { module: `数据设置 · ${SETTINGS_VIEWS[view] || '数据中心'}`, context: '' };
 const context = [category, productName].filter(x => x && String(x).trim()).join(' · ');
 return { module: '行情总览', context };
}

const pad = value => String(value).padStart(2, '0');
// 汇总里只要「月-日 时:分」，年份对日常迭代没意义，反而挤占行宽。
// 不传参数取当前时间；传空串或非法时间返回空，不要退回「现在」——那会把坏数据伪装成新记录。
export function improveTime(iso) {
 const date = iso === undefined || iso === null ? new Date() : (iso instanceof Date ? iso : new Date(iso));
 if (Number.isNaN(date.getTime())) return '';
 const bj = new Date(date.getTime() + 8 * 3600 * 1000);
 return `${pad(bj.getUTCMonth() + 1)}-${pad(bj.getUTCDate())} ${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}`;
}

// 按版块分组，组内按记录时间正序：先记的在上，跟当时的思考顺序一致。
export function groupImprovements(rows = []) {
 const map = new Map();
 for (const row of rows) {
  const key = String(row?.module || '').trim() || '未标注版块';
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(row);
 }
 return [...map.entries()].map(([module, items]) => ({
  module,
  items: items.slice().sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))),
 }));
}

// 复制出来的文字给 AI 直接读：每条三行——编号 / 位置 / 内容 + 时间。
// 编号便于用户说「改第 2 条」；「位置：」让 AI 一眼定位到版块与当前卡片；
// 内容独占一行，不会被括号里的上下文挤断。抬头带站点，避免和别的项目混。
export function improvementText(rows = [], now = new Date()) {
 const groups = groupImprovements(rows);
 if (!groups.length) return '';
 const head = `肉价通 · 改进清单 | ${improveTime(now)}\n站点：行情跳动（bbroot01.bbroot.com）`;
 let n = 0;
 const body = groups.map(group => group.items.map(row => {
  n += 1;
  const where = [group.module, String(row.context || '').trim()].filter(Boolean).join(' › ');
  const time = improveTime(row.created_at);
  return `${String(n).padStart(2, '0')} 位置：${where}\n内容：${String(row.content || '').trim()}${time ? `\n时间：${time}` : ''}`;
 }).join('\n\n')).join('\n\n');
 return `${head}\n\n${body}`;
}
