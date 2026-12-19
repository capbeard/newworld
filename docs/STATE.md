# STATE — 新世界当前状态

更新：2026-12-19 18:10 +07（Antigravity · v3.1.1 全面屏蔽 TG 机场/破解/VIP 广告、剔除残缺 APK 附件更新贴、修复单空格误切标题与重复去重）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `3.1.1`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v3.1.1 TG 广告与低质贴彻底净化）：
  1. **屏蔽机场、破解与 VIP 推广广告**：`sources.config.json` `adKeywords` 补充 `破解 / 已破解 / 破解VIP / 软件库 / 老司机 / VIP会员版 / 机场 / 返佣 / 分站代理 / 流媒体 / VPN软件` 等 25 条过滤词。
  2. **过滤纯 APK 附件短更新贴**：`sync-feed.mjs` 丢弃正文总长 `< 45` 字的碎片更新贴，以及含 `.apk / .ipa / .zip` 附件且文字 `< 90` 字的空洞分享贴（历史缓存同步清洗）。
  3. **修复单空格误切标题与强化去重**：移除易误切 `ChatGPT Windows` / `“尊界 V800”` 的单空格切割规则，并增加标准化 URL / 前缀去重；`sw.js` 升级至 `nw-cache-v30`。
- 待办：
  1. Muse 线上 390px 验收 v3.1.0 改动
  2. 推进原生 App（iOS SwiftUI / Capacitor 过渡）路线落地
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
