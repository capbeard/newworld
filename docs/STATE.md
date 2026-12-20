# STATE — 新世界当前状态

更新：2026-12-20 11:56 +07（Antigravity · v4.1.0 验收修正 + 五栏重构 + 统一胶囊规范 + Markdown 更新说明）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `4.1.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（逐项落实 v4.0.0 验收修正 + 补充）：
  1. **通用问题全部修复**：
     - **发现隐藏持久化**：`hideFeedItem` 同时写入 `id` 与 `title:<normalizedTitle>` 指纹（`nw:hidden-feed:v1`），刷新后绝不回弹。
     - **副标题残留清理**：全站 5 页统一为口号「推开门，就是新世界」，彻底清除「功能增强」「双榜」「我的软件源」副标题及 description 残留。
     - **私服作者行补全**：`docker.json` 59/59 齐全（含 `Sonarr / nextcloud / jellyfin` 等），由 `githubRepo` 推导；`sw.js` 升级至 `nw-cache-v32`，运行时 `/data/*.json` 改为 **Network-First** 杜绝旧缓存回弹。
     - **新手引导移外部**：移除应用页与私服页所有站内自动弹窗（`OnboardingModal` / `RoadmapGuideSheet`），改为设置页内联展开（`dialogCount = 0`）。
     - **首载综合正常显示**：新增 `feedSourcesVersion: 4` 自动淘汰旧版 `enabledFeedSources` 残留，首载稳定展示全部默认 4 源（`25 / 50` 条）。
     - **下载 / LCSign 版本与卡片一致**：修复 `sync-ios.mjs` 仅更新版本号未同步 `.ipa` 资产 URL 的 Bug，并加 URL tag 对齐校验；实测 iOS `164/164`、安卓 `56/56` 均为 **0 处版本错位**（`dsh-Go` 已对齐 `v2.1.2`）。
     - **镜像测速与开关一致**：点击 `测速` 后自动应用最快可用镜像并同步开关为 `已开`、状态行显示当前生效源；关闭后清空高亮并显示 `当前：官方直连`（实测 `GHProxy 镜像 77ms` 自动生效）。
     - **Markdown 更新说明**：新增纯 React `src/components/ReleaseNotesView.tsx`（零 `dangerouslySetInnerHTML`），渲染标题/列表/加粗/代码/安全外链，不露出 `##` 标记，官方中文说明优先、无中文保留英文。
  2. **发现页**：
     - 放宽秀儿科技（`tg-jianjiao`）过滤：启用 `pureAdFilterOnly`，保留优质自荐贴（恢复至 `8` 条：`LiLite 轻哩`、`RosyRead/RosyPlay`、`yuSnip`、`SiriLLM` 等），继续拦截机场/破解/抽奖等纯广告。
     - 取消所有 `热度 / 最新` 排序开关，`综合` 只按最新时间倒序 + 跨源去重 + 单源轮转打散。
     - 默认精选 4 源开启（小众软件 / 异次元 / 蓝点网 / 少数派），其余 11 个可选源默认关闭。
  3. **应用页**：
     - 分类标签缩小放进元信息行，版本号与包体积各自呈现为胶囊标签（与应用/私服统一）。
     - 删除「未装LCSign请复制直链」提示。
     - 第二个标签改名「自定义源」；彻底移除 Telegram 频道源功能与 `t.me/iOSAWJ` 预置（已删 `public/data/apps/iosawj.json`）；「软件源订阅」默认折叠、点击展开；内部应用统一复用 `<AppCard>`。
  4. **私服页**：
     - 版本/体积胶囊标签同应用；保留点图标跳 GitHub 仓库；展开详情新增 `Docker Hub` 链接（`dockerHubUrl` 覆盖 `58/59`）。
  5. **底栏五页重构（发现 / 应用 / 私服 / 收藏 / 设置）**：
     - 新增独立 `src/pages/favorites.astro`（顶部 `已收藏 / 已下载 / 可更新` 三格统计 + 直接展开的收藏列表）与 `src/pages/settings.astro`（纯设置项：镜像加速、内联新手引导、偏好设置、提醒更新、备份恢复、标准入口、底部版本号检查更新）。
     - 原 `/me` 自动重定向至 `/favorites` 或 `/settings`，兼容旧书签不 404。
- 验收：
  - `npm run build`：54 文件 `0 error / 0 warning / 0 hint`，`15` 页构建成功；`beacon.min.js === 1`；零 emoji；5 页副标题全为口号且无残留词；iOS/安卓版本错位 `0` 处；私服 `59/59` 作者齐全、`58/59` 带 `Docker Hub` 链接。
  - 390×844 本地预览浏览器真机复验：五栏整齐单行、隐藏刷新不回来、版本与下载/LCSign 一致、Markdown 渲染无 `##`、镜像测速应用一致、内联新手引导零弹窗、零应用控制台报错。
- 待办：
  1. Muse 线上 390px 复验 `v4.1.0`
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
