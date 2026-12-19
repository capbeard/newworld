# STATE — 新世界当前状态

更新：2026-12-19 10:45 +07（Antigravity · v2.3.0 来源名称直跳原帖、GitHub K / Docker K·M·B 统一图标徽标、管线去套话与 TG 导流尾巴、版本与分类胶囊化、具体分类下隐藏重复分类标签）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `2.3.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v2.3.0 降噪去冗余与视觉统一）：
  1. **取消底部「原帖」按钮**：`DiscoverFeed.tsx` 移除底部「原帖」链接，改为点击卡片左上角头像与来源名称（带轻外链图标）直跳原帖。
  2. **统一星标与拉取量图标及单位**：新增 `src/lib/format.ts`；发现页、应用页与私服页右上角 GitHub 星标统一展示「GitHub 图标 + `K` 单位」，Docker 拉取量统一展示「Docker 图标 + `K / M / B` 单位」。
  3. **彻底清洗机器套话与 TG 导流页脚**：`sync-feed.mjs` 新增 `stripChannelFooters` 与 `stripBoilerplateText`，移除「自动生成动态提示 / 点击下方获取 / 核对变更说明 / 科技圈 · 茶馆 · 投稿 / @me8888 / @imbbbb」等重复噪音，并同步清洗现有 `latest.json` 及历史归档。
  4. **版本与分类胶囊化**：发现页应用/Docker 动态移除灰色套话多行列表，改为紧凑的「版本 v...」+ 彩色分类胶囊 + 体积/镜像名行内胶囊（真实 Docker 避坑仅展开时展示）。
  5. **条件隐藏重复分类标签**：应用页切离「全部分类」、私服页切离「双榜热门」后，自动隐藏卡片内的分类胶囊。
- 待办：
  1. Muse 线上 390px 验收 v2.3.0 改动
  2. 推进原生 App（iOS SwiftUI / Capacitor 过渡）路线落地
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
