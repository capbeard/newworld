# Polaris

<p align="center"><img src="public/icons/icon-512.png" width="128" alt="Polaris 北极星图标"></p>

**跟着北极星，找好应用 — Follow Polaris, find great apps.**

Polaris 专注于优质第三方开源应用的发现、收藏与版本追踪，同时在「设置 -> 进阶」中保留自建私服容器索引。采用 Astro + React + TypeScript 单一代码库，同时交付免签 Web PWA 与未签名 iOS IPA（Capacitor 9 / SwiftUI / 纯 SPM）。

- 在线 PWA（免费免签入口）：https://newworld.finn199502.workers.dev（子域名为历史名称，暂未改名，不影响使用）
- iOS IPA 下载：[GitHub Releases](https://github.com/capbeard/polaris/releases)
- 开源仓库：https://github.com/capbeard/polaris

## 快速上手

### 1. 安装 IPA

1. 前往 [GitHub Releases](https://github.com/capbeard/polaris/releases) 下载最新版本的 `polaris-v*-unsigned.ipa`（请下载附件中的 `.ipa`，不要下载 Source code）。
2. 使用 **LCSign**、**Feather**、**SideStore**、**AltStore** 或 **TrollStore** 导入签名安装（安装包为纯未签名产物，不含 `embedded.mobileprovision`）。
3. **Bundle ID 可自由改写**：默认主包 Bundle ID 为 `app.newworld.ios`（分享扩展为 `app.newworld.ios.ShareExtension`），保留默认可兼容已有源与链接连续性；使用显式 App ID 证书或 LCSign 时可按需修改。若证书不支持扩展签名，在签名工具中移除 `PlugIns/ShareExtension.appex` 后仅签主包即可，不影响全部核心功能。
4. 若暂不方便侧载签名，可直接使用在线 PWA 版本，并在浏览器中「添加到主屏幕」。

### 2. 添加软件源

- **应用内添加**：打开「应用」页，切换到「自定义源」，可一键勾选预置公开源，或粘贴公开的 **AltSource / F-Droid / Polaris JSON**（`https://`）源链接。
- **系统分享导入（iOS IPA）**：在 Safari 或其他应用中将软件源链接分享给「导入到 Polaris」，预览确认后即可加入自定义源；如未配置 App Group，扩展会自动通过 URL Scheme 传回主应用。
- 第三方社区源仅支持用户浏览器端/本机自行添加，不内置、不经过任何服务端代理。

### 3. 收藏与下载追踪

- **一键收藏**：在「发现」页点击动态卡片的收藏按钮（命中站内目录时直接收藏对应应用），或在「应用」页与「进阶 -> 私服容器」中收藏项目。
- **自动记版本**：点击下载或转签名会自动将应用加入收藏，并记录当前 `downloadedVersion` 与下载时间。
- **待更新提醒**：前往「收藏」页即可比对最新版、筛选「待更新」并查看更新说明；iOS 原生壳支持开启每日最多 1 次的本地更新通知（不依赖 APNs）。
- **备份与迁移**：在「设置 -> 备份与恢复」中导出或导入 JSON 备份（兼容 version 1 / 2 / 3），PWA 与 IPA 数据完全互通。

### 4. 长按切换签名工具

在 iOS 应用卡片上，**转签名**按钮支持双操作：

- **短按**：直接调用当前默认签名工具（默认 `LCSign`）。
- **长按**（桌面端可右键）：弹出已核验公开 URL Scheme 的 5 款签名工具列表，选择后即记住为默认：
  - **LCSign**（`loadcontroller://`）
  - **Feather**（`feather://install/<raw https://>`）
  - **SideStore**（`sidestore://`）
  - **AltStore**（`altstore://`）
  - **TrollStore**（`apple-magnifier://`）
- 若设备尚未安装对应签名工具，Polaris 会自动回退复制 `.ipa` 直链，方便粘贴到任意工具中安装。

## 页面结构

底栏保持简洁四页，核心路径更短：

- **发现**（`/`）：科技资讯与软件更新流，支持按来源筛选、一键收藏与直达站内应用详情。
- **应用**（`/apps`）：高星开源应用（iOS / 安卓切换）与自定义 JSON 软件源，内含官方直链、镜像下载加速、更新说明与长按转签名。
- **收藏**（`/favorites`）：已收藏 / 已下载 / 可更新统计与版本追踪列表。
- **设置**（`/settings`）：镜像下载加速（默认开启并自动测速，全不可达自动回退直连）、外观模式（深浅双色北极星图标自动适配）、备份与恢复、本地更新通知（仅原生壳）、进阶私服容器入口（`/selfhost`）、新手指南链接与关于信息。

## 本地开发与构建

环境要求：Node.js >= 24（Capacitor 9 依赖要求）

```bash
npm ci
npm run dev       # 启动本地开发服务
npm run check     # 运行 Astro / TypeScript 类型检查
npm run build     # 检查并构建静态产物到 dist/
npm run preview   # 本地预览构建结果
```

数据管线脚本（由 GitHub Actions 定时同步（实际调度间隔可能延迟）至 `public/data/`）：

```bash
npm run pipeline:ios
npm run pipeline:android
npm run pipeline:docker
npm run pipeline:feed
npm run pipeline:sync
```

iOS 未签名 IPA 通过 `.github/workflows/build-ipa.yml` 在 `macos-latest` 上自动执行 `npx cap sync ios`、`xcodebuild` 无签名构建、封装并发布至 GitHub Releases（推送 `ipa-v*` tag 或手动 `workflow_dispatch` 触发）。

## 目录说明

- `src/pages/`：四底栏主页面、进阶私服页（`/selfhost`）、教程详情页与旧路由跳转兼容
- `src/components/`：按功能拆分的 React / Astro UI 组件
- `src/lib/`：数据拉取（含 `schemaVersion` 兼容与缓存兜底）、存储、镜像测速、URL 校验与原生能力封装（`src/lib/native/`）
- `src/content/guides/`：实战教程 Markdown（新手引导以本 README 为准，软件内不再内置引导）
- `public/data/`：运行时 JSON 数据目录（均带 `schemaVersion: 1` 与 `generatedAt`）
- `ios/`：Capacitor 9 iOS 工程（SwiftUI `@main` + 纯 SPM + ShareExtension）
- `scripts/pipeline/`：公开来源自动抓取与校验脚本
- `docs/`：项目决策记录（`DECISIONS.md`）、当前状态（`STATE.md`）与实施规格（`IPA-MVP.md`）

## 合规与安全原则

- 仅索引公开开源项目官方直链与社区资讯摘要，不托管安装包或影视资源本体。
- 不提供服务端 CORS 代理；用户自填软件源仅在客户端直接请求。
- 所有外部链接强制校验 `https:` 协议并附加 `rel="noopener noreferrer"`；外链图片统一 `referrerPolicy="no-referrer"`。
- 界面仅展示来源类型、版本、更新时间等客观事实，不作任何安全担保承诺。
- 不在公开仓库与配置中写入任何私有源地址。

## 许可与反馈

- 反馈与交流：[Telegram 频道](https://t.me/newworld_app) · [交流群](https://t.me/newworld_app_chat)（频道/群组为历史名称，待改名）或提交 [GitHub Issues](https://github.com/capbeard/polaris/issues)。
- 历史说明：仓库原名 `capbeard/newworld`，已更名为 `capbeard/polaris`；为保证已有安装、源订阅与备份兼容，保留 `app.newworld.ios` Bundle ID、`newworld://` URL Scheme 与 `nw:*` 本地存储键名。
