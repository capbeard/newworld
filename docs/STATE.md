# STATE — 新世界当前状态

更新：2026-12-18 09:22 +07（Antigravity · 结构段验收问题修复完成，版本 `0.4.1-stageA`）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（已打通单仓库 Deploy Key，直接推送触发 CF 构建）
- 本轮验收问题修复（`0.4.1-stageA`）：
  1. **吸顶修复**：`src/styles/global.css` 将 `html, body` 的 `overflow-x: hidden` 改为 `overflow-x: clip`，恢复 `/apps` 与 `/selfhost` 横向分类栏 `sticky top-0` 吸顶。
  2. **我的页补齐 3 项入口**：`MePanel.tsx` 新增「应用平台（iOS / 安卓）」切换、「镜像下载加速（读取 `site.json` 3 个镜像源 + 自填 `https://` 前缀 + 合规提示）」开关、「重新查看新手引导（应用 / 私服）」重置入口，状态均写入 `nw:prefs:v3` 并随备份导出。
  3. **Telegram 占位清理**：`site.json` 置空未确认的 `telegramChannelUrl` / `telegramFeedbackUrl`，新增 `telegramNote: "待站长确认"`，我的页无链接时展示不可点击的「待站长确认」状态行，不上线未确认 `t.me` 地址；`sw.js` 缓存升级至 `nw-cache-v6`。
  4. **私服按用途 6 子类补齐**：`public/data/apps/docker.json` 与 `public/data/projects/docker.json` 补齐 Open WebUI（AI 工具）、Syncthing（存储与同步）、Home Assistant（智能家居）3 个真实开源容器（均设 `featured: false`，保持精选区 4 项不变）。
- 待办：
  1. Muse 复验 Stage A 结构段线上 4 项修复
  2. 复验通过后启动第二段「闭环段」（首次引导四步流弹窗、安卓支持与 `android.json`、星标 + 下载自动入藏与版本对比、下载弹窗内镜像切换、站内 + GitHub 搜索、发现页摘要+详情扩展联动卡）
  3. 后续第三段「运营段」（双榜真实管线、在花+小声逼逼真实抓取、TG Bot 提醒、精选与困难推荐位配置注入）
- 分工：Antigravity写前端代码与直接推送（Windows）；Muse管内容管线/数据/教程/推流/部署验收；站长拍板
- 协作规则：开工前拉最新main读DECISIONS.md+STATE.md+HANDOFF.md；完工更新STATE.md；新决定追加DECISIONS.md
