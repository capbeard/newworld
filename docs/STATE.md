# STATE — 新世界当前状态

更新：2026-12-18 17:20 +07（Antigravity · v1.6.0 发现页排序/悬浮刷新、TG双频道恢复、功能增强作者/搜索、私服首次引导与可更新红点提醒完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.6.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.6.0 发现/应用/私服/我的四页修正）：
  1. **发现页单行排序切换 + 右下角圆形悬浮刷新按钮**：`DiscoverFeed.tsx` 移除分类栏下方第二行排序栏，改为与 `/apps` 样式一致的右上单按钮（`按时间` / `按热度` 切换）；内联刷新按钮改为右下角避开底部悬浮毛玻璃 TabBar 的圆形悬浮按钮（FAB）。
  2. **恢复 TG 双频道与软件热榜并存**：`scripts/pipeline/sources.config.json` 重新启用「在花科技圈」（`t.me/zaihuapd`）与「小声逼逼」（`t.me/me888888888888`），`sync-feed.mjs` 补齐 `heatLabel` 浏览量指标并与 8 个软件热榜轮询混排；前端保持 `spreadSameSource(..., 2)` 同源连续不超 2 条。实测 `latest.json` 含 `在花科技圈` 6 条、`小声逼逼` 4 条及全部热榜共 52 条 `news`（0 HTML 残留、0 缺头像）。
  3. **功能增强去掉网络聚合、展示作者与搜索**：`public/data/apps/enhancements.json` 移除 `net-aggregate` 仅留 `script-repo`，`src/types/contract.ts` 与 `src/lib/data.ts` 新增 `author` 字段并从 `repoUrl` 自动兜底提取；`EnhancementsPanel.tsx` 每卡展示仓库作者并增加按脚本名称/作者/代理工具（`Surge`/`Loon`/`Quantumult X`）实时搜索框。
  4. **私服入门路线改首次弹窗引导**：新增 `src/components/selfhost/RoadmapGuideSheet.tsx`，`SelfhostHub.tsx` 移除常驻「入门路线」Tab 与「新手先看」横幅按钮，首次进入弹出五步入门路线引导，跳过不再弹，可在「我的 → 偏好设置 → 新手引导」重看。
  5. **可更新红点徽章 + TG Bot 收藏推送**：`AppLayout.astro` 底栏「我的」Tab 新增 `#nw-me-badge` 红点徽章并按 `nw:favorites:v3` 中含 `downloadedVersion` 的条目按需比对更新（无已下载记录零网络请求）；`MePanel.tsx` 支持 `?filter=updatable` 直达「我的收藏 → 待更新」筛选；`scripts/pipeline/notify-telegram.mjs` 与 `.github/workflows/sync-data.yml` 支持可选 `TELEGRAM_SUBSCRIBED_IDS`（对应 `/bind` 收藏 ID）按收藏推送新版提醒与直达链接；`sw.js` 升级至 `nw-cache-v19`。
- 待办：
  1. Muse 线上 390px 复验发现页排序按钮/悬浮刷新/TG 双频道与热榜并存同源打散、功能增强作者/无网络聚合/搜索、私服新手引导首次弹窗不常驻、底栏我的红点徽章直达待更新
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
