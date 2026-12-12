# AGENTS.md · 肉价通（JYE，项目目录已改名为「肉价通」）

**任何 AI（Codex / Cursor / Claude Code / Copilot / 其他）接手本仓库前，先读完本文件。**
这里只写「必须知道、做错就出事」的规矩。操作细节见文末文档索引。

> **接手第一站**：`D:\YPSP【2026】\【云端网站】\01-肉价通\AI接管说明书\网站情况说明-给接管AI.md`（一页全貌：页面 / 数据来源 / 数据库对象 / 发布 / 边界）；
> **要动手时**再查同目录 `AI接管说明书.md`（细节权威）。
> `AI接管说明书.md` 是按 2026-12-12 实测状态写的自包含手册，含**发布前必须核对的阻断点与凭据清单**（第 2、4 节）。
> 本文与它冲突时，以说明书为准。

---

## 1. 这是什么

食品采购行情网站：把公开的肉禽行情与供货线索采集进来，折算成统一口径的参考均价，供采购决策参考。

| 项 | 值 |
|---|---|
| 线上 | https://bbroot01.bbroot.com （GitHub Pages + 自定义域名） |
| 仓库 | https://github.com/taojin1174-cyber/JYE · 主分支 `main` |
| 前端 | 原生 HTML + CSS + ES Module，**无框架、无打包器**，`src/` 直接跑 |
| 后端 | 无自建后端。数据全在 Supabase，前端直连 REST |
| 采集 | GitHub Actions 定时跑 `scripts/discovery.mjs`，写回 Supabase |
| 运行时 | Node **≥ 22**（`package.json` 已声明 `engines`） |
| 数据库 | Supabase 项目 `gquwwbdvljelvlaovyih`：8 张业务表 + 7 张工厂资源表（`factory_resources`、`collect_*`） |
| 测试基线 | **264 项**，`npm test` 应 `# pass 264 / # fail 0`；采集器另有 `npm run factory:test`（**29 项**）。历史坑：2026-12-10 曾因 `tests/fixtures/leads.json` 写死日期、超出默认「近 30 天」窗口而 8 项失败、阻断部署；现已改为「今天 − N 天」相对日期，**新写日期类测试同样禁止写死** |
| 站点密码 | 明文不存在任何文件里，只有 PBKDF2 校验值在 `src/access-lock.js`、`src/settings-lock.js` |

⚠️ **本仓库是公开仓库**。任何密钥、客户信息、供应商联系方式都不得写进任何被 git 跟踪的文件。

### 1.1 观物研创（2026-12-12 已并入本仓库）

选品参谋的 Python 代码、配置、测试与文档在 `guanwu/`；原 `E:\W工作区\观物研创` 已并入这里，不要再往那边跑。**`guanwu/` 含选品权重与成本口径，本公开仓库不收录（根 `.gitignore` 已忽略），只保留在本机与私有仓库 `guanwu-lab`。**

| 要做什么 | 命令 / 位置 |
|---|---|
| 肉价通站内「观物研创」页 | `npm run guanwu:sync` → 生成 `src/guanwu-data.js` |
| 重新推演一期 | `npm run guanwu:run`（需 Python 依赖，产物在 `guanwu/output/dashboard/`） |
| 独立站点预览 / 发布 | `npm run guanwu:site` → `guanwu/output/site/`，手动上传 WorkBuddy |
| 第三方采集底座 | 不入库，按 `guanwu/scripts/setup_vendor.bat` 重建 |

`guanwu/output/` 与 `guanwu/data/raw/` 按 `guanwu/.gitignore` 不入库；小红书登录态只存在本机采集环境，网页不保存账号密码。

---

## 2. 开工三步（每次会话都做）

```bash
cd <仓库目录>
npm run check                 # 自检：Node 版本 / 依赖 / .env / 落后远程 / 未提交改动
git pull --rebase origin main # 先拉，确保和线上一致
npm ci                        # 首次或依赖变动时
npm test                      # 基线：264 项，应 0 失败
```

