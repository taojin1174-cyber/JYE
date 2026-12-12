import { dayString, shiftDay, addMonths, monthsBetween, provinces, bases, statuses, money, moneyJin, jin, UNIT_LABEL, normalizePrice, normalizeFreight, latestQuotes, summarize, trend, validateQuote, csvCell, isValidQuote, matchesLeadCategory, leadPriceKg, hasComparableSpec } from './core.js';
import { leadPrefill } from './lead-prefill.js';
import { buildQuickQuote, autoConvertible, dedupeAutoQuotes, guardOutliers, AUTO_VALID_MONTHS } from './lead-quick.js';
// 系统核价规则（2026-12-02）：报价不再进「待确认」，入库前按同一套规则直接放行或拒收。
import { auditQuote } from './review-rules.js';
import { filterExport } from './export-filter.js';
import { store, probeCloud } from './store.js';
import { partOf, partsFor, groupByPart, defaultProductId, isWholeCarcass, DEFAULT_PART } from './parts.js';
import { improveSpot, groupImprovements, improvementText, improvementItemText, improveTime, improveMonth, improveMonths, queryImprovements, IMPROVE_MODULES } from './improve-note.js';
import { sourceCatalog,sourceKinds } from './sources.js';
// 价格口径自检：把「元/斤当元/kg」这类历史误录按倍数还原，只改展示与统计，不动库。
import { unitAuditSummary, readUnitExempt, addUnitExempt, clearUnitExempt } from './unit-guard.js';
import { createSettingsAccess } from './settings-access.js';
import { accessGate } from './access-gate.js';
// 员工账号：角色名与权限项集中在这一个模块，界面不要另抄一份文案（改字要改两处的坑）。
import { roleNames, permissionNames, defaultPermissions } from './permissions.js';
// 全站风格：默认（松绿行情）/ APPLE 风。只换外观，不动逻辑。
import { readSkin, applySkin, skinLabel, skinTiles } from './skin.js';
// 观物研创 · 选品参谋：快照由 npm run guanwu:sync 从邻仓最新一期生成。
import { guanwuSnapshot } from './guanwu-data.js';
import { guanwuMeta } from './guanwu-meta.js';
// 资源中心 · 工厂资源：字段与 factory_resources 表一致，这里只做展示派生。
import {
 factorySourceKind, lastCollectedAt, SOURCE_LABEL,
 factoryCategory, factoryRating, factoryOem, factoryQuality, factoryDetailFields,
 filterResourceRows, resourceFacets, resourceStats, paginateRows, RESOURCE_PAGE_SIZE,
 factoryKind, kindCounts, categoriesOf, categoryOf, FACTORY_KINDS, provinceKey,
} from './factory-view.js';

// 首屏把已保存的风格落地（index.html 的内联脚本已先设过一次，这里补齐 meta 主题色与默认态）。
applySkin(readSkin());

const icons = {
  plus:'<path d="M12 5v14M5 12h14"/>', down:'<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>', search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', chevron:'<path d="m9 6 6 6-6 6"/>',
  check:'<path d="m5 12 4 4 10-10"/>', close:'<path d="m6 6 12 12M6 18 18 6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>', layers:'<path d="m12 3 10 6-10 6L2 9l10-6ZM2 14l10 6 10-6"/>',
  shield:'<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z"/><path d="m8 12 3 3 5-5"/>', refresh:'<path d="M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6"/>',
  sortNew:'<path d="M12 4v15m-5-5 5 5 5-5"/>', sortOld:'<path d="M12 20V5m-5 5 5-5 5 5"/>',
  filter:'<path d="M4 5h16l-6.2 7.4V19l-3.6 2v-8.6L4 5Z"/>',
};
const icon = (name,size=16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||icons.layers}</svg>`;
// 底部胶囊的页签顺序：选品参谋放在资源中心之后、系统设置之前。
const NAV_ITEMS=[['overview','行情总览'],['resources','资源中心'],['guanwu','观物研创'],['settings','系统设置']];
const esc = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
// 资源中心默认看哪一边：记住上次选择，但只认这两个值（乱写的一律回到食品工厂）。
function readFactoryKind(){try{return localStorage.getItem('hqt-rc-kind')==='packaging'?'packaging':'food';}catch{return 'food';}}
const state={page:location.hash.slice(1)||'overview',days:0,basis:'factory',category:'',province:'',product:'',source:'',search:'',sort:'price',sortDir:'asc',pageNumber:1,sourceKind:'',leadKind:'',leadCategory:'',leadUse:'convertible',leadSource:'',leadSort:'date_desc',leadRange:30,
// 2026-11-29 定版二：参数区两端都默认收起。用户要求「行情总览 / 系统设置 / 录入报价 / 导出数据 / 筛选」
// 五个排在一条带子上，而五个下拉 + 搜索需要约 1000px、五个按钮已占 686px（内容区仅 1280px），
// 常显必然再折一行。收起后首屏只有一条顶栏，条件摘要写进筛选按钮的 title 与徽标。
filtersOpen:false,
// 改进建议卡的两个视图：待处理（open）/ 已处理（archived，留底回看）。
// 历史查询条件常驻在卡片里；切页签、切栏目都不清掉，方便连续翻同一个关键词。
improveTab:'open',improveQuery:{keyword:'',module:'',month:''},
// 资源中心 · 工厂资源的筛选条件（只在本页有效，不进 URL，避免与行情筛选串味）。
// rcKind 区分食品工厂 / 包材工厂，两套品类互不通用，所以切类型必须清掉品类条件。
rcQuery:'',rcCategory:'',rcProvince:'',rcCity:'',rcRating:'',rcOem:'',rcQuick:'',rcPage:1,rcKind:readFactoryKind()};
let data={products:[],quotes:[],leads:[]};
let busy=false;
let sessionStore;
try { sessionStore = sessionStorage; } catch {}
const settingsAccess = createSettingsAccess(sessionStore, location.pathname);
state.settingsView = 'sources';
// 资源中心（2026-12-02）：工厂资源的展示与采集状态。
// 字段与 factory-collector/website/migration-001.sql 一列不差，这里只负责显示与筛选，
// 不改任何字段含义，也不新增业务字段——以后整表导进另一个网站时不需要再做映射。
// 数据由 GitHub Actions 每天 03:30（北京时间）采集、验签、入库；页面是只读的。
const FACTORY_PAGE_SIZE = RESOURCE_PAGE_SIZE; // 与参考页一致：每页 24 家

// 北京时间戳：资源中心只需要年月日时分，秒没有意义。
function bjStamp(iso) {
 const t = Date.parse(iso);
 if (Number.isNaN(t)) return '';
 const d = new Date(t + 8 * 3600 * 1000);
 const p = (n) => String(n).padStart(2, '0');
 return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function rcOption(value, label, current) {
 return `<option value="${esc(value)}"${String(current || '') === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
}

// 下拉项：参考页对品类 / 省份带条数（名称（n）），评级与代工状态是固定文案、不带条数，城市只显示市名。
function rcSelect(id, aria, emptyLabel, rows, current, extra = '') {
 const options = rows.map((x) => {
  const value = String(x.value ?? x.name ?? '');
  const label = x.label ?? (Number(x.count) > 0 ? `${x.name}（${x.count}）` : String(x.name ?? ''));
  return rcOption(value, label, current);
 }).join('');
 return `<select id="${id}" data-rc-filter="${id.replace('resource-', '')}" aria-label="${esc(aria)}"${extra}>${rcOption('', emptyLabel, current)}${options}</select>`;
}

// 评级 / 代工状态的选项文案与参考页一字不差（参考页这两项没有条数，也没有 title 之外的解释）。
const RATING_OPTIONS = [
 { value: 'A', label: 'A 级 · 国际认证' },
 { value: 'B', label: 'B 级 · HACCP' },
 { value: 'C', label: 'C 级 · 其他认证' },
 { value: 'unrated', label: '未评级 · 缺认证依据' },
];
const OEM_OPTIONS = [
 { value: 'yes', label: '明确可代工' },
 { value: 'pending', label: '待确认' },
 { value: 'no', label: '暂不代工' },
];
const RATING_HINT = 'A级：BRC/FDA/FSSC/SQF；B级：HACCP；C级：其他有效认证';

// 卡片：结构与参考页一字不差。表里没有的列（工厂编码、最新沟通）不编造，缺就按参考页的写法显示「待补充」。
function resourceCard(row) {
 const q = factoryQuality(row);
 const rating = factoryRating(row);
 const oem = factoryOem(row);
 const id = esc(String(row.id ?? ''));
 const oemTag = oem === 'yes' ? '<span class="oem-yes">明确可代工</span>'
  : oem === 'no' ? '<span class="oem-no">暂不代工</span>' : '<span class="oem-pending">待确认</span>';
 // 参考页的这一行是「省 · 标准大类」，不是「省 · 市」。
 const location = [row.province, categoryOf(state.rcKind, row)].map((v) => String(v || '').trim()).filter(Boolean).join(' · ');
 return `<article class="resource-card" data-rc-detail="${id}">
    <div class="resource-card-top"><div>
      <button type="button" class="resource-card-name" data-rc-detail="${id}">${esc(row.name || '未填名称')}</button>
      ${row.credit_code ? `<div class="resource-card-code">${esc(row.credit_code)}</div>` : ''}
    </div><div class="resource-tags"><span class="rating-${rating || 'unrated'}">${rating ? `${rating}级` : '未评级'}</span>${oemTag}</div></div>
    <div class="resource-product">${esc(row.products || categoryOf(state.rcKind, row) || '主营产品待补充')}</div>
    <div class="resource-meta"><span>${esc(location || '地区与品类待补充')}</span><span>${esc(row.contact_phone || '电话待补充')}</span></div>
    <div class="resource-card-bottom"><span>${esc(row.contact_name || '联系人待补充')} · 完整度 ${q.score}%</span><button type="button" class="button secondary small" data-rc-edit="${id}">编辑</button></div>
  </article>`;
}

function resourceListHtml() {
 const rows = resourceRowsFiltered();
 if (!rows.length) {
  const needLogin = store.cloud && !store.role;
  const kindLabel = state.rcKind === 'packaging' ? '包材工厂' : '食品工厂';
  const hasAny = (data.factories || []).some((r) => factoryKind(r) === state.rcKind);
  const empty = hasAny
   ? '没有找到匹配工厂<span>可调整关键词或筛选条件。</span>'
   : needLogin
    ? `登录后才能读取${kindLabel}资料<span>工厂库含联系电话与联系人，只对已登录账号开放；先登录，这里就会显示。</span>`
    : `${kindLabel}资料库还没有内容<span>自动采集每天约北京时间 03:30 运行，跑完第一批后这里就会出现记录；上方「自动采集」一行能看到最近批次。</span>`;
  return `<div class="resource-empty"><b>${empty.split('<span>')[0]}</b><span>${empty.split('<span>')[1] || ''}</span></div>`;
 }
 return paginateRows(rows, state.rcPage).rows.map(resourceCard).join('');
}

function resourcePagerHtml() {
 const rows = resourceRowsFiltered();
 const { page, pageCount } = paginateRows(rows, state.rcPage);
 if (pageCount <= 1) return '';
 const from = Math.max(1, page - 2);
 const to = Math.min(pageCount, page + 2);
 let html = `<button ${page === 1 ? 'disabled' : ''} data-rc-page="${page - 1}">上一页</button>`;
 for (let n = from; n <= to; n += 1) html += `<button class="${n === page ? 'active' : ''}" data-rc-page="${n}">${n}</button>`;
 html += `<button ${page === pageCount ? 'disabled' : ''} data-rc-page="${page + 1}">下一页</button><span>第 ${page} / ${pageCount} 页</span>`;
 return html;
}

// 筛选只在前端内存里做：工厂表远不到需要分页查询的量级，本地筛选点一下就有结果，不用等网络。
function resourceRowsFiltered() {
 return filterResourceRows(data.factories || [], {
  keyword: state.rcQuery, category: state.rcCategory, province: state.rcProvince,
  city: state.rcCity, rating: state.rcRating, oem: state.rcOem, kind: state.rcKind,
 });
}

function resourceFilterNote() {
 const labels = [];
 if (state.rcQuery.trim()) labels.push(`关键词：“${state.rcQuery.trim()}”`);
 if (state.rcCategory) labels.push(`品类：${state.rcCategory}`);
 if (state.rcProvince) labels.push(`地区：${state.rcProvince}`);
 if (state.rcCity) labels.push(`城市：${state.rcCity.split('|')[1] || state.rcCity}`);
 if (state.rcRating) labels.push(`评级：${state.rcRating === 'unrated' ? '未评级' : `${state.rcRating}级`}`);
 if (state.rcOem) labels.push(`代工：${{ yes: '明确可代工', pending: '待确认', no: '暂不代工' }[state.rcOem] || state.rcOem}`);
 return labels.length ? `当前条件 · ${labels.join(' / ')}` : '';
}

function resourceStatsHtml(stat) {
 const quick = (key, label, value, title) => `<div class="resource-stat-action${state.rcQuick === key ? ' active' : ''}" data-rc-quick="${key}" role="button" tabindex="0" title="${esc(title)}"><small>${label}</small><strong id="${key === 'all' ? 'resource-stat-total' : key === 'grade-a' ? 'resource-stat-grade-a' : 'resource-stat-oem'}">${value}</strong></div>`;
 const label = state.rcKind === 'packaging' ? '包材工厂' : '食品工厂';
 return `<div class="resource-stats">${quick('all', label, stat.total, `查看全部${label}`)}${quick('grade-a', 'A 级工厂', stat.gradeA, '筛选 A 级工厂')}${quick('oem-yes', '明确可代工', stat.oem, '筛选明确可代工工厂')}<div><small>当前结果</small><strong id="resource-stat-results">${stat.matching}</strong></div></div>`;
}

// 两个切换按钮：条数直接写在按钮上，另一边的规模一眼可见，不用点进去才发现是空的。
function resourceKindSwitch(all) {
 const counts = kindCounts(all);
 return `<div class="resource-kind-switch" role="tablist" aria-label="工厂类型">${FACTORY_KINDS.map((k) => `<button type="button" role="tab" data-rc-kind="${k.key}" class="${state.rcKind === k.key ? 'active' : ''}" aria-selected="${state.rcKind === k.key}">${k.label}<span>${counts[k.key] || 0}</span></button>`).join('')}</div>`;
}

// 城市下拉只列已选省份下的城市：选了广东，就不该在列表里看到贵阳、郑州。
// 未选省份时给市名带上省份前缀，同名城市（市辖区、安宁市这类）才分得清是哪一个。
function rcCityOptions(cities, province) {
 const key = provinceKey(province);
 const list = key ? cities.filter((c) => provinceKey(String(c.value).split('|')[0]) === key) : cities;
 return list.map((c) => {
  const [p, name] = String(c.value).split('|');
  return { value: c.value, label: key ? name : `${p} · ${name}` };
 });
}

// 自动采集状态：把「到底跑没跑、抓了多少」直接写在资源中心。
// 之前只有空态里一句「每天 03:30 运行」，用户看不到批次，就会以为后台没在扒数据。
// 数据来自 collect_batches（最近 5 批）；读不到时整条不显示，不伪造成「正常运行」。
const COLLECT_STATUS_LABELS = { applied: '已入库', partially_applied: '部分入库', pending_review: '待审核', reverted: '已回滚', rejected: '已拒绝' };
function resourceCollectStatus(all) {
 const batches = data.batches || [];
 const latest = [...batches].sort((a, b) => Number(a.id || 0) - Number(b.id || 0)).pop();
 const last = lastCollectedAt({ batches, factories: all });
 let stats = {};
 try { stats = JSON.parse(latest?.stats_json || '{}') || {}; } catch { /* 坏 JSON 当空处理 */ }
 const errors = Array.isArray(stats.errors) ? stats.errors.length : 0;
 const detail = latest
  ? `最近批次 ${improveTime(latest.created_at || latest.pulled_at) || '时间未知'} · 搜索 ${Number(stats.searches || 0)} 次 · 读页 ${Number(stats.pages_fetched || 0)} 个 · 候选 ${Number(stats.candidate_count || 0)} 家${errors ? ` · 错误 ${errors} 条` : ''} · ${COLLECT_STATUS_LABELS[latest.status] || latest.status || '状态未知'}`
  : '还没有收到采集批次';
 // 有批次但库里没有记录，说明这一批没抓到可入库的企业，给出下一步该看什么。
 const hint = !latest
  ? '每天约北京时间 03:30 自动运行；跑完第一批后这里会出现记录。'
  : !all.length
   ? '批次已回流但库里仍为空：先看错误条数，再查搜索额度与 AI 额度。'
   : `工厂库最近更新 ${improveTime(last) || '—'}`;
 return `<div class="resource-collect-status" role="status"><span class="resource-collect-dot${latest ? ' live' : ''}" aria-hidden="true"></span><b>自动采集</b><span>${esc(detail)}</span><small>${esc(hint)}</small></div>`;
}

function resources() {
 if (!data.factoriesLoaded && !data.factoryError) {
  // 1211-01：载入态不再是一行干巴巴的白字。iOS 风细转圈 + 说明 + 骨架条，
  // 让人一眼看出是「正在读工厂库」，而不是页面空白或出错。
  return `<section class="resource-center" data-resource-root><div class="resource-loading" role="status" aria-live="polite"><span class="resource-loading-spinner" aria-hidden="true"></span><b class="resource-loading-title">正在载入工厂资源</b><p class="resource-loading-hint">首次进入资源中心需要读取一次工厂库，读取完成后筛选和翻页都在本机完成。</p><div class="resource-loading-skeleton" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div></div></section>`;
 }
 if (data.factoryError) {
  return `<section class="resource-center" data-resource-root><div class="resource-empty"><b>工厂资源加载失败</b><span>行情总览不受影响。网络恢复后可重新读取工厂库。</span><span>数据库返回：${esc(String(data.factoryError).slice(0, 140))}</span><button class="btn small" data-action="retry-data">重新加载</button></div></section>`;
 }
 const all = data.factories || [];
 const rows = all.filter((r) => factoryKind(r) === state.rcKind);
 const facets = resourceFacets(rows, state.rcKind);
 const filtered = resourceRowsFiltered();
 return `<section class="resource-center" data-resource-root>
  <header class="resource-actions">
    <h1><span class="center-brand-title"><span>资源中心</span></span></h1>
    <div class="resource-toolbar" role="group" aria-label="资源中心操作">
      <button type="button" class="button primary" data-rc-action="new">手动录入</button>
      <button type="button" class="button" data-rc-action="import">导入 Excel</button>
      <button type="button" class="button" data-rc-action="dedupe">去重整理</button>
      <button type="button" class="button" data-rc-action="export">导出筛选结果</button>
      <button type="button" class="button" data-rc-action="template">下载导入模板</button>
    </div>
  </header>
  ${resourceCollectStatus(all)}
  ${resourceKindSwitch(all)}
  <div class="card resource-filter-panel">
    <div class="resource-search-bar">
      <div class="resource-search-box"><span>⌕</span><input id="resource-search" aria-label="搜索产品、工艺或工厂名称" type="search" placeholder="搜索产品、工艺或工厂名称" value="${esc(state.rcQuery)}"></div>
      ${rcSelect('resource-category', '标准大类', '全部标准大类', facets.categories, state.rcCategory)}
      ${rcSelect('resource-province', '地区或省份', '全部地区 / 省份', facets.provinces, state.rcProvince)}
      ${rcSelect('resource-city', '城市', '全部城市', rcCityOptions(facets.cities, state.rcProvince), state.rcCity)}
      ${rcSelect('resource-rating', '评级', '全部评级', RATING_OPTIONS, state.rcRating, ` title="${esc(RATING_HINT)}"`)}
      ${rcSelect('resource-oem', '代工状态', '全部代工状态', OEM_OPTIONS, state.rcOem)}
      <button class="work-filter-reset" data-rc-action="reset">重置</button>
    </div>
    <div class="resource-result-note" id="resource-result-note" role="status">${esc(resourceFilterNote())}</div>
  </div>
  ${resourceStatsHtml(resourceStats(rows, filtered.length))}
  <div class="card resource-workspace">
    <div class="resource-list" id="resource-list">${resourceListHtml()}</div>
    <div class="resource-pager" id="resource-pager">${resourcePagerHtml()}</div>
  </div>
</section>`;
}

// 只重绘结果区：搜索框在结果区外，整页 render 会让正在输入的内容丢焦点。
function refreshFactoryResults() {
 const rows = resourceRowsFiltered();
 const list = document.querySelector('#resource-list');
 if (list) list.innerHTML = resourceListHtml();
 const pager = document.querySelector('#resource-pager');
 if (pager) pager.innerHTML = resourcePagerHtml();
 const results = document.querySelector('#resource-stat-results');
 if (results) results.textContent = String(rows.length);
 const note = document.querySelector('#resource-result-note');
 if (note) note.textContent = resourceFilterNote();
 document.querySelectorAll('.resource-stat-action').forEach((el) => el.classList.toggle('active', el.dataset.rcQuick === state.rcQuick));
}

// 详情弹窗：结构与参考页一致，字段由 factory-view 统一给出（空值不渲染空行）。
function resourceDetailDialog(row) {
 const fields = factoryDetailFields(row);
 const host = document.querySelector('.resource-center');
 if (!host || !row) return;
 document.querySelector('#resource-detail-modal')?.remove();
 const source = row.source_sheet || SOURCE_LABEL[factorySourceKind(row.source_url)] || '自动采集';
 const icon = factoryKind(row) === 'packaging' ? '📦' : '🏭';
 host.insertAdjacentHTML('beforeend', `<div class="modal-overlay show" id="resource-detail-modal"><div class="modal resource-detail-modal">
   <div class="modal-title"><span>${icon} ${esc(row.name || '未填名称')}</span><span class="modal-close" data-rc-close="detail">✕</span></div>
   <div class="resource-detail-sub">${esc(row.credit_code || '未设工厂编码')} · 来源：${esc(source)}</div>
   <div class="resource-detail-grid">${fields.map(([label, value]) => `<div><small>${esc(label)}</small><p>${esc(value)}</p></div>`).join('')}</div>
   <div class="modal-footer"><button class="btn" data-rc-close="detail">关闭</button></div>
 </div></div>`);
}
// 导出与模板都走本地 CSV（Excel 可直接打开）：静态站没有服务端，不为了一个导出加接口。
function exportResourceCsv() {
 const rows = resourceRowsFiltered();
 if (!rows.length) { toast('当前筛选没有可导出的工厂'); return; }
 const header = ['工厂类型', '工厂名称', '省份/地区', '城市', '工厂地址', '信用代码', '联系人', '联系电话', '主营产品', '标准大类', '体系认证', '生产许可证', '月/年产能', '工厂规模', '厂房面积', '人员数量', 'MOQ', '交货周期', '报价区间', '代工状态', '评级', '资料完整度', '来源', '来源链接', '采集时间'];
 const lines = rows.map((r) => {
  const q = factoryQuality(r);
  const kind = factoryKind(r);
  return [kind === 'packaging' ? '包材工厂' : '食品工厂', r.name, r.province, r.city, r.address, r.credit_code, r.contact_name, r.contact_phone, r.products,
   categoryOf(kind, r), r.certifications, r.license, r.capacity, r.scale, r.area, r.personnel, r.moq,
   r.lead_time, r.price_range, { yes: '明确可代工', no: '暂不代工', pending: '待确认' }[factoryOem(r)],
   factoryRating(r) || '未评级', `${q.score}%`, r.source_sheet, r.source_url, r.collected_at];
 });
 const kindName = state.rcKind === 'packaging' ? '包材工厂' : '食品工厂';
 download(`\uFEFF${[header, ...lines].map((r) => r.map(csvCell).join(',')).join('\r\n')}`, `${kindName}资源库-${dayString()}.csv`);
 toast(`已导出 ${rows.length} 家${kindName}`);
}

