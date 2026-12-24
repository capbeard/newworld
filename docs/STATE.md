# STATE — Polaris 当前状态

更新：2026-12-24 14:00 +07（Antigravity · **Polaris v0.3.0**：3 底栏收口、彻底移除私服、发现瘦身 15→6 收编「今日种草」、Bundle ID 改名 `app.polaris.ios`、存储 `nw:*`→`polaris:*` 迁移、分裂按钮与桌面端双列适配，分支 `feat/ipa-mvp`）

- 仓库地址：https://github.com/capbeard/polaris
- 线上域名（当前生产服务暂保留 `newworld`）：https://newworld.finn199502.workers.dev；新目标域名 https://polaris.finn199502.workers.dev（`wrangler.jsonc` 暂保留 `"name": "newworld"` 并补齐 `previews.vars` 以兼容 Cloudflare Workers Builds `npx wrangler preview`，`worker/index.ts` 已预留 `ENABLE_LEGACY_REDIRECT: "false"` 开关，待切换生产域名时开启 301）
- 开发分支：`feat/ipa-mvp`
- **历史 Release**：
  - `ipa-v0.1.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.1.0
  - `ipa-v0.2.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.0
  - `ipa-v0.2.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.1（Actions run `51484468239`）
- **Polaris v0.3.0 变更摘要**：
  1. **架构收口（模块 1）**：彻底移除私服容器（路由/组件/指南/`pipeline:docker`/Docker JSON）；底栏收为 3 Tab（应用 `/` / 收藏 `/favorites` / 设置 `/settings`），`/` 吸顶顶栏放极简北极星图标 + `<h1>Polaris</h1>`；发现源精简为 6 个（默认：小众软件 / 异次元 / 少数派；可选：Widget / 秀儿科技 / 开源中国），全部图标本地化，收编为「应用」页顶部紧凑可折叠「今日种草」横滑条（仅留已读置灰 / 收藏 / 直达原链 / 一键搜应用 4 动作）。
  2. **命名收口（模块 2）**：`app.polaris.ios` / `app.polaris.ios.ShareExtension`、`polaris://` + `newworld://` 双注册过渡、`localStorage` 自动从 `nw:*` 迁移至 `polaris:*`（校验后删旧键）、备份导出 `version: 4` 双读兼容旧字段、`polaris-cache-v1` SW 与 `polaris-offline-cache-v1` IndexedDB、CSS 变量/类名/事件名全面 `polaris` 化；隐藏 Telegram 群组入口并移除硬编码 `@newworld_app` 回退。
  3. **核心体验修复（模块 3）**：消除设置页 CLS 与 `待站长填地址` 残留；镜像加速先显 `自动择优 · 测速中…` 再显节点与毫秒延迟并支持重测；收藏离线快照补齐 `iconUrl`/`version`/`stars`/`sizeBytes`/`updatedAt`/`author`/`repoUrl`/`isOfficial` 并完整复用 `AppCard`；转签名升级为分裂按钮（Split Button）并在设置页新增「默认签名工具」。
  4. **桌面端与视觉收口（模块 4）**：`>=1024px` 限宽 `880px` + 双列网格；新增 `Esc` / `/` / `Cmd+K` 全局快捷键；主题同步细滚动条；横向分类胶囊右侧渐隐遮罩；来源图标暗底占位 + 150ms 淡入。
- **破坏性升级提示**：iOS 包名已从 `app.newworld.ios` 变更为 `app.polaris.ios`，老用户须先导出 JSON 备份，卸载旧包安装新包后再导入恢复（已写入 `README.md` 与 `build-ipa.yml` Release 模板）。
- **下一步**：提交推送 `feat/ipa-mvp` 报站长/Muse 复验，确认后即可打 tag `ipa-v0.3.0` 出包并切换 Cloudflare Workers 新域名与 301 开关。
