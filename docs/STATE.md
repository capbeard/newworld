# STATE — 新世界当前状态

更新：2026-12-18 18:10 +07（Antigravity · v1.7.0 来源精简、二级来源筛选、收藏/下载置顶、卡片密度提升、16 款脚本仓库、软件源默认展开、四页统一悬浮刷新与「提醒更新」改名完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `1.7.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v1.7.0 发现/应用/我的修正 + 来源精简）：
  1. **站长定版来源精简**：`scripts/pipeline/sources.config.json` 与 `scripts/pipeline/sync-feed.mjs` 删除 `githubTrending`、`sspaiHot`、`hnConfig`、`productHuntConfig` 及对应抓取函数与 `activeNewsSourceIds`；科技新闻仅保留「在花科技圈」「小声逼逼」「小众软件热榜」「小众软件推荐」「吾爱破解今日热榜」「V2EX 技术社区」，并同步清理主列表与月度归档中的已退役来源。
  2. **发现页二级筛选 + 收藏/下载优先 + 高密度统一卡片**：`DiscoverFeed.tsx` 为科技新闻增加横向来源筛选条（`全部来源` + 5 组活跃来源）；应用/Docker 动态优先置顶已下载/已收藏项目（带 `已下载`/`已收藏` 徽章）再按时间/热度与同源打散排序；卡片正文摘要放宽至 80–120 字统一行高，应用/Docker 动态直显 2–3 条版本要点，原帖仅作右下角溯源外链。
  3. **应用页软件源默认展开 + 脚本仓库扩充至 16 款**：`CustomSourcesPanel.tsx` 对已添加的非 TG 软件源挂载即自动解析并默认展开，空状态提供直达 `/me?submenu=sources` 的快捷跳转并展示推荐公开源勾选；`public/data/apps/enhancements.json` 扩充至 `16` 个知名开源脚本/规则仓库（无网络聚合脚本，每卡展示作者、支持脚本名/作者/代理工具搜索）。
  4. **四页刷新按钮统一 + 我的页精简改名**：发现、应用、私服、我的四页统一移除内联刷新按钮，统一采用右下角避开悬浮毛玻璃 TabBar 的圆形悬浮刷新按钮（FAB）；我的页删除「Telegram 官方频道」与频道自定义覆写，菜单与抽屉统一改名为「提醒更新」，继续保留统计卡 + 底栏红点徽章（`#nw-me-badge`）直达待更新 + `notify-telegram.mjs` Bot 推送；`sw.js` 升级 `nw-cache-v20`。
- 待办：
  1. Muse 线上 390px 复验来源精简生效、科技新闻二级筛选、应用/Docker 收藏下载优先、三类卡片 80–120 字密度与要点、我的软件源默认展开与空状态跳转、脚本仓库 16 款及搜索、四页右下角圆形悬浮刷新统一、我的页改名「提醒更新」且无官方频道入口
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
