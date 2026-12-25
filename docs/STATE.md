# STATE — Polaris 当前状态

更新：2026-12-25（Antigravity · **Polaris v0.4.3**：数据可信度修复、iOS 中文简介与管线防呆闸门、卡片 2 行截断与零依赖单测，分支 `main`）

- 仓库地址：https://github.com/capbeard/polaris
- 生产域名：https://polaris.finn199502.workers.dev/（`wrangler.jsonc` 服务名 `polaris`，GitHub 唯一自动构建检查为 `Workers Builds: polaris`）
- 旧域名 301 跳转桩：https://newworld.finn199502.workers.dev/（已断开 Git 自动部署，仅保留为 301 跳转桩：`ENABLE_LEGACY_REDIRECT=true` + `assets.run_worker_first=true`）
- 个人自定义域名规划：`fnhubx.com` 留待终版定型后绑定，本轮不操作 DNS / Workers 路由。
- 主分支：`main`（基于 `6c02be9`）
- **产品形态**：纯净第三方应用目录，三底栏 **应用（`/`）/ 收藏（`/favorites`）/ 设置（`/settings`）**；对外 Slogan 统一为 **「Polaris — 开源应用与侧载雷达」**（英文副标 `Open-source app & sideload radar.`），首页顶栏保持极简 `[北极星图标] Polaris` 不加口号。
- **历史 Release**：
  - `ipa-v0.1.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.1.0
  - `ipa-v0.2.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.0
  - `ipa-v0.2.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.1
  - `ipa-v0.3.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.0（Actions run `51539727377`）
  - `ipa-v0.3.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.1（Actions run `51548135064`）
  - `ipa-v0.3.2`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.2（Actions run `51559621967`）
  - `ipa-v0.3.3`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.3
  - `ipa-v0.4.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.4.0（`57cf3f1`，Actions run `51736851261`）
- **现行下线项（v0.3.1 起）**：已彻底下线私服容器（Docker）、「今日种草」、全部 RSS/TG 信息流管线与 Telegram 推送残留；`run-all.mjs` 仅保留 `sync-ios.mjs` + `sync-android.mjs`。
- **Polaris v0.3.3 变更摘要**：
  1. **iOS 搜索防放大 & GitHub 搜索净化**：全站 `<input>`/`<textarea>` 移动端字号设为 `text-[16px] lg:text-xs`，`AppLayout.astro` viewport 补 `maximum-scale=1, viewport-fit=cover`；GitHub 公开搜索容器加 `overflow-x-hidden`、标题 `break-all min-w-0`、卡片对齐 `AppCard`（补 Star 图标、作者头像、版本与 IPA/APK 徽章），缓存升至 `v2`，自动识别并折叠 `homebrew-*` / CLI / dotfiles 等非安装包噪音仓库。
  2. **收藏页分段指标条 & 消红点闭环**：顶部三张统计卡与筛选胶囊合并为一体化 3 格毛玻璃 Segmented Metric Bar（`全部` / `已下载` / `可更新`），空收藏夹隐藏统计条与搜索框；新增 `ignoredVersion` 字段与 `标为已装` / `跳过此版` / `全部标为已装` 操作，Polaris 内下载/转签自动推进 `downloadedVersion` 并清除 `ignoredVersion`。
  3. **ETag 实时追更 & 零闪烁水合**：新增 `src/lib/githubReleases.ts`（并发 4、持久化 `ETag` + `If-None-Match` 省流、30 分钟静默节流），收藏页顶栏新增「检查更新」按钮与诚实时效文案；主目录显示 `目录同步于 X 前`；「设置 → 进阶」新增可选本地 **GitHub Personal Access Token**（仅存 `localStorage`，不随备份导出，限额提至 5,000 次/时）；`/favorites` 与 `/settings` 改为 `client:only="react"` + 同步读取 `localStorage`，消除 `0 → 1` 与 `LCSign → Feather` 闪烁。
  4. **TeleStore 兼容 & 门面装潢**：增强 `url.ts` 与 `altsource.ts` 对缺失 `bundleIdentifier`、中文/空格 URL、字符串 `size`/数字 `version` 的容错及清晰可读的 CORS/超时/JSON 错误提示；`CustomSourcesPanel` 补兼容性说明；统一对外 Slogan 并重构 `README.md` 首屏门面；版本号全仓升至 `0.3.3`。
  5. **出包前最终精修（浅色极黑 + 5 项体验收口）**：深色黑金保持不变，浅色模式主按钮与大块选中态改为 `#111318` 深炭黑 + 白字、底栏激活态改为 `rgba(17,19,24,0.06)` + `#111318`、琥珀 `#D97706` 仅作微点缀；新增 `polaris:apps-tab:v1` 记忆视图；自定义源有订阅默认折叠表单并显示 `管理源 (N)` / `+ 添加源`；补齐源与源内应用图标及 `tintColor` 回退；`isGitHubDownloadUrl` 仅代理 `/releases/download/` 等二进制直链（修复 Joplin 发布页误走镜像）；安卓 APK 架构优先级改为 `arm64-v8a` > `universal`/无架构 > `arm32v7` 并重新同步 `android.json`。
  6. **最终补丁与出包规范（`f9c0e15` → `ea55fe7` + Release 修复）**：自定义源列表 PC 端补齐双列网格、搜索框一键清空按钮、设置页按使用频率重排为 3 组并补齐左侧图标对齐；全站 `AppCard` 操作栏统一单行布局（iOS 左侧 `[收藏][复制][下载]`、右侧实心分裂按钮 `[LCSign | ▾]`；安卓保留右侧 `[下载]`）；支持 Tailscale / 局域网 `http://` 自定义源（iOS 原生 `CapacitorHttp` + `NSAllowsArbitraryLoads=true` 直连，HTTPS 网页端给出明确 Mixed Content 引导）；补齐 Polaris 自身在自定义源中的图标回退与 `/apple-touch-icon.png` 静态资源；新用户默认主题改为 `system`（跟随系统）；新增 `src/lib/customSourceCache.ts`（30 分钟 SWR 缓存、单源与一键全部强刷、后台静默刷新失败不弹报错 Toast）；修复 `build-ipa.yml` 中 `gh release edit` 补充 `--draft=false --tag "${TAG_NAME}"` 并更新 v0.3.3 发版说明，避免重打 tag 后 Release 卡在草稿态。
