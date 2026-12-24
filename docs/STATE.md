# STATE — Polaris（原新世界）当前状态

更新：2026-12-24 08:40 +07（Antigravity · **Polaris v0.2.1**：仓库更名 `capbeard/polaris`、新手指南迁 README、移除顶部品牌栏、新增顶部状态栏防透遮罩，分支 `feat/ipa-mvp`）

- 仓库地址：https://github.com/capbeard/polaris（原 `capbeard/newworld`，已改名）
- 线上 PWA（不受影响）：https://newworld.finn199502.workers.dev（`main` 分支；`ENABLE_PIPELINE=true` 定时管线已开启）
- 开发分支：`feat/ipa-mvp`（已合入 `origin/main` `d6fa975` 管线数据，合并提交 `611480d`）
- **历史 Release**：
  - `ipa-v0.1.0`（保留不覆盖）：https://github.com/capbeard/polaris/releases/tag/ipa-v0.1.0（`3,241,074` 字节，SHA-256 `b3689b1c3e6543133066dfa6ed6c3cefe90f7715f215da328978d81dbbe7205d`）
  - `ipa-v0.2.0`（保留不覆盖）：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.0（`7,675,231` 字节）
- **Polaris v0.2.1 本轮变更**：
  1. **分支合并**：`git remote origin` 切换为 `git@github.com:capbeard/polaris.git`，合入 `origin/main`（`d6fa975`）全部 22 个管线数据文件（6 个冲突 `index`/`notes` 文件取 `main` 最新数据并补齐 `schemaVersion: 1` / `generatedAt`；31/31 JSON 均通过契约校验），`site.json` 保留 Polaris 配置，`main` 分支未改动。
  2. **仓内旧 URL 与旧名清理**：更新 `site.json`、`src/lib/data.ts`、`src/lib/mirror.ts`（`MIRROR_PROBE_TARGET`）、`scripts/pipeline/check-links.mjs`、`scripts/pipeline/lib.mjs`、`astro.config.mjs`、`package.json`（`name: "polaris"`）、`capacitor.config.ts`、`CustomSourcesPanel.tsx`、`src/lib/altsource.ts`、`src/pages/guides/[slug].astro`、`src/pages/settings.astro`、`DATA_CONTRACT.md`、`PLAN.md`、`ios/App/ShareExtension/ShareViewController.swift`。
  3. **新手引导迁至 README**：删除 `src/components/OnboardingModal.tsx`、`src/components/MePanel.tsx`、`src/components/selfhost/RoadmapGuideSheet.tsx`；移除设置页「使用说明」三按钮卡，仅保留一条外链「新手指南（README）」指向 `https://github.com/capbeard/polaris#快速上手`；`README.md` 重写为 Polaris 首页与四步快速上手指南。
  4. **移除顶栏 + 顶部状态栏防透**：删除 `AppLayout.astro` 顶部 `<header>`（图标 + Polaris + 口号）与 `#nw-brand-icon` 引用；新增 `.nw-status-backdrop` 固定覆盖 `env(safe-area-inset-top)` 区域（深浅双色自适应毛玻璃近不透明底，同步 `meta[name="theme-color"]`）；`DiscoverFeed` / `AppsHub` / `SelfhostHub` 吸顶筛选栏改为 `sticky top-[env(safe-area-inset-top)]`。
  5. **版本升级至 `0.2.1`**：`package.json`、`site.json`、`project.pbxproj`（4 处 `MARKETING_VERSION`）、`build-ipa.yml` 默认值与 Release 说明、`public/sw.js`（`nw-cache-v36`）。
- **保持不变**：Bundle ID（`app.newworld.ios` / `.ShareExtension`）、URL Scheme（`newworld://`）、存储键（`nw:*`）、四底栏（发现 / 应用 / 收藏 / 设置）、设置页进阶私服入口、深浅双版北极星图标、镜像加速默认开启与长按切换 5 款签名工具。
- **仓外旧引用（待站长 / Muse 独立处理，本轮未改动其他仓库）**：
  - `capbeard/ipa-source` 中 Polaris 应用条目与下载链接
  - Cloudflare Workers Git 仓库连接与 PWA 域名 `https://newworld.finn199502.workers.dev`
  - Telegram 频道与交流群句柄 `@newworld_app` / `t.me/newworld_app` / `t.me/newworld_app_chat`（按需保持）
  - GitHub Deploy Key 标题 `Antigravity Windows`（仅显示名，推送不受影响）
- **下一步**：提交推送 `feat/ipa-mvp` 并打 annotated tag `ipa-v0.2.1`，确认 Actions workflow 触发后交由 Muse/Mils AI 监控队列与真机复验。
- 分工：Antigravity 负责前端与开源管线/IPA 工程；Muse 负责验收与运维（含 `capbeard/ipa-source` 写入与 Actions 队列监控）；站长拍板
