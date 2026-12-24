# STATE — Polaris 当前状态

更新：2026-12-24（Antigravity · **Polaris v0.3.3**：体验精修、GitHub 搜索净化、收藏分段指标条与 ETag 实时追更、TeleStore 兼容与 README 门面焕新，分支 `main`）

- 仓库地址：https://github.com/capbeard/polaris
- 生产域名：https://polaris.finn199502.workers.dev/（`wrangler.jsonc` 服务名 `polaris`，GitHub 唯一自动构建检查为 `Workers Builds: polaris`）
- 旧域名 301 跳转桩：https://newworld.finn199502.workers.dev/（已断开 Git 自动部署，仅保留为 301 跳转桩：`ENABLE_LEGACY_REDIRECT=true` + `assets.run_worker_first=true`）
- 个人自定义域名规划：`fnhubx.com` 留待终版定型后绑定，本轮不操作 DNS / Workers 路由。
- 主分支：`main`（基于 `6c02be9`）
- **产品形态**：纯净第三方应用目录，三底栏 **应用（`/`）/ 收藏（`/favorites`）/ 设置（`/settings`）**；对外 Slogan 统一为 **「Polaris — 开源应用与侧载雷达」**（英文副标 `Open-source app & sideload radar.`），首页顶栏保持极简 `[北极星图标] Polaris` 不加口号。
- **历史 Release**：
  - `ipa-v0.1.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.1.0
  - `ipa-v0.2.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.0
  - `ipa-v0.2.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.2.1
  - `ipa-v0.3.0`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.0（Actions run `51539727377`）
  - `ipa-v0.3.1`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.1（Actions run `51548135064`）
  - `ipa-v0.3.2`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.2（Actions run `51559621967`）
  - `ipa-v0.3.3`：https://github.com/capbeard/polaris/releases/tag/ipa-v0.3.3
- **现行下线项（v0.3.1 起）**：已彻底下线私服容器（Docker）、「今日种草」、全部 RSS/TG 信息流管线与 Telegram 推送残留；`run-all.mjs` 仅保留 `sync-ios.mjs` + `sync-android.mjs`。
- **Polaris v0.3.3 变更摘要**：
  1. **iOS 搜索防放大 & GitHub 搜索净化**：全站 `<input>`/`<textarea>` 移动端字号设为 `text-[16px] lg:text-xs`，`AppLayout.astro` viewport 补 `maximum-scale=1, viewport-fit=cover`；GitHub 公开搜索容器加 `overflow-x-hidden`、标题 `break-all min-w-0`、卡片对齐 `AppCard`（补 Star 图标、作者头像、版本与 IPA/APK 徽章），缓存升至 `v2`，自动识别并折叠 `homebrew-*` / CLI / dotfiles 等非安装包噪音仓库。
  2. **收藏页分段指标条 & 消红点闭环**：顶部三张统计卡与筛选胶囊合并为一体化 3 格毛玻璃 Segmented Metric Bar（`全部` / `已下载` / `可更新`），空收藏夹隐藏统计条与搜索框；新增 `ignoredVersion` 字段与 `标为已装` / `跳过此版` / `全部标为已装` 操作，Polaris 内下载/转签自动推进 `downloadedVersion` 并清除 `ignoredVersion`。
  3. **ETag 实时追更 & 零闪烁水合**：新增 `src/lib/githubReleases.ts`（并发 4、持久化 `ETag` + `If-None-Match` 省流、30 分钟静默节流），收藏页顶栏新增「检查更新」按钮与诚实时效文案；主目录显示 `目录同步于 X 前`；「设置 → 进阶」新增可选本地 **GitHub Personal Access Token**（仅存 `localStorage`，不随备份导出，限额提至 5,000 次/时）；`/favorites` 与 `/settings` 改为 `client:only="react"` + 同步读取 `localStorage`，消除 `0 → 1` 与 `LCSign → Feather` 闪烁。
  4. **TeleStore 兼容 & 门面装潢**：增强 `url.ts` 与 `altsource.ts` 对缺失 `bundleIdentifier`、中文/空格 URL、字符串 `size`/数字 `version` 的容错及清晰可读的 CORS/超时/JSON 错误提示；`CustomSourcesPanel` 补兼容性说明；统一对外 Slogan 并重构 `README.md` 首屏门面；版本号全仓升至 `0.3.3`。
  5. **出包前最终精修（浅色极黑 + 5 项体验收口）**：深色黑金保持不变，浅色模式主按钮与大块选中态改为 `#111318` 深炭黑 + 白字、底栏激活态改为 `rgba(17,19,24,0.06)` + `#111318`、琥珀 `#D97706` 仅作微点缀；新增 `polaris:apps-tab:v1` 记忆视图；自定义源有订阅默认折叠表单并显示 `管理源 (N)` / `+ 添加源`；补齐源与源内应用图标及 `tintColor` 回退；`isGitHubDownloadUrl` 仅代理 `/releases/download/` 等二进制直链（修复 Joplin 发布页误走镜像）；安卓 APK 架构优先级改为 `arm64-v8a` > `universal`/无架构 > `arm32v7` 并重新同步 `android.json`。
  6. **最终补丁与出包规范（`f9c0e15` → `ea55fe7` + Release 修复）**：自定义源列表 PC 端补齐双列网格、搜索框一键清空按钮、设置页按使用频率重排为 3 组并补齐左侧图标对齐；全站 `AppCard` 操作栏统一单行布局（iOS 左侧 `[收藏][复制][下载]`、右侧实心分裂按钮 `[LCSign | ▾]`；安卓保留右侧 `[下载]`）；支持 Tailscale / 局域网 `http://` 自定义源（iOS 原生 `CapacitorHttp` + `NSAllowsArbitraryLoads=true` 直连，HTTPS 网页端给出明确 Mixed Content 引导）；补齐 Polaris 自身在自定义源中的图标回退与 `/apple-touch-icon.png` 静态资源；新用户默认主题改为 `system`（跟随系统）；新增 `src/lib/customSourceCache.ts`（30 分钟 SWR 缓存、单源与一键全部强刷、后台静默刷新失败不弹报错 Toast）；修复 `build-ipa.yml` 中 `gh release edit` 补充 `--draft=false --tag "${TAG_NAME}"` 并更新 v0.3.3 发版说明，避免重打 tag 后 Release 卡在草稿态。
- **下一步**：真机签装验证 `ipa-v0.3.3`，并由 Muse 同步更新 `capbeard/ipa-source` 中 `lcsign.json` 的 Polaris `v0.3.3` 条目（含 `iconURL: https://polaris.finn199502.workers.dev/apple-touch-icon.png`）。
