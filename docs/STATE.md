# STATE — 新世界当前状态

更新：2026-12-18 12:48 +07（Antigravity · v1.2.1 内容扩充 v2 与结构修正完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.2.1`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.2.1 内容扩充 v2 + 结构修正）：
  1. **信息流单源上限提高**：`sources.config.json` 将 `maxFeedItems` 提高至 `100`，新增 `tgLimitPerChannel: 20` 与 `rssLimitPerFeed: 10`，`sync-feed.mjs` 已实跑同步 **96 条**动态 + 2 个历史归档月份，结合 20 条/页无限滚动与刷新新增提示。
  2. **取消应用/私服 `capbeard 精选` 区**：`AppsHub.tsx` 与 `SelfhostHub.tsx` 均移除「精选」标签页；`capbeard` 的 `lcsign.json` 仅作为「我的软件源」公开推荐预设供勾选添加；应用页 iOS 161 款 / 安卓 56 款分页懒加载正常。
  3. **私服卡片去教程杂讯 + 独立「入门路线」**：容器卡片彻底去掉底部教程链接，仅保留 Compose / AI 部署词 / 避坑清单；新增独立 `public/data/selfhost/roadmap.json` 与私服页「入门路线」标签（选机 → 装系统 → 网络 → 备份 → 首个容器），明确区隔「旗舰教程 · AI 撰写」与「外部通用教程聚合（来源+日期）」。
  4. **发现页收藏闭环修复与标签样式回归**：`DiscoverFeed.tsx` 收藏写入统一按 `type: 'feed'` + `feedId` 入库（保留 `targetId` 关联与动态置顶），彻底解决应用/容器动态收藏后在「我的收藏 · 动态」缺失的问题；发现、应用、私服三页卡片收藏按钮全部改回 `Bookmark` 标签胶囊样式。
  5. **每小时调度与缓存同步**：`.github/workflows/sync-data.yml` 保持 `15 * * * *` 每小时调度、`if: failure()` TG 告警、无 diff 不提交；`site.json` 升级 `1.2.1`，`sw.js` 升级 `nw-cache-v12` 并预缓存 `roadmap.json`。
- 待办：
  1. Muse 线上 390px 复验 v1.2.1 结构修正（无精选区、独立入门路线、私服卡去杂讯、发现页收藏入「动态」闭环、收藏标签样式）
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
