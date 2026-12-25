# DECISIONS — 新世界决定记录（唯一真相源）

规则：只增不删；推翻的决定划掉并标注日期与替代项。任何人（站长/Muse/Antigravity）动手前先读本文件，不凭记忆改结构。

## 2026-12-17 定版
- 名称「新世界」，口号「推开门，就是新世界」；面向小白与爱好者
- Tab：发现 → 应用 → 私服 → 我的
- ~~发现纯信息流：科技新闻（TG 在花科技圈+小声逼逼）/ 应用动态（跟随平台）/ Docker 动态；收藏动态优先；删关注分类；教程不混入~~（2026-12-19 v3.0.0 推翻：清理发现页重复的应用动态/Docker 动态，重构为参考 `rebang.today` 的高密度中文软件与科技热榜阅读器，顶部直接展示带图标的来源分类，默认 5 个软件源且 TG 置后，可选开启 9 个中文科技站）
- ~~应用页 iOS/安卓双平台同设计；横向分类：高星热门 / capbeard 精选（唯一人工区，官方只做徽章）/ 我的软件源（JSON+TG频道）/ 功能增强（最后，只收签到/去广告/网络优化）~~（2026-12-18 推翻：取消 `capbeard 精选` 独立分区，应用页仅保留「高星热门 / 我的软件源 / 功能增强」，`capbeard` 源仅作为「我的软件源」公开推荐预设源供用户勾选添加）
- 安卓来源只取高星热门+我的软件源，不做精选背书
- ~~私服页横向分类：双榜热门（GitHub+Docker Hub合并卡）/ capbeard 精选 / 按用途6类；容器附教程不单独展示~~（2026-12-18 推翻：取消 `capbeard 精选` 与容器底部附带教程杂讯，改为「双榜热门 / 按用途 6 类 / 入门路线」，容器卡只留 Compose / AI 提示词 / 避坑，前置教程收口于独立「入门路线」入口）
- 入门改为首次引导程序（两页各四步，可跳过不再弹，我的页重看），不常驻
- 困难嵌流程：证书/服务器/AI中转/代理推荐嵌引导与精选，标注站长推荐与价格风险，不单独做页
- 下载自动收藏标时间版本；星标与自动收藏同一收藏集；更新提醒站内+Telegram，不用PWA推送
- 我的页：平台开关 iOS/安卓（预留Windows/macOS）、镜像下载开关、备份恢复、关于/版本/TG反馈等标准入口
- 合规：内置只收官方直链，社区源自填，TG只跳原帖，不背书安全，无CORS代理，不碰盗版
- 同步路线：本地导出→后期Gist/WebDAV→原生iCloud；不建后端
- 实现分三段：结构/闭环/运营，逐段验收；云同步三段内不做只预留
- 开源架构：配置化、品牌解耦、管线开源；运营内容不进开源包
- 暂不改：对比度/浅色/无障碍审查项

## 已废弃
- ~~安卓暂缓~~（2026-12-17推翻）
- ~~Tab名 IPA/侧载/搭建~~（改为应用/私服）
- ~~GitHub官方精选独立分类~~（官方只做徽章）
- ~~入门教程置顶常驻~~（改为首次引导）
- ~~发现页IPA新闻/IPA动态~~（改为应用动态）
- ~~应用页与私服页 `capbeard 精选` 独立分区~~（2026-12-18 推翻，改为 `capbeard` 开源源进推荐预设池供用户自选添加）
- ~~容器卡片底部附带教程不单独展示~~（2026-12-18 推翻，容器卡去教程杂讯，前置路径独立为私服页「入门路线」）

## 2026-12-18 架构审核定稿
- 统一标识命名空间：`ios:<bundleId>`（无则为 `ios:gh:<owner>/<repo>`）、`android:<packageName>`（无则为 `android:gh:<owner>/<repo>`）、`docker:<slug>`、`enh:<owner>/<repo>:<slug>`；前端对旧无前缀 ID 自动归一化迁移
- 数据分文件存储与开源解耦：`public/data/apps/android.json` 独立存放（与 `ios.json` 同构），新增 `public/data/apps/enhancements.json`；站长名、品牌、版本号、镜像模板与标准入口外链统一抽离至 `public/data/config/site.json`
- 自填 `t.me` 频道方案：因严禁服务端 CORS 代理，站内白名单频道由内容管线生成静态 JSON 展示帖子；用户自填任意 `t.me` 频道解析为「频道动态」书签卡片并支持跳转 `https://t.me/s/<channel>` 或 TG 原帖
- 安卓自填源格式：支持 F-Droid 兼容 JSON（`index-v2.json`/`index-v1.json`）、新世界通用 JSON 与 TG 频道源；下载镜像失败兜底采用下载弹窗内常驻一键切换提示条
- 我的软件源展示：切换至「我的软件源」标签后直接展示已添加源，底部「添加自定义源（进阶）」表单默认折叠（无源时自动展开）
- 路由升级：四 Tab 路由正式为 `/`、`/apps`、`/selfhost`、`/me`，保留 `/sideload` → `/apps`、`/build` → `/selfhost` 静态重定向
- 协作推送：Windows 本机负责前端编码、构建、390px 验证与本地提交打包，远程仓库推送与线上 Workers 部署验证由 Muse 侧配合完成

## 2026-12-18 验收定稿
- 信息流内容形态（闭环段实现）：卡片展示标题 + 2~3 句大白话摘要 + 来源头像/频道 + 时间 + 原帖跳转链接；点击进入扩展详情视图展示 AI 改写要点、背景说明与关联应用/容器互动卡；**不展示原帖全文**，原帖仅作外链跳转并注明来源与日期
- 配置占位规范：`site.json` 中未由站长确认的 Telegram 频道/反馈地址置空并标注「待站长确认」，禁止未确认 `t.me` 链接上线
- 协同推送已打通：已配置单仓库 Deploy Key，由 Antigravity 直接 `git push origin main` 推送，不再传递压缩包

## 2026-12-18 闭环段定稿（Stage B）
- SSR 水合安全：`getDefaultPrefs()` 固定返回 `platform: 'ios'`，设备系统平台探测仅在客户端 `getPrefs()` 首次无缓存时执行，杜绝 React #418 水合不匹配
- 统一排行排序契约：应用页按 `stars` 降序 → `updatedAt` 降序，私服双榜按 `githubStars` + `dockerPulls` + `isOfficialImage` 复合分 → `updatedAt` 降序，不把种子顺序写死为热榜逻辑，直接兼容运营段实时管线
- 引导推荐位配置化：iOS 证书推荐与私服服务器推荐（含站长推荐标记、参考价格、风险提示）统一收口在 `site.json` 的 `onboardingRecs` 字段
- 收藏与下载同库：卡片星标与点击下载写入同一 `nw:favorites:v3` 记录，`recordDownloadFavorite` 保留 `downloadedVersion` / `downloadedAt` 并与最新版对比提示「有新版」
- GitHub 公开搜索防限速：客户端直连 GitHub Search API，带 300ms 防抖与 `nw:gh-search-cache:v1` 20 分钟本地缓存；仅对前 3 条并发检测 Release IPA/APK，403/429 时降级提供网页搜索跳转

## 2026-12-18 运营段定稿（Stage C）
- 开源双榜与安卓同步管线：`scripts/pipeline/` 零外部依赖 ESM 脚本直连 GitHub API 与 Docker Hub API，定时工作流 `.github/workflows/sync-data.yml` 默认通过 `vars.ENABLE_PIPELINE == 'true'` 开关受控启用
- 频道与 Bot 占位严格保护：`sources.config.json` 中未确认句柄默认 `enabled: false`；`TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` 绝不入库，仅由 CI Secrets 注入 `notify-telegram.mjs`
- 服务推荐位完全配置化：代理与 AI 中转推荐位通过 `site.json` 的 `curatedServices` 注入精选页底部，强制标明价格与风险提示，确认前 `url` 保持为空
- 新手引导文案与 `docs/HANDOFF.md` 对齐：iOS 四步（认识签名 → 购买签名或自签 → 下载签名工具 → 添加源并使用）、安卓四步（认识 APK 安装 → 允许未知来源 → 下载应用 → 添加源并使用）、私服四步（认识私服与 Docker 容器 → 选服务器 → 连接服务器 → 部署第一个容器并使用）
- 仓库二进制过滤：`.gitignore` 新增 `*.apk` 与 `*.ipa`，避免测试安装包误提交入库
- 频道与反馈双模式（2026-12-18 验收定稿）：`site.json` 中 `telegramChannelUrl` 与 `telegramFeedbackUrl` 作为官方默认（未确认前留空显示待确认），`UserPrefs.telegramOverride` 在「我的」页提供本地自定义频道/反馈覆盖（留空用官方，填写即覆盖）
- 双榜指标补齐原则：所有容器卡片同时展示 GitHub 星标与 Docker Hub 拉取量两个指标位，公开 API 无数据时显式标注「暂无数据」不留空；官方镜像徽章仅 `isOfficialImage === true` 时显示

