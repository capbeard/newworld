# STATE — 新世界当前状态

更新：2026-12-20 12:31 +07（Antigravity · v4.2.0 双语官方中文解析、移除隐藏、站内新手弹窗、可更新胶囊、统一收藏卡）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `4.2.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（逐项落实 v4.2.0 全部 9 项修改）：
  1. **官方双语更新说明中文优先解析（任务 1）**：
     - 升级 `scripts/pipeline/lib.mjs`（`extractPreferredChineseSection` + `resolveOfficialChineseReleaseNotes`）并在 `maxLen` 截断前提取中文段；支持外链官方中文日志（如 `GestaltX` / `Facet` 的 `CHANGELOG_ZH-CN.md`）与同页英文在前/中文在后（如 `MeloX` / `Silverphase` / `AirBeep`）及中文在前/英文在后（如 `iPadn` / `Hentai-Park` / `PixAP`），无官方中文回退英文，**绝不机翻冒充**。
     - 同步升级 `src/components/ReleaseNotesView.tsx`；已刷新全部 **11 款** 双语 iOS 应用，`iPadn` 残留目录切换行已清除（全目录 279 项 `0` 双语未清洗项）。
  2. **删除发现页隐藏 / 不感兴趣功能（任务 2）**：
     - 彻底移除 `src/lib/storage.ts` 中 `hiddenFeed` / `getHiddenFeedIds` / `hideFeedItem` / `unhideFeedItem` / `clearHiddenFeedIds` 及 `src/components/DiscoverFeed.tsx` 全部 `EyeOff` 按钮、撤销 Toast、来源抽屉恢复隐藏按钮。
  3. **新手引导改站内弹窗，不跳转外部（任务 3）**：
     - `src/components/SettingsPanel.tsx` 移除内联手风琴，点击「iOS 怎么装 / 安卓怎么装 / 私服入门」在站内弹出 `OnboardingModal`（不自动首访强弹）。
     - `src/components/OnboardingModal.tsx` 移除全部 3 处 `/guides/...` 外部跳转链接并替换为精炼站内准备清单；修正「自定义源 / 热门容器 / 下载」文案，零 `Telegram 频道` 残留。
  4. **应用与私服「可更新」胶囊（任务 4）**：
     - `src/components/apps/AppCard.tsx` 与新建 `src/components/selfhost/DockerCard.tsx` 统一显示金色 **`可更新`** 胶囊（替代原「有新版」）；底栏红点留在「收藏」图标。
  5. **收藏页按统一应用/容器卡片格式重构（任务 5 & 9）**：
     - `src/components/FavoritesPanel.tsx` 加载完整 `AppEntry` / `DockerProject` 目录，直接复用 `<AppCard showCategoryBadge showDownloadedBanner />` 与 `<DockerCard showDownloadedBanner />`；卡上直接显示 **`可更新`** 胶囊及 `已下载 vX → 最新 vY` 对比，点击卡片展开官方中文优先更新说明；排序口径为「可更新置顶 + 收藏时间 `savedAt` 倒序」，无冗余排序按钮。
     - 抽取 `src/components/selfhost/DockerCard.tsx` 与 `SelfhostHub.tsx` 共用，保证格式 100% 一致。
  6. **秀儿按源过滤与 ≥10 条保障（任务 6）**：
     - `scripts/pipeline/sources.config.json` 将 `"自荐"` 放回全局 `adKeywords`（实测默认 4 源 `52` 条中 `自荐` 命中为 **`0`**）。
     - `scripts/pipeline/sync-feed.mjs` 修复 `hasBlockedKeyword` 误杀「无广告/去广告/跳过视频广告」正面功能词，移除 `PURE_AD_ONLY_KEYWORDS` 对正常自荐的 `福利活动` 误杀，并新增 1 页 `?before=<minPostId>` 翻页兜底；实测 **`tg-jianjiao`（秀儿科技）达 `20` 条**，零机场/破解/成人/抽奖纯广告。
  7. **默认四源不重置用户手动偏好（任务 7）**：
     - `src/lib/storage.ts` 移除 `feedSourcesVersion === 4` 强制清空旧 `enabledFeedSources` 的限制，保留用户已手动开启的任何有效来源（仅在未设置或过滤已删除源后为空时回退默认 4 源）。
  8. **彻底清理 TG 频道源 + `/me/` 兼容设置页（任务 8）**：
     - `src/lib/storage.ts` `getCustomSources()` 启动时主动剔除并回写清除本地残留 `telegram` / `t.me` 源条目；全目录 `iosawj` 残留为 `0`。
     - 设置页保留「提醒更新 / 关于新世界 / 用户协议与隐私说明」及底部版本号 `v4.2.0` 检查更新。
     - `src/pages/me.astro` 默认重定向改为 `/settings`（仅 `?filter=updatable` / `downloaded` 跳 `/favorites`）。
  9. **应用页删除无意义排序按钮（任务 9）**：
     - `src/components/AppsHub.tsx` 移除吸顶栏 `按热度 / 按时间` 切换按钮与 `sortBy` 状态，保持高星热门默认序 + 分类筛选 + 搜索。
- 验收：
  - `npm run build`：55 文件 `0 error / 0 warning / 0 hint`，`15` 页构建成功；`beacon.min.js === 1`；零 emoji；零 `iosawj`；iOS `164/164`、安卓 `56/56` 版本错位 `0` 处；`sw.js` 升级至 `nw-cache-v33`。
  - 390×844 本地预览浏览器真机复验：发现页无隐藏钮且秀儿科技 `20` 条刷新保留；应用页无排序钮且 `GestaltX` 展开为官方简体中文（无 `##` / 无 `English | 简体中文`）；模拟已下载 `v1.0.0` 后应用卡与收藏卡均显示 **`可更新`** 胶囊 + `已下载 v1.0.0 → 最新 v1.1.1` + 收藏底栏红点；设置页三套新手引导均为站内弹窗且 `0` `/guides/` 跳转；`/me` 自动跳 `/settings`；零应用报错、无横向溢出。
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上运维与复验；站长拍板
