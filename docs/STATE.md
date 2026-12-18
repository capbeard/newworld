# STATE — 新世界当前状态

更新：2026-12-18 21:35 +07（Antigravity · v2.2.0 全站取消展开按钮改为点击卡片自动展开、全类别左右滑动切换、应用页底栏左右分离及版本号前缀补全）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `2.2.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v2.2.0 交互收敛与原生级手势体验）：
  1. **全站取消「展开 / 收起」按钮，点击卡片直接展开/收起**：`DiscoverFeed.tsx`、`SelfhostHub.tsx` 与 `CustomSourcesPanel.tsx` 移除卡片内的展开/收起文字按钮，改为点击卡片任意空白区域即可平滑展开/收起（自动避开 `a / button / input / pre / code` 及文本选中态）。
  2. **全类别左右滑动切换 + 激活胶囊自动居中**：升级 `src/lib/useSwipeTabs.ts`（新增 `useSwipeNavigation` 与 `onTouchCancel` 清理），`AppsHub.tsx` 支持在「高星热门」子分类间顺滑左右滑动并越界进入下一主标签，`MePanel.tsx` 收藏筛选同样支持左右滑屏；发现/应用/私服页切换后顶部激活胶囊自动滚入可视居中位。
  3. **应用页底栏主次分明 + 「版本」前缀**：`AppsHub.tsx` 将版本/体积/时间独立成元信息行并补充「版本 」前缀（同步对齐 `CustomSourcesPanel.tsx`）；卡片底部将轻量「分享 / 收藏」放在左侧，实心暖金「获取」独占右侧。
- 待办：
  1. Muse 线上 390px 验收 v2.2.0 改动
  2. 筹备下周原生 App（iOS SwiftUI / Capacitor 过渡）路线落地
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
