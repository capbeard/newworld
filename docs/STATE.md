# STATE — 新世界当前状态

更新：2026-12-23 18:08 +07（Antigravity · IPA MVP 第 3 段分享扩展 + 数据契约 `schemaVersion: 1` + CI Node 24 与共享 Scheme 修复，分支 `feat/ipa-mvp`）

- 线上 PWA（不受影响）：https://newworld.finn199502.workers.dev（`main` 分支 `v4.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启）
- 开发分支：`feat/ipa-mvp`（基于 `main` `28085ea`；当前已完成 **第 1 段 + 第 2 段 + 第 3 段（分享扩展导入源 + 数据契约版本化）**）
- **Capacitor 9 工程基线（纯 SwiftUI `@main` + 纯 SPM，最低 iOS `16.0`）**：
  - `@capacitor/core` / `@capacitor/ios` / `@capacitor/cli`：`^9.2.1`（CLI 强制要求 Node `>=24.0.0`）
  - `@capacitor/app` / `@capacitor/app-launcher` / `@capacitor/browser` / `@capacitor/status-bar`：`^9.0.3`
  - `@capacitor/local-notifications`：`^9.0.1`
  - Bundle ID：`app.newworld.ios`（签名/LCSign 时可自由改写）；扩展：`app.newworld.ios.ShareExtension`
  - AppIcon：由 `public/icons/icon-1024.png` 生成全套 **18 个** 24 位不透明 iOS PNG，`Contents.json` 无 BOM
- 本轮完成清单（Stage 3）：
  1. **iOS 分享扩展 `ShareExtension`（无 App Group 强依赖）**（`ios/App/ShareExtension/Info.plist`、`ShareViewController.swift`、`ios/App/App.xcodeproj/project.pbxproj`）：
     - 纯 UIKit + `UniformTypeIdentifiers`（`APPLICATION_EXTENSION_API_ONLY = YES`），接收 `public.url` 与 `public.plain-text` 中的 `https://` 链接；拒绝非 `https://` 与 Telegram 链接（`t.me` / `telegram.me` / `telegram.dog`）并给出中文报错卡片。
     - 通过 `newworld://import-source?url=...`（`UIResponder` 链 `openURL:options:completionHandler:`）交回主 App 完成解析预览与确认，不强依赖 App Group 能力，便于自签改 Bundle ID。
     - 主工程已配置 `Embed Foundation Extensions`（`dstSubfolderSpec = 13`）与 `PBXTargetDependency`，CI 断言 `${APP_PATH}/PlugIns/ShareExtension.appex` 存在。
  2. **分享导入预览与确认前端闭环**（`src/lib/native/shareImport.ts`、`bootstrap.ts`、`index.ts`、`src/lib/altsource.ts`、`AppsHub.tsx`、`CustomSourcesPanel.tsx`）：
     - 原生端监听 `App.getLaunchUrl()` 与 `appUrlOpen`，Web/路由兼容 `?tab=sources&importSource=...&importError=...` 并自动用 `history.replaceState` 清理 query。
     - `fetchAndParseAltSource` 在原生端走 `CapacitorHttp.get` 避开 WKWebView CORS，Web PWA 保持纯浏览器 `fetch()`（严禁服务端代理）。
     - 自动弹出「导入软件源预览」弹窗，展示源名称、解析应用总数及前 6 款预览，点击「确认加入自定义源」才写入；坏链接 / 非法协议展示人话中文报错、隐藏/禁用确认按钮、零坏数据写入。
  3. **数据契约版本化 `schemaVersion: 1`**（`scripts/pipeline/lib.mjs`、`sync-feed.mjs`、`public/data/**/*.json`、`src/types/contract.ts`、`src/lib/data.ts`、`AppLayout.astro`、`DATA_CONTRACT.md`）：
     - 管线统一封装 `withContractEnvelope`，并完成 **31/31** 个现有 `public/data/**/*.json` 写入 `schemaVersion: 1`、`generatedAt`（ISO 8601 UTC），保留原有 `version`、`updatedAt` 及 `site.json` 的 `cfBeaconToken`。
     - 修复 `sync-feed.mjs:803` 缺少闭合 `), nowIso)` 语法问题、`src/lib/data.ts` 7 处 `version` 类型与信封透传、`EnhancementsResponse` 缺可选信封字段。
     - 客户端容错解析：缺 `schemaVersion` 视为 `1`、忽略未知字段；高版本或 `minAppVersion` 不满足时触发 `nw:schema-incompatible` 与非阻塞顶部横幅 `#nw-schema-banner`，绝不白屏。
     - 完整更新 `DATA_CONTRACT.md`（契约版本化规则、废弃策略、31 文件清单、`localUpdateNotifyEnabled`、`nw:hidden-feed:v1` 退役、变更记录）。
  4. **macOS CI 构建修复与共享 Scheme**（`.github/workflows/build-ipa.yml`、`ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme`）：
     - 根因确认：Stage 2 run `51314025526`（https://github.com/capbeard/newworld/actions/runs/51314025526）在 Step 6 `Sync Capacitor iOS (SPM)` 1 秒失败，原因为 `node-version: 22` 不满足 `@capacitor/cli@9.2.1` `package.json` 的 `"engines": { "node": ">=24.0.0" }`（`bin/capacitor` 直接 `exit 1`）。
     - 修复：升级 workflow 为 `node-version: 24`；补充 `set -o pipefail` + `xcodebuild.log` 失败时输出最多 20 行 `::error::` 注解；新增共享 `App.xcscheme`（`buildImplicitDependencies = "YES"`）确保双 target 稳定无签名构建。