- **Polaris v0.4.0 变更摘要**：
  1. **搜 GitHub → 无限应用库闭环**：GitHub 公开搜索结果全部升级为一等 `AppCard`，支持一键收藏纳入 ETag 实时追更、展开按需解析 Latest Release 资产（`.ipa` / `.apk`，`arm64-v8a` 优先）、直接唤起 `[LCSign | ▾]` 分裂转签与 GHProxy 镜像直链；混排场景展示克制 `IPA` / `APK` 微标。
  2. **排序引擎、历史版本与停更预警**：管线新增隐藏 `heatScore`（累加最近 5 个 Release 对应平台安装包 `download_count`，卡片不显数字）并优先选取正式稳定版（过滤 `nightly / beta / dev / canary` 日构）；「高星热门」更名「精选库」，移除「宝藏精选」与「精选」徽章，仅保留 `热度` / `最近更新` / `高星` 三维并收进 `共 N 款` 同行轻量下拉 `按热度 ⌄`；详情抽屉按需懒加载最近 5 个含安装包的「历史版本」；超过 180 天 / 1 年未发新版的项目在右侧时间位提示停更预警。
  3. **收藏页高频主场进化**：砍掉「已下载」分组，升级为「收藏即追踪」（收藏即记录 `trackedVersion`）；顶部重构为单行 2 格 `44px` 紧凑分段条（`全部 N` | `可更新 M`）+ 并排「检查更新」按钮；支持可更新自动置顶、常用置顶（Pin）、点击版本对比条直看更新日志。
  4. **自定义源升维**：常驻跨源搜索框（检索全部已订阅源含折叠源并标注 `来自 XXX 源`）、多源筛选胶囊、主动点击「粘贴并添加」（绝不自动读剪贴板）、推荐公开源扩展至 4 个官方/开源标杆源并标「第三方公开源」，非 URL 关键词支持一键检索 GitHub 开源源（`topic:altsource`）。
  5. **设置页精简与 iOS 18 原生微质感**：外观改为内联 `浅色 | 深色 | 系统` 三格分段控件，新增内联「默认首页：`应用 | 收藏`」；移除「本地更新通知」冗余「立即检查」按钮、新增可选「6 天重签提醒」开关；补齐公开 Telegram 交流反馈群与 GitHub Issues 入口；移除站内更新提示弹窗（`#polaris-update-popup`）；配齐 `Any / Dark / Tinted` 三版北极星图标、接入 `@capacitor/haptics` 轻触觉反馈，`ShareExtension` 同时支持导入 JSON 源与 GitHub 仓库。