function downloadResourceTemplate() {
 const header = ['工厂编码', '工厂名称', '省份/地区', '城市', '详细地址', '产品大类', '主营产品', '对接人姓名', '对接人电话', '代工状态', '体系认证', '生产许可证', '月/年产能', '最小起订量(MOQ)', '常规交货周期', '报价区间', '最新沟通情况', '备注'];
 const sample = ['', '示例：某某食品有限公司', '广东', '佛山', '南海区某某路 1 号', '腌腊肉制品', '腊肠、腊肉', '张经理', '13800000000', '可代工 / OEM', 'HACCP', 'SC10444060500001', '年产 5000 吨', '500 kg', '15 天', '待询价', '', ''];
 download(`\uFEFF${[header, sample].map((r) => r.map(csvCell).join(',')).join('\r\n')}`, '工厂资料导入模板.csv');
 toast('模板已下载，可用 Excel 打开填写');
}

function readRoute() {
 const route = location.hash.slice(1) || 'overview';
 // 2026-12-02（1202-05）：报价审核整块下线，系统直接核价，旧 #review / #settings/review 落到数据中心。
 // 采购比价已并入行情总览（2026-11-28）；账户并入基础设置（2026-12-02）。
 // 2026-12-02（1202-01）：新增「资源中心」页，位置在行情总览右侧；内容未接入，先保持空态。
 state.page = ['sources','settings','settings/sources','settings/general','settings/account','settings/review','review'].includes(route) ? 'settings' : route === 'compare' ? 'overview' : route === 'resources' ? 'resources' : route === 'guanwu' ? 'guanwu' : route;
 if(state.page === 'settings') state.settingsView = (route === 'settings/general' || route === 'settings/account') ? 'general' : 'sources';
}
readRoute();
const admin=()=>store.role==='admin';
const canWrite=()=>['admin','editor'].includes(store.role);
const product=id=>data.products.find(p=>p.id===id);
// 停用品类 / 已删除品类从所有核价入口一并移除，报价数据本身不删。
const excludedCats=()=>new Set([...(data.prefs?.disabledCategories||[]),...(data.prefs?.deletedCategories||[])]);
const visibleProducts=()=>data.products.filter(p=>!excludedCats().has(p.category));
const categories=()=>[...new Set([...['猪','鸡','鸭','鹅','羊'].filter(c=>!excludedCats().has(c)),...visibleProducts().map(p=>p.category)])];
// 总览默认只看主力三类。2026-11-18 用户要求：产品参考均价默认只显示鹅、鸡、鸭，其余品类收起。
const CORE_CATS=['鹅','鸡','鸭'];
const leadCategories=()=>[...new Set([...categories(),'牛',...(data.leads||[]).map(l=>l.category).filter(Boolean)])].filter(c=>!excludedCats().has(c));
const productOptions=current=>{const list=visibleProducts();const cur=product(current);if(cur&&!list.includes(cur))list.unshift(cur);return list;};
const quoteVisible=q=>!excludedCats().has(product(q.product_id)?.category);
const HANDLED_LEADS=new Set(['converted','dismissed','deleted']);
// 处理方式筛选：只有供货线索能「核实入库」，行情 / 周报只能作参考。与来源类型是两个维度，可叠加。
// 2026-11-28 起默认只看「可核实入库」——打开数据中心就是为了核价，不该先被行情资讯冲满屏。
// 但用户主动切到某个不能核价的类型（行情均价 / 行业资讯）时，再套这条默认只会得到空表，
// 此时按「全部处理方式」处理，避免两个筛选互相抵消。传入 kind 是为了让类型按钮上的数字
// 按「点下去真能看到几条」来算，否则会出现按钮显示 0、点开却有一堆的情况。
const leadUseOk=(l,kind=state.leadKind)=>!state.leadUse||(kind&&kind!=='supply')||(state.leadUse==='convertible'?l.kind==='supply':l.kind!=='supply');
const matchesLeadUse=l=>leadUseOk(l);
const options=(values,current,first)=>`${first!==undefined?`<option value="">${esc(first)}</option>`:''}${values.map(v=>{const [value,label]=Array.isArray(v)?v:[v,v];return `<option value="${esc(value)}" ${current===value?'selected':''}>${esc(label)}</option>`;}).join('')}`;
const productLabel=p=>p?`${p.name} / ${p.state} / ${p.spec}`:'产品已移除';
// 规格本身就写着「待核实」时不再补一行同样的说明，避免同一个意思出现两次。
const productCell=p=>p?`<div class="product-name">${esc(p.name)}<span class="tag ${p.state==='鲜品'?'fresh':'frozen'}">${esc(p.state)}</span></div><div class="product-spec">${esc(p.spec)}</div>${hasComparableSpec(p)?'':`<div class="product-spec">${/待核实/.test(p.spec||'')?'不计入均价':'规格待核实，暂不统计'}</div>`}`:'未知产品';
// 供货报价表只要「产品名 + 鲜冻 + 少量规格」：规格本身写着「待核实」时不再占一行，
// 是否计入均价由表尾那句说明统一交代，不在每行重复。
const quoteProductCell=p=>p?`<div class="product-name">${esc(p.name)}<span class="tag ${p.state==='鲜品'?'fresh':'frozen'}">${esc(p.state)}</span></div>${hasComparableSpec(p)?`<div class="product-spec">${esc(p.spec)}</div>`:''}`:'未知产品';
const queryOptions=(id,extra={})=>({days:state.days,basis:state.basis,province:state.province,productId:id,products:data.products,...extra});
const stats=id=>summarize(latestQuotes(data.quotes,queryOptions(id)));
// 来源 / 网址 / 采集痕迹一律只在「系统设置」输入密码解锁后出现。
const unlocked=()=>settingsAccess.isUnlocked();
const ORIGIN_LINE=/原文|采集|平台|脱敏|来源名称|联系人|电话|\u8089\u4ea4\u6240|\u0072oujiaosuo|https?:\/\//i;
const safeNotes=notes=>{
 if(unlocked())return String(notes??'');
 const text=String(notes??'').split('\n').filter(line=>line.trim()&&!ORIGIN_LINE.test(line)).join('\n').trim();
 return text||'无';
};
const periodSelect=()=>`<select aria-label="报价范围" data-filter="days">${options([[0,'全部有效'],[1,'当日报价'],[7,'近 7 天'],[30,'近 30 天']],state.days)}</select>`;
const basisSelect=()=>`<select aria-label="计价口径" data-filter="basis">${options(Object.entries(bases),state.basis)}</select>`;
const provinceSelect=()=>`<select aria-label="地区" data-filter="province">${options(provinces,state.province,'全国地区')}</select>`;
// 品类筛选：常用（鹅 / 鸡 / 鸭）为默认，全部放在其次，其余每个品类各一个标签，
// 避免把蛋品、豆制品等低频品类平铺在默认视图里。
function changeValue(values) {
  // 品类变了，原先选中的规格多半已不在候选里（下拉按品类过滤），继续留着会让走势和报价表指向别的品类。
  // 2026-12-02（1202-07 重做）：默认白条在「切品类」这一下当场算好，不再留一个「下次渲染再补」的标记。
  // 标记法在手机端会有窗口期——切页、刷新、异步回填任一次渲染都可能把它当成本次切换，
  // 表现就是刚选的「全部产品规格」又被改回白条。同步算就没有这个窗口。
  if ('category' in values && values.category !== state.category) {
    Object.assign(state, values, { product: '', pageNumber: 1 });
    applyDefaultProduct();
    render();
    return;
  }
  // 用户自己动手选的规格要记住：选「全部」就一直是全部，不再被白条顶回去（含刷新与切页回来）。
  if ('product' in values) rememberAllSpecs(state.category, values.product === '');
  Object.assign(state, values, { pageNumber: 1 });
  render();
}