## 2026-12-18 试用反馈一轮定稿（v1.1.0）
- 集装箱玻璃方块新图标上线：PWA Manifest、`AppLayout.astro` favicon/apple-touch-icon 与 `sw.js` 全量切换至 `public/icons/` 6 尺寸 PNG，清除旧 SVG 图标引用
- 官方镜像徽章校准：`docker.json` 10 款容器均由项目方直接维护镜像，全部置为 `isOfficialImage: true` 并展示官方镜像徽章
- 发现页无死链原则：`FeedSource.url` 仅在真实可达时显示外链跳转，无确认直链时只展示来源名称与日期标注，不伪造链接；手动刷新走 `?t=` / `no-store` 绕过 SW 缓存并显示数据更新时间
- 发现页动态扩展来源池：`sources.config.json` 配置化扩展 `rssFeeds`、`githubReleaseFeeds`、`dockerHubFeeds`，所有自动化抓取开关默认 `enabled: false`（`ENABLE_PIPELINE` 维持关闭）
- 应用真实发布时间：`sync-ios.mjs` 从上游 `lcsign.json` 同步 29 款 `versionDate`，卡片同时显示相对时间与日期并支持切换「最近更新」排序及分类快速筛选
- 配套服务参考与 IPA 脱钩：`svc-proxy-ios` 从应用「精选」移入「功能增强」底部；功能增强分「代理脚本仓库 / 网络聚合」两类且仅收签到自动化、去广告、网络优化
- 我的页频率重排与反馈降门槛：按高频到低频重排卡片（概览 → 收藏含「动态」筛选与详情回顾 → 平台 → 镜像 → 软件源 → 提醒 → 引导 → 备份 → 外观 → 自定义频道 → 标准入口），反馈改为「加入 Telegram 群组」按钮并保留仅频道自定义覆盖
- 软件源公开预设：仅预置公开 GitHub 开源源（`capbeard lcsign.json`、`AltGallery`），严禁写入任何私有 `100.x` 地址

## 2026-12-18 内容扩充定稿（v1.2.0）
- 信息流每日扩源与分层归档：`sources.config.json` 启用 10 个科技 RSS 源、TG 双公开频道（`zaihuapd` / `me888888888888` 上限提至 15 条/频道）、Hacker News Top Stories 与 Product Hunt 精选中文速览，以及基于 iOS/安卓/Docker 全目录最新版本动态；`latest.json` 上限 80 条（确保日更 50+），超出自动按月沉淀至 `public/data/feed/archive/YYYY-MM.json`。
- 三端列表分页懒加载与无限滚动：发现页、应用页、私服页统一采用首屏 20 条分页渲染 + `IntersectionObserver` 无限滚动触底加载（发现页滚到底自动衔接历史月份归档），保留手动「加载更多」兜底按钮；发现页手动刷新对比前后条目 ID，提示「新增 N 条动态」或「已是最新，暂无新增动态」。
- 应用目录百款扩充与零认证防限流：iOS 目录合并 `lcsign.json` 与 `AltGallery` 开源 GitHub 直链应用扩展至 100+ 款（保持 LCSign 不自动标官方），安卓目录扩展至 55+ 款开源高星应用（严格 `featured: false`），管线使用 GitHub Search 批量仓库查询（8 仓库/次）同步真实星标与更新时间，兼顾无 Token 本地运行与 Actions 高频调度。
- 私服 50+ 六类补齐：`docker.json` 扩展至 58 款开源容器，保证 `media`/`proxy`/`ai`/`storage`/`smarthome`/`ops` 六大用途每类均不少于 9 款，全员维持真实星标、Docker Hub 拉取量与官方镜像徽章。
- 每小时自动化调度与故障告警：`.github/workflows/sync-data.yml` 调整为每小时 `15 * * * *` 执行，保留无 diff 跳过提交守卫，新增 `if: failure()` Telegram 告警步骤（`alert-failure.mjs`）推送异常至站长官方频道 `t.me/newworld_app`。

## 2026-12-18 内容扩充 v2 与结构修正定稿（v1.2.1）
- 单源上限配置化放开：`scripts/pipeline/sources.config.json` 将 `maxFeedItems` 提至 `100`，显式配置 `tgLimitPerChannel: 20` 与 `rssLimitPerFeed: 10`，由 `sync-feed.mjs` 按源上限抓取并支持单源覆写。
- 取消站长人工精选专区：应用页去掉 `capbeard 精选` 标签（iOS 收敛为「高星热门 / 我的软件源 / 功能增强」，安卓为「高星热门 / 我的软件源」），`capbeard` 的 `lcsign.json` 仅作「我的软件源」公开推荐预设供勾选添加；私服页同步取消 `capbeard 精选` 标签。
- 私服卡片降噪与独立「入门路线」：容器卡片彻底去掉底部教程链接，仅保留 Compose / AI 提示词 / 避坑清单；私服页新增独立「入门路线」标签（并配双榜顶部快捷入口），按「1. 选机 → 2. 装系统 → 3. 网络 → 4. 备份 → 5. 首个容器」组织前置路径，站内旗舰教程标注 AI 撰写与更新日期，外部通用文档标注出处与日期（`public/data/selfhost/roadmap.json`）。
- 发现页收藏闭环与标签样式回归：发现页点击收藏统一以 `type: 'feed'`、`canonicalId: 'feed:<id>'` 入库并在 `snapshot` 保留 `feedId` 与可选 `targetId`，确保新闻与应用/容器动态都能稳定显示在「我的 → 我的收藏 → 动态」并支持回顾详情，同时保留关联应用/容器动态的置顶能力；发现、应用、私服三页卡片收藏按钮统一恢复为 `Bookmark` 书签图标 +「收藏 / 已收藏」标签胶囊样式。

## 2026-12-18 来源头像全覆盖定稿（v1.2.2）
- 来源头像配置化与必填校验：`sources.config.json` 为每个启用的 TG 频道、RSS 源、GitHub Releases 源、Docker Hub 源以及 HN / Product Hunt 新增 `avatarUrl` 字段并设 `defaultAvatars`，`sync-feed.mjs` 启动时强制校验已启用来源均带合法 `https://` `avatarUrl`（缺失即阻断报错）。
- 全量写入与安全回退：契约 `FeedItem` 新增 `sourceAvatar`（兼容保留 `channelAvatar`），管线为所有主列表与历史归档条目统一补齐真实来源头像，同时改为 `sha1` URL 摘要避开同源前缀碰撞；前端发现页卡片与详情抽屉统一渲染 `referrerPolicy="no-referrer"` 圆形来源头像，加载失败立即回退圆形首字母占位，杜绝破图。

## 2026-12-18 发现页分类隔离与热度过滤定稿（v1.2.3）
- 四分类严格隔离不串类：管线侧与前端 `normalizeFeedItem` / `DiscoverFeed` 统一按来源类型和 `targetId` 强制归口——`全部` 为三类混排，`科技新闻` 严格仅含 `news`，`应用动态` 严格仅含当前平台 `app`，`Docker 动态` 严格仅含 `docker`。
- 应用/Docker 热门三级排序：进入「应用动态」「Docker 动态」时，按「用户已收藏/关注置顶 → 热门度（GitHub 星标 / Docker Hub 拉取双榜分）降序 → 发布时间降序」排列；「全部 / 科技新闻」维持「已收藏置顶 → 发布时间降序 → 热度降序」。
- 卡片单行更新总结与按需懒加载：发现页卡片展示单行截断 `updateSummary`（详情保留完整摘要、要点、背景与联动卡）；发现页首屏仅加载 `latest.json` 与 `site.json`，联动目标全量目录延迟至用户打开详情抽屉时按需加载，减轻首屏 ~305KB 预拉取。
- 热门热度阈值过滤：`sources.config.json` 新增 `popularityThresholds`（TG `tgMinViews: 2500`、HN `hnMinScore: 100` / `hnMinComments: 25`、RSS `96h` 时效及低价值/促销/招聘杂讯屏蔽、应用最低 50 星 / Docker 10 万拉取或 5 千星），只收热门、受众广内容并避免新闻流淹没应用/Docker 动态。

## 2026-12-18 性能优化与工程重构定稿（v1.3.0）
- 暂缓全局 UI 改版，优先落实零视觉变更的性能与工程收敛：保持原有深色/浅色视觉令牌、文案、卡片与导航结构 100% 不变。
- 来源图标本地化与安全白名单：`public/icons/sources/` 内置 14 个经 48px 压缩优化的来源图标，全面替代大体积/外链不稳的远程 favicon（如 584 KB 级外链图），并通过 `sanitizeAvatarSrc` 仅放行 `/icons/...` 同源路径与 `https://`；`sync-feed.mjs` 停止写入冗余字段 `channelAvatar`。
- React 岛分包与 `/me` 按需加载：`AppsHub` 拆分出 `apps/AppDetailModal`、`apps/CustomSourcesPanel`、`apps/EnhancementsPanel` 及 `OnboardingModal` 懒加载并延迟获取 `enhancements.json`；`MePanel` 拆分 `me/MeModals` 懒加载并改为仅在存在对应收藏时拉取 `ios`/`android`/`docker` 目录（打开动态回顾抽屉时才按需拉取 `latest.json`）；`SelfhostHub` 懒加载 `CuratedServicesSection` 与 `OnboardingModal`。
- 数据去重与链接巡检：`public/data/projects/docker.json` 从源码移除，通过静态路由 `src/pages/data/projects/docker.json.ts` 与 `public/data/apps/docker.json` 同源生成；新增 `scripts/pipeline/check-links.mjs`（`npm run pipeline:check`）执行 HEAD + Range GET 可用性检查；预埋可选 `GEMINI_API_KEY` 摘要润色钩子，未配 Key 时零阻塞跳过；`sw.js` 升级 `nw-cache-v15`。

## 2026-12-18 HTML 清洗加固与 Cloudflare Web Analytics 接入定稿（v1.3.1）
- 信息流摘要双重清洗：`sync-feed.mjs` 将原先「先剥标签再解 `&lt;`」的顺序反转为先两轮实体解码再剥除 `<script>`/`<style>`、HTML 标签与尾端截断标签残片，同时清洗主列表、月度归档并重新生成受污染的 `updateSummary`；前端 `src/lib/data.ts` 增加 `cleanPlainText` 兜底清洗，`sw.js` 升级 `nw-cache-v16`。
- Cloudflare Web Analytics 统计 Beacon 注入槽：`AppLayout.astro` 统一支持 `PUBLIC_CF_BEACON_TOKEN` 环境变量及 `public/data/config/site.json` 中 `analytics.cfBeaconToken`（十六进制格式校验），命中有效 Token 时在 `</body>` 前自动注入 `https://static.cloudflareinsights.com/beacon.min.js`（`data-cf-beacon`）；仓库内保留空字符串不写入假 Token。

