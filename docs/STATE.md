# STATE — 新世界当前状态

更新：2026-12-18 14:40 +07（Antigravity · v1.3.0 零 UI 变更性能优化与工程重构完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.3.0 工程重构与性能优化，UI 视觉零改动）：
  1. **来源图标本地化与超大图压缩**：所有 14 个来源图标（RSS/HN/PH/GitHub/Docker）统一压缩（48px，单文件 0.3–3.8 KB）并落盘 `public/icons/sources/`（消除原 `ifanr.png` 584 KB 外部大图，累计减重 ~620 KB）；`url.ts` 新增 `sanitizeAvatarSrc` 安全白名单，`sync-feed.mjs` 停止写入重复字段 `channelAvatar`。
  2. **组件拆分 + `React.lazy` 按需加载**：`AppsHub.tsx` 拆出 `apps/AppDetailModal`、`apps/CustomSourcesPanel`、`apps/EnhancementsPanel` 及 `OnboardingModal` 懒加载并延迟拉取 `enhancements.json`；`MePanel.tsx` 拆出 `me/MeModals` 懒加载，并改为按实际收藏类别按需拉取目录（空收藏或非新闻收藏时首屏零多余 JSON 请求）；`SelfhostHub.tsx` 懒加载 `CuratedServicesSection` 与 `OnboardingModal`。
  3. **消除 `docker.json` 静态重复与自动化建全**：移除重复的 `public/data/projects/docker.json`，由 `src/pages/data/projects/docker.json.ts` 构建期直出兼容路由 `/data/projects/docker.json`；新增 `scripts/pipeline/check-links.mjs`（`npm run pipeline:check`）批量探测渠道可用性；`lib.mjs` 与 `sync-data.yml` 预埋可选 `GEMINI_API_KEY` 新闻摘要润色钩子（未配 Key 自动跳过不阻塞管线）；`sw.js` 升级 `nw-cache-v15`。
- 待办：
  1. Muse 线上 390px 复验性能优化版本（`/apps`、`/selfhost`、`/me` 首屏与懒加载抽屉/标签切换正常，无破图与溢出）
  2. 站长决定后续排期（因 Mobbin MCP 需付费方案当前暂停 UI 大改，可随时转入开源 IPA 阶段或手动提供设计参考图）
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