// 回到首页默认视图（2026-11-30 需求）：点「肉价通」或「行情总览」都回到这里。
// 之前停在某个品类 / 规格或带着筛选条件时，再点这两个入口毫无反应——路由没变，什么都不会发生。
// 这里把品类、规格、省份、来源、搜索、周期全部还原成默认，收起参数区、回到第一页并滚到顶部。
function goHome() {
 Object.assign(state, { page:'overview', days:0, basis:'factory', category:'', province:'', product:'', source:'', search:'', sort:'price', sortDir:'asc', pageNumber:1, filtersOpen:false });
 const hash = location.hash.replace(/^#/, '');
 if (hash !== 'overview') location.hash = 'overview';
 else render();
 if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo({ top:0, behavior:'smooth' });
}

// 数据库最近一次写入的时间（2026-12-02 / 1202-03）：进系统设置时挂在「肉价通」右侧。
// 取已入库报价的 created_at 与线索的 fetched_at，谁新用谁；自动采集每 6 小时跑一次，
// 这个时间就是「库里最新到什么时候」。读不到就整块不渲染，不拿本机时间冒充。
function dbStamp(){
 const newest=(list,key)=>(list||[]).reduce((max,row)=>{const t=Date.parse(row?.[key]||'')||0;return t>max?t:max;},0);
 const latest=Math.max(newest(data.quotes,'created_at'),newest(data.leads,'fetched_at'),Date.parse(store.discovery?.fetched_at||'')||0);
 if(!latest) return '';
 const bj=new Date(latest+8*3600*1000);
 const p=n=>String(n).padStart(2,'0');
 const text=`${bj.getUTCFullYear()}-${p(bj.getUTCMonth()+1)}-${p(bj.getUTCDate())} ${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`;
 return `<span class="db-stamp" title="数据库最近一次写入：${text}（北京时间）">数据更新 ${text}</span>`;
}

// 主导航只留两页（2026-11-28）：采购比价并入行情总览，报价审核收进「系统设置」。
function header() {
 // 2026-12-02（1202-05）：报价不再人工审核，顶栏不再挂「待确认」角标。
 // 2026-12-01 需求 1201-01 / 1201-02：筛选按钮放在右上角；顶栏不再显示「管理员」「团队工作台」这类模式与身份文字。
 // 当前是共享数据库还是本机演示，改由「系统设置 · 基础设置 · 数据备份」里的「数据保存位置」交代，不再占顶栏。
 // 页签留在顶栏中部；参数区（五个下拉+搜索）默认收起，点「筛选」才在下方展开。
 const center=`<div class="topbar-center"><nav class="nav" aria-label="主导航">${NAV_ITEMS.map(([id,label])=>`<button data-page="${id}" class="${state.page===id?'active':''}"${state.page===id?' aria-current="page"':''}>${label}</button>`).join('')}</nav></div>`;
 // 1212-03：观物研创自带品牌头部，不再重复顶栏「肉价通」，省下一行高度；底部胶囊保留。
 if(state.page==='guanwu') return `<header class="topbar topbar-bare">${center}</header>`;
 return `<header class="topbar"><a href="#overview" class="brand" data-home aria-label="肉价通首页"><img src="./logo-mark.png" alt=""><div><strong>肉价通</strong></div></a>${center}<div class="top-actions">${state.page==='settings'?dbStamp():''}${state.page==='overview'?overviewActions():''}</div></header>`;
}
// 总览页只留「筛选」，位置在顶栏右上角（原身份文字处）。
// 录入报价 / 导出数据 属于维护动作，已在「系统设置」页；看行情时不被录入类按钮分散注意力。
// 筛选按钮收起时把当前条件写进 title，否则收起后完全看不到自己筛了什么。
function overviewActions() {
 const open = state.filtersOpen;
 const count = activeFilterCount();
 return `<div class="top-actions-main"><button class="btn filter-toggle" data-action="toggle-filters" aria-expanded="${open}" aria-controls="market-filters" title="${open ? '收起参数' : `当前条件：${filterSummary()} · 点击展开参数`}">${icon('filter',14)}<span class="filter-label">筛选</span>${count?`<span class="filter-count" title="已选 ${count} 项条件">${count}</span>`:''}<span class="filter-caret">${icon('chevron',12)}</span></button></div>`;
}
function render() {
 if(!['overview','resources','guanwu','settings'].includes(state.page)) state.page='overview';
 // 资源中心与观物研创自带可见 h1；其余两页补一个只给读屏的页面标题，保证每页都有 h1（审计 H13）。
 const pageTitle = ['resources','guanwu'].includes(state.page) ? '' : `<h1 class="sr-only">${state.page==='settings'?'系统设置':'行情总览'}</h1>`;
 // 切页时同步浏览器标题，读屏与多标签用户能知道当前在哪一页（审计 H13）。
 try{ const label = state.page==='resources'?'资源中心':state.page==='guanwu'?'观物研创':state.page==='settings'?'系统设置':''; document.title = label ? `${label} · 肉价通` : '肉价通'; }catch{}
 app.innerHTML=header()+`<main class="shell${admin()?' has-note':''}">${pageTitle}${({overview:overview,resources:resources,guanwu:guanwu,settings:settings}[state.page])()}<footer class="footer"><span>北京时间 ${dayString().replaceAll('-','.')} · 报价一律折算为元 / 市斤</span><span>样本参考均价，以实际询价及成交条件为准</span></footer></main>`+noteOrb();
}
// 改进建议 · 右下角悬浮球（仅管理员）。不占版面、不挡操作，点开只写一句话。
// 版块自动识别：从哪页记的就归哪页，总览再带上当前品类 / 规格，汇总时才知道说的是哪块。
function improveTarget(){
 return improveSpot(state.page, state.settingsView, {category: state.category, productName: state.product ? (product(state.product)?.name || '') : ''});
}
function noteOrb(){
 // 系统设置未解锁时不出现：那时页面里没有任何可评价的内容，记下来也归不准版块。
 if(!admin() || (state.page === 'settings' && !settingsAccess.isUnlocked())) return '';
 const spot = improveTarget();
 const count = (data.improvements || []).length;
 const total = count + (data.improveHistory || []).length;
 return `<div class="note-orb" data-note-root><div class="note-panel" data-note-panel hidden><div class="note-head"><span>改进方案记录</span><span class="note-spot" title="自动归入这个版块">${esc(spot.module)}${spot.context ? ` · ${esc(spot.context)}` : ''}</span><button class="note-close" data-action="note-close" aria-label="关闭">✕</button></div><div class="note-tools"><button class="note-history-link" type="button" data-action="note-history" title="打开历史记录，按关键词、版块或月份查询">查历史记录</button>${total?`<button class="note-history-link" type="button" data-action="note-open-editor" title="到「系统设置 · 基础设置」逐条查看并修改写错的内容">编辑</button>`:''}${store.cloud&&store.localImproveCount()?`<button class="note-history-link" type="button" data-action="note-sync" title="把这台设备上没写进云端的记录补传到共享数据库">上传本机 ${store.localImproveCount()} 条</button>`:''}</div><form id="improve-form"><textarea name="content" rows="3" maxlength="1200" placeholder="写下当前页面的改进方案，自动归入对应主版块汇总..." required aria-label="改进内容"></textarea><p class="form-error" role="alert"></p><div class="note-foot"><span class="note-hint" data-note-count>${count ? `已录入 ${count} 条待处理` : '暂无待处理记录'}</span><span class="note-actions">${count?`<button class="btn small" type="button" data-action="note-copy" title="复制全部待处理建议；复制成功后待处理即清空，留底在「已处理」">复制全部</button>`:''}<button class="btn primary small" type="submit">记录</button></span></div></form></div><button class="note-btn" data-action="note-toggle" aria-expanded="false" aria-controls="improve-form" aria-label="${count ? `记录改进方案，已有 ${count} 条待处理` : '记录改进方案'}" title="${count ? `改进方案 · 已有 ${count} 条待处理` : '改进方案'}"><span class="note-ring"></span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 20 7 20 17 12 22 4 17 4 7 12 2"/><circle cx="12" cy="12" r="2.8" fill="currentColor" stroke="none"/></svg>${count ? `<span class="note-badge" data-note-badge>${count}</span>` : ''}</button></div>`;
}
function toggleNotePanel(force){
 const panel = document.querySelector('[data-note-panel]');
 if(!panel) return;
 const open = force === undefined ? panel.hidden : Boolean(force);
 panel.hidden = !open;
 const btn = document.querySelector('[data-action="note-toggle"]');
 if(btn) btn.setAttribute('aria-expanded', String(open));
 if(open) panel.querySelector('textarea')?.focus();
}
// 正在就地编辑的那条记录的 id；空串表示没有。只影响渲染，不写进持久状态。
let editingNote='';
// 全部已录入的改进（待处理 + 已处理），按记录时间正序去重。
// 「复制全部」与「编辑」入口都基于它：复制不改任何状态，只是把原文摊开给 AI 逐条读。
function allImprovementRows(){
 const map=new Map();
 for(const row of [...(data.improvements||[]),...(data.improveHistory||[])]) if(row?.id&&!map.has(row.id)) map.set(row.id,row);
 return [...map.values()].sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
}
// 「系统设置 · 基础设置」里的汇总卡片：待处理按版块分组，复制或下载后转「已处理」留底。
// 历史可查：关键词 / 版块 / 月份三个条件叠加，结果区单独渲染，输入时不整页重绘避免丢焦点。
function improveResultsHtml(source,tab){
 const query=state.improveQuery;
 const found=queryImprovements(source,query);
 const active=Boolean(query.keyword||query.module||query.month);
 // 历史按归档时间倒序：组内最新一条放最上（groupImprovements 按记录时间正序，这里翻过来）。
 const groups=groupImprovements(found).map(group=>({...group,items:tab==='archived'?group.items.slice().reverse():group.items}));
 // 每条都给一个复制按钮：已处理的建议常要「再发一次」，不必从整份清单里抠。
 // 序号按整份列表算，不按当前查询结果：先搜关键词再点复制，编号不会从 01 重排，
 // 否则同一批建议在不同筛选下会给出不同编号，反倒对不上当初那份清单。
 const fullOrder=new Map(groupImprovements(source).flatMap(group=>group.items).map((row,index)=>[row.id,index+1]));
 // 1211-01：「编辑」就地改正文。内容写错时不用重记一条，改完仍是原来那条、原来那个状态。
 const list=groups.map(group=>`<div class="improve-group"><h3>${esc(group.module)}<small>${group.items.length} 条</small></h3>${group.items.map(row=>{const editing=editingNote===row.id;return `<div class="improve-row${editing?' editing':''}"><span>${row.context?`<small class="improve-ctx">${esc(row.context)}</small>`:''}${editing?`<span class="improve-edit"><textarea data-note-edit="${esc(row.id)}" rows="3" maxlength="1200" aria-label="修改这条改进内容">${esc(row.content)}</textarea><span class="improve-edit-foot"><button class="text-btn" type="button" data-action="note-edit-cancel">取消</button><button class="btn primary small" type="button" data-action="note-save-edit" data-note-id="${esc(row.id)}">保存</button></span></span>`:esc(row.content)}</span><span class="improve-side"><small>${esc(improveTime(tab==='archived'?row.archived_at||row.created_at:row.created_at))}</small>${editing?'':`<button class="text-btn improve-copy" type="button" data-action="note-edit" data-note-id="${esc(row.id)}" title="修改这条的正文">编辑</button><button class="text-btn improve-copy" type="button" data-action="note-copy-one" data-note-id="${esc(row.id)}" data-note-seq="${fullOrder.get(row.id)||1}" title="复制这一条，格式与清单一致">复制</button>`}</span></div>`;}).join('')}</div>`).join('');
 const count=`<p class="improve-count" data-improve-count>${active?`查到 ${found.length} / 共 ${source.length} 条`:`共 ${source.length} 条`}</p>`;
 const body=found.length?`<div class="improve-list">${list}</div>`:`<p>${active?'没有符合条件的记录。换个关键词，或点「清空查询」再看全部。':tab==='open'?'还没有记录。页面右下角的悬浮球可以把想法直接记到当前版块。':'还没有处理过的记录。复制或下载后，条目会转到这里留底；只留最近 20 条，新的进来覆盖最早的。'}</p>`;
 return count+body;
}
function improveCard(){
 const rows=data.improvements||[];
 const history=data.improveHistory||[];
 const tab=state.improveTab==='archived'?'archived':'open';
 const source=tab==='archived'?history:rows;
 const query=state.improveQuery;
 const tabs=`<div class="improve-tabs"><button class="improve-tab${tab==='open'?' active':''}" data-action="note-tab" data-tab="open">待处理 <b>${rows.length}</b></button><button class="improve-tab${tab==='archived'?' active':''}" data-action="note-tab" data-tab="archived">已处理 <b>${history.length}</b></button></div>`;
 const modules=[...new Set([...IMPROVE_MODULES,...rows.map(row=>row.module),...history.map(row=>row.module)])].filter(Boolean);
 const queryBar=`<div class="improve-query"><input type="search" data-improve-query="keyword" value="${esc(query.keyword)}" placeholder="查内容 / 位置 / 版块" aria-label="查询改进记录"><select data-improve-query="module" aria-label="按版块查询">${options(modules,query.module,'全部版块')}</select><select data-improve-query="month" aria-label="按月份查询">${options(improveMonths(source),query.month,'全部月份')}</select><button class="text-btn" type="button" data-action="note-query-clear">清空查询</button></div>`;
 const body=improveResultsHtml(source,tab);
 // 2026-12-12（1212-01）：复制只针对当前视图。
 // 待处理：「复制全部」= 复制并清空，留底到「已处理」；已处理：只读复制，不改状态。
 const actions = tab==='open'
  ? (rows.length?`<button class="btn small" data-action="note-download">下载并清空</button><button class="btn primary small" data-action="note-copy" title="复制全部待处理建议；复制成功后清空待处理，留底在「已处理」">复制全部</button>`:'')
  : (history.length?`<button class="btn small" data-action="note-copy-all" title="复制已处理记录，不改变状态">复制已处理</button>`:'');
 const foot=actions?`<div class="improve-foot"><p class="subtle">${tab==='open'?'「复制全部」会把当前待处理一次性复制，并在「已处理」留底；每条也能单独复制。只留最近 20 条，超出自动覆盖最早的。':'「复制已处理」只读剪贴板，不改变任何记录状态。'}</p><span class="improve-actions">${actions}</span></div>`:'';
 const unsynced=store.cloud?store.localImproveCount():0;
 // 两种「看不到」要分开说：一种根本没连库，一种是当初写不进去只留在本机。
 const hints=[];
 if(!store.cloud)hints.push('<p class="subtle">当前是本机模式，记录只存在这台设备；连上共享数据库后才会跨设备同步。</p>');
 else{
  if(store.improveOffline)hints.push('<p class="subtle">云端记录暂时读不到（多半是记录表还没建，或当前网络连不上）。</p>');
  if(unsynced)hints.push(`<p class="subtle">另有 ${unsynced} 条当初没写进云端，只存在这台设备。<button class="text-btn" data-action="note-sync">上传到云端</button></p>`);
 }
 const hint=hints.join('');
 return `<details class="panel fold full" data-improve-card><summary class="panel-head fold-sum"><span class="fold-icon">${icon('info',15)}</span><span class="fold-title"><h2>改进建议</h2><small>${rows.length?`${rows.length} 条待处理`:'暂无待处理'}${history.length?` · 已处理 ${history.length}`:''}</small></span></summary><div class="settings-body">${tabs}${queryBar}<div class="improve-results" data-improve-results>${body}</div>${foot}${hint}</div></details>`;
}
// 剪贴板：优先异步 API，失败再退回隐藏 textarea（老浏览器 / 非安全上下文）。
async function copyText(text){
 try{ if(globalThis.navigator?.clipboard?.writeText){ await globalThis.navigator.clipboard.writeText(text); return true; } }catch{}
 try{
  const area = document.createElement('textarea');
  area.value = text; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;top:-1000px;left:0';
  document.body.appendChild(area); area.select();
  const ok = document.execCommand('copy'); area.remove(); return ok;
 }catch{ return false; }
}
// 已处理留档：只复制「已处理」记录，只读剪贴板，不改状态。
async function copyArchivedImprovements(){
 const rows = data.improveHistory || [];
 if(!rows.length) throw new Error('还没有已处理的改进记录');
 if(!await copyText(improvementText(rows))) throw new Error('复制失败，请手动选中文本复制');
 toast(`已复制已处理 ${rows.length} 条，状态不变`);
}
async function copyImprovements(){
 const rows = data.improvements || [];
 if(!rows.length) throw new Error('没有待处理的改进建议');
 const text = improvementText(rows);
 if(!await copyText(text)) throw new Error('复制失败，请手动选中文本复制');
 data = await store.archiveImprovements(rows.map(row => row.id));
 render();
 const card = document.querySelector('[data-improve-card]');
 if(card) card.open = true;
 toast(`已复制 ${rows.length} 条改进建议，待处理列表已清空`);
}
// 下载成 .md：比复制更适合「攒够一批一次改完」——文件落在下载目录，AI 与文档都能直接读。
// 文件名带北京时间到分钟，回看时能对上「这是哪一次改之前记的」。
function stampNow(){
 const d=new Date(Date.now()+8*3600*1000);const p=n=>String(n).padStart(2,'0');
 return `${d.getUTCFullYear()}-${p(d.getUTCMonth()+1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}
async function downloadImprovements(){
 const rows = data.improvements || [];
 if(!rows.length) throw new Error('没有待处理的改进建议');
 download(improvementText(rows), `肉价通-改进清单-${stampNow()}.md`, 'text/markdown;charset=utf-8');
 // 下载即视为取走：与「复制并清空」同口径，旧条目转入「已处理」，界面不重复出现。
 data = await store.archiveImprovements(rows.map(row => row.id));
 state.improveTab = 'open'; render();
 const card = document.querySelector('[data-improve-card]');
 if(card) card.open = true;
 toast(`已下载 ${rows.length} 条，待处理已清空（可在「已处理」里回看）`);
}
function deltaFor(id) {
 const chartOptions={...queryOptions(id),days:7};
 const now=summarize(latestQuotes(data.quotes,chartOptions)).average;
 const before=summarize(latestQuotes(data.quotes,{...chartOptions,day:shiftDay(dayString(),-1)})).average;
 if(now==null||before==null) return '<span class="delta">暂无日变化</span>';
 const delta=now-before; const pct=delta/before*100;
 return `<span class="delta ${Math.abs(pct)<.005?'':delta>0?'up':'down'}">${Math.abs(pct)<.005?'—':delta>0?'↗':'↘'} ${Math.abs(pct).toFixed(2)}% <span class="subtle">较昨日</span></span>`;
}
// 卡片底部的有效期提示：均价变成「—」时能看出是断供还是过期，不用猜。
function validNote(id) {
 const live=latestQuotes(data.quotes,{...queryOptions(id),days:3650});
 const until=live.map(q=>q.valid_until).sort().at(-1);
 if(!until) return '<div class="card-valid expired">暂无已入库的有效报价</div>';
 const remain=Math.round((Date.parse(until)-Date.parse(dayString()))/86400000);
 if(stats(id).count===0)
  return `<div class="card-valid expired">当前范围无报价 · 有效至 ${until.slice(5)}</div>`;
 return `<div class="card-valid${remain<=7?' soon':''}">有效至 ${until.slice(5)} · 剩 ${remain} 天</div>`;
}
// 2026-11-28 用户要求：删掉「产品参考均价」汇总表，把「采购比价」并入行情总览。
// 一页完成「看品类价 → 挑规格 → 比供货价」；筛选只留一份，不再两页各一套控件。
// 2026-11-29 用户要求：顶部这排筛选与搜索整排收进「筛选」按钮，按钮放在「导出数据」右侧，点开才展开。
// 收起时左侧留一句口径摘要——「近 7 天」这类条件直接决定卡片与均价，不能因为收起就看不见。
function filterSummary() {
 const parts = [];
 if (state.category) parts.push(state.category);
 if (state.product) parts.push(productLabel(product(state.product)));
 // 选了品类又选「全部规格」时，摘要把这件事写出来，否则看不出筛选到底生效没有。
 else if (state.category) parts.push('全部规格');
 if (state.province) parts.push(state.province);
 parts.push(({ 0:'全部有效', 1: '当日报价', 7: '近 7 天', 30: '近 30 天' })[state.days] || '全部有效');
 if (state.basis !== 'factory') parts.push(bases[state.basis]);
 if (state.search.trim()) parts.push(`“${state.search.trim()}”`);
 return parts.join(' · ');
}
// 徽标数字只数「用户改过的条件」，周期 / 口径改了才算，默认值不算。
function activeFilterCount() {
 return [state.category, state.product, state.province, state.search.trim(), state.days !== 0, state.basis !== 'factory'].filter(Boolean).length;
}
// 产品规格下拉：按部位分组，「白条（整只）」永远在第一位并默认选中，其余部位在其后。
// 2026-11-30 用户要求：默认打开是白条，下拉里再选部位。因此不再提供「全部产品规格」——
// 全部会把整只和部位混成一个均价，正是过去统计失真的原因。
function productOptionsHtml(list, selected = state.product) {
 // 「全部」永远在最前：品类为「全部」时它就是默认项；选定品类后默认落在白条，仍可切回全部。
 return `<option value="" ${selected ? '' : 'selected'}>全部产品规格</option>` + groupByPart(list, state.category).map(([part, ps]) =>
  `<optgroup label="${esc(part === DEFAULT_PART ? '白条（整只）' : part)}">${ps.map(p =>
   `<option value="${esc(p.id)}" ${selected === p.id ? 'selected' : ''}>${esc(productLabel(p))}</option>`).join('')}</optgroup>`).join('');
}
// 「全部产品规格」是要能选得住的（2026-12-02 / 1202-07）：用户选过一次，就按品类记在本次会话里，
// 刷新、切页、数据回填后仍然是全部，不会又跳回白条。选回具体规格时清掉。
const ALL_SPECS_PREFIX = 'rjt-all-specs:';
function remembersAllSpecs(category) {
 try { return !!category && sessionStore?.getItem(ALL_SPECS_PREFIX + category) === '1'; } catch { return false; }
}
function rememberAllSpecs(category, on) {
 try {
  if (!category) return;
  if (on) sessionStore.setItem(ALL_SPECS_PREFIX + category, '1');
  else sessionStore.removeItem(ALL_SPECS_PREFIX + category);
 } catch { /* 无痕模式禁用存储时按不记忆处理，不影响主体功能 */ }
}
// 没选具体规格时落到「白条」：白条是整只胴体，是同品类里最基础的一条线。
// 只在「刚切换品类」时生效——过去每次渲染都执行，用户手动选「全部产品规格」后
// 会被立刻改回白条，表现就是「后面的全部没法选择」（2026-12-02 / 1202-07）。
// 品类为「全部」时也不预选，否则明细会被缩到某一个品类的白条。
function applyDefaultProduct() {
 if (state.product || !state.category) return;
 // 这个品类用户明确选过「全部产品规格」，就别再替他挑白条（手机端刷新后最容易丢这个选择）。
 if (remembersAllSpecs(state.category)) return;
 const list = visibleProducts().filter(p => p.category === state.category);
 const id = defaultProductId(list);
 if (id) state.product = id;
}
function marketToolbar() {
 if (!state.filtersOpen) return '';
 const list = visibleProducts().filter(p => !state.category || p.category === state.category);
 // 2026-11-29 定版二：参数区收起时不渲染。三个操作按钮已上移到顶栏（见 overviewActions），
 // 这里只留「摘要 + 五个下拉 + 搜索 + 重置」，展开时才出现，页面首屏不给它留一行空白。
 return `<div class="market-toolbar open"><div class="market-bar"><p class="filter-summary">${esc(filterSummary())}</p><div class="filters market-filters" id="market-filters"><select aria-label="品类" data-filter="category">${options(categories(),state.category,'全部品类')}</select><select aria-label="产品规格" data-filter="product">${productOptionsHtml(list)}</select>${provinceSelect()}${periodSelect()}${basisSelect()}<label class="search">${icon('search',15)}<input aria-label="搜索供应商或地区" placeholder="搜索供应商、地区…" value="${esc(state.search)}" id="search"></label><button class="text-btn reset-filters" data-action="reset-filters">重置</button></div></div></div>`;
}
// 品类条（2026-12-02 / 1202-01 改版）：原来只放鹅/鸡/鸭三张「代表规格」卡，
// 用户要看的是「各品类白条现在多少钱」——猪 7 元/市斤、鸡 6 元/市斤这种一眼可比的口径。
// 因此改成一排：所有品类各一格，格子里是该品类**白条（整只）**的样本均价，颜色区分品类，
// 一行横向排列，窄屏左右滑动也不换行；点一格就把筛选项切到该品类。
// 口径要点：只在同品类内部平均，白条不与部位混算；某品类没有白条样本时退回该品类全部规格均价，
// 并在角标明示「全规格」，不让人把部位价当成整只价。
function categoryCards() {
 const cats = categories();
 const cells = cats.map(c => {
  const rows = latestQuotes(data.quotes, { ...queryOptions(''), category: c, products: visibleProducts(), source: state.source, includeUnconfirmedSpecs: false });
  const white = rows.filter(q => isWholeCarcass(product(q.product_id) || {}));
  const use = white.length ? white : rows;
  const s = summarize(use);
  const whole = white.length > 0;
  const note = !s.count ? '暂无白条报价' : `${s.count} 条${whole ? '白条' : ' · 全规格'}`;
  return `<button class="price-card cat-card" data-cat="${esc(c)}" aria-pressed="false" title="${esc(c)} · ${whole ? '白条（整只）' : '该品类暂无白条报价，按全部规格平均'} · ${s.average == null ? '无有效样本' : `${moneyJin(s.average)} 元/市斤`} · ${s.count} 条有效样本"><span class="cat-label">${esc(c)}</span><span class="cat-price">${s.average == null ? '<i>—</i>' : moneyJin(s.average)}<small>元/市斤</small></span><span class="cat-meta">${esc(note)}</span></button>`;
 }).join('');
 if (!cells) return '';
 return `<div class="cards">${cells}</div>`;
}
// 统计条只在选中了具体规格时出现：不同规格不能合成一个均价，没选规格就不给汇总数字。
function summaryStrip(s) {
 return `<div class="summary-strip">${[['样本均价',moneyJin(s.average),UNIT_LABEL],['最低供货价',moneyJin(s.min),UNIT_LABEL],['中位价格',moneyJin(s.median),UNIT_LABEL],['有效供应商样本',s.count,'个'],['覆盖省份',s.provinceCount,'省']].map(([label,val,unit])=>`<div class="summary-item"><p>${label}</p><strong>${val}</strong><small>${unit}</small></div>`).join('')}</div>`;
}
function quotePanel(rows, p, s) {
 const pageSize = 20; const total = Math.max(1, Math.ceil(rows.length / pageSize));
 const period=state.days===0?'全部有效':state.days===1?'当日':`近 ${state.days} 天`;
 state.pageNumber = Math.min(state.pageNumber, total);
 const pageRows = rows.slice((state.pageNumber - 1) * pageSize, state.pageNumber * pageSize);
 return `<section class="panel market-results"><div class="panel-head"><h2>供货报价 <span class="compare-count" title="同一产品规格、地区、供应商、价格口径只保留最新一条">${rows.length} 个有效样本 · ${period}${s?.sparse?' · 样本较少':''}</span></h2><select aria-label="排序方式" data-filter="sort">${options([['price','供货价：'+(state.sortDir==='desc'?'从高到低':'从低到高')],['date','报价日：从新到旧']],state.sort)}</select></div><div class="table-wrap"><table><thead><tr><th scope="col">产品 / 规格</th><th scope="col">供应商 / 地区</th><th scope="col" aria-sort="${state.sort!=='price'?'none':state.sortDir==='asc'?'ascending':'descending'}"><button class="th-sort" type="button" data-sort-price title="按供货价${state.sort==='price'&&state.sortDir==='asc'?'从低到高排序，点击改为从高到低':'从高到低排序，点击改为从低到高'}">供货价 · 元/市斤${icon(state.sort==='price'&&state.sortDir==='desc'?'sortNew':'sortOld',12)}</button></th><th scope="col" aria-label="操作"></th></tr></thead><tbody>${pageRows.map(q=>`<tr><td>${quoteProductCell(product(q.product_id))}</td><td><div>${esc(q.supplier)}</div><div class="product-spec">${esc(q.province)} · ${esc(q.city||'未填城市')}</div></td><td class="number ${p&&q.price===s?.min?'green':''}">${moneyJin(q.price)}<small class="compare-mobile-unit"> 元/市斤</small>${p&&q.price===s?.min?'<span class="tag fresh">最低</span>':''}</td><td><button class="row-action" data-detail="${esc(q.id)}">详情 ${icon('chevron',12)}</button></td></tr>`).join('')||'<tr><td colspan="4" class="empty">没有符合条件的有效报价，试试调整筛选或录入报价。</td></tr>'}</tbody></table></div><div class="pagination"><span>北京时间 ${dayString().replaceAll('-','.')} · ${esc(bases[state.basis])} · ${period} · 同规格、地区、供应商取最新一条；过期报价自动下架、不参与${rows.some(q=>!hasComparableSpec(product(q.product_id)||{}))?'；规格待核实的仅列出、不计入均价':''}</span><div><button class="btn small" data-pagination="-1" ${state.pageNumber<=1?'disabled':''}>上一页</button><span>${state.pageNumber} / ${total}</span><button class="btn small" data-pagination="1" ${state.pageNumber>=total?'disabled':''}>下一页</button></div></div></div>`;
}
function overview() {
 const rows = comparisonRows();
 const p = product(state.product);
 const s = p && hasComparableSpec(p) ? summarize(rows) : null;
 // 品类卡横排一行（2026-11-30 需求）：三卡一排在上方，走势整行在下。
 // 2026-12-02（1202-02）：品类概览只在「全部品类」时出现。选了品类就已经在看这条线，
 // 再在筛选参数下面挂一张「该品类记录最多的规格」（如选白羽鸡却出鸡爪卡）就是噪声。
 const cards = state.category ? '' : categoryCards();
 const wide = typeof window !== 'undefined' && window.innerWidth >= 800;
 return `<div id="market-toolbar-root">${marketToolbar()}</div><div class="market-top${cards ? '' : ' no-cards'}">${cards}${chartPanel(wide)}</div>${s ? summaryStrip(s) : ''}${quotePanel(rows, p, s)}`;
}
// 每个产品在「最近 7 日」窗口内真正可用的样本数。口径必须和图形一致，
// 不能复用 stats()——stats 跟随顶部「参考周期」筛选，可能是 1 天或 30 天。
function weekSamples() {
 return visibleProducts().map(p => ({ id: p.id, name: p.name, count: latestQuotes(data.quotes, {...queryOptions(p.id), days: 7}).length }));
}
// 空图不再只说一句「暂无有效报价」：讲清为什么空（没入库 / 超出 7 天 / 规格待核实），
// 并列出真有样本的产品供一键切换。
function chartEmpty(p, visible) {
 const others = visible.filter(x => x.id !== p?.id && x.count > 0).slice(0, 3);
 const today = dayString(), start = shiftDay(today, -6);
 const inWindow = data.quotes.filter(q => q.status === 'approved' && !q.deleted_at && Number(q.price) > 0 && q.quoted_on >= start && q.valid_until >= today);
 const blocked = inWindow.filter(q => !hasComparableSpec(product(q.product_id)));
 const approved = data.quotes.filter(q => q.status === 'approved' && !q.deleted_at);
 const lastDay = approved.map(q => q.quoted_on).sort().at(-1);
 const gap = lastDay ? Math.round((Date.parse(today) - Date.parse(lastDay)) / 86400000) : null;
 let why;
 if (inWindow.length && blocked.length === inWindow.length) {
  why = `最近 7 天入库的 ${blocked.length} 条报价规格为「待核实」，补齐规格后才会计入走势`;
 } else if (lastDay) {
  why = `最近一次入库是 ${lastDay.slice(5).replace('-', '/')}${gap === 0 ? '（今天）' : `（${gap} 天前）`}${gap >= 7 ? '，已超出 7 天窗口' : ''}`;
 } else {
  why = '还没有任何已入库报价';
 }
 return `<div class="chart-empty"><p><strong>${esc(p ? productLabel(p) : '当前产品')}</strong> 最近 7 天没有可用样本</p><p class="subtle">走势只统计「系统核价入库、在有效期内、且规格可比」的报价；${esc(why)}。</p>${others.length ? `<div class="chart-pick"><span class="subtle">这 7 天有样本：</span>${others.map(x => `<button data-pick="${esc(x.id)}">${esc(x.name)} · ${x.count} 条</button>`).join('')}</div>` : ''}</div>`;
}
function chartPanel(wide) {
 // wide：没有品类卡片、走势图独占整行时用更宽的坐标系，避免图形缩在中间、两侧留白。
 const W = wide ? 900 : 510, X0 = 43, PLOT = W - 67, x = i => X0 + i * PLOT / 6;
 const visible = weekSamples();
 // 走势跟着筛选行的「产品规格」走。不再单独放一个产品下拉——同一页两个选择器会互相打架，
 // 而且合并后报价表也用同一个 state.product。没选规格时自动落在最近 7 天真有样本的产品上，
 // 但只在当前品类里挑：过去从全产品里挑，选中「猪」会落到白条鸡上，图与筛选对不上。
 const pool = state.category ? visible.filter(x => product(x.id)?.category === state.category) : visible;
 const auto = pool.find(x => x.count > 0) || pool[0] || visible.find(x => x.count > 0) || visible[0];
 let p = product(state.product);
 if (!p || excludedCats().has(p.category) || (state.category && p.category !== state.category)) p = product(auto?.id);
 const values=trend(data.quotes,{...queryOptions(p?.id),days:7},7);
 const valid=values.filter(x=>x.average!=null); const s=summarize(latestQuotes(data.quotes,{...queryOptions(p?.id),days:7}));
 // 1201-01：均价走势改为柱形图。柱高从 0 起算，避免截断坐标轴夸大涨跌；
 // 价格标签直接落在柱顶，空日仍保留日期刻度，口径与折线版完全一致。
 const peak=valid.length?Math.max(...valid.map(v=>v.average)):1;
 const high=peak>0?peak*1.18:1;
 const y=v=>130-(v/high)*105;
 // 2026-12-02（1202-02）：柱子加粗。原来固定上限 38，宽屏一行只有 7 条时柱子细得像线；
 // 改为按槽宽的 62% 取宽、上限放到 64：窄屏约 46、宽屏 64，条形才立得住。
 const baseY=y(0), barW=Math.min(64,PLOT/6*.62);
 // 1210-02 用户反馈：柱形图美观度优化 — 柱子加宽+5px、圆角加深、加渐变色效果
 const barW2 = barW + 5;
 const svg=valid.length?`<svg class="chart${wide?' wide':''}" viewBox="0 0 ${W} 165" role="img" aria-label="${esc(productLabel(p))}近七日均价柱状图"><title>${values.map(v=>`${v.day}：${moneyJin(v.average)}元/市斤`).join('；')}</title><defs><linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style="stop-color:var(--chart-bar-top,#65a98b);stop-opacity:1" /><stop offset="100%" style="stop-color:var(--chart-bar-bottom,#3d7a5e);stop-opacity:1" /></linearGradient></defs>${[0,1,2].map(i=>{const n=high*i/2;return `<line x1="43" y1="${y(n)}" x2="${W-24}" y2="${y(n)}" stroke="#dfe6e2" stroke-dasharray="3 4"/><text x="0" y="${y(n)+4}">${moneyJin(n)}</text>`;}).join('')}${values.map((v,i)=>`<text x="${x(i)}" y="157" text-anchor="middle">${v.day.slice(5).replace('-','/')}</text>${v.average==null?'':`<rect class="chart-bar" x="${(x(i)-barW2/2).toFixed(1)}" y="${y(v.average).toFixed(1)}" width="${barW2.toFixed(1)}" height="${Math.max(1,baseY-y(v.average)).toFixed(1)}" rx="4" fill="url(#barGrad)"><title>${v.day} ${moneyJin(v.average)}元/市斤</title></rect><text class="chart-value" x="${x(i)}" y="${(y(v.average)-7).toFixed(1)}" text-anchor="middle">${moneyJin(v.average)}</text>`}`).join('')}</svg>`:chartEmpty(p,visible);
 return `<section class="panel chart-panel"><div class="panel-head"><h2>均价走势 <small>${p?`${esc(p.name)} · ${esc(p.state)} · `:''}最近 7 日</small></h2><div class="heading-actions">${p?`<button class="text-btn" data-comparable="${esc(p.id)}">可比均价 ${icon('arrow',12)}</button>`:''}</div></div><div class="chart-wrap"><div class="chart-summary"><strong>${moneyJin(s.average)}</strong><span class="subtle">${UNIT_LABEL}</span>${deltaFor(p?.id)}</div>${svg}</div><div class="chart-legend"><i class="dot"></i>${esc(bases[state.basis])}${state.province?` · ${esc(state.province)}`:' · 全国采样'} · 近 7 天样本</div></section>`;
}
// 可比均价：解决「不同重量没法比」的问题 —— 只在同一规格内部比较，绝不跨规格混算。
// 口径固定为「截至某日、最近 7 天」的样本均价，只把截止日往前推，做到同口径同比。
function comparableAverages(productId) {
 const today = dayString();
 const windows = [['当前', today], ['7 日前', shiftDay(today,-7)], ['30 日前', shiftDay(today,-30)], ['90 日前', shiftDay(today,-90)]];
 return windows.map(([label, day]) => {
  const s = summarize(latestQuotes(data.quotes, {...queryOptions(productId), day}));
  return { label, day, value: s.average, count: s.count };
 });
}
function comparableDialog(productId) {
 const base = product(productId);
 if (!base) return;
 const category = base.category;
 const list = visibleProducts().filter(p => p.category === category);
 const rows = list.map(p => {
  const values = comparableAverages(p.id);
  const now = values[0].value, past = values[2].value;
  const change = (now != null && past != null && Number(past) !== 0) ? (now - past) / past * 100 : null;
  return `<tr><td>${esc(p.name)}${p.state?`<span class="tag ${p.state==='鲜品'?'fresh':'frozen'}">${esc(p.state)}</span>`:''}<div class="product-spec">${esc(p.spec||'未填规格')}</div></td>${values.map(v=>`<td class="number">${v.value==null?'<span class="subtle">—</span>':moneyJin(v.value)}</td>`).join('')}<td><span class="delta ${change==null||Math.abs(change)<.005?'':change>0?'up':'down'}">${change==null?'—':`${change>0?'↗':'↘'} ${Math.abs(change).toFixed(1)}%`}</span></td><td class="subtle">${values[0].count} 条</td></tr>`;
 }).join('');
 const multi = list.length > 1;
 showDialog(dialogHead(`${esc(category)} · 可比均价`, multi ? `该品类 ${list.length} 个规格，逐行独立比较，不同重量不混算` : '当前只有 1 个规格，可直接与历史同口径比较') + `<div class="form-body comparable-body">${multi?`<div class="comparable-note">${icon('info',13)} 同一行内纵向可比；不同规格的重量、部位、出肉率不同，横向数字不能直接相减。</div>`:''}<div class="table-wrap"><table><thead><tr><th scope="col">规格</th><th scope="col">当前</th><th scope="col">7 日前</th><th scope="col">30 日前</th><th scope="col">90 日前</th><th scope="col">较 30 日前</th><th scope="col">样本</th></tr></thead><tbody>${rows||'<tr><td colspan="7" class="empty">该品类下暂无规格</td></tr>'}</tbody></table></div><div class="table-foot"><span>${icon('info',12)} 每列均为「截至该日、最近 7 天」的样本均价，元 / 市斤 · ${esc(bases[state.basis])}${state.province?` · ${esc(state.province)}`:' · 全国采样'}</span><span>规格之间不合并均价</span></div></div><div class="dialog-foot"><button class="btn" data-action="close">关闭</button></div>`);
}
// 最近入库已从行情总览移到「系统设置 → 基础设置」，默认收起，需要时展开，总览页保持清爽。
function recentRows(limit = 4) {
 const recent=data.quotes.filter(q=>q.status==='approved'&&quoteVisible(q)&&isValidQuote(q)).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,limit);
 return `<div class="recent-list">${recent.map(q=>`<div class="recent-row"><div class="recent-icon">${icon('check',15)}</div><div class="recent-text"><strong>${esc(product(q.product_id)?.name)} <span class="subtle">/ ${esc(product(q.product_id)?.state)} · ${esc(q.province)}</span></strong><p>${esc(q.supplier)} · ${esc(q.quoted_on.slice(5))}</p></div><button class="recent-price" data-detail="${esc(q.id)}">¥ ${moneyJin(q.price)}<small>已入库</small></button></div>`).join('')||'<div class="empty">还没有入库报价</div>'}</div>`;
}
function comparisonRows() {
 return latestQuotes(data.quotes,{...queryOptions(state.product),category:state.category,products:visibleProducts(),source:state.source,includeUnconfirmedSpecs:true}).filter(q=>quoteVisible(q)&&(!state.search||[q.supplier,q.city,q.province,productLabel(product(q.product_id))].join(' ').toLowerCase().includes(state.search.toLowerCase()))).sort((a,b)=>state.sort==='date'?(state.sortDir==='asc'?a.quoted_on.localeCompare(b.quoted_on):b.quoted_on.localeCompare(a.quoted_on)):(state.sortDir==='desc'?b.price-a.price:a.price-b.price));
}
const mobileLine=/^联系手机：((?:\+86)?1[3-9]\d{9})[ \t]*$/m;
const quoteMobile=notes=>String(notes??'').match(mobileLine)?.[1]||'';
const withoutQuoteMobile=notes=>String(notes??'').replace(mobileLine,'').trim();
function quoteContact(q) {
 const phone=quoteMobile(q.notes);
 return phone?'<a class="quote-phone" href="tel:'+phone+'">'+phone+'</a>':'<span class="subtle">未填写</span>';
}
// 价格口径体检（2026-12-02）：历史报价里「元/斤的数当元/kg 录」会让均价整体低一半，
// 单看一条永远看不出来，必须横向对照。判定在 store 读数据时完成（unit-guard.js），
// 这里只把结果摊开给管理员核对，并提供「按原值保留」的后悔药。
function unitAuditCard() {
 const audit = data.unitAudit;
 const rows = audit?.rows || [];
 const stat = unitAuditSummary(audit, data.quotes || []);
 const exemptCount = readUnitExempt().length;
 // 整组都按斤录入时组内比值恒等于 1，逐条判定判不出来，只能靠常识区间提示；
 // 整组翻倍是最大的一次性改动，所以只提示、不自动改。
 const hints = audit?.hints || [];
 const hintBlock = hints.length
  ? `<div class="unit-group-hint"><strong>${hints.length} 个规格整组偏低，可能整批按「元/斤」录入</strong>${hints.map(h=>`<div class="unit-hint-row"><span>${esc(h.productName)}<small class="subtle">${h.count} 条</small></span><small>中位价 <b>${moneyJin(h.mid)}</b> 元/市斤，常识区间 ${moneyJin(h.band[0])}–${moneyJin(h.band[1])} 元/市斤；整组还原后约 ${moneyJin(h.suggested)} 元/市斤。整组不自动改，请核对后逐条修正或新建正确报价。</small></div>`).join('')}</div>`
  : '';
 const basisText = row => row.basis === 'declared'
  ? '依据：备注里的标价原文'
  : `依据：同规格中位价 ${moneyJin(row.mid)} 元/市斤`;
 const list = rows.length
  ? rows.map(row=>`<div class="unit-fix-row"><div class="unit-fix-main"><strong>${esc(row.productName)}</strong><small>${esc([row.supplier,row.province].filter(Boolean).join(' · ')||'地区未填')}</small></div><div class="unit-fix-num"><span class="before">${moneyJin(row.from)}</span><span class="arrow">→</span><strong>${moneyJin(row.to)}</strong><small>元/市斤</small></div><div class="unit-fix-why"><small>${esc(row.reason)}</small><small class="subtle">${esc(basisText(row))}</small></div><button class="text-btn" data-unit-keep="${esc(row.id)}" title="这条不改，按录入原值参与统计">按原值</button></div>`).join('')
  : `<div class="empty" style="padding:22px 10px">${stat.total ? '当前没有发现单位混填的报价。' : '还没有报价可以体检。'}</div>`;
 const foot = rows.length || exemptCount
  ? `<div class="unit-fix-foot"><span class="subtle">${exemptCount?`已保留原值 ${exemptCount} 条；`:''}纠正只作用于页面显示与统计，数据库里的原始记录没有被改写。</span>${exemptCount?`<button class="text-btn" data-unit-reset="all">恢复全部纠正</button>`:''}</div>`
  : '';
 return `<details class="panel fold unit-audit" style="margin-top:20px"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('check',15)}</span><span class="fold-title"><h2>价格口径体检</h2><small>${rows.length?`已自动还原 ${rows.length} 条 · 展开逐条核对`:'未发现单位混填'}</small></span></summary><div class="settings-body"><p class="subtle unit-audit-intro">历史录入里如果有「元/斤」的数字当成「元/kg」填进来，页面价格和均价会只剩一半。这里逐条比对备注标价原文与同规格中位价，读数据时自动还原成正确口径；<strong>数据库里的原始记录不动</strong>，点「按原值」就不再纠正这一条。共体检 ${stat.total} 条，还原 ${stat.fixed} 条（原文判定 ${stat.declared} 条、中位价判定 ${stat.median} 条）。</p>${hintBlock}${list}${foot}</div></details>`;
}

// 数据占用与保留（2026-12-02 / 1202-01）：用户问「旧数据会不会定期清理、释放空间」。
// 事实是：过期报价按口径必须留着（回算历史走势要用），系统也不做自动删除。
// 这里把「现有多少条、大概占多少、哪些可以清」摊开给管理员看，避免靠猜；
// 真要清理时先在「导出数据」留一份备份，再由管理员决定，不在后台静默删业务数据。
// 系统核价规则说明（2026-12-02 / 1202-02）：用户要求「判断依据你来整理一下」。
// 规则实现只有 src/review-rules.js 一份，这里只做展示，不另写一套阈值。
function reviewRulesCard() {
 if (!admin()) return '';
 return `<details class="panel fold review-rules" style="margin-top:20px"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('shield',15)}</span><span class="fold-title"><h2>系统核价规则</h2><small>入库前自动执行 · 不再人工确认 · 展开查看</small></span></summary><div class="settings-body"><ol class="rule-list"><li><strong>先过硬条件</strong>：产品规格存在且可比、价格大于 0、省份能识别、报价日不晚于今天、有效期不早于报价日、供应商不为空。任一条不满足，不入库。</li><li><strong>再去重</strong>：同产品、同地区、同供应商、同价格只保留一条；采集重复抓到不会把样本数拉高（实测最多一条重复 26 次）。</li><li><strong>对照同产品参考价</strong>：低于中位价 45% 判为「元/斤当元/kg」或品类错配；高于 3 倍判为「元/吨当元/kg」。两条都不入库。</li><li><strong>品类常识区间兜底</strong>：一批数据整体偏低时中位价也会跟着错，另按品类硬边界兜底（如白条鸡 5–25 元/kg，取一半到两倍作硬边界）。真实的广东 30 元与山东 14 元相差约 2.3 倍，不会被拦。</li><li><strong>通过即入库</strong>：直接进入均价与走势，状态为「已入库」；不通过的记录不写入报价表，原文仍保留在采购线索里，可随时重新核对。</li><li><strong>到期自动下架</strong>：有效期满当天起退出均价、走势与报价列表；记录保留，需要时可在导出数据里找到。</li></ol><p class="subtle" style="margin:10px 0 0">阈值的唯一实现位置是 <code>src/review-rules.js</code>；页面提示、采集脚本、历史遗留报价清理都引用这一份，避免两套标准。</p></div></details>`;
}

function dataHealthCard() {
 if (!admin()) return '';
 const today = dayString();
 const quotes = data.quotes || [];
 const leads = data.leads || [];
 const live = quotes.filter(q => !q.deleted_at && q.valid_until >= today).length;
 const expired = quotes.filter(q => !q.deleted_at && q.valid_until < today).length;
 const deleted = quotes.filter(q => q.deleted_at).length;
 const yearAgo = shiftDay(today, -365);
 const pruneQuotes = quotes.filter(q => q.deleted_at || (q.valid_until < yearAgo)).length;
 const oldLeads = leads.filter(l => l.published_on && l.published_on < yearAgo).length;
 const notes = (data.improvements || []).length + (data.improveHistory || []).length;
 const mb = (quotes.length * 700 + leads.length * 1500 + notes * 600) / 1048576;
 const pct = Math.min(100, mb / 500 * 100);
 return `<details class="panel fold data-health" style="margin-top:20px"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('layers',15)}</span><span class="fold-title"><h2>数据占用与保留</h2><small>约 ${mb < 0.1 ? '不足 0.1' : mb.toFixed(1)} MB · 免费额度 500 MB · 展开查看</small></span></summary><div class="settings-body"><div class="health-grid"><div class="health-item"><span>报价</span><strong>${quotes.length}</strong><small>有效 ${live} · 过期 ${expired} · 已删 ${deleted}</small></div><div class="health-item"><span>采集线索</span><strong>${leads.length}</strong><small>一年前 ${oldLeads}</small></div><div class="health-item"><span>改进记录</span><strong>${notes}</strong><small>待处理 + 已处理留底</small></div></div><div class="health-bar" title="已用约 ${pct.toFixed(1)}%"><i style="width:${Math.max(1, pct).toFixed(1)}%"></i></div><p class="subtle" style="margin:10px 0 0">数据库免费额度 500 MB，当前估算占用约 ${mb < 0.1 ? '不足 0.1' : mb.toFixed(1)} MB（${pct.toFixed(1)}%）。<strong>系统不会自动删除历史报价</strong>：过期报价不再参与均价，但回算 30 / 90 天走势还要用到，按口径保留。可清理的是「已删除」或「过期超过一年」的报价，共 ${pruneQuotes} 条；确需清理时先「导出数据」留备份，再告知我来跑一次维护任务，不在页面里静默删业务数据。</p></div></details>`;
}

function sourcesPage() {
 if (!data.leadsLoaded && !data.leadsError) {
  return `<section class="panel"><div class="empty">正在读取采集线索与数据中心…</div></section>`;
 }
 if (data.leadsError) {
  return `<section class="panel"><div class="empty">采集线索加载失败：${esc(data.leadsError)}<div style="margin-top:12px"><button class="btn small" data-action="retry-data">重新加载</button></div></div></section>`;
 }
 // 已入库的线索不消失，沉到列表末尾并标注，方便接着核下一条；忽略 / 删除仍由「已处理」统一管理。
 const allLeads=data.leads||[];
 // 发布时间范围：采集会抓到多年前的行情文章，默认只看近 30 天，更早的折叠起来（不算删除）。
 const leadRange=Number(state.leadRange)||0;
 const cutoff=leadRange>0?shiftDay(dayString(),-(leadRange-1)):'';
 const inRange=l=>!cutoff||!l.published_on||l.published_on>=cutoff;
 const olderCount=cutoff?allLeads.filter(l=>l.published_on&&l.published_on<cutoff&&matchesLeadCategory(l,state.leadCategory)&&matchesLeadUse(l)).length:0;
 const activeLeads=allLeads.filter(l=>!HANDLED_LEADS.has(l.status));
 // 2026-11-28：供货来源增到三个后，单一来源就占了九成待审线索，其余来源被挤到几十页之外，
 // 看上去像「只能从一家核价」。按站点给一个下拉，直接切到某个来源，不再靠翻页找。
 const srcKey=l=>(l.source_id||l.source_name||'?').split('_')[0];
 const srcName=k=>sourceCatalog.find(s=>s.id===k)?.name||allLeads.find(l=>srcKey(l)===k)?.source_name||k;
 const srcTally=new Map();
 allLeads.filter(l=>!HANDLED_LEADS.has(l.status)).forEach(l=>{const k=srcKey(l);srcTally.set(k,(srcTally.get(k)||0)+1);});
 const srcOptions=[...srcTally].sort((a,b)=>b[1]-a[1]).map(([k,n])=>[k,`${srcName(k)}（${n}）`]);
 const match=l=>(!state.leadKind||l.kind===state.leadKind)&&(!state.leadSource||srcKey(l)===state.leadSource)&&matchesLeadCategory(l,state.leadCategory)&&matchesLeadUse(l)&&inRange(l);
 // 表头可点排序：标题（拼音）、标价（折算元/kg）、地区、发布日期。
 // 取值缺失的行（日期待核实、区间无单价、按只计价）始终沉在末尾，不随升降序翻转。
 const leadField=(state.leadSort||'date_desc').split('_')[0];
 const leadAsc=(state.leadSort||'date_desc').endsWith('_asc');
 const dir=leadAsc?1:-1;
 const fetchedDesc=(a,b)=>(Date.parse(b.fetched_at||0)||0)-(Date.parse(a.fetched_at||0)||0);
 const leadValue=l=>{
  if(leadField==='title') return l.title||null;
  if(leadField==='price') return leadPriceKg(l.price_text);
  if(leadField==='region') return l.region_text||null;
  return l.published_on||null;
 };
 const byLead=(a,b)=>{
  const x=leadValue(a),y=leadValue(b);
  if(x==null&&y==null)return fetchedDesc(a,b);
  if(x==null)return 1;
  if(y==null)return -1;
  const r=typeof x==='number'?x-y:String(x).localeCompare(String(y),'zh-Hans-CN')||0;
  return r*dir||fetchedDesc(a,b);
 };
 // 系统自动入库的白条线索，和人工核实过的分开标注，便于知道哪条还没人看过。
 const autoLeadIds=new Set((data.quotes||[]).filter(autoImported).map(q=>q.collection_item_id).filter(Boolean));
 const pendingLeads=activeLeads.filter(match).sort(byLead);
 const doneLeads=allLeads.filter(l=>l.status==='converted'&&match(l)).sort(byLead);
 const leads=[...pendingLeads,...doneLeads];
 const handledCount=allLeads.filter(l=>HANDLED_LEADS.has(l.status)&&matchesLeadCategory(l,state.leadCategory)).length;
 const total=Math.max(1,Math.ceil(leads.length/20));state.pageNumber=Math.min(state.pageNumber,total);
 const rows=leads.slice((state.pageNumber-1)*20,state.pageNumber*20);
 const catalog=sourceCatalog.filter(s=>!state.sourceKind||s.kind===state.sourceKind);
 const latest=(data.leads||[]).map(l=>l.fetched_at).sort().at(-1);
 const failedSources=(store.discovery?.runs||[]).filter(r=>!r.ok).map(r=>sourceCatalog.find(s=>s.id===r.source_id)?.name||r.source_id);
 const collectionNotice=failedSources.length?`<div class="notice">${esc(failedSources.join('、'))}本次采集未成功，保留上次线索；其余来源正常更新。</div>`:'';
 return `${store.discovery?.error?`<div class="notice">采集快照加载失败：${esc(store.discovery.error)}</div>`:''}${collectionNotice}${unitAuditCard()}${reviewRulesCard()}${dataHealthCard()}<section class="panel"><div class="panel-head lead-head"><div class="lead-filters"><select aria-label="线索来源" data-filter="leadSource" title="按采集网站筛选">${options(srcOptions,state.leadSource,`全部来源${activeLeads.length?'（'+activeLeads.length+'）':''}`)}</select><select aria-label="线索品类" data-filter="leadCategory">${options(leadCategories(),state.leadCategory,'全部品类')}</select><select aria-label="处理方式" data-filter="leadUse" title="按能否自动入库筛选">${options([['convertible','可自动入库'],['reference','仅作参考']],state.leadUse,'全部处理方式')}</select><select aria-label="发布时间" data-filter="leadRange" title="按原文发布日期筛选">${options([[7,'近 7 天'],[30,'近 30 天'],[90,'近 90 天'],[365,'近一年'],[0,'全部时间']],leadRange)}</select>${admin()?`<button class="btn small" data-action="managed-leads">已处理 ${handledCount}</button>`:''}</div><h2>自动采集线索 <small>${latest?'最近采集 '+esc(new Date(latest).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})):'尚未采集'}</small></h2><div class="segmented">${Object.entries({'':'全部类型',...sourceKinds}).map(([kind,name])=>`<button data-lead-kind="${kind}" class="${state.leadKind===kind?'active':''}">${name} ${activeLeads.filter(l=>inRange(l)&&(!kind||l.kind===kind)&&leadUseOk(l,kind)&&matchesLeadCategory(l,state.leadCategory)).length}</button>`).join('')}</div></div><div class="table-wrap"><table><thead><tr><th scope="col"${leadField==='title'?` aria-sort="${leadAsc?'ascending':'descending'}"`:''}><button class="th-sort" type="button" data-lead-sort="title" title="按标题拼音排序${leadField==='title'?(leadAsc?'，当前从 A 到 Z，点击改为倒序':'，当前倒序，点击改为从 A 到 Z'):''}">原文产品 / 标题${icon(leadField==='title'&&!leadAsc?'sortNew':'sortOld',12)}</button></th><th scope="col"${leadField==='price'?` aria-sort="${leadAsc?'ascending':'descending'}"`:''}><button class="th-sort" type="button" data-lead-sort="price" title="按标价排序，按斤 / 吨已折算为元/市斤，按只计价的排在最后${leadField==='price'?(leadAsc?'，当前从低到高，点击改为从高到低':'，当前从高到低，点击改为从低到高'):''}">标价原文${icon(leadField==='price'&&!leadAsc?'sortNew':'sortOld',12)}</button></th><th scope="col"${leadField==='date'||leadField==='region'?` aria-sort="${leadAsc?'ascending':'descending'}"`:''}><button class="th-sort" type="button" data-lead-sort="date" title="按发布日期从新到旧；再点改为从旧到新；第三次按地区拼音排序">地区 / 发布日期${icon((leadField==='date'||leadField==='region')&&!leadAsc?'sortNew':'sortOld',12)}</button></th><th scope="col">来源</th><th scope="col">入库状态</th></tr></thead><tbody>${rows.map(l=>`<tr class="${l.status==='converted'?'lead-done':''}"><td class="lead-title"><details class="lead-title-fold"><summary><span class="lead-title-clamp">${esc(l.title)}</span><span class="fold-hint">展开</span></summary><div class="lead-title-full"><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)} ↗</a></div>${l.details?`<details class="lead-more"><summary>详情</summary><div class="lead-note">${esc(l.details)}</div></details>`:''}</details></td><td>${esc(l.price_text||'见原文')}${leadPriceKg(l.price_text)?`<div class="product-spec">折合 ${moneyJin(leadPriceKg(l.price_text))} 元/市斤</div>`:''}</td><td>${esc(l.region_text||'原文范围')}<div class="product-spec">${esc(l.published_on||'日期待核实')}</div></td><td>${esc(l.source_name)}<div class="product-spec">${esc(sourceKinds[l.kind])}</div></td><td><div class="review-actions lead-actions"><a class="btn small" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" aria-label="查看原文：${esc(l.title)}">查看原文 ↗</a>${l.status==='converted'?`<span class="pill">${autoLeadIds.has(l.id)?'系统已入库':'已入库'}</span>`:l.kind==='supply'?`<span class="subtle lead-verdict">${autoConvertible(l).ok?'系统将自动入库':`系统未入库：${esc(autoConvertible(l).reason)}`}</span>${admin()?`<button class="text-btn" data-dismiss-lead="${esc(l.id)}">忽略</button>`:''}`:'<span class="subtle">仅作外部参考</span>'}</div></td></tr>`).join('')||'<tr><td colspan="5" class="empty">当前筛选下暂无线索'+[cutoff?'这段时间没有新线索，可以把发布时间改成「全部时间」':'',state.leadUse==='convertible'&&!state.leadKind?'当前只看「可自动入库」，想看行情与资讯请把处理方式改成「全部处理方式」':''].filter(Boolean).join('；')+'。</td></tr>'}</tbody></table></div><div class="pagination"><span>${pendingLeads.length} 条线索${doneLeads.length?` · 已入库 ${doneLeads.length} 条排在最后`:''}${olderCount?` · 折叠 ${olderCount} 条旧线索`:''} · 入库由系统按规则自动判定</span><div><button class="btn small" data-pagination="-1" ${state.pageNumber<=1?'disabled':''}>上一页</button><span>${state.pageNumber} / ${total}</span><button class="btn small" data-pagination="1" ${state.pageNumber>=total?'disabled':''}>下一页</button></div></div></section><details class="panel fold source-catalog" style="margin-top:20px"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('layers',15)}</span><span class="fold-title"><h2>来源目录</h2><small>${sourceCatalog.length} 个候选来源 · 展开查看</small></span></summary><div class="settings-body"><div class="filters"><label for="source-kind">来源分类</label><select id="source-kind" aria-label="来源分类" data-filter="sourceKind">${options(Object.entries(sourceKinds),state.sourceKind,'全部来源类型')}</select></div><div class="table-wrap"><table><thead><tr><th scope="col">来源</th><th scope="col">用途 / 覆盖</th><th scope="col">接入进度</th><th scope="col">口径与说明</th></tr></thead><tbody>${catalog.map(s=>`<tr><td><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)} ↗</a></td><td>${esc(sourceKinds[s.kind])}<div class="product-spec">${esc(s.scope)}</div></td><td class="subtle">${esc(s.status)}</td><td class="source-notes">${esc(s.note)}</td></tr>`).join('')}</tbody></table></div><div class="table-foot"><span>公开列表每天定时核对三次；付费、登录、验证码及不可访问来源需要单独接入。已核验表示页面可见，不表示报价已认证。</span></div></div></details>`;
}
// 已处理线索管理：修改报价 / 撤销入库 / 删除 / 恢复，操作后整页重新渲染。
function managedLeadsDialog() {
 if(!admin())return;
 const handled=(data.leads||[]).filter(l=>HANDLED_LEADS.has(l.status)).sort((a,b)=>(b.published_on||'').localeCompare(a.published_on||''));
 const rows=handled.map(l=>{
  const quote=data.quotes.find(q=>q.collection_item_id===l.id);
  const label=l.status==='converted'?(autoImported(quote)?'系统已入库':'已入库'):l.status==='deleted'?'已删除':'已忽略';
  const pill=l.status==='deleted'?'off':l.status==='converted'?'':'warn';
  return `<div class="manager-row"><span><strong>${esc(l.title)}</strong><div class="product-spec">${label}<span class="pill ${pill}">${esc(l.published_on||'日期待核实')}</span>${quote?` · ¥ ${moneyJin(quote.price)} / 斤`:''}${l.url?` · <a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">原文 ↗</a>`:''}</div></span><div class="manager-actions">${quote?`<button class="btn small" data-edit="${esc(quote.id)}">修改报价</button><button class="text-btn" data-undo-lead="${esc(l.id)}">撤销入库</button>`:''}${l.status==='converted'?'':`<button class="btn small" data-restore-lead="${esc(l.id)}">重新交给系统</button>`}${l.status==='deleted'?'':`<button class="text-btn" data-delete-lead="${esc(l.id)}">删除</button>`}</div></div>`;
 }).join('')||'<div class="empty" style="padding:34px 10px">还没有已处理的线索</div>';
 showDialog(dialogHead('已处理线索',`${handled.length} 条 · 已入库后自动从待处理列表隐藏`)+`<div class="form-body"><p class="form-error" role="alert"></p><div class="manager-list">${rows}</div><p class="subtle" style="margin:14px 0 0">「删除」只把线索移出队列、报价保留，可随时恢复；「撤销入库」会删除该线索生成的报价并放回待处理。</p></div><div class="dialog-foot"><button class="btn" data-action="close">关闭</button></div>`);
}
// ── 观物研创 · 选品参谋 ────────────────────────────────────────────────
// 数据只读 src/guanwu-data.js 的静态快照（npm run guanwu:sync 生成），
// 页面不直连采集端、不保存小红书账号；账号入口与登录状态只做展示。
const gwDay = value => String(value || '').replaceAll('-', '.');
const GW_STATUS = { feasible: ['可上架', 'ok'], tight: ['紧迫', 'warn'], missed: ['已错过', 'bad'] };
function gwDays(value) {
 const n = Number(value);
 if (!Number.isFinite(n)) return '';
 return n >= 0 ? `剩 ${n} 天` : `已过 ${-n} 天`;
}
// 社媒连通状态以「本平台真实采集落盘」为准，不用热榜 HTTP 探测（那是旁证层，与社媒采集无关）。
// 每个平台只看自己的 platform_detail，避免只有微博数据时小红书误报"已连通"。
function gwSocialStatus(platform) {
 const st = guanwuSnapshot.stats || {};
 const detail = st.platform_detail?.detail?.[platform];
 const files = detail ? Number(detail.contents || 0) + Number(detail.comments || 0) : 0;
 const ok = files > 0;
 const note = ok
   ? `本轮已落盘 ${files} 个文件`
   : (detail?.exists ? '已建采集目录，尚无数据，先扫码抓取' : '未抓取：先在本机扫码登录采集');
 return { ok, count: files, note };
}
function gwXhsSource() { return gwSocialStatus('xhs'); }
function gwWeiboSource() { return gwSocialStatus('weibo'); }
const GW_SEARCH = {
 xhs: keyword => `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}`,
 weibo: keyword => `https://s.weibo.com/weibo?q=${encodeURIComponent(keyword)}`,
};
function gwSocialSource(name, source, keyword, platform) {
 const ok = Boolean(source.ok && Number(source.count) > 0);
 const note = source.note || (ok ? `本轮 ${source.count} 条样本` : '登录态未建立');
 return `<div class="gw-social-src">
  <div class="gw-social-head"><b>${name}</b><span class="gw-chip ${ok ? 'ok' : 'warn'}">${ok ? '已连通' : '待采集'}</span></div>
  <p>${esc(note)}</p>
  <a href="${GW_SEARCH[platform](keyword)}" target="_blank" rel="noopener noreferrer">搜索「${esc(keyword)}」 ${icon('arrow', 12)}</a>
 </div>`;
}
function gwItemCard(item, index) {
 const pains = (item.basis?.top_pains || []).slice(0, 4);
 const milestones = (item.window?.milestones || []).filter(m => !m.passed).slice(0, 3);
 const evidence = (item.basis?.evidence || []).slice(0, 2);
 const win = item.window || {};
 return `<article class="gw-card">
  <div class="gw-card-head"><span class="gw-index">${String(index).padStart(2, '0')}</span><div class="gw-card-title"><h3>${esc(item.title)}</h3><p>${esc(win.occasion_name || '')} · 上架 ${gwDay(win.sell_start)} – ${gwDay(win.sell_end)} · ${gwDays(win.days_left)}</p></div><span class="gw-score" title="规则评分">${esc(item.score)}</span></div>
  <p class="gw-why">${esc(item.form?.why_this_form || '')}</p>
  ${pains.length ? `<div class="gw-tags">${pains.map(p => `<span class="gw-tag">${esc(p.name)} ${esc(p.pct)}%<small>${esc(p.mentions)} 次 / ${esc(p.n_sources)} 源</small></span>`).join('')}</div>` : ''}
  ${milestones.length ? `<div class="gw-miles"><span class="gw-minihead">接下来</span>${milestones.map(m => `<span class="gw-mile${m.urgent ? ' urgent' : ''}"><b>${gwDay(m.date)}</b>${esc(m.name)}</span>`).join('')}</div>` : ''}
  ${evidence.length ? `<div class="gw-quotes">${evidence.map(e => `<a href="${esc(e.url || '#')}" target="_blank" rel="noopener noreferrer"><q>${esc(e.snippet)}</q><span>${esc(e.date || '')} ↗</span></a>`).join('')}</div>` : ''}
 </article>`;
}
function gwOccasionCard(occ) {
 const [label, tone] = GW_STATUS[occ.status] || ['档期', 'ok'];
 const missed = occ.status === 'missed';
 return `<article class="gw-occ ${tone}">
  <div class="gw-occ-top"><h3>${esc(occ.name)}</h3><span class="gw-chip ${tone}">${label}${occ.days_left != null ? ` · ${gwDays(occ.days_left)}` : ''}</span></div>
  <div class="gw-occ-dates"><span>上架 ${gwDay(occ.sell_start)} – ${gwDay(occ.sell_end)}</span><span>最晚启动 ${gwDay(occ.latest_start)}</span></div>
  ${occ.flavor ? `<p class="gw-occ-flavor">${esc(occ.flavor)}</p>` : ''}
  ${(occ.scenes || []).length ? `<p class="gw-occ-line">场景：${esc(occ.scenes.join('、'))}</p>` : ''}
  ${(occ.pork_fit || []).length ? `<p class="gw-occ-line">适配：${esc(occ.pork_fit.join('、'))}</p>` : ''}
  ${occ.caution ? `<p class="gw-caution">${missed && occ.shortfall_days ? `已错过 ${esc(occ.shortfall_days)} 天：` : ''}${esc(occ.caution)}</p>` : ''}
 </article>`;
}
function gwQualityRows() {
 const q = guanwuSnapshot.quality || {};
 const rows = [['覆盖率', q.coverage], ['新鲜度（中位）', q.freshness], ['一致性（多源）', q.consistency], ['标注信度', q.reliability]];
 return rows.map(([name, item]) => {
  const value = item?.value == null ? '—' : (name === '新鲜度（中位）' ? `${item.value} 天` : `${Math.round(item.value * 100)}%`);
  return `<div class="gw-metric"><span>${name}</span><strong>${value}</strong><small>${esc(item?.note || '—')}</small></div>`;
 }).join('');
}
function guanwu() {
 const g = guanwuSnapshot;
 const win = g.window?.window || {};
 const counts = g.window?.counts || {};
 const occasions = g.window?.occasions || [];
 const missed = g.window?.missed || [];
 const items = g.items || [];
 const rejected = g.rejected || [];
 const sources = g.stats?.sources || [];
 const xhs = gwXhsSource();
 const weibo = gwWeiboSource();
 const pains = g.pain_radar || [];
 const xhsOk = Boolean(xhs.ok && Number(xhs.count) > 0);
 const profile = guanwuMeta.xhsProfile || 'https://www.xiaohongshu.com/';
 const failedSources = sources.filter(s => !s.ok);
 const okSources = sources.filter(s => s.ok);
 return `<section class="gw-page">
 <header class="gw-hero">
  <div class="gw-hero-main">
   <div class="gw-brandline"><img src="./guanwu-logo.png" alt="" width="48" height="48"><div><h1>观物研创</h1><span>GUANWU LAB</span></div></div>
   <p class="gw-tagline">从小红书 / 微博的客户反馈里找痛点，提前 60–90 天推演档期与新品，每条结论都能回溯到原句。</p>
   <div class="gw-window"><span>推演窗口</span><strong>${gwDay(win.start)} → ${gwDay(win.end)}</strong><em>${esc(g.window?.season || '')}</em></div>
  </div>
  <div class="gw-hero-side">
   <span class="gw-eyebrow">基准日 ${gwDay(g.base_date)}</span>
   <div class="gw-counts">
    <div><strong>${Number(counts.feasible || 0)}</strong><span>可上架</span></div>
    <div><strong>${Number(counts.tight || 0)}</strong><span>紧迫</span></div>
    <div><strong>${Number(counts.missed || 0)}</strong><span>已错过</span></div>
   </div>
   <a class="gw-cta secondary" href="${esc(guanwuMeta.dashboardUrl)}" target="_blank" rel="noopener noreferrer">打开完整看板 ${icon('arrow', 13)}</a>
  </div>
 </header>
 <div class="gw-grid">
  <div class="gw-col">
   <section class="gw-panel gw-social">
    <div class="gw-panel-head"><h2>社媒反馈 <small>小红书 / 微博</small></h2><span class="gw-chip ${xhsOk || weibo.ok ? 'ok' : 'muted'}">${xhsOk || weibo.ok ? '本轮有样本' : '待采集'}</span></div>
    <div class="gw-social-grid">
     ${gwSocialSource('小红书', xhs, '猪肉预制菜', 'xhs')}
     ${gwSocialSource('微博', weibo, '猪肉预制菜', 'weibo')}
    </div>
    ${pains.length ? `<div class="gw-pain-strip">${pains.slice(0, 3).map(p => `<div class="gw-pain"><span>${esc(p.name)}</span><strong>${esc(p.pct)}%</strong><small>${esc(p.n_mentions)} 次提及 / ${esc(p.n_sources)} 源</small></div>`).join('')}</div>` : ''}
    <p class="gw-social-note">先看最火的笔记、视频和高赞评论，再倒推痛点与新品方向；没有真实样本时，系统只给原因，不编结论。</p>
    <div class="gw-social-actions"><a class="gw-linkbtn" href="${esc(profile)}" target="_blank" rel="noopener noreferrer">${guanwuMeta.xhsProfile ? '打开我的小红书' : '打开小红书'} ${icon('arrow', 13)}</a><span>登录态由本机采集脚本维护，网页不保存账号或密码。</span></div>
   </section>
   <section class="gw-panel">
    <div class="gw-panel-head"><h2>本期选品立项 <small>${items.length} 项 · 上限 5</small></h2><span class="gw-chip ${items.length ? 'ok' : 'muted'}">${items.length ? '规则评分通过' : '本期 0 项'}</span></div>
    ${items.length ? items.map(gwItemCard).join('') : `<div class="gw-empty"><strong>本期没有生成选品立项</strong><p>系统不会用空白数据凑 3–5 条建议。等小红书采集登录后重跑一期，结论才会出现在这里。</p></div>`}
    ${rejected.length ? `<details class="gw-reject"><summary>未立项原因 · ${rejected.length} 条候选</summary><ul>${rejected.map(r => `<li><b>${esc(r.form)}</b><span>${esc(r.occasion)} · ${esc(r.reason)}</span></li>`).join('')}</ul></details>` : ''}
   </section>
   <section class="gw-panel">
    <div class="gw-panel-head"><h2>档期推演 <small>未来 60–90 天</small></h2><span class="gw-chip muted">${occasions.length + missed.length} 个档期</span></div>
    <div class="gw-occ-grid">${[...occasions, ...missed].map(gwOccasionCard).join('') || '<div class="gw-empty"><strong>暂无档期</strong><p>先运行一期推演。</p></div>'}</div>
   </section>
  </div>
  <aside class="gw-col gw-side">
   <section class="gw-panel gw-status">
    <div class="gw-panel-head"><h2>系统状态</h2><span class="gw-chip muted">缺数据不补</span></div>
    <div class="gw-status-block">
     <h3>数据可信度</h3>
     <div class="gw-metrics">${gwQualityRows()}</div>
    </div>
    <div class="gw-status-block">
     <h3>采集源 <span class="${failedSources.length ? 'warn' : 'ok'}">${okSources.length}/${sources.length} 可用</span></h3>
     <details class="gw-sources"><summary>查看 ${sources.length} 个来源的接入状态</summary><div class="gw-source-chips">${sources.map(s => `<span class="gw-source ${s.ok ? 'ok' : 'off'}" title="${esc(s.note || '')}">${esc(s.source)}${s.ok ? ` ${Number(s.count) || 0}` : ' · 待接入'}</span>`).join('')}</div></details>
     ${(g.stats?.warnings || []).length ? `<p class="gw-warn">${esc(g.stats.warnings.join('；'))}</p>` : ''}
     <p class="gw-cost">${esc(g.meta?.cost_note || '¥0 · 规则打分 + 免费源')}</p>
    </div>
   </section>
  </aside>
 </div>
 <p class="gw-foot">生成于 ${esc(g.generated_at || '—')} · 数据来自观物研创规则引擎，结论以实际询价与产线确认为准。</p>
</section>`;
}