- **出包前瘦身与 Bug 修复**：GitHub 仓库收藏严格按小写 `owner/repo` 精确匹配，修复同名仓库（如 `TwinDesk`）收藏状态碰撞问题；首页去除独立排序行释放 ~40px 首屏空间。
- **v0.4.0 发布前 4 项真机修复与增强**：
  1. **镜像加速默认关闭**：`getDefaultPrefs().mirror.enabled` 改为 `false`（默认直连 GitHub 官方源，避免海外/代理环境被镜像卡住）；设置页补充 wrap 提示说明。
  2. **更新说明 5 秒超时与 4 态闭环**：`fetchLatestGitHubReleaseBody` 与 `fetchReleaseNotesWithStatus` 统一增加 5s `AbortController` 超时保护；`AppCard` 移除不稳定依赖数组，严格区分 `loading / success / empty / error`（空正文显示「该版本暂无更新说明」，超时/限流/失败立即收起骨架屏并附「重试」按钮，不阻塞下方仓库与历史版本）。
  3. **自定义源支持 Android `.apk`**：复用 AltSource / Polaris JSON 链路识别 `.apk` URL 或显式 `platform: "android"` / `type: "apk"`（不引入 F-Droid 巨型 `index-v2.json`）；`.apk` 卡片自动隐藏 `[LCSign | ▾]`，主按钮切换为实心 `[下载]`；`customSourceCache`、`FavoritesPanel`、底栏红点与本地通知同步支持 `.apk` 自定义源版本追踪。
  4. **GitHub Token 真实 `/rate_limit` 校验**：保存时真实直连 `GET /rate_limit`（5s 超时，不耗配额，绝不输出日志或写入备份）；200 动态展示真实 `剩余 / 总量`，401/403 拒绝保存并红字报错，断网/超时允许本地暂存并提示稍后点击「测试」。
- **Polaris v0.4.1 变更摘要（纯体验精修）**：
  1. **收藏卡片降噪（正常静默、异常显性）**：主卡片移除「已是最新」「已跳过此版」「已暂停追踪」常态灰色横条（释放 ~44px 高度），仅在 `hasUpdate === true` 且未暂停追踪时渲染醒目的版本更新对比条（`有新版本 vX → vY` + `标记已更` / `跳过`）；常态追踪信息收进展开区顶部一行轻量状态栏。
  2. **收藏「暂停追踪」全链路静默**：`FavoriteRecord` 新增可选 `trackingPaused?: boolean`（默认 `false`，兼容旧数据与备份导入导出）；`storage.ts` 新增 `toggleFavoriteTrackingPaused`，`recordDownloadFavorite` 保留该标志；展开区顶部状态行提供「暂停追踪 / 恢复追踪」切换按钮；暂停后 `hasUpdate` 强制为 `false`，不计入可更新数量、不进可更新筛选、不点亮底栏红点、`runLiveCheck` 跳过请求以省 GitHub 配额、`notifications.ts` 不发送本地更新通知。
  3. **「钉（Pin）」三层排序与右上角降噪**：收藏页严格按 `可更新（按最新更新时间倒序）> 已置顶（按 pinnedAt 倒序）> 普通收藏（按 savedAt 倒序）` 排序；未置顶卡片右上角不再显示空心 `Pin` 按钮（置顶/取消置顶操作收进展开区顶部状态行），仅已置顶卡片右上角常驻克制的实心小钉子（点击可直接取消置顶）。
  4. **自定义源默认折叠自适应 + 会话级记忆选中源**：「全部源」视图下仅 1 个源默认展开、2 个及以上源默认折叠为紧凑概览卡（含图标、源名、应用数、更新时间与单源刷新按钮），选中具体源胶囊直接展开，跨源搜索不受折叠影响；使用 `sessionStorage` 按平台（`polaris:active-custom-source:v1:ios|android`）记忆选中源，MPA 切页返回自动恢复，源被删除则回退「全部」。
  5. **版本号同步**：全仓版本号升至 `0.4.1`（`package.json`、`src/lib/version.ts`、`public/data/config/site.json`、`project.pbxproj`）。
