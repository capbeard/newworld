# STATE — 新世界当前状态

更新：2026-12-20 12:55 +07（Antigravity · v4.3.0 UI 美化与性能优化专项）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `4.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（逐项落地 UI 美化与性能优化审计建议）：
  1. **UI 美化（`src/styles/global.css`）**：
     - **浅色模式对比度加固**：`--nw-muted` `#6b7280 → #525c6e`、`--nw-gold` `#b8862d → #a6741b`、`--nw-border` `0.08 → 0.105`、`--nw-pill` `0.055 → 0.065`，户外强光下 10–11px 弱色小字更清晰。
     - **深色模式微调**：`--nw-muted` `#98a2b3 → #9ca6b8`。
     - **原生平滑展开/收起**：新增 `.nw-collapse`（CSS Grid `0fr ↔ 1fr` + `opacity`）与 `.nw-fade-in`，并兼容 `prefers-reduced-motion: reduce`；已接入 `AppCard`、`DockerCard` 与 `DiscoverFeed` TG 正文展开。
     - **收藏页暖金强调条**：新增 `.nw-card-updatable`（3px 左侧暖金竖条 + 暖金描边），`AppCard` / `DockerCard` 在 `showDownloadedBanner && hasUpdate` 时自动启用，一扫即定位待更新项。
  2. **性能优化 1：首屏目录 JSON 拆离 `releaseNotes`（总体积减重 56%）**：
     - `scripts/pipeline/lib.mjs` 新增 `writeCatalogWithSplitNotes`，照常保留完整 `ios.json` / `android.json` / `docker.json` 兼容，同时产出紧凑索引 `*-index.json` 与独立说明字典 `*-notes.json`（统一补齐 `ios:`/`android:`/`docker:` 前缀）。
     - 实测减重：
       - `ios.json` `371.7 KB → ios-index.json 145.2 KB`（**-61%**），`ios-notes.json 187.1 KB`（160 条）
       - `android.json` `100.4 KB → android-index.json 51.7 KB`（**-49%**），`android-notes.json 34.6 KB`（49 条）
       - `docker.json` `156.1 KB → docker-index.json 81.2 KB`（**-48%**），`docker-notes.json 60.8 KB`（56 条）
       - 合计首屏：`628.2 KB → 278.1 KB`（**-56%**）。
     - `src/lib/data.ts` 优先读取 `*-index.json`（失败回退全量 JSON），新增内存缓存 + 并发去重 `fetchReleaseNotesForItem`（兼容有无平台前缀键名）；`src/layouts/AppLayout.astro` 全局徽章检查同步切换至 `*-index.json`，杜绝首屏误拉完整 `ios.json`。
     - `src/components/apps/AppCard.tsx` 与 `src/components/selfhost/DockerCard.tsx` 展开时按需懒加载说明并展示轻脉动占位。
  3. **性能优化 2：Service Worker 预缓存瘦身 + 有限容量图标/头像缓存（`public/sw.js`）**：
     - 升级 `nw-cache-v34`，预缓存列表改为 `*-index.json`。
     - 新增 `nw-img-v1` 图片缓存（`MAX_IMG_ENTRIES = 120`，FIFO 淘汰），对 `https:` 且 `destination === 'image'` 的跨源图标/头像做 Cache-First + 后台更新，纯前端无服务端代理，离线亦不破图。
- 验收：
  - `npm run build`：55 文件 `0 error / 0 warning / 0 hint`，`15` 页生成成功；`beacon.min.js === 1`；零 emoji；零 `iosawj`。
  - 390×844 深色 + 浅色 + Network 真机复验：
    - `/apps` 首载仅请求 `ios-index.json`，**未请求** `ios.json` 与 `ios-notes.json`；点击展开 `GestaltX` 按需拉取 `ios-notes.json`，`.nw-collapse[data-open="true"]`，官方简体中文说明完整渲染（`构建号 11140102`、`应用音频库`、`配对与设备连接`）。
    - `/selfhost` 首载仅请求 `docker-index.json`，点击展开 `Watchtower` 按需拉取 `docker-notes.json`，渲染正常。
    - `/favorites` 浅色模式文字对比度清晰，`GestaltX` 呈现 `.nw-card-updatable` 3px 暖金竖条 + `可更新` 胶囊 + `已下载 v1.0.0 → 最新 v1.1.1`；设置页底部显示 `v4.3.0`。
    - 全页无横向溢出，控制台 **0 应用报错**。
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上运维与复验；站长拍板