function settings() {
 if(!settingsAccess.isUnlocked()) {
  return `<section class="settings-unlock panel"><div class="settings-unlock-icon">${icon('shield',22)}</div><h2>输入设置密码</h2><p>解锁后可查看数据中心和基础设置。</p><form id="settings-unlock-form"><p class="form-error" role="alert"></p><div class="field"><label for="settings-password">入口密码</label><input id="settings-password" name="password" type="password" autocomplete="off" required maxlength="256" placeholder="请输入密码"></div><button class="btn primary" type="submit">解锁系统设置</button></form><small>仅在当前标签页保持解锁，可随时手动锁定。</small></section>`;
 }
 // 2026-12-02（1202-05）：报价由系统直接核定，栏目收回到两个——数据中心 / 基础设置。
 // 旧链接 #settings/review / #review 照旧可用，落到数据中心（readRoute 负责映射）。
 if(state.settingsView==='review') state.settingsView='sources';
 if(state.settingsView==='account') state.settingsView='general';
 const tab=(id,label)=>`<button data-settings-view="${id}" class="${state.settingsView===id?'active':''}" aria-pressed="${state.settingsView===id}">${label}</button>`;
 return `<div class="settings-tabs"><div class="segmented" aria-label="系统设置栏目">${tab('sources','数据中心')}${tab('general','基础设置')}</div><div class="tabs-actions">${canWrite()?`<button class="btn primary small" data-action="add">${icon('plus',13)}录入报价</button>`:''}<button class="btn small" data-action="export" aria-label="导出数据">${icon('down',13)}<span class="export-label">导出数据</span></button></div></div>` + (state.settingsView==='sources' ? sourcesPage() : settingsBody());
}
// 2026-11-30 需求：右上角账户入口并入系统设置。
// 2026-12-02（1202-04）：不再单独占一个栏目，收进「基础设置」做成一组折叠卡——
// 账号信息 + 退出/改密在前，管理员再加「员工与权限」。判断逻辑与权限原样沿用。
function accountSection() {
 const who = store.member?.display_name || '';
 const email = store.member?.email || store.user?.email || '';
 const roleName = roleNames[store.role] || '';
 const staff = staffPanel();
 return `<details class="panel fold acc-panel" data-account-fold><summary class="panel-head fold-sum"><span class="fold-icon">${icon('shield',15)}</span><span class="fold-title"><h2>账户与权限</h2><small>${esc(who || '本机用户')}${roleName ? ` · ${esc(roleName)}` : ''}</small></span></summary><div class="settings-body"><div class="settings-row"><span>当前账号</span><strong>${esc(who || '本机用户')}</strong></div>${email ? `<div class="settings-row"><span>登录账号</span><span>${esc(email)}</span></div>` : ''}<div class="settings-row"><span>角色</span><strong>${esc(roleName)}</strong></div><div class="settings-row"><span>操作权限</span><span class="acc-perm">${esc(permissionText(store.member))}</span></div><div class="settings-row"><span>数据保存位置</span><strong>${store.cloud ? '共享数据库' : '此设备（未上传）'}</strong></div><div class="settings-row"><span>访问保护</span><strong>已启用访问密码</strong></div><p class="subtle" style="margin:14px 0 0">退出访问后，本设备需重新输入密码才能看到内容；已录入的报价不受影响。</p><div class="heading-actions acc-actions">${store.cloud ? '<button class="btn" data-action="staff-password">修改我的密码</button><button class="btn" data-action="logout">退出登录</button>' : ''}<button class="btn danger" data-action="lock-access">退出访问</button></div>${staff}</div></details>`;
}

