# STATE — 新世界当前状态

更新：2026-12-18 15:25 +07（Antigravity · v1.3.1 修复卡片 HTML 标签残留并接入 Cloudflare Web Analytics 统计钩子）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.3.1`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.3.1 修复验收 2 项遗留问题）：
  1. **彻底清除信息流摘要 HTML 标签与数字实体**：`scripts/pipeline/sync-feed.mjs` 重写 `decodeEntitiesOnly` + `cleanHtmlText`（先解两遍 `&lt;`/`&gt;`/`&amp;`/`&#34;`/`&#x...;` 等转义字符再清除完整标签与截断残片，并将脏 `updateSummary` 从清洗后正文重新提取），同步清洗主 `latest.json` 与全部历史归档 `286` 条条目（0 残留）；`src/lib/data.ts` 新增 `cleanPlainText` 前端兜底清洗，防止历史缓存或外部源再露出 `<p data-vmark=...>` 等原始标签。
  2. **接入 Cloudflare Web Analytics 统计 Beacon 注入槽**：`src/types/contract.ts` 与 `public/data/config/site.json` 已填入站长提供的真实 `cfBeaconToken`（同时兼容顶层 `cfBeaconToken` 与 `analytics.cfBeaconToken`），`src/layouts/AppLayout.astro` 在构建期按 `PUBLIC_CF_BEACON_TOKEN || analytics.cfBeaconToken || cfBeaconToken` 二选一单次注入 `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=...>`（不重复输出）；`sw.js` 升级至 `nw-cache-v16`。
- 待办：
  1. Cloudflare 部署生效后，Muse 线上实测 `beacon.min.js` 加载与访问上报，及 390px 复验 v1.3.1 信息流无 HTML 标签残留
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
