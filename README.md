# Polaris

**跟着北极星，找好应用 — Follow Polaris, find great apps.**

Polaris 专注于优质第三方开源应用的发现、收藏与版本追踪。采用 Astro + React + TypeScript 单一代码库，同时交付免签 Web PWA 与未签名 iOS IPA（Capacitor 9 / SwiftUI / 纯 SPM）。

- 在线 PWA（免费免签入口）：https://polaris.finn199502.workers.dev
- iOS IPA 下载：[GitHub Releases](https://github.com/capbeard/polaris/releases)
- 开源仓库：https://github.com/capbeard/polaris

## v0.3.0 破坏性升级迁移指南（必读）

> **重要**：由于包名已正式收口为 **`app.polaris.ios`**，老版本用户（`v0.2.x` 及更早版本，`app.newworld.ios`）需先在旧 App 的「设置 → 备份与恢复」导出 JSON，卸载旧包后安装新包，再导入 JSON 恢复收藏与配置。

- 备份文件**双读兼容**：新版本可无损导入旧版 `version: 1 / 2 / 3` 及新版 `version: 4` JSON 备份。
- URL Scheme 已注册 **`polaris://`**，同时保留 **`newworld://`** 双注册一个版本作为过渡。
- 网页端 PWA 会自动将本地 `nw:*` 存储无损迁移至 `polaris:*` 并清理旧缓存。

## 快速上手

### 1. 安装 IPA

1. 前往 [GitHub Releases](https://github.com/capbeard/polaris/releases) 下载最新版本的 `polaris-v*-unsigned.ipa`（请下载附件中的 `.ipa`，不要下载 Source code）。
2. 使用 **LCSign**、**Feather**、**SideStore**、**AltStore** 或 **TrollStore** 导入签名安装（纯未签名产物，不含 `embedded.mobileprovision`）。
3. 默认主包 Bundle ID 为 **`app.polaris.ios`**（分享扩展为 **`app.polaris.ios.ShareExtension`**），显式 App ID 证书或 LCSign 签名时可按需改写。若证书不支持扩展签名，移除 `PlugIns/ShareExtension.appex` 后仅签主包即可，不影响全部核心功能。
4. 若暂不方便侧载签名，可直接使用在线 PWA 版本并「添加到主屏幕」。

### 2. 添加软件源

- **应用内添加**：打开首页「应用」，切换到「自定义源」，勾选预置公开源，或粘贴公开的 **AltSource / F-Droid / Polaris JSON**（`https://`）源链接。
- **系统分享导入（iOS IPA）**：在 Safari 或其他应用中将软件源链接分享给「导入到 Polaris」，预览确认后加入自定义源；扩展通过 `polaris://import-source` URL Scheme 传回主应用，无需强依赖 App Group。
- 第三方社区源仅支持用户浏览器端/本机自行添加，不内置、不经过任何服务端代理。

### 3. 收藏与下载追踪

- **一键收藏**：在应用卡片点击「收藏」（离线快照会完整保存图标、版本号、Star 数、包体大小与更新时间），或在「今日种草」卡片一键收藏。
- **自动记版本**：点击下载或唤起签名工具会自动将应用加入收藏，并记录当前 `downloadedVersion` 与下载时间。
- **待更新提醒**：前往「收藏」页比对最新版、筛选「待更新」并查看更新说明；iOS 原生壳支持开启每日最多 1 次的本地更新通知（不依赖 APNs）。
- **备份与迁移**：在「设置 → 备份与恢复」中导出或导入 JSON 备份（导出统一为 `version: 4`，兼容旧版 1/2/3 导入）。

### 4. 分裂按钮切换签名工具

在 iOS 应用卡片上，主签名按钮采用**分裂按钮（Split Button）**设计：

- **点击左侧**（如 `用 LCSign 打开`）：直接唤起当前默认签名工具；继续兼容长按触发选择。
- **点击右侧 `▾` 箭头**：展开 5 款已核验公开 URL Scheme 的工具（**LCSign** / **Feather** / **SideStore** / **AltStore** / **TrollStore**），支持一键切换或「设为默认」。
- 也可在「设置 → 默认签名工具」中统一修改。若设备未安装对应签名工具，Polaris 会自动回退复制 `.ipa` 直链。

## 页面结构（3 底栏 + 今日种草）

底部导航精简为 3 项，核心路径更直接：

- **应用**（`/`）：极简北极星图标 + `Polaris` 顶栏、紧凑可折叠「今日种草」（6 个精简源：默认开启 小众软件 / 异次元 / 少数派，可选开启 Widget / 秀儿科技 / 开源中国）、高星开源应用列表（iOS / 安卓切换）与自定义 JSON 软件源。桌面端（`>=1024px`）自动切换为双列网格，支持 `/` 或 `Cmd/Ctrl+K` 聚焦搜索、`Esc` 关闭弹窗。
- **收藏**（`/favorites`）：已收藏 / 已下载 / 可更新统计与版本追踪列表，与「应用」页复用同一卡片组件并完整展示真实图标与元数据。
- **设置**（`/settings`）：镜像下载加速（自动测速展示节点与毫秒延迟，支持重测）、默认签名工具、外观模式（深浅双色自适应与细滚动条）、本地更新通知（仅原生壳）、备份与恢复、关于与新手指南。

## 本地开发与构建

环境要求：Node.js >= 24

```bash
npm ci
npm run dev       # 启动本地开发服务
npm run check     # 运行 Astro / TypeScript 类型检查
npm run build     # 检查并构建静态产物到 dist/
npm run preview   # 本地预览构建结果
```

数据管线脚本（每小时由 GitHub Actions 自动同步至 `public/data/`）：

```bash
npm run pipeline:ios
npm run pipeline:android
npm run pipeline:feed
npm run pipeline:sync
```

iOS 未签名 IPA 通过 `.github/workflows/build-ipa.yml` 在 `macos-latest` 上自动执行 `npx cap sync ios`、`xcodebuild` 无签名构建、封装并发布至 GitHub Releases（推送 `ipa-v*` tag 或手动 `workflow_dispatch` 触发）。

## 合规与安全原则

- 仅索引公开开源项目官方直链与精选摘要，不托管安装包或影视资源本体。
- 不提供服务端 CORS 代理；用户自填软件源仅在客户端直接请求。
- 所有外部链接强制校验 `https:` 协议并附加 `rel="noopener noreferrer"`；外链图片统一 `referrerPolicy="no-referrer"`。
- 界面仅展示来源类型、版本、更新时间等客观事实，不作任何安全担保承诺。
- 不在公开仓库与配置中写入任何私有源地址。

## 历史说明

- 仓库原名 `capbeard/newworld`，已更名为 `capbeard/polaris`。
- Cloudflare Workers 已预留 `ENABLE_LEGACY_REDIRECT` 环境变量开关，可将旧域名 `newworld.finn199502.workers.dev` 301 重定向至 `https://polaris.finn199502.workers.dev`。
- 反馈与问题提交：[GitHub Issues](https://github.com/capbeard/polaris/issues)。