`npm run check` 换电脑时尤其重要：它会直接告出「落后远程几个提交」「有未提交文件」「缺 .env 哪个键」，比人工 `git status` 更不容易漏。网络差时用 `npm run check -- --no-fetch`。

测试数字对不上 → 代码不是最新，先 pull，别急着改。

---

## 3. 文件地图

| 要改什么 | 文件 |
|---|---|
| 页面结构、表格、卡片、弹窗、路由 | `src/app.js`（三个页面全在这一个文件） |
| 样式、配色、间距、响应式 | `src/styles.css`、`src/settings.css` |
| 数据读写、登录、Supabase 交互 | `src/store.js` |
| **价格折算、均价口径、有效期判断** | `src/core.js`（改动前务必读第 4 节） |
| **报价核价规则（系统审核）** | `src/review-rules.js`（页面 / 采集 / 历史清理三处共用） |
| 线索一键入库的字段组装 | `src/lead-quick.js` |
| 改进建议（右下角悬浮球 / 基础设置汇总卡） | `src/improve-note.js`（版块识别与汇总文字）+ `src/app.js` |
| 全站访问门 / 数据设置门 | `src/access-lock.js`、`src/settings-lock.js` |
| 采集哪些站、怎么解析 | `collector/web-sources.json` + `scripts/discovery.mjs` |
| 数据库地址与**公开**密钥 | `config.js` |
| 自动发布 | `.github/workflows/pages.yml` |
| 定时采集 | `.github/workflows/discover.yml` |
| **工厂资源（资源中心）** | 页面 `src/app.js` 的 `resources()` + `src/factory-view.js`；采集 `automation/factory-collector/`；入库 `scripts/factory-ingest.mjs`；补齐 `scripts/factory-enrich.mjs` |
| 工厂库建表 | `supabase/migrations/20261202_factory_resources.sql`（字段与 factory-collector 任务书一致，不改名） |
| 工厂采集定时 | `.github/workflows/factory-collect.yml`（每天北京 03:30）、`factory-enrich.yml`（周日 04:10） |
| 构建与发布自检 | `scripts/build.mjs` |
| 测试 | `tests/*.test.mjs` |

> **改进建议（2026-11-30）**：管理员在页面右下角随手记，汇总在「数据设置 · 基础设置」一张折叠卡里，复制后归档（`status='archived'`，不真删）。
> 需要 Supabase 表 `public.improvements`，见 `supabase/migrations/20261130_improvements.sql`；**没建表也不会报错**，前端自动落到本机 `hqt-improve-v1` 并在卡片上注明「只保存在这台设备」。

---

## 4. 数据口径硬约束（最容易改错）

这几条是业务命门，改坏了页面不会报错，但数字全错：

