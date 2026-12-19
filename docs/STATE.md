# STATE — 新世界当前状态

更新：2026-12-19 17:10 +07（Antigravity · v3.0.0 发现页重构为参考 rebang.today 科技版块的高密度热榜阅读器：移除应用/Docker 动态、5 个默认中文软件源且 TG 置后、9 个可选中文科技源按需懒加载）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `3.0.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v3.0.0 发现页热榜重构）：
  1. **清理应用动态 / Docker 动态**：发现页专注资讯与软件热榜，移除与「应用」「私服」页重复的动态流；更新提醒由底栏红点、站内弹窗、我的页三格统计与 TG Bot 承接。
  2. **高密度热榜列表（`序号 + 标题 + 热度`）**：顶部带站点头像胶囊条（`综合热榜` + 各已开启来源，支持左右滑屏居中），`1 / 2 / 3` 名暖金高亮序号；非 TG 行点击整行直跳原帖，TG 快讯行点击展开正文、右侧图标跳 `t.me`。
  3. **5 个默认中文软件源（TG 排最后）**：`小众软件`、`吾爱破解`、`异次元`、`在花科技圈`、`小声逼逼`（共 62 条默认数据写入 `feed/latest.json`）。
  4. **9 个可选中文科技源按需懒加载（零英文站点）**：新增 `feed/sources.json` 与 `feed/extra/<id>.json` 分片（`少数派`、`IT之家`、`36氪`、`掘金`、`V2EX`、`爱范儿`、`蓝点网`、`Solidot`、`开源中国`），点击右上角「管理来源」底部抽屉自由开关并存入 `localStorage`（纳入 JSON 备份恢复）。
  5. **新增站点品牌图标**：补充 `iplaysoft.svg`、`36kr.svg`、`juejin.svg`；`sw.js` 升级至 `nw-cache-v27` 并预缓存 `feed/sources.json`。
- 待办：
  1. Muse 线上 390px 验收 v3.0.0 发现页热榜重构
  2. 推进原生 App（iOS SwiftUI / Capacitor 过渡）路线落地
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