// 权限摘要：管理员写「全部权限」，员工列出勾选的四项，只读写「只读」。
// 员工界面上「员工」和「编辑人员」曾经两种叫法，统一取 permissions.js 的 roleNames。
function permissionText(member) {
 if (!member) return '只读';
 if (member.role === 'admin') return '全部权限';
 if (member.role === 'viewer') return '只读';
 const list = Object.entries(permissionNames).filter(([key]) => member[key] === true).map(([, name]) => name);
 return list.length ? list.join(' · ') : '仅可登录查看';
}

// 员工与权限只有管理员在共享数据库下才能管理：本机模式没有真实账号，
// 但入口要留着并说清为什么不能建号，否则用户会以为功能没做。
function staffPanel() {
 if (!store.cloud) return `<div class="staff-panel acc-staff"><h3>${icon('shield',15)}员工与权限</h3><p class="subtle" style="margin:0">本机模式没有可管理的登录账号。连接团队数据库后，这里可以新增员工、设置角色与操作权限、重置密码和停用账号。</p></div>`;
 if (!admin()) return '';
 const members = data.members || [];
 // 管理员排前面，其余按姓名拼音，找人不至于每次都要扫全表。
 const rows = members.slice().sort((a, b) => ((a.role === 'admin' ? 0 : 1) - (b.role === 'admin' ? 0 : 1)) || String(a.display_name || a.email || '').localeCompare(String(b.display_name || b.email || ''), 'zh'));
 const body = rows.map(m => {
  const self = m.id === store.member?.id;
  return `<tr><td><span class="staff-name">${esc(m.display_name || '未填姓名')}</span>${self ? '<span class="tag fresh">你</span>' : ''}<div class="product-spec">${esc(m.email || '')}</div></td><td>${esc(roleNames[m.role] || m.role || '未知')}</td><td class="staff-perm">${esc(permissionText(m))}</td><td>${m.active === false ? '<span class="staff-off">已停用</span>' : '正常'}${m.must_change_password ? '<div class="product-spec">待改初始密码</div>' : ''}</td><td><div class="review-actions staff-actions"><button class="btn small" data-action="staff-edit" data-id="${esc(m.id)}">授权</button>${self ? '' : `<button class="btn small" data-action="staff-reset" data-id="${esc(m.id)}">重置密码</button><button class="btn small ${m.active === false ? '' : 'danger'}" data-action="staff-toggle" data-id="${esc(m.id)}">${m.active === false ? '启用' : '停用'}</button>`}</div></td></tr>`;
 }).join('') || '<tr><td colspan="5" class="empty">还没有员工账号，点右上角「新增员工」创建第一个登录账号。</td></tr>';
 return `<div class="staff-panel acc-staff"><div class="staff-head"><h3>${icon('shield',15)}员工与权限 <small>${members.length} 个账号</small></h3><button class="btn primary small" data-action="staff-new">${icon('plus',13)}新增员工</button></div><div class="table-wrap"><table class="staff-table"><thead><tr><th scope="col">姓名 / 登录账号</th><th scope="col">角色</th><th scope="col">操作权限</th><th scope="col">状态</th><th scope="col" aria-label="账号管理"></th></tr></thead><tbody>${body}</tbody></table></div><div class="table-foot"><span>密码不显示原文：新增与重置时设定临时密码，员工首次登录必须自行修改；停用后业务权限立即失效，数据不受影响。</span></div></div>`;
}

// 新增员工 / 编辑授权共用一个表单：新增多一个邮箱和初始密码，编辑的邮箱只读。
function staffForm(id) {
 const member = id ? (data.members || []).find(m => m.id === id) : null;
 if (id && !member) { toast('账号不存在，请刷新后重试'); return; }
 const self = Boolean(member) && member.id === store.member?.id;
 const draft = member || { role: 'editor', display_name: '', email: '', ...defaultPermissions('editor') };
 const boxes = Object.entries(permissionNames).map(([key, label]) => `<label class="perm-option"><input type="checkbox" name="${key}" ${draft.role === 'admin' || (draft.role === 'editor' && draft[key] === true) ? 'checked' : ''} ${draft.role === 'editor' ? '' : 'disabled'}>${label}</label>`).join('');
 showDialog(dialogHead(id ? '编辑员工授权' : '新增员工', id ? '修改姓名、角色与操作权限；登录邮箱不可改。' : '创建登录账号并设定临时密码，员工首次登录必须改密。') + `<form id="staff-form" data-id="${esc(id || '')}"><div class="form-body"><p class="form-error" role="alert"></p><div class="form-grid">${field('姓名 <span>*</span>', `<input name="display_name" aria-label="员工姓名" maxlength="60" required value="${esc(draft.display_name || '')}" placeholder="例如：张采购">`)}${field('登录邮箱 <span>*</span>', `<input name="email" aria-label="登录邮箱" type="email" maxlength="254" ${id ? 'disabled' : 'required'} value="${esc(draft.email || '')}" placeholder="作为登录账号的邮箱" autocomplete="off">`)}${field('角色', `<select name="role" aria-label="员工角色" ${self ? 'disabled' : ''}>${options(Object.entries(roleNames), draft.role, '请选择角色')}</select>${self ? '<small>不能修改自己的角色，请让另一位管理员操作。</small>' : ''}`, true)}${id ? '' : field('初始密码 <span>*</span>', '<input name="password" aria-label="初始密码" type="password" minlength="12" maxlength="128" required autocomplete="new-password" placeholder="至少 12 位"><small>建议字母 + 数字 + 符号组合；员工首次登录须改密。</small>', true)}<div class="field full"><label>操作权限</label><div class="permission-grid">${boxes}</div><small>管理员恒为全部权限，只读成员不能录入；删除审批与账号管理始终只有管理员可做。</small></div></div></div><div class="dialog-foot"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">${id ? '保存授权' : '创建员工'}</button></div></form>`);
 // 角色一改就联动权限勾选：否则选「只读」时还满勾着，看着像给了权限，实际保存后被后端清空。
 const roleSelect = dialog.querySelector('[name=role]');
 if (roleSelect) roleSelect.addEventListener('change', () => {
  const editor = roleSelect.value === 'editor';
  dialog.querySelectorAll('.permission-grid input').forEach(box => { box.disabled = !editor; if (!editor) box.checked = roleSelect.value === 'admin'; });
 });
}

function staffResetForm(id) {
 const member = (data.members || []).find(m => m.id === id);
 if (!member) { toast('账号不存在，请刷新后重试'); return; }
 showDialog(dialogHead('重置员工密码', `${member.display_name || member.email} · ${member.email}`) + `<form id="staff-reset-form" data-id="${esc(id)}"><div class="form-body"><p class="form-error" role="alert"></p>${field('新的临时密码 <span>*</span>', '<input name="password" aria-label="临时密码" type="password" minlength="12" maxlength="128" required autocomplete="new-password" placeholder="至少 12 位">')}<p class="subtle">重置后员工当前登录立即失效，须用这个临时密码重新登录并设置自己的新密码。</p></div><div class="dialog-foot"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">重置密码</button></div></form>`);
}

function changePasswordForm() {
 showDialog(dialogHead('修改我的密码', '修改成功后当前登录会失效，需用新密码重新登录。') + `<form id="staff-password-form"><div class="form-body"><p class="form-error" role="alert"></p><div class="form-grid">${field('当前密码 <span>*</span>', '<input name="current_password" aria-label="当前密码" type="password" required autocomplete="current-password">', true)}${field('新密码 <span>*</span>', '<input name="password" aria-label="新密码" type="password" minlength="12" maxlength="128" required autocomplete="new-password" placeholder="至少 12 位">')}${field('再次输入新密码 <span>*</span>', '<input name="confirmation" aria-label="再次输入新密码" type="password" minlength="12" maxlength="128" required autocomplete="new-password">')}</div></div><div class="dialog-foot"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">修改密码</button></div></form>`);
}
// 前端版本号（2026-12-02）：直接读模块自己的 ?v=。
// 排查「明明改了却没生效」时先看这一行——是缓存里的旧代码，还是新代码仍有问题，一眼能分清。
function buildStamp() {
 try {
  const v = new URL(import.meta.url).searchParams.get('v');
  if (!v) return '';
  return `<p class="build-stamp">前端版本 ${esc(v)} · 当前页面加载的代码</p>`;
 } catch { return ''; }
}