## 2026-12-18 我的页统计折叠、发现页软件热榜与 Apple 风格 UI 改版定稿（v1.4.0）
- 我的页信息架构调整：取消顶部「当前版本」展示，改为「已收藏」与「可更新应用」（对比 `downloadedVersion` 与应用/容器最新版本号），点击「可更新应用」一键展开并过滤至待更新收藏；「我的收藏」与「我的软件源」均改为默认折叠的统计卡片，收藏内再按「动态 / 应用 / 容器」独立分组折叠。
- 发现页聚焦软件生态热榜：移除「全部」分类，仅保留「科技新闻」「应用动态」「Docker 动态」三类（默认首屏「科技新闻」）；「科技新闻」停用纯综合科技媒体与 TG 资讯流，改为「小众软件热榜」「吾爱破解今日热榜（4 小时降频、仅标题+外链、违规词过滤、不搬正文）」「V2EX 技术社区（过滤水区）」「GitHub 今日热榜」「少数派热门」「小众软件推荐」「HN / PH 精选」等高互动软件热榜，并写入 `heatLabel` 热度字段展示；「应用动态 / Docker 动态」保留收藏置顶 + 热门排序。
- Apple 风格全局 UI 统一：四页共享 `global.css` 与 `AppLayout.astro` 的 Apple HIG 令牌（大标题头部、悬浮毛玻璃四 Tab 导航、细腻描边 `20px` 圆角卡片 `.nw-card`、毛玻璃吸顶栏、`.nw-sheet` 抽屉与拖拽条），严守暖金克制与 390px 零溢出。

## 2026-12-18 发现页打散简卡、体积展示与我的页二级菜单收纳定稿（v1.5.0）
- 发现页交互收敛：三分类内统一提供「按时间 / 按热度」双排序，并用 `spreadSameSource` 强制打散至多连续 2 条同源条目；取消发现页收藏按钮与置顶逻辑，并移除详情弹窗，改为卡片直接展示约 40 字更新总结与直达跳链。
- 体积透明度与增强分型：应用目录卡片展示安装包大小（KB/MB/GB），私服管线同步 Docker Hub Tag `imageSizeBytes` 并在容器卡片直接展示 `镜像体积`；功能增强区明确拆分并标注「脚本仓库」与「网络聚合脚本」（单文件脚本直链及文件名标识）。
- 顶部去重与我的页二级菜单化：全站 `AppLayout.astro` 移除顶部页面大标题及深浅色按钮，四页顶部仅留品牌 Logo + 副标题；「我的」页保留顶部统计与默认折叠收藏，将「我的软件源」「偏好设置（含全站唯一外观模式切换）」「Telegram 提醒与频道」「备份与恢复」统一收入 `.nw-sheet` 二级菜单，`sw.js` 升级 `nw-cache-v18`。

## 2026-12-18（Antigravity · v1.6.0 四页交互修正与提醒闭环）
- 发现页排序按钮与悬浮刷新：排序切换改为与 `/apps` 一致的单按钮样式放在三分类右侧同一行，取消第二行排序栏；刷新按钮改为右下角避开底部悬浮毛玻璃 TabBar 的圆形悬浮按钮（FAB）。
- 发现页恢复 TG 双频道：在 `scripts/pipeline/sources.config.json` 重新启用 `tg-zaihua`（在花科技圈）与 `tg-xsbb`（小声逼逼），与 8 个软件热榜并存并保持同源打散连续不超 2 条。
- 功能增强聚焦脚本仓库：取消「网络聚合脚本」分类与标签页，仅保留「脚本仓库」；新增 `author` 展示与按脚本名称/作者/代理工具搜索筛选。
- 私服入门路线首次引导化：取消「入门路线」常驻 Tab 与「新手先看」横幅，改为首次访问弹出 5 步 `RoadmapGuideSheet` 引导，跳过不再弹，在「我的 → 偏好设置 → 新手引导」可重置重看。
- 可更新红点提醒与 TG Bot 推送：`AppLayout.astro` 底栏「我的」Tab 新增 `#nw-me-badge` 红点徽章（可更新 `> 0` 时显示并指向 `/me?filter=updatable` 直达「我的收藏 → 待更新」）；`scripts/pipeline/notify-telegram.mjs` 支持按 `TELEGRAM_SUBSCRIBED_IDS` 过滤推送收藏应用新版并附带深链，`sw.js` 升级 `nw-cache-v19`。

## 2026-12-18（Antigravity · v1.7.0 来源精简、信息密度提升、16 款脚本仓库与四页悬浮刷新统一）
- 科技新闻来源定版精简：删除 GitHub 趋势（`githubTrending`）、少数派热门（`sspaiHot`）、Hacker News（`hnConfig`）与 Product Hunt（`productHuntConfig`）及对应抓取代码，主信息流与归档仅保留「在花科技圈」「小声逼逼」「小众软件热榜」「小众软件推荐」「吾爱破解今日热榜」「V2EX 技术社区」。
- 发现页二级筛选与收藏置顶：科技新闻新增横向来源筛选胶囊；应用/Docker 动态按已下载/已收藏优先置顶再排序，并放宽卡片摘要至 80–120 字统一行高、应用/Docker 卡片直显 2–3 条版本要点，原帖仅保留作溯源外链。
- 软件源自动展开与脚本仓库扩容：`CustomSourcesPanel` 自动加载并默认展开已添加的 JSON 软件源，未添加时提供 `/me?submenu=sources` 快捷跳转与公开预设勾选；`enhancements.json` 扩容至 16 个开源合规脚本仓库。
- 全站悬浮刷新统一与我的页精简：四页统一使用右下角圆形悬浮刷新按钮（FAB）；我的页移除「Telegram 官方频道」入口及自定义频道配置，「Telegram 提醒与频道」改名为「提醒更新」，`sw.js` 升级至 `nw-cache-v20`。

## 2026-12-18（Antigravity · v1.8.0 资讯去热榜与去重、分享、图标及 iOS HIG 语义令牌收口）
- 移除「小众软件热榜」：删除 `appinnHot` 配置与抓取，主列表与月度归档同步清零 `src-appinn-hot`，保留「小众软件推荐」并统一归档名称，科技新闻收敛为「在花科技圈 / 小声逼逼 / 小众软件推荐 / 吾爱破解今日热榜 / V2EX 技术社区」五源。
- 频道摘要去重与容量提升：`sync-feed.mjs` 与 `DiscoverFeed.tsx` 剥离重复标题首句避免标题正文重合；`maxFeedItems` 提至 `200`（三类动态同步扩量至 141 条）。
- 应用分享与软件源图标：`AppsHub.tsx` 新增 Web Share / 剪贴板降级分享按钮；`CustomSourcesPanel.tsx` 为解析后的软件源应用渲染 `iconUrl` 图标并保留首字母回退占位。
- 我的页去刷新与 iOS HIG 过渡收口：移除「我的」页悬浮刷新按钮，仅发现/应用/私服三页保留并加宽 `<main>` `pb-36` 防遮挡；安装 `mobile-ios-design` 技能，并在 `global.css` 引入 SwiftUI 1:1 语义令牌（`--bg-primary`、`--label-primary`、`--separator` 等）与 `AppLayout.astro` 顶部安全区适配，`sw.js` 升级 `nw-cache-v21`。

## 2026-12-18（Antigravity · v1.9.0 分享/操作位置/排序平台切换、应用动态去重与图标切换终版）
- 应用卡片操作与微信分享优化：`handleShareApp` 仅向 `navigator.share` 传递 `{ title, url: 站内深链 }` 解决 iOS 微信分享扩展因安装包直链或重复 text 闪退问题，降级复制「应用名 + 版本 + 链接」；应用卡片右上角仅保留「获取」，「收藏」移至底部「分享」右侧并采用统一样式。
- 应用页顶栏排序与平台快切：排序按钮（`按热度` / `按时间`）移至吸顶一级分类栏右侧不遮挡二级分类，「高星热门」数量行新增一键切换 `iOS / 安卓` 分段按钮。
- 发现页应用动态去重：`sync-feed.mjs` 与 `DiscoverFeed.tsx` 移除 `应用名（iOS/安卓开源）同步新版本` 重复前缀，扩大展示应用说明并在简介较短时自动追加安装包体积。
- 双主题应用图标切换：`UserPrefs` 新增 `appIcon`（`pro` 专业门光 / `piggy` 一家三口萌系小猪），`MePanel.tsx` 偏好设置增加可视化「修改图标」入口，`AppLayout.astro` 同步更新顶部品牌图标及 `<link rel="icon">` / `apple-touch-icon`，`sw.js` 升级至 `nw-cache-v22`。

