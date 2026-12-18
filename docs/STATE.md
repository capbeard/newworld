# STATE — 新世界当前状态

更新：2026-12-18 10:15 +07（Antigravity · Stage C 验收修复完成，版本 `1.0.1-stageC`）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.0.1-stageC`；`ENABLE_PIPELINE` 保持关闭，Secrets 未改动）
- 本轮验收修复（`1.0.1-stageC`）：
  1. **10 款容器双榜指标补全与「暂无数据」兜底**：补配 `Emby`（`MediaBrowser/Emby`）、`Open WebUI`（`openwebui/open-webui`）、`TgtoDrive`（`walkingddd/TgtoDrive` + `walkingd/tgto123`）公开数据源，实跑 `pipeline:docker` 使 10 款容器全部同步真实 GitHub 星标与 Docker Hub 拉取量；同时调整 `SelfhostHub.tsx` 始终展示「GitHub 星标」与「Docker Hub 拉取」两个指标位（缺失时显式显示「暂无数据」），「官方镜像」徽章仅在 `isOfficialImage` 为真时显示。
  2. **私服引导文案逐字对齐**：`OnboardingModal.tsx` 私服第 1 步标题对齐为 `第 1 步 · 认识容器`、第 4 步对齐为 `第 4 步 · 部署第一个容器`（第 2/3 步已对齐）。
  3. **Telegram 频道与反馈双模式（官方默认 + 本地自定义覆盖）**：`site.json` 保留官方默认空值并标注「待站长确认」；`MePanel.tsx` 新增「自定义频道」「自定义反馈入口」本地覆盖设置（`nw:prefs:v3` 中的 `telegramOverride`，留空用官方默认、填写 `https://` 覆盖并可随时恢复默认），下方标准入口拆分展示「Telegram 官方频道」与「Telegram 反馈入口」实际生效状态；`sw.js` 升级至 `nw-cache-v9`。
- 待办：
  1. Muse 线上复验 Stage C 以上 3 项修复
  2. 站长后续准备启用运营自动化时，再开启 `ENABLE_PIPELINE=true` 与 Bot Secrets
- 分工：Antigravity 负责前端与开源管线代码；Muse 负责线上 390px 验收与运维发布；站长最终拍板