function settingsBody() {
 const recentCount=data.quotes.filter(q=>q.status==='approved'&&quoteVisible(q)&&isValidQuote(q)).length;
 const skin=readSkin();
 return `<div class="filter-panel"><div class="filters"><label for="settings-category">核价品类</label><select id="settings-category" aria-label="核价品类" data-filter="leadCategory">${options(categories(),state.leadCategory,'全部品类')}</select>${admin()?'<button class="btn small" data-action="manage-categories">管理品类</button>':''}</div></div><section class="panel full skin-panel"><div class="panel-head"><h2>风格调改<small>点哪个就全站切换，记在这台设备</small></h2><span class="minor">当前：${skinLabel(skin)}</span></div><div class="settings-body">${skinTiles(skin)}<p class="subtle" style="margin:12px 0 0">APPLE 风按 iOS 设置页规范改分组卡片、图标、按钮、表单、弹窗与底栏；数据、路由和权限不变，随时可切回 APPLE 风。</p></div></section><div class="settings-grid"><details class="panel fold"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('layers',15)}</span><span class="fold-title"><h2>产品库</h2><small>${visibleProducts().length} 个规格</small></span></summary><div class="settings-body">${admin()?`<div class="fold-actions"><button class="text-btn" data-action="add-product">+ 添加产品</button><button class="text-btn" data-action="seed-specs" title="按品类 × 部位补齐白条与各部位规格，已存在的不重复建">补齐标准规格</button></div>`:''}${visibleProducts().map(p=>`<div class="settings-row"><span><span class="category-dot">${esc(p.category)}</span>${esc(p.name)} <small>${esc(p.state)}</small></span><span class="row-right"><small>${esc(p.spec)}</small>${admin()?`<button class="text-btn danger" data-delete-product="${esc(p.id)}" aria-label="删除 ${esc(p.name)}">删除</button>`:''}</span></div>`).join('')}</div></details><details class="panel fold"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('search',15)}</span><span class="fold-title"><h2>数据来源</h2><small>人工确认后入库</small></span></summary><div class="settings-body"><h3>人工询价</h3><p>电话、微信或线下询价，记录供应商、报价日、有效期及采购条件。编辑人员提交后由管理员确认。</p><h3>引擎采集</h3><p>当前接入四类冻品供货线索（清远鸡、白条鹅、清远麻鸡、鸽子），另有毛鸡毛鸭毛鹅行情表、白条鸡批发市场价、各省生猪出栏日均价与畜牧周报，在来源中心逐条核对后转成报价。行情价与供货价分开处理，不混算。</p><div class="settings-row"><span>公开网页适配器</span><strong>${(store.discovery?.runs||[]).length||7} 个</strong></div><p style="margin-top:12px">另支持 JSON / CSV 授权接口。市场行情、官方监测与供货价分别处理；付费或登录内容仍待单独接入。</p><a href="#settings">前往数据中心 →</a><h3>采集配置</h3><p>在仓库 <code>collector/sources.json</code> 配置接口及字段映射，通过 GitHub Actions 运行。</p></div></details><details class="panel fold"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('info',15)}</span><span class="fold-title"><h2>统计口径</h2><small>样本 · 周期 · 去重规则</small></span></summary><div class="settings-body"><ul><li>按产品规格、鲜冻状态、含税及运输口径独立统计，统一换算为元 / 市斤。</li><li>周期内，同供应商、同省、同规格、同口径取最新有效报价，按供应商等权算术平均，同时显示中位价与最低价。</li><li>只纳入已确认、未过期的报价。低于 5 个样本或覆盖少于 3 省，标记“样本较少”。</li><li>全国地区表示采样范围，不代表全国全部市场。品类卡片显示一个明确的代表规格，不把不同产品混成一个均价。</li><li>走势按历史当日有效样本回算；后续补录或更改审核状态可能改变历史曲线。</li><li>参考含运价为报价加填写的每公斤运费；未税报价仍需另核税费。最低供货价仍需核实品质、起订量和到货条件。</li></ul></div></details><details class="panel fold"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('shield',15)}</span><span class="fold-title"><h2>数据备份</h2><small>换设备 / 手机查看用</small></span></summary><div class="settings-body"><div class="settings-row"><span>数据保存位置</span><strong>${store.cloud?'共享数据库':'此设备（未上传）'}</strong></div>${!store.cloud?'<p style="margin-top:12px">换设备或手机查看时，先在这台设备「导出完整备份」，再到另一台「导入备份」；自动同步需连接共享数据库。</p>':''}<div class="heading-actions"><button class="btn" data-action="backup">${icon('down',14)}导出完整备份</button><button class="btn" data-action="import-backup">导入备份</button><input type="file" id="import-backup-file" accept="application/json,.json" hidden></div><p class="subtle" style="margin:12px 0 0">账号、角色、成员与退出登录在下方「账户与权限」。</p></div></details>${accountSection()}${admin()?improveCard():''}<details class="panel fold full"><summary class="panel-head fold-sum"><span class="fold-icon">${icon('check',15)}</span><span class="fold-title"><h2>最近入库</h2><small>点开查看，共 ${recentCount} 条有效报价</small></span></summary><div class="settings-body recent-fold">${recentRows(8)}<p style="margin:14px 0 0"><a href="#overview">去行情总览看全部 →</a></p></div></details>${buildStamp()}</div>`;
}
let dialogReturnFocus=null;
// 2026-12-11（可用性审计续）：表单报错不只靠 role="alert" 播报。
// 给错误段落一个 id，出错时把对应输入标成 aria-invalid 并指向错误文字，
// 同时把焦点送到出错字段，键盘和读屏用户都能立刻知道该改哪里。
let formErrorSeq=0;
function fieldError(field,message){const error=new Error(message);error.field=field;return error;}
function ensureFormError(form){
 const error=form?.querySelector?.('.form-error');if(!error)return null;
 if(!error.id)error.id=`form-error-${form.id||++formErrorSeq}`;
 if(!error.hasAttribute('tabindex'))error.setAttribute('tabindex','-1');
 return error;
}
function clearFormError(form){
 if(!form?.querySelector)return;
 const error=form.querySelector?.('.form-error');if(error)error.textContent='';
 for(const input of form.querySelectorAll?.('[aria-invalid="true"]')||[])input.removeAttribute('aria-invalid');
 for(const input of form.querySelectorAll?.('[data-error-desc]')||[]){
  const previous=input.getAttribute('data-error-desc');
  if(previous)input.setAttribute('aria-describedby',previous);else input.removeAttribute('aria-describedby');
  input.removeAttribute('data-error-desc');
 }
}
function reportFormError(form,error,{focus=true}={}){
 const target=ensureFormError(form);if(!target)return false;
 target.textContent=(error&&error.message)||String(error||'保存失败');
 const name=error&&error.field;
 const input=name?form.querySelector?.(`[name="${name}"]`):null;
 if(input&&!input.disabled&&!input.readOnly){
  input.setAttribute('aria-invalid','true');
  if(!input.hasAttribute('data-error-desc'))input.setAttribute('data-error-desc',input.getAttribute('aria-describedby')||'');
  input.setAttribute('aria-describedby',[input.getAttribute('data-error-desc'),target.id].filter(Boolean).join(' '));
  if(focus)input.focus({preventScroll:true});
 }else if(focus){
  target.focus({preventScroll:true});
 }
 return true;
}
function showDialog(html) {
 // 打开时把焦点移进弹窗（优先自动聚焦项，其次第一个可编辑控件），关闭后回到触发处。
 if(!dialog.open) dialogReturnFocus=document.activeElement;
 dialog.innerHTML=html;
 // 先把错误段落的 id 备好，报错时才有可指向的 aria-describedby。
 for(const form of dialog.querySelectorAll?.('form')||[])ensureFormError(form);
 if(!dialog.open) dialog.showModal();
 const target=dialog.querySelector('[autofocus],input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled])')||dialog.querySelector('.dialog-foot .btn');
 if(target) target.focus({preventScroll:true});
}
dialog.addEventListener('close',()=>{
 const target=dialogReturnFocus;dialogReturnFocus=null;
 if(target&&document.contains(target))target.focus({preventScroll:true});
});
const dialogHead=(title,sub='')=>`<div class="dialog-head"><div><h2 id="dialog-title">${title}</h2>${sub?`<p>${sub}</p>`:''}</div><button class="close" data-action="close" aria-label="关闭">${icon('close',20)}</button></div>`;
const field=(label,html,full=false)=>`<div class="field ${full?'full':''}"><label>${label}</label>${html}</div>`;
// 2026-11-29：白条线索自动入库。系统写入的报价带 collector_key = auto:<线索ID>，
// 据此把「系统入库」与「人工确认入库」分开显示；该键同时是幂等依据，重复跑只会撞唯一约束。
const autoImported = q => String(q?.collector_key || '').startsWith('auto:');
let autoImportTask = null;
async function autoImportLeads() {
  // 只由管理员触发：编辑人员写库会被服务端降为待核价，自动入库就退化成一堆待核记录，反而添乱。
  if (autoImportTask || !store.cloud || !admin()) return;
  const done = new Set((data.quotes || []).map(q => q.collection_item_id).filter(Boolean));
  // 一次最多 120 条：首次上线时库里积压了上百条白条线索，20 条要开六次页面才补完。
  // 120 条约 100 KB 请求体，跨境批量写一次 POST 即可，仍在几百毫秒到数秒之间。
  const picked = (data.leads || []).filter(l => !done.has(l.id) && !HANDLED_LEADS.has(l.status) && autoConvertible(l).ok).slice(0, 120);
  if (!picked.length) return;
  const today = dayString();
  const pool = data.products || [];
  const built = [];
  for (const lead of picked) {
    const q = buildQuickQuote(lead, pool, today, { auto: true });
    if (!q.ok) continue;
    built.push({ quote: { ...q.quote, id: crypto.randomUUID() }, product: q.product });
  }
  // 同一报价常被多个来源重复采到（实测最多 26 次），去重后再写，避免样本被同一条拉偏。
  const kept = new Set(dedupeAutoQuotes(built.map(b => b.quote), data.quotes || [], today).map(q => q.id));
  const rows = built.filter(b => kept.has(b.quote.id));
  if (!rows.length) return;
  const newProducts = [];
  for (const b of rows) {
    if (!pool.some(p => p.id === b.product.id) && !newProducts.some(p => p.id === b.product.id)) newProducts.push(b.product);
  }
  // 价格明显偏离同产品参考价的（写错的单价）先由护栏标出来，再交给系统核价规则定性：
  // 通过的直接入库，明显有误的不再写成「待确认」堆进队列，而是本次就不入库（2026-12-02 / 1202-03）。
  const accepted = guardOutliers(rows.map(b => b.quote), data.quotes || [], today);
  const productPool = [...data.products, ...newProducts];
  const passed = [];
  let rejected = 0;
  for (const q of accepted) {
    const verdict = auditQuote(q, { products: productPool, reference: data.quotes || [], today });
    if (verdict.status === 'approved') passed.push({ ...q, status: 'approved' });
    else rejected += 1;
  }
  if (!passed.length) { autoImportTask = null; if (rejected) toast(`本次 ${rejected} 条线索未通过系统核价，暂不入库`); return; }
  autoImportTask = store.autoImport(passed, newProducts);
  try {
    const result = await autoImportTask;
    if (result.imported) { data = result.data; render(); toast(`已自动入库 ${result.imported} 条白条报价（有效期 ${AUTO_VALID_MONTHS} 个月）${rejected ? `，另有 ${rejected} 条未通过系统核价` : ''}`); }
  } catch { /* 自动入库失败不打断使用；下次打开页面会重试，已入库的靠唯一约束跳过 */ }
  finally { autoImportTask = null; }
}
// 核实入库：先看一眼匹配结果，确认即直接写库；要改才打开完整表单。
function quickConvertDialog(lead) {
 if(!canWrite()||!lead)return;
 const q=buildQuickQuote(lead,data.products);
 const extra=[q.contact?`联系人 ${esc(q.contact)}`:'',q.phone?`电话 ${esc(q.phone)}（平台脱敏）`:'',q.specClue&&q.specClue!=='待核实'?`规格线索 ${esc(q.specClue.slice(0,42))}`:''].filter(Boolean).join(' · ');
 const stale=q.staleDays!=null&&q.staleDays>30?`<div class="review-intro" style="margin:0 0 14px">${icon('info',14)} 原文发布于 ${esc(q.originalDate)}（${q.staleDays} 天前），价格可能已失效，请重点复核。</div>`:'';
 const blocked=q.ok?'':`<div class="review-intro" style="margin:0 0 14px">${icon('info',14)} ${q.reasons.map(esc).join('；')}，请点「修改后再录」补齐。</div>`;
 showDialog(dialogHead('确认入库',esc(lead.title))+`<div class="form-body"><p class="form-error" role="alert"></p>${stale}${blocked}<div class="settings-body" style="padding:0;line-height:1.6">${q.rows.map(r=>r.label==='报价日 / 有效期'?`<div class="settings-row"><span>${esc(r.label)}<small class="product-spec" style="display:block">${esc(r.note)}</small></span><span class="quick-until"><strong>${esc(q.quote.quoted_on)}</strong> → <select id="quick-valid-months" aria-label="报价有效期" required><option value="1" selected>1 个月</option><option value="2">2 个月</option><option value="3">3 个月</option></select></span></div>`:`<div class="settings-row"><span>${esc(r.label)}<small class="product-spec" style="display:block">${esc(r.note)}</small></span><strong>${esc(r.value)}</strong></div>`).join('')}${extra?`<p class="subtle" style="margin:14px 0 0">${extra}</p>`:''}<p class="subtle" style="margin:14px 0 0">系统补全项已写入备注，入库后可在「报价审核 → 详情 → 编辑报价」修改。<a href="${esc(lead.url)}" target="_blank" rel="noopener noreferrer">查看采集原文 ↗</a></p></div></div><div class="dialog-foot"><button class="btn" data-action="close">取消</button><button class="btn" data-quick-edit="${esc(lead.id)}">修改后再录</button>${q.ok?`<button class="btn primary" data-quick-confirm="${esc(lead.id)}">确认入库</button>`:''}</div>`);
}
function quoteForm(existing,lead) {
 if(!canWrite()) return;
 let collectedProduct;
 const q=existing||{product_id:state.product||defaultProductId(visibleProducts().filter(p=>!state.category||p.category===state.category)),price:'',province:'广东',city:'',supplier:'',basis:state.basis,source:'manual',source_name:'电话询价',source_url:'',quoted_on:dayString(),valid_until:'',min_order:'',freight:'',notes:''};
 if(lead) {
  if(lead.kind!=='supply')return;
  const prefill=leadPrefill(lead);
  collectedProduct=prefill.product;
  const matched=data.products.find(p=>collectedProduct.name&&collectedProduct.state&&collectedProduct.spec&&['category','name','state','spec'].every(k=>p[k]===collectedProduct[k]));
  Object.assign(q,prefill.quote,{product_id:matched?.id||(admin()?'__new__':'')});
 }
 // 有效期改为「1 / 2 / 3 个月」，到期日由报价日推算；编辑旧报价时若能对上整月则回显月数，否则保留原到期日。
 const validMonths=q.quoted_on&&q.valid_until?monthsBetween(q.quoted_on,q.valid_until):0;
 const validOptions=[[1,'1 个月'],[2,'2 个月'],[3,'3 个月']];
 const validCurrent=validMonths?String(validMonths):(q.valid_until?'keep':'1');
 if(q.valid_until&&!validMonths)validOptions.push(['keep',`保持原到期日 ${q.valid_until}`]);
 showDialog(dialogHead(existing?'编辑报价':'录入报价','按元 / 市斤录入，其它单位自动折算；鲜冻、规格和价格口径分别比较。')+`${lead?`<div class="lead-origin"><span>已带入待核实信息，可修改；请核对并补齐规格、状态及供货条件。</span>${unlocked()?`<a class="btn small" href="${esc(lead.url)}" target="_blank" rel="noopener noreferrer">查看详情 ↗</a>`:''}</div>`:''}<form id="quote-form" data-id="${esc(existing?.id||'')}" data-lead-id="${esc(lead?.id||'')}"><div class="form-body"><p class="form-error" role="alert"></p><div class="form-grid">${field('产品 / 规格 <span>*</span>',`<select name="product_id" aria-label="产品规格" required>${productOptionsHtml(productOptions(q.product_id), q.product_id)}${admin()?'<option value="__new__">手工填写新产品 / 规格</option>':''}</select>${admin()?'<button class="text-btn" type="button" id="custom-product-button">+ 手工新增产品 / 规格</button>':''}`,true)}${admin()?`<div class="full custom-product-fields" id="custom-product-fields" hidden>${field('品类 <span>*</span>',`<input name="custom_category" aria-label="自定义品类" list="custom-categories" maxlength="20" placeholder="例如：鹅" disabled><datalist id="custom-categories">${categories().map(c=>`<option value="${esc(c)}">`).join('')}</datalist>`)}${field('产品名称 <span>*</span>','<input name="custom_name" aria-label="自定义产品名称" maxlength="60" placeholder="例如：狮头鹅、鹅掌" disabled>')}${field('鲜冻 / 状态 <span>*</span>',`<select name="custom_state" aria-label="自定义产品状态" disabled>${options(['鲜品','冻品','活体','冷鲜'],'','请选择鲜冻状态')}</select>`)}${field('规格 <span>*</span>','<input name="custom_spec" aria-label="自定义规格" maxlength="160" placeholder="部位、产地、等级、重量、包装等" disabled>')}</div>`:''}${field('供货价格 <span>*</span>',`<div class="price-input"><input inputmode="decimal" name="price" aria-label="供货价格" type="number" step="0.0001" min="0.0001" value="${esc(q.price==null?'':jin(q.price))}" required placeholder="请输入价格"><select name="unit" aria-label="计价单位">${options([['jin','元/市斤'],['kg','元/kg'],['ton','元/吨']],'jin')}</select></div>${q.priceFix?`<small class="fix-note">这条按口径还原过：原录入 ${moneyJin(q.priceFix.raw)} 元/市斤，${esc(q.priceFix.reason)}。保存后会以还原后的价格入库。</small>`:''}`)}${field('价格口径 <span>*</span>',`<select name="basis" aria-label="价格口径" required>${options(Object.entries(bases),q.basis,'核实后选择价格口径')}</select>`)}${field('供应商 / 市场 <span>*</span>',`<input name="supplier" aria-label="供应商" value="${esc(q.supplier)}" required maxlength="120" placeholder="尽量统一供应商名称">`)}${field('联系手机',`<input type="tel" inputmode="tel" name="contact_mobile" aria-label="联系手机" maxlength="24" value="${esc(quoteMobile(q.notes))}" placeholder="手机号码（选填）">`)}${field('报价省份 <span>*</span>',`<select name="province" aria-label="报价省份" required>${options(provinces,q.province,'请选择省份')}</select>`)}${field('城市',`<input name="city" aria-label="城市" maxlength="60" value="${esc(q.city)}" placeholder="例如：潍坊">`)}${field('起订量',`<input name="min_order" aria-label="起订量" maxlength="100" value="${esc(q.min_order)}" placeholder="例如：500 kg">`)}${field('报价日期 <span>*</span>',`<input name="quoted_on" aria-label="报价日期" type="date" value="${q.quoted_on}" max="${dayString()}" required>`)}${field('有效期 <span>*</span>',`<select name="valid_months" aria-label="有效期" required>${options(validOptions,validCurrent)}</select><small>按报价日自动推算到期日；到期后自动退出均价与比价，不再显示为有效报价。</small>`)}${field('运费',`<div class="price-input"><input inputmode="decimal" name="freight" aria-label="运费" type="number" step="0.01" min="0" value="${esc(q.freight==null?'':jin(q.freight))}" placeholder="未知留空"><select name="freight_unit" aria-label="运费计价单位">${options([['jin','元/市斤'],['kg','元/kg'],['ton','元/吨']],'jin')}</select></div><small>按斤、吨报价会自动折算成元/市斤；到货价已含运时留空。</small>`)}${unlocked()?`${field('来源方式',`<select name="source" aria-label="来源方式">${options([['manual','人工询价'],['engine','引擎采集 / 手动补录']],q.source)}</select>`)}${field('来源名称',`<input name="source_name" aria-label="来源名称" maxlength="120" value="${esc(q.source_name)}" placeholder="电话、微信或行情网站名称">`)}${field('原始链接',`<input name="source_url" aria-label="原始链接" type="url" value="${esc(q.source_url)}" placeholder="链接（可选）">`)}`:`<input type="hidden" name="source" value="${esc(q.source)}"><input type="hidden" name="source_name" value="${esc(q.source_name)}"><input type="hidden" name="source_url" value="${esc(q.source_url)}">`}${field('备注 / 询价联系人',`<textarea name="notes" aria-label="备注" maxlength="2000" placeholder="品质、账期、联系人、特殊条件等">${esc(withoutQuoteMobile(q.notes))}</textarea>`,true)}<div class="subtle full">${admin()?'保存后由系统即时核价：符合口径直接入库，明显有误的记录不予采用并写明原因。':'提交后由系统自动核价，通过即入库，不需要管理员逐条确认。'}</div></div></div><div class="dialog-foot"><button type="button" class="btn" data-action="close">取消</button><button type="submit" class="btn primary">${existing?'保存修改':admin()?'保存报价':'提交审核'}</button></div></form>`);
 const productSelect=dialog.querySelector('[name=product_id]');
 const customFields=dialog.querySelector('#custom-product-fields');
 if(customFields){
  productSelect.addEventListener('change',()=>{const enabled=productSelect.value==='__new__';customFields.hidden=!enabled;for(const input of customFields.querySelectorAll('input,select')){input.disabled=!enabled;input.required=enabled;}});
  if(collectedProduct){
   for(const [key,value] of Object.entries(collectedProduct)){const input=customFields.querySelector('[name="custom_'+key+'"]');if(input)input.value=value;}
   productSelect.value=q.product_id;
   productSelect.dispatchEvent(new Event('change'));
  }
  dialog.querySelector('#custom-product-button').addEventListener('click',()=>{productSelect.value='__new__';productSelect.dispatchEvent(new Event('change'));customFields.querySelector('input').focus();});
 }

}
function quoteDetail(id) {
 const q=data.quotes.find(q=>q.id===id); if(!q)return;
 const p=product(q.product_id);
 const today=dayString();
 const expired=q.valid_until<today;
 const statusText=q.deleted_at?'已删除（不再出现在行情里）':`${statuses[q.status]||q.status}${expired?' · 已过期，自动下架':''}`;
 // 2026-12-02（1202-06）：管理员核对出问题可以直接删。删除是软删除（deleted_at），
 // 记录仍在库里、可恢复，不会把别人的统计改得无迹可查；到期报价自动下架，不占行情列表。
 showDialog(dialogHead('报价详情',productLabel(p))+`<div class="form-body"><div class="form-grid">${[['供应商',q.supplier],['联系方式',quoteMobile(q.notes)||'未填写'],['地区',`${q.province} ${q.city}`],['供货价格',`¥ ${moneyJin(q.price)} / 市斤${q.priceFix?`<div class="fix-note">已按口径还原：原录入 ${moneyJin(q.priceFix.raw)} 元/市斤 · ${esc(q.priceFix.reason)}</div>`:''}`],['价格口径',bases[q.basis]],['报价日期',q.quoted_on],['有效期',`${q.valid_until}${expired?'（已到期，自动退出均价）':''}`],['起订量',q.min_order||'未填写'],['运费（元/市斤）',q.freight!=null?`¥ ${moneyJin(q.freight)}`:'待询'],['状态',statusText],['入库方式',autoImported(q)?`系统自动核价入库（有效期默认 ${AUTO_VALID_MONTHS} 个月）`:q.status==='approved'?'人工录入 · 系统核价通过':'人工录入 · 系统核价中']].map(([l,v])=>field(l,`<div>${esc(v)}</div>`)).join('')}${admin()?field('出处',`<div>${esc(q.source==='engine'?'引擎采集':'人工询价')} · ${esc(q.source_name||'未填写')}</div>${q.source_url&&/^https?:\/\//i.test(q.source_url)?`<div class="source-url"><a target="_blank" rel="noopener noreferrer" href="${esc(q.source_url)}">${esc(q.source_url)}</a></div>`:'<div class="source-url subtle">未提供源网址</div>'}`,true):''}${field('备注',`<div style="white-space:pre-wrap;line-height:1.8">${esc(safeNotes(q.notes))}</div>`,true)}${q.reviewed_at?field('最近核价时间',`<span class="subtle">${esc(new Date(q.reviewed_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}))}</span>`,true):''}</div></div><div class="dialog-foot">${admin()&&!q.deleted_at?`<button class="btn" data-edit="${esc(q.id)}">编辑报价</button>${q.status==='approved'?`<button class="btn" data-review="rejected" data-id="${esc(q.id)}" title="保留记录，但不计入均价">不参与均价</button>`:q.status==='rejected'?`<button class="btn" data-review="approved" data-id="${esc(q.id)}">恢复参与均价</button>`:''}<button class="btn danger" data-delete-quote="${esc(q.id)}">删除这条</button>`:''}<button class="btn" data-action="close">关闭</button></div>`);
}
// 核价品类管理：改名 / 停用 / 删除（可恢复），停用后全站核价入口一并移除。
function categoryDialog() {
 if(!admin())return;
 const prefs=data.prefs||{}, disabled=new Set(prefs.disabledCategories||[]), deleted=new Set(prefs.deletedCategories||[]);
 const active=categories().filter(c=>!disabled.has(c));
 const row=(c,mode)=>{
  const count=data.products.filter(p=>p.category===c).length;
  const label=mode==='active'?'使用中':mode==='disabled'?'已停用':'已删除';
  const buttons=mode==='active'
   ?`<button class="text-btn" data-cat-rename="${esc(c)}">改名</button><button class="text-btn" data-cat-disable="${esc(c)}">停用</button><button class="text-btn" data-cat-delete="${esc(c)}">删除</button>`
   :`<button class="btn small" data-cat-restore="${esc(c)}">恢复</button>`;
  return `<div class="manager-row"><span><strong>${esc(c)} <span class="pill ${mode==='active'?'':'off'}">${label}</span></strong><div class="product-spec">${count} 个规格</div></span><div class="manager-actions">${buttons}</div></div>`;
 };
 const groups=`<div class="manager-list">${active.map(c=>row(c,'active')).join('')||'<div class="empty" style="padding:26px 10px">暂无核价品类</div>'}</div>`
  +([...disabled].length?`<div class="manager-group"><h3>已停用</h3>${[...disabled].map(c=>row(c,'disabled')).join('')}</div>`:'')
  +([...deleted].length?`<div class="manager-group"><h3>已删除</h3>${[...deleted].map(c=>row(c,'deleted')).join('')}</div>`:'');
 showDialog(dialogHead('管理核价品类')+`<div class="form-body"><p class="form-error" role="alert"></p>${groups}<p class="subtle" style="margin:14px 0 0">停用 / 删除只影响核价与筛选显示，报价数据保留；删除会移除该品类下没有报价的产品规格。</p></div><div class="dialog-foot"><button class="btn" data-action="close">关闭</button></div>`);
}
function categoryRenameDialog(from) {
 showDialog(dialogHead('修改品类名称',esc(from))+`<form id="category-rename-form" data-from="${esc(from)}"><div class="form-body"><p class="form-error" role="alert"></p>${field('新品类名称',`<input name="name" aria-label="新品类名称" required maxlength="20" value="${esc(from)}">`)}</div><div class="dialog-foot"><button type="button" class="btn" data-action="close">取消</button><button type="submit" class="btn primary">保存</button></div></form>`);
}
function categoryDeleteDialog(from) {
 showDialog(dialogHead('删除品类',esc(from))+`<div class="form-body"><p class="form-error" role="alert"></p><p>将移除「${esc(from)}」及该品类下没有报价的产品规格。已有报价时会拒绝删除，请改用「停用」。</p></div><div class="dialog-foot"><button class="btn" data-action="close">取消</button><button class="btn danger" data-cat-delete-confirm="${esc(from)}">确认删除</button></div>`);
}
function productForm() {
 if(!admin())return;
 showDialog(dialogHead('添加产品规格','所有品类都能录：先选品类与部位（默认白条整只），再补重量或等级。名称留空会自动生成。')+`<form id="product-form"><div class="form-body"><p class="form-error" role="alert"></p><div class="form-grid">${field('品类 <span>*</span>',`<input name="category" aria-label="品类" list="categories" required maxlength="20" placeholder="例如：鸡、牛、兔"><datalist id="categories">${categories().map(c=>`<option value="${esc(c)}">`).join('')}</datalist>`)}${field('部位 <span>*</span>',`<select name="part" aria-label="部位">${partsFor('').map(p=>`<option value="${esc(p)}" ${p===DEFAULT_PART?'selected':''}>${esc(p===DEFAULT_PART?'白条（整只）':p)}</option>`).join('')}</select>`)}${field('产品名称',`<input name="name" aria-label="产品名称" maxlength="60" placeholder="留空自动生成，如 白条鸡 / 鸡腿">`)}${field('鲜冻 / 状态 <span>*</span>',`<select name="state" aria-label="产品状态">${options(['鲜品','冻品','活体','冷鲜'],'鲜品')}</select>`)}${field('规格补充',`<input name="spec" aria-label="规格补充" maxlength="120" placeholder="重量、等级、包装等，可留空">`)}</div></div><div class="dialog-foot"><button type="button" class="btn" data-action="close">取消</button><button type="submit" class="btn primary">添加产品</button></div></form>`);
 // 部位跟着品类走：选了「鸡」就只给鸡的部位，避免「鸡」配「五花」这种错配。
 const catInput=dialog.querySelector('#product-form [name=category]');
 const partSel=dialog.querySelector('#product-form [name=part]');
 if(catInput&&partSel){
  const sync=()=>{const list=partsFor(catInput.value.trim());partSel.innerHTML=list.map(p=>`<option value="${esc(p)}" ${p===DEFAULT_PART?'selected':''}>${esc(p===DEFAULT_PART?'白条（整只）':p)}</option>`).join('');};
  catInput.addEventListener('input',sync);
  catInput.addEventListener('change',sync);
 }
}
function download(text,name,type='text/csv;charset=utf-8') {
 const url=URL.createObjectURL(new Blob([text],{type})); const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// 一键补齐「品类 × 部位」标准产品线（2026-11-30）。
// 只补缺的：同品类同名称已有记录就跳过，不覆盖已有规格、不动已有报价。
function seedStandardSpecs(){
 if(!admin())return;
 const rows=[];
 for(const cat of categories()){
  for(const part of partsFor(cat)){
   // 部位名本身已含品类字的不再重复拼一遍（「牛腩」不再写成「牛牛腩」），与自动入库的产品名保持一致。
   const name=part===DEFAULT_PART?`白条${cat}`:(part.startsWith(cat)?part:`${cat}${part}`);
   if(data.products.some(p=>p.category===cat&&p.name===name))continue;
   const spec=part===DEFAULT_PART?'白条整只':part;
   rows.push({id:crypto.randomUUID(),category:cat,name,state:'冻品',spec});
  }
 }
 if(!rows.length){toast('标准规格已经齐全');return;}
 store.addProducts(rows).then(next=>{data=next;render();toast(`已补建 ${rows.length} 个标准规格`);}).catch(error=>toast(error.message||'补建失败'));
}
function exportForm() {
 if(!settingsAccess.isUnlocked())return;
 const initialType=state.settingsView==='sources'?'leads':'quotes';
 showDialog(dialogHead('筛选导出','按所选条件导出 CSV，可用 Excel 打开。日期按报价日或原文发布日期筛选。')+`<form id="export-form"><div class="form-body"><p class="form-error" role="alert"></p><div class="form-grid">${field('数据类型',`<select name="type" aria-label="导出数据类型">${options([['quotes','供货报价'],['leads','自动采集线索']],initialType)}</select>`)}${field('品类',`<select name="category" aria-label="导出品类">${options(leadCategories(),state.leadCategory,'全部品类')}</select>`)}<div class="full" id="export-quote-filters"><div class="form-grid">${field('产品 / 规格','<select name="product" aria-label="导出产品规格"></select>')}${field('省份',`<select name="province" aria-label="导出省份">${options(provinces,'','全部省份')}</select>`)}${field('审核状态',`<select name="status" aria-label="导出审核状态">${options(Object.entries(statuses),'','全部状态')}</select>`)}${field('报价来源',`<select name="source" aria-label="导出报价来源">${options([['manual','人工询价'],['engine','引擎采集']],'','全部来源')}</select>`)}</div></div>${field('开始日期','<input name="from" aria-label="导出开始日期" type="date">')}${field('结束日期','<input name="to" aria-label="导出结束日期" type="date">')}<p class="subtle full" id="export-count" role="status"></p></div></div><div class="dialog-foot"><button class="btn" type="button" data-action="close">取消</button><button class="btn primary" type="submit">导出 CSV</button></div></form>`);
 const form=dialog.querySelector('#export-form');
 const update=(resetProduct=false)=>{
  const fields=Object.fromEntries(new FormData(form));
  const quoteFields=form.querySelector('#export-quote-filters');
  quoteFields.hidden=fields.type==='leads';
  for(const input of quoteFields.querySelectorAll('select'))input.disabled=fields.type==='leads';
  const select=form.elements.product;
  const previous=resetProduct?'':select.value;
  select.innerHTML=options(visibleProducts().filter(p=>!fields.category||p.category===fields.category).map(p=>[p.id,productLabel(p)]),previous,'全部产品规格');
  const current=Object.fromEntries(new FormData(form));
  const count=form.querySelector('#export-count');
  try{const n=filterExport(data,current).length;count.textContent=`符合条件：${n} 条${current.type==='leads'?'；设置日期时不含日期待核实的线索':'；包含所选状态的历史报价，不做均价去重'}`;
   form.querySelector('[type=submit]').disabled=!n;clearFormError(form);
  }catch(error){count.textContent='';reportFormError(form,error,{focus:false});form.querySelector('[type=submit]').disabled=true;}
 };
 form.addEventListener('change',event=>update(event.target.name==='category'));
 update();
}
function exportSelected(fields) {
 if(!settingsAccess.isUnlocked())throw new Error('请先解锁系统设置');
 const records=filterExport(data,fields);
 if(!records.length)throw new Error('当前筛选没有可导出的记录');
 let header,rows;
 if(fields.type==='leads'){
  header=['品类','来源','类型','标题','原始标价','地区','原文日期','链接','处理状态'];
  const labels={new:'待核对',converted:'已转为报价',dismissed:'已忽略'};
  rows=records.map(l=>[l.category,l.source_name,sourceKinds[l.kind],l.title,l.price_text,l.region_text,l.published_on,l.url,labels[l.status]||l.status]);
 }else{
  // 出处只对管理员导出，其他角色导出的 CSV 不含来源名称与源网址。
  const showOrigin=admin();
  const base=['品类','产品','状态','规格','供应商','省份','城市','供货价（元/市斤）','报价口径','运费（元/市斤）','起订量','报价日期','有效至'];
  header=showOrigin?[...base,'来源方式','来源名称','原始链接','审核状态','备注']:[...base,'审核状态','备注'];
  rows=records.map(q=>{const p=product(q.product_id);const core=[p?.category,p?.name,p?.state,p?.spec,q.supplier,q.province,q.city,jin(q.price),bases[q.basis],jin(q.freight),q.min_order,q.quoted_on,q.valid_until];return showOrigin?[...core,q.source==='engine'?'引擎采集':'人工询价',q.source_name,q.source_url,statuses[q.status],q.notes]:[...core,statuses[q.status],q.notes];});
 }
 download('\uFEFF'+[header,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),`肉价通-${fields.type==='leads'?'采集线索':'供货报价'}-${fields.category||'全部品类'}-${dayString()}.csv`);
 dialog.close();toast(`已导出 ${records.length} 条记录`);
}
function exportData() {
 let rows,header;
 if(state.page==='settings' && state.settingsView==='sources') {
  header=['来源','类型','标题','原始标价','地区','原文日期','链接','处理状态'];
  rows=(data.leads||[]).filter(l=>!HANDLED_LEADS.has(l.status)&&(!state.leadKind||l.kind===state.leadKind)&&matchesLeadUse(l)&&matchesLeadCategory(l,state.leadCategory)).map(l=>[l.source_name,sourceKinds[l.kind],l.title,l.price_text,l.region_text,l.published_on,l.url,l.status]);
 } else {
  // 2026-11-28：采购比价并入总览后，导出就是页面上看到的供货明细（当前筛选、全量、不受分页限制），
  // 不再导出已被删掉的「产品参考均价」汇总。
  const showOrigin=admin();
  const base=['品类','产品','状态','规格','供应商','省份','城市','供货价（元/市斤）','报价口径','运费（元/市斤）','起订量','报价日期','有效至'];
  header=showOrigin?[...base,'来源','原始链接','审核状态','备注']:[...base,'审核状态','备注'];
  // 设置页导出全部报价（含历史），总览页只导出当前筛选结果。报价审核下线后不再按状态分表。
  const quotes=state.page==='settings'?data.quotes:comparisonRows();
  rows=quotes.map(q=>{const p=product(q.product_id);const core=[p?.category,p?.name,p?.state,p?.spec,q.supplier,q.province,q.city,jin(q.price),bases[q.basis],jin(q.freight),q.min_order,q.quoted_on,q.valid_until];return showOrigin?[...core,q.source_name,q.source_url,statuses[q.status],q.notes]:[...core,statuses[q.status],safeNotes(q.notes)];});
 }
 download('\uFEFF'+[header,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),`肉价通-${state.page==='overview'?'供货报价':state.page}-${dayString()}.csv`);
 toast('已导出当前筛选范围的数据');
}
let toastTimer;
function toast(message) {const el=document.querySelector('#toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),4500);}
async function execute(fn,button,form) {
 if(busy)return; busy=true;if(button)button.disabled=true;
 // 报错目标是当前表单；没有显式传入时按弹窗 → 访问门 / 设置解锁 / 改进面板的顺序找。
 const target=form||(dialog.open?dialog.querySelector('form'):null)||document.querySelector('#access-form, #login-form, #settings-unlock-form, #improve-form, #team-password-form');
 if(target)clearFormError(target);
 try{await fn();}catch(error){
  if(!target||!reportFormError(target,error))toast(error.message||'操作失败');
 }finally{busy=false;if(button)button.disabled=false;}
}
document.addEventListener('click',event=>{
 // 改进建议面板打开时，点页面空白处收起；点在面板或悬浮球内部不处理。
 const notePanel=document.querySelector('[data-note-panel]');
 if(notePanel&&!notePanel.hidden&&!event.target.closest?.('[data-note-root]'))toggleNotePanel(false);
 let el=event.target.closest('button,a');
 // 统计卡是 div、卡片是 article（参考页整块可点），不在 button/a 里，单独兜一层。
 if(!el){el=event.target.closest?.('[data-rc-quick]')||event.target.closest?.('[data-rc-detail]');if(!el)return;}
 // 「肉价通」与「行情总览」都回到首页默认视图：清掉当前品类 / 规格 / 筛选项。
 // 注意用 !== undefined 判断：空属性值取出来是空串，用真值判断会漏掉。
 if(el.dataset.home !== undefined) {event.preventDefault();goHome();return;}
 // 风格调改：点哪个就全站切哪个，选择只记在本机；重绘一次让卡片的选中态跟上。
 if(el.dataset.skinChoice) {const next=applySkin(el.dataset.skinChoice);render();toast(`已切换到「${skinLabel(next)}」`);return;}
 if(el.dataset.rcPage){state.rcPage=Math.max(1,Number(el.dataset.rcPage)||1);refreshFactoryResults();return;}
 // 食品 / 包材切换：两套品类不通用，必须清掉品类与快捷筛选，关键词与地区保留（同一批人常两边都查）。
 if(el.dataset.rcKind){const next=el.dataset.rcKind==='packaging'?'packaging':'food';
  // 切换食品/包材时清掉城市：另一个类型里往往没有这个市，留着就会筛出 0 条，看着像没数据。
  if(next!==state.rcKind){state.rcKind=next;state.rcCategory='';state.rcQuick='';state.rcCity='';state.rcPage=1;try{localStorage.setItem('hqt-rc-kind',next);}catch{}}
  render();return;}
 if(el.dataset.rcQuick){const q=el.dataset.rcQuick;state.rcQuick=q;state.rcPage=1;
  state.rcRating=q==='grade-a'?'A':'';state.rcOem=q==='oem-yes'?'yes':'';
  render();return;}
 if(el.dataset.rcDetail){const row=(data.factories||[]).find(r=>String(r.id)===String(el.dataset.rcDetail));if(row)resourceDetailDialog(row);return;}
 if(el.dataset.rcClose){document.querySelector('#resource-detail-modal')?.remove();return;}
 if(el.dataset.rcEdit){toast('本站只读：编辑请在「美而美研发平台」的资源中心操作');return;}
 if(el.dataset.rcAction){const act=el.dataset.rcAction;
  if(act==='export'){exportResourceCsv();return;}
  if(act==='template'){downloadResourceTemplate();return;}
  if(act==='reset'){Object.assign(state,{rcQuery:'',rcCategory:'',rcProvince:'',rcCity:'',rcRating:'',rcOem:'',rcQuick:'',rcPage:1});render();return;}
  toast('本站只读：录入、导入与去重请在「美而美研发平台」的资源中心操作');return;}
 if(el.dataset.page) {if(el.dataset.page==='overview'){goHome();return;}location.hash=el.dataset.page;return;}
 if(el.dataset.settingsView) {state.pageNumber=1;location.hash=`settings/${el.dataset.settingsView}`;return;}
 if(el.dataset.category!==undefined){changeValue({category:el.dataset.category,product:''});return;}
 // 1202-01：品类条一格 = 一个品类。点它等于把筛选行的品类切过去（规格回到默认白条）。
 if(el.dataset.cat){changeValue({category:el.dataset.cat,product:''});return;}
 if(el.dataset.pick){const id=el.dataset.pick;state.product=id;state.category=product(id)?.category||'';state.pageNumber=1;rememberAllSpecs(state.category,false);render();return;}
 if(el.dataset.comparable){state.pageNumber=1;render();comparableDialog(el.dataset.comparable);return;}
 if(el.dataset.lead){quickConvertDialog(data.leads.find(l=>l.id===el.dataset.lead));return;}
 if(el.dataset.quickEdit){quoteForm(null,data.leads.find(l=>l.id===el.dataset.quickEdit));return;}
 if(el.dataset.quickConfirm){execute(async()=>{
  const lead=data.leads.find(l=>l.id===el.dataset.quickConfirm);
  if(!lead)throw new Error('线索不存在');
  const q=buildQuickQuote(lead,data.products);
  if(!q.ok)throw new Error(q.reasons.join('；'));
  // 有效期必须由录入人当场填写，系统不再代填默认天数。
  // 有效期由录入人当场选月数（1/2/3 个月），到期日按报价日自动推算。
  const months=Number(document.querySelector('#quick-valid-months')?.value)||0;
  if(!months){document.querySelector('#quick-valid-months')?.focus();throw new Error('请先选择这条报价的有效期（1 / 2 / 3 个月）');}
  const until=addMonths(q.quote.quoted_on,months);
  const quote={...q.quote,valid_until:until,id:crypto.randomUUID()};
  validateQuote(quote,[...data.products,q.product]);
  if(!data.products.some(p=>p.id===q.product.id)){
   if(!admin())throw new Error('首次入库该品类需要管理员添加产品规格');
   data=await store.addProduct(q.product);
  }
  data=await store.saveQuote(quote);dialog.close();render();
  toast(quote.status==='approved'?'已入库；参考均价已更新':'已提交，系统核价中');
 },el);return;}
 if(el.dataset.dismissLead){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.dismissLead(el.dataset.dismissLead);render();toast('已忽略该线索');},el);return;}
 if(el.dataset.undoLead){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.undoLeadQuote(el.dataset.undoLead);render();managedLeadsDialog();toast('已撤销入库，线索回到待处理');},el);return;}
 if(el.dataset.deleteLead){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.deleteLead(el.dataset.deleteLead);render();managedLeadsDialog();toast('线索已移出队列，可在「已处理」恢复');},el);return;}
 if(el.dataset.deleteProduct){
  const pid=el.dataset.deleteProduct;
  const used=(data.quotes||[]).filter(q=>q.product_id===pid&&!q.deleted_at).length;
  if(used){toast(`该规格还有 ${used} 条报价，请先删除这些报价`);return;}
  const p=(data.products||[]).find(x=>x.id===pid);
  if(globalThis.confirm&&!globalThis.confirm(`删除「${p?p.name+' '+p.spec:'该产品'}」？`))return;
  execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.deleteProduct(pid);render();toast('产品已删除');},el);
  return;
 }
 if(el.dataset.restoreLead){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.setLeadStatus(el.dataset.restoreLead,'pending');render();managedLeadsDialog();toast('已重新交给系统，下次采集时会再判定');},el);return;}
 if(el.dataset.catRename){categoryRenameDialog(el.dataset.catRename);return;}
 if(el.dataset.catDelete){categoryDeleteDialog(el.dataset.catDelete);return;}
 if(el.dataset.catDisable){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.toggleCategory(el.dataset.catDisable,true);render();categoryDialog();toast('品类已停用，可在管理里恢复');},el);return;}
 if(el.dataset.catRestore){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.restoreCategory(el.dataset.catRestore);render();categoryDialog();toast('品类已恢复');},el);return;}
 if(el.dataset.catDeleteConfirm){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.deleteCategory(el.dataset.catDeleteConfirm);render();categoryDialog();toast('品类已删除，可在管理里恢复');},el);return;}
 if(el.dataset.leadKind!==undefined){changeValue({leadKind:el.dataset.leadKind});return;}
 if(el.dataset.leadSort!==undefined){
  // 点当前列翻方向；点另一列按其默认方向起步（标题 A→Z、标价低→高）。
  // 「地区 / 发布日期」一列三态循环：日期新→旧 → 日期旧→新 → 地区拼音。
  const col=['title','price','date'].includes(el.dataset.leadSort)?el.dataset.leadSort:'date';
  const [curField,curOrder]=state.leadSort.split('_');
  if(col==='date') changeValue({leadSort:state.leadSort==='date_desc'?'date_asc':state.leadSort==='date_asc'?'region_asc':'date_desc'});
  else changeValue({leadSort:curField===col?`${col}_${curOrder==='asc'?'desc':'asc'}`:`${col}_asc`});
  return;
 }
 if(el.dataset.sortPrice!==undefined){
  // 点一次按从低到高，再点一次翻成从高到低；若当前按日期排，则先切回价格升序。
  if(state.sort==='price')changeValue({sortDir:state.sortDir==='asc'?'desc':'asc'});
  else changeValue({sort:'price',sortDir:'asc'});
  return;
 }
 if(el.dataset.detail){quoteDetail(el.dataset.detail);return;}
 // 1202-06：核对后直接删除（管理员）。先确认一句，避免误点；删除后可恢复，不是物理删除。
 if(el.dataset.deleteQuote){
  const q=data.quotes.find(x=>x.id===el.dataset.deleteQuote);
  if(!q)return;
  const tip=`删除这条报价？\n${productLabel(product(q.product_id))} · ${q.province} · ¥${moneyJin(q.price)}/市斤\n删除后不再出现在行情与均价里；记录仍保留，必要时可恢复。`;
  if(globalThis.confirm&&!globalThis.confirm(tip))return;
  execute(async()=>{data=await store.deleteQuote(el.dataset.deleteQuote,'人工核对后删除');dialog.close();render();toast('报价已删除，不再参与均价');},el);
  return;
 }
 if(el.dataset.edit){quoteForm(data.quotes.find(q=>q.id===el.dataset.edit));return;}
 // 价格口径体检：按原值保留 / 恢复全部。只记本机豁免，不改数据库里的报价。
 if(el.dataset.unitKeep){addUnitExempt(el.dataset.unitKeep);store.refreshUnits();render();toast('这一条按原值保留，不再自动还原');return;}
 if(el.dataset.unitReset){clearUnitExempt();store.refreshUnits();render();toast('已恢复全部自动还原');return;}
 if(el.dataset.pagination){state.pageNumber+=Number(el.dataset.pagination);render();return;}
 if(el.dataset.review){execute(async()=>{if(!admin())throw new Error('需要管理员权限');data=await store.review(el.dataset.id,el.dataset.review);dialog.close();render();toast(el.dataset.review==='approved'?'已确认入库；有效报价将参与均价':el.dataset.review==='pending'?'已退回待确认':'已忽略，报价不参与均价');},el);return;}
 const action=el.dataset.action;
 if(action==='close')dialog.close();
 if(action==='note-toggle'){toggleNotePanel();return;}
 if(action==='note-close'){toggleNotePanel(false);return;}
 if(action==='note-copy'){copyImprovements().catch(error=>toast(error.message));return;}
 if(action==='note-copy-all'){copyArchivedImprovements().catch(error=>toast(error.message));return;}
 // 悬浮球里的「编辑」：到基础设置的改进卡片，逐条就地改正文。落到待处理视图，先看、再改。
 if(action==='note-open-editor'){toggleNotePanel(false);openImproveCard('open');return;}
 // 卡片里单条「编辑」：切到就地编辑态，重新渲染这一块并聚焦输入框，不整页重绘。
 if(action==='note-edit'){
  editingNote=el.dataset.noteId||'';
  const card=document.querySelector('[data-improve-card]');
  if(card)card.open=true;
  refreshImproveCard();
  const area=document.querySelector(`[data-note-edit="${editingNote}"]`);
  if(area){area.focus();area.setSelectionRange?.(area.value.length,area.value.length);}
  return;
 }
 if(action==='note-edit-cancel'){editingNote='';refreshImproveCard();return;}
 if(action==='note-save-edit'){
  const id=el.dataset.noteId;
  const area=document.querySelector(`[data-note-edit="${id}"]`);
  const content=area?area.value:'';
  execute(async()=>{data=await store.updateImprovement(id,content);editingNote='';refreshImproveCard();toast('已保存这条改进');},el);
  return;
 }
 // 单条再复制：只做剪贴板，不动待处理/已处理状态，复制几次都不会把记录挪走。
 if(action==='note-copy-one'){
  const id=el.dataset.noteId;
  const row=[...(data.improvements||[]),...(data.improveHistory||[])].find(item=>item.id===id);
  if(!row){toast('这条记录已不在了，刷新后重试');return;}
  copyText(improvementItemText(row,Number(el.dataset.noteSeq)||1))
   .then(ok=>toast(ok?'已复制这一条':'复制失败，请手动选中文本复制'))
   .catch(()=>toast('复制失败，请手动选中文本复制'));
  return;
 }
 if(action==='note-download'){downloadImprovements().catch(error=>toast(error.message));return;}
 if(action==='note-tab'){state.improveTab=el.dataset.tab==='archived'?'archived':'open';render();const card=document.querySelector('[data-improve-card]');if(card)card.open=true;return;}
 // 悬浮球里的「查历史记录」：直达基础设置的历史视图并展开卡片，不用自己找入口。
 if(action==='note-history'){toggleNotePanel(false);openImproveCard('archived');return;}
 if(action==='note-query-clear'){state.improveQuery={keyword:'',module:'',month:''};refreshImproveCard();return;}
 // 本机兜底记录补传：表刚建好、或当时断网没写进云端时，一条条补上去。
 if(action==='note-sync'){execute(async()=>{data=await store.syncLocalImprovements();render();const card=document.querySelector('[data-improve-card]');if(card)card.open=true;toast('本机记录已上传到云端，其它设备刷新后就能看到');},el);return;}
 if(action==='add')quoteForm();
 if(action==='add-product')productForm();
 // 一键补齐「品类 × 部位」的标准产品线。只新建缺的，已存在同名规格跳过，不覆盖、不删除。
 if(action==='seed-specs')seedStandardSpecs();
 if(action==='managed-leads')managedLeadsDialog();
 if(action==='manage-categories')categoryDialog();
 if(action==='import-backup')document.querySelector('#import-backup-file')?.click();
 if(action==='export'){
  if(state.page==='settings')execute(async()=>{data=await store.loadLeads();exportForm();},el);
  else exportData();
 }
 if(action==='backup')execute(async()=>{
  data=await store.loadLeads();
  data=await store.loadFactories();
  download(store.backup(),`肉价通-完整备份-${dayString()}.json`,'application/json');
 },el);
 if(action==='retry-data')execute(async()=>{await loadCurrentPageData({force:true});},el);
 if(action==='lock-access')execute(async()=>{settingsAccess.lock();accessGate.lock();if(store.cloud)await store.logout();dialog.close();accessPage();toast('已退出访问，需重新输入密码');},el);
 if(action==='reset-filters')changeValue({category:'',product:'',province:'',source:'',search:'',basis:'factory',days:0,sort:'price',sortDir:'asc'});
 // 展开 / 收起参数区：只替换参数容器本身，走势图与报价表不重画，避免白闪；
 // 顶栏的按钮要整体替换，否则展开态、徽标数字、title 都停在旧值上。
 if(action==='toggle-filters'){
  state.filtersOpen=!state.filtersOpen;
  const root=document.querySelector('#market-toolbar-root');
  if(root) root.innerHTML=marketToolbar();
  const box=document.querySelector('.top-actions-main');
  if(box) box.outerHTML=overviewActions();
  // 手机端「筛选」在屏幕底部的固定栏里，展开的参数区在页面最上方；不滚过去等于点了没反应（2026-11-30 需求 07）。
  // matchMedia / scrollIntoView 都先探测：测试用的假 DOM 没有这两个方法，不能因此把点击弄挂。
  const narrow = typeof window.matchMedia === 'function' && window.matchMedia('(max-width:760px)').matches;
  const bar = narrow ? document.querySelector('#market-filters') : null;
  if(state.filtersOpen && bar && typeof bar.scrollIntoView === 'function') bar.scrollIntoView({block:'center',behavior:'smooth'});
  return;
 }
 if(action==='refresh')execute(async()=>{data=await store.reload();render();toast('记录已刷新');},el);
 if(action==='logout')execute(async()=>{settingsAccess.lock();await store.logout();loginPage();},el);
 // 员工账号管理（2026-11-30）：新增 / 改授权 / 重置密码 / 停用启用，全部走 account-admin 云函数，
 // 前端只提交意图，角色与权限由服务端复核，不信任浏览器。
 if(action==='staff-new')staffForm('');
 if(action==='staff-edit')staffForm(el.dataset.id);
 if(action==='staff-reset')staffResetForm(el.dataset.id);
 if(action==='staff-password')changePasswordForm();
 if(action==='staff-toggle')execute(async()=>{
  if(!admin())throw new Error('需要管理员权限');
  const member=(data.members||[]).find(m=>m.id===el.dataset.id);
  if(!member)throw new Error('账号不存在，请刷新后重试');
  const result=await store.accountAction('set_active',{id:member.id,active:member.active===false});
  data=await store.reload();render();toast(result?.message||'账号状态已更新');
 },el);
});
document.addEventListener('change',event=>{
 if(event.target.id==='import-backup-file'){
  const file=event.target.files?.[0];if(!file)return;
  execute(async()=>{
   const text=await file.text();
   const tip=store.cloud?'导入会把本机备份合并进共享数据库，不会覆盖云端已有记录。确定继续？':'导入将覆盖此设备当前的产品、报价与设置，确定继续？';
   if(globalThis.confirm&&!globalThis.confirm(tip))return;
   data=await store.importBackup(text);render();toast(store.lastImportMessage||'备份已导入，数据已更新');
  });
  event.target.value='';return;
 }
 const rcField=event.target.dataset.rcFilter;
 if(rcField){
  const value=event.target.value;
  state.rcPage=1;state.rcQuick='';
  if(rcField==='category')state.rcCategory=value;
  else if(rcField==='province'){state.rcProvince=value;state.rcCity='';render();return;}
  else if(rcField==='city')state.rcCity=value;
  else if(rcField==='rating')state.rcRating=value;
  else if(rcField==='oem')state.rcOem=value;
  refreshFactoryResults();return;
 }
 const filter=event.target.dataset.filter;
 if(filter==='leadCategory'){state.leadKind='';state.page='settings';state.settingsView='sources';location.hash='settings';}
 if(filter==='leadUse'){changeValue({leadUse:event.target.value});return;}
 if(filter==='sort'){changeValue({sort:event.target.value,sortDir:event.target.value==='date'?'desc':'asc'});return;}
 if(filter)changeValue(filter==='category'?{category:event.target.value,product:''}:{[filter]:['days','leadRange'].includes(filter)?Number(event.target.value):event.target.value});
});
let searchTimer;
let factorySearchTimer;
// 历史查询只重绘结果区：整页 render 会让正在打字的输入框失焦，连打两个字都做不到。
function applyImproveQuery(event){
 const field=event.target?.dataset?.improveQuery;
 if(!field)return false;
 state.improveQuery[field]=event.target.value;
 const box=document.querySelector('[data-improve-results]');
 if(box){
  const source=state.improveTab==='archived'?(data.improveHistory||[]):(data.improvements||[]);
  box.innerHTML=improveResultsHtml(source,state.improveTab);
 }
 return true;
}
document.addEventListener('input',event=>{
 if(applyImproveQuery(event))return;
 // 工厂搜索：防抖 250ms、只换结果区，并保持光标位置，连续打字不会被打断。
 if(event.target.id==='resource-search'){
  const value=event.target.value;
  clearTimeout(factorySearchTimer);
  factorySearchTimer=setTimeout(()=>{state.rcQuery=value;state.rcPage=1;state.rcQuick='';refreshFactoryResults();},220);
  return;
 }
 if(event.target.id==='search'){const value=event.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.search=value;state.pageNumber=1;render();const input=document.querySelector('#search');input.focus();input.setSelectionRange(value.length,value.length);},250);}
});
document.addEventListener('change',applyImproveQuery);
// 改进建议面板：Ctrl / ⌘ + Enter 直接提交，Esc 收起，省得鼠标在右下角来回跑。
document.addEventListener('keydown',event=>{
 const panel=document.querySelector('[data-note-panel]');
 if(!panel||panel.hidden)return;
 if(event.key==='Escape'){toggleNotePanel(false);return;}
 if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();event.target?.closest?.('form')?.requestSubmit?.();}
});
document.addEventListener('submit',event=>{
 const form=event.target;event.preventDefault(); const fields=Object.fromEntries(new FormData(form));
 execute(async()=>{
  if(form.id==='access-form') {
   const password = fields.password;
   fields.password = '';
   form.reset();
   if(!await accessGate.unlock(password)) throw fieldError('password','密码不正确，请重新输入');
   await boot();
  }
  if(form.id==='settings-unlock-form') {
   const password = fields.password;
   fields.password = '';
   form.reset();
   if(!await settingsAccess.unlock(password)) throw fieldError('password','密码不正确，请重新输入');
   render();
   void loadCurrentPageData();
  }
  if(form.id==='improve-form') {
   if(!admin())throw new Error('只有管理员可以记录改进建议');
   const content=String(fields.content||'').trim();
   if(!content)throw fieldError('content','请先写下要改的内容');
   const spot=improveTarget();
   data=await store.addImprovement({...spot,content});
   form.reset();
   toggleNotePanel(false);
   render();
   toast(!store.cloud
     ? '已记在这台设备的浏览器里（当前是本机模式，不会同步到电脑）'
     : store.improveOffline
       ? '已保存在这台设备，暂未同步到云端；请在悬浮球里点「上传本机记录」'
       : `已记入「${spot.module}」，可在系统设置 → 基础设置里复制汇总`);
  }
  if(form.id==='export-form')exportSelected(fields);
  if(form.id==='quote-form') {
   const old=data.quotes.find(q=>q.id===form.dataset.id);
   let customProduct;
   if(fields.product_id==='__new__'){
    if(!admin())throw new Error('新增产品需要管理员授权');
    const draft={category:(fields.custom_category||'').trim(),name:(fields.custom_name||'').trim(),state:fields.custom_state,spec:(fields.custom_spec||'').trim()};
    if(!draft.category||!draft.name||!draft.state||!draft.spec)throw fieldError('custom_category','请完整填写自定义品类、产品名称、状态和规格');
    customProduct=data.products.find(p=>Object.keys(draft).every(k=>p[k]===draft[k]))||{id:crypto.randomUUID(),...draft};
    fields.product_id=customProduct.id;
   }
   for(const key of Object.keys(fields))if(key.startsWith('custom_'))delete fields[key];
   if(old&&!admin())throw new Error('只有管理员可以编辑已提交的报价');
   // 1202-01：录入时几千这种量级几乎都是把「元/吨」当成了斤价或公斤价。
   // 不静默改写数字（写错比报错更难查），直接算出换算结果，让人把单位选对。
   const perJin=normalizePrice(fields.price,fields.unit)/2;
   if(perJin>=500)throw fieldError('price',`折合 ${money(perJin)} 元/市斤，明显偏高：这个数更像整吨价，按吨折算是 ${money(normalizePrice(fields.price,'ton')/2)} 元/市斤。请把计价单位改成「元/吨」，或核对数字。`);
   // 运费可按斤或吨录入，入库前统一折算成元/kg（库内口径），展示再折成元/市斤。
   const freight=normalizeFreight(fields.freight,fields.freight_unit);
   // 有效期按整月推算：到期日 = 报价日 + 1/2/3 个月；「保持原到期日」沿用旧值。
   const validUntil=fields.valid_months==='keep'?(old?.valid_until||''):addMonths(fields.quoted_on,Number(fields.valid_months)||1);
   if(!validUntil)throw fieldError('valid_months','请选择这条报价的有效期');
   const phone=String(fields.contact_mobile||'').replace(/[\s-]/g,'');
   if(phone&&!/^(?:\+86)?1[3-9]\d{9}$/.test(phone))throw fieldError('contact_mobile','请填写有效的手机号码');
   delete fields.contact_mobile;
   fields.notes=[withoutQuoteMobile(fields.notes),phone?'联系手机：'+phone:''].filter(Boolean).join('\n');
   const quote={...old,...fields,valid_until:validUntil,id:old?.id||crypto.randomUUID(),price:normalizePrice(fields.price,fields.unit),freight,supplier:fields.supplier.trim(),// 2026-12-02（1202-03）：管理员保存即入库；其他人提交后由系统核价（pending 只是过场状态）。
    status:admin()?'approved':'pending',created_at:old?.created_at||new Date().toISOString()};
   delete quote.unit;
   delete quote.freight_unit;
   delete quote.valid_months;
   if(form.dataset.leadId)quote.collection_item_id=form.dataset.leadId;
   validateQuote(quote,customProduct?[...data.products,customProduct]:data.products);
   if(customProduct&&!data.products.some(p=>p.id===customProduct.id))data=await store.addProduct(customProduct);
   data=await store.saveQuote(quote);dialog.close();render();toast(quote.status==='approved'?'报价已入库，参考均价已更新':'已提交，系统核价中');
  }
  if(form.id==='category-rename-form') {
   if(!admin())throw new Error('需要管理员权限');
   data=await store.renameCategory(form.dataset.from,fields.name);
   render();categoryDialog();toast('品类名称已修改');
  }
  if(form.id==='product-form') {
   if(!admin())throw new Error('需要管理员权限');
   const raw=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.trim()]));
   const category=raw.category||'';
   const part=raw.part||DEFAULT_PART;
   if(!category||!raw.state)throw fieldError('category','请选择品类与鲜冻状态');
   // 名称留空按「白条 + 品类 / 品类 + 部位」生成；规格留空就用部位本身。
   // 整只统一写「白条整只」，与自动入库保持同一口径——含「待核实」的规格不计入均价。
   const name=raw.name||(part===DEFAULT_PART?`白条${category}`:`${category}${part}`);
   const extra=raw.spec||'';
   const spec=part===DEFAULT_PART?`白条整只${extra?' · '+extra:''}`:`${part}${extra?' · '+extra:''}`;
   const p={id:crypto.randomUUID(),category,name,state:raw.state,spec};
   if(data.products.some(x=>['category','name','state','spec'].every(k=>x[k]===p[k])))throw new Error('相同规格已存在');
   data=await store.addProduct(p);dialog.close();render();toast('产品规格已添加');
  }
  if(form.id==='login-form') {const result=await store.login(fields.password);if(result){data=result;render();}}
  // 员工账号：新增与改授权走同一个表单，后端 Edge Function 会按角色归一化权限位。
  if(form.id==='staff-form') {
   if(!admin())throw new Error('需要管理员权限');
   const id=form.dataset.id||'';
   const current=(data.members||[]).find(m=>m.id===id);
   const role=fields.role||current?.role;
   if(!role)throw fieldError('role','请选择员工角色');
   const display_name=String(fields.display_name||'').trim();
   if(!display_name)throw fieldError('display_name','请填写员工姓名');
   const permissions={};
   for(const key of Object.keys(permissionNames))permissions[key]=form.querySelector(`[name="${key}"]`)?.checked===true;
   if(id) {
    const result=await store.accountAction('update_member',{id,display_name,role,...permissions});
    data=await store.reload();dialog.close();render();toast(result?.message||'授权已保存');
   } else {
    const email=String(fields.email||'').trim();
    if(!email)throw fieldError('email','请填写登录邮箱');
    if(String(fields.password||'').length<12)throw fieldError('password','初始密码至少 12 位');
    const result=await store.accountAction('create',{email,password:fields.password,display_name,role,...permissions});
    data=await store.reload();dialog.close();render();toast(result?.message||'员工账号已创建');
   }
  }
  if(form.id==='staff-reset-form') {
   if(!admin())throw new Error('需要管理员权限');
   if(String(fields.password||'').length<12)throw fieldError('password','临时密码至少 12 位');
   const result=await store.accountAction('reset_password',{id:form.dataset.id,password:fields.password});
   dialog.close();toast(result?.message||'密码已重置');
  }
  if(form.id==='staff-password-form') {
   if(String(fields.password||'')!==String(fields.confirmation||''))throw fieldError('confirmation','两次输入的新密码不一致');
   const result=await store.accountAction('change_password',{current_password:fields.current_password||'',password:fields.password||''});
   // 后端改密会作废旧会话，这里主动退回登录页，别让用户对着已失效的界面继续点。
   settingsAccess.lock();await store.logout();loginPage();toast(result?.message||'密码已修改，请用新密码登录');
  }
 },form.querySelector('[type=submit]'),form);
});
function loginPage(error='') {app.innerHTML=`<main class="login"><img src="./logo-mark.png" width="40" height="40" alt="肉价通"><h1>验证数据库口令</h1><p>首次在这台设备打开，或登录状态已过期。<br>口令由你自己保管，网页不保存、不缓存。</p><form id="login-form"><p class="form-error" id="login-error" role="alert">${esc(error)}</p><div class="field"><label for="password">数据库口令</label><input id="password" name="password" type="password" autocomplete="current-password" required autofocus${error?' aria-invalid="true" aria-describedby="login-error"':''}></div><button class="btn primary" type="submit">验证并进入</button></form><small class="access-tip">验证通过后本设备会记住登录状态，之后只输访问密码即可。</small><p class="net-hint" hidden></p></main>`;
 // 静默探一次数据库是否可达：手机网络连不上 supabase.co 时，
 // 以前只能反复试密码，看不出是网络问题。这里直接说清楚。
 setTimeout(async()=>{try{if(typeof window==='undefined')return;const hint=app.querySelector?.('.net-hint');if(!hint)return;if(await probeCloud()==='fail'){hint.hidden=false;hint.textContent='当前网络连不到云端数据库（supabase.co）。这不是口令问题——请切换 Wi-Fi 或移动网络后重试。';}}catch{}},80);}
