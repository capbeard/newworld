# STATE — 新世界当前状态

更新：2026-12-18 13:05 +07（Antigravity · v1.2.2 来源头像全覆盖与配置化校验完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.2.2`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.2.2 来源头像补齐）：
  1. **全来源配置 `avatarUrl`**：`sources.config.json` 为 TG 双频道（公开 `t.me` 头像）、10 个科技 RSS 源（站点 `favicon/logo`）、GitHub Releases（组织头像）、Docker Hub（官方图标）及 HN / Product Hunt 全部补齐实测 HTTP 200 的 `avatarUrl` 与 `defaultAvatars` 兜底，并在 `sync-feed.mjs` 强制校验新启用来源必填。
  2. **管线写入 `sourceAvatar` 与归档回填**：`sync-feed.mjs` 为全部 `100` 条主信息流与历史归档 `archive/*.json`（含顺带修复的 SHA-1 URL 去重后 86 条溢出归档）统一写入合法 `https://` `sourceAvatar`，`missing sourceAvatar: 0`。
  3. **前端圆形头像渲染与防破图回退**：`contract.ts` 与 `data.ts` 接入 `sourceAvatar`（兼容 `channelAvatar`），`DiscoverFeed.tsx` 卡片头部与详情抽屉原帖区统一展示圆形来源头像（`referrerPolicy="no-referrer"` + 浅色底衬 + `onError` 回退圆形首字母占位，杜绝破图）。
  4. **版本同步**：`site.json`、`data.ts`、`MePanel.tsx` 同步 `1.2.2`（完整保留站长官方 TG 地址），`sw.js` 升级至 `nw-cache-v13`。
- 待办：
  1. Muse 线上 390px 复验发现页各来源（TG 双频道、10 个 RSS、HN/PH、GitHub Releases、Docker Hub）圆形头像展示无破图且对齐整齐
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