## 2026-12-18（Antigravity · v2.0.0 极简线条图标、桌面缓存刷新、全文展开、左右手势滑动与直链分享去重）
- 发现页卡片降噪与正文展开：移除卡片顶部「科技新闻 / 应用动态 / Docker 动态」分类胶囊；管线补齐 TG/RSS/V2EX 全文 `detail`，新闻卡底部「原帖」前新增内联「展开 / 收起」按钮展示完整正文，同时统一简化「前往原帖」为「原帖」。
- 三页左右手势切换：新增通用 `useSwipeTabs` 手势钩子并接入发现页（新闻/应用/Docker）、应用页（高星热门/我的软件源/功能增强）与私服页（双榜热门/按用途），自动避开横向滚动筛选条避免误触。
- Apple Store 风格线条图标与桌面缓存破除：重绘极简等轴测圆角线条魔方 `icon.svg` 并渲染全尺寸 PNG；为小猪萌系主题同步生成 `piggy-180/192/512.png` 兼容 iOS `apple-touch-icon`；`manifest.webmanifest` 与 `AppLayout.astro` 统一带 `?v=20` 并新增 `apple-touch-icon-precomposed` 解决 iPhone 添加桌面旧图标缓存问题。
- 安卓生态与直链分享闭环：取消安卓端隐藏「功能增强」限制，确保切换安卓平台后脚本仓库继续展示；`sync-android.mjs` 自动为 56 款高星安卓应用补齐 GitHub 组织头像 `iconUrl`；`AppsHub` 分享改用 `{ text: "${appName} v${ver}\n${directUrl}" }` 分享直链兼容 iOS 微信。
- 软件源收藏与全局去重：`storage.ts` 按平台 + 标准化应用名 / `bundleId` / URL 统一判重，并在 `CustomSourcesPanel.tsx` 为软件源应用增加「收藏 / 已收藏」按钮，杜绝同一软件跨源重复收藏；`sw.js` 升级至 `nw-cache-v23`。

## 2026-12-18 (v2.1.0)：卡片视觉去重收敛 + 私服单行平铺 + 站内更新轻弹窗

- 发现 → 应用动态去重与可展开：`sync-feed.mjs` 将二级列表里与右上角星数重复的 `GitHub 星标 / 项目热度` 改为 `软件分类：<分类名>` 并输出 `detail` 正文（历史归档同步清洗）；`DiscoverFeed.tsx` 将跳转链接简化为「获取」并支持「展开 / 收起」完整更新说明。
- 应用与私服卡片动作统一：两页均将高频主操作（应用「获取」/ 私服「收藏」+「展开」）统一收纳到卡片底部右下角，卡片右上角仅保留轻量指标（应用星标胶囊 / 私服 GitHub + Docker Hub 紧凑图标计数），同时去掉应用元信息冗余 `GitHub 官方发布` 前缀、私服释放行展示容器更新日期。
- 私服单行标签栏：取消「按用途」中间层级，直接在「双榜热门」后单行平铺 6 个用途分类并支持左右滑动切换。
- 站内更新弹窗与三格统计：`AppLayout.astro` 增加会话级可关闭站内更新提醒条（纯静态无服务端 VAPID 推送能力，离线通知仍走 Telegram Bot）；`MePanel.tsx` 顶部升级为 `已收藏 / 已下载 / 可更新` 三格统计；`sw.js` 升级至 `nw-cache-v24`。

## 2026-12-18 (v2.2.0)：点击卡片直接展开 + 全类别滑屏切换 + 应用页底栏主次分明

- 全站取消显式「展开 / 收起」按钮：发现、私服与软件源卡片统一采用点击卡片空白区域切换展开/收起（严格过滤内部链接、按钮、输入框、代码块及选中态，防止误触）。
- 全类别左右滑屏切换与胶囊自动定位：`useSwipeTabs.ts` 抽象通用手势导航并支持应用页「高星热门」子分类连续滑屏及跨主标签衔接，收藏筛选区同步接入滑屏；顶部激活标签自动水平滚动居中。
- 应用页卡片视觉再平衡：元信息行独立成行并补齐「版本 」前缀，底部操作栏将「分享 / 收藏」放在左侧，实心金色「获取」独立靠右；`sw.js` 升级至 `nw-cache-v25`。

## 2026-12-19 (v2.3.0)：来源名称外链化 + K/M/B 统一图标徽标 + 管线彻底降噪 + 胶囊化

- 来源外链合并：取消发现页底部「原帖」按钮，改为点击卡片左上角头像与来源名称（配轻外链图标）直跳原帖。
- 指标展示统一：新增 `src/lib/format.ts`，三页统一 GitHub 图标 + `K` 单位、Docker 图标 + `K/M/B` 单位。
- 管线彻底去套话与 TG 导流噪音：`sync-feed.mjs` 移除机器模板套话及「茶馆 · 投稿 / 频道 / 群组 / @handle」页脚，卡片不再输出无信息量的 `background` 与提示句。
- 胶囊化与条件去重：发现页应用/容器动态用行内胶囊呈现版本、分类与体积/镜像；应用页与私服页仅在全部/双榜视图展示分类胶囊；`sw.js` 升级至 `nw-cache-v26`。

## 2026-12-19 (v3.0.0)：发现页热榜重构（参考 rebang.today 科技版块）

- 清理重复动态：移除发现页「应用动态」「Docker 动态」及管线内 `buildCatalogReleaseItems` / `githubReleaseFeeds` / `dockerHubFeeds` 同步，专注中文软件与科技热榜阅读。
- 默认与可选源分层（零英文站点）：默认开启 5 个软件精选源且 TG 排最后（`小众软件`、`吾爱破解`、`异次元`、`在花科技圈`、`小声逼逼`，写入 `feed/latest.json`）；另提供 9 个可选中文科技源（`少数派`、`IT之家`、`36氪`、`掘金`、`V2EX`、`爱范儿`、`蓝点网`、`Solidot`、`开源中国`），按 `feed/extra/<id>.json` 分片并在用户开启时懒加载，状态存 `UserPrefs.enabledFeedSources`（`localStorage` 持久化并随备份导出）。
- 交互模式：紧凑 `序号 + 标题 + 热度` 列表，前三名暖金序号；外站热榜点击整行直接跳转原帖，TG 快讯点击行内展开正文（保留右上角外链图标跳转 `t.me`）；`sw.js` 升级至 `nw-cache-v27` 并缓存 `feed/sources.json`。

## 2026-12-19 (v3.0.1)：伪热度清理 + 滚动补量 + 时效状态条

- 真实指标原则：过滤上游 `回复:0 查看:0` 全零伪热度，并取消与左侧序号重复的 `推荐 #N / 热榜 #N` 标签；无真实热度时右侧对齐显示紧凑相对时间，吾爱破解副行展示真实 `作者`。
- 低频源与 TG 滚动窗口：14 源统一 `limit: 20`，`src-52pojie` 取消 4h 冷却改为随主流程每小时同步；软件源 `小众软件`、`异次元` 时效放宽至 60 天，`小声逼逼` `minViews` 降至 300 并合并历史滚动保留最新 20 条。
- 顶部增加极轻状态条（`更新于 X 前 · 每小时自动同步` / `已开 N 源`）；`sw.js` 升级至 `nw-cache-v28`。

## 2026-12-19 (v3.1.0)：方案 A — TG 多段解析修复 + 免代理软件默认 5 源 + 4 个 TG 频道转可选

- 默认 5 源科学重排（编辑推荐 → 社区热榜 → 系统软件 → 效率玩法）：`小众软件 → 异次元 → 吾爱破解 → 蓝点网 → 少数派`（全部免代理直达）；7 个中文科技榜与 4 个 TG 频道（新增 `WidgetChannel` 与 `jianjiaoPD`，排在 `小声逼逼` 与 `在花科技圈` 之前）全部移入可选分组。
- TG 解析重构：`sync-feed.mjs` 按 `<br>` / 块级标签还原换行与多段正文，杜绝 48 字截断与丢句；新解析条目强制覆盖旧缓存；清理已晋升默认的过期 `extra/*.json` 分片；`sw.js` 升级至 `nw-cache-v29`。

## 2026-12-19 (v3.1.1)：TG 机场/破解/VIP 广告拦截 + 残缺附件贴过滤

- 拦截规则升级：`adKeywords` 补充机场返佣、代理分站、破解 VIP、软件库、老司机等 25 条商业广告/侵权词。
- 无意义短贴淘汰：TG 总字符 `< 45` 或带二进制安装包附件（`.apk/.ipa/.zip` 等）且文本 `< 90` 字直接丢弃；移除单空格误切标题正则并补齐 URL/前缀去重；`sw.js` 升级至 `nw-cache-v30`。

## 2026-12-20 (v4.0.0)：四页定版重构（去冗余弹窗/悬浮钮、作者行、跨源去重、镜像测速、更新说明刷新）

- 发现页口径：移除死链源 `src-52pojie`；`综合` 仅按时间混排 + 跨源标题相似度去重（2-gram Dice >= 0.62）+ 单源轮转打散，取消跨源热度混排；`热度/最新` 仅单源内生效；新增卡片「不感兴趣」本地持久化与撤销；取消右下角悬浮刷新按钮，改为下拉刷新 + 点击当前底栏图标刷新。
- 应用页重构：删除「功能增强」页与「获取」弹窗；统一 `<AppCard>` 复用在「高星热门」和「我的软件源」；补全作者行（GitHub owner / AltSource `developerName` / F-Droid `authorName`）、元信息去汉字与日期右对齐、图标跳仓库、展开看更新说明；仅 iOS `.ipa` 提供 `loadcontroller://import` 一键转 LCSign（无 `sha256` 先省略），安卓无 `.apk` 按钮标「发布页」；合并「推荐源 + 添加社区源」为单卡；取消自填 TG 频道，预置 `t.me/iOSAWJ` 只读解析（当前未开启网页预览，诚实说明不造假）。
- 私服页重构：取消双榜，仅按 Docker Hub 拉取量降序，无拉取量项目沉底并显示 `—`；新增 GitHub owner 头像与作者行，缩小分类并入元信息；AI 部署词收进展开详情，先展示最新 Release 更新说明；修复 `sync-docker.mjs` 每轮强制刷新 Release tag/body/publishedAt。
- 我的页与全局壳层：移除「我的软件源」、偏好设置平台切换及「检查更新」菜单行；「镜像下载加速」（自动并发测速剔除失败项、全败回退直连、支持手动覆盖）与「新手引导（含怎么装）」移至外部；底部版本号点击检查更新，打开网页自动检测新版提示刷新；底栏改为高不透明 `.nw-tabbar` + 渐变防透遮罩；`sw.js` 升级至 `nw-cache-v31`。