- **Polaris v0.4.2 变更摘要（液态玻璃质感 + 分级触觉反馈）**：
  1. **双色材质与液态玻璃悬浮层**：浅色模式采用苹果冷灰 `#F2F2F7` + 纯白卡 `#FFFFFF`（`1px rgba(17,19,24,0.06)` 细描边与柔光投影）+ 曜石黑主按钮 `#111318`（琥珀 `#B45309`/`#D97706` 仅作可更新与已收藏微点缀）；深色模式采用 `#090B10` + `#11141C` 微纵深渐变与顶部镜面高光线 `inset 0 1px 0 rgba(255,255,255,0.08)`；仅固定悬浮层（顶部导航、状态栏遮罩、底部 Dock、Modal Sheet 与 Toast）使用 `blur(24px) saturate(180%)` 液态玻璃，滚动卡片 `.polaris-card` 严禁添加 `backdrop-filter` 保障 120Hz 滚动性能。
  2. **卡片排版精修（消灭胶囊汤）**：移除彩色分类胶囊与版本/体积灰框，统一为一行极简纯文字元数据 `效率工具 · v1.0.19 · 7.1 MB · 19 小时前`（左对齐图标左边缘，停更预警仅末尾用克制琥珀色）；右上角 GitHub 章鱼猫胶囊替换为无外框精致实心星 `★`（维持仅已置顶卡显示实心小钉子）；第三方图标统一 `rounded-[22.5%]` 超椭圆 + 极细内描边 + 柔阴影；操作栏左侧次级按钮去硬描边改极轻半透明底色，拉开与右侧实心主按钮的主次层次。
  3. **SF Symbols 双态 Dock**：底部三栏保留 `10px` 文字，图标升级为未选中 `1.75px` 描边 / 选中实心填充（圆角四宫格、书签、齿轮），叠加柔和选中高光胶囊。
  4. **物理微动效与分级触觉反馈**：新增 `.polaris-btn-press` 阻尼按压缩放（`scale(0.96)`，150ms `cubic-bezier(0.22,1,0.36,1)`），展开区维持 `grid-template-rows` 200ms 平滑过渡且遵守 `prefers-reduced-motion`；补齐并校准分级触觉（轻触感 `selection`/`light` 用于 Tab、筛选、收藏、复制、置顶、暂停追踪与设置切换；中触感 `medium` 用于转签、下载、标记已更、全部标为已装与 Token 保存；列表滚动/展开收起/搜索聚焦严禁震动）。
  5. **版本号同步**：全仓版本号升至 `0.4.2`（`package.json`、`src/lib/version.ts`、`public/data/config/site.json`、`project.pbxproj`）。
  6. **出包前收口升级（星标管线 + 分体底栏 + 全局 Spotlight 搜索）**：
     - `scripts/pipeline/sync-ios.mjs`：`repoTargets` 按小写去重，有 `GITHUB_TOKEN` 时取消 160 上限全量补星标，单批偶发失败兜底保留旧 `ios.json` 已有星标，防止 `SideStore/SideStore` 等应用星标缺失或被清空。
     - 分体液态玻璃底栏 & 21–22px Apple Hierarchical 双层透叠定制图标：左侧 3 栏胶囊 Dock（叠层应用栈、圆润饱满 SF 书签、精密三滑块）+ 右侧等高 `54px` 独立正圆形液态玻璃搜索按钮（SF 黄金比例放大镜），点击带 `selection` 触觉；`/` 与 `Cmd+K`/`Ctrl+K` 直开浮层。
     - 同页 `GlobalSearchModal` 全站四维聚合搜索浮层：经 `ModalPortal` + `flushSync` 同步唤起并自动聚焦输入框（防 iOS 自动放大且弹出系统键盘）；按「收藏 / 已订自定义源 / 精选库 / GitHub 公开仓库」分组复用 `AppCard` 渲染；移除「精选库 / 自定义源 / 收藏」顶部各自冗余搜索框（保留 `+ 添加源` 表单内「粘贴源地址 / 搜 GitHub 开源源」及外部 `importRepo` 展示）。
  7. **A+ 极简光学切面图标全量升级**：`public/icons/` 写入 4 份满铺无圆角权威 SVG（`icon.svg` / `icon-maskable.svg` / `icon-light.svg` / `icon-tinted.svg`），含单道雷达缺口弧线（58° 扫描缺口）、暖金锁相光点与 8 切面光学立体北极星（托底层防亚像素接缝）；新增 `scripts/generate-icons.mjs`（复用内置 `sharp`）全量导出 13 张无 Alpha 纯 RGB PNG（Web/PWA 9 张 + 根 `public/apple-touch-icon.png` + iOS 18 `AppIcon-Light/Dark/Tinted.png`）；图标缓存版本统一由 `?v=21` 升至 `?v=22`（`sw.js` `CACHE_NAME` 升至 `polaris-cache-v3`）。
