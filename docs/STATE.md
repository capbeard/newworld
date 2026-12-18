# STATE — 新世界当前状态

更新：2026-12-18 11:25 +07（Antigravity · 试用反馈一轮修复与新图标换新完工，版本 `1.1.0`）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.1.0`；`ENABLE_PIPELINE` 保持关闭，Secrets 未改动）
- 本轮完成清单（`0`–`11` 共 12 项）：
  0. **图标换新**：拉取 6 尺寸集装箱玻璃方块 PNG，全面接入 `manifest.webmanifest`（192/512/maskable-512/1024）、`AppLayout.astro`（favicon-32/192、apple-touch-icon-180、ogImage 512）与 `sw.js`（`nw-cache-v10`），清除旧 `icon.svg`/`icon-maskable.svg` 引用。
  1. **官方镜像徽章**：`sources.config.json` 与 `docker.json` 10 款项目方维护容器全部置 `isOfficialImage: true`，实跑 `pipeline:docker` 后均带真实双榜指标与「官方镜像」徽章。
  2. **发现页无死链**：`latest.json` 清理 2 条未确认 `t.me` 占位网址与失效 tag；`data.ts` 支持无 `url` 来源标注；`DiscoverFeed.tsx` 仅在真实 `https://` 可达时显示原帖跳转，无直链时只展示来源标注。
  3. **发现页强制刷新与扩展配置**：`sw.js` 为 `?t=` / `no-store` 请求改走 Network-First 绕开旧缓存并回写缓存；`DiscoverFeed.tsx` 显示数据更新时间；`sources.config.json` 与 `sync-feed.mjs` 扩展 `rssFeeds` / `githubReleaseFeeds` / `dockerHubFeeds` 配置化支持（默认 `enabled: false`，不擅自启用定时管线）。
  4. **我的页「动态」收藏与详情回顾**：收藏区新增「动态」筛选按钮（兼容 `feed` 类型及带 `feedId` 的条目）与「收藏详情回顾」抽屉（展示摘要、`keyPoints`、背景、来源日期与外链/站内跳转）。
  5. **应用 `versionDate` 同步与更新时间排序**：新增 `scripts/pipeline/sync-ios.mjs`，已同步 `lcsign.json` 全量 29 款真实发布时间；应用页卡片展示「相对时间 + 日期」，支持右上角切换「默认排序 / 最近更新」。
  6. **配套服务参考脱钩**：`svc-proxy-ios` 从应用「精选」移至「功能增强」底部，与签名 IPA 脱钩，保留推荐标注、参考价与风险提示。
  7. **功能增强两类分组与真实开源库**：分「代理脚本仓库」与「网络聚合」两类（`script-repo` / `net-aggregate`），接入 5 个已验证 HTTP 200 开源仓库（`blackmatrix7/ios_rule_script`、`chavyleung/scripts`、`SukkaW/Surge`、`Loyalsoldier/surge-rules`、`ACL4SSR/ACL4SSR`），严守签到/去广告/网络优化合规边界。
  8. **应用列表分类筛选**：应用页「高星热门 / 精选」新增横向分类快速筛选胶囊与各分类数量统计。
  9. **「加入 Telegram 群组」**：我的页移除自定义反馈门槛，入口改为「加入 Telegram 群组」（读 `telegramGroupUrl`，占位显示 `待站长填地址`），保留仅「自定义 Telegram 频道」本地覆盖。
  10. **我的页频率重排**：按使用频率与重要度重排为「概览 → 收藏 → 应用平台 → 镜像加速 → 我的软件源 → 更新提醒 → 新手引导 → 备份恢复 → 外观 → 自定义频道 → 标准入口」。
  11. **公开推荐软件源**：`site.json` 新增 `presetSources`，仅预置公开仓库 `capbeard/ipa-source (lcsign.json)` 与 `bebound/AltGallery (all-apps.json)`，支持「我的软件源」勾选一键添加，零私有 `100.x` 地址。
- 待办：
  1. Muse 线上 390px 复验以上全部 12 项与新 PWA 图标
  2. 后续由站长确认正式频道/群组/推荐地址并决定何时开启 `ENABLE_PIPELINE=true`
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
