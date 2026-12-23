# STATE — 新世界当前状态

更新：2026-12-23 20:17 +07（Antigravity · 回填 `ipa-v0.1.0` Release 实测数据 + 修复 iOS 原生壳无扩展名路由并准备发布 `ipa-v0.1.1`，分支 `feat/ipa-mvp`）

- 线上 PWA（不受影响）：https://newworld.finn199502.workers.dev（`main` 分支 `v4.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启）
- 开发分支：`feat/ipa-mvp`（基于 `main` `28085ea`）
- **历史 Release `ipa-v0.1.0`（保留不覆盖，已通过 GitHub API 实测复核）**：
  - Actions run：https://github.com/capbeard/newworld/actions/runs/51333755729（`completed/success`，artifact `newworld-v0.1.0-unsigned-ipa` = `3,207,178` 字节）
  - Release：https://github.com/capbeard/newworld/releases/tag/ipa-v0.1.0（`published_at: 2026-12-23T13:04:06Z`）
  - 附件：`newworld-v0.1.0-unsigned.ipa` = **`3,241,074` 字节**
  - SHA-256：`b3689b1c3e6543133066dfa6ed6c3cefe90f7715f215da328978d81dbbe7205d`
  - 已知缺陷（真机 iOS 27.3 / iPhone 17 实测）：Capacitor 本地服务器对无扩展名路径一律回退根 `index.html`，点击底栏 `/apps`、`/selfhost`、`/favorites`、`/settings` 均停留发现页。
- **本轮回填 `capbeard/ipa-source/apps.json` 条目（`ipa-v0.1.0` 实测版；待 `ipa-v0.1.1` 出包后按新版本同步替换）**：
  ```json
  {
    "name": "新世界",
    "bundleIdentifier": "app.newworld.ios",
    "developerName": "capbeard",
    "subtitle": "推开门，就是新世界 · 开源自建与侧载聚合",
    "localizedDescription": "发现科技与开源动态、管理 iOS/Android 高星应用与自建容器、收藏追踪新版。\n\n项目主页：https://github.com/capbeard/newworld\n当前 Release：https://github.com/capbeard/newworld/releases/tag/ipa-v0.1.0",
    "versions": [
      {
        "version": "0.1.0",
        "date": "2026-12-23T13:04:06Z",
        "downloadURL": "https://github.com/capbeard/newworld/releases/download/ipa-v0.1.0/newworld-v0.1.0-unsigned.ipa",
        "size": 3241074,
        "localizedDescription": "IPA MVP v0.1.0：五页套壳与 PWA 同源互通、离线缓存、本地通知查收藏更新、一键转 LCSign 回退、分享扩展导入软件源、schemaVersion: 1 容错。未签名包，详见 Release 签名说明。"
      }
    ],
    "iconURL": "https://raw.githubusercontent.com/capbeard/newworld/main/public/icons/icon-512.png",
    "category": "utilities",
    "tintColor": "#F5C04F",
    "screenshots": []
  }
  ```
- **本轮修复（方案 A，不改 Astro `build.format`，准备发布 `ipa-v0.1.1`）**：
  1. 新增 [src/lib/native/internalLinks.ts](file:///f:/agy/newworld/src/lib/native/internalLinks.ts)：
     - 导出 `normalizeRoutePathname`、`rewritePathForNativeStatic`、`toNativeRouteUrl`、`installInternalLinkInterceptor`。
     - 同源判定采用 `protocol + host`（兼容 iOS Capacitor `capacitor://localhost`）；仅改写同源无扩展名非根路径为 `<path>/index.html` 并完整保留 query 与 hash。
     - 冒泡阶段注册拦截器，保留 `AppLayout.astro` 激活态底栏点击平滑回顶与 `nw:tab-refresh` 行为。
  2. 统一接入：
     - `bootstrap.ts` 调用 `installInternalLinkInterceptor()`（仅 `isNativeApp()` 生效，Web/PWA 零改动）。
     - `notifications.ts`（通知点击 `route`）、`shareImport.ts`（分享导入 `/apps?...` 及 `onAppsPage` 判定）、`offlineBanner.ts`（`resolveActiveTabId`）全部走 `internalLinks.ts` 公共工具。
     - `AppLayout.astro` 的 `onFavPage`、`build.astro` / `sideload.astro` / `me.astro` 的旧路径重定向兼容 `/index.html`。
  3. 版本对齐：`ios/App/App.xcodeproj/project.pbxproj` 4 处 `MARKETING_VERSION` 升至 `0.1.1`。
- **Capacitor 9 工程基线（纯 SwiftUI `@main` + 纯 SPM，最低 iOS `16.0`）**：
  - `@capacitor/core` / `@capacitor/ios` / `@capacitor/cli`：`^9.2.1`（CLI 强制要求 Node `>=24.0.0`）
  - `@capacitor/app` / `@capacitor/app-launcher` / `@capacitor/browser` / `@capacitor/status-bar`：`^9.0.3`
  - `@capacitor/local-notifications`：`^9.0.1`
  - 默认 Bundle ID：`app.newworld.ios`；扩展：`app.newworld.ios.ShareExtension`
- 下一步：推送 `feat/ipa-mvp` 与新 tag `ipa-v0.1.1`（不覆盖 `ipa-v0.1.0`），监控 Actions 出包完成后核实 Release 与 SHA-256 并暂停报验收。
- 分工：Antigravity 负责前端与开源管线/IPA 工程；Muse 负责验收与运维（含 `capbeard/ipa-source` 写入）；站长拍板（含真机 LCSign 签装复验）
