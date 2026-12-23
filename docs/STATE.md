# STATE — 新世界当前状态

更新：2026-12-23 19:35 +07（Antigravity · IPA MVP 第 4 段：正式 tag Release `ipa-v0.1.0` 管线与 `ipa-source` 同步交接，分支 `feat/ipa-mvp`）

- 线上 PWA（不受影响）：https://newworld.finn199502.workers.dev（`main` 分支 `v4.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启）
- 开发分支：`feat/ipa-mvp`（基于 `main` `28085ea`；**第 1 / 2 / 3 段已全部通过验收**，第 4 段出包 Release 进行中）
- Stage 3 macOS 验证构建（已通过）：https://github.com/capbeard/newworld/actions/runs/51317467341（commit `5c46a59`，artifact `newworld-unsigned-check-ipa` = `3,206,922` 字节，含 `ShareExtension.appex` 校验通过）
- **Capacitor 9 工程基线（纯 SwiftUI `@main` + 纯 SPM，最低 iOS `16.0`）**：
  - `@capacitor/core` / `@capacitor/ios` / `@capacitor/cli`：`^9.2.1`（CLI 强制要求 Node `>=24.0.0`）
  - `@capacitor/app` / `@capacitor/app-launcher` / `@capacitor/browser` / `@capacitor/status-bar`：`^9.0.3`
  - `@capacitor/local-notifications`：`^9.0.1`
  - 默认 Bundle ID：`app.newworld.ios`（签名/LCSign 时可自由改写）；扩展：`app.newworld.ios.ShareExtension`
  - 工程基准版本：`MARKETING_VERSION = 0.1.0`（Release 构建由 tag `ipa-v*` 自动注入 `MARKETING_VERSION` 与 `CURRENT_PROJECT_VERSION`）
- 本轮完成清单（Stage 4）：
  1. **`.github/workflows/build-ipa.yml` 升级为正式 Tag Release 管线**：
     - 触发条件改为 `workflow_dispatch`（可选 `version` 输入，默认 `0.1.0`）+ `push: tags: ['ipa-v*']`；移除分支 `push` 触发，与 `sync-data.yml` 及 PWA 部署彻底隔离、互不阻塞。
     - 自动从 tag 解析版本号（如 `ipa-v0.1.0` -> `0.1.0`、`newworld-v0.1.0-unsigned.ipa`），`xcodebuild` 注入 `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION`。
     - 打包校验：`App.app`、`PlugIns/ShareExtension.appex` 均存在；两者 `CFBundleShortVersionString` 与 tag 版本一致；断言不含 `embedded.mobileprovision`；输出 `.sha256` 校验文件。
     - 产物双留：Actions artifact `newworld-v<version>-unsigned-ipa`（30 天保留）+ 幂等创建/更新 GitHub Release（附件 `.ipa` + `.sha256` + 完整中文签名说明：LCSign 导入、Bundle ID 可改写、移除 Embedded / 扩展说明、合规与 PWA 定位）。
  2. **`ios/App/App.xcodeproj/project.pbxproj`**：4 处 `MARKETING_VERSION` 从 `1.0` 对齐至 `0.1.0`。
  3. **`capbeard/ipa-source` 同步边界核实**：本地 SSH 密钥为 `capbeard/newworld` 单仓 Deploy Key，无 `capbeard/ipa-source` 写权限；且 `ipa-source` 的 `update_source.py` 每小时按 `capbeard` star 列表增删（当前未 star `capbeard/newworld`）且 `clean_version()` 未剥离 `ipa-v` 前缀。Release 完成后在验收汇报中给出基于真实 `downloadURL` / `size` / `published_at` 的精确 `apps.json` 条目与两处同步要求交由 Muse / 站长写入。
- 下一步：推送 `feat/ipa-mvp` 与 annotated tag `ipa-v0.1.0`，等待 Actions Release 完成并核实产物与 Release 页面，回写精确 URL / 大小 / SHA-256 后暂停报最终验收。
- 分工：Antigravity 负责前端与开源管线/IPA 工程；Muse 负责验收与运维（含 `capbeard/ipa-source` 写入）；站长拍板（含真机 LCSign 签装复验）
