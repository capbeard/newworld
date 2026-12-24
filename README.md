<div align="center">

<img src="public/icons/icon-512.png" width="88" height="88" alt="Polaris" />

# Polaris

**开源应用与侧载雷达 · Open-source app & sideload radar.**

[![Latest Release](https://img.shields.io/github/v/release/capbeard/polaris?filter=ipa-v*&label=Release&color=f5c04f&style=flat-square)](https://github.com/capbeard/polaris/releases/latest)
[![iOS Unsigned IPA](https://img.shields.io/badge/iOS-Unsigned%20IPA-111827?style=flat-square&logo=apple&logoColor=white)](https://github.com/capbeard/polaris/releases)
[![Live PWA](https://img.shields.io/badge/PWA-Online-0ea5e9?style=flat-square&logo=cloudflare&logoColor=white)](https://polaris.finn199502.workers.dev/)
[![License](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](https://github.com/capbeard/polaris)

**[立即打开在线 PWA](https://polaris.finn199502.workers.dev/) · [下载最新 iOS IPA](https://github.com/capbeard/polaris/releases/latest) · [快速上手](#快速上手)**

</div>

---

## 核心特性

1. **GitHub 开源直链与净化搜索**：精选高星 iOS / 安卓开源应用直链，公开搜索按当前平台优先匹配 `.ipa` / `.apk` Release 资产，自动折叠 `homebrew-*` / CLI 等噪音仓库。
2. **5 款签名工具分裂转签**：主按钮一键唤起默认签名工具，点右侧 `▾` 或长按切换 **LCSign / Feather / SideStore / AltStore / TrollStore**，未安装自动回退复制直链。
3. **GHProxy 镜像自动测速**：默认开启并实测多节点延迟，全部不可达时透明回退官方直连，支持随时手动重测。
4. **纯浏览器 AltSource / TeleStore 自定义源**：零后端、零 CORS 代理；兼容标准 AltSource、F-Droid、Polaris JSON 及 TeleStore 等外部转换源，支持 iOS 系统分享预览导入。
5. **浅色极黑 + 深色黑金双主题**：浅色模式 `#111318` 极黑主色、深色模式黑金配色，默认跟随系统。
6. **免登录本地备份与 ETag 实时追更**：收藏夹直连 GitHub Releases 并持久化 `ETag`（命中 `304` 不耗限额，可选在「设置 → 进阶」配置仅存本地的 GitHub Token 提限至 5,000 次/小时）；支持 `标为已装` / `跳过此版` 消除假红点及 `version: 4` JSON 备份恢复。

---

## 界面预览

<p align="center"><img src="docs/assets/preview.webp" alt="Polaris iOS Preview" width="820" /></p>

---

## v0.3.x 升级迁移指南（从 v0.2.x 及更早版本升级必读）

> **重要**：包名已正式收口为 **`app.polaris.ios`**，老版本用户（`v0.2.x` 及更早版本，`app.newworld.ios`）需先在旧 App 的「设置 → 备份与恢复」导出 JSON，卸载旧包后安装新包，再导入 JSON 恢复收藏与配置。

- 备份文件**双读兼容**：可无损导入旧版 `version: 1 / 2 / 3`（含历史 `feed` 收藏与旧字段）及新版 `version: 4` JSON 备份。
- URL Scheme 已注册 **`polaris://`**，同时保留 **`newworld://`** 双注册作为过渡。
- 网页端 PWA 会自动将本地 `nw:*` 存储无损迁移至 `polaris:*` 并清理旧缓存与已退役键。

## 快速上手

### 1. 安装 IPA

1. 前往 [GitHub Releases](https://github.com/capbeard/polaris/releases) 下载最新版本的 `polaris-v*-unsigned.ipa`（请下载附件中的 `.ipa`，不要下载 Source code）。
2. 使用 **LCSign**、**Feather**、**SideStore**、**AltStore** 或 **TrollStore** 导入签名安装（纯未签名产物，不含 `embedded.mobileprovision`）。
3. 默认主包 Bundle ID 为 **`app.polaris.ios`**（分享扩展为 **`app.polaris.ios.ShareExtension`**），显式 App ID 证书或 LCSign 签名时可按需改写。若证书不支持扩展签名，移除 `PlugIns/ShareExtension.appex` 后仅签主包即可。
4. 暂不便侧载签名时，可直接使用 [在线 PWA](https://polaris.finn199502.workers.dev/) 并「添加到主屏幕」。

### 2. 添加软件源

- **应用内添加**：打开首页「应用 → 自定义源」，勾选预置公开源，或粘贴公开的 **AltSource / F-Droid / Polaris JSON / TeleStore** 源链接。Web PWA 遵循浏览器 HTTPS 策略；iOS IPA 原生端支持局域网与 Tailscale（`100.64.0.0/10`）明文 `http://` 自定义源，并支持单源/全部强刷与 30 分钟 SWR 静默缓存刷新。
- **系统分享导入（iOS IPA）**：在 Safari 或其他应用中将软件源链接分享给「导入到 Polaris」，预览确认后加入自定义源（通过 `polaris://import-source` 传回主应用）。
- 第三方社区源仅支持用户浏览器端/本机自行添加，不内置、不经过任何服务端代理。

### 3. 收藏、实时追更与消红点

- **一键收藏 & 自动记版本**：点亮星标、下载或唤起签名工具会自动将应用存入收藏并记录 `downloadedVersion`。
- **ETag 实时核对**：在「收藏」页点击右上角刷新图标（或距上次超过 30 分钟进入自动静默检查），直连 GitHub Releases 并利用 `If-None-Match` 省流省配额。
- **告别假红点**：在外部更新过应用时，可点击「标为已装」或「跳过此版」，待更新筛选还提供「全部标为已装」。
- **备份与迁移**：在「设置 → 备份与恢复」中导出或导入 JSON 备份（本地 GitHub Token 不会写入备份文件）。

### 4. 分裂按钮切换签名工具

在 iOS 应用卡片上，主签名按钮采用**分裂按钮（Split Button）**设计：

- **点击左侧**（如 `用 LCSign 打开`）：直接唤起当前默认签名工具；继续兼容长按触发选择。
- **点击右侧 `▾` 箭头**：展开 5 款工具（**LCSign** / **Feather** / **SideStore** / **AltStore** / **TrollStore**），支持一键切换或「设为默认」。
- 也可在「设置 → 默认签名工具」中统一修改。若设备未安装对应签名工具，Polaris 会自动回退复制 `.ipa` 直链。

## 页面结构（3 底栏）

- **应用**（`/`）：极简 `[北极星图标] Polaris` 顶栏、站内/GitHub 净化搜索、分类筛选、iOS / 安卓切换、高星开源应用列表与自定义 JSON 软件源。桌面端（`>=1024px`）双列网格，支持 `/` 或 `Cmd/Ctrl+K` 聚焦搜索、`Esc` 关闭弹窗。
- **收藏**（`/favorites`）：一体化 3 格分段指标条（`全部` / `已下载` / `可更新`）、ETag 实时检查与批量已装操作，复用 `AppCard` 完整展示图标、版本、Star 与体积。
- **设置**（`/settings`）：镜像下载加速（自动测速与重测）、默认签名工具、外观模式、本地 GitHub Token（进阶）、本地更新通知（原生壳）、备份与恢复、关于与新手指南。

## 本地开发与构建

环境要求：Node.js >= 24

```bash
npm ci
npm run dev       # 启动本地开发服务
npm run check     # 运行 Astro / TypeScript 类型检查
npm run build     # 检查并构建静态产物到 dist/
npm run preview   # 本地预览构建结果
```

目录数据同步脚本：

```bash
npm run pipeline:ios
npm run pipeline:android
npm run pipeline:check
npm run pipeline:sync
```

iOS 未签名 IPA 由 `.github/workflows/build-ipa.yml` 在 `macos-latest` 上自动执行 `npx cap sync ios`、`xcodebuild` 无签名构建并发布至 GitHub Releases（推送 `ipa-v*` tag 或手动 `workflow_dispatch` 触发）。

## 合规与安全原则

- 仅索引公开开源项目官方直链，不托管安装包或影视资源本体。
- 不提供服务端 CORS 代理；用户自填软件源与实时追更仅在客户端直接请求。
- Web PWA 遵循浏览器 HTTPS 策略；iOS IPA 原生端支持局域网与 Tailscale（`100.64.0.0/10`）明文 `http://` 自定义源，并支持单源/全部强刷与 30 分钟 SWR 静默缓存刷新。外部链接附加 `rel="noopener noreferrer"`；外链图片统一 `referrerPolicy="no-referrer"`。
- 界面仅展示来源类型、版本、同步时间等客观事实，不作任何安全担保承诺。
- 不在公开仓库与配置中写入任何私有源地址。

## 历史说明

- 仓库原名 `capbeard/newworld`，已更名为 `capbeard/polaris`。
- 线上生产域名：`https://polaris.finn199502.workers.dev/`（旧域名 `newworld.finn199502.workers.dev` 保留为独立 301 跳转桩）。
- 反馈与问题提交：[GitHub Issues](https://github.com/capbeard/polaris/issues)。
