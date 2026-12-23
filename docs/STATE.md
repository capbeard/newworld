# STATE — 新世界当前状态

更新：2026-12-23 17:32 +07（Antigravity · IPA MVP 第 1 段脚手架可装，分支 `feat/ipa-mvp`）

- 线上 PWA（不受影响）：https://newworld.finn199502.workers.dev（`main` 分支 `v4.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启）
- 开发分支：`feat/ipa-mvp`（基于 `main` `28085ea` 切出；按 `docs/IPA-MVP.md` 分四段交付，当前完成 **第 1 段：脚手架可装**）
- **Capacitor 9 工程基线**：
  - `@capacitor/core` / `@capacitor/ios` / `@capacitor/cli`：`^9.2.1`
  - `@capacitor/app` / `@capacitor/browser` / `@capacitor/status-bar`：`^9.0.3`
  - 入口与依赖：**SwiftUI `@main`**（`ios/App/App/App.swift` + `CapacitorView.swift`，无 `Main.storyboard`）+ **纯 SPM**（`ios/App/CapApp-SPM/Package.swift`，无 CocoaPods / `Podfile`）
  - 最低 iOS 系统版本：**iOS `16.0`**（`.iOS(.v16)` / `IPHONEOS_DEPLOYMENT_TARGET = 16.0`）
  - Bundle ID：`app.newworld.ios`（常规默认值，使用显式 App ID 证书或 LCSign 签名时可自由改写）
  - AppIcon：由现有集装箱+玻璃方块 `public/icons/icon-1024.png` 生成全套 **18 个** 24 位不透明 iOS PNG（含 `1024x1024` 及 iPhone/iPad 各倍率），`Contents.json` 已校验无 BOM
- 第 1 段完成清单：
  1. 根目录新增 `capacitor.config.ts`（`webDir: 'dist'`、`contentInset: 'never'`、`StatusBar.overlaysWebView: true`）、`package.json` 新增 `cap:sync`、`public/_headers` 为 `/data/*` 增加 CORS 响应头。
  2. 生成 `ios/` SwiftUI + SPM 工程：配置 `CFBundleDisplayName` = `新世界`、`LSApplicationQueriesSchemes` 含 `loadcontroller`、`CFBundleURLTypes` 注册 `newworld` scheme；`ios/App/CapApp-SPM/Package.swift` 写入 `@capacitor/ios` / `CapacitorApp` / `CapacitorBrowser` / `CapacitorStatusBar`；`ios/.gitignore` 补充忽略 `App/CapApp-SPM/symlinks`。
  3. 新增 `src/lib/native/`（`platform.ts` / `http.ts` / `externalLinks.ts` / `statusBar.ts` / `bootstrap.ts` / `index.ts`）：
     - 能力探测真实反映运行时状态，`pushNotifications` / `icloudSync` / `appGroup` 严格为 `false`，无假入口。
     - 原生壳通过 `CapacitorHttp.get` 直连线上同源 JSON，断网/超时自动降级随包内置 `/data/*` 快照。
     - 捕获阶段拦截外部 `http/https` 链接交由系统浏览器（`SFSafariViewController`）打开，放行同源路由及 `loadcontroller://` 等自定义协议。
     - 状态栏前景色随 `data-theme` 自动切换（深色浅字 / 浅色暗字）。
  4. 最小侵入接入 `src/lib/data.ts`、`src/layouts/AppLayout.astro`（原生壳跳过 SW 注册与 Web 刷新条）、`src/lib/storage.ts`（`importBackupJson` 补全恢复 `enabledFeedSources` 与 `appIcon`，保障 PWA/IPA 导出导入无损互通）。
- 已知环境说明（Windows）：
  - 本机无 macOS Developer Mode symlink 权限，`npx cap add ios` 末步 `update ios` 创建 `symlinks/capacitor-ios` 报 `EPERM`；`cap copy ios` 已通过（`117ms`），SPM `Package.swift` 已按直连相对路径写好，待第 4 段 macOS GitHub Actions runner 实测 `cap sync ios` + `xcodebuild`。
- 验收结果（第 1 段）：
  - `npm run build`：`62` 文件 **`0 errors / 0 warnings / 0 hints`**，`15` 页构建成功，`dist/index.html` 中 `beacon.min.js === 1`。
  - 静态审计：新文件与配置 **`0` emoji、`0` 私有源地址**；`AppIcon/Contents.json` 合法 UTF-8（无 BOM）。
  - 390×844 PWA 零回归浏览器复验：五页（`/`、`25/78`；`/apps`、`166` 款；`/selfhost`、`59` 款；`/favorites`、`1/1/1`；`/settings`、`v4.3.0`）全部正常、**零横向溢出**、**`0` 应用/原生桥报错**、无假推送/iCloud 入口；备份导出 JSON → 导入恢复校验通过（`已恢复 1 条收藏与 0 个软件源`）。
- 下一步：**暂停等待站长/Muse 验收第 1 段**，确认后再启动 **第 2 段（离线缓存 + 本地通知 + LCSign 未装回退）**。
- 分工：Antigravity 负责前端与开源管线/IPA 工程；Muse 负责验收与运维；站长拍板
