# STATE — Polaris（原新世界）当前状态

更新：2026-12-23 22:20 +07（Antigravity · **Polaris v0.2.0 改版**：品牌/双版图标/四底栏/设置精简/转签名长按切换/发现直达，分支 `feat/ipa-mvp`）

- 线上 PWA（不受影响）：https://newworld.finn199502.workers.dev（`main` 分支 `v4.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启）
- 开发分支：`feat/ipa-mvp`（基于 `main` `28085ea`）
- **历史 Release**：
  - `ipa-v0.1.0`（保留不覆盖）：https://github.com/capbeard/newworld/releases/tag/ipa-v0.1.0（`3,241,074` 字节，SHA-256 `b3689b1c3e6543133066dfa6ed6c3cefe90f7715f215da328978d81dbbe7205d`）
  - `ipa-v0.1.1`（路由修复提交 `9f5a1f0`，此前 run `51342301989` 因托管池无机器取消；本轮修复已完整合入 `ipa-v0.2.0`）
- **Polaris v0.2.0 改版清单（6 项全部落地）**：
  1. **品牌升级 Polaris**：显示名、PWA manifest、全站页面标题、分享扩展与关于弹窗全部改为 `Polaris`，口号「跟着北极星，找好应用」；仓库名、频道、Bundle ID（`app.newworld.ios`）、URL Scheme（`newworld://`）与本地存储键（`nw:*`）保留不动，确保已有链接与备份完全兼容。
  2. **北极星浅色/深色双版图标**：由站长定稿 `polaris-light.jpg` / `polaris-dark.jpg` 生成不透明 24 位 RGB PNG（白底版星形色阶适度加深不改星形）：
     - iOS：`ios/App/App/Assets.xcassets/AppIcon.appiconset/` 升级为 Xcode 16 Universal 1024×1024（`AppIcon-Light.png` + `AppIcon-Dark.png` `luminosity: dark`，UTF-8 无 BOM）。
     - PWA / Web：同步覆盖深色主图（`icon-1024`/`512`/`maskable-512`/`192`/`apple-touch-icon`/`favicon-32`）并新增浅色版（`icon-light-192`/`180`/`favicon-light-32`），`AppLayout.astro` 随 `data-theme` 与系统 `prefers-color-scheme` 自动切换；`sw.js` 升至 `nw-cache-v35`。
  3. **四底栏 + 私服收进设置「进阶」**：底栏精简为四页（发现 `/` → 应用 `/apps` → 收藏 `/favorites` → 设置 `/settings`），私服数据/卡片/管线完整保留，入口移至设置页「进阶 -> 私服容器」，`/selfhost` 顶部增加 `返回设置`；原生壳内部导航自动改写 `/selfhost` -> `/selfhost/index.html`。
  4. **设置页清理**：
     - 版本号通过 `astro.config.mjs` `define.__APP_VERSION__` 构建期注入（CI 由 tag 传入 `POLARIS_APP_VERSION`），IPA 与 PWA 同源展示真实 `v0.2.0`；
     - 彻底移除 Bot 更新提醒入口、`telegram` 抽屉、`/bind`、`已绑定`/`未绑定` 假绑定残留；
     - 新手引导改名「使用说明」，仅按需弹窗、绝不自动强弹；
     - 镜像下载加速默认开启并 30 分钟会话节流自动测速择优（全不可达时运行时自动回退直连），设置页只留单一开关。
  5. **转签名长按切换**（`src/lib/native/signers.ts`、`SignerPickerModal.tsx`、`AppCard.tsx`）：
     - 仅收录已核验公开仓库源码/官方文档 URL Scheme 的 5 款工具：`LCSign`（`loadcontroller://`）、`Feather`（`feather://install/<raw https://>`）、`SideStore`（`sidestore://`）、`AltStore`（`altstore://`）、`TrollStore`（`apple-magnifier://`）；`Info.plist` `LSApplicationQueriesSchemes` 同步注册 5 个 scheme。
     - 短按用默认工具（默认 LCSign），长按 450ms / 右键弹出选择并记住为默认；未安装回退复制 `.ipa` 直链完整保留。
  6. **发现页缩短路径**（`DiscoverFeed.tsx`、`AppsHub.tsx`）：
     - 每条卡片提供一键收藏按钮（命中站内目录则直接收藏应用，否则收藏动态）；
     - 命中站内应用目录的卡片提供「直达 <应用名>」胶囊，点击直跳 `/apps?app=<canonicalId>`（原生壳自动改写为 `/apps/index.html?app=...`）并自动切平台、置顶且展开该应用详情。
- **Capacitor 9 工程基线（纯 SwiftUI `@main` + 纯 SPM，最低 iOS `16.0`）**：
  - `@capacitor/core` / `@capacitor/ios` / `@capacitor/cli`：`^9.2.1`（Node `>=24.0.0`）
  - 工程版本：`package.json` = `0.2.0`，`project.pbxproj` `MARKETING_VERSION` = `0.2.0`，`site.json` `appVersion` = `0.2.0`
  - CI 产物名：`polaris-v<version>-unsigned.ipa`、artifact `polaris-v<version>-unsigned-ipa`
- 下一步：本地单测 + build + 390×844 QA 通过后推送 `feat/ipa-mvp` 并打 annotated tag `ipa-v0.2.0`，等待 Actions 出包核实 Release 后暂停报验收。
- 分工：Antigravity 负责前端与开源管线/IPA 工程；Muse 负责验收与运维（含 `capbeard/ipa-source` 写入）；站长拍板（含真机深浅图标与四底栏复验）