## 2026-12-20 (v4.1.0)：验收修正 + 底栏五页拆分（发现/应用/私服/收藏/设置）

- 五页架构：底栏由四栏拆分为五栏（`发现 / 应用 / 私服 / 收藏 / 设置`），`/favorites` 独立承载统计与直接展开收藏列表，`/settings` 独立承载纯设置项与外部内联新手引导（无站内弹窗）；原 `/me` 重定向兼容；全站副标题统一保留口号「推开门，就是新世界」。
- 发现页规则：`综合` 仅按最新时间混排并取消全页排序开关；默认精选 4 源开启、其余默认关闭（`feedSourcesVersion: 4` 迁移旧缓存）；隐藏条目同时持久化 `id` + 标准化标题指纹，刷新不回弹；秀儿科技启用 `pureAdFilterOnly` 保留优质自荐贴、仅拦纯广告与导流。
- 应用与私服统一：元信息行统一为「缩小分类胶囊 + 版本胶囊 + 体积胶囊 + 右对齐日期」；`ReleaseNotesView` 纯 React 安全渲染 Markdown（无 `##` 标记，官方中文说明优先）；`sync-ios.mjs` 强制对齐卡片版本与下载/LCSign `.ipa` URL（0 错位）；取消「未装LCSign请复制直链」；「我的软件源」改名「自定义源」，移除 Telegram 频道源与 `iOSAWJ` 预置，订阅卡默认折叠；私服展开详情补齐 `Docker Hub` 链接。
- 缓存与测速：`sw.js` 升至 `nw-cache-v32`，运行时 `/data/*.json` 改为 Network-First 避免旧缓存导致作者/版本回弹；镜像测速后自动启用最快可用源并保持开关状态与显示源 100% 一致。

## 2026-12-20 (v4.2.0)：官方双语中文解析、移除隐藏、站内引导弹窗、统一可更新卡片

- 双语官方中文优先：`lib.mjs` 在截断前提取中文段并支持外链仓库官方 `CHANGELOG_ZH-CN.md`（如 `GestaltX` / `Facet`）及同页英前中后/中前英后格式；无官方中文保留英文，严禁机翻冒充。`ReleaseNotesView.tsx` 同步升级。
- 移除发现隐藏与偏好保护：彻底删除发现页 `EyeOff` / 隐藏逻辑及 `nw:hidden-feed:v1`；撤销 `feedSourcesVersion === 4` 对用户已手动开启 `enabledFeedSources` 的重置。
- 秀儿按源过滤：`"自荐"` 放回全局 `adKeywords` 保护默认四源（0 命中）；`tg-jianjiao`（`pureAdFilterOnly`）修正「无广告/去广告/跳过视频广告」误杀并增加 1 页 `?before=` 翻页兜底，稳定产出 20 条干净内容。
- 站内引导弹窗与兼容路由：设置页三套新手引导改为站内 `OnboardingModal` 弹窗（移除全部 `/guides/` 外跳链接，零首访强弹）；旧 `/me` 默认重定向至 `/settings`（带 `filter=updatable|downloaded` 跳 `/favorites`）；本地存储启动主动清除残留 `t.me` / `telegram` 自定义源。
- 统一可更新卡片与精简排序：抽取 `DockerCard.tsx` 与 `SelfhostHub` / `FavoritesPanel` 共用；`AppCard` / `DockerCard` 统一使用金色 `可更新` 胶囊与 `已下载 vX → 最新 vY` 对比行；收藏页直接按统一卡片格式渲染（可更新置顶 + 收藏时间倒序）；应用页删除 `按热度 / 按时间` 切换按钮；`sw.js` 升级至 `nw-cache-v33`。

## 2026-12-20 (v4.3.0)：UI 美化与性能优化（对比度/平滑展开/暖金锚点/JSON 拆离/图片缓存）

- UI 美化：浅色模式 `--nw-muted` 加深至 `#525c6e`、`--nw-gold` 加深至 `#a6741b` 提升强光可读性；新增原生 CSS Grid `.nw-collapse` 平滑展开过渡（兼容 `prefers-reduced-motion`）；收藏页待更新卡片增加 `.nw-card-updatable` 3px 暖金左侧强调条。
- 数据拆离与按需加载：管线 `writeCatalogWithSplitNotes` 保留全量 `ios/android/docker.json` 兼容，同步产出紧凑 `*-index.json`（总首屏 `628.2KB → 278.1KB`，减重 **56%**）与规范化 `*-notes.json` 字典；前端与 `AppLayout.astro` 全局徽章检查全部改拉 `*-index.json`，点击展开卡片时通过 `fetchReleaseNotesForItem` 按需懒加载并内存缓存（并发去重）。
- SW 缓存升级：`sw.js` 升级 `nw-cache-v34` 预缓存 `*-index.json`，新增 `nw-img-v1` 有限容量（`120` 条 FIFO）跨源图标/头像缓存（纯前端 Cache API，不触碰服务端代理红线）。

## 2026-12-23 (feat/ipa-mvp · 第 1 段)：Capacitor 9 SwiftUI + SPM 脚手架拍板落地

- 路线锁定：按 `docs/IPA-MVP.md` 采用 Capacitor 9（`@capacitor/core` / `ios` / `cli` `^9.2.1`，`app` / `browser` / `status-bar` `^9.0.3`），SwiftUI `@main` 入口 + 纯 SPM 依赖，最低系统版本 **iOS 16.0**，复用现有 Astro `dist/` 双形态运行，禁止分叉前端。
- 分支与标识：在 `feat/ipa-mvp` 推进，保持 `main` 与线上 PWA 发布完全隔离。Bundle ID 采用 `app.newworld.ios`（签名/LCSign 阶段可自由改写）；`Info.plist` 预留 `LSApplicationQueriesSchemes: [loadcontroller]` 与 `CFBundleURLTypes: [newworld]` 供第 2/3 段接入。
- 原生桥与零假状态：新增 `src/lib/native/`，`pushNotifications` / `icloudSync` / `appGroup` 均以能力探测结果严格置 `false`、无假入口；原生壳通过 `CapacitorHttp` 拉取线上同源数据并兜底随包 `/data/*` 快照，外链经 `@capacitor/browser`（`SFSafariViewController`）打开，自动同步状态栏前景色，并在 WKWebView 中跳过 Service Worker 注册与 Web 刷新横幅。
- 互通与图标：备份导入补全恢复 `enabledFeedSources` 与 `appIcon` 确保 PWA/IPA JSON 无损互通；由 `public/icons/icon-1024.png` 生成 18 个不透明 RGB iOS AppIcon PNG；Windows 无 symlink 权限时忽略 `App/CapApp-SPM/symlinks`，由 macOS runner `cap sync ios` 管理。

## 2026-12-23 (feat/ipa-mvp · 第 2 段)：离线缓存 + 本地通知 + LCSign 回退 + 最小 macOS 编译验证

- 条件修复：`Info.plist` 的 `CFBundleDisplayName` 规范为 Tab 缩进字面量 `新世界`（无 BOM），`CFBundleDevelopmentRegion` 设为 `zh_CN`。
- 离线缓存与恢复刷新：新增 `IndexedDB`（`nw-offline-cache-v1`）承载 Network-First 缓存兜底与 timestamps（原生壳末级兜底随包快照），`#nw-offline-banner` 在线零占位、离线标明缓存时间，恢复联网/前台自动触发当前页（含收藏页）`nw:tab-refresh`。
- 本地更新通知：新增纯 SPM 插件 `@capacitor/local-notifications@^9.0.1`（无 APNs），仅原生端具备能力时在设置页展示开关与手动检查按钮（Web PWA 隐藏零假入口）；启动检查 + 切回前台每日最多 1 次，按 `canonicalId -> latestVersion` 持久化去重，点击直达 `/favorites?filter=updatable`。
- LCSign 回退：新增纯 SPM 插件 `@capacitor/app-launcher@^9.0.3`，原生 iOS 用 `canOpenUrl('loadcontroller://')` 探测、Web/Safari 用 1.1s 可见性检测回退复制 `.ipa` 直链，且均自动入藏记录 `downloadedVersion`。
- 提前暴露编译风险：新增仅 `workflow_dispatch` 的 `.github/workflows/build-ipa.yml`（`macos-15`），验证 `cap sync ios` + `plutil` + `xcodebuild` 无签名编译并上传 `newworld-unsigned-check.ipa` artifact（第 4 段再补 tag Release 与 LCSign 源同步）。`tsconfig.json` `exclude` 加入 `"ios"`。


## 2026-12-23 (feat/ipa-mvp · 第 3 段)：分享扩展导入源 + 数据契约 `schemaVersion: 1` + CI Node 24 修复

- 分享扩展降级方案：新增 `ios/App/ShareExtension`（纯 UIKit + `UniformTypeIdentifiers`，`APPLICATION_EXTENSION_API_ONLY = YES`），不强依赖 App Group 能力（便于自签改 Bundle ID），经 `newworld://import-source?url=...` 交回主 App 实时解析；原生端使用 `CapacitorHttp.get` 避开 WKWebView CORS，Web PWA 保持纯浏览器 `fetch()`（严禁服务端代理）。坏链接/非法协议（非 `https://`、Telegram 域名等）只弹人话错误、不写入坏数据。
- 数据契约版本化：`scripts/pipeline/lib.mjs` 与 `sync-feed.mjs` 及全部 31 个 `public/data/**/*.json` 统一增加 `schemaVersion: 1`、`generatedAt` 及可选 `minAppVersion`，同时保留既有 `version` 与 `updatedAt`；客户端采用容错解析（缺省视为 `1`、忽略未知字段），高版本或 `minAppVersion` 不满足时仅展示可关闭非阻塞横幅 `#nw-schema-banner`，绝不白屏。规范同步写入 `DATA_CONTRACT.md`。
- CI Node 24 与共享 Scheme：定位 run `51314025526` 失败根因为 `@capacitor/cli@9.2.1` 要求 Node `>=24.0.0` 而 workflow 使用 Node 22；升级 `.github/workflows/build-ipa.yml` 为 `node-version: 24`，补充 `xcodebuild` 失败注解汇总与 `ShareExtension.appex` 产物校验，并补齐共享 `ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme`。


