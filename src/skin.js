// 全站风格（皮肤）切换：只影响外观，不改路由、数据、权限与任何业务逻辑。
//
// 四种：
//   apple     —— 默认，APPLE 风（浅灰画布 + 白色圆角分组卡 + 系统蓝）
//   warm      —— 暖纸食艺，Editorial Warmth（暖纸画布 + 白卡 + 陶土棕 / 鼠尾草绿）
//   clinical  —— 现代清爽，Clinical Slate（冷雾画布 + 白卡 + 石板蓝）
//   precision —— 极简精密，Precision & Density（近白画布 + 发丝线 + 松绿强调）
// 2026-12-11：原「默认 · 松绿行情」已下线，APPLE 风接替成为默认。
//
// 选择记在本机 localStorage：风格是「这台设备看着顺眼」的偏好，
// 不该因为换个人登录就被改掉，也不必占用云端表结构。
// 首屏在 index.html 的内联脚本里先落 data-skin，避免刷新时先闪一下默认色再跳成目标色。

export const SKINS = ['apple', 'warm', 'clinical', 'precision'];
export const DEFAULT_SKIN = 'apple';
export const SKIN_LABELS = { apple: 'APPLE 风', warm: '暖纸食艺', clinical: '现代清爽', precision: '极简精密' };
// 手机地址栏配色：与各自画布底色一致，切换时不跳色。
const THEME_COLORS = { apple: '#f2f2f7', warm: '#fbf9f5', clinical: '#f4f6f9', precision: '#fafafa' };
// 与 index.html 内联脚本里的键名必须一致，改一处要同步另一处。
export const SKIN_KEY = 'rjt-skin';

export function readSkin(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem(SKIN_KEY);
    return SKINS.includes(saved) ? saved : DEFAULT_SKIN;
  } catch {
    return DEFAULT_SKIN;
  }
}

// 写入成功即返回最终生效的风格；任何一步失败都不抛错——风格切不了不该阻断使用。
export function applySkin(skin, { storage = globalThis.localStorage, root = globalThis.document?.documentElement } = {}) {
  const next = SKINS.includes(skin) ? skin : DEFAULT_SKIN;
  try { if (root?.dataset) root.dataset.skin = next; } catch { /* 无 DOM（测试桩）时跳过 */ }
  try { storage?.setItem(SKIN_KEY, next); } catch { /* 隐私模式下写不进也不影响本次浏览 */ }
  try {
    // 手机地址栏配色跟着走：暖纸用纸底、APPLE 用浅灰、默认用深松绿。
    const meta = globalThis.document?.querySelector?.('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[next] || THEME_COLORS[DEFAULT_SKIN]);
  } catch { /* 同上 */ }
  return next;
}

export const skinLabel = skin => SKIN_LABELS[skin] || SKIN_LABELS[DEFAULT_SKIN];

// 「系统设置 › 基础设置」里的风格卡：两个预览块，点哪个全站切哪个。
export function skinTiles(active) {
  const tile = (value, title, desc, thumb) => `<button type="button" class="skin-option${value === active ? ' active' : ''}" data-skin-choice="${value}" aria-pressed="${value === active}"><span class="skin-thumb ${thumb}" aria-hidden="true"><i></i><i></i><i></i></span><span class="skin-meta"><strong>${title}</strong><small>${desc}</small></span><span class="skin-check" aria-hidden="true"></span></button>`;
  return `<div class="skin-options">${tile('apple', 'APPLE 风', 'iOS 设置页 · 系统蓝 · 默认', 'thumb-apple')}${tile('warm', '暖纸食艺', '暖纸画布 · 陶土棕 / 鼠尾草绿', 'thumb-warm')}${tile('clinical', '现代清爽', '冷雾画布 · 石板蓝', 'thumb-clinical')}${tile('precision', '极简精密', '近白画布 · 发丝线 · 松绿', 'thumb-precision')}</div>`;
}
