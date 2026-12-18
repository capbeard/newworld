# STATE — 新世界当前状态

更新：2026-12-18 18:35 +07（Antigravity · v1.8.0 删除小众软件热榜含归档、修复在花正文首句重合、应用分享与软件源图标、移除我的刷新、动态总量扩容至 141 及 iOS HIG 审视收口完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.8.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.8.0 修正 + 全项目 iOS HIG 审视收口）：
  1. **移除「小众软件热榜」含历史归档**：`scripts/pipeline/sources.config.json`、`scripts/pipeline/sync-feed.mjs` 与 `DiscoverFeed.tsx` 彻底移除 `appinnHot` / `fetchAppinnHotItems` / `src-appinn-hot`，保留「小众软件推荐」并统一归档来源命名；`latest.json` 与 `archive/*.json` 实测 `appinnHotTotal: 0`。
  2. **修复在花科技圈标题与正文重合**：`sync-feed.mjs` 新增 `stripLeadingTitle()` 并在 `summarizePostText()` 与 `sanitizeFeedItem()` 双重剥离重复标题首句；`DiscoverFeed.tsx` `formatBodySummary()` 前端兜底去重；实测 `zaihuaOverlap: 0`。
  3. **应用卡片增加分享按钮**：`AppsHub.tsx` 每张应用卡底部新增「分享」按钮，优先调用 `navigator.share`（Web Share API），不支持或降级时自动复制「应用名 + 版本 + 直链」文案并提示。
  4. **我的软件源内应用展示图标**：`src/lib/altsource.ts` 兼容解析 `iconURL` / `iconUrl`，`CustomSourcesPanel.tsx` 为解析出的软件源应用卡片渲染圆角图标（带 `referrerPolicy="no-referrer"` 与失败首字母占位回退）。
  5. **移除我的页悬浮刷新按钮 + 三页防遮挡**：`MePanel.tsx` 移除右下角悬浮刷新按钮，仅发现、应用、私服三页保留悬浮刷新；`AppLayout.astro` 底部 `<main>` 间距增至 `pb-36` 确保最底部卡片完整滑出不被悬浮按钮遮挡。
  6. **提高动态单源上限与三类总量**：`sources.config.json` 将 `maxFeedItems` 提至 `200`（TG 25/频道、RSS 20、52pojie 20、V2EX 25），`sync-feed.mjs` 将应用与 Docker 同步上限扩至 iOS 30 + Android 30 + Docker 35，实测主列表增至 `141` 条（`news: 46`、`app: 60`、`docker: 35`）。
  7. **iOS HIG 全项目审视与语义化收口**：安装 `wshobson/agents` `mobile-ios-design` 技能；`src/styles/global.css` 新增 SwiftUI 1:1 对齐的语义化 Design Token（`--bg-primary`、`--bg-secondary`、`--label-primary`、`--separator` 等）与 `touch-action: manipulation`；`AppLayout.astro` 补充顶部安全区 `env(safe-area-inset-top)`；`sw.js` 升级 `nw-cache-v21`。
- 待办：
  1. Muse 线上 390px 复验无「小众软件热榜」残留、在花正文不重复标题、应用分享与软件源图标正常、我的页无刷新按钮、三页悬浮刷新不遮挡与 `141` 条动态容量
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