- 本地验收结果：
  - `node --check scripts/pipeline/lib.mjs` / `sync-feed.mjs`：通过；`npm run check`：`67` 文件 **`0 errors / 0 warnings / 0 hints`**；`npm run build`：`15` 页构建成功，`dist/index.html` `beacon.min.js === 1` 且包含 `#nw-schema-banner`。
  - `npx cap copy ios`：`87.82ms` 通过；31/31 JSON 均含 `schemaVersion: 1`、合法 `generatedAt`、无 BOM 且保留 `version`；`site.json` 保留 `cfBeaconToken`（len 32）；两份 `Info.plist` 无 BOM；`project.pbxproj` 括号平衡、`ShareExtension.appex` 与 `Embed Foundation Extensions` 就绪；新增代码 `0` emoji、`0` 私有源地址。
  - 390×844 浏览器 QA（四项全过）：
    1. 真实源 `capbeard/ipa-source/main/lcsign.json` 自动切至 `自定义源`、清理 URL、弹窗预览 `capbeard IPA 源`（共 `30` 款 + 前 6 款预览），确认加入后显示 `已添加 1 个源` 与 30 条应用。
    2. 不可达/非 JSON 源 `https://example.com/not-a-source.json`：弹窗提示 `该源不支持网页跨域预览（CORS）...`，无确认按钮，数量不变（`1`）。
    3. 非法协议 `http://bad.example/source.json`：弹窗提示 `仅支持导入 https:// 开头的安全软件源链接。`，无确认按钮，数量不变（`1`）。
    4. 五页回归（`/`、`/apps`、`/selfhost`、`/favorites`、`/settings`）：全部 HTTP 200、无白屏、`#nw-schema-banner` 均隐藏、无横向溢出、0 未捕获应用异常。
- 下一步：推送 Stage 3 至 `feat/ipa-mvp`，确认新 `build-ipa.yml`（Node 24 + `App.xcscheme` + `ShareExtension.appex` 校验）运行结果并汇报 **第 3 段验收**，**暂停等待站长/Muse 确认后再启动第 4 段（tag Release + 同步 LCSign 源）**。
- 分工：Antigravity 负责前端与开源管线/IPA 工程；Muse 负责验收与运维；站长拍板
