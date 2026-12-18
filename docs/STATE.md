# STATE — 新世界当前状态

更新：2026-12-18 12:30 +07（Antigravity · v1.2.0 内容扩充与分页懒加载完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.2.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.2.0 内容扩充）：
  1. **信息流日更 50+ 与无限滚动**：
     - `sources.config.json` 启用 10 个科技 RSS 源（少数派/爱范儿/V2EX/IT之家/阮一峰周刊/小众软件/Solidot/机核/蓝点网/开源中国）、TG 双频道（`zaihuapd`、`me888888888888`，广告过滤+去重+摘要+原帖外链，不抓全文）、Hacker News / Product Hunt 精选中文速览，以及 iOS/安卓/Docker 全目录更新动态。
     - `sync-feed.mjs` 主信息流保留最新 80 条，溢出自动写入 `public/data/feed/archive/YYYY-MM.json`。
     - `DiscoverFeed.tsx` 实现首屏 20 条分页 + `IntersectionObserver` 无限滚动与自动串联月份归档，手动刷新展示「已刷新，新增 N 条动态」或「已是最新，暂无新增动态」。
  2. **应用目录扩充（iOS 160+ / 安卓 55+）**：
     - `sync-ios.mjs` 合并 `lcsign.json`（保留 29 款精选/非官方边界与 `versionDate`）与 `AltGallery` 开源直链并批量同步 GitHub 星标，总量扩展至 161 款。
     - `sync-android.mjs` 扩展至 55 款高星开源安卓项目（覆盖影音/工具/代理/游戏，`featured: false`，同步真实星标、Release APK 与 `versionDate`）。
     - `AppsHub.tsx` 新增 20 款/页分页懒加载 + 无限滚动，保留分类快速筛选与「最近更新」排序。
  3. **私服容器扩充（58 款 · 六类每类 9+）**：
     - `sync-docker.mjs` 扩展至 58 款开源容器，`media`/`proxy`/`ai`/`storage`/`smarthome`/`ops` 六大用途每类不少于 9 款，均保留双榜真实星标/拉取量与官方镜像徽章。
     - `SelfhostHub.tsx` 新增 20 款/页分页懒加载 + 无限滚动，并在「按用途」标签展示各类实时计数。
  4. **每小时调度与失败告警**：
     - `.github/workflows/sync-data.yml` 更新为每小时 `15 * * * *` 执行，维持 `public/data` 无变化不提交，新增 `if: failure()` 执行 `alert-failure.mjs` 向 `t.me/newworld_app` 发送失败告警；`site.json` 完整保留站长官方频道/群组/Bot 配置并升级版本号至 `1.2.0`，`sw.js` 升级 `nw-cache-v11`。
- 待办：
  1. Muse 线上 390px 复验 v1.2.0 扩充后信息流分页、iOS 100+/安卓 50+、私服 50+ 六类及刷新新增提示
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