1. **一律折算成元/kg 再比较**。`元/斤`×2、`元/吨`÷1000；`元/只`、`元/羽`、`元/箱` **不可比**，返回 `null`，界面沉底或另列。
2. **不同规格绝不合并成一个均价**。重量、部位、等级不同就是不同规格，只允许同规格内部纵向比较。界面要能把"不可横向相减"说清楚。
3. **同比固定窗口，只移动截止日**。当前 / 7 日前 / 30 日前 / 90 日前，每列都是「截至该日、最近 7 天」的均价，窗口长度不变。不许拿 7 天窗口去比 30 天窗口。
4. **过期报价不参与均价，但不删数据**。有效判断是 `quoted_on <= 今天 <= valid_until`。
5. **市场行情价 ≠ 供货价**，两类分开统计，不能混算。
6. **样本 < 5 条或覆盖 < 3 省** 要标注「样本较少」。
7. 均价为空时显示**单个 `—`**，不要出现「— — 元/kg」这类拼接。
8. **报价统一由系统核价（2026-12-02 用户指定，取代人工审核）**。报价不再进入「待确认」队列，页面上也没有「报价审核」栏目。入库前按 `src/review-rules.js` 判定，顺序为：硬条件（产品存在 / 规格可比 / 价格>0 / 省份合法 / 日期合法 / 供应商非空）→ 去重（同产品+地区+供应商+价格）→ 同产品参考价 45%–300% → 品类常识区间。通过即 `approved` 进均价；不通过即 `rejected`（不写库或标 rejected，**不物理删除**，原文仍在线索表）。
   - **白条与部位线索自动入库**（2026-11-29 起，2026-11-30 扩到明确部位）：标题或品类含「白条」、整只品种名（清远鸡 / 三黄鸡等）或明确部位（排骨 / 牛腩等）的**供货**线索自动转成报价，不需要有人打开页面。四条硬前提不放宽：① 单一单价（区间价、面议、按只计价的仍不入库）；② 地区能落到省份；③ 有原文链接；④ 标题不是蛋苗 / 设备服务 / 熟食切割品。自动入库的报价 `collector_key = auto:<线索ID>`，有效期默认 1 个月。
   - **执行位置**：`discover.yml` 的 `Auto import white-strip quotes` 跑 `scripts/auto-import-white-strip.mjs`；紧接着 `System review pending quotes` 跑 `scripts/auto-review-quotes.mjs`，把库里历史遗留的 `pending` 一次判完（通过→approved，不通过→rejected），跑完后待确认队列归零且不再增长。页面打开时的 `autoImportLeads()` 只是兜底。
   - **写库的两步走不能合并**：`guard_quote` 触发器会把 `service_role` 的插入强制改成 `pending`，但更新分支不拦 service_role，所以脚本先插入、再按 id 把该确认的 `PATCH` 成 `approved`。若插入成功却一条也确认不了，脚本必须非零退出，不许静默留一堆待审。
9. 自动入库前必须过两道闸：**去重**（同产品 + 同地区 + 同价 + 同供应商只入一条，过期旧报价不占位；实测 106 条里有 54 条是重复采集，最多一条重复 26 次）和**价格护栏**（低于同产品参考价 45%、或高于 3 倍，都判为未采用、不入库，例如「白条鹅 1900 元/吨」= 1.9 元/kg；广东三十几元与山东十四元约 2.3 倍属真实地区差价，不能拦）。护栏的落点是 `rejected`，不再是让人工去看的 `pending`。

---

## 4.5 首屏速度口径（2026-11-29 用户反馈「打开还是有点慢」）

实测：境外数据库**单次往返 0.5～1 秒**，线索表 2155 条分 3 页。凡是串行，用户就得多等整整一次跨境往返。三条不许改回去：

1. **会话里已有 `user` 就不要回查 `/auth/v1/user`**。登录响应本身就带 user，只为拿 id 多走一次往返毫无意义；旧会话缺 user 时才回退。凭证确实失效（JWT / 未获授权）才清会话，超时断网必须如实报错，不能把用户误踢回登录页。
2. **身份校验与基础表同时发出**。表能不能看由 RLS 按登录身份判定，客户端不需要先知道 role。`members` / `member_role` / 四张基础表一起飞；只有审计与成员名单依赖 role，等 members 到手后补，与基础表并发重叠。
3. **分页一次并发 4 页**（`readAll` 的 `READ_BATCH`）。2155 条从 2.1 秒降到 1.1 秒，多出的空页请求体积可忽略。

静态侧：`index.html` 里的 `<!--SUPABASE_HINT-->` 由 `build.mjs` 换成 `preconnect` + `dns-prefetch`（地址取自 `config.js`，换项目不用改页面）；`core.js` / `store.js` 用 `modulepreload` 提前抓。改动由 `tests/first-paint-fast.test.mjs` 守着。

---

## 5. 隐私与权限红线（有测试守着）

- 前端**不显示**采集来源名称、原文网址、采集痕迹——只有管理员在「数据设置」解锁后才看得到（`tests/privacy.test.mjs`）。
- 采集只抓公开字段（品名、标价、地区、日期），**不抓商户联系人、电话**。
- **隐藏按钮不等于权限**。权限必须由 Supabase RLS 与前端门禁共同保证，不能靠"把按钮藏起来"。
- 前端不许硬编码任何私钥。`config.js` 里只能有 `sb_publishable_` 开头的公钥。

