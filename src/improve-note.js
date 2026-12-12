// 改进建议（仅管理员）：右下角悬浮球记录 → 「系统设置 · 基础设置」汇总 → 一键复制后清空。
// 这里只放纯函数，方便直接测；挂页面在 app.js，读写库在 store.js。
//
// 版块自动识别，不再让使用者选：从哪一页记的，就归到哪个版块；
// 总览再补一句当前品类/规格，读汇总时才知道说的是哪张卡片、哪段走势。

// 2026-12-02（1202-04）：账户并入基础设置，新记录统一归到「系统设置 · 基础设置」。
// 「系统设置 · 账户」仍留在清单里，只为让 12-02 之前的历史记录还能按版块筛出来。
// 资源中心（2026-12-02）独立成一个版块：它是单独的页面，混进「行情总览」会让建议归错地方。
export const IMPROVE_MODULES = ['行情总览', '资源中心', '观物研创', '系统设置 · 数据中心', '系统设置 · 报价审核', '系统设置 · 基础设置', '系统设置 · 账户'];

// 2026-12-02 用户要求：已处理最多留 20 条，新的进来就覆盖最旧的，不做长期备份。
// 20 条滚动够回溯最近几批改版，又不会把本机存储和云端表越堆越大。
export const IMPROVE_ARCHIVE_LIMIT = 20;

const SETTINGS_VIEWS = { sources: '数据中心', review: '报价审核', general: '基础设置', account: '基础设置' };

