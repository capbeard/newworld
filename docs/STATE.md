# STATE — 新世界当前状态

更新：2026-12-19 17:30 +07（Antigravity · v3.0.1 清除伪 0 热度与重复 `#N` 标签、软件源/TG 滚动补量、吾爱作者展示、发现页更新时间状态条）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `3.0.1`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v3.0.1 热榜去噪与内容饱满度优化）：
  1. **清除全 `0` 伪热度与重复 `#N` 标签**：`sync-feed.mjs` 与 `DiscoverFeed.tsx` 过滤 `回复:0 查看:0` 并移除 `推荐 #N / 热榜 #N` 凑数文字；无真实热度数值的条目右侧统一显示紧凑相对时间，吾爱破解副行展示真实 `作者 <名>`。
  2. **统一 20 条上限与低频/TG 滚动补量**：`sources.config.json` 全源上限统一为 `20`、`src-52pojie` 随主流程每小时同步；`小众软件` 与 `异次元` 时效放宽至 `60 天`（`1440h`），`小声逼逼` 浏览阈值降至 `300` 并开启滚动保留最近 `20` 条。
  3. **顶部更新时效提示**：发现页列表上方增加极轻状态条 `更新于 X 分钟前 · 每小时自动同步` + `已开 N 源`；`sw.js` 升级至 `nw-cache-v28`。
- 待办：
  1. Muse 线上 390px 验收 v3.0.1 改动
  2. 推进原生 App（iOS SwiftUI / Capacitor 过渡）路线落地
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
