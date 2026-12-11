import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 全站按钮公共组件层（2026-12-11）：样式只写在这一处，业务模板只复用类名。
const css = await readFile(new URL('../src/buttons.css', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');

test('按钮 token：系统蓝主按钮、浅灰次级、浅蓝胶囊、胶囊圆角与按下缩放', () => {
  assert.match(css, /--btn-primary-bg:#007AFF/);
  assert.match(css, /--btn-primary-hover:#0071E3/);
  assert.match(css, /--btn-secondary-bg:rgba\(118,118,128,\.12\)/);
  assert.match(css, /--btn-secondary-hover:rgba\(118,118,128,\.18\)/);
  assert.match(css, /--btn-secondary-text:#1D1D1F/);
  assert.match(css, /--btn-tint-bg:rgba\(0,122,255,\.12\)/);
  assert.match(css, /--btn-tint-text:#007AFF/);
  assert.match(css, /--btn-radius:999px/);
  assert.match(css, /--btn-radius-pill:999px/);
  assert.match(css, /--btn-press-scale:\.95/);
  // Apple 字体栈 + 抗锯齿
  assert.match(css, /--btn-font:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Helvetica Neue",sans-serif/);
  assert.match(css, /-webkit-font-smoothing:antialiased/);
});

test('按钮组件：主 / 次级 / 胶囊 / 危险各有一套，且主按钮带顶部微高光', () => {
  assert.match(css, /\.btn\{/);
  assert.match(css, /\.btn\.primary\{/);
  assert.match(css, /inset 0 \.5px 0 rgba\(255,255,255,\.25\)/);
  assert.match(css, /\.btn:active\{transform:scale\(var\(--btn-press-scale\)\)\}/);
  assert.match(css, /\.btn\.small\{/);
  assert.match(css, /\.btn\.danger\{/);
  assert.match(css, /\.text-btn\{/);
  assert.match(css, /\.text-btn\.danger\{/);
  assert.match(css, /\.row-action\{/);
  assert.match(css, /\.segmented button\.active\{/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
});

test('抽离到位：按钮基础外观只写在 buttons.css，styles.css 不再重复定义', () => {
  // 旧的基础 .btn 视觉块已移除，样式来源唯一。
  assert.doesNotMatch(styles, /\.btn\{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px/);
  assert.doesNotMatch(styles, /(^|[};])\.btn\.primary\{background:var\(--green\)/);
  // 仍保留的是上下文尺寸（工具栏、分页、顶栏等），不是基础颜色与圆角。
  assert.match(styles, /\.market-filters \.btn/);
});

test('对齐预览稿：主导航是所有皮肤通用的底部悬浮胶囊', () => {
  assert.match(styles, /\.topbar-center\{\s*position:fixed;left:50%/, '导航固定在屏幕底部正中');
  assert.match(styles, /\.topbar-center\{[^}]*border-radius:999px/, '胶囊外形');
  assert.match(styles, /\.topbar-center\{[^}]*backdrop-filter/, '毛玻璃');
  assert.match(styles, /\.topbar-center \.nav button\.active\{background:var\(--dock-active-bg\)/, '当前页签用各皮肤强调色填充');
  assert.match(styles, /data-page="resources"\]\{--dock-icon:var\(--ios-icon-grid\)\}/, '资源中心有自己的图标');
  // 顶栏不能留 backdrop-filter / transform：那会成为固定定位的包含块，胶囊会跑回页面顶部。
  assert.match(styles, /html\[data-skin="apple"\] \.topbar\{[^}]*backdrop-filter:none/, '顶栏关闭毛玻璃');
});

test('index.html 把 buttons.css 放在其它样式之后，作为按钮视觉的最终口径', () => {
  const buttonsAt = html.indexOf('./src/buttons.css');
  assert.ok(buttonsAt > 0, '应加载公共按钮样式');
  for (const file of ['./src/styles.css', './src/settings.css', './src/resource-center.css']) {
    assert.ok(html.indexOf(file) >= 0, `应加载 ${file}`);
    assert.ok(html.indexOf(file) < buttonsAt, `${file} 必须在 buttons.css 之前`);
  }
});
