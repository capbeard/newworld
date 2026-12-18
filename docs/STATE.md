# STATE — 新世界当前状态

更新：2026-12-18 13:26 +07（Antigravity · v1.2.3 发现页分类严格区分、热度排序过滤与首屏懒加载优化完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.2.3`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.2.3 发现页分类与热度优化）：
  1. **四分类严格不串类**：`sync-feed.mjs` 与 `data.ts` 强制按 `sourceType` / `targetId` 校准 `category`（`telegram`/`rss`/`hn`/`ph` → `news`，`ios:`/`android:` → `app`，`docker:`/`dockerhub` → `docker`）；主 `latest.json` 稳定保持 `news 52 / app 30 (iOS 15 + Android 15) / docker 18` 三类均衡。
  2. **应用/Docker 三级热度排序**：`DiscoverFeed.tsx` 在「应用动态 / Docker 动态」下按「已关注/收藏置顶 → 热门度（星标 / 拉取双榜分）降序 → 发布时间降序」排列，并在底部时间戳行展示星标/拉取量；「全部 / 科技新闻」维持收藏置顶 + 时间降序。
  3. **卡片一行更新总结**：每条动态写入并展示单行 `updateSummary`，详情抽屉完整保留 `summary`、`keyPoints`、`background`、联动卡与原帖跳转。
  4. **来源热度阈值降噪**：`sources.config.json` 新增 `popularityThresholds`（TG `>= 2500` 阅读、HN `>= 100` 赞且 `>= 25` 评论、RSS 96 小时内且屏蔽促销/早晚报/招聘/预告等长尾杂讯、应用/容器高星高拉取优选）。
  5. **首屏按需懒加载性能优化**：发现页首屏不再预拉取 ~305KB `ios.json`/`android.json`/`docker.json`，仅在打开带联动 `targetId` 的详情抽屉时按需加载对应目录；版本升至 `1.2.3`，`sw.js` 升级至 `nw-cache-v14`。
- 待办：
  1. Muse 线上 390px 复验发现页四分类不串类、应用/Docker 关注置顶与热度排序、单行更新总结
  2. 站长决定是否安装 Mobbin 美学插件启动全局 UI 美化，以及是否按路线推进开源 IPA 阶段准备
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