## 2026-12-23 (feat/ipa-mvp · 第 4 段)：Tag 驱动无签名 IPA Release 与 `ipa-source` 同步契约

- 触发隔离：`.github/workflows/build-ipa.yml` 改为 `workflow_dispatch`（可选 `version`）+ `push: tags: ['ipa-v*']`，移除分支 push 触发，确保常规提交与每小时 `sync-data.yml` 不触发 macOS 构建，三套 workflow 互不阻塞。
- 版本与双留：由 tag 自动推导 `MARKETING_VERSION` 并通过 `PlistBuddy` 双重校验主包与 `ShareExtension.appex` 版本一致、断言无 `embedded.mobileprovision`；产物同时留存 Actions artifact（30 天）与 GitHub Release（`.ipa` + `.sha256` + 完整签名与移除扩展说明，支持幂等覆盖）。工程基准 `MARKETING_VERSION` 对齐 `0.1.0`。
- `ipa-source` 同步契约：本地 Deploy Key 仅限 `capbeard/newworld` 写入，无法直推 `capbeard/ipa-source`。由 Muse/站长将 `capbeard/newworld` 的真实 Release 条目写入 `capbeard/ipa-source/apps.json`，并同步处理 star 保活与 `clean_version()` 对 `ipa-v` 前缀的剥离，确保每小时 `update-source.yml` 自动刷新 `lcsign.json` 不误删不误显。


## 2026-12-23 (feat/ipa-mvp · `ipa-v0.1.1`)：修复 iOS 原生壳无扩展名路由跳转（方案 A）

- 根因：iOS 27.3 / iPhone 17 真机实测 `ipa-v0.1.0` 时，Capacitor 本地静态服务器（`capacitor://localhost`）无 Cloudflare 307 层，对无扩展名路径一律回退根 `index.html`，导致底栏 `/apps`、`/selfhost`、`/favorites`、`/settings` 全部落回发现页。
- 决定：采用方案 A，不改动 Astro `build.format`。新增 `src/lib/native/internalLinks.ts`（仅 `isNativeApp()` 生效），同源判定基于 `protocol + host`，在冒泡阶段将同源无扩展名非根路径改写为 `<path>/index.html` 并保留 query/hash（保留激活态底栏回顶与 `nw:tab-refresh`）；`notifications.ts`、`shareImport.ts`、`offlineBanner.ts` 统一复用；`AppLayout.astro` 与旧路径重定向页兼容 `/index.html`。
- 发版：保留 `ipa-v0.1.0` 不覆盖，新建 annotated tag `ipa-v0.1.1` 出新包验证真机底栏与深链跳转。


## 2026-12-23 (feat/ipa-mvp · `ipa-v0.2.0`)：Polaris 品牌升级、四底栏、设置清理与多签名工具切换

- 品牌与标识：产品更名为 **Polaris**（口号「跟着北极星，找好应用」），启用浅色/深色双版北极星图标（iOS Xcode 16 Universal 1024×1024 `luminosity: dark`；PWA 随主题与系统自动切换）。仓库名、频道、Bundle ID（`app.newworld.ios`）、`newworld://` Scheme 与 `nw:*` 存储键保持不变，确保旧链接与备份兼容。
- 定位聚焦与导航：底栏精简为四页（发现 / 应用 / 收藏 / 设置），私服容器完整保留并收进「设置 -> 进阶 -> 私服容器」，原生壳经 `internalLinks.ts` 自动适配 `/selfhost/index.html`。
- 设置页清理与版本注入：版本号改由构建期 `__APP_VERSION__` 注入（CI 同步 tag），彻底移除 Bot 假绑定入口，引导改名「使用说明」且不自动弹出；镜像加速默认开启并自动测速（全不通透明回退直连），设置页只留单一开关。
- 多签名工具长按切换：经源码/官方文档核验后接入 LCSign、Feather（`feather://install/<raw https://>` 明文未编码）、SideStore、AltStore、TrollStore（`apple-magnifier://`）；短按直达默认工具，长按切换并记住为默认，未装保留复制直链回退。未核验闭源工具不纳入。
- 发现页缩短路径：卡片提供一键收藏，命中站内目录的应用支持「直达应用」跳至 `/apps?app=<canonicalId>` 并自动展开详情。


## 2026-12-24 (feat/ipa-mvp · `ipa-v0.2.1`)：仓库更名 Polaris、引导迁 README、去顶栏与状态栏防透

- **仓库更名与 URL 清理**：站长已将 GitHub 仓库由 `capbeard/newworld` 更名为 `capbeard/polaris`（描述同步为「Polaris — 跟着北极星，找好应用。第三方应用发现、收藏与下载。」）。本地 `origin` 已切换至 `git@github.com:capbeard/polaris.git`，仓内硬编码旧仓库 URL（`site.json`、`src/lib/data.ts`、`src/lib/mirror.ts`、`scripts/pipeline/check-links.mjs`、`scripts/pipeline/lib.mjs` 等）与剩余用户可见旧名（「新世界 JSON」等）全部更新为 `Polaris` / `capbeard/polaris`，不依赖 GitHub 重定向。
- **分支合并策略**：`origin/main`（`d6fa975`）仅含每小时管线数据提交（22 个 `public/data/apps/**` 与 `public/data/feed/**` JSON），已合入 `feat/ipa-mvp`（合并提交 `611480d`），冲突的 6 个 `index`/`notes` 文件采用 `main` 最新数据并统一补齐 `schemaVersion: 1` 与 `generatedAt`，`public/data/config/site.json` 保留 Polaris 配置；`main` 保持不动以保障现有 PWA。
- **新手引导迁出应用至 README**：删除 `src/components/OnboardingModal.tsx` 及无引用旧组件 `MePanel.tsx`、`RoadmapGuideSheet.tsx`；移除设置页「使用说明」三按钮卡片，改为唯一外链「新手指南（README）」直达仓库主页 `#快速上手`；`README.md` 完整重写为 Polaris 首页与四步快速上手指南（安装 IPA / 添加软件源 / 收藏与下载追踪 / 长按切换签名工具）。保留 `UserPrefs.onboarding` 可选字段以兼容旧 JSON 备份导入。
- **去顶栏与顶部防透遮罩**：移除 `AppLayout.astro` 顶部品牌 `<header>`（图标 + Polaris + 口号），所有页面直达内容（品牌保留在设置页关于弹窗与 README）；新增固定 `.nw-status-backdrop`（`fixed top-0 inset-x-0 z-30 h-[env(safe-area-inset-top)]`）适配深浅双色毛玻璃/近不透明底，同步更新 `meta[name="theme-color"]`（深色 `#090b10` / 浅色 `#f2f2f7`）；`DiscoverFeed` / `AppsHub` / `SelfhostHub` 吸顶筛选栏改为 `sticky top-[env(safe-area-inset-top)]` 紧贴安全区下沿。
- **保留与外部待办**：Bundle ID（`app.newworld.ios` / `.ShareExtension`）、`newworld://` Scheme、`nw:*` 存储键、四底栏、进阶私服、深浅双版图标、镜像加速默认开启与长按 5 款签名工具全部保持不变。仓外引用（`capbeard/ipa-source` 下载链接、Cloudflare Workers Git 连接与 `newworld.finn199502.workers.dev`、Telegram `@newworld_app*`、Deploy Key 标题）不在本仓修改范围，已列清单交站长/Muse 处理。


## 2026-12-24 (feat/ipa-mvp · `v0.3.0`)：架构收口、Bundle ID 改名 `app.polaris.ios`、体验精修与桌面端适配

- **砍掉私服容器与 3 底栏收口**：彻底移除 `设置 → 进阶 → 私服容器`、`/selfhost`、`/build`、`DockerCard`、`SelfhostHub`、`pipeline:docker`、Docker JSON 数据与相关指南。根路由 `/` 直接展示「应用」主页面，底栏精简为 3 项（应用 / 收藏 / 设置）；旧路径 `/apps`、`/sideload` 自动重定向至 `/`。
- **极简品牌头与「今日种草」收编**：仅在 `/` 吸顶顶栏左侧放置北极星图标 + `<h1>Polaris</h1>`（无口号，不增加顶栏高度）。信息流源严格精简为 6 个（默认开启：小众软件 / 异次元 / 少数派；可选开启：Widget / 秀儿科技 / 开源中国），裁撤其余 9 个源并本地化全部 6 枚源图标，收编为「应用」页顶部紧凑可折叠「今日种草」横滑条，仅保留已读置灰、收藏、直达原链、一键搜应用 4 个动作。
- **命名与包名彻底收口**：Bundle ID 正式改名为 `app.polaris.ios` 与 `app.polaris.ios.ShareExtension`；URL Scheme 注册 `polaris://` 并双注册 `newworld://` 过渡一个版本；`localStorage` 由 `nw:*` 自动无损迁移至 `polaris:*`（校验后删旧键），备份导出升为 `version: 4` 并双读兼容旧字段；SW 缓存升级为 `polaris-cache-v1` / `polaris-img-v1`；IndexedDB、事件名、CSS 变量与类名统一改为 `polaris`。
- **域名与外部入口**：按站长拍板，设置页隐藏 Telegram 群组入口（清理硬编码 `@newworld_app` 回退与「待站长填地址」文案）；Cloudflare Workers 服务名切至 `polaris`（`https://polaris.finn199502.workers.dev`），新增 `worker/index.ts` 通过 `ENABLE_LEGACY_REDIRECT` 开关控制旧域名 301 跳转。
- **核心体验与桌面端优化**：设置页使用构建时静态 `site.json` 初始渲染消除 CLS；镜像加速先显示 `自动择优 · 测速中…`，完成显示节点与实测毫秒延迟并支持重测；收藏离线快照持久化完整元数据（图标/版本/Star/体积/更新时间/作者/仓库）并在收藏页复用 `AppCard`；转签名主按钮升级为分裂按钮（Split Button）并在设置页新增「默认签名工具」；`>=1024px` 放宽至 `880px` 双列网格，新增 `Esc` / `/` / `Cmd+K` 快捷键、主题同步细滚动条与横向胶囊右侧渐隐遮罩。


