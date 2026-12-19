# STATE — 新世界当前状态

更新：2026-12-19 17:55 +07（Antigravity · v3.1.0 方案 A 落地：修复 TG 多段换行解析 Bug、5 个免代理软件默认源科学排序、全部 4 个 TG 频道移入可选分组并新增 Widget 与秀儿科技）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `3.1.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v3.1.0 方案 A 与 TG 解析修复）：
  1. **修复 TG 标题截断与正文丢句 Bug**：`sync-feed.mjs` 重写 `parseTelegramHtmlToLines` 与 `splitTelegramTitleAndBody`，按原 HTML 换行/段落切分（绝不 48 字硬截、绝不丢句），保留完整多段正文与 `WidgetPlusBot / JianjiaoQun` 尾巴清洗。
  2. **16 个中文源三层科学排序（零英文站）**：
     - 默认软件精选（5 个免代理）：`小众软件 → 异次元 → 吾爱破解 → 蓝点网 → 少数派`；
     - 更多中文科技热榜（可选 7 个）：`IT之家 → 爱范儿 → 36氪 → 掘金 → V2EX → Solidot → 开源中国`；
     - Telegram 频道（可选 4 个，默认关闭）：`Widget（WidgetChannel）→ 秀儿科技（jianjiaoPD）→ 小声逼逼 → 在花科技圈`。
  3. **管理来源底部抽屉三段分组**：`DiscoverFeed.tsx` 清晰区分默认软件源、中文科技榜与 Telegram 频道（标明原帖需代理）；`sw.js` 升级至 `nw-cache-v29`。
- 待办：
  1. Muse 线上 390px 验收 v3.1.0 改动
  2. 推进原生 App（iOS SwiftUI / Capacitor 过渡）路线落地
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
