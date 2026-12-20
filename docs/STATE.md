# STATE — 新世界当前状态

更新：2026-12-20 10:44 +07（Antigravity · v4.0.0 四页定版重构 + 管线跨源去重与 Release 正文/发布时间全量刷新）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（版本 `4.0.0`；`ENABLE_PIPELINE=true` 定时管线已开启，Secrets 已接入）
- 本轮完成清单（v4.0.0 全部按 2026-12-19 23:08 定版指令落地）：
  1. **发现页**：
     - 彻底移除吾爱破解源（`src-52pojie`），默认收敛为 4 源（小众软件 / 异次元 / 蓝点网 / 少数派，闭环 `51` 条 = `10+16+18+7`）。
     - `综合` 改为纯时间混排 + 跨源标题相似度去重（2-gram Dice >= 0.62）+ 单源轮转打散，隐藏跨源热度按钮；`热度 / 最新` 仅单源内可切。
     - 来源级广告规则扩充（`自荐 / 周年 / 小说` 等）；卡片新增「不感兴趣」隐藏（`nw:hidden-feed:v1`）+ Toast 撤销 + 来源抽屉恢复。
     - 移除右下角悬浮刷新按钮，接入下拉刷新与点击当前底栏图标刷新；无阅读模式。
  2. **应用页**：
     - 删除「功能增强」页，仅保留「高星热门」与「我的软件源」。
     - 新建统一 `<AppCard>` 复用在两类标签中；保留官方徽标，名称下方弱色作者行（iOS `164/164`、安卓 `56/56` 由 GitHub owner 推导；软件源补解析 AltSource `developerName` / F-Droid `authorName`）。
     - 元信息去汉字（`v2.1.2 · 159.6MB`），日期右对齐弱色；图标可点跳官方仓库（无仓库不跳转）。
     - 移除「获取」弹窗，直接上卡 `收藏 / 复制 / 下载`；安卓无 `.apk` 直链按钮显示「发布页」；仅 iOS `.ipa` 显示 `转 LCSign`（`loadcontroller://import?url=...&name=...`）+ 旁注「未装LCSign请复制直链」。
     - 点击卡片展开当前版更新说明（AltSource `versionDescription` / F-Droid `whatsNew` / GitHub Release `body`）；卡片移除「怎么装」；「推荐源 + 添加社区源」合并为单卡。
  3. **私服页**：
     - 取消双榜，首 Tab 改名「热门容器」，仅按 `dockerPulls` 降序；无拉取量项目（MinIO / Magpie / Music Assistant）沉底并显示 `—`（零 `0` 冒充）。
     - 名称前加 GitHub owner 头像（失败回退首字母），名称下弱色作者行（`59/59`）；缩小分类放进元信息行；日期用真实 Release `publishedAt` 右对齐弱色。
     - AI 部署词收进展开详情；点击卡片依次展示「最新更新说明 → AI 一句话部署词 → Compose → 避坑清单」；修复 `sync-docker.mjs` 已有版本永不刷新的问题。
     - 移除悬浮刷新按钮，接入下拉刷新与底栏刷新。
  4. **我的页与全局布局**：
     - 移除「我的软件源」与偏好设置中的「应用平台选择」。
     - 「镜像下载加速」移至主列表外部，支持 3 镜像并发测速择优（实测 `GHProxy` `466ms`、`GHFast` 不可达、`GitHub 镜像站` 超时）、剔除失败项、全败回退直连及手动覆盖。
     - 「新手引导（含怎么装）」移至主列表外部（iOS 怎么装 / 安卓怎么装 / 私服入门 + 重置弹窗）。
     - 移除「检查更新」菜单行，底部版本号 `新世界 v4.0.0 · 点击检查更新` 可点触发检测；打开网页自动对比 `data-app-version` 与最新 `site.json` 提示刷新。
     - 底栏升级高不透明 `.nw-tabbar` + 实底渐变遮罩防透字不遮挡；`sw.js` 升级至 `nw-cache-v31`。
  5. **TG 频道与数据卡点诚实说明**：
     - 删除自填 TG 频道功能（表单输入 `t.me/` 直接拦截提示）。
     - 预置 `t.me/iOSAWJ` 专用解析生成 `public/data/apps/iosawj.json`：**当前实测 `https://t.me/s/iOSAWJ` 自动 302 重定向至客户端页（未开启网页预览，0 条公开消息）**，页面诚实展示说明与 `打开频道` 外链，零假数据。
     - 实测更新说明覆盖率：iOS `160/164`、安卓 `49/56`、私服 `56/59`（`releasePublishedAt: 57/59`）；少量未命中系上游仓库无 GitHub Release，卡片按规则显示「暂无更新说明 + 官方仓库链接」。
- 验收：
  - `npm run build`：49 文件 `0 error / 0 warning / 0 hint`，`13` 页构建成功；`dist/index.html` 中 `beacon.min.js === 1`；全站与数据零 emoji。
  - 390×844 本地预览浏览器真机验收（深色 + 浅色）：四页全部项 PASS，零横向溢出（`375.2px`），底栏不遮挡不透字，零应用控制台报错。
- 待办：
  1. Muse 线上 390px 复验 v4.0.0 改动
  2. 推进原生 App（iOS SwiftUI / Capacitor 过渡）路线落地
- 分工：Antigravity 负责前端与开源管线；Muse 负责线上验收与运维发布；站长拍板
