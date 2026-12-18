# STATE — 新世界当前状态

更新：2026-12-18 15:25 +07（Antigravity · v1.3.1 修复卡片 HTML 标签残留并接入 Cloudflare Web Analytics 统计钩子）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.3.1`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.3.1 修复验收 2 项遗留问题）：
  1. **彻底清除信息流摘要 HTML 标签与数字实体**：`scripts/pipeline/sync-feed.mjs` 重写 `decodeEntitiesOnly` + `cleanHtmlText`（先解两遍 `&lt;`/`&gt;`/`&amp;`/`&#34;`/`&#x...;` 等转义字符再清除完整标签与截断残片，并将脏 `updateSummary` 从清洗后正文重新提取），同步清洗主 `latest.json` 与全部历史归档 `286` 条条目（0 残留）；`src/lib/data.ts` 新增 `cleanPlainText` 前端兜底清洗，防止历史缓存或外部源再露出 `<p data-vmark=...>` 等原始标签。
  2. **接入 Cloudflare Web Analytics 统计 Beacon 注入槽**：`src/types/contract.ts` 与 `public/data/config/site.json` 新增 `analytics.cfBeaconToken` 配置位，`src/layouts/AppLayout.astro` 统一在 `</body>` 前读取 `PUBLIC_CF_BEACON_TOKEN` 环境变量或 `siteConfigJson.analytics.cfBeaconToken`，校验 16–64 位十六进制 Token 后注入 `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=...>`；当前待站长或 Muse 填入真实 CF Web Analytics Token 后自动生效（无假 Token 占位）；`sw.js` 升级至 `nw-cache-v16`。
- 待办：
  1. 站长或 Muse 在 Cloudflare Workers Builds 添加环境变量 `PUBLIC_CF_BEACON_TOKEN`（或直接在 `public/data/config/site.json` 填入 `analytics.cfBeaconToken` 并重构建），即可在线上自动生效统计 beacon
  2. Muse 线上 390px 复验 v1.3.1 IT之家/少数派/Product Hunt 卡片无 HTML 标签露出、以及填 Token 后的 beacon 请求上报
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