---

## 6. 改完必须做的四步

```bash
npm test          # 基线 264 项，应 0 失败；采集器用 npm run factory:test
npm run build     # 全量重建 dist/，自带 scanLeak 自检（查有没有把来源名/网址漏进前端）
git add -A
git commit -m "一句话说清改了什么"
git push origin main
```

**推送后 45~90 秒**自动构建并发布。验证：

```bash
curl -s "https://api.github.com/repos/taojin1174-cyber/JYE/actions/runs?per_page=1"
curl -s "https://bbroot01.bbroot.com/" | grep -o 'src/app.js?v=[a-z0-9]*'
```

浏览器验证必须用**无痕窗口**或 `Ctrl+Shift+R`——GitHub Pages 缓存很顽固，普通刷新会看到旧版。

改完一批、确认线上没问题后，跑两条本地归档命令（都会写到 D 盘的同一个文件夹）：

```bash
npm run archive       # 源码同步到 01-肉价通\01-网站源码
npm run backup:git    # Git 快照写到 01-肉价通\03-Git备份\slot-1~3，覆盖最旧
```

### 本机网络三个坑（中国境内网络）

| 现象 | 解法 |
|---|---|
| `git push` 连不上 443、或解析到 `20.247.166.64`（假 IP） | `git -c http.curloptResolve=github.com:443:20.205.243.166 push origin main` |
| 仍不通 | `git -c http.proxy=socks5h://127.0.0.1:10808 push origin main`（需本机代理开着） |
| 本机连不上 `*.supabase.co` | **正常，不用修**。写库交给 Actions，本机只负责抓国内源 |
| 禽网等国内行情站从云端 Actions 抓失败 | 正常。这些站拒绝境外 IP，靠「本机抓 → 仓库队列 → 云端入库」补 |

---

## 7. 设计规范（用户指定，不可绕过）

用户的设计准则是「特斯拉风格」：**简约、集中、方便、好看**。

- 规范主版本在项目外（2026-11-29 改名并迁移）：设计开发读 `D:/YPSP【2026】/【云端网站】/【SKILL汇总】/BY-Skill/SKILL.md`；验收、上线核对、复查读同目录 `QC-Skill/SKILL.md`。旧名 `网站开发特斯拉 Skill`、`T验收SKILL` 是同目录的目录链接，`W网站开发特斯拉 Skill` 只是历史镜像，不再作为调用入口。
- **只读**。不得修改、重命名、删除、导出其中任何文件；不得运行其中的导出或同步脚本。
- **做界面改动前先读 BY-Skill 的 `SKILL.md` 与 `references/ui-review.md`，改完按 QC-Skill 验收**。读不到就如实说「未读到规范」，**不要凭记忆编造**。
- 落到代码的几条硬判断：
  - 一屏能看完的不拆两屏；同类信息必须在一处；常用动作最多一次点击
  - 次要信息默认收起（`<details>`），用时点开
  - 主导航 2～4 项，能合就合（2026-11-28 从三项收到两项：行情总览 / 系统设置；2026-12-02 按用户要求新增「资源中心」，现为 行情总览 / 资源中心 / 系统设置）；加新入口前先问「能不能并进现有 tab」
  - 筛选 / 搜索 / 重置 / 导出放同一区域，入口要能看出展开还是收起（行情总览 2026-11-29 定版二：**页签与操作按钮必须同处一条顶栏**——行情总览 / 数据设置 / 录入报价 / 导出数据 / 筛选 五个一行，参数区默认收起、点筛选才在下方展开；此前「页签在顶栏、按钮在白卡」的两行结构被用户否定两次）
  - **「默认显示最新 N 条」≠「整块内容默认隐藏」**，前者是截断
  - **产品规格按「部位」组织**（2026-11-30 定版）：下拉用 `optgroup` 分组，**「白条（整只）」永远第一组**；选定品类后默认落在该品类白条，品类为「全部」时不预选（否则明细被缩到某一个品类的白条）。部位规则在 `src/parts.js`，新品类的部位表在那里加，不要散落在页面里
  - **自动入库的整只判定不能只认「白条」二字**：鸡的供货标题写品种名（清远鸡 / 三黄鸡）而不写白条，只认白条会让整个鸡品类入库为 0。部位（腿翅胸爪）、熟食（烧鸡烤鸡）、切割品（鸡块）仍必须排除
  - **规格字段决定是否计入均价**：`hasComparableSpec()` 见到「待核实」就排除，自动入库的整只写「白条整只」，不要写「规格待核实」，否则入库了也不进统计
  - 局部改只查相关项，不为一句文案启动全站重构

