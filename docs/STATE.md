# STATE — Polaris 当前状态

更新：2026-12-24 15:45 +07（Antigravity · **Polaris v0.3.1**：彻底移除「今日种草」与全部 RSS/TG 信息流及 Telegram 推送残留，回归纯净应用目录，分支 `feat/ipa-mvp`）

- 仓库地址：https://github.com/capbeard/polaris
- 线上域名（当前生产服务暂保留 `newworld`）：https://newworld.finn199502.workers.dev；新目标域名 https://polaris.finn199502.workers.dev（`wrangler.jsonc` 暂保留 `"name": "newworld"` 并含 `previews.vars`，`worker/index.ts` 已预留 `ENABLE_LEGACY_REDIRECT: "false"` 开关，本轮不改域名）
- 开发分支：`feat/ipa-mvp`
- **产品形态**：纯净第三方应用目录，三底栏 **应用（`/`）/ 收藏（`/favorites`）/ 设置（`/settings`）**。
- **历史 Release**：
  - `ipa-v0.1.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.1.0
  - `ipa-v0.2.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.0
  - `ipa-v0.2.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.1
  - `ipa-v0.3.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.0（Actions run `51539727377`）
- **Polaris v0.3.1 变更摘要**：
  1. **移除「今日种草」UI 与数据层**：删除 `DailyPicksStrip.tsx`、`src/lib/feedDedupe.ts`、`AppsHub.tsx` 中相关引用/`picksRefreshToken`/`handleSearchAppFromPick`、`data.ts` 中 `fetchFeed*`/`normalizeFeedItem`/`mapLegacyFeedCategory`、`contract.ts` 中 Feed 类型与 `FEED_CATEGORY_META`；`FavoritesPanel` 与 `MeModals` 去除 `fetchFeedLatest` 依赖。
  2. **存储清理与旧备份兼容**：`storage.ts` 移除 discover 源常量、`readPicks`/`dailyPicksCollapsed` 与 `enabledFeedSources`/`feedSourcesVersion`，启动时一次性删除孤儿键 `polaris:read-picks:v1`、`polaris:daily-picks-collapsed:v1`（及对应 `nw:` 旧键）；保留 `FavoriteType` 中 `'feed'` 以安全兼容旧备份 JSON 导入。
  3. **管线与 Telegram 残留清理**：删除 `sync-feed.mjs`、`notify-telegram.mjs`、`alert-failure.mjs`、`polishFeedWithGeminiIfConfigured`；`run-all.mjs` 仅执行 `sync-ios.mjs` + `sync-android.mjs`；`sources.config.json` 移除 `discoverSources` / `adKeywords` 及 feed-only 限制；`sync-data.yml` 移除 Telegram/Gemini Secrets 与告警步骤；`package.json` 移除 `pipeline:feed` 与 `pipeline:notify`。
  4. **数据与缓存清理**：删除 `data/feed/**`、`public/data/feed/**` 与 6 枚 feed 图标（保留 `github.png`）；`sw.js` 升至 `polaris-cache-v2` 并移除旧 feed 预缓存。
- **保持不变**：三底栏、iOS/安卓切换、搜索与 GitHub 搜索、自定义源、镜像默认开、分裂按钮与长按 5 款签名工具、`app.polaris.ios` / `.ShareExtension`、双 URL Scheme（`polaris://` + `newworld://`）、顶部状态栏防透遮罩、桌面 `880px` 双列与快捷键。
- **下一步**：提交推送 `feat/ipa-mvp` 并打 annotated tag `ipa-v0.3.1`，确认 Actions workflow 触发后交由 Muse 监控队列、验收并同步 `ipa-source`。
