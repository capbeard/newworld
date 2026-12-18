# STATE — 新世界当前状态

更新：2026-12-18 19:45 +07（Antigravity · v2.0.0 发现页去标签/全文展开、三页左右滑屏、极简线条图标与iPhone桌面缓存修复、安卓功能增强与图标补齐、直链分享及软件源防重复收藏完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `2.0.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v2.0.0 交互与全端细节收官）：
  1. **发现页去标签 + 全文展开 + 简化「原帖」**：`DiscoverFeed.tsx` 去掉卡片内「科技新闻/应用动态/Docker 动态」分类胶囊；`sync-feed.mjs` 为 TG/RSS/V2EX 条目写入完整正文 `detail`，新闻卡底部「原帖」前增加「展开 / 收起」查看全文按钮，所有原帖链接统一简化为「原帖」。
  2. **三页左右滑动切换**：新增 `src/lib/useSwipeTabs.ts`，发现页、应用页、私服页均支持左右滑动切页签，并自动避开横向胶囊条防误触。
  3. **Apple Store 风格简化魔方图标 + iPhone PWA 图标缓存修复**：重绘极简线条魔方 `icon.svg` 并光栅化全套 PNG；为萌系「一家三口小猪」补充 `piggy-180.png`/`192.png`/`512.png`；`manifest.webmanifest`、`AppLayout.astro` 统一带 `?v=20` 版本号并补充 `apple-touch-icon-precomposed`；`sw.js` 升级至 `nw-cache-v23`。
  4. **安卓平台保留功能增强 + 补齐 APK 图标**：`AppsHub.tsx` 取消安卓切走限制，切换安卓后「功能增强」继续可用；`sync-android.mjs` 为全部 56 款安卓高星开源应用补齐 GitHub 组织 `iconUrl`（加载失败回退首字母占位）。
  5. **应用直链分享（微信兼容）+ 软件源收藏去重**：`AppsHub.tsx` `handleShareApp` 改回直链下载 URL（镜像开启时自动带前缀）并以纯文本 `{ text: "${name} v${ver}\n${directUrl}" }` 调用 `navigator.share`；`storage.ts` 按标准化名称/`bundleId`/URL 统一去重，`CustomSourcesPanel.tsx` 每款软件源应用均新增防重复「收藏 / 已收藏」按钮。
- 待办：
  1. iPhone 测试若仍显示旧桌面图标，需先移除旧桌面快捷方式并在 Safari 删除站点缓存（或无痕）重添以拉取 `?v=20` 新图标
  2. Muse 线上 390px 验收全 10 项改动
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
