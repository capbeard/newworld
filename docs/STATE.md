# STATE — 新世界当前状态

更新：2026-12-18 09:55 +07（Antigravity · 第二段闭环段完工，版本 `0.5.0-stageB`）

- 线上：https://newworld.finn199502.workers.dev（隔离CF账号 Workers Static Assets，不绑主域名）
- 仓库：capbeard/newworld main（直接 `git push origin main` 触发 CF 构建）
- 第二段（闭环段 `0.5.0-stageB`）已完成：
  1. **首次四步引导弹窗（`OnboardingModal.tsx`）**：应用页 iOS 四步（认识签名 → 购买签名或自签二选一 → 下载签名工具 → 添加源并使用）、安卓四步（认识 APK → 允许未知来源 → 下载应用 → 添加源并使用）、私服页四步（认识容器 → 闲置/成品 NAS/VPS 三选一 → AI/SSH 连接服务器 → 部署第一个容器）；证书与服务器推荐位配置化抽离到 `site.json`（含站长推荐、参考价格与风险提示），支持跳过不再自动弹出与我的页重看。
  2. **收藏闭环与版本对比**：全站切换为星标收藏，下载自动入藏（`recordDownloadFavorite`）并记录 `downloadedVersion` 与 `downloadedAt`；我的页对比 `ios.json` / `android.json` / `docker.json` 最新版本并提示「有新版」；发现页自动将已收藏应用/容器关联动态优先置顶。
  3. **站内 + GitHub 公开搜索**：应用页与私服页支持 300ms 防抖站内筛选，并可直连 GitHub 公开 API 搜索（20 分钟本地缓存 + 403/429 限速网页降级），自动识别 Release `.ipa` / `.apk` / Docker Compose 特征，零服务端代理。
  4. **安卓平台接入**：新增 `public/data/apps/android.json`（6 款高星开源应用，`featured: false`），配合我的页平台开关切换应用页与发现页「应用动态」，并在 `altsource.ts` 接入 F-Droid `index-v2/v1.json` 兼容解析。
  5. **信息流摘要 + 详情联动**：更新 `feed/latest.json`（含 iOS 与安卓动态），卡片展示 2~3 句摘要 + 来源头像 + 日期与原帖外链；点开详情展示 AI 要点、背景说明及嵌入式联动应用/容器互动卡（支持一键下载/复制 AI 部署词/Compose），不展示原帖全文。
  6. **镜像下载加速闭环**：新增 `src/lib/mirror.ts`，开启镜像后 GitHub Release 下载与复制链接自动拼接镜像前缀，获取弹窗显式标注「官方直连 / 镜像加速」，直连模式下内置「一键开启镜像」兜底提示条；`sw.js` 升级至 `nw-cache-v7`。
  7. **预留动态排序**：应用与私服榜单均改为按 `stars` / `dockerPulls` / `updatedAt` 动态排序，不固化种子列表顺序。
- 待办：
  1. Muse 完成 Stage B（闭环段）390px 线上验收
  2. 验收通过后进入第三段「运营段」（GitHub + Docker Hub 实时双榜管线、在花科技圈 + 小声逼逼真实抓取、Telegram Bot 绑定推送、正式渠道/推荐位注入）
- 分工：Antigravity写前端代码与直接推送（Windows）；Muse管内容管线/数据/教程/推流/部署验收；站长拍板
- 协作规则：开工前拉最新main读DECISIONS.md+STATE.md+HANDOFF.md；完工更新STATE.md；新决定追加DECISIONS.md
