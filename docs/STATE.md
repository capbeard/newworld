# STATE — 新世界当前状态

更新：2026-12-23 17:41 +07（Antigravity · IPA MVP 第 1 段条件修复 + 第 2 段离线/通知/LCSign回退/macOS编译检查，分支 `feat/ipa-mvp`）

- 线上 PWA（不受影响）：https://newworld.finn199502.workers.dev（`main` 分支 `v4.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启）
- 开发分支：`feat/ipa-mvp`（基于 `main` `28085ea`；当前完成 **第 1 段条件修复 + 第 2 段 + 最小 macOS 编译验证 workflow**）
- **Capacitor 9 工程基线（纯 SwiftUI `@main` + 纯 SPM，最低 iOS `16.0`）**：
  - `@capacitor/core` / `@capacitor/ios` / `@capacitor/cli`：`^9.2.1`
  - `@capacitor/app` / `@capacitor/app-launcher` / `@capacitor/browser` / `@capacitor/status-bar`：`^9.0.3`
  - `@capacitor/local-notifications`：`^9.0.1`
  - Bundle ID：`app.newworld.ios`（签名/LCSign 时可自由改写）
  - AppIcon：由 `public/icons/icon-1024.png` 生成全套 **18 个** 24 位不透明 iOS PNG，`Contents.json` 无 BOM
- 本轮完成清单：
  1. **第 1 段条件修复（`ios/App/App/Info.plist`）**：
     - `CFBundleDisplayName` 规范为 Tab 缩进字面量 `<string>新世界</string>`（UTF-8 无 BOM），`CFBundleDevelopmentRegion` 设为 `zh_CN`。
  2. **离线缓存 + 时间戳 + 恢复自动刷新**（`src/lib/native/offlineCache.ts`、`offlineBanner.ts`、`http.ts`、`src/lib/data.ts`、`AppLayout.astro`、`FavoritesPanel.tsx`）：
     - Network-First + IndexedDB（`nw-offline-cache-v1`）兜底（原生壳末级兜底随包 `/data/*` 快照），记录 `fetchedAt` / `dataUpdatedAt` 时间戳；无 IndexedDB 时自动回退内存 Map。
     - `#nw-offline-banner` 在线完全隐藏（0 占位），离线/缓存兜底时明确标示 `当前离线 · 展示缓存数据（缓存于 MM-DD HH:mm）` 并提供「刷新」按钮；网络恢复或原生切回前台自动隐藏提示并派发 `nw:tab-refresh` 无感刷新（含收藏页）。
  3. **本地通知查收藏更新（不依赖 APNs）**（`src/lib/native/notifications.ts`、`src/types/contract.ts`、`src/lib/storage.ts`、`src/components/SettingsPanel.tsx`）：
     - 严格能力门控：仅 `isNativeApp() && localNotifications` 生效，Web PWA 完全隐藏入口、零假状态。
     - 启动延迟 1.5s 检查 + 切回前台每日最多 1 次（24h 节流）；对比已记录 `downloadedVersion` 与最新目录，按 `canonicalId -> latestVersion` 持久化去重（`nw:local-notify-state:v1`），同版本绝不重复通知。
     - 聚合发送 1 条本地通知（`id: 9001`），点击直达 `/favorites?filter=updatable`。
     - 设置页（仅原生端可见）提供 `localUpdateNotifyEnabled` 开关、上次检查时间与「立即检查」测试按钮；该字段同步纳入 JSON 备份导入导出（保持 `version: 3` 互通）。
  4. **一键转 LCSign 未装回退**（`src/lib/native/lcsign.ts`、`src/components/apps/AppCard.tsx`）：
     - 原生 iOS 通过 `AppLauncher.canOpenUrl({ url: 'loadcontroller://' })` 真实探测，未安装直接回退复制 `.ipa` 直链并提示「未检测到 LCSign，已复制 .ipa 直链，请在签名工具中粘贴导入」。
     - Web / Safari 通过 `visibilitychange/pagehide/blur` + 1.1s 超时回退复制直链，杜绝死按钮；点击仍立即自动入藏并记录 `downloadedVersion`。
  5. **最小 macOS 无签名编译验证 workflow**（`.github/workflows/build-ipa.yml`）：
     - `workflow_dispatch` 手动触发（`macos-15`），执行 `npm ci → npm run build → npx cap sync ios → plutil -lint & CFBundleDisplayName 校验 → xcodebuild Release iphoneos CODE_SIGNING_ALLOWED=NO → 打包 newworld-unsigned-check.ipa → upload-artifact`（7 天保留）；不阻塞 `sync-data.yml` 与 PWA 部署。
  6. **工程卫生**：`tsconfig.json` `exclude` 加入 `"ios"`，避免 `astro check` 误扫生成后的 `ios/App/App/public/`。
- 验收结果：
  - `npm run check`：`66` 文件 **`0 errors / 0 warnings / 0 hints`**；`npm run build`：`15` 页构建成功，`dist/index.html` 中 `beacon.min.js === 1`。
  - `npx cap copy ios`：`91ms` 通过；`Info.plist` 无 BOM 且字面量 `CFBundleDisplayName = "新世界"`；新文件 **`0` emoji、`0` 私有源地址**。
  - 390×844 浏览器自测：五页零横向溢出、**`0` 应用报错**；`#nw-offline-banner` 在线隐藏；Web PWA 无假本地通知/推送/iCloud 入口；`dsh-Go` 点击 `转 LCSign` 后立即自动收藏并记录 `downloadedVersion: "2.3.0"`（收藏页 `已下载（2）` 确认）。
  - 沙盒限制未直测项（待真机 / Actions 复验）：浏览器隔离沙盒无法直接派发 `offline/online` 事件检查 IndexedDB 兜底横幅，且会直接拦截 `loadcontroller://` scheme 导致无法观察 Web 1.1s 复制回退 Toast；macOS 实编译请直接在 Actions 手动运行 `build-ipa.yml`（选 `feat/ipa-mvp` 分支）。
- 下一步：**暂停等待站长/Muse 验收第 2 段并试跑 `build-ipa.yml` 验证 macOS 无签名编译**，确认后再启动 **第 3 段（分享扩展 + 数据契约 `schemaVersion`）**。
- 分工：Antigravity 负责前端与开源管线/IPA 工程；Muse 负责验收与运维；站长拍板