// page / view 取自 app.js 的 state；productName 是当前选中规格的产品名（没选就空）。
export function improveSpot(page, view, { category = '', productName = '' } = {}) {
 if (page === 'settings') return { module: `系统设置 · ${SETTINGS_VIEWS[view] || '数据中心'}`, context: '' };
 if (page === 'resources') return { module: '资源中心', context: '' };
 if (page === 'guanwu') return { module: '观物研创', context: '' };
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

// 抬头用的完整时间（2026-12-02 用户要求核对抬头）：带上年份与月日时分。
// 原来只写「12-02 00:17」，跨年翻旧清单时分不清是哪一年；抬头只有一个点，加年份不占多少宽度。
export function improveStamp(when = new Date()) {
 const date = when instanceof Date ? when : new Date(when);
 if (Number.isNaN(date.getTime())) return '';
 const bj = new Date(date.getTime() + 8 * 3600 * 1000);
 return `${bj.getUTCFullYear()}-${pad(bj.getUTCMonth() + 1)}-${pad(bj.getUTCDate())} ${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}`;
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

// 按北京时间取 YYYY-MM，查询栏的月份选项与行显示都用它，避免 UTC 跨日错月。
export function improveMonth(iso) {
 const date = iso ? new Date(iso) : new Date();
 if (Number.isNaN(date.getTime())) return '';
 const bj = new Date(date.getTime() + 8 * 3600 * 1000);
 return `${bj.getUTCFullYear()}-${pad(bj.getUTCMonth() + 1)}`;
}

// 月份以归档时间为准；归档时间缺失或损坏时退回记录时间，避免老数据查不到。
function recordMonth(row) {
 const archived = row?.archived_at ? improveMonth(row.archived_at) : '';
 return archived || (row?.created_at ? improveMonth(row.created_at) : '');
}

// 历史查询（2026-12-01）：关键词覆盖原文、位置与版块；版块与月份可单独用，也可叠加。
// 时间以归档时间为准，没有归档时间才退回记录时间；坏日期不参与月份筛选，但不会被关键词丢掉。
export function queryImprovements(rows = [], query = {}) {
 const keyword = String(query.keyword || '').trim().toLocaleLowerCase();
 const module = String(query.module || '').trim();
 const month = String(query.month || '').trim();
 return (rows || []).filter(row => {
  if (keyword) {
   const haystack = [row?.content, row?.context, row?.module].join(' ').toLocaleLowerCase();
   if (!haystack.includes(keyword)) return false;
  }
  if (module && String(row?.module || '').trim() !== module) return false;
  if (month && recordMonth(row) !== month) return false;
  return true;
 });
}

// 月份选项从数据本身生成，按新的在上；空日期不造出 Pseudo 月份。
export function improveMonths(rows = []) {
 return [...new Set((rows || []).map(recordMonth).filter(Boolean))].sort().reverse();
}

// 复制出来的文字给 AI 直接读：抬头一行汇总，每条三行——编号 / 位置 / 内容 + 时间。
// 编号带记录日期（MMDD-NN）：之前只写 01/02，每次复制都从 01 重排，隔天或隔批就对不上号
// （2026-11-30 用户说「接着 06」，清单里根本没有 06，就是重排造成的歧义）。
// 抬头带条数，一眼知道这次给出去几条；带站点，避免和别的项目混。
export function improvementText(rows = [], now = new Date()) {
 const groups = groupImprovements(rows);
 if (!groups.length) return '';
 const copyAt = improveStamp(now);
 const copyDay = copyAt ? copyAt.slice(5, 7) + copyAt.slice(8, 10) : '';
 let n = 0;
 const body = groups.map(group => group.items.map(row => {
  n += 1;
  const where = [group.module, String(row.context || '').trim()].filter(Boolean).join(' › ');
  const time = improveTime(row.created_at);
  // 记录时间坏掉时退回复制当天，宁可日期不准也不能丢掉编号。
  const day = time ? time.slice(0, 2) + time.slice(3, 5) : copyDay;
  const no = day ? `${day}-${String(n).padStart(2, '0')}` : String(n).padStart(2, '0');
  return `${no} 位置：${where}\n内容：${String(row.content || '').trim()}${time ? `\n时间：${time}` : ''}`;
 }).join('\n\n')).join('\n\n');
 // 站点名统一为「肉价通」（2026-11-30）：旧名「行情跳动」已于 2026-12-12 全部改为「肉价通」（含归档目录与克隆目录名）。
 // 2026-12-11：抬头去掉重复的站名（第一行已有「肉价通」），只留域名；
 // 「复制全部」混进已处理条目时再加一行状态统计，避免待处理与已处理混在一起分不清。
 const archivedCount = rows.filter(row => row?.status === 'archived').length;
 const openCount = rows.length - archivedCount;
 const status = archivedCount ? `\n状态：待处理 ${openCount} · 已处理 ${archivedCount}` : '';
 const head = `肉价通 · 改进清单 | ${copyAt} · 共 ${n} 条\n站点：bbroot01.bbroot.com${status}`;
 return `${head}\n\n${body}`;
}

// 单条再复制（2026-12-02）：已处理的条目经常要「再发一次」，所以每条单独给一个复制按钮。
// 抬头仍带站点与条数，编号沿用清单规则（记录日的 MMDD + 该条在列表中的序号），
// 复制出来的文本与整份清单里的那一条长得一样，发给 AI 不会认错。
export function improvementItemText(row, seq = 1, now = new Date()) {
 const copyAt = improveStamp(now);
 const copyDay = copyAt ? copyAt.slice(5, 7) + copyAt.slice(8, 10) : '';
 const time = improveTime(row?.created_at);
 const day = time ? time.slice(0, 2) + time.slice(3, 5) : copyDay;
 const no = day ? `${day}-${String(seq).padStart(2, '0')}` : String(seq).padStart(2, '0');
 const where = [String(row?.module || '').trim() || '未标注版块', String(row?.context || '').trim()].filter(Boolean).join(' › ');
 const head = `肉价通 · 改进清单 | ${copyAt} · 共 1 条\n站点：bbroot01.bbroot.com`;
 return `${head}\n\n${no} 位置：${where}\n内容：${String(row?.content || '').trim()}${time ? `\n时间：${time}` : ''}`;
}