## 2026-12-24 (feat/ipa-mvp · `ipa-v0.3.1`)：彻底砍掉「今日种草」与 Telegram 推送残留，回归纯净应用目录

- **站长拍板砍掉「今日种草」（取代 v0.3.0 的 6 源收编方案）**：不再重做、不留隐藏开关/折叠入口/占位提示。「应用」页回归纯粹的高星应用目录（搜索 + 分类 + 列表直达首屏），产品结构固定为 **应用 / 收藏 / 设置** 三底栏。
- **全面清理代码、管线与静态数据**：
  - UI/数据层：删除 `DailyPicksStrip.tsx`、`src/lib/feedDedupe.ts`、`src/lib/data.ts` 中全部 `fetchFeed*`/`normalizeFeedItem`/`mapLegacyFeedCategory`、`src/types/contract.ts` 中全部 Feed 类型与 `FEED_CATEGORY_META`；`FavoritesPanel` 与 `ReviewFavoriteModal` 不再拉取 `feed/latest.json`。
  - 存储与向后兼容：`src/lib/storage.ts` 移除 `VALID_DISCOVER_SOURCE_IDS`/`DEFAULT_DISCOVER_SOURCE_IDS`、`readPicks`/`dailyPicksCollapsed`、`enabledFeedSources`/`feedSourcesVersion`，并在启动迁移中一次性清理孤儿键 `polaris:read-picks:v1`、`polaris:daily-picks-collapsed:v1`（含 `nw:` 旧名）；保留 `FavoriteType` 中的 `'feed'` 枚举，确保导入含 `feed` 收藏与 `enabledFeedSources` 的旧备份 JSON 不崩溃、不丢失既有应用/教程收藏。
  - 管线与 Telegram 残留：删除 `sync-feed.mjs`、`notify-telegram.mjs`、`alert-failure.mjs`、`polishFeedWithGeminiIfConfigured`、`package.json` 的 `pipeline:feed`/`pipeline:notify`；`run-all.mjs` 仅保留 `sync-ios.mjs` + `sync-android.mjs`；`sources.config.json` 移除 `discoverSources`、`adKeywords` 及 feed-only 阈值；`.github/workflows/sync-data.yml` 移除 Telegram/Gemini Secrets 与告警步骤。
  - 数据与资源：删除 `data/feed/**`、`public/data/feed/**` 及 6 枚 feed 专属源图标（保留 `github.png`）；`public/sw.js` 缓存升至 `polaris-cache-v2` 并移除旧 feed 预缓存路径。
- **保持不变**：三底栏、iOS/安卓切换、搜索与 GitHub 搜索、自定义源、镜像默认开、分裂按钮与长按 5 款签名工具、`app.polaris.ios` Bundle ID、双 URL Scheme（`polaris://` + `newworld://`）、顶部状态栏防透遮罩及 Cloudflare 生产域名配置。


## 2026-12-24 (main · v0.3.2)：生产域名迁至 polaris、旧域 301 跳转桩与全屏弹窗 Portal 规范

- **Cloudflare Workers 生产域名切换**：正式生产服务切换为 `polaris`（`https://polaris.finn199502.workers.dev/`，`wrangler.jsonc` 中 `name: "polaris"`，由 `Workers Builds: polaris` 唯一承接 `main` 自动构建）。旧服务 `newworld`（`https://newworld.finn199502.workers.dev/`）已断开 Git 自动部署，仅保留为独立 301 跳转桩（`ENABLE_LEGACY_REDIRECT=true` + `assets.run_worker_first=true`），将全部请求（含子路径）301 重定向至新域名。
- **全屏弹窗 Portal UI 规范**：全仓所有全屏弹窗、抽屉与 Sheet（`fixed inset-0`）强制通过 `src/components/ModalPortal.tsx`（`createPortal(..., document.body)`，层级 `z-[100]`，引用计数锁定 `body`/`html` 滚动，并阻断 `onPointerDown`/`onClick` 冒泡）挂载；严禁将弹窗嵌套在 `.polaris-card-press` 或任何带 `transform` 动画的卡片节点内，避免 iOS WKWebView 中因父级 `:active` 触发 `transform: scale(...)` 破坏 `fixed` 包含块而导致的剧烈闪烁与点击错位。Toast 提示层统一使用 `z-[110]` 确保不被弹窗遮挡。


## 2026-12-24 (main · v0.3.3)：防放大与搜索净化、分段指标条、ETag 实时追更、零闪烁水合与对外 Slogan 统一

- **iOS 防放大与 GitHub 公开搜索净化**：全站 `<input>`/`<textarea>` 移动端字号严格使用 `text-[16px] lg:text-xs`，`AppLayout.astro` viewport 增加 `maximum-scale=1, viewport-fit=cover`；GitHub 搜索卡片对齐 `AppCard`（补 Star 图标、头像与版本徽章）并增加 `overflow-x-hidden`、`break-all min-w-0`，在 iOS/安卓模式下优先检查 `.ipa`/`.apk` Release 资产，将 `homebrew-*`/CLI/dotfiles 等噪音仓库折叠收纳（缓存键升至 `polaris:gh-search-cache:v2`）。
- **收藏页 Segmented Metric Bar 与消红点闭环**：顶部统计与筛选二合一为单条 3 格毛玻璃分段指标条（`全部` / `已下载` / `可更新`），空收藏夹隐藏统计条与搜索框。`FavoriteRecord` 新增可选 `ignoredVersion`，卡片提供「标为已装」「跳过此版」，`可更新` 列表顶部提供「全部标为已装」，应用内下载/转签自动推进 `downloadedVersion` 并清除 `ignoredVersion`，本地通知与底栏红点统一复用该判定。
- **零后端 ETag 实时追更与本地 GitHub PAT**：新增 `src/lib/githubReleases.ts`，收藏页支持手动「检查更新」与 30 分钟静默自动核对（并发 4，持久化 `ETag` 发送 `If-None-Match` 命中 `304` 不耗限额）；「设置 → 进阶」提供可选本地 `GitHub Personal Access Token`（仅存 `polaris:github-pat:v1`，绝不随备份导出，不经任何服务端，将限额提至 5,000 次/小时）。主目录文案改为诚实的 `目录同步于 X 前`。
- **零水合闪烁**：`/favorites` 与 `/settings` 改用 `client:only="react"` + 中性骨架 fallback，组件首帧同步读取 `localStorage`，彻底消除 `0 → 1` 与 `LCSign → Feather` 跳变。
- **TeleStore 兼容、对外 Slogan 与域名规划**：`url.ts`/`altsource.ts` 增强对含空格/中文 `https://` URL、缺失 `bundleIdentifier`、字符串 `size`/数字 `version` 的容错及明确错误提示；对外 Slogan（`<title>`、`description`、OG、Manifest、`设置 → 关于`、`README.md`）统一为 **「Polaris — 开源应用与侧载雷达 / Open-source app & sideload radar.」**，首页 `/` 顶栏严格维持极简 `[北极星图标] Polaris` 不加口号。个人域名 `fnhubx.com` 留待终版定型后绑定，本轮不动生产路由与 `wrangler.jsonc`。


## 2026-12-24 (main · v0.3.3 出包前精修)：浅色极黑主题规范、Sticky View、源图标与直链镜像修正

- **浅色模式色彩规范（深色黑金保持不变）**：建立语义 Token `--polaris-primary-bg/fg`、`--polaris-nav-active-bg/fg`、`--polaris-segment-active-bg/fg/sub` 与 `--polaris-amber(-on-primary)`。深色模式维持黑底 + `#f5c04f` 暖金不变；浅色模式主按钮与大块选中态（「高星热门 / 自定义源」「iOS / 安卓」「下载」、分段指标条激活态、设置开关/保存、确认操作）统一改为 **深炭黑 `#111318` + 纯白字 `#FFFFFF`**；底部毛玻璃导航激活态改为 `rgba(17, 19, 24, 0.06)` + `#111318` 图标文字；暖琥珀 `#D97706` 退居极小面积语义点缀（如「可更新」圆点与微描边/淡底标签），在炭黑激活底上使用 `#f5c04f` 保证对比可读。
- **体验收口与管线修正**：新增 `polaris:apps-tab:v1` 记住上次「高星热门 / 自定义源」视图（仅当前平台有源时恢复）；自定义源已有订阅时默认折叠表单，顶部保留紧凑 `管理源 (N)` / `+ 添加源` 栏；源及源内应用完整解析 `iconURL` / `icon` / `icon_url` 与 `tintColor`（`referrerPolicy="no-referrer"` + 优雅首字母回退并持久化离线快照）；`isGitHubDownloadUrl` 严格限定仅对 `/releases/download/` 及 GitHub 二进制资产 CDN 套镜像前缀，禁止代理 `/releases/tag/` HTML 发布页；安卓 APK 架构匹配优先级调整为 `arm64-v8a` > `universal`/无架构 > `armeabi-v7a`/`arm32v7`。


