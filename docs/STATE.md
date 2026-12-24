# STATE — Polaris 当前状态

更新：2026-12-24（Antigravity · **Polaris v0.3.2**：`SignerPickerModal` 与全站全屏弹窗 Portal 热修 + 生产域名切换文档对齐，分支 `main`）

- 仓库地址：https://github.com/capbeard/polaris
- 生产域名：https://polaris.finn199502.workers.dev/（`wrangler.jsonc` 服务名已切换为 `polaris`，GitHub 唯一自动构建检查为 `Workers Builds: polaris`）
- 旧域名 301 跳转桩：https://newworld.finn199502.workers.dev/（已断开 Git 自动部署，仅保留为 301 跳转桩：`ENABLE_LEGACY_REDIRECT=true` + `assets.run_worker_first=true`，全路径 301 至 `https://polaris.finn199502.workers.dev/`）
- 主分支：`main`（已合入 `v0.3.1` 与域名迁移提交 `8a09904` / `aa92c86` / `03aed69`）
- **产品形态**：纯净第三方应用目录，三底栏 **应用（`/`）/ 收藏（`/favorites`）/ 设置（`/settings`）**。
- **历史 Release**：
  - `ipa-v0.1.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.1.0
  - `ipa-v0.2.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.0
  - `ipa-v0.2.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.1
  - `ipa-v0.3.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.0（Actions run `51539727377`）
  - `ipa-v0.3.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.1（Actions run `51548135064`）
- **现行下线项（v0.3.1 起）**：已彻底下线私服容器（Docker）、「今日种草」、全部 RSS/TG 信息流管线与 Telegram 推送残留；`run-all.mjs` 仅保留 `sync-ios.mjs` + `sync-android.mjs`。
- **Polaris v0.3.2 变更摘要**：
  1. **全屏弹窗 Portal 热修（P0）**：新增 `src/components/ModalPortal.tsx`（`createPortal(..., document.body)` + 引用计数背景滚动锁定 + SSR 守卫）；修复 `SignerPickerModal` 嵌套在 `AppCard` `.polaris-card-press` 内触发 `transform: scale(0.988)` 破坏 WKWebView `fixed inset-0` 包含块导致的闪烁与无法关闭问题，并将 `SignerPickerModal` 移出 `<article>`（同时修复长按 `cancelLongPress()` 调用顺序）；同步将全仓所有 `fixed inset-0` 弹窗/抽屉（`AppDetailModal`、`CustomSourcesPanel` 导入预览、`SettingsPanel` 二级设置抽屉、`MeModals` 四个弹窗）统一升级至 `ModalPortal` + `z-[100]` + `onPointerDown` `stopPropagation`；Toast 提示层级升至 `z-[110]`。
  2. **版本与文档对齐**：版本号同步升至 `0.3.2`（`package.json`、`package-lock.json`、`astro.config.mjs`、`src/lib/version.ts`、`site.json`、`project.pbxproj` 4 处 `MARKETING_VERSION`），同步更新 `docs/STATE.md`、`docs/HANDOFF.md` 与 `docs/DECISIONS.md`（仅追加）。
- **保持不变**：`wrangler.jsonc`（`name: "polaris"`、`ENABLE_LEGACY_REDIRECT: "true"`、`assets.run_worker_first: true`）、三底栏、iOS/安卓切换、搜索与 GitHub 搜索、自定义源、镜像默认开、分裂按钮与长按 5 款签名工具、`app.polaris.ios` / `.ShareExtension`、双 URL Scheme（`polaris://` + `newworld://`）、顶部状态栏防透遮罩、桌面 `880px` 双列与快捷键。
- **下一步**：提交推送 `main` 并验证 `Workers Builds: polaris` 绿灯与新旧域名响应（`polaris` 200 v0.3.2 / `newworld` 301），**待站长确认后再打 annotated tag `ipa-v0.3.2`** 触发 macOS 出包。
