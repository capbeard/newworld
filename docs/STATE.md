# STATE — 新世界当前状态

更新：2026-12-18 08:32 +07（Antigravity · 第一段结构段完工）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main；本地已完成 Stage A（结构段）提交并打包 `newworld-stageA-structure.zip`，待 Muse 推入 `origin/main` 并触发 CF 构建验收
- 本段已完成（结构段）：
  - 四 Tab 改版为 `发现`（`/`）→ `应用`（`/apps`）→ `私服`（`/selfhost`）→ `我的`（`/me`），保留 `/sideload` → `/apps`、`/build` → `/selfhost` 静态重定向；6 篇教程在线
  - 发现页收敛为三类（科技新闻 / 应用动态 / Docker 动态）+ 全部，删除关注分类，教程不混入信息流
  - 应用页（`AppsHub`）上线吸顶横向四标签：高星热门 / `{curatorName} 精选` / 我的软件源（兼容 AltSource JSON 解析与 TG 频道动态卡片，修复空提交与加源反馈，自动关键词归类解决全「其他」问题）/ 功能增强（签到/去广告/网络优化合规模块）
  - 私服页（`SelfhostHub`）上线吸顶横向三标签：双榜热门 / `{curatorName} 精选` / 按用途 6 子类，教程直接挂接在对应容器卡片上不单独展示
  - 我的页移除关注分类、上移备份恢复卡、TG 提醒显示「未绑定」、补齐关于/版本/TG 反馈/检查更新/协议隐私/开源仓库入口
  - 开源解耦：品牌/站长名/镜像模板/标准入口外链抽离至 `public/data/config/site.json`，契约升级 `DATA_CONTRACT.md` v3
- 数据：`public/data/config/site.json`、`feed/latest.json`、`apps/ios.json`、`apps/enhancements.json`、`apps/docker.json`
- 待办：
  1. Muse 推送 Stage A 代码并完成结构段线上验收
  2. 验收通过后进入第二段「闭环段」（首次引导四步流、安卓支持与 `android.json`、星标 + 下载自动入藏、镜像开关、站内 + GitHub 搜索）
  3. 后续第三段「运营段」（双榜真实管线、在花+小声逼逼真实抓取、TG Bot 提醒、精选与困难推荐位配置注入）
- 分工：Antigravity写前端代码（Windows）；Muse管内容管线/数据/教程/推流/部署验收；站长拍板
- 协作规则：开工前拉最新main读DECISIONS.md+STATE.md+HANDOFF.md；完工更新STATE.md；新决定追加DECISIONS.md