## 2026-12-24 (main · v0.3.3 最终补丁与出包规范)

- **全站操作栏与桌面端收口**：`AppCard` 统一为 `390px` 严格单行操作栏（iOS 左侧次操作组 `[收藏][复制][下载]` 恢复中文标签，右侧独放实心分裂按钮 `[LCSign | ▾]` 且仅显示英文简称；安卓保持左侧 `[收藏][复制]`、右侧实心 `[下载]`）。自定义源列表补齐 PC 端双列网格；搜索框补齐一键清空按钮；设置页按使用频率重排为 3 组并补齐 `Bell` / GitHub 左侧图标对齐基线。
- **私网/局域网 HTTP 源与 SWR 刷新机制**：放宽自定义源 URL 校验支持 `http://`（兼容 Tailscale `100.x`、局域网、`localhost`、`*.local` 与端口）；iOS 端走原生 `CapacitorHttp` 并在 `Info.plist` 启用 `NSAllowsArbitraryLoads=true`，HTTPS 网页版直连受阻时给出精确 Mixed Content 引导提示。新增 `customSourceCache.ts`（`polaris:custom-source-cache:v1`）：切至自定义源优先 0ms 渲染缓存，单源与顶部「全部刷新」强制绕缓存并 Toast 反馈结果，超过 30 分钟后台静默刷新（静默失败不弹报错 Toast）。
- **默认跟随系统与自身图标回退**：新用户默认主题由 `dark` 改为 `system`（`AppLayout.astro` 防闪烁脚本与 `storage.ts` 同步更新，老用户已选偏好不变）。当自定义源内的 Polaris 自身条目返回 GitHub 默认头像时，前端自动回退为本地自适应北极星图标，并发布静态 `/apple-touch-icon.png` 供上游 `ipa-source` 直接引用。
- **重打 Tag 自动公开发版**：`build-ipa.yml` 的 `gh release edit` 强制追加 `--draft=false --tag "${TAG_NAME}"` 并同步 v0.3.3 更新日志，避免重打 tag 后 GitHub 将旧 Release 转为草稿导致新产物停留在 Draft 状态。


## 2026-12-25 (main · v0.4.0)：无限应用库闭环、隐藏装机热度、收藏即追踪、跨源搜索与原生微质感

- **搜 GitHub → 无限应用库与隐藏热度排序**：GitHub 公开搜索结果统一复用 `AppCard`（展开按需解析 Latest Release `.ipa`/`.apk` 资产并启用分裂转签/镜像直链），混排列表才显示 `IPA`/`APK` 微标。管线单次拉取 `/releases?per_page=5` 累加对应平台安装包 `download_count` 生成隐藏字段 `heatScore`（卡片不显数字）；「高星热门」更名「精选库」，新增 `热度` / `高星` / `最近更新` / `宝藏精选`（`featured: true`）排序筛选；详情抽屉按需懒加载最近 5 个含安装包的 `历史版本`，超过 180 天 / 1 年未发版显示弱色停更预警。
- **收藏即追踪与高频主场重构**：砍掉「已下载」分组，收藏任意应用即记录 `trackedVersion` 纳入更新雷达，转签/下载/`标为已装` 自动推进并消红点；移除站内更新提示弹窗 `#polaris-update-popup`；顶部改为单行 `44px` 两格分段条（`全部 N` | `可更新 M`）+ 并排刷新按钮，支持可更新置顶、常用置顶（Pin）与点击版本对比条直看更新日志。
- **自定义源跨源搜索与克制源生态**：常驻跨源搜索框（命中含折叠源并标注 `来自 XXX 源`）、多源筛选胶囊、主动点击「粘贴并添加」（严禁启动自动读剪贴板）；推荐公开源扩为 4 个官方/开源标杆源并标注「第三方公开源」，非 URL 关键词支持一键检索 `topic:altsource` GitHub 开源源。
- **设置内联化与 iOS 18 原生微质感**：外观改为内联 `浅色 | 深色 | 系统`、新增内联默认首页 `应用 | 收藏`；移除通知行冗余「立即检查」按钮、新增可选「6 天重签提醒」；补齐公开 Telegram 交流反馈群与 GitHub Issues 入口，`capbeard` 仅克制展示于「关于 Polaris」与 `README.md`；补齐 `AppIcon-Tinted.png`（Any/Dark/Tinted 三版）、接入 `@capacitor/haptics` 轻触觉反馈，`ShareExtension` 同时支持导入 JSON 源与 GitHub 仓库。


## 2026-12-25 (main · v0.4.0 出包前瘦身与 Bug 修复)

- **三维纯数学排序与首屏减行**：移除 `宝藏精选` 排序选项与卡片 `精选` 微标，仅保留 `热度`（默认 `heatScore`）、`最近更新`、`高星` 三个正交纯数学维度；将排序收进 `共 N 款` 同行右侧轻量下拉按钮 `按热度 ⌄`（点击外部与 `Esc` 关闭，不被父级裁剪），首页第一张卡片上方严格控制在 4 层以内。
- **管线稳定版过滤**：`fetchGitHubLatestReleaseOnly` 拉取 `per_page=10`，优先选取 `prerelease === false` 且 tag/name 不含 `nightly / dev / canary / snapshot / continuous / daily / master-build / ci-build / alpha / beta / rc` 的正式版；仅在仓库从未发布正式版时回退至最新预发布版，避免日构包刷屏「最近更新」。
- **GitHub 收藏唯一键匹配**：`githubHitToAppEntry` 将 `canonicalId` 规范为 lowercase `owner/repo`；`storage.ts` 中对任意含 GitHub 仓标识的应用禁用 `normalizeAppTitleKey` 模糊标题匹配，严格按 `owner/repo`（或精确非自定义 bundleId）判定是否已收藏，根治 `TwinDesk` 等同名异主仓库收藏状态碰撞。


## 2026-12-25 (main · v0.4.0 发布前 4 项真机体验修复)

- **GitHub 镜像加速默认关闭**：`getDefaultPrefs().mirror.enabled` 改为 `false`，默认严格直连 GitHub 官方源，仅在设置页提示直连困难时按需开启，避免海外网络或已开启代理的用户在下载/转签时被镜像节点卡住。
- **更新说明 5s 超时与 4 态机**：`fetchLatestGitHubReleaseBody` 与 `fetchReleaseNotesWithStatus` 统一加 5s `AbortController` 超时保护（仅缓存 `success`/`empty`，不缓存 `error` 以便重试）；`AppCard` 清理 `useEffect` 不稳定引用依赖，严格渲染 `loading` / `success` / `empty`（「该版本暂无更新说明」）/ `error`（错误原因 + 「重试」按钮），绝不阻塞下方「前往官方仓库」与「历史版本」。
- **自定义源支持 Android `.apk`**：扩展现有 AltSource / Polaris JSON 解析器识别 `.apk` 链接、`apkURL`、`platform: "android"` 与 `type: "apk"`（不接入 F-Droid 巨型 `index-v2.json`）；`.apk` 条目自动隐藏 `[LCSign | ▾]` 转签按钮并切换右侧为实心 `[下载]`，展示平台徽标，且 `FavoritesPanel`、`AppLayout` 底栏红点与本地通知均合并 `customSourceCache` 实时追踪版本。
- **GitHub Token 真实 `/rate_limit` 校验**：取消「非空即静态显示 `5,000 次/时`」逻辑；点击「保存」先携带 Bearer Token 请求 `GET /rate_limit`（5s 超时，不消耗配额，绝不打印日志或随备份导出）；`200` 展示真实剩余额度、`401/403` 拒绝保存并红字报错、`network-error` 允许先存本地并诚实提示待验证，同时提供「测试」按钮与展开静默刷新。

## 2026-12-25 · v0.4.1 收藏降噪与暂停追踪

- 收藏卡片正常状态静默，仅在发现新版本时醒目展示更新对比条，消灭假红点噪音。
- 展开区新增单应用「暂停追踪」开关：暂停后不计入可更新、不亮红点、跳过联网检查与本地通知。
- 收藏严格按「可更新 > 已置顶 > 普通」三层排序，未置顶卡片不显示空心钉子。
- 2 个及以上自定义源默认折叠为紧凑概览卡，并记忆会话内选中源。

## 2026-12-25 · v0.4.2 液态玻璃与分体底栏

- 视觉体系升级：浅色苹果冷灰 `#F2F2F7` + 纯白卡片 + 曜石黑主按钮，深色 `#090B10` + 卡片顶部 1px 镜面高光；固定悬浮层（顶栏、底栏、弹窗、Toast）启用 `blur(24px) saturate(180%)` 液态玻璃，滚动卡片零模糊滤镜保 120Hz；卡片移除彩色胶囊，收敛为一行纯文字元数据与无框实心星标。
- 分体底栏：左侧 3 栏胶囊 Dock（Apple 层级化双层透叠定制图标）+ 右侧等高 54px 独立正圆液态玻璃搜索按钮；全局搜索浮层按「收藏 / 已订自定义源 / 精选库 / GitHub 公开仓库」四维分组实时检索，支持 `/`、`Cmd/Ctrl+K` 唤起；三页顶部冗余搜索框移除。
- 全新 A+ 极简光学切面应用图标（北极星 + 单道雷达缺口弧线 + 暖金锁相点，8 切面无接缝），同步 iOS 18 Light / Dark / Tinted 三版与 Web/PWA 全尺寸资产。
- ATS 保持开启（`NSAllowsArbitraryLoads`），以支持 Tailscale / 局域网 `http://` 自定义源直连；公网源仍由前端 URL 白名单分级约束。