// 全站访问门：未解锁前不加载任何数据，报价与线索不进入内存和页面。
function accessPage(error='') {
 app.innerHTML=`<main class="login access"><img src="./logo-mark.png" width="40" height="40" alt="肉价通"><h1>肉价通</h1><p>内部采购参考站，请输入访问密码。</p><form id="access-form"><p class="form-error" id="access-error" role="alert">${esc(error)}</p><div class="field"><label for="access-password">访问密码</label><input id="access-password" name="password" type="password" autocomplete="current-password" required maxlength="256" placeholder="请输入访问密码" autofocus${error?' aria-invalid="true" aria-describedby="access-error"':''}></div><button class="btn primary" type="submit">进入</button></form><small class="access-tip">仅在本设备记住访问状态，清除浏览器数据后需重新输入。</small></main>`;
 document.querySelector('#access-password')?.focus();
}
async function boot() {
 // 入库等写操作先把结果落到内存立即显示，后台再静默同步一次；同步完成时只重绘列表，不动已打开的弹窗。
 store.onRefresh=next=>{data=next;render();};
 try {const result=await store.init();if(result){data=result;render();focusOldAccountLink();void loadCurrentPageData();}else loginPage();}
 catch(error) {
  if(store.cloud)loginPage(error.message);
  else app.innerHTML=`<div class="error-panel"><h1>暂时无法读取数据</h1><p>${esc(error.message)}</p><button class="btn" onclick="location.reload()">重新打开</button></div>`;
 }
}
// 改进建议的跨设备刷新（2026-11-30）：手机刚记的条目，电脑这边切回窗口或点进基础设置时要能看到。
// 只换这一块卡片，不整页重绘——否则折叠状态、筛选条件和滚动位置都会被重置。
// 从悬浮球跳进基础设置的改进卡片：切到指定视图、展开卡片、滚到视野并聚焦查询框。
// 「查历史记录」落到已处理，「编辑」落到待处理，两条入口共用这一套跳转。
function openImproveCard(tab){
 state.improveTab=tab==='archived'?'archived':'open';
 state.settingsView='general';state.page='settings';
 render();
 if(location.hash.replace(/^#/,'')!=='settings/general')location.hash='settings/general';
 setTimeout(()=>{
  const card=document.querySelector('[data-improve-card]');
  if(!card)return;
  card.open=true;
  if(typeof card.scrollIntoView==='function')card.scrollIntoView({behavior:'smooth',block:'start'});
  card.querySelector('[data-improve-query="keyword"]')?.focus();
 },60);
}
function refreshImproveCard(){
 const el=document.querySelector('[data-improve-card]');
 if(!el)return;
 const open=el.open;
 el.outerHTML=improveCard();
 const next=document.querySelector('[data-improve-card]');
 if(next)next.open=open;
}
async function syncImprovementsOnce(){
 if(!store.cloud||!admin()||state.page!=='settings'||state.settingsView!=='general')return;
 try{data=await store.reloadImprovements();refreshImproveCard();}catch{}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncImprovementsOnce();});
// 旧链接 #settings/account（账户曾单独占一个栏目）现在落到基础设置：
// 除了切页，还要把那组折叠卡展开、滚到视野中间，否则用户会以为账号没了。
function focusOldAccountLink(){
 if(location.hash !== '#settings/account') return;
 const el=document.querySelector('[data-account-fold]');
 if(!el) return;
 el.open=true;
 if(typeof el.scrollIntoView==='function') el.scrollIntoView({block:'center'});
}
// 1202-01：手机上双指放大后，只要开始单指滑动就恢复原始比例，方便一眼看全整页。
// 做法是把 viewport 临时改成 maximum-scale=1 再还原，浏览器会重新适配并归位；
// 只在「已放大 + 单指移动」时触发——双指缩放时触点有 2 个，不会被这个逻辑打断。
// 桌面、以及不支持 visualViewport 的浏览器直接跳过，不影响正常滚动。
function installZoomReset(){
 const vv=window.visualViewport;
 const meta=document.querySelector('meta[name="viewport"]');
 if(!vv||!meta) return;
 const base=meta.getAttribute('content')||'width=device-width, initial-scale=1';
 let busy=false;
 const reset=(tries=0)=>{
  if(busy||vv.scale<=1.01) return;
  busy=true;
  meta.setAttribute('content',`${base}, maximum-scale=1`);
  setTimeout(()=>{
   meta.setAttribute('content',base);
   busy=false;
   // 少数浏览器不会立刻归位，再补一次就够；不做循环重试，免得跟手势打架。
   if(vv.scale>1.01&&tries<1) reset(tries+1);
  },120);
 };
 document.addEventListener('touchmove',event=>{if(event.touches.length===1) reset();},{passive:true});
}

async function loadCurrentPageData({force=false}={}){
 if(!store.cloud||!store.role)return data;
 const needLeads=state.page==='settings'&&settingsAccess.isUnlocked()&&state.settingsView==='sources'&&(force||!data.leadsLoaded);
 const needFactories=state.page==='resources'&&(force||!data.factoriesLoaded);
 if(!needLeads&&!needFactories)return data;
 render();
 if(needLeads){
  data=await store.loadLeads({force});
  render();
  if(data.leadsLoaded)setTimeout(autoImportLeads,0);
 }
 if(needFactories){
  data=await store.loadFactories({force});
  render();
 }
 return data;
}
window.addEventListener('hashchange',()=>{readRoute();if(store.role){render();syncImprovementsOnce();focusOldAccountLink();void loadCurrentPageData();}});
installZoomReset();
if(accessGate.isUnlocked())await boot();else accessPage();
