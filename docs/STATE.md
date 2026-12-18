# STATE — 新世界当前状态

更新：2026-12-18 10:08 +07（Antigravity · 第三段运营段完工，版本 `1.0.0-stageC`）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（三段全部完成，版本 `1.0.0-stageC`）
- 第三段（运营段 `1.0.0-stageC`）已完成：
  1. **开源数据管线与定时工作流**：新增零依赖 ESM 脚本 `scripts/pipeline/`（`sources.config.json`、`lib.mjs`、`sync-docker.mjs`、`sync-android.mjs`、`sync-feed.mjs`、`notify-telegram.mjs`、`run-all.mjs`）及 `.github/workflows/sync-data.yml`（每 6 小时定时同步与手动触发）；`package.json` 新增 `pipeline:*` 脚本。
  2. **真实双榜与安卓发布同步**：本地已实跑 `pipeline:docker` 与 `pipeline:android`，将 `public/data/apps/docker.json`（扩展至 10 款容器，新增 Jellyfin / Uptime Kuma / Vaultwarden，`featured: false`）与 `public/data/apps/android.json`（6 款开源应用）替换为真实 GitHub 星标、Docker Hub 拉取量与最新 Release `.apk` 版本数据。
  3. **配置化服务推荐位（`CuratedServicesSection.tsx`）**：通过 `site.json` 的 `curatedServices` 在应用页与私服页「精选」底部渲染代理节点与 AI 中转站参考位，透明标注价格与风险提示，占位阶段不挂未确认外链。
  4. **Telegram 订阅绑定入口（`MePanel.tsx`）**：根据用户收藏自动生成 `/bind <canonicalId列表>` 指令、支持本地绑定状态切换与 `@Bot` 外链位（`telegramBotUsername` 未配置时显示 `待站长接入 Bot Token 后启用`）；Token 严禁入库。
  5. **引导文案对齐与仓库清理**：按 Muse 闭环验收建议将 `OnboardingModal.tsx` 三套四步标题与文案精准对齐 `docs/HANDOFF.md`；`.gitignore` 忽略 `*.apk` / `*.ipa`；`sw.js` 升级至 `nw-cache-v8`；更新 `README.md` 与 `DATA_CONTRACT.md`。
- 站长 / 运营后续按需启用项：
  1. 在 GitHub 仓库配置 Variable `ENABLE_PIPELINE=true`，启用 6 小时自动同步。
  2. 如需开启 Telegram 更新提醒，在 Secrets 写入 `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`，并在 `site.json` 填入 `telegramBotUsername`。
  3. 确认实际 Telegram 频道、反馈地址、推荐渠道与精选校正后，更新 `site.json` 与 `sources.config.json`（将 `telegramChannels[].enabled` 设为 `true`）即可接通全自动推流。
- 分工：Antigravity 负责前端与开源管线代码；Muse 负责线上 390px 验收、频道采集调优与运维发布；站长最终拍板
