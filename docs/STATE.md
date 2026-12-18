# STATE — 新世界当前状态

更新：2026-12-18 19:08 +07（Antigravity · v1.9.0 微信分享优化、应用卡操作与排序/平台快切、应用动态去重及双主题图标切换完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.9.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.9.0 最终打磨 + 图标切换功能）：
  1. **修复 iOS 微信 Web Share 闪退**：`AppsHub.tsx` `handleShareApp` 仅向 `navigator.share` 传递 `{ title, url: 站内详情链接 }`，避免原生 `.ipa` 直链引发微信扩展收起；降级剪贴板自动复制「应用名 + 版本 + 链接」。
  2. **卡片操作对齐与顶栏排序/快切**：`AppsHub.tsx` 应用卡右上角仅留「获取」，「收藏」移至底部「分享」右侧且同款胶囊风格；排序按钮（`按热度`/`按时间`）移至吸顶主标签栏右侧不遮挡二级分类；数量栏右侧新增 `[ iOS | 安卓 ]` 快速切换按钮。
  3. **发现页应用动态去重扩充说明**：`sync-feed.mjs` 与 `DiscoverFeed.tsx` 去掉 `应用名（iOS/安卓开源）同步新版本` 重复前缀，直接展示完整应用说明及包体大小提示。
  4. **双主题应用图标切换**：`UserPrefs` 新增 `appIcon`（`pro` 专业门光 / `piggy` 一家三口小猪矢量萌系版 `/icons/themes/piggy.svg`），在「我的 → 偏好设置 → 修改图标」支持预览切换，`AppLayout.astro` 实时同步顶部图标与 `<link rel="icon">` / `apple-touch-icon`；`sw.js` 升级至 `nw-cache-v22`。
- 待办：
  1. 站长使用 AI 生成正式双版图标图片替换 `/icons/icon-192.png`、`icon-512.png` 与 `/icons/themes/piggy.svg`（或同名配置）
  2. Muse 线上 390px 最终复验
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