- **Polaris v0.4.3 变更摘要（数据可信度 + 卡片视觉纪律 + 工程防呆收口）**：
  1. **iOS 精选库中文简介 + 管线防呆闸门**：接入 `scripts/pipeline/ios-summaries-zh.json`（88 款精炼中文一句话映射），`sync-ios.mjs` 按 `canonicalId`（回退 `ios:${bundleId}`）优先写入并无损同步 `ios.json` / `ios-index.json`（168 条、152 星标、164 heatScore、168 更新说明零丢失）；`sync-ios.mjs` 与 `sync-android.mjs` 写入前新增校验闸门（新条目为 0 或骤降 >30% 直接 `process.exit(1)`）。
  2. **卡片简介 2 行截断与展开看全文**：`AppCard` 主卡简介加 `line-clamp-2`，展开区顶部完整展示全文 `app.summary`。
  3. **数据可信度 3 项硬修复**：`githubSearch.ts` 取消第三方搜索结果误标 `isOfficial: true`；`githubReleases.ts` 新增并导出 `cleanReleaseNotesText` 清洗注释/HTML 标签/常见实体并折叠空行（复用到 `AppCard`）；`mirror.ts` 新增 `isPrereleaseVersion`，元数据行预发布版旁显示克制微标 `测试版`，且正式版追踪用户不因上游预发布版误报「可更新」。
  4. **交互与排版细节收口**：`CustomSourcesPanel` 修正折叠文案（`展开添加源` / `收起添加面板`）；`FavoritesPanel` 检查更新期间以旋转微图标替代突兀的 `0` 并补 `aria-busy`；`AppLayout` `<main>` 底部留白升为 `pb-[calc(7rem+env(safe-area-inset-bottom))]`。
  5. **零依赖自动化单测**：新增 `tests/core.test.mjs` 与 `npm test`（`node:test` + `node:assert/strict`），覆盖版本比对与预发布防误催更、更新日志清洗、自定义源解析（AltSource / Polaris JSON / `.apk` / 容错）及备份导入导出（保留既有数据、`trackingPaused` 兼容、不含 GitHub Token）。
  6. **版本号同步**：全仓升至 `0.4.3`（`package.json`、`src/lib/version.ts`、`public/data/config/site.json`、`project.pbxproj`），新增 `docs/releases/v0.4.3.md`。
- **下一步**：推送 `main` 确认 `Workers Builds: polaris` 绿灯后，交由总控大脑验收 / Muse AI 同步状态与打标 `ipa-v0.4.3`。自定义域名 `fnhubx.com` 留待定版后绑定。
- **低优备忘与明确不做**：
  1. **可选极客扩展（低优）**：视需要评估将 GitHub 搜索收藏项纳入本地通知检查；在「备份与恢复」中提供次级「导出为 AltSource JSON」。
  2. **明确不做**：不做自定义源横滑胶囊长按拖拽排序（iOS 手势冲突高、频次低）；不做面向普通用户的“收藏夹一键生成订阅源”主功能（零后端无公网托管 URL）。