---

## 8. 与用户协作的固定节奏

1. **需求累计 5 条为一批**（2026-11-28 用户由 3 条改为 5 条），凑满直接改 → 测试 → 提交 → 推送 → 验证，不逐条问。
2. **必须立刻单独发**：线上白屏/打不开、数据明显错误、安全问题、用户说「马上传」。
3. **必须先问一句**：改数据库结构、删业务数据、改密码/权限、清理用户目录文件。
4. 交付时给「逐条对照表」：第几条 → 改了哪个文件 → 效果 → 线上是否生效。
5. 没验证的直说「这条我没验证」，不要含糊过去。**不能用测试通过代替实际页面效果。**

---

## 9. 验收标准

| 改动类型 | 必查 |
|---|---|
| 布局 / 版式 | 电脑端 + 手机窄屏（≤760px）实际显示；折叠默认态；不留空容器、不横向溢出 |
| 数据 / 口径 | 同规格不合并、过期不计入、元/kg 换算、空值显示 |
| 列表 / 筛选 | 首屏可见内容、筛选与重置、查看更多/返回、导出范围 |
| 文案微调 | 相称检查即可，不强制全站回归 |

---

## 10. 禁止事项

- ❌ 往被 git 跟踪的文件里写密钥、私钥、密码、供应商联系方式
- ❌ 修改 `src/access-lock.js` / `src/settings-lock.js` 的校验逻辑，除非用户明确要求改密码
- ❌ 清空、重置数据库；删除业务数据
- ❌ 修改特斯拉 Skill（主版本与 W 副本都只读）
- ❌ 写入 `E:\NAS@WEB\`（用户真实生产目录，AI 无权访问）
- ❌ 未经用户同意安装依赖、改 `package.json` 的 `engines`、换框架、引入打包器
- ❌ 用 `git reset --hard` / `push --force`；要回滚用 `git revert`

---

## 11. 本地归档与备份（单 AI 模式）

这个网站**只有一方在改**（用户 + 一个 AI），不要为"并行"设计分支流程：直接改 `main`。

所有要带走的东西收敛到**一个文件夹**：

```
D:\YPSP【2026】\【云端网站】\01-肉价通\
├── 00-先看这里-肉价通.md     说明与应急
├── 01-网站源码\                npm run archive
├── 02-数据与备份\              全库快照、原始线索
└── 03-Git备份\                 npm run backup:git（固定 3 槽轮转）
```

- **`npm run archive`**：把源码同步到 `01-网站源码\`，重生成 `_密钥_换电脑用.txt`（Qsync 不同步 `.env`）。
- **`npm run backup:git`**：`git bundle` 写到 `03-Git备份\slot-1~3`，第 4 次覆盖最旧的一个。**不要新增第 4 份，不要按日期无限留存。**
- 换电脑 = 复制 `01-肉价通` 这一个文件夹；恢复 Git = `git clone 03-Git备份\slot-N\<文件名>.bundle`。

`src/app.js` 不做拆分重构 —— 三个页面写在一个文件里是有意为之，别为了"多人协作"去拆它。

---

## 12. 文档索引

| 文件 | 内容 | 状态 |
|---|---|---|
| **`网站情况说明-给接管AI.md`** | **新接手第一份**（全貌：三个页面做什么、数据从哪来、数据库对象清单、代码组织、发布流程、权限边界、已知短板）。在项目外：`D:\YPSP【2026】\【云端网站】\01-肉价通\AI接管说明书\` | **有效，2026-12-12 新增** |
| **`AI接管说明书.md`** | **要动手时查这一份**（细节权威：凭据与上传通道、排障、口径七条、发布验证、待办）。同上述目录 | **有效，以此为准** |
| `改名说明-20261212.md` | 「行情跳动→肉价通」改名对照表、代码改动清单、回滚步骤 | 有效（一次性） |
| `README.md` | 项目概览、页面结构、功能清单 | 有效 |
| `交接说明-给接手的AI.md` | 2026-11-20 的旧交接文档 | **已被取代**，原件归档到上述说明书的 `历史版本\` |
| `换电脑开工说明.md` | 换电脑/换 AI 的旧操作步骤 | **已被取代**，且其中的推送方案（硬编码 IP、10808 代理）已失效 |
| `HANDOFF.md` | 2026-11-11 的交接快照 | **部分过期**（路径、测试数、部署状态），业务口径章节仍有效 |
| `AGENTS.md` | 本文件 | 有效 |

---

*本文件由 AI 维护，只写规矩，不含任何密码与私钥。事实变化时（测试数、提交号、域名）请同步更新。*


## 11. 工厂资源自动采集（2026-12-02 起）

**定位**：资源中心页面里的「工厂资源」，是独立的一套库，与报价/线索互不影响。

- **数据表**：`factory_resources` + `collect_settings/batches/candidates/pending_changes/change_log/factory_exclusions`。字段与 `automation/factory-collector` 任务书里的 `migration-001.sql` **同名同义**，只把 SQLite 换成 PostgreSQL；不要为了"顺手"加字段或改名——用户要把这张表整表导进另一个网站。
- **采集**：`automation/factory-collector/collect.mjs`（原样引入，仅把 `config.json` 的检索模板从 2 条扩到 4 条、加了 `directory_domains`）。国内来源核对结论见同目录 `SOURCES.md`。
- **入库**：`scripts/factory-ingest.mjs` 验签（Ed25519）→ `validateBatch` → `decideMatch`/`planFieldUpdates` → 调 `apply_factory_batch` 一个事务写完。验签失败整批拒绝，重复 batch_id 直接跳过。
- **口径偏离**：任务书要求试运行全部进审核区；本项目按用户要求自动入库（`collect_settings.new_factory_auto_import=1`），但标 `verify_status='unverified'` 并逐笔写 `collect_change_log`，冲突一律进 `collect_pending_changes`，不覆盖人工内容。
- **补齐**：`factory-enrich.mjs` 只补空字段；`license` 里的信用代码、`name_norm`、`city` 本地可补，其余回读 `source_url` 且逐字段核对原文。
- **页面**：只读。搜索/省份/只看资料不全三个筛选项在 `state.factory*`，只重绘 `[data-factory-results]`，不整页 render（否则输入框丢焦点）。
- **配置**：一次性步骤见 `automation/factory-collector/配置清单.md`；密钥全部走 GitHub Secrets，仓库是公开的，任何密钥不得入库。
- **对外通道（2026-12-03 定）**：GitHub 只是采集执行器，**不是数据源**——前端任何场景都不得直连 GitHub 取数据（静态站放不下令牌）。第二个网站读 Supabase 的 `factory_public` 视图（18 列白名单，不含联系人/电话/地址/信用代码），默认只给 `authenticated`，要给匿名必须人工 `grant`。整表导出走 `scripts/factory-export.mjs` → Actions Artifacts（需仓库权限下载，90 天）。设计与密钥分域见 `automation/factory-collector/数据通道与安全设计.md`。
- **新增字段的规矩**：只往基表加列并给默认值；要对外就必须同时改 `factory_public`，不加进视图即视为内部字段。`schema_version` 当前 `factory-1`，改契约才升版。
